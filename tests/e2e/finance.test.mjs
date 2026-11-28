// E2E Finance + Settings + backups + security guards + unit checks. Port 4521.
import http from 'node:http';
import { createRequire } from 'node:module';
import { startServer, openBrowser, go, fillModal, modalOpen, modalError, sleep, run, assert } from './helpers.mjs';

const require = createRequire(import.meta.url);
const PORT = 4521;
const p2 = (x) => String(x).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const TODAY = localDate();
const MONTH = TODAY.slice(0, 7);
const DAY = Number(TODAY.slice(8));
const PREV = (() => { const [y, m] = MONTH.split('-').map(Number); return localDate(new Date(y, m - 2, 1)).slice(0, 7); })();
const { money: appMoney } = await import('../../public/js/core.js');
const fmt = { format: appMoney };
const norm = (s) => String(s).replace(/\s+/g, '');
const M = (n) => norm(fmt.format(n));

const srv = await startServer(PORT);
let browser; let page; let consoleErrors = [];
const state = async () => (await srv.api('GET', '/api/state')).json;
const text = (sel) => page.$eval(sel, (e) => e.textContent);
const clickJs = async (sel) => { await page.$eval(sel, (e) => e.click()); await sleep(200); };
const confirmYes = async () => { await page.waitForSelector('dialog#modal[open]'); await clickJs('dialog#modal button[type="submit"]'); await sleep(250); };
const confirmNo = async () => { await page.waitForSelector('dialog#modal[open]'); await clickJs('dialog#modal [data-close]'); await sleep(250); };
const hero = async () => page.evaluate(() => {
  const h = document.querySelector('.hero-card');
  const nums = h.querySelectorAll(':scope > .grid .num');
  return { left: h.querySelector('.value').textContent, income: nums[0].textContent, expense: nums[1].textContent, leftBad: h.querySelector('.value').classList.contains('bad') };
});
const catVal = (id) => page.$eval(`.cat[data-cat="${id}"] .val`, (e) => e.textContent);
const donutCenter = () => page.$eval('.donut-wrap svg text:last-of-type', (e) => e.textContent);
const findTx = async (pred) => (await state()).transactions.filter(pred);

// Raw HTTP request (bypasses fetch URL normalization)
function raw(pathStr, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, agent: false, path: pathStr, method, headers }, (res) => {
      let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ status: res.statusCode, body: d }));
    });
    req.on('error', (e) => resolve({ status: 0, error: e.code || e.message }));
    if (body) req.write(body);
    req.end();
  });
}
const post = (url, obj, headers = {}) => raw(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(obj) });

let failed = 1;
try {
  ({ browser, page, consoleErrors } = await openBrowser(srv.base));
  await go(page, '#/finance');
  await page.waitForSelector('[data-act="income"]');

  failed = await run('finance', [
    ['1. income + expense modals update totals with 2-decimal precision', async () => {
      await clickJs('[data-act="income"]');
      await fillModal(page, { amount: '1000', note: 'Salary' });
      assert(!(await modalOpen(page)), 'income modal did not close');
      await clickJs('[data-act="expense"]');
      await fillModal(page, { amount: '12.50', category_id: '1', note: 'Groceries' });
      const h = await hero();
      assert(norm(h.left) === M(987.5), `left: ${h.left} != ${fmt.format(987.5)}`);
      assert(norm(h.left).includes('987.50'), `decimal format missing: ${h.left}`);
      assert(norm(h.income) === `+${M(1000)}`, `income: ${h.income}`);
      assert(norm(h.expense) === `−${M(12.5)}`, `expense: ${h.expense}`);
      const tx = await findTx((t) => t.note === 'Groceries');
      assert(tx.length === 1 && tx[0].amount === 12.5 && tx[0].category_id === 1 && tx[0].date === TODAY, 'server transaction mismatch');
    }],
    ['2. rejects 0 / empty / negative amounts', async () => {
      for (const v of ['0', '', '-5']) {
        await clickJs('[data-act="expense"]');
        await fillModal(page, v === '' ? { note: 'x' } : { amount: v });
        assert(await modalOpen(page), `modal closed for "${v}"`);
        assert((await modalError(page)).includes('greater than 0'), `missing error for "${v}"`);
        await clickJs('dialog#modal [data-close]');
      }
      assert((await state()).transactions.length === 2, 'invalid transaction was saved');
    }],
    ['3. inline new category creation + case-insensitive reuse', async () => {
      await clickJs('[data-act="expense"]');
      await page.waitForSelector('dialog#modal[open]');
      assert(await page.$eval('[data-newcat]', (e) => e.hidden), 'new category field visible initially');
      await fillModal(page, { amount: '40', category_id: '__new', newcat: 'Gym', note: 'Gym pass' });
      let s = await state();
      const gym = s.categories.find((c) => c.name === 'Gym');
      assert(gym, 'Gym category not created');
      await clickJs('[data-act="expense"]');
      await fillModal(page, { amount: '40', category_id: '__new', newcat: 'gym', note: 'Gym 2' });
      s = await state();
      assert(s.categories.length === 5, `categories: ${s.categories.length}`);
      assert(s.transactions.find((t) => t.note === 'Gym 2')?.category_id === gym.id, 'duplicate did not reuse category');
    }],
    ['4. delete transaction: cancel + confirm', async () => {
      await clickJs('[data-act="expense"]');
      await fillModal(page, { amount: '5', note: 'ToDelete' });
      const [t] = await findTx((x) => x.note === 'ToDelete');
      await clickJs(`[data-tx="${t.id}"] [data-act="del-tx"]`);
      await confirmNo();
      assert((await findTx((x) => x.id === t.id)).length === 1, 'deleted on cancel');
      await clickJs(`[data-tx="${t.id}"] [data-act="del-tx"]`);
      await confirmYes();
      assert((await findTx((x) => x.id === t.id)).length === 0, 'not deleted');
      assert(!(await page.$(`[data-tx="${t.id}"]`)), 'row still in DOM');
    }],
    ['5. period filter updates category totals and donut center', async () => {
      const r = await srv.api('POST', '/api/transactions', { type: 'expense', amount: 300, category_id: 3, date: `${PREV}-15`, note: 'Train' });
      assert(r.status === 200, 'seed failed');
      await page.reload({ waitUntil: 'networkidle0' });
      await clickJs('[data-period="month"]');
      assert(norm(await catVal(3)) === M(0), `Transport this month: ${await catVal(3)}`);
      assert(norm(await donutCenter()) === M(92.5), `donut month: ${await donutCenter()}`);
      await clickJs('[data-period="prev"]');
      assert(norm(await catVal(3)) === M(300), `Transport last month: ${await catVal(3)}`);
      assert(norm(await donutCenter()) === M(300), `donut prev: ${await donutCenter()}`);
      await clickJs('[data-period="all"]');
      assert(norm(await donutCenter()) === M(392.5), `donut all: ${await donutCenter()}`);
      await clickJs('[data-period="month"]');
      const h = await hero();
      assert(norm(h.expense) === `−${M(92.5)}`, 'hero affected by period filter');
    }],
    ['6. budget bars: warn >=80%, bad >=100%, alert card on Today', async () => {
      await clickJs('.cat[data-cat="1"]');
      await fillModal(page, { budget: '15' });
      assert(await page.$('.cat[data-cat="1"] .bar.warn'), 'missing warn bar (12.5/15)');
      await clickJs('.cat[data-cat="1"]');
      await fillModal(page, { budget: '12' });
      assert(await page.$('.cat[data-cat="1"] .bar.bad'), 'missing bad bar (12.5/12)');
      await go(page, '#/today');
      const h2s = await page.$$eval('h2', (a) => a.map((e) => e.textContent.trim()));
      assert(h2s.includes('Budget alerts'), 'missing Budget alerts card on Today');
      await go(page, '#/finance');
    }],
    ['7. savings goals: create, +/-, clamped >= 0, delete, progress on Today', async () => {
      await clickJs('[data-act="new-goal"]');
      await fillModal(page, { name: 'Laptop', target: '2000', saved: '100' });
      let g = (await state()).goals[0];
      assert(g && g.saved === 100, 'goal not created');
      await clickJs(`[data-goal="${g.id}"] [data-act="goal-add"]`);
      await fillModal(page, { amount: '400' });
      g = (await state()).goals[0];
      assert(g.saved === 500, `saved=${g.saved}`);
      await go(page, '#/today');
      const todayTxt = await page.evaluate(() => document.body.innerText);
      assert(todayTxt.includes('Laptop') && todayTxt.includes('25%'), 'Today missing 25% goal');
      await go(page, '#/finance');
      await clickJs(`[data-goal="${g.id}"] [data-act="goal-add"]`);
      await fillModal(page, { amount: '-10000' });
      g = (await state()).goals[0];
      assert(g.saved === 0, `saved below 0: ${g.saved}`);
      await clickJs(`[data-goal="${g.id}"] [data-act="goal-del"]`);
      await confirmYes();
      assert((await state()).goals.length === 0, 'goal not deleted');
    }],
    ['8. recurring rules: posts once, skips future day, deleting keeps posted history', async () => {
      await clickJs('[data-act="new-rec"]');
      await fillModal(page, { type: 'expense', amount: '100', category_id: '4', day: '1', note: 'Rent' });
      await page.reload({ waitUntil: 'networkidle0' });
      await page.reload({ waitUntil: 'networkidle0' });
      const rec = (await state()).recurring.find((r) => r.note === 'Rent');
      assert(rec, 'recurring rule not created');
      let gen = await findTx((t) => t.recurring_id === rec.id);
      assert(gen.length === 1 && gen[0].date === `${MONTH}-01`, `generated: ${JSON.stringify(gen)}`);
      if (DAY < 28) {
        await clickJs('[data-act="new-rec"]');
        await fillModal(page, { type: 'expense', amount: '50', category_id: '2', day: '28', note: 'Netflix' });
        const r2 = (await state()).recurring.find((r) => r.note === 'Netflix');
        assert((await findTx((t) => t.recurring_id === r2.id)).length === 0, 'posted before due day');
      }
      await clickJs(`[data-rec="${rec.id}"] [data-act="rec-del"]`);
      await confirmYes();
      gen = await findTx((t) => t.recurring_id === rec.id);
      assert(gen.length === 1, 'generated transaction disappeared');
      assert(!(await state()).recurring.find((r) => r.id === rec.id), 'recurring rule not deleted');
    }],
    ['9. balance history chart: valid SVG path, 12 month labels, zero NaN', async () => {
      const info = await page.evaluate(() => {
        const svg = [...document.querySelectorAll('svg.chart')].find((s) => s.getAttribute('aria-label') === 'Balance history');
        return svg && { html: svg.innerHTML, paths: svg.querySelectorAll('path').length, labels: svg.querySelectorAll('text').length, d: svg.querySelector('path[fill="none"]')?.getAttribute('d') };
      });
      assert(info, 'chart missing');
      assert(info.paths >= 2 && /^M[\d.]+,[\d.]+ C/.test(info.d), `invalid path: ${info.d?.slice(0, 40)}`);
      assert(info.labels === 12, `labels: ${info.labels}`);
      assert(!info.html.includes('NaN') && !info.html.includes('Infinity'), 'NaN in SVG');
    }],
    ['10. Show all / Show less toggle when >8 transactions', async () => {
      for (let i = 0; i < 6; i++) await srv.api('POST', '/api/transactions', { type: 'expense', amount: 1 + i, date: `${MONTH}-01`, note: `Seed${i}` });
      await page.reload({ waitUntil: 'networkidle0' });
      const total = (await state()).transactions.length;
      assert(total > 8, `only ${total}`);
      const rows = () => page.$$eval('[data-tx]', (a) => a.length);
      assert((await rows()) === 8, `initial rows: ${await rows()}`);
      assert((await text('[data-act="toggle-all"]')).trim() === 'Show all', 'button missing');
      await clickJs('[data-act="toggle-all"]');
      assert((await rows()) === total, `after toggle: ${await rows()}`);
      assert((await text('[data-act="toggle-all"]')).trim() === 'Show less', 'label did not switch');
      await clickJs('[data-act="toggle-all"]');
    }],
    ['11a. settings: rename category + budget', async () => {
      await go(page, '#/settings');
      await page.waitForSelector('[data-act="edit-cat"]');
      await clickJs('.row[data-cat="2"] [data-act="edit-cat"]');
      await fillModal(page, { name: 'Streaming', budget: '60' });
      const c = (await state()).categories.find((x) => x.id === 2);
      assert(c.name === 'Streaming' && c.budget === 60, JSON.stringify(c));
      assert((await page.evaluate(() => document.body.innerText)).includes('Streaming'), 'UI not updated');
    }],
    ['11b. settings: delete category -> Uncategorized renders cleanly in Finance', async () => {
      await clickJs('.row[data-cat="1"] [data-act="del-cat"]');
      await confirmYes();
      await sleep(300);
      const s = await state();
      assert(!s.categories.find((c) => c.id === 1), 'category still exists');
      assert(s.transactions.find((t) => t.note === 'Groceries').category_id === null, 'category_id not null');
      await go(page, '#/finance');
      await page.waitForSelector('.hero-card');
      const html = await page.$eval('.donut-wrap', (e) => e.innerText);
      assert(html.includes('Uncategorized'), 'missing Uncategorized block');
      await go(page, '#/today');
      await go(page, '#/settings');
    }],
    ['11c. settings: Pomodoro validation (0 rejected) + save', async () => {
      await page.$eval('#s-pomo_focus', (e) => { e.value = '0'; });
      await clickJs('[data-pomo] button[type="submit"]');
      const nativeInvalid = await page.$eval('#s-pomo_focus', (e) => !e.checkValidity());
      assert(nativeInvalid || await page.$('#toasts .toast.error'), 'neither native validation nor toast');
      assert((await state()).settings.pomo_focus === undefined, 'value 0 was saved');
      await page.$eval('#s-pomo_focus', (e) => { e.value = '30'; });
      await clickJs('[data-pomo] button[type="submit"]');
      await sleep(300);
      assert((await state()).settings.pomo_focus === '30', 'did not save 30');
    }],
    ['11d. settings: Back up now creates file next to temp DB', async () => {
      await clickJs('[data-act="backup"]');
      await sleep(600);
      const box = await page.$eval('[data-backups]', (e) => e.innerText);
      assert(box.includes(`tracklist-${TODAY}.db`), `backup not listed: ${box}`);
      assert(box.includes('tracklist-e2e-') && !/[\\/]data[\\/]backups/.test(box), `wrong backup dir: ${box}`);
    }],
    ['12a. foreign Origin rejected with 403', async () => {
      const r = await post('/api/transactions', { type: 'income', amount: 1, date: TODAY }, { Origin: 'http://evil.example' });
      assert(r.status === 403, `status ${r.status}`);
    }],
    ['12b. invalid date / enum / JSON rejected with 400', async () => {
      const a = await post('/api/transactions', { type: 'income', amount: 1, date: 'abc' });
      const b = await post('/api/transactions', { type: 'gift', amount: 1, date: TODAY });
      const c = await raw('/api/transactions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
      assert(a.status === 400 && b.status === 400 && c.status === 400, `${a.status} ${b.status} ${c.status}`);
    }],
    ['12c. impossible calendar date (2026-13-45) rejected', async () => {
      const r = await post('/api/transactions', { type: 'income', amount: 1, date: '2026-13-45', note: 'BadDate' });
      assert(r.status === 400, `status ${r.status}`);
    }],
    ['12d. negative / 0.001 amount via API returns 4xx, not 500', async () => {
      const a = await post('/api/transactions', { type: 'expense', amount: -5, date: TODAY });
      const b = await post('/api/transactions', { type: 'expense', amount: 0.001, date: TODAY });
      const c = await post('/api/recurring', { type: 'expense', amount: -1, day: 1 });
      assert([a, b, c].every((x) => x.status >= 400 && x.status < 500), `${a.status} ${b.status} ${c.status}`);
    }],
    ['12e. non-existent category_id returns 4xx, not 500', async () => {
      const r = await post('/api/transactions', { type: 'expense', amount: 5, date: TODAY, category_id: 9999 });
      assert(r.status >= 400 && r.status < 500, `status ${r.status}`);
    }],
    ['12f. duplicate category name (POST/PATCH) returns 4xx, not 500', async () => {
      const a = await post('/api/categories', { name: 'Transport' });
      const b = await raw('/api/categories/3', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Streaming' }) });
      assert(a.status === 409 || a.status === 400, `POST ${a.status}`);
      assert(b.status === 409 || b.status === 400, `PATCH ${b.status}`);
    }],
    ['12g. recurring rule with day 0 / -3 rejected', async () => {
      const a = await post('/api/recurring', { type: 'expense', amount: 1, day: 0, note: 'Day0' });
      const b = await post('/api/recurring', { type: 'expense', amount: 1, day: -3, note: 'DayNeg' });
      const bad = (await state()).transactions.filter((t) => !/^\d{4}-\d{2}-\d{2}$/.test(t.date));
      assert(a.status === 400 && b.status === 400, `day 0: ${a.status}, day -3: ${b.status}; bad dates: ${bad.map((t) => t.date).join(',')}`);
    }],
    ['12h. oversized body returns 413', async () => {
      const r = await raw('/api/transactions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: 'x'.repeat(2_000_000) }) });
      assert(r.status === 413 || r.error === 'ECONNRESET' || r.error === 'EPIPE', `status ${r.status} ${r.error || ''}`);
    }],
    ['12i. static file path traversal blocked', async () => {
      for (const p of ['/../src/server.js', '/..%2f..%2fsrc%2fserver.js', '/%2e%2e/package.json', '/..%5csrc%5cdb.js']) {
        const r = await raw(p);
        assert(!r.body.includes('require(') && !r.body.includes('"name"'), `leak at ${p}: ${r.status}`);
        assert([403, 404].includes(r.status), `${p} -> ${r.status}`);
      }
    }],
    ['12j. server-side settings validation (bounds + currency enum)', async () => {
      const put = (obj) => raw('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
      const bad = [{ pomo_focus: 'abc' }, { pomo_focus: 0 }, { pomo_focus: 181 }, { pomo_break: 61 }, { pomo_long: 91 }, { pomo_every: 13 }, { pomo_focus: 2.5 }, { currency: 'BTC' }, { foo: 1 }];
      const got = [];
      for (const b of bad) got.push(`${JSON.stringify(b)}=${(await put(b)).status}`);
      assert(got.every((g) => /=400$/.test(g)), got.join(', '));
      const s = (await state()).settings;
      assert(s.pomo_focus === '30' && s.foo === undefined, `settings altered: ${JSON.stringify(s)}`);
      const ok = await put({ pomo_focus: 180, pomo_break: 60, pomo_long: 90, pomo_every: 12, currency: 'EUR' });
      assert(ok.status === 200, `valid settings rejected: ${ok.status}`);
      assert((await state()).settings.pomo_focus === '180' && (await state()).settings.currency === 'EUR', 'valid settings not saved');
      await put({ currency: 'USD' });
    }],
    ['12k. foreign Host returns 421, localhost / 127.0.0.1 return 200', async () => {
      const evil = await raw('/api/state', { headers: { Host: 'evil.com' } });
      const evilPort = await raw('/', { headers: { Host: `evil.com:${PORT}` } });
      const local = await raw('/api/state', { headers: { Host: `localhost:${PORT}` } });
      const loop = await raw('/api/state', { headers: { Host: `127.0.0.1:${PORT}` } });
      assert(evil.status === 421 && evilPort.status === 421, `evil: ${evil.status}, ${evilPort.status}`);
      assert(!evil.body.includes('transactions'), 'data leaked with foreign Host');
      assert(local.status === 200 && loop.status === 200, `local: ${local.status}, ${loop.status}`);
    }],
    ['13. zero console / page errors', async () => assert(!consoleErrors.length, consoleErrors.join('\n'))],
    ['U1. recurring day 31 clamps in February and catches up missed months', async () => {
      const { open, runRecurring } = require('../../src/db.js');
      const RealDate = Date;
      const withDate = (iso, fn) => {
        const fixed = new RealDate(`${iso}T12:00:00`).getTime();
        globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };
        try { fn(); } finally { globalThis.Date = RealDate; }
      };
      const db = open(':memory:');
      db.prepare("INSERT INTO recurring(type,amount,day,note) VALUES ('expense',10,31,'D31')").run();
      const dates = () => db.prepare('SELECT date FROM transactions ORDER BY date').all().map((r) => r.date);
      withDate('2027-02-27', () => runRecurring(db));
      assert(dates().length === 0, 'generated too early');
      withDate('2027-02-28', () => runRecurring(db));
      withDate('2027-02-28', () => runRecurring(db));
      assert(dates().join() === '2027-02-28', `feb: ${dates()}`);
      withDate('2027-03-30', () => runRecurring(db));
      withDate('2027-03-31', () => runRecurring(db));
      assert(dates().join() === '2027-02-28,2027-03-31', `mar: ${dates()}`);
      withDate('2027-06-30', () => runRecurring(db));
      const d = dates();
      assert(d.includes('2027-04-30') && d.includes('2027-05-31'), `missed months not caught up: ${d}`);
    }],
    ['U2. areaChart handles 1 point / all zeros / all negatives with zero NaN', async () => {
      const { areaChart } = await import('../../public/js/charts.js');
      const cases = {
        one: [{ label: 'a', value: 5 }],
        zeros: Array.from({ length: 12 }, (_, i) => ({ label: `m${i}`, value: 0 })),
        neg: Array.from({ length: 12 }, (_, i) => ({ label: `m${i}`, value: -100 * (i + 1) })),
      };
      const problems = [];
      for (const [k, pts] of Object.entries(cases)) {
        const svg = areaChart(pts);
        if (/NaN|Infinity/.test(svg)) problems.push(`${k}: NaN`);
        for (const [, d] of svg.matchAll(/<path d="([^"]*)"/g)) if (!/^\s*M/.test(d)) problems.push(`${k}: d="${d.slice(0, 30)}"`);
      }
      assert(!problems.length, problems.join('; '));
    }],
    ['U3. totals: 0.3 income - (0.1 + 0.2) never produces -0', async () => {
      const core = await import('../../public/js/core.js');
      const { totals } = await import('../../public/js/finance-data.js');
      const t = totals([{ type: 'income', amount: 0.3 }, { type: 'expense', amount: 0.1 }, { type: 'expense', amount: 0.2 }]);
      assert(!(t.left < 0), `left=${t.left} -> formatted "${core.money(t.left)}"`);
    }],
    ['U4. money(12.5) formats with 2 decimals', async () => {
      const { money } = await import('../../public/js/core.js');
      assert(norm(money(12.5)).includes('12.50'), `formatted "${money(12.5)}"`);
    }],
    ['Z. malformed percent-encoding URL does not crash server', async () => {
      const r = await raw('/%E0%A4%A');
      await sleep(400);
      const alive = await raw('/api/state');
      assert(alive.status === 200, `server down after /%E0%A4%A (status ${r.status} ${r.error || ''})`);
    }],
  ]);
} catch (e) {
  console.error('Fatal error:', e);
} finally {
  try { await browser?.close(); } catch { /* */ }
  srv.stop();
}
process.exit(failed ? 1 : 0);
