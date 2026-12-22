#include "main_window.h"

#include <pebble.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

#include "../core/comm.h"
#include "../core/game_model.h"
#include "../core/log.h"
#include "../core/l10n.h"
#include "../core/move_format.h"
#include "../core/settings.h"
#include "../core/time_format.h"
#include "theme.h"
#include "clock_schedule.h"
#include "resource_ids.auto.h"

static Window *s_window;
static Layer *s_layer;
static Animation *s_transition;
#if !defined(PBL_PLATFORM_APLITE)
static Layer *s_outgoing_layer;
typedef struct {
  Game game;
  uint8_t status_mode;
  char notice[48];
  uint16_t more_games;
} OutgoingScreen;
#endif
static GBitmap *s_piece_sheet;
static GBitmap *s_pieces[12];
#if !defined(PBL_COLOR)
// The mask sprites are this much wider and taller than the pieces, for the halo
// to the right of and below them. They fill a 17 px square.
#define PIECE_HALO 1
static GBitmap *s_piece_mask_sheet;
static GBitmap *s_piece_masks[12];
#endif
static AppTimer *s_notice_timer;
static AppTimer *s_clock_timer;
static bool s_wall_clock_subscribed;
static bool s_auto_clock_drawn;
static uint64_t s_last_auto_clock_draw_ms;
static bool s_waiting_for_initial_order;
static char s_message_title[40];
static char s_message_body[120];
static char s_notice[48];
static uint8_t s_severity;
static uint8_t s_status_mode;
static bool s_show_message = true;
static bool s_details;

static uint8_t prv_sprite_index(uint8_t piece) {
  if (piece == 0) {
    return 255;
  }
  const uint8_t piece_type = (piece - 1) % 8;
  const uint8_t is_black = piece >= 9;
  static const uint8_t indices[6] = {5, 4, 3, 2, 1, 0};
  if (piece_type > 5) {
    return 255;
  }
  return indices[piece_type] + (is_black ? 6 : 0);
}

static uint8_t prv_piece_at(const Game *game, uint8_t row, uint8_t col) {
  const bool rotate = !(game->flags & GAME_FLAG_USER_WHITE);
  if (rotate) {
    row = 7 - row;
    col = 7 - col;
  }
  const uint8_t square = row * 8 + col;
  const uint8_t nibble = square & 1 ? game->board[square / 2] & 0x0f :
                                      game->board[square / 2] >> 4;
  return nibble;
}

static void prv_draw_dither(GContext *ctx, GRect rect) {
  for (int16_t y = rect.origin.y; y < rect.origin.y + rect.size.h; y++) {
    for (int16_t x = rect.origin.x; x < rect.origin.x + rect.size.w; x++) {
      if (((x + y) & 1) == 0) {
        graphics_draw_pixel(ctx, GPoint(x, y));
      }
    }
  }
}

#if !defined(PBL_COLOR)
static void prv_draw_corner_markers(GContext *ctx, GRect rect) {
  const int16_t n = 4;
  graphics_draw_line(ctx, GPoint(rect.origin.x, rect.origin.y),
                     GPoint(rect.origin.x + n, rect.origin.y));
  graphics_draw_line(ctx, GPoint(rect.origin.x, rect.origin.y),
                     GPoint(rect.origin.x, rect.origin.y + n));
  graphics_draw_line(ctx, GPoint(rect.origin.x + rect.size.w - 1, rect.origin.y),
                     GPoint(rect.origin.x + rect.size.w - n - 1, rect.origin.y));
  graphics_draw_line(ctx, GPoint(rect.origin.x + rect.size.w - 1, rect.origin.y),
                     GPoint(rect.origin.x + rect.size.w - 1, rect.origin.y + n));
  graphics_draw_line(ctx, GPoint(rect.origin.x, rect.origin.y + rect.size.h - 1),
                     GPoint(rect.origin.x + n, rect.origin.y + rect.size.h - 1));
  graphics_draw_line(ctx, GPoint(rect.origin.x, rect.origin.y + rect.size.h - 1),
                     GPoint(rect.origin.x, rect.origin.y + rect.size.h - n - 1));
  graphics_draw_line(ctx, GPoint(rect.origin.x + rect.size.w - 1, rect.origin.y + rect.size.h - 1),
                     GPoint(rect.origin.x + rect.size.w - n - 1, rect.origin.y + rect.size.h - 1));
  graphics_draw_line(ctx, GPoint(rect.origin.x + rect.size.w - 1, rect.origin.y + rect.size.h - 1),
                     GPoint(rect.origin.x + rect.size.w - 1, rect.origin.y + rect.size.h - n - 1));
}
#endif

static void prv_board_geometry(GRect bounds, int16_t *x, int16_t *y,
                               int16_t *square, uint8_t *sprite_size) {
  if (bounds.size.w >= 240) {
    *x = 42;
    *y = 50;
    *square = 22;
    *sprite_size = 20;
  } else if (bounds.size.w >= 200) {
    *x = 4;
    *y = 34;
    *square = 24;
    *sprite_size = 20;
  } else if (bounds.size.w >= 180) {
    *x = 26;
    *y = 26;
    *square = 16;
    *sprite_size = 16;
  } else {
    *x = 4;
    *y = 28;
    *square = 17;
    *sprite_size = 16;
  }
}

static void prv_draw_last_move(GContext *ctx, const Game *game, int16_t board_x,
                               int16_t board_y, int16_t square) {
  const uint8_t squares[2] = {game->last_from, game->last_to};
  for (uint8_t i = 0; i < 2; i++) {
    if (squares[i] >= 64) {
      continue;
    }
    uint8_t row = squares[i] / 8;
    uint8_t col = squares[i] % 8;
    if (!(game->flags & GAME_FLAG_USER_WHITE)) {
      row = 7 - row;
      col = 7 - col;
    }
    const GRect rect = GRect(board_x + col * square, board_y + row * square, square, square);
#if defined(PBL_COLOR)
    graphics_context_set_fill_color(ctx, theme_get()->last_move);
    graphics_fill_rect(ctx, rect, 0, GCornerNone);
#else
    graphics_context_set_stroke_color(ctx, GColorBlack);
    prv_draw_corner_markers(ctx, rect);
#endif
  }
}

#define BOARD_FRAME 2

static void prv_draw_frame(GContext *ctx, int16_t board_x, int16_t board_y, int16_t square) {
  graphics_context_set_stroke_color(ctx, theme_get()->board_outline);
  for (int16_t i = 1; i <= BOARD_FRAME; i++) {
    graphics_draw_rect(ctx, GRect(board_x - i, board_y - i, square * 8 + 2 * i,
                                  square * 8 + 2 * i));
  }
}

static void prv_draw_board(GContext *ctx, const Game *game, GRect bounds) {
  int16_t board_x, board_y, square;
  uint8_t sprite_size;
  prv_board_geometry(bounds, &board_x, &board_y, &square, &sprite_size);
  const Theme *theme = theme_get();
  const bool color = PBL_IF_COLOR_ELSE(true, false);

  for (uint8_t row = 0; row < 8; row++) {
    for (uint8_t col = 0; col < 8; col++) {
      GRect rect = GRect(board_x + col * square, board_y + row * square, square, square);
      const bool light = ((row + col) & 1) == 0;
      graphics_context_set_fill_color(ctx, light ? theme->square_light : theme->square_dark);
      graphics_fill_rect(ctx, rect, 0, GCornerNone);
      if (!color && !light) {
        graphics_context_set_stroke_color(ctx, GColorWhite);
        prv_draw_dither(ctx, rect);
      }
    }
  }

  if (!game) {
    prv_draw_frame(ctx, board_x, board_y, square);
    return;
  }

  if (color) {
    prv_draw_last_move(ctx, game, board_x, board_y, square);
  }

  if (game->flags & GAME_FLAG_CHECK) {
    const uint8_t king = (game->flags & GAME_FLAG_WHITE_TO_MOVE) ? 6 : 14;
    for (uint8_t row = 0; row < 8; row++) {
      for (uint8_t col = 0; col < 8; col++) {
        if (prv_piece_at(game, row, col) == king) {
          GRect rect = GRect(board_x + col * square, board_y + row * square, square, square);
          if (color) {
            graphics_context_set_fill_color(ctx, theme->check);
            graphics_fill_rect(ctx, rect, 0, GCornerNone);
          } else {
            graphics_context_set_stroke_color(ctx, GColorBlack);
            prv_draw_dither(ctx, rect);
            graphics_draw_rect(ctx, rect);
          }
        }
      }
    }
  }

  for (uint8_t row = 0; row < 8; row++) {
    for (uint8_t col = 0; col < 8; col++) {
      const uint8_t index = prv_sprite_index(prv_piece_at(game, row, col));
      if (index >= 12 || !s_pieces[index]) {
        continue;
      }
      const GRect rect = GRect(board_x + col * square + (square - sprite_size) / 2,
                               board_y + row * square + (square - sprite_size) / 2,
                               sprite_size, sprite_size);
#if defined(PBL_COLOR)
      graphics_context_set_compositing_mode(ctx, GCompOpSet);
#else
      if (!s_piece_masks[index]) {
        continue;
      }
      graphics_context_set_compositing_mode(ctx, GCompOpOr);
      const GRect mask_rect = GRect(rect.origin.x, rect.origin.y, sprite_size + PIECE_HALO,
                                    sprite_size + PIECE_HALO);
      graphics_draw_bitmap_in_rect(ctx, s_piece_masks[index], mask_rect);
      graphics_context_set_compositing_mode(ctx, GCompOpAnd);
#endif
      graphics_draw_bitmap_in_rect(ctx, s_pieces[index], rect);
    }
  }

  // The piece halos reach the edge of the square and would erase the markers.
  if (!color) {
    prv_draw_last_move(ctx, game, board_x, board_y, square);
  }
  prv_draw_frame(ctx, board_x, board_y, square);
}

static int32_t prv_remaining(const Game *game) {
  if (!game || (game->flags & (GAME_FLAG_ENDED | GAME_FLAG_NO_CLOCK)) || !game->deadline) {
    return 0;
  }
  return game->deadline - (int32_t)time(NULL);
}

static bool prv_user_to_move(const Game *game) {
  return game && (game->flags & GAME_FLAG_USER_TO_MOVE) && !(game->flags & GAME_FLAG_ENDED);
}

// Urgency colours mark the user's turn; the opponent's turn and ended games stay neutral.
static Urgency prv_urgency(const Game *game) {
  if (!prv_user_to_move(game)) {
    return URGENCY_NEUTRAL;
  }
  return time_format_urgency(prv_remaining(game), game->period,
                             game->flags & GAME_FLAG_NO_CLOCK);
}

static bool prv_has_ratings(const Game *game) {
  return game && (game->ratings[0] > 0 || game->ratings[1] > 0);
}

static void prv_format_rating(char *buffer, size_t size, int16_t rating) {
  if (rating > 0) {
    snprintf(buffer, size, "%d", rating);
  } else {
    snprintf(buffer, size, "N/A");
  }
}

#if !defined(PBL_PLATFORM_CHALK)
static uint8_t prv_next_mode(uint8_t current, const Game *game) {
  const uint8_t modes = settings_modes();
  for (uint8_t i = 1; i <= 5; i++) {
    const uint8_t candidate = (current + i) % 6;
    if (candidate == 0 ||
        (candidate == 1 && (modes & STATUS_MODE_MOVES)) ||
        (candidate == 2 && (modes & STATUS_MODE_CLOCKS)) ||
        (candidate == 3 && (modes & STATUS_MODE_RATINGS) && prv_has_ratings(game)) ||
        (candidate == 4 && (modes & STATUS_MODE_SOURCE)) ||
        (candidate == 5 && (modes & STATUS_MODE_WALL_CLOCK))) {
      return candidate;
    }
  }
  return 0;
}
#endif

static void prv_draw_centered(GContext *ctx, const char *text, GFont font, GRect rect,
                              GTextAlignment alignment) {
  graphics_draw_text(ctx, text, font, rect, GTextOverflowModeTrailingEllipsis,
                     alignment, NULL);
}

static bool prv_fits(const char *text, GFont font, int16_t width) {
  return graphics_text_layout_get_content_size(text, font, GRect(0, 0, 1000, 100),
             GTextOverflowModeWordWrap, GTextAlignmentLeft).w <= width;
}

// Prefers the expanded form (`N Days`, `hh:mm`, `mm:ss`) and falls back to the compact form.
static void prv_format_time(int32_t seconds, GFont font, int16_t width, const char *prefix,
                            char *buffer, size_t length) {
  char time_text[20];
  time_format_remaining(seconds, TIME_FORMAT_FULL, time_text, sizeof(time_text));
  snprintf(buffer, length, "%s%s", prefix, time_text);
  if (!prv_fits(buffer, font, width)) {
    time_format_remaining(seconds, TIME_FORMAT_SHORT, time_text, sizeof(time_text));
    snprintf(buffer, length, "%s%s", prefix, time_text);
  }
}

static void prv_draw_moves(GContext *ctx, const Game *game, GFont font, GRect rect,
                           GTextAlignment alignment) {
  if (!game->moves[0]) {
    prv_draw_centered(ctx, l10n(STR_MOVES_UNAVAILABLE), font, rect, alignment);
    return;
  }
  char moves[64];
  snprintf(moves, sizeof(moves), "%s", game->moves);
  while (!prv_fits(moves, font, rect.size.w)) {
    if (!move_format_drop_oldest(moves, sizeof(moves))) break;
  }
  graphics_draw_text(ctx, moves, font, rect, GTextOverflowModeWordWrap, alignment, NULL);
}

static void prv_draw_status(GContext *ctx, const Game *game, GRect bounds,
                            uint8_t status_mode, const char *notice) {
  const Theme *theme = theme_get();
  const int32_t remaining = prv_remaining(game);
  const bool no_clock = !game || (game->flags & (GAME_FLAG_ENDED | GAME_FLAG_NO_CLOCK));
  const UrgencyColors colors = theme_urgency(prv_urgency(game));
  const bool color = PBL_IF_COLOR_ELSE(true, false);
  const bool round = PBL_IF_ROUND_ELSE(true, false);
  const bool large = bounds.size.w >= 200;
  const bool bold = !game || prv_user_to_move(game);
  const GFont font = fonts_get_system_font(large ? (bold ? FONT_KEY_GOTHIC_18_BOLD : FONT_KEY_GOTHIC_18)
                                                 : (bold ? FONT_KEY_GOTHIC_14_BOLD : FONT_KEY_GOTHIC_14));
  const int16_t status_height = bounds.size.w >= 200 ? 28 : 22;
  GRect status_rect = GRect(0, 0, bounds.size.w, status_height);
  if (round && bounds.size.w >= 240) {
    status_rect = GRect(62, 22, 136, 24);
  }
  graphics_context_set_fill_color(ctx, colors.bg);
  if (bounds.size.w >= 180) {
    graphics_fill_rect(ctx, GRect(0, 0, bounds.size.w, bounds.size.h), 0, GCornerNone);
  }

  if (!game) {
    prv_draw_centered(ctx, l10n(STR_NO_GAMES), font, status_rect, GTextAlignmentCenter);
    return;
  }

  graphics_context_set_text_color(ctx, colors.fg);
  if (game->flags & GAME_FLAG_ENDED) {
    graphics_context_set_fill_color(ctx, theme->neutral_bg);
    graphics_fill_rect(ctx, status_rect, 0, GCornerNone);
    graphics_context_set_text_color(ctx, theme->neutral_fg);
  }

  const uint8_t mode = clock_schedule_status_mode(status_mode, game, settings_modes());
  if (notice[0]) {
    graphics_context_set_text_color(ctx, color ? GColorWhite : GColorBlack);
    prv_draw_centered(ctx, notice, font, status_rect, GTextAlignmentCenter);
    return;
  }

  if (round && bounds.size.w < 200) {
    char time_text[20];
    prv_format_time(remaining, font, status_rect.size.w, "", time_text, sizeof(time_text));
    if (game->flags & GAME_FLAG_ENDED) {
      snprintf(time_text, sizeof(time_text), "%s", game->result[0] ? game->result : "Ended");
    } else if (game->flags & GAME_FLAG_NO_CLOCK) {
      snprintf(time_text, sizeof(time_text), "%s", l10n(STR_NO_CLOCK));
    }
    prv_draw_centered(ctx, time_text, font, status_rect, GTextAlignmentCenter);
  } else if (round && bounds.size.w >= 240 && mode == 0) {
    char time_text[20];
    char status_text[80];
    if (game->flags & GAME_FLAG_ENDED) {
      snprintf(time_text, sizeof(time_text), "%s", game->result[0] ? game->result : "Ended");
    } else if (game->flags & GAME_FLAG_NO_CLOCK) {
      snprintf(time_text, sizeof(time_text), "%s", l10n(STR_NO_CLOCK));
    }
    if (no_clock) {
      snprintf(status_text, sizeof(status_text), "%s %s", game->opponent, time_text);
    } else {
      char prefix[30];
      snprintf(prefix, sizeof(prefix), "%s ", game->opponent);
      prv_format_time(remaining, font, status_rect.size.w, prefix, status_text, sizeof(status_text));
    }
    prv_draw_centered(ctx, status_text, font, status_rect, GTextAlignmentCenter);
  } else if (mode == 1) {
    prv_draw_moves(ctx, game, font, status_rect, GTextAlignmentRight);
  } else if (mode == 2 || mode == 3) {
    const int16_t half = status_rect.size.w / 2;
    const bool ratings = mode == 3;
    char left[12], right[12];
    if (ratings) {
      prv_format_rating(left, sizeof(left), game->ratings[0]);
      prv_format_rating(right, sizeof(right), game->ratings[1]);
    } else {
      if (no_clock) {
        snprintf(left, sizeof(left), "--");
        snprintf(right, sizeof(right), "--");
      } else {
        const int32_t now = (int32_t)time(NULL);
        const int16_t width = half - 4;
        prv_format_time(game_model_clock_remaining(game, true, now), font, width, "",
                        left, sizeof(left));
        prv_format_time(game_model_clock_remaining(game, false, now), font, width, "",
                        right, sizeof(right));
      }
    }
    graphics_context_set_fill_color(ctx, GColorWhite);
    graphics_fill_rect(ctx, GRect(status_rect.origin.x, status_rect.origin.y,
                                  half, status_rect.size.h), 0, GCornerNone);
    graphics_context_set_text_color(ctx, GColorBlack);
    prv_draw_centered(ctx, left, font,
                      GRect(status_rect.origin.x, status_rect.origin.y, half, status_rect.size.h),
                      GTextAlignmentCenter);
    graphics_context_set_fill_color(ctx, GColorBlack);
    graphics_fill_rect(ctx, GRect(status_rect.origin.x + half, status_rect.origin.y,
                                  status_rect.size.w - half, status_rect.size.h), 0, GCornerNone);
    graphics_context_set_text_color(ctx, GColorWhite);
    prv_draw_centered(ctx, right, font,
                      GRect(status_rect.origin.x + half, status_rect.origin.y,
                            status_rect.size.w - half, status_rect.size.h),
                      GTextAlignmentCenter);
  } else if (mode == 4) {
    prv_draw_centered(ctx, game->tc_label, font, status_rect, GTextAlignmentCenter);
  } else if (mode == 5) {
    char time_text[20];
    clock_copy_time_string(time_text, sizeof(time_text));
    prv_draw_centered(ctx, time_text, font, status_rect, GTextAlignmentCenter);
  } else {
    char time_text[20];
    const int16_t split = status_rect.size.w * 2 / 3;
    prv_format_time(remaining, font, status_rect.size.w - split, "", time_text, sizeof(time_text));
    if (game->flags & GAME_FLAG_ENDED) {
      snprintf(time_text, sizeof(time_text), "%s", game->result[0] ? game->result : "Ended");
    } else if (game->flags & GAME_FLAG_NO_CLOCK) {
      snprintf(time_text, sizeof(time_text), "%s", l10n(STR_NO_CLOCK));
    }
    prv_draw_centered(ctx, game->opponent, font,
                      GRect(status_rect.origin.x, status_rect.origin.y, split, status_rect.size.h),
                      GTextAlignmentLeft);
    prv_draw_centered(ctx, time_text, font,
                      GRect(status_rect.origin.x + split, status_rect.origin.y,
                            status_rect.size.w - split, status_rect.size.h),
                      GTextAlignmentRight);
  }

  if (!no_clock && mode != 2 && mode != 3 && mode != 4) {
    // The bar drains from the opposite side on the opponent's turn, which matters most on B&W displays.
    const bool reversed = !prv_user_to_move(game);
    if (PBL_IF_ROUND_ELSE(true, false)) {
      const int32_t angle = clock_schedule_progress(remaining, game->period, 360);
      if (angle > 0) {
        const int32_t start = reversed ? 360 - angle : 0;
        graphics_context_set_fill_color(ctx, colors.bar);
        graphics_fill_radial(ctx, bounds, GOvalScaleModeFitCircle, 4,
                             DEG_TO_TRIGANGLE(start), DEG_TO_TRIGANGLE(start + angle));
      }
    } else {
      const int16_t width = clock_schedule_progress(remaining, game->period, bounds.size.w);
      graphics_context_set_fill_color(ctx, colors.bar);
      graphics_fill_rect(ctx, GRect(reversed ? bounds.size.w - width : 0,
                                    status_rect.origin.y + status_rect.size.h - 2,
                                    width, 3), 0, GCornerNone);
    }
  }
}

static void prv_draw_details(GContext *ctx, const Game *game, GRect bounds) {
  char lines[5][64];
  char time_text[20];
  const int32_t remaining = prv_remaining(game);
  const GFont font = fonts_get_system_font(FONT_KEY_GOTHIC_14);
  const char *label = (game->flags & GAME_FLAG_USER_TO_MOVE) ? "Your move: " : "Opponent: ";
  prv_format_time(remaining, font, bounds.size.w - 24, label, lines[2], sizeof(lines[2]));
  if (game->flags & GAME_FLAG_ENDED) {
    snprintf(time_text, sizeof(time_text), "%s", game->result[0] ? game->result : "Ended");
  } else if (game->flags & GAME_FLAG_NO_CLOCK) {
    snprintf(time_text, sizeof(time_text), "%s", l10n(STR_NO_CLOCK));
  }
  snprintf(lines[0], sizeof(lines[0]), "%s", game->opponent);
  char user_rating[8], opponent_rating[8];
  prv_format_rating(user_rating, sizeof(user_rating), game->ratings[0]);
  prv_format_rating(opponent_rating, sizeof(opponent_rating), game->ratings[1]);
  snprintf(lines[1], sizeof(lines[1]), "You %s vs %s", user_rating, opponent_rating);
  if (game->flags & (GAME_FLAG_ENDED | GAME_FLAG_NO_CLOCK)) {
    snprintf(lines[2], sizeof(lines[2]), "%s%s", label, time_text);
  }
  snprintf(lines[4], sizeof(lines[4]), "%s", game->tc_label);

  graphics_context_set_text_color(ctx, theme_urgency(prv_urgency(game)).fg);
  for (uint8_t i = 0; i < 5; i++) {
    const GRect rect = GRect(12, 30 + i * 22, bounds.size.w - 24, 20);
    if (i == 3) {
      prv_draw_moves(ctx, game, font, rect, GTextAlignmentRight);
    } else {
      prv_draw_centered(ctx, lines[i], font, rect, GTextAlignmentCenter);
    }
  }
}

static void prv_draw_message(GContext *ctx, GRect bounds) {
  const Theme *theme = theme_get();
  GColor bg = theme->neutral_bg;
  GColor fg = theme->neutral_fg;
  if (s_severity == 2) {
    bg = theme->warning_bg;
    fg = theme->warning_fg;
  } else if (s_severity >= 3) {
    bg = theme->error_bg;
    fg = theme->error_fg;
  }
  graphics_context_set_fill_color(ctx, bg);
  graphics_fill_rect(ctx, bounds, 0, GCornerNone);
  graphics_context_set_text_color(ctx, fg);
  graphics_draw_text(ctx, s_message_title, fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),
                     GRect(8, bounds.size.h / 4, bounds.size.w - 16, 36),
                     GTextOverflowModeTrailingEllipsis, GTextAlignmentCenter, NULL);
  graphics_draw_text(ctx, s_message_body, fonts_get_system_font(FONT_KEY_GOTHIC_14),
                     GRect(12, bounds.size.h / 4 + 40, bounds.size.w - 24, bounds.size.h / 2),
                     GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
}

static void prv_draw_game(GContext *ctx, const Game *game, GRect bounds,
                          uint8_t status_mode, const char *notice, uint16_t more_games) {
  const UrgencyColors colors = theme_urgency(prv_urgency(game));
  graphics_context_set_fill_color(ctx, colors.bg);
  graphics_fill_rect(ctx, bounds, 0, GCornerNone);
  prv_draw_status(ctx, game, bounds, status_mode, notice);
  prv_draw_board(ctx, game, bounds);
  if (more_games) {
    char text[32];
    snprintf(text, sizeof(text), "%u %s", more_games, l10n(STR_MORE_GAMES));
    graphics_context_set_text_color(ctx, GColorWhite);
    prv_draw_centered(ctx, text, fonts_get_system_font(FONT_KEY_GOTHIC_14),
                      GRect(0, bounds.size.h - 20, bounds.size.w, 20), GTextAlignmentCenter);
  }
}

static uint16_t prv_more_games(void) {
  return game_model_total() > game_model_count() &&
         game_model_selected() == game_model_count() - 1 ?
         game_model_total() - game_model_count() : 0;
}

static void prv_layer_update_proc(Layer *layer, GContext *ctx) {
  const GRect bounds = layer_get_bounds(layer);
  const Game *game = game_model_get(game_model_selected());
  if (s_show_message) {
    prv_draw_message(ctx, bounds);
  } else if (PBL_IF_ROUND_ELSE(true, false) && bounds.size.w < 200 && s_details && game) {
    graphics_context_set_fill_color(ctx, theme_urgency(prv_urgency(game)).bg);
    graphics_fill_rect(ctx, bounds, 0, GCornerNone);
    prv_draw_details(ctx, game, bounds);
  } else {
    prv_draw_game(ctx, game, bounds, s_status_mode, s_notice, prv_more_games());
  }
#if defined(CHESSVIEWER_STORE_CAPTURE)
  uint32_t board_hash = 0;
  if (game) {
    for (size_t i = 0; i < sizeof(game->board); i++) {
      board_hash = board_hash * 31 + game->board[i];
    }
  }
  APP_LOG(APP_LOG_LEVEL_INFO, "STORE_SCREEN %lu %u %u %u %u %u %lu %u %u",
          (unsigned long)(game ? game->id : 0), settings_theme(), s_status_mode,
          game ? game->flags : 0, s_show_message, s_details, (unsigned long)board_hash,
          game ? game->last_from : 255, game ? game->last_to : 255);
#endif
}

#if !defined(PBL_PLATFORM_APLITE)
static void prv_outgoing_update_proc(Layer *layer, GContext *ctx) {
  const OutgoingScreen *screen = layer_get_data(layer);
  prv_draw_game(ctx, &screen->game, layer_get_bounds(layer),
                screen->status_mode, screen->notice, screen->more_games);
}

static void prv_clear_outgoing(void) {
  if (s_outgoing_layer) {
    layer_destroy(s_outgoing_layer);
    s_outgoing_layer = NULL;
  }
}

static void prv_capture_outgoing(void) {
  const Game *game = game_model_get(game_model_selected());
  if (!game || s_show_message) {
    return;
  }
  s_outgoing_layer = layer_create_with_data(layer_get_frame(s_layer), sizeof(OutgoingScreen));
  if (!s_outgoing_layer) {
    CV_LOG_WARNING("Unable to retain outgoing screen; skipping slide");
    return;
  }
  OutgoingScreen *screen = layer_get_data(s_outgoing_layer);
  screen->game = *game;
  screen->status_mode = s_status_mode;
  snprintf(screen->notice, sizeof(screen->notice), "%s", s_notice);
  screen->more_games = prv_more_games();
  layer_set_update_proc(s_outgoing_layer, prv_outgoing_update_proc);
  layer_insert_below_sibling(s_outgoing_layer, s_layer);
}
#endif

static void prv_schedule_clock(void);
static void prv_clock_changed(void *context);

static void prv_auto_clock_changed(void) {
  time_t now;
  uint16_t millis;
  time_ms(&now, &millis);
  const uint64_t now_ms = (uint64_t)now * 1000 + millis;
  const uint32_t throttle = s_auto_clock_drawn ?
    clock_schedule_throttle(now_ms, s_last_auto_clock_draw_ms) : 0;
  if (throttle) {
    if (s_clock_timer) app_timer_cancel(s_clock_timer);
    s_clock_timer = app_timer_register(throttle, prv_clock_changed, NULL);
    return;
  }
  s_auto_clock_drawn = true;
  s_last_auto_clock_draw_ms = now_ms;
  if (s_layer) layer_mark_dirty(s_layer);
  prv_schedule_clock();
}

static void prv_wall_clock_tick(struct tm *tick_time, TimeUnits units_changed) {
  (void)tick_time;
  (void)units_changed;
  prv_auto_clock_changed();
}

static void prv_clock_changed(void *context) {
  (void)context;
  s_clock_timer = NULL;
  prv_auto_clock_changed();
}

static void prv_schedule_clock(void) {
  if (s_clock_timer) {
    app_timer_cancel(s_clock_timer);
    s_clock_timer = NULL;
  }
  const Game *game = game_model_get(game_model_selected());
  if (!s_layer) return;
  const GRect bounds = layer_get_bounds(s_layer);
  const bool small_round = PBL_IF_ROUND_ELSE(true, false) && bounds.size.w < 200;
  const bool details = small_round && s_details;
  const uint8_t modes = settings_modes();
  const uint8_t mode = clock_schedule_status_mode(s_status_mode, game, modes);
  const VisibleClock visible = clock_schedule_visible(game, mode, modes, s_show_message,
                                                       s_notice[0] != '\0', small_round, details);
  const bool wall_visible = visible == VISIBLE_CLOCK_WALL;
  if (wall_visible != s_wall_clock_subscribed) {
    if (wall_visible) tick_timer_service_subscribe(MINUTE_UNIT, prv_wall_clock_tick);
    else tick_timer_service_unsubscribe();
    s_wall_clock_subscribed = wall_visible;
  }

  time_t now;
  uint16_t millis;
  time_ms(&now, &millis);
  int32_t delay = clock_schedule_indicators(game, mode, modes, s_show_message,
                                             s_notice[0] != '\0', details, (int32_t)now,
                                             PBL_IF_ROUND_ELSE(360, bounds.size.w));
  if (visible == VISIBLE_CLOCK_GAME) {
    const int32_t remaining = game->deadline - (int32_t)now;
    const bool bold = prv_user_to_move(game);
    const bool large = bounds.size.w >= 200;
    const GFont font = fonts_get_system_font(details ? FONT_KEY_GOTHIC_14 :
        (large ? (bold ? FONT_KEY_GOTHIC_18_BOLD : FONT_KEY_GOTHIC_18) :
                 (bold ? FONT_KEY_GOTHIC_14_BOLD : FONT_KEY_GOTHIC_14)));
    int16_t width = bounds.size.w;
    char prefix[30] = "";
    if (details) {
      width -= 24;
      snprintf(prefix, sizeof(prefix), "%s", bold ? "Your move: " : "Opponent: ");
    } else if (PBL_IF_ROUND_ELSE(true, false) && bounds.size.w >= 240 && mode == 0) {
      width = 136;
      snprintf(prefix, sizeof(prefix), "%s ", game->opponent);
    } else if (!small_round && mode == 2) {
      width = (PBL_IF_ROUND_ELSE(true, false) && bounds.size.w >= 240 ? 136 : width) / 2 - 4;
    } else if (!small_round) {
      width -= width * 2 / 3;
    }
    char text[64], formatted[20];
    time_format_remaining(remaining, TIME_FORMAT_FULL, formatted, sizeof(formatted));
    snprintf(text, sizeof(text), "%s%s", prefix, formatted);
    const TimeFormatStyle style = prv_fits(text, font, width) ? TIME_FORMAT_FULL : TIME_FORMAT_SHORT;
    const int32_t text_delay = time_format_next_change(remaining, style);
    if (text_delay > 0 && (!delay || text_delay < delay)) delay = text_delay;
  }
  if (delay > 0) {
    if (delay > 4294967) delay = 4294967;
    uint32_t delay_ms = (uint32_t)delay * 1000 - millis;
    if (delay_ms < 1000) delay_ms = 1000;
    s_clock_timer = app_timer_register(delay_ms, prv_clock_changed, NULL);
  }
}

static void prv_clear_notice(void *context) {
  s_notice_timer = NULL;
  s_notice[0] = '\0';
  if (s_layer) {
    layer_mark_dirty(s_layer);
  }
  prv_schedule_clock();
}

static void prv_show_count_notice(void) {
  const uint16_t count = game_model_total() > game_model_count() ?
                         game_model_total() - game_model_count() : 0;
  if (!count) {
    return;
  }
  snprintf(s_notice, sizeof(s_notice), "%u %s", count, l10n(STR_MORE_GAMES));
  if (s_notice_timer) {
    app_timer_cancel(s_notice_timer);
  }
  s_notice_timer = app_timer_register(2000, prv_clear_notice, NULL);
  prv_schedule_clock();
}

static void prv_transition_stopped(Animation *animation, bool finished, void *context) {
  (void)finished;
  (void)context;
  if (s_transition == animation) {
    s_transition = NULL;
#if !defined(PBL_PLATFORM_APLITE)
    prv_clear_outgoing();
#endif
    if (s_layer) {
      layer_set_frame(s_layer, layer_get_bounds(window_get_root_layer(s_window)));
      layer_mark_dirty(s_layer);
    }
  }
  animation_destroy(animation);
}

static PropertyAnimation *prv_create_frame_animation(Layer *layer, GRect from, GRect to,
                                                      uint32_t duration,
                                                      AnimationCurve curve) {
  PropertyAnimation *property = property_animation_create_layer_frame(layer, &from, &to);
  if (!property) {
    return NULL;
  }
  Animation *animation = (Animation *)property;
  if (!animation_set_duration(animation, duration) ||
      !animation_set_curve(animation, curve)) {
    property_animation_destroy(property);
    return NULL;
  }
  return property;
}

static bool prv_schedule_transition(Animation *animation) {
  if (!animation) {
    return false;
  }
  if (!animation_set_handlers(animation, (AnimationHandlers) {
        .stopped = prv_transition_stopped
      }, NULL)) {
    animation_destroy(animation);
    return false;
  }
  s_transition = animation;
  if (!animation_schedule(animation)) {
    s_transition = NULL;
    animation_destroy(animation);
    return false;
  }
  return true;
}

static void prv_bounce(int direction) {
  if (!s_layer || s_transition || !settings_animations()) {
    return;
  }
  const GRect base = layer_get_frame(s_layer);
  GRect offset = base;
  offset.origin.y -= direction * 6;
  PropertyAnimation *out = prv_create_frame_animation(
      s_layer, base, offset, 75, AnimationCurveEaseOut);
  PropertyAnimation *back = prv_create_frame_animation(
      s_layer, offset, base, 75, AnimationCurveEaseIn);
  if (!out || !back) {
    if (out) animation_destroy((Animation *)out);
    if (back) animation_destroy((Animation *)back);
    CV_LOG_WARNING("Unable to create end-of-list animation");
    return;
  }
  Animation *sequence = animation_sequence_create((Animation *)out,
                                                  (Animation *)back, NULL);
  if (!sequence) {
    animation_destroy((Animation *)out);
    animation_destroy((Animation *)back);
    CV_LOG_WARNING("Unable to create end-of-list animation sequence");
    return;
  }
  if (!prv_schedule_transition(sequence)) {
    CV_LOG_WARNING("Unable to schedule end-of-list animation");
  }
}

static void prv_slide(int direction) {
#if !defined(PBL_PLATFORM_APLITE)
  if (!s_outgoing_layer) {
    return;
  }
  const GRect target = layer_get_frame(s_layer);
  GRect start = target;
  start.origin.y += direction * layer_get_bounds(s_layer).size.h;
  GRect end = target;
  end.origin.y -= direction * target.size.h;
  PropertyAnimation *slide = prv_create_frame_animation(
      s_layer, start, target, 200, AnimationCurveEaseOut);
  PropertyAnimation *out = prv_create_frame_animation(
      s_outgoing_layer, target, end, 200, AnimationCurveEaseOut);
  if (!slide || !out) {
    if (slide) animation_destroy((Animation *)slide);
    if (out) animation_destroy((Animation *)out);
    prv_clear_outgoing();
    CV_LOG_WARNING("Unable to create game transition");
    return;
  }
  Animation *spawn = animation_spawn_create((Animation *)slide, (Animation *)out, NULL);
  if (!spawn) {
    animation_destroy((Animation *)slide);
    animation_destroy((Animation *)out);
    prv_clear_outgoing();
    CV_LOG_WARNING("Unable to create game transition group");
    return;
  }
  layer_set_frame(s_layer, start);
  if (!prv_schedule_transition(spawn)) {
    prv_clear_outgoing();
    layer_set_frame(s_layer, target);
    layer_mark_dirty(s_layer);
    CV_LOG_WARNING("Unable to schedule game transition");
  }
#else
  (void)direction;
#endif
}

static void prv_move_selection(int direction) {
  if (s_details || s_transition) {
    return;
  }
  const uint16_t count = game_model_count();
  if (count < 2) {
    if (game_model_total() > count) {
      prv_show_count_notice();
    }
    prv_bounce(direction);
    return;
  }
  const int next = (int)game_model_selected() + direction;
  if (next < 0 || next >= count) {
    prv_show_count_notice();
    prv_bounce(direction);
    return;
  }
#if !defined(PBL_PLATFORM_APLITE)
  if (settings_animations()) {
    prv_capture_outgoing();
  }
#endif
  game_model_select(next);
  s_status_mode = settings_status_mode();
  prv_slide(direction);
  layer_mark_dirty(s_layer);
  prv_schedule_clock();
}

static void prv_up_click(ClickRecognizerRef recognizer, void *context) {
  (void)recognizer;
  (void)context;
  prv_move_selection(-1);
}

static void prv_down_click(ClickRecognizerRef recognizer, void *context) {
  (void)recognizer;
  (void)context;
  prv_move_selection(1);
}

static void prv_select_click(ClickRecognizerRef recognizer, void *context) {
  (void)recognizer;
  (void)context;
  if (s_transition || s_details) {
    return;
  }
#if defined(PBL_PLATFORM_CHALK)
  s_details = !s_details;
#else
  s_status_mode = prv_next_mode(s_status_mode, game_model_get(game_model_selected()));
  settings_set_status_mode(s_status_mode);
#endif
  layer_mark_dirty(s_layer);
  prv_schedule_clock();
}

static void prv_select_long(ClickRecognizerRef recognizer, void *context) {
  (void)recognizer;
  (void)context;
  comm_send_refresh_request();
  main_window_show_notice(l10n(STR_REFRESHING));
}

static void prv_back_click(ClickRecognizerRef recognizer, void *context) {
  (void)recognizer;
  (void)context;
  if (s_details) {
    s_details = false;
    layer_mark_dirty(s_layer);
    prv_schedule_clock();
  } else {
    window_stack_pop(true);
  }
}

static void prv_click_config(void *context) {
  window_single_click_subscribe(BUTTON_ID_UP, prv_up_click);
  window_single_click_subscribe(BUTTON_ID_DOWN, prv_down_click);
  window_single_click_subscribe(BUTTON_ID_SELECT, prv_select_click);
  window_long_click_subscribe(BUTTON_ID_SELECT, 700, prv_select_long, NULL);
  window_single_click_subscribe(BUTTON_ID_BACK, prv_back_click);
}

static void prv_window_load(Window *window) {
  Layer *root = window_get_root_layer(window);
  const GRect bounds = layer_get_bounds(root);
  s_layer = layer_create(bounds);
  layer_set_update_proc(s_layer, prv_layer_update_proc);
  layer_add_child(root, s_layer);

  uint8_t sprite_size = 16;
#if defined(PBL_COLOR)
#ifdef RESOURCE_ID_PIECES_20
  if (bounds.size.w >= 200 && bounds.size.w != 180) {
    sprite_size = 20;
    s_piece_sheet = gbitmap_create_with_resource(RESOURCE_ID_PIECES_20);
  }
#endif
  if (!s_piece_sheet) {
    sprite_size = 16;
    s_piece_sheet = gbitmap_create_with_resource(RESOURCE_ID_PIECES_16);
  }
#else
  s_piece_sheet = gbitmap_create_with_resource(RESOURCE_ID_PIECES_16_MONO);
  s_piece_mask_sheet = gbitmap_create_with_resource(RESOURCE_ID_PIECES_16_MASK);
  if (s_piece_mask_sheet) {
    const uint8_t mask_size = sprite_size + PIECE_HALO;
    for (uint8_t i = 0; i < 12; i++) {
      s_piece_masks[i] = gbitmap_create_as_sub_bitmap(s_piece_mask_sheet,
          GRect(i * mask_size, 0, mask_size, mask_size));
    }
  }
#endif
  if (!s_piece_sheet
#if !defined(PBL_COLOR)
      || !s_piece_mask_sheet
#endif
  ) {
    CV_LOG_ERROR("Unable to load piece sprites");
  }
  if (s_piece_sheet) {
    for (uint8_t i = 0; i < 12; i++) {
      s_pieces[i] = gbitmap_create_as_sub_bitmap(s_piece_sheet,
          GRect(i * sprite_size, 0, sprite_size, sprite_size));
    }
  }
  layer_mark_dirty(s_layer);
  prv_schedule_clock();
}

static void prv_window_unload(Window *window) {
  s_auto_clock_drawn = false;
  if (s_wall_clock_subscribed) {
    tick_timer_service_unsubscribe();
    s_wall_clock_subscribed = false;
  }
  if (s_clock_timer) {
    app_timer_cancel(s_clock_timer);
    s_clock_timer = NULL;
  }
  if (s_transition) {
    animation_unschedule(s_transition);
  }
  if (s_notice_timer) {
    app_timer_cancel(s_notice_timer);
    s_notice_timer = NULL;
  }
  for (uint8_t i = 0; i < 12; i++) {
    if (s_pieces[i]) {
      gbitmap_destroy(s_pieces[i]);
      s_pieces[i] = NULL;
    }
#if !defined(PBL_COLOR)
    if (s_piece_masks[i]) {
      gbitmap_destroy(s_piece_masks[i]);
      s_piece_masks[i] = NULL;
    }
#endif
  }
#if !defined(PBL_COLOR)
  if (s_piece_mask_sheet) {
    gbitmap_destroy(s_piece_mask_sheet);
    s_piece_mask_sheet = NULL;
  }
#endif
  if (s_piece_sheet) {
    gbitmap_destroy(s_piece_sheet);
    s_piece_sheet = NULL;
  }
  if (s_layer) {
    layer_destroy(s_layer);
    s_layer = NULL;
  }
}

void main_window_init(void) {
  s_waiting_for_initial_order = true;
  s_status_mode = settings_status_mode();
  snprintf(s_message_title, sizeof(s_message_title), "%s", l10n(STR_LOADING));
  snprintf(s_message_body, sizeof(s_message_body), "Fetching games...");
  s_severity = 0;
  s_show_message = true;
  s_window = window_create();
  window_set_background_color(s_window, GColorBlack);
  window_set_click_config_provider(s_window, prv_click_config);
  window_set_window_handlers(s_window, (WindowHandlers) {
    .load = prv_window_load,
    .unload = prv_window_unload
  });
  window_stack_push(s_window, true);
}

void main_window_deinit(void) {
  if (s_window) {
    window_destroy(s_window);
    s_window = NULL;
  }
}

void main_window_game_will_update(const Game *game) {
  if (s_window && s_layer && window_stack_get_top_window() == s_window &&
      !s_show_message &&
      !(PBL_IF_ROUND_ELSE(true, false) &&
        layer_get_bounds(s_layer).size.w < 200 && s_details) &&
      game_model_selected_opponent_moved(game) && !quiet_time_is_active()) {
    vibes_short_pulse();
  }
}

void main_window_data_changed(void) {
  if (s_transition && !settings_animations()) {
    animation_unschedule(s_transition);
  }
  if (s_waiting_for_initial_order) {
    if (s_layer) layer_mark_dirty(s_layer);
    prv_schedule_clock();
    return;
  }
  if (game_model_count()) {
    s_show_message = false;
    s_message_title[0] = '\0';
    s_message_body[0] = '\0';
  } else if (!s_message_title[0] ||
             strcmp(s_message_title, l10n(STR_SETUP_REQUIRED)) != 0) {
    snprintf(s_message_title, sizeof(s_message_title), "%s", l10n(STR_NO_GAMES));
    snprintf(s_message_body, sizeof(s_message_body), "%s", l10n(STR_NO_GAMES_FOUND));
    s_severity = 0;
    s_show_message = false;
  }
  if (s_layer) {
    layer_mark_dirty(s_layer);
  }
  prv_schedule_clock();
}

void main_window_games_loaded(void) {
  s_waiting_for_initial_order = false;
  main_window_data_changed();
}

void main_window_show_message(const char *title, const char *body, uint8_t severity) {
  s_waiting_for_initial_order = false;
  snprintf(s_message_title, sizeof(s_message_title), "%s", title ? title : "");
  snprintf(s_message_body, sizeof(s_message_body), "%s", body ? body : "");
  s_severity = severity;
  s_show_message = true;
  if (s_layer) {
    layer_mark_dirty(s_layer);
  }
  prv_schedule_clock();
}

void main_window_show_notice(const char *text) {
  snprintf(s_notice, sizeof(s_notice), "%s", text ? text : "");
  if (s_notice_timer) {
    app_timer_cancel(s_notice_timer);
  }
  s_notice_timer = app_timer_register(2000, prv_clear_notice, NULL);
  if (s_layer) {
    layer_mark_dirty(s_layer);
  }
  prv_schedule_clock();
}
