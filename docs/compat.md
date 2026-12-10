# Deckboard mobile compatibility notes

OpenDeck targets compatibility with the existing Deckboard mobile app protocol (observed from Deckboard 3.2.0 desktop Linux package).

## Confirmed working (real device test)
- Mobile connects to Socket.IO server on port `8500`
- Handshake query includes `access_key`
- `DCKBRD_PRO_1_3_0` access key is treated as PRO
- Server emits `get_version` `{ "version": "1.6.0" }`
- Server emits `get_shortcuts` board payload
- Mobile emits `exec_shortcut` and button actions execute (URL open confirmed)

## Events

### Server listens
- `get_version`
- `get_shortcuts`
- `exec_shortcut` (payload contains at least `id`, may include `isTapStart`)
- `exec_slider` (payload contains at least `id`, `value`)

### Server emits
- `get_version`
- `get_shortcuts`
- `refresh_board` (implemented)
- `change_board` (implemented for board-switch actions)
- `app_status_update` (not fully implemented; may be needed for some integrations)

## Payload shape (current)
OpenDeck sends board objects with:
- `id, name, background, width, height, type, order, staggered, shortcuts[]`

Shortcut objects include:
- `id, board_id, title, img, type, command, position, title_position, title_color, title_box_color, x, y, w, h, color, mode, options`

Empty grid slots are filled with placeholder buttons (`id: null`).

## Known gaps
- Exact legacy Socket.IO v2/EIO3 wire behavior may differ from v4 server in edge cases (real device currently works)
- Full action parity (OBS/Streamlabs/Spotify/Twitch/Voicemod/media internals)
- Slider behavior mapping
- Auth/pairing/security model

## Safety
Use on trusted LAN only. No authentication hardening yet.
