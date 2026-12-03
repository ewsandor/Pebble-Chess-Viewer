'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

test('polls active games promptly while respecting each source cooldown', async function() {
  const data = {
    'chess-viewer-settings': JSON.stringify({ccUser: 'alice', liUser: 'alice'}),
    'chess-viewer-games-v1': JSON.stringify({
      chesscom: [{key: 'cc', userToMove: false}], lichess: []
    })
  };
  const listeners = {};
  const timers = [];
  const payloads = [];
  global.localStorage = {
    getItem: function(key) { return data[key] || null; },
    setItem: function(key, value) { data[key] = value; }
  };
  global.Pebble = {
    addEventListener: function(name, callback) { listeners[name] = callback; },
    sendAppMessage: function(payload, success) { payloads.push(payload); success(); }
  };
  const clayPath = require.resolve('@rebble/clay');
  require.cache[clayPath] = {id: clayPath, filename: clayPath, loaded: true,
    exports: function() {}};
  const chesscom = require('../../src/pkjs/sources/chesscom');
  const lichess = require('../../src/pkjs/sources/lichess');
  const timeline = require('../../src/pkjs/timeline');
  const originalCC = chesscom.fetchGames;
  const originalLI = lichess.fetchGames;
  const originalTimeline = timeline.sync;
  const originalTimeout = global.setTimeout;
  const originalClear = global.clearTimeout;
  const originalNow = Date.now;
  let time = 1000000;
  let ccCalls = 0;
  let liCalls = 0;
  try {
    Date.now = function() { return time; };
    global.setTimeout = function(callback, delay) {
      const timer = {callback: callback, delay: delay};
      timers.push(timer);
      return timer;
    };
    global.clearTimeout = function() {};
    chesscom.fetchGames = function() {
      ccCalls++;
      return Promise.reject({code: 'RATE_LIMIT', retryAfter: 120000});
    };
    lichess.fetchGames = function() { liCalls++; return Promise.resolve([]); };
    timeline.sync = function() { return Promise.resolve(); };
    const app = require('../../src/pkjs/index');
    assert.equal(app.nextPollDelay(), 10000);
    listeners.appmessage({payload: {MSG: 1, PROTO: 1, CAPACITY: 1}});
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ccCalls, 1);
    assert.equal(liCalls, 1);
    assert.equal(timers[timers.length - 1].delay, 10000);
    time += 10000;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ccCalls, 1);
    assert.equal(liCalls, 2);
    chesscom.fetchGames = function() {
      ccCalls++;
      return Promise.resolve([{key: 'cc', userToMove: false}]);
    };
    time += 110000;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ccCalls, 2);
    time += 10000;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ccCalls, 2);
    time += 20000;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ccCalls, 3);
    time += 15000;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ccCalls, 4);
    time += 15000;
    chesscom.fetchGames = function(username, includeArchive, onRateLimit) {
      ccCalls++;
      onRateLimit({code: 'RATE_LIMIT', retryAfter: 120000});
      return Promise.resolve([{key: 'changed', userToMove: false, board: new Array(32).fill(1)}]);
    };
    payloads.length = 0;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ccCalls, 5);
    assert.ok(payloads.some(function(payload) {
      return payload.MSG === 3 && payload.BOARD[0] === 1;
    }));
    time += 10000;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ccCalls, 5);
  } finally {
    chesscom.fetchGames = originalCC;
    lichess.fetchGames = originalLI;
    timeline.sync = originalTimeline;
    global.setTimeout = originalTimeout;
    global.clearTimeout = originalClear;
    Date.now = originalNow;
    delete require.cache[clayPath];
    delete require.cache[require.resolve('../../src/pkjs/index')];
    delete global.localStorage;
    delete global.Pebble;
  }
});

test('polls empty, own-turn, and live game lists at their intended cadence', async function() {
  const data = {
    'chess-viewer-settings': JSON.stringify({liUser: 'alice'}),
    'chess-viewer-games-v1': JSON.stringify({chesscom: [], lichess: []})
  };
  const listeners = {};
  const timers = [];
  global.localStorage = {
    getItem: function(key) { return data[key] || null; },
    setItem: function(key, value) { data[key] = value; }
  };
  global.Pebble = {
    addEventListener: function(name, callback) { listeners[name] = callback; },
    sendAppMessage: function(payload, success) { success(); }
  };
  const clayPath = require.resolve('@rebble/clay');
  require.cache[clayPath] = {id: clayPath, filename: clayPath, loaded: true,
    exports: function() {}};
  const lichess = require('../../src/pkjs/sources/lichess');
  const timeline = require('../../src/pkjs/timeline');
  const originalFetch = lichess.fetchGames;
  const originalTimeline = timeline.sync;
  const originalTimeout = global.setTimeout;
  const originalClear = global.clearTimeout;
  let games = [];
  try {
    global.setTimeout = function(callback, delay) {
      const timer = {callback: callback, delay: delay};
      timers.push(timer);
      return timer;
    };
    global.clearTimeout = function() {};
    lichess.fetchGames = function() { return Promise.resolve(games); };
    timeline.sync = function() { return Promise.resolve(); };
    const app = require('../../src/pkjs/index');
    assert.equal(app.nextPollDelay(), 10000);
    listeners.appmessage({payload: {MSG: 1, PROTO: 1, CAPACITY: 1}});
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(timers[timers.length - 1].delay, 10000);
    games = [{key: 'one', board: new Array(32).fill(0), userToMove: true}];
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(timers[timers.length - 1].delay, 10000);
    games = [Object.assign({}, games[0], {live: true})];
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(timers[timers.length - 1].delay, 5000);
    games = [Object.assign({}, games[0], {ended: true})];
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(timers[timers.length - 1].delay, 10000);
  } finally {
    lichess.fetchGames = originalFetch;
    timeline.sync = originalTimeline;
    global.setTimeout = originalTimeout;
    global.clearTimeout = originalClear;
    delete require.cache[clayPath];
    delete require.cache[require.resolve('../../src/pkjs/index')];
    delete global.localStorage;
    delete global.Pebble;
  }
});

test('publishes ongoing Lichess games and retries a failed finished lookup after cooldown', async function() {
  const data = {
    'chess-viewer-settings': JSON.stringify({liUser: 'alice'}),
    'chess-viewer-games-v1': JSON.stringify({
      chesscom: [], lichess: [{key: 'lichess:old', ended: true, board: new Array(32).fill(0)}]
    })
  };
  const listeners = {};
  const timers = [];
  const payloads = [];
  global.localStorage = {
    getItem: function(key) { return data[key] || null; },
    setItem: function(key, value) { data[key] = value; }
  };
  global.Pebble = {
    addEventListener: function(name, callback) { listeners[name] = callback; },
    sendAppMessage: function(payload, success) { payloads.push(payload); success(); }
  };
  const clayPath = require.resolve('@rebble/clay');
  require.cache[clayPath] = {id: clayPath, filename: clayPath, loaded: true,
    exports: function() {}};
  const net = require('../../src/pkjs/net');
  const timeline = require('../../src/pkjs/timeline');
  const originalRequest = net.request;
  const originalTimeline = timeline.sync;
  const originalTimeout = global.setTimeout;
  const originalClear = global.clearTimeout;
  const originalNow = Date.now;
  let time = 1000000;
  let ongoingCalls = 0;
  let finishedCalls = 0;
  const raw = {
    id: 'new', variant: 'standard',
    lastFen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    moves: '1. e4',
    players: {white: {user: {name: 'Alice'}}, black: {user: {name: 'Bob'}}}
  };
  try {
    Date.now = function() { return time; };
    global.setTimeout = function(callback, delay) {
      const timer = {callback: callback, delay: delay};
      timers.push(timer);
      return timer;
    };
    global.clearTimeout = function() {};
    net.request = function(url) {
      if (url.indexOf('ongoing=true') >= 0) {
        ongoingCalls++;
        return Promise.resolve({body: JSON.stringify(raw)});
      }
      finishedCalls++;
      if (finishedCalls === 1) return Promise.reject({code: 'RATE_LIMIT', retryAfter: 120000});
      if (finishedCalls === 2) return Promise.reject({code: 'NETWORK_ERROR'});
      return Promise.resolve({body: JSON.stringify(Object.assign({}, raw, {id: 'finished'}))});
    };
    timeline.sync = function() { return Promise.resolve(); };
    const protocol = require('../../src/pkjs/protocol');
    require('../../src/pkjs/index');
    listeners.appmessage({payload: {MSG: 1, PROTO: 1, CAPACITY: 5}});
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ongoingCalls, 1);
    assert.equal(finishedCalls, 1);
    assert.equal(timers[timers.length - 1].delay, 120000);
    assert.ok(payloads.some(function(payload) {
      return payload.MSG === 3 && payload.GAME_ID === protocol.hashKey('lichess:new');
    }));
    assert.ok(payloads.some(function(payload) { return payload.MSG === 6 && payload.STATUS === 2; }));
    let saved = JSON.parse(data['chess-viewer-games-v1']).lichess;
    assert.deepEqual(saved.map(function(game) { return game.key; }), ['lichess:new', 'lichess:old']);

    time += 10000;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ongoingCalls, 1);
    assert.equal(finishedCalls, 1);
    assert.equal(timers[timers.length - 1].delay, 110000);

    time += 110000;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ongoingCalls, 2);
    assert.equal(finishedCalls, 2);
    assert.equal(timers[timers.length - 1].delay, 60000);

    time += 60000;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ongoingCalls, 3);
    assert.equal(finishedCalls, 3);
    saved = JSON.parse(data['chess-viewer-games-v1']).lichess;
    assert.deepEqual(saved.map(function(game) { return game.key; }),
      ['lichess:new', 'lichess:finished', 'lichess:old']);

    time += timers[timers.length - 1].delay;
    timers[timers.length - 1].callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ongoingCalls, 4);
    assert.equal(finishedCalls, 3);
  } finally {
    net.request = originalRequest;
    timeline.sync = originalTimeline;
    global.setTimeout = originalTimeout;
    global.clearTimeout = originalClear;
    Date.now = originalNow;
    delete require.cache[clayPath];
    delete require.cache[require.resolve('../../src/pkjs/index')];
    delete global.localStorage;
    delete global.Pebble;
  }
});
