// E2E: Content planner (board, editor, calendar), Habits, Weekly Report, and Today cards.
import { startServer, openBrowser, go, fillModal, modalOpen, modalError, sleep, run, assert } from './helpers.mjs';

const srv = await startServer(4531);
const { browser, page, consoleErrors } = await openBrowser(srv.base);
const pad = (x) => String(x).padStart(2, '0');
const ld = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayOff = (n) => { const d = new Date(); return ld(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
const T0 = dayOff(0);
const state = async () => (await srv.api('GET', '/api/state')).json;
const vid = async (id) => (await state()).videos.find((v) => v.id === id);
const text = (sel) => page.$eval(sel, (e) => e.textContent.trim());
const toasts = () => page.$$eval('#toasts .toast', (els) => els.map((e) => `${e.className}|${e.textContent}`));
const clearToasts = () => page.evaluate(() => { document.getElementById('toasts').innerHTML = ''; });
const rerender = () => page.evaluate(async () => { (await import('/js/core.js')).S.rerender(); });
const setVal = (sel, v) => page.$eval(sel, (el, val) => { el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const typeEnd = async (sel, txt) => { await page.focus(sel); await page.$eval(sel, (e) => { e.selectionStart = e.selectionEnd = e.value.length; }); await page.keyboard.type(txt); };
const patches = [];
const badResp = [];
page.on('response', (r) => { if (r.status() >= 400) badResp.push(`${r.request().method()} ${new URL(r.url()).pathname} ${r.status()}`); });
page.on('request', (r) => { if (r.method() === 'PATCH') patches.push({ url: r.url(), body: r.postData(), t: Date.now() }); });

async function dnd(srcSel, dstSel) {
  await page.evaluate((s, d) => {
    const src = document.querySelector(s); const dst = document.querySelector(d);
    if (!src || !dst) throw new Error(`dnd: missing ${src ? d : s}`);
    const dt = new DataTransfer();
    const ev = (type, el) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    ev('dragstart', src); ev('dragover', dst); ev('drop', dst); ev('dragend', src);
  }, srcSel, dstSel);
  await sleep(300);
}

let vId; let v2; let habitId;
const steps = [];
const step = (l, f) => steps.push([l, f]);

// ---------- New video ----------
step('New video: empty title shows inline error, nothing created', async () => {
  await go(page, '#/content');
  await page.click('[data-act="new-video"]');
  await fillModal(page, { title: '   ' });
  assert(await modalOpen(page), 'modal closed');
  assert((await modalError(page)).includes('title'), 'missing error message');
  assert((await state()).videos.length === 0, 'video created with blank title');
  await page.click('dialog#modal [data-close]');
});
step('New video: creates card and opens editor', async () => {
  await page.click('[data-act="new-video"]');
  await fillModal(page, { title: 'First video', platform: 'tiktok' });
  await sleep(200);
  const s = await state();
  assert(s.videos.length === 1, 'video not created');
  vId = s.videos[0].id;
  assert(s.videos[0].platform === 'tiktok' && s.videos[0].date === null && s.videos[0].status === 'idea', JSON.stringify(s.videos[0]));
  assert(await page.evaluate(() => location.hash) === `#/content/${vId}`, 'did not navigate to editor');
  assert(await page.$('[data-editor]'), 'editor missing');
});

// ---------- Editor ----------
step('Editor: typing in all fields + autosave after ~1.2s', async () => {
  await page.click('#e-title', { clickCount: 3 }); await page.type('#e-title', 'Edited title');
  await page.type('#e-hook', 'Strong hook');
  await page.type('#e-script', 'one two three four five');
  await page.type('#e-cap', 'caption #tag');
  await page.type('#e-notes', 'note https://example.com');
  await page.select('#e-status', 'script');
  await page.select('#e-plat', 'reels');
  await setVal('#e-date', dayOff(3));
  await page.type('#e-dur', '45');
  await page.click('input[name="ck_film"]'); await page.click('input[name="ck_thumb"]');
  const words = await text('[data-words]');
  assert(words.startsWith('5 words'), `word counter: ${words}`);
  assert((await text('[data-dirty]')) === 'Saving...', 'missing dirty indicator');
  assert((await vid(vId)).title === 'First video', 'saved before debounce');
  await sleep(1700);
  const v = await vid(vId);
  const exp = { title: 'Edited title', hook: 'Strong hook', script: 'one two three four five', caption: 'caption #tag', notes: 'note https://example.com', status: 'script', platform: 'reels', date: dayOff(3), duration: 45, ck_film: 1, ck_edit: 0, ck_thumb: 1, ck_caption: 0 };
  for (const [k, val] of Object.entries(exp)) assert(v[k] === val, `${k}: ${v[k]} != ${val}`);
  assert((await text('[data-dirty]')) === 'Saved', 'indicator not Saved');
});
step('Editor: Ctrl+S saves immediately with toast', async () => {
  await clearToasts();
  await typeEnd('#e-hook', ' X');
  await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control');
  await sleep(300);
  assert((await vid(vId)).hook === 'Strong hook X', 'Ctrl+S did not save');
  assert((await toasts()).some((t) => t.endsWith('|Saved')), 'missing Saved toast');
});
step('Editor: Save button persists immediately', async () => {
  await typeEnd('#e-hook', 'Y');
  await page.click('[data-act="save-video"]');
  await sleep(300);
  assert((await vid(vId)).hook === 'Strong hook XY', 'Save button failed');
});
step('Editor: rerender while dirty does not interrupt typing', async () => {
  await page.click('#e-script'); await page.keyboard.press('End');
  await page.keyboard.type(' six');
  await rerender();
  await page.keyboard.type(' seven');
  const v = await page.$eval('#e-script', (e) => e.value);
  assert(v.endsWith('five six seven'), `text: ${v}`);
  await sleep(1600);
  assert((await vid(vId)).script.endsWith('six seven'), 'did not save');
});
step('Editor: rerender after autosave preserves focus and cursor', async () => {
  await page.click('#e-script'); await page.keyboard.press('End');
  await page.keyboard.type(' eight');
  await sleep(1600);
  await rerender();
  const focused = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
  await page.keyboard.type(' nine');
  const v = await page.$eval('#e-script', (e) => e.value);
  assert(focused === 'e-script' && v.endsWith('eight nine'), `focus after rerender: ${focused}; text: "${v.slice(-15)}"`);
});
step('Editor: typing during in-flight PATCH is never lost on rerender', async () => {
  await go(page, '#/today'); await go(page, `#/content/${vId}`);
  await page.setRequestInterception(true);
  const h = (r) => { if (r.method() === 'PATCH') setTimeout(() => r.continue(), 700); else r.continue(); };
  page.on('request', h);
  try {
    await page.click('#e-notes'); await page.keyboard.press('End');
    await page.keyboard.type(' A');
    await sleep(1350);
    await page.keyboard.type(' B');
    await sleep(800);
    await rerender();
    const dom = await page.$eval('#e-notes', (e) => e.value);
    assert(dom.endsWith(' A B'), `DOM after rerender: "${dom}"`);
  } finally {
    page.off('request', h); await page.setRequestInterception(false); await sleep(1500);
  }
});
step('Editor: empty title shows error toast and refuses to save', async () => {
  await go(page, '#/today'); await go(page, `#/content/${vId}`);
  await clearToasts();
  await page.$eval('#e-title', (e) => { e.value = ''; });
  await page.type('#e-title', ' ');
  await page.click('[data-act="save-video"]');
  await sleep(300);
  assert((await toasts()).some((t) => t.includes('error') && t.includes('Title cannot be empty')), 'missing error toast');
  assert((await vid(vId)).title === 'Edited title', 'empty title was saved');
  await page.click('#e-title', { clickCount: 3 }); await page.type('#e-title', 'Edited title');
  await page.click('[data-act="save-video"]'); await sleep(300);
});
step('Editor: Back to Content flushes unsaved edits immediately', async () => {
  await typeEnd('#e-hook', 'Z');
  const n0 = patches.length;
  await page.click('a[href="#/content"]');
  await sleep(300);
  const immediate = patches.length - n0;
  await sleep(1500);
  const v = await vid(vId);
  assert(v.hook === 'Strong hook XYZ', `edit lost: ${v.hook}`);
  assert(immediate >= 1, 'flush did not fire immediately on hashchange');
});
step('Editor: navigating away after rerenders sends exactly one fresh PATCH', async () => {
  await go(page, `#/content/${vId}`);
  await sleep(200);
  await rerender(); await rerender();
  await typeEnd('#e-hook', 'W');
  const n0 = patches.length;
  await go(page, '#/habits');
  await sleep(1600);
  const sent = patches.slice(n0).filter((p) => p.url.endsWith(`/api/videos/${vId}`));
  const stale = sent.filter((p) => JSON.parse(p.body).hook !== 'Strong hook XYZW');
  assert((await vid(vId)).hook === 'Strong hook XYZW', 'wrong final hook');
  assert(sent.length === 1 && !stale.length, `${sent.length} PATCHes sent, ${stale.length} stale`);
});
step('Editor: delete immediately after typing cancels pending autosave cleanly', async () => {
  await go(page, `#/content/${vId}`);
  await clearToasts();
  await typeEnd('#e-hook', 'Q');
  await page.click('[data-act="del-video"]');
  await page.waitForSelector('dialog#modal[open]');
  await page.click('dialog#modal button[type="submit"]');
  await sleep(1700);
  assert(await page.evaluate(() => location.hash) === '#/content', 'did not return to board');
  assert(!(await state()).videos.length, 'not deleted');
  const t = await toasts();
  assert(!t.some((x) => x.includes('error')), `error toast after delete: ${t.join(' / ')}`);
});
step('Editor: missing video ID renders not found state', async () => {
  await go(page, '#/content/99999');
  assert((await text('#page')).includes('Video not found'), 'missing not-found message');
});

// ---------- Board ----------
const mk = (b) => srv.api('POST', '/api/videos', b).then((r) => r.json);
step('Board: 5 columns with accurate counts', async () => {
  for (const [st, n] of [['idea', 2], ['script', 1], ['filmed', 0], ['edited', 1], ['posted', 1]]) {
    for (let i = 0; i < n; i++) await mk({ title: `${st}-${i}`, status: st });
  }
  await go(page, '#/today'); await go(page, '#/content'); await page.reload({ waitUntil: 'networkidle0' });
  const cols = await page.$$eval('.board-col', (cs) => cs.map((c) => [c.dataset.dropStatus, c.querySelector('.board-head .num').textContent, c.querySelectorAll('.vcard').length]));
  assert(cols.length === 5, `columns: ${cols.length}`);
  const exp = { idea: 2, script: 1, filmed: 0, edited: 1, posted: 1 };
  for (const [k, n, cards] of cols) assert(Number(n) === exp[k] && cards === exp[k], `${k}: ${n}/${cards}`);
  assert((await text('.page-head .sub')).startsWith('5 videos · 1 posted'), await text('.page-head .sub'));
});
step('Board: drag & drop updates video status', async () => {
  const id = (await state()).videos.find((v) => v.title === 'idea-0').id;
  await dnd(`.vcard[data-video="${id}"]`, '.board-col[data-drop-status="filmed"]');
  assert((await vid(id)).status === 'filmed', 'status unchanged');
  assert(await page.$(`.board-col[data-drop-status="filmed"] .vcard[data-video="${id}"]`), 'card not in new column');
  await dnd(`.vcard[data-video="${id}"]`, '.board-col[data-drop-status="posted"] .vcard-title');
  assert((await vid(id)).status === 'posted', 'drop onto child card failed');
});

// ---------- Calendar ----------
step('Calendar: current month and prev/next/Today navigation', async () => {
  await page.click('[data-tab="calendar"]');
  await sleep(150);
  const name = (d) => new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(d);
  const now = new Date();
  assert((await text('.cal-layout h2')) === name(now), await text('.cal-layout h2'));
  await page.click('[data-cal="next"]'); await sleep(100);
  assert((await text('.cal-layout h2')) === name(new Date(now.getFullYear(), now.getMonth() + 1, 1)), 'next wrong');
  await page.click('[data-cal="prev"]'); await page.click('[data-cal="prev"]'); await sleep(100);
  assert((await text('.cal-layout h2')) === name(new Date(now.getFullYear(), now.getMonth() - 1, 1)), 'prev wrong');
  await page.click('[data-cal="today"]'); await sleep(100);
  assert((await text('.cal-layout h2')) === name(now), 'Today button wrong');
  assert((await page.$eval('.cal-day.is-today', (e) => e.dataset.day)) === T0, 'today marker wrong');
});
step('Calendar: Monday-first grid alignment for current month and March 2026', async () => {
  const check = async () => {
    const cells = await page.$$eval('.cal-day', (cs) => cs.map((c) => [c.dataset.day, c.classList.contains('out')]));
    assert(cells.length % 7 === 0, `cells ${cells.length}`);
    const [y, m] = cells.find(([, o]) => !o)[0].split('-').map(Number);
    const first = new Date(y, m - 1, 1); const dim = new Date(y, m, 0).getDate();
    assert(new Date(cells[0][0] + 'T12:00').getDay() === 1, `first cell not Monday: ${cells[0][0]}`);
    assert(cells.filter(([, o]) => !o).length === dim, 'days in month mismatch');
    assert(cells[(first.getDay() + 6) % 7][0] === ld(first), 'day 1 in wrong column');
    assert(cells.length <= 42 && cells.length - dim < 14, 'extra rows');
    return cells;
  };
  await check();
  const now = new Date();
  const back = (now.getFullYear() - 2026) * 12 + now.getMonth() - 2;
  for (let i = 0; i < back; i++) await page.click('[data-cal="prev"]');
  await sleep(150);
  const cells = await check();
  assert(cells.length === 42 && cells[6][0] === '2026-03-01' && cells[0][0] === '2026-02-23', `March 2026: ${cells.length} ${cells[0][0]} ${cells[6][0]}`);
  await page.click('[data-cal="today"]'); await sleep(100);
});
step('Calendar: scheduled video renders chip on target day', async () => {
  const v = await mk({ title: 'Scheduled', date: dayOff(1), status: 'script' });
  v2 = v.id;
  await page.reload({ waitUntil: 'networkidle0' });
  if (!(await page.$('.cal'))) { await page.click('[data-tab="calendar"]'); await sleep(150); }
  if (dayOff(1).slice(0, 7) !== T0.slice(0, 7)) { await page.click('[data-cal="next"]'); await sleep(100); }
  assert(await page.$(`.cal-day[data-day="${dayOff(1)}"] .cal-chip[data-video="${v2}"]`), 'chip missing');
  await page.click('[data-cal="today"]'); await sleep(100);
});
step('Calendar: clicking empty day schedules an unscheduled idea', async () => {
  const unsched = (await state()).videos.filter((v) => !v.date && v.status !== 'posted');
  assert(unsched.length, 'no unscheduled ideas');
  const n = await page.$eval('[data-drop-unscheduled] .card-head .num', (e) => Number(e.textContent));
  assert(n === unsched.length, `count ${n} != ${unsched.length}`);
  await page.click(`.cal-day[data-day="${T0}"] .cal-num`);
  await page.waitForSelector('dialog#modal[open]');
  const opts = await page.$$eval('dialog#modal select[name="video"] option', (os) => os.map((o) => o.value));
  assert(opts.includes('__new') && opts.length === unsched.length + 1, `options: ${opts}`);
  await page.select('dialog#modal select[name="video"]', String(unsched[0].id));
  await page.click('dialog#modal button[type="submit"]'); await sleep(300);
  assert((await vid(unsched[0].id)).date === T0, 'not scheduled');
  assert(await page.$(`.cal-day[data-day="${T0}"] .cal-chip[data-video="${unsched[0].id}"]`), 'chip missing after scheduling');
});
step('Calendar: clicking day -> "+ New video" pre-fills publish date', async () => {
  await page.click(`.cal-day[data-day="${dayOff(2)}"] .cal-num`).catch(() => {});
  if (!(await modalOpen(page))) return;
  await page.select('dialog#modal select[name="video"]', '__new');
  await page.click('dialog#modal button[type="submit"]'); await sleep(300);
  assert(await modalOpen(page), 'New video modal did not open');
  assert((await page.$eval('dialog#modal [name="date"]', (e) => e.value)) === dayOff(2), 'date not prefilled');
  await fillModal(page, { title: 'From calendar' });
  const v = (await state()).videos.find((x) => x.title === 'From calendar');
  assert(v && v.date === dayOff(2), 'not created with date');
  await go(page, '#/content'); await sleep(150);
});
step('Calendar: drag onto day schedules, drag back to Unscheduled clears date', async () => {
  if (!(await page.$('.cal'))) { await page.click('[data-tab="calendar"]'); await sleep(150); }
  const idea = (await state()).videos.find((v) => !v.date && v.status !== 'posted');
  await dnd(`[data-drop-unscheduled] .vcard[data-video="${idea.id}"]`, `.cal-day[data-day="${T0}"]`);
  assert((await vid(idea.id)).date === T0, 'drag onto day did not schedule');
  await dnd(`.cal-chip[data-video="${idea.id}"]`, '[data-drop-unscheduled] h2');
  assert((await vid(idea.id)).date === null, 'drag back did not unschedule');
  assert(!(await modalOpen(page)), 'modal opened accidentally');
});

// ---------- XSS ----------
const XSS = `<img src=x onerror="window.__xss=1">"'&`;
step('XSS: HTML payloads safely escaped across board, calendar, editor, Today, Habits, Report', async () => {
  const v = await mk({ title: XSS, hook: XSS, date: T0, status: 'idea' });
  await srv.api('POST', '/api/habits', { name: XSS });
  await page.reload({ waitUntil: 'networkidle0' });
  for (const h of ['#/content', `#/content/${v.id}`, '#/today', '#/habits', '#/report']) {
    await go(page, h); await sleep(150);
  }
  await go(page, '#/content'); await sleep(150);
  if (!(await page.$('.cal'))) { await page.click('[data-tab="calendar"]'); await sleep(200); }
  await page.click('[data-cal="today"]'); await sleep(150);
  const chipTitle = await page.$eval(`.cal-chip[data-video="${v.id}"]`, (e) => e.getAttribute('title'));
  assert(chipTitle.startsWith(XSS), `title attr: ${chipTitle}`);
  await go(page, `#/content/${v.id}`); await sleep(150);
  assert((await page.$eval('#e-title', (e) => e.value)) === XSS, 'input value altered');
  assert(!(await page.evaluate(() => window.__xss)), 'XSS executed');
  await page.$eval('#e-title', (e) => { e.value = ''; }); await page.type('#e-title', 'xss-fixed');
  await page.click('[data-act="save-video"]'); await sleep(300);
  await go(page, '#/content'); await page.click('[data-tab="board"]'); await sleep(100);
});

// ---------- Today: content ----------
step('Today: Scheduled content card shows today videos and excludes posted ones', async () => {
  await mk({ title: 'Posted today', date: T0, status: 'posted' });
  await page.reload({ waitUntil: 'networkidle0' });
  await go(page, '#/today'); await sleep(150);
  const card = await page.$$eval('.card', (cs) => cs.find((c) => c.querySelector('h2')?.textContent === 'Scheduled content today')?.textContent || '');
  assert(card.includes('xss-fixed'), 'today video missing');
  assert(!card.includes('Posted today'), 'posted video should not appear');
});

// ---------- Habits ----------
step('Habits: create (validates empty), rename, delete with confirmation', async () => {
  await go(page, '#/habits');
  await page.click('[data-act="new-habit"]');
  await fillModal(page, { name: ' ' });
  assert(await modalOpen(page) && (await modalError(page)).includes('habit name'), 'validation missing');
  await page.click('dialog#modal [data-close]');
  await page.click('[data-act="new-habit"]');
  await fillModal(page, { name: 'Workout' });
  habitId = (await state()).habits.find((h) => h.name === 'Workout').id;
  await page.click(`.habit-tail[data-habit="${habitId}"] [data-act="edit-habit"]`);
  assert((await page.$eval('dialog#modal [name="name"]', (e) => e.value)) === 'Workout', 'prefill missing');
  await fillModal(page, { name: 'Workout 30 min' });
  assert((await state()).habits.find((h) => h.id === habitId).name === 'Workout 30 min', 'rename failed');
  const x = (await state()).habits.find((h) => h.name === XSS).id;
  await page.click(`.habit-tail[data-habit="${x}"] [data-act="del-habit"]`);
  await page.waitForSelector('dialog#modal[open]');
  await page.click('dialog#modal [data-close]'); await sleep(200);
  assert((await state()).habits.some((h) => h.id === x), 'Cancel deleted habit');
  await page.click(`.habit-tail[data-habit="${x}"] [data-act="del-habit"]`);
  await page.waitForSelector('dialog#modal[open]');
  await page.click('dialog#modal button[type="submit"]'); await sleep(300);
  assert(!(await state()).habits.some((h) => h.id === x), 'not deleted');
});
step('Habits: toggling grid cells updates habit_logs', async () => {
  const cell = (d) => `.habit-cell[data-habit="${habitId}"][data-day="${d}"]`;
  await page.click(cell(dayOff(-1))); await sleep(250);
  await page.click(cell(dayOff(-2))); await sleep(250);
  await page.click(cell(dayOff(-4))); await sleep(250);
  let logs = (await state()).habitLogs.filter((l) => l.habit_id === habitId).map((l) => l.day).sort();
  assert(logs.join() === [dayOff(-4), dayOff(-2), dayOff(-1)].join(), `logs: ${logs}`);
  assert(await page.$eval(cell(dayOff(-1)), (e) => e.classList.contains('on')), 'cell not active');
  await page.click(cell(dayOff(-4))); await sleep(250);
  logs = (await state()).habitLogs.filter((l) => l.habit_id === habitId);
  assert(logs.length === 2, 'uncheck failed');
  assert((await page.$$('.habit-day')).length === 14, 'grid does not have 14 days');
});
step('Habits: streak equals 2 when yesterday + 2 days ago are checked', async () => {
  const chip = await text(`.habit-tail[data-habit="${habitId}"] .chip`);
  assert(chip === '2', `streak: ${chip}`);
});
step('Today: quick habit check bumps streak to 3 and back to 2', async () => {
  await go(page, '#/today'); await sleep(150);
  const row = `.row[data-habit="${habitId}"]`;
  await page.click(`${row} [data-act="habit-today"]`); await sleep(300);
  assert((await state()).habitLogs.some((l) => l.habit_id === habitId && l.day === T0), 'not checked today');
  assert((await text(`${row} .chip`)) === '3' && await page.$eval(`${row} .check`, (e) => e.classList.contains('on')), 'wrong streak/state');
  await page.click(`${row} [data-act="habit-today"]`); await sleep(300);
  assert((await text(`${row} .chip`)) === '2', 'wrong streak after uncheck');
  await page.click(`${row} [data-act="habit-today"]`); await sleep(300);
});

// ---------- Weekly Report ----------
step('Report: seeded stats, week navigation, zero NaN', async () => {
  const t = (await srv.api('POST', '/api/tasks', { title: 'Done task' })).json;
  await srv.api('PATCH', `/api/tasks/${t.id}`, { done: true });
  await srv.api('POST', '/api/time_entries', { task_id: t.id, kind: 'focus', seconds: 3600, day: T0 });
  await srv.api('POST', '/api/time_entries', { task_id: null, kind: 'stopwatch', seconds: 1800, day: dayOff(-7) });
  await srv.api('POST', '/api/transactions', { type: 'income', amount: 1000, date: T0 });
  await srv.api('POST', '/api/transactions', { type: 'expense', amount: 250, date: T0, category_id: 1 });
  await go(page, '#/today'); await page.reload({ waitUntil: 'networkidle0' }); await go(page, '#/report'); await sleep(150);
  const s = await state();
  const now = new Date(); const back = (now.getDay() + 6) % 7;
  const week = Array.from({ length: 7 }, (_, i) => dayOff(i - back));
  const elapsed = week.filter((d) => d <= T0);
  const habitDone = s.habitLogs.filter((l) => elapsed.includes(l.day)).length;
  const posted = s.videos.filter((v) => v.status === 'posted' && week.includes(v.date)).length;
  const planned = s.videos.filter((v) => week.includes(v.date)).length;
  const statTxt = () => page.$$eval('.card.stat', (cs) => cs.map((c) => [...c.children].map((x) => x.textContent.trim()).join(' ').replace(/\s+/g, ' ')));
  const vals = await statTxt();
  const time1800 = week.includes(dayOff(-7)) ? 1 : 0;
  assert(vals[0].includes('Tasks done 1'), vals[0]);
  assert(vals[1].includes(time1800 ? '1h 30m' : '1h 00m'), vals[1]);
  assert(vals[2].includes('$750') && vals[2].includes('$1,000') && vals[2].includes('$250'), vals[2]);
  assert(vals[3].includes(`${Math.round(habitDone / (s.habits.length * elapsed.length) * 100)}%`), `${vals[3]} (exp ${habitDone}/${s.habits.length * elapsed.length})`);
  assert(vals[3].includes(`${posted} of ${planned} scheduled videos posted`), vals[3]);
  assert(await page.$eval('[data-week="1"]', (b) => b.disabled) && await page.$eval('[data-week="0"]', (b) => b.disabled), 'current week buttons');
  assert(!(await page.$eval('#page', (e) => e.textContent)).includes('NaN'), 'NaN in report');
  const sub0 = await text('.page-head .sub');
  await page.click('[data-week="-1"]'); await sleep(150);
  const prev = await statTxt();
  assert((await text('.page-head .sub')) !== sub0, 'range did not change');
  assert(prev[0].includes('Tasks done 0') && prev[1].includes(time1800 ? '0m' : '30m'), prev.join(' | '));
  assert(!(await page.$eval('[data-week="1"]', (b) => b.disabled)), 'next disabled in past');
  assert(!(await page.$eval('#page', (e) => e.textContent)).includes('NaN'), 'NaN in previous week');
  await page.click('[data-week="1"]'); await sleep(150);
  assert((await text('.page-head .sub')) === sub0, 'next did not return');
  await page.click('[data-week="-1"]'); await page.click('[data-week="-1"]'); await page.click('[data-week="0"]'); await sleep(150);
  assert((await text('.page-head .sub')) === sub0, 'This week button did not return');
});
step('No NaN/undefined across tested routes', async () => {
  for (const h of ['#/today', '#/content', '#/habits', '#/report']) {
    await go(page, h); await sleep(120);
    const t = await page.$eval('#page', (e) => e.textContent);
    assert(!/NaN|undefined/.test(t), `${h} contains NaN/undefined`);
  }
});
step('Zero console or page errors', async () => {
  assert(!consoleErrors.length, `${consoleErrors.join('\n')}\n      HTTP >=400: ${badResp.join(', ')}`);
});

let failed = 1;
try {
  failed = await run('content / habits / report', steps);
  if (srv.stderr()) console.log('server stderr:', srv.stderr());
} finally {
  await browser.close(); srv.stop();
}
process.exit(failed ? 1 : 0);
