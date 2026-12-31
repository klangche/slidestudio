// Moves and resizes an image with one finger on an emulated phone. Expects BASE_URL.
import { chromium, devices } from 'playwright';
import assert from 'node:assert';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', err => errors.push(err.message));
await page.goto(url);
await page.waitForTimeout(1500);

const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.ss-upload-images-button')]);
await chooser.setFiles('icons/icon-512.png');
await page.waitForFunction(() => window.SSImageTransform.getSelectedImage());
await page.click('#ss-menuToggle');
await page.waitForTimeout(600);

const cdp = await context.newCDPSession(page);
const touch = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
const drag = async (x, y, dx, dy) => {
    await touch('touchStart', [[x, y]]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [[x + (dx * i) / 6, y + (dy * i) / 6]]);
    await touch('touchEnd', []);
    await page.waitForTimeout(200);
};
const image = () =>
    page.evaluate(() => {
        const { position, scale } = window.SSImageTransform.getSelectedImage();
        return { x: position.x, y: position.y, scale };
    });
const centre = async selector => {
    const box = await page.locator(selector).first().boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
};

// The image starts centred on the slide; its centre is at the middle of the canvas.
const [cx, cy] = await centre('#ss-image-canvas');
const before = await image();
await drag(cx, cy, 0, 100);
const moved = await image();
assert.ok(moved.y > before.y + 100, `one finger moves the image, got ${JSON.stringify([before, moved])}`);

// A few pixels beside the corner handle still hits it: the touch area is finger sized.
const [hx, hy] = await centre('.ss-handle[data-handle-id="scale-br"]');
await drag(hx + 8, hy + 8, 60, 60);
const scaled = await image();
assert.ok(scaled.scale > moved.scale, `corner handle resizes, got ${JSON.stringify([moved, scaled])}`);

// Text: add, move with one finger, then double tap to edit.
await page.click('#ss-menuToggle');
await page.click('.ss-add-text-button');
await page.keyboard.type('Hello');
await page.locator('#ss-text2Popup button', { hasText: /^\s*Add Text\s*$/ }).click();
await page.click('#ss-menuToggle');
await page.waitForTimeout(600);
const text = () => page.$eval('.ss-text2-element', el => [el.style.left, el.style.top].map(parseFloat));
const from = await text();
await drag(...(await centre('.ss-text2-element')), 30, 80);
const to = await text();
assert.ok(to[1] > from[1] + 100, `one finger moves text, got ${JSON.stringify([from, to])}`);

const [tx, ty] = await centre('.ss-text2-element');
for (let tap = 0; tap < 2; tap++) {
    await touch('touchStart', [[tx, ty]]);
    await touch('touchEnd', []);
}
await page.waitForSelector('#ss-text2Popup', { state: 'visible', timeout: 3000 });

assert.deepStrictEqual(errors, []);
await browser.close();
console.log('Touch test passed');
