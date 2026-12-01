'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const aggregate = require('../../src/pkjs/aggregate');

test('sorts user-turn games first and filters ended games to the recent window', function() {
  const now = 2000000000;
  const games = [
    {key: 'opponent-turn', userToMove: false, deadline: now + 60, period: 86400},
    {key: 'user-later', userToMove: true, deadline: now + 120, period: 86400},
    {key: 'user-sooner', userToMove: true, deadline: now + 30, period: 86400},
    {key: 'no-clock', userToMove: false, deadline: null, period: null},
    {key: 'recent-ended', ended: true, endTime: now - 60},
    {key: 'old-ended', ended: true, endTime: now - 172800}
  ];

  const result = aggregate.prepare(games, 5, now);
  assert.deepEqual(result.all.map(function(game) { return game.key; }), [
    'user-sooner', 'user-later', 'opponent-turn', 'no-clock', 'recent-ended'
  ]);
  assert.equal(result.visible.length, 5);
  assert.equal(result.total, 5);
});

test('retains the single most recently ended game when it is outside the recent window', function() {
  const now = 2000000000;
  const result = aggregate.prepare([
    {key: 'old-ended', ended: true, endTime: now - 172800},
    {key: 'older-ended', ended: true, endTime: now - 259200}
  ], 5, now);

  assert.deepEqual(result.all.map(function(game) { return game.key; }), ['old-ended']);
});

test('deduplicates source games before applying watch capacity', function() {
  const game = {key: 'same', userToMove: true, deadline: 2000000100, period: 86400};
  const result = aggregate.prepare([game, game], 1, 2000000000);

  assert.equal(result.total, 1);
  assert.equal(result.visible.length, 1);
});
