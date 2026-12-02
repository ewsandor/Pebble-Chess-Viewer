#include "time_format.h"

#include <stdio.h>

void time_format_remaining(int32_t seconds, TimeFormatStyle style, char *buffer, size_t length) {
  if (!buffer || !length) {
    return;
  }
  if (seconds <= 0) {
    snprintf(buffer, length, "%s", style == TIME_FORMAT_FULL ? "Expired" : "0s");
  } else if (seconds >= 86400) {
    const int32_t days = seconds / 86400;
    if (style == TIME_FORMAT_FULL) {
      snprintf(buffer, length, "%ld Day%s", (long)days, days == 1 ? "" : "s");
    } else {
      snprintf(buffer, length, "%ldd", (long)days);
    }
  } else if (seconds >= 3600) {
    if (style == TIME_FORMAT_FULL) {
      snprintf(buffer, length, "%02ld:%02ld", (long)(seconds / 3600), (long)((seconds % 3600) / 60));
    } else {
      snprintf(buffer, length, "%ldh", (long)(seconds / 3600));
    }
  } else if (seconds >= 60) {
    if (style == TIME_FORMAT_FULL) {
      snprintf(buffer, length, "%02ld:%02ld", (long)(seconds / 60), (long)(seconds % 60));
    } else {
      snprintf(buffer, length, "%ldm", (long)(seconds / 60));
    }
  } else {
    snprintf(buffer, length, "%lds", (long)seconds);
  }
}

bool time_format_shows_seconds(int32_t seconds, TimeFormatStyle style) {
  return seconds > 0 && seconds < 3600 && style == TIME_FORMAT_FULL;
}

int32_t time_format_next_change(int32_t seconds, TimeFormatStyle style) {
  if (seconds <= 0) {
    return 0;
  }
  int32_t unit = 1;
  if (seconds >= 86400) {
    unit = 86400;
  } else if (seconds >= 3600) {
    unit = style == TIME_FORMAT_FULL ? 60 : 3600;
  } else if (seconds >= 60 && style == TIME_FORMAT_SHORT) {
    unit = 60;
  }
  return seconds % unit + 1;
}

Urgency time_format_urgency(int32_t remaining, int32_t period, bool no_clock) {
  if (no_clock || period <= 0) {
    return URGENCY_NEUTRAL;
  }
  if (remaining <= 3600 || (int64_t)remaining * 10 <= period) {
    return URGENCY_ALERT;
  }
  if (remaining <= 86400 || (int64_t)remaining * 4 <= period) {
    return URGENCY_WARN;
  }
  return URGENCY_OK;
}
