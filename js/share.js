// Saving on a phone: pick a format, then hand the slides to the share sheet, where
// "Save Images" puts them in Photos. Two taps, because a browser only opens the
// share sheet right after a tap and rendering can take longer than it allows.
import { FORMATS, exportSlideFiles } from './export.js';

export function canShareImages() {
    const probe = new File([''], 'probe.png', { type: 'image/png' });
    return (
        window.matchMedia('(pointer: coarse)').matches && !!navigator.canShare && navigator.canShare({ files: [probe] })
    );
}

function button(label, onClick) {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    el.addEventListener('click', onClick);
    return el;
}

export function openShareDialog(downloadZip) {
    const dialog = document.createElement('dialog');
    dialog.className = 'ss-share-dialog';
    const title = document.createElement('h2');
    title.textContent = 'Save slides';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'Pick a format.';
    const list = document.createElement('div');
    const save = button('Save images', null);
    save.hidden = true;

    let files = [];
    let latest = 0;
    save.addEventListener('click', async () => {
        try {
            await navigator.share({ files });
            dialog.close();
        } catch (err) {
            // AbortError: the person closed the share sheet.
            if (err.name !== 'AbortError') status.textContent = 'Could not share. Download the ZIP instead.';
        }
    });

    for (const fmt of FORMATS) {
        list.appendChild(
            button(fmt.folder.replace('-', ':'), async () => {
                const request = ++latest;
                save.hidden = true;
                status.textContent = 'Preparing…';
                try {
                    const prepared = await exportSlideFiles(fmt);
                    if (request !== latest) return;
                    files = prepared;
                    save.textContent = files.length === 1 ? 'Save 1 image' : `Save ${files.length} images`;
                    save.hidden = false;
                    status.textContent = `${fmt.folder.replace('-', ':')} is ready.`;
                } catch (err) {
                    console.error('Export failed:', err);
                    status.textContent = 'Export failed: ' + err.message;
                }
            })
        );
    }

    const zip = button('Download ZIP (all formats)', () => {
        dialog.close();
        downloadZip();
    });
    dialog.append(
        title,
        list,
        status,
        save,
        zip,
        button('Close', () => dialog.close())
    );
    dialog.addEventListener('close', () => dialog.remove());
    document.body.appendChild(dialog);
    dialog.showModal();
}
