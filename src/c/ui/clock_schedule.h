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
uint32_t clock_schedule_wall_delay(int32_t now, uint16_t millis);
