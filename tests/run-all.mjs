// Runs all E2E test suites sequentially (each uses its own temp SQLite DB and port).
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'e2e');
const files = readdirSync(dir).filter((f) => f.endsWith('.test.mjs')).sort();
const summary = [];
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: 'inherit', timeout: 600000 });
  summary.push([f, r.status === 0]);
}
console.log('\n==== SUMMARY ====');
for (const [f, ok] of summary) console.log(`${ok ? 'PASS' : 'FAIL'}  ${f}`);
process.exit(summary.every(([, ok]) => ok) ? 0 : 1);
