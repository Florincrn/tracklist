// Motor timer (Pomodoro + stopwatch). Starea traieste in localStorage ca sa supravietuiasca reload-ului.
import { S, mutate, setting, clock, esc, icon, localDate, toast } from './core.js';

const KEY = 'tl.timer';
const listeners = new Set();

const fresh = () => ({ mode: 'pomodoro', phase: 'focus', running: false, startedAt: null, accum: 0, taskId: null, cycles: 0 });

function load() {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return fresh(); }
}
let T = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(T)); } catch { /* storage blocat */ }
}

export const timer = {
  get state() { return T; },
  onTick(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  elapsed() { return T.accum + (T.running ? Date.now() - T.startedAt : 0); },
  target() {
    if (T.mode !== 'pomodoro') return null;
    const min = T.phase === 'focus'
      ? Number(setting('pomo_focus', 25))
      : (T.cycles > 0 && T.cycles % Number(setting('pomo_every', 4)) === 0 ? Number(setting('pomo_long', 15)) : Number(setting('pomo_break', 5)));
    return min * 60000;
  },
  remaining() { const t = this.target(); return t === null ? null : t - this.elapsed(); },
  display() { const r = this.remaining(); return clock(r === null ? this.elapsed() : r); },
  progress() { const t = this.target(); return t ? Math.min(1, this.elapsed() / t) : (this.elapsed() % 3600000) / 3600000; },
  taskTitle() { return S.data?.tasks.find((t) => t.id === T.taskId)?.title || null; },

  start() {
    if (T.running) return;
    askNotify();
    T.running = true;
    T.startedAt = Date.now();
    save(); emit();
  },
  pause() {
    if (!T.running) return;
    T.accum = this.elapsed();
    T.running = false;
    T.startedAt = null;
    save(); emit();
  },
  toggle() { T.running ? this.pause() : this.start(); },

  // Opreste si salveaza timpul lucrat (daca e focus sau stopwatch)
  async stop() {
    const sec = Math.round(this.elapsed() / 1000);
    const log = T.phase === 'focus' && sec >= 30;
    const taskId = T.taskId;
    const mode = T.mode;
    T = { ...fresh(), mode, taskId, cycles: T.cycles };
    save(); emit();
    if (log) await logTime(sec, mode === 'pomodoro' ? 'focus' : 'stopwatch', taskId);
  },
  async skip() {
    if (T.mode !== 'pomodoro') return;
    if (T.phase === 'focus') {
      const sec = Math.round(this.elapsed() / 1000);
      if (sec >= 30) await logTime(sec, 'focus', T.taskId);
      T.cycles += 1;
      T.phase = 'break';
    } else {
      T.phase = 'focus';
    }
    T.accum = 0;
    T.startedAt = T.running ? Date.now() : null;
    save(); emit();
  },
  async setMode(mode) {
    if (mode === T.mode) return;
    if (this.elapsed() > 0) await this.stop();
    T = { ...fresh(), mode, taskId: T.taskId };
    save(); emit();
  },
  setTask(id) {
    T.taskId = id ? Number(id) : null;
    save(); emit();
  },
  async startFor(taskId) {
    if (T.taskId !== taskId && this.elapsed() > 0 && T.phase === 'focus') await this.stop();
    T.taskId = taskId;
    if (T.phase !== 'focus') { T.phase = 'focus'; T.accum = 0; T.running = false; }
    this.start();
    toast(`Timer pornit: ${this.taskTitle() || 'task'}`);
  },
};

async function logTime(seconds, kind, taskId) {
  const exists = taskId && S.data?.tasks.some((t) => t.id === taskId);
  try {
    // Ziua in care a inceput sesiunea (o sesiune 23:50-00:20 ramane pe ziua de start)
    const day = localDate(new Date(Date.now() - seconds * 1000));
    await mutate('POST', '/api/time_entries', { seconds, kind, day, task_id: exists ? taskId : null });
  } catch { /* toast deja afisat */ }
}

function emit() { listeners.forEach((fn) => fn()); }

// Mai multe tab-uri: preia starea scrisa de alt tab (evita dubla inregistrare)
window.addEventListener('storage', (e) => {
  if (e.key === KEY) { T = load(); emit(); }
});

// Verifica finalul fazei Pomodoro
async function tick() {
  if (T.running && T.mode === 'pomodoro') {
    const target = timer.target();
    if (timer.elapsed() >= target) {
      // Plafon target+15min: PC-ul adormit nu inregistreaza ore false
      const elapsedNow = Math.min(timer.elapsed(), target + 15 * 60000);
      const wasFocus = T.phase === 'focus';
      if (wasFocus) {
        T.cycles += 1;
        T.phase = 'break';
        T.accum = 0;
        T.startedAt = Date.now();
        save();
        // Timpul real lucrat (focusul poate fi scurtat in timpul sesiunii)
        await logTime(Math.round(elapsedNow / 1000), 'focus', T.taskId);
        notify('Sesiune terminată', 'Ia o pauză scurtă.');
      } else {
        T.phase = 'focus';
        T.accum = 0;
        T.running = false;
        T.startedAt = null;
        save();
        notify('Pauza s-a terminat', 'Gata de o nouă sesiune.');
      }
    }
  }
  emit();
}
setInterval(tick, 250);

function askNotify() {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
}
function notify(title, body) {
  beep();
  toast(title);
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification(title, { body }); } catch { /* ignorat */ }
  }
}
function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.22);
    });
  } catch { /* audio indisponibil */ }
}

// Bara fixa de jos
export function mountTimerBar(el) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    const a = b.dataset.t;
    if (a === 'toggle') timer.toggle();
    if (a === 'stop') timer.stop();
    if (a === 'skip') timer.skip();
    if (a === 'focus') import('./focus.js').then((m) => m.openFocus());
  });
  let lastHtml = '';
  let lastKey = null;
  const draw = () => {
    const st = timer.state;
    // Redeseneaza pagina doar cand se schimba starea (ex. iconita "ruleaza" pe randul taskului)
    const key = `${st.running}|${st.taskId}|${st.mode}|${st.phase}`;
    if (lastKey !== null && key !== lastKey) S.rerender();
    lastKey = key;
    const active = st.running || timer.elapsed() > 0;
    const label = st.mode === 'pomodoro' ? (st.phase === 'focus' ? 'Focus' : 'Pauză') : 'Cronometru';
    const task = timer.taskTitle();
    el.className = `timerbar ${st.running ? 'running' : ''} ${st.phase === 'break' ? 'break' : ''}`;
    const html = `
      <span class="chip ${st.phase === 'break' ? 'good' : 'accent'}">${icon(st.mode === 'pomodoro' ? 'timer' : 'clock-clockwise')}${label}</span>
      <span class="t-time">${timer.display()}</span>
      <span class="t-info">${task ? `<b>${esc(task)}</b>` : (active ? 'Fără task' : 'Pornește timerul de aici sau de pe un task')}</span>
      <button class="icon-btn play" data-t="toggle" title="${st.running ? 'Pauză' : 'Start'}">${icon(st.running ? 'pause' : 'play')}</button>
      ${st.mode === 'pomodoro' ? `<button class="icon-btn" data-t="skip" title="Sari peste fază">${icon('skip-forward')}</button>` : ''}
      <button class="icon-btn" data-t="stop" title="Oprește și salvează" ${active ? '' : 'disabled'}>${icon('stop')}</button>
      <button class="icon-btn" data-t="focus" title="Mod Focus">${icon('corners-out')}</button>
      <a class="icon-btn" href="#/timer" title="Deschide Timer">${icon('arrow-square-out')}</a>`;
    if (html !== lastHtml) { el.innerHTML = html; lastHtml = html; }
    document.title = active ? `${timer.display()} · ${label}` : 'Tracklist';
  };
  timer.onTick(draw);
  draw();
}
