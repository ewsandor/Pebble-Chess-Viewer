#include "clock_schedule.h"

#include "../core/settings.h"
#include "../core/time_format.h"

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

int32_t clock_schedule_indicators(const Game *game, uint8_t mode, uint8_t settings_modes,
                                  bool message, bool notice, bool details, int32_t now) {
  if (!game || message || (game->flags & (GAME_FLAG_ENDED | GAME_FLAG_NO_CLOCK)) ||
      !game->deadline || game->period <= 0) return 0;
  const int32_t remaining = game->deadline - now;
  if (remaining <= 0) return 0;

  int32_t delay = 0;
  if (game->flags & GAME_FLAG_USER_TO_MOVE) {
    const Urgency urgency = time_format_urgency(remaining, game->period, false);
    if (urgency == URGENCY_OK || urgency == URGENCY_WARN) {
      int32_t threshold = urgency == URGENCY_OK ? game->period / 4 : game->period / 10;
      const int32_t minimum = urgency == URGENCY_OK ? 86400 : 3600;
      if (threshold < minimum) threshold = minimum;
      delay = remaining - threshold;
    }
  }

  mode = clock_schedule_status_mode(mode, game, settings_modes);
  if (!notice && !details && mode != 2 && mode != 3 && mode != 4) {
    int64_t next = ((int64_t)remaining * 20 - 1) / game->period;
    if (next > 19) next = 19;
    const int32_t target = (int32_t)((int64_t)game->period * next / 20);
    const int32_t progress_delay = remaining - target;
    if (!delay || progress_delay < delay) delay = progress_delay;
  }
  return delay;
}
