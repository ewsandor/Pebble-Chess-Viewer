#include <pebble.h>

#include "core/comm.h"
#include "core/game_model.h"
#include "core/log.h"
#include "core/settings.h"
#include "ui/glance.h"
#include "ui/main_window.h"

static void prv_connection_changed(bool connected) {
  if (!connected && !game_model_count()) {
    main_window_show_message("Phone Disconnected",
                             "Reconnect the phone to update games.", 2);
  } else if (connected) {
    main_window_data_changed();
  }
}

static void prv_init(void) {
  CV_LOG_INFO("Chess Viewer debug build started");
  settings_init();
  if (!game_model_init()) {
    CV_LOG_ERROR("Unable to allocate game slots");
    main_window_init();
    main_window_show_message("Memory Error", "Not enough memory to load games.", 3);
    return;
  }
#if defined(PBL_PLATFORM_EMERY) || defined(PBL_PLATFORM_FLINT) || defined(PBL_PLATFORM_GABBRO)
  // launch_button() is only exposed for these platforms in SDK 4.x headers.
  if (launch_reason() == APP_LAUNCH_QUICK_LAUNCH && launch_button() == BUTTON_ID_UP) {
    game_model_start_at_end(true);
  }
#endif
  main_window_init();
  connection_service_subscribe((ConnectionHandlers) {
    .pebble_app_connection_handler = prv_connection_changed
  });
  if (!comm_init()) {
    main_window_show_message("Connection Error", "Unable to open the watch connection.", 3);
  }
  glance_init();
}

static void prv_deinit(void) {
  glance_update();
  connection_service_unsubscribe();
  comm_deinit();
  main_window_deinit();
  game_model_deinit();
}

int main(void) {
  prv_init();
  app_event_loop();
  prv_deinit();
}
