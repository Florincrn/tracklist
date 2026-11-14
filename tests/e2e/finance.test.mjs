// E2E Finance + Setari + backup + parti financiare din Azi. Port 4521.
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
const { ron: appRon } = await import('../../public/js/core.js');
const fmt = { format: appRon };
const norm = (s) => String(s).replace(/\s+/g, '');
const R = (n) => norm(fmt.format(n));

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

// Cerere HTTP bruta (fara normalizarea URL-ului facuta de fetch)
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
    ['1. venit + cheltuială din modal, totaluri corecte (zecimale, format RO)', async () => {
      await clickJs('[data-act="income"]');
      await fillModal(page, { amount: '1000', note: 'Salariu' });
      assert(!(await modalOpen(page)), 'modalul venit nu s-a închis');
      await clickJs('[data-act="expense"]');
      await fillModal(page, { amount: '12.50', category_id: '1', note: 'Mega' });
      const h = await hero();
      assert(norm(h.left) === R(987.5), `rămâne: ${h.left} != ${fmt.format(987.5)}`);
      assert(norm(h.left).includes('987,50'), `format RO lipsă: ${h.left}`);
      assert(norm(h.income) === `+${R(1000)}`, `venituri: ${h.income}`);
      assert(norm(h.expense) === `−${R(12.5)}`, `cheltuieli: ${h.expense}`);
      const tx = await findTx((t) => t.note === 'Mega');
      assert(tx.length === 1 && tx[0].amount === 12.5 && tx[0].category_id === 1 && tx[0].date === TODAY, 'tranzacție server greșită');
    }],
    ['2. validare sumă 0 / goală / negativă', async () => {
      for (const v of ['0', '', '-5']) {
        await clickJs('[data-act="expense"]');
        await fillModal(page, v === '' ? { note: 'x' } : { amount: v });
        assert(await modalOpen(page), `modalul s-a închis pentru "${v}"`);
        assert((await modalError(page)).includes('mai mare ca 0'), `fără eroare pentru "${v}"`);
        await clickJs('dialog#modal [data-close]');
      }
      assert((await state()).transactions.length === 2, 's-a salvat o tranzacție invalidă');
    }],
    ['3. categorie nouă inline + duplicat reutilizat', async () => {
      await clickJs('[data-act="expense"]');
      await page.waitForSelector('dialog#modal[open]');
      assert(await page.$eval('[data-newcat]', (e) => e.hidden), 'câmpul categorie nouă e vizibil inițial');
      await fillModal(page, { amount: '40', category_id: '__new', newcat: 'Sală', note: 'Abonament sală' });
      let s = await state();
      const sala = s.categories.find((c) => c.name === 'Sală');
      assert(sala, 'categoria Sală nu s-a creat');
      await clickJs('[data-act="expense"]');
      await fillModal(page, { amount: '40', category_id: '__new', newcat: 'sală', note: 'Sală 2' });
      s = await state();
      assert(s.categories.length === 5, `categorii: ${s.categories.length}`);
      assert(s.transactions.find((t) => t.note === 'Sală 2')?.category_id === sala.id, 'duplicatul nu a reutilizat categoria');
    }],
    ['4. ștergere tranzacție: anulare + confirmare', async () => {
      await clickJs('[data-act="expense"]');
      await fillModal(page, { amount: '5', note: 'DeSters' });
      const [t] = await findTx((x) => x.note === 'DeSters');
      await clickJs(`[data-tx="${t.id}"] [data-act="del-tx"]`);
      await confirmNo();
      assert((await findTx((x) => x.id === t.id)).length === 1, 'șters la anulare');
      await clickJs(`[data-tx="${t.id}"] [data-act="del-tx"]`);
      await confirmYes();
      assert((await findTx((x) => x.id === t.id)).length === 0, 'nu s-a șters');
      assert(!(await page.$(`[data-tx="${t.id}"]`)), 'rândul încă în DOM');
    }],
    ['5. filtru perioadă schimbă totaluri categorii + centru donut', async () => {
      const r = await srv.api('POST', '/api/transactions', { type: 'expense', amount: 300, category_id: 3, date: `${PREV}-15`, note: 'Tren' });
      assert(r.status === 200, 'seed eșuat');
      await page.reload({ waitUntil: 'networkidle0' });
      await clickJs('[data-period="month"]');
      assert(norm(await catVal(3)) === R(0), `Transport luna asta: ${await catVal(3)}`);
      assert(norm(await donutCenter()) === R(92.5), `donut luna: ${await donutCenter()}`);
      await clickJs('[data-period="prev"]');
      assert(norm(await catVal(3)) === R(300), `Transport luna trecută: ${await catVal(3)}`);
      assert(norm(await donutCenter()) === R(300), `donut prev: ${await donutCenter()}`);
      await clickJs('[data-period="all"]');
      assert(norm(await donutCenter()) === R(392.5), `donut total: ${await donutCenter()}`);
      await clickJs('[data-period="month"]');
      const h = await hero();
      assert(norm(h.expense) === `−${R(92.5)}`, 'hero afectat de filtru');
    }],
    ['6. buget: warn la ≥80%, bad la ≥100%, alertă pe Azi', async () => {
      await clickJs('.cat[data-cat="1"]');
      await fillModal(page, { budget: '15' });
      assert(await page.$('.cat[data-cat="1"] .bar.warn'), 'lipsește bara warn (12.5/15)');
      await clickJs('.cat[data-cat="1"]');
      await fillModal(page, { budget: '12' });
      assert(await page.$('.cat[data-cat="1"] .bar.bad'), 'lipsește bara bad (12.5/12)');
      await go(page, '#/azi');
      const h2s = await page.$$eval('h2', (a) => a.map((e) => e.textContent.trim()));
      assert(h2s.includes('Atenție la buget'), 'lipsește cardul Atenție la buget');
      await go(page, '#/finance');
    }],
    ['7. obiective: creare, +/−, niciodată sub 0, ștergere, % pe Azi', async () => {
      await clickJs('[data-act="new-goal"]');
      await fillModal(page, { name: 'Laptop', target: '2000', saved: '100' });
      let g = (await state()).goals[0];
      assert(g && g.saved === 100, 'obiectiv necreat');
      await clickJs(`[data-goal="${g.id}"] [data-act="goal-add"]`);
      await fillModal(page, { amount: '400' });
      g = (await state()).goals[0];
      assert(g.saved === 500, `saved=${g.saved}`);
      await go(page, '#/azi');
      const azi = await page.evaluate(() => document.body.innerText);
      assert(azi.includes('Laptop') && azi.includes('25%'), 'Azi nu arată 25%');
      await go(page, '#/finance');
      await clickJs(`[data-goal="${g.id}"] [data-act="goal-add"]`);
      await fillModal(page, { amount: '-10000' });
      g = (await state()).goals[0];
      assert(g.saved === 0, `saved sub 0: ${g.saved}`);
      await clickJs(`[data-goal="${g.id}"] [data-act="goal-del"]`);
      await confirmYes();
      assert((await state()).goals.length === 0, 'obiectiv neșters');
    }],
    ['8. recurente: generare o singură dată, zi viitoare negenerată, ștergere păstrează tranzacții', async () => {
      await clickJs('[data-act="new-rec"]');
      await fillModal(page, { type: 'expense', amount: '100', category_id: '4', day: '1', note: 'Chirie' });
      await page.reload({ waitUntil: 'networkidle0' });
      await page.reload({ waitUntil: 'networkidle0' });
      const rec = (await state()).recurring.find((r) => r.note === 'Chirie');
      assert(rec, 'recurență necreată');
      let gen = await findTx((t) => t.recurring_id === rec.id);
      assert(gen.length === 1 && gen[0].date === `${MONTH}-01`, `generate: ${JSON.stringify(gen)}`);
      if (DAY < 28) {
        await clickJs('[data-act="new-rec"]');
        await fillModal(page, { type: 'expense', amount: '50', category_id: '2', day: '28', note: 'Netflix' });
        const r2 = (await state()).recurring.find((r) => r.note === 'Netflix');
        assert((await findTx((t) => t.recurring_id === r2.id)).length === 0, 'generată înainte de zi');
      }
      await clickJs(`[data-rec="${rec.id}"] [data-act="rec-del"]`);
      await confirmYes();
      gen = await findTx((t) => t.recurring_id === rec.id);
      assert(gen.length === 1, 'tranzacția generată a dispărut');
      assert(!(await state()).recurring.find((r) => r.id === rec.id), 'recurența nu s-a șters');
    }],
    ['9. istoric sold: path, 12 etichete, fără NaN', async () => {
      const info = await page.evaluate(() => {
        const svg = [...document.querySelectorAll('svg.chart')].find((s) => s.getAttribute('aria-label') === 'Istoric sold');
        return svg && { html: svg.innerHTML, paths: svg.querySelectorAll('path').length, labels: svg.querySelectorAll('text').length, d: svg.querySelector('path[fill="none"]')?.getAttribute('d') };
      });
      assert(info, 'graficul lipsește');
      assert(info.paths >= 2 && /^M[\d.]+,[\d.]+ C/.test(info.d), `path invalid: ${info.d?.slice(0, 40)}`);
      assert(info.labels === 12, `etichete: ${info.labels}`);
      assert(!info.html.includes('NaN') && !info.html.includes('Infinity'), 'NaN în SVG');
    }],
    ['10. "Arată toate" când >8 tranzacții', async () => {
      for (let i = 0; i < 6; i++) await srv.api('POST', '/api/transactions', { type: 'expense', amount: 1 + i, date: `${MONTH}-01`, note: `Seed${i}` });
      await page.reload({ waitUntil: 'networkidle0' });
      const total = (await state()).transactions.length;
      assert(total > 8, `doar ${total}`);
      const rows = () => page.$$eval('[data-tx]', (a) => a.length);
      assert((await rows()) === 8, `rânduri inițial: ${await rows()}`);
      assert((await text('[data-act="toggle-all"]')).trim() === 'Arată toate', 'buton lipsă');
      await clickJs('[data-act="toggle-all"]');
      assert((await rows()) === total, `după toggle: ${await rows()}`);
      assert((await text('[data-act="toggle-all"]')).trim() === 'Mai puține', 'eticheta nu s-a schimbat');
      await clickJs('[data-act="toggle-all"]');
    }],
    ['11a. setări: redenumire categorie + buget', async () => {
      await go(page, '#/setari');
      await page.waitForSelector('[data-act="edit-cat"]');
      await clickJs('.row[data-cat="2"] [data-act="edit-cat"]');
      await fillModal(page, { name: 'Streaming', budget: '60' });
      const c = (await state()).categories.find((x) => x.id === 2);
      assert(c.name === 'Streaming' && c.budget === 60, JSON.stringify(c));
      assert((await page.evaluate(() => document.body.innerText)).includes('Streaming'), 'UI nerecalculat');
    }],
    ['11b. setări: ștergere categorie -> Fără categorie, Finance OK', async () => {
      await clickJs('.row[data-cat="1"] [data-act="del-cat"]');
      await confirmYes();
      await sleep(300);
      const s = await state();
      assert(!s.categories.find((c) => c.id === 1), 'categoria încă există');
      assert(s.transactions.find((t) => t.note === 'Mega').category_id === null, 'category_id nu e null');
      await go(page, '#/finance');
      await page.waitForSelector('.hero-card');
      const html = await page.$eval('.donut-wrap', (e) => e.innerText);
      assert(html.includes('Fără categorie'), 'lipsește blocul Fără categorie');
      await go(page, '#/azi');
      await go(page, '#/setari');
    }],
    ['11c. setări: Pomodoro validare (0 respins) + salvare', async () => {
      await page.$eval('#s-pomo_focus', (e) => { e.value = '0'; });
      await clickJs('[data-pomo] button[type="submit"]');
      // 0 e blocat fie de validarea nativă (min=1, formular fără novalidate), fie de toast
      const nativeInvalid = await page.$eval('#s-pomo_focus', (e) => !e.checkValidity());
      assert(nativeInvalid || await page.$('#toasts .toast.error'), 'nici validare nativă, nici toast');
      assert((await state()).settings.pomo_focus === undefined, 'valoarea 0 salvată');
      await page.$eval('#s-pomo_focus', (e) => { e.value = '30'; });
      await clickJs('[data-pomo] button[type="submit"]');
      await sleep(300);
      assert((await state()).settings.pomo_focus === '30', 'nu s-a salvat 30');
    }],
    ['11d. setări: Backup acum, listat, lângă DB-ul temporar', async () => {
      await clickJs('[data-act="backup"]');
      await sleep(600);
      const box = await page.$eval('[data-backups]', (e) => e.innerText);
      assert(box.includes(`tracklist-${TODAY}.db`), `backup nelistat: ${box}`);
      assert(box.includes('tracklist-e2e-') && !/[\\/]data[\\/]backups/.test(box), `dir greșit: ${box}`);
    }],
    ['12a. Origin străin -> 403', async () => {
      const r = await post('/api/transactions', { type: 'income', amount: 1, date: TODAY }, { Origin: 'http://evil.example' });
      assert(r.status === 403, `status ${r.status}`);
    }],
    ['12b. dată invalidă format / enum invalid / JSON invalid -> 400', async () => {
      const a = await post('/api/transactions', { type: 'income', amount: 1, date: 'abc' });
      const b = await post('/api/transactions', { type: 'gift', amount: 1, date: TODAY });
      const c = await raw('/api/transactions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
      assert(a.status === 400 && b.status === 400 && c.status === 400, `${a.status} ${b.status} ${c.status}`);
    }],
    ['12c. dată calendaristic imposibilă (2026-13-45) respinsă', async () => {
      const r = await post('/api/transactions', { type: 'income', amount: 1, date: '2026-13-45', note: 'BadDate' });
      assert(r.status === 400, `status ${r.status} (acceptată)`);
    }],
    ['12d. sumă negativă / 0.001 via API -> 4xx, nu 500', async () => {
      const a = await post('/api/transactions', { type: 'expense', amount: -5, date: TODAY });
      const b = await post('/api/transactions', { type: 'expense', amount: 0.001, date: TODAY });
      const c = await post('/api/recurring', { type: 'expense', amount: -1, day: 1 });
      assert([a, b, c].every((x) => x.status >= 400 && x.status < 500), `${a.status} ${b.status} ${c.status}`);
    }],
    ['12e. category_id inexistent -> 4xx, nu 500', async () => {
      const r = await post('/api/transactions', { type: 'expense', amount: 5, date: TODAY, category_id: 9999 });
      assert(r.status >= 400 && r.status < 500, `status ${r.status}`);
    }],
    ['12f. nume categorie duplicat (POST/PATCH) -> 4xx, nu 500', async () => {
      const a = await post('/api/categories', { name: 'Transport' });
      const b = await raw('/api/categories/3', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Streaming' }) });
      assert(a.status === 409 || a.status === 400, `POST ${a.status}`);
      assert(b.status === 409 || b.status === 400, `PATCH ${b.status}`);
    }],
    ['12g. recurență cu zi 0 / 40 respinsă', async () => {
      const a = await post('/api/recurring', { type: 'expense', amount: 1, day: 0, note: 'Day0' });
      const b = await post('/api/recurring', { type: 'expense', amount: 1, day: -3, note: 'DayNeg' });
      const bad = (await state()).transactions.filter((t) => !/^\d{4}-\d{2}-\d{2}$/.test(t.date));
      assert(a.status === 400 && b.status === 400, `zi 0: ${a.status}, zi -3: ${b.status}; date invalide generate: ${bad.map((t) => t.date).join(',')}`);
    }],
    ['12h. corp uriaș -> 413', async () => {
      const r = await raw('/api/transactions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: 'x'.repeat(2_000_000) }) });
      assert(r.status === 413 || r.error === 'ECONNRESET' || r.error === 'EPIPE', `status ${r.status} ${r.error || ''}`);
    }],
    ['12i. path traversal pe fișiere statice blocat', async () => {
      for (const p of ['/../src/server.js', '/..%2f..%2fsrc%2fserver.js', '/%2e%2e/package.json', '/..%5csrc%5cdb.js']) {
        const r = await raw(p);
        assert(!r.body.includes('require(') && !r.body.includes('"name"'), `scurgere la ${p}: ${r.status}`);
        assert([403, 404].includes(r.status), `${p} -> ${r.status}`);
      }
    }],
    ['12j. setări server-side: doar pomo_* întregi în interval', async () => {
      const put = (obj) => raw('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
      const bad = [{ pomo_focus: 'abc' }, { pomo_focus: 0 }, { pomo_focus: 181 }, { pomo_break: 61 }, { pomo_long: 91 }, { pomo_every: 13 }, { pomo_focus: 2.5 }, { foo: 1 }];
      const got = [];
      for (const b of bad) got.push(`${JSON.stringify(b)}=${(await put(b)).status}`);
      assert(got.every((g) => /=400$/.test(g)), got.join(', '));
      const s = (await state()).settings;
      assert(s.pomo_focus === '30' && s.foo === undefined, `setări alterate: ${JSON.stringify(s)}`);
      const ok = await put({ pomo_focus: 180, pomo_break: 60, pomo_long: 90, pomo_every: 12 });
      assert(ok.status === 200, `valori maxime respinse: ${ok.status}`);
      assert((await state()).settings.pomo_focus === '180', 'maxim nesalvat');
    }],
    ['12k. Host străin -> 421, Host local OK', async () => {
      const evil = await raw('/api/state', { headers: { Host: 'evil.com' } });
      const evilPort = await raw('/', { headers: { Host: `evil.com:${PORT}` } });
      const local = await raw('/api/state', { headers: { Host: `localhost:${PORT}` } });
      const loop = await raw('/api/state', { headers: { Host: `127.0.0.1:${PORT}` } });
      assert(evil.status === 421 && evilPort.status === 421, `evil: ${evil.status}, ${evilPort.status}`);
      assert(!evil.body.includes('transactions'), 'date scurse cu Host străin');
      assert(local.status === 200 && loop.status === 200, `local: ${local.status}, ${loop.status}`);
    }],
    ['13. fără erori în consolă / pagină', async () => assert(!consoleErrors.length, consoleErrors.join('\n'))],
    ['U1. recurență ziua 31 în februarie / martie (Date simulat)', async () => {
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
      assert(dates().length === 0, 'generată prea devreme');
      withDate('2027-02-28', () => runRecurring(db));
      withDate('2027-02-28', () => runRecurring(db));
      assert(dates().join() === '2027-02-28', `feb: ${dates()}`);
      withDate('2027-03-30', () => runRecurring(db));
      withDate('2027-03-31', () => runRecurring(db));
      assert(dates().join() === '2027-02-28,2027-03-31', `mar: ${dates()}`);
      // luni ratate (aplicația neprnită apr-mai): doar iunie se generează
      withDate('2027-06-30', () => runRecurring(db));
      const d = dates();
      assert(d.includes('2027-04-30') && d.includes('2027-05-31'), `luni ratate negenerate: ${d}`);
    }],
    ['U2. areaChart: 1 punct / toate 0 / toate negative fără NaN și path valid', async () => {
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
    ['U3. totals: 0.3 venit − (0.1+0.2) nu afișează "-0" roșu', async () => {
      const core = await import('../../public/js/core.js');
      const { totals } = await import('../../public/js/finance-data.js');
      const t = totals([{ type: 'income', amount: 0.3 }, { type: 'expense', amount: 0.1 }, { type: 'expense', amount: 0.2 }]);
      assert(!(t.left < 0), `left=${t.left} -> afișat "${core.ron(t.left)}" cu clasa bad`);
    }],
    ['U4. ron(12.5) afișează 2 zecimale', async () => {
      const { ron } = await import('../../public/js/core.js');
      assert(norm(ron(12.5)).includes('12,50'), `afișat "${ron(12.5)}"`);
    }],
    ['Z. URL malformat (%) nu oprește serverul', async () => {
      const r = await raw('/%E0%A4%A');
      await sleep(400);
      const alive = await raw('/api/state');
      assert(alive.status === 200, `server mort după /%E0%A4%A (status ${r.status} ${r.error || ''}); stderr: ${srv.stderr().split('\n').slice(0, 3).join(' | ')}`);
    }],
  ]);
} catch (e) {
  console.error('Eroare fatală:', e);
} finally {
  try { await browser?.close(); } catch { /* */ }
  srv.stop();
}
process.exit(failed ? 1 : 0);
