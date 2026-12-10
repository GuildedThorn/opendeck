const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_DB = path.join(__dirname, '..', 'data', 'opendeck.db');

function now() {
  return new Date().toISOString();
}

function openDb(dbPath = process.env.OPENDECK_DB || DEFAULT_DB) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  migrate(db);
  seed(db);
  return db;
}

function hasColumn(db, table, column) {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all();
  return rows.some((r) => r.name === column);
}

function ensureColumn(db, table, column, def) {
  if (!hasColumn(db, table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
  }
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Boards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      background TEXT DEFAULT '#2c3e50',
      width INTEGER DEFAULT 4,
      height INTEGER DEFAULT 3,
      type TEXT DEFAULT 'buttons',
      order_index INTEGER DEFAULT 0,
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS Shortcuts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      board_id INTEGER NOT NULL,
      title TEXT DEFAULT '',
      img TEXT DEFAULT '',
      type TEXT DEFAULT '',
      command TEXT DEFAULT '',
      position INTEGER DEFAULT 0,
      x INTEGER DEFAULT 0,
      y INTEGER DEFAULT 0,
      w INTEGER DEFAULT 1,
      h INTEGER DEFAULT 1,
      title_position INTEGER DEFAULT 0,
      title_color TEXT DEFAULT '#ffffff',
      title_box_color TEXT DEFAULT '',
      color TEXT DEFAULT '#34495e',
      mode TEXT DEFAULT '',
      options TEXT DEFAULT '',
      created_at TEXT,
      updated_at TEXT,
      FOREIGN KEY(board_id) REFERENCES Boards(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ip TEXT NOT NULL UNIQUE,
      name TEXT DEFAULT '',
      access_key TEXT DEFAULT '',
      last_seen_at TEXT,
      default_board_id INTEGER,
      layout_mode TEXT DEFAULT 'all',
      pro_mode INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS Settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);

  // compat-friendly columns for future imports
  ensureColumn(db, 'Boards', 'converted', 'INTEGER DEFAULT 1');
  ensureColumn(db, 'Shortcuts', 'title_position2', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'Shortcuts', 'title_color2', "TEXT DEFAULT '#ffffff'");
  ensureColumn(db, 'Shortcuts', 'title_box_color2', "TEXT DEFAULT ''");
  ensureColumn(db, 'Shortcuts', 'border_color', "TEXT DEFAULT ''");
  ensureColumn(db, 'Shortcuts', 'border_color2', "TEXT DEFAULT ''");
  ensureColumn(db, 'Shortcuts', 'color2', "TEXT DEFAULT ''");
  ensureColumn(db, 'Shortcuts', 'img2', "TEXT DEFAULT ''");
}

function seed(db) {
  const boardCount = db.prepare('SELECT COUNT(*) AS c FROM Boards').get().c;
  if (boardCount === 0) {
    const ts = now();
    const info = db.prepare(`
      INSERT INTO Boards (name, background, width, height, type, order_index, created_at, updated_at, converted)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run('My Board', '#2c3e50', 4, 3, 'buttons', 0, ts, ts);
    const boardId = Number(info.lastInsertRowid);
    const buttons = [
      { title: 'Hello', type: 'command', command: "echo 'Hello from OpenDeck'", x: 0, y: 0, color: '#2980b9' },
      { title: 'Browser', type: 'url', command: 'https://example.com', x: 1, y: 0, color: '#27ae60' },
      { title: 'Files', type: 'dir', command: process.env.HOME || '/', x: 2, y: 0, color: '#8e44ad' },
    ];
    const stmt = db.prepare(`
      INSERT INTO Shortcuts (board_id,title,img,type,command,position,x,y,w,h,title_position,title_color,title_box_color,color,mode,options,created_at,updated_at)
      VALUES (@board_id,@title,'',@type,@command,0,@x,@y,1,1,0,'#ffffff','',@color,'','',@created_at,@updated_at)
    `);
    for (const b of buttons) stmt.run({ ...b, board_id: boardId, created_at: ts, updated_at: ts });
  }

  const version = db.prepare('SELECT value FROM Settings WHERE key = ?').get('protocol.version');
  if (!version) {
    db.prepare('INSERT INTO Settings(key,value) VALUES (?,?)').run('protocol.version', '1.6.0');
    db.prepare('INSERT INTO Settings(key,value) VALUES (?,?)').run('server.name', 'opendeck');
  }
}

function listBoards(db) {
  return db.prepare('SELECT * FROM Boards ORDER BY order_index ASC, id ASC').all();
}

function getBoard(db, id) {
  return db.prepare('SELECT * FROM Boards WHERE id = ?').get(id);
}

function createBoard(db, input) {
  const ts = now();
  const b = {
    name: input.name || 'New Board',
    background: input.background || '#2c3e50',
    width: Number(input.width || 4),
    height: Number(input.height || 3),
    type: input.type || 'buttons',
    order_index: Number(input.order_index || 0),
    created_at: ts,
    updated_at: ts,
  };
  const info = db.prepare(`
    INSERT INTO Boards (name,background,width,height,type,order_index,created_at,updated_at,converted)
    VALUES (@name,@background,@width,@height,@type,@order_index,@created_at,@updated_at,1)
  `).run(b);
  return getBoard(db, Number(info.lastInsertRowid));
}

function updateBoard(db, id, patch) {
  const existing = getBoard(db, id);
  if (!existing) return null;
  const next = {
    ...existing,
    ...patch,
    id: existing.id,
    width: Number(patch.width ?? existing.width),
    height: Number(patch.height ?? existing.height),
    order_index: Number(patch.order_index ?? existing.order_index),
    updated_at: now(),
  };
  db.prepare(`
    UPDATE Boards SET name=@name, background=@background, width=@width, height=@height, type=@type,
      order_index=@order_index, updated_at=@updated_at
    WHERE id=@id
  `).run(next);
  return getBoard(db, id);
}

function deleteBoard(db, id) {
  db.prepare('DELETE FROM Shortcuts WHERE board_id = ?').run(id);
  db.prepare('DELETE FROM Boards WHERE id = ?').run(id);
}

function listShortcuts(db, boardId) {
  return db.prepare('SELECT * FROM Shortcuts WHERE board_id = ? ORDER BY y ASC, x ASC, id ASC').all(boardId);
}

function getShortcut(db, id) {
  return db.prepare('SELECT * FROM Shortcuts WHERE id = ?').get(id);
}

function createShortcut(db, input) {
  const ts = now();
  const s = {
    board_id: Number(input.board_id),
    title: input.title ?? '',
    img: input.img ?? '',
    type: input.type ?? 'command',
    command: input.command ?? '',
    position: Number(input.position ?? 0),
    x: Number(input.x ?? 0),
    y: Number(input.y ?? 0),
    w: Number(input.w ?? 1),
    h: Number(input.h ?? 1),
    title_position: Number(input.title_position ?? 0),
    title_color: input.title_color ?? '#ffffff',
    title_box_color: input.title_box_color ?? '',
    color: input.color ?? '#34495e',
    mode: input.mode ?? '',
    options: input.options ?? '',
    created_at: ts,
    updated_at: ts,
  };
  const info = db.prepare(`
    INSERT INTO Shortcuts
      (board_id,title,img,type,command,position,x,y,w,h,title_position,title_color,title_box_color,color,mode,options,created_at,updated_at)
    VALUES
      (@board_id,@title,@img,@type,@command,@position,@x,@y,@w,@h,@title_position,@title_color,@title_box_color,@color,@mode,@options,@created_at,@updated_at)
  `).run(s);
  return getShortcut(db, Number(info.lastInsertRowid));
}

function updateShortcut(db, id, patch) {
  const existing = getShortcut(db, id);
  if (!existing) return null;
  const next = { ...existing, ...patch, id: existing.id, updated_at: now() };
  for (const k of ['board_id','position','x','y','w','h','title_position']) next[k] = Number(next[k] ?? 0);
  db.prepare(`
    UPDATE Shortcuts SET
      board_id=@board_id, title=@title, img=@img, type=@type, command=@command, position=@position,
      x=@x, y=@y, w=@w, h=@h, title_position=@title_position, title_color=@title_color,
      title_box_color=@title_box_color, color=@color, mode=@mode, options=@options, updated_at=@updated_at
    WHERE id=@id
  `).run(next);
  return getShortcut(db, id);
}

function deleteShortcut(db, id) {
  db.prepare('DELETE FROM Shortcuts WHERE id = ?').run(id);
}

function upsertDevice(db, { ip, accessKey, isPro }) {
  const ts = now();
  const existing = db.prepare('SELECT * FROM Devices WHERE ip = ?').get(ip);
  if (!existing) {
    db.prepare(`
      INSERT INTO Devices (ip, name, access_key, last_seen_at, layout_mode, pro_mode)
      VALUES (?, '', ?, ?, 'all', ?)
    `).run(ip, accessKey || '', ts, isPro ? 1 : 0);
  } else {
    db.prepare(`UPDATE Devices SET access_key=?, last_seen_at=?, pro_mode=? WHERE ip=?`)
      .run(accessKey || existing.access_key || '', ts, isPro ? 1 : existing.pro_mode ? 1 : 0, ip);
  }
  return db.prepare('SELECT * FROM Devices WHERE ip = ?').get(ip);
}

function touchDevice(db, ip) {
  db.prepare('UPDATE Devices SET last_seen_at=? WHERE ip=?').run(now(), ip);
}

function listDevices(db) {
  return db.prepare(`
    SELECT d.*, b.name AS default_board_name
    FROM Devices d
    LEFT JOIN Boards b ON b.id = d.default_board_id
    ORDER BY datetime(d.last_seen_at) DESC, d.id DESC
  `).all();
}

function updateDevice(db, ip, patch) {
  const existing = db.prepare('SELECT * FROM Devices WHERE ip = ?').get(ip);
  if (!existing) return null;
  const next = {
    ...existing,
    ...patch,
    default_board_id: patch.default_board_id === '' || patch.default_board_id === null || patch.default_board_id === undefined
      ? null : Number(patch.default_board_id),
    pro_mode: patch.pro_mode === undefined ? existing.pro_mode : (patch.pro_mode ? 1 : 0),
  };
  db.prepare(`
    UPDATE Devices SET name=@name, default_board_id=@default_board_id, layout_mode=@layout_mode, pro_mode=@pro_mode
    WHERE ip=@ip
  `).run(next);
  return db.prepare('SELECT * FROM Devices WHERE ip = ?').get(ip);
}

function getSetting(db, key, fallback = null) {
  const row = db.prepare('SELECT value FROM Settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function setSetting(db, key, value) {
  db.prepare(`INSERT INTO Settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(key, String(value));
}

module.exports = {
  openDb,
  listBoards,
  getBoard,
  createBoard,
  updateBoard,
  deleteBoard,
  listShortcuts,
  getShortcut,
  createShortcut,
  updateShortcut,
  deleteShortcut,
  upsertDevice,
  touchDevice,
  listDevices,
  updateDevice,
  getSetting,
  setSetting,
};
