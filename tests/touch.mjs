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
await page.locator('#ss-text2Popup [contenteditable="true"]').first().pressSequentially('Hello');
await page.locator('#ss-text2Popup button', { hasText: /^\s*Add Text\s*$/ }).click();
await page.click('#ss-menuToggle');
await page.waitForTimeout(600);
const text = () => page.$eval('.ss-text2-element', el => [el.style.left, el.style.top].map(parseFloat));
const from = await text();
await drag(...(await centre('.ss-text2-element')), 30, 80);
const to = await text();
assert.ok(to[1] > from[1] + 100, `one finger moves text, got ${JSON.stringify([from, to])}`);

// Neither a jittery tap nor a pinch moves text (releasing may round to a whole pixel).
const still = async message => {
    const now = await text();
    assert.ok(Math.hypot(now[0] - to[0], now[1] - to[1]) < 1, `${message}, got ${JSON.stringify([to, now])}`);
};
const [sx, sy] = await centre('.ss-text2-element');
await drag(sx, sy, 3, 3);
await still('a jittery tap leaves text in place');
await touch('touchStart', [[sx, sy]]);
await touch('touchStart', [
    [sx, sy],
    [sx + 60, sy]
]);
await touch('touchMove', [
    [sx - 30, sy],
    [sx + 90, sy]
]);
await touch('touchEnd', []);
await page.waitForTimeout(500);
await still('a pinch leaves text in place');

const [tx, ty] = await centre('.ss-text2-element');
for (let tap = 0; tap < 2; tap++) {
    await touch('touchStart', [[tx, ty]]);
    await touch('touchEnd', []);
}
await page.waitForSelector('#ss-text2Popup', { state: 'visible', timeout: 3000 });

// Empty canvas scrolls: zoom in with more slides, then drag beside the objects.
await page.click('#ss-text2Cancel');
await page.click('#ss-menuToggle');
for (let i = 0; i < 2; i++) await page.click('#ss-addSection');
await page.click('#ss-menuToggle');
await page.waitForTimeout(600);
const pane = page.locator('#ss-canvasContainer');
const box = await pane.boundingBox();
// Two fingers spread apart zoom in.
const [px, py] = [box.x + box.width / 2, box.y + box.height / 2];
await touch('touchStart', [
    [px - 20, py],
    [px + 20, py]
]);
for (let i = 1; i <= 6; i++)
    await touch('touchMove', [
        [px - 20 - i * 20, py],
        [px + 20 + i * 20, py]
    ]);
await touch('touchEnd', []);
await page.waitForTimeout(300);
await pane.evaluate(el => (el.scrollLeft = 0));
const wide = await pane.evaluate(el => el.scrollWidth - el.clientWidth);
assert.ok(wide > 0, 'three slides are wider than the phone');
await drag(box.x + box.width - 30, box.y + 80, -150, 0);
const scrolled = await pane.evaluate(el => el.scrollLeft);
assert.ok(scrolled > 0, `one finger scrolls empty canvas, got ${scrolled}`);

assert.deepStrictEqual(errors, []);
await browser.close();
console.log('Touch test passed');
