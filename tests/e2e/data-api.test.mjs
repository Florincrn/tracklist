// Export / import / per-module wipe API integration tests.
import { startServer, run, assert } from './helpers.mjs';

const srv = await startServer(4541);
let exp;
let failed = 1;
try {
  failed = await run('data API', [
    ['seed sample data', async () => {
      await srv.api('POST', '/api/tasks', { title: 'T1', due: '2026-11-14' });
      await srv.api('POST', '/api/transactions', { type: 'expense', amount: 10, date: '2026-11-14', category_id: 1 });
      await srv.api('POST', '/api/habits', { name: 'H' });
      const h = (await srv.api('GET', '/api/state')).json.habits[0];
      await srv.api('POST', '/api/habit_logs/toggle', { habit_id: h.id, day: '2026-11-14' });
      await srv.api('POST', '/api/videos', { title: 'V' });
    }],
    ['export includes all tables', async () => {
      exp = (await srv.api('GET', '/api/export')).json;
      assert(exp.data.tasks.length === 1 && exp.data.habit_logs.length === 1 && exp.data.videos.length === 1, 'incomplete export');
    }],
    ['wiping Tasks preserves other modules and creates safety backup', async () => {
      const r = await srv.api('POST', '/api/wipe', { module: 'tasks' });
      assert(r.status === 200 && r.json.backup, JSON.stringify(r.json));
      const s = (await srv.api('GET', '/api/state')).json;
      assert(!s.tasks.length && s.transactions.length === 1 && s.videos.length === 1, 'wrong wipe scope');
    }],
    ['invalid wipe module returns 400', async () => assert((await srv.api('POST', '/api/wipe', { module: 'x' })).status === 400, 'expected 400')],
    ['import restores full snapshot atomically', async () => {
      const r = await srv.api('POST', '/api/import', exp);
      assert(r.status === 200, JSON.stringify(r.json));
      const s = (await srv.api('GET', '/api/state')).json;
      assert(s.tasks.length === 1 && s.habitLogs.length === 1 && s.categories.length === 4, 'incomplete restore');
    }],
    ['invalid import returns 400 and rolls back cleanly', async () => {
      assert((await srv.api('POST', '/api/import', { app: 'x' })).status === 400, 'foreign payload accepted');
      const bad = structuredClone(exp);
      bad.data.transactions[0].category_id = 999;
      assert((await srv.api('POST', '/api/import', bad)).status === 400, 'broken reference accepted');
      assert((await srv.api('GET', '/api/state')).json.tasks.length === 1, 'data lost after failed import');
    }],
    ['full factory reset leaves only default categories', async () => {
      await srv.api('POST', '/api/wipe', { module: 'all' });
      const s = (await srv.api('GET', '/api/state')).json;
      assert(!s.tasks.length && !s.transactions.length && !s.habits.length && !s.videos.length && s.categories.length === 4, 'reset incomplete');
    }],
    ['safety backups are listed', async () => {
      const b = (await srv.api('GET', '/api/backups')).json.files;
      assert(b.some((f) => f.name.includes('before-')), JSON.stringify(b));
    }],
  ]);
} finally {
  srv.stop();
}
process.exit(failed ? 1 : 0);
