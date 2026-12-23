'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const timeline = require('../../src/pkjs/timeline');
const store = require('../../src/pkjs/store');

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
  assert.equal(pin.layout.tinyIcon, 'system://images/ALARM_CLOCK');
  for (const reminder of pin.reminders) {
    assert.equal(reminder.layout.tinyIcon, pin.layout.tinyIcon);
  }
});

test('refreshes an existing pin when its icon changes and then avoids duplicate inserts', async function() {
  const data = {};
  const inserted = [];
  global.localStorage = {
    getItem: function(key) { return data[key] || null; },
    setItem: function(key, value) { data[key] = value; }
  };
  global.Pebble = {
    insertTimelinePin: function(pin) { inserted.push(pin); }
  };
  const settings = {pinEnable: true, remind1d: true, remind1h: true, remind10m: true};
  const game = {key: 'due', deadline: Math.floor(Date.now() / 1000) + 2 * 86400,
    userToMove: true, ended: false, opponent: 'Opponent'};
  try {
    store.savePinTarget({key: game.key, deadline: game.deadline, enabled: true,
      remind1d: true, remind1h: true, remind10m: true});
    await timeline.sync([game], settings);
    await timeline.sync([game], settings);
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].layout.tinyIcon, 'system://images/ALARM_CLOCK');
    assert.equal(store.loadPinTarget().icon, 'system://images/ALARM_CLOCK');
  } finally {
    delete global.localStorage;
    delete global.Pebble;
  }
});
