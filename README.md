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

`npm run test:all` runs the host-side C tests and phone-side JavaScript tests.
`npm test` runs only the JavaScript tests.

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

## Configuration

Open the app's settings in the Pebble mobile app to enter Chess.com and/or
Lichess usernames and choose display, theme, and reminder options, then tap
Save. Internet permission explanations are separate for each service.
Lichess access is anonymous; no account token is required.
Reminder controls are hidden when the timeline pin is disabled; their selections
are preserved. The App Glance includes only games awaiting your move.
On devices other than Aplite, the Display section includes an Animations toggle
(enabled by default). Disable it for immediate game changes without end-of-list bounces.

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
