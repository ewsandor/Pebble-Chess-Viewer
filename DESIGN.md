# Pebble Chess Viewer — Design Document

| | |
|---|---|
| **Status** | Design baseline, not implemented. The repository contains only the SDK template stub. |
| **Version** | 0.1 |
| **Author** | Sandor Laboratories |
| **License** | Application code: MIT. Third-party acknowledgements: §14 |
| **Supersedes** | [REQUIREMENTS.md](docs/historical/REQUIREMENTS.md), as amended in §4 |

This document defines the architecture, behavior, interfaces and resource budgets of the Pebble
Chess Viewer watchapp. As REQUIREMENTS.md directs, this document supersedes that file once
accepted. Where the two disagree, the amendments in §4 govern. Items that need empirical
confirmation during implementation are listed in §17.

---

## Table of Contents

1. [Purpose and Scope](#1-purpose-and-scope)
2. [Requirements Traceability](#2-requirements-traceability)
3. [Platform Constraints](#3-platform-constraints)
4. [Requirement Amendments and Key Decisions](#4-requirement-amendments-and-key-decisions)
5. [Architecture](#5-architecture)
6. [Signaling and Sequence Charts](#6-signaling-and-sequence-charts)
7. [Chess Data Sources](#7-chess-data-sources)
8. [User Interface](#8-user-interface)
9. [App Glance and Timeline](#9-app-glance-and-timeline)
10. [Configuration, Messaging and Persistence](#10-configuration-messaging-and-persistence)
11. [Significant APIs](#11-significant-apis)
12. [Resource Analysis](#12-resource-analysis)
13. [Localization](#13-localization)
14. [Dependencies, Data Sources and Attribution](#14-dependencies-data-sources-and-attribution)
15. [Verification, Infrastructure and Release](#15-verification-infrastructure-and-release)
16. [Risk Register](#16-risk-register)
17. [Open Items](#17-open-items)
18. [Future Enhancements and Extension Points](#18-future-enhancements-and-extension-points)
19. [References](#19-references)

---

## 1. Purpose and Scope

Pebble Chess Viewer shows the user's ongoing online chess games on a Pebble smartwatch, so
the user can think about a position away from the phone. It mainly serves long-duration
**correspondence** games ("Daily" on chess.com, "Correspondence" on lichess.org). It fetches
the configured user's active and recently completed games from chess.com and/or lichess.org.
The user scrolls through them one board at a time.

Standard chess and **Chess960** are supported. Chess960 last-move and check indicators are
best effort (A-24). All other variants remain deferred.

The application does **not**:
- enter moves;
- play against an engine or over the board;
- analyze positions;
- provide any capability that could assist cheating.

### 1.1 Glossary

| Term | Meaning |
|---|---|
| PKJS | PebbleKit JS. The application's JavaScript component, which runs inside the Pebble mobile application while the watchapp is open. |
| Clay | `@rebble/clay`, the standard Pebble configuration-page framework. |
| FEN | Forsyth–Edwards Notation. A one-line description of a board position. |
| SAN | Standard Algebraic Notation, e.g. `Nf3`, `O-O`, `exd8=Q+`. |
| UCI move | Coordinate notation `e2e4`, as returned by lichess `lastMove`. |
| PGN | Portable Game Notation. Contains tag pairs and SAN movetext. |
| Deadline | Absolute time (UTC) by which the side to move must move. |
| Move period | Time allowed for one move (correspondence) or the remaining clock (live). It is the 100 % reference for the urgency colors, time bar and time ring. |
| Time bar / time ring | The thin proportional indicator of time remaining: a bar under the status text on rectangular displays, a ring at the bezel on round displays. |
| Chess960 | Fischer Random Chess. Standard rules from one of 960 shuffled back-rank starting positions, with special castling rules. |
| Live game | A real-time game (bullet, blitz, rapid or classical). |
| Slot | One game record held in watch RAM. |
| Capacity | The number of slots the watch can hold. It is reported to the phone at startup (§10.3). |

---

## 2. Requirements Traceability

Each REQUIREMENTS.md statement is assigned an identifier, used in the rest of this document.
"A-n" refers to an amendment in §4.

| ID | Requirement (abridged) | Design reference |
|---|---|---|
| BAS-1 | MIT license | Header, §14 |
| BAS-2 | Attribution in CREDITS.md and the configuration page About section | §10.1, §14 |
| BAS-3 | Comply with dependency licenses | §14 |
| BAS-4 | Follow Pebble ecosystem conventions | §8, §10 |
| BAS-5 | Use only documented API interfaces | §3, §11, A-4 |
| HW-1 | emery and gabbro fully supported; flint should be | §3, §8.2 |
| HW-2 | Older hardware may have limited support | §3, A-6 |
| HW-3 | Older-hardware limits must not affect emery and gabbro | §5.4 (compile-time feature flags) |
| HW-4 | Round displays may rearrange; small screens may abbreviate | §8.2–§8.5 |
| DEP-1 | Minimal, well-maintained, FOSS dependencies | §14, A-1, A-2 |
| DEP-2 | Pebble SDK as the core library | §14 |
| DEP-3 | Farewell To King "should be used … as appropriate" | A-1 |
| DEP-4 | Submodules and standard build procedures | §14.3 |
| API-1 | Fetch active games from chess.com and lichess.org public APIs | §7 |
| API-2 | User configures one or both usernames | §10.1 |
| API-3 | No user-generated API keys if possible | §7.2, A-3 |
| API-4 | Refresh at launch and periodically | §6.2 |
| API-5 | Poll at the API's allowed rate, at most once per minute unless forced | §7.4 |
| API-6 | Respect rate limits and terms | §7.4, §16 |
| API-7 | Stream the visible game; the phone may filter events; reduce polling when no change is expected | A-4, §7.4 |
| API-8 | Close connections properly on exit | §6.6 |
| UI-1 | Adapt to all hardware and display configurations | §8.2 |
| UI-2 | Single main view plus status bar; optional details screen on chalk only | §8.1, §8.6 |
| UI-3 | Message screens for warnings, errors and navigation | §8.9, A-21 |
| UI-4 | Natural slide and end-of-list animations | §8.8 |
| MS-1 | Board spanning the screen width below the status bar | §8.2 |
| MS-2 | 16 px and 20 px sprites; 18/24 px squares (16/22 px on round) | §8.2, A-12 |
| MS-3 | Board border | §8.2 |
| MS-4 | Color themes: tournament (default), wood, black-and-white, xboard | §8.4, A-21, A-22 |
| MS-5 | Dithering on B&W displays | §8.5 |
| MS-6 | Last-move highlight (color or B&W pattern) | §8.3, §8.5, A-24 |
| MS-7 | Check indicator (red, or B&W pattern) | §8.3, §8.5, A-24 |
| MS-8 | Show all active games, the latest ended game, and games ended within one day | §7.3 |
| MS-9 | Aggregate and sort: user's turn, opponent's turn, ended | §7.3 |
| MS-10 | Refresh must not move the user away from the current game | §6.3 |
| MS-11 | Board drawn from the user's point of view | §8.3 |
| SB-1 | Status modes in order: opponent + time (default), moves, clocks, ratings, source | §8.6 |
| SB-2 | Dynamic time resolution and abbreviation | §8.7 |
| SB-3 | Seconds-rate redraw only when seconds are visible | §8.7 |
| SB-4 | Time bar with urgency colors; B&W time bar; round time ring | §8.7, A-9, A-18, A-20 |
| SB-5 | Remember the last status mode across launches | §10.4 |
| SB-6 | Status modes can be disabled via checkboxes (except the default) | §10.1 |
| SB-7 | Dynamic refresh rate | §7.4, §8.7 |
| NAV-1 | Down/Up = next/previous game; Select = next status mode or details screen; long Select = forced refresh; Back = return or exit | §8.8 |
| GL-1 | App Glance shows the time to move in the next expiring game, or "No active games" | §9.1, A-7, A-17 |
| GL-2 | Timeline pin for the next expiring game, updated on exit, can be disabled | §9.2, A-8 |
| GL-3 | Reminders at 1 d / 1 h / 10 min, each configurable | §9.2 |
| GL-4 | Launch the app from the pin, if supported | A-8 |
| GL-5 | Chess or clock timeline pin icon; status summary when selected | §9.2 |
| PH-1 | The phone handles configuration and all API traffic | §5 |
| PH-2 | Minimize watch communication | §10.3 |
| PH-3 | Configuration via Clay | §10.1 |
| ART-1 | Follow the Pebble iconography guide; publish SVG and full-resolution PNG | §8.10 |
| ART-2 | System iconography where appropriate; licensed reused artwork | §8.10, §14 |
| ART-3 | Default piece set from Wikimedia or CC bit art | §8.10, A-11 |
| ART-4 | System fonts preferred | §8.2 |
| L10N-1 | US English first, using a localization mechanism | §13, A-10 |
| L10N-2 | Pebble, FIDE/USCF, chess.com and lichess terminology; formal tone | §13 |
| INF-1 | GitHub workflows for build, test and publish | §15.3 |
| INF-2 | Pull requests gated on build and sanity tests | §15.3 |
| INF-3 | Tag-based release gated on comprehensive tests | §15.3 |
| INF-4 | Automated store screenshots for all hardware | §15.3 |
| INF-5 | Deterministic local and CI tests without AI tools | §15.1 |
| INF-6 | Manifest v2 declares permissions; denial handling is limited by the SDK | §10.5 |
| INF-7 | README.md and AGENTS.md maintained | §15.5 |
| STY-1 | Documented, modular, SDK-style, not over-engineered code | §5.5 |

---

## 3. Platform Constraints

| Platform | Model | Display | Color | App RAM (code + data + heap) | Persist | Glance | Support level |
|---|---|---|---|---|---|---|---|
| aplite | Pebble, Pebble Steel | 144×168 | B&W | 24 KB | 4 KB | ✗ | Limited |
| basalt | Pebble Time / Steel | 144×168 | 64 colors | 64 KB | 4 KB | ✓ | Full |
| chalk | Pebble Time Round | 180×180 round | 64 colors | 64 KB | 4 KB | ✓ | Full (details screen) |
| diorite | Pebble 2 | 144×168 | B&W | 64 KB | 4 KB | ✓ | Full |
| flint | Pebble 2 Duo | 144×168 | B&W | 64 KB | 1 MB | ✓ | Full |
| emery | Pebble Time 2 | 200×228 | 64 colors | 128 KB | 1 MB | ✓ | **Full (primary)** |
| gabbro | Pebble Round 2 | 260×260 round | 64 colors | 128 KB | 1 MB | ✓ | **Full (primary)** |

### 3.1 ⚠️ Application code executes from RAM (DEP-3)

Pebble applications are loaded into the application RAM region, so code and read-only data
count against the budgets above. Farewell To King, built with the Pebble toolchain (`-Os`,
Cortex-M3), measures about 40 KB of text for the core modules, and 52 KB with the optional
string, hash and Polyglot modules. Of that, 37.8 KB is `mask.o`, which holds the pre-computed
32 KB `path_mask[64][64]` table. That exceeds the whole aplite budget and most of
the 64 KB budget. This drives amendment A-1.

### 3.2 ⚠️ PebbleKit JS lifetime (API-4, GL-1, GL-2)

PKJS runs only while the watchapp is in the foreground. There is no background JavaScript, so:
- no data is fetched while the app is closed;
- the App Glance and timeline pin reflect the data as of the last app session;
- a timeline pin can be inserted only from running PKJS. "Update on exit" cannot be guaranteed,
  because the JavaScript context may end before an asynchronous insert completes. See A-8.

### 3.3 ⚠️ PKJS bundler and JavaScript syntax level (DEP-1)

SDK 4.44 bundles PKJS with **webpack 1.15.0** (acorn 3.3 parser) and performs no transpilation.
Only ES2015 syntax is accepted. Modern libraries using ES2020 syntax (`?.`, `??`) must be
lowered before bundling (A-2). The JavaScript engines of the current Pebble mobile apps are not
documented, so ES2015 is the safe target.

### 3.4 ⚠️ No incremental XHR in PKJS (API-7)

The PKJS `XMLHttpRequest` documentation does not define incremental `onprogress` or
`readyState 3` delivery. The emulator runtime (pypkjs) moves directly from readyState 1 to 4.
A never-closing NDJSON stream (lichess `/api/stream/game/{id}`) therefore never delivers data
through a documented interface. This drives amendment A-4.

### 3.5 Timeline from PKJS (GL-2, GL-4)

The public timeline web API is no longer available. Pins are created locally with
`Pebble.insertTimelinePin()` and removed with `Pebble.deleteTimelinePin()`. Local pins ignore
`actions` and `launchCode`, so a pin cannot open the application (GL-4 is not satisfiable; A-8).
At most three reminders per pin are permitted, which matches GL-3.

### 3.6 Other limits

- AppMessage buffers are sized at `app_message_open()`. The maximum is
  `app_message_inbox_size_maximum()`, up to 8 KB on current firmware.
- Persistent storage allows at most 256 B per key. Persist writes go to flash and are
  minimized (§10.4).
- The resource pack is limited to 96 KB on aplite and 256 KB elsewhere, with at most 256 resources.
- Palettized PNG resources are re-ordered by the resource compiler, so palette entries must be
  located by color at run time (§8.4).
- The App Glance (`app_glance_reload()`) is not available on aplite.
- No system font is guaranteed to contain chess glyphs. Pieces are bitmaps.

---

## 4. Requirement Amendments and Key Decisions

These decisions were confirmed by the requirement owner during design review. They amend
REQUIREMENTS.md.

| ID | Amendment / decision | Affects | Rationale |
|---|---|---|---|
| A-1 | **Farewell To King is not used.** The watch holds no chess logic and only renders a pre-computed board. Chess logic runs on the phone. | DEP-3 | §3.1: 40–52 KB of code against 24/64 KB budgets. Phone-side logic removes the barrier on every platform. |
| A-2 | **A first-party SAN replay in `position.js` is used; chess.js is not shipped.** During implementation, esbuild could not lower the pinned chess.js 1.4.x bundle to ES2015 because it contains BigInt literals in hash initialization. The design's implementation-time fallback was therefore used; there is no runtime switch. The parser handles the PGN mainline, standard moves and castling, and accepts a full move highlight only when replayed piece placement matches the supplied FEN. Chess960 castling, ambiguous or unsupported moves, and mismatched replays degrade to destination-only highlighting (§7.1). | DEP-1 | The required ES2015 output cannot contain BigInt syntax. A bounded first-party parser avoids a runtime compatibility dependency and retains safe per-game fallback behavior. |
| A-3 | lichess is accessed **anonymously only**. Personal API tokens are deferred (§18). | API-3 | The public export provides `lastMoveAt`, `daysPerTurn`, `lastMove`, `lastFen` and SAN moves. That is sufficient for exact correspondence deadlines. |
| A-4 | **v1 uses polling only; no streaming.** Streaming for live lichess games stays a best-effort future item, pending a documented incremental-XHR mechanism. | API-7, API-8 | §3.4. Correspondence games, the primary use case, change rarely. One-minute polling meets the need. |
| A-5 | **Correspondence games are required. Live games are best effort.** Live lichess games are shown with polled data (3–60 s server delay) and a locally extrapolated clock. chess.com live games cannot be shown, because the public API does not list them. | API-1 | chess.com `/games` returns Daily games only. |
| A-6 | **aplite is kept with limited support**: no App Glance, a smaller slot capacity, and the same feature set otherwise. It may be dropped if the measured footprint exceeds the budget (R-5). | HW-2 | With A-1, the estimated footprint fits in 24 KB. |
| A-7 | The "next expiring game" for the App Glance and timeline pin considers **only games where it is the user's turn**. | GL-1, GL-2 | The user can act only on those deadlines. |
| A-8 | Platform lifecycle limits are accepted: data refreshes only while the app is open. The pin is synchronized **whenever the next expiring game changes during a session**, not strictly at exit. Pins cannot launch the app. | GL-2, GL-4 | §3.2, §3.5 |
| A-9 | Urgency thresholds (background color, A-20): **yellow** when remaining ≤ 25 %, or ≤ 1 day *and* the move period exceeds 1 day. **Red** when remaining ≤ 10 %, or ≤ 1 hour *and* the move period exceeds 1 hour. | SB-4 | Under the literal rule, a 1-day game would turn yellow immediately. |
| A-10 | Localization uses an application string table selected by `i18n_get_system_locale()` (the PushTo Tool pattern). | L10N-1 | The SDK has no string-table framework. |
| A-11 | Default pieces: **an original pixel-art set in Pebble's iconography style**, drawn separately at 16 px and 20 px. It replaces the earlier Cburnett-based sprites, which were too small and thin to read well. The Cburnett set (BSD-3-Clause option) remains the source of the knight icons. | ART-3 | Original art needs no third-party license. Merida, the other familiar set, is GPL and loses the same detail at this size. |
| A-12 | Gabbro uses the **22 px squares** of MS-2. The 176 px board reaches the bezel at its corners, over the time ring (A-18), for a more immersive view. | MS-2 | Preferred over a smaller board inside a thick ring. |
| A-13 | The **watch holds as many games as its RAM allows** and never caches games in flash. Excess games are dropped from the end of the sorted list. The last page shows a "N more games not shown" notice. | MS-8 | Flash-wear mitigation. The phone caches games in `localStorage` instead. |
| A-14 | Clocks status mode for correspondence: the side to move shows its remaining time. The waiting side shows its full per-move allowance (e.g. "3d"). | SB-1 | Only one correspondence clock runs at a time. |
| A-15 | The "Game source" status mode is offered only when **both** usernames are configured. | SB-1 | Otherwise the source is implicit. |
| A-16 | Games with no clock (lichess unlimited correspondence; chess.com vacation, `move_by = 0`) show "No clock" on the theme's **neutral background** (§8.4) with no bar or ring. Ended games use the same neutral background. They are excluded from the glance and pin. | SB-4 | There is no deadline to show. |
| A-17 | When no user-turn game has a future deadline, the App Glance is **cleared** (no slices), so the launcher shows the default glance. No "No active games" text is shown. | GL-1 | A blank default is cleaner than a placeholder message. |
| A-18 | On round displays the proportional indicator is a **4 px time ring** at the bezel only. There is no time bar under the status text. | SB-4 | Keeps the proportional reading the requirement asks for without taking space from the board. |
| A-19 | The timeline pin and reminders use the system alarm clock icon. The published knight icon is kept for when the phone app supports it. | GL-5 | The phone app only accepts `system://` icons for local pins and drops others, so the watch shows its default flag ([mobileapp #275](https://github.com/coredevices/mobileapp/issues/275)). A clock suits a move deadline. |
| A-20 | On color displays the **whole background is colored by urgency**, instead of coloring the time bar. With plenty of time it is the theme's dark-square color; it switches to yellow and then red at the A-9 thresholds. A **3 px time bar** under the status text (the time ring on round displays) still shows the fraction left. Text is white on dark backgrounds and black on yellow; the bar color follows A-22. B&W displays keep the §8.5 design. | SB-4 | A solid colored background fits the Pebble design language and reads at a glance; the time bar keeps the exact fraction visible. |
| A-21 | **Message screens are colored by severity.** Expected states (Loading, Setup Required, No Active Games) use the theme's neutral background. Warnings use yellow and errors use red (§8.9). | UI-3 | Color tells the user at a glance whether anything is wrong. |
| A-22 | The **time bar and time ring color is a theme role of its own** for each urgency level, separate from the status text color. It defaults to the text color. | MS-4, SB-4 | Lets a theme use an accent bar (for example gold on green) without changing text legibility. |
| A-23 | A **debug build variant** is provided, following PushTo Tool. It has debug symbols, full logging and its own UUID, so it installs alongside the release build. It is never published (§15.4). | — | Allows triage on a watch that also has the release app installed. |
| A-24 | **Basic Chess960 support** is included for both sources, under the same inclusion rules as standard chess. Board, turn, clocks, ratings, recent moves, glance and reminders are fully supported. Last-move and check indicators are **best effort**: full when the API data or a validated SAN replay provides them, destination square only when it does not, and omitted only when neither can determine them (§7.1, §7.2). Other variants remain deferred. | MS-6, MS-7, MS-8 | Chess960 castling is not modeled by the bounded SAN parser. Validating other replays against the supplied position keeps indicators where reliable without adding a chess-library runtime dependency. |
| A-25 | **Turn indicator.** Urgency colors (A-20) apply only on the user's turn; the opponent's turn uses the theme's neutral colors. Status text is bold on the user's turn and regular on the opponent's turn, and the time bar or ring runs from the opposite side (§8.7). | SB-1, SB-4 | Tells at a glance whose move it is on every display, including B&W displays, where colors are unavailable. |
| A-26 | **Up-button quick launch starts at the last game.** When the app is quick-launched with Up (short or long press), the last game is selected so Up scrolls naturally toward the top. Normal launches and Select or Down shortcuts start at the first game. `launch_button()` is only available on emery, flint and gabbro, so other platforms always start at the first game. | UI-1 | Matches the direction of the button that opened the app. |

---

## 5. Architecture

### 5.1 System context

```mermaid
flowchart LR
  subgraph Net["Internet"]
    CC["api.chess.com<br/>PubAPI"]
    LI["lichess.org<br/>public API"]
  end
  subgraph Phone["Phone: Pebble mobile app"]
    CFG["Clay settings page"]
    PKJS["PKJS bundle<br/>scheduler, sources, aggregate,<br/>protocol, timeline, Clay"]
    LS[("localStorage<br/>settings and game cache")]
  end
  subgraph Watch["Pebble watch"]
    APP["Chess Viewer watchapp, C"]
    PS[("persist<br/>theme, status mode")]
    GL["App Glance"]
    TL["Timeline"]
  end
  CC ---|HTTPS GET| PKJS
  LI ---|HTTPS GET| PKJS
  CFG -->|webviewclosed| PKJS
  PKJS --- LS
  PKJS ---|AppMessage over Bluetooth| APP
  PKJS -->|insertTimelinePin| TL
  APP --- PS
  APP -->|app_glance_reload| GL
```

**Division of responsibility.**
- The phone performs all networking, parsing, chess logic, sorting and timeline work.
- The watch receives compact, render-ready game records: a packed board, highlight squares,
  deadline, labels. It performs no chess computation.
- This keeps the watch footprint uniform across all seven platforms (HW-3).

### 5.2 Watch module architecture

```mermaid
flowchart TB
  main["main.c<br/>init and deinit"]
  subgraph UI["ui"]
    mw["main_window.c<br/>single custom layer, buttons, animation"]
    th["theme.c<br/>color roles and urgency"]
  end
  subgraph Core["core"]
    gm["game_model<br/>slots, order, selection"]
    comm["comm<br/>AppMessage decode and encode"]
    st["settings<br/>persist"]
    tf["time_format<br/>resolution, urgency"]
    l10n["l10n<br/>string table"]
    gls["glance<br/>app_glance_reload"]
  end
  main --> mw
  main --> comm
  main --> st
  main --> gls
  comm --> gm
  comm --> st
  comm --> mw
  mw --> gm
  mw --> st
  mw --> th
  mw --> tf
  mw --> l10n
  gls --> gm
```

### 5.3 PKJS module architecture

```mermaid
flowchart TB
  idx["index.js<br/>events, scheduler"]
  cfg["config.js and Clay<br/>settings page, About"]
  st["store.js<br/>localStorage settings and cache"]
  cc["sources/chesscom.js"]
  li["sources/lichess.js"]
  net["net.js<br/>serial XHR queue, ETag, backoff"]
  agg["aggregate.js<br/>normalize, filter, sort, cap"]
  pos["position.js<br/>FEN to packed board, PGN replay"]
  proto["protocol.js<br/>diff, encode, send queue"]
  tl["timeline.js<br/>next expiring game, pin"]
  idx --> cfg
  idx --> st
  idx --> cc
  idx --> li
  idx --> agg
  idx --> proto
  cc --> net
  li --> net
  cc --> pos
  li --> pos
  agg --> proto
  agg --> tl
  proto --> st
  tl --> st
```

### 5.4 Source tree

```
src/c/main.c                       Watch app entry point
src/c/core/                        Game model, AppMessage, settings, time and logging
src/c/ui/{main_window,theme}.c     Board, status, message and theme rendering
src/c/ui/glance.c                  App Glance integration
src/pkjs/index.js                  Phone component entry point
src/pkjs/sources/{chesscom,lichess}.js
src/pkjs/                          Configuration, storage, network, replay, protocol, timeline
src/pkjs/{debug-entry,fixture-entry,fixtures}.js
src/plugin/                        Pebble plugin (§9.3)
resources/images/                  Piece sheets and app icon
resources/source/                  Source artwork
test/host/                         Native C test harness
test/pkjs/                         Node.js unit tests with synthetic API-like data
.github/workflows/                 Build and release workflows
```

The platform differences (layout, color, round, glance, capacity) are compile-time
branches on `PBL_PLATFORM_*`, `PBL_COLOR` and `PBL_IF_ROUND_ELSE`, mostly in
`src/c/ui/main_window.c` and `theme.c`, so limitations on older hardware cannot affect
emery or gabbro (HW-3).

### 5.5 Coding conventions

- Follow the Pebble SDK C style: `prv_` prefix for static functions, `snake_case` names, and
  one module per header with a documented public interface.
- No dynamic allocation after the slot array has been allocated at startup.
- Comments explain intent and non-obvious platform behavior. Trivial code is not commented
  (STY-1).
- PKJS uses CommonJS modules (`require`/`module.exports`) and ES2015 syntax only (§3.3).

---

## 6. Signaling and Sequence Charts

### 6.1 Launch

```mermaid
sequenceDiagram
  autonumber
  participant W as Watch app
  participant P as PKJS
  participant S as localStorage
  participant A as chess.com and lichess
  W->>W: settings_load: theme, status mode, mode mask
  W->>W: allocate slots, show Loading screen
  W->>W: app_message_open
  P-->>P: ready event
  W->>P: HELLO with protocol version and capacity
  P->>S: read settings and cached games
  alt no username configured
    P->>W: STATUS SETUP_REQUIRED
  else cache present
    P->>W: SETTINGS, GAME_UPSERT for each game, ORDER
    W->>W: render first game, or last game after an Up quick launch (A-26)
  end
  P->>A: refresh cycle, see 6.2
```

The watch sends HELLO from `init()`. If PKJS was not yet ready, it retries once after the
first inbound message or after 2 s, whichever comes first. The phone sends nothing before
HELLO, because it needs the capacity value.

### 6.2 Refresh cycle and polling loop

```mermaid
sequenceDiagram
  autonumber
  participant P as PKJS scheduler
  participant N as Serial net queue
  participant C as api.chess.com
  participant L as lichess.org
  participant W as Watch
  loop every poll interval, at least 60 s, see 7.4
    P->>N: chess.com active games
    N->>C: GET /pub/player/USER/games with If-None-Match
    C-->>N: 200 JSON or 304 Not Modified
    opt first cycle of session, or a game left the active list
      N->>C: GET /pub/player/USER/games/YYYY/MM
    end
    opt ratings older than 30 min
      N->>C: GET /pub/player/USER/stats
    end
    P->>N: lichess games
    N->>L: GET /api/games/user/USER with ongoing=true
    L-->>N: NDJSON
    opt first cycle of session, or a game left the ongoing list
      N->>L: GET /api/games/user/USER with finished=true and max=10
    end
    P->>P: normalize, filter, sort, cap to capacity
    P->>P: diff against last sent state
    alt changes present
      P->>W: GAME_UPSERT, GAME_REMOVE and ORDER as needed
    end
    P->>P: sync timeline pin if the next expiring game changed
    P->>P: store cache in localStorage
  end
```

Full query parameters are listed in §7.1 and §7.2. Each source runs independently. A failure
in one source keeps that source's previously cached games and reports a non-fatal
`STATUS SOURCE_ERROR` for that source, shown briefly (§8.9).

### 6.3 Data update while viewing (MS-10)

```mermaid
sequenceDiagram
  participant P as PKJS
  participant M as game_model
  participant U as main_window
  P->>M: GAME_UPSERT for one game
  M->>U: slot_changed with slot index
  P->>M: ORDER with ids and total
  M->>M: rebuild order and find the selected id
  alt selected id still present
    M->>U: redraw in place without animation
  else selected game removed
    M->>U: select nearest index with slide animation
  end
```

### 6.4 Navigation and forced refresh

```mermaid
sequenceDiagram
  actor User
  participant U as main_window
  participant M as game_model
  participant P as PKJS
  User->>U: Down
  alt next game exists
    U->>M: select next index
    U->>U: slide-up animation, about 200 ms
  else last game
    U->>U: bounce animation, plus truncation notice if truncated
  end
  User->>U: Select, short press
  U->>U: next enabled status mode, or details view on chalk
  User->>U: Select, long press of 700 ms
  U->>P: REFRESH_REQUEST
  U->>U: show Refreshing in the status bar
  P->>P: cancel the poll timer and run a cycle now, at most once per 10 s
  P->>U: STATUS with the result
```

A short vibration is given only if the forced refresh fails.

### 6.5 Configuration change

```mermaid
sequenceDiagram
  actor User
  participant C as Clay page
  participant P as PKJS
  participant W as Watch
  User->>P: open settings, showConfiguration event
  P->>C: Pebble.openURL with the Clay URL
  User->>C: Save
  C-->>P: webviewclosed with settings
  P->>P: store settings in localStorage
  P->>W: SETTINGS with theme and mode mask
  W->>W: persist if changed, then redraw
  alt usernames changed
    P->>P: drop cache and run a full refresh
    P->>W: GAME_REMOVE for old games, then ORDER
  end
  P->>P: sync timeline pin and reminders
```

### 6.6 Exit

```mermaid
sequenceDiagram
  actor User
  participant W as Watch app
  participant G as App Glance
  participant P as PKJS
  User->>W: Back on the main screen
  W->>W: persist status mode if changed
  W->>G: app_glance_reload with up to 8 user-turn slices
  W->>W: free resources and exit
  P-->>P: JS context ends and the runtime aborts pending XHR
```

The pin is already synchronized during the session (A-8), so PKJS has nothing to do at exit.
No XHR outlives the session (API-8). PKJS also aborts in-flight requests that a
`REFRESH_REQUEST` supersedes.

### 6.7 Screen state machine

```mermaid
stateDiagram-v2
  state "Message screen" as Message
  [*] --> Loading
  Loading --> SetupRequired: STATUS SETUP_REQUIRED
  Loading --> Board: ORDER with games
  Loading --> NoGames: ORDER with no games
  Loading --> Message: warning or error, no data
  SetupRequired --> Board: ORDER with games
  SetupRequired --> NoGames: ORDER with no games
  Message --> Board: ORDER with games
  Message --> NoGames: ORDER with no games
  NoGames --> Board: ORDER with games
  Board --> NoGames: ORDER with no games
  Board --> Details: Select on chalk
  Details --> Board: Back
  Board --> [*]: Back
```

"Message screen" covers the warning and error screens of §8.9. Back exits the app from every
screen except Details.

---

## 7. Chess Data Sources

### 7.1 chess.com Published-Data API

| Purpose | Endpoint | Fields used |
|---|---|---|
| Active Daily games | `GET https://api.chess.com/pub/player/{u}/games` | `url`, `fen`, `pgn`, `turn`, `move_by`, `time_control`, `last_activity`, `white`, `black`, `rules` |
| Recently ended | `GET …/pub/player/{u}/games/{YYYY}/{MM}` (also the previous month within 24 h of a month boundary) | `end_time`, `white.result`, `black.result`, `fen`, `pgn`, `time_class`, `rules` |
| Ratings | `GET …/pub/player/{u}/stats` | `chess_daily.last.rating` or `chess960_daily.last.rating`, matching the game's rules and time class (opponent: same call for the opponent, cached in memory for 24 h). Used only when the game record has no ratings: active games list players as profile URLs without ratings, while archive records include them. |

**Normalization.**
- **Game id:** the trailing number of `url`.
- **User color:** compare the `white`/`black` profile URL with the username, case-insensitively.
- **Deadline:** `move_by` (Unix seconds). A value of 0 means vacation, i.e. no clock (A-16).
- **Move period:** the seconds after the `/` in `time_control` (e.g. `1/259200` → 3 days).
- **Last move and recent moves (standard chess):** parse the PGN mainline with the bounded
  first-party SAN replayer in `position.js`. It resolves the last move's from/to squares and
  formatted SAN history, and checks that the replayed piece placement matches the supplied FEN.
- **Replay failure:** if the PGN of one game cannot be replayed at runtime, that game is still
  shown from its `fen`, with only the destination square of the final SAN token highlighted.
  The failure is logged; other games are unaffected.
- **Check:** the final SAN suffix (`+` / `#`), for standard chess and Chess960.
- **Variants:** `rules == "chess"` and `rules == "chess960"` are accepted. Other variants are
  skipped and counted in a log line (R-9).
- **Chess960 (A-24):** the board is always taken from the supplied `fen`. The SAN replayer does
  not model Chess960 castling, so its result is used only when it can be checked:
  1. Replay the PGN from its `SetUp`/`FEN` headers. If the replay succeeds and its final piece
     placement equals the supplied `fen`, use the last move's from/to and the SAN list as for
     standard chess.
  2. Otherwise (typically after a Chess960 castle), take the SAN list from the PGN mainline
     text without replay, skipping headers, comments, variations, annotations and the result
     token. Highlight only the destination square of the final SAN token. For `O-O` / `O-O-O`,
     that is the king's destination (g- or c-file on its back rank).
  3. If the mainline text cannot be extracted, send no highlight and show "Moves unavailable"
     in the recent-moves mode. The board and other data remain usable.

  Fallbacks are logged once per game, not on every poll.

**Etiquette.**
- Requests are strictly serial; parallel requests receive HTTP 429.
- Conditional requests use `If-None-Match` with the stored `ETag`. `If-Modified-Since` is not
  used, because `Last-Modified` always equals the response time and never produces a 304.
- A descriptive `User-Agent` names the application and its repository URL, where the runtime
  permits setting it (O-3).

**Freshness (measured, R-1).** The PubAPI documentation says data refreshes "at most once
every 12/24 hours". Measurements on 2026-12-01 show that this does not apply to the endpoints
above:
- Every endpoint used returned `Cache-Control: public, max-age=5` from the Cloudflare edge.
- The weak `ETag` stayed stable while nothing changed, and `If-None-Match` returned HTTP 304.
- A Daily move made on the website appeared in `/games` 8 s later, at the first test poll
  after the move. `fen`, `pgn`, `turn`, `last_activity` and `move_by` all changed together.

### 7.2 lichess.org public API (anonymous)

| Purpose | Endpoint | Fields used |
|---|---|---|
| Ongoing games | `GET https://lichess.org/api/games/user/{u}?ongoing=true&finished=false&lastFen=true&moves=true&clocks=true&opening=false` with `Accept: application/x-ndjson` | `id`, `variant`, `speed`, `players`, `lastFen`, `lastMove`, `moves`, `lastMoveAt`, `daysPerTurn`, `clock`, `clocks`, `status` |
| Recently ended | Same with `finished=true&ongoing=false&max=10` | `status`, `winner`, `lastMoveAt` (end time) |

**Normalization.**
- **Correspondence deadline:** `lastMoveAt + daysPerTurn × 86 400 000` ms. This is exact,
  because each move resets the correspondence clock. No `daysPerTurn` means unlimited (A-16).
- **Live games:** the remaining time of the side to move is its last entry in `clocks`
  (centiseconds) minus the time elapsed since `lastMoveAt`. The watch extrapolates from the
  deadline it receives. Server-side delay applies (A-5).
- **Last move:** `lastMove` (UCI) gives from/to directly, except for Chess960 castling (below).
  Recent moves are the tail of `moves` (SAN); no replay is needed.
- **Check:** the final SAN suffix. **Side to move:** the `lastFen` active color.
- **Ratings:** `players.{white,black}.rating`, included in each record.
- **Variants:** `standard`, `fromPosition` (standard rules from a custom position) and
  `chess960` are accepted. Other variants are skipped and counted in a log line (R-9).
- **Chess960 (A-24):** handled as standard chess, except that lichess encodes a Chess960 castle
  as king-to-rook (e.g. `e1h1`). When the final SAN is `O-O` / `O-O-O`, the highlight uses the
  `lastMove` origin as from and the king's destination (g- or c-file on its back rank) as to.

**Etiquette.** One request at a time. HTTP 429 triggers a full 60 s pause before any further
lichess request, as the lichess API documentation directs.

### 7.3 Aggregation, filtering and ordering (MS-8, MS-9)

Normalized record (phone side):

```js
{ key: "lichess:abcd1234", source, id, variant /* "standard" | "chess960" */,
  userWhite, userToMove, ended, live, check,
  fen, lastFrom, lastTo, sanTail: ["7.Bb3","d6","8.c3","O-O"],
  deadline /* ms or null */, period /* s or null */, whiteClock, blackClock,
  opponent, userRating, oppRating, result /* "1-0" | "0-1" | "½-½" */, endTime, tcLabel }
```

Inclusion:
- all ongoing games of a supported variant (standard chess, lichess `fromPosition`, Chess960);
- all games ended within the last 24 h;
- the single most recently ended game, even if it is older than 24 h.

The variant filter applies before ended games are selected, sorted and counted in `total`.
Chess960 follows the same clock, polling, glance and reminder policies as standard chess, and
is marked in `FLAGS` (§10.2).

Ordering:
1. User's turn, ascending by deadline. No-clock games go after games with clocks.
2. Opponent's turn, ascending by deadline (same rule).
3. Ended games, descending by end time.

Ties are broken by key for determinism. The list is truncated to the watch capacity, and
`total` carries the untruncated count (A-13).

### 7.4 Polling policy (API-4 … API-7, SB-7)

| Condition | Interval |
|---|---|
| Launch, configuration change, forced refresh | Immediate (forced refresh debounced to ≥ 10 s) |
| Any live game, or any opponent-to-move correspondence game | 60 s (requirement floor) |
| Only user-to-move or ended games (no change expected except the user's own moves elsewhere) | 5 min |
| After HTTP 429 (lichess) | That source pauses 60 s, then resumes the normal interval |
| After network error | Exponential backoff 60 s → 120 s → 240 s (cap 5 min) per source |

Expected traffic is about three requests per minute (one chess.com, one or two lichess), mostly
answered with HTTP 304 by chess.com. This is far below the published limits. Polling more often
than every 5 s would gain nothing in any case, because chess.com responses are cached at the
edge for 5 s (§7.1).

---

## 8. User Interface

### 8.1 Principles

- The board dominates. The status bar is a single line.
- One game per page. Up and Down move between games. Select cycles information.
- Every value fits without scrolling. Text is truncated with an ellipsis rather than wrapped.

### 8.2 Layout geometry

| Platform class | Square | Sprite | Board origin (x, y) | Board size | Status bar | Font | Notes |
|---|---|---|---|---|---|---|---|
| Rect 144×168 (aplite, basalt, diorite, flint) | 17 | 16 | 4, 28 | 136×136 (+2 px frame) | y 0–23, full width | `GOTHIC_18_BOLD` | Background shows as a 2 px margin around the frame |
| emery 200×228 | 24 | 20 | 4, 34 | 192×192 (+2 px frame) | y 0–31 | `GOTHIC_24_BOLD` | Background shows as a 2 px margin at the sides |
| gabbro 260×260 | 22 (A-12) | 20 | 42, 50 | 176×176 (+2 px frame) | text only, chord y 22–46, x 62–198 | `GOTHIC_18_BOLD` | 4 px time ring at the bezel (A-18), covered by the board corners |
| chalk 180×180 | 16 | 16 | 26, 26 | 128×128 (+2 px frame) | none; compact time label in the top chord | `GOTHIC_14_BOLD` | 4 px time ring (A-18); details screen on Select |

Every board has a 2 px black frame (MS-3). It sets the board apart from the status area, whose
text is as heavy as the pieces, and keeps it distinct when the background has the same color as
the dark squares (A-20).

**Gabbro.**
- The board sits 2 px below center to make room for the status text. Its bottom corners are
  130.2 px from the center, so they reach the bezel and cover the time ring there. The rest of
  the ring stays visible on all four sides.
- At the top of the text chord (y = 22) the usable width is about 136 px. A long name is
  paired with the short time form (§8.7), e.g. `MagnusFa… 14h`.

**Chalk.**
- The 128 px board's corners (90.5 px from center) reach the bezel and cover the time ring in
  the same way.
- The 16 px squares leave no room for a status bar, so the information moves to the details
  screen (UI-2), which is used on chalk only.

### 8.3 Board rendering

- **Board encoding.** The board arrives as 32 bytes: 64 nibbles, a8 → h1 in FEN order.
  - `0` = empty; `1–6` = white P N B R Q K; `9–14` = black P N B R Q K.
  - The FEN is reduced to this form on the phone (`position.js`).
- **Orientation (MS-11).** If the user plays black, the board is rotated 180°.
- **Chess960 (A-24).** The board is packed directly from the FEN piece-placement field; the
  castling field is not interpreted. No extra sprites or board logic are needed. Highlights
  are drawn from `LAST_SQ` and `FLAGS` as for standard chess.
- **Highlights.** A `LAST_SQ` value of 255 is not drawn, so a destination-only highlight has
  from = 255 and no highlight has both set to 255.
- **Draw order.**
  1. light and dark squares
  2. last-move from/to highlight
  3. check highlight on the side-to-move's king
  4. piece sprites, centered within each square (top left on 17 px squares)
  5. board frame, outside the squares

  On B&W, the last-move corner brackets are drawn after the pieces instead, because the
  piece halos reach the edge of the square.
- **Checked side.** FEN side-to-move is carried independently of the actionable user-turn
  flag, which is false for ended games. Checkmate therefore still highlights the losing king.
- **Drawing method.** The custom layer update procedure draws the board from the model along
  with the status and message views. There are no per-square layers.
- **Sprites.** Two sheets (§8.10), each 12 sprites in a row: white K Q R B N P, then black.
  - Each sprite is drawn with `gbitmap_create_as_sub_bitmap()`, created once per piece.
  - Color rendering uses alpha-transparent sheets with `GCompOpSet`.
  - B&W rendering first draws a silhouette mask with `GCompOpOr`, then the monochrome piece
    with `GCompOpAnd`. A one-pixel white halo preserves contrast on dithered squares without
    replacing the rectangular sprite background. Mask sprites are 17 px, the size of a B&W
    square, with the piece in the top left, so the halo does not reach into other squares.

### 8.4 Color themes (MS-4)

| Theme | Light square | Dark square | Last move | Check | White pieces | Black pieces |
|---|---|---|---|---|---|---|
| Tournament (default) | `GColorPastelYellow` | `GColorMayGreen` | `GColorPictonBlue` | `GColorRed` | White | Black |
| Wood | `GColorPastelYellow` | `GColorWindsorTan` | `GColorPictonBlue` | `GColorRed` | White | Black |
| Black & white | `GColorWhite` | `GColorLightGray` | `GColorCeleste` | `GColorRed` | White | Black |
| XBoard | `GColorIcterine` | `GColorKellyGreen` | `GColorVividCerulean` | `GColorRed` | `GColorPastelYellow` | Black |

Each theme also defines the colors around the board. The values below are starting points.
They are expected to be tuned on hardware, and tuning is a one-line change per theme.

| Theme | Neutral background / text | Warning background / text | Error background / text |
|---|---|---|---|
| Tournament (default) | `GColorDarkGreen` / White | `GColorYellow` / Black | `GColorRed` / White |
| Wood | `GColorBulgarianRose` / White | `GColorYellow` / Black | `GColorRed` / White |
| Black & white | `GColorDarkGray` / White | `GColorYellow` / Black | `GColorRed` / White |
| XBoard | `GColorDarkGreen` / White | `GColorYellow` / Black | `GColorRed` / White |

The "plenty of time" urgency background is the theme's dark-square color (§8.7). The neutral
color is darker, so ended and no-clock games read as inactive.

**Theme structure.** All UI code reads colors through named roles, never through `GColor`
literals:

```c
// ui/theme.h
typedef struct { GColor bg, fg; } ColorPair;        // fg is used for text
typedef struct { GColor bg, fg, bar; } UrgencyColors; // bar is used for the bar and ring (A-22)
typedef struct {
  GColor        square_light, square_dark, last_move, check;
  GColor        piece_white_fill, piece_black_fill, board_outline;
  UrgencyColors urgency_ok;      // bg defaults to square_dark
  UrgencyColors urgency_warn;    // yellow
  UrgencyColors urgency_alert;   // red
  ColorPair     neutral;         // ended / no clock, info message screens
  ColorPair     warning, error;  // message screens and notices
  ColorPair     clock_user, clock_opponent;   // clocks and ratings halves
} Theme;
const Theme *theme_get(void);
```

On B&W platforms every role resolves to black or white (`PBL_IF_COLOR_ELSE`), so the shared
layout code needs no special cases beyond the §8.5 patterns.

Piece sheets are 2-bit palettized: transparent, outline, fill. Because the resource compiler
re-orders palettes, the theme module finds the outline and fill indices by color once after
loading, then sets the theme's fill color with `gbitmap_set_palette()`. The theme table is
data only, so adding a theme is one table row (§18).

### 8.5 Black-and-white rendering (MS-5 … MS-7)

| Element | Treatment |
|---|---|
| Light square | White |
| Dark square | 50 % checkerboard dither |
| Last move | Black corner brackets on the from and to squares; the square fill is unchanged |
| Check | 50 % checkerboard dither over the king square, with a black frame |
| White piece | White fill, black outline |
| Time bar | 3 px solid black bar below the status text, shrinking from the right on the user's turn and from the left on the opponent's turn (A-25; no urgency colors) |

Dither is drawn directly as pixels in the custom layer; it is not backed by a pattern bitmap.

### 8.6 Status bar modes (SB-1, SB-5, SB-6)

| # | Mode | Content | Background |
|---|---|---|---|
| 1 | Opponent + time (default, always enabled) | Opponent name left (truncated with "…"), time right | Urgency background with time bar (§8.7) |
| 2 | Recent moves | Tail of the SAN list, grouped under one number per turn, e.g. `7. Bb3 d6 8. c3 O-O`. If the first visible move is Black's, use `7. ... d6 8. c3 O-O`. Right-aligned. Remove oldest moves to fit both the message limit and the rendered width; always retain the latest move, without a trailing ellipsis. | Urgency background with time bar |
| 3 | Clocks | Left: user's clock. Right: opponent's clock (A-14). Each half uses the full time form when it fits, otherwise the short form (§8.7); derive the running clock from its deadline on each redraw. The waiting correspondence side shows the full move allowance; the waiting live side shows its last reported clock. Ended and no-clock games show `--`. | Left half white with black text; right half black with white text |
| 4 | Ratings | User rating left, opponent rating right; a missing rating shows `N/A`, and the mode is skipped when neither rating is known | As clocks |
| 5 | Game source (A-15) | `Chess.com · Daily 3d` / `Lichess · Correspondence 3d` | Urgency background, no time bar |

- Select advances to the next enabled mode, wrapping around.
- Ended games replace the time with the result (`1-0`, `0-1`, `½-½`) on the theme's neutral
  background (A-16), with no time bar or ring.
- For Chess960 the game-source text adds `Chess960` before the time control. Recent moves
  always show the source SAN, even when the board highlight is reduced or absent (A-24).
- On chalk, a details view in the same custom layer shows opponent, ratings, time, moves and
  source.

### 8.7 Time formatting and urgency colors (SB-2 … SB-4, SB-7, A-9, A-20)

| Remaining (r) | Full form (preferred) | Short form (fallback) |
|---|---|---|
| r ≥ 1 d | `N Days` (`1 Day`) | `Nd` |
| 1 h ≤ r < 1 d | `hh:mm` | `Nh` |
| r < 1 h | `mm:ss` | `Nm`; under 1 min: `Ns` |
| r ≤ 0 | `Expired` | `0s` |
| No clock (A-16) | `No clock` | `—` |

- Values are floored, so "2 Days" means at least two full days remain.
- Every time display on the watch (status bar, clock halves, round details) uses the full form
  when it fits the available width (`graphics_text_layout_get_content_size()`) and otherwise the
  short form. `mm:ss` and `hh:mm` share a shape; the per-second redraw identifies `mm:ss`.

**Redraw cadence.** `tick_timer_service` subscribes with `MINUTE_UNIT`. It switches to
`SECOND_UNIT` only while a seconds value is visible: the selected game's time is under 1 hour,
or a clock mode shows under 1 hour.

**Urgency background (A-20).** `fraction = r / period`, clamped to [0, 1]. On color displays
the whole window background (status area, board frame and, on round displays, the area
around the board) is filled with:

| Background | Text | Condition |
|---|---|---|
| Red (`GColorRed`) | White | fraction ≤ 0.10, or (r ≤ 1 h and period > 1 h) |
| Yellow (`GColorYellow`) | Black | fraction ≤ 0.25, or (r ≤ 1 d and period > 1 d) |
| Theme dark-square color (§8.4) | White | Otherwise |
| Theme neutral (§8.4) | Theme neutral text | Opponent's turn (A-25), ended game or no clock (A-16) |

Status text is bold on the user's turn and regular otherwise (A-25).

**Time bar (rectangular color displays).** A 3 px bar in the urgency `bar` color (A-22) is
drawn under the status text, from the left on the user's turn and from the right on the
opponent's turn (A-25), with a length equal to `fraction` of the status width. Nothing is drawn for the elapsed part.

**Time ring (round displays, A-18).** The same fraction is drawn as a 4 px arc in the urgency
`bar` color with `graphics_fill_radial()` (`GOvalScaleModeFitCircle`) from 12 o'clock,
clockwise on the user's turn and counter-clockwise on the opponent's turn (A-25). There is no ring track.

**Clocks and ratings modes** draw their white and black halves (SB-1) over the urgency
background, with no time bar.

A color change redraws the whole window, which happens at most twice per game per move
period.

### 8.8 Navigation, buttons and animation (NAV-1, UI-4)

| Button | Main screen | Details (chalk) | Message screens |
|---|---|---|---|
| Up | Previous game (slide down) | — | — |
| Down | Next game (slide up) | — | — |
| Select (short) | Next status mode (chalk: open details) | — | — |
| Select (long, 700 ms) | Forced refresh | Forced refresh | Forced refresh |
| Back | Exit app | Return to main | Exit app |

**Transitions.**
- Game transitions use two synchronized 200 ms frame animations. A temporary layer redraws
  a copy of the outgoing game and status while the newly selected game slides in from the
  opposite edge. Both layers share the piece sprites; no framebuffer copy is allocated.
  The temporary layer is released on completion or cancellation. Aplite switches immediately
  to conserve RAM, as do other platforms if transition allocation fails.
- Clay's Display section offers an Animations toggle on non-Aplite devices, enabled
  by default and persisted on the watch. Turning it off disables slides and bounces
  and cancels any current transition. Aplite does not animate navigation.
- At either end of the list, a 6 px, 150 ms bounce (out and back) signals the end of content.
- If games were truncated (A-13), reaching the end also shows the notice
  "{N} more games not shown" for 2 s.

### 8.9 Message screens (UI-3)

| Screen | Trigger | Severity | Title | Body |
|---|---|---|---|---|
| Loading | Startup, before game data arrives | Info | Loading | Fetching games… |
| Setup Required | No username configured | Info | Setup Required | Open settings in the Pebble app. |
| No Games | The watch has no games to display | Info | No Games | Shown in the status area, not as a full-screen message. |
| Phone Disconnected | `connection_service` reports no phone and no games are available | Warning | Phone Disconnected | Reconnect the phone to update games. |
| Source Error | A configured source fails and no games are available | Error | Connection Error | Retrying… |
| Source Error with cached games | A configured source fails while games remain available | Notice | Source unavailable | Brief notice; the cached game remains visible. |
| Permission Required | Reserved status code; PKJS cannot currently identify permission denial | Warning | Permission Required | Not currently emitted by the phone component (§10.5). |

**Severity colors (A-21).** The whole message window is filled with the theme role for its
severity (§8.4):
- Info uses `neutral`.
- Warning uses `warning` (yellow). Warnings are conditions the user can fix, or that usually
  clear on their own.
- Error uses `error` (red). Errors mean the games cannot be fetched.

On B&W displays all message screens are white with black text.

If data is present, source errors do not replace the board. A 2 s notice is shown over the
current urgency background, and the cached game stays visible.

### 8.10 Artwork (ART-1 … ART-4)

- **Pieces.** Original pixel art (A-11) in black, white and transparent, following Pebble's
  [iconography style guide](https://github.com/pebble-dev/iconography/blob/master/STYLE-GUIDE.md):
  closed, filled shapes with few details.
  - The sources are text pixel maps, `resources/source/pieces-16.txt` and `pieces-20.txt`.
    `tools/render-pieces.py` regenerates the sheets using Pillow. Normal builds use the
    checked-in PNGs.
  - White pieces have a 2 px outline at 20 px and a 1 px outline at 16 px, where 2 px would
    fill the shapes in. The 20 px white king has only 1 px above its cross, which leaves room
    for a cross in the black king's proportions. All pieces except pawns share a base line at the same height, and
    rooks also have a 1 px line under the crown.
  - Black rooks and knights use the outlines of the white ones. The other black pieces are
    slightly slimmer at 20 px so that their notches stay open.
  - Color sheets are `pieces_16.png` (192×16, 2-bit) and `pieces_20.png` (240×20, 2-bit).
    The 20 px sheet is included only for emery and gabbro.
  - The 16 px black king's cross is 1 px shorter than the sprite allows, so it does not touch a
    piece or the frame above it on 16 and 17 px squares.
  - B&W platforms use `pieces_16_mono.png` (192×16) and `pieces_16_mask.png` (204×17), 1-bit each.
- **App icon.** The 20 px white knight from `pieces-20.txt`, on a transparent 25×25 menu icon.
  Store icons are the Cburnett knight, as 80×80 and 144×144 PNGs on tournament green
  (`#55aa55`, matching `GColorMayGreen`).
- **Timeline icon.** The published knight icon `app://images/CHESS_KNIGHT`, not yet used by pins (A-19), maps
  the 25×25 app icon and 50×50 and 80×80 timeline PNGs to the three timeline sizes.
  The two larger sizes have room for more detail: they are the Cburnett white knight on the
  board pieces' base, with 3 px and 4 px outlines (the menu icon's is 2 px).
- `tools/render-icons.py` regenerates the icon PNGs using Inkscape and Pillow. Normal builds
  use the checked-in PNGs.
- **Fonts.** System Gothic fonts only.

### 8.11 Mock-ups

The mock-ups were rendered at 2× scale on the SDK 4.44 emulator by a non-functional prototype
with static data. The prototype is not part of the repository. The mock-ups define layout and
color roles, not final values:
- **Colors.** Theme colors, especially neutral, warning and error, are starting points to be
  tuned on hardware (O-10).
- **Text.** Message wording is illustrative; §8.9 defines the strings. Vertical alignment,
  spacing, truncation and ellipsis placement are settled during implementation.

**Emery (primary).** Urgency backgrounds, all status modes, themes, message screens, and the
details layout (shown for comparison only):

![Emery mock-ups](docs/design/mockups/emery.png)

**Gabbro (primary).** Full-size board, urgency background and time ring:

![Gabbro mock-ups](docs/design/mockups/gabbro.png)

**Flint (B&W, dithering and corner brackets):**

![Flint mock-ups](docs/design/mockups/flint.png)

**Chalk (compact label and details screen):**

![Chalk mock-ups](docs/design/mockups/chalk.png)

**Basalt, diorite and aplite:**

![Basalt mock-ups](docs/design/mockups/basalt.png)
![Diorite mock-ups](docs/design/mockups/diorite.png)
![Aplite mock-ups](docs/design/mockups/aplite.png)

---

## 9. App Glance and Timeline

### 9.1 App Glance (GL-1, A-7)

In `deinit()`, `app_glance_reload()` writes up to eight slices, one for each of the soonest
user-turn deadlines. Each slice is valid until its game's deadline (`expiration_time`), so the
launcher advances to the next game automatically when one expires.
The glance is also refreshed after an ORDER message; the exit refresh captures deadline or
turn changes even when game membership and order have not changed.
- **Subtitle:** `{opponent}: {time_until(deadline)|format(…)}`, rendered by the system
  template engine so the countdown stays live without the app running.
- **After the last slice expires,** or when no user-turn game has a future deadline, no slice
  is shown. `app_glance_reload()` is called with no slices, which clears the glance, and the
  launcher shows the default glance (A-17).

Not compiled on aplite (`PBL_PLATFORM_APLITE`), where the system shows the default glance.

### 9.2 Timeline pin (GL-2 … GL-5, A-8)

| Field | Value |
|---|---|
| `id` | `chessviewer-next` (single pin, replaced on change) |
| `time` | Deadline of the next expiring user-turn game |
| `layout.type` | `genericPin` |
| `layout.title` | `Your move vs {opponent}` |
| `layout.subtitle` | `{source} · {tcLabel}` |
| `layout.body` | `{recent moves}\n{n} games awaiting your move\nUpdated {time of last refresh}` (shown when the pin is selected, GL-5) |
| `layout.tinyIcon` | `system://images/ALARM_CLOCK` for the pin and reminders (A-19) |
| `reminders` | For each enabled offset of 1 d / 1 h / 10 min whose time is still in the future: `genericReminder` with title `Chess move due` |

- After each refresh, `timeline.js` computes the target `(key, deadline, enabled reminders, icon)`.
  It calls `insertTimelinePin` only when the target differs from the last inserted one, which
  is kept in localStorage.
- It calls `deleteTimelinePin` when there is no target or pins are disabled.
- Inserting a pin with the same `id` replaces its reminders, so reminders are removed when the
  next expiring game changes (GL-3).

### 9.3 Pebble plugin (prototype, [#27](https://github.com/ewsandor/Pebble-Chess-Viewer/issues/27))

The `.pbw` also carries a read-only plugin, so other apps and watchfaces can show game status.
It declares category `chess`:

| Item | Instances | Properties |
|---|---|---|
| `summary` | One | `active_games`, `your_turn_games`, `next_deadline` (your turn only) |
| `game` | One per ongoing game: your turn first, then soonest deadline | `name` (opponent), `source`, `your_turn`, `deadline`, `time_left`, `last_move` |

- Both items require the plugin's `ChessGames` permission ("Read your chess games", kind
  `read`). A consumer declares it in `usesPermissions` with this app's UUID.
- `time_left` rounds down: minutes under an hour, hours under 48 h, then days.

- `instanceId` is the game key. Unknown properties are omitted. There are no images, actions or
  pin changes.
- The plugin reuses the source adapters and ordering, fetching ongoing games only, with the
  usernames from the app's settings. It uses `fetch`, skips the app's HTTP cache, and writes
  only its own `chess-viewer-plugin-v1` key.
- The phone cold-starts it for each request (suggested every 300 s). Requests time out after
  8 s each, within the host's 20 s. If a source fails or is rate limited, its last result (up to
  1 h old) is used, or the other source is served alone.
- The SDK copies the plugin script into the `.pbw` without bundling, so `wscript` joins
  `src/plugin/` and the modules it requires into `build/plugin.js`. The fixtures build serves
  the sample games.

---

## 10. Configuration, Messaging and Persistence

### 10.1 Settings page (Clay)

| Section | Control | Key | Default | Sent to watch |
|---|---|---|---|---|
| Accounts | Chess.com username (input) | `CC_USER` | empty | No |
| | Lichess username (input) | `LI_USER` | empty | No |
| Display | Theme (select: Tournament, Wood, Black & White, XBoard; color platforms only) | `THEME` | Tournament | Yes |
| | Status bar screens (checkbox group: Recent moves, Clocks, Ratings, Game source) | `STATUS_MODES[]` | all on | Yes (bitmask) |
| Timeline | Show timeline pin (toggle) | `PIN_ENABLE` | on | No |
| | Reminders (checkbox group: 1 day, 1 hour, 10 minutes) | `REMINDERS[]` | all on | No |
| About | Version and application license | — | — | — |
| Credits | Artwork, libraries and data sources, with headings and bulleted attribution (§14) | — | — | — |
| Save | Submit button | — | — | — |

- Clay is loaded with `enableMultiJS`, using `src/pkjs/config.json`.
- Username fields carry the labels "Chess.com username" and "Lichess username", in
  service terminology (L10N-2).
- Save submits the form and closes the configuration page.
- Reminder controls are hidden while the timeline pin is disabled. Their selections are
  retained when toggling the pin off and on, including after saving and reopening settings.
- Clay stores settings in phone `localStorage`. PKJS forwards only the watch-relevant keys,
  in a SETTINGS message.

### 10.2 AppMessage keys

All keys are declared in `package.json` → `messageKeys`.

| Key | Dir | Type | Description |
|---|---|---|---|
| `MSG` | ↔ | uint8 | Message type (table below) |
| `PROTO` | W→P | uint8 | Protocol version (1) |
| `CAPACITY` | W→P | uint16 | Slots available on this watch |
| `GAME_ID` | P→W | uint32 | FNV-1a hash of `source:id` |
| `BOARD` | P→W | byte[32] | Packed board (§8.3) |
| `LAST_SQ` | P→W | byte[2] | from, to (0–63, 255 = none) |
| `FLAGS` | P→W | uint16 | bit0 user white, bit1 user to move, bit2 ended, bit3 check, bit4 live, bit5 no clock, bit6 Chess960, bit7 FEN side-to-move is white, bits8–9 source |
| `DEADLINE` | P→W | int32 | Unix seconds (0 = none) |
| `PERIOD` | P→W | int32 | Seconds (urgency 100 % reference) |
| `CLOCKS` | P→W | int32[2] | User and opponent remaining seconds at send time (live) or allowance (A-14) |
| `RATINGS` | P→W | int16[2] | User, opponent (0 = unknown) |
| `OPPONENT` | P→W | cstring ≤ 26 B | Opponent display name |
| `MOVES` | P→W | cstring ≤ 40 B | Recent SAN tail, already formatted |
| `RESULT` | P→W | cstring ≤ 8 B | `1-0`, `0-1`, `½-½` |
| `TC_LABEL` | P→W | cstring ≤ 24 B | e.g. `Daily 3d`, `Rapid 10+5` |
| `END_TIME` | P→W | int32 | Unix seconds for ended games |
| `ORDER` | P→W | byte[4·n] | Ordered list of `GAME_ID`s |
| `TOTAL` | P→W | uint16 | Untruncated game count |
| `THEME` | P→W | uint8 | Theme index |
| `STATUS_MODES` | P→W | uint8 | Bitmask of enabled modes 2–5 |
| `STATUS` | P→W | uint8 | 1 setup; 2 source error; 3 reserved permission; 4 refreshing; 5 forced-refresh error |
| `SOURCE` | P→W | uint8 | Source the status refers to |

| `MSG` | Name | Direction | Keys |
|---|---|---|---|
| 1 | HELLO | W→P | `PROTO`, `CAPACITY` |
| 2 | SETTINGS | P→W | `THEME`, `STATUS_MODES` |
| 3 | GAME_UPSERT | P→W | `GAME_ID`, `BOARD`, `LAST_SQ`, `FLAGS`, `DEADLINE`, `PERIOD`, `CLOCKS`, `RATINGS`, `OPPONENT`, `MOVES`, `RESULT`, `TC_LABEL`, `END_TIME` |
| 4 | GAME_REMOVE | P→W | `GAME_ID` |
| 5 | ORDER | P→W | `ORDER`, `TOTAL` |
| 6 | STATUS | P→W | `STATUS`, `SOURCE` |
| 7 | REFRESH_REQUEST | W→P | — |

Every GAME_UPSERT carries `LAST_SQ` and the check bit, even when they are empty, so an
update never leaves a stale highlight on the watch.

### 10.3 Transfer policy (PH-2)

- `protocol.js` keeps the fingerprint (the hash of the encoded record) of every game last sent
  to the watch in this session. Only new or changed records are sent.
- `ORDER` is sent only when membership or order changes.
- Messages are queued and sent one at a time, each waiting for ACK. A NACK is retried after
  250 ms, up to three times.
- A cycle with no changes sends nothing.
- On launch, the cached state is sent in full once. The watch holds no game data across
  launches (A-13).

### 10.4 Persistent storage (watch)

| Key | Size | Content | Written |
|---|---|---|---|
| 1 `PERSIST_VERSION` | 1 B | Schema version | First run / migration |
| 2 `PERSIST_THEME` | 1 B | Theme index | When it changes via SETTINGS |
| 3 `PERSIST_MODES` | 1 B | Enabled status-mode mask | When it changes via SETTINGS |
| 4 `PERSIST_STATUS_MODE` | 1 B | Last selected status mode (SB-5) | In deinit, only if changed |

Persist use is about 16 B including overhead. No game data is ever written to flash (A-13).
Theme and mode mask are persisted so the first frame after launch is correct before the
phone connects.

### 10.5 Manifest v2 and permissions (INF-6)

```json
"pebble": {
  "usesPermissions": [
    { "name": "Internet", "parameters": { "domains": ["api.chess.com"] },
      "reason": "Download your public games and ratings from Chess.com.", "required": true },
    { "name": "Internet", "parameters": { "domains": ["lichess.org"] },
      "reason": "Download your public games and ratings from Lichess.", "required": true },
    { "name": "Timeline",
      "reason": "Remind you when your next move is due.", "required": false }
  ]
}
```

- The manifest declares a separate Internet permission entry and service-specific reason for
  each source, plus optional Timeline permission.
- The PebbleKit JS API does not expose a supported permission-query method. XHR failures do
  not reliably distinguish a denied permission from a network failure, so PKJS cannot skip a
  denied source or send the permission-specific status. The watch retains a handler for that
  reserved status, but it is not currently emitted.
- Timeline pin API failures are logged and retried on a later synchronization; the settings
  page does not currently display a permission-specific note.
- **Clay assets:** they cannot be fetched from undeclared domains, so all are bundled.

---

## 11. Significant APIs

### 11.1 Pebble SDK (watch, C)

| Area | API | Use |
|---|---|---|
| Windows and layers | `window_create`, `window_stack_push`, `layer_create`, `layer_set_update_proc`, `layer_mark_dirty` | Main window and its single custom drawing layer |
| Graphics | `graphics_fill_rect`, `graphics_draw_bitmap_in_rect`, `graphics_context_set_compositing_mode(GCompOpSet)`, `graphics_fill_radial`, `graphics_draw_text`, `graphics_text_layout_get_content_size` | Board, sprites, ring, text fitting |
| Bitmaps | `gbitmap_create_with_resource`, `gbitmap_create_as_sub_bitmap`, `gbitmap_get_palette`, `gbitmap_set_palette` | Sprite sheet, palette themes |
| Fonts | `fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD / 24_BOLD / 14_BOLD)` | Status bar and messages |
| Animation | `property_animation_create_layer_frame`, `animation_sequence_create`, `animation_schedule` | Slide and bounce |
| Input | `window_set_click_config_provider`, `window_single_click_subscribe`, `window_long_click_subscribe` | NAV-1 |
| Time | `tick_timer_service_subscribe(MINUTE_UNIT / SECOND_UNIT)`, `time()` | Countdown cadence |
| Messaging | `app_message_open`, `app_message_register_inbox_received`, `app_message_outbox_begin/send`, `dict_find`, `app_message_inbox_size_maximum` | Protocol |
| Connectivity | `connection_service_subscribe` | Phone Disconnected |
| Haptics | `vibes_short_pulse` | Failed forced refresh |
| Storage | `persist_read_int`, `persist_write_int`, `persist_exists` | §10.4 |
| Glance | `app_glance_reload`, `app_glance_add_slice` | §9.1 |
| Platform | `PBL_IF_ROUND_ELSE`, `PBL_IF_COLOR_ELSE`, `layer_get_unobstructed_bounds` | Layout |
| Memory | `heap_bytes_free`, `malloc` (once) | Capacity |
| Localization | `i18n_get_system_locale` | A-10 |

### 11.2 PebbleKit JS (phone)

| API | Use |
|---|---|
| `Pebble.addEventListener('ready' / 'appmessage' / 'showConfiguration' / 'webviewclosed')` | Lifecycle, protocol, settings |
| `Pebble.sendAppMessage(dict, ack, nack)` | Serialized send queue |
| `XMLHttpRequest` (`open`, `setRequestHeader`, `onload`, `onerror`, `timeout`, `abort`) | API access |
| `localStorage` | Settings, game cache, last pin target |
| `Pebble.insertTimelinePin`, `Pebble.deleteTimelinePin` | §9.2 |
| `Pebble.getActiveWatchInfo` | Platform for settings (theme hidden on B&W) |
| Clay: `new Clay(config, customFn, {autoHandleEvents:false})`, `clay.generateUrl`, `clay.getSettings` | Settings |

### 11.3 Internal watch interfaces

```c
// core/game_model.h
typedef struct {
  uint32_t id;               // FNV-1a("source:id")
  uint8_t  board[32];        // 64 nibbles, a8..h1
  uint8_t  last_from, last_to;
  uint16_t flags;            // GAME_FLAG_*
  int32_t  deadline, period, end_time;
  int32_t  clocks[2];
  int16_t  ratings[2];
  char     opponent[26], moves[40], result[8], tc_label[24];
} Game;                      // 164 B (with padding)

bool        game_model_init(void);            // allocates slots from heap
uint16_t    game_model_capacity(void);
void        game_model_upsert(const Game *g);
void        game_model_remove(uint32_t id);
void        game_model_set_order(const uint32_t *ids, uint16_t n, uint16_t total);
uint16_t    game_model_count(void);
uint16_t    game_model_total(void);
const Game *game_model_get(uint16_t index);
uint16_t    game_model_selected(void);
void        game_model_select(uint16_t index);
void        game_model_set_observer(GameModelObserver cb);

// core/time_format.h
typedef enum { TIME_FORMAT_FULL, TIME_FORMAT_SHORT } TimeFormatStyle;
void      time_format_remaining(int32_t seconds, TimeFormatStyle style, char *buf, size_t len);
bool      time_format_shows_seconds(int32_t seconds, TimeFormatStyle style);
Urgency   time_format_urgency(int32_t remaining, int32_t period);     // OK/WARN/ALERT -> Theme.urgency_*
```

---

## 12. Resource Analysis

### 12.1 Watch RAM (code + data + heap)

Release-mode figures from Pebble SDK 4.44 `memory_usage_report`:

| Platform | Reported RAM footprint | Reported free heap |
|---|---:|---:|
| aplite | 11,331 B | 13,245 B |
| basalt | 12,430 B | 53,106 B |
| chalk | 13,115 B | 52,421 B |
| diorite | 13,022 B | 52,514 B |
| emery | 12,654 B | 118,418 B |
| flint | 13,130 B | 52,406 B |
| gabbro | 13,491 B | 117,581 B |

**Capacity rule.** `capacity = min(PLATFORM_CAP, (heap_bytes_free() − RESERVE) / sizeof(Game))`,
evaluated once in `game_model_init()`. The slot array is allocated in a single `calloc`.
- `sizeof(Game)` is 164 B. Per-platform constants: `PLATFORM_CAP` = 16 / 64 / 128;
  `RESERVE` = 2 / 4 / 8 KB.
- The cap bounds the `ORDER` message size and the cost of sorting and diffing.
- Expected real counts are 1–30 games. The cap is a safety bound, not a typical value.

### 12.2 AppMessage sizing

| Message | Payload (bytes, incl. 7 B per tuple header) |
|---|---|
| GAME_UPSERT (worst case) | 13 tuples × 7 + 32 + 2 + 2 + 4·3 + 8 + 4 + 26 + 40 + 8 + 24 + 1 + dict header ≈ **255 B** |
| ORDER, 128 games | 2 tuples + 512 + 2 ≈ **530 B** |
| SETTINGS / STATUS / HELLO | < 40 B |

**Inbox size:**
- aplite: 512 B (16 games → ORDER is 78 B);
- other platforms: 1024 B, or `app_message_inbox_size_maximum()` if smaller.

**Outbox:** 64 B.

### 12.3 Persistent storage

About 16 B in four keys (§10.4), well within the 4 KB minimum.

### 12.4 Resource pack

Measured `app_resources.pbpack` sizes from the release build:

| Platforms | Size |
|---|---:|
| aplite | 5,014 B |
| basalt, chalk | 5,071 B |
| diorite, flint | 5,036 B |
| emery, gabbro | 6,287 B |

These are well within the resource-pack limits (96 KB aplite, 256 KB elsewhere).

### 12.5 Phone side

| Item | Size |
|---|---|
| PKJS bundle (application, Clay and first-party SAN replay) | 366,780 B in the current production build |
| localStorage (settings, cache of ≤ 128 normalized games ≈ 1 KB each, pin target) | ≤ 130 KB, typically < 30 KB |

Chess960 adds no dependency, resource or slot field; its flag uses a spare `FLAGS` bit. Watch
RAM and AppMessage budgets are unchanged. The bounded phone-side parser avoids the larger
chess.js bundle; its final size is recorded from the production build.

### 12.6 CPU and redraw

- A full board redraw is 64 rectangle fills, up to 32 bitmap draws and 0–3 highlight shapes,
  estimated at about 3 ms. It is to be measured on flint, the slowest required B&W target.
- The minute tick marks the single custom drawing layer dirty, so the board and status area
  are redrawn together.
- The second tick, when active, also redraws the full custom layer, including the status text
  and time bar or ring.

### 12.7 Power

| Contributor | Policy |
|---|---|
| Display redraw | Minute cadence by default; seconds only while seconds are visible |
| Bluetooth | No traffic when nothing changed (§10.3). Polling runs on the phone. |
| Session length | No traffic after exit. No background worker, no wakeups. |
| Vibration | None, except a single short pulse when a forced refresh fails |

Expected impact is comparable to any short-lived watchapp. While the app is open, worst-case
Bluetooth traffic is one ~255 B upsert per changed game per minute.

### 12.8 Network

| Source | Requests per poll | Typical cycle | Per hour of open app (worst case) |
|---|---|---|---|
| chess.com | 1 (+1 archive, +1 stats occasionally) | 60 s / 5 min | ≤ 62 |
| lichess.org | 1 (+1 recently-ended occasionally) | 60 s / 5 min | ≤ 62 |

Responses are small (chess.com `/games` ≈ 2 KB per game; lichess NDJSON ≈ 1 KB per game).

---

## 13. Localization

- **String table.** All user-visible watch strings go through `l10n(StringId)` in
  `core/l10n.c`, backed by a per-locale table (`l10n_en_US.c` initially).
  - The table is selected once from `i18n_get_system_locale()`, falling back to en_US (A-10).
  - Adding a language means adding one table and one mapping row.
- **Plural forms.** "1 Day" vs "N Days" are distinct string ids, so languages with other
  plural rules can be supported by extending `time_format`.
- **Settings page.** Clay strings live in `config.js`. They are in English for v1, and locale
  selection uses `navigator.language` when more languages are added.
- **Terminology** (L10N-2):
  - Pebble: "App Glance", "timeline pin", "Pebble app".
  - FIDE/USCF: "check", "checkmate", "resigns", "draw", "time forfeit", "rating".
  - chess.com: "Daily", "vacation".
  - lichess: "Correspondence".
- **Notation.** Algebraic notation (SAN, English piece letters K Q R B N) for moves; FEN for
  positions (L10N-2).

---

## 14. Dependencies, Data Sources and Attribution

### 14.1 Software dependencies

| Dependency | Version | License | Where | Purpose |
|---|---|---|---|---|
| Pebble SDK | 4.44 (manifest v2) | Apache-2.0 / Pebble SDK license | Build | Watch OS interface, PKJS runtime |
| pebble-tool | 5.x | MIT | Build/test | Build, emulator, screenshots |
| `@rebble/clay` | 1.1.0 | MIT | PKJS | Settings page |
| First-party SAN replayer | — | Project license | PKJS (`position.js`) | PGN mainline replay and last-move extraction |
| Node.js | ≥ 18 | MIT | Dev/CI only | PKJS unit tests |

Farewell To King is not a dependency (A-1).

### 14.2 Data and asset sources

| Source | License / terms | Attribution |
|---|---|---|
| chess.com Published-Data API | chess.com PubAPI terms; no chess.com board palette or piece designs used | "Game data courtesy of chess.com" (About section, CREDITS.md) |
| lichess.org API | lichess API terms (free, open source, AGPL server; data CC0) | "Game data courtesy of lichess.org" |
| Cburnett knight, used for the store and timeline icons (Wikimedia Commons) | BSD-3-Clause option of GFDL / CC BY-SA 3.0 / BSD / GPL | Copyright notice and BSD-3 text in CREDITS.md and `LICENSES/` |
| Pebble system icons | Pebble SDK | Not redistributed (referenced by `system://` URI) |

### 14.3 Build integration

- The SAN replayer is project source in `src/pkjs/position.js`; it introduces no runtime
  dependency or generated vendor artifact.
- `pebble build` resolves `@rebble/clay` from the npm manifest and bundles the PKJS entry point.
  Node.js and npm are therefore required for a clean build.
- CI runs the PKJS tests and builds the app for every supported platform.
- `@rebble/clay` is declared in `package.json` `dependencies` and resolved by the standard
  `pebble build` npm step.

---

## 15. Verification, Infrastructure and Release

### 15.1 Test levels (INF-5)

| Level | Tooling | Scope |
|---|---|---|
| Host unit (C) | `npm run test:host`; gcc assert harness with a Pebble API stub | `time_format`, urgency thresholds (A-9), `game_model` order/selection, l10n |
| PKJS unit | `npm test`; Node test runner | Source normalizers with synthetic API-like data, SAN replay, aggregation/sort/cap, protocol encoding, timeline selection and reminders |
| Emulator sanity | pebble-tool on emery, gabbro, flint, chalk; fixture build | Launch, sample boards, navigation, status modes, logs and screenshots |
| Emulator comprehensive | All seven platforms | Sanity set plus themes, truncation notice, glance and timeline inspection; permission-denial detection is unavailable (§10.5) |

Fixture mode is built with `pebble build -- --mode=fixtures` (or
`npm run build:fixtures`). It uses fixed local sample games and does not issue API
requests. It has a separate test UUID and is never enabled in release builds.

**Chess960 tests** cover SAN replay fallback and lichess king-to-rook castling conversion. They
verify that:
- the board always comes from the supplied position;
- a validated replay gives full from/to, and a failed or mismatched replay gives the
  destination only (the king's g- or c-file square for castling);
- lichess king-to-rook castling is converted;
- check follows the SAN suffix;
- recent moves, variant-specific ratings, ordering, clocks and reminder eligibility match
  standard chess;
- PGN mainline extraction handles comments, variations and malformed input;
- unsupported variants are excluded from both ongoing and ended selections.

The emulator fixture set includes one Chess960 board; no separate layout is needed.

### 15.2 Manual and field verification

- Repeat the live API freshness check (R-1, §7.1) before release, for chess.com and lichess.
- Real-phone check of the SAN replay and app behavior with chess.com and lichess games on current
  Android and iOS Pebble apps (R-3).
- Readability of the 16 px pieces on hardware.

### 15.3 GitHub workflows (INF-1 … INF-4)

Adapted from PushTo Tool:

| Workflow | Trigger | Jobs |
|---|---|---|
| `build.yml` | pull request, push | Host and PKJS tests, then build all platforms; upload the `.pbw` artifact. |
| `release.yml` | tag `v*` | Host and PKJS tests, build all platforms, then publish the `.pbw` and required license notices. |

Both workflows pin Node.js, `pebble-tool` 5.2.0 and Pebble SDK 4.44 (pinned in `tools/setup_env.sh`). Emulator checks remain
manual because the hosted build workflow does not provision the QEMU emulator.

### 15.4 Build variants (A-23)

`wscript` adds a `--mode` option, with `release` as the default:

```bash
pebble build                    # release
pebble build -- --mode=debug    # debug; npm run build:debug is the wrapper
```

| Aspect | Release | Debug / fixtures |
|---|---|---|
| UUID | Release UUID from `package.json` | Shared separate test UUID set in `wscript` |
| Display name | `Chess Viewer` | `Chess Viewer Debug` / `Chess Viewer Fixtures` |
| Compiler define | none | `CHESSVIEWER_DEBUG=1`; fixtures also set `CHESSVIEWER_FIXTURES=1` |
| Optimization and symbols | SDK default (`-Os`), symbols stripped from the `.pbw` | `-Og -g`. The ELF in `build/` keeps full symbols for `pebble gdb` and crash-address lookup. |
| Watch logging (`CV_LOG` macro in `core/log.h`) | Errors only | All levels |
| Phone logging (`log.js`) | Errors only | All levels; debug and fixture entry points enable it before loading the app |
| Fixture data | None; live APIs only | Fixed sample games; fixture mode makes no API requests |
| Distribution | Published | Local use only, never published |

The release build writes `build/pebble-chess-viewer.pbw`; the debug build writes
`build/chess-viewer-debug.pbw`; fixture mode writes `build/chess-viewer-fixtures.pbw`. CI and
publishing (§15.3) use the release variant only. Build debug with `npm run build:debug`, and
fixture mode with `npm run build:fixtures`.

### 15.5 Documentation

- `README.md`: user overview, setup and permissions, button guide, privacy note.
- `DESIGN.md`: this document, maintained as an as-built record.
- `CREDITS.md` and `LICENSES/`: attribution.
- `AGENTS.md`: build, test and emulator commands, extended with the test and vendor commands.

---

## 16. Risk Register

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R-1 | chess.com PubAPI data is cached server-side ("refresh at most every 12/24 h"), so moves appear late | Low | **High** for chess.com users | Measured (§7.1): game endpoints are cached for 5 s, and a new move appeared within 8 s. Rechecked before release (§15.2) in case caching changes. |
| R-2 | lichess delays ongoing-game export data (3–60 s), and live clocks drift | High | Low (live is best effort, A-5) | Show live clocks as approximate. Rely on correspondence for primary use. |
| R-3 | SAN replay edge cases can reduce or misidentify move indicators | Medium | Medium (last-move highlight and recent-move display) | Require unambiguous SAN candidates, king-safety checks, and a final FEN piece-placement match before using the origin square; otherwise show destination only. Cover standard, custom-FEN, and Chess960 cases with fixtures and real-phone tests (O-4). |
| R-4 | chess.com/lichess change or rate-limit the public APIs, or Cloudflare challenges phone XHR | Low–Medium | High | Serial requests, conditional GET, backoff, clear error screens. The source adapters are isolated. |
| R-5 | aplite footprint exceeds 24 KB | Low | Low (limited platform) | Measured at 11,331 B in the release build; retain the 16-game cap and 2 KB heap reserve. |
| R-6 | 16 px pieces illegible on B&W, especially on dithered dark squares | Medium | Medium | High-contrast sprites, white halo, hardware review. Piece set can be swapped (A-11). |
| R-7 | On round displays the board corners clip the bezel and cover the time ring | Low | Low | Corners lose at most about 1 px; the ring stays readable on all four sides. Confirm on hardware (O-8). |
| R-8 | Timeline pin stale after the app closes; reminder for a game already moved on another device | High | Low | Inherent (A-8). The pin body shows the time of the last refresh (§9.2). The pin is replaced at the next launch. |
| R-9 | Chess960 replay or castling notation produces incorrect indicators | Low | Low | The board always comes from the supplied FEN. A replay is used only when its result matches that FEN; otherwise the highlight degrades to the destination square (A-24). Castling fixtures (§15.1). Other variants are filtered out. |
| R-10 | Very large daily-game counts exceed capacity | Low | Low | Truncation notice (A-13). |

---

## 17. Open Items

These are remaining external, firmware and hardware verification tasks. Implementation-stage
items have been updated to reflect the delivered behavior.

| ID | Item | Closes |
|---|---|---|
| O-1 | **Closed.** chess.com `/games` freshness after a move measured at 8 s (target: < 2 min), §7.1 | R-1 |
| O-2 | Confirm the lichess export delay for correspondence games, and whether `ongoing=true` includes all correspondence games for large accounts | R-2 |
| O-3 | Confirm whether `XMLHttpRequest.setRequestHeader('User-Agent', …)` is honored by the Android and iOS Pebble apps. If not, use the `X-Requested-With` / app identifier convention documented by the APIs. | API-6 |
| O-4 | Verify SAN replay behavior with representative PGNs on both mobile platforms | R-3 |
| O-5 | **Closed.** Release memory measured for all seven targets; aplite slot cap is 16 games (§12.4) | R-5 |
| O-6 | The published knight icon does not render in local timeline pins: hardware shows the default flag. Switch back to it if the phone app adds support ([mobileapp #275](https://github.com/coredevices/mobileapp/issues/275), closed as not planned) | GL-5 |
| O-7 | **Closed.** App Glance template syntax and slice limit build and run in the emulator | GL-1 |
| O-8 | Confirm on hardware that the gabbro board corners and the 4 px ring read cleanly, and that the yellow and red backgrounds keep the red check square distinct | A-12, A-18, A-20 |
| O-9 | Check that chess.com brand guidelines permit naming the service in the store listing and settings page | BAS-3 |
| O-10 | Tune the theme role colors (neutral, warning, error, bar) on hardware | A-16, A-21, A-22 |
| O-11 | Recheck future PebbleKit JS support for permission-denial signals; the current SDK cannot distinguish permission denial from network failure (§10.5) | INF-6 |

---

## 18. Future Enhancements and Extension Points

| Enhancement | Extension point |
|---|---|
| Additional chess services and arbitrary FEN endpoints | New `src/pkjs/sources/*.js` adapter producing the normalized record (§7.3); `FLAGS` source bits reserve values 2–3 |
| Optional lichess personal token (exact live clocks via `/api/account/playing`) | `sources/lichess.js` alternate path; Clay password field |
| Streaming for live lichess games | `net.js` stream adapter, once incremental XHR is documented (A-4) |
| More plugin data: board image, actions (§9.3, [#27](https://github.com/ewsandor/Pebble-Chess-Viewer/issues/27)) | `src/plugin/index.js`; `image` shape when `iconPixelSize` is requested |
| Open the game on the phone | Not supported by the SDK today. Would use an AppMessage-triggered `Pebble.openURL` if permitted. |
| Move entry / voice | Requires OAuth and write APIs; out of scope |
| Additional accounts | Source adapters keyed by (service, user); `FLAGS` gains an account index |
| Additional themes and piece sets | One `Theme` initializer (§8.4); new sprite-sheet resources with the same 12-sprite layout |
| Variants other than Chess960 | Deferred. The packed board supports any 8×8 position; additional rules, metadata and rendering need a separate design review. |
| Tournament details | Additional status mode; new `MSG` keys (the protocol version allows this) |

---

## 19. References

1. Pebble developer documentation — https://developer.repebble.com (Guides: AppMessage,
   PebbleKit JS, App Glance, Timeline, Manifest v2 permissions, Round displays, Best Practices).
2. Pebble Iconography Style Guide — https://github.com/pebble-dev/iconography/blob/master/STYLE-GUIDE.md
3. chess.com Published-Data API — https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it
4. lichess.org API — https://lichess.org/api
5. chess.js — https://github.com/jhlywa/chess.js
6. `@rebble/clay` — https://github.com/pebble-dev/clay
7. Wikimedia Commons, SVG chess pieces — https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces
8. Farewell To King — https://git.sandorlaboratories.com/edward/farewell-to-king
9. Pebble PushTo Tool — https://github.com/ewsandor/Pebble-PushTo-Tool
