---
name: pebble-test
description: Run Chess Viewer's automated checks (host C tests, phone-side Node tests, and the emulator store-screenshot capture) and pick the right set for a change. Use after a change, before opening a PR, to triage a CI failure, or when the store capture fails at start-up on an emulator.
---

# Testing Chess Viewer

Build setup is in the `pebble-build` skill; emulator driving in `pebble-debug`.

## 1. Host checks (fast, no emulator)

```bash
npm run test:all    # = npm run test:host (test/host/run.sh) + npm test
npm test            # phone-side JS only: node --test test/pkjs/*.test.js
npm run test:host   # host C only
```

- `test/host/run.sh` compiles `test/host/test_core.c` with `cc -std=c99 -Wall -Wextra -Werror`
  against the Pebble API shim `test/host/pebble.h`, plus `src/c/core/{game_model,settings,time_format,move_format,l10n}.c`,
  `src/c/ui/glance.c` and `src/c/ui/clock_schedule.c`. A new C file that should be
  host-tested must be added to that list.
- `test/pkjs/*.test.js` cover normalizers, SAN replay, aggregation and ordering,
  polling, protocol encoding, timeline pins, config and fixtures.
- Run `npm ci` first if a test reports a missing module (`node_modules` is not committed).

## 2. Emulator checks

There is no emulator acceptance suite in this repo. The emulator checks are the
store-screenshot capture (`test/emulator/store_screenshots.py`, which is also the
CI gate before a release) and manual driving (`pebble-debug` skill). Do not drive
the emulator interactively while a capture runs; the capture changes settings and
the selected game, and the capture app stores its settings.

```bash
export PATH="$HOME/.local/bin:$PATH"
pebble build -- --mode=store                       # build/chess-viewer-store.pbw
python3 test/emulator/store_screenshots.py --platform diorite \
  --pbw build/chess-viewer-store.pbw --output store-screenshots
```

Platforms: aplite basalt chalk diorite emery flint gabbro. The script passes
`--vnc` to every `pebble` command itself, so it also works headless. Aplite, diorite and flint capture three scenes, the others
five; chalk shows its normal board status. The script reads `STORE_SCREEN` lines
that the store build logs from `src/c/ui/main_window.c` and waits for each
requested state, so assertions belong there rather than in pixel comparisons.
On aplite it does not use that log, it only checks that the screenshot changed.

### Warm up first (the reliable local flow)

```bash
python3 test/emulator/warmup.py --platform diorite --pbw build/chess-viewer-store.pbw
python3 test/emulator/store_screenshots.py --platform diorite \
  --pbw build/chess-viewer-store.pbw --output store-screenshots --skip-install
```

Why: a freshly booted old firmware (diorite, aplite) can reset during an install
soon after boot ("Safely rebooted due to Event Queue Full"), and a cold emulator
can outlast the first install's timeout. `warmup.py` waits until the firmware has
been up 60 s before installing, retries only the initial install and prints each
retry. Do not shorten the 60 s. `--skip-install` reuses the warm-up's install. The
capture retries start-up once, and only on a proven firmware reset; a second reset
or any failure without a reset still fails.

If a capture fails, read the `diagnostics:` verdict line it prints, or
`<output>/logs/<platform>/report.json`, and `console.log` and `app.log` in the same
directory, before blaming the change. An "emulator reset" verdict at start-up is an
emulator issue: run `pebble kill`, warm up again and rerun that platform.

If it fails immediately with `Connection refused` in `commands.log`, see "Emulator
start-up problems" in the `pebble-debug` skill (IPv4-only containers need a shim;
cold boots need a retry). Run the same capture against a base-commit PBW before
blaming a change.

## 3. What to run for a change

| Change | Minimum |
|---|---|
| `src/c/core` (model, settings, formatting) | `npm run test:host`, add or extend cases in `test/host/test_core.c` |
| `src/c/ui` (board, status bar, navigation, clocks) | host tests, then a store build, `warmup.py` and a capture on emery, chalk and diorite or aplite, and look at the screenshots (`pebble-debug` skill) |
| `src/pkjs` (sources, protocol, settings, timeline) | `npm test` (add cases in `test/pkjs`) |
| `package.json` message keys or `wscript` | `npm run test:all`, then `pebble build` for every mode you touched |
| Anything before a PR | `npm run test:all` plus a release build; state which platforms you looked at on an emulator |

Focused runs do not replace CI. Say which tests and platforms you ran when
reporting results. Manual and field checks (live API freshness, real phone) are
listed in DESIGN.md §15.2.
