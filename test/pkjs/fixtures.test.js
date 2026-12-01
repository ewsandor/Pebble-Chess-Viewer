'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fixtures = require('../../src/pkjs/fixtures');

test('fixture mode supplies standard, Chess960, and lichess games', function() {
  assert.equal(fixtures.chesscom.length, 5);
  assert.equal(fixtures.lichess.length, 1);
  assert.equal(fixtures.chesscom[0].variant, 'standard');
  assert.equal(fixtures.chesscom[1].variant, 'chess960');
  assert.equal(fixtures.lichess[0].source, 'lichess');
  assert.equal(fixtures.chesscom[0].userToMove, true);
  assert.ok(fixtures.chesscom[0].moves.endsWith('5. O-O'));
  assert.equal(fixtures.chesscom[2].userToMove, false);
});
