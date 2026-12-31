// Touch support for the canvas: one finger acts as the mouse, so images, handles
// and text can be moved, resized, rotated and tapped, and empty canvas scrolls. Two fingers stay with zoom.js.

const TAP_SLOP = 10;
const DOUBLE_TAP_MS = 350;
const PANNABLE = '#ss-image-canvas, #ss-designer-canvas, #ss-canvasScroll, #ss-canvasContainer';

let lastTap = { time: 0, x: 0, y: 0 };

function send(target, type, touch) {
    // A handle redrawn during the drag leaves the document; its events must not get lost.
    (target.isConnected ? target : document).dispatchEvent(
        new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: touch.clientX,
            clientY: touch.clientY,
            button: 0
        })
    );
}

function onTouchStart(e) {
    const target = e.target;
    if (e.touches.length !== 1 || target.closest('input, textarea, [contenteditable="true"]')) return;
    e.preventDefault(); // no page scroll, and no second set of mouse events from the browser

    const start = e.touches[0];
    let last = start;
    let previous = start;
    let moved = false;
    let done = false;
    send(target, 'mousedown', start);

    // A finger on empty canvas scrolls it. The mousedown above has just settled whether an image was hit.
    const pane = e.currentTarget;
    const pans = target.matches(PANNABLE) && !window.SSImageTransform?.hasSelectedImage();

    const finish = () => {
        done = true;
        send(target, 'mouseup', last);
        target.removeEventListener('touchmove', onMove);
        target.removeEventListener('touchend', onEnd);
        target.removeEventListener('touchcancel', onEnd);
    };
    const onMove = ev => {
        if (done) return;
        if (ev.touches.length > 1) return finish(); // a pinch starts
        last = ev.touches[0];
        if (Math.hypot(last.clientX - start.clientX, last.clientY - start.clientY) > TAP_SLOP) moved = true;
        // Small jitter in a tap must not nudge the object.
        if (moved) send(target, 'mousemove', last);
        if (moved && pans) {
            pane.scrollLeft -= last.clientX - previous.clientX;
            pane.scrollTop -= last.clientY - previous.clientY;
        }
        previous = last;
        ev.preventDefault();
    };
    const onEnd = ev => {
        if (done) return;
        finish();
        if (moved || ev.type === 'touchcancel') return;
        send(target, 'click', last);
        const isSecond =
            ev.timeStamp - lastTap.time < DOUBLE_TAP_MS &&
            Math.hypot(last.clientX - lastTap.x, last.clientY - lastTap.y) < 3 * TAP_SLOP;
        if (isSecond) {
            // The first tap may have put handles on top of the text, so look beneath them.
            const text = document
                .elementsFromPoint(last.clientX, last.clientY)
                .find(el => el.classList.contains('ss-text2-element'));
            send(text || target, 'dblclick', last);
        }
        lastTap = { time: isSecond ? 0 : ev.timeStamp, x: last.clientX, y: last.clientY };
    };
    target.addEventListener('touchmove', onMove, { passive: false });
    target.addEventListener('touchend', onEnd);
    target.addEventListener('touchcancel', onEnd);
}

const container = document.getElementById('ss-canvasContainer');
if (container) {
    container.addEventListener('touchstart', onTouchStart, { passive: false });

    // Handles live inside the zoomed canvas. CSS needs the zoom to keep them finger sized.
    new MutationObserver(() => {
        const canvas = document.getElementById('ss-designer-canvas');
        const scale = canvas && canvas.style.transform.match(/scale\(([^)]+)\)/);
        if (scale && container.style.getPropertyValue('--ss-zoom') !== scale[1]) {
            container.style.setProperty('--ss-zoom', scale[1]);
        }
    }).observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
}
