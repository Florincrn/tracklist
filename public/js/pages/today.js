// Dashboard "Azi": taskurile zilei, timp lucrat, bani ramasi, alerte buget, obiective.
import { S, api, refresh, toast, mutate, esc, icon, ron, dur, today, longToday } from '../core.js';
import { taskRow, topTasks, isOverdue, handleTaskAction, quickAdd, taskModal } from './tasks.js';
import { dayTotals } from './timer.js';
import { txFor, totals, budgetAlerts, catIcon } from '../finance-data.js';
import { timer } from '../timer.js';
import { habitQuickRow, toggleHabit } from './habits.js';
import { statusLabel, checkCount } from './content.js';

export function render() {
  const t0 = today();
  const tasks = topTasks();
  const overdue = tasks.filter(isOverdue);
  const dueToday = tasks.filter((t) => !t.done && t.due === t0);
  const doneToday = tasks.filter((t) => t.done && (t.completed_at || '').length && new Date(t.completed_at).toDateString() === new Date().toDateString());
  const totalToday = dueToday.length + doneToday.length + overdue.length;
  const ratio = totalToday ? doneToday.length / totalToday : 0;
  const month = totals(txFor('month'));
  const secs = dayTotals(t0);
  const alerts = budgetAlerts();
  const goals = S.data.goals;
  const videosToday = S.data.videos.filter((v) => v.date === t0 && v.status !== 'posted');
  const byTask = new Map();
  S.data.time.filter((e) => e.day === t0).forEach((e) => byTask.set(e.task_id, (byTask.get(e.task_id) || 0) + e.seconds));

  return `
  <div class="page-head">
    <div><h1>Azi</h1><div class="sub" style="text-transform:capitalize">${esc(longToday())}</div></div>
    <div class="actions"><button class="btn btn-primary" data-act-page="new">${icon('plus')}Task nou</button></div>
  </div>

  <div class="grid cols-3" style="margin-bottom:16px">
    <div class="card stat">
      <div class="label">${icon('check-circle')}Taskuri azi</div>
      <div class="value num">${doneToday.length}<span class="faint" style="font-size:20px"> / ${totalToday}</span></div>
      <div class="bar good" style="margin-top:12px"><span style="width:${ratio * 100}%"></span></div>
    </div>
    <div class="card stat">
      <div class="label">${icon('timer')}Timp lucrat azi</div>
      <div class="value num">${dur(secs)}</div>
      <div class="foot">${timer.state.running ? `Timer pornit · <a href="#/timer" style="color:var(--accent)">vezi</a>` : 'Pornește timerul de pe un task'}</div>
    </div>
    <div class="card stat hero-card">
      <div class="label">${icon('wallet')}Îți rămâne luna asta</div>
      <div class="value num ${month.left < 0 ? 'bad' : ''}">${ron(month.left)}</div>
      <div class="foot num"><span class="good">+${ron(month.income)}</span> · −${ron(month.expense)}</div>
    </div>
  </div>

  <div class="grid split-r">
    <div class="card">
      <div class="card-head"><h2>De făcut azi</h2><a class="btn btn-ghost btn-sm" href="#/tasks">Toate taskurile ${icon('arrow-right')}</a></div>
      <form class="quick" data-quick>
        <input class="input" placeholder="Ce mai ai de făcut azi?" maxlength="300" aria-label="Task nou pentru azi">
        <button class="btn" type="submit">${icon('plus')}Adaugă</button>
      </form>
      ${overdue.length ? `
        <div class="section-label"><span class="bad">${icon('warning')} Rămase din zilele trecute (${overdue.length})</span>
          <button class="btn btn-sm" data-act-page="rollover">Mută toate pe azi</button></div>
        <div class="list">${overdue.map(taskRow).join('')}</div>` : ''}
      ${dueToday.length || overdue.length ? '' : `<div class="empty">${icon('sun')}Nimic programat pentru azi. Adaugă primul task.</div>`}
      ${dueToday.length ? `${overdue.length ? '<div class="section-label">Azi</div>' : ''}<div class="list">${dueToday.map(taskRow).join('')}</div>` : ''}
      ${doneToday.length ? `<div class="section-label">Făcute azi (${doneToday.length})</div><div class="list">${doneToday.map(taskRow).join('')}</div>` : ''}
    </div>

    <div class="stack">
      ${videosToday.length ? `
      <div class="card">
        <div class="card-head"><h2>Content programat azi</h2><a class="btn btn-ghost btn-sm" href="#/content">Content ${icon('arrow-right')}</a></div>
        ${videosToday.map((v) => `
          <a class="row" href="#/content/${v.id}">
            <span class="tx-icon" style="color:var(--accent)">${icon('video-camera')}</span>
            <div class="grow"><div class="title">${esc(v.title)}</div><div class="meta">${statusLabel(v.status)} · checklist ${checkCount(v)}/4</div></div>
          </a>`).join('')}
      </div>` : ''}
      ${S.data.habits.length ? `
      <div class="card">
        <div class="card-head"><h2>Obiceiuri azi</h2><a class="btn btn-ghost btn-sm" href="#/obiceiuri">Toate ${icon('arrow-right')}</a></div>
        <div class="list">${S.data.habits.map(habitQuickRow).join('')}</div>
      </div>` : ''}
      ${alerts.length ? `
      <div class="card">
        <div class="card-head"><h2>Atenție la buget</h2><a class="btn btn-ghost btn-sm" href="#/finance">Finance ${icon('arrow-right')}</a></div>
        ${alerts.map((c) => `
          <div class="row">
            <span class="tx-icon" style="color:${c.ratio >= 1 ? 'var(--bad)' : 'var(--warn)'}">${icon(catIcon(c.name))}</span>
            <div class="grow"><div class="title">${esc(c.name)}</div>
              <div class="meta num">${ron(c.total)} din ${ron(c.budget)}${c.ratio >= 1 ? ' · depășit' : ''}</div>
              <div class="bar ${c.ratio >= 1 ? 'bad' : 'warn'}" style="margin-top:6px"><span style="width:${Math.min(100, c.ratio * 100)}%"></span></div></div>
          </div>`).join('')}
      </div>` : ''}
      <div class="card">
        <div class="card-head"><h2>Timp pe taskuri azi</h2></div>
        ${byTask.size ? [...byTask.entries()].sort((a, b) => b[1] - a[1]).map(([id, s]) => `
          <div class="row"><div class="grow title">${esc(S.data.tasks.find((t) => t.id === id)?.title || 'Fără task')}</div><span class="amount num">${dur(s)}</span></div>`).join('')
          : `<div class="empty">${icon('timer')}Încă nicio sesiune azi.</div>`}
      </div>
      <div class="card">
        <div class="card-head"><h2>Obiective</h2><a class="btn btn-ghost btn-sm" href="#/finance">Gestionează ${icon('arrow-right')}</a></div>
        ${goals.length ? goals.map((g) => {
          const r = g.target > 0 ? Math.min(1, g.saved / g.target) : 0;
          return `<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;font-size:13px"><b>${esc(g.name)}</b><span class="muted num">${Math.round(r * 100)}%</span></div>
            <div class="bar ${r >= 1 ? 'good' : ''}" style="margin-top:6px"><span style="width:${r * 100}%"></span></div></div>`;
        }).join('') : `<div class="empty">${icon('piggy-bank')}Setează un obiectiv în Finance.</div>`}
      </div>
    </div>
  </div>`;
}

export function bind(root) {
  quickAdd(root.querySelector('[data-quick]'), { due: today() });
  root.addEventListener('click', async (e) => {
    const p = e.target.closest('[data-act-page]')?.dataset.actPage;
    if (p === 'new') return taskModal({}, { due: today() });
    if (p === 'rollover') {
      const ids = topTasks().filter(isOverdue).map((t) => t.id);
      const results = await Promise.allSettled(ids.map((id) => api('PATCH', `/api/tasks/${id}`, { due: today() })));
      await refresh();
      S.rerender();
      const failed = results.filter((r) => r.status === 'rejected').length;
      if (failed) toast(`${failed} taskuri nu au putut fi mutate`, 'error');
      return;
    }
    const hb = e.target.closest('[data-act="habit-today"]');
    if (hb) return toggleHabit(Number(hb.closest('[data-habit]').dataset.habit), today());
    handleTaskAction(e);
  });
}
