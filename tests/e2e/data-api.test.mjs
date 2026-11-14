// Export / import / stergere pe module, prin API.
import { startServer, run, assert } from './helpers.mjs';

const srv = await startServer(4541);
let exp;
let failed = 1;
try {
  failed = await run('data API', [
    ['seed', async () => {
      await srv.api('POST', '/api/tasks', { title: 'T1', due: '2026-11-14' });
      await srv.api('POST', '/api/transactions', { type: 'expense', amount: 10, date: '2026-11-14', category_id: 1 });
      await srv.api('POST', '/api/habits', { name: 'H' });
      const h = (await srv.api('GET', '/api/state')).json.habits[0];
      await srv.api('POST', '/api/habit_logs/toggle', { habit_id: h.id, day: '2026-11-14' });
      await srv.api('POST', '/api/videos', { title: 'V' });
    }],
    ['export conține tot', async () => {
      exp = (await srv.api('GET', '/api/export')).json;
      assert(exp.data.tasks.length === 1 && exp.data.habit_logs.length === 1 && exp.data.videos.length === 1, 'export incomplet');
    }],
    ['golire Tasks păstrează restul + backup', async () => {
      const r = await srv.api('POST', '/api/wipe', { module: 'tasks' });
      assert(r.status === 200 && r.json.backup, JSON.stringify(r.json));
      const s = (await srv.api('GET', '/api/state')).json;
      assert(!s.tasks.length && s.transactions.length === 1 && s.videos.length === 1, 'golire greșită');
    }],
    ['modul invalid -> 400', async () => assert((await srv.api('POST', '/api/wipe', { module: 'x' })).status === 400, 'nu 400')],
    ['import restaurează tot', async () => {
      const r = await srv.api('POST', '/api/import', exp);
      assert(r.status === 200, JSON.stringify(r.json));
      const s = (await srv.api('GET', '/api/state')).json;
      assert(s.tasks.length === 1 && s.habitLogs.length === 1 && s.categories.length === 4, 'import incomplet');
    }],
    ['import invalid -> 400, datele rămân', async () => {
      assert((await srv.api('POST', '/api/import', { app: 'x' })).status === 400, 'fișier străin acceptat');
      const bad = structuredClone(exp);
      bad.data.transactions[0].category_id = 999;
      assert((await srv.api('POST', '/api/import', bad)).status === 400, 'referință lipsă acceptată');
      assert((await srv.api('GET', '/api/state')).json.tasks.length === 1, 'date pierdute după import eșuat');
    }],
    ['resetare totală -> doar categoriile implicite', async () => {
      await srv.api('POST', '/api/wipe', { module: 'all' });
      const s = (await srv.api('GET', '/api/state')).json;
      assert(!s.tasks.length && !s.transactions.length && !s.habits.length && !s.videos.length && s.categories.length === 4, 'reset greșit');
    }],
    ['backup-uri de siguranță listate', async () => {
      const b = (await srv.api('GET', '/api/backups')).json.files;
      assert(b.some((f) => f.name.includes('inainte')), JSON.stringify(b));
    }],
  ]);
} finally {
  srv.stop();
}
process.exit(failed ? 1 : 0);
