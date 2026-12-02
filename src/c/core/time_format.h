#pragma once

#include <stdbool.h>
#include <stdint.h>
#include <stddef.h>

typedef enum {
  TIME_FORMAT_FULL,
  TIME_FORMAT_SHORT
} TimeFormatStyle;

typedef enum {
  URGENCY_OK,
  URGENCY_WARN,
  URGENCY_ALERT,
  URGENCY_NEUTRAL
} Urgency;

void time_format_remaining(int32_t seconds, TimeFormatStyle style, char *buffer, size_t length);
bool time_format_shows_seconds(int32_t seconds, TimeFormatStyle style);
int32_t time_format_next_change(int32_t seconds, TimeFormatStyle style);
Urgency time_format_urgency(int32_t remaining, int32_t period, bool no_clock);
