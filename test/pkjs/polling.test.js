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
  const originalFinished = lichess.fetchFinished;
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
    lichess.fetchFinished = function() { return Promise.resolve([]); };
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
    lichess.fetchFinished = originalFinished;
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
  const originalFinished = lichess.fetchFinished;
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
    lichess.fetchFinished = function() { return Promise.resolve([]); };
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
    lichess.fetchFinished = originalFinished;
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

function startupHarness(settings, cached) {
  const data = {
    'chess-viewer-settings': JSON.stringify(settings),
    'chess-viewer-games-v1': JSON.stringify(cached)
  };
  const listeners = {};
  const timers = [];
  const payloads = [];
  const clayPath = require.resolve('@rebble/clay');
  const chesscom = require('../../src/pkjs/sources/chesscom');
  const lichess = require('../../src/pkjs/sources/lichess');
  const timeline = require('../../src/pkjs/timeline');
  const original = {
    cc: chesscom.fetchGames, li: lichess.fetchGames, timeline: timeline.sync,
    ratings: chesscom.fillRatings, archive: chesscom.fetchArchive,
    finished: lichess.fetchFinished,
    timeout: global.setTimeout, clear: global.clearTimeout
  };
  global.localStorage = {
    getItem: function(key) { return data[key] || null; },
    setItem: function(key, value) { data[key] = value; }
  };
  global.Pebble = {
    addEventListener: function(name, callback) { listeners[name] = callback; },
    sendAppMessage: function(payload, success) { payloads.push(payload); success(); }
  };
  require.cache[clayPath] = {id: clayPath, filename: clayPath, loaded: true,
    exports: function() {
      this.setSettings = function() {};
      this.getSettings = function(response) { return JSON.parse(response); };
    }};
  global.setTimeout = function(callback, delay) {
    const timer = {callback: callback, delay: delay, cleared: false};
    timers.push(timer);
    return timer;
  };
  global.clearTimeout = function(timer) { timer.cleared = true; };
  timeline.sync = function() { return Promise.resolve(); };
  chesscom.fillRatings = function(games) { return Promise.resolve(games); };
  chesscom.fetchArchive = function() { return Promise.resolve([]); };
  lichess.fetchFinished = function() { return Promise.resolve([]); };
  return {
    chesscom: chesscom, lichess: lichess, listeners: listeners, timers: timers,
    payloads: payloads, data: data,
    start: function() {
      require('../../src/pkjs/index');
      listeners.appmessage({payload: {MSG: 1, PROTO: 1, CAPACITY: 5}});
    },
    cleanup: function() {
      chesscom.fetchGames = original.cc;
      lichess.fetchGames = original.li;
      chesscom.fillRatings = original.ratings;
      chesscom.fetchArchive = original.archive;
      lichess.fetchFinished = original.finished;
      timeline.sync = original.timeline;
      global.setTimeout = original.timeout;
      global.clearTimeout = original.clear;
      delete require.cache[clayPath];
      delete require.cache[require.resolve('../../src/pkjs/index')];
      delete global.localStorage;
      delete global.Pebble;
    }
  };
}

function startupGame(key, userToMove, deadline) {
  return {key: key, userToMove: userToMove, deadline: deadline, period: 86400,
    flags: userToMove ? 2 : 0, board: new Array(32).fill(0)};
}

function sentOrder(payloads) {
  const order = payloads.filter(function(payload) { return payload.MSG === 5; }).pop();
  if (!order) return null;
  const bytes = Buffer.from(order.ORDER);
  const ids = [];
  for (let i = 0; i < bytes.length; i += 4) ids.push(bytes.readUInt32LE(i));
  return ids;
}

test('startup waits for refreshed games before sending the first sorted order', async function() {
  const h = startupHarness({ccUser: 'alice', liUser: 'alice'}, {
    chesscom: [startupGame('cc', true, 100)], lichess: [startupGame('li', false, 200)]
  });
  const protocol = require('../../src/pkjs/protocol');
  let resolveCC, resolveLI;
  const revalidated = [];
  try {
    h.chesscom.fetchGames = function(user, archive, callback, revalidate) {
      revalidated.push(revalidate);
      return new Promise(function(resolve) { resolveCC = resolve; });
    };
    h.lichess.fetchGames = function(user, finished, callback, revalidate) {
      revalidated.push(revalidate);
      return new Promise(function(resolve) { resolveLI = resolve; });
    };
    h.start();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.deepEqual(revalidated, [true, true]);
    assert.equal(sentOrder(h.payloads), null);
    resolveLI([startupGame('li', true, 200)]);
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(sentOrder(h.payloads), null);
    resolveCC([startupGame('cc', false, 100)]);
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.deepEqual(sentOrder(h.payloads), [protocol.hashKey('li'), protocol.hashKey('cc')]);
    assert.equal(h.payloads.filter(function(payload) { return payload.MSG === 5; }).length, 1);
    assert.ok(h.timers.find(function(timer) { return timer.delay === 10000 && timer.cleared; }));
  } finally {
    h.cleanup();
  }
});

test('startup publishes fresh active games while ratings and history load, without overwriting newer polls', async function() {
  const h = startupHarness({ccUser: 'alice', liUser: 'alice'}, {
    chesscom: [startupGame('cc', true, 100)], lichess: [startupGame('li', false, 200)]
  });
  const protocol = require('../../src/pkjs/protocol');
  let resolveRatings, resolveArchive, resolveFinished;
  let ccCalls = 0;
  let liCalls = 0;
  const calls = [];
  try {
    h.chesscom.fetchGames = function(user, history, callback, revalidate, skipRatings) {
      calls.push(['cc', history, revalidate, skipRatings]);
      ccCalls++;
      return Promise.resolve([Object.assign(startupGame('cc', ccCalls > 1, 100), {
        opponentId: 'bob', ratingCategory: 'chess_daily',
        userRating: ccCalls > 1 ? 1800 : 0, oppRating: 0
      })]);
    };
    h.lichess.fetchGames = function(user, history, callback, revalidate) {
      calls.push(['li', history, revalidate]);
      liCalls++;
      return Promise.resolve([startupGame('li', liCalls === 1, 200)]);
    };
    h.chesscom.fillRatings = function(games) {
      return new Promise(function(resolve) {
        resolveRatings = function() {
          games[0].userRating = 1500;
          games[0].oppRating = 1600;
          resolve(games);
        };
      });
    };
    h.chesscom.fetchArchive = function() {
      return new Promise(function(resolve) { resolveArchive = resolve; });
    };
    h.lichess.fetchFinished = function() {
      return new Promise(function(resolve) { resolveFinished = resolve; });
    };
    h.start();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.deepEqual(calls, [['cc', false, true, true], ['li', false, true]]);
    assert.deepEqual(sentOrder(h.payloads), [protocol.hashKey('li'), protocol.hashKey('cc')]);
    assert.ok(resolveRatings && resolveFinished);

    const poll = h.timers.find(function(timer) { return timer.delay === 10000 && !timer.cleared; });
    poll.callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.deepEqual(calls.slice(2), [['cc', false, undefined, false], ['li', false, undefined]]);
    assert.deepEqual(sentOrder(h.payloads), [protocol.hashKey('cc'), protocol.hashKey('li')]);

    resolveRatings();
    resolveFinished([Object.assign(startupGame('li-ended', false, 0), {ended: true, flags: 4})]);
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.ok(resolveArchive);
    resolveArchive([Object.assign(startupGame('cc-ended', false, 0), {ended: true, flags: 4})]);
    await new Promise(function(resolve) { setImmediate(resolve); });
    const saved = JSON.parse(h.data['chess-viewer-games-v1']);
    assert.deepEqual(saved.chesscom.map(function(game) { return game.key; }), ['cc', 'cc-ended']);
    assert.deepEqual(saved.lichess.map(function(game) { return game.key; }), ['li', 'li-ended']);
    assert.equal(saved.chesscom[0].userToMove, true);
    assert.equal(saved.chesscom[0].userRating, 1800);
    assert.equal(saved.chesscom[0].oppRating, 1600);
    assert.equal(saved.lichess[0].userToMove, false);
  } finally {
    h.cleanup();
  }
});

test('discards startup history when the configured account changes', async function() {
  const h = startupHarness({liUser: 'alice'}, {chesscom: [], lichess: []});
  let resolveFinished;
  try {
    h.lichess.fetchGames = function(user) {
      return Promise.resolve([startupGame('lichess:' + user, true, 100)]);
    };
    h.lichess.fetchFinished = function() {
      return new Promise(function(resolve) { resolveFinished = resolve; });
    };
    h.start();
    await new Promise(function(resolve) { setImmediate(resolve); });
    h.listeners.webviewclosed({response: JSON.stringify({LI_USER: 'bob'})});
    await new Promise(function(resolve) { setImmediate(resolve); });
    resolveFinished([Object.assign(startupGame('lichess:alice-old', false, 0), {ended: true})]);
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.deepEqual(JSON.parse(h.data['chess-viewer-games-v1']).lichess.map(function(game) {
      return game.key;
    }), ['lichess:bob']);
  } finally {
    h.cleanup();
  }
});

test('startup timeout publishes completed sources and cached others, then accepts late updates', async function() {
  const h = startupHarness({ccUser: 'alice', liUser: 'alice'}, {
    chesscom: [startupGame('cc', true, 100)], lichess: [startupGame('li', false, 200)]
  });
  const protocol = require('../../src/pkjs/protocol');
  let resolveLI;
  try {
    h.chesscom.fetchGames = function() {
      return Promise.resolve([startupGame('cc', false, 100)]);
    };
    h.lichess.fetchGames = function() {
      return new Promise(function(resolve) { resolveLI = resolve; });
    };
    h.start();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(sentOrder(h.payloads), null);
    const timeout = h.timers.find(function(timer) { return timer.delay === 10000 && !timer.cleared; });
    assert.ok(timeout);
    timeout.callback();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.deepEqual(sentOrder(h.payloads), [protocol.hashKey('cc'), protocol.hashKey('li')]);
    assert.equal(h.payloads.find(function(payload) {
      return payload.MSG === 3 && payload.GAME_ID === protocol.hashKey('cc');
    }).FLAGS, 0);
    resolveLI([startupGame('li', true, 200)]);
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.deepEqual(sentOrder(h.payloads), [protocol.hashKey('li'), protocol.hashKey('cc')]);
    assert.ok(h.timers.some(function(timer) { return timer !== timeout && timer.delay === 10000; }));
  } finally {
    h.cleanup();
  }
});

test('startup uses cached games for a failed source without waiting for the timeout', async function() {
  const h = startupHarness({ccUser: 'alice', liUser: 'alice'}, {
    chesscom: [startupGame('cc', true, 100)], lichess: [startupGame('li', false, 200)]
  });
  const protocol = require('../../src/pkjs/protocol');
  try {
    h.chesscom.fetchGames = function() { return Promise.reject({code: 'NETWORK_ERROR'}); };
    h.lichess.fetchGames = function() { return Promise.resolve([startupGame('li', true, 50)]); };
    h.start();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.deepEqual(sentOrder(h.payloads), [protocol.hashKey('li'), protocol.hashKey('cc')]);
    assert.ok(h.timers.find(function(timer) { return timer.delay === 10000 && timer.cleared; }));
    assert.ok(h.payloads.some(function(payload) { return payload.MSG === 6 && payload.STATUS === 2; }));
  } finally {
    h.cleanup();
  }
});

test('startup does not query an unconfigured service', async function() {
  const h = startupHarness({ccUser: 'alice', liUser: ''}, {chesscom: [], lichess: []});
  let ccCalls = 0;
  let liCalls = 0;
  try {
    h.chesscom.fetchGames = function() { ccCalls++; return Promise.resolve([]); };
    h.lichess.fetchGames = function() { liCalls++; return Promise.resolve([]); };
    h.start();
    await new Promise(function(resolve) { setImmediate(resolve); });
    assert.equal(ccCalls, 1);
    assert.equal(liCalls, 0);
  } finally {
    h.cleanup();
  }
});
