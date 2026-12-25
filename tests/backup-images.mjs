// Issues #57 and #61: a backup carries the uploaded images, loading it brings
// them back as they were, and loading is one undo step. Templates stay without
// images. Expects the repo served at BASE_URL.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const icon = fileURLToPath(new URL('../icons/icon-512.png', import.meta.url));
const errors = [];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
page.on('pageerror', err => errors.push('page error: ' + err.message));

const images = () =>
    page.evaluate(() =>
        JSON.stringify(window.SSImageTransform.getHistoryState(), (k, v) => (k === 'bitmap' ? undefined : v))
    );
// The image canvas without selection outlines, which is what export draws.
const snapshot = () =>
    page.evaluate(() => {
        const restore = window.SSImageTransform.prepareSnapshot();
        const png = document.getElementById('ss-image-canvas').toDataURL();
        restore();
        return png;
    });
// Number of colour values that differ visibly between two snapshots.
const differing = (a, b) =>
    page.evaluate(
        async urls => {
            const [x, y] = await Promise.all(
                urls.map(async u => {
                    const bitmap = await createImageBitmap(await (await fetch(u)).blob());
                    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
                    ctx.drawImage(bitmap, 0, 0);
                    return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
                })
            );
            return x.reduce((n, v, i) => n + (Math.abs(v - y[i]) > 8), x.length === y.length ? 0 : Infinity);
        },
        [a, b]
    );
const openBackupSection = () => page.locator('.ss-collapsible-header', { hasText: 'Backup Work' }).click();
const upload = async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#ss-uploadImagesBtn')]);
    await chooser.setFiles(icon);
    await page.waitForTimeout(400);
};

await page.goto(url);
await page.waitForTimeout(1500);
await upload();
await page.click('#ss-flipHorizontalBtn');
await page.click('#ss-polaroidFrameBtn');
await upload();
// Move, scale, rotate and crop the second image.
await page.evaluate(() => {
    const image = window.SSImageTransform.getSelectedImage();
    image.position = { x: 100, y: 200 };
    image.scale = 0.8;
    image.rotation = 0.4;
    image.visibleRect = { x: 40, y: 20, width: 300, height: 420 };
    window.SSImageTransform.draw();
    window.saveState();
});
const before = await images();
const drawn = await snapshot();

// A resized and rotated text box must come back the same way.
await page.click('#ss-addTextBtn');
await page.click('#ss-text2EditablePreview');
await page.keyboard.type('Hello');
await page.click('#ss-text2Apply');
await page.waitForTimeout(400);
await page.click('.ss-text2-element');
for (const [handle, dx, dy] of [
    ['scale-br', 60, 30],
    ['rotate', 50, 20]
]) {
    const grip = await page.locator(`#ss-text2-handles [data-handle-id="${handle}"]`).boundingBox();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + dx, grip.y + dy, { steps: 4 });
    await page.mouse.up();
}
const textBox = () =>
    page.evaluate(() => {
        const r = document.querySelector('.ss-text2-element').getBoundingClientRect();
        return [r.x, r.y, r.width, r.height].map(Math.round).join();
    });
const textBefore = await textBox();

await openBackupSection();
const [download] = await Promise.all([page.waitForEvent('download'), page.click('#ss-backupBtn')]);
const file = await download.path();
const json = JSON.parse(readFileSync(file, 'utf8'));
if (json.images?.length !== 2 || !json.images.every(i => String(i.bitmap).startsWith('data:image/png')))
    errors.push('backup does not hold 2 images as data URLs');

// Save Template downloads a project file without the images.
const [templateFile] = await Promise.all([page.waitForEvent('download'), page.click('#ss-saveTemplateBtn')]);
const template = JSON.parse(readFileSync(await templateFile.path(), 'utf8'));
if (!templateFile.suggestedFilename().endsWith('_template.json') || !template.layers || template.images)
    errors.push('Save Template wrote ' + templateFile.suggestedFilename() + ' ' + Object.keys(template));

// Start empty: autosave would otherwise bring the work back.
await page.evaluate(() => window.clearAutosave());
await page.reload();
await page.waitForTimeout(1500);
await openBackupSection();
const load = async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#ss-loadBackupBtn')]);
    await chooser.setFiles(file);
    await page.waitForTimeout(1000);
};
await load();
if ((await textBox()) !== textBefore) errors.push(`text box ${await textBox()}, expected ${textBefore}`);
if ((await images()) !== before) errors.push('restored ' + (await images()) + ', expected ' + before);
const off = await differing(drawn, await snapshot());
if (off > 1000) errors.push(off + ' colour values differ after loading');

await page.click('#ss-undoBtn');
if ((await images()) !== '[]') errors.push('undo did not take the loaded images away');
await page.click('#ss-redoBtn');
if ((await images()) !== before) errors.push('redo did not bring the loaded images back');

// A broken file leaves the work as it was, and says so.
let said;
page.on('dialog', d => ((said = d.message()), d.accept()));
for (const broken of [
    { canvasState: json.canvasState, images: [], layers: [{ type: 'text' }] },
    { ...json, images: [{ ...json.images[0], id: undefined }] }
]) {
    said = '';
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#ss-loadBackupBtn')]);
    await chooser.setFiles({
        name: 'broken.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(broken))
    });
    await page.waitForTimeout(800);
    if ((await images()) !== before) errors.push('a broken backup changed the images');
    if (!said) errors.push('a broken backup failed silently');
}

// A new upload after loading gets its own id.
await upload();
const ids = await page.evaluate(() => window.SSImageTransform.getHistoryState().map(i => i.id));
if (new Set(ids).size !== 3) errors.push('image ids collide after loading: ' + ids);

await browser.close();
if (errors.length) {
    console.error('Backup images test failed:\n' + errors.join('\n').slice(0, 1500));
    process.exit(1);
}
console.log('Backup images test passed: ' + url);
