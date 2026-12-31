// Large uploads are stored scaled down and as WebP, so autosave and drawing
// stay fast. Small ones are not scaled, and a browser that cannot write WebP
// (Safari) gets JPEG. Expects the repo served at BASE_URL.
import { chromium } from 'playwright';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const errors = [];
const check = (ok, what) => ok || errors.push(what);

const browser = await chromium.launch();

async function open(withoutWebp) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', err => errors.push('page error: ' + err.message));
    if (withoutWebp) {
        // What Safari does: asked for WebP, it writes PNG.
        await page.addInitScript(() => {
            const real = HTMLCanvasElement.prototype.toBlob;
            HTMLCanvasElement.prototype.toBlob = function (done, type, quality) {
                real.call(this, done, type === 'image/webp' ? 'image/png' : type, quality);
            };
        });
    }
    await page.goto(url);
    await page.waitForTimeout(1500);
    return page;
}

// A noisy JPEG, so that it has a real size like a camera photo.
const photo = (page, width, height) =>
    page.evaluate(
        ([w, h]) => {
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const ctx = c.getContext('2d');
            for (let x = 0; x < w; x += 8) {
                for (let y = 0; y < h; y += 8) {
                    ctx.fillStyle = `hsl(${(x * 7 + y * 13) % 360} 60% 50%)`;
                    ctx.fillRect(x, y, 8, 8);
                }
            }
            return c.toDataURL('image/jpeg', 0.95).split(',')[1];
        },
        [width, height]
    );

async function upload(page, sizes) {
    const files = [];
    for (const [w, h] of sizes) {
        files.push({
            name: `${w}x${h}.jpg`,
            mimeType: 'image/jpeg',
            buffer: Buffer.from(await photo(page, w, h), 'base64')
        });
    }
    const before = await page.evaluate(() => window.SSImageTransform.getHistoryState().length);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#ss-uploadImagesBtn')]);
    await chooser.setFiles(files);
    await page.waitForFunction(n => window.SSImageTransform.getHistoryState().length === n, before + sizes.length);
}

const stored = page =>
    page.evaluate(() =>
        window.SSImageTransform.exportImages().map(i => ({
            size: `${i.originalWidth}x${i.originalHeight}`,
            type: i.bitmap.slice(5, i.bitmap.indexOf(';')),
            url: i.bitmap
        }))
    );

const page = await open(false);
await upload(page, [
    [4032, 3024],
    [3024, 4032],
    [800, 600]
]);
const images = await stored(page);
const sizes = images.map(i => i.size).join(' ');
check(sizes === '2880x2160 2160x2880 800x600', 'sizes, in upload order: ' + sizes);
check(
    images.slice(0, 2).every(i => i.type === 'image/webp'),
    'large photos are not WebP: ' + images.map(i => i.type)
);

// A reload keeps the stored bytes, so a photo is not compressed again each time.
await page.waitForTimeout(2000);
await page.reload();
await page.waitForFunction(() => !document.body.inert && window.SSImageTransform?.getHistoryState().length === 3);
const after = await stored(page);
check(
    after.every((image, i) => image.url === images[i].url),
    'the stored images changed on reload'
);

const safari = await open(true);
await upload(safari, [[4032, 3024]]);
const [fallback] = await stored(safari);
check(fallback.size === '2880x2160', 'size without WebP: ' + fallback.size);
check(fallback.type === 'image/jpeg', 'a photo without WebP is not JPEG: ' + fallback.type);

// A stored PNG (older projects, transparent images in Safari) is kept too.
await safari.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 200;
    c.height = 100;
    const T = window.SSImageTransform;
    const [image] = T.exportImages();
    T.setHistoryState(await T.decodeImages([{ ...image, bitmap: c.toDataURL('image/png') }]));
    c.toDataURL = () => {
        throw new Error('encoded again');
    };
    HTMLCanvasElement.prototype.toDataURL = c.toDataURL;
    T.exportImages();
});

await browser.close();
if (errors.length) {
    console.error('Upload size test failed:\n' + errors.join('\n'));
    process.exit(1);
}
console.log('Upload size test passed: ' + url);
