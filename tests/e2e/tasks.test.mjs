// E2E: Tasks, Today, Timer, bottom timer bar, and Focus Mode via real UI + server state verification.
import { startServer, openBrowser, run, assert, sleep, go, modalOpen, modalError } from './helpers.mjs';

const srv = await startServer(4511);
let browser, page, consoleErrors;
let failed = 1;

const state = async () => (await srv.api('GET', '/api/state')).json;
const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const x = new Date(y, m - 1, d + n); const p = (v) => String(v).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`; };
const byTitle = (s, t) => s.tasks.filter((x) => x.title === t);
const one = (s, t) => { const l = byTitle(s, t); assert(l.length === 1, `expected 1 task "${t}", found ${l.length}`); return l[0]; };

async function reload() { await page.reload({ waitUntil: 'networkidle0' }); await sleep(200); }
async function visibleTitles() {
  return page.$$eval('#page .row[data-id] .title', (els) => els.map((e) => e.textContent.trim()));
}
async function rowId(title) {
  return page.evaluate((t) => {
    const r = [...document.querySelectorAll('#page .row[data-id]')].find((x) => x.querySelector('.title')?.textContent.trim() === t);
    return r ? r.dataset.id : null;
  }, title);
}
async function act(title, a, wait = 350) {
  const id = await rowId(title);
  assert(id, `row "${title}" missing from DOM`);
  await page.click(`#page .row[data-id="${id}"] > * [data-act="${a}"], #page .row[data-id="${id}"] > [data-act="${a}"]`);
  await sleep(wait);
}
async function setModal(values) {
  await page.waitForSelector('dialog#modal[open]');
  for (const [name, value] of Object.entries(values)) {
    const sel = `dialog#modal [name="${name}"]`;
    const info = await page.$eval(sel, (el) => ({ tag: el.tagName, type: el.type }));
    if (info.tag === 'SELECT') await page.select(sel, String(value));
    else if (info.type === 'date') await page.$eval(sel, (el, v) => { el.value = v; }, String(value));
    else { await page.$eval(sel, (el) => { el.value = ''; }); if (value !== '') await page.type(sel, String(value)); }
  }
}
async function submitModal() { await page.click('dialog#modal button[type="submit"]'); await sleep(350); }
async function confirmYes() { await page.waitForSelector('dialog#modal[open]'); await submitModal(); }
async function confirmNo() { await page.waitForSelector('dialog#modal[open]'); await page.click('dialog#modal [data-close]'); await sleep(250); }
async function quickAdd(text) {
  await page.click('#page [data-quick] input');
  await page.type('#page [data-quick] input', text);
  await page.keyboard.press('Enter');
  await sleep(400);
}
const timerLS = () => page.evaluate(() => JSON.parse(localStorage.getItem('tl.timer') || '{}'));
async function setTimerLS(obj) {
  await page.evaluate((o) => localStorage.setItem('tl.timer', JSON.stringify(o)), obj);
  await reload();
}
const fresh = (extra = {}) => ({ mode: 'pomodoro', phase: 'focus', running: false, startedAt: null, accum: 0, taskId: null, cycles: 0, ...extra });
const barText = (sel) => page.$eval(`#timerbar ${sel}`, (e) => e.textContent.trim()).catch(() => null);

try {
  ({ browser, page, consoleErrors } = await openBrowser(srv.base));
  page.on('dialog', (d) => d.dismiss());
  const T0 = (await state()).today;

  failed = await run('tasks / today / timer', [
    ['1. quick add on Tasks (Enter) sets due date to today', async () => {
      await go(page, '#/tasks');
      await quickAdd('Alpha');
      assert((await visibleTitles()).includes('Alpha'), 'Alpha missing from list');
      const a = one(await state(), 'Alpha');
      assert(a.due === T0, `due=${a.due}, expected ${T0}`);
      const val = await page.$eval('#page [data-quick] input', (e) => e.value);
      assert(val === '', `input did not clear: "${val}"`);
    }],
    ['1b. quick add: double Enter does not create duplicates', async () => {
      await page.click('#page [data-quick] input');
      await page.type('#page [data-quick] input', 'Dup');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await sleep(600);
      const n = byTitle(await state(), 'Dup').length;
      assert(n === 1, `double Enter created ${n} tasks`);
    }],
    ['2. New task modal rejects empty title and stays open', async () => {
      await page.click('#page [data-act-page="new"]');
      await setModal({ title: '' });
      await submitModal();
      assert(await modalOpen(page), 'modal closed unexpectedly');
      assert((await modalError(page)).includes('Enter a title'), `error: ${await modalError(page)}`);
    }],
    ['2b. New task modal persists all fields', async () => {
      const due = addDays(T0, 3);
      await setModal({ title: 'Beta', priority: 2, due, label: 'work', recurrence: 'weekly' });
      await submitModal();
      assert(!(await modalOpen(page)), 'modal did not close');
      const b = one(await state(), 'Beta');
      assert(b.priority === 2 && b.due === due && b.label === 'work' && b.recurrence === 'weekly', JSON.stringify(b));
      assert((await visibleTitles()).includes('Beta'), 'Beta missing from DOM');
    }],
    ['3. editing a task persists across reload', async () => {
      await act('Beta', 'edit');
      const cur = await page.$eval('dialog#modal [name="title"]', (e) => e.value);
      assert(cur === 'Beta', `prefilled title wrong: ${cur}`);
      await setModal({ title: 'Beta2', priority: 0, label: 'work' });
      await submitModal();
      await reload();
      assert((await visibleTitles()).includes('Beta2'), 'Beta2 missing after reload');
      const b = one(await state(), 'Beta2');
      assert(b.priority === 0 && b.recurrence === 'weekly' && b.label === 'work', JSON.stringify(b));
    }],
    ['4. toggle complete / incomplete', async () => {
      await act('Alpha', 'toggle');
      let a = one(await state(), 'Alpha');
      assert(a.done === 1 && a.completed_at, 'Alpha not done');
      assert(!(await visibleTitles()).includes('Alpha'), 'Alpha still visible in Active');
      await page.click('#page [data-filter="done"]'); await sleep(200);
      assert((await visibleTitles()).includes('Alpha'), 'Alpha missing in Completed');
      await act('Alpha', 'toggle');
      a = one(await state(), 'Alpha');
      assert(a.done === 0 && !a.completed_at, 'Alpha did not uncheck');
    }],
    ['4b. filters (Active/Today/Overdue/No date/Completed) + label filter', async () => {
      await srv.api('POST', '/api/tasks', { title: 'Old', due: addDays(T0, -3), label: 'home' });
      await srv.api('POST', '/api/tasks', { title: 'NoDate' });
      await srv.api('POST', '/api/tasks', { title: 'DoneX', done: true });
      await reload();
      const check = async (f, must, mustNot) => {
        await page.click(`#page [data-filter="${f}"]`); await sleep(200);
        const v = await visibleTitles();
        for (const m of must) assert(v.includes(m), `filter ${f}: missing ${m} (got ${v})`);
        for (const m of mustNot) assert(!v.includes(m), `filter ${f}: unexpected ${m}`);
      };
      await check('open', ['Alpha', 'Beta2', 'Old', 'NoDate'], ['DoneX']);
      await check('today', ['Alpha', 'Old'], ['Beta2', 'NoDate', 'DoneX']);
      await check('overdue', ['Old'], ['Alpha', 'Beta2', 'NoDate']);
      await check('nodate', ['NoDate'], ['Alpha', 'Old', 'DoneX']);
      await check('done', ['DoneX'], ['Alpha', 'NoDate']);
      await page.click('#page [data-filter="open"]'); await sleep(200);
      await page.click('#page [data-label="work"]'); await sleep(200);
      let v = await visibleTitles();
      assert(v.length === 1 && v[0] === 'Beta2', `work chip: ${v}`);
      await page.click('#page [data-label="work"]'); await sleep(200);
      v = await visibleTitles();
      assert(v.includes('Alpha') && v.includes('Old'), 'work chip did not toggle off');
    }],
    ['5. subtasks: add, auto-expand, toggle, delete, collapse', async () => {
      await act('Alpha', 'add-sub');
      await setModal({ title: 'Sub1' });
      await submitModal();
      const expandedNow = (await visibleTitles()).includes('Sub1');
      await act('Alpha', 'add-sub');
      await setModal({ title: 'Sub2' });
      await submitModal();
      let s = await state();
      const alpha = one(s, 'Alpha');
      assert(one(s, 'Sub1').parent_id === alpha.id && one(s, 'Sub2').parent_id === alpha.id, 'wrong parent_id');
      if (!(await visibleTitles()).includes('Sub1')) await act('Alpha', 'expand');
      assert((await visibleTitles()).includes('Sub2'), 'subtasks not visible');
      await act('Sub1', 'toggle');
      assert(one(await state(), 'Sub1').done === 1, 'Sub1 not done');
      const chip = await page.$eval(`#page .row[data-id="${alpha.id}"] [data-act="expand"]`, (e) => e.textContent.trim());
      assert(chip.includes('1/2'), `chip: ${chip}`);
      await act('Sub2', 'delete');
      await confirmYes();
      s = await state();
      assert(!byTitle(s, 'Sub2').length, 'Sub2 not deleted');
      await act('Alpha', 'expand');
      assert(!(await visibleTitles()).includes('Sub1'), 'collapse did not hide subtasks');
      await act('Alpha', 'expand');
      if (!expandedNow) throw new Error('subtask list did not auto-expand after adding first subtask');
    }],
    ['6. delete with confirmation (Cancel / Esc / Delete) + cascade', async () => {
      const p = (await srv.api('POST', '/api/tasks', { title: 'DelMe' })).json;
      await srv.api('POST', '/api/tasks', { title: 'DelSub', parent_id: p.id });
      await reload();
      await act('DelMe', 'delete');
      await confirmNo();
      assert(byTitle(await state(), 'DelMe').length === 1, 'Cancel deleted task');
      await act('DelMe', 'delete');
      await page.keyboard.press('Escape'); await sleep(200);
      assert(byTitle(await state(), 'DelMe').length === 1, 'Esc deleted task');
      await act('DelMe', 'delete');
      await confirmYes();
      const s = await state();
      assert(!byTitle(s, 'DelMe').length && !byTitle(s, 'DelSub').length, 'task + subtask not deleted');
      assert(!(await visibleTitles()).includes('DelMe'), 'DelMe still in DOM');
    }],
    ['7. daily recurring task spawns next occurrence tomorrow', async () => {
      await srv.api('POST', '/api/tasks', { title: 'Daily', recurrence: 'daily', due: T0 });
      await reload();
      await act('Daily', 'toggle');
      const s = await state();
      const l = byTitle(s, 'Daily');
      const open = l.filter((t) => !t.done);
      assert(l.length === 2 && open.length === 1 && open[0].due === addDays(T0, 1) && open[0].recurrence === 'daily', JSON.stringify(l));
    }],
    ['7b. recurring: unchecking + rechecking does not spawn duplicates', async () => {
      await page.click('#page [data-filter="done"]'); await sleep(200);
      await act('Daily', 'toggle');
      await page.click('#page [data-filter="open"]'); await sleep(200);
      const doneId = (await state()).tasks.find((t) => t.title === 'Daily' && t.due === T0).id;
      await page.click(`#page .row[data-id="${doneId}"] [data-act="toggle"]`); await sleep(350);
      const open = byTitle(await state(), 'Daily').filter((t) => !t.done);
      assert(open.length === 1, `${open.length} future occurrences spawned (duplicate)`);
    }],
    ['8. Today: overdue section, Move to today, Move all to today, nav badge', async () => {
      await srv.api('POST', '/api/tasks', { title: 'Late1', due: addDays(T0, -2) });
      await srv.api('POST', '/api/tasks', { title: 'Late2', due: addDays(T0, -5) });
      await go(page, '#/today'); await reload();
      const badge = async () => Number(await page.$eval('#nav a[href="#/today"] .badge', (e) => e.textContent).catch(() => 0));
      const expBadge = (s) => s.tasks.filter((t) => !t.done && !t.parent_id && t.due && t.due <= T0).length;
      let s = await state();
      const ov = s.tasks.filter((t) => !t.done && !t.parent_id && t.due && t.due < T0).length;
      const label = await page.$eval('#page .section-label .bad', (e) => e.textContent);
      assert(label.includes('Carried over from earlier') && label.includes(`(${ov})`), `label: ${label}, expected ${ov}`);
      assert(await badge() === expBadge(s), `badge ${await badge()} vs ${expBadge(s)}`);
      await act('Late1', 'to-today');
      assert(one(await state(), 'Late1').due === T0, 'Late1 not moved');
      await page.click('#page [data-act-page="rollover"]'); await sleep(500);
      s = await state();
      assert(!s.tasks.some((t) => !t.done && !t.parent_id && t.due && t.due < T0), 'overdue tasks remain');
      assert(one(s, 'Late2').due === T0 && one(s, 'Old').due === T0, 'rollover incomplete');
      assert(!(await page.$('#page [data-act-page="rollover"]')), 'overdue section still visible');
      assert(await badge() === expBadge(s), `badge after rollover ${await badge()} vs ${expBadge(s)}`);
    }],
    ['9. Today quick add + Tasks today stat counter x/y', async () => {
      const stat = () => page.$eval('#page .card.stat .value', (e) => e.textContent.replace(/\s+/g, ''));
      const before = await stat();
      await quickAdd('TodayTask');
      assert(one(await state(), 'TodayTask').due === T0, 'TodayTask not due today');
      const [d0, n0] = before.split('/').map(Number);
      let [d1, n1] = (await stat()).split('/').map(Number);
      assert(d1 === d0 && n1 === n0 + 1, `stat ${before} -> ${d1}/${n1}`);
      await act('TodayTask', 'toggle');
      [d1, n1] = (await stat()).split('/').map(Number);
      assert(d1 === d0 + 1 && n1 === n0 + 1, `after check: ${d1}/${n1}`);
      assert((await page.$$eval('#page .section-label', (l) => l.map((x) => x.textContent).join('|'))).includes('Done today'), 'missing Done today section');
    }],
    ['10. timer: start from task, tick, pause/resume, stop <30s does not log', async () => {
      await go(page, '#/tasks');
      await page.click('#page [data-filter="open"]'); await sleep(150);
      await act('Beta2', 'timer');
      assert((await barText('.t-info b')) === 'Beta2', `bar: ${await barText('.t-info')}`);
      const t1 = await barText('.t-time');
      await sleep(1600);
      const t2 = await barText('.t-time');
      assert(t1 !== t2, `timer did not tick (${t1})`);
      assert((await timerLS()).running === true, 'not running');
      const pulse = await page.$(`#page .row[data-id="${await rowId('Beta2')}"] .ph-pulse`);
      assert(pulse, 'row missing running pulse icon');
      await page.click('#timerbar [data-t="toggle"]'); await sleep(300);
      assert((await timerLS()).running === false, 'pause failed');
      const p1 = await barText('.t-time'); await sleep(1200);
      assert(p1 === await barText('.t-time'), 'timer ticked while paused');
      await page.click('#timerbar [data-t="toggle"]'); await sleep(300);
      assert((await timerLS()).running === true, 'resume failed');
      const n0 = (await state()).time.length;
      await page.click('#timerbar [data-t="stop"]'); await sleep(400);
      assert((await state()).time.length === n0, 'logged session under 30s');
      assert((await timerLS()).running === false, 'did not stop');
    }],
    ['10b. stop after 90s logs focus time on linked task', async () => {
      const id = one(await state(), 'Beta2').id;
      await setTimerLS(fresh({ accum: 90000, taskId: id }));
      await page.click('#timerbar [data-t="stop"]'); await sleep(500);
      const e = (await state()).time[0];
      assert(e && e.seconds === 90 && e.kind === 'focus' && e.task_id === id && e.day === T0, JSON.stringify(e));
    }],
    ['10c. Stopwatch: switch mode + stop logs stopwatch session', async () => {
      await go(page, '#/timer');
      await page.click('#page [data-mode="stopwatch"]'); await sleep(300);
      assert((await timerLS()).mode === 'stopwatch', 'mode unchanged');
      assert((await barText('.chip')).includes('Stopwatch'), 'bar missing Stopwatch label');
      assert(!(await page.$('#timerbar [data-t="skip"]')), 'skip button visible in stopwatch');
      const ls = await timerLS();
      await setTimerLS({ ...ls, accum: 45000 });
      await page.click('#page [data-t="stop"]'); await sleep(500);
      const e = (await state()).time[0];
      assert(e.seconds === 45 && e.kind === 'stopwatch', JSON.stringify(e));
      await page.click('#page [data-mode="pomodoro"]'); await sleep(300);
      assert((await timerLS()).mode === 'pomodoro', 'did not switch back to pomodoro');
    }],
    ['10d. Pomodoro: phase completion logs focus and enters Break', async () => {
      const id = one(await state(), 'Beta2').id;
      const n0 = (await state()).time.length;
      await page.evaluate((tid) => localStorage.setItem('tl.timer', JSON.stringify({ mode: 'pomodoro', phase: 'focus', running: true, startedAt: Date.now(), accum: 25 * 60000 - 1200, taskId: tid, cycles: 0 })), id);
      await reload();
      await sleep(1800);
      const s = await state();
      assert(s.time.length === n0 + 1, `entries ${n0} -> ${s.time.length}`);
      assert(s.time[0].seconds === 1500 && s.time[0].kind === 'focus' && s.time[0].task_id === id, JSON.stringify(s.time[0]));
      const ls = await timerLS();
      assert(ls.phase === 'break' && ls.cycles === 1 && ls.running, JSON.stringify(ls));
      assert((await barText('.chip')).includes('Break'), 'bar missing Break label');
      assert(await page.$eval('#timerbar', (e) => e.classList.contains('break')), 'missing break class');
    }],
    ['10e. Sessions today list + delete with confirmation', async () => {
      await setTimerLS(fresh());
      await go(page, '#/timer');
      const s = await state();
      const todayEntries = s.time.filter((e) => e.day === T0);
      const rows = await page.$$('#page [data-entry]');
      assert(rows.length === todayEntries.length, `${rows.length} rows vs ${todayEntries.length}`);
      const id = todayEntries[0].id;
      await page.click(`#page [data-entry="${id}"] [data-act="del-entry"]`); await sleep(300);
      await confirmNo();
      assert((await state()).time.some((e) => e.id === id), 'Cancel deleted session');
      await page.click(`#page [data-entry="${id}"] [data-act="del-entry"]`);
      await confirmYes();
      const s2 = await state();
      assert(!s2.time.some((e) => e.id === id), 'session not deleted');
      assert((await page.$$('#page [data-entry]')).length === todayEntries.length - 1, 'DOM not updated');
    }],
    ['11. Settings Pomodoro intervals update timer target', async () => {
      await go(page, '#/settings');
      await page.$eval('#s-pomo_focus', (e) => { e.value = ''; });
      await page.type('#s-pomo_focus', '10');
      await page.click('#page [data-pomo] button[type="submit"]'); await sleep(400);
      assert((await state()).settings.pomo_focus === '10', 'setting not saved');
      assert((await barText('.t-time')) === '10:00', `bar shows ${await barText('.t-time')}`);
      await go(page, '#/timer');
      assert((await page.$eval('#page [data-time]', (e) => e.textContent)) === '10:00', 'Timer page does not show 10:00');
      assert((await page.$eval('#page p.muted', (e) => e.textContent)).includes('Focus 10 min'), 'summary text stale');
    }],
    ['12. Focus Mode from bar: task + subtasks, toggle, Esc closes', async () => {
      await go(page, '#/tasks');
      await act('Alpha', 'timer');
      await page.click('#timerbar [data-t="toggle"]'); await sleep(200);
      await page.click('#timerbar [data-t="focus"]'); await sleep(400);
      assert(await page.$('.focus'), 'overlay did not open');
      assert((await page.$eval('.focus .focus-task', (e) => e.textContent.trim())) === 'Alpha', 'wrong task in Focus Mode');
      const subs = await page.$$eval('.focus .focus-sub', (l) => l.map((e) => e.textContent.trim()));
      assert(subs.length === 1 && subs[0] === 'Sub1', `subtasks: ${subs}`);
      const sub1 = one(await state(), 'Sub1');
      await page.click(`.focus [data-sub="${sub1.id}"]`); await sleep(400);
      assert(one(await state(), 'Sub1').done === (sub1.done ? 0 : 1), 'subtask toggle failed');
      assert(await page.$('.focus'), 'overlay closed after toggle');
      const cls = await page.$eval(`.focus [data-sub="${sub1.id}"]`, (e) => e.className);
      assert(cls.includes('done') === !sub1.done, `class: ${cls}`);
      await page.keyboard.press('Escape'); await sleep(200);
      assert(!(await page.$('.focus')), 'Esc did not close Focus Mode');
    }],
    ['12b. Focus Mode from Timer page + close X button', async () => {
      await go(page, '#/timer');
      await page.click('#page [data-t="focus"]'); await sleep(300);
      assert((await page.$$('.focus')).length === 1, 'overlay did not open (or duplicated)');
      await page.click('#timerbar [data-t="focus"]').catch(() => {}); await sleep(200);
      assert((await page.$$('.focus')).length === 1, 'overlay duplicated');
      await page.click('.focus [data-f="close"]'); await sleep(200);
      assert(!(await page.$('.focus')), 'X button did not close Focus Mode');
      await page.click('#timerbar [data-t="stop"]'); await sleep(300);
    }],
    ['13. zero console errors', async () => assert(!consoleErrors.length, consoleErrors.join('\n'))],
    ['server stderr clean', async () => assert(!/Error/.test(srv.stderr()), srv.stderr())],
  ]);
} finally {
  try { await browser?.close(); } catch { /* */ }
  srv.stop();
}
process.exit(failed ? 1 : 0);
