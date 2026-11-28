// E2E helpers: isolated local server (temp SQLite DB + dedicated port) and headless Chrome.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
  ];
  return candidates.find((p) => existsSync(p)) || candidates[0];
}

export const CHROME = findChrome();

// Starts Tracklist on a dedicated port with a fresh, empty temp SQLite database
export async function startServer(port) {
  const busy = await fetch(`http://localhost:${port}/api/state`).then(() => true, () => false);
  if (busy) throw new Error(`Port ${port} is already in use by another server. Stop it and retry.`);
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
    try { if ((await fetch(`${base}/api/state`)).ok) break; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  if (exited) throw new Error(`Test server exited on startup: ${errors}`);
  return {
    base,
    stderr: () => errors,
    api: async (method, url, body) => {
      const r = await fetch(base + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, json: await r.json().catch(() => null) };
    },
    stop: () => { proc.kill(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* locked file */ } },
  };
}

// Opens headless Chrome and collects console/page errors
export async function openBrowser(base) {
  const args = ['--no-first-run', '--window-size=1440,1000'];
  if (process.env.CI) args.push('--no-sandbox', '--disable-setuid-sandbox');
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  await page.goto(`${base}/#/today`, { waitUntil: 'networkidle0' });
  return { browser, page, consoleErrors };
}

export async function go(page, hash) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await new Promise((r) => setTimeout(r, 150));
}

// Fills and submits the currently open modal dialog. values: { name: value }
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
  await page.waitForFunction(
    () => {
      const dlg = document.querySelector('dialog#modal');
      return !dlg?.open || Boolean(dlg.querySelector('.form-error')?.textContent?.trim());
    },
    { timeout: 2000 },
  ).catch(() => {});
  await new Promise((r) => setTimeout(r, 80));
}

export const modalOpen = (page) => page.$eval('dialog#modal', (d) => d.open);
export const modalError = (page) => page.$eval('dialog#modal .form-error', (d) => d.textContent);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Lightweight runner: executes all steps and reports pass/fail summary
export async function run(name, steps) {
  const results = [];
  for (const [label, fn] of steps) {
    try { await fn(); results.push({ label, ok: true }); } catch (e) { results.push({ label, ok: false, error: e.message }); }
  }
  console.log(`\n== ${name} ==`);
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.label}${r.ok ? '' : `\n      ${r.error}`}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} steps passed`);
  return failed;
}

export function assert(cond, msg) { if (!cond) throw new Error(msg); }
