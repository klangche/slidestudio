// Desktop shell: serves the web app from inside the installed package in its own
// window. The app code is the same as the web version; see prepare.mjs.
const { app, BrowserWindow, Menu, net, protocol, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const APP_DIR = path.join(__dirname, 'app');
// A fixed origin keeps saved templates and settings across app updates.
const ORIGIN = 'app://slidestudio';

protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

function serve(request) {
    const { pathname } = new URL(request.url);
    const file = path.join(APP_DIR, decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(APP_DIR + path.sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
}

function openExternal(url) {
    if (url.startsWith('https://')) shell.openExternal(url);
}

function createWindow() {
    const win = new BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 900,
        minHeight: 600,
        title: 'SlideStudio',
        backgroundColor: '#1a1a1a',
        show: false
    });
    win.once('ready-to-show', () => win.show());
    // Links leave the app and open in the user's browser.
    win.webContents.setWindowOpenHandler(({ url }) => {
        openExternal(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (event, url) => {
        if (url.startsWith(ORIGIN + '/')) return;
        event.preventDefault();
        openExternal(url);
    });
    win.loadURL(ORIGIN + '/index.html');
}

// macOS needs a menu for Quit, copy and paste. Windows gets no menu bar.
function setMenu() {
    Menu.setApplicationMenu(
        process.platform === 'darwin'
            ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
            : null
    );
}

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => {
        const [win] = BrowserWindow.getAllWindows();
        if (!win) return;
        if (win.isMinimized()) win.restore();
        win.focus();
    });
    app.whenReady().then(() => {
        protocol.handle('app', serve);
        setMenu();
        createWindow();
        app.on('activate', () => {
            if (!BrowserWindow.getAllWindows().length) createWindow();
        });
    });
    app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') app.quit();
    });
}
