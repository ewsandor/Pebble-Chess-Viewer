'use strict';

const net = require('../net');
const position = require('../position');

function profileName(profile) {
  if (!profile) return '';
  if (profile.username) return String(profile.username);
  const url = typeof profile === 'string' ? profile : profile['@id'] || profile.url || '';
  const match = String(url).match(/\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : '';
}

function findUserColor(game, username) {
  const normalized = String(username).toLowerCase();
  if (profileName(game.white).toLowerCase() === normalized) return 'white';
  if (profileName(game.black).toLowerCase() === normalized) return 'black';
  return '';
}

function periodSeconds(timeControl) {
  const value = String(timeControl || '');
  const separator = value.indexOf('/');
  if (separator < 0) return 0;
  const parsed = Number(value.slice(separator + 1));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function resultText(game) {
  const white = String((game.white && game.white.result) || '').toLowerCase();
  const black = String((game.black && game.black.result) || '').toLowerCase();
  if (white === 'win' || black === 'checkmated' || black === 'resigned' ||
      black === 'timeout' || black === 'abandoned') return '1-0';
  if (black === 'win' || white === 'checkmated' || white === 'resigned' ||
      white === 'timeout' || white === 'abandoned') return '0-1';
  if (white && black) return '½-½';
  return '';
}

function gameId(game) {
  const url = String(game.url || '');
  const match = url.match(/(\d+)\/?$/);
  return match ? match[1] : url;
}

function normalizeGame(game, username, ended) {
  const userColor = findUserColor(game, username);
  if (!userColor) {
    console.warn('Skipping Chess.com game with unrecognized player color: ' + (game.url || 'unknown'));
    return null;
  }
  const rules = String(game.rules || 'chess').toLowerCase();
  if (rules !== 'chess' && rules !== 'chess960') return null;
  try {
    const info = position.getPositionInfo(
      game.fen, game.pgn || '', rules === 'chess960', 'chesscom:' + gameId(game)
    );
    const userWhite = userColor === 'white';
    const opponent = userWhite ? profileName(game.black) : profileName(game.white);
    const userRating = Number(userWhite ? game.white.rating : game.black.rating) || 0;
    const opponentRating = Number(userWhite ? game.black.rating : game.white.rating) || 0;
    const period = periodSeconds(game.time_control);
    const deadline = Number(game.move_by) || 0;
    const userToMove = !ended && game.turn === userColor;
    const noClock = !ended && (!period || !deadline);
    const flags = (userWhite ? 1 : 0) |
      (userToMove ? 2 : 0) |
      (ended ? 4 : 0) |
      (info.check ? 8 : 0) |
      (noClock ? 32 : 0) |
      (rules === 'chess960' ? 64 : 0) |
      (info.whiteToMove ? 128 : 0);
    const variantLabel = rules === 'chess960' ? 'Chess960 ' : '';
    const tcLabel = 'Chess.com ' + variantLabel + (game.time_class === 'daily' ? 'Daily' : 'Game') +
      (period ? ' ' + (period >= 86400 ? Math.floor(period / 86400) + 'd' : Math.floor(period / 3600) + 'h') : '');
    return {
      key: 'chesscom:' + gameId(game),
      source: 'chesscom',
      id: gameId(game),
      variant: rules === 'chess960' ? 'chess960' : 'standard',
      userWhite: userWhite,
      userToMove: userToMove,
      ended: ended,
      live: false,
      check: info.check,
      fen: game.fen,
      board: info.packedBoard,
      lastFrom: info.lastFrom,
      lastTo: info.lastTo,
      sanTail: info.sanTail,
      moves: info.moves,
      deadline: deadline || null,
      period: period || null,
      clocks: [0, 0],
      userClock: period,
      opponentClock: period,
      userRating: userRating,
      oppRating: opponentRating,
      ratingCategory: (rules === 'chess960' ? 'chess960_' : 'chess_') +
        String(game.time_class || 'daily').toLowerCase(),
      opponent: opponent || 'Opponent',
      opponentId: opponent,
      result: ended ? resultText(game) : '',
      endTime: Number(game.end_time) || 0,
      tcLabel: tcLabel,
      flags: flags,
      orderTime: deadline
    };
  } catch (error) {
    console.warn('Skipping malformed Chess.com game ' + (game.url || 'unknown') + ': ' + error.message);
    return null;
  }
}

function parseGames(response) {
  const body = net.parseJson(response);
  return Array.isArray(body.games) ? body.games : [];
}

function monthUrl(username, date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return 'https://api.chess.com/pub/player/' + encodeURIComponent(username) +
    '/games/' + year + '/' + month;
}

const OPPONENT_STATS_TTL_MS = 24 * 60 * 60 * 1000;
const opponentStats = {};

function statsRating(stats, category) {
  const entry = stats && stats[category];
  return Number(entry && entry.last && entry.last.rating) || 0;
}

// The active-games endpoint omits ratings, so look them up from each player's stats.
function fillRatings(games, username, onRateLimit) {
  const missing = games.filter(function(game) {
    return !game.userRating || !game.oppRating;
  });
  const names = [];
  missing.forEach(function(game) {
    [username, game.opponentId].forEach(function(name) {
      const key = String(name).toLowerCase();
      if (name && names.indexOf(key) < 0) names.push(key);
    });
  });
  const stats = {};
  const self = String(username).toLowerCase();
  const now = Date.now();
  return Promise.all(names.map(function(name) {
    const cached = opponentStats[name];
    if (cached && now - cached.at < (name === self ? 5 * 60 * 1000 : OPPONENT_STATS_TTL_MS)) {
      stats[name] = cached.stats;
      return null;
    }
    const url = 'https://api.chess.com/pub/player/' + encodeURIComponent(name) + '/stats';
    return net.request(url).then(function(response) {
      stats[name] = net.parseJson(response);
      opponentStats[name] = {at: now, stats: stats[name]};
    }).catch(function(error) {
      if (error.code === 'RATE_LIMIT') {
        if (!onRateLimit) throw error;
        onRateLimit(error);
        return;
      }
      console.warn('Unable to fetch Chess.com ratings for ' + name + ': ' + (error.code || error.message));
    });
  })).then(function() {
    missing.forEach(function(game) {
      if (!game.userRating) {
        game.userRating = statsRating(stats[String(username).toLowerCase()], game.ratingCategory);
      }
      if (!game.oppRating) {
        game.oppRating = statsRating(stats[String(game.opponentId || '').toLowerCase()], game.ratingCategory);
      }
    });
    return games;
  });
}

function fetchArchive(username, onRateLimit) {
  const now = new Date();
  const previous = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const urls = [monthUrl(username, now), monthUrl(username, previous)];
  return Promise.all(urls.map(function(archiveUrl) {
    return net.request(archiveUrl).then(parseGames).catch(function(error) {
      if (error.code === 'RATE_LIMIT') {
        if (onRateLimit) onRateLimit(error);
        return [];
      }
      console.warn('Unable to fetch Chess.com archive: ' + error.code);
      return [];
    });
  })).then(function(archives) {
    const ended = [];
    archives.forEach(function(games) {
      games.forEach(function(game) {
        const normalized = normalizeGame(game, username, true);
        if (normalized) ended.push(normalized);
      });
    });
    return ended;
  });
}

function fetchGames(username, includeArchive, onRateLimit, revalidate, skipRatings) {
  const url = 'https://api.chess.com/pub/player/' + encodeURIComponent(username) + '/games';
  let limited = false;
  function recordRateLimit(error) {
    if (!limited && onRateLimit) onRateLimit(error);
    limited = true;
  }
  return net.request(url, {revalidate: revalidate}).then(function(response) {
    const active = parseGames(response).map(function(game) {
      return normalizeGame(game, username, false);
    }).filter(Boolean);
    return skipRatings ? active : fillRatings(active, username, recordRateLimit);
  }).then(function(active) {
    if (!includeArchive || limited) return active;
    return fetchArchive(username, recordRateLimit).then(function(ended) {
      return active.concat(ended);
    });
  });
}

module.exports = {
  fetchGames: fetchGames,
  fetchArchive: fetchArchive,
  fillRatings: fillRatings,
  normalizeGame: normalizeGame,
  periodSeconds: periodSeconds
};
