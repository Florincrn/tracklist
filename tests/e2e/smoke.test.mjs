import { startServer, openBrowser, run, assert } from './helpers.mjs';
const srv = await startServer(4501);
const { browser, page, consoleErrors } = await openBrowser(srv.base);
const failed = await run('smoke', [
  ['Today page loads cleanly', async () => { await page.waitForSelector('.page-head h1'); assert((await page.$eval('h1', (e) => e.textContent)) === 'Today', 'wrong page title'); }],
  ['zero console errors', async () => assert(!consoleErrors.length, consoleErrors.join('\n'))],
]);
await browser.close(); srv.stop(); process.exit(failed ? 1 : 0);
