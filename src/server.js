// Local HTTP server: JSON API + static assets. Binds strictly to 127.0.0.1.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { open, seed, localDate, addDays, runRecurring } = require('./db');
const { exportAll, importAll, wipe } = require('./data');
const { backup, list: listBackups } = require('./backup');

const PORT = Number(process.env.PORT) || 4321;
const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const URL_SELF = `http://localhost:${PORT}`;
// When TRACKLIST_DB is set (tests/demo), backups stay next to that DB instead of data/
const BACKUPS = process.env.TRACKLIST_DB ? path.join(path.dirname(process.env.TRACKLIST_DB), 'backups') : path.join(DATA, 'backups');

fs.mkdirSync(DATA, { recursive: true });
const db = open(process.env.TRACKLIST_DB || path.join(DATA, 'tracklist.db'));

// Allowed fields per table. "!" = required, "?" = nullable
const FIELDS = {
  tasks: { title: 'str!', done: 'bool', priority: 'int', due: 'date?', label: 'str?', parent_id: 'int?', recurrence: 'enum:none,daily,weekly' },
  time_entries: { task_id: 'int?', kind: 'enum:focus,stopwatch', seconds: 'posint!', day: 'date!' },
  categories: { name: 'str!', budget: 'nneg' },
  transactions: { type: 'enum!:income,expense', amount: 'pos!', category_id: 'int?', note: 'str?', date: 'date!' },
  recurring: { type: 'enum!:income,expense', amount: 'pos!', category_id: 'int?', note: 'str?', day: 'day' },
  goals: { name: 'str!', target: 'pos!', saved: 'nneg' },
  videos: {
    title: 'str!', hook: 'str?', script: 'str?', status: 'enum:idea,script,filmed,edited,posted',
    platform: 'enum:tiktok,reels,both', caption: 'str?', duration: 'posint?', notes: 'str?', date: 'date?',
    ck_film: 'bool', ck_edit: 'bool', ck_thumb: 'bool', ck_caption: 'bool',
  },
  habits: { name: 'str!' },
};

// Allowed numeric settings and their upper bounds (minimum 1)
const LIMITS = { pomo_focus: 180, pomo_break: 60, pomo_long: 90, pomo_every: 12 };
const CURRENCIES = ['USD', 'EUR', 'GBP', 'RON'];

// Extra columns allowed only during JSON import (ids, timestamps, flags)
const IMPORT_EXTRA = {
  tasks: { id: 'posint!', completed_at: 'ts?', created_at: 'ts?', spawned: 'bool' },
  time_entries: { id: 'posint!', created_at: 'ts?' },
  categories: { id: 'posint!' },
  transactions: { id: 'posint!', recurring_id: 'int?' },
  recurring: { id: 'posint!', last_month: 'month?' },
  goals: { id: 'posint!' },
  videos: { id: 'posint!', created_at: 'ts?' },
  habits: { id: 'posint!', created_at: 'ts?' },
  habit_logs: { habit_id: 'posint!', day: 'date!' },
};

class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

function coerce(key, rule, v) {
  const nullable = rule.includes('?');
  if (v === null || v === undefined || v === '') {
    if (nullable) return null;
    throw new HttpError(400, `Field "${key}" is required`);
  }
  const base = rule.replace(/[!?]/g, '');
  if (base === 'str') {
    const s = String(v).trim();
    if (!s && !nullable) throw new HttpError(400, `Field "${key}" cannot be empty`);
    return s.slice(0, 100000) || null;
  }
  if (base === 'bool') return v ? 1 : 0;
  // int, posint (>0), day (1-31), num, pos (>0, 2 decimals), nneg (>=0, 2 decimals)
  if (['int', 'posint', 'day', 'num', 'pos', 'nneg'].includes(base)) {
    const n = Number(v);
    if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw new HttpError(400, `Field "${key}" must be a valid number`);
    const isInt = ['int', 'posint', 'day'].includes(base);
    const r = isInt ? Math.round(n) : Math.round(n * 100) / 100;
    if ((base === 'pos' || base === 'posint') && r <= 0) throw new HttpError(400, `Field "${key}" must be greater than 0`);
    if (base === 'nneg' && r < 0) throw new HttpError(400, `Field "${key}" cannot be negative`);
    if (base === 'day' && (r < 1 || r > 31)) throw new HttpError(400, 'Day of month must be between 1 and 31');
    return r;
  }
  if (base === 'date') {
    const s = String(v);
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(s) && (() => {
      const [y, m, d] = s.split('-').map(Number);
      return localDate(new Date(y, m - 1, d)) === s;
    })();
    if (!ok) throw new HttpError(400, `Invalid date for "${key}"`);
    return s;
  }
  if (base === 'ts') {
    const s = String(v);
    if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z?$/.test(s)) throw new HttpError(400, `Invalid timestamp for "${key}"`);
    return s;
  }
  if (base === 'month') {
    const s = String(v);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw new HttpError(400, `Invalid month for "${key}"`);
    return s;
  }
  if (base.startsWith('enum')) {
    const opts = base.split(':')[1].split(',');
    if (!opts.includes(v)) throw new HttpError(400, `Invalid value for "${key}"`);
    return v;
  }
  return v;
}

function clean(table, body, partial) {
  const spec = FIELDS[table];
  const out = {};
  for (const [key, rule] of Object.entries(spec)) {
    if (key in body) out[key] = coerce(key, rule, body[key]);
    else if (!partial && rule.includes('!')) throw new HttpError(400, `Field "${key}" is required`);
  }
  if (!Object.keys(out).length) throw new HttpError(400, 'Nothing to save');
  return out;
}

function cleanSetting(key, value) {
  if (key === 'currency') {
    const code = String(value).toUpperCase();
    if (!CURRENCIES.includes(code)) throw new HttpError(400, `Unsupported currency: ${value}`);
    return [key, code];
  }
  const max = LIMITS[key];
  if (!max) throw new HttpError(400, `Unknown setting: ${key}`);
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new HttpError(400, `Invalid value for ${key} (1-${max})`);
  return [key, String(n)];
}

// Validates a row from an imported JSON file using the same rules as the API. null = skip row.
function cleanImportRow(table, row) {
  if (table === 'settings') {
    if (row.key !== 'currency' && !LIMITS[row.key]) return null; // ignore unknown settings
    const [key, value] = cleanSetting(row.key, row.value);
    return { key, value };
  }
  const spec = { ...(FIELDS[table] || {}), ...IMPORT_EXTRA[table] };
  const out = {};
  for (const [key, rule] of Object.entries(spec)) {
    if (key in row) out[key] = coerce(key, rule, row[key]);
    else if (rule.includes('!')) throw new HttpError(400, `Field "${key}" is required`);
  }
  return out;
}

function insert(table, row) {
  const keys = Object.keys(row);
  const sql = `INSERT INTO ${table}(${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`;
  const r = db.prepare(sql).run(...keys.map((k) => row[k]));
  return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(r.lastInsertRowid);
}

function update(table, id, row) {
  const keys = Object.keys(row);
  db.prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
    .run(...keys.map((k) => row[k]), id);
  return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
}

// Completing a task sets completed_at and spawns the next occurrence for recurring tasks
function patchTask(id, row) {
  const before = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!before) throw new HttpError(404, 'Task not found');
  if ('done' in row) row.completed_at = row.done ? new Date().toISOString() : null;
  const after = update('tasks', id, row);
  // spawned = next occurrence was already created (uncheck + recheck won't duplicate)
  if (row.done && !before.done && !before.spawned && after.recurrence !== 'none' && !after.parent_id) {
    const step = after.recurrence === 'daily' ? 1 : 7;
    const base = after.due && after.due > localDate() ? after.due : localDate();
    insert('tasks', {
      title: after.title, priority: after.priority, label: after.label,
      recurrence: after.recurrence, due: addDays(base, step),
    });
    db.prepare('UPDATE tasks SET spawned = 1 WHERE id = ?').run(id);
  }
  return after;
}

function state() {
  runRecurring(db);
  const all = (sql) => db.prepare(sql).all();
  const settings = Object.fromEntries(all('SELECT key, value FROM settings').map((r) => [r.key, r.value]));
  return {
    today: localDate(),
    tasks: all('SELECT * FROM tasks ORDER BY done, priority DESC, due IS NULL, due, id'),
    time: all('SELECT * FROM time_entries ORDER BY id DESC'),
    categories: all('SELECT * FROM categories ORDER BY id'),
    transactions: all('SELECT * FROM transactions ORDER BY date DESC, id DESC'),
    recurring: all('SELECT * FROM recurring ORDER BY day'),
    goals: all('SELECT * FROM goals ORDER BY id'),
    videos: all('SELECT * FROM videos ORDER BY date IS NULL, date, id'),
    habits: all('SELECT * FROM habits ORDER BY id'),
    habitLogs: all('SELECT * FROM habit_logs'),
    settings,
  };
}

async function readBody(req, limit = 1_000_000) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, 'Request body too large');
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error();
    return v;
  } catch { throw new HttpError(400, 'Invalid JSON'); }
}

async function api(req, res, parts) {
  const [table, idRaw] = parts;
  const m = req.method;
  if (m !== 'GET') {
    const origin = req.headers.origin;
    if (origin && origin !== URL_SELF && origin !== `http://127.0.0.1:${PORT}`) throw new HttpError(403, 'Origin not allowed');
  }
  if (table === 'state' && m === 'GET') return state();
  if (table === 'settings' && m === 'PUT') {
    const body = await readBody(req);
    const rows = Object.entries(body).map(([k, v]) => cleanSetting(k, v));
    const up = db.prepare('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    for (const [k, v] of rows) up.run(k, v);
    return { ok: true };
  }
  if (table === 'habit_logs' && idRaw === 'toggle' && m === 'POST') {
    const body = await readBody(req);
    const habitId = coerce('habit_id', 'int!', body.habit_id);
    const day = coerce('day', 'date!', body.day);
    if (!db.prepare('SELECT 1 FROM habits WHERE id = ?').get(habitId)) throw new HttpError(404, 'Habit not found');
    const del = db.prepare('DELETE FROM habit_logs WHERE habit_id = ? AND day = ?').run(habitId, day);
    if (!del.changes) db.prepare('INSERT INTO habit_logs(habit_id, day) VALUES (?, ?)').run(habitId, day);
    return { done: !del.changes };
  }
  if (table === 'export' && m === 'GET') return exportAll(db);
  if (table === 'import' && m === 'POST') {
    const payload = await readBody(req, 20_000_000);
    const safety = backup(db, BACKUPS, { force: true, tag: 'before-import' });
    return { imported: importAll(db, payload, cleanImportRow), backup: safety };
  }
  if (table === 'wipe' && m === 'POST') {
    const { module } = await readBody(req);
    const safety = backup(db, BACKUPS, { force: true, tag: `before-wipe-${module}` });
    return { ...wipe(db, module, seed), backup: safety };
  }
  if (table === 'backups' && m === 'GET') return { dir: BACKUPS, files: listBackups(BACKUPS) };
  if (table === 'backups' && m === 'POST') return { name: backup(db, BACKUPS, { force: true }) };
  if (!FIELDS[table]) throw new HttpError(404, 'Route not found');
  const id = idRaw ? Number(idRaw) : null;
  if (idRaw && !Number.isInteger(id)) throw new HttpError(400, 'Invalid ID');

  if (m === 'POST' && !id) {
    const row = insert(table, clean(table, await readBody(req), false));
    if (table === 'recurring') runRecurring(db);
    return row;
  }
  if (m === 'PATCH' && id) {
    const row = clean(table, await readBody(req), true);
    if (table === 'tasks') return patchTask(id, row);
    const out = update(table, id, row);
    if (!out) throw new HttpError(404, 'Not found');
    return out;
  }
  if (m === 'DELETE' && id) {
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    return { ok: true };
  }
  throw new HttpError(405, 'Method not allowed');
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

function serveStatic(req, res, pathname) {
  if (pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
  let rel;
  try { rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, ''); } catch {
    res.writeHead(400); return res.end();
  }
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

// Map SQLite constraint violations to clean 4xx errors instead of 500
function sqlStatus(e) {
  if (/UNIQUE/.test(e.message)) return [409, 'An item with that name already exists'];
  if (/FOREIGN KEY/.test(e.message)) return [400, 'Referenced record does not exist'];
  if (/CHECK|NOT NULL/.test(e.message)) return [400, 'Invalid data'];
  return null;
}

process.on('uncaughtException', (e) => console.error('Uncaught error:', e));

const server = http.createServer(async (req, res) => {
  // DNS rebinding protection: accept only local Host headers
  const host = req.headers.host;
  if (host !== `localhost:${PORT}` && host !== `127.0.0.1:${PORT}`) { res.writeHead(421); return res.end(); }
  let pathname;
  try { ({ pathname } = new URL(req.url, URL_SELF)); } catch { res.writeHead(400); return res.end(); }
  if (!pathname.startsWith('/api/')) return serveStatic(req, res, pathname);
  try {
    const out = await api(req, res, pathname.slice(5).split('/').filter(Boolean));
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(out));
  } catch (e) {
    const mapped = !e.status && sqlStatus(e);
    if (mapped) [e.status, e.message] = mapped;
    const status = e.status || 500;
    if (status === 500) console.error(e);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: status === 500 ? 'Internal server error' : e.message }));
  }
});

function openBrowser() {
  if (!process.argv.includes('--open')) return;
  if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '', URL_SELF]);
  else if (process.platform === 'darwin') execFile('open', [URL_SELF]);
  else execFile('xdg-open', [URL_SELF], () => {});
}

server.on('error', (e) => {
  // Already running: just open the browser tab
  if (e.code === 'EADDRINUSE') { openBrowser(); setTimeout(() => process.exit(0), 500); return; }
  throw e;
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Tracklist is running at ${URL_SELF}  (close this window to stop)`);
  openBrowser();
  // Daily backup on startup and hourly check
  const daily = () => { try { const n = backup(db, BACKUPS); if (n) console.log(`Backup created: ${n}`); } catch (e) { console.error('Backup failed:', e.message); } };
  if (!process.env.TRACKLIST_DB) { daily(); setInterval(daily, 3600000); }
});
