// Calendar lunar pentru videoclipuri + lista de idei neprogramate.
import { S, esc, icon, thisMonth, shiftMonth, monthName, today, localDate, openModal, optionList, mutate } from '../core.js';
import { videoCard, newVideoModal, statusLabel } from './content.js';

let month = thisMonth();
const WEEKDAYS = ['Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm', 'Dum'];

function days() {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const offset = (first.getDay() + 6) % 7; // luni = 0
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
        <h2 style="text-transform:capitalize">${esc(monthName(month))}</h2>
        <div class="actions">
          <button class="icon-btn" data-cal="prev" title="Luna anterioară">${icon('caret-left')}</button>
          <button class="btn btn-sm" data-cal="today">Azi</button>
          <button class="icon-btn" data-cal="next" title="Luna următoare">${icon('caret-right')}</button>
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
      <div class="card-head"><h2>Idei neprogramate</h2><span class="muted num">${unscheduled.length}</span></div>
      <p class="muted" style="margin:0 0 12px;font-size:12.5px">Trage o idee pe o zi din calendar. Trage înapoi aici ca s-o scoți din calendar.</p>
      <div class="stack" style="gap:10px">${unscheduled.map(videoCard).join('') || `<div class="empty">${icon('lightbulb')}Nicio idee în așteptare.</div>`}</div>
    </div>
  </div>`;
}

function dayModal(day) {
  const unscheduled = S.data.videos.filter((v) => !v.date && v.status !== 'posted');
  if (!unscheduled.length) return newVideoModal(day);
  openModal({
    title: `Programează pe ${day.split('-').reverse().join('.')}`,
    fields: `<div class="field"><label for="c-v">Alege o idee</label>
      <select class="input" id="c-v" name="video">${optionList([...unscheduled.map((v) => [v.id, v.title]), ['__new', '+ Video nou']], unscheduled[0].id)}</select></div>`,
    submit: 'Programează',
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
