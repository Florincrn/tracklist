// Raport saptamanal: taskuri facute, timp lucrat, bani, obiceiuri, videoclipuri.
import { S, esc, icon, ron, dur, today, addDays, parseDate } from '../core.js';
import { catName } from '../finance-data.js';
import { isDone } from './habits.js';

let offset = 0; // 0 = saptamana curenta

function weekStart() {
  const d = parseDate(today());
  const back = (d.getDay() + 6) % 7;
  return addDays(today(), -back + offset * 7);
}

const inRange = (day, a, b) => day >= a && day <= b;
const localDay = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function render() {
  const a = weekStart();
  const b = addDays(a, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(a, i));
  const fmt = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short' });
  const wd = new Intl.DateTimeFormat('ro-RO', { weekday: 'short' });

  const tasksDone = S.data.tasks.filter((t) => t.done && t.completed_at && inRange(localDay(t.completed_at), a, b));
  const time = S.data.time.filter((e) => inRange(e.day, a, b));
  const totalSec = time.reduce((s, e) => s + e.seconds, 0);
  const perDay = days.map((d) => time.filter((e) => e.day === d).reduce((s, e) => s + e.seconds, 0));
  const maxDay = Math.max(3600, ...perDay);
  const perTask = new Map();
  time.forEach((e) => perTask.set(e.task_id, (perTask.get(e.task_id) || 0) + e.seconds));
  const tx = S.data.transactions.filter((t) => inRange(t.date, a, b));
  const income = tx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = tx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const perCat = new Map();
  tx.filter((t) => t.type === 'expense').forEach((t) => perCat.set(t.category_id, (perCat.get(t.category_id) || 0) + t.amount));
  const habits = S.data.habits;
  // Doar zilele trecute + azi: zilele viitoare din saptamana curenta nu scad procentul
  const elapsed = days.filter((d) => d <= today());
  const habitPct = habits.length && elapsed.length
    ? habits.reduce((s, h) => s + elapsed.filter((d) => isDone(h.id, d)).length, 0) / (habits.length * elapsed.length) : 0;
  const posted = S.data.videos.filter((v) => v.status === 'posted' && v.date && inRange(v.date, a, b));
  const planned = S.data.videos.filter((v) => v.date && inRange(v.date, a, b));

  return `
  <div class="page-head">
    <div><h1>Raport săptămânal</h1><div class="sub">${fmt.format(parseDate(a))} - ${fmt.format(parseDate(b))}</div></div>
    <div class="actions">
      <button class="icon-btn" data-week="-1" title="Săptămâna anterioară">${icon('caret-left')}</button>
      <button class="btn btn-sm" data-week="0" ${offset === 0 ? 'disabled' : ''}>Săptămâna asta</button>
      <button class="icon-btn" data-week="1" title="Săptămâna următoare" ${offset >= 0 ? 'disabled' : ''}>${icon('caret-right')}</button>
    </div>
  </div>
  <div class="grid cols-4" style="margin-bottom:16px">
    <div class="card stat"><div class="label">${icon('check-circle')}Taskuri făcute</div><div class="value num">${tasksDone.length}</div></div>
    <div class="card stat"><div class="label">${icon('timer')}Timp lucrat</div><div class="value num">${dur(totalSec)}</div></div>
    <div class="card stat"><div class="label">${icon('wallet')}Bilanț săptămână</div><div class="value num ${income - expense < 0 ? 'bad' : ''}">${ron(income - expense)}</div>
      <div class="foot num"><span class="good">+${ron(income)}</span> · −${ron(expense)}</div></div>
    <div class="card stat"><div class="label">${icon('plant')}Obiceiuri</div><div class="value num">${Math.round(habitPct * 100)}%</div>
      <div class="foot">${posted.length} video postate din ${planned.length} programate</div></div>
  </div>
  <div class="grid split-r">
    <div class="stack">
      <div class="card"><div class="card-head"><h2>Timp pe zile</h2></div>
        <div class="week-bars">${days.map((d, i) => `
          <div class="col ${d === today() ? 'today' : ''}" title="${dur(perDay[i])}">
            <small class="num">${perDay[i] ? dur(perDay[i]) : ''}</small>
            <div class="b" style="height:${(perDay[i] / maxDay) * 100}%"></div>
            <small>${wd.format(parseDate(d)).replace('.', '')}</small></div>`).join('')}</div></div>
      <div class="card"><div class="card-head"><h2>Taskuri făcute</h2></div>
        ${tasksDone.length ? tasksDone.map((t) => `<div class="row"><span class="check on" style="cursor:default">${icon('check')}</span><div class="grow title">${esc(t.title)}</div>${t.label ? `<span class="chip">${esc(t.label)}</span>` : ''}</div>`).join('')
          : `<div class="empty">${icon('list-checks')}Niciun task terminat săptămâna asta.</div>`}</div>
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><h2>Timp pe taskuri</h2></div>
        ${perTask.size ? [...perTask.entries()].sort((x, y) => y[1] - x[1]).map(([id, s]) => `<div class="row"><div class="grow title">${esc(S.data.tasks.find((t) => t.id === id)?.title || 'Fără task')}</div><span class="amount num">${dur(s)}</span></div>`).join('')
          : `<div class="empty">${icon('timer')}Nicio sesiune.</div>`}</div>
      <div class="card"><div class="card-head"><h2>Cheltuieli pe categorii</h2></div>
        ${perCat.size ? [...perCat.entries()].sort((x, y) => y[1] - x[1]).map(([id, s]) => `<div class="row"><div class="grow title">${esc(catName(id))}</div><span class="amount num">${ron(s)}</span></div>`).join('')
          : `<div class="empty">${icon('receipt')}Nicio cheltuială.</div>`}</div>
    </div>
  </div>`;
}

export function bind(root) {
  root.addEventListener('click', (e) => {
    const w = e.target.closest('[data-week]');
    if (!w || w.disabled) return;
    const v = Number(w.dataset.week);
    offset = v === 0 ? 0 : Math.min(0, offset + v);
    S.rerender();
  });
}
