// Tasks page + shared task rows and modals reused on Today.
import { S, mutate, esc, icon, fmtDate, today, dur, openModal, confirmModal, optionList } from '../core.js';
import { timer } from '../timer.js';

const PRIO = { 2: ['High', 'p2'], 1: ['Medium', 'p1'], 0: ['Low', 'p0'] };
const REC = { none: 'Does not repeat', daily: 'Daily', weekly: 'Weekly' };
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
    <button class="check ${t.done ? 'on' : ''}" data-act="toggle" aria-label="Toggle task">${icon('check')}</button>
    <div class="grow">
      <div class="title">${esc(t.title)}</div>
      <div class="meta">
        <span class="chip ${pc}">${pl}</span>
        ${t.due ? `<span class="${isOverdue(t) ? 'bad' : ''}">${icon('calendar-blank')} ${fmtDate(t.due)}</span>` : ''}
        ${t.label ? `<span class="chip">${icon('tag')}${esc(t.label)}</span>` : ''}
        ${t.recurrence !== 'none' ? `<span title="${REC[t.recurrence]}">${icon('repeat')} ${REC[t.recurrence]}</span>` : ''}
        ${subs.length ? `<button class="chip chip-btn" data-act="expand">${icon(open ? 'caret-up' : 'caret-down')}${subDone}/${subs.length} subtasks</button>` : ''}
        ${secs ? `<span>${icon('timer')} ${dur(secs)}</span>` : ''}
      </div>
    </div>
    <div class="row-actions">
      ${isOverdue(t) ? `<button class="btn btn-sm" data-act="to-today">Move to today</button>` : ''}
      ${!t.done ? `<button class="icon-btn play" data-act="timer" title="${running ? 'Running now' : 'Start timer'}">${icon(running ? 'pulse' : 'play')}</button>` : ''}
      <button class="icon-btn" data-act="add-sub" title="Add subtask">${icon('list-plus')}</button>
      <button class="icon-btn" data-act="edit" title="Edit">${icon('pencil-simple')}</button>
      <button class="icon-btn danger" data-act="delete" title="Delete">${icon('trash')}</button>
    </div>
  </div>
  ${subs.length && open ? `<div class="sub-list">${subs.map(subRow).join('')}</div>` : ''}`;
}

function subRow(s) {
  return `
  <div class="row ${s.done ? 'done' : ''}" data-id="${s.id}">
    <button class="check ${s.done ? 'on' : ''}" data-act="toggle" aria-label="Toggle subtask">${icon('check')}</button>
    <div class="grow"><div class="title">${esc(s.title)}</div></div>
    <div class="row-actions">
      <button class="icon-btn danger" data-act="delete" title="Delete">${icon('x')}</button>
    </div>
  </div>`;
}

export function taskModal(task = {}, defaults = {}) {
  const t = { priority: 1, recurrence: 'none', ...defaults, ...task };
  openModal({
    title: task.id ? 'Edit task' : 'New task',
    fields: `
      <div class="form-grid">
        <div class="field full"><label for="f-title">Title</label><input class="input" id="f-title" name="title" value="${esc(t.title)}" required maxlength="300"></div>
        <div class="field"><label for="f-prio">Priority</label><select class="input" id="f-prio" name="priority">${optionList([[2, 'High'], [1, 'Medium'], [0, 'Low']], t.priority)}</select></div>
        <div class="field"><label for="f-due">Due date</label><input class="input" type="date" id="f-due" name="due" value="${esc(t.due || '')}"></div>
        <div class="field"><label for="f-label">Label</label><input class="input" id="f-label" name="label" list="label-list" value="${esc(t.label || '')}" placeholder="e.g. work"><datalist id="label-list">${labels().map((l) => `<option value="${esc(l)}">`).join('')}</datalist></div>
        <div class="field"><label for="f-rec">Repeat</label><select class="input" id="f-rec" name="recurrence">${optionList(Object.entries(REC), t.recurrence)}</select></div>
      </div>`,
    onSubmit: async (f) => {
      if (!f.title.trim()) throw new Error('Enter a title');
      if (f.recurrence !== 'none' && !f.due) f.due = today();
      if (task.id) await mutate('PATCH', `/api/tasks/${task.id}`, f);
      else await mutate('POST', '/api/tasks', f);
    },
  });
}

// Shared row actions (used by both Tasks and Today)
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
        title: `Add subtask to "${t.title}"`,
        fields: `<div class="field"><label for="f-sub">Title</label><input class="input" id="f-sub" name="title" maxlength="300"></div>`,
        submit: 'Add',
        onSubmit: async (f) => {
          if (!f.title.trim()) throw new Error('Enter a title');
          expanded.add(id);
          await mutate('POST', '/api/tasks', { title: f.title, parent_id: id, priority: 1 });
        },
      });
      break;
    case 'delete':
      if (await confirmModal(t.parent_id ? 'Delete subtask?' : 'Delete task?',
        t.parent_id ? `"${t.title}" will be permanently removed.` : `"${t.title}" and its subtasks will be permanently removed.`)) {
        await mutate('DELETE', `/api/tasks/${id}`);
      }
      break;
    default: return false;
  }
  return true;
}

let quickBusy = false; // module-scoped because the form re-mounts on every render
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

const FILTERS = [['open', 'Active'], ['today', 'Today'], ['overdue', 'Overdue'], ['nodate', 'No date'], ['done', 'Completed']];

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
    <div class="actions"><button class="btn btn-primary" data-act-page="new">${icon('plus')}New task</button></div>
  </div>
  <div class="card">
    <form class="quick" data-quick>
      <input class="input" placeholder="Add a task for today and press Enter" maxlength="300" aria-label="New task">
      <button class="btn" type="submit">${icon('plus')}Add</button>
    </form>
    <div class="card-head" style="flex-wrap:wrap">
      <div class="seg">${FILTERS.map(([k, l]) => `<button data-filter="${k}" class="${filter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${labs.length ? `<div class="actions">${labs.map((l) => `<button class="chip chip-btn ${labelFilter === l ? 'on' : ''}" data-label="${esc(l)}">${icon('tag')}${esc(l)}</button>`).join('')}</div>` : ''}
    </div>
    <div class="list">
      ${list.length ? list.map(taskRow).join('') : `<div class="empty">${icon('check-circle')}Nothing here yet. Add a task above.</div>`}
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
