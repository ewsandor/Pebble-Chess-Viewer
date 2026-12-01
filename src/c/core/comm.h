#pragma once

#include <pebble.h>

bool comm_init(void);
void comm_deinit(void);
void comm_send_refresh_request(void);

