// Issue #54: the Undo and Redo buttons and their shortcuts move a text layer
// back and forth, and are left alone while typing. Expects the repo served at
// BASE_URL.
import { chromium } from 'playwright';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const errors = [];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', err => errors.push('page error: ' + err.message));

const position = () =>
    page.evaluate(() => {
        const el = window.layerState.layers.find(l => l.type === 'text')?.element;
        return el ? el.style.left + ',' + el.style.top : 'no text';
    });
const expect = async (label, want) => {
    const got = await position();
    if (got !== want) errors.push(`${label}: expected ${want}, got ${got}`);
};

await page.goto(url);
await page.waitForTimeout(1500);

if (!(await page.locator('#ss-undoBtn').count())) {
    console.error('Undo/redo test failed:\nno #ss-undoBtn');
    await browser.close();
    process.exit(1);
}
if (!(await page.isDisabled('#ss-undoBtn'))) errors.push('undo is enabled with only the baseline state');
if (!(await page.isDisabled('#ss-redoBtn'))) errors.push('redo is enabled with nothing undone');

await page.click('#ss-addTextBtn');
await page.click('#ss-text2EditablePreview');
await page.keyboard.type('Hello');

// While typing, Ctrl+Z belongs to the browser's own text undo.
const depth = () => page.evaluate(() => window.historyState.redoStack.length);
await page.keyboard.press('Control+z');
if ((await depth()) !== 0) errors.push('Ctrl+Z while typing called undo()');
await page.keyboard.type('o');
await page.click('#ss-text2Apply');
await page.waitForTimeout(500);
const start = await position();

const box = await page.locator('.ss-text2-element').boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40, { steps: 5 });
await page.mouse.up();
await page.waitForTimeout(300);
const moved = await position();
if (moved === start) errors.push('the drag did not move the text');

await page.click('#ss-undoBtn');
await expect('Undo button', start);
await page.click('#ss-redoBtn');
await expect('Redo button', moved);

for (const [undoKey, redoKey] of [
    ['Control+z', 'Control+Shift+Z'],
    ['Meta+z', 'Control+y']
]) {
    await page.keyboard.press(undoKey);
    await expect(undoKey, start);
    await page.keyboard.press(redoKey);
    await expect(redoKey, moved);
}

// Undoing an added slide also shrinks the image canvas.
const imageWidth = () => page.evaluate(() => document.getElementById('ss-image-canvas')?.width);
await page.click('#ss-addSection');
await page.click('#ss-undoBtn');
if ((await imageWidth()) !== 1080) errors.push(`image canvas is ${await imageWidth()} wide after undoing a slide`);

await browser.close();
if (errors.length) {
    console.error('Undo/redo test failed:\n' + errors.join('\n'));
    process.exit(1);
}
console.log('Undo/redo test passed: ' + url);
