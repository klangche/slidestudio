// Keeps the current project in IndexedDB, so a reload or a closed window does
// not lose it. Stored in the backup format; localStorage is too small for images.
import { historyState } from './state.js';
import { buildProject, loadProject } from './export.js';
import { updateUndoRedoButtons } from './history.js';

const DB = 'slidestudio';
const STORE = 'autosave';
const DELAY = 800;

let timer = null;
let placeholder = ''; // what the name field shows before it is named
let db = null; // opened once, so a save while the page closes starts at once
let active = false; // off until the stored project is back, so it is not overwritten
let warned = false;

function openStore() {
    return new Promise(function (resolve, reject) {
        const open = indexedDB.open(DB, 1);
        open.onupgradeneeded = () => open.result.createObjectStore(STORE);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => resolve(open.result);
    });
}

function store(mode, action) {
    return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
        tx.commit?.();
    });
}

function save() {
    clearTimeout(timer);
    timer = null;
    const text = document.getElementById('ss-projectName')?.textContent ?? '';
    const name = text === placeholder ? '' : text;
    // The newest history step, not a new one: a hovered color must not be kept.
    const { images, ...snapshot } = historyState.undoStack[historyState.undoStack.length - 1];
    const failed = err => {
        console.error('Autosave failed', err);
        if (!warned) alert('Autosave failed, use Backup to keep your work: ' + err?.message);
        warned = true;
    };
    try {
        const project = { ...buildProject(snapshot), name };
        store('readwrite', s => s.put(project, 'current')).then(() => (warned = false), failed);
    } catch (err) {
        failed(err);
    }
}

function schedule() {
    if (!active) return;
    clearTimeout(timer);
    timer = setTimeout(save, DELAY);
}

// Write what is still waiting when the page is closed, reloaded or hidden.
function flush() {
    if (active && timer) save();
}

// Forget the stored project and stop saving (Restore Defaults).
window.clearAutosave = async function () {
    active = false;
    clearTimeout(timer);
    timer = null;
    db ??= await openStore();
    await store('readwrite', s => s.delete('current'));
};

async function restore() {
    const project = await store('readonly', s => s.get('current'));
    if (!project) return;
    await loadProject(project);
    const nameElement = document.getElementById('ss-projectName');
    if (nameElement && project.name) {
        nameElement.textContent = project.name;
        nameElement.dispatchEvent(new Event('input'));
    }
    // Undo starts from the restored project, not from the empty page before it.
    historyState.undoStack.splice(0, historyState.undoStack.length - 1);
    historyState.redoStack = [];
    updateUndoRedoButtons();
}

document.addEventListener('DOMContentLoaded', async function () {
    placeholder = document.getElementById('ss-projectName')?.textContent ?? '';
    document.body.inert = true; // edits made now would be replaced
    try {
        db = await openStore();
        await restore();
        active = true;
    } catch (err) {
        // Stay off, so the stored project is not overwritten.
        console.error('Could not restore the autosaved project', err);
        alert(
            'Could not restore your last project, so autosave is off and the stored copy is kept. ' +
                'Reload to try again, or use Restore Defaults to discard it. ' +
                err?.message
        );
    } finally {
        document.body.inert = false;
    }
    document.addEventListener('ss-changed', schedule);
    document.getElementById('ss-projectName')?.addEventListener('input', schedule);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flush();
    });
});
