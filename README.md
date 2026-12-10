# OpenDeck

Open-source macro deck server (clean-room) with **Deckboard mobile protocol compatibility**.

OpenDeck lets a mobile deck app send button/slider events to your computer over LAN. Goal: keep old mobile app working while building a better, hackable, open system (multi-device layouts by IP, custom web UI, extensible actions).

> Independent project. **Not affiliated with Deckboard. No Deckboard code or assets used.**

![OpenDeck icon](public/icons/opendeck.svg)

## Status

**MVP / real-device tested**.

- ✅ Socket.IO server on port `8500` (Socket.IO v4 server; **tested working with real Deckboard mobile client on iPad**)
- ✅ Events: `get_version`, `get_shortcuts`, `exec_shortcut`, `exec_slider`
- ✅ PRO/BASIC room split by handshake `access_key` (`DCKBRD_PRO_1_3_0` => PRO)
- ✅ Board + shortcut payload shaping (grid fill/sort, BASIC 4x3 clamp)
- ✅ SQLite storage
- ✅ Device auto-register by IP + per-IP default board mapping
- ✅ Web UI (`/`) with live status/clients, board/button/device management, action test
- ✅ Basic actions: `command/shell`, `url`, `app/file/dir`, `notify` (Linux), `board` switch, `multiaction`, `delay`
- ⚠️ `type` action is best-effort (depends on system tools)
- ⚠️ OBS/Spotify/Twitch/etc. not implemented yet
- ⚠️ Slider support currently logs/maps minimally; needs real payload capture for full parity
- ⚠️ No auth yet (trusted LAN only)

## Quick start

```bash
npm install
npm start
```

Open: `http://localhost:8500/`

Environment (`.env` not auto-loaded; export vars or use systemd):

```bash
cp .env.example .env
# edit as needed
```

- `PORT` (default `8500`)
- `HOST` (default `0.0.0.0`)
- `OPENDECK_DB` (default `./data/opendeck.db`)

## Scripts

```bash
npm run check   # syntax checks
npm run smoke   # boots server + checks health/api/ui
npm run dev     # node --watch
```

## Mobile compatibility

Current implemented surface:
- Client connects with query `access_key`
- `DCKBRD_PRO_1_3_0` => PRO room; otherwise BASIC
- Server emits `get_version` `{ "version": "1.6.0" }`
- Client emits `get_shortcuts` => server returns board array payload
- Client emits `exec_shortcut` `{ id, isTapStart }`
- Client emits `exec_slider` `{ id, value }`

Docs:
- `docs/reverse-engineering.md` (observed Deckboard behavior)
- `docs/compat.md` (OpenDeck compat notes / gaps)

## API (MVP)

- `GET /healthz`
- `GET /api/status`
- `GET/POST/PUT/DELETE /api/boards`
- `GET /api/boards/:id/shortcuts`
- `POST/PUT/DELETE /api/shortcuts`
- `GET /api/devices`
- `PUT /api/devices/:ip`
- `POST /api/actions/test`

## systemd (user service)

Example unit: `systemd/opendeck.service`

```bash
mkdir -p ~/.config/systemd/user ~/.local/share/opendeck
cp systemd/opendeck.service ~/.config/systemd/user/
# edit WorkingDirectory/ExecStart paths for your install
systemctl --user daemon-reload
systemctl --user enable --now opendeck
```

## Security

- Designed for **trusted LAN** use.
- Do **not** expose port `8500` to the internet.
- Actions execute local commands/paths. Treat button config as trusted input.
- No pairing/auth hardening yet.

## Development layout

- `src/server.js` - HTTP + Socket.IO server, API, device registry
- `src/protocol.js` - payload shaping / compat logic
- `src/actions.js` - action execution
- `src/db.js` - SQLite schema/CRUD
- `public/` - web UI + icons
- `docs/` - protocol/reverse-engineering notes
- `scripts/` - smoke/dev helpers

## License

MIT (see `LICENSE`).
