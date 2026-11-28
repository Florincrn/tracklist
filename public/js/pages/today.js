// Today dashboard: daily tasks, logged focus time, monthly cash left, budget alerts, and goals.
import { S, api, refresh, toast, esc, icon, money, dur, today, longToday } from '../core.js';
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
    <div><h1>Today</h1><div class="sub">${esc(longToday())}</div></div>
    <div class="actions"><button class="btn btn-primary" data-act-page="new">${icon('plus')}New task</button></div>
  </div>

  <div class="grid cols-3" style="margin-bottom:16px">
    <div class="card stat">
      <div class="label">${icon('check-circle')}Tasks today</div>
      <div class="value num">${doneToday.length}<span class="faint" style="font-size:20px"> / ${totalToday}</span></div>
      <div class="bar good" style="margin-top:12px"><span style="width:${ratio * 100}%"></span></div>
    </div>
    <div class="card stat">
      <div class="label">${icon('timer')}Focus time today</div>
      <div class="value num">${dur(secs)}</div>
      <div class="foot">${timer.state.running ? `Timer running · <a href="#/timer" style="color:var(--accent)">view</a>` : 'Click play on any task to start'}</div>
    </div>
    <div class="card stat hero-card">
      <div class="label">${icon('wallet')}Left this month</div>
      <div class="value num ${month.left < 0 ? 'bad' : ''}">${money(month.left)}</div>
      <div class="foot num"><span class="good">+${money(month.income)}</span> · −${money(month.expense)}</div>
    </div>
  </div>

  <div class="grid split-r">
    <div class="card">
      <div class="card-head"><h2>On your plate today</h2><a class="btn btn-ghost btn-sm" href="#/tasks">All tasks ${icon('arrow-right')}</a></div>
      <form class="quick" data-quick>
        <input class="input" placeholder="What needs to get done today?" maxlength="300" aria-label="New task for today">
        <button class="btn" type="submit">${icon('plus')}Add</button>
      </form>
      ${overdue.length ? `
        <div class="section-label"><span class="bad">${icon('warning')} Carried over from earlier (${overdue.length})</span>
          <button class="btn btn-sm" data-act-page="rollover">Move all to today</button></div>
        <div class="list">${overdue.map(taskRow).join('')}</div>` : ''}
      ${dueToday.length || overdue.length ? '' : `<div class="empty">${icon('sun')}Nothing scheduled for today yet. Add your first task above.</div>`}
      ${dueToday.length ? `${overdue.length ? '<div class="section-label">Today</div>' : ''}<div class="list">${dueToday.map(taskRow).join('')}</div>` : ''}
      ${doneToday.length ? `<div class="section-label">Done today (${doneToday.length})</div><div class="list">${doneToday.map(taskRow).join('')}</div>` : ''}
    </div>

    <div class="stack">
      ${videosToday.length ? `
      <div class="card">
        <div class="card-head"><h2>Scheduled content today</h2><a class="btn btn-ghost btn-sm" href="#/content">Content ${icon('arrow-right')}</a></div>
        ${videosToday.map((v) => `
          <a class="row" href="#/content/${v.id}">
            <span class="tx-icon" style="color:var(--accent)">${icon('video-camera')}</span>
            <div class="grow"><div class="title">${esc(v.title)}</div><div class="meta">${statusLabel(v.status)} · checklist ${checkCount(v)}/4</div></div>
          </a>`).join('')}
      </div>` : ''}
      ${S.data.habits.length ? `
      <div class="card">
        <div class="card-head"><h2>Habits today</h2><a class="btn btn-ghost btn-sm" href="#/habits">All ${icon('arrow-right')}</a></div>
        <div class="list">${S.data.habits.map(habitQuickRow).join('')}</div>
      </div>` : ''}
      ${alerts.length ? `
      <div class="card">
        <div class="card-head"><h2>Budget alerts</h2><a class="btn btn-ghost btn-sm" href="#/finance">Finance ${icon('arrow-right')}</a></div>
        ${alerts.map((c) => `
          <div class="row">
            <span class="tx-icon" style="color:${c.ratio >= 1 ? 'var(--bad)' : 'var(--warn)'}">${icon(catIcon(c.name))}</span>
            <div class="grow"><div class="title">${esc(c.name)}</div>
              <div class="meta num">${money(c.total)} of ${money(c.budget)}${c.ratio >= 1 ? ' · over budget' : ''}</div>
              <div class="bar ${c.ratio >= 1 ? 'bad' : 'warn'}" style="margin-top:6px"><span style="width:${Math.min(100, c.ratio * 100)}%"></span></div></div>
          </div>`).join('')}
      </div>` : ''}
      <div class="card">
        <div class="card-head"><h2>Time by task today</h2></div>
        ${byTask.size ? [...byTask.entries()].sort((a, b) => b[1] - a[1]).map(([id, s]) => `
          <div class="row"><div class="grow title">${esc(S.data.tasks.find((t) => t.id === id)?.title || 'Unassigned')}</div><span class="amount num">${dur(s)}</span></div>`).join('')
          : `<div class="empty">${icon('timer')}No focus sessions logged yet today.</div>`}
      </div>
      <div class="card">
        <div class="card-head"><h2>Savings goals</h2><a class="btn btn-ghost btn-sm" href="#/finance">Manage ${icon('arrow-right')}</a></div>
        ${goals.length ? goals.map((g) => {
          const r = g.target > 0 ? Math.min(1, g.saved / g.target) : 0;
          return `<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;font-size:13px"><b>${esc(g.name)}</b><span class="muted num">${Math.round(r * 100)}%</span></div>
            <div class="bar ${r >= 1 ? 'good' : ''}" style="margin-top:6px"><span style="width:${r * 100}%"></span></div></div>`;
        }).join('') : `<div class="empty">${icon('piggy-bank')}Create a savings goal in Finance.</div>`}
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
      if (failed) toast(`Could not move ${failed} task(s)`, 'error');
      return;
    }
    const hb = e.target.closest('[data-act="habit-today"]');
    if (hb) return toggleHabit(Number(hb.closest('[data-habit]').dataset.habit), today());
    handleTaskAction(e);
  });
}
