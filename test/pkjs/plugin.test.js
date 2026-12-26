'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const plugin = require('../../src/plugin/index');

const NOW = 1800000000;
const MOVE = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

function chesscomGame(id, opponent, turn, moveBy, pgn) {
  return {url: 'https://www.chess.com/game/daily/' + id, fen: MOVE, pgn: pgn || '',
    rules: 'chess', time_control: '1/259200', time_class: 'daily', turn: turn, move_by: moveBy,
    white: {username: 'Alice'}, black: {username: opponent}};
}

const CHESSCOM = JSON.stringify({games: [
  chesscomGame(1, 'Waiting', 'black', NOW + 100),
  chesscomGame(2, 'Later', 'white', NOW + 2 * 86400, '1. e4'),
  chesscomGame(3, 'Sooner', 'white', NOW + 5 * 3600 + 10)
]});

const LICHESS = JSON.stringify({id: 'li1', variant: 'standard', lastFen: MOVE, moves: 'e4',
  daysPerTurn: 1, lastMoveAt: (NOW - 86400 + 12 * 60) * 1000,
  players: {white: {user: {name: 'Bob'}}, black: {user: {name: 'Alice'}}}});

// Runs one request the way the host does, with only fetch available for HTTP.
async function run(context, item, replies, settings, data) {
  const storage = data || {};
  if (settings) storage['chess-viewer-settings'] = JSON.stringify(settings);
  const requests = [];
  const writes = [];
  context.mock.method(Date, 'now', function() { return NOW * 1000; });
  global.localStorage = {
    getItem: function(key) { return storage[key] || null; },
    setItem: function(key, value) { writes.push(key); storage[key] = value; },
    removeItem: function(key) { writes.push(key); delete storage[key]; }
  };
  global.fetch = function(url, options) {
    requests.push({url: url, options: options});
    const reply = url.indexOf('lichess') >= 0 ? replies.lichess : replies.chesscom;
    if (reply instanceof Error) return Promise.reject(reply);
    return Promise.resolve({status: reply.status || 200, headers: {get: function() { return null; }},
      text: function() { return Promise.resolve(reply.body); }});
  };
  const result = {requests: requests, writes: writes, storage: storage};
  await plugin.handle({kind: 'source', category: 'chess', item: item}, {
    data: function(envelope) { result.envelope = envelope; },
    error: function(code, message) { result.error = {code: code, message: message}; }
  });
  return result;
}

const BOTH = {ccUser: 'Alice', liUser: 'Alice'};
const OK = {chesscom: {body: CHESSCOM}, lichess: {body: LICHESS}};

test('serves games with your turn first, then soonest deadline', async function(context) {
  const result = await run(context, 'game', OK, BOTH);
  const games = result.envelope.instances;
  assert.deepEqual(games.map(function(game) { return game.instanceId; }),
    ['lichess:li1', 'chesscom:3', 'chesscom:2', 'chesscom:1']);
  assert.deepEqual(games.map(function(game) { return game.properties.time_left.shortText.text; }),
    ['12m', '5h', '2d', '1m']);
  assert.deepEqual(games[2].properties.last_move,
    {shortText: {text: 'e4'}, longText: {text: '1. e4'}});
  assert.deepEqual(games[0].properties.name, {shortText: {text: 'Bob'}, longText: {text: 'Bob'}});
  assert.equal(games[0].properties.source.shortText.text, 'Lichess');
  assert.equal(games[0].properties.your_turn.boolean.value, true);
  assert.equal(games[3].properties.your_turn.boolean.value, false);
  assert.equal(games[1].properties.last_move, undefined);
  assert.equal(result.envelope.validUntilMs, NOW * 1000 + 300000);
  assert.equal(result.requests.length, 2);
  assert.deepEqual(result.writes, ['chess-viewer-plugin-v1']);
});

test('summarizes games and the next deadline of your turns', async function(context) {
  const properties = (await run(context, 'summary', OK, BOTH)).envelope.instances[0].properties;
  assert.equal(properties.active_games.numericValue.value, 4);
  assert.equal(properties.your_turn_games.shortText.text, '3');
  assert.equal(properties.next_deadline.timestamp.value, NOW + 12 * 60);
});

test('formats time left in hours up to two days', function() {
  assert.deepEqual([-5, 59 * 60, 3600, 47 * 3600, 48 * 3600 - 1, 48 * 3600].map(plugin.timeLeft),
    ['0m', '59m', '1h', '47h', '47h', '2d']);
});

test('guards every source with the plugin permission', function() {
  const declared = require('../../package.json').pebble.plugin;
  const names = declared.definesPermissions.map(function(permission) { return permission.name; });
  declared.sources.forEach(function(source) {
    assert.deepEqual(source.callerPermissions, names);
  });
});

test('asks for a username without making requests', async function(context) {
  const result = await run(context, 'summary', OK);
  assert.equal(result.error.code, 'PLUGIN_UNAVAILABLE');
  assert.equal(result.requests.length, 0);
  assert.deepEqual(result.writes, []);
});

test('serves the other source and recent cache when one fails', async function(context) {
  const broken = {chesscom: {body: CHESSCOM}, lichess: new TypeError('fetch failed')};
  const first = await run(context, 'game', broken, BOTH);
  assert.equal(first.envelope.instances.length, 3);
  const good = await run(context, 'game', OK, BOTH);
  const cached = await run(context, 'game', broken, BOTH, good.storage);
  assert.equal(cached.envelope.instances.length, 4);
});

test('reports an error when nothing can be served', async function(context) {
  const denied = new Error('blocked');
  denied.name = 'NotAllowedError';
  const result = await run(context, 'game', {chesscom: denied}, {ccUser: 'Alice'});
  assert.equal(result.error.code, 'PERMISSION_DENIED');
});

test('holds off a rate-limited source across requests', async function(context) {
  const limited = {chesscom: {status: 429, body: ''}};
  const first = await run(context, 'game', limited, {ccUser: 'Alice'});
  assert.equal(first.error.code, 'RATE_LIMITED');
  const second = await run(context, 'game', OK, null, first.storage);
  assert.equal(second.error.code, 'RATE_LIMITED');
  assert.equal(second.requests.length, 0);
});

// The phone drops any shape the manifest does not declare.
test('emits only declared properties and shapes, without finished games', async function() {
  const sources = require('../../package.json').pebble.plugin.sources;
  const fixtures = require('../../src/pkjs/fixtures');
  for (const source of sources) {
    let envelope;
    await plugin.handle({category: 'chess', item: source.items[0]}, {
      data: function(data) { envelope = data; }
    }, fixtures);
    assert.equal(envelope.instances.length, source.items[0] === 'summary' ? 1 : 4);
    envelope.instances.forEach(function(instance) {
      Object.keys(instance.properties).forEach(function(name) {
        Object.keys(instance.properties[name]).forEach(function(shape) {
          assert.ok(source.properties[name].indexOf(shape) >= 0, name + '.' + shape);
        });
      });
    });
  }
});
