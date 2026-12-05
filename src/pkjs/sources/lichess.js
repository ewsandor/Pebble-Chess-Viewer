'use strict';

const net = require('../net');
const position = require('../position');

function supportedVariant(variant) {
  return variant === 'standard' || variant === 'fromPosition' || variant === 'chess960';
}

function findUserColor(players, username) {
  const user = String(username).toLowerCase();
  const whiteName = players.white && players.white.user && players.white.user.name;
  const blackName = players.black && players.black.user && players.black.user.name;
  if (String(whiteName || '').toLowerCase() === user) return 'white';
  if (String(blackName || '').toLowerCase() === user) return 'black';
  return '';
}

function readNdjson(body) {
  return String(body || '').split(/\r?\n/).filter(Boolean).map(function(line) {
    try {
      return JSON.parse(line);
    } catch (error) {
      console.warn('Ignoring malformed Lichess NDJSON row: ' + error.message);
      return null;
    }
  }).filter(Boolean);
}

function timeControlLabel(game, period) {
  if (game.daysPerTurn) return 'Correspondence ' + game.daysPerTurn + 'd';
  if (game.clock) {
    const initial = Math.floor((game.clock.initial || game.clock.limit || 0) / 60);
    const increment = game.clock.increment || 0;
    return (game.speed || 'Live') + ' ' + initial + (increment ? '+' + increment : '');
  }
  return 'Unlimited';
}

function normalizeGame(game, username, ended) {
  if (!supportedVariant(game.variant)) return null;
  const players = game.players || {};
  const userColor = findUserColor(players, username);
  if (!userColor) {
    console.warn('Skipping Lichess game with unrecognized player: ' + game.id);
    return null;
  }
  const fen = game.lastFen || game.fen;
  if (!fen) {
    console.warn('Skipping Lichess game without a final FEN: ' + game.id);
    return null;
  }
  try {
    const chess960 = game.variant === 'chess960';
    const info = position.getPositionInfo(fen, game.moves || '', chess960, 'lichess:' + game.id);
    const userWhite = userColor === 'white';
    const opponentPlayer = userWhite ? players.black : players.white;
    const opponent = opponentPlayer && opponentPlayer.user && opponentPlayer.user.name || 'Opponent';
    const userPlayer = userWhite ? players.white : players.black;
    const userRating = Number(userPlayer && userPlayer.rating) || 0;
    const oppRating = Number(opponentPlayer && opponentPlayer.rating) || 0;
    const fields = String(fen).split(/\s+/);
    const userToMove = !ended && fields[1] === (userWhite ? 'w' : 'b');
    const correspondence = Number(game.daysPerTurn) > 0;
    const lastMoveAt = Number(game.lastMoveAt) || 0;
    const period = correspondence ? Number(game.daysPerTurn) * 86400 :
      Number(game.clock && (game.clock.initial || game.clock.limit)) || 0;
    let deadline = 0;
    let userClock = period;
    let opponentClock = period;
    let flags = (userWhite ? 1 : 0) |
      (userToMove ? 2 : 0) |
      (ended ? 4 : 0) |
      (info.check ? 8 : 0) |
      (chess960 ? 64 : 0) |
      (info.whiteToMove ? 128 : 0) |
      256;

    if (correspondence && lastMoveAt) {
      deadline = Math.floor(lastMoveAt / 1000 + period);
    } else if (game.clock && Array.isArray(game.clocks) && lastMoveAt) {
      const sideToMoveWhite = fields[1] === 'w';
      const count = game.clocks.length;
      const last = count ? Number(game.clocks[count - 1]) / 100 : period;
      const previous = count > 1 ? Number(game.clocks[count - 2]) / 100 : period;
      const rawWhite = sideToMoveWhite ? previous : last;
      const rawBlack = sideToMoveWhite ? last : previous;
      userClock = Math.max(0, userWhite ? rawWhite : rawBlack);
      opponentClock = Math.max(0, userWhite ? rawBlack : rawWhite);
      const activeClock = sideToMoveWhite ? rawWhite : rawBlack;
      deadline = Math.floor(lastMoveAt / 1000 + Math.max(0, activeClock));
      flags |= 16;
    } else if (!ended && !correspondence) {
      flags |= 32;
    }

    if (!ended && game.lastMove && /^[a-h][1-8][a-h][1-8][qrbnQRBN]?$/.test(game.lastMove)) {
      const from = game.lastMove.slice(0, 2);
      const to = game.lastMove.slice(2, 4);
      if (chess960 && /^O-O(-O)?[+#?!]*$/.test(info.sanTail[info.sanTail.length - 1] || '')) {
        const san = info.sanTail[info.sanTail.length - 1];
        const destinationFile = san.indexOf('O-O-O') === 0 ? 'c' : 'g';
        const rank = from.charAt(1);
        info.lastFrom = position.squareIndex(from);
        info.lastTo = position.squareIndex(destinationFile + rank);
      } else {
        info.lastFrom = position.squareIndex(from);
        info.lastTo = position.squareIndex(to);
      }
    }

    const flagsWithResult = flags;
    const result = ended ? (game.winner === 'white' ? '1-0' :
      game.winner === 'black' ? '0-1' : '½-½') : '';
    return {
      key: 'lichess:' + game.id,
      source: 'lichess',
      id: String(game.id),
      variant: chess960 ? 'chess960' : 'standard',
      userWhite: userWhite,
      userToMove: userToMove,
      ended: ended,
      live: !!(flagsWithResult & 16),
      check: info.check,
      fen: fen,
      board: info.packedBoard,
      lastFrom: info.lastFrom,
      lastTo: info.lastTo,
      sanTail: info.sanTail,
      moves: info.moves,
      deadline: deadline || null,
      period: period || null,
      clocks: [userClock, opponentClock],
      userClock: userClock,
      opponentClock: opponentClock,
      userRating: userRating,
      oppRating: oppRating,
      opponent: opponent,
      result: result,
      endTime: Math.floor(lastMoveAt / 1000),
      tcLabel: 'Lichess ' + (chess960 ? 'Chess960 ' : '') + timeControlLabel(game, period),
      flags: flags,
      orderTime: deadline
    };
  } catch (error) {
    console.warn('Skipping malformed Lichess game ' + game.id + ': ' + error.message);
    return null;
  }
}

function fetchFinished(username) {
  const base = 'https://lichess.org/api/games/user/' + encodeURIComponent(username);
  const finishedUrl = base + '?finished=true&ongoing=false&max=10&lastFen=true&moves=true&clocks=true&opening=false';
  return net.request(finishedUrl, {accept: 'application/x-ndjson'}).then(function(response) {
    return readNdjson(response.body).map(function(game) {
      return normalizeGame(game, username, true);
    }).filter(Boolean);
  });
}

function fetchGames(username, includeFinished, onSupplementalError, revalidate) {
  const base = 'https://lichess.org/api/games/user/' + encodeURIComponent(username);
  const ongoingUrl = base + '?ongoing=true&finished=false&lastFen=true&moves=true&clocks=true&opening=false';
  return net.request(ongoingUrl, {accept: 'application/x-ndjson', revalidate: revalidate}).then(function(response) {
    const ongoing = readNdjson(response.body).map(function(game) {
      return normalizeGame(game, username, false);
    }).filter(Boolean);
    if (!includeFinished) return ongoing;
    return fetchFinished(username).then(function(ended) {
      return ongoing.concat(ended);
    }).catch(function(error) {
      if (onSupplementalError) onSupplementalError(error);
      if (error.code !== 'RATE_LIMIT') {
        console.warn('Unable to fetch Lichess finished games: ' + (error.code || error.message));
      }
      return ongoing;
    });
  });
}

module.exports = {
  fetchGames: fetchGames,
  fetchFinished: fetchFinished,
  normalizeGame: normalizeGame,
  readNdjson: readNdjson
};
