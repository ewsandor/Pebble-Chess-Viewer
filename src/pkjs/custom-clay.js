'use strict';

module.exports = function() {
  var config = this;
  config.on(config.EVENTS.AFTER_BUILD, function() {
    var pin = config.getItemByMessageKey('PIN_ENABLE');
    function updateReminders() {
      ['REMIND_1D', 'REMIND_1H', 'REMIND_10M'].forEach(function(key) {
        var reminder = config.getItemByMessageKey(key);
        if (pin.get()) reminder.show();
        else reminder.hide();
      });
    }
    updateReminders();
    pin.on('change', updateReminders);
  });
};
