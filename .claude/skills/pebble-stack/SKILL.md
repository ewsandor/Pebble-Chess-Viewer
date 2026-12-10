---
name: pebble-stack
description: Measure and reduce Chess Viewer's app stack use. Use when a change adds large locals, inlining or call depth in the AppMessage handler or the drawing code, when a watch reboots (not just the app crashing), or before a release, especially for aplite. Covers the 2 KB stack budget, static call-chain depth, a runtime high-water probe on the emulator or a watch, and a margin test that reproduces the reboot.
---

# Stack analysis for Chess Viewer

## Why it matters

PebbleOS gives a native app a **2,048 B task stack**, including an MPU guard at the
bottom (`APP_STACK_NORMAL_SIZE` in PebbleOS `app_manager.c`), on every platform.
System calls such as `graphics_draw_text` or resource reads run privileged **on that
same stack**. If the stack overflows inside a syscall, PebbleOS treats it as a kernel
fault and **reboots the watch** (`fault_handling.c`, "We're hosed!"). An overflow in
unprivileged app code only ends the app. (These details come from PebbleOS source
as documented in the sibling PushTo Tool project; they have not been re-verified
against hardware for Chess Viewer.)

PebbleOS frames underneath (event loop, click or render dispatch) and inside the
syscall add roughly 400-700 B to what the app's own frames show. Keep the
**measured** peak well under 2,048 B; about 300 B of headroom is the target.

Build setup is in the `pebble-build` skill and emulator setup in `pebble-debug`.
Scripts are in `.claude/skills/pebble-stack/scripts/`.

## Deep paths in this app (static analysis)

Found with `depth.py --top` and `frames.py` on a **release** build of commit
`1005507`, 2026-12-10, SDK 4.44. **Static, app frames only**: SDK, libm and firmware
frames count as 0, and PebbleOS adds about 400-700 B. Re-measure after changes.
Runtime (probe, section 2) on the basalt emulator, fixtures debug build of commit
`43e82a3`, 2026-12-10, measured twice with `repro.sh`: peak **1,792 of 2,048 B**, about 256 B
of headroom, which is below the 300 B target. The peak is reached at launch, while the
first burst of AppMessages (MSG 2, 3, 5, 6) is handled, before any button press; driving
the buttons afterwards did not raise it. The round value (0x700) has not been
explained, so confirm with `stack_probe_check()` calls in `prv_inbox_received` before
acting on it. The probe does not work on aplite (see section 2).

| Path (function pointers are separate roots) | aplite | basalt | emery |
|---|---:|---:|---:|
| AppMessage inbox: `prv_inbox_received` (`src/c/core/comm.c`) > `main_window_show_message` > `prv_schedule_clock` > `clock_schedule_indicators` > `clock_schedule_progress` | 792 B | 792 B | 792 B |
| Draw, to the last app frame: `prv_layer_update_proc` > `prv_draw_game` > `prv_format_time` > `prv_fits` (calls `graphics_text_layout_get_content_size`) | 392 B (draw game inlined into the update proc) | 416 B | 416 B |
| Draw, to `graphics_draw_text`: `prv_layer_update_proc` > `prv_draw_game` > `prv_draw_centered` | 312 B | 336 B | 336 B |
| Slide transition: `prv_outgoing_update_proc` > `prv_draw_game` > `prv_format_time` > `prv_fits` | none (no animation) | 376 B | 376 B |
| Buttons: `prv_up_click` / `prv_down_click` > `prv_move_selection` > `prv_show_count_notice` > `prv_schedule_clock` > ... | 272 B | 360 B | 360 B |
| `prv_select_click` > `prv_schedule_clock` > ... | 264 B | 264 B | 264 B |
| `prv_window_load` > `prv_schedule_clock` > ... | 280 B | 280 B | 288 B |

Largest single frames: `prv_inbox_received` 536 B (it holds a stack `Game`,
`sizeof(Game)` is 164 B, plus the other message cases), `prv_layer_update_proc`
288 B on aplite, `prv_draw_game` 232 B (basalt and emery), `prv_schedule_clock` 184 B,
`move_format_drop_oldest` 96 B. The syscall-bearing draw path is 312-416 B of app
frames plus PebbleOS overhead, about 0.7-1.1 KB. The inbox handler is the largest
path (792 B) but its syscalls are shallow (`layer_mark_dirty` is reached at 552 B).
The most likely way to regress is adding locals to `prv_inbox_received` or
`prv_draw_game`. diorite, flint, chalk and gabbro were not analysed separately;
they build from the same sources with the same compiler.

## 1. Static: frames and call-chain depth (no emulator)

Work in a scratch copy so the flags are never committed, or temporarily add this to
`configure()` in `wscript`, right after `apply_build_variant(ctx)`:

```python
    for platform in ctx.env.TARGET_PLATFORMS:
        flags = ['-fstack-usage', '-fcallgraph-info=su']
        ctx.all_envs[platform].append_value('CFLAGS', flags)
        ctx.all_envs[platform].append_value('LINKFLAGS', flags)
```

Then build and analyze:

```bash
export PATH="$HOME/.local/bin:$PATH"
pebble build            # release; per-file build/src/**/*.c.<N>.ci (the SDK's flags use no LTO)
S=.claude/skills/pebble-stack/scripts
python3 $S/depth.py --platform aplite --top 12
python3 $S/depth.py --platform basalt prv_inbox_received prv_layer_update_proc prv_outgoing_update_proc prv_up_click prv_select_click
python3 $S/depth.py --platform emery --leaf graphics_draw_text prv_layer_update_proc
python3 $S/frames.py build/aplite/pebble-app.elf 25                    # largest frames
python3 $S/frames.py build/emery/pebble-app.elf 40 'draw|prv_'         # filter by name
git checkout wscript    # never commit the flags
```

- Analyze the **release** build; debug is `-Og`, which inlines differently and adds
  logging. A function missing from the output was inlined or is not built for that
  platform (`prv_outgoing_update_proc` does not exist on aplite).
- The `.ci` file suffix is a per-platform number that depends on the SDK (58-64 here,
  aplite is 64); `depth.py` finds it from `build/<platform>/`.
- The call graph has no edges through function pointers (click handlers, layer update
  procs, timers, AppMessage callbacks), so name each callback as a root. `--top N`
  lists the deepest app functions to find roots.
- `depth.py` prints the deepest chain overall and, per `--leaf`, the deepest chain that
  reaches that function. Leaves default to `graphics_draw_text` and
  `gbitmap_create_with_resource`.
- `frames.py` reads prologues from the linked ELF with the SDK's objdump (override with
  `OBJDUMP=`). It cannot see dynamic allocas.
- `__kernel_rem_pio2` (648 B, newlib) is only reached by large-argument `sin`/`cos`;
  this app does no trigonometry.

## 2. Runtime: high-water probe (emulator or watch)

The probe paints the stack below `main` at start-up and logs
`STACK_PEAK n of 2048 bytes after <where>` whenever the peak grows. It assumes
PebbleOS puts the stack directly below the app image (`__pbl_app_info`) and disables
itself with a `STACK_PROBE disabled` line if `main`'s stack pointer is not within 512 B
below it. On aplite the stack is not there (measured: `sp 0x200187d7, image 0x2001a2a4`),
so the probe disables itself; use the static numbers for aplite. It is measurement only: **do not commit it.**

```bash
cp .claude/skills/pebble-stack/probe/stack_probe.[ch] src/c/
```

Edit `src/c/main.c`: add `#include "stack_probe.h"`, call `stack_probe_init();` first in
`main()` (before `prv_init()`) and `stack_probe_deinit();` after `prv_deinit()`. Optionally call
`stack_probe_check("name")` at the end of `prv_inbox_received`, `prv_layer_update_proc`,
`prv_outgoing_update_proc` and the click handlers to attribute peaks; otherwise peaks
are reported as "timer scan" (every 250 ms). Then:

```bash
npm run build:fixtures    # CHESSVIEWER_DEBUG is defined, so the probe is on
rm src/c/stack_probe.[ch]; git checkout src/c/main.c   # when finished
```

- For a release build, add `-DSTACK_PROBE` to CFLAGS with the same temporary `wscript`
  edit, then `pebble build`.
- **Emulator:**
  `PYTHONPATH=<ipv4 shim> .claude/skills/pebble-stack/scripts/repro.sh basalt build/chess-viewer-fixtures.pbw /tmp/run.log`
  (set `VNC_FLAG=` on a machine with a display). It installs the fixtures build, then
  drives this app's buttons: Down/Up through the sample games past both ends (slides and
  bounces), rapid alternating presses, Select status cycling, long-press Select (refresh)
  followed by steps while the phone's reply is processed, and a held Down. It greps
  the `STACK_` lines. Warm the emulator up first (`pebble-test` skill). It needs a running
  emulator. On platforms other than chalk it does not press Back, which would exit the app.
- **Physical watch:** install the probe build with `pebble install --phone <ip>`, run
  `pebble logs --phone <ip>`, do the same steps by hand, then stop the log stream.
- **Compare:** always measure the base commit and your change with the same steps on the
  same platform, copying each PBW aside before building the next one.

## 3. Margin test: reproduce the reboot

To check how much headroom remains, temporarily add a pad in `prv_draw_centered`
(`src/c/ui/main_window.c`) before `graphics_draw_text`:

```c
  volatile uint8_t pad[192];
  pad[0] = 0; pad[sizeof(pad) - 1] = pad[0];
```

Build the fixtures mode, then capture the firmware console while `repro.sh` runs:

```bash
S=.claude/skills/pebble-stack/scripts
($S/serial.sh basalt 170 /tmp/serial.txt &) ; sleep 1
$S/repro.sh basalt build/chess-viewer-fixtures.pbw /tmp/run.log; sleep 5
```

`serial.sh` prints the fault lines. An overflow in a syscall shows `Hard fault handler`,
`MMFARVALID` with an address in the guard, `Task: App`, `Resetting!` and, after the
reboot, `rebooted due to HardFault`. Increase the pad until it appears to find the
margin. Remove the pad afterwards and check `git diff`.

The emulator underestimates real hardware: it has no Bluetooth controller and uses a
different flash driver. Treat emulator headroom below about 300 B as a bug.

## 4. Reducing stack use

- **Split merged frames.** Mark body-specific helpers `__attribute__((noinline))` so only
  the active branch's locals sit under a syscall. For `prv_inbox_received`, move each
  message case's locals (the `Game game` at `src/c/core/comm.c:86`) into a `noinline`
  helper.
- **Move one-off locals out of the event loop.** Large structs in `prv_init` or helpers
  called from `main` belong in `noinline` functions so their frames are gone before the
  deep call.
- **Use static scratch buffers** for non-reentrant code. `main_window.c` already does this
  for message text; per-draw buffers such as `char moves[64]` and `lines[5][64]` are the
  candidates to watch.
- **Measure every change.** `noinline` can make a path deeper. Check `depth.py`,
  `frames.py` and, for risky changes, the probe before keeping it. Also compare the
  memory report (`pebble-build` skill): aplite has only about 10.5 KB of free heap.
