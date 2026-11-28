// Focus Mode: distraction-free full-screen overlay with active task, timer, and subtasks.
import { S, mutate, esc, icon } from './core.js';
import { timer } from './timer.js';

let el = null;
let off = null;

function body() {
  const st = timer.state;
  const task = S.data.tasks.find((t) => t.id === st.taskId);
  const subs = task ? S.data.tasks.filter((t) => t.parent_id === task.id) : [];
  const phase = st.mode === 'pomodoro' ? (st.phase === 'focus' ? 'Focus' : 'Break') : 'Stopwatch';
  return `
    <button class="icon-btn focus-close" data-f="close" title="Exit (Esc)">${icon('x')}</button>
    <div class="focus-inner">
      <span class="chip ${st.phase === 'break' ? 'good' : 'accent'}" data-f-phase>${phase}</span>
      <h2 class="focus-task">${task ? esc(task.title) : 'Unassigned session'}</h2>
      <div class="focus-time num" data-f-time>${timer.display()}</div>
      <div class="timer-controls">
        <button class="btn btn-round" data-f="stop" title="Stop and save">${icon('stop')}</button>
        <button class="btn btn-primary btn-round" style="width:64px;height:64px" data-f="toggle"><i class="ph ph-${st.running ? 'pause' : 'play'}" data-f-icon></i></button>
        <button class="btn btn-round" data-f="skip" ${st.mode === 'pomodoro' ? '' : 'disabled style="opacity:.4"'}>${icon('skip-forward')}</button>
      </div>
      ${subs.length ? `<div class="focus-subs">${subs.map((s) => `
        <button class="focus-sub ${s.done ? 'done' : ''}" data-sub="${s.id}"><span class="check ${s.done ? 'on' : ''}">${icon('check')}</span>${esc(s.title)}</button>`).join('')}</div>` : ''}
    </div>`;
}

let lastTask;
function draw() {
  if (!el) return;
  const st = timer.state;
  if (st.taskId !== lastTask) { lastTask = st.taskId; el.innerHTML = body(); }
  el.querySelector('[data-f-time]').textContent = timer.display();
  el.querySelector('[data-f-icon]').className = `ph ph-${st.running ? 'pause' : 'play'}`;
  el.querySelector('[data-f-phase]').textContent = st.mode === 'pomodoro' ? (st.phase === 'focus' ? 'Focus' : 'Break') : 'Stopwatch';
}

function onKey(e) {
  if (e.key === 'Escape') closeFocus();
  if (e.key === ' ' && e.target === document.body) { e.preventDefault(); timer.toggle(); }
}

export function openFocus() {
  if (el) return;
  el = document.createElement('div');
  el.className = 'focus';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Focus Mode');
  el.innerHTML = body();
  lastTask = timer.state.taskId;
  document.body.appendChild(el);
  el.addEventListener('click', async (e) => {
    const f = e.target.closest('[data-f]')?.dataset.f;
    if (f === 'close') return closeFocus();
    if (f === 'toggle') timer.toggle();
    if (f === 'stop') await timer.stop();
    if (f === 'skip') await timer.skip();
    const sub = e.target.closest('[data-sub]');
    if (sub) {
      const s = S.data.tasks.find((t) => t.id === Number(sub.dataset.sub));
      await mutate('PATCH', `/api/tasks/${s.id}`, { done: !s.done });
      if (el) el.innerHTML = body();
    }
  });
  document.addEventListener('keydown', onKey);
  off = timer.onTick(draw);
}

export function closeFocus() {
  if (!el) return;
  el.remove();
  el = null;
  off?.();
  document.removeEventListener('keydown', onKey);
}
