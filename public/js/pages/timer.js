// Timer page: progress ring, linked task selector, today's sessions, and 7-day chart.
import { S, mutate, confirmModal, esc, icon, dur, today, addDays, parseDate, optionList, setting } from '../core.js';
import { timer } from '../timer.js';
import { openFocus } from '../focus.js';

const RING = 2 * Math.PI * 128;

export function dayTotals(day) {
  return S.data.time.filter((e) => e.day === day).reduce((s, e) => s + e.seconds, 0);
}

function weekBars() {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6));
  const vals = days.map(dayTotals);
  const max = Math.max(3600, ...vals);
  const wd = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
  return `<div class="week-bars">${days.map((d, i) => `
    <div class="col ${d === today() ? 'today' : ''}" title="${dur(vals[i])}">
      <small class="num">${vals[i] ? dur(vals[i]) : ''}</small>
      <div class="b" style="height:${(vals[i] / max) * 100}%"></div>
      <small>${wd.format(parseDate(d)).replace('.', '')}</small>
    </div>`).join('')}</div>`;
}

export function render() {
  const st = timer.state;
  const open = S.data.tasks.filter((t) => (!t.done && !t.parent_id) || t.id === st.taskId);
  const entries = S.data.time.filter((e) => e.day === today());
  const taskName = (id) => S.data.tasks.find((t) => t.id === id)?.title || 'Unassigned';
  return `
  <div class="page-head">
    <div><h1>Timer</h1><div class="sub">Logged today: ${dur(dayTotals(today()))}</div></div>
    <div class="seg" data-mode-seg>
      <button data-mode="pomodoro" class="${st.mode === 'pomodoro' ? 'on' : ''}">Pomodoro</button>
      <button data-mode="stopwatch" class="${st.mode === 'stopwatch' ? 'on' : ''}">Stopwatch</button>
    </div>
  </div>
  <div class="grid split-r">
    <div class="card" style="padding:28px">
      <div class="field" style="max-width:420px;margin:0 auto">
        <label for="t-task">Working on</label>
        <select class="input" id="t-task">${optionList([['', 'No task linked'], ...open.map((t) => [t.id, t.title])], st.taskId ?? '')}</select>
      </div>
      <div class="timer-ring">
        <svg viewBox="0 0 280 280" aria-hidden="true">
          <circle cx="140" cy="140" r="128" fill="none" stroke="var(--surface-3)" stroke-width="10"/>
          <circle data-ring cx="140" cy="140" r="128" fill="none" stroke="var(--accent)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${RING}" stroke-dashoffset="${RING}"/>
        </svg>
        <div class="center">
          <div class="time" data-time>${timer.display()}</div>
          <div class="phase" data-phase></div>
        </div>
      </div>
      <div class="timer-controls">
        <button class="btn btn-round" data-t="stop" title="Stop and save">${icon('stop')}</button>
        <button class="btn btn-primary btn-round" style="width:64px;height:64px" data-t="toggle" title="Start / Pause"><i class="ph ph-play" data-toggle-icon></i></button>
        <button class="btn btn-round" data-t="skip" title="Skip phase" ${st.mode === 'pomodoro' ? '' : 'disabled style="opacity:.4"'}>${icon('skip-forward')}</button>
      </div>
      <div style="text-align:center;margin-top:14px"><button class="btn btn-ghost btn-sm" data-t="focus">${icon('corners-out')}Focus Mode</button></div>
      ${st.mode === 'pomodoro' ? `<p class="muted" style="text-align:center;margin:18px 0 0;font-size:13px">
        Focus ${setting('pomo_focus', 25)} min · break ${setting('pomo_break', 5)} min · long break ${setting('pomo_long', 15)} min every ${setting('pomo_every', 4)} sessions.
        <a href="#/settings" style="color:var(--accent)">Change</a></p>` : ''}
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><h2>Last 7 days</h2></div>${weekBars()}</div>
      <div class="card">
        <div class="card-head"><h2>Sessions today</h2><span class="muted">${entries.length}</span></div>
        <div class="list">${entries.length ? entries.map((e) => `
          <div class="row" data-entry="${e.id}">
            <span class="tx-icon" style="color:var(--accent)">${icon(e.kind === 'focus' ? 'timer' : 'clock-clockwise')}</span>
            <div class="grow"><div class="title">${esc(taskName(e.task_id))}</div>
              <div class="meta">${e.kind === 'focus' ? 'Pomodoro' : 'Stopwatch'} · ${new Date(e.created_at.replace(' ', 'T') + 'Z').toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div></div>
            <span class="amount num">${dur(e.seconds)}</span>
            <div class="row-actions"><button class="icon-btn danger" data-act="del-entry" title="Delete">${icon('trash')}</button></div>
          </div>`).join('') : `<div class="empty">${icon('timer')}No sessions logged today.</div>`}</div>
      </div>
    </div>
  </div>`;
}

export function bind(root) {
  const ring = root.querySelector('[data-ring]');
  const time = root.querySelector('[data-time]');
  const phase = root.querySelector('[data-phase]');
  const tIcon = root.querySelector('[data-toggle-icon]');
  const draw = () => {
    const st = timer.state;
    time.textContent = timer.display();
    ring.style.strokeDashoffset = String(RING * (1 - timer.progress()));
    ring.style.stroke = st.phase === 'break' ? 'var(--good)' : 'var(--accent)';
    phase.textContent = st.mode === 'pomodoro'
      ? `${st.phase === 'focus' ? 'Focus' : 'Break'} · session ${st.cycles + (st.phase === 'focus' ? 1 : 0)}`
      : (st.running ? 'Running' : 'Stopwatch');
    tIcon.className = `ph ph-${st.running ? 'pause' : 'play'}`;
  };
  const off = timer.onTick(() => { if (!root.isConnected) return off(); draw(); });
  draw();

  root.querySelector('#t-task').addEventListener('change', (e) => timer.setTask(e.target.value));
  root.addEventListener('click', async (e) => {
    const m = e.target.closest('[data-mode]');
    if (m) { await timer.setMode(m.dataset.mode); return S.rerender(); }
    const t = e.target.closest('[data-t]')?.dataset.t;
    if (t === 'toggle') timer.toggle();
    if (t === 'stop') await timer.stop();
    if (t === 'skip') await timer.skip();
    if (t === 'focus') openFocus();
    if (e.target.closest('[data-act="del-entry"]') && await confirmModal('Delete session?', 'Logged time for this session will be removed.')) {
      await mutate('DELETE', `/api/time_entries/${e.target.closest('[data-entry]').dataset.entry}`);
    }
  });
}
