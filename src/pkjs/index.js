'use strict';

const Clay = require('@rebble/clay');
const clayConfig = require('./config.json');
const customClay = require('./custom-clay');
const store = require('./store');
const protocol = require('./protocol');
const aggregate = require('./aggregate');
const chesscom = require('./sources/chesscom');
const lichess = require('./sources/lichess');
const timeline = require('./timeline');
const log = require('./log');

const STATUS_SOURCE_ERROR = 2;
const STATUS_FORCED_REFRESH_ERROR = 5;
const STARTUP_REFRESH_TIMEOUT_MS = 10000;

const clay = new Clay(clayConfig, customClay, {autoHandleEvents: false});

let settings = store.loadSettings();
let cachedGames = store.loadGames();
let connected = false;
let cycleRunning = false;
let cyclePromise = null;
let publishQueue = Promise.resolve();
let pollTimer = null;
let archivePending = true;
let finishedPending = true;
let forcePending = false;
let sourcePauseUntil = {chesscom: 0, lichess: 0};
let sourceBackoff = {chesscom: 0, lichess: 0};
let sourceInterval = {chesscom: 0, lichess: 0};
let startupSupplemental = {chesscom: null, lichess: null};
let lastForcedRefresh = 0;
let lastRefreshHadErrors = false;
let fixtureGames = null;

function normalizeSettings(raw) {
  function value(key, fallback) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) return fallback;
    const item = raw[key];
    return item && typeof item === 'object' && Object.prototype.hasOwnProperty.call(item, 'value') ?
      item.value : item;
  }
  const theme = Number(value('THEME', settings.theme));
  return {
    ccUser: String(value('CC_USER', settings.ccUser) || '').trim(),
    liUser: String(value('LI_USER', settings.liUser) || '').trim(),
    theme: theme >= 0 && theme <= 3 ? theme : 0,
    animations: value('ANIMATIONS', settings.animations) !== false,
    modeMoves: value('MODE_MOVES', settings.modeMoves) !== false,
    modeClocks: value('MODE_CLOCKS', settings.modeClocks) !== false,
    modeRatings: value('MODE_RATINGS', settings.modeRatings) !== false,
    modeSource: value('MODE_SOURCE', settings.modeSource) !== false,
    modeWallClock: value('MODE_WALL_CLOCK', settings.modeWallClock) !== false,
    pinEnable: value('PIN_ENABLE', settings.pinEnable) !== false,
    remind1d: value('REMIND_1D', settings.remind1d) !== false,
    remind1h: value('REMIND_1H', settings.remind1h) !== false,
    remind10m: value('REMIND_10M', settings.remind10m) !== false
  };
}

function publishGames() {
  if (!connected || protocol.getCapacity() <= 0) return Promise.resolve();
  const publish = function() {
    const allGames = cachedGames.chesscom.concat(cachedGames.lichess);
    const prepared = aggregate.prepare(allGames, protocol.getCapacity());
    return protocol.syncGames(prepared.visible, prepared.total).then(function() {
      return timeline.sync(prepared.all, settings);
    }).catch(function(error) {
      log.error('Unable to transfer updated games', error.message);
    });
  };
  publishQueue = publishQueue.then(publish, publish);
  return publishQueue;
}

function settingsChanged(raw) {
  const previous = settings;
  const updated = normalizeSettings(raw || {});
  const accountsChanged = previous.ccUser !== updated.ccUser ||
    previous.liUser !== updated.liUser;
  settings = updated;
  store.saveSettings(settings);
  clay.setSettings({
    MODE_MOVES: settings.modeMoves,
    MODE_CLOCKS: settings.modeClocks,
    MODE_RATINGS: settings.modeRatings,
    MODE_SOURCE: settings.modeSource,
    MODE_WALL_CLOCK: settings.modeWallClock
  });
  if (!connected) return;

  protocol.sendSettings(settings).catch(function(error) {
    log.error('Unable to send display settings', error.message);
  });
  if (fixtureGames) {
    cachedGames = fixtureGames;
    store.saveGames(cachedGames);
    publishGames();
    return;
  }
  if (accountsChanged) {
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    cachedGames = {chesscom: [], lichess: []};
    store.saveGames(cachedGames);
    archivePending = true;
    finishedPending = true;
    startupSupplemental = {chesscom: null, lichess: null};
    protocol.clear().then(function() {
      return timeline.sync([], settings).then(function() {
        return requestRefresh(false);
      });
    }).catch(function(error) {
      log.error('Unable to clear old account games', error.message);
    });
  } else {
    publishGames();
  }
}

function onHello(payload) {
  if (Number(payload.PROTO) !== 1) {
    log.error('Watch protocol version mismatch', String(payload.PROTO));
    return;
  }
  connected = true;
  protocol.reset();
  protocol.setCapacity(payload.CAPACITY);
  protocol.sendSettings(settings).then(function() {
    if (fixtureGames) {
      cachedGames = fixtureGames;
      store.saveGames(cachedGames);
      return publishGames().then(function() {
        return protocol.sendStatus(0, 0);
      });
    }
    if (!settings.ccUser && !settings.liUser) {
      return timeline.sync([], settings).then(function() {
        return protocol.sendStatus(1, 0);
      });
    }
    const timeout = setTimeout(function() {
      log.info('Startup refresh timed out; displaying available cached games');
      publishGames();
    }, STARTUP_REFRESH_TIMEOUT_MS);
    return requestRefresh(false, true).then(function() {
      clearTimeout(timeout);
    }, function(error) {
      clearTimeout(timeout);
      throw error;
    });
  }).catch(function(error) {
    log.error('Unable to initialize watch session', error.message);
  });
}

function errorCode(error) {
  const message = String(error && error.message || '');
  if (error && error.code === 'RATE_LIMIT') return 'RATE_LIMIT';
  if (/PERMISSION_DENIED/i.test(message)) return 'PERMISSION_DENIED';
  return error && error.code || 'REQUEST_ERROR';
}

function recoverableSourceError(source, error, background) {
  const code = errorCode(error);
  if (code === 'RATE_LIMIT') {
    sourceInterval[source] = Math.min(300000, Math.max(30000, sourceInterval[source] * 2));
    sourcePauseUntil[source] = Date.now() + Math.max(60000, Number(error.retryAfter) || 0);
    sourceBackoff[source] = 0;
  } else {
    sourceBackoff[source] = Math.min(sourceBackoff[source] + 1, 3);
    const seconds = Math.min(60 * Math.pow(2, sourceBackoff[source] - 1), 300);
    sourcePauseUntil[source] = Date.now() + seconds * 1000;
  }
  log.error((source === 'chesscom' ? 'Chess.com' : 'Lichess') + ' request failed', code);
  if (!background) lastRefreshHadErrors = true;
}

function sourceIsConfigured(source) {
  return source === 'chesscom' ? !!settings.ccUser : !!settings.liUser;
}

function mergeSourceGames(source, fresh) {
  const previous = cachedGames[source] || [];
  const freshActive = fresh.filter(function(game) { return !game.ended; });
  const freshEnded = fresh.filter(function(game) { return game.ended; });
  const seen = {};
  fresh.forEach(function(game) { seen[game.key] = true; });
  previous.forEach(function(game) {
    if (game.ended && !seen[game.key]) {
      freshEnded.push(game);
      seen[game.key] = true;
    }
  });
  const priorActive = previous.filter(function(game) { return !game.ended; });
  const activeKeys = {};
  freshActive.forEach(function(game) { activeKeys[game.key] = true; });
  if (priorActive.some(function(game) { return !activeKeys[game.key]; })) {
    if (source === 'chesscom') archivePending = true;
    else finishedPending = true;
  }
  return freshActive.concat(freshEnded);
}

function requestSource(source, revalidate, startup) {
  if (!sourceIsConfigured(source)) return Promise.resolve(false);
  if (Date.now() < sourcePauseUntil[source]) return Promise.resolve(false);
  if (source === 'chesscom') {
    let supplementalError = null;
    const includeArchive = !startup && archivePending && !startupSupplemental.chesscom;
    return chesscom.fetchGames(settings.ccUser, includeArchive, function(error) {
      supplementalError = error;
    }, revalidate, startup).then(function(games) {
      if (includeArchive || supplementalError) archivePending = !!supplementalError;
      cachedGames.chesscom = mergeSourceGames('chesscom', games);
      if (supplementalError) {
        recoverableSourceError('chesscom', supplementalError);
      } else {
        sourceBackoff.chesscom = 0;
        sourcePauseUntil.chesscom = Date.now() + sourceInterval.chesscom;
        sourceInterval.chesscom = Math.floor(sourceInterval.chesscom / 2);
      }
      return true;
    }).catch(function(error) {
      recoverableSourceError('chesscom', error);
      return false;
    });
  }
  let supplementalError = null;
  const includeFinished = !startup && finishedPending && !startupSupplemental.lichess;
  return lichess.fetchGames(settings.liUser, includeFinished, function(error) {
    supplementalError = error;
  }, revalidate).then(function(games) {
    if (includeFinished || supplementalError) finishedPending = !!supplementalError;
    cachedGames.lichess = mergeSourceGames('lichess', games);
    if (supplementalError) {
      recoverableSourceError('lichess', supplementalError);
    } else {
      sourceBackoff.lichess = 0;
      sourcePauseUntil.lichess = Date.now() + sourceInterval.lichess;
      sourceInterval.lichess = Math.floor(sourceInterval.lichess / 2);
    }
    return true;
  }).catch(function(error) {
    recoverableSourceError('lichess', error);
    return false;
  });
}

function startStartupSupplemental(source) {
  const username = source === 'chesscom' ? settings.ccUser : settings.liUser;
  const token = {username: username};
  startupSupplemental[source] = token;
  const includeHistory = source === 'chesscom' ? archivePending : finishedPending;
  if (source === 'chesscom') archivePending = false;
  else finishedPending = false;
  let supplementalError = null;
  const active = cachedGames[source].filter(function(game) { return !game.ended; }).map(function(game) {
    return Object.assign({}, game);
  });
  const previousRatings = active.map(function(game) {
    return {key: game.key, userRating: game.userRating, oppRating: game.oppRating};
  });
  const recordError = function(error) { supplementalError = error; };
  const request = source === 'chesscom' ?
    chesscom.fillRatings(active, username, recordError).then(function() {
      return includeHistory && !supplementalError ?
        chesscom.fetchArchive(username, recordError) : [];
    }) :
    (includeHistory ? lichess.fetchFinished(username) : Promise.resolve([]));

  request.then(function(ended) {
    if (startupSupplemental[source] !== token) return;
    const currentActive = cachedGames[source].filter(function(game) { return !game.ended; });
    active.forEach(function(game, index) {
      const current = currentActive.find(function(item) {
        return item.key === game.key && item.opponentId === game.opponentId &&
          item.ratingCategory === game.ratingCategory;
      });
      if (!current) return;
      if (current.userRating === previousRatings[index].userRating) current.userRating = game.userRating;
      if (current.oppRating === previousRatings[index].oppRating) current.oppRating = game.oppRating;
    });
    ended = ended.filter(function(game) {
      return !currentActive.some(function(item) { return item.key === game.key; });
    });
    cachedGames[source] = mergeSourceGames(source, currentActive.concat(ended));
    if (supplementalError) {
      if (source === 'chesscom') archivePending = true;
      else finishedPending = true;
      recoverableSourceError(source, supplementalError, true);
      if (!cycleRunning) scheduleNextPoll();
    }
    store.saveGames(cachedGames);
    return publishGames().then(function() {
      if (supplementalError) {
        return protocol.sendStatus(STATUS_SOURCE_ERROR, 0).catch(function(error) {
          log.error('Unable to send source error', error.message);
        });
      }
    });
  }).catch(function(error) {
    if (startupSupplemental[source] !== token) return;
    if (source === 'chesscom') archivePending = true;
    else finishedPending = true;
    recoverableSourceError(source, error, true);
    if (!cycleRunning) scheduleNextPoll();
    return protocol.sendStatus(STATUS_SOURCE_ERROR, 0).catch(function(statusError) {
      log.error('Unable to send source error', statusError.message);
    });
  }).then(function() {
    if (startupSupplemental[source] === token) startupSupplemental[source] = null;
  });
}

function nextPollDelay() {
  const all = cachedGames.chesscom.concat(cachedGames.lichess);
  const live = all.some(function(game) {
    return !game.ended && game.live;
  });
  const regular = live ? 5000 : 10000;
  const pauses = ['chesscom', 'lichess'].filter(sourceIsConfigured).map(function(source) {
    return Math.max(0, sourcePauseUntil[source] - Date.now());
  });
  const remainingPause = pauses.length ? Math.min.apply(Math, pauses) : 0;
  return Math.max(regular, remainingPause);
}

function scheduleNextPoll() {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = setTimeout(function() {
    pollTimer = null;
    requestRefresh(false);
  }, nextPollDelay());
}

function requestRefresh(forced, revalidate) {
  if (!connected || cycleRunning) {
    if (cycleRunning && forced) forcePending = true;
    return cyclePromise || Promise.resolve();
  }
  if (fixtureGames) {
    cachedGames = fixtureGames;
    store.saveGames(cachedGames);
    return publishGames().then(function() {
      return protocol.sendStatus(0, 0);
    });
  }
  if (forced) {
    const now = Date.now();
    if (now - lastForcedRefresh < 10000) return Promise.resolve();
    lastForcedRefresh = now;
  }
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (!settings.ccUser && !settings.liUser) {
    return protocol.sendStatus(1, 0);
  }

  cycleRunning = true;
  lastRefreshHadErrors = false;
  const wasForced = forced;
  const startup = !!revalidate;
  let startupSources = [];
  cyclePromise = Promise.all([requestSource('chesscom', revalidate, startup),
    requestSource('lichess', revalidate, startup)]).then(function(results) {
    if (startup) {
      startupSources = ['chesscom', 'lichess'].filter(function(source, index) {
        return results[index];
      });
    }
    store.saveGames(cachedGames);
    return publishGames();
  }).then(function() {
    if (lastRefreshHadErrors) {
      const status = wasForced ? STATUS_FORCED_REFRESH_ERROR : STATUS_SOURCE_ERROR;
      return protocol.sendStatus(status, 0);
    }
    return Promise.resolve();
  }).catch(function(error) {
    log.error('Refresh cycle failed', error.message);
  }).then(function() {
    cycleRunning = false;
    cyclePromise = null;
    scheduleNextPoll();
    startupSources.forEach(startStartupSupplemental);
    if (forcePending) {
      forcePending = false;
      requestRefresh(true);
    } else if (wasForced) {
      log.info('Forced refresh completed');
    }
  });
  return cyclePromise;
}

function onAppMessage(event) {
  const payload = event && event.payload || {};
  if (Number(payload.MSG) === protocol.MESSAGE.HELLO) {
    onHello(payload);
  } else if (Number(payload.MSG) === protocol.MESSAGE.REFRESH_REQUEST) {
    requestRefresh(true);
  }
}

Pebble.addEventListener('ready', function() {
  settings = store.loadSettings();
  cachedGames = store.loadGames();
  log.info('Phone component ready');
});

Pebble.addEventListener('appmessage', onAppMessage);
Pebble.addEventListener('showConfiguration', function() {
  Pebble.openURL(clay.generateUrl());
});
Pebble.addEventListener('webviewclosed', function(event) {
  if (!event || !event.response) return;
  try {
    const raw = clay.getSettings(event.response, false);
    settingsChanged(raw);
  } catch (error) {
    log.error('Unable to parse configuration response', error.message);
  }
});

module.exports = {
  normalizeSettings: normalizeSettings,
  nextPollDelay: nextPollDelay,
  mergeSourceGames: mergeSourceGames,
  enableFixtureMode: function(games) {
    if (!games || !Array.isArray(games.chesscom) || !Array.isArray(games.lichess)) {
      throw new Error('Fixture data must provide chesscom and lichess game arrays');
    }
    fixtureGames = games;
    cachedGames = fixtureGames;
    store.saveGames(cachedGames);
  }
};
