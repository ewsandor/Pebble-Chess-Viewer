#pragma once

#include <pebble.h>

typedef enum {
  THEME_TOURNAMENT,
  THEME_WOOD,
  THEME_BW,
  THEME_XBOARD,
  THEME_COUNT
} ThemeId;

enum {
  STATUS_MODE_MOVES = 1 << 0,
  STATUS_MODE_CLOCKS = 1 << 1,
  STATUS_MODE_RATINGS = 1 << 2,
  STATUS_MODE_SOURCE = 1 << 3,
  STATUS_MODE_WALL_CLOCK = 1 << 4
};

void settings_init(void);
uint8_t settings_theme(void);
uint8_t settings_modes(void);
uint8_t settings_status_mode(void);
void settings_apply(uint8_t theme, uint8_t modes);
void settings_set_status_mode(uint8_t mode);
bool settings_animations(void);
void settings_set_animations(bool enabled);
