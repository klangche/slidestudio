// Arrow-key movement of the selected layer.
import { layerState, canvasState, magnetState } from './state.js';
import { snapElementAt, snapReset } from './guidance.js';
import { saveState, undo, redo } from './history.js';

// Keyboard movement state
let keyboardMoveState = {
    active: false,
    interval: null,
    acceleration: false,
    accelerationTimeout: null,
    baseSpeed: 1,
    acceleratedSpeed: 2
};

// Undo rebuilds the layers, so it has to wait until a drag is over.
let pointerIsDown = false;

// Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z and Ctrl+Y redo. Text fields and the
// text editor keep the browser's own undo.
function handleHistoryShortcut(e) {
    if (pointerIsDown) return;
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    const isRedo = key === 'y' || (key === 'z' && e.shiftKey);
    if (!isRedo && key !== 'z') return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) return;
    if (document.getElementById('ss-text2Popup')?.style.display === 'flex') return;

    e.preventDefault();
    if (isRedo) redo();
    else undo();
}

export function initializeKeyboardMovement() {
    document.addEventListener('keydown', handleHistoryShortcut);
    window.addEventListener('pointerdown', () => (pointerIsDown = true), true);
    ['pointerup', 'pointercancel'].forEach(type => window.addEventListener(type, () => (pointerIsDown = false), true));
    // Without capture: only the window losing focus, not a text box inside it.
    window.addEventListener('blur', () => (pointerIsDown = false));
    document.addEventListener('keydown', function (e) {
        if (!layerState.selectedLayer) return;

        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
            return;
        }

        const key = e.key;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
            e.preventDefault();
            moveSelectedLayerWithKeyboard(key);
        }
    });
}

function moveSelectedLayerWithKeyboard(key) {
    const element = layerState.selectedLayer;
    const currentLeft = parseInt(element.style.left) || 0;
    const currentTop = parseInt(element.style.top) || 0;

    let newLeft = currentLeft;
    let newTop = currentTop;
    const moveAmount = 1;

    switch (key) {
        case 'ArrowUp':
            newTop -= moveAmount;
            break;
        case 'ArrowDown':
            newTop += moveAmount;
            break;
        case 'ArrowLeft':
            newLeft -= moveAmount;
            break;
        case 'ArrowRight':
            newLeft += moveAmount;
            break;
    }

    const elementRect = element.getBoundingClientRect();
    const minX = 0;
    const minY = 0;
    const maxX = canvasState.width - element.offsetWidth;
    const maxY = canvasState.height - element.offsetHeight;

    newLeft = Math.max(minX, Math.min(maxX, newLeft));
    newTop = Math.max(minY, Math.min(maxY, newTop));

    // Always apply magnet snapping when active
    if (magnetState.active) {
        snapReset();
        const snapped = snapElementAt(newLeft, newTop, element);
        newLeft = snapped.x;
        newTop = snapped.y;
    }

    element.style.left = newLeft + 'px';
    element.style.top = newTop + 'px';

    const layerIndex = layerState.layers.findIndex(function (layer) {
        return layer.element === element;
    });
    if (layerIndex !== -1) {
        layerState.layers[layerIndex].position = { left: newLeft, top: newTop };
    }

    saveState();
}
