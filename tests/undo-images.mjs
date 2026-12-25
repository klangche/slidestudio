// Issues #55 and #56: every finished action on an uploaded image is one undo
// step, undo and redo replay them exactly, and backup history carries no images.
// Expects the repo served at BASE_URL.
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

const depth = () => page.evaluate(() => window.historyState.undoStack.length);
// Everything history holds about the images. A flip bakes a new bitmap, so the
// flip flags stand in for it.
const images = () =>
    page.evaluate(() =>
        JSON.stringify(
            window.SSImageTransform?.getHistoryState?.() ?? window.ImageTransform.getState().images,
            (key, value) => (key === 'bitmap' ? undefined : value)
        )
    );
// Screen position of a point on the image canvas.
const centre = async selector => {
    const box = await page.locator(selector).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
};
const drag = async (from, dx, dy) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] + dx, from[1] + dy, { steps: 4 });
    await page.mouse.up();
};
const imagePoint = () =>
    page.evaluate(() => {
        const i = window.SSImageTransform.getSampleableImages().at(-1).aabb;
        const c = document.getElementById('ss-image-canvas').getBoundingClientRect();
        const k = c.width / window.canvasState.width;
        return [c.left + (i.left + i.width / 2) * k, c.top + (i.top + i.height / 2) * k];
    });

await page.goto(url);
await page.waitForTimeout(1500);

const states = [await images()];
const step = async (label, act) => {
    const before = await depth();
    await act();
    await page.waitForTimeout(400);
    const added = (await depth()) - before;
    if (added !== 1) errors.push(`${label} added ${added} undo steps, expected 1`);
    if ((await images()) === states.at(-1)) errors.push(`${label} did not change the image`);
    states.push(await images());
};

await step('upload', async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#ss-uploadImagesBtn')]);
    await chooser.setFiles(icon);
});
for (let i = 1; i <= 3; i++) await step('drag ' + i, async () => drag(await imagePoint(), 25, 15));
await step('scale', async () => drag(await centre('[data-handle-id="scale-br"]'), 30, 30));
await step('rotate', async () => drag(await centre('[data-handle-id="rotate"]'), 40, 10));
await step('crop', async () => drag(await centre('[data-handle-id="crop-right"]'), -30, -8));
await step('duplicate', () => page.click('#ss-duplicateImageBtn'));
await step('flip', () => page.click('#ss-flipHorizontalBtn'));
await step('shadow', () => page.click('#ss-dropShadowBtn'));
await step('grayscale', () => page.click('#ss-grayscaleBtn'));
await step('frame', () => page.click('#ss-polaroidFrameBtn'));
await step('lock', () => page.click('#ss-lockImageBtn'));
await step('unlock', () => page.click('#ss-lockImageBtn'));
await step('delete', () => page.click('#ss-deleteImageBtn'));

// A click that changes nothing adds no step.
const idle = await depth();
await page.mouse.click(...(await imagePoint()));
if ((await depth()) !== idle) errors.push('a plain click on an image added an undo step');

for (let i = states.length - 2; i >= 0; i--) {
    await page.click('#ss-undoBtn');
    if ((await images()) !== states[i]) errors.push(`undo to step ${i}: ${await images()} != ${states[i]}`);
}
for (let i = 1; i < states.length; i++) {
    await page.click('#ss-redoBtn');
    if ((await images()) !== states[i]) errors.push(`redo to step ${i}: ${await images()} != ${states[i]}`);
}
await page.click('#ss-undoBtn'); // bring the deleted image back

// Text and images share one timeline.
await page.click('#ss-addTextBtn');
await page.click('#ss-text2EditablePreview');
await page.keyboard.type('Hi');
await page.click('#ss-text2Apply');
await page.waitForTimeout(500);
const textAt = () =>
    page.evaluate(() => {
        const el = document.querySelector('.ss-text2-element');
        return el.style.left + ',' + el.style.top;
    });
const textStart = await textAt();
await drag(await centre('.ss-text2-element'), -250, -250);
const textMoved = await textAt();
const imageStart = await images();
await drag(await imagePoint(), 60, 60);
if (textMoved === textStart || (await images()) === imageStart) errors.push('interleaving setup did not move');
await page.click('#ss-undoBtn');
if ((await images()) !== imageStart || (await textAt()) !== textMoved) errors.push('first undo was not the image move');
await page.click('#ss-undoBtn');
if ((await textAt()) !== textStart) errors.push('second undo was not the text move');

// A click that changes nothing must not wipe redo, also after an undo has
// rebuilt the text box.
const redoDepth = () => page.evaluate(() => window.historyState.redoStack.length);
const waiting = await redoDepth();
await page.mouse.click(...(await imagePoint()));
if ((await redoDepth()) !== waiting)
    errors.push(`a click after undo changed redo from ${waiting} to ${await redoDepth()}`);

// Flipping back and forth reuses bitmaps instead of keeping a new one each time.
const bitmaps = await page.evaluate(async () => {
    const seen = new Set();
    for (const flip of ['H', 'H', 'V', 'H', 'V', 'H', 'H', 'V', 'V', 'H']) {
        window.SSImageTransform['flip' + (flip === 'H' ? 'Horizontal' : 'Vertical')]();
        seen.add(window.SSImageTransform.getSelectedImage().bitmap);
    }
    return seen.size;
});
if (bitmaps > 4) errors.push(`10 flips of one image made ${bitmaps} bitmaps, expected at most 4`);

await page.locator('.ss-collapsible-header', { hasText: 'Backup Work' }).click();
const [download] = await Promise.all([page.waitForEvent('download'), page.click('#ss-backupBtn')]);
const { history } = JSON.parse(readFileSync(await download.path(), 'utf8'));
if ([...history.undoStack, ...history.redoStack].some(s => s.images)) errors.push('backup history holds images');

await browser.close();
if (errors.length) {
    console.error('Image undo test failed:\n' + errors.join('\n'));
    process.exit(1);
}
console.log('Image undo test passed: ' + url);
