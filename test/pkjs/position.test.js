'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const position = require('../../src/pkjs/position');

test('replays standard PGN and reports the last move and move labels', function() {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
  const pgn = '[Event "test"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5';
  const result = position.getPositionInfo(fen, pgn, false);

  assert.equal(result.lastFrom, position.squareIndex('f1'));
  assert.equal(result.lastTo, position.squareIndex('b5'));
  assert.equal(result.moves, '1. e4 e5 2. Nf3 Nc6 3. Bb5');
});

test('uses the PGN setup FEN when replaying a custom starting position', function() {
  const initialFen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
  const finalFen = '4k3/8/8/8/4P3/8/8/4K3 b - - 0 1';
  const pgn = '[SetUp "1"]\n[FEN "' + initialFen + '"]\n\n1. e4';
  const result = position.getPositionInfo(finalFen, pgn, false);

  assert.equal(result.lastFrom, position.squareIndex('e2'));
  assert.equal(result.lastTo, position.squareIndex('e4'));
});

test('replays standard castling and highlights the king move', function() {
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 5 4';
  const pgn = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. O-O';
  const result = position.getPositionInfo(fen, pgn, false);

  assert.equal(result.lastFrom, position.squareIndex('e1'));
  assert.equal(result.lastTo, position.squareIndex('g1'));
});

test('degrades a mismatched replay to a destination-only highlight', function() {
  const mismatchedFen = '4k3/8/8/8/8/4P3/8/4K3 b - - 0 1';
  const result = position.getPositionInfo(mismatchedFen, '1. e4', false);

  assert.equal(result.lastFrom, 255);
  assert.equal(result.lastTo, position.squareIndex('e4'));
});

test('falls back to the king destination for Chess960 castling', function() {
  const initialFen = '4k3/8/8/8/8/8/8/5K1R w K - 0 1';
  const finalFen = '4k3/8/8/8/8/8/8/5RK1 b - - 1 1';
  const pgn = '[SetUp "1"]\n[FEN "' + initialFen + '"]\n\n1. O-O';
  const result = position.getPositionInfo(finalFen, pgn, true);

  assert.equal(result.lastFrom, 255);
  assert.equal(result.lastTo, position.squareIndex('g1'));
});

test('ignores comments and nested side variations when extracting mainline SAN', function() {
  assert.deepEqual(
    position.stripPgn('1. e4 {comment} (1. d4 (1... d5)) e5 2. Nf3 *'),
    ['e4', 'e5', 'Nf3']
  );
});

test('trims older moves within the message budget without losing the latest move', function() {
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const result = position.getPositionInfo(fen,
    '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7', false);
  assert.equal(result.moves, '3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7');
  assert.ok(result.moves.length <= 39);
  assert.ok(result.moves.endsWith('Be7'));
});

test('keeps setup move numbers when replay falls back, including a black first move', function() {
  const fen = '4k3/8/8/8/8/8/8/4K3 b - - 0 42';
  const result = position.getPositionInfo(fen,
    '[FEN "' + fen + '"]\n42... Nf6 43. c4 g6 44. Nc3', true);
  assert.equal(result.moves, '42. ... Nf6 43. c4 g6 44. Nc3');
});
