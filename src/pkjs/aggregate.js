'use strict';

function compareByOrderTime(a, b) {
  const aNoClock = !a.deadline || !a.period;
  const bNoClock = !b.deadline || !b.period;
  if (aNoClock !== bNoClock) return aNoClock ? 1 : -1;
  const timeOrder = (a.deadline || 0) - (b.deadline || 0);
  return timeOrder || a.key.localeCompare(b.key);
}

function sortGames(games, now) {
  const ongoing = games.filter(function(game) { return !game.ended; });
  const ended = games.filter(function(game) { return game.ended; })
    .sort(function(a, b) {
      return (b.endTime || 0) - (a.endTime || 0) || a.key.localeCompare(b.key);
    });
  const recent = ended.filter(function(game) {
    return (now - (game.endTime || 0)) <= 86400;
  });
  if (ended.length && recent.indexOf(ended[0]) < 0) recent.push(ended[0]);

  const userTurn = ongoing.filter(function(game) { return game.userToMove; }).sort(compareByOrderTime);
  const opponentTurn = ongoing.filter(function(game) { return !game.userToMove; }).sort(compareByOrderTime);
  return userTurn.concat(opponentTurn, recent);
}

function prepare(games, capacity, now) {
  const unique = {};
  games.forEach(function(game) {
    if (game && game.key && !unique[game.key]) unique[game.key] = game;
  });
  const sorted = sortGames(Object.keys(unique).map(function(key) { return unique[key]; }),
                           now || Math.floor(Date.now() / 1000));
  const limit = Math.max(0, Number(capacity) || 0);
  return {
    all: sorted,
    visible: sorted.slice(0, limit),
    total: sorted.length
  };
}

module.exports = {
  compareByOrderTime: compareByOrderTime,
  sortGames: sortGames,
  prepare: prepare
};
