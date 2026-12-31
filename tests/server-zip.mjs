// Starts the server from an unzipped download and checks what it serves.
// Usage: node tests/server-zip.mjs <unzipped SlideStudio folder> [launcher|pl|ps1]
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const dir = resolve(process.argv[2]);
const windows = process.platform === 'win32';
const commands = {
    launcher: windows
        ? // The extra quotes stop cmd from reading "(" and ")" as its own syntax.
          ['cmd', ['/d', '/s', '/c', '""Start SlideStudio (Windows).bat""']]
        : [join(dir, 'Start SlideStudio (Mac).command'), []],
    pl: ['perl', [join(dir, 'server', 'serve.pl')]],
    ps1: ['pwsh', ['-NoProfile', '-File', join(dir, 'server', 'serve.ps1')]]
};
const [command, args] = commands[process.argv[3] || 'launcher'];
// Started from another folder, as a double-click does on macOS. cmd finds the .bat in its folder.
const options = {
    cwd: windows ? dir : '/',
    env: { ...process.env, SLIDESTUDIO_NO_BROWSER: '1' },
    windowsVerbatimArguments: true
};
const url = 'http://localhost:8000';

const server = spawn(command, args, { ...options, stdio: 'inherit', detached: !windows });
try {
    let page;
    for (let attempt = 0; !page && attempt < 100; attempt++) {
        await new Promise(done => setTimeout(done, 200));
        page = await fetch(`${url}/`).catch(() => null);
    }
    assert.ok(page, 'server did not start');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<title>[^<]*SlideStudio/i);

    for (const [path, type] of [
        ['/js/main.js', 'text/javascript'],
        ['/style.css', 'text/css'],
        ['/sw.js', 'text/javascript'],
        ['/manifest.json', 'application/json'],
        ['/icons/icon-192.png', 'image/png']
    ]) {
        const response = await fetch(url + path);
        assert.equal(response.status, 200, path);
        assert.ok(response.headers.get('content-type').startsWith(type), path);
        await response.arrayBuffer();
    }
    for (const path of ['/nope', '/..%2fREAD_ME_FIRST.txt', '/%2e%2e%5cREAD_ME_FIRST.txt']) {
        const response = await fetch(url + path);
        assert.notEqual(response.status, 200, path);
        await response.arrayBuffer();
    }

    // A second double-click finds the running server and ends without an error.
    const again = spawnSync(command, args, { ...options, encoding: 'utf8', timeout: 30000 });
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.match(again.stdout, /already running/);
    console.log('server zip: ok');
} finally {
    if (windows) spawnSync('taskkill', ['/pid', String(server.pid), '/t', '/f']);
    else process.kill(-server.pid);
}
