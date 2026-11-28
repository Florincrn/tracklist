// SQLite schema & seed. Uses Node's built-in node:sqlite (Node 22.13+), zero runtime dependencies.
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tasks(
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  priority INTEGER NOT NULL DEFAULT 1,
  due TEXT,
  label TEXT,
  parent_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  recurrence TEXT NOT NULL DEFAULT 'none',
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS time_entries(
  id INTEGER PRIMARY KEY,
  task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'focus',
  seconds INTEGER NOT NULL,
  day TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS categories(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  budget REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS transactions(
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('income','expense')),
  amount REAL NOT NULL CHECK(amount > 0),
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  note TEXT,
  date TEXT NOT NULL,
  recurring_id INTEGER
);
CREATE TABLE IF NOT EXISTS recurring(
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('income','expense')),
  amount REAL NOT NULL CHECK(amount > 0),
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  note TEXT,
  day INTEGER NOT NULL DEFAULT 1,
  last_month TEXT
);
CREATE TABLE IF NOT EXISTS goals(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  target REAL NOT NULL,
  saved REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS videos(
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  hook TEXT,
  script TEXT,
  status TEXT NOT NULL DEFAULT 'idea',
  platform TEXT NOT NULL DEFAULT 'both',
  caption TEXT,
  duration INTEGER,
  notes TEXT,
  date TEXT,
  ck_film INTEGER NOT NULL DEFAULT 0,
  ck_edit INTEGER NOT NULL DEFAULT 0,
  ck_thumb INTEGER NOT NULL DEFAULT 0,
  ck_caption INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS habits(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS habit_logs(
  habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  PRIMARY KEY(habit_id, day)
);
CREATE TABLE IF NOT EXISTS settings(
  key TEXT PRIMARY KEY,
  value TEXT
);
`;

const DEFAULT_CATEGORIES = ['Food & Groceries', 'Subscriptions', 'Transport', 'Rent & Utilities'];

function open(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  // Migrations for databases created by older versions
  const taskCols = db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name);
  if (!taskCols.includes('spawned')) db.exec('ALTER TABLE tasks ADD COLUMN spawned INTEGER NOT NULL DEFAULT 0');
  seed(db);
  return db;
}

// Seed default expense categories only when none exist
function seed(db) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM categories').get();
  if (n === 0) {
    const ins = db.prepare('INSERT INTO categories(name) VALUES (?)');
    DEFAULT_CATEGORIES.forEach((c) => ins.run(c));
  }
}

// Local calendar date YYYY-MM-DD (not UTC)
function localDate(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days));
}

// Generates due recurring transactions for the current month and catches up missed months
// (from last_month + 1 through today). Newly added rules start in the current month.
function runRecurring(db, now = new Date()) {
  const today = localDate(now);
  const month = today.slice(0, 7);
  const nextMonth = (ym) => {
    const [y, m] = ym.split('-').map(Number);
    return localDate(new Date(y, m, 1)).slice(0, 7);
  };
  const due = db.prepare('SELECT * FROM recurring WHERE last_month IS NULL OR last_month < ?').all(month);
  const ins = db.prepare('INSERT INTO transactions(type,amount,category_id,note,date,recurring_id) VALUES (?,?,?,?,?,?)');
  const mark = db.prepare('UPDATE recurring SET last_month = ? WHERE id = ?');
  for (const r of due) {
    let ym = r.last_month ? nextMonth(r.last_month) : month;
    while (ym <= month) {
      const [y, m] = ym.split('-').map(Number);
      const day = Math.max(1, Math.min(r.day, new Date(y, m, 0).getDate()));
      const date = `${ym}-${String(day).padStart(2, '0')}`;
      if (date > today) break;
      ins.run(r.type, r.amount, r.category_id, r.note, date, r.id);
      mark.run(ym, r.id);
      ym = nextMonth(ym);
    }
  }
}

module.exports = { open, seed, localDate, addDays, runRecurring };
