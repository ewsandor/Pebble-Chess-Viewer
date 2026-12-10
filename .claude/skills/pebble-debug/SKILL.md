---
name: pebble-debug
description: Run Chess Viewer on a Pebble emulator, drive its buttons, take and inspect screenshots, read APP_LOG and phone-side logs, and use the fixtures build for network-free sample games. Use to see a UI change, to reproduce a bug, or when emulator commands fail (connection refused, install timeouts, resets after boot).
---

# Debugging Chess Viewer on the emulator

Build first (`pebble-build` skill). In a headless sandbox every emulator command
needs `--vnc`, and every command must name the same `--emulator <platform>`. Use
the fixtures build (`npm run build:fixtures` -> `build/chess-viewer-fixtures.pbw`)
for UI work: it shows fixed sample games (standard, Chess960, opponent to move,
checkmates) and makes no network requests. The release build needs real
chess.com / lichess usernames in the settings page.

```bash
export PATH="$HOME/.local/bin:$PATH"
P=emery                                  # aplite basalt chalk diorite emery flint gabbro
pebble install --emulator $P --vnc build/chess-viewer-fixtures.pbw
pebble screenshot --emulator $P --vnc --scale 1 --no-open shot.png   # then Read shot.png
pebble emu-button --emulator $P --vnc click down
```

Use `--scale 1` for screenshots only you inspect; use `--scale 6` for images meant
for people. Do not commit screenshots.

## Emulator start-up problems

- **Resets or timeouts right after boot.** Old diorite and aplite firmware can reset
  during an install soon after boot ("Event Queue Full"), and the first install after
  `pebble kill` can time out on a cold boot. Warm up before driving the app:
  `python3 test/emulator/warmup.py --platform $P --pbw <pbw>`. It waits until the
  firmware has been up 60 s (do not shorten that), retries the initial install and
  prints each retry. Then install-free capture is possible:
  `python3 test/emulator/store_screenshots.py --platform $P --pbw build/chess-viewer-store.pbw --output store-screenshots --skip-install`
  (details and failure triage in the `pebble-test` skill). A plain second
  `pebble install` also often succeeds.
- **`[Errno 111] Connection refused` in IPv4-only containers** (cloud sessions):
  `ss -ltn` shows no listener on the pypkjs port from `/tmp/pb-emulator.json`
  although `pgrep -af pypkjs` shows the process, and the companion log has
  `OSError: [Errno 97] Address family not supported by protocol`. Write this
  `sitecustomize.py` to a directory **outside the repo** (for example
  `/tmp/pb-shim/`) and export `PYTHONPATH=/tmp/pb-shim` for **every** emulator
  command and capture script. pypkjs reads it only at start-up, so run `pebble kill`
  and start again with the shim set. Never commit it. A `ModuleNotFoundError: No
  module named 'gevent'` from the system Python is harmless.

  ```python
  import socket
  import gevent.baseserver

  original = gevent.baseserver._parse_address

  def parse_address(address):
      family, parsed = original(address)
      if family == socket.AF_INET6 and not parsed[0]:
          return socket.AF_INET, ("0.0.0.0", parsed[1])
      return family, parsed

  gevent.baseserver._parse_address = parse_address
  ```

- **Debug consoles:** in `/tmp/pb-emulator.json`, `qemu.serial` is the firmware debug
  console (a single-client TCP port; a reboot prints `Booting firmware`) and
  `qemu.monitor` accepts `system_reset` to reboot the watch. The emulator keeps its
  settings and selection between installs; `pebble kill` stops it.
- The SDK hosts `sdk.repebble.com` and `dash.repebble.com` must be reachable to
  install the SDK; the emulator itself needs no network with the fixtures build.

## Logs

```bash
npm run build:fixtures && pebble install --emulator $P --vnc build/chess-viewer-fixtures.pbw
timeout 20 pebble logs --emulator $P --vnc > logs.txt 2>&1 &
# ...drive the app...
wait; grep -v PHONESIM logs.txt
```

- Watch logging goes through `CV_LOG_ERROR/WARNING/INFO/DEBUG` (`src/c/core/log.h`).
  Release builds print errors only; debug, fixtures and store builds print all levels.
- Phone-side logs (`src/pkjs/log.js`, prefix `[Chess Viewer]`) appear in the same
  stream; `debug-entry.js` and `fixture-entry.js` enable all levels, release logs
  errors only.
- The store build also prints `STORE_SCREEN <game> <theme> <status mode> <flags> ...`
  each time the main screen is drawn (`src/c/ui/main_window.c`).
- `[PHONESIM] Exception decoding QemuInboundPacket.footer` is emulator noise. The app
  does not use phone location (no geolocation code in `src/`), so a
  `Phone geolocation failed: unknown error` line (the emulated phone looks up its
  location through `api.ipify.org`, which may be blocked) is not an app problem.
- Always stop a log stream when done (`timeout` or kill it). On a real watch an open
  stream drains the battery.

## App controls (for driving it)

| Screen | Button | Action |
|---|---|---|
| Main | Up / Down | Previous / next game (slide; bounce at either end) |
| Main | Select | Next status display (chalk: open game details) |
| Main, details, message | Hold Select (700 ms) | Request a refresh |
| Main | Back | Exit |
| Chalk details | Back | Return to the main screen |
| Message screens | Back | Exit |

Long-press with `pebble emu-button ... click select --duration 1200`. Clock and
message screens are described in DESIGN.md §8.8-8.9. When an opponent moves in the
game shown, the watch vibrates unless Quiet Time is on (not visible on the emulator).

## Capturing short-lived states

Each `pebble emu-button` or `pebble screenshot` call takes about 1-3 s. Game slide
transitions last 200 ms, the end-of-list bounce 150 ms and the count notice 2 s
(DESIGN.md §8.8), so:

- Press several times inside one command: `... click down --repeat 3 --interval 150`.
- To see a transition mid-way, temporarily raise its duration in
  `src/c/ui/main_window.c`, build, copy the PBW elsewhere, restore the file at once
  and check that `git diff` shows only intended changes. Then install the copy and take
  screenshots in a loop. Pillow can assemble a contact sheet.
- The Animations setting (non-aplite) turns transitions off; aplite never animates.
- To compare several states, paste screenshots side by side with Pillow and read the
  single image.

## Check every platform

Round screens (chalk 180x180, gabbro 260x260), the 144x168 screens (aplite, basalt,
diorite, flint, where aplite/diorite/flint are black and white and use the mono
sprites) and the larger emery (200x228) lay out differently. Check each materially
different state on at least one round, one small colour and one black-and-white
platform (aplite if memory could be affected) before finishing.
