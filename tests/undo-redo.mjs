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

// Each action is its own step: undoing one keeps the one before it.
const layers = () =>
    page.evaluate(() => ({
        slides: window.canvasState.sections,
        texts: window.layerState.layers.filter(l => l.element.style.display !== 'none').length,
        z: window.layerState.layers[0]?.element.style.zIndex
    }));
const same = async (label, want) => {
    const got = JSON.stringify(await layers());
    if (got !== JSON.stringify(want)) errors.push(`${label}: expected ${JSON.stringify(want)}, got ${got}`);
};
const before = await layers();
await page.click('#ss-addSection');
await page.click('#ss-undoBtn');
await same('undo of add slide', before);
await page.click('#ss-redoBtn');
await same('redo of add slide', { ...before, slides: 2 });
await page.click('#ss-removeSection');
await page.click('#ss-undoBtn');
await same('undo of remove slide', { ...before, slides: 2 });

for (const id of ['#ss-moveToTopBtn', '#ss-moveUpBtn', '#ss-deleteImageBtn']) {
    await page.locator('.ss-text2-element').click();
    const was = await layers();
    await page.click(id);
    const now = await layers();
    await page.click('#ss-undoBtn');
    await same('undo of ' + id, was);
    await page.click('#ss-redoBtn');
    await same('redo of ' + id, now);
    await page.click('#ss-undoBtn');
}

// A rotated text box comes back rotated, and as the same state.
const saved = () => page.evaluate(() => JSON.stringify(window.historyState.undoStack.at(-1).layers[0]));
await page.locator('.ss-text2-element').click();
const grip = await page.locator('#ss-text2-handles [data-handle-id="rotate"]').boundingBox();
await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
await page.mouse.down();
await page.mouse.move(grip.x + 40, grip.y + 15, { steps: 3 });
await page.mouse.up();
const rotated = await saved();
await page.click('#ss-addSection');
await page.click('#ss-undoBtn');
const redoable = await depth();
await page.evaluate(() => window.saveState());
if ((await saved()) !== rotated) errors.push(`rotated text after undo: ${await saved()} != ${rotated}`);
if ((await depth()) !== redoable) errors.push('saving the restored state wiped redo');

// The slide background color is part of history.
const color = () => page.evaluate(() => document.getElementById('ss-designer-canvas').style.backgroundColor);
const pick = async hex => {
    await page.fill('#ss-bgColorHex', hex);
    await page.press('#ss-bgColorHex', 'Enter');
};
const plain = await color();
await pick('#ff0000');
const red = await color();
if (red === plain) errors.push('picking a color did not change the background');
await page.click('#ss-undoBtn');
if ((await color()) !== plain) errors.push(`undo left the background ${await color()}`);
await page.click('#ss-redoBtn');
if ((await color()) !== red) errors.push(`redo left the background ${await color()}`);
await page.click('#ss-undoBtn');
await pick('#ff0000');
if ((await color()) !== red) errors.push('the same color could not be picked again after undo');

// A slider drag is one step.
await page.click('#ss-bgCarPrev'); // to the sliders page
const beforeDrag = await color();
await page.evaluate(() => {
    const red = document.querySelector('#ss-bgSliders [data-channel="R"]');
    for (const v of [10, 60, 120]) {
        red.value = v;
        red.dispatchEvent(new Event('input'));
    }
    red.dispatchEvent(new Event('change'));
});
await page.click('#ss-undoBtn');
if ((await color()) !== beforeDrag) errors.push(`one undo after a slider drag left ${await color()}`);

// The shortcut waits until a drag is over.
const at = await page.locator('.ss-text2-element').boundingBox();
await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
await page.mouse.down();
await page.mouse.move(at.x + at.width / 2 + 30, at.y + at.height / 2 + 30, { steps: 3 });
const redoBefore = await depth();
await page.keyboard.press('Control+z');
if ((await depth()) !== redoBefore) errors.push('Ctrl+Z in the middle of a drag called undo()');
await page.mouse.up();

await browser.close();
if (errors.length) {
    console.error('Undo/redo test failed:\n' + errors.join('\n'));
    process.exit(1);
}
console.log('Undo/redo test passed: ' + url);
