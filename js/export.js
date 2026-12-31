// Export, backup and template utilities.
// Export renders the whole visible canvas once (background + image canvas snapshot
// + text boxes in z-order) and then splits that snapshot into the full-size image
// and the SoMe formats defined by the guides (9:16, 4:5, 1:1, 3:4, 1.91:1).
import { canvasState, layerState, historyState } from './state.js';
import { restoreState, saveState } from './history.js';
import { getGuideTop } from './guidance.js';

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

function canvasToBytes(canvas) {
    return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
            if (!blob) {
                reject(new Error('Canvas conversion failed'));
                return;
            }
            blob.arrayBuffer().then(function (buf) {
                resolve(new Uint8Array(buf));
            }, reject);
        }, 'image/png');
    });
}

// ============================================================================
// FULL-CANVAS RENDERING (snapshot of everything visible inside the canvas)
// ============================================================================

function parseRotateRad(transform) {
    if (!transform) return 0;
    const m = /rotate\(\s*([-+\d.]+)deg\s*\)/.exec(transform);
    return m ? (parseFloat(m[1]) * Math.PI) / 180 : 0;
}

function renderFullCanvasSync() {
    const W = Math.max(1, Math.round(canvasState.width));
    const H = Math.max(1, Math.round(canvasState.height));

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Background
    const designerCanvas = document.getElementById('ss-designer-canvas');
    const bg =
        designerCanvas && designerCanvas.style.backgroundColor ? designerCanvas.style.backgroundColor : '#ffffff';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Clip to canvas bounds to mirror the designer's overflow:hidden
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();

    // Images: snapshot the live image canvas for pixel-exact results
    const imgCanvas = document.getElementById('ss-image-canvas');
    if (imgCanvas) {
        const srcW = Math.min(imgCanvas.width, W);
        const srcH = Math.min(imgCanvas.height, H);
        ctx.drawImage(imgCanvas, 0, 0, srcW, srcH);
    }

    // Text layers in z-index order (text boxes render above the image canvas)
    const textLayers = layerState.layers
        .filter(function (l) {
            return l.type === 'text' && l.element && l.element.style.display !== 'none';
        })
        .sort(function (a, b) {
            return (a.zIndex || 0) - (b.zIndex || 0);
        });
    for (let i = 0; i < textLayers.length; i++) {
        renderTextBox(ctx, textLayers[i]);
    }

    ctx.restore();

    return canvas;
}

export async function renderFullCanvas() {
    let restore = null;
    if (window.SSImageTransform && typeof window.SSImageTransform.prepareSnapshot === 'function') {
        restore = window.SSImageTransform.prepareSnapshot();
    }
    try {
        return renderFullCanvasSync();
    } finally {
        if (restore) restore();
    }
}

// ============================================================================
// TEXT BOX RENDERING
// ============================================================================

function parseTextBox2Crop(el, cw, ch) {
    const raw = el.dataset.text2Crop;
    if (raw) {
        const m = /^([-\d.]+)\|([-\d.]+)\|([-\d.]+)\|([-\d.]+)$/.exec(String(raw).trim());
        if (m) {
            const x = parseFloat(m[1]);
            const y = parseFloat(m[2]);
            const w = parseFloat(m[3]);
            const h = parseFloat(m[4]);
            if (isFinite(x) && isFinite(y) && isFinite(w) && isFinite(h) && w > 0 && h > 0) {
                return { x: x, y: y, w: w, h: h };
            }
        }
    }
    return { x: 0, y: 0, w: cw, h: ch };
}

function renderTextBox2(ctx, layer) {
    const el = layer.element;
    if (!el || el.style.display === 'none') return;
    const contentEl = el.querySelector && el.querySelector('.ss-text-content');
    if (!contentEl) return;

    const boxWidth = el.offsetWidth || (layer.size && layer.size.width) || 0;
    const boxHeight = el.offsetHeight || (layer.size && layer.size.height) || 0;
    if (boxWidth <= 0 || boxHeight <= 0) return;

    let relLeft = parseInt(el.style.left) || (layer.position && layer.position.left) || 0;
    let relTop = parseInt(el.style.top) || (layer.position && layer.position.top) || 0;
    const padLeft = parseFloat(window.getComputedStyle(el).paddingLeft) || 0;
    const padTop = parseFloat(window.getComputedStyle(el).paddingTop) || 0;
    relLeft += padLeft;
    relTop += padTop;
    let groupRotate = 0;
    if (layer.parentGroup) {
        const groupLayer = layerState.layers.find(function (l) {
            return l.id === layer.parentGroup;
        });
        if (groupLayer && groupLayer.element) {
            relLeft += parseInt(groupLayer.element.style.left) || 0;
            relTop += parseInt(groupLayer.element.style.top) || 0;
            groupRotate = parseRotateRad(groupLayer.element.style.transform || '');
        }
    }
    const ownRotate = parseRotateRad(el.style.transform || '');

    const scaleMatch = /scale\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/.exec(contentEl.style.transform || '');
    const sx = scaleMatch ? parseFloat(scaleMatch[1]) : 1;
    const sy = scaleMatch ? parseFloat(scaleMatch[2]) : 1;
    const contentW = parseFloat(contentEl.style.width) || boxWidth;
    const contentH = parseFloat(contentEl.style.height) || boxHeight;
    if (contentW <= 0 || contentH <= 0) return;

    // Draw the unscaled content to an offscreen canvas, then draw that scaled to
    // the box while clipped, like the on-canvas scale-to-fill / crop.
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.round(contentW));
    off.height = Math.max(1, Math.round(contentH));
    withoutTransforms(contentEl, () => drawDomText(off.getContext('2d'), contentEl, 0, 0));

    // Visible (cropped) region in content/natural coordinates.
    const vr = parseTextBox2Crop(el, contentW, contentH);

    // text2 boxes use a top-left transform origin, so the visible content
    // top-left lands at relLeft/relTop offset by the rotated crop offset.
    const cosO = Math.cos(ownRotate);
    const sinO = Math.sin(ownRotate);
    const visLeft = relLeft + (vr.x * sx * cosO - vr.y * sy * sinO);
    const visTop = relTop + (vr.x * sx * sinO + vr.y * sy * cosO);
    const centerX = relLeft + boxWidth / 2;
    const centerY = relTop + boxHeight / 2;
    ctx.save();
    if (groupRotate) {
        ctx.translate(centerX, centerY);
        ctx.rotate(groupRotate);
        ctx.translate(-centerX, -centerY);
    }
    if (ownRotate) {
        ctx.translate(visLeft, visTop);
        ctx.rotate(ownRotate);
        ctx.translate(-visLeft, -visTop);
    }
    ctx.beginPath();
    ctx.rect(visLeft, visTop, boxWidth, boxHeight);
    ctx.clip();
    ctx.drawImage(off, vr.x, vr.y, vr.w, vr.h, visLeft, visTop, boxWidth, boxHeight);
    ctx.restore();
}

// Draws the text under root where the browser put it: same line breaks, spacing
// and baselines as on screen. originX/originY is where root's border box goes.
// Transforms must be off (see withoutTransforms) so the rects are unscaled.
function drawDomText(ctx, root, originX, originY) {
    const box = root.getBoundingClientRect();
    const graphemes = new Intl.Segmenter();
    const range = document.createRange();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (parent.closest('.ss-resize-handles')) continue;
        const cs = window.getComputedStyle(parent);
        // Underline and strike-through are not inherited, so collect them upwards.
        let decoration = '';
        for (let el = parent; el; el = el === root ? null : el.parentElement) {
            decoration += window.getComputedStyle(el).textDecorationLine;
        }

        // One piece per word and line; spaces are their own pieces. A canvas without
        // letterSpacing (Safari before 18.4) needs every letter placed on its own.
        const perLetter = cs.letterSpacing !== 'normal' && !('letterSpacing' in ctx);
        const pieces = [];
        let piece = null;
        for (const { segment, index } of graphemes.segment(node.data)) {
            range.setStart(node, index);
            range.setEnd(node, index + segment.length);
            const rect = [...range.getClientRects()].filter(r => r.width > 0).pop();
            if (!rect) {
                piece = null;
                continue;
            }
            const space = /^\s+$/.test(segment);
            if (piece && !perLetter && !space && !piece.space && Math.abs(rect.top - piece.top) < 1) {
                piece.text += segment;
                piece.left = Math.min(piece.left, rect.left);
                piece.right = Math.max(piece.right, rect.right);
            } else {
                piece = { text: segment, space, left: rect.left, right: rect.right, top: rect.top };
                pieces.push(piece);
            }
        }

        ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
        ctx.fillStyle = cs.color;
        ctx.strokeStyle = cs.color;
        const size = parseFloat(cs.fontSize);
        ctx.lineWidth = Math.max(1, size / 16);
        const ascent = ctx.measureText('x').fontBoundingBoxAscent;
        for (const p of pieces) {
            const x = originX + p.left - box.left;
            const y = originY + p.top - box.top + ascent;
            let text = p.text;
            if (cs.textTransform === 'uppercase') text = text.toUpperCase();
            else if (cs.textTransform === 'lowercase') text = text.toLowerCase();
            else if (cs.textTransform === 'capitalize') text = text.charAt(0).toUpperCase() + text.slice(1);
            if (!p.space) ctx.fillText(text, x, y);
            const lines = [];
            if (decoration.includes('underline')) lines.push(y + 2);
            if (decoration.includes('line-through')) lines.push(y - size * 0.3);
            for (const lineY of lines) {
                ctx.beginPath();
                ctx.moveTo(x, lineY);
                ctx.lineTo(x + p.right - p.left, lineY);
                ctx.stroke();
            }
        }
    }
    ctx.letterSpacing = '0px';
}

// Runs measure() with every transform on el and its ancestors switched off, then
// puts them back. Nothing is repainted in between.
function withoutTransforms(el, measure) {
    const off = [];
    for (let node = el; node; node = node.parentElement) {
        if (window.getComputedStyle(node).transform === 'none') continue;
        off.push([node, node.style.getPropertyValue('transform'), node.style.getPropertyPriority('transform')]);
        node.style.setProperty('transform', 'none', 'important');
    }
    try {
        return measure();
    } finally {
        for (const [node, value, priority] of off) node.style.setProperty('transform', value, priority);
    }
}

function renderTextBox(ctx, layer) {
    const el = layer.element;
    if (!el || el.style.display === 'none') return;
    if (layer.isText2 || (el.classList && el.classList.contains('ss-text2-element'))) {
        renderTextBox2(ctx, layer);
        return;
    }
    const boxWidth = el.offsetWidth;
    const boxHeight = el.offsetHeight;

    let relLeft = parseInt(el.style.left) || (layer.position && layer.position.left) || 0;
    let relTop = parseInt(el.style.top) || (layer.position && layer.position.top) || 0;
    let groupRotate = 0;
    if (layer.parentGroup) {
        const groupLayer = layerState.layers.find(function (l) {
            return l.id === layer.parentGroup;
        });
        if (groupLayer && groupLayer.element) {
            relLeft += parseInt(groupLayer.element.style.left) || 0;
            relTop += parseInt(groupLayer.element.style.top) || 0;
            groupRotate = parseRotateRad(groupLayer.element.style.transform || '');
        }
    }
    const ownRotate = parseRotateRad(el.style.transform || '');
    const centerX = relLeft + boxWidth / 2;
    const centerY = relTop + boxHeight / 2;

    ctx.save();
    for (const angle of [groupRotate, ownRotate]) {
        if (!angle) continue;
        ctx.translate(centerX, centerY);
        ctx.rotate(angle);
        ctx.translate(-centerX, -centerY);
    }
    withoutTransforms(el, () => drawDomText(ctx, el, relLeft, relTop));
    ctx.restore();
}

// ============================================================================
// ZIP WRITER (Stored, no compression, UTF-8 names)
// ============================================================================

var CRC_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[n] = c >>> 0;
    }
    return table;
})();

function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
        crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
    const year = Math.max(1980, date.getFullYear());
    const time = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)) & 0xffff;
    const dateBits = (((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff;
    return { time: time, date: dateBits };
}

function makeZip(files) {
    const encoder = new TextEncoder();
    const now = new Date();
    const dt = dosDateTime(now);

    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (let f = 0; f < files.length; f++) {
        const file = files[f];
        const nameBytes = encoder.encode(file.name);
        const data = file.data || new Uint8Array(0);
        const crc = crc32(data);

        const local = new DataView(new ArrayBuffer(30));
        local.setUint32(0, 0x04034b50, true);
        local.setUint16(4, 20, true);
        local.setUint16(6, 0x0800, true); // UTF-8 flag
        local.setUint16(8, 0, true); // stored
        local.setUint16(10, dt.time, true);
        local.setUint16(12, dt.date, true);
        local.setUint32(14, crc, true);
        local.setUint32(18, data.length, true);
        local.setUint32(22, data.length, true);
        local.setUint16(26, nameBytes.length, true);
        local.setUint16(28, 0, true);
        localParts.push(new Uint8Array(local.buffer), nameBytes, data);

        const central = new DataView(new ArrayBuffer(46));
        central.setUint32(0, 0x02014b50, true);
        central.setUint16(4, 20, true);
        central.setUint16(6, 20, true);
        central.setUint16(8, 0x0800, true);
        central.setUint16(10, 0, true);
        central.setUint16(12, dt.time, true);
        central.setUint16(14, dt.date, true);
        central.setUint32(16, crc, true);
        central.setUint32(20, data.length, true);
        central.setUint32(24, data.length, true);
        central.setUint16(28, nameBytes.length, true);
        central.setUint16(30, 0, true);
        central.setUint16(32, 0, true);
        central.setUint16(34, 0, true);
        central.setUint16(36, 0, true);
        central.setUint32(38, 0, true);
        central.setUint32(42, offset, true);
        centralParts.push(new Uint8Array(central.buffer), nameBytes);

        offset += 30 + nameBytes.length + data.length;
    }

    const centralStart = offset;
    let centralSize = 0;
    for (let i = 0; i < centralParts.length; i++) centralSize += centralParts[i].length;

    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054b50, true);
    eocd.setUint16(4, 0, true);
    eocd.setUint16(6, 0, true);
    eocd.setUint16(8, files.length, true);
    eocd.setUint16(10, files.length, true);
    eocd.setUint32(12, centralSize, true);
    eocd.setUint32(16, centralStart, true);
    eocd.setUint16(20, 0, true);

    const all = localParts.concat(centralParts);
    let total = 22;
    for (let i = 0; i < all.length; i++) total += all[i].length;

    const out = new Uint8Array(total);
    let pos = 0;
    for (let i = 0; i < all.length; i++) {
        out.set(all[i], pos);
        pos += all[i].length;
    }
    out.set(new Uint8Array(eocd.buffer), pos);

    return new Blob([out], { type: 'application/zip' });
}

// ============================================================================
// EXPORT
// ============================================================================

export const FORMATS = [
    { folder: '9-16 Stories', w: 1080, h: 1920 },
    { folder: '4-5 Post', w: 1080, h: 1350, guide: 'portrait' },
    { folder: '1-1 Square', w: 1080, h: 1080, guide: 'square' },
    { folder: '3-4 Post', w: 1080, h: 1440, guide: 'tall' },
    { folder: '1.91-1 Wide', w: 1080, h: 566, guide: 'landscape' }
];

// One PNG per slide in one format, cut from a full canvas render.
async function cropSlides(full, fmt) {
    const sections = Math.max(1, canvasState.sections || 1);
    const files = [];
    for (let s = 0; s < sections; s++) {
        const crop = document.createElement('canvas');
        crop.width = fmt.w;
        crop.height = fmt.h;
        const cctx = crop.getContext('2d');
        const sx = s * 1080;
        const sy = fmt.guide ? getGuideTop(fmt.guide) : 0; // where the guides sit
        cctx.drawImage(full, sx, sy, 1080, fmt.h, 0, 0, fmt.w, fmt.h);
        files.push({ name: 'slide_' + (s + 1) + '.png', data: await canvasToBytes(crop) });
    }
    return files;
}

// The slides in one format as image files, for the phone's share sheet.
export async function exportSlideFiles(fmt) {
    const files = await cropSlides(await renderFullCanvas(), fmt);
    return files.map(f => new File([f.data], f.name, { type: 'image/png' }));
}

export async function exportCanvasZip(filename) {
    filename = filename || 'slide_export_' + Date.now() + '.zip';

    // Render the whole canvas once, then crop from that snapshot so content
    // overlapping section borders is split exactly as it appears.
    const full = await renderFullCanvas();

    const sections = Math.max(1, canvasState.sections || 1);

    const files = [];
    files.push({ name: 'fullsize.png', data: await canvasToBytes(full) });

    for (const fmt of FORMATS) {
        files.push({ name: fmt.folder + '/', data: new Uint8Array(0) });
        for (const slide of await cropSlides(full, fmt)) {
            files.push({ name: fmt.folder + '/' + slide.name, data: slide.data });
        }
    }

    const zip = makeZip(files);
    downloadBlob(zip, filename);
    console.log('Exported ZIP with', files.length, 'entries:', filename);
    return { sections: sections, files: files.length, filename: filename };
}

// The current project in the same shape undo history uses, which is what
// restoreState() reads: text rotation, size and per-line styles included.
function currentSnapshot() {
    saveState(); // adds nothing when the top of the stack is already current
    const { images, ...snapshot } = historyState.undoStack[historyState.undoStack.length - 1];
    return snapshot;
}

// Backup: download JSON of current state, uploaded images included. Format 1.1
// added `images`; a file without it (1.0) still loads and leaves images alone.
export function buildProject(snapshot = currentSnapshot()) {
    return {
        version: '1.1',
        ...snapshot,
        images: window.SSImageTransform?.exportImages?.() ?? []
    };
}

export function downloadBackup(filename) {
    filename = filename || 'slide_backup_' + Date.now() + '.json';
    const exportState = {
        ...buildProject(),
        // Image bitmaps cannot be written to JSON, so history goes without them.
        history: {
            undoStack: (historyState.undoStack || []).map(({ images, ...rest }) => rest),
            redoStack: (historyState.redoStack || []).map(({ images, ...rest }) => rest)
        }
    };
    const blob = new Blob([JSON.stringify(exportState, null, 2)], { type: 'application/json' });
    downloadBlob(blob, filename);
}

// A template is a project file without the uploaded images, so loading one
// keeps the images already on the canvas.
export function saveTemplate(filename) {
    const json = JSON.stringify({ version: '1.1', ...currentSnapshot() }, null, 2);
    downloadBlob(new Blob([json], { type: 'application/json' }), filename || 'slide_template_' + Date.now() + '.json');
}

// Replace the current project with a saved one, as one undo step. Throws and
// leaves the work as it was if it cannot be read.
export async function loadProject({ images, ...json }) {
    const decoded = images && (await window.SSImageTransform.decodeImages(images));
    saveState();
    const current = historyState.undoStack[historyState.undoStack.length - 1];
    try {
        restoreState({ ...json, images: decoded });
    } catch (err) {
        restoreState(current); // half-restored: put the work back
        throw err;
    }
    saveState(); // so loading can be undone
}

export function loadBackupFromFile(file) {
    return new Promise(function (resolve, reject) {
        const reader = new FileReader();
        reader.onload = async function (ev) {
            try {
                await loadProject(JSON.parse(ev.target.result));
                resolve();
            } catch (err) {
                reject(err);
            }
        };
        reader.onerror = reject;
        reader.readAsText(file);
    });
}

// Open file dialog to load a backup JSON and restore it
export function openLoadBackupDialog() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.addEventListener('change', function (e) {
        const file = input.files && input.files[0];
        if (!file) return;
        loadBackupFromFile(file)
            .then(function () {
                console.log('Backup loaded');
            })
            .catch(function (err) {
                console.error('Failed to load backup', err);
                alert('Could not load the backup: ' + err.message);
            });
    });
    input.click();
}
