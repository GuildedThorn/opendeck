# OpenDeck

Open-source macro deck server (clean-room) with **Deckboard mobile protocol compatibility**.

OpenDeck lets a mobile deck app send button/slider events to your computer over LAN. Goal: keep old mobile app working while building a better, hackable, open system (multi-device layouts by IP, custom web UI, extensible actions).

> Independent project. **Not affiliated with Deckboard. No Deckboard code or assets used.**

![OpenDeck icon](public/icons/opendeck.svg)

## Status

**MVP / working proof**.

- ✅ Socket.IO server on port `8500` (v4 server currently works with tested Deckboard mobile client)
- ✅ Events: `get_version`, `get_shortcuts`, `exec_shortcut`, `exec_slider`
- ✅ PRO/BASIC room split by handshake `access_key` (`DCKBRD_PRO_1_3_0` => PRO)
- ✅ Board + shortcut payload shaping (grid fill/sort, BASIC 4x3 clamp)
- ✅ SQLite storage
- ✅ Device auto-register by IP + per-IP default board mapping
- ✅ Minimal web UI (`/`)
- ✅ Basic actions: `command/shell`, `url`, `app/file/dir`, `board` switch, `multiaction`, `delay`
- ⚠️ `type` action is best-effort (depends on system tools)
- ⚠️ OBS/Spotify/Twitch/etc. not implemented yet
- ⚠️ Protocol compatibility based on reverse-engineering + real-device tests; more capture/verification needed

## Quick start

```bash
npm install
npm start
```

Open: `http://localhost:8500/`

Environment:
- `PORT` (default `8500`)
- `HOST` (default `0.0.0.0`)
- `OPENDECK_DB` (default `./data/opendeck.db`)

## Mobile compatibility notes

Observed/implemented protocol surface:
- Client connects with query `access_key`
- `DCKBRD_PRO_1_3_0` => PRO room; otherwise BASIC
- Server emits `get_version` `{ version: "1.6.0" }`
- Client emits `get_shortcuts` => server returns board array payload
- Client emits `exec_shortcut` `{ id, isTapStart }`
- Client emits `exec_slider` `{ id, value }`

See: `docs/reverse-engineering.md`

## Security

- Designed for **trusted LAN** use.
- Do not expose port `8500` to the internet.
- Actions execute local commands/paths. Treat button config as trusted input.

## Development

```bash
npm run check
```

Project layout:
- `src/server.js` - HTTP + Socket.IO server, API, device registry
- `src/protocol.js` - payload shaping / compat logic
- `src/actions.js` - action execution
- `src/db.js` - SQLite schema/CRUD
- `public/` - web UI + icons
- `docs/` - protocol/reverse-engineering notes

## License

MIT (see `LICENSE`).

## Credits

Built by GuildedThorn with clean-room protocol research. Thanks to the Deckboard app ecosystem for proving the UX; OpenDeck is a new implementation.
