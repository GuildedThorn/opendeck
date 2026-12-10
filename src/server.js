const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const dbApi = require('./db');
const { PRO_ACCESS_KEY, isProAccessKey, shapeBoardsForClient, normalizeExecPayload } = require('./protocol');
const { runAction } = require('./actions');

const PORT = Number(process.env.PORT || 8500);
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.OPENDECK_DB || path.join(__dirname, '..', 'data', 'opendeck.db');
const startedAt = new Date().toISOString();

const db = dbApi.openDb(DB_PATH);
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  // Socket.IO v4 server; real Deckboard mobile client confirmed compatible in testing.
  allowEIO3: true,
  cors: { origin: '*' },
});

const socketMeta = new WeakMap();
function meta(socket) {
  let m = socketMeta.get(socket);
  if (!m) {
    m = { ip: '', isPro: false, accessKey: '', connectedAt: new Date().toISOString() };
    socketMeta.set(socket, m);
  }
  return m;
}

app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => {
  res.setHeader('X-OpenDeck', '1');
  console.log(`[http] ${req.method} ${req.url}`);
  next();
});

app.get('/healthz', (_req, res) => {
  res.json({
    ok: true,
    name: 'opendeck',
    port: PORT,
    host: HOST,
    startedAt,
    uptimeSec: Math.floor(process.uptime()),
    clients: io.sockets.sockets.size,
  });
});

app.get('/api/status', (_req, res) => {
  res.json({
    ok: true,
    name: 'opendeck',
    version: '0.1.0',
    port: PORT,
    host: HOST,
    dbPath: DB_PATH,
    startedAt,
    uptimeSec: Math.floor(process.uptime()),
    connectedClients: connectedClients(),
    compat: {
      protocolVersion: String(dbApi.getSetting(db, 'protocol.version', '1.6.0')),
      proAccessKey: PRO_ACCESS_KEY,
      eventsIn: ['get_version', 'get_shortcuts', 'exec_shortcut', 'exec_slider'],
      eventsOut: ['get_version', 'get_shortcuts', 'refresh_board', 'change_board', 'app_status_update'],
    },
  });
});

app.get('/api/boards', (_req, res) => {
  res.json(dbApi.listBoards(db));
});

app.post('/api/boards', (req, res) => {
  const board = dbApi.createBoard(db, req.body || {});
  res.status(201).json(board);
  emitShortcutsRefresh();
});

app.put('/api/boards/:id', (req, res) => {
  const board = dbApi.updateBoard(db, Number(req.params.id), req.body || {});
  if (!board) return res.status(404).json({ error: 'not found' });
  res.json(board);
  emitShortcutsRefresh();
});

app.delete('/api/boards/:id', (req, res) => {
  dbApi.deleteBoard(db, Number(req.params.id));
  res.status(204).end();
  emitShortcutsRefresh();
});

app.get('/api/boards/:id/shortcuts', (req, res) => {
  res.json(dbApi.listShortcuts(db, Number(req.params.id)));
});

app.post('/api/shortcuts', (req, res) => {
  const sc = dbApi.createShortcut(db, req.body || {});
  res.status(201).json(sc);
  emitShortcutsRefresh();
});

app.put('/api/shortcuts/:id', (req, res) => {
  const sc = dbApi.updateShortcut(db, Number(req.params.id), req.body || {});
  if (!sc) return res.status(404).json({ error: 'not found' });
  res.json(sc);
  emitShortcutsRefresh();
});

app.delete('/api/shortcuts/:id', (req, res) => {
  dbApi.deleteShortcut(db, Number(req.params.id));
  res.status(204).end();
  emitShortcutsRefresh();
});

app.get('/api/devices', (_req, res) => {
  res.json(dbApi.listDevices(db));
});

app.put('/api/devices/:ip', (req, res) => {
  const ip = decodeURIComponent(req.params.ip);
  const dev = dbApi.updateDevice(db, ip, req.body || {});
  if (!dev) return res.status(404).json({ error: 'not found' });
  res.json(dev);
});

app.post('/api/actions/test', async (req, res) => {
  try {
    const result = await runAction(req.body || {}, {});
    res.json({ ok: true, result });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err?.message || err) });
  }
});

app.get('/api/export', (_req, res) => {
  const boards = dbApi.listBoards(db).map((b) => ({
    ...b,
    shortcuts: dbApi.listShortcuts(db, b.id),
  }));
  const devices = dbApi.listDevices(db).map(({ access_key, ...d }) => d);
  const payload = {
    format: 'opendeck-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    app: { name: 'opendeck' },
    boards,
    devices,
  };
  res.setHeader('Content-Disposition', `attachment; filename="opendeck-export-${new Date().toISOString().replace(/[:.]/g, '-')}.json"`);
  res.json(payload);
});

app.post('/api/import', (req, res) => {
  const body = req.body || {};
  const boards = Array.isArray(body.boards) ? body.boards : [];
  if (!boards.length) return res.status(400).json({ error: 'no boards in import payload' });

  const created = [];
  for (const b of boards) {
    const board = dbApi.createBoard(db, {
      name: b.name || 'Imported Board',
      background: b.background || '#2c3e50',
      width: Number(b.width || 4),
      height: Number(b.height || 3),
      type: b.type || 'buttons',
      order_index: Number(b.order_index ?? b.order ?? 0),
    });
    const shortcuts = Array.isArray(b.shortcuts) ? b.shortcuts : [];
    for (const s of shortcuts) {
      dbApi.createShortcut(db, {
        board_id: board.id,
        title: s.title ?? '',
        img: s.img ?? '',
        type: s.type ?? 'command',
        command: s.command ?? '',
        position: Number(s.position ?? 0),
        x: Number(s.x ?? 0),
        y: Number(s.y ?? 0),
        w: Number(s.w ?? 1),
        h: Number(s.h ?? 1),
        title_position: Number(s.title_position ?? 0),
        title_color: s.title_color ?? '#ffffff',
        title_box_color: s.title_box_color ?? '',
        color: s.color ?? '#34495e',
        mode: s.mode ?? '',
        options: typeof s.options === 'string' ? s.options : (s.options ? JSON.stringify(s.options) : ''),
      });
    }
    created.push({ id: board.id, name: board.name, shortcuts: shortcuts.length });
  }

  emitShortcutsRefresh();
  res.status(201).json({ ok: true, createdBoards: created.length, created });
});

app.use('/', express.static(path.join(__dirname, '..', 'public')));

function socketIp(socket) {
  const fwd = socket.handshake?.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  const addr = socket.handshake?.address || socket.conn?.remoteAddress || socket.request?.socket?.remoteAddress || '';
  return String(addr).replace(/^::ffff:/, '');
}

function connectedClients() {
  return [...io.sockets.sockets.values()].map((socket) => {
    const m = meta(socket);
    return {
      id: socket.id,
      ip: m.ip,
      pro: !!m.isPro,
      connectedAt: m.connectedAt,
      lastEventAt: m.lastEventAt || null,
    };
  });
}

function getBoardsPayloadForSocket(socket) {
  const m = meta(socket);
  const pro = m.isPro === true;
  const boards = dbApi.listBoards(db);
  const map = new Map();
  for (const b of boards) map.set(b.id, dbApi.listShortcuts(db, b.id));

  // Per-device default board pinning: if set, move that board to front.
  const ip = m.ip;
  const device = ip ? dbApi.listDevices(db).find((d) => d.ip === ip) : null;
  let ordered = boards;
  if (device?.default_board_id) {
    const pinned = boards.find((b) => b.id === device.default_board_id);
    if (pinned) ordered = [pinned, ...boards.filter((b) => b.id !== pinned.id)];
  }

  return shapeBoardsForClient(ordered, map, { pro });
}

function emitShortcutsToSocket(socket) {
  const payload = getBoardsPayloadForSocket(socket);
  socket.emit('get_shortcuts', payload);
}

function emitShortcutsRefresh() {
  for (const socket of io.sockets.sockets.values()) {
    try {
      emitShortcutsToSocket(socket);
    } catch (err) {
      console.error('[socket] refresh emit failed', err);
    }
  }
}

io.on('connection', (socket) => {
  const ip = socketIp(socket);
  const accessKey = socket.handshake?.query?.access_key || socket.handshake?.query?.accessKey || '';
  const isPro = isProAccessKey(accessKey);

  const m = meta(socket);
  m.ip = ip;
  m.isPro = isPro;
  m.accessKey = String(accessKey || '');
  m.connectedAt = new Date().toISOString();
  dbApi.upsertDevice(db, { ip, accessKey: m.accessKey, isPro });

  socket.join(isPro ? 'PRO_ROOM' : 'BASIC_ROOM');
  console.log(`[socket] connect id=${socket.id} ip=${ip} pro=${isPro} key=${m.accessKey.slice(0, 24)}`);

  socket.on('get_version', () => {
    m.lastEventAt = new Date().toISOString();
    const version = dbApi.getSetting(db, 'protocol.version', '1.6.0');
    socket.emit('get_version', { version: String(version) });
  });

  socket.on('get_shortcuts', () => {
    m.lastEventAt = new Date().toISOString();
    dbApi.touchDevice(db, ip);
    emitShortcutsToSocket(socket);
  });

  socket.on('exec_shortcut', async (payload) => {
    const p = normalizeExecPayload(payload);
    m.lastEventAt = new Date().toISOString();
    dbApi.touchDevice(db, ip);
    console.log('[socket] exec_shortcut', p);
    if (!p.id) return;
    // Deckboard mobile sends press + release. Original desktop executes most actions on release only.
    if (p.isTapStart === true) {
      console.log('[socket] exec_shortcut ignored tap start', { id: p.id });
      return;
    }
    const shortcut = dbApi.getShortcut(db, Number(p.id));
    if (!shortcut) return console.warn('[socket] shortcut not found', p.id);

    const ctx = {
      emitToSocket: (event, data) => socket.emit(event, data),
      emitToAll: (event, data) => io.emit(event, data),
      db,
      socket,
    };
    try {
      const result = await runAction(shortcut, ctx);
      console.log('[action] result', { id: shortcut.id, type: shortcut.type, title: shortcut.title, ok: result?.ok !== false, result });
    } catch (err) {
      console.error('[action] error', err);
    }
  });

  socket.on('exec_slider', async (payload) => {
    const p = normalizeExecPayload(payload);
    m.lastEventAt = new Date().toISOString();
    dbApi.touchDevice(db, ip);
    console.log('[socket] exec_slider', p);
    if (!p.id) return;
    const shortcut = dbApi.getShortcut(db, Number(p.id));
    if (!shortcut) return;

    try {
      const result = await runAction({ ...shortcut, mode: shortcut.mode || 'slider', value: p.value }, { ...{ db, socket }, value: p.value, emitToSocket: (event, data) => socket.emit(event, data), emitToAll: (event, data) => io.emit(event, data) });
      console.log('[slider] result', { id: shortcut.id, type: shortcut.type, value: p.value, result });
    } catch (err) {
      console.error('[slider] error', err);
    }
  });

  socket.on('disconnect', (reason) => {
    console.log(`[socket] disconnect id=${socket.id} ip=${ip} reason=${reason}`);
  });

  // Push initial state (some clients expect this without asking)
  socket.emit('get_version', { version: String(dbApi.getSetting(db, 'protocol.version', '1.6.0')) });
  emitShortcutsToSocket(socket);
});

server.listen(PORT, HOST, () => {
  console.log(`[opendeck] listening on http://${HOST}:${PORT}`);
  console.log(`[opendeck] db: ${DB_PATH}`);
  console.log(`[opendeck] pro access key: ${PRO_ACCESS_KEY}`);
});
