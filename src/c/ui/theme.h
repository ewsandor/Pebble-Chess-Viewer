#pragma once

#include <pebble.h>

#include "../core/time_format.h"

typedef struct {
  GColor bg;
  GColor fg;
  GColor bar;
} UrgencyColors;

typedef struct {
  GColor square_light;
  GColor square_dark;
  GColor last_move;
  GColor check;
  GColor piece_white;
  GColor piece_black;
  GColor board_outline;
  UrgencyColors urgency_ok;
  UrgencyColors urgency_warn;
  UrgencyColors urgency_alert;
  GColor neutral_bg;
  GColor neutral_fg;
  GColor warning_bg;
  GColor warning_fg;
  GColor error_bg;
  GColor error_fg;
} Theme;

const Theme *theme_get(void);
UrgencyColors theme_urgency(Urgency urgency);

