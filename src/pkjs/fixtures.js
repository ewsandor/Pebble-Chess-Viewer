'use strict';

const chesscom = require('./sources/chesscom');
const lichess = require('./sources/lichess');

const now = Math.floor(Date.now() / 1000);
const standardFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const chess960InitialFen = '4k3/8/8/8/8/8/8/5K1R w K - 0 1';
const chess960FinalFen = '4k3/8/8/8/8/8/8/5RK1 b - - 1 1';

module.exports = {
  chesscom: [
    chesscom.normalizeGame({
      url: 'https://www.chess.com/game/daily/fixture-standard',
      fen: 'r1bqkb1r/1ppp1ppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 3 5',
      pgn: '[Event "Fixture"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O',
      rules: 'chess',
      time_control: '1/259200',
      time_class: 'daily',
      turn: 'black',
      move_by: now + 86400,
      white: {username: 'Alice', rating: 1500},
      black: {username: 'Viewer', rating: 1450}
    }, 'Viewer', false),
    chesscom.normalizeGame({
      url: 'https://www.chess.com/game/daily/fixture-960',
      fen: chess960FinalFen,
      pgn: '[SetUp "1"]\n[FEN "' + chess960InitialFen + '"]\n\n1. O-O',
      rules: 'chess960',
      time_control: '1/172800',
      time_class: 'daily',
      turn: 'black',
      move_by: now + 172800,
      white: {username: 'Alice', rating: 1500},
      black: {username: 'Viewer', rating: 1450}
    }, 'Viewer', false),
    chesscom.normalizeGame({
      url: 'https://www.chess.com/game/daily/fixture-opponent-turn',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      pgn: '',
      rules: 'chess',
      time_control: '1/259200',
      time_class: 'daily',
      turn: 'white',
      move_by: now + 172800,
      white: 'https://api.chess.com/pub/player/Bob',
      black: 'https://api.chess.com/pub/player/Viewer'
    }, 'Viewer', false),
    chesscom.normalizeGame({
      url: 'https://www.chess.com/game/daily/fixture-black-mated',
      fen: '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1',
      pgn: '1. Qg7# 1-0',
      rules: 'chess',
      time_class: 'daily',
      end_time: now - 60,
      white: {username: 'Viewer', result: 'win'},
      black: {username: 'Opponent', result: 'checkmated'}
    }, 'Viewer', true),
    chesscom.normalizeGame({
      url: 'https://www.chess.com/game/daily/fixture-white-mated',
      fen: '8/8/8/8/8/6k1/6q1/7K w - - 0 1',
      pgn: '1... Qg2# 0-1',
      rules: 'chess',
      time_class: 'daily',
      end_time: now - 120,
      white: {username: 'Viewer', result: 'checkmated'},
      black: {username: 'Opponent', result: 'win'}
    }, 'Viewer', true)
  ],
  lichess: [
    lichess.normalizeGame({
      id: 'fixture-live',
      variant: 'standard',
      lastFen: standardFen,
      moves: '1. e4',
      lastMove: 'e2e4',
      lastMoveAt: Date.now() - 3600000,
      daysPerTurn: 3,
      players: {
        white: {user: {name: 'Alice'}, rating: 1500},
        black: {user: {name: 'Viewer'}, rating: 1450}
      }
    }, 'Viewer', false)
  ]
};
