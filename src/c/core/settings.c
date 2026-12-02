#include "settings.h"

#define PERSIST_VERSION 1
#define PERSIST_THEME 2
#define PERSIST_MODES 3
#define PERSIST_STATUS_MODE 4
#define PERSIST_ANIMATIONS 5
#define DEFAULT_MODES (STATUS_MODE_MOVES | STATUS_MODE_CLOCKS | STATUS_MODE_RATINGS | \
                       STATUS_MODE_SOURCE | STATUS_MODE_WALL_CLOCK)

static uint8_t s_theme;
static uint8_t s_modes = DEFAULT_MODES;
static uint8_t s_status_mode;
static bool s_animations = true;

void settings_init(void) {
  s_animations = !persist_exists(PERSIST_ANIMATIONS) || persist_read_bool(PERSIST_ANIMATIONS);
  if (persist_exists(PERSIST_VERSION) && persist_read_int(PERSIST_VERSION) == 1) {
    s_theme = persist_read_int(PERSIST_THEME);
    s_modes = persist_read_int(PERSIST_MODES);
    s_status_mode = persist_read_int(PERSIST_STATUS_MODE);
  } else {
    s_theme = THEME_TOURNAMENT;
    s_modes = DEFAULT_MODES;
    s_status_mode = 0;
    persist_write_int(PERSIST_VERSION, 1);
    persist_write_int(PERSIST_THEME, s_theme);
    persist_write_int(PERSIST_MODES, s_modes);
    persist_write_int(PERSIST_STATUS_MODE, s_status_mode);
  }
  if (s_theme >= THEME_COUNT) {
    s_theme = THEME_TOURNAMENT;
  }
  s_modes &= DEFAULT_MODES;
}

uint8_t settings_theme(void) {
  return s_theme;
}

uint8_t settings_modes(void) {
  return s_modes;
}

uint8_t settings_status_mode(void) {
  return s_status_mode;
}

void settings_apply(uint8_t theme, uint8_t modes) {
  if (theme >= THEME_COUNT) {
    theme = THEME_TOURNAMENT;
  }
  modes &= DEFAULT_MODES;
  if (s_theme != theme) {
    s_theme = theme;
    persist_write_int(PERSIST_THEME, s_theme);
  }
  if (s_modes != modes) {
    s_modes = modes;
    persist_write_int(PERSIST_MODES, s_modes);
  }
}

void settings_set_status_mode(uint8_t mode) {
  if (s_status_mode != mode) {
    s_status_mode = mode;
    persist_write_int(PERSIST_STATUS_MODE, s_status_mode);
  }

}

bool settings_animations(void) {
#if defined(PBL_PLATFORM_APLITE)
  return false;
#else
  return s_animations;
#endif
}

void settings_set_animations(bool enabled) {
  if (s_animations != enabled) {
    s_animations = enabled;
    persist_write_bool(PERSIST_ANIMATIONS, enabled);
  }
}
