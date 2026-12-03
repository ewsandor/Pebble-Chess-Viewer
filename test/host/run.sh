#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
output="$(mktemp)"
trap 'rm -f "$output"' EXIT

cc -std=c99 -Wall -Wextra -Werror \
  -I"$root/test/host" -I"$root/src/c" \
  "$root/test/host/test_core.c" \
  "$root/src/c/core/game_model.c" \
  "$root/src/c/core/settings.c" \
  "$root/src/c/core/time_format.c" \
  "$root/src/c/core/move_format.c" \
  "$root/src/c/core/l10n.c" \
  "$root/src/c/ui/glance.c" \
  "$root/src/c/ui/clock_schedule.c" \
  -o "$output"
"$output"
