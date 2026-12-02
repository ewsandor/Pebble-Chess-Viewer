#include "theme.h"

#include "../core/settings.h"

#define THEME(neutral, light, dark) { \
  .square_light = PBL_IF_COLOR_ELSE(light, GColorWhite), \
  .square_dark = PBL_IF_COLOR_ELSE(dark, GColorBlack), \
  .last_move = PBL_IF_COLOR_ELSE(GColorPictonBlue, GColorBlack), \
  .check = PBL_IF_COLOR_ELSE(GColorRed, GColorBlack), \
  .piece_white = GColorWhite, \
  .piece_black = GColorBlack, \
  .board_outline = PBL_IF_COLOR_ELSE(GColorBlack, GColorBlack), \
  .urgency_ok = { PBL_IF_COLOR_ELSE(dark, GColorWhite), \
                  PBL_IF_COLOR_ELSE(GColorWhite, GColorBlack), \
                  PBL_IF_COLOR_ELSE(GColorWhite, GColorBlack) }, \
  .urgency_warn = { PBL_IF_COLOR_ELSE(GColorYellow, GColorWhite), \
                    PBL_IF_COLOR_ELSE(GColorBlack, GColorBlack), \
                    PBL_IF_COLOR_ELSE(GColorDarkGreen, GColorBlack) }, \
  .urgency_alert = { PBL_IF_COLOR_ELSE(GColorRed, GColorWhite), \
                     GColorWhite, PBL_IF_COLOR_ELSE(GColorDarkGreen, GColorBlack) }, \
  .neutral_bg = PBL_IF_COLOR_ELSE(neutral, GColorWhite), \
  .neutral_fg = PBL_IF_COLOR_ELSE(GColorWhite, GColorBlack), \
  .warning_bg = PBL_IF_COLOR_ELSE(GColorYellow, GColorWhite), \
  .warning_fg = GColorBlack, \
  .error_bg = PBL_IF_COLOR_ELSE(GColorRed, GColorWhite), \
  .error_fg = PBL_IF_COLOR_ELSE(GColorWhite, GColorBlack) \
}

static const Theme s_themes[THEME_COUNT] = {
  [THEME_TOURNAMENT] = THEME(GColorDarkGreen, GColorPastelYellow, GColorMayGreen),
  [THEME_WOOD] = THEME(GColorBulgarianRose, GColorPastelYellow, GColorWindsorTan),
  [THEME_BW] = THEME(GColorDarkGray, GColorWhite, GColorLightGray),
  [THEME_XBOARD] = THEME(GColorDarkGreen, GColorIcterine, GColorKellyGreen)
};

const Theme *theme_get(void) {
  uint8_t selected = settings_theme();
  if (selected >= THEME_COUNT) {
    selected = THEME_TOURNAMENT;
  }
  return &s_themes[selected];
}

UrgencyColors theme_urgency(Urgency urgency) {
  const Theme *theme = theme_get();
  switch (urgency) {
    case URGENCY_WARN: return theme->urgency_warn;
    case URGENCY_ALERT: return theme->urgency_alert;
    case URGENCY_NEUTRAL: return (UrgencyColors){theme->neutral_bg, theme->neutral_fg, theme->neutral_fg};
    case URGENCY_OK:
    default: return theme->urgency_ok;
  }
}
