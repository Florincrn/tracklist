// E2E: Tasks, Azi, Timer, bara de timer si Mod Focus — prin UI real (puppeteer) + verificare stare server.
import { startServer, openBrowser, run, assert, sleep, go, modalOpen, modalError } from './helpers.mjs';

const srv = await startServer(4511);
let browser, page, consoleErrors;
let failed = 1;

const state = async () => (await srv.api('GET', '/api/state')).json;
const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const x = new Date(y, m - 1, d + n); const p = (v) => String(v).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`; };
const byTitle = (s, t) => s.tasks.filter((x) => x.title === t);
const one = (s, t) => { const l = byTitle(s, t); assert(l.length === 1, `aștept 1 task „${t}”, am ${l.length}`); return l[0]; };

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
  assert(id, `rândul „${title}” lipsește din DOM`);
  await page.click(`#page .row[data-id="${id}"] > * [data-act="${a}"], #page .row[data-id="${id}"] > [data-act="${a}"]`);
  await sleep(wait);
}
// Seteaza campuri din modal (date via value, restul tastat)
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
  page.on('dialog', (d) => d.dismiss()); // notificari / alerte neasteptate
  const T0 = (await state()).today;
  const findings = [];

  failed = await run('tasks / azi / timer', [
    ['1. quick add pe Tasks (Enter) -> due azi', async () => {
      await go(page, '#/tasks');
      await quickAdd('Alpha');
      assert((await visibleTitles()).includes('Alpha'), 'Alpha nu apare în listă');
      const a = one(await state(), 'Alpha');
      assert(a.due === T0, `due=${a.due}, aștept ${T0}`);
      const val = await page.$eval('#page [data-quick] input', (e) => e.value);
      assert(val === '', `inputul nu s-a golit: "${val}"`);
    }],
    ['1b. quick add: Enter dublu rapid nu creează duplicate', async () => {
      await page.click('#page [data-quick] input');
      await page.type('#page [data-quick] input', 'Dup');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await sleep(600);
      const n = byTitle(await state(), 'Dup').length;
      if (n !== 1) findings.push(`quick add dublu: ${n} taskuri „Dup”`);
      assert(n === 1, `Enter dublu a creat ${n} taskuri`);
    }],
    ['2. „Task nou”: titlu gol -> eroare, modal rămâne deschis', async () => {
      await page.click('#page [data-act-page="new"]');
      await setModal({ title: '' });
      await submitModal();
      assert(await modalOpen(page), 'modalul s-a închis');
      assert((await modalError(page)).includes('Scrie un titlu'), `eroare: ${await modalError(page)}`);
    }],
    ['2b. „Task nou”: toate câmpurile se salvează', async () => {
      const due = addDays(T0, 3);
      await setModal({ title: 'Beta', priority: 2, due, label: 'work', recurrence: 'weekly' });
      await submitModal();
      assert(!(await modalOpen(page)), 'modalul nu s-a închis');
      const b = one(await state(), 'Beta');
      assert(b.priority === 2 && b.due === due && b.label === 'work' && b.recurrence === 'weekly', JSON.stringify(b));
      assert((await visibleTitles()).includes('Beta'), 'Beta lipsește din DOM');
    }],
    ['3. editare cu creionul, persistă după reload', async () => {
      await act('Beta', 'edit');
      const cur = await page.$eval('dialog#modal [name="title"]', (e) => e.value);
      assert(cur === 'Beta', `modal precompletat greșit: ${cur}`);
      await setModal({ title: 'Beta2', priority: 0, label: 'work' });
      await submitModal();
      await reload();
      assert((await visibleTitles()).includes('Beta2'), 'Beta2 lipsește după reload');
      const b = one(await state(), 'Beta2');
      assert(b.priority === 0 && b.recurrence === 'weekly' && b.label === 'work', JSON.stringify(b));
    }],
    ['4. bifează / debifează', async () => {
      await act('Alpha', 'toggle');
      let a = one(await state(), 'Alpha');
      assert(a.done === 1 && a.completed_at, 'Alpha nu e done');
      assert(!(await visibleTitles()).includes('Alpha'), 'Alpha încă vizibil în Active');
      await page.click('#page [data-filter="done"]'); await sleep(200);
      assert((await visibleTitles()).includes('Alpha'), 'Alpha lipsește din Făcute');
      await act('Alpha', 'toggle');
      a = one(await state(), 'Alpha');
      assert(a.done === 0 && !a.completed_at, 'Alpha nu s-a debifat');
    }],
    ['4b. filtre Active/Azi/Întârziate/Fără dată/Făcute + etichetă', async () => {
      await srv.api('POST', '/api/tasks', { title: 'Old', due: addDays(T0, -3), label: 'home' });
      await srv.api('POST', '/api/tasks', { title: 'NoDate' });
      await srv.api('POST', '/api/tasks', { title: 'DoneX', done: true });
      await reload();
      const check = async (f, must, mustNot) => {
        await page.click(`#page [data-filter="${f}"]`); await sleep(200);
        const v = await visibleTitles();
        for (const m of must) assert(v.includes(m), `filtru ${f}: lipsește ${m} (am ${v})`);
        for (const m of mustNot) assert(!v.includes(m), `filtru ${f}: nu trebuia ${m}`);
      };
      await check('open', ['Alpha', 'Beta2', 'Old', 'NoDate'], ['DoneX']);
      await check('today', ['Alpha', 'Old'], ['Beta2', 'NoDate', 'DoneX']);
      await check('overdue', ['Old'], ['Alpha', 'Beta2', 'NoDate']);
      await check('nodate', ['NoDate'], ['Alpha', 'Old', 'DoneX']);
      await check('done', ['DoneX'], ['Alpha', 'NoDate']);
      await page.click('#page [data-filter="open"]'); await sleep(200);
      await page.click('#page [data-label="work"]'); await sleep(200);
      let v = await visibleTitles();
      assert(v.length === 1 && v[0] === 'Beta2', `chip work: ${v}`);
      await page.click('#page [data-label="work"]'); await sleep(200);
      v = await visibleTitles();
      assert(v.includes('Alpha') && v.includes('Old'), 'chip work nu se dezactivează');
    }],
    ['5. subtaskuri: add, expand/collapse, toggle, delete', async () => {
      await act('Alpha', 'add-sub');
      await setModal({ title: 'Sub1' });
      await submitModal();
      // dupa adaugare, lista ar trebui sa fie expandata
      const expandedNow = (await visibleTitles()).includes('Sub1');
      if (!expandedNow) findings.push('după add-sub, lista de subtaskuri nu e expandată (expanded.add după rerender)');
      await act('Alpha', 'add-sub');
      await setModal({ title: 'Sub2' });
      await submitModal();
      let s = await state();
      const alpha = one(s, 'Alpha');
      assert(one(s, 'Sub1').parent_id === alpha.id && one(s, 'Sub2').parent_id === alpha.id, 'parent_id greșit');
      if (!(await visibleTitles()).includes('Sub1')) await act('Alpha', 'expand');
      assert((await visibleTitles()).includes('Sub2'), 'subtaskurile nu se văd după expand');
      await act('Sub1', 'toggle');
      assert(one(await state(), 'Sub1').done === 1, 'Sub1 nu e done');
      const chip = await page.$eval(`#page .row[data-id="${alpha.id}"] [data-act="expand"]`, (e) => e.textContent.trim());
      assert(chip.includes('1/2'), `chip: ${chip}`);
      await act('Sub2', 'delete');
      await confirmYes();
      s = await state();
      assert(!byTitle(s, 'Sub2').length, 'Sub2 nu s-a șters');
      await act('Alpha', 'expand');
      assert(!(await visibleTitles()).includes('Sub1'), 'collapse nu ascunde');
      await act('Alpha', 'expand');
      assert(!expandedNow ? true : true, '');
      if (!expandedNow) throw new Error('lista nu se expandează automat după adăugarea primului subtask');
    }],
    ['6. ștergere cu confirmare (anulează / confirmă) + cascade', async () => {
      const p = (await srv.api('POST', '/api/tasks', { title: 'DelMe' })).json;
      await srv.api('POST', '/api/tasks', { title: 'DelSub', parent_id: p.id });
      await reload();
      await act('DelMe', 'delete');
      await confirmNo();
      assert(byTitle(await state(), 'DelMe').length === 1, 'Anulează a șters');
      await act('DelMe', 'delete');
      await page.keyboard.press('Escape'); await sleep(200);
      assert(byTitle(await state(), 'DelMe').length === 1, 'Esc a șters');
      await act('DelMe', 'delete');
      await confirmYes();
      const s = await state();
      assert(!byTitle(s, 'DelMe').length && !byTitle(s, 'DelSub').length, 'nu s-a șters cu tot cu subtask');
      assert(!(await visibleTitles()).includes('DelMe'), 'DelMe încă în DOM');
    }],
    ['7. recurent zilnic -> apare următoarea apariție mâine', async () => {
      await srv.api('POST', '/api/tasks', { title: 'Daily', recurrence: 'daily', due: T0 });
      await reload();
      await act('Daily', 'toggle');
      const s = await state();
      const l = byTitle(s, 'Daily');
      const open = l.filter((t) => !t.done);
      assert(l.length === 2 && open.length === 1 && open[0].due === addDays(T0, 1) && open[0].recurrence === 'daily', JSON.stringify(l));
    }],
    ['7b. recurent: debifare + rebifare nu dublează apariția', async () => {
      await page.click('#page [data-filter="done"]'); await sleep(200);
      await act('Daily', 'toggle'); // debifeaza
      await page.click('#page [data-filter="open"]'); await sleep(200);
      const doneId = (await state()).tasks.find((t) => t.title === 'Daily' && t.due === T0).id;
      await page.click(`#page .row[data-id="${doneId}"] [data-act="toggle"]`); await sleep(350);
      const open = byTitle(await state(), 'Daily').filter((t) => !t.done);
      if (open.length !== 1) findings.push(`recurent rebifat: ${open.length} apariții deschise`);
      assert(open.length === 1, `${open.length} apariții viitoare deschise (duplicat)`);
    }],
    ['8. Azi: întârziate, „Mută pe azi”, „Mută toate pe azi”, badge', async () => {
      await srv.api('POST', '/api/tasks', { title: 'Late1', due: addDays(T0, -2) });
      await srv.api('POST', '/api/tasks', { title: 'Late2', due: addDays(T0, -5) });
      await go(page, '#/azi'); await reload();
      const badge = async () => Number(await page.$eval('#nav a[href="#/azi"] .badge', (e) => e.textContent).catch(() => 0));
      const expBadge = (s) => s.tasks.filter((t) => !t.done && !t.parent_id && t.due && t.due <= T0).length;
      let s = await state();
      const ov = s.tasks.filter((t) => !t.done && !t.parent_id && t.due && t.due < T0).length;
      const label = await page.$eval('#page .section-label .bad', (e) => e.textContent);
      assert(label.includes('Rămase din zilele trecute') && label.includes(`(${ov})`), `label: ${label}, aștept ${ov}`);
      assert(await badge() === expBadge(s), `badge ${await badge()} vs ${expBadge(s)}`);
      await act('Late1', 'to-today');
      assert(one(await state(), 'Late1').due === T0, 'Late1 nu e mutat');
      await page.click('#page [data-act-page="rollover"]'); await sleep(500);
      s = await state();
      assert(!s.tasks.some((t) => !t.done && !t.parent_id && t.due && t.due < T0), 'au rămas întârziate');
      assert(one(s, 'Late2').due === T0 && one(s, 'Old').due === T0, 'rollover incomplet');
      assert(!(await page.$('#page [data-act-page="rollover"]')), 'secțiunea întârziate încă vizibilă');
      assert(await badge() === expBadge(s), `badge după rollover ${await badge()} vs ${expBadge(s)}`);
    }],
    ['9. Azi quick add + card „Taskuri azi” x/y', async () => {
      const stat = () => page.$eval('#page .card.stat .value', (e) => e.textContent.replace(/\s+/g, ''));
      const before = await stat();
      await quickAdd('AziTask');
      assert(one(await state(), 'AziTask').due === T0, 'AziTask nu e pe azi');
      const [d0, n0] = before.split('/').map(Number);
      let [d1, n1] = (await stat()).split('/').map(Number);
      assert(d1 === d0 && n1 === n0 + 1, `stat ${before} -> ${d1}/${n1}`);
      await act('AziTask', 'toggle');
      [d1, n1] = (await stat()).split('/').map(Number);
      assert(d1 === d0 + 1 && n1 === n0 + 1, `după bifare: ${d1}/${n1}`);
      assert((await page.$$eval('#page .section-label', (l) => l.map((x) => x.textContent).join('|'))).includes('Făcute azi'), 'lipsește „Făcute azi”');
    }],
    ['10. timer: play pe task, numără, pauză/reluare, stop <30s nu loghează', async () => {
      await go(page, '#/tasks');
      await page.click('#page [data-filter="open"]'); await sleep(150);
      await act('Beta2', 'timer');
      assert((await barText('.t-info b')) === 'Beta2', `bara: ${await barText('.t-info')}`);
      const t1 = await barText('.t-time');
      await sleep(1600);
      const t2 = await barText('.t-time');
      assert(t1 !== t2, `timpul nu curge (${t1})`);
      assert((await timerLS()).running === true, 'nu rulează');
      const pulse = await page.$(`#page .row[data-id="${await rowId('Beta2')}"] .ph-pulse`);
      assert(pulse, 'rândul nu arată indicatorul de rulare');
      await page.click('#timerbar [data-t="toggle"]'); await sleep(300);
      assert((await timerLS()).running === false, 'pauza nu merge');
      const stalePulse = await page.$(`#page .row[data-id="${await rowId('Beta2')}"] .ph-pulse`);
      if (stalePulse) findings.push('după pauză din bară, rândul taskului arată încă „pulse” (stare veche, fără rerender)');
      const p1 = await barText('.t-time'); await sleep(1200);
      assert(p1 === await barText('.t-time'), 'timpul curge în pauză');
      await page.click('#timerbar [data-t="toggle"]'); await sleep(300);
      assert((await timerLS()).running === true, 'reluarea nu merge');
      const n0 = (await state()).time.length;
      await page.click('#timerbar [data-t="stop"]'); await sleep(400);
      assert((await state()).time.length === n0, 'a logat sub 30s');
      assert((await timerLS()).running === false, 'nu s-a oprit');
    }],
    ['10b. stop după 90s loghează focus pe task', async () => {
      const id = one(await state(), 'Beta2').id;
      await setTimerLS(fresh({ accum: 90000, taskId: id }));
      await page.click('#timerbar [data-t="stop"]'); await sleep(500);
      const e = (await state()).time[0];
      assert(e && e.seconds === 90 && e.kind === 'focus' && e.task_id === id && e.day === T0, JSON.stringify(e));
    }],
    ['10c. Cronometru: comutare + stop loghează stopwatch', async () => {
      await go(page, '#/timer');
      await page.click('#page [data-mode="stopwatch"]'); await sleep(300);
      assert((await timerLS()).mode === 'stopwatch', 'mod neschimbat');
      assert((await barText('.chip')).includes('Cronometru'), 'bara nu arată Cronometru');
      assert(!(await page.$('#timerbar [data-t="skip"]')), 'skip vizibil în cronometru');
      const ls = await timerLS();
      await setTimerLS({ ...ls, accum: 45000 });
      await page.click('#page [data-t="stop"]'); await sleep(500);
      const e = (await state()).time[0];
      assert(e.seconds === 45 && e.kind === 'stopwatch', JSON.stringify(e));
      await page.click('#page [data-mode="pomodoro"]'); await sleep(300);
      assert((await timerLS()).mode === 'pomodoro', 'nu revine la pomodoro');
    }],
    ['10d. Pomodoro: final de fază -> focus logat, trece pe pauză', async () => {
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
      assert((await barText('.chip')).includes('Pauză'), 'bara nu arată Pauză');
      assert(await page.$eval('#timerbar', (e) => e.classList.contains('break')), 'lipsește clasa break');
    }],
    ['10e. „Sesiuni azi” listă + ștergere', async () => {
      await setTimerLS(fresh());
      await go(page, '#/timer');
      const s = await state();
      const today = s.time.filter((e) => e.day === T0);
      const rows = await page.$$('#page [data-entry]');
      assert(rows.length === today.length, `${rows.length} rânduri vs ${today.length}`);
      const id = today[0].id;
      await page.click(`#page [data-entry="${id}"] [data-act="del-entry"]`); await sleep(300);
      await confirmNo();
      assert((await state()).time.some((e) => e.id === id), 'Anulează a șters sesiunea');
      await page.click(`#page [data-entry="${id}"] [data-act="del-entry"]`);
      await confirmYes();
      const s2 = await state();
      assert(!s2.time.some((e) => e.id === id), 'entry nu s-a șters');
      assert((await page.$$('#page [data-entry]')).length === today.length - 1, 'DOM neactualizat');
    }],
    ['11. Setări pomodoro schimbă ținta timerului', async () => {
      await go(page, '#/setari');
      await page.$eval('#s-pomo_focus', (e) => { e.value = ''; });
      await page.type('#s-pomo_focus', '10');
      await page.click('#page [data-pomo] button[type="submit"]'); await sleep(400);
      assert((await state()).settings.pomo_focus === '10', 'setarea nu s-a salvat');
      assert((await barText('.t-time')) === '10:00', `bara arată ${await barText('.t-time')}`);
      await go(page, '#/timer');
      assert((await page.$eval('#page [data-time]', (e) => e.textContent)) === '10:00', 'pagina Timer nu arată 10:00');
      assert((await page.$eval('#page p.muted', (e) => e.textContent)).includes('Focus 10 min'), 'textul nu reflectă setarea');
      await page.$eval('#s-pomo_focus', () => {}).catch(() => {});
    }],
    ['12. Mod Focus din bară: task + subtaskuri, toggle, Esc', async () => {
      await go(page, '#/tasks');
      await act('Alpha', 'timer');
      await page.click('#timerbar [data-t="toggle"]'); await sleep(200); // pauza, ca sa nu curga
      await page.click('#timerbar [data-t="focus"]'); await sleep(400);
      assert(await page.$('.focus'), 'overlay nu s-a deschis');
      assert((await page.$eval('.focus .focus-task', (e) => e.textContent.trim())) === 'Alpha', 'task greșit în Focus');
      const subs = await page.$$eval('.focus .focus-sub', (l) => l.map((e) => e.textContent.trim()));
      assert(subs.length === 1 && subs[0] === 'Sub1', `subtaskuri: ${subs}`);
      const sub1 = one(await state(), 'Sub1');
      await page.click(`.focus [data-sub="${sub1.id}"]`); await sleep(400);
      assert(one(await state(), 'Sub1').done === (sub1.done ? 0 : 1), 'toggle subtask nu merge');
      assert(await page.$('.focus'), 'overlay închis după toggle');
      const cls = await page.$eval(`.focus [data-sub="${sub1.id}"]`, (e) => e.className);
      assert(cls.includes('done') === !sub1.done, `clasă: ${cls}`);
      await page.keyboard.press('Escape'); await sleep(200);
      assert(!(await page.$('.focus')), 'Esc nu închide');
    }],
    ['12b. Mod Focus din pagina Timer + butonul X', async () => {
      await go(page, '#/timer');
      await page.click('#page [data-t="focus"]'); await sleep(300);
      assert((await page.$$('.focus')).length === 1, 'overlay nu s-a deschis (sau dublu)');
      await page.click('#timerbar [data-t="focus"]').catch(() => {}); await sleep(200);
      assert((await page.$$('.focus')).length === 1, 'overlay dublat');
      await page.click('.focus [data-f="close"]'); await sleep(200);
      assert(!(await page.$('.focus')), 'X nu închide');
      await page.click('#timerbar [data-t="stop"]'); await sleep(300);
    }],
    ['13. fără erori în consolă', async () => assert(!consoleErrors.length, consoleErrors.join('\n'))],
    ['server fără erori interne', async () => assert(!/Error/.test(srv.stderr()), srv.stderr())],
  ]);
  if (findings.length) console.log('\nObservații:\n- ' + findings.join('\n- '));
} finally {
  try { await browser?.close(); } catch { /* */ }
  srv.stop();
}
process.exit(failed ? 1 : 0);
