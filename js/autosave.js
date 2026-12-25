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
let active = false; // off until the stored project is back, so it is not overwritten

function store(mode, action) {
    return new Promise(function (resolve, reject) {
        const open = indexedDB.open(DB, 1);
        open.onupgradeneeded = () => open.result.createObjectStore(STORE);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction(STORE, mode);
            const request = action(tx.objectStore(STORE));
            tx.oncomplete = () => {
                db.close();
                resolve(request.result);
            };
            tx.onabort = () => {
                db.close();
                reject(tx.error);
            };
        };
    });
}

function save() {
    clearTimeout(timer);
    timer = null;
    const text = document.getElementById('ss-projectName')?.textContent ?? '';
    const name = text === placeholder ? '' : text;
    const project = { ...buildProject(), name };
    return store('readwrite', s => s.put(project, 'current')).catch(err => console.error('Autosave failed', err));
}

function schedule() {
    if (!active) return;
    clearTimeout(timer);
    timer = setTimeout(save, DELAY);
}

// Forget the stored project and stop saving (Restore Defaults).
window.clearAutosave = function () {
    active = false;
    clearTimeout(timer);
    return store('readwrite', s => s.delete('current'));
};

async function restore() {
    const project = await store('readonly', s => s.get('current'));
    if (!project) return;
    try {
        await loadProject(project);
    } catch (err) {
        // Keep the copy that failed, the next change would overwrite it.
        await store('readwrite', s => s.put(project, 'broken'));
        throw err;
    }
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
    try {
        await restore();
    } catch (err) {
        console.error('Could not restore the autosaved project', err);
        alert('Could not restore your last project: ' + err.message);
    }
    active = true;
    document.addEventListener('ss-changed', schedule);
    document.getElementById('ss-projectName')?.addEventListener('input', schedule);
    // Closing or switching away: write what is still waiting.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden' && timer) save();
    });
});
