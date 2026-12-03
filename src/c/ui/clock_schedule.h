#pragma once

#include "../core/game_model.h"

typedef enum {
  VISIBLE_CLOCK_NONE,
  VISIBLE_CLOCK_GAME,
  VISIBLE_CLOCK_WALL
} VisibleClock;

uint8_t clock_schedule_status_mode(uint8_t mode, const Game *game, uint8_t settings_modes);
VisibleClock clock_schedule_visible(const Game *game, uint8_t mode, uint8_t settings_modes,
                                    bool message, bool notice, bool small_round, bool details);
int32_t clock_schedule_indicators(const Game *game, uint8_t mode, uint8_t settings_modes,
                                  bool message, bool notice, bool details, int32_t now);
