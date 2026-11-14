// Utilitare pentru testele E2E: server izolat (DB temporara, port propriu) + Chrome headless.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

// Porneste serverul pe un port dat, cu o baza de date noua si goala
export async function startServer(port) {
  // Portul trebuie sa fie liber: altfel testul ar vorbi cu serverul (si datele) altcuiva
  const busy = await fetch(`http://localhost:${port}/api/state`).then(() => true, () => false);
  if (busy) throw new Error(`Portul ${port} e deja ocupat de alt server. Oprește-l și rulează din nou.`);
  const dir = mkdtempSync(path.join(tmpdir(), 'tracklist-e2e-'));
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), TRACKLIST_DB: path.join(dir, 'test.db') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let errors = '';
  let exited = false;
  proc.stderr.on('data', (d) => { errors += d; });
  proc.on('exit', () => { exited = true; });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${base}/api/state`)).ok) break; } catch { /* inca porneste */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  if (exited) throw new Error(`Serverul de test s-a oprit la pornire: ${errors}`);
  return {
    base,
    stderr: () => errors,
    api: async (method, url, body) => {
      const r = await fetch(base + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, json: await r.json().catch(() => null) };
    },
    stop: () => { proc.kill(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* fisier blocat */ } },
  };
}

// Deschide Chrome headless; colecteaza erorile din consola paginii
export async function openBrowser(base) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run', '--window-size=1440,1000'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  await page.goto(`${base}/#/azi`, { waitUntil: 'networkidle0' });
  return { browser, page, consoleErrors };
}

export async function go(page, hash) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await new Promise((r) => setTimeout(r, 150));
}

// Completeaza si trimite modalul deschis. values: { name: value }
export async function fillModal(page, values) {
  await page.waitForSelector('dialog#modal[open]');
  for (const [name, value] of Object.entries(values)) {
    const sel = `dialog#modal [name="${name}"]`;
    const tag = await page.$eval(sel, (el) => el.tagName);
    if (tag === 'SELECT') await page.select(sel, String(value));
    else {
      await page.$eval(sel, (el) => { el.value = ''; });
      await page.type(sel, String(value));
    }
  }
  await page.click('dialog#modal button[type="submit"]');
  await new Promise((r) => setTimeout(r, 250));
}

export const modalOpen = (page) => page.$eval('dialog#modal', (d) => d.open);
export const modalError = (page) => page.$eval('dialog#modal .form-error', (d) => d.textContent);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Mini runner: ruleaza pasi, nu se opreste la prima eroare, raporteaza la final
export async function run(name, steps) {
  const results = [];
  for (const [label, fn] of steps) {
    try { await fn(); results.push({ label, ok: true }); } catch (e) { results.push({ label, ok: false, error: e.message }); }
  }
  console.log(`\n== ${name} ==`);
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.label}${r.ok ? '' : `\n      ${r.error}`}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} pași OK`);
  return failed;
}

export function assert(cond, msg) { if (!cond) throw new Error(msg); }
