// Monthly publishing calendar + unscheduled video ideas queue.
import { S, esc, icon, thisMonth, shiftMonth, monthName, today, localDate, openModal, optionList, mutate } from '../core.js';
import { videoCard, newVideoModal, statusLabel } from './content.js';

let month = thisMonth();
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function days() {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  const start = new Date(y, m - 1, 1 - offset);
  const total = Math.ceil((offset + new Date(y, m, 0).getDate()) / 7) * 7;
  return Array.from({ length: total }, (_, i) => localDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
}

export function render() {
  const t0 = today();
  const unscheduled = S.data.videos.filter((v) => !v.date && v.status !== 'posted');
  return `
  <div class="grid cal-layout">
    <div class="card">
      <div class="card-head">
        <h2>${esc(monthName(month))}</h2>
        <div class="actions">
          <button class="icon-btn" data-cal="prev" title="Previous month">${icon('caret-left')}</button>
          <button class="btn btn-sm" data-cal="today">Today</button>
          <button class="icon-btn" data-cal="next" title="Next month">${icon('caret-right')}</button>
        </div>
      </div>
      <div class="cal">
        ${WEEKDAYS.map((d) => `<div class="cal-wd">${d}</div>`).join('')}
        ${days().map((d) => {
          const vids = S.data.videos.filter((v) => v.date === d);
          return `
          <div class="cal-day ${d.slice(0, 7) !== month ? 'out' : ''} ${d === t0 ? 'is-today' : ''}" data-drop-day="${d}" data-day="${d}">
            <div class="cal-num">${Number(d.slice(8))}</div>
            ${vids.map((v) => `<a class="cal-chip st-${esc(v.status)}" href="#/content/${Number(v.id)}" draggable="true" data-video="${Number(v.id)}" title="${esc(v.title)} · ${statusLabel(v.status)}">${esc(v.title)}</a>`).join('')}
          </div>`;
        }).join('')}
      </div>
    </div>
    <div class="card" data-drop-unscheduled="1">
      <div class="card-head"><h2>Unscheduled ideas</h2><span class="muted num">${unscheduled.length}</span></div>
      <p class="muted" style="margin:0 0 12px;font-size:12.5px">Drag an idea onto any calendar day to schedule it, or drag it back here to unschedule.</p>
      <div class="stack" style="gap:10px">${unscheduled.map(videoCard).join('') || `<div class="empty">${icon('lightbulb')}No unscheduled ideas waiting.</div>`}</div>
    </div>
  </div>`;
}

function dayModal(day) {
  const unscheduled = S.data.videos.filter((v) => !v.date && v.status !== 'posted');
  if (!unscheduled.length) return newVideoModal(day);
  openModal({
    title: `Schedule for ${day}`,
    fields: `<div class="field"><label for="c-v">Pick an idea</label>
      <select class="input" id="c-v" name="video">${optionList([...unscheduled.map((v) => [v.id, v.title]), ['__new', '+ New video']], unscheduled[0].id)}</select></div>`,
    submit: 'Schedule',
    onSubmit: async (f) => {
      if (f.video === '__new') return setTimeout(() => newVideoModal(day), 0);
      await mutate('PATCH', `/api/videos/${f.video}`, { date: day });
    },
  });
}

export function bind(root) {
  root.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cal]')?.dataset.cal;
    if (c) {
      month = c === 'today' ? thisMonth() : shiftMonth(month, c === 'next' ? 1 : -1);
      return S.rerender();
    }
    const day = e.target.closest('[data-day]');
    if (day && !e.target.closest('[data-video]')) dayModal(day.dataset.day);
  });
}
