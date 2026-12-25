// Starts the desktop app with the network cut off and checks that it works:
// all modules load, bundled fonts load and a ZIP export runs.
// Run from the repository root after `npm ci` in both folders:
// node desktop/prepare.mjs && node desktop/test.mjs [path to packaged executable]
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright';

const here = fileURLToPath(new URL('.', import.meta.url));
const packaged = process.argv[2];
const userData = await mkdtemp(join(tmpdir(), 'slidestudio-'));
// A dead proxy makes every web request fail, like being offline.
const args = [`--user-data-dir=${userData}`, '--proxy-server=127.0.0.1:9', '--no-sandbox'];
const app = await _electron.launch({
    executablePath: packaged || createRequire(import.meta.url)('electron'),
    args: packaged ? args : [here, ...args]
});
try {
    const page = await app.firstWindow();
    const errors = [];
    const logs = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => logs.push(message.text()));
    await page.reload();
    await page.waitForSelector('#ss-designer-canvas');
    await page.waitForTimeout(1000);
    assert.ok(logs.includes('[selfcheck] All module bridges present.'), `selfcheck did not pass:\n${logs.join('\n')}`);
    assert.equal(page.url(), 'app://slidestudio/index.html');

    const loaded = await page.evaluate(() => document.fonts.load('40px "Frijole"').then(fonts => fonts.length));
    assert.ok(loaded > 0, 'bundled font did not load');

    // Catch the download instead of opening the save dialog.
    await app.evaluate(({ session }) => {
        session.defaultSession.once('will-download', (event, item) => {
            globalThis.downloaded = item.getFilename();
            event.preventDefault();
        });
    });
    await page.evaluate(() => window.Designer.exportCanvasZip('test.zip'));
    await page.waitForTimeout(500);
    assert.equal(await app.evaluate(() => globalThis.downloaded), 'test.zip');

    assert.deepEqual(errors, []);
    if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });
    console.log('Desktop app test passed.');
} finally {
    await app.close();
    await rm(userData, { recursive: true, force: true });
}
