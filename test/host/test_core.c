#include <assert.h>
#include <string.h>

#include "core/game_model.h"
#include "core/l10n.h"
#include "core/move_format.h"
#include "core/settings.h"
#include "core/time_format.h"
#include "ui/glance.h"
#include "ui/clock_schedule.h"

static size_t s_glance_count;
static char s_glance_subtitle[150];
static time_t s_glance_expiration;
static bool s_persist_exists[6];
static int32_t s_persist_values[6];

bool persist_exists(uint32_t key) {
  assert(key < 6);
  return s_persist_exists[key];
}

int32_t persist_read_int(uint32_t key) {
  assert(key < 6);
  return s_persist_values[key];
}

bool persist_read_bool(uint32_t key) {
  return persist_read_int(key) != 0;
}

int persist_write_int(uint32_t key, int32_t value) {
  assert(key < 6);
  s_persist_exists[key] = true;
  s_persist_values[key] = value;
  return sizeof(value);
}

int persist_write_bool(uint32_t key, bool value) {
  return persist_write_int(key, value);
}

static void test_animation_settings(void) {
  settings_init();
  assert(settings_animations());
  settings_set_animations(false);
  settings_init();
  assert(!settings_animations());
  settings_set_animations(true);
  settings_init();
  assert(settings_animations());
  // Existing settings without the new key must retain the enabled default.
  s_persist_exists[5] = false;
  settings_init();
  assert(settings_animations());
}

static void test_wall_clock_settings(void) {
  settings_apply(THEME_TOURNAMENT, STATUS_MODE_WALL_CLOCK | STATUS_MODE_MOVES);
  settings_set_status_mode(5);
  settings_init();
  assert(settings_modes() == (STATUS_MODE_WALL_CLOCK | STATUS_MODE_MOVES));
  assert(settings_status_mode() == 5);
  settings_apply(THEME_TOURNAMENT, STATUS_MODE_MOVES);
  settings_init();
  assert(settings_modes() == STATUS_MODE_MOVES);
}

static void test_visible_clocks(void) {
  Game game = {0};
  game.deadline = 1000;
  const uint8_t wall = STATUS_MODE_WALL_CLOCK;
  assert(clock_schedule_visible(&game, 5, wall, false, false, false, false) == VISIBLE_CLOCK_WALL);
  game.flags = GAME_FLAG_ENDED;
  assert(clock_schedule_visible(&game, 5, wall, false, false, false, false) == VISIBLE_CLOCK_WALL);
  game.flags = GAME_FLAG_NO_CLOCK;
  assert(clock_schedule_visible(&game, 5, wall, false, false, false, false) == VISIBLE_CLOCK_WALL);
  assert(clock_schedule_visible(&game, 5, wall, false, true, false, false) == VISIBLE_CLOCK_NONE);
  assert(clock_schedule_visible(&game, 5, wall, true, false, false, false) == VISIBLE_CLOCK_NONE);
  assert(clock_schedule_visible(NULL, 5, wall, false, false, false, false) == VISIBLE_CLOCK_NONE);
  assert(clock_schedule_visible(&game, 5, 0, false, false, false, false) == VISIBLE_CLOCK_NONE);
  game.flags = 0;
  assert(clock_schedule_visible(&game, 5, 0, false, false, false, false) == VISIBLE_CLOCK_GAME);
  assert(clock_schedule_visible(&game, 3, wall, false, false, false, false) == VISIBLE_CLOCK_GAME);
  game.ratings[0] = 1000;
  assert(clock_schedule_visible(&game, 3, wall, false, false, false, false) == VISIBLE_CLOCK_NONE);
  assert(clock_schedule_visible(&game, 1, wall, false, false, false, false) == VISIBLE_CLOCK_NONE);
  assert(clock_schedule_visible(&game, 2, wall, false, false, false, false) == VISIBLE_CLOCK_GAME);
  assert(clock_schedule_visible(&game, 5, wall, false, false, true, false) == VISIBLE_CLOCK_GAME);
  assert(clock_schedule_visible(&game, 5, wall, false, true, true, true) == VISIBLE_CLOCK_GAME);
}

static void test_indicator_scheduling(void) {
  Game game = {0};
  game.deadline = 400000;
  game.period = 400000;
  game.flags = GAME_FLAG_USER_TO_MOVE;
  const uint8_t wall = STATUS_MODE_WALL_CLOCK;
  assert(clock_schedule_indicators(&game, 1, wall, false, false, false, 0, 200) == 1);
  assert(clock_schedule_indicators(&game, 1, wall, false, false, false, 1, 200) == 2000);
  assert(clock_schedule_indicators(&game, 5, wall, false, false, false, 20000, 200) == 1);
  assert(clock_schedule_indicators(&game, 2, wall, false, false, false, 299999, 200) == 1);
  assert(clock_schedule_indicators(&game, 2, wall, false, false, false, 300000, 200) == 60000);
  assert(clock_schedule_indicators(&game, 2, wall, false, false, false, 360000, 200) == 0);
  assert(clock_schedule_indicators(&game, 1, wall, false, true, false, 299999, 200) == 1);
  assert(clock_schedule_indicators(&game, 1, wall, false, false, true, 299999, 200) == 1);
  assert(clock_schedule_indicators(&game, 1, wall, true, false, false, 0, 200) == 0);
  game.period = 10000;
  assert(clock_schedule_indicators(&game, 2, wall, false, false, false, 313599, 200) == 1);
  assert(clock_schedule_indicators(&game, 2, wall, false, false, false, 396399, 200) == 1);
  game.period = 400000;
  game.flags = 0;
  assert(clock_schedule_indicators(&game, 2, wall, false, false, false, 0, 200) == 0);
  assert(clock_schedule_indicators(&game, 1, wall, false, true, false, 0, 200) == 0);
  assert(clock_schedule_indicators(&game, 1, wall, false, false, true, 0, 200) == 0);
  assert(clock_schedule_indicators(&game, 1, wall, false, false, false, 0, 200) == 1);
  assert(clock_schedule_indicators(&game, 3, wall, false, false, false, 0, 200) == 1);
  game.ratings[0] = 1000;
  assert(clock_schedule_indicators(&game, 3, wall, false, false, false, 0, 200) == 0);
  assert(clock_schedule_indicators(&game, 4, wall, false, false, false, 0, 200) == 0);
  game.flags = GAME_FLAG_ENDED;
  assert(clock_schedule_indicators(&game, 1, wall, false, false, false, 0, 200) == 0);
  game.flags = GAME_FLAG_NO_CLOCK;
  assert(clock_schedule_indicators(&game, 1, wall, false, false, false, 0, 200) == 0);
  game.flags = 0;
  assert(clock_schedule_indicators(&game, 1, wall, false, false, false, 400000, 200) == 0);
  game.deadline = 101;
  game.period = 101;
  assert(clock_schedule_indicators(&game, 1, wall, false, false, false, 5, 200) == 1);
  assert(clock_schedule_indicators(&game, 1, wall, false, false, false, 6, 200) == 1);
  game.period = 0;
  assert(clock_schedule_indicators(&game, 1, wall, false, false, false, 0, 200) == 0);
}

static void test_progress_boundaries(void) {
  const int32_t units[] = {144, 200, 360};
  const int32_t periods[] = {101, 600, 86400, 259200};
  for (size_t u = 0; u < sizeof(units) / sizeof(units[0]); u++) {
    for (size_t p = 0; p < sizeof(periods) / sizeof(periods[0]); p++) {
      const int32_t period = periods[p];
      const int32_t samples[] = {1, period / 3, period - 1, period, period + 123};
      for (size_t i = 0; i < sizeof(samples) / sizeof(samples[0]); i++) {
        const int32_t remaining = samples[i];
        Game game = {.deadline = remaining, .period = period};
        const int32_t current = clock_schedule_progress(remaining, period, units[u]);
        int32_t expected = 0;
        for (int32_t seconds = 1; seconds <= remaining; seconds++) {
          if (clock_schedule_progress(remaining - seconds, period, units[u]) != current) {
            expected = seconds;
            break;
          }
          assert(clock_schedule_throttle(10000, 9000) == 0);
          assert(clock_schedule_throttle(9999, 9000) == 1);
          assert(clock_schedule_throttle(9000, 9000) == 1000);
          assert(clock_schedule_throttle(8999, 9000) == 0);
        }
        const int32_t delay = clock_schedule_indicators(&game, 1, 0, false, false, false,
                                                        0, units[u]);
        assert(delay == expected);
      }
    }
  }
}

void app_glance_reload(void (*callback)(AppGlanceReloadSession *, size_t, void *),
                       void *context) {
  s_glance_count = 0;
  callback(NULL, 8, context);
}

AppGlanceResult app_glance_add_slice(AppGlanceReloadSession *session, AppGlanceSlice slice) {
  (void)session;
  s_glance_count++;
  strcpy(s_glance_subtitle, slice.layout.subtitle_template_string);
  s_glance_expiration = slice.expiration_time;
  return APP_GLANCE_RESULT_SUCCESS;
}

uint32_t heap_bytes_free(void) {
  return 65536;
}

static Game make_game(uint32_t id) {
  Game game = {0};
  game.id = id;
  return game;
}

static void test_game_model(void) {
  assert(game_model_init());
  assert(game_model_capacity() > 0);

  const Game first = make_game(1);
  const Game second = make_game(2);
  assert(game_model_upsert(&first));
  assert(game_model_upsert(&second));

  const uint32_t first_order[] = {2, 1};
  game_model_set_order(first_order, 2, 3);
  assert(game_model_count() == 2);
  assert(game_model_total() == 3);
  assert(game_model_get(0)->id == 2);

  game_model_select(0);
  const uint32_t reordered[] = {1, 2};
  game_model_set_order(reordered, 2, 2);
  assert(game_model_selected() == 1);
  assert(game_model_get(game_model_selected())->id == 2);

  game_model_start_at_end(true);
  game_model_set_order(first_order, 2, 2);
  assert(game_model_selected() == 1);
  game_model_set_order(reordered, 2, 2);
  assert(game_model_selected() == 1);
  game_model_select(0);
  game_model_set_order(first_order, 2, 2);
  assert(game_model_get(game_model_selected())->id == 1);

  game_model_remove(2);
  game_model_set_order(first_order, 2, 1);
  assert(game_model_count() == 1);
  assert(game_model_get(0)->id == 1);

  game_model_clear();
  assert(game_model_count() == 0);
  assert(game_model_total() == 0);
  game_model_deinit();
}

static void test_selected_opponent_move(void) {
  assert(game_model_init());
  Game game = make_game(1);
  game.flags = GAME_FLAG_USER_WHITE;
  assert(!game_model_selected_opponent_moved(&game));
  assert(game_model_upsert(&game));
  const uint32_t order[] = {1, 2};
  Game other = make_game(2);
  assert(game_model_upsert(&other));
  game_model_set_order(order, 2, 2);

  Game update = game;
  update.board[0] = 1;
  update.flags |= GAME_FLAG_USER_TO_MOVE | GAME_FLAG_WHITE_TO_MOVE;
  assert(game_model_selected_opponent_moved(&update));
  assert(!game_model_selected_opponent_moved(NULL));
  update.id = 2;
  assert(!game_model_selected_opponent_moved(&update));
  update.id = 1;
  update.board[0] = 0;
  assert(!game_model_selected_opponent_moved(&update));
  update.board[0] = 1;
  update.flags &= ~GAME_FLAG_USER_TO_MOVE;
  assert(!game_model_selected_opponent_moved(&update));

  update.flags |= GAME_FLAG_ENDED;
  assert(game_model_selected_opponent_moved(&update));
  update.flags &= ~GAME_FLAG_WHITE_TO_MOVE;
  assert(!game_model_selected_opponent_moved(&update));
  update = game;
  update.flags |= GAME_FLAG_ENDED | GAME_FLAG_WHITE_TO_MOVE;
  assert(!game_model_selected_opponent_moved(&update));

  game.flags |= GAME_FLAG_USER_TO_MOVE;
  assert(game_model_upsert(&game));
  update.board[0] = 1;
  assert(game_model_selected_opponent_moved(&update));
  update.flags = GAME_FLAG_USER_WHITE;
  assert(!game_model_selected_opponent_moved(&update));
  game.flags = GAME_FLAG_USER_WHITE | GAME_FLAG_ENDED;
  assert(game_model_upsert(&game));
  update.flags |= GAME_FLAG_USER_TO_MOVE;
  assert(!game_model_selected_opponent_moved(&update));

  game.flags = 0;
  assert(game_model_upsert(&game));
  update = game;
  update.board[0] = 1;
  update.flags = GAME_FLAG_ENDED;
  assert(game_model_selected_opponent_moved(&update));
  update.flags |= GAME_FLAG_WHITE_TO_MOVE;
  assert(!game_model_selected_opponent_moved(&update));
  game_model_select(1);
  assert(!game_model_selected_opponent_moved(&update));
  game_model_deinit();
}

static void test_time_format(void) {
  char buffer[24];

  time_format_remaining(86400, TIME_FORMAT_FULL, buffer, sizeof(buffer));
  assert(strcmp(buffer, "1 Day") == 0);
  time_format_remaining(86399, TIME_FORMAT_FULL, buffer, sizeof(buffer));
  assert(strcmp(buffer, "23:59") == 0);
  time_format_remaining(3600 + 5 * 60 + 59, TIME_FORMAT_FULL, buffer, sizeof(buffer));
  assert(strcmp(buffer, "01:05") == 0);
  time_format_remaining(3599, TIME_FORMAT_FULL, buffer, sizeof(buffer));
  assert(strcmp(buffer, "59:59") == 0);
  time_format_remaining(7200, TIME_FORMAT_SHORT, buffer, sizeof(buffer));
  assert(strcmp(buffer, "2h") == 0);
  time_format_remaining(90, TIME_FORMAT_SHORT, buffer, sizeof(buffer));
  assert(strcmp(buffer, "1m") == 0);
  assert(time_format_shows_seconds(3599, TIME_FORMAT_FULL));
  assert(!time_format_shows_seconds(3600, TIME_FORMAT_FULL));
  assert(time_format_next_change(0, TIME_FORMAT_FULL) == 0);
  assert(time_format_next_change(86400, TIME_FORMAT_FULL) == 1);
  assert(time_format_next_change(86499, TIME_FORMAT_SHORT) == 100);
  assert(time_format_next_change(3661, TIME_FORMAT_FULL) == 2);
  assert(time_format_next_change(3600, TIME_FORMAT_SHORT) == 1);
  assert(time_format_next_change(90, TIME_FORMAT_SHORT) == 31);
  assert(time_format_next_change(59, TIME_FORMAT_SHORT) == 1);
  assert(time_format_next_change(3599, TIME_FORMAT_FULL) == 1);

  assert(time_format_urgency(25000, 100000, false) == URGENCY_WARN);
  assert(time_format_urgency(10000, 100000, false) == URGENCY_ALERT);
  assert(time_format_urgency(86400, 259200, false) == URGENCY_WARN);
  assert(time_format_urgency(3600, 259200, false) == URGENCY_ALERT);
  assert(time_format_urgency(0, 0, true) == URGENCY_NEUTRAL);
}

static void test_clocks(void) {
  Game game = make_game(1);
  game.period = 3 * 86400;
  game.deadline = 1000000 + 2 * 86400;
  game.flags = GAME_FLAG_USER_TO_MOVE;
  assert(game_model_clock_remaining(&game, true, 1000000) == 2 * 86400);
  assert(game_model_clock_remaining(&game, true, 1000060) == 2 * 86400 - 60);
  assert(game_model_clock_remaining(&game, false, 1000060) == 3 * 86400);
  assert(game_model_clock_remaining(&game, true, game.deadline + 1) == 0);
  game.flags = 0;
  assert(game_model_clock_remaining(&game, true, 1000000) == 3 * 86400);
  assert(game_model_clock_remaining(&game, false, 1000000) == 2 * 86400);
  game.flags = GAME_FLAG_LIVE;
  game.clocks[0] = 123;
  assert(game_model_clock_remaining(&game, true, 1000000) == 123);
}

static void test_move_tail(void) {
  char moves[64] = "1. e4 e5 2. Nf3 Nc6 3. Bb5";
  assert(move_format_drop_oldest(moves, sizeof(moves)));
  assert(strcmp(moves, "1. ... e5 2. Nf3 Nc6 3. Bb5") == 0);
  assert(move_format_drop_oldest(moves, sizeof(moves)));
  assert(strcmp(moves, "2. Nf3 Nc6 3. Bb5") == 0);
  while (move_format_drop_oldest(moves, sizeof(moves))) {}
  assert(strcmp(moves, "3. Bb5") == 0);
  strcpy(moves, "123. O-O O-O-O#");
  assert(move_format_drop_oldest(moves, sizeof(moves)));
  assert(strcmp(moves, "123. ... O-O-O#") == 0);
  assert(!move_format_drop_oldest(moves, sizeof(moves)));
}

static void test_glance(void) {
  assert(game_model_init());
  Game game = make_game(1);
  game.flags = GAME_FLAG_USER_TO_MOVE | GAME_FLAG_SOURCE_LICHESS;
  game.deadline = (int32_t)time(NULL) + 2 * 86400;
  strcpy(game.opponent, "Opponent");
  assert(game_model_upsert(&game));
  const uint32_t order[] = {game.id};
  game_model_set_order(order, 1, 1);
  glance_update();
  assert(s_glance_count == 1);
  assert(s_glance_expiration == game.deadline);
  assert(strstr(s_glance_subtitle, "Opponent: {time_until(") != NULL);

  game.deadline += 86400;
  assert(game_model_upsert(&game));
  glance_update();
  assert(s_glance_expiration == game.deadline);

  const uint16_t excluded_flags[] = {
    GAME_FLAG_SOURCE_LICHESS,
    GAME_FLAG_USER_TO_MOVE | GAME_FLAG_ENDED,
    GAME_FLAG_USER_TO_MOVE | GAME_FLAG_NO_CLOCK
  };
  for (size_t i = 0; i < sizeof(excluded_flags) / sizeof(excluded_flags[0]); i++) {
    game.flags = excluded_flags[i];
    assert(game_model_upsert(&game));
    glance_update();
    assert(s_glance_count == 0);
  }
  game.flags = GAME_FLAG_USER_TO_MOVE;
  game.deadline = (int32_t)time(NULL) - 1;
  assert(game_model_upsert(&game));
  glance_update();
  assert(s_glance_count == 0);
  game_model_deinit();
}

static void test_localization(void) {
  assert(strcmp(l10n(STR_SETUP_REQUIRED), "Setup Required") == 0);
  assert(strcmp(l10n(STR_COUNT), "") == 0);
}

int main(void) {
  test_animation_settings();
  test_wall_clock_settings();
  test_visible_clocks();
  test_indicator_scheduling();
  test_progress_boundaries();
  test_game_model();
  test_selected_opponent_move();
  test_time_format();
  test_clocks();
  test_move_tail();
  test_localization();
  test_glance();
  return 0;
}
