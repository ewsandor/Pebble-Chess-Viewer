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

int32_t clock_schedule_progress(int32_t remaining, int32_t period, int32_t units) {
  if (remaining <= 0 || period <= 0 || units <= 0) return 0;
  const int32_t fraction = remaining >= period ? 1000 :
    (int32_t)((int64_t)remaining * 1000 / period);
  return (int32_t)((int64_t)units * fraction / 1000);
}

uint32_t clock_schedule_throttle(uint64_t now_ms, uint64_t last_draw_ms) {
  if (now_ms < last_draw_ms || now_ms - last_draw_ms >= 1000) return 0;
  return (uint32_t)(1000 - (now_ms - last_draw_ms));
}

int32_t clock_schedule_indicators(const Game *game, uint8_t mode, uint8_t settings_modes,
                                  bool message, bool notice, bool details, int32_t now,
                                  int32_t progress_units) {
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
    const int32_t progress = clock_schedule_progress(remaining, game->period, progress_units);
    if (progress > 0) {
      const int64_t fraction = ((int64_t)progress * 1000 + progress_units - 1) / progress_units;
      const int32_t target = (int32_t)((fraction * game->period + 999) / 1000 - 1);
      const int32_t progress_delay = remaining - target;
      if (!delay || progress_delay < delay) delay = progress_delay;
    }
  }
  return delay;
}
