// Pagina Tasks + randuri si modal refolosite in Azi.
import { S, mutate, esc, icon, fmtDate, today, dur, openModal, confirmModal, optionList } from '../core.js';
import { timer } from '../timer.js';

const PRIO = { 2: ['Mare', 'p2'], 1: ['Medie', 'p1'], 0: ['Mică', 'p0'] };
const REC = { none: 'Nu se repetă', daily: 'Zilnic', weekly: 'Săptămânal' };
const expanded = new Set();
let filter = 'open';
let labelFilter = null;

export const topTasks = () => S.data.tasks.filter((t) => !t.parent_id);
export const subtasksOf = (id) => S.data.tasks.filter((t) => t.parent_id === id);
export const labels = () => [...new Set(S.data.tasks.map((t) => t.label).filter(Boolean))].sort();
export const isOverdue = (t) => !t.done && t.due && t.due < today();
export function taskSeconds(id) {
  return S.data.time.filter((e) => e.task_id === id).reduce((s, e) => s + e.seconds, 0);
}

export function taskRow(t) {
  const subs = subtasksOf(t.id);
  const subDone = subs.filter((s) => s.done).length;
  const secs = taskSeconds(t.id);
  const open = expanded.has(t.id);
  const [pl, pc] = PRIO[t.priority] || PRIO[1];
  const running = timer.state.taskId === t.id && timer.state.running;
  return `
  <div class="row ${t.done ? 'done' : ''}" data-id="${t.id}">
    <button class="check ${t.done ? 'on' : ''}" data-act="toggle" aria-label="Bifează">${icon('check')}</button>
    <div class="grow">
      <div class="title">${esc(t.title)}</div>
      <div class="meta">
        <span class="chip ${pc}">${pl}</span>
        ${t.due ? `<span class="${isOverdue(t) ? 'bad' : ''}">${icon('calendar-blank')} ${fmtDate(t.due)}</span>` : ''}
        ${t.label ? `<span class="chip">${icon('tag')}${esc(t.label)}</span>` : ''}
        ${t.recurrence !== 'none' ? `<span title="${REC[t.recurrence]}">${icon('repeat')} ${REC[t.recurrence]}</span>` : ''}
        ${subs.length ? `<button class="chip chip-btn" data-act="expand">${icon(open ? 'caret-up' : 'caret-down')}${subDone}/${subs.length} subtaskuri</button>` : ''}
        ${secs ? `<span>${icon('timer')} ${dur(secs)}</span>` : ''}
      </div>
    </div>
    <div class="row-actions">
      ${isOverdue(t) ? `<button class="btn btn-sm" data-act="to-today">Mută pe azi</button>` : ''}
      ${!t.done ? `<button class="icon-btn play" data-act="timer" title="${running ? 'Rulează acum' : 'Pornește timer'}">${icon(running ? 'pulse' : 'play')}</button>` : ''}
      <button class="icon-btn" data-act="add-sub" title="Adaugă subtask">${icon('list-plus')}</button>
      <button class="icon-btn" data-act="edit" title="Editează">${icon('pencil-simple')}</button>
      <button class="icon-btn danger" data-act="delete" title="Șterge">${icon('trash')}</button>
    </div>
  </div>
  ${subs.length && open ? `<div class="sub-list">${subs.map(subRow).join('')}</div>` : ''}`;
}

function subRow(s) {
  return `
  <div class="row ${s.done ? 'done' : ''}" data-id="${s.id}">
    <button class="check ${s.done ? 'on' : ''}" data-act="toggle" aria-label="Bifează">${icon('check')}</button>
    <div class="grow"><div class="title">${esc(s.title)}</div></div>
    <div class="row-actions">
      <button class="icon-btn danger" data-act="delete" title="Șterge">${icon('x')}</button>
    </div>
  </div>`;
}

export function taskModal(task = {}, defaults = {}) {
  const t = { priority: 1, recurrence: 'none', ...defaults, ...task };
  openModal({
    title: task.id ? 'Editează task' : 'Task nou',
    fields: `
      <div class="form-grid">
        <div class="field full"><label for="f-title">Titlu</label><input class="input" id="f-title" name="title" value="${esc(t.title)}" required maxlength="300"></div>
        <div class="field"><label for="f-prio">Prioritate</label><select class="input" id="f-prio" name="priority">${optionList([[2, 'Mare'], [1, 'Medie'], [0, 'Mică']], t.priority)}</select></div>
        <div class="field"><label for="f-due">Dată limită</label><input class="input" type="date" id="f-due" name="due" value="${esc(t.due || '')}"></div>
        <div class="field"><label for="f-label">Etichetă</label><input class="input" id="f-label" name="label" list="label-list" value="${esc(t.label || '')}" placeholder="ex. work"><datalist id="label-list">${labels().map((l) => `<option value="${esc(l)}">`).join('')}</datalist></div>
        <div class="field"><label for="f-rec">Repetare</label><select class="input" id="f-rec" name="recurrence">${optionList(Object.entries(REC), t.recurrence)}</select></div>
      </div>`,
    onSubmit: async (f) => {
      if (!f.title.trim()) throw new Error('Scrie un titlu');
      if (f.recurrence !== 'none' && !f.due) f.due = today();
      if (task.id) await mutate('PATCH', `/api/tasks/${task.id}`, f);
      else await mutate('POST', '/api/tasks', f);
    },
  });
}

// Actiuni comune pe randuri de task (folosit de Tasks si Azi)
export async function handleTaskAction(e) {
  const btn = e.target.closest('[data-act]');
  const row = e.target.closest('[data-id]');
  if (!btn || !row) return false;
  const id = Number(row.dataset.id);
  const t = S.data.tasks.find((x) => x.id === id);
  if (!t) return false;
  switch (btn.dataset.act) {
    case 'toggle': await mutate('PATCH', `/api/tasks/${id}`, { done: !t.done }); break;
    case 'expand': expanded.has(id) ? expanded.delete(id) : expanded.add(id); S.rerender(); break;
    case 'timer': timer.startFor(id); S.rerender(); break;
    case 'to-today': await mutate('PATCH', `/api/tasks/${id}`, { due: today() }); break;
    case 'edit': taskModal(t); break;
    case 'add-sub':
      openModal({
        title: `Subtask pentru „${t.title}”`,
        fields: `<div class="field"><label for="f-sub">Titlu</label><input class="input" id="f-sub" name="title" maxlength="300"></div>`,
        submit: 'Adaugă',
        onSubmit: async (f) => {
          if (!f.title.trim()) throw new Error('Scrie un titlu');
          expanded.add(id);
          await mutate('POST', '/api/tasks', { title: f.title, parent_id: id, priority: 1 });
        },
      });
      break;
    case 'delete':
      if (await confirmModal(t.parent_id ? 'Ștergi subtaskul?' : 'Ștergi taskul?',
        t.parent_id ? `„${t.title}” va fi șters.` : `„${t.title}” și subtaskurile lui vor fi șterse.`)) {
        await mutate('DELETE', `/api/tasks/${id}`);
      }
      break;
    default: return false;
  }
  return true;
}

let quickBusy = false; // global: formularul se re-creeaza la fiecare render
export function quickAdd(form, extra = {}) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = form.querySelector('input');
    const title = input.value.trim();
    if (!title || quickBusy) return;
    quickBusy = true;
    input.value = '';
    try {
      await mutate('POST', '/api/tasks', { title, priority: 1, ...extra });
    } catch {
      input.value = title;
    } finally {
      quickBusy = false;
    }
    document.querySelector('[data-quick] input')?.focus();
  });
}

const FILTERS = [['open', 'Active'], ['today', 'Azi'], ['overdue', 'Întârziate'], ['nodate', 'Fără dată'], ['done', 'Făcute']];

function filtered() {
  const t0 = today();
  let list = topTasks();
  if (labelFilter) list = list.filter((t) => t.label === labelFilter);
  switch (filter) {
    case 'today': return list.filter((t) => !t.done && t.due && t.due <= t0);
    case 'overdue': return list.filter(isOverdue);
    case 'nodate': return list.filter((t) => !t.done && !t.due);
    case 'done': return list.filter((t) => t.done).sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''));
    default: return list.filter((t) => !t.done);
  }
}

export function render() {
  const list = filtered();
  const labs = labels();
  return `
  <div class="page-head">
    <div><h1>Tasks</h1><div class="sub">${topTasks().filter((t) => !t.done).length} active</div></div>
    <div class="actions"><button class="btn btn-primary" data-act-page="new">${icon('plus')}Task nou</button></div>
  </div>
  <div class="card">
    <form class="quick" data-quick>
      <input class="input" placeholder="Adaugă rapid un task pentru azi și apasă Enter" maxlength="300" aria-label="Task nou">
      <button class="btn" type="submit">${icon('plus')}Adaugă</button>
    </form>
    <div class="card-head" style="flex-wrap:wrap">
      <div class="seg">${FILTERS.map(([k, l]) => `<button data-filter="${k}" class="${filter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${labs.length ? `<div class="actions">${labs.map((l) => `<button class="chip chip-btn ${labelFilter === l ? 'on' : ''}" data-label="${esc(l)}">${icon('tag')}${esc(l)}</button>`).join('')}</div>` : ''}
    </div>
    <div class="list">
      ${list.length ? list.map(taskRow).join('') : `<div class="empty">${icon('check-circle')}Nimic aici. Adaugă un task mai sus.</div>`}
    </div>
  </div>`;
}

export function bind(root) {
  quickAdd(root.querySelector('[data-quick]'), { due: today() });
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-act-page="new"]')) return taskModal({}, { due: today() });
    const f = e.target.closest('[data-filter]');
    if (f) { filter = f.dataset.filter; return S.rerender(); }
    const l = e.target.closest('[data-label]');
    if (l) { labelFilter = labelFilter === l.dataset.label ? null : l.dataset.label; return S.rerender(); }
    handleTaskAction(e);
  });
}
