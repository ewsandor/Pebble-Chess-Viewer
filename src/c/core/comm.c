#include "comm.h"

#include <string.h>

#include "game_model.h"
#include "log.h"
#include "settings.h"
#include "l10n.h"
#include "../ui/main_window.h"
#include "../ui/glance.h"
#include "message_keys.auto.h"

enum {
  MSG_HELLO = 1,
  MSG_SETTINGS = 2,
  MSG_GAME_UPSERT = 3,
  MSG_GAME_REMOVE = 4,
  MSG_ORDER = 5,
  MSG_STATUS = 6,
  MSG_REFRESH_REQUEST = 7
};

static AppTimer *s_hello_timer;
static bool s_phone_ready;

enum {
  STATUS_SETUP_REQUIRED = 1,
  STATUS_SOURCE_ERROR = 2,
  STATUS_PERMISSION_REQUIRED = 3,
  STATUS_REFRESHING = 4,
  STATUS_FORCED_REFRESH_ERROR = 5
};

static void prv_send_hello(void) {
  DictionaryIterator *iterator;
  if (app_message_outbox_begin(&iterator) != APP_MSG_OK) {
    return;
  }
  dict_write_uint8(iterator, MESSAGE_KEY_MSG, MSG_HELLO);
  dict_write_uint8(iterator, MESSAGE_KEY_PROTO, 1);
  dict_write_uint16(iterator, MESSAGE_KEY_CAPACITY, game_model_capacity());
  dict_write_end(iterator);
  const AppMessageResult result = app_message_outbox_send();
  if (result != APP_MSG_OK) {
    CV_LOG_WARNING("HELLO send failed: %d", result);
  }
}

static void prv_hello_retry(void *context) {
  (void)context;
  s_hello_timer = NULL;
  if (!s_phone_ready) {
    prv_send_hello();
  }
}

static uint32_t prv_read_u32le(const uint8_t *bytes) {
  return (uint32_t)bytes[0] | ((uint32_t)bytes[1] << 8) |
         ((uint32_t)bytes[2] << 16) | ((uint32_t)bytes[3] << 24);
}

static void prv_copy_string(char *destination, size_t capacity, const Tuple *tuple) {
  if (!tuple || tuple->type != TUPLE_CSTRING || !capacity) {
    destination[0] = '\0';
    return;
  }
  strncpy(destination, tuple->value->cstring, capacity - 1);
  destination[capacity - 1] = '\0';
}

static int32_t prv_read_int32(DictionaryIterator *iterator, uint32_t key) {
  const Tuple *tuple = dict_find(iterator, key);
  if (!tuple) {
    return 0;
  }
  if (tuple->type == TUPLE_INT) {
    return tuple->value->int32;
  }
  if (tuple->type == TUPLE_UINT) {
    return tuple->value->uint32;
  }
  return 0;
}

static void prv_receive_upsert(DictionaryIterator *iterator) {
  Game game = {0};
  const Tuple *tuple = dict_find(iterator, MESSAGE_KEY_GAME_ID);
  if (tuple) {
    game.id = tuple->value->uint32;
  }
  tuple = dict_find(iterator, MESSAGE_KEY_BOARD);
  if (tuple && tuple->type == TUPLE_BYTE_ARRAY && tuple->length == sizeof(game.board)) {
    memcpy(game.board, tuple->value->data, sizeof(game.board));
  } else {
    CV_LOG_WARNING("Ignoring game with malformed board");
    return;
  }
  tuple = dict_find(iterator, MESSAGE_KEY_LAST_SQ);
  if (tuple && tuple->type == TUPLE_BYTE_ARRAY && tuple->length >= 2) {
    const uint8_t *data = (const uint8_t *)tuple->value;
    game.last_from = data[0];
    game.last_to = data[1];
  } else {
    game.last_from = 255;
    game.last_to = 255;
  }
  tuple = dict_find(iterator, MESSAGE_KEY_FLAGS);
  if (tuple) {
    game.flags = tuple->value->uint16;
  }
  game.deadline = prv_read_int32(iterator, MESSAGE_KEY_DEADLINE);
  game.period = prv_read_int32(iterator, MESSAGE_KEY_PERIOD);
  game.end_time = prv_read_int32(iterator, MESSAGE_KEY_END_TIME);

  tuple = dict_find(iterator, MESSAGE_KEY_CLOCKS);
  if (tuple && tuple->type == TUPLE_BYTE_ARRAY && tuple->length >= 8) {
    const uint8_t *data = (const uint8_t *)tuple->value;
    game.clocks[0] = (int32_t)prv_read_u32le(data);
    game.clocks[1] = (int32_t)prv_read_u32le(data + 4);
  }
  tuple = dict_find(iterator, MESSAGE_KEY_RATINGS);
  if (tuple && tuple->type == TUPLE_BYTE_ARRAY && tuple->length >= 4) {
    const uint8_t *data = (const uint8_t *)tuple->value;
    game.ratings[0] = (int16_t)(data[0] | (data[1] << 8));
    game.ratings[1] = (int16_t)(data[2] | (data[3] << 8));
  }
  prv_copy_string(game.opponent, sizeof(game.opponent),
                  dict_find(iterator, MESSAGE_KEY_OPPONENT));
  prv_copy_string(game.moves, sizeof(game.moves),
                  dict_find(iterator, MESSAGE_KEY_MOVES));
  prv_copy_string(game.result, sizeof(game.result),
                  dict_find(iterator, MESSAGE_KEY_RESULT));
  prv_copy_string(game.tc_label, sizeof(game.tc_label),
                  dict_find(iterator, MESSAGE_KEY_TC_LABEL));

  main_window_game_will_update(&game);
  if (!game_model_upsert(&game)) {
    CV_LOG_WARNING("No slot available for game %lu", (unsigned long)game.id);
  }
  main_window_data_changed();
}

static void prv_inbox_received(DictionaryIterator *iterator, void *context) {
  s_phone_ready = true;
  if (s_hello_timer) {
    app_timer_cancel(s_hello_timer);
    s_hello_timer = NULL;
  }
  const Tuple *message = dict_find(iterator, MESSAGE_KEY_MSG);
  if (!message) {
    return;
  }
  CV_LOG_DEBUG("AppMessage received: %u", message->value->uint8);
  switch (message->value->uint8) {
    case MSG_SETTINGS: {
      const Tuple *theme = dict_find(iterator, MESSAGE_KEY_THEME);
      const Tuple *modes = dict_find(iterator, MESSAGE_KEY_STATUS_MODES);
      const Tuple *animations = dict_find(iterator, MESSAGE_KEY_ANIMATIONS);
      if (animations) {
        settings_set_animations(animations->value->uint8 != 0);
      }
      if (theme && modes) {
        settings_apply(theme->value->uint8, modes->value->uint8);
        main_window_data_changed();
      }
      break;
    }
    case MSG_GAME_UPSERT:
      prv_receive_upsert(iterator);
      break;
    case MSG_GAME_REMOVE: {
      const Tuple *id = dict_find(iterator, MESSAGE_KEY_GAME_ID);
      if (id) {
        game_model_remove(id->value->uint32);
        main_window_data_changed();
      }
      break;
    }
    case MSG_ORDER: {
      const Tuple *order = dict_find(iterator, MESSAGE_KEY_ORDER);
      const Tuple *total = dict_find(iterator, MESSAGE_KEY_TOTAL);
      uint32_t ids[128];
      uint16_t count = 0;
      if (order && order->type == TUPLE_BYTE_ARRAY) {
        count = order->length / 4;
        if (count > 128) {
          count = 128;
        }
        for (uint16_t i = 0; i < count; i++) {
          ids[i] = prv_read_u32le(order->value->data + i * 4);
        }
      }
      game_model_set_order(ids, count, total ? total->value->uint16 : count);
      main_window_games_loaded();
      glance_update();
      break;
    }
    case MSG_STATUS: {
      const Tuple *status = dict_find(iterator, MESSAGE_KEY_STATUS);
      const uint8_t code = status ? status->value->uint8 : 0;
      if (code == STATUS_SETUP_REQUIRED) {
        main_window_show_message(l10n(STR_SETUP_REQUIRED), l10n(STR_OPEN_SETTINGS), 0);
      } else if (code == STATUS_PERMISSION_REQUIRED) {
        main_window_show_message("Permission Required", "Allow Internet access in the Pebble app.", 2);
      } else if (code == STATUS_SOURCE_ERROR || code == STATUS_FORCED_REFRESH_ERROR) {
        if (code == STATUS_FORCED_REFRESH_ERROR) {
          vibes_short_pulse();
        }
        if (!game_model_count()) {
          main_window_show_message(l10n(STR_CONNECTION_ERROR), l10n(STR_RETRYING), 3);
        } else {
          main_window_show_notice("Source unavailable");
        }
      } else if (code == STATUS_REFRESHING) {
        main_window_show_notice(l10n(STR_REFRESHING));
      } else {
        main_window_data_changed();
      }
      break;
    }
    default:
      CV_LOG_WARNING("Unknown message type %u", message->value->uint8);
      break;
  }
}

static void prv_outbox_failed(DictionaryIterator *iterator, AppMessageResult reason, void *context) {
  CV_LOG_WARNING("AppMessage send failed: %d", reason);
}

bool comm_init(void) {
  app_message_register_inbox_received(prv_inbox_received);
  app_message_register_outbox_failed(prv_outbox_failed);
#if defined(PBL_PLATFORM_APLITE)
  const uint32_t inbox = 512;
#else
  const uint32_t inbox = 1024;
#endif
  const AppMessageResult result = app_message_open(inbox, 64);
  if (result != APP_MSG_OK) {
    CV_LOG_ERROR("app_message_open failed: %d", result);
    return false;
  }
  prv_send_hello();
  s_hello_timer = app_timer_register(2000, prv_hello_retry, NULL);
  return true;
}

void comm_deinit(void) {
  if (s_hello_timer) {
    app_timer_cancel(s_hello_timer);
    s_hello_timer = NULL;
  }
  app_message_deregister_callbacks();
}

void comm_send_refresh_request(void) {
  DictionaryIterator *iterator;
  if (app_message_outbox_begin(&iterator) != APP_MSG_OK) {
    return;
  }
  dict_write_uint8(iterator, MESSAGE_KEY_MSG, MSG_REFRESH_REQUEST);
  dict_write_end(iterator);
  const AppMessageResult result = app_message_outbox_send();
  if (result != APP_MSG_OK) {
    CV_LOG_WARNING("Refresh request failed: %d", result);
  }
}
