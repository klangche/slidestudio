// Phones: a swipeable bottom row with the tools for whatever is selected. Each entry
// presses the matching sidebar button, so both places always do the same thing.

const TOOLS = [
    ['ss-replaceImageBtn', 'Replace'],
    ['ss-duplicateImageBtn', 'Duplicate'],
    ['ss-deleteImageBtn', 'Delete'],
    ['ss-flipHorizontalBtn', 'Flip'],
    ['ss-flipVerticalBtn', 'Flip up'],
    ['ss-polaroidFrameBtn', 'Polaroid'],
    ['ss-dropShadowBtn', 'Shadow'],
    ['ss-grayscaleBtn', 'B & W'],
    ['ss-lockImageBtn', 'Lock'],
    ['ss-moveToTopBtn', 'To front'],
    ['ss-moveUpBtn', 'Forward'],
    ['ss-moveDownBtn', 'Back'],
    ['ss-moveToBottomBtn', 'To back']
];

const bar = document.createElement('div');
bar.id = 'ss-phoneToolbar';
bar.setAttribute('role', 'toolbar');
bar.setAttribute('aria-label', 'Tools for the selection');
bar.hidden = true;

function selectedType() {
    if (window.SSImageTransform?.hasSelectedImage()) return 'image';
    return document.querySelector('.ss-text2-element.selected') ? 'text' : null;
}

function item(label, icon, onClick) {
    const el = document.createElement('button');
    el.type = 'button';
    el.innerHTML = icon;
    el.append(Object.assign(document.createElement('span'), { textContent: label }));
    el.addEventListener('click', onClick);
    return el;
}

let shown = '';

function render() {
    const type = selectedType();
    const items = [];
    if (type === 'text') {
        const text = document.querySelector('.ss-text2-element.selected');
        items.push({
            label: 'Edit text',
            icon: '<b aria-hidden="true">Aa</b>',
            press: () => text.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
        });
    }
    if (type) {
        for (const [id, label] of TOOLS) {
            const source = document.getElementById(id);
            if (!source || source.disabled || source.classList.contains('ss-disabled')) continue;
            const on = source.classList.contains('ss-active') || (label === 'Lock' && source.style.color !== '');
            items.push({ label, icon: source.innerHTML, on, press: () => source.click() });
        }
    }

    // Rebuild only on a change, so the row keeps its swipe position.
    const key = type + items.map(i => i.label + i.on).join();
    if (key !== shown || type === 'text') {
        const scroll = bar.scrollLeft;
        bar.replaceChildren(
            ...items.map(i => {
                const el = item(i.label, i.icon, i.press);
                if (i.on) el.setAttribute('aria-pressed', 'true');
                return el;
            })
        );
        bar.scrollLeft = scroll;
        shown = key;
    }
    bar.hidden = !items.length;
}

let queued = false;
function refresh() {
    if (queued) return;
    queued = true;
    // After the handlers of this event have settled the selection.
    setTimeout(() => {
        queued = false;
        render();
    }, 0);
}

document.body.appendChild(bar);
for (const type of ['click', 'mouseup', 'pointerup', 'touchend', 'keyup']) {
    document.addEventListener(type, refresh, true);
}
const sidebar = document.getElementById('ss-sidebar');
if (sidebar) {
    new MutationObserver(refresh).observe(sidebar, {
        subtree: true,
        attributes: true,
        attributeFilter: ['disabled', 'class', 'style']
    });
}
