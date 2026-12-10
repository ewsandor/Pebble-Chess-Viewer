---
name: pebble-build
description: Set up the Pebble SDK and build Chess Viewer in its four modes (release, debug, fixtures, store capture), then check code and RAM size per platform. Use before any emulator run, when a build fails, when the SDK or `pebble` command is missing, or when a change may affect memory on aplite (24 KB) or the 64 KB platforms.
---

# Building Chess Viewer

## 1. Make sure the toolchain exists

```bash
export PATH="$HOME/.local/bin:$PATH"
command -v pebble && pebble sdk list
```

If `pebble` is missing, install the versions CI uses
(`.github/actions/setup-pebble/action.yml`: pebble-tool 5.3.0, SDK 4.44):

```bash
uv tool install pebble-tool==5.3.0     # pip install uv first if needed
pebble sdk install 4.44
pebble sdk activate 4.44
npm ci                                  # @rebble/clay (settings page)
```

- The SDK downloads from `sdk.repebble.com` (and lists from `dash.repebble.com`).
  In a cloud sandbox, a `ProxyError ... 403 Forbidden` on those hosts means the
  environment's network policy must allow them; package registries alone are not enough.
- Ignore the "A new pebble-tool is available" banner; CI pins 5.3.0.
- The first `pebble build` after setup runs `configure`; later builds are quick.

## 2. Build modes

`wscript` takes `--mode` (`release` default, `debug`, `fixtures`, `store`).

| Command | Output | Defines | Use |
|---|---|---|---|
| `pebble build` | `build/Pebble-Chess-Viewer.pbw` | none | release; the file name follows the checkout directory name |
| `npm run build:debug` (`pebble build -- --mode=debug`) | `build/chess-viewer-debug.pbw` | `CHESSVIEWER_DEBUG=1` | logs, `-Og -g`, separate UUID |
| `npm run build:fixtures` (`pebble build -- --mode=fixtures`) | `build/chess-viewer-fixtures.pbw` | debug + `CHESSVIEWER_FIXTURES=1` | network-free sample games for emulator work |
| `pebble build -- --mode=store` | `build/chess-viewer-store.pbw` | debug + `CHESSVIEWER_STORE_CAPTURE=1` | store screenshot app; logs `STORE_SCREEN ...`; never published |

- Debug, fixtures and store use one shared test UUID (`DEBUG_UUID` in `wscript`),
  so installing one replaces another on the same emulator. Their names are
  "Chess Viewer Debug / Fixtures / Store Capture".
- Each mode writes its own PBW name, so they do not overwrite each other, but
  `build/<platform>/pebble-app.elf` and `build/pebble-js-app.js` belong to the
  last mode built. Copy a PBW aside if you need it after switching modes.
- The release build is what CI and publishing use. Watch logging (`CV_LOG_*` in
  `src/c/core/log.h`) is errors only there; every level in the other modes.
- `ld: warning: ... LOAD segment with RWX permissions` is normal for every
  platform. Treat any other warning or error as a problem (`-Werror` is on). At
  `1005507` a release build also prints one existing `prv_has_ratings defined but
  not used` warning (the SDK flags demote unused-function to a warning).

## 3. Check size, especially on aplite

`targetPlatforms` in `package.json`: aplite, basalt, chalk, diorite, emery, flint,
gabbro. Code and data execute from the app RAM region (DESIGN.md §3.1). aplite has
24 KB in total, the 64 KB group is basalt, chalk, diorite and flint, and emery and
gabbro have 128 KB.

The build prints a memory report per platform. Figures from a release build at
`1005507` (2026-12-10; they move with each change, so re-measure):

| Platform | Footprint | Free heap |
|---|---:|---:|
| aplite | 14,027 B | 10,549 B |
| basalt | 15,806 B | 49,730 B |
| diorite | 16,334 B | 49,202 B |
| emery | 16,118 B | 114,954 B |

```bash
SIZE=~/.local/share/pebble-sdk/SDKs/current/toolchain/arm-none-eabi/bin/arm-none-eabi-size
for p in aplite diorite emery; do $SIZE build/$p/pebble-app.elf | tail -1; done
```

Game slots are allocated once from the free heap at start-up (`game_model_init`:
`capacity = min(PLATFORM_CAPACITY, (heap_bytes_free() - HEAP_RESERVE) / sizeof(Game))`,
caps 16 / 64 / 128 and reserves 2 / 4 / 8 KB; DESIGN.md §12.1). Extra code on aplite
therefore shrinks the number of games it can hold. Compare text+data+bss and the
free heap with a build of the base commit (`git stash`, build, record, `git stash pop`,
or `git worktree`) and report the difference in the PR.

## Next steps

- Run host and phone tests: the `pebble-test` skill.
- Look at the result on an emulator: the `pebble-debug` skill.
- Stack use on the 2 KB app stack: the `pebble-stack` skill.
