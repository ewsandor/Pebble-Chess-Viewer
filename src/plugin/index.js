'use strict';

// Read-only Pebble plugin (DESIGN.md §9.3). The phone cold-starts it for every request. It
// reads the app's usernames and writes only its own storage key.
const store = require('../pkjs/store');
const net = require('../pkjs/net');
const aggregate = require('../pkjs/aggregate');
const chesscom = require('../pkjs/sources/chesscom');
const lichess = require('../pkjs/sources/lichess');
const FetchRequest = require('./fetch-request');

const STATE_KEY = 'chess-viewer-plugin-v1';
const REFRESH_MS = 300 * 1000;
const STALE_LIMIT_MS = 60 * 60 * 1000;
const RATE_LIMIT_MS = 60 * 1000;
// net.js runs requests one at a time, so two of these must fit in the host's 20 s.
const REQUEST_TIMEOUT_MS = 8000;
const SOURCE_NAMES = {chesscom: 'Chess.com', lichess: 'Lichess'};

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(STATE_KEY)) || {};
  } catch (error) {
    return {};
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error('Unable to save the plugin state: ' + error.message);
  }
}

function summarize(game) {
  return {
    key: game.key,
    source: game.source,
    opponent: game.opponent,
    userToMove: game.userToMove,
    ended: game.ended,
    deadline: game.deadline,
    period: game.period,
    sanTail: game.sanTail,
    moves: game.moves
  };
}

// Resolves to {games} (fresh or recently cached) and/or {error}; never rejects.
function readSource(source, username, state) {
  const entry = state[source] || {};
  function fallback(error) {
    const usable = entry.user === username && Date.now() - entry.at < STALE_LIMIT_MS;
    return {games: usable ? entry.games : null, error: error};
  }
  if (Date.now() < entry.pauseUntil) return Promise.resolve(fallback({code: 'RATE_LIMIT'}));
  const request = source === 'chesscom' ?
    chesscom.fetchGames(username, false, null, false, true) :
    lichess.fetchGames(username, false);
  return request.then(function(games) {
    const summaries = games.map(summarize);
    state[source] = {user: username, at: Date.now(), games: summaries};
    return {games: summaries};
  }).catch(function(error) {
    console.warn(SOURCE_NAMES[source] + ' request failed: ' +
      (error.code || error.message) + (error.status ? ' ' + error.status : ''));
    if (error.code === 'RATE_LIMIT') {
      entry.pauseUntil = Date.now() + Math.max(RATE_LIMIT_MS, Number(error.retryAfter) || 0);
      state[source] = entry;
    }
    return fallback(error);
  });
}

function errorResponse(errors) {
  const failed = errors[0];
  const codes = {RATE_LIMIT: 'RATE_LIMITED', PERMISSION_DENIED: 'PERMISSION_DENIED',
    TIMEOUT: 'TIMEOUT'};
  return {code: codes[failed.error.code] || 'UNKNOWN',
    message: SOURCE_NAMES[failed.source] + ' request failed'};
}

// Resolves to {games} or {failure: {code, message}}.
function loadGames() {
  const settings = store.loadSettings();
  const users = {chesscom: settings.ccUser, lichess: settings.liUser};
  const sources = Object.keys(users).filter(function(source) { return users[source]; });
  if (!sources.length) {
    return Promise.resolve({failure: {code: 'PLUGIN_UNAVAILABLE',
      message: 'Add a username in Chess Viewer settings'}});
  }
  net.configure({transport: FetchRequest, cache: false, timeout: REQUEST_TIMEOUT_MS});
  const state = loadState();
  return Promise.all(sources.map(function(source) {
    return readSource(source, users[source], state);
  })).then(function(results) {
    saveState(state);
    let games = [];
    const errors = [];
    let served = false;
    results.forEach(function(result, index) {
      if (result.games) {
        games = games.concat(result.games);
        served = true;
      }
      if (result.error) errors.push({source: sources[index], error: result.error});
    });
    return served ? {games: games} : {failure: errorResponse(errors)};
  });
}

function text(value) {
  return {shortText: {text: value}, longText: {text: value}};
}

function count(value) {
  return {numericValue: {value: value}, shortText: {text: String(value)}};
}

function timeLeft(seconds) {
  const left = Math.max(0, seconds);
  // Hours up to two days, so that rounding down never hides most of a day.
  if (left >= 2 * 86400) return Math.floor(left / 86400) + 'd';
  if (left >= 3600) return Math.floor(left / 3600) + 'h';
  return Math.floor(left / 60) + 'm';
}

// "O-O", and "5. O-O" or "5... O-O" from the numbered tail in game.moves.
function lastMove(game) {
  const san = game.sanTail && game.sanTail[game.sanTail.length - 1];
  if (!san) return null;
  const numbered = String(game.moves || '').match(/(\d+)\.( \.\.\.)? \S+( \S+)?$/);
  const label = numbered ?
    numbered[1] + (numbered[2] || numbered[3] ? '... ' : '. ') + san : san;
  return {shortText: {text: san}, longText: {text: label}};
}

function gameInstance(game, now) {
  const properties = {
    name: text(game.opponent),
    source: text(SOURCE_NAMES[game.source]),
    your_turn: {boolean: {value: game.userToMove},
      shortText: {text: game.userToMove ? 'Yours' : 'Theirs'}}
  };
  if (game.deadline) {
    properties.deadline = {timestamp: {value: game.deadline}};
    properties.time_left = {shortText: {text: timeLeft(game.deadline - now)}};
  }
  const move = lastMove(game);
  if (move) properties.last_move = move;
  return {instanceId: game.key, properties: properties};
}

function summaryInstance(games) {
  const yours = games.filter(function(game) { return game.userToMove; });
  const properties = {
    active_games: count(games.length),
    your_turn_games: count(yours.length)
  };
  const deadlines = yours.map(function(game) { return game.deadline; }).filter(Boolean);
  if (deadlines.length) {
    properties.next_deadline = {timestamp: {value: Math.min.apply(Math, deadlines)}};
  }
  return {instanceId: 'summary', properties: properties};
}

function envelope(request, games) {
  const ongoing = games.filter(function(game) { return !game.ended; });
  const ordered = aggregate.prepare(ongoing, ongoing.length).all;
  const now = Math.floor(Date.now() / 1000);
  let instances = request.item === 'summary' ? [summaryInstance(ordered)] :
    ordered.map(function(game) { return gameInstance(game, now); });
  if (request.limit > 0) instances = instances.slice(0, request.limit);
  return {validUntilMs: Date.now() + REFRESH_MS, instances: instances};
}

function handle(request, respond, fixtures) {
  if (request.category !== 'chess' ||
      (request.item !== 'summary' && request.item !== 'game')) {
    respond.error('PLUGIN_UNAVAILABLE', 'Unknown source');
    return Promise.resolve();
  }
  const loading = fixtures ?
    Promise.resolve({games: fixtures.chesscom.concat(fixtures.lichess)}) : loadGames();
  return loading.then(function(result) {
    if (result.failure) respond.error(result.failure.code, result.failure.message);
    else respond.data(envelope(request, result.games));
  });
}

function register(fixtures) {
  Pebble.registerSourceHandler(function(request, respond) {
    return handle(request, respond, fixtures);
  });
}

module.exports = {
  handle: handle,
  register: register,
  timeLeft: timeLeft
};
