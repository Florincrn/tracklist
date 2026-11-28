// Content Planner: 5-column pipeline board, autosaving script editor, and monthly calendar.
import { S, api, refresh, mutate, esc, icon, fmtDate, openModal, confirmModal, optionList, toast } from '../core.js';
import * as cal from './content-calendar.js';

export const STATUS = [['idea', 'Idea'], ['script', 'Scripted'], ['filmed', 'Filmed'], ['edited', 'Edited'], ['posted', 'Posted']];
export const PLATFORM = [['both', 'TikTok + Reels'], ['tiktok', 'TikTok'], ['reels', 'Instagram Reels']];
const CHECKS = [['ck_film', 'Filmed'], ['ck_edit', 'Edited'], ['ck_thumb', 'Thumbnail'], ['ck_caption', 'Caption']];
export const statusLabel = (s) => (STATUS.find(([k]) => k === s) || STATUS[0])[1];
const platformChips = (p) => (p === 'both' ? ['tiktok', 'reels'] : [p])
  .map((x) => `<span class="chip">${icon(x === 'tiktok' ? 'tiktok-logo' : 'instagram-logo')}${x === 'tiktok' ? 'TikTok' : 'Reels'}</span>`).join('');
export const checkCount = (v) => CHECKS.filter(([k]) => v[k]).length;

let tab = 'board';

export function videoCard(v) {
  return `
  <a class="vcard" href="#/content/${v.id}" draggable="true" data-video="${v.id}">
    <div class="vcard-title">${esc(v.title)}</div>
    ${v.hook ? `<div class="vcard-hook">${esc(v.hook)}</div>` : ''}
    <div class="meta">${platformChips(v.platform)}
      ${v.date ? `<span>${icon('calendar-blank')} ${fmtDate(v.date)}</span>` : ''}
      <span>${icon('check-square')} ${checkCount(v)}/4</span></div>
  </a>`;
}

function board() {
  return `<div class="board">${STATUS.map(([k, l]) => {
    const list = S.data.videos.filter((v) => v.status === k);
    return `
    <div class="board-col" data-drop-status="${k}">
      <div class="board-head"><span>${l}</span><span class="faint num">${list.length}</span></div>
      ${list.map(videoCard).join('') || '<div class="board-empty">Drop here</div>'}
    </div>`;
  }).join('')}</div>`;
}

export function newVideoModal(date = null) {
  openModal({
    title: 'New video',
    fields: `<div class="form-grid">
      <div class="field full"><label for="v-t">Title / idea</label><input class="input" id="v-t" name="title" maxlength="200" placeholder="e.g. 3 budgeting mistakes that drain your cash"></div>
      <div class="field"><label for="v-p">Platform</label><select class="input" id="v-p" name="platform">${optionList(PLATFORM, 'both')}</select></div>
      <div class="field"><label for="v-d">Publish date (optional)</label><input class="input" type="date" id="v-d" name="date" value="${esc(date || '')}"></div></div>`,
    submit: 'Create & open',
    onSubmit: async (f) => {
      if (!f.title.trim()) throw new Error('Enter a title');
      const v = await mutate('POST', '/api/videos', { title: f.title, platform: f.platform, date: f.date || null });
      location.hash = `#/content/${v.id}`;
    },
  });
}

function editor(v) {
  const words = (v.script || '').trim().split(/\s+/).filter(Boolean).length;
  return `
  <div class="page-head">
    <div><a class="btn btn-ghost btn-sm" href="#/content" style="margin-left:-10px">${icon('arrow-left')}Back to Content</a>
      <h1 style="margin-top:6px">${esc(v.title)}</h1></div>
    <div class="actions">
      <span class="muted" data-dirty style="align-self:center"></span>
      <button class="btn" data-act="del-video">${icon('trash')}Delete</button>
      <button class="btn btn-primary" data-act="save-video">${icon('floppy-disk')}Save</button>
    </div>
  </div>
  <form class="grid split-r" data-editor>
    <div class="stack">
      <div class="card stack" style="gap:14px">
        <div class="field"><label for="e-title">Title</label><input class="input" id="e-title" name="title" maxlength="200" value="${esc(v.title)}"></div>
        <div class="field"><label for="e-hook">Hook (opening line)</label><input class="input" id="e-hook" name="hook" maxlength="300" value="${esc(v.hook || '')}" placeholder="What stops viewers mid-scroll in the first 2 seconds?"></div>
        <div class="field"><label for="e-script">Script <span class="faint" data-words>${words} words · ~${Math.round(words / 2.5)}s read</span></label>
          <textarea class="input script" id="e-script" name="script" placeholder="Write your script here...">${esc(v.script || '')}</textarea></div>
      </div>
      <div class="card stack" style="gap:14px">
        <div class="field"><label for="e-cap">Caption & hashtags</label><textarea class="input" id="e-cap" name="caption" placeholder="Post copy and #hashtags">${esc(v.caption || '')}</textarea></div>
        <div class="field"><label for="e-notes">Production notes & references</label><textarea class="input" id="e-notes" name="notes">${esc(v.notes || '')}</textarea></div>
      </div>
    </div>
    <div class="stack">
      <div class="card stack" style="gap:14px">
        <div class="field"><label for="e-status">Status</label><select class="input" id="e-status" name="status">${optionList(STATUS, v.status)}</select></div>
        <div class="field"><label for="e-plat">Platform</label><select class="input" id="e-plat" name="platform">${optionList(PLATFORM, v.platform)}</select></div>
        <div class="field"><label for="e-date">Publish date</label><input class="input" type="date" id="e-date" name="date" value="${esc(v.date || '')}"></div>
        <div class="field"><label for="e-dur">Estimated length (seconds)</label><input class="input num" type="number" min="1" max="3600" id="e-dur" name="duration" value="${Number(v.duration) || ''}" placeholder="e.g. 45"></div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Production checklist</h2><span class="muted num">${checkCount(v)}/4</span></div>
        ${CHECKS.map(([k, l]) => `
          <label class="check-row"><input type="checkbox" name="${k}" ${v[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}
      </div>
    </div>
  </form>`;
}

function readEditor(form) {
  const f = Object.fromEntries(new FormData(form).entries());
  const body = {
    title: f.title, hook: f.hook, script: f.script, caption: f.caption, notes: f.notes,
    status: f.status, platform: f.platform, date: f.date || null, duration: f.duration ? Number(f.duration) : null,
  };
  CHECKS.forEach(([k]) => { body[k] = form.elements[k].checked; });
  return body;
}

export function render(param) {
  if (param) {
    const v = S.data.videos.find((x) => x.id === Number(param));
    if (v) return editor(v);
    return `<div class="empty">${icon('video-camera-slash')}Video not found. <a href="#/content" style="color:var(--accent)">Back to Content</a></div>`;
  }
  const count = (s) => S.data.videos.filter((v) => v.status === s).length;
  return `
  <div class="page-head">
    <div><h1>Content</h1><div class="sub">${S.data.videos.length} videos · ${count('posted')} posted</div></div>
    <div class="actions">
      <div class="seg"><button data-tab="board" class="${tab === 'board' ? 'on' : ''}">Board</button><button data-tab="calendar" class="${tab === 'calendar' ? 'on' : ''}">Calendar</button></div>
      <button class="btn btn-primary" data-act="new-video">${icon('plus')}New video</button>
    </div>
  </div>
  ${tab === 'board' ? board() : cal.render()}`;
}

// Editor state (single active editor). rev increments on every keystroke so a completed save
// clears dirty only when nothing newer was typed in flight.
let dirty = false;
let saving = false;
let rev = 0;
let flush = null; // immediately saves active editor on route change or tab close

export const isDirty = () => dirty || saving || !!document.activeElement?.closest?.('[data-editor]');

window.addEventListener('hashchange', () => flush?.(false));
window.addEventListener('beforeunload', () => flush?.(true));

export function bind(root, param) {
  flush?.(false);
  flush = null;
  dirty = false;
  const form = root.querySelector('[data-editor]');
  if (form) {
    const id = Number(param);
    let autoTimer = null;
    const status = (t) => { const d = root.querySelector('[data-dirty]'); if (d) d.textContent = t; };
    form.addEventListener('input', (e) => {
      dirty = true;
      rev++;
      status('Saving...');
      clearTimeout(autoTimer);
      autoTimer = setTimeout(() => save(true), 1200);
      if (e.target.name === 'title') root.querySelector('h1').textContent = e.target.value || 'Untitled';
      if (e.target.name === 'script') {
        const w = e.target.value.trim().split(/\s+/).filter(Boolean).length;
        root.querySelector('[data-words]').textContent = `${w} words · ~${Math.round(w / 2.5)}s read`;
      }
    });
    const save = async (silent = false) => {
      clearTimeout(autoTimer);
      const body = readEditor(form);
      if (!body.title.trim()) return toast('Title cannot be empty', 'error');
      const r = rev;
      saving = true;
      try {
        await api('PATCH', `/api/videos/${id}`, body);
        await refresh();
      } catch (ex) {
        return toast(ex.message, 'error');
      } finally {
        saving = false;
      }
      if (rev === r) dirty = false;
      if (!root.isConnected) return S.rerender();
      status(dirty ? 'Saving...' : 'Saved');
      if (!silent) toast('Saved');
    };
    flush = (unloading) => {
      if (!dirty) return;
      clearTimeout(autoTimer);
      const body = readEditor(form);
      if (!body.title.trim()) return;
      dirty = false;
      if (unloading) {
        fetch(`/api/videos/${id}`, { method: 'PATCH', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      } else {
        api('PATCH', `/api/videos/${id}`, body).then(refresh).then(() => S.rerender()).catch((ex) => toast(ex.message, 'error'));
      }
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
    root.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); } });
    root.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-act]')?.dataset.act;
      if (a === 'save-video') save();
      if (a === 'del-video' && await confirmModal('Delete video?', 'The script, notes, and production checklist will be permanently removed.')) {
        dirty = false;
        flush = null;
        clearTimeout(autoTimer);
        await mutate('DELETE', `/api/videos/${id}`);
        location.hash = '#/content';
      }
    });
    return;
  }
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) { tab = t.dataset.tab; return S.rerender(); }
    if (e.target.closest('[data-act="new-video"]')) return newVideoModal();
  });
  root.addEventListener('dragstart', (e) => {
    const c = e.target.closest('[data-video]');
    if (c) e.dataTransfer.setData('text/plain', c.dataset.video);
  });
  root.addEventListener('dragover', (e) => {
    const z = e.target.closest('[data-drop-status], [data-drop-day], [data-drop-unscheduled]');
    if (z) { e.preventDefault(); z.classList.add('drop-on'); }
  });
  root.addEventListener('dragleave', (e) => e.target.closest('.drop-on')?.classList.remove('drop-on'));
  root.addEventListener('drop', async (e) => {
    const z = e.target.closest('[data-drop-status], [data-drop-day], [data-drop-unscheduled]');
    const id = Number(e.dataTransfer.getData('text/plain'));
    if (!z || !id) return;
    e.preventDefault();
    if (z.dataset.dropStatus) await mutate('PATCH', `/api/videos/${id}`, { status: z.dataset.dropStatus });
    else if (z.dataset.dropDay) await mutate('PATCH', `/api/videos/${id}`, { date: z.dataset.dropDay });
    else if (S.data.videos.find((v) => v.id === id)?.status === 'posted') toast('Already posted videos remain on the calendar', 'error');
    else await mutate('PATCH', `/api/videos/${id}`, { date: null });
  });
  if (tab === 'calendar') cal.bind(root);
}
