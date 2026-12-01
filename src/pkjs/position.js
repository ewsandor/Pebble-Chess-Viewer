'use strict';

const log = require('./log');

const PIECE_VALUES = {
  P: 1, N: 2, B: 3, R: 4, Q: 5, K: 6,
  p: 9, n: 10, b: 11, r: 12, q: 13, k: 14
};

const PIECE_LETTERS = {
  P: 1, N: 2, B: 3, R: 4, Q: 5, K: 6
};

const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const REPLAY_FAILURE_LIMIT = 128;
const replayFailures = Object.create(null);
const replayFailureOrder = [];

function logReplayFailure(gameKey, error) {
  const key = String(gameKey || 'unknown');
  if (replayFailures[key]) return;
  replayFailures[key] = true;
  replayFailureOrder.push(key);
  if (replayFailureOrder.length > REPLAY_FAILURE_LIMIT) {
    delete replayFailures[replayFailureOrder.shift()];
  }
  log.warning('PGN replay unavailable for ' + key, error.message);
}

function parseFen(fen) {
  if (typeof fen !== 'string') {
    throw new Error('FEN is missing');
  }
  const fields = fen.trim().split(/\s+/);
  const rows = fields[0].split('/');
  if (rows.length !== 8) {
    throw new Error('FEN must contain eight ranks');
  }
  const board = new Uint8Array(64);
  rows.forEach(function(row, rank) {
    let file = 0;
    for (let i = 0; i < row.length; i++) {
      const token = row.charAt(i);
      if (/[1-8]/.test(token)) {
        file += Number(token);
      } else if (PIECE_VALUES[token]) {
        if (file >= 8) {
          throw new Error('FEN rank is too wide');
        }
        board[rank * 8 + file] = PIECE_VALUES[token];
        file++;
      } else {
        throw new Error('FEN contains an invalid piece');
      }
    }
    if (file !== 8) {
      throw new Error('FEN rank does not contain eight squares');
    }
  });
  return {board: board, fields: fields};
}

function squareName(index) {
  return String.fromCharCode(97 + (index % 8)) + (8 - Math.floor(index / 8));
}

function packBoard(board) {
  const packed = new Array(32);
  for (let i = 0; i < 32; i++) {
    packed[i] = ((board[i * 2] & 15) << 4) | (board[i * 2 + 1] & 15);
  }
  return packed;
}

function squareIndex(square) {
  if (!/^[a-h][1-8]$/.test(square || '')) {
    return 255;
  }
  return (8 - Number(square.charAt(1))) * 8 + square.charCodeAt(0) - 97;
}

function extractPgn(pgn) {
  const text = String(pgn || '');
  const fenMatch = text.match(/^\s*\[FEN\s+"((?:\\.|[^"])*)"\]\s*$/m);
  const initialFen = fenMatch
    ? fenMatch[1].replace(/\\(["\\])/g, '$1')
    : INITIAL_FEN;
  let mainline = '';
  let variationDepth = 0;
  let inBraceComment = false;
  let inLineComment = false;
  let inHeader = false;

  for (let i = 0; i < text.length; i++) {
    const character = text.charAt(i);
    if (inBraceComment) {
      if (character === '}') inBraceComment = false;
      continue;
    }
    if (inLineComment) {
      if (character === '\n') {
        inLineComment = false;
        mainline += ' ';
      }
      continue;
    }
    if (inHeader) {
      if (character === ']') inHeader = false;
      continue;
    }
    if (character === '{') {
      inBraceComment = true;
      mainline += ' ';
    } else if (character === ';') {
      inLineComment = true;
      mainline += ' ';
    } else if (character === '[' && (i === 0 || /[\r\n]/.test(text.charAt(i - 1)))) {
      inHeader = true;
      mainline += ' ';
    } else if (character === '(') {
      variationDepth++;
      mainline += ' ';
    } else if (character === ')' && variationDepth > 0) {
      variationDepth--;
      mainline += ' ';
    } else if (variationDepth === 0) {
      mainline += character;
    }
  }

  const tokens = mainline.split(/\s+/).map(function(token) {
    return token.replace(/^\d+\.{1,3}/, '').replace(/e\.p\.$/i, '');
  }).filter(function(token) {
    return token &&
      !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token) &&
      !/^\$\d+$/.test(token) &&
      !/^e\.?p\.?$/i.test(token);
  });
  return {initialFen: initialFen, tokens: tokens};
}

function stripPgn(pgn) {
  return extractPgn(pgn).tokens;
}

function formatSanTail(sans, moveNumbers) {
  for (let start = 0; start < sans.length; start++) {
    const output = sans.slice(start).map(function(san, offset) {
      const move = moveNumbers[start + offset];
      if (move.color === 'w') return move.moveNumber + '. ' + san;
      return (offset === 0 ? move.moveNumber + '. ... ' : '') + san;
    }).join(' ');
    if (output.length <= 39) return output;
  }
  return '';
}

function destinationFromSan(san) {
  if (/^(O-O-O|0-0-0)[+#?!]*$/.test(san)) return '';
  if (/^(O-O|0-0)[+#?!]*$/.test(san)) return '';
  const match = san.match(/([a-h][1-8])[+#?!]*$/);
  return match ? match[1] : '';
}

function isWhite(piece) {
  return piece > 0 && piece < 9;
}

function isPathClear(board, from, to) {
  const fromRow = Math.floor(from / 8);
  const fromFile = from % 8;
  const toRow = Math.floor(to / 8);
  const toFile = to % 8;
  const rowStep = Math.sign(toRow - fromRow);
  const fileStep = Math.sign(toFile - fromFile);
  let row = fromRow + rowStep;
  let file = fromFile + fileStep;

  while (row !== toRow || file !== toFile) {
    if (board[row * 8 + file]) return false;
    row += rowStep;
    file += fileStep;
  }
  return true;
}

function canReach(board, from, to, piece, white, capture, enPassant) {
  const target = board[to];
  if (target && isWhite(target) === white) return false;
  if (target === (white ? 14 : 6)) return false;
  if (capture !== Boolean(target || (piece === 1 && enPassant === to))) return false;

  const rowDelta = Math.floor(to / 8) - Math.floor(from / 8);
  const fileDelta = (to % 8) - (from % 8);
  const absRow = Math.abs(rowDelta);
  const absFile = Math.abs(fileDelta);

  if (piece === 1) {
    const direction = white ? -1 : 1;
    if (capture) return rowDelta === direction && absFile === 1;
    if (fileDelta !== 0 || target) return false;
    if (rowDelta === direction) return true;
    const startRow = white ? 6 : 1;
    return Math.floor(from / 8) === startRow &&
      rowDelta === direction * 2 &&
      !board[from + direction * 8];
  }
  if (piece === 2) {
    return (absRow === 2 && absFile === 1) ||
      (absRow === 1 && absFile === 2);
  }
  if (piece === 6) return Math.max(absRow, absFile) === 1;
  if (piece === 3 && absRow !== absFile) return false;
  if (piece === 4 && rowDelta !== 0 && fileDelta !== 0) return false;
  if ((piece === 3 || piece === 4 || piece === 5) &&
      (rowDelta !== 0 || fileDelta !== 0)) {
    return isPathClear(board, from, to);
  }
  return false;
}

function findKing(board, white) {
  const king = white ? 6 : 14;
  for (let square = 0; square < 64; square++) {
    if (board[square] === king) return square;
  }
  throw new Error('King is missing from replay position');
}

function isSquareAttacked(board, square, byWhite) {
  for (let from = 0; from < 64; from++) {
    const code = board[from];
    if (!code || isWhite(code) !== byWhite) continue;
    const piece = code > 8 ? code - 8 : code;
    if (canReach(board, from, square, piece, byWhite, true, 255)) return true;
  }
  return false;
}

function isInCheck(board, white) {
  return isSquareAttacked(board, findKing(board, white), !white);
}

function validateCastle(board, white, kingSide, kingFrom, kingTo) {
  if (isInCheck(board, white)) throw new Error('Cannot castle out of check');
  const kingCode = white ? 6 : 14;
  const row = Math.floor(kingFrom / 8);
  const fromFile = kingFrom % 8;
  const toFile = kingTo % 8;
  const step = Math.sign(toFile - fromFile);
  const rookFile = kingSide ? 7 : 0;
  for (let file = Math.min(fromFile, rookFile) + 1;
      file < Math.max(fromFile, rookFile); file++) {
    const square = row * 8 + file;
    if (square !== kingFrom && board[square]) {
      throw new Error('Castling path is blocked');
    }
  }
  for (let file = fromFile + step; step && (step > 0
      ? file <= toFile
      : file >= toFile); file += step) {
    const square = row * 8 + file;
    const trial = new Uint8Array(board);
    trial[kingFrom] = 0;
    if (trial[square] && square !== kingFrom) {
      throw new Error('Castling path is blocked');
    }
    trial[square] = kingCode;
    if (isSquareAttacked(trial, square, !white)) {
      throw new Error('Castling through check is not allowed');
    }
  }
}

function removeCastlingRight(rights, square, piece) {
  let updated = rights;
  if (piece === 6) updated = updated.replace(/[KQ]/g, '');
  if (piece === 14) updated = updated.replace(/[kq]/g, '');
  if (piece === 4 && square === 63) updated = updated.replace('K', '');
  if (piece === 4 && square === 56) updated = updated.replace('Q', '');
  if (piece === 12 && square === 7) updated = updated.replace('k', '');
  if (piece === 12 && square === 0) updated = updated.replace('q', '');
  return updated || '-';
}

function parseSan(san) {
  const clean = san.replace(/[!?]+$/g, '').replace(/[+#]+$/g, '');
  if (/^(O-O-O|0-0-0|O-O|0-0)$/.test(clean)) {
    return {castle: clean.replace(/0/g, 'O')};
  }
  const promotionMatch = clean.match(/=([QRBN])$/i);
  const promotion = promotionMatch ? promotionMatch[1].toUpperCase() : '';
  const withoutPromotion = promotionMatch
    ? clean.slice(0, promotionMatch.index)
    : clean;
  const destinationMatch = withoutPromotion.match(/([a-h][1-8])$/);
  if (!destinationMatch) throw new Error('SAN has no destination square');
  const destination = squareIndex(destinationMatch[1]);
  let prefix = withoutPromotion.slice(0, -2);
  const capture = prefix.indexOf('x') !== -1;
  prefix = prefix.replace('x', '');
  const first = prefix.charAt(0);
  const piece = PIECE_LETTERS[first] || 1;
  const disambiguation = PIECE_LETTERS[first] ? prefix.slice(1) : prefix;
  if (!/^(?:[a-h]|[1-8]|[a-h][1-8])?$/.test(disambiguation)) {
    throw new Error('SAN contains invalid disambiguation');
  }
  return {
    destination: destination,
    capture: capture,
    piece: piece,
    promotion: promotion,
    disambiguation: disambiguation
  };
}

function replayPgn(initialFen, tokens, targetBoard, targetSide, chess960) {
  const initial = parseFen(initialFen);
  const board = initial.board;
  let side = initial.fields[1] || 'w';
  let castlingRights = initial.fields[2] || '-';
  let fullmove = Number(initial.fields[5]) || 1;
  let enPassant = initial.fields[3] && initial.fields[3] !== '-'
    ? squareIndex(initial.fields[3])
    : 255;
  const history = [];
  let lastOrigin = 255;

  tokens.forEach(function(san) {
    const move = parseSan(san);
    const white = side === 'w';
    const color = side;
    if (move.castle) {
      if (chess960) throw new Error('Chess960 castling replay is unsupported');
      const kingSide = move.castle === 'O-O';
      const row = white ? 7 : 0;
      const kingFrom = row * 8 + 4;
      const kingTo = row * 8 + (kingSide ? 6 : 2);
      const rookFrom = row * 8 + (kingSide ? 7 : 0);
      const rookTo = row * 8 + (kingSide ? 5 : 3);
      const right = white
        ? (kingSide ? 'K' : 'Q')
        : (kingSide ? 'k' : 'q');
      if (castlingRights.indexOf(right) === -1) {
        throw new Error('Castling right is absent from setup FEN');
      }
      if (board[kingFrom] !== (white ? 6 : 14) ||
          board[rookFrom] !== (white ? 4 : 12)) {
        throw new Error('Castling pieces are not on standard squares');
      }
      validateCastle(board, white, kingSide, kingFrom, kingTo);
      lastOrigin = kingFrom;
      board[kingFrom] = 0;
      board[rookFrom] = 0;
      board[kingTo] = white ? 6 : 14;
      board[rookTo] = white ? 4 : 12;
      castlingRights = removeCastlingRight(castlingRights, kingFrom, white ? 6 : 14);
      history.push({san: san, moveNumber: fullmove, color: color});
      enPassant = 255;
    } else {
      let candidates = [];
      for (let from = 0; from < 64; from++) {
        const code = board[from];
        if (!code || isWhite(code) !== white) continue;
        const piece = code > 8 ? code - 8 : code;
        if (piece !== move.piece) continue;
        const fromName = squareName(from);
        if (move.disambiguation &&
            move.disambiguation.split('').some(function(character) {
              return fromName.indexOf(character) === -1;
            })) continue;
        if (canReach(board, from, move.destination, piece, white,
            move.capture, enPassant)) {
          candidates.push(from);
        }
      }
      if (candidates.length !== 1) {
        throw new Error('SAN does not identify one legal piece');
      }

      const from = candidates[0];
      const destination = move.destination;
      const movingPiece = board[from];
      castlingRights = removeCastlingRight(castlingRights, from, movingPiece);
      castlingRights = removeCastlingRight(castlingRights, destination, board[destination]);
      lastOrigin = from;
      if (move.piece === 1 && enPassant === destination &&
          !board[destination]) {
        board[destination + (white ? 8 : -8)] = 0;
      }
      board[from] = 0;
      const promotedPiece = move.promotion
        ? PIECE_VALUES[white ? move.promotion : move.promotion.toLowerCase()]
        : movingPiece;
      board[destination] = promotedPiece;
      if (move.piece === 1 && Math.abs(Math.floor(destination / 8) -
          Math.floor(from / 8)) === 2) {
        enPassant = (destination + from) / 2;
      } else {
        enPassant = 255;
      }
      if (isInCheck(board, white)) {
        throw new Error('SAN move leaves its king in check');
      }
      history.push({san: san, moveNumber: fullmove, color: color});
    }
    if (move.castle && isInCheck(board, white)) {
      throw new Error('Castling leaves its king in check');
    }
    if (!white) fullmove++;
    side = white ? 'b' : 'w';
  });

  if (!history.length ||
      packBoard(board).join(',') !== packBoard(targetBoard).join(',') ||
      (targetSide && side !== targetSide)) {
    throw new Error('Replayed board does not match supplied FEN');
  }
  return {board: board, history: history, lastFrom: lastOrigin};
}

function getPositionInfo(fen, pgn, chess960, gameKey) {
  const parsed = parseFen(fen);
  const pgnData = extractPgn(pgn);
  const tokens = pgnData.tokens;
  const initialFields = pgnData.initialFen.split(/\s+/);
  const initialMove = Number(initialFields[5]) || 1;
  const initialPly = initialFields[1] === 'b' ? 1 : 0;
  const moveNumbers = tokens.map(function(san, index) {
    const ply = initialPly + index;
    return {moveNumber: initialMove + Math.floor(ply / 2), color: ply % 2 ? 'b' : 'w'};
  });
  const finalSan = tokens.length ? tokens[tokens.length - 1] : '';
  const info = {
    board: parsed.board,
    packedBoard: packBoard(parsed.board),
    lastFrom: 255,
    lastTo: 255,
    whiteToMove: parsed.fields[1] === 'w',
    check: /[+#]$/.test(finalSan),
    sanTail: tokens.slice(-8),
    moves: formatSanTail(tokens.slice(-8), moveNumbers.slice(-8))
  };

  if (pgn) {
    try {
      const replay = replayPgn(
        pgnData.initialFen, tokens, parsed.board, parsed.fields[1], chess960
      );
      const historyTail = replay.history.slice(-8);
      const last = historyTail[historyTail.length - 1];
      const lastMove = parseSan(last.san);
      info.lastFrom = replay.lastFrom;
      info.lastTo = lastMove.castle
        ? squareIndex((lastMove.castle === 'O-O' ? 'g' : 'c') +
          (last.color === 'w' ? '1' : '8'))
        : lastMove.destination;
      info.sanTail = historyTail.map(function(move) { return move.san; });
      info.moves = formatSanTail(info.sanTail, historyTail);
      info.check = /[+#]$/.test(last.san);
      return info;
    } catch (error) {
      logReplayFailure(gameKey, error);
    }
  }

  if (finalSan) {
    if (/^(O-O-O|0-0-0)/.test(finalSan)) {
      const activeColor = parsed.fields[1] || 'w';
      info.lastTo = squareIndex('c' + (activeColor === 'w' ? '8' : '1'));
    } else if (/^(O-O|0-0)/.test(finalSan)) {
      const activeColor = parsed.fields[1] || 'w';
      info.lastTo = squareIndex('g' + (activeColor === 'w' ? '8' : '1'));
    } else {
      info.lastTo = squareIndex(destinationFromSan(finalSan));
    }
  }
  return info;
}

module.exports = {
  parseFen: parseFen,
  packBoard: packBoard,
  squareIndex: squareIndex,
  stripPgn: stripPgn,
  getPositionInfo: getPositionInfo,
  destinationFromSan: destinationFromSan
};
