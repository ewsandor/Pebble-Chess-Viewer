#include "clock_schedule.h"

#include "../core/settings.h"

uint8_t clock_schedule_status_mode(uint8_t mode, const Game *game, uint8_t settings_modes) {
  if ((mode == 3 && (!game || (game->ratings[0] <= 0 && game->ratings[1] <= 0))) ||
      (mode == 5 && !(settings_modes & STATUS_MODE_WALL_CLOCK))) {
    return 0;
  }
  return mode;
}

VisibleClock clock_schedule_visible(const Game *game, uint8_t mode, uint8_t settings_modes,
                                    bool message, bool notice, bool small_round, bool details) {
  if (!game || message) return VISIBLE_CLOCK_NONE;
  mode = clock_schedule_status_mode(mode, game, settings_modes);
  if (!small_round || !details) {
    if (notice) return VISIBLE_CLOCK_NONE;
    if (!small_round && mode == 5) return VISIBLE_CLOCK_WALL;
    if (!small_round && mode != 0 && mode != 2) return VISIBLE_CLOCK_NONE;
  }
  if ((game->flags & (GAME_FLAG_ENDED | GAME_FLAG_NO_CLOCK)) || !game->deadline) {
    return VISIBLE_CLOCK_NONE;
  }
  return VISIBLE_CLOCK_GAME;
}

uint32_t clock_schedule_wall_delay(int32_t now, uint16_t millis) {
  return (uint32_t)(60 - now % 60) * 1000 - millis;
}
