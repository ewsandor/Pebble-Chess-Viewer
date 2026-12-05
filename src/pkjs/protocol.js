'use strict';

const MESSAGE = {
  HELLO: 1,
  SETTINGS: 2,
  GAME_UPSERT: 3,
  GAME_REMOVE: 4,
  ORDER: 5,
  STATUS: 6,
  REFRESH_REQUEST: 7
};

let capacity = 0;
let sent = {};
let lastOrder = '';

function hashKey(key) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return (hash & 0x7fffffff) || 1;
}

function int32Bytes(value) {
  const number = Number(value) || 0;
  const unsigned = number >>> 0;
  return [unsigned & 255, (unsigned >>> 8) & 255,
    (unsigned >>> 16) & 255, (unsigned >>> 24) & 255];
}

function int16Bytes(value) {
  const number = Number(value) || 0;
  const unsigned = number & 65535;
  return [unsigned & 255, (unsigned >>> 8) & 255];
}

function encodeText(value, maxBytes) {
  const characters = Array.from(String(value || ''));
  let output = '';
  let bytes = 0;
  characters.some(function(character) {
    const encoded = encodeURIComponent(character);
    const length = (encoded.match(/%[0-9A-F]{2}/gi) || []).length || 1;
    if (bytes + length > maxBytes) return true;
    output += character;
    bytes += length;
    return false;
  });
  return output;
}

function sendWithRetry(payload, attempt) {
  return new Promise(function(resolve, reject) {
    let completed = false;
    try {
      Pebble.sendAppMessage(payload, function() {
        if (!completed) {
          completed = true;
          resolve();
        }
      }, function(error) {
        if (completed) return;
        if (attempt < 3) {
          setTimeout(function() {
            sendWithRetry(payload, attempt + 1).then(resolve, reject);
          }, 250);
        } else {
          completed = true;
          reject(new Error('AppMessage failed after retries: ' + JSON.stringify(error)));
        }
      });
    } catch (error) {
      if (attempt < 3) {
        setTimeout(function() {
          sendWithRetry(payload, attempt + 1).then(resolve, reject);
        }, 250);
      } else {
        reject(error);
      }
    }
  });
}

function upsertPayload(game) {
  const userClock = Math.max(0, Math.floor(game.userClock || 0));
  const opponentClock = Math.max(0, Math.floor(game.opponentClock || 0));
  const ratings = []
    .concat(int16Bytes(game.userRating), int16Bytes(game.oppRating));
  const clocks = []
    .concat(int32Bytes(userClock), int32Bytes(opponentClock));
  return {
    MSG: MESSAGE.GAME_UPSERT,
    GAME_ID: hashKey(game.key),
    BOARD: game.board,
    LAST_SQ: [game.lastFrom === undefined ? 255 : game.lastFrom,
      game.lastTo === undefined ? 255 : game.lastTo],
    FLAGS: game.flags || 0,
    DEADLINE: game.deadline ? Number(game.deadline) : 0,
    PERIOD: game.period ? Number(game.period) : 0,
    CLOCKS: clocks,
    RATINGS: ratings,
    OPPONENT: encodeText(game.opponent, 25),
    MOVES: encodeText(game.moves || '', 39),
    RESULT: encodeText(game.result || '', 7),
    TC_LABEL: encodeText(game.tcLabel || '', 23),
    END_TIME: Number(game.endTime) || 0
  };
}

function setCapacity(value) {
  const parsed = Number(value);
  capacity = Number.isFinite(parsed) ? Math.max(0, Math.min(128, parsed)) : 0;
}

function getCapacity() {
  return capacity;
}

function sendSettings(settings) {
  const modes = (settings.modeMoves ? 1 : 0) |
    (settings.modeClocks ? 2 : 0) |
    (settings.modeRatings ? 4 : 0) |
    (settings.modeSource ? 8 : 0) |
    (settings.modeWallClock ? 16 : 0);
  return sendWithRetry({
    MSG: MESSAGE.SETTINGS,
    THEME: Number(settings.theme) || 0,
    STATUS_MODES: modes,
    ANIMATIONS: settings.animations !== false ? 1 : 0
  }, 1);
}

function sendStatus(code, source) {
  return sendWithRetry({
    MSG: MESSAGE.STATUS,
    STATUS: code,
    SOURCE: source || 0
  }, 1);
}

function sendOrder(games, total) {
  const ids = [];
  games.forEach(function(game) {
    ids.push.apply(ids, int32Bytes(hashKey(game.key)));
  });
  const fingerprint = ids.join(',') + ':' + total;
  if (fingerprint === lastOrder) return Promise.resolve();
  return sendWithRetry({
    MSG: MESSAGE.ORDER,
    ORDER: ids,
    TOTAL: total
  }, 1).then(function() {
    lastOrder = fingerprint;
  });
}

function gameFingerprint(payload) {
  if ((payload.FLAGS & 16) && !(payload.FLAGS & 4)) {
    const clocks = payload.CLOCKS.slice();
    // The watch computes the running clock from DEADLINE, not this snapshot.
    const activeOffset = (payload.FLAGS & 2) ? 0 : 4;
    clocks.fill(0, activeOffset, activeOffset + 4);
    return JSON.stringify(Object.assign({}, payload, {CLOCKS: clocks}));
  }
  return JSON.stringify(payload);
}

function syncGames(games, total) {
  const visible = games.slice(0, capacity);
  const current = {};
  const operations = [];

  visible.forEach(function(game) {
    current[hashKey(game.key)] = true;
  });
  Object.keys(sent).forEach(function(id) {
    if (!current[id]) {
      operations.push(function() {
        return sendWithRetry({MSG: MESSAGE.GAME_REMOVE, GAME_ID: Number(id)}, 1).then(function() {
          delete sent[id];
        });
      });
    }
  });

  visible.forEach(function(game) {
    const id = hashKey(game.key);
    const payload = upsertPayload(game);
    const fingerprint = gameFingerprint(payload);
    if (sent[id] !== fingerprint) {
      operations.push(function() {
        return sendWithRetry(payload, 1).then(function() {
          sent[id] = fingerprint;
        });
      });
    }
  });

  return operations.reduce(function(chain, operation) {
    return chain.then(operation);
  }, Promise.resolve()).then(function() {
    return sendOrder(visible, total);
  }).then(function() {
    return visible;
  });
}

function clear() {
  const ids = Object.keys(sent);
  return ids.reduce(function(chain, id) {
    return chain.then(function() {
      return sendWithRetry({MSG: MESSAGE.GAME_REMOVE, GAME_ID: Number(id)}, 1);
    }).then(function() {
      delete sent[id];
    });
  }, Promise.resolve()).then(function() {
    lastOrder = '';
    return sendOrder([], 0);
  });
}

module.exports = {
  MESSAGE: MESSAGE,
  hashKey: hashKey,
  setCapacity: setCapacity,
  getCapacity: getCapacity,
  reset: function() {
    sent = {};
    lastOrder = '';
  },
  sendSettings: sendSettings,
  sendStatus: sendStatus,
  syncGames: syncGames,
  clear: clear,
  upsertPayload: upsertPayload
};
