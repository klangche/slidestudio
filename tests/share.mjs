// On a phone, Export offers one format and hands one PNG per slide to the share sheet. Expects BASE_URL.
import { chromium, devices } from 'playwright';
import assert from 'node:assert';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['iPhone 13'] });
// Headless Chromium has no share sheet, so record what would be handed to it.
await context.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async ({ files }) => {
        window.shared = await Promise.all(
            files.map(async f => {
                const { width, height } = await createImageBitmap(f);
                return [f.name, f.type, width, height];
            })
        );
    };
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', err => errors.push(err.message));
await page.goto(url);
await page.waitForSelector('#ss-designer-canvas', { state: 'attached' });
await page.click('#ss-addSection');
await page.click('#ss-exportBtn');
await page.click('.ss-share-dialog >> text=4:5 Post');
await page.click('.ss-share-dialog >> text=Save 2 images');
await page.waitForFunction(() => window.shared);
assert.deepStrictEqual(await page.evaluate(() => window.shared), [
    ['slide_1.png', 'image/png', 1080, 1350],
    ['slide_2.png', 'image/png', 1080, 1350]
]);
assert.strictEqual(await page.locator('.ss-share-dialog').count(), 0, 'the dialog closes after sharing');

assert.deepStrictEqual(errors, []);
await browser.close();
console.log('Share test passed');
