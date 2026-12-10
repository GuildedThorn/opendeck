const PRO_ACCESS_KEY = 'DCKBRD_PRO_1_3_0';

function parseBoolish(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v === '1' || v.toLowerCase() === 'true';
  return false;
}

function toClientShortcut(row) {
  // Keep observed fields; include extra fields harmlessly.
  return {
    id: row.id,
    board_id: row.board_id,
    title: row.title ?? '',
    img: row.img ?? '',
    type: row.type ?? '',
    command: row.command ?? '',
    position: Number(row.position ?? 0),
    title_position: Number(row.title_position ?? 0),
    title_color: row.title_color ?? '#ffffff',
    title_box_color: row.title_box_color ?? '',
    // extras (desktop app carries similar props; harmless if ignored)
    x: Number(row.x ?? 0),
    y: Number(row.y ?? 0),
    w: Number(row.w ?? 1),
    h: Number(row.h ?? 1),
    color: row.color ?? '',
    mode: row.mode ?? '',
    options: row.options ?? '',
  };
}

function mapMacroButtons(shortcuts, width, height) {
  const placed = [];
  const occupied = (x, y) => shortcuts.some((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!occupied(x, y)) placed.push({ id: null, x, y, w: 1, h: 1 });
    }
  }
  const mapped = shortcuts.map((s) => toClientShortcut(s));
  return [...mapped, ...placed].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
}

function shapeBoardForClient(board, shortcuts, { pro = false } = {}) {
  const width = Number(board.width || 4);
  const height = Number(board.height || 3);
  const limitW = pro ? width : Math.min(width, 4);
  const limitH = pro ? height : Math.min(height, 3);

  let shaped = mapMacroButtons(shortcuts, width, height)
    .filter((s) => s.x < limitW && s.y < limitH)
    .map((s) => {
      const out = { ...s };
      if (!pro) {
        if (out.x + out.w - 1 >= 4) out.w = Math.max(1, 4 - out.x);
        if (out.y + out.h - 1 >= 3) out.h = Math.max(1, 3 - out.y);
      }
      return out;
    });

  return {
    id: board.id,
    name: board.name,
    background: board.background || '#2c3e50',
    width,
    height,
    type: board.type || 'buttons',
    order: Number(board.order_index ?? 0),
    staggered: true,
    shortcuts: shaped,
  };
}

function shapeBoardsForClient(boards, shortcutsByBoardId, opts) {
  return boards.map((b) => shapeBoardForClient(b, shortcutsByBoardId.get(b.id) || [], opts));
}

function isProAccessKey(accessKey) {
  return accessKey === PRO_ACCESS_KEY;
}

function normalizeExecPayload(payload) {
  // Mobile observed: {id, isTapStart} for exec_shortcut, {id, value} for exec_slider
  if (typeof payload === 'number' || typeof payload === 'string') {
    return { id: Number(payload) };
  }
  if (!payload || typeof payload !== 'object') return {};
  return {
    id: payload.id !== undefined ? Number(payload.id) : undefined,
    isTapStart: parseBoolish(payload.isTapStart),
    value: payload.value,
    ...payload,
  };
}

module.exports = {
  PRO_ACCESS_KEY,
  isProAccessKey,
  shapeBoardForClient,
  shapeBoardsForClient,
  normalizeExecPayload,
};
