#include "l10n.h"

static const char *s_en_us[STR_COUNT] = {
  [STR_LOADING] = "Loading...",
  [STR_SETUP_REQUIRED] = "Setup Required",
  [STR_OPEN_SETTINGS] = "Open Pebble app settings to add a chess username.",
  [STR_NO_GAMES] = "No Active Games",
  [STR_NO_GAMES_FOUND] = "No active or recently completed games were found.",
  [STR_PHONE_DISCONNECTED] = "Phone Disconnected",
  [STR_RECONNECT_PHONE] = "Reconnect the phone to update games.",
  [STR_CONNECTION_ERROR] = "Connection Error",
  [STR_RETRYING] = "Retrying...",
  [STR_REFRESHING] = "Refreshing...",
  [STR_MOVES_UNAVAILABLE] = "Moves unavailable",
  [STR_NO_CLOCK] = "No clock",
  [STR_MORE_GAMES] = "more games not shown"
};

const char *l10n(StringId id) {
  if (id >= STR_COUNT || !s_en_us[id]) {
    return "";
  }
  return s_en_us[id];
}
