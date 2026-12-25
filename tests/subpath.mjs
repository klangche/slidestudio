// GitHub Pages serves the app under /slidestudio/, not at the root. Serves the
// repo that way, then checks that everything loads, online and offline.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const root = new URL('../', import.meta.url);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    try {
        if (!path.startsWith('/slidestudio/')) throw new Error('outside the app');
        const file = path.slice('/slidestudio/'.length) || 'index.html';
        const body = await readFile(new URL(file, root));
        const type = types[extname(file)] || (file.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream');
        res.writeHead(200, { 'content-type': type }).end(body);
    } catch {
        res.writeHead(404).end();
    }
});
await new Promise(resolve => server.listen(0, resolve));
const origin = `http://localhost:${server.address().port}`;
const errors = [];

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
page.on('pageerror', err => errors.push('page error: ' + err.message));
context.on('response', r => {
    if (r.url().startsWith(origin) && r.status() >= 400) errors.push(r.status() + ' ' + r.url());
});

await page.goto(origin + '/slidestudio/');
await page.waitForTimeout(1500);
const ready = await page.evaluate(() =>
    Promise.race([
        navigator.serviceWorker.ready.then(r => r.active.scriptURL),
        new Promise(resolve => setTimeout(() => resolve('no service worker'), 8000))
    ])
);
if (!ready.endsWith('/slidestudio/sw.js')) errors.push(ready);

const cdp = await context.newCDPSession(page);
const { url, data } = await cdp.send('Page.getAppManifest');
const start = new URL(JSON.parse(data).start_url, url).pathname;
if (start !== '/slidestudio/') errors.push('installed app would open ' + start);

await cdp.send('Network.clearBrowserCache');
server.close();
server.closeAllConnections();
await page.reload();
await page.waitForTimeout(2000);
if (!(await page.locator('#ss-canvasContainer').isVisible())) errors.push('the app did not start offline');

await browser.close();
if (errors.length) {
    console.error('Sub-path test failed:\n' + errors.join('\n'));
    process.exit(1);
}
console.log('Sub-path test passed');
