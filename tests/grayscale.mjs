// Safari ignores ctx.filter, so grayscale must not depend on it. Turns filter
// into a no-op, uploads a red image, toggles Grayscale on and off and reads the
// canvas. Expects the repo served at BASE_URL.
import { chromium } from 'playwright';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const errors = [];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', err => errors.push('page error: ' + err.message));
await page.addInitScript(() =>
    Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', { get: () => 'none', set: () => {} })
);
await page.goto(url);
await page.waitForTimeout(1500);

const red = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 400;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 400, 400);
    return c.toDataURL('image/png').split(',')[1];
});
const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#ss-uploadImagesBtn')]);
await chooser.setFiles({ name: 'red.png', mimeType: 'image/png', buffer: Buffer.from(red, 'base64') });
await page.waitForTimeout(500);

const centre = () =>
    page.evaluate(() => {
        const box = window.SSImageTransform.getSampleableImages().at(-1).aabb;
        const c = document.getElementById('ss-image-canvas');
        const x = Math.round(box.left + box.width / 2);
        const y = Math.round(box.top + box.height / 2);
        return [...c.getContext('2d').getImageData(x, y, 1, 1).data].slice(0, 3).join(',');
    });
const expect = async (label, want) => {
    const got = await centre();
    if (got !== want) errors.push(`${label}: centre pixel is ${got}, expected ${want}`);
};

await expect('uploaded', '255,0,0');
await page.click('#ss-grayscaleBtn');
await expect('grayscale on', '54,54,54');
await page.click('#ss-grayscaleBtn');
await expect('grayscale off', '255,0,0');
await browser.close();

if (errors.length) {
    console.error('Grayscale test failed:\n' + errors.join('\n'));
    process.exit(1);
}
console.log('Grayscale test passed: ' + url);
