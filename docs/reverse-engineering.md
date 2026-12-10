# Deckboard 3.2.0 (Linux) - reverse-engineering notes

## Scope
- Target: Deckboard desktop app v3.2.0 (Electron) in this folder.
- Goal: enable clean-room open-source alternative with mobile-app compatibility.
- Method: inspected packaged app metadata and bundled JS (`resources/app.asar`), not deobfuscated source release.

## App shape
- Electron app (`package.json` inside asar: `name: deckboard`, `version: 3.2.0`, main `dist/main/index.js`).
- Frontend: Vue 2 + Vuetify bundle (`dist/renderer/*`).
- Backend: Node/Electron main bundle (`dist/main/index.js`).
- Local DB: SQLite (`resources/database.db`, copied into user data on first run).
- Updater metadata: `app-update.yml` points to GitHub repo `rivafarabi/deckboard`.

## Observed runtime architecture
- Main process starts:
  - Express server
  - Socket.IO server (v2 dependency)
  - command execution service
  - extension service
  - DB/repository layer
- HTTP server listens on `0.0.0.0:8500`.
- Socket.IO attached to same HTTP server.

## HTTP routes (observed)
- `GET /twitch` -> OAuth callback/token exchange handling
- `GET /twitter` -> OAuth callback/token exchange handling
- `GET /spotify` -> OAuth callback/token exchange handling
- `GET /iframes/twitch-chat` -> serves `iframes/twitch-chat/index.html`

## Socket.IO mobile protocol (compat-critical)

### Connection/auth gate
- Client connects with query param: `access_key`.
- Server logic:
  - if `access_key === "DCKBRD_PRO_1_3_0"`: socket joins `PRO_ROOM`
  - else: socket joins `BASIC_ROOM`

### Incoming events (from mobile/client)
- `get_version`
  - server emits `get_version` with `{ version: "1.6.0" }`
- `get_shortcuts`
  - server responds with board payload (PRO or BASIC variant)
- `exec_shortcut`
  - payload observed shape: `{ id, isTapStart }`
  - server resolves shortcut by `id`, runs command
- `exec_slider`
  - payload observed shape: `{ id, value }`
  - server resolves shortcut by `id`, runs slider command

### Outgoing events (from desktop/server)
- `get_version` -> `{ version: "1.6.0" }`
- `get_shortcuts` -> board list payload (PRO/BASIC variant)
- `refresh_board` -> single board payload (PRO/BASIC variant)
- `change_board` -> `{ boardId }` (used by board-switch/multiaction flow)
- `app_status_update` -> status/custom values (OBS/Twitch/audio/custom/etc.)

### Room/pro-basic payload behavior
- Server keeps two payload variants:
  - `proBoards` / `proBoard`
  - `basicBoards` / `basicBoard`
- BASIC mode clamps layout to 4x3:
  - filters shortcuts to `x < 4 && y < 3`
  - shrinks oversized buttons to fit 4x3
- PRO mode uses board dimensions.
- Emission helper:
  - `PRO_ROOM` receives PRO payload
  - `BASIC_ROOM` receives BASIC payload

## Board/shortcut data model

### SQLite tables (observed)
- `Boards`: `id INTEGER PK`, `name TEXT`, `background INTEGER` (default seen in code/runtime usage includes more fields)
- `Shortcuts`: `id INTEGER PK`, `board_id INT`, `title TEXT`, `img TEXT`, `type TEXT`, `command TEXT`, `position INT`, `title_position INT`, `title_color INT`, `title_box_color INT`
- `Settings`: `id INTEGER PK`, `desc varchar(255)`, `value boolean` (stores app config values; actual usage includes strings/numbers too)
- Also present: `demo`, `sqlite_sequence`

### Runtime fields used by code (superset)
- Board: `id`, `name`, `background`, `width`, `height`, `type`, `converted`, `order`, `layout` (legacy), `staggered` (runtime flag), `shortcuts` (runtime payload)
- Shortcut/button: `id`, `board_id`, `type`, `command`, `color`, `color2`, `img`, `img2`, `position`, `title`, `title_position`, `title_position2`, `title_color`, `title_color2`, `title_box_color`, `title_box_color2`, `border_color`, `border_color2`, `options`, `x`, `y`, `w`, `h`, `mode` (slider/button mode), etc.

## Payload shaping logic (important for compat)
- `syncAllBoards()`:
  - loads boards ordered by `order`
  - for each board loads shortcuts by `board_id`
  - maps shortcuts into grid via `mapMacroButtons(shortcuts, width, height)`
  - fills empty cells with placeholders: `{ id: null, x, y, w: 1, h: 1 }`
  - sorts by `y`, then `x`
  - stores JSON-stringified parsed payloads (`JSON.parse(JSON.stringify(...))`)
  - sets `staggered: true`
  - emits `get_shortcuts` (targeted socket or all rooms)
- `syncBoard(boardId)`:
  - same shaping for one board
  - emits `refresh_board` to both rooms (PRO/BASIC variants)

## Command execution (observed)
- Desktop executes by shortcut `type`/`command`/`mode`/`options`.
- Observed families:
  - keyboard: `key`, `advance-key`, `type`
  - mouse: `mouse-ctrl`
  - media/volume: `vol`, `wheels-volume`, `speaker-device`
  - app/file: `app`, `file`, `dir`, `url`, `screenshot`, `play` (audio)
  - board/navigation: `board` (`change_board` emit), multiaction + delay
  - integrations: OBS (`obs-*`), Streamlabs (`slobs-*`), Twitch, Spotify, Voicemod, Discord/Twitter/audio/etc.
- Slider path handles wheels/OBS/SLOBS audio sliders and generic slider command dispatch.

## Dependencies/signals (from package.json)
- `socket.io@^2.0.4` (server)
- `express@^4.19.2`
- `electron@` (runtime target old Electron; package indicates Electron app)
- `@hurdlegroup/robotjs` (keyboard/mouse automation)
- `knex` + `sqlite3`
- `obs-websocket-js`, `tmi.js`, `spotify-web-api-node`, `discord.js`, etc.

## Clean-room open-source clone plan (compat-first)

### Hard compatibility requirements
- Listen on TCP port `8500` with Socket.IO v2-compatible server (EIO3 era).
- Accept handshake query `access_key`.
- Implement room split (`PRO_ROOM` / `BASIC_ROOM`) using same key rule.
- Implement events/payloads:
  - in: `get_version`, `get_shortcuts`, `exec_shortcut`, `exec_slider`
  - out: `get_version`, `get_shortcuts`, `refresh_board`, `change_board` (and `app_status_update` if needed)
- Match board/shortcut JSON shape closely (field names, ints/nulls, grid coords, `staggered`, `shortcuts` array).

### Suggested architecture
- `compat-server` (Node/TS): Socket.IO v2 + Express routes stubbed/implemented as needed.
- `action-engine`: plugin handlers (`keyboard`, `shell`, `media`, `obs`, etc.).
- `board-store`: SQLite schema + migration; exporter to Deckboard-compatible payload.
- `ui`: board editor (web/desktop) separated from compat layer.

### MVP milestones
1. **Protocol shim**: accept mobile connect, answer `get_version`, return static `get_shortcuts`.
2. **Real boards**: DB-backed boards/shortcuts + grid fill/sort/clamp + PRO/BASIC shaping.
3. **Core actions**: `key`, `type`, `app/file/url`, `multiaction`, `delay`, `board` switch.
4. **State feedback**: minimal `app_status_update` / custom values if mobile UI expects them.
5. **Integration parity**: OBS/Streamlabs/Twitch/Spotify only as needed.

## Validation checklist (must do with real mobile app)
- Capture actual Socket.IO traffic (device on same LAN) and confirm:
  - handshake/query params
  - exact event names and payload keys/types
  - ordering/timing expectations
  - reconnect behavior
- Verify with both:
  - no/unknown access key (BASIC path)
  - `DCKBRD_PRO_1_3_0` access key (PRO path)
- Confirm grid rendering for empty cells/placeholders and oversized buttons.

## Legal/safety note
- Do not copy proprietary code/assets from `app.asar`.
- Reimplement behavior from observed protocol/spec only (clean-room).
- Keep trademarks/assets distinct; use different name/branding.
