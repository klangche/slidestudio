// On phone sized screens the whole slide is visible, with the tools open or closed. Expects BASE_URL.
import { chromium, devices } from 'playwright';
import assert from 'node:assert';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const browser = await chromium.launch();

for (const name of ['iPhone SE', 'iPhone 13', 'iPhone 13 landscape']) {
    const context = await browser.newContext({ ...devices[name] });
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForSelector('#ss-designer-canvas', { state: 'attached' });
    for (let slides = 1; slides < 3; slides++) await page.click('#ss-addSection');
    for (const state of ['open', 'closed']) {
        await page.click('#ss-menuToggle');
        await page.click('#ss-menuToggle');
        if (state === 'closed') await page.click('#ss-menuToggle');
        await page.waitForTimeout(800);
        const { pane, slide, side, width } = await page.evaluate(() => {
            const box = id => document.getElementById(id).getBoundingClientRect().toJSON();
            return {
                pane: box('ss-canvasContainer'),
                slide: { width: box('ss-designer-canvas').width / 3, height: box('ss-designer-canvas').height },
                side: box('ss-sidebar'),
                width: document.documentElement.scrollWidth
            };
        });
        const label = `${name}, tools ${state}`;
        assert.ok(slide.width <= pane.width && slide.height <= pane.height, `${label}: one slide fits`);
        assert.ok(slide.width > pane.width / 2 || slide.height > pane.height - 42, `${label}: slide fills the space`);
        if (state === 'open') {
            const overlaps =
                side.left < pane.right - 1 &&
                side.right > pane.left + 1 &&
                side.top < pane.bottom - 1 &&
                side.bottom > pane.top + 1;
            assert.ok(!overlaps, `${label}: tools do not cover the slide`);
        }
        assert.ok(width <= page.viewportSize().width, `${label}: no sideways page scroll`);
    }
    await context.close();
}

await browser.close();
console.log('Phone layout test passed');
