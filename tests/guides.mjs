// Drags a SoMe guide pair and checks that it keeps its height, stays on the
// slide, survives a reload and is what the export crops. Expects BASE_URL.
import { chromium } from 'playwright';
import assert from 'node:assert';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', err => errors.push(err.message));
await page.goto(url);
await page.waitForSelector('.ss-guide-handle');

const tops = key =>
    page.$$eval(`.ss-social-guide-line[data-guide="${key}"]`, els => els.map(el => parseFloat(el.style.top)));
const drag = async (key, dy) => {
    const box = await page.locator(`.ss-guide-handle[data-guide="${key}"]`).first().boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + dy, { steps: 5 });
    await page.mouse.up();
};

assert.deepStrictEqual(await tops('square'), [420, 1498]);
await drag('square', 2000);
assert.deepStrictEqual(await tops('square'), [840, 1918], '1:1 stops at the bottom, same height');
assert.deepStrictEqual(await tops('portrait'), [285, 1633], '4:5 does not move with it');
await drag('portrait', -2000);
assert.deepStrictEqual(await tops('portrait'), [0, 1348], '4:5 stops at the top');

await page.reload();
await page.waitForSelector('.ss-guide-handle');
assert.deepStrictEqual(await tops('square'), [840, 1918], 'position survives a reload');

// Paint one marker row per expected crop edge and read it back from the export.
const rows = await page.evaluate(async () => {
    const seen = [];
    const original = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
        if (args.length === 9 && args[3] === 1080) seen.push([args[4], args[2]]);
        return original.apply(this, args);
    };
    await window.Designer.exportCanvasZip('guides.zip');
    CanvasRenderingContext2D.prototype.drawImage = original;
    return seen;
});
for (const [height, y] of [
    [1920, 0],
    [1350, 0],
    [1080, 840],
    [1440, 240],
    [566, 677]
]) {
    assert.ok(
        rows.some(r => r[0] === height && r[1] === y),
        `export crops height ${height} at y ${y}, got ${JSON.stringify(rows)}`
    );
}

await page.locator('.ss-guide-handle[data-guide="square"]').first().dblclick();
assert.deepStrictEqual(await tops('square'), [420, 1498], 'double-click centres');

await browser.close();
assert.deepStrictEqual(errors, []);
console.log('Guides test passed');
