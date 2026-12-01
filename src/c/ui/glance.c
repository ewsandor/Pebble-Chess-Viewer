#include "glance.h"

#include <pebble.h>

#include "../core/log.h"
#include <stdio.h>
#include <string.h>

#include "../core/game_model.h"

#if !defined(PBL_PLATFORM_APLITE)
typedef struct {
  char subtitles[8][150];
  time_t expirations[8];
  uint8_t count;
} GlanceData;

static GlanceData s_glance_data;

static void prv_reload(AppGlanceReloadSession *session, size_t limit, void *context) {
  const GlanceData *data = context;
  size_t count = data->count < limit ? data->count : limit;
  for (size_t i = 0; i < count; i++) {
    AppGlanceSlice slice = {
      .expiration_time = data->expirations[i],
      .layout = {
        .icon = APP_GLANCE_SLICE_DEFAULT_ICON,
        .subtitle_template_string = data->subtitles[i]
      }
    };
    const AppGlanceResult result = app_glance_add_slice(session, slice);
    if (result != APP_GLANCE_RESULT_SUCCESS) {
      CV_LOG_ERROR("App Glance slice failed: %d", result);
      break;
    }
  }
}
#endif

void glance_init(void) {
  glance_update();
}

void glance_update(void) {
#if !defined(PBL_PLATFORM_APLITE)
  memset(&s_glance_data, 0, sizeof(s_glance_data));
  const time_t now = time(NULL);
  for (uint16_t i = 0; i < game_model_count() && s_glance_data.count < 8; i++) {
    const Game *game = game_model_get(i);
    if (!game || (game->flags & (GAME_FLAG_ENDED | GAME_FLAG_NO_CLOCK)) ||
        !(game->flags & GAME_FLAG_USER_TO_MOVE) || game->deadline <= now) {
      continue;
    }
    const uint8_t index = s_glance_data.count++;
    snprintf(s_glance_data.subtitles[index], sizeof(s_glance_data.subtitles[index]),
             "%s: {time_until(%ld)|format(>=1d:'%%ud left',>0S:'%%aT left','%%aT')}",
             game->opponent, (long)game->deadline);
    s_glance_data.expirations[index] = game->deadline;
  }
  app_glance_reload(prv_reload, &s_glance_data);
#endif
}
