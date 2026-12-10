#!/bin/bash
# Record the emulator firmware's debug console (faults, "Resetting!", reboot reason).
# Usage: serial.sh <platform> <seconds> <outfile>
# Needs a running emulator for <platform> (/tmp/pb-emulator.json) and nc.
set -u
if [ $# -ne 3 ] || [ "$1" = "-h" ] || [ "$1" = "--help" ]; then
  sed -n '2,4p' "$0"; exit 2
fi
P=$1; SECS=$2; OUT=$3
PORT=$(python3 -c "import json,sys; d=json.load(open('/tmp/pb-emulator.json'))['$P']; print(next(iter(d.values()))['qemu']['serial'])") || {
  echo "No running $P emulator in /tmp/pb-emulator.json" >&2; exit 1; }
timeout "$SECS" nc 127.0.0.1 "$PORT" > "$OUT" 2>&1
strings -n 6 "$OUT" | grep -v '^hardfault_handle' |
  grep -aE 'goofed|Stack overflow|MMFAR|Task:|Resetting|rebooted due to' || echo "No fault or reset seen."
