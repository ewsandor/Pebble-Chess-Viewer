# Chess Viewer: agent instructions

These instructions are for any coding agent (Claude Code, GitHub Copilot,
Cursor, ...) in any environment: a local machine, CI or a cloud sandbox.

Chess Viewer is a Pebble watchapp (C, Pebble SDK) that shows a player's ongoing
chess.com and lichess games. A PebbleKit JS phone component fetches and
normalizes the game data; the watch renders the positions it is sent and has no
move entry. `README.md` covers setup, builds, store screenshots and releases.
`DESIGN.md` is the design record: requirements, platform constraints,
architecture, data sources, UI and messaging. Read the relevant section before
changing behavior, and update it when you change what it describes.

## Platforms

`targetPlatforms` in `package.json`: aplite, basalt, chalk, diorite, emery, flint, gabbro.

- Platform differences (layout, color, round, glance, game-slot capacity) are
  compile-time branches on `PBL_PLATFORM_*`, `PBL_COLOR` and `PBL_IF_ROUND_ELSE`,
  mostly in `src/c/ui/main_window.c` and `theme.c`. Limits of older watches must
  not affect emery or gabbro (DESIGN.md HW-3).
- Check round (chalk, gabbro), black-and-white (aplite, diorite, flint) and the
  small screens separately. Aplite has the least RAM: check size there when adding code.

## Source map

- `src/c/main.c`: entry point. `src/c/core/`: game model, AppMessage, settings,
  time, logging. `src/c/ui/`: board, status, message screens, themes, App Glance.
- `src/pkjs/index.js`: phone entry point (configuration, polling, cache,
  aggregation, AppMessage, timeline). `src/pkjs/sources/`: chess.com and lichess adapters.
- `src/plugin/`: Pebble plugin sharing game status with other apps (DESIGN.md §9.3);
  `wscript` joins it and the modules it requires into `build/plugin.js`.
- Build modes (`wscript --mode`): `release`, `debug` (own UUID), `fixtures`
  (network-free sample games, own UUID), `store` (store screenshot capture).
- `test/host` (native C with a Pebble API shim), `test/pkjs` (Node.js),
  `test/emulator/store_screenshots.py`.

## Conventions

DESIGN.md §5.5: Pebble SDK C style (`prv_` for static functions, `snake_case`),
one module per header, no dynamic allocation after the startup slot array.
PKJS uses CommonJS and ES2015 syntax only (DESIGN.md §3.3). Never store or
request a chess.com or lichess password or token.

## Toolchain

The pebble-tool and SDK versions are pinned in `tools/setup_env.sh`. Run it to
install or repair the toolchain (pebble-tool, SDK, IPv4 shim for IPv6-less
containers, `npm ci`); CI and Copilot run it via `.github/actions/setup-pebble`.
Check for an existing install first (`command -v pebble`, `pebble sdk list`).

## Verify every change

A successful build is not enough: build, run it, look at it and read the logs.

```bash
npm run test:all                                  # host C tests + phone JS tests
pebble build                                      # release; also npm run build:debug / build:fixtures
pebble install --emulator emery --vnc build/chess-viewer-fixtures.pbw   # sample games, no network
pebble screenshot --emulator emery --vnc --scale 1 --no-open shot.png
pebble emu-button --emulator emery --vnc click select   # back, up, select, down
pebble logs --emulator emery --vnc                # streams until stopped
```

- Pass `--vnc` and the same `--emulator <platform>` to every emulator command when headless.
- Locally: `npm run test:all`, the build, and an emulator check of what changed on
  emery plus the platforms the change affects (round, black-and-white, aplite).
  Compare each screenshot with what was asked, and fix differences before you stop.
- CI (`.github/workflows/build.yml`) builds every mode and runs the host and JS
  tests on every PR as the required `sanity` check; there is no emulator test suite
  in CI. Don't repeat the CI gate locally after you have run the checks above.
  A manual dispatch also captures store screenshots on every platform
  (`gh api -X POST repos/ewsandor/Pebble-Chess-Viewer/actions/workflows/build.yml/dispatches -f ref=<branch>`);
  it never releases or publishes.
- Keep `pebble logs` or `--logs` open only while you need the output. On a real
  watch, an open log stream keeps Bluetooth on and drains the batteries.
- `Connection refused` from emulator commands in an IPv4-only container: see the
  README's "IPv4-only containers" section.

## SDK documentation

https://developer.repebble.com has the SDK guides and API reference. The index
is https://developer.repebble.com/llms.txt. Add `.md` to any page URL for
Markdown, for example https://developer.repebble.com/guides/events-and-services/buttons.md.
