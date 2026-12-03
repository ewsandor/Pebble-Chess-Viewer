'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const protocol = require('../../src/pkjs/protocol');
const store = require('../../src/pkjs/store');

test('wall clock defaults on for existing settings and can be disabled independently', async function() {
  const data = {};
  global.localStorage = {
    getItem: function(key) { return data[key] || null; },
    setItem: function(key, value) { data[key] = value; }
  };
  const payloads = [];
  global.Pebble = {
    sendAppMessage: function(payload, success) { payloads.push(payload); success(); }
  };
  try {
    data['chess-viewer-settings'] = JSON.stringify({modeClocks: false});
    assert.equal(store.loadSettings().modeWallClock, true);
    await protocol.sendSettings(store.loadSettings());
    store.saveSettings(Object.assign({}, store.loadSettings(), {modeWallClock: false}));
    assert.equal(store.loadSettings().modeWallClock, false);
    await protocol.sendSettings(store.loadSettings());
    delete data['chess-viewer-settings'];
    data['clay-settings'] = JSON.stringify({MODE_WALL_CLOCK: {value: false}});
    assert.equal(store.loadSettings().modeWallClock, false);
    await protocol.sendSettings(store.DEFAULTS);
    assert.deepEqual(payloads.map(function(payload) { return payload.STATUS_MODES; }), [29, 13, 31]);
  } finally {
    delete global.localStorage;
    delete global.Pebble;
  }
});

test('animation settings default on, survive storage, and encode disabled explicitly', async function() {
  const data = {};
  global.localStorage = {
    getItem: function(key) { return data[key] || null; },
    setItem: function(key, value) { data[key] = value; }
  };
  const payloads = [];
  global.Pebble = {
    sendAppMessage: function(payload, success) { payloads.push(payload); success(); }
  };
  try {
    assert.equal(store.loadSettings().animations, true);
    data['clay-settings'] = JSON.stringify({ANIMATIONS: {value: false}});
    assert.equal(store.loadSettings().animations, false);
    store.saveSettings(Object.assign({}, store.DEFAULTS, {animations: false}));
    const disabled = store.loadSettings();
    assert.equal(disabled.animations, false);
    await protocol.sendSettings(disabled);
    await protocol.sendSettings(store.DEFAULTS);
    await protocol.sendSettings({});
    assert.deepEqual(payloads.map(function(payload) { return payload.ANIMATIONS; }), [0, 1, 1]);
  } finally {
    delete global.localStorage;
    delete global.Pebble;
  }
});

test('keeps game identifiers in the positive signed 32-bit range', function() {
  const id = protocol.hashKey('lichess:fixture-live');
  assert.ok(id > 0);
  assert.ok(id <= 0x7fffffff);
});

test('encodes a game payload with bounded strings and little-endian fields', function() {
  const payload = protocol.upsertPayload({
    key: 'chesscom:123',
    board: new Array(32).fill(0),
    lastFrom: 1,
    lastTo: 63,
    flags: 3,
    deadline: 0x12345678,
    period: 259200,
    userClock: 86400,
    opponentClock: 3600,
    userRating: 1500,
    oppRating: 1600,
    opponent: 'A very long opponent name that must be clipped',
    moves: '1.e4 1...e5',
    result: '',
    tcLabel: 'Lichess Correspondence 3d'
  });

  assert.equal(payload.MSG, protocol.MESSAGE.GAME_UPSERT);
  assert.equal(payload.LAST_SQ.length, 2);
  assert.deepEqual(payload.CLOCKS.slice(0, 4), [0x80, 0x51, 0x01, 0x00]);
  assert.deepEqual(payload.RATINGS.slice(0, 2), [0xdc, 0x05]);
  assert.equal(Buffer.byteLength(payload.OPPONENT, 'utf8') <= 25, true);
  assert.equal(payload.MOVES, '1.e4 1...e5');
});

test('only transfers changed watch payloads and resynchronizes a new watch session', async function() {
  const payloads = [];
  global.Pebble = {
    sendAppMessage: function(payload, success) { payloads.push(payload); success(); }
  };
  try {
    protocol.reset();
    protocol.setCapacity(1);
    const game = {key: 'test:1', board: new Array(32).fill(0), opponent: 'Alice', fen: 'old'};
    await protocol.syncGames([game], 1);
    assert.deepEqual(payloads.map(function(p) { return p.MSG; }), [3, 5]);
    payloads.length = 0;
    await protocol.syncGames([Object.assign({}, game, {fen: 'new', extra: 1})], 1);
    assert.equal(payloads.length, 0);
    const moved = Object.assign({}, game, {board: game.board.slice()});
    moved.board[0] = 1;
    await protocol.syncGames([moved], 1);
    assert.deepEqual(payloads.map(function(p) { return p.MSG; }), [3]);
    payloads.length = 0;
    protocol.reset();
    await protocol.syncGames([moved], 1);
    assert.deepEqual(payloads.map(function(p) { return p.MSG; }), [3, 5]);
    payloads.length = 0;
    await protocol.syncGames([Object.assign({}, game, {key: 'test:2'})], 1);
    assert.deepEqual(payloads.map(function(p) { return p.MSG; }), [4, 3, 5]);
  } finally {
    protocol.reset();
    delete global.Pebble;
  }
});

test('ignores the running live clock snapshot but transfers meaningful game changes', async function() {
  const payloads = [];
  global.Pebble = {
    sendAppMessage: function(payload, success) { payloads.push(payload); success(); }
  };
  try {
    protocol.reset();
    protocol.setCapacity(1);
    let game = {key: 'live:1', board: new Array(32).fill(0), flags: 18,
      deadline: 1200, userClock: 100, opponentClock: 200, opponent: 'Alice'};
    await protocol.syncGames([game], 1);
    payloads.length = 0;
    game = Object.assign({}, game, {userClock: 90});
    await protocol.syncGames([game], 1);
    assert.equal(payloads.length, 0);
    game = Object.assign({}, game, {opponentClock: 190});
    await protocol.syncGames([game], 1);
    assert.deepEqual(payloads.map(function(p) { return p.MSG; }), [3]);
    payloads.length = 0;
    game = Object.assign({}, game, {flags: 16, deadline: 1300});
    await protocol.syncGames([game], 1);
    assert.deepEqual(payloads.map(function(p) { return p.MSG; }), [3]);
    payloads.length = 0;
    game = Object.assign({}, game, {opponentClock: 180});
    await protocol.syncGames([game], 1);
    assert.equal(payloads.length, 0);
    game = Object.assign({}, game, {deadline: 1301});
    await protocol.syncGames([game], 1);
    assert.deepEqual(payloads.map(function(p) { return p.MSG; }), [3]);
    payloads.length = 0;
    game = Object.assign({}, game, {flags: 20, result: '1-0'});
    await protocol.syncGames([game], 1);
    assert.deepEqual(payloads.map(function(p) { return p.MSG; }), [3]);
  } finally {
    protocol.reset();
    delete global.Pebble;
  }
});
