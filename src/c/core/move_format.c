#include "move_format.h"

#include <stdio.h>
#include <string.h>

bool move_format_drop_oldest(char *moves, size_t size) {
  const char *heading = strchr(moves, ' ');
  if (!heading) return false;
  const char *san = heading + 1;
  if (strncmp(san, "... ", 4) == 0) san += 4;
  const char *next = strchr(san, ' ');
  if (!next || !next[1]) return false;
  next++;
  if (next[0] >= '0' && next[0] <= '9') {
    memmove(moves, next, strlen(next) + 1);
  } else {
    char tail[64];
    snprintf(tail, sizeof(tail), "%.*s ... %s", (int)(heading - moves), moves, next);
    snprintf(moves, size, "%s", tail);
  }
  return true;
}
