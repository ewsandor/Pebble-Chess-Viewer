# Pebble Chess Viewer

A Pebble watch app that displays current and recently completed games from
Chess.com and Lichess. Games are read-only; standard chess is supported,
with best-effort Chess960 move indicators. Other variants are skipped.

## Build and test

Requirements: Pebble SDK 4.44, pebble-tool 5.x, Node.js 18 or newer, and npm.

```sh
npm install
npm run test:all
pebble build
```

`npm run test:all` runs the host-side C tests, phone-side JavaScript tests, and
the emulator-script Python tests. `npm test` runs only the JavaScript tests and
`npm run test:emulator` only the Python tests (no emulator needed).

The regular build targets aplite, basalt, chalk, diorite, emery, flint, and
gabbro. To build an unoptimized debug app with a separate UUID, run:

```sh
npm run build:debug
```

The debug bundle is written to `build/chess-viewer-debug.pbw`; it is not for
publication. To build a network-free emulator app with sample games, run
`npm run build:fixtures`; it is written to `build/chess-viewer-fixtures.pbw`
and uses a separate test UUID.

Install a build on an emulator with `pebble install --emulator <platform>`. In
headless environments, include `--vnc` on every emulator command.

## Store screenshots and releases

CI builds a separate, non-publishable capture app and generates up to five
native-resolution screenshots per platform for releases. The
scenes depict positions from Kasparov–Topalov (Wijk aan Zee 1999) and
Carlsen–Anand (2013 world championship, game 5), with fictional handles
`KasparovGM`, `Magnus123`, and `AnandVishy`. Aplite, Diorite, and Flint receive three scenes;
Chalk displays its normal board status rather than cycling status modes.
The first scene uses the default theme and main-screen status. Download the
`store-screenshots-<platform>` artifacts to review and upload them manually;
the automated App Store publication uploads the release PBW, not screenshots.

To capture locally, use a dedicated emulator (the capture app stores settings):

```sh
pebble build -- --mode=store
python3 test/emulator/warmup.py --platform emery \
  --pbw build/chess-viewer-store.pbw --report store-screenshots/logs/emery/warmup.json
python3 test/emulator/store_screenshots.py --platform emery \
  --pbw build/chess-viewer-store.pbw --output store-screenshots --skip-install
```

The old diorite and aplite firmware can reset during an app install soon after
boot, which drops the `pebble install --logs` connection. The warm-up boots the
emulator, waits until the firmware has been up 60 s, installs the capture app
(retrying on failure), and the capture then attaches logs and restarts the app
instead of reinstalling it. If the firmware still resets during startup, the
capture retries startup once, and only on a proven reset. On failure, check the
diagnostics verdict in `store-screenshots/logs/<platform>/report.json` and
`console.log` next to it.

For a release, tag a commit `v<version>` matching `package.json`. CI checks the
version and runs the build and tests through the sanity check before creating a
GitHub release or capturing screenshots. All screenshot jobs must pass before
App Store publication. Configure the `Pebble Appstore` environment and its
`APPSTORE_APP_ID` variable and authorize GitHub OIDC for the matching App Store
listing. If automatic publishing fails, CI opens or updates an issue with the
release and screenshot links.

## Configuration

Open the app's settings in the Pebble mobile app to enter Chess.com and/or
Lichess usernames and choose display, theme, and reminder options, then tap
Save. Internet permission explanations are separate for each service.
Lichess access is anonymous; no account token is required.
Reminder controls are hidden when the timeline pin is disabled; their selections
are preserved. The App Glance includes only games awaiting your move.
On devices other than Aplite, the Display section includes an Animations toggle
(enabled by default). Disable it for immediate game changes without end-of-list bounces.
On devices other than Chalk, the Status bar section selects the screens available
when cycling, including game clocks and the watch's local wall clock.

While the app is open, the phone checks for changes every 5 seconds when a
live game is active and every 10 seconds otherwise, including when waiting for
new games. Server cache lifetimes and rate limits can extend these intervals.
On startup, the app revalidates active games with configured services and waits
up to 10 seconds for active-game refreshes before displaying available cached
games; any completed source updates are included. Ratings and completed-game
history are updated in the background without delaying the first display.
A refresh that finishes later updates the display and normal polling continues.
When an opponent moves in the game currently shown on the board, the watch
gives a short vibration unless Quiet Time is active.
Chess.com's public API exposes ongoing daily games, not live-game positions; Lichess delays public
ongoing-game exports by 3–60 seconds. A manual refresh also respects cooldowns.

## Controls

- Up and Down move between the available games.
- Select cycles the status display; on Chalk it opens the game details view.
- Long-press Select to request a refresh.
- Back exits the app, or returns from Chalk's details view.

## Privacy

The phone component uses the configured usernames to request public game data
and stores settings, normalized games, and HTTP cache data locally. It does not
request passwords or account tokens. If timeline reminders are enabled, the
app submits the next-move pin and reminders through the Pebble timeline API.

## Project layout

```text
src/c/                 Watch app, game model, AppMessage, UI, App Glance
src/pkjs/              Phone-side configuration, API clients, cache and protocol
resources/             Piece sheets, app icon and source artwork
test/pkjs/             Node.js unit tests
DESIGN.md              Architecture, behavior and implementation decisions
package.json           App metadata, permissions, resources and npm scripts
wscript                Pebble SDK build rules
```

See [DESIGN.md](DESIGN.md) for the application behavior, APIs, limitations, and
implementation deviations.

To regenerate piece sheets from the source SVGs, run `python tools/render-pieces.py`
with ImageMagick and Pillow installed. Color sprites preserve transparency;
monochrome sprites use silhouette masks. Normal builds use the checked-in PNGs.
