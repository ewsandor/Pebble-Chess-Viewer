'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const timeline = require('../../src/pkjs/timeline');

test('selects the earliest future deadline for a game where the user must move', function() {
  const deadline = Math.floor(Date.now() / 1000) + 10000;
  const game = {key: 'due', deadline: deadline, userToMove: true, ended: false};
  const later = {key: 'later', deadline: deadline + 60, userToMove: true, ended: false};
  const opponentTurn = {key: 'opponent', deadline: deadline - 10,
    userToMove: false, ended: false};

  assert.equal(timeline.nextTarget([later, opponentTurn, game], {pinEnable: true}), game);
  assert.equal(timeline.nextTarget([game], {pinEnable: false}), null);
});

test('includes only enabled future reminders in the timeline pin', function() {
  const now = Math.floor(Date.now() / 1000);
  const pin = timeline.makePin({
    key: 'due',
    deadline: now + 2 * 86400,
    opponent: 'Opponent',
    tcLabel: 'Correspondence 3d',
    moves: '1.e4'
  }, [{userToMove: true, deadline: now + 2 * 86400, ended: false}], {
    remind1d: true,
    remind1h: false,
    remind10m: true
  });

  assert.equal(pin.id, 'chessviewer-next');
  assert.equal(pin.layout.title, 'Your move vs Opponent');
  assert.equal(pin.reminders.length, 2);
});
