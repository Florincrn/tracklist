// JSON export/import and per-module wipe helpers.
const TABLES = ['categories', 'tasks', 'time_entries', 'transactions', 'recurring', 'goals', 'videos', 'habits', 'habit_logs', 'settings'];

// Tables cleared per module (categories stay intact on Finance wipe; only reset on "all")
const MODULES = {
  tasks: ['tasks'],
  timer: ['time_entries'],
  finance: ['transactions', 'recurring', 'goals'],
  content: ['videos'],
  habits: ['habit_logs', 'habits'],
  all: ['habit_logs', 'habits', 'videos', 'time_entries', 'tasks', 'transactions', 'recurring', 'goals', 'categories', 'settings'],
};

function exportAll(db) {
  const data = {};
  for (const t of TABLES) data[t] = db.prepare(`SELECT * FROM ${t}`).all();
  return { app: 'tracklist', version: 1, exported_at: new Date().toISOString(), data };
}

function columns(db, table) {
  return db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
}

// Replaces all database data inside one atomic transaction (all-or-nothing).
// cleanRow(table, row) validates each row with the same rules as the API; returning null skips the row.
function importAll(db, payload, cleanRow) {
  if (!payload || payload.app !== 'tracklist' || typeof payload.data !== 'object') {
    throw Object.assign(new Error('This file is not a valid Tracklist export'), { status: 400 });
  }
  const counts = {};
  db.exec('PRAGMA foreign_keys = OFF; BEGIN');
  try {
    for (const t of [...TABLES].reverse()) db.exec(`DELETE FROM ${t}`);
    for (const t of TABLES) {
      const rows = Array.isArray(payload.data[t]) ? payload.data[t] : [];
      const cols = columns(db, t);
      for (const [i, raw] of rows.entries()) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
        let row;
        try {
          row = cleanRow(t, raw);
        } catch (e) {
          throw Object.assign(new Error(`${t}, row ${i + 1}: ${e.message}`), { status: 400 });
        }
        if (!row) continue;
        const keys = Object.keys(row).filter((k) => cols.includes(k));
        if (!keys.length) continue;
        db.prepare(`INSERT INTO ${t}(${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`)
          .run(...keys.map((k) => row[k]));
      }
      counts[t] = rows.length;
    }
    const bad = db.prepare('PRAGMA foreign_key_check').all();
    if (bad.length) throw Object.assign(new Error('Inconsistent export file (broken references)'), { status: 400 });
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    if (!e.status) Object.assign(e, { status: 400, message: `Import failed: ${e.message}` });
    throw e;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  return counts;
}

function wipe(db, module, seed) {
  const tables = MODULES[module];
  if (!tables) throw Object.assign(new Error('Unknown module'), { status: 400 });
  db.exec('BEGIN');
  try {
    for (const t of tables) db.exec(`DELETE FROM ${t}`);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  if (module === 'all') seed(db);
  return { wiped: tables };
}

module.exports = { exportAll, importAll, wipe, MODULES };
