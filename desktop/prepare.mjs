// Copies the web app into desktop/app and downloads its Google Fonts, so the
// installed app works offline. The web app itself is not changed.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const out = join(here, 'app');
// Without a browser user agent Google Fonts answers with large TTF files.
const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const WEIGHTS = '100;200;300;400;500;600;700;800;900';

await rm(out, { recursive: true, force: true });
await mkdir(join(out, 'fonts'), { recursive: true });
for (const name of ['index.html', 'style.css', 'manifest.json', 'sw.js', 'js', 'icons']) {
    await cp(join(root, name), join(out, name), {
        recursive: true,
        filter: source => !source.includes(join('icons', 'Old')) && !source.endsWith('.af')
    });
}
await mkdir(join(here, 'build'), { recursive: true });
await cp(join(root, 'icons', 'icon-1024.png'), join(here, 'build', 'icon.png'));

// Every font named in index.html or in the text editor's font list.
const html = await readFile(join(root, 'index.html'), 'utf8');
const editor = await readFile(join(root, 'js', 'text-editor2.js'), 'utf8');
const list = /const GOOGLE_FONTS = \[([\s\S]*?)\];/.exec(editor);
if (!list) throw new Error('GOOGLE_FONTS list not found in js/text-editor2.js');
const families = new Set([...list[1].matchAll(/'([^']+)'/g)].map(m => m[1]));
for (const [, name] of html.matchAll(/[?&]family=([^&":]+)/g)) families.add(name.replace(/\+/g, ' '));

async function get(url) {
    for (let attempt = 1; ; attempt++) {
        const response = await fetch(url, { headers: { 'User-Agent': UA } }).catch(error => ({ error }));
        // 400 means Google Fonts has no family with that name.
        if (response.ok || response.status === 400) return response;
        if (attempt === 4) throw new Error(`Download failed: ${url} ${response.status || response.error}`);
        await new Promise(resolve => setTimeout(resolve, attempt * 1000));
    }
}

const css = [];
const skipped = [];
const files = new Map();
for (const family of families) {
    const query = encodeURIComponent(family).replace(/%20/g, '+');
    const response = await get(`https://fonts.googleapis.com/css2?family=${query}:wght@${WEIGHTS}&display=swap`);
    if (!response.ok) {
        skipped.push(family);
        continue;
    }
    let sheet = await response.text();
    for (const [, url] of sheet.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)) {
        if (!files.has(url)) {
            const file = `${files.size}.woff2`;
            files.set(url, file);
            const font = await get(url);
            if (!font.ok) throw new Error(`Download failed: ${url}`);
            await writeFile(join(out, 'fonts', file), Buffer.from(await font.arrayBuffer()));
        }
        sheet = sheet.replaceAll(`url(${url})`, `url(${files.get(url)})`);
    }
    css.push(sheet);
}
await writeFile(join(out, 'fonts', 'fonts.css'), css.join('\n'));

// Swap the Google Fonts links for the local copy.
const googleLink = /<link\b[^>]*https:\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*/g;
const local = html
    .replace(googleLink, '')
    .replace('</head>', '<link rel="stylesheet" href="fonts/fonts.css" />\n</head>');
await writeFile(join(out, 'index.html'), local);

console.log(`Prepared ${css.length} font families, ${files.size} font files.`);
if (skipped.length) console.log(`Not on Google Fonts, not bundled: ${skipped.join(', ')}`);
