'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const customClay = require('../../src/pkjs/custom-clay');
const clayConfig = require('../../src/pkjs/config.json');
const clayUtils = require('@rebble/clay/src/scripts/lib/utils');

test('status bar screens have their own section and distinct clock toggles', function() {
  const section = clayConfig.find(function(item) {
    return item.items && item.items.some(function(child) {
      return child.type === 'heading' && child.defaultValue === 'Status bar';
    });
  });
  assert.ok(section);
  assert.equal(section.type, 'section');
  assert.deepEqual(section.capabilities, ['NOT_PLATFORM_CHALK']);
  for (const platform of ['aplite', 'basalt', 'chalk', 'diorite', 'emery', 'flint', 'gabbro']) {
    assert.equal(clayUtils.includesCapability({
      platform: platform, firmware: {major: 4, minor: 9}
    }, section.capabilities), platform !== 'chalk');
  }
  assert.equal(section.items.find(function(item) { return item.type === 'text'; }).defaultValue,
    'Choose which screens appear when cycling the status bar.');
  const toggles = section.items.filter(function(item) { return item.type === 'toggle'; });
  assert.deepEqual(toggles.map(function(item) { return item.messageKey; }),
    ['MODE_MOVES', 'MODE_CLOCKS', 'MODE_RATINGS', 'MODE_SOURCE', 'MODE_WALL_CLOCK']);
  assert.equal(toggles.find(function(item) { return item.messageKey === 'MODE_CLOCKS'; }).label,
    'Game clocks');
  const wallClock = toggles.find(function(item) { return item.messageKey === 'MODE_WALL_CLOCK'; });
  assert.equal(wallClock.label, 'Wall clock');
  assert.equal(wallClock.defaultValue, true);
});

test('Clay offers animations only on devices with animated navigation', function() {
  const animation = clayConfig.flatMap(function(section) {
    return section.items || [];
  }).find(function(item) { return item.messageKey === 'ANIMATIONS'; });
  for (const platform of ['aplite', 'basalt', 'chalk', 'diorite', 'emery', 'flint', 'gabbro']) {
    assert.equal(clayUtils.includesCapability({
      platform: platform, firmware: {major: 4, minor: 9}
    }, animation.capabilities), platform !== 'aplite');
  }
});

test('saving on Chalk preserves hidden status selections for the next configuration', function() {
  const data = {
    'chess-viewer-settings': JSON.stringify({
      modeMoves: false, modeClocks: true, modeRatings: false,
      modeSource: true, modeWallClock: false
    })
  };
  const handlers = {};
  const clayPath = require.resolve('@rebble/clay');
  const indexPath = require.resolve('../../src/pkjs/index');
  const previousClay = require.cache[clayPath];
  const previousIndex = require.cache[indexPath];
  global.localStorage = {
    getItem: function(key) { return data[key] || null; },
    setItem: function(key, value) { data[key] = value; }
  };
  global.Pebble = {
    addEventListener: function(event, handler) { handlers[event] = handler; }
  };
  function FakeClay() {}
  FakeClay.prototype.getSettings = function(response) {
    const raw = JSON.parse(response);
    data['clay-settings'] = JSON.stringify(raw);
    return raw;
  };
  FakeClay.prototype.setSettings = function(values) {
    const saved = JSON.parse(data['clay-settings']);
    data['clay-settings'] = JSON.stringify(Object.assign(saved, values));
  };
  require.cache[clayPath] = {id: clayPath, filename: clayPath, loaded: true, exports: FakeClay};
  delete require.cache[indexPath];
  try {
    require(indexPath);
    handlers.webviewclosed({response: JSON.stringify({THEME: {value: '1'}})});
    const saved = JSON.parse(data['clay-settings']);
    assert.deepEqual(
      [saved.MODE_MOVES, saved.MODE_CLOCKS, saved.MODE_RATINGS, saved.MODE_SOURCE, saved.MODE_WALL_CLOCK],
      [false, true, false, true, false]
    );
    assert.equal(JSON.parse(data['chess-viewer-settings']).theme, 1);
    handlers.webviewclosed({response: JSON.stringify({MODE_WALL_CLOCK: {value: true}})});
    assert.equal(JSON.parse(data['clay-settings']).MODE_WALL_CLOCK, true);
    assert.equal(JSON.parse(data['chess-viewer-settings']).modeWallClock, true);
  } finally {
    if (previousClay) require.cache[clayPath] = previousClay;
    else delete require.cache[clayPath];
    if (previousIndex) require.cache[indexPath] = previousIndex;
    else delete require.cache[indexPath];
    delete global.localStorage;
    delete global.Pebble;
  }
});

test('reminders follow the timeline toggle without losing their selections', function() {
  let enabled = false;
  let onChange;
  const reminders = [true, false, true].map(function(value) {
    return {
      value: value,
      visible: true,
      show: function() { this.visible = true; },
      hide: function() { this.visible = false; }
    };
  });
  const keys = ['REMIND_1D', 'REMIND_1H', 'REMIND_10M'];
  customClay.call({
    EVENTS: {AFTER_BUILD: 'built'},
    on: function(event, callback) { callback(); },
    getItemByMessageKey: function(key) {
      if (key === 'PIN_ENABLE') {
        return {
          get: function() { return enabled; },
          on: function(event, callback) { onChange = callback; }
        };
      }
      return reminders[keys.indexOf(key)];
    }
  });
  assert.deepEqual(reminders.map(function(item) { return item.visible; }), [false, false, false]);
  enabled = true;
  onChange();
  assert.deepEqual(reminders.map(function(item) { return item.visible; }), [true, true, true]);
  enabled = false;
  onChange();
  assert.deepEqual(reminders.map(function(item) { return item.visible; }), [false, false, false]);
  assert.deepEqual(reminders.map(function(item) { return item.value; }), [true, false, true]);
});
