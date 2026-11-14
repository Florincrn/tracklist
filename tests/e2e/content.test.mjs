// E2E: Content planner (board, editor, calendar), Obiceiuri, Raport, cardurile de pe Azi.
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
// Focus + cursor la final (focus() pe un input nou pune cursorul la început)
const typeEnd = async (sel, txt) => { await page.focus(sel); await page.$eval(sel, (e) => { e.selectionStart = e.selectionEnd = e.value.length; }); await page.keyboard.type(txt); };
const patches = [];
const badResp = [];
page.on('response', (r) => { if (r.status() >= 400) badResp.push(`${r.request().method()} ${new URL(r.url()).pathname} ${r.status()}`); });
page.on('request', (r) => { if (r.method() === 'PATCH') patches.push({ url: r.url(), body: r.postData(), t: Date.now() }); });

// Drag & drop sintetic (HTML5 DnD nu merge cu mouse-ul puppeteer in headless)
async function dnd(srcSel, dstSel) {
  await page.evaluate((s, d) => {
    const src = document.querySelector(s); const dst = document.querySelector(d);
    if (!src || !dst) throw new Error(`dnd: lipsă ${src ? d : s}`);
    const dt = new DataTransfer();
    const ev = (type, el) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    ev('dragstart', src); ev('dragover', dst); ev('drop', dst); ev('dragend', src);
  }, srcSel, dstSel);
  await sleep(300);
}

let vId; let v2; let habitId;
const steps = [];
const step = (l, f) => steps.push([l, f]);

// ---------- Video nou ----------
step('Video nou: titlu gol -> eroare în modal, nimic creat', async () => {
  await go(page, '#/content');
  await page.click('[data-act="new-video"]');
  await fillModal(page, { title: '   ' });
  assert(await modalOpen(page), 'modalul s-a închis');
  assert((await modalError(page)).includes('titlu'), 'fără mesaj de eroare');
  assert((await state()).videos.length === 0, 'video creat cu titlu gol');
  await page.click('dialog#modal [data-close]');
});
step('Video nou: creează și navighează la editor', async () => {
  await page.click('[data-act="new-video"]');
  await fillModal(page, { title: 'Primul video', platform: 'tiktok' });
  await sleep(200);
  const s = await state();
  assert(s.videos.length === 1, 'nu s-a creat');
  vId = s.videos[0].id;
  assert(s.videos[0].platform === 'tiktok' && s.videos[0].date === null && s.videos[0].status === 'idea', JSON.stringify(s.videos[0]));
  assert(await page.evaluate(() => location.hash) === `#/content/${vId}`, 'nu a navigat la editor');
  assert(await page.$('[data-editor]'), 'editorul lipsește');
});

// ---------- Editor ----------
step('Editor: tastare în toate câmpurile + autosave după ~1.2s', async () => {
  await page.click('#e-title', { clickCount: 3 }); await page.type('#e-title', 'Titlu editat');
  await page.type('#e-hook', 'Hook bun');
  await page.type('#e-script', 'unu doi trei patru cinci');
  await page.type('#e-cap', 'caption #tag');
  await page.type('#e-notes', 'note http://x.ro');
  await page.select('#e-status', 'script');
  await page.select('#e-plat', 'reels');
  await setVal('#e-date', dayOff(3));
  await page.type('#e-dur', '45');
  await page.click('input[name="ck_film"]'); await page.click('input[name="ck_thumb"]');
  const words = await text('[data-words]');
  assert(words.startsWith('5 cuvinte'), `contor: ${words}`);
  assert((await text('[data-dirty]')) === 'Se salvează...', 'indicator dirty lipsă');
  assert((await vid(vId)).title === 'Primul video', 'a salvat înainte de debounce');
  await sleep(1700);
  const v = await vid(vId);
  const exp = { title: 'Titlu editat', hook: 'Hook bun', script: 'unu doi trei patru cinci', caption: 'caption #tag', notes: 'note http://x.ro', status: 'script', platform: 'reels', date: dayOff(3), duration: 45, ck_film: 1, ck_edit: 0, ck_thumb: 1, ck_caption: 0 };
  for (const [k, val] of Object.entries(exp)) assert(v[k] === val, `${k}: ${v[k]} != ${val}`);
  assert((await text('[data-dirty]')) === 'Salvat', 'indicator nu arată Salvat');
});
step('Editor: Ctrl+S salvează imediat cu toast', async () => {
  await clearToasts();
  await typeEnd('#e-hook', ' X');
  await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control');
  await sleep(300);
  assert((await vid(vId)).hook === 'Hook bun X', 'Ctrl+S nu a salvat');
  assert((await toasts()).some((t) => t.endsWith('|Salvat')), 'fără toast Salvat');
});
step('Editor: butonul Salvează', async () => {
  await typeEnd('#e-hook', 'Y');
  await page.click('[data-act="save-video"]');
  await sleep(300);
  assert((await vid(vId)).hook === 'Hook bun XY', 'butonul nu a salvat');
});
step('Editor: rerender în timp ce e dirty nu întrerupe tastarea', async () => {
  await page.click('#e-script'); await page.keyboard.press('End');
  await page.keyboard.type(' sase');
  await rerender();
  await page.keyboard.type(' sapte');
  const v = await page.$eval('#e-script', (e) => e.value);
  assert(v.endsWith('cinci sase sapte'), `text: ${v}`);
  await sleep(1600);
  assert((await vid(vId)).script.endsWith('sase sapte'), 'nu s-a salvat');
});
step('Editor: rerender DUPĂ autosave (dirty=false) păstrează focusul/cursorul', async () => {
  await page.click('#e-script'); await page.keyboard.press('End');
  await page.keyboard.type(' opt');
  await sleep(1600); // autosave gata -> dirty=false, focus încă în textarea
  await rerender(); // ex. pomodoro terminat / timer oprit / schimbare de zi
  const focused = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
  await page.keyboard.type(' noua');
  const v = await page.$eval('#e-script', (e) => e.value);
  assert(focused === 'e-script' && v.endsWith('opt noua'), `focus după rerender: ${focused}; text: "${v.slice(-15)}" (tastarea s-a pierdut)`);
});
step('Editor: tastare în timpul unui PATCH în zbor nu se pierde la rerender', async () => {
  await go(page, '#/azi'); await go(page, `#/content/${vId}`);
  await page.setRequestInterception(true);
  const h = (r) => { if (r.method() === 'PATCH') setTimeout(() => r.continue(), 700); else r.continue(); };
  page.on('request', h);
  try {
    await page.click('#e-notes'); await page.keyboard.press('End');
    await page.keyboard.type(' A');
    await sleep(1350); // PATCH pornit, ținut 700ms
    await page.keyboard.type(' B'); // tastare în timpul salvării
    await sleep(800); // salvarea se termină -> dirty=false, deși " B" nesalvat
    await rerender();
    const dom = await page.$eval('#e-notes', (e) => e.value);
    assert(dom.endsWith(' A B'), `DOM după rerender: "${dom}" (se pierde " B" din editor)`);
  } finally {
    page.off('request', h); await page.setRequestInterception(false); await sleep(1500);
  }
});
step('Editor: titlu gol -> toast eroare, nu se salvează', async () => {
  await go(page, '#/azi'); await go(page, `#/content/${vId}`);
  await clearToasts();
  await page.$eval('#e-title', (e) => { e.value = ''; });
  await page.type('#e-title', ' ');
  await page.click('[data-act="save-video"]');
  await sleep(300);
  assert((await toasts()).some((t) => t.includes('error') && t.includes('Titlul nu poate fi gol')), 'fără toast eroare');
  assert((await vid(vId)).title === 'Titlu editat', 'titlul gol s-a salvat');
  await page.click('#e-title', { clickCount: 3 }); await page.type('#e-title', 'Titlu editat');
  await page.click('[data-act="save-video"]'); await sleep(300);
});
step('Editor: "Înapoi la Content" imediat după tastare salvează (fără să aștepte debounce)', async () => {
  await typeEnd('#e-hook', 'Z');
  const n0 = patches.length;
  await page.click('a[href="#/content"]');
  await sleep(300);
  const immediate = patches.length - n0;
  await sleep(1500);
  const v = await vid(vId);
  assert(v.hook === 'Hook bun XYZ', `modificarea s-a pierdut: ${v.hook}`);
  assert(immediate >= 1, 'salvarea la ieșire NU s-a făcut la hashchange (doar timerul de 1.2s a salvat-o; dacă închizi tabul imediat se pierde)');
});
step('Editor: ieșire spre altă pagină după rerender-uri -> un singur PATCH, fără date vechi', async () => {
  await go(page, `#/content/${vId}`);
  await sleep(200);
  await rerender(); await rerender(); // editorul e re-legat de 3 ori -> 3 listeneri hashchange
  await typeEnd('#e-hook', 'W');
  const n0 = patches.length;
  await go(page, '#/obiceiuri');
  await sleep(1600);
  const sent = patches.slice(n0).filter((p) => p.url.endsWith(`/api/videos/${vId}`));
  const stale = sent.filter((p) => JSON.parse(p.body).hook !== 'Hook bun XYZW');
  assert((await vid(vId)).hook === 'Hook bun XYZW', 'valoarea finală greșită');
  assert(sent.length === 1 && !stale.length, `${sent.length} PATCH-uri trimise, ${stale.length} cu date VECHI (hook=${stale.map((p) => JSON.parse(p.body).hook).join(',')})`);
});
step('Editor: șterge cu confirmare imediat după tastare -> board, fără erori', async () => {
  await go(page, `#/content/${vId}`);
  await clearToasts();
  await typeEnd('#e-hook', 'Q');
  await page.click('[data-act="del-video"]');
  await page.waitForSelector('dialog#modal[open]');
  await page.click('dialog#modal button[type="submit"]');
  await sleep(1700);
  assert(await page.evaluate(() => location.hash) === '#/content', 'nu s-a întors la board');
  assert(!(await state()).videos.length, 'nu s-a șters');
  const t = await toasts();
  assert(!t.some((x) => x.includes('error')), `toast eroare după ștergere: ${t.join(' / ')} (autosave-ul în așteptare face PATCH pe video șters)`);
});
step('Editor: /#/content/99999 -> "nu există"', async () => {
  await go(page, '#/content/99999');
  assert((await text('#page')).includes('nu există'), 'mesaj lipsă');
});

// ---------- Board ----------
const mk = (b) => srv.api('POST', '/api/videos', b).then((r) => r.json);
step('Board: 5 coloane cu numărători corecte', async () => {
  for (const [st, n] of [['idea', 2], ['script', 1], ['filmed', 0], ['edited', 1], ['posted', 1]]) {
    for (let i = 0; i < n; i++) await mk({ title: `${st}-${i}`, status: st });
  }
  await go(page, '#/azi'); await go(page, '#/content'); await page.reload({ waitUntil: 'networkidle0' });
  const cols = await page.$$eval('.board-col', (cs) => cs.map((c) => [c.dataset.dropStatus, c.querySelector('.board-head .num').textContent, c.querySelectorAll('.vcard').length]));
  assert(cols.length === 5, `coloane: ${cols.length}`);
  const exp = { idea: 2, script: 1, filmed: 0, edited: 1, posted: 1 };
  for (const [k, n, cards] of cols) assert(Number(n) === exp[k] && cards === exp[k], `${k}: ${n}/${cards}`);
  assert((await text('.page-head .sub')).startsWith('5 videoclipuri · 1 postate'), await text('.page-head .sub'));
});
step('Board: drag & drop schimbă statusul', async () => {
  const id = (await state()).videos.find((v) => v.title === 'idea-0').id;
  await dnd(`.vcard[data-video="${id}"]`, '.board-col[data-drop-status="filmed"]');
  assert((await vid(id)).status === 'filmed', 'status neschimbat');
  assert(await page.$(`.board-col[data-drop-status="filmed"] .vcard[data-video="${id}"]`), 'cardul nu e în coloana nouă');
  // drop pe un card din altă coloană (target = copil)
  await dnd(`.vcard[data-video="${id}"]`, '.board-col[data-drop-status="posted"] .vcard-title');
  assert((await vid(id)).status === 'posted', 'drop pe card copil nu merge');
});

// ---------- Calendar ----------
step('Calendar: luna curentă, navigare prev/next/Azi', async () => {
  await page.click('[data-tab="calendar"]');
  await sleep(150);
  const name = (d) => new Intl.DateTimeFormat('ro-RO', { month: 'long', year: 'numeric' }).format(d);
  const now = new Date();
  assert((await text('.cal-layout h2')) === name(now), await text('.cal-layout h2'));
  await page.click('[data-cal="next"]'); await sleep(100);
  assert((await text('.cal-layout h2')) === name(new Date(now.getFullYear(), now.getMonth() + 1, 1)), 'next greșit');
  await page.click('[data-cal="prev"]'); await page.click('[data-cal="prev"]'); await sleep(100);
  assert((await text('.cal-layout h2')) === name(new Date(now.getFullYear(), now.getMonth() - 1, 1)), 'prev greșit');
  await page.click('[data-cal="today"]'); await sleep(100);
  assert((await text('.cal-layout h2')) === name(now), 'Azi greșit');
  assert((await page.$eval('.cal-day.is-today', (e) => e.dataset.day)) === T0, 'ziua de azi marcată greșit');
});
step('Calendar: grilă corectă (luni prima zi) pentru luna curentă și martie 2026 (31 zile, începe duminică)', async () => {
  const check = async () => {
    const cells = await page.$$eval('.cal-day', (cs) => cs.map((c) => [c.dataset.day, c.classList.contains('out')]));
    assert(cells.length % 7 === 0, `celule ${cells.length}`);
    const [y, m] = cells.find(([, o]) => !o)[0].split('-').map(Number);
    const first = new Date(y, m - 1, 1); const dim = new Date(y, m, 0).getDate();
    assert(new Date(cells[0][0] + 'T12:00').getDay() === 1, `prima celulă nu e luni: ${cells[0][0]}`);
    assert(cells.filter(([, o]) => !o).length === dim, 'număr zile în lună');
    assert(cells[(first.getDay() + 6) % 7][0] === ld(first), 'ziua 1 în coloana greșită');
    assert(cells.length <= 42 && cells.length - dim < 7 + 7, 'rânduri în plus');
    return cells;
  };
  await check();
  const now = new Date();
  const back = (now.getFullYear() - 2026) * 12 + now.getMonth() - 2;
  for (let i = 0; i < back; i++) await page.click('[data-cal="prev"]');
  await sleep(150);
  const cells = await check();
  assert(cells.length === 42 && cells[6][0] === '2026-03-01' && cells[0][0] === '2026-02-23', `martie: ${cells.length} ${cells[0][0]} ${cells[6][0]}`);
  await page.click('[data-cal="today"]'); await sleep(100);
});
step('Calendar: video cu dată apare ca chip pe ziua corectă', async () => {
  const v = await mk({ title: 'Programat', date: dayOff(1), status: 'script' });
  v2 = v.id;
  await page.reload({ waitUntil: 'networkidle0' }); // tab-ul calendar rămâne? (stare de modul -> reset)
  if (!(await page.$('.cal'))) { await page.click('[data-tab="calendar"]'); await sleep(150); }
  if (dayOff(1).slice(0, 7) !== T0.slice(0, 7)) { await page.click('[data-cal="next"]'); await sleep(100); }
  assert(await page.$(`.cal-day[data-day="${dayOff(1)}"] .cal-chip[data-video="${v2}"]`), 'chip lipsă');
  await page.click('[data-cal="today"]'); await sleep(100);
});
step('Calendar: click pe zi goală -> modal cu idei neprogramate, programează', async () => {
  const unsched = (await state()).videos.filter((v) => !v.date && v.status !== 'posted');
  assert(unsched.length, 'fără idei neprogramate');
  const n = await page.$eval('[data-drop-unscheduled] .card-head .num', (e) => Number(e.textContent));
  const clientIds = await page.$$eval('[data-drop-unscheduled] .vcard', (cs) => cs.map((c) => c.dataset.video).join());
  const cs = await page.evaluate(async () => (await import('/js/core.js')).S.data.videos.map((v) => `${v.id}:${v.status}:${v.date}`).join(' '));
  assert(n === unsched.length, `contor idei ${n} != ${unsched.length}; client=[${clientIds}] server=[${unsched.map((v) => v.id)}] S.data=${cs} srv=${(await state()).videos.map((v) => `${v.id}:${v.status}:${v.date}`).join(' ')}`);
  await page.click(`.cal-day[data-day="${T0}"] .cal-num`);
  await page.waitForSelector('dialog#modal[open]');
  const opts = await page.$$eval('dialog#modal select[name="video"] option', (os) => os.map((o) => o.value));
  assert(opts.includes('__new') && opts.length === unsched.length + 1, `opțiuni: ${opts}`);
  await page.select('dialog#modal select[name="video"]', String(unsched[0].id));
  await page.click('dialog#modal button[type="submit"]'); await sleep(300);
  assert((await vid(unsched[0].id)).date === T0, 'nu s-a programat');
  assert(await page.$(`.cal-day[data-day="${T0}"] .cal-chip[data-video="${unsched[0].id}"]`), 'chip lipsă după programare');
});
step('Calendar: click zi -> "+ Video nou" deschide modalul cu data precompletată', async () => {
  await page.click(`.cal-day[data-day="${dayOff(2)}"] .cal-num`).catch(() => {});
  if (!(await modalOpen(page))) return; // ziua poate fi în altă lună
  await page.select('dialog#modal select[name="video"]', '__new');
  await page.click('dialog#modal button[type="submit"]'); await sleep(300);
  assert(await modalOpen(page), 'modalul Video nou nu s-a deschis');
  assert((await page.$eval('dialog#modal [name="date"]', (e) => e.value)) === dayOff(2), 'data nu e precompletată');
  await fillModal(page, { title: 'Din calendar' });
  const v = (await state()).videos.find((x) => x.title === 'Din calendar');
  assert(v && v.date === dayOff(2), 'nu s-a creat cu data');
  await go(page, '#/content'); await sleep(150);
});
step('Calendar: drag pe zi programează, drag înapoi pe "Idei neprogramate" deprogramează', async () => {
  if (!(await page.$('.cal'))) { await page.click('[data-tab="calendar"]'); await sleep(150); }
  const idea = (await state()).videos.find((v) => !v.date && v.status !== 'posted');
  await dnd(`[data-drop-unscheduled] .vcard[data-video="${idea.id}"]`, `.cal-day[data-day="${T0}"]`);
  assert((await vid(idea.id)).date === T0, 'drag pe zi nu a programat');
  await dnd(`.cal-chip[data-video="${idea.id}"]`, '[data-drop-unscheduled] h2');
  assert((await vid(idea.id)).date === null, 'drag înapoi nu a deprogramat');
  assert(!(await modalOpen(page)), 'modal deschis accidental');
});

// ---------- XSS ----------
const XSS = `<img src=x onerror="window.__xss=1">"'&`;
step('XSS: titlu cu HTML/ghilimele escapat în board, calendar, editor, Azi', async () => {
  const v = await mk({ title: XSS, hook: XSS, date: T0, status: 'idea' });
  await srv.api('POST', '/api/habits', { name: XSS });
  await page.reload({ waitUntil: 'networkidle0' }); // date create prin API -> reîncarcă starea clientului
  for (const h of ['#/content', `#/content/${v.id}`, '#/azi', '#/obiceiuri', '#/raport']) {
    await go(page, h); await sleep(150);
  }
  await go(page, '#/content'); await sleep(150);
  if (!(await page.$('.cal'))) { await page.click('[data-tab="calendar"]'); await sleep(200); }
  await page.click('[data-cal="today"]'); await sleep(150);
  const dbg = await page.evaluate((d) => location.hash + ' ' + (document.querySelector(`.cal-day[data-day="${d}"]`)?.outerHTML || document.querySelector('#page').innerHTML.slice(0, 300)), T0);
  if (!(await page.$(`.cal-chip[data-video="${v.id}"]`))) throw new Error(dbg);
  const chipTitle = await page.$eval(`.cal-chip[data-video="${v.id}"]`, (e) => e.getAttribute('title'));
  assert(chipTitle.startsWith(XSS), `title attr: ${chipTitle}`);
  await go(page, `#/content/${v.id}`); await sleep(150);
  assert((await page.$eval('#e-title', (e) => e.value)) === XSS, 'valoare input alterată');
  assert(!(await page.evaluate(() => window.__xss)), 'XSS executat');
  await page.$eval('#e-title', (e) => { e.value = ''; }); await page.type('#e-title', 'xss-fixed');
  await page.click('[data-act="save-video"]'); await sleep(300);
  await go(page, '#/content'); await page.click('[data-tab="board"]'); await sleep(100);
});

// ---------- Azi: content ----------
step('Azi: "Content programat azi" arată video de azi, nu și pe cele postate', async () => {
  await mk({ title: 'Postat azi', date: T0, status: 'posted' });
  await page.reload({ waitUntil: 'networkidle0' });
  await go(page, '#/azi'); await sleep(150);
  const card = await page.$$eval('.card', (cs) => cs.find((c) => c.querySelector('h2')?.textContent === 'Content programat azi')?.textContent || '');
  assert(card.includes('xss-fixed'), 'video de azi lipsă');
  assert(!card.includes('Postat azi'), 'video postat apare');
});

// ---------- Obiceiuri ----------
step('Obiceiuri: creare (validare nume gol), redenumire, ștergere cu confirmare', async () => {
  await go(page, '#/obiceiuri');
  await page.click('[data-act="new-habit"]');
  await fillModal(page, { name: ' ' });
  assert(await modalOpen(page) && (await modalError(page)).includes('nume'), 'validare lipsă');
  await page.click('dialog#modal [data-close]');
  await page.click('[data-act="new-habit"]');
  await fillModal(page, { name: 'Sport' });
  habitId = (await state()).habits.find((h) => h.name === 'Sport').id;
  await page.click(`.habit-tail[data-habit="${habitId}"] [data-act="edit-habit"]`);
  assert((await page.$eval('dialog#modal [name="name"]', (e) => e.value)) === 'Sport', 'prefill lipsă');
  await fillModal(page, { name: 'Sport 30 min' });
  assert((await state()).habits.find((h) => h.id === habitId).name === 'Sport 30 min', 'redenumire eșuată');
  const x = (await state()).habits.find((h) => h.name === XSS).id;
  await page.click(`.habit-tail[data-habit="${x}"] [data-act="del-habit"]`);
  await page.waitForSelector('dialog#modal[open]');
  await page.click('dialog#modal [data-close]'); await sleep(200);
  assert((await state()).habits.some((h) => h.id === x), 'Anulează a șters');
  await page.click(`.habit-tail[data-habit="${x}"] [data-act="del-habit"]`);
  await page.waitForSelector('dialog#modal[open]');
  await page.click('dialog#modal button[type="submit"]'); await sleep(300);
  assert(!(await state()).habits.some((h) => h.id === x), 'nu s-a șters');
});
step('Obiceiuri: click pe celule bifează/debifează (habit_logs)', async () => {
  const cell = (d) => `.habit-cell[data-habit="${habitId}"][data-day="${d}"]`;
  await page.click(cell(dayOff(-1))); await sleep(250);
  await page.click(cell(dayOff(-2))); await sleep(250);
  await page.click(cell(dayOff(-4))); await sleep(250);
  let logs = (await state()).habitLogs.filter((l) => l.habit_id === habitId).map((l) => l.day).sort();
  assert(logs.join() === [dayOff(-4), dayOff(-2), dayOff(-1)].join(), `logs: ${logs}`);
  assert(await page.$eval(cell(dayOff(-1)), (e) => e.classList.contains('on')), 'celula nu e on');
  await page.click(cell(dayOff(-4))); await sleep(250);
  logs = (await state()).habitLogs.filter((l) => l.habit_id === habitId);
  assert(logs.length === 2, 'debifarea nu a mers');
  assert((await page.$$('.habit-day')).length === 14, 'grila nu are 14 zile');
});
step('Obiceiuri: serie = 2 când azi nebifat dar ieri+alaltăieri bifate', async () => {
  const chip = await text(`.habit-tail[data-habit="${habitId}"] .chip`);
  assert(chip === '2', `serie: ${chip}`);
});
step('Azi: "Obiceiuri azi" bifare rapidă -> serie 3, debifare -> 2', async () => {
  await go(page, '#/azi'); await sleep(150);
  const row = `.row[data-habit="${habitId}"]`;
  await page.click(`${row} [data-act="habit-today"]`); await sleep(300);
  assert((await state()).habitLogs.some((l) => l.habit_id === habitId && l.day === T0), 'nu s-a bifat azi');
  assert((await text(`${row} .chip`)) === '3' && await page.$eval(`${row} .check`, (e) => e.classList.contains('on')), 'serie/stare greșită');
  await page.click(`${row} [data-act="habit-today"]`); await sleep(300);
  assert((await text(`${row} .chip`)) === '2', 'serie după debifare');
  await page.click(`${row} [data-act="habit-today"]`); await sleep(300); // rămâne bifat pt raport
});

// ---------- Raport ----------
step('Raport: statistici din date seed-uite, navigare săptămâni, fără NaN', async () => {
  const t = (await srv.api('POST', '/api/tasks', { title: 'Task gata' })).json;
  await srv.api('PATCH', `/api/tasks/${t.id}`, { done: true });
  await srv.api('POST', '/api/time_entries', { task_id: t.id, kind: 'focus', seconds: 3600, day: T0 });
  await srv.api('POST', '/api/time_entries', { task_id: null, kind: 'stopwatch', seconds: 1800, day: dayOff(-7) });
  await srv.api('POST', '/api/transactions', { type: 'income', amount: 1000, date: T0 });
  await srv.api('POST', '/api/transactions', { type: 'expense', amount: 250, date: T0, category_id: 1 });
  await go(page, '#/azi'); await page.reload({ waitUntil: 'networkidle0' }); await go(page, '#/raport'); await sleep(150);
  const s = await state();
  const now = new Date(); const back = (now.getDay() + 6) % 7;
  const week = Array.from({ length: 7 }, (_, i) => dayOff(i - back));
  const elapsed = week.filter((d) => d <= T0); // % doar pe zilele trecute din săptămână
  const habitDone = s.habitLogs.filter((l) => elapsed.includes(l.day)).length;
  const posted = s.videos.filter((v) => v.status === 'posted' && week.includes(v.date)).length;
  const planned = s.videos.filter((v) => week.includes(v.date)).length;
  const statTxt = () => page.$$eval('.card.stat', (cs) => cs.map((c) => [...c.children].map((x) => x.textContent.trim()).join(' ').replace(/\s+/g, ' ')));
  const vals = await statTxt();
  const time1800 = week.includes(dayOff(-7)) ? 1 : 0;
  assert(vals[0].includes('Taskuri făcute 1'), vals[0]);
  assert(vals[1].includes(time1800 ? '1h 30m' : '1h 00m'), vals[1]);
  assert(vals[2].includes('750') && vals[2].includes('1.000') && vals[2].includes('250'), vals[2]);
  assert(vals[3].includes(`${Math.round(habitDone / (s.habits.length * elapsed.length) * 100)}%`), `${vals[3]} (exp ${habitDone}/${s.habits.length * elapsed.length})`);
  assert(vals[3].includes(`${posted} video postate din ${planned} programate`), vals[3]);
  assert(await page.$eval('[data-week="1"]', (b) => b.disabled) && await page.$eval('[data-week="0"]', (b) => b.disabled), 'butoane săpt. curente');
  assert(!(await page.$eval('#page', (e) => e.textContent)).includes('NaN'), 'NaN în raport');
  const sub0 = await text('.page-head .sub');
  await page.click('[data-week="-1"]'); await sleep(150);
  const prev = await statTxt();
  assert((await text('.page-head .sub')) !== sub0, 'interval neschimbat');
  assert(prev[0].includes('Taskuri făcute 0') && prev[1].includes(time1800 ? '0m' : '30m'), prev.join(' | '));
  assert(!(await page.$eval('[data-week="1"]', (b) => b.disabled)), 'next dezactivat în trecut');
  assert(!(await page.$eval('#page', (e) => e.textContent)).includes('NaN'), 'NaN săpt. trecută');
  await page.click('[data-week="1"]'); await sleep(150);
  assert((await text('.page-head .sub')) === sub0, 'next nu revine');
  await page.click('[data-week="-1"]'); await page.click('[data-week="-1"]'); await page.click('[data-week="0"]'); await sleep(150);
  assert((await text('.page-head .sub')) === sub0, '"Săptămâna asta" nu revine');
});
step('Fără NaN/undefined pe paginile din aria testată', async () => {
  for (const h of ['#/azi', '#/content', '#/obiceiuri', '#/raport']) {
    await go(page, h); await sleep(120);
    const t = await page.$eval('#page', (e) => e.textContent);
    assert(!/NaN|undefined/.test(t), `${h} conține NaN/undefined`);
  }
});
step('Fără erori în consolă / pagină', async () => {
  assert(!consoleErrors.length, `${consoleErrors.join('\n')}\n      răspunsuri HTTP >=400: ${badResp.join(', ')}`);
});

let failed = 1;
try {
  failed = await run('content / obiceiuri / raport', steps);
  if (srv.stderr()) console.log('server stderr:', srv.stderr());
} finally {
  await browser.close(); srv.stop();
}
process.exit(failed ? 1 : 0);
