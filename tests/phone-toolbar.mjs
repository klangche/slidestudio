// On a phone, selecting an image or text shows its tools in a swipeable bottom row. Expects BASE_URL.
import { chromium, devices } from 'playwright';
import assert from 'node:assert';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', err => errors.push(err.message));
await page.goto(url);
await page.waitForSelector('#ss-designer-canvas', { state: 'attached' });

const bar = page.locator('#ss-phoneToolbar');
const tool = label => bar.getByRole('button', { name: label, exact: true });
assert.ok(await bar.isHidden(), 'nothing selected, no row');

const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.ss-upload-images-button')]);
await chooser.setFiles('icons/icon-512.png');
await tool('Replace').waitFor();
assert.ok(await bar.evaluate(el => el.scrollWidth > el.clientWidth), 'the row scrolls sideways');

const count = () => page.evaluate(() => window.SSImageTransform.exportImages().length);
await tool('Duplicate').click();
assert.strictEqual(await count(), 2);
await tool('Delete').click();
assert.strictEqual(await count(), 1);

await page.click('.ss-add-text-button');
await page.locator('#ss-text2Popup [contenteditable="true"]').first().pressSequentially('Hello');
await page.locator('#ss-text2Popup button', { hasText: /^\s*Add Text\s*$/ }).click();
await page.locator('.ss-text2-element').tap();
await tool('Edit text').click();
await page.waitForSelector('#ss-text2Popup', { state: 'visible', timeout: 3000 });
assert.ok((await tool('Replace').count()) === 0, 'image tools are not offered for text');

assert.deepStrictEqual(errors, []);
await browser.close();
console.log('Phone toolbar test passed');
