#ifndef TEST_PEBBLE_H
#define TEST_PEBBLE_H

#include <stdbool.h>
#include <stdint.h>
#include <stddef.h>
#include <time.h>
#include <stdio.h>

typedef struct AppGlanceReloadSession AppGlanceReloadSession;
typedef enum {
  APP_GLANCE_RESULT_SUCCESS
} AppGlanceResult;
typedef struct {
  time_t expiration_time;
  struct {
    uint32_t icon;
    const char *subtitle_template_string;
  } layout;
} AppGlanceSlice;

#define APP_GLANCE_SLICE_DEFAULT_ICON 0
#define APP_LOG_LEVEL_ERROR 1
#define APP_LOG(level, ...) ((void)(level), (void)fprintf(stderr, __VA_ARGS__))

void app_glance_reload(void (*callback)(AppGlanceReloadSession *, size_t, void *),
                       void *context);
AppGlanceResult app_glance_add_slice(AppGlanceReloadSession *session, AppGlanceSlice slice);

uint32_t heap_bytes_free(void);
bool persist_exists(uint32_t key);
int32_t persist_read_int(uint32_t key);
bool persist_read_bool(uint32_t key);
int persist_write_int(uint32_t key, int32_t value);
int persist_write_bool(uint32_t key, bool value);

#endif
