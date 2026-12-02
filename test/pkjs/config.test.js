'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const customClay = require('../../src/pkjs/custom-clay');
const clayConfig = require('../../src/pkjs/config.json');
const clayUtils = require('@rebble/clay/src/scripts/lib/utils');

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
