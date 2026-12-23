'use strict';

const store = require('./store');

const PIN_ID = 'chessviewer-next';
// The phone app only accepts system icons for local pins; others show as a flag.
// Use app://images/CHESS_KNIGHT once it supports published icons:
// https://github.com/coredevices/mobileapp/issues/275
const PIN_ICON = 'system://images/ALARM_CLOCK';
const REMINDERS = [
  {key: 'remind1d', offset: 86400, title: 'Chess move due in 1 day'},
  {key: 'remind1h', offset: 3600, title: 'Chess move due in 1 hour'},
  {key: 'remind10m', offset: 600, title: 'Chess move due in 10 minutes'}
];

function callPinApi(methodName, argument) {
  return new Promise(function(resolve, reject) {
    try {
      if (!Pebble || typeof Pebble[methodName] !== 'function') {
        reject(new Error(methodName + ' is unavailable in this Pebble app'));
        return;
      }
      const result = Pebble[methodName](argument);
      if (result && typeof result.then === 'function') {
        result.then(resolve, reject);
      } else {
        resolve();
      }
    } catch (error) {
      reject(error);
    }
  });
}

function nextTarget(games, settings) {
  if (!settings.pinEnable) return null;
  const candidates = games.filter(function(game) {
    return !game.ended && game.userToMove && game.deadline &&
      game.deadline > Math.floor(Date.now() / 1000);
  }).sort(function(a, b) {
    return a.deadline - b.deadline || a.key.localeCompare(b.key);
  });
  return candidates.length ? candidates[0] : null;
}

function makePin(game, games, settings) {
  const deadline = Number(game.deadline);
  const now = Math.floor(Date.now() / 1000);
  const reminders = REMINDERS.filter(function(reminder) {
    return settings[reminder.key] && deadline - reminder.offset > now;
  }).map(function(reminder) {
    return {
      time: new Date((deadline - reminder.offset) * 1000).toISOString(),
      layout: {
        type: 'genericReminder',
        title: reminder.title,
        tinyIcon: PIN_ICON
      }
    };
  });
  const waiting = games.filter(function(item) {
    return !item.ended && item.userToMove && item.deadline;
  }).length;
  const bodyParts = [];
  if (game.moves) bodyParts.push(game.moves);
  bodyParts.push(waiting + (waiting === 1 ? ' game awaiting your move' : ' games awaiting your move'));
  return {
    id: PIN_ID,
    time: new Date(deadline * 1000).toISOString(),
    layout: {
      type: 'genericPin',
      title: 'Your move vs ' + game.opponent,
      subtitle: game.tcLabel,
      body: bodyParts.join('\n') + '\nUpdated ' + new Date(now * 1000).toISOString(),
      tinyIcon: PIN_ICON,
      lastUpdated: new Date(now * 1000).toISOString()
    },
    reminders: reminders
  };
}

function sync(games, settings) {
  const game = nextTarget(games, settings);
  const previous = store.loadPinTarget();
  if (!game) {
    if (!previous) return Promise.resolve();
    return callPinApi('deleteTimelinePin', PIN_ID).then(function() {
      store.clearPinTarget();
    }).catch(function(error) {
      console.error('Unable to delete timeline pin: ' + error.message);
    });
  }
  const target = {key: game.key, deadline: game.deadline, enabled: settings.pinEnable,
    remind1d: settings.remind1d, remind1h: settings.remind1h, remind10m: settings.remind10m,
    icon: PIN_ICON};
  if (JSON.stringify(target) === JSON.stringify(previous)) return Promise.resolve();
  return callPinApi('insertTimelinePin', makePin(game, games, settings)).then(function() {
    store.savePinTarget(target);
  }).catch(function(error) {
    console.error('Unable to update timeline pin: ' + error.message);
  });
}

module.exports = {
  sync: sync,
  nextTarget: nextTarget,
  makePin: makePin
};
