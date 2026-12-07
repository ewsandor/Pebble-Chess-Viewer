#pragma once

#include <pebble.h>

enum {
  GAME_FLAG_USER_WHITE = 1 << 0,
  GAME_FLAG_USER_TO_MOVE = 1 << 1,
  GAME_FLAG_ENDED = 1 << 2,
  GAME_FLAG_CHECK = 1 << 3,
  GAME_FLAG_LIVE = 1 << 4,
  GAME_FLAG_NO_CLOCK = 1 << 5,
  GAME_FLAG_CHESS960 = 1 << 6,
  GAME_FLAG_WHITE_TO_MOVE = 1 << 7,
  GAME_FLAG_SOURCE_LICHESS = 1 << 8
};

typedef struct {
  uint32_t id;
  uint8_t board[32];
  uint8_t last_from;
  uint8_t last_to;
  uint16_t flags;
  int32_t deadline;
  int32_t period;
  int32_t end_time;
  int32_t clocks[2];
  int16_t ratings[2];
  char opponent[26];
  char moves[40];
  char result[8];
  char tc_label[24];
} Game;

bool game_model_init(void);
void game_model_deinit(void);
uint16_t game_model_capacity(void);
bool game_model_upsert(const Game *game);
bool game_model_selected_opponent_moved(const Game *game);
void game_model_remove(uint32_t id);
void game_model_set_order(const uint32_t *ids, uint16_t count, uint16_t total);
uint16_t game_model_count(void);
uint16_t game_model_total(void);
const Game *game_model_get(uint16_t index);
uint16_t game_model_selected(void);
void game_model_select(uint16_t index);
void game_model_start_at_end(bool enabled);
void game_model_clear(void);
int32_t game_model_clock_remaining(const Game *game, bool user, int32_t now);
