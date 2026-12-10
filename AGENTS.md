---
alwaysApply: true
---

## Project Overview

This is a Pebble watch app written in C using the Pebble SDK, with a
PebbleKit JS phone component that fetches and normalizes chess.com and lichess
game data.

## Supported Platforms

The app targets multiple Pebble watch models:
- aplite (Pebble classic)
- basalt (Pebble Time)
- chalk (Pebble Time Round)
- diorite (Pebble 2)
- emery (Pebble Time 2)
- flint (Pebble 2 Duo)
- gabbro (Pebble Round 2)

## Commands

```bash
# Build the app for all platforms
pebble build

# Run phone-side unit tests
npm test

# Run host C tests and phone-side unit tests
npm run test:all

# Build an unoptimized debug bundle with a separate UUID
npm run build:debug

# Build a network-free sample-data bundle for emulator testing
npm run build:fixtures

# Clean build artifacts
pebble clean

# Install the app on specific emulator
pebble install --emulator basalt

# Screenshot the running emulator
pebble screenshot --scale 6 --no-open screenshot.png
```

If you need more information on the `pebble` command or a sub-command, append `--help`.

## Verify your work

After every change, build, install, look at the result and read the logs. Do not stop at a successful build.

```bash
pebble build
pebble install --emulator emery --logs   # streams APP_LOG output; Ctrl-C once the app is up
pebble screenshot --scale 6 --no-open screenshot.png   # then view screenshot.png
pebble emu-button click select                          # drive the app
pebble screenshot --scale 6 --no-open screenshot.png   # check the new state
```

`pebble logs --emulator emery` streams until Ctrl-C, so run it in a second terminal or in the background while you interact with the app, and stop it before moving on.

Only keep a connection open (`pebble logs`, `--logs`) while you actually need its output. On a physical watch (`--phone` / `--cloudpebble`), an open log stream keeps Bluetooth active and drains the battery of the watch and phone. Leave out `--logs` when you only need to install, and stop any log stream as soon as you have what you need.

Repeat with `--emulator <platform>` for each platform in `targetPlatforms` in package.json. Round displays (chalk, gabbro) and the smaller aplite/diorite screens need their own check.

### Headless Environments

If you're running in an environment without a window server (e.g., headless Linux, Docker, CI), you must add `--vnc` to **all commands that interact with the emulator**. This includes app installs, screenshots, button presses, and any `emu-*` commands:

```bash
pebble install --emulator basalt --vnc
pebble screenshot --vnc --scale 6 --no-open screenshot.png
pebble emu-button --emulator basalt --vnc click select
```

The `--vnc` flag enables a VNC-based display backend that doesn't require X11.

## Project Structure

```
src/c/           - C watch app, UI, model, settings, and AppMessage modules
src/pkjs/        - Clay settings, API clients, cache, parser, fixtures, and phone protocol
resources/       - Chess-piece sprites, app icon, and source artwork
test/host/       - Native C tests with a Pebble API shim
test/pkjs/       - Node.js phone-component tests
```

## Configuration

Open the app's settings in the Pebble mobile app to enter chess.com and/or
lichess usernames and choose theme, status-mode, and timeline reminder options.
No chess.com or lichess password or account token is required.

## Architecture

The application follows the standard Pebble app architecture:

1. **Watch app**: `src/c/main.c` initializes settings, game slots, communication,
   the main window, and App Glance.
2. **Phone component**: `src/pkjs/index.js` manages configuration, polling,
   cached source data, aggregation, AppMessage updates, and timeline reminders.
3. **Data sources**: chess.com and lichess adapters normalize supported games;
   the watch renders supplied positions and does not implement move entry.

## Project Skills

Project skills live in `.claude/skills/`; use them instead of rediscovering these workflows.

- `pebble-build`: SDK setup, the four build modes (release, debug, fixtures, store capture), and per-platform RAM/size checks, especially aplite.
- `pebble-test`: host C tests, phone-side tests, the store-screenshot capture and its warm-up, and which checks to run for a change.
- `pebble-debug`: driving the emulator (buttons, screenshots, logs), the fixtures build, and emulator start-up problems (IPv4-only containers, cold boots).
- `pebble-stack`: the 2 KB app stack budget, static call-depth analysis, the runtime stack probe and the margin test. Use when adding large locals or call depth, or when a watch reboots.

Before capturing store screenshots or driving diorite or aplite right after an emulator
boot, warm the emulator up so the install does not hit a firmware reset ("Event Queue
Full"), then skip the capture's own install:

```bash
python3 test/emulator/warmup.py --platform diorite --pbw build/chess-viewer-store.pbw
python3 test/emulator/store_screenshots.py --platform diorite \
  --pbw build/chess-viewer-store.pbw --output store-screenshots --skip-install
```

## SDK Documentation

The full Pebble SDK documentation is available at https://developer.repebble.com.

An index of every page is at https://developer.repebble.com/llms.txt. Use it to discover what's available. Every page also has a Markdown version: append `.md` to any documentation URL to fetch plain Markdown instead of HTML (e.g. `https://developer.repebble.com/guides/events-and-services/buttons.md`). Prefer the `.md` form when reading docs.

Main Categories:
- Tutorials - Step-by-step learning (C watchface tutorial in 5 parts, advanced topics)
- Developer Guides - Comprehensive reference organized by topic

Key Sections:
- App Resources - Images, fonts, vector graphics, 256 resource limit
- User Interfaces - Layer hierarchy, TextLayer, MenuLayer, round vs rectangular displays
- Events & Services - Buttons, accelerometer, compass, health data, background workers
- Communication - Bluetooth AppMessage, PebbleKit JS/Android/iOS integration
- Graphics & Animations - Drawing APIs, property animations, vector graphics
- Debugging - App logs, GDB, common errors and solutions
- Best Practices - Multi-platform support, battery conservation, modular architecture
- Design & Interaction - Glance-first design, one-click actions, platform guidelines
- App Store Publishing - Submission requirements, assets, analytics

Key Entry Points:
- https://developer.repebble.com/tutorials/watchface-tutorial/part1 - C development start
- https://developer.repebble.com/guides/events-and-services/buttons - Button handling
- https://developer.repebble.com/guides/user-interfaces/layers - UI foundations

## Development Best Practices

- Whenever making changes, run `pebble screenshot --scale 6 --no-open screenshot.png` and view the screenshot to make sure it's what the user requested. If not, make more changes until it does what it's supposed to.

## Emulator Button Control

Control emulator buttons programmatically with `pebble emu-button`:

```bash
# Click a button (press and release)
pebble emu-button click select

# Long press (e.g., 2 seconds to exit app)
pebble emu-button click back --duration 2000

# Repeat clicks (e.g., scroll down 5 times)
pebble emu-button click down --repeat 5

# Faster repeat interval
pebble emu-button click up --repeat 3 --interval 100
```

**Actions:**
- `click` - Press then release (use `--duration` for long press)
- `push` - Hold button down (use `release` to let go)
- `release` - Release all buttons

**Buttons:** `back`, `up`, `select`, `down`

**Best Practices:**
- Use `click` for normal navigation and selection
- Use `click --duration 2000` for long press (e.g., back button to exit)
- Use `--repeat` to scroll through menus instead of multiple commands
- After making UI changes, take a screenshot to verify the result

## AI Interaction Guidelines

- When given an image of a watchface to replicate, describe the target watchface in precise detail. Note every visual element present, as well as size, alignment, font weight, spacing, and location.

## AI Code Review Guidelines

- Once you think you've fulfilled the user's request, ask yourself if you see any issues with the current screenshot, and if there are any differences between the screenshot and the reference image or the user's description. If so, fix them.