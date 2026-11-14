// Backup al bazei de date (VACUUM INTO = copie consistenta).
// Zilnice: tracklist-YYYY-MM-DD.db (ultimele 7). De siguranta, inainte de stergere/import:
// tracklist-YYYY-MM-DD_HHMMSS_<motiv>.db (ultimele 10).
const fs = require('fs');
const path = require('path');
const { localDate } = require('./db');

const KEEP_DAILY = 7;
const KEEP_SAFETY = 10;
const DAILY = /^tracklist-\d{4}-\d{2}-\d{2}\.db$/;
const SAFETY = /^tracklist-\d{4}-\d{2}-\d{2}_\d{6}_[a-z0-9-]+\.db$/;

function list(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => DAILY.test(f) || SAFETY.test(f))
    .sort()
    .reverse()
    .map((name) => ({ name, size: fs.statSync(path.join(dir, name)).size }));
}

function backup(db, dir, { force = false, tag = null } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  let name = `tracklist-${localDate()}.db`;
  if (tag) {
    const t = new Date();
    const hms = [t.getHours(), t.getMinutes(), t.getSeconds()].map((x) => String(x).padStart(2, '0')).join('');
    name = `tracklist-${localDate()}_${hms}_${String(tag).toLowerCase().replace(/[^a-z0-9-]/g, '-')}.db`;
  }
  const file = path.join(dir, name);
  if (fs.existsSync(file)) {
    if (!force) return null;
    fs.unlinkSync(file);
  }
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const all = list(dir);
  all.filter((f) => DAILY.test(f.name)).slice(KEEP_DAILY).forEach((f) => fs.unlinkSync(path.join(dir, f.name)));
  all.filter((f) => SAFETY.test(f.name)).slice(KEEP_SAFETY).forEach((f) => fs.unlinkSync(path.join(dir, f.name)));
  return name;
}

module.exports = { backup, list };
