#!/bin/bash
# Drive Chess Viewer's deep paths on an emulator and record app logs.
# Usage: repro.sh <platform> <pbw> <logfile>
#   <pbw>: a fixtures build with the stack probe compiled in
#          (build/chess-viewer-fixtures.pbw; see SKILL.md), so no network is needed.
# Env: VNC_FLAG (default --vnc; set to "" with a window server),
#      PYTHONPATH = the IPv4 shim directory in IPv4-only containers.
# Writes <logfile> and <logfile without .log>.png; prints the STACK_ lines.
set -u
if [ $# -ne 3 ] || [ "$1" = "-h" ] || [ "$1" = "--help" ]; then
  sed -n '2,8p' "$0"; exit 2
fi
P=$1; PBW=$2; LOG=$3
V=${VNC_FLAG---vnc}
export PATH="$HOME/.local/bin:$PATH"
B="pebble emu-button --emulator $P $V"
q() { "$@" >/dev/null 2>&1; }
(timeout 150 pebble logs --emulator "$P" $V > "$LOG" 2>&1 &)
sleep 3
pebble install --emulator "$P" $V "$PBW" 2>&1 | grep -q succeeded ||
  q pebble install --emulator "$P" $V "$PBW"
sleep 3
# Navigation: slide transitions and end-of-list bounces (Up/Down, repeated past both ends).
q $B click down --repeat 12 --interval 150
q $B click up --repeat 12 --interval 150
# Rapid alternating steps (cancels and restarts transitions mid-flight).
for round in 1 2 3; do
  q $B click down --repeat 6 --interval 60
  q $B click up --repeat 6 --interval 60
done
# Status modes (Select cycles; on chalk it opens details, Back returns).
# Back exits the app on every other platform, so press it only on chalk.
q $B click select --repeat 6 --interval 300
[ "$P" = chalk ] && q $B click back
# Long-press Select (700 ms threshold) requests a refresh; then steps right after it,
# while the phone's reply (the largest handler, prv_inbox_received) is being processed.
for round in 1 2; do
  q $B click select --duration 1200
  q $B click down --repeat 10 --interval 100
  q $B click up --repeat 10 --interval 100
done
q $B push down; sleep 3; q $B release        # held-button repeat
q $B click select --duration 1200
q $B click down --repeat 20 --interval 80
sleep 2
q pebble screenshot --emulator "$P" $V --scale 1 --no-open "${LOG%.log}.png"
pkill -f "pebble logs --emulator $P" || true
grep -a 'STACK_' "$LOG" || echo "No STACK_ lines; was the probe built in?"
