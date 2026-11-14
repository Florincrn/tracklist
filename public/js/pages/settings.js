// Setari: durate Pomodoro, categorii si bugete, notificari.
import { S, api, refresh, mutate, esc, icon, ron, setting, toast, openModal, confirmModal, today } from '../core.js';
import { catIcon, catColor } from '../finance-data.js';

const WIPE = [
  ['tasks', 'Tasks', 'Toate taskurile și subtaskurile'],
  ['timer', 'Timer', 'Toate sesiunile de timp înregistrate'],
  ['finance', 'Finance', 'Tranzacții, recurente și obiective (categoriile rămân)'],
  ['content', 'Content', 'Toate videoclipurile și scripturile'],
  ['habits', 'Obiceiuri', 'Obiceiurile și istoricul lor'],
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
    toast('Export descărcat');
  } catch (e) { toast(e.message, 'error'); }
}

async function importJson(file) {
  let payload;
  try { payload = JSON.parse(await file.text()); } catch { return toast('Fișierul nu este JSON valid', 'error'); }
  if (payload?.app !== 'tracklist') return toast('Fișierul nu este un export Tracklist', 'error');
  const n = Object.values(payload.data || {}).reduce((s, rows) => s + (Array.isArray(rows) ? rows.length : 0), 0);
  if (!await confirmModal('Importi datele?', `Fișierul are ${n} înregistrări (exportat ${String(payload.exported_at || '').slice(0, 10)}). Datele actuale vor fi înlocuite. Se face backup înainte.`, 'Importă')) return;
  try {
    await api('POST', '/api/import', payload);
    await afterDataChange('Import reușit');
  } catch (e) { toast(e.message, 'error'); }
}

async function wipeModule(module, label) {
  if (!await confirmModal(`Golești ${label}?`, 'Datele din acest modul vor fi șterse. Se face backup de siguranță înainte.', 'Golește')) return;
  try {
    await api('POST', '/api/wipe', { module });
    await afterDataChange(`${label} golit`);
  } catch (e) { toast(e.message, 'error'); }
}

function resetAll() {
  openModal({
    title: 'Resetare totală',
    fields: `<p class="muted" style="margin:0 0 14px">Se șterg <b>toate</b> datele din aplicație. Se face un backup de siguranță înainte, din care poți restaura.</p>
      <div class="field"><label for="r-c">Scrie RESET ca să confirmi</label><input class="input" id="r-c" name="confirm" autocomplete="off"></div>`,
    submit: 'Șterge tot',
    onSubmit: async (f) => {
      if (f.confirm.trim().toUpperCase() !== 'RESET') throw new Error('Scrie RESET ca să confirmi');
      await api('POST', '/api/wipe', { module: 'all' });
      await afterDataChange('Toate datele au fost șterse');
    },
  });
}

export function render() {
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const num = (key, label, def, max) => `
    <div class="field"><label for="s-${key}">${label}</label>
      <input class="input num" id="s-${key}" name="${key}" type="number" min="1" max="${max}" value="${esc(setting(key, def))}"></div>`;
  return `
  <div class="page-head"><div><h1>Setări</h1></div></div>
  <div class="grid split">
    <div class="stack">
      <form class="card" data-pomo>
        <div class="card-head"><h2>Pomodoro</h2></div>
        <div class="form-grid">
          ${num('pomo_focus', 'Focus (minute)', 25, 180)}
          ${num('pomo_break', 'Pauză scurtă (minute)', 5, 60)}
          ${num('pomo_long', 'Pauză lungă (minute)', 15, 90)}
          ${num('pomo_every', 'Pauză lungă după (sesiuni)', 4, 12)}
        </div>
        <div class="foot" style="display:flex;justify-content:flex-end;margin-top:16px"><button class="btn btn-primary" type="submit">Salvează</button></div>
      </form>
      <div class="card">
        <div class="card-head"><h2>Notificări</h2></div>
        <p class="muted" style="margin:0 0 12px">La finalul unei sesiuni primești un sunet și, dacă permiți, o notificare de sistem.</p>
        ${notif === 'granted' ? `<span class="chip good">${icon('check')}Notificări active</span>`
          : notif === 'denied' ? `<span class="chip bad">Blocate din browser</span>`
          : notif === 'unsupported' ? '<span class="chip">Nesuportate</span>'
          : `<button class="btn" data-act="notif">${icon('bell')}Permite notificări</button>`}
      </div>
      <div class="card">
        <div class="card-head"><h2>Backup</h2><button class="btn btn-sm" data-act="backup">${icon('database')}Backup acum</button></div>
        <p class="muted" style="margin:0 0 10px">Se face automat o copie pe zi, la pornire. Se păstrează ultimele 7. Ca să restaurezi, oprește aplicația și copiază un backup peste <code>data\\tracklist.db</code>.</p>
        <div data-backups class="list"><div class="muted">Se încarcă...</div></div>
      </div>
    </div>
    <div class="stack">
      ${categoriesCard()}
      <div class="card">
        <div class="card-head"><h2>Date</h2></div>
        <p class="muted" style="margin:0 0 12px">Exportă tot într-un fișier JSON (backup manual sau mutare pe alt PC) și încarcă-l înapoi oricând. Importul înlocuiește datele actuale.</p>
        <div class="actions">
          <button class="btn" data-act="export">${icon('download-simple')}Exportă JSON</button>
          <button class="btn" data-act="import">${icon('upload-simple')}Importă JSON</button>
          <input type="file" accept="application/json,.json" data-import-file hidden>
        </div>
      </div>
      <div class="card danger-zone">
        <div class="card-head"><h2>Șterge date</h2></div>
        <p class="muted" style="margin:0 0 12px">Înainte de fiecare ștergere se face automat un backup de siguranță.</p>
        <div class="wipe-grid">
          ${WIPE.map(([k, l, d]) => `
            <div class="wipe-row"><div><b>${l}</b><div class="muted" style="font-size:12.5px">${d}</div></div>
              <button class="btn btn-sm" data-wipe="${k}">${icon('trash')}Golește</button></div>`).join('')}
        </div>
        <div class="wipe-row" style="margin-top:14px;border-top:1px solid var(--line-soft);padding-top:14px">
          <div><b class="bad">Resetare totală</b><div class="muted" style="font-size:12.5px">Șterge tot și pornești de la zero, cu categoriile implicite.</div></div>
          <button class="btn btn-sm btn-danger" data-act="reset-all">${icon('warning')}Resetează</button>
        </div>
      </div>
    </div>
  </div>`;
}

function categoriesCard() {
  return `
    <div class="card">
      <div class="card-head"><h2>Categorii de cheltuieli</h2><button class="btn btn-sm" data-act="new-cat">${icon('plus')}Categorie</button></div>
      <div class="list">${S.data.categories.map((c) => `
        <div class="row" data-cat="${c.id}">
          <span class="tx-icon" style="color:${catColor(c.id)}">${icon(catIcon(c.name))}</span>
          <div class="grow"><div class="title">${esc(c.name)}</div><div class="meta">${c.budget > 0 ? `Buget ${ron(c.budget)} / lună` : 'Fără buget'}</div></div>
          <div class="row-actions">
            <button class="icon-btn" data-act="edit-cat" title="Editează">${icon('pencil-simple')}</button>
            <button class="icon-btn danger" data-act="del-cat" title="Șterge">${icon('trash')}</button>
          </div>
        </div>`).join('')}</div>
    </div>`;
}

function catModal(c = {}) {
  openModal({
    title: c.id ? 'Editează categoria' : 'Categorie nouă',
    fields: `<div class="form-grid">
      <div class="field"><label for="c-n">Nume</label><input class="input" id="c-n" name="name" maxlength="60" value="${esc(c.name || '')}"></div>
      <div class="field"><label for="c-b">Buget lunar (RON)</label><input class="input num" id="c-b" name="budget" type="number" min="0" step="1" value="${Number(c.budget) || ''}" placeholder="0 = fără"></div></div>`,
    onSubmit: (f) => {
      if (!f.name.trim()) throw new Error('Scrie un nume');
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
        : '<div class="muted">Niciun backup încă.</div>');
  } catch (e) { box.textContent = e.message; }
}

export function bind(root) {
  loadBackups(root);
  root.querySelector('[data-import-file]').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) importJson(f);
  });
  root.querySelector('[data-pomo]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    for (const [k, v] of Object.entries(f)) {
      if (!(Number(v) >= 1)) return toast('Valorile trebuie să fie cel puțin 1', 'error');
    }
    try {
      await api('PUT', '/api/settings', f);
      await refresh();
      S.rerender();
      toast('Salvat');
    } catch (ex) { toast(ex.message, 'error'); }
  });
  root.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    const c = S.data.categories.find((x) => x.id === Number(e.target.closest('[data-cat]')?.dataset.cat));
    if (a === 'notif') { await Notification.requestPermission(); S.rerender(); }
    if (a === 'backup') {
      try { const r = await api('POST', '/api/backups'); toast(`Backup creat: ${r.name}`); loadBackups(root); } catch (ex) { toast(ex.message, 'error'); }
    }
    if (a === 'export') exportJson();
    if (a === 'import') root.querySelector('[data-import-file]').click();
    if (a === 'reset-all') resetAll();
    const w = e.target.closest('[data-wipe]')?.dataset.wipe;
    if (w) wipeModule(w, WIPE.find(([k]) => k === w)[1]);
    if (a === 'new-cat') catModal();
    if (a === 'edit-cat') catModal(c);
    if (a === 'del-cat' && await confirmModal('Ștergi categoria?', `Tranzacțiile din „${c.name}” rămân, fără categorie.`)) {
      mutate('DELETE', `/api/categories/${c.id}`);
    }
  });
}
