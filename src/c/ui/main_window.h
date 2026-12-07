#pragma once

#include <stdint.h>

#include "../core/game_model.h"

void main_window_init(void);
void main_window_deinit(void);
void main_window_game_will_update(const Game *game);
void main_window_data_changed(void);
void main_window_games_loaded(void);
void main_window_show_message(const char *title, const char *body, uint8_t severity);
void main_window_show_notice(const char *text);
