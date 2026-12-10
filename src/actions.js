const { spawn } = require('child_process');
const os = require('os');

function runShell(command, opts = {}) {
  if (!command || typeof command !== 'string') return { ok: false, error: 'empty command' };
  const shell = process.env.SHELL || (os.platform() === 'win32' ? 'cmd.exe' : '/bin/sh');
  const args = os.platform() === 'win32' ? ['/c', command] : ['-lc', command];
  const child = spawn(shell, args, {
    detached: true,
    stdio: 'ignore',
    env: process.env,
    ...opts,
  });
  child.unref();
  return { ok: true, pid: child.pid };
}

function openPathOrUrl(target) {
  if (!target) return { ok: false, error: 'empty target' };
  const p = os.platform();
  if (p === 'linux') return runShell(`xdg-open ${shQuote(target)}`);
  if (p === 'darwin') return runShell(`open ${shQuote(target)}`);
  if (p === 'win32') return runShell(`start "" ${shQuote(target)}`);
  return { ok: false, error: `unsupported platform ${p}` };
}

function shQuote(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runAction(action, ctx) {
  const type = action?.type || '';
  const command = action?.command ?? '';
  const options = action?.options ?? '';

  switch (type) {
    case 'url':
      return openPathOrUrl(String(command));
    case 'dir':
    case 'file':
    case 'app':
      return openPathOrUrl(String(command));
    case 'command':
    case 'shell':
      return runShell(String(command));
    case 'type': {
      // Minimal Linux support via ydotool/wtype/xdotool if present; best-effort.
      const text = String(command);
      const attempts = [
        `printf %s ${shQuote(text)} | wl-copy`,
        `xdotool type --clearmodifiers -- ${shQuote(text)}`,
        `wtype -- ${shQuote(text)}`,
        `ydotool type -- ${shQuote(text)}`,
      ];
      for (const cmd of attempts) {
        const r = runShell(cmd);
        if (r.ok) return { ok: true, via: 'shell', cmd };
      }
      return { ok: false, error: 'no typing backend found' };
    }
    case 'multiaction': {
      let steps = [];
      try { steps = JSON.parse(String(command) || '[]'); } catch { return { ok: false, error: 'invalid multiaction json' }; }
      for (const step of steps) {
        if (step?.type === 'delay') {
          const ms = Number(step.command || step.delay || 0);
          await sleep(Number.isFinite(ms) ? ms : 0);
          continue;
        }
        if (step?.type === 'board') {
          const boardId = safeJson(step.command)?.id;
          if (boardId && ctx?.emitToSocket) ctx.emitToSocket('change_board', { boardId: Number(boardId) });
          continue;
        }
        await runAction(step, ctx);
      }
      return { ok: true, steps: steps.length };
    }
    case 'board': {
      const id = safeJson(command)?.id ?? command;
      if (ctx?.emitToSocket) ctx.emitToSocket('change_board', { boardId: Number(id) });
      return { ok: true, boardId: Number(id) };
    }
    case 'delay':
      await sleep(Number(command) || 0);
      return { ok: true };
    default:
      // Unknown action: log only (safe default)
      console.warn('[opendeck] unhandled action type:', type, { command, options });
      return { ok: false, unhandled: type };
  }
}

function safeJson(v) {
  try { return JSON.parse(v); } catch { return null; }
}

module.exports = { runAction, runShell, openPathOrUrl };
