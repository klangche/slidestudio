// A reload keeps the project: text, images, background, slides and name. Restore
// Defaults forgets it. Expects the repo served at BASE_URL.
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const icon = fileURLToPath(new URL('../icons/icon-512.png', import.meta.url));
const errors = [];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', err => errors.push('page error: ' + err.message));
page.on('dialog', d => d.accept());

const project = () =>
    page.evaluate(() => ({
        slides: window.canvasState.sections,
        texts: window.layerState.layers.map(l => l.element.textContent.trim()),
        locked: window.layerState.layers.map(l => l.element.dataset.text2Locked === '1'),
        images: window.SSImageTransform.getHistoryState().map(i => [i.position, i.scale]),
        background: document.getElementById('ss-designer-canvas').style.backgroundColor,
        name: document.getElementById('ss-projectName').textContent.trim()
    }));
const reload = async () => {
    await page.reload();
    await page.waitForTimeout(2000);
};

await page.goto(url);
await page.waitForTimeout(1500);
const empty = await project();

await page.click('#ss-addSection');
await page.click('#ss-addTextBtn');
await page.click('#ss-text2EditablePreview');
await page.keyboard.type('Keep me');
await page.click('#ss-text2Apply');
await page.evaluate(() => {
    const box = window.layerState.layers[0].element;
    box.dataset.text2Locked = '1';
    window.saveState();
});
const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#ss-uploadImagesBtn')]);
await chooser.setFiles(icon);
await page.waitForTimeout(500);
await page.fill('#ss-bgColorHex', '#336699');
await page.press('#ss-bgColorHex', 'Enter');
await page.click('#ss-projectName');
await page.keyboard.press('Control+a');
await page.keyboard.type('Summer');
await page.waitForTimeout(1500);
const made = await project();

await reload();
if (JSON.stringify(await project()) !== JSON.stringify(made))
    errors.push(`after reload ${JSON.stringify(await project())}, expected ${JSON.stringify(made)}`);
if (!(await page.isDisabled('#ss-undoBtn'))) errors.push('undo goes back past the restored project');

// A reload right after a change keeps it too.
await page.click('#ss-addSection');
await reload();
if ((await project()).slides !== made.slides + 1) errors.push('a change just before reload was lost');

// A project that cannot be restored is not overwritten.
const stored = write =>
    page.evaluate(
        write =>
            new Promise(resolve => {
                const open = indexedDB.open('slidestudio', 1);
                open.onsuccess = () => {
                    const s = open.result.transaction('autosave', 'readwrite').objectStore('autosave');
                    const request = write ? s.put(write, 'current') : s.get('current');
                    request.onsuccess = () => resolve(write ? null : request.result);
                };
            }),
        write
    );
const good = await stored();
const bad = { ...good, images: [{ bitmap: 'data:image/png;base64,broken' }] };
await stored(bad);
await reload();
await page.click('#ss-addSection');
await page.waitForTimeout(1500);
if (JSON.stringify(await stored()) !== JSON.stringify(bad)) errors.push('a failed restore was overwritten');
await stored(good);
await reload();

await page.locator('.ss-collapsible-header', { hasText: 'Backup Work' }).click();
await page.click('#ss-restoreDefaultsBtn');
await page.waitForTimeout(2500);
if (JSON.stringify(await project()) !== JSON.stringify(empty))
    errors.push('Restore Defaults kept ' + JSON.stringify(await project()));

await browser.close();
if (errors.length) {
    console.error('Autosave test failed:\n' + errors.join('\n'));
    process.exit(1);
}
console.log('Autosave test passed: ' + url);
