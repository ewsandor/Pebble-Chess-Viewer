#include "game_model.h"

#include <stdlib.h>
#include <string.h>

#if defined(PBL_PLATFORM_APLITE)
#define PLATFORM_CAPACITY 16
#define HEAP_RESERVE 2048
#elif defined(PBL_PLATFORM_EMERY) || defined(PBL_PLATFORM_GABBRO)
#define PLATFORM_CAPACITY 128
#define HEAP_RESERVE 8192
#else
#define PLATFORM_CAPACITY 64
#define HEAP_RESERVE 4096
#endif

static Game *s_games;
static uint16_t s_capacity;
static uint16_t s_count;
static uint16_t s_total;
static uint8_t s_order[PLATFORM_CAPACITY];
static uint16_t s_selected;
// Keeps the last game selected across order updates until the user navigates.
static bool s_start_at_end;

int32_t game_model_clock_remaining(const Game *game, bool user, int32_t now) {
  if (!!(game->flags & GAME_FLAG_USER_TO_MOVE) == user) {
    const int32_t remaining = game->deadline - now;
    return remaining > 0 ? remaining : 0;
  }
  return (game->flags & GAME_FLAG_LIVE) ? game->clocks[user ? 0 : 1] : game->period;
}

static int prv_find(uint32_t id) {
  for (uint16_t i = 0; i < s_capacity; i++) {
    if (s_games[i].id == id) {
      return i;
    }
  }
  return -1;
}

bool game_model_init(void) {
  if (s_games) {
    return true;
  }
  const uint32_t available = heap_bytes_free();
  if (available <= HEAP_RESERVE + sizeof(Game)) {
    return false;
  }
  uint32_t capacity = (available - HEAP_RESERVE) / sizeof(Game);
  if (capacity > PLATFORM_CAPACITY) {
    capacity = PLATFORM_CAPACITY;
  }
  s_games = calloc(capacity, sizeof(Game));
  if (!s_games) {
    return false;
  }
  s_capacity = capacity;
  return true;
}

void game_model_deinit(void) {
  free(s_games);
  s_games = NULL;
  s_capacity = 0;
  s_count = 0;
  s_total = 0;
  s_selected = 0;
  s_start_at_end = false;
}

uint16_t game_model_capacity(void) {
  return s_capacity;
}

bool game_model_selected_opponent_moved(const Game *game) {
  const Game *previous = game_model_get(s_selected);
  if (!game || !previous || !game->id || previous->id != game->id ||
      (previous->flags & (GAME_FLAG_USER_TO_MOVE | GAME_FLAG_ENDED)) ||
      memcmp(previous->board, game->board, sizeof(game->board)) == 0) {
    return false;
  }
  if (game->flags & GAME_FLAG_ENDED) {
    return !!(game->flags & GAME_FLAG_WHITE_TO_MOVE) ==
           !!(game->flags & GAME_FLAG_USER_WHITE);
  }
  return (game->flags & GAME_FLAG_USER_TO_MOVE) != 0;
}

bool game_model_upsert(const Game *game) {
  if (!s_games || !game || !game->id) {
    return false;
  }
  int index = prv_find(game->id);
  if (index < 0) {
    for (uint16_t i = 0; i < s_capacity; i++) {
      if (!s_games[i].id) {
        index = i;
        break;
      }
    }
  }
  if (index < 0) {
    return false;
  }
  s_games[index] = *game;
  return true;
}

void game_model_remove(uint32_t id) {
  const int index = prv_find(id);
  if (index >= 0) {
    memset(&s_games[index], 0, sizeof(Game));
  }
}

void game_model_set_order(const uint32_t *ids, uint16_t count, uint16_t total) {
  uint32_t selected_id = 0;
  if (s_count && s_selected < s_count) {
    const Game *selected = game_model_get(s_selected);
    if (selected) {
      selected_id = selected->id;
    }
  }

  s_count = 0;
  s_total = total;
  if (count > s_capacity) {
    count = s_capacity;
  }
  for (uint16_t i = 0; ids && i < count; i++) {
    const int index = prv_find(ids[i]);
    if (index >= 0) {
      s_order[s_count++] = index;
      if (ids[i] == selected_id) {
        s_selected = s_count - 1;
      }
    }
  }
  if (s_start_at_end || s_selected >= s_count) {
    s_selected = s_count ? s_count - 1 : 0;
  }
}

void game_model_start_at_end(bool enabled) {
  s_start_at_end = enabled;
  if (enabled && s_count) {
    s_selected = s_count - 1;
  }
}

uint16_t game_model_count(void) {
  return s_count;
}

uint16_t game_model_total(void) {
  return s_total;
}

const Game *game_model_get(uint16_t index) {
  if (index >= s_count) {
    return NULL;
  }
  return &s_games[s_order[index]];
}

uint16_t game_model_selected(void) {
  return s_selected;
}

void game_model_select(uint16_t index) {
  s_start_at_end = false;
  if (s_count) {
    s_selected = index < s_count ? index : s_count - 1;
  }
}

void game_model_clear(void) {
  if (s_games) {
    memset(s_games, 0, sizeof(Game) * s_capacity);
  }
  s_count = 0;
  s_total = 0;
  s_selected = 0;
}
