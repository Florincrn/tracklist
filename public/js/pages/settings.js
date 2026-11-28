// Settings: Pomodoro intervals, currency, notifications, categories, backups, JSON export/import, and module wipes.
import { S, api, refresh, mutate, esc, icon, money, setting, toast, openModal, confirmModal, today, optionList, currencyCode } from '../core.js';
import { catIcon, catColor } from '../finance-data.js';

const CURRENCIES = [
  ['USD', 'USD ($) — US Dollar'],
  ['EUR', 'EUR (€) — Euro'],
  ['GBP', 'GBP (£) — British Pound'],
  ['RON', 'RON — Romanian Leu'],
];

const WIPE = [
  ['tasks', 'Tasks', 'All tasks and subtasks'],
  ['timer', 'Timer', 'All logged focus and stopwatch sessions'],
  ['finance', 'Finance', 'Transactions, recurring rules, and goals (categories are kept)'],
  ['content', 'Content', 'All video cards, scripts, and checklists'],
  ['habits', 'Habits', 'All habits and check-in history'],
];

async function afterDataChange(msg) {
  await refresh();
  S.rerender();
  toast(msg);
}

async function exportJson() {
  try {
    const data = await api('GET', '/api/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tracklist-export-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Export downloaded');
  } catch (e) { toast(e.message, 'error'); }
}

async function importJson(file) {
  let payload;
  try { payload = JSON.parse(await file.text()); } catch { return toast('This file is not valid JSON', 'error'); }
  if (payload?.app !== 'tracklist') return toast('This file is not a valid Tracklist export', 'error');
  const n = Object.values(payload.data || {}).reduce((s, rows) => s + (Array.isArray(rows) ? rows.length : 0), 0);
  if (!await confirmModal('Import data?', `This file contains ${n} records (exported ${String(payload.exported_at || '').slice(0, 10)}). Current data will be replaced after an automatic safety backup.`, 'Import')) return;
  try {
    await api('POST', '/api/import', payload);
    await afterDataChange('Import complete');
  } catch (e) { toast(e.message, 'error'); }
}

async function wipeModule(module, label) {
  if (!await confirmModal(`Clear ${label}?`, `All records in ${label} will be removed. An automatic safety backup is created first.`, 'Clear')) return;
  try {
    await api('POST', '/api/wipe', { module });
    await afterDataChange(`${label} cleared`);
  } catch (e) { toast(e.message, 'error'); }
}

function resetAll() {
  openModal({
    title: 'Full factory reset',
    fields: `<p class="muted" style="margin:0 0 14px">This removes <b>all</b> data in Tracklist. A safety backup is saved automatically beforehand so you can restore anytime.</p>
      <div class="field"><label for="r-c">Type RESET to confirm</label><input class="input" id="r-c" name="confirm" autocomplete="off"></div>`,
    submit: 'Delete everything',
    onSubmit: async (f) => {
      if (f.confirm.trim().toUpperCase() !== 'RESET') throw new Error('Type RESET to confirm');
      await api('POST', '/api/wipe', { module: 'all' });
      await afterDataChange('All data cleared');
    },
  });
}

export function render() {
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const num = (key, label, def, max) => `
    <div class="field"><label for="s-${key}">${label}</label>
      <input class="input num" id="s-${key}" name="${key}" type="number" min="1" max="${max}" value="${esc(setting(key, def))}"></div>`;
  return `
  <div class="page-head"><div><h1>Settings</h1></div></div>
  <div class="grid split">
    <div class="stack">
      <form class="card" data-pomo>
        <div class="card-head"><h2>Pomodoro</h2></div>
        <div class="form-grid">
          ${num('pomo_focus', 'Focus (minutes)', 25, 180)}
          ${num('pomo_break', 'Short break (minutes)', 5, 60)}
          ${num('pomo_long', 'Long break (minutes)', 15, 90)}
          ${num('pomo_every', 'Long break after (sessions)', 4, 12)}
        </div>
        <div class="foot" style="display:flex;justify-content:flex-end;margin-top:16px"><button class="btn btn-primary" type="submit">Save</button></div>
      </form>
      <div class="card">
        <div class="card-head"><h2>Display currency</h2></div>
        <div class="field">
          <label for="s-currency">Currency used across Finance and Today</label>
          <select class="input" id="s-currency" data-currency>${optionList(CURRENCIES, currencyCode())}</select>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Notifications</h2></div>
        <p class="muted" style="margin:0 0 12px">Play a chime and show a desktop notification whenever a focus or break timer finishes.</p>
        ${notif === 'granted' ? `<span class="chip good">${icon('check')}Notifications enabled</span>`
          : notif === 'denied' ? `<span class="chip bad">Blocked in browser</span>`
          : notif === 'unsupported' ? '<span class="chip">Not supported</span>'
          : `<button class="btn" data-act="notif">${icon('bell')}Allow notifications</button>`}
      </div>
      <div class="card">
        <div class="card-head"><h2>Backups</h2><button class="btn btn-sm" data-act="backup">${icon('database')}Back up now</button></div>
        <p class="muted" style="margin:0 0 10px">One consistent SQLite backup is created automatically each day (latest 7 kept). To restore, stop Tracklist and copy any backup over <code>data/tracklist.db</code>.</p>
        <div data-backups class="list"><div class="muted">Loading...</div></div>
      </div>
    </div>
    <div class="stack">
      ${categoriesCard()}
      <div class="card">
        <div class="card-head"><h2>Data export & import</h2></div>
        <p class="muted" style="margin:0 0 12px">Export your entire workspace to a single portable JSON file or restore it on another machine. Importing replaces current data after saving a safety backup.</p>
        <div class="actions">
          <button class="btn" data-act="export">${icon('download-simple')}Export JSON</button>
          <button class="btn" data-act="import">${icon('upload-simple')}Import JSON</button>
          <input type="file" accept="application/json,.json" data-import-file hidden>
        </div>
      </div>
      <div class="card danger-zone">
        <div class="card-head"><h2>Clear data</h2></div>
        <p class="muted" style="margin:0 0 12px">An automatic safety backup is created before any clear or reset action.</p>
        <div class="wipe-grid">
          ${WIPE.map(([k, l, d]) => `
            <div class="wipe-row"><div><b>${l}</b><div class="muted" style="font-size:12.5px">${d}</div></div>
              <button class="btn btn-sm" data-wipe="${k}">${icon('trash')}Clear</button></div>`).join('')}
        </div>
        <div class="wipe-row" style="margin-top:14px;border-top:1px solid var(--line-soft);padding-top:14px">
          <div><b class="bad">Full factory reset</b><div class="muted" style="font-size:12.5px">Delete everything and start fresh with default categories.</div></div>
          <button class="btn btn-sm btn-danger" data-act="reset-all">${icon('warning')}Reset</button>
        </div>
      </div>
    </div>
  </div>`;
}

function categoriesCard() {
  return `
    <div class="card">
      <div class="card-head"><h2>Expense categories</h2><button class="btn btn-sm" data-act="new-cat">${icon('plus')}Category</button></div>
      <div class="list">${S.data.categories.map((c) => `
        <div class="row" data-cat="${c.id}">
          <span class="tx-icon" style="color:${catColor(c.id)}">${icon(catIcon(c.name))}</span>
          <div class="grow"><div class="title">${esc(c.name)}</div><div class="meta">${c.budget > 0 ? `Budget ${money(c.budget)} / month` : 'No budget limit'}</div></div>
          <div class="row-actions">
            <button class="icon-btn" data-act="edit-cat" title="Edit">${icon('pencil-simple')}</button>
            <button class="icon-btn danger" data-act="del-cat" title="Delete">${icon('trash')}</button>
          </div>
        </div>`).join('')}</div>
    </div>`;
}

function catModal(c = {}) {
  const cur = currencyCode();
  openModal({
    title: c.id ? 'Edit category' : 'New category',
    fields: `<div class="form-grid">
      <div class="field"><label for="c-n">Name</label><input class="input" id="c-n" name="name" maxlength="60" value="${esc(c.name || '')}"></div>
      <div class="field"><label for="c-b">Monthly budget (${esc(cur)})</label><input class="input num" id="c-b" name="budget" type="number" min="0" step="1" value="${Number(c.budget) || ''}" placeholder="0 = no limit"></div></div>`,
    onSubmit: (f) => {
      if (!f.name.trim()) throw new Error('Enter a category name');
      const body = { name: f.name, budget: Number(f.budget) || 0 };
      return c.id ? mutate('PATCH', `/api/categories/${c.id}`, body) : mutate('POST', '/api/categories', body);
    },
  });
}

async function loadBackups(root) {
  const box = root.querySelector('[data-backups]');
  try {
    const { dir, files } = await api('GET', '/api/backups');
    box.innerHTML = `<div class="faint" style="font-size:12px;margin-bottom:6px;word-break:break-all">${esc(dir)}</div>` +
      (files.length ? files.map((f) => `<div class="row"><span class="grow num">${esc(f.name)}</span><span class="muted num">${(f.size / 1024).toFixed(0)} KB</span></div>`).join('')
        : '<div class="muted">No backups yet.</div>');
  } catch (e) { box.textContent = e.message; }
}

export function bind(root) {
  loadBackups(root);
  root.querySelector('[data-currency]').addEventListener('change', async (e) => {
    try {
      await api('PUT', '/api/settings', { currency: e.target.value });
      await afterDataChange(`Currency set to ${e.target.value}`);
    } catch (ex) { toast(ex.message, 'error'); }
  });
  root.querySelector('[data-import-file]').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) importJson(f);
  });
  root.querySelector('[data-pomo]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    for (const [, v] of Object.entries(f)) {
      if (!(Number(v) >= 1)) return toast('Values must be at least 1', 'error');
    }
    try {
      await api('PUT', '/api/settings', f);
      await refresh();
      S.rerender();
      toast('Saved');
    } catch (ex) { toast(ex.message, 'error'); }
  });
  root.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    const c = S.data.categories.find((x) => x.id === Number(e.target.closest('[data-cat]')?.dataset.cat));
    if (a === 'notif') { await Notification.requestPermission(); S.rerender(); }
    if (a === 'backup') {
      try { const r = await api('POST', '/api/backups'); toast(`Backup created: ${r.name}`); loadBackups(root); } catch (ex) { toast(ex.message, 'error'); }
    }
    if (a === 'export') exportJson();
    if (a === 'import') root.querySelector('[data-import-file]').click();
    if (a === 'reset-all') resetAll();
    const w = e.target.closest('[data-wipe]')?.dataset.wipe;
    if (w) wipeModule(w, WIPE.find(([k]) => k === w)[1]);
    if (a === 'new-cat') catModal();
    if (a === 'edit-cat') catModal(c);
    if (a === 'del-cat' && await confirmModal('Delete category?', `Transactions under "${c.name}" will remain uncategorized.`)) {
      mutate('DELETE', `/api/categories/${c.id}`);
    }
  });
}
