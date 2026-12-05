'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const chesscom = require('../../src/pkjs/sources/chesscom');
const lichess = require('../../src/pkjs/sources/lichess');

const initialFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const afterE4Fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

test('normalizes a chess.com daily game with the configured player to move', function() {
  const game = chesscom.normalizeGame({
    url: 'https://www.chess.com/game/daily/12345',
    fen: afterE4Fen,
    pgn: '[Event "daily"]\n\n1. e4',
    rules: 'chess',
    time_control: '1/259200',
    time_class: 'daily',
    turn: 'black',
    move_by: 1890000000,
    white: {username: 'Alice', rating: 1200},
    black: {username: 'Bob', rating: 1400}
  }, 'bob', false);

  assert.equal(game.key, 'chesscom:12345');
  assert.equal(game.userWhite, false);
  assert.equal(game.userToMove, true);
  assert.equal(game.period, 259200);
  assert.equal(game.lastFrom, 52);
  assert.equal(game.lastTo, 36);
  assert.equal(game.opponent, 'Alice');
});

test('skips unsupported chess.com variants', function() {
  const game = chesscom.normalizeGame({
    url: 'https://www.chess.com/game/daily/12345',
    rules: 'bughouse',
    white: {username: 'Alice'},
    black: {username: 'Bob'}
  }, 'bob', false);

  assert.equal(game, null);
});

test('accepts Chess.com active-game player URLs for either configured color', function() {
  const raw = {
    url: 'https://www.chess.com/game/daily/12345',
    fen: afterE4Fen,
    pgn: '1. e4',
    time_control: '1/259200',
    time_class: 'daily',
    turn: 'black',
    move_by: 1890000000,
    white: 'https://api.chess.com/pub/player/alice',
    black: 'https://api.chess.com/pub/player/bob'
  };
  const black = chesscom.normalizeGame(raw, 'Bob', false);
  assert.equal(black.opponent, 'alice');
  assert.equal(black.userToMove, true);
  assert.equal(black.deadline, raw.move_by);
  assert.equal(black.userRating, 0);

  const white = chesscom.normalizeGame(raw, 'Alice', false);
  assert.equal(white.opponent, 'bob');
  assert.equal(white.userWhite, true);
  assert.equal(white.userToMove, false);
});

test('preserves the checked side independently of whose turn it is after a game ends', function() {
  const cases = [
    {fen: '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', san: 'Qg7#', whiteToMove: false},
    {fen: '8/8/8/8/8/6k1/6q1/7K w - - 0 1', san: 'Qg2#', whiteToMove: true}
  ];
  cases.forEach(function(item) {
    ['Alice', 'Bob'].forEach(function(user) {
      const cc = chesscom.normalizeGame({
        url: 'https://www.chess.com/game/daily/12345',
        fen: item.fen,
        pgn: item.san,
        white: {username: 'Alice'},
        black: {username: 'Bob'}
      }, user, true);
      const li = lichess.normalizeGame({
        id: 'mate',
        variant: 'standard',
        lastFen: item.fen,
        moves: item.san,
        players: {white: {user: {name: 'Alice'}}, black: {user: {name: 'Bob'}}}
      }, user, true);
      [cc, li].forEach(function(game) {
        assert.equal(game.check, true);
        assert.equal(game.userToMove, false);
        assert.equal(Boolean(game.flags & 128), item.whiteToMove);
      });
    });
  });
});

test('normalizes a lichess correspondence game and trusts its UCI last move', function() {
  const lastMoveAt = 1890000000000;
  const game = lichess.normalizeGame({
    id: 'abc123',
    variant: 'standard',
    lastFen: afterE4Fen,
    moves: '1. e4',
    lastMove: 'e2e4',
    lastMoveAt: lastMoveAt,
    daysPerTurn: 3,
    players: {
      white: {user: {name: 'Alice'}, rating: 1500},
      black: {user: {name: 'Bob'}, rating: 1600}
    }
  }, 'bob', false);

  assert.equal(game.key, 'lichess:abc123');
  assert.equal(game.userWhite, false);
  assert.equal(game.userToMove, true);
  assert.equal(game.deadline, Math.floor(lastMoveAt / 1000) + 3 * 86400);
  assert.equal(game.lastFrom, 52);
  assert.equal(game.lastTo, 36);
  assert.equal(game.opponent, 'Alice');
});

test('normalizes live clocks consistently across polls for either player', function() {
  const raw = {
    id: 'live', variant: 'standard', lastFen: afterE4Fen, moves: '1. e4',
    lastMoveAt: 1890000000123, clock: {initial: 600, increment: 0},
    clocks: [59000, 55000, 48000],
    players: {white: {user: {name: 'Alice'}}, black: {user: {name: 'Bob'}}}
  };
  const originalNow = Date.now;
  try {
    Date.now = function() { return raw.lastMoveAt + 5000; };
    const alice = lichess.normalizeGame(raw, 'Alice', false);
    const bob = lichess.normalizeGame(raw, 'Bob', false);
    Date.now = function() { return raw.lastMoveAt + 60000; };
    assert.deepEqual(lichess.normalizeGame(raw, 'Alice', false), alice);
    assert.equal(alice.deadline, Math.floor(raw.lastMoveAt / 1000) + 550);
    assert.equal(alice.userClock, 480);
    assert.equal(alice.opponentClock, 550);
    assert.equal(bob.userClock, 550);
    assert.equal(bob.opponentClock, 480);
    const firstMove = lichess.normalizeGame(Object.assign({}, raw, {clocks: [59000]}), 'Bob', false);
    assert.equal(firstMove.userClock, 600);
    assert.equal(firstMove.opponentClock, 590);
    assert.equal(firstMove.tcLabel, 'Lichess Live 10');
  } finally {
    Date.now = originalNow;
  }
});

test('supports Chess960 and maps lichess king-to-rook castling to the king destination', function() {
  const game = lichess.normalizeGame({
    id: '960abc',
    variant: 'chess960',
    lastFen: '4k3/8/8/8/8/8/8/5RK1 b - - 1 1',
    moves: '1. O-O',
    lastMove: 'f1h1',
    lastMoveAt: 1890000000000,
    daysPerTurn: 2,
    players: {
      white: {user: {name: 'Alice'}},
      black: {user: {name: 'Bob'}}
    }
  }, 'bob', false);

  assert.equal(game.variant, 'chess960');
  assert.equal(game.lastFrom, 61);
  assert.equal(game.lastTo, 62);
});

test('fills missing Chess.com ratings from player stats', function() {
  const net = require('../../src/pkjs/net');
  const originalRequest = net.request;
  const requested = [];
  net.request = function(url) {
    requested.push(url);
    if (url.indexOf('/bob/') >= 0) return Promise.reject({code: 'HTTP_ERROR'});
    return Promise.resolve({body: JSON.stringify({
      chess_daily: {last: {rating: 1328}},
      chess960_daily: {last: {rating: 988}}
    })});
  };
  const game = chesscom.normalizeGame({
    url: 'https://www.chess.com/game/daily/1',
    fen: initialFen,
    pgn: '',
    rules: 'chess960',
    time_class: 'daily',
    white: 'https://api.chess.com/pub/player/Alice',
    black: 'https://api.chess.com/pub/player/Bob'
  }, 'alice', false);
  return chesscom.fillRatings([game], 'alice').then(function(games) {
    net.request = originalRequest;
    assert.equal(requested.length, 2);
    assert.equal(games[0].userRating, 988);
    assert.equal(games[0].oppRating, 0);
  }, function(error) {
    net.request = originalRequest;
    throw error;
  });
});

test('preserves active Chess.com games when ratings or archives are rate limited', async function() {
  const net = require('../../src/pkjs/net');
  const originalRequest = net.request;
  const active = {
    url: 'https://www.chess.com/game/daily/901',
    fen: afterE4Fen,
    pgn: '1. e4',
    rules: 'chess',
    time_control: '1/259200',
    white: {username: 'RateAlice'},
    black: {username: 'RateBob'}
  };
  const rateLimit = {code: 'RATE_LIMIT', retryAfter: 120000};
  try {
    let errors = [];
    net.request = function(url) {
      if (url.endsWith('/games')) return Promise.resolve({body: JSON.stringify({games: [active]})});
      return Promise.reject(rateLimit);
    };
    let games = await chesscom.fetchGames('RateAlice', true, function(error) { errors.push(error); });
    assert.equal(games.length, 1);
    assert.equal(games[0].key, 'chesscom:901');
    assert.deepEqual(errors, [rateLimit]);

    active.white.rating = 1200;
    active.black.rating = 1400;
    errors = [];
    net.request = function(url) {
      if (url.endsWith('/games')) return Promise.resolve({body: JSON.stringify({games: [active]})});
      return Promise.reject(rateLimit);
    };
    games = await chesscom.fetchGames('RateAlice', true, function(error) { errors.push(error); });
    assert.equal(games.length, 1);
    assert.equal(games[0].key, 'chesscom:901');
    assert.deepEqual(errors, [rateLimit]);
  } finally {
    net.request = originalRequest;
  }
});

test('fetches Chess.com active games without waiting for ratings on startup', async function() {
  const net = require('../../src/pkjs/net');
  const originalRequest = net.request;
  const requested = [];
  try {
    net.request = function(url, options) {
      requested.push({url: url, revalidate: options.revalidate});
      return Promise.resolve({body: JSON.stringify({games: [{
        url: 'https://www.chess.com/game/daily/902', fen: afterE4Fen,
        pgn: '1. e4', rules: 'chess', white: {username: 'Alice'}, black: {username: 'Bob'}
      }]})});
    };
    const games = await chesscom.fetchGames('Alice', false, null, true, true);
    assert.equal(games[0].key, 'chesscom:902');
    assert.deepEqual(requested, [{
      url: 'https://api.chess.com/pub/player/Alice/games', revalidate: true
    }]);
  } finally {
    net.request = originalRequest;
  }
});

test('preserves ongoing Lichess games when the optional finished request fails', async function() {
  const net = require('../../src/pkjs/net');
  const originalRequest = net.request;
  const ongoing = {
    id: 'ongoing', variant: 'standard', lastFen: afterE4Fen, moves: '1. e4',
    players: {white: {user: {name: 'Alice'}}, black: {user: {name: 'Bob'}}}
  };
  const failures = [{code: 'RATE_LIMIT', retryAfter: 120000}, {code: 'NETWORK_ERROR'}];
  try {
    for (const failure of failures) {
      const errors = [];
      net.request = function(url) {
        return url.indexOf('ongoing=true') >= 0 ?
          Promise.resolve({body: JSON.stringify(ongoing)}) : Promise.reject(failure);
      };
      const games = await lichess.fetchGames('Alice', true, function(error) { errors.push(error); });
      assert.equal(games.length, 1);
      assert.equal(games[0].key, 'lichess:ongoing');
      assert.equal(games[0].fen, afterE4Fen);
      assert.deepEqual(errors, [failure]);
    }

    net.request = function() { return Promise.reject(failures[0]); };
    await assert.rejects(lichess.fetchGames('Alice', true), function(error) {
      return error === failures[0];
    });
  } finally {
    net.request = originalRequest;
  }
});
