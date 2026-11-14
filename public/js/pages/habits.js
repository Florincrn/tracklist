// Obiceiuri: bifare zilnica, grila ultimelor 14 zile, serie de zile la rand.
import { S, api, refresh, mutate, esc, icon, today, addDays, parseDate, openModal, confirmModal } from '../core.js';

export const isDone = (hid, day) => S.data.habitLogs.some((l) => l.habit_id === hid && l.day === day);

export function streak(hid) {
  let d = isDone(hid, today()) ? today() : addDays(today(), -1);
  let n = 0;
  while (isDone(hid, d)) { n++; d = addDays(d, -1); }
  return n;
}

export async function toggleHabit(hid, day) {
  await api('POST', '/api/habit_logs/toggle', { habit_id: hid, day });
  await refresh();
  S.rerender();
}

// Rand compact pentru dashboard-ul Azi
export function habitQuickRow(h) {
  const on = isDone(h.id, today());
  return `
  <div class="row" data-habit="${h.id}">
    <button class="check ${on ? 'on' : ''}" data-act="habit-today" aria-label="Bifează ${esc(h.name)}">${icon('check')}</button>
    <div class="grow title">${esc(h.name)}</div>
    <span class="chip ${streak(h.id) ? 'accent' : ''}">${icon('fire')}${streak(h.id)}</span>
  </div>`;
}

export function render() {
  const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i - 13));
  const wd = new Intl.DateTimeFormat('ro-RO', { weekday: 'narrow' });
  const habits = S.data.habits;
  const doneToday = habits.filter((h) => isDone(h.id, today())).length;
  return `
  <div class="page-head">
    <div><h1>Obiceiuri</h1><div class="sub">${habits.length ? `${doneToday} din ${habits.length} bifate azi` : 'Bifează zilnic ce vrei să devină rutină'}</div></div>
    <div class="actions"><button class="btn btn-primary" data-act="new-habit">${icon('plus')}Obicei nou</button></div>
  </div>
  <div class="card">
    ${habits.length ? `
    <div class="habit-grid" style="--days:14">
      <div></div>
      ${days.map((d) => `<div class="habit-day ${d === today() ? 'is-today' : ''}"><small>${wd.format(parseDate(d))}</small><span class="num">${Number(d.slice(8))}</span></div>`).join('')}
      <div></div>
      ${habits.map((h) => `
        <div class="habit-name" data-habit="${h.id}">${esc(h.name)}</div>
        ${days.map((d) => `<button class="habit-cell ${isDone(h.id, d) ? 'on' : ''}" data-habit="${h.id}" data-day="${d}" aria-label="${esc(h.name)} ${d}">${icon('check')}</button>`).join('')}
        <div class="habit-tail" data-habit="${h.id}">
          <span class="chip ${streak(h.id) ? 'accent' : ''}" title="Zile la rând">${icon('fire')}${streak(h.id)}</span>
          <button class="icon-btn" data-act="edit-habit" title="Redenumește">${icon('pencil-simple')}</button>
          <button class="icon-btn danger" data-act="del-habit" title="Șterge">${icon('trash')}</button>
        </div>`).join('')}
    </div>` : `<div class="empty">${icon('plant')}Niciun obicei încă. Ex: apă 2L, sport, citit 20 min.</div>`}
  </div>`;
}

function habitModal(h = {}) {
  openModal({
    title: h.id ? 'Redenumește obiceiul' : 'Obicei nou',
    fields: `<div class="field"><label for="h-n">Nume</label><input class="input" id="h-n" name="name" maxlength="80" value="${esc(h.name || '')}" placeholder="ex. Sport 30 min"></div>`,
    onSubmit: (f) => {
      if (!f.name.trim()) throw new Error('Scrie un nume');
      return h.id ? mutate('PATCH', `/api/habits/${h.id}`, { name: f.name }) : mutate('POST', '/api/habits', { name: f.name });
    },
  });
}

export function bind(root) {
  root.addEventListener('click', async (e) => {
    const cell = e.target.closest('.habit-cell');
    if (cell) return toggleHabit(Number(cell.dataset.habit), cell.dataset.day);
    const a = e.target.closest('[data-act]')?.dataset.act;
    const h = S.data.habits.find((x) => x.id === Number(e.target.closest('[data-habit]')?.dataset.habit));
    if (a === 'new-habit') habitModal();
    if (a === 'edit-habit') habitModal(h);
    if (a === 'del-habit' && await confirmModal('Ștergi obiceiul?', `„${h.name}” și tot istoricul lui se pierd.`)) {
      mutate('DELETE', `/api/habits/${h.id}`);
    }
  });
}
