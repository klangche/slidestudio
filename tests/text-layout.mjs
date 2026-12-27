// Issue #96: exported text must lay out like the screen. Puts one text box at a
// time on a blank canvas and compares the ink of a screenshot with the ink of the
// exported canvas, line by line. Expects the repo served at BASE_URL.
// Arguments: box kinds that must match (plain, poster); others are only reported.
import { chromium } from 'playwright';

const url = (process.env.BASE_URL || 'http://localhost:8000') + '/index.html';
const required = process.argv.slice(2);
const TOLERANCE = 3;
const words = 'The quick brown fox jumps over the lazy dog and keeps running';
const long = 'Supercalifragilisticexpialidocious-and-then-some words';

const cases = [
    ['left', words, {}],
    ['centre', words, { textAlign: 'center' }],
    ['right', words, { textAlign: 'right' }],
    ['justify', words, { textAlign: 'justify' }],
    ['long word', long, {}],
    ['letter spacing', words, { letterSpacing: '6px' }],
    ['underline', words, { textDecoration: 'underline' }],
    ['rich', 'Plain <b>bold words</b> <i>italic</i><div>second <span style="font-size:96px">big</span> line</div>', {}],
    ['Poppins', words, { fontFamily: 'Poppins' }],
    ['Mogra', words, { fontFamily: 'Mogra' }],
    ['rotated', words, { transform: 'rotate(10deg)' }]
];
const posters = [
    ['left', ['The quick brown', 'fox jumps'], {}],
    ['centre', ['The quick', 'brown fox jumps over'], { textAlign: 'center' }],
    ['equal width', ['BIG', 'POSTER WORDS'], { equalWidth: true }],
    ['scaled', ['Scaled up', 'poster text'], { scale: 1.5 }],
    ['Mogra', ['Mogra glyphs', 'hang low'], { fontFamily: 'Mogra' }],
    ['cropped', ['Cropped poster', 'text box'], { scale: 1.2, crop: { x: 40, y: 0, w: 300, h: 120 } }],
    ['rotated', ['Rotated', 'poster text'], { rotate: 10 }]
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 2200 } });
const errors = [];
page.on('pageerror', err => errors.push('page error: ' + err.message));
await page.goto(url);
await page.waitForTimeout(1500);
await page.addStyleTag({
    content: `#ss-designer-canvas { transform: none !important; background: #fff !important }
        #ss-designer-canvas > :not([data-test]) { visibility: hidden !important }`
});
await page.evaluate(() => document.head.lastElementChild.setAttribute('data-test', ''));

// Ink per text line: rows that hold dark pixels, each with its leftmost and rightmost one.
const bands = png =>
    page.evaluate(async src => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const px = ctx.getImageData(0, 0, c.width, c.height).data;
        const found = [];
        let band = null;
        for (let y = 0; y < c.height; y++) {
            let left = -1;
            let right = -1;
            for (let x = 0; x < c.width; x++) {
                const i = (y * c.width + x) * 4;
                if (px[i] < 128 && px[i + 1] < 128 && px[i + 2] < 128) {
                    if (left < 0) left = x;
                    right = x;
                }
            }
            if (left < 0) band = null;
            else if (!band) found.push((band = { top: y, bottom: y, left, right }));
            else
                Object.assign(band, { bottom: y, left: Math.min(band.left, left), right: Math.max(band.right, right) });
        }
        return found;
    }, png);

async function compare(kind, name, content, style) {
    const box = await page.evaluate(
        async ([kind, content, style]) => {
            const canvas = document.getElementById('ss-designer-canvas');
            window.layerState.layers.splice(0).forEach(l => l.element?.remove());
            const el = document.createElement('div');
            el.dataset.test = '1';
            el.className = 'ss-text-element';
            Object.assign(el.style, { position: 'absolute', left: '100px', top: '100px', color: '#000000' });
            const base = {
                fontFamily: style.fontFamily || 'Arial',
                fontSize: 64,
                color: '#000000',
                fontWeight: 'normal',
                fontStyle: 'normal',
                textDecoration: 'none',
                textTransform: 'none',
                textAlign: style.textAlign || 'left',
                letterSpacing: 0,
                lineHeight: 1.2
            };
            await document.fonts.load(`64px ${base.fontFamily}`);
            await document.fonts.load(`bold 64px ${base.fontFamily}`);
            canvas.appendChild(el);
            if (kind === 'plain') {
                el.innerHTML = content;
                Object.assign(el.style, {
                    width: '520px',
                    padding: '10px',
                    fontSize: '64px',
                    lineHeight: '1.2',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    ...style,
                    fontFamily: base.fontFamily
                });
            } else {
                el.className += ' ss-text-box ss-text2-element';
                el.style.padding = '0';
                window.SSTextEditor2.renderContentToElement(
                    el,
                    { base, lines: content.map(text => ({ text })), equalWidth: !!style.equalWidth },
                    { scale: style.scale, crop: style.crop }
                );
                // The box transform text2-transform.js writes for a crop or a turn.
                const crop = style.crop || { x: 0, y: 0 };
                el.style.transformOrigin = '0 0';
                el.style.transform = `translate(${crop.x * (style.scale || 1)}px, 0px) rotate(${style.rotate || 0}deg)`;
            }
            window.layerState.layers.push({
                id: 'test',
                type: 'text',
                isText2: kind === 'poster',
                element: el,
                zIndex: 1
            });
            await document.fonts.ready;
            const c = canvas.getBoundingClientRect();
            const r = el.getBoundingClientRect();
            return { x: c.left, y: c.top, left: r.left - c.left, top: r.top - c.top, width: r.width, height: r.height };
        },
        [kind, content, style]
    );
    // Room around the box for glyphs that hang outside it.
    const area = {
        x: Math.floor(box.left) - 40,
        y: Math.floor(box.top) - 40,
        width: Math.ceil(box.width) + 80,
        height: Math.ceil(box.height) + 80
    };
    const shot = await page.screenshot({ clip: { ...area, x: area.x + box.x, y: area.y + box.y } });
    const screen = await bands('data:image/png;base64,' + shot.toString('base64'));
    const exported = await bands(
        await page.evaluate(async a => {
            const { renderFullCanvas } = await import('./js/export.js');
            // Export as users do, with the canvas zoomed out.
            const canvas = document.getElementById('ss-designer-canvas');
            const test = document.querySelector('style[data-test]');
            test.disabled = true;
            canvas.style.transform = 'scale(0.4)';
            const full = await renderFullCanvas();
            if (canvas.style.transform !== 'scale(0.4)') throw new Error('export did not restore the zoom');
            test.disabled = false;
            const c = document.createElement('canvas');
            c.width = a.width;
            c.height = a.height;
            c.getContext('2d').drawImage(full, -a.x, -a.y);
            return c.toDataURL('image/png');
        }, area)
    );

    let off = Infinity;
    if (screen.length && screen.length === exported.length) {
        off = Math.max(
            ...screen.flatMap((s, i) => ['top', 'bottom', 'left', 'right'].map(k => Math.abs(s[k] - exported[i][k])))
        );
    }
    const result =
        off === Infinity ? `${screen.length} lines on screen, ${exported.length} exported` : `off by ${off}px`;
    console.log(`${kind.padEnd(7)} ${name.padEnd(15)} ${result}`);
    if (off > TOLERANCE && required.includes(kind)) errors.push(`${kind} ${name}: ${result}`);
}

for (const [name, html, style] of cases) await compare('plain', name, html, style);
for (const [name, lines, style] of posters) await compare('poster', name, lines, style);
await browser.close();

if (errors.length) {
    console.error('Text layout test failed:\n' + errors.join('\n'));
    process.exit(1);
}
console.log('Text layout test passed: ' + url);
