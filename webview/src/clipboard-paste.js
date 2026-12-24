/**
 * Pasting and dropping for the Vetch SVG editor (copied to helper/clipboard-paste.js; see patch.js and
 * copy-paste-hoc.jsx). Besides shapes copied in Vetch, images (PNG, JPEG, GIF, WebP, ...) and SVGs from outside can
 * be pasted or dropped in:
 *   Ctrl+V: what's pasted follows the cursor, half see-through, until a click on the canvas places it (Enter places it
 *     where it is, Escape cancels).
 *   The Paste button and dropping files: what's pasted is placed at the center of the view right away.
 * Shapes copied in Vetch paste in place, as before.
 *
 * Ctrl+V doesn't paste on its own key press: it waits for the browser's paste event, which carries the clipboard
 * (images included). In VS Code that event comes from VS Code's Paste command, a moment after the key press. If it
 * never comes, the clipboard is read another way.
 */
import paper from '@scratch/paper';

import {getGuideLayer} from './layer';
import {ensureClockwise, scaleWithStrokes} from './math';
import {stitchSplitPoints} from './point-tools';

// How long Ctrl+V waits for the paste event before reading the clipboard itself
const PASTE_EVENT_WAIT = 500;
// After reading it itself, a paste event that comes late is ignored for this long, so one Ctrl+V pastes once
const LATE_PASTE_EVENT_WINDOW = 2000;
// A paste event this soon after one that already pasted is for the same paste. On macOS, while VS Code thinks the
// editor doesn't have the focus, Cmd+V reaches the editor twice: through the Edit menu, sometimes before the key
// press itself, and through VS Code's Paste command.
const SAME_PASTE_WINDOW = 1000;
// Copying writes to the clipboard again when VS Code sends its own copy event this soon after
const COPY_EVENT_WINDOW = 1000;
// The editor shows the image at twice its size, so an image pixel is 2 editor units (100% zoom shows it pixel for pixel)
const EDITOR_UNITS_PER_PIXEL = 2;
// Files dropped from VS Code's Explorer are read by the extension; this many at most
const MAX_DROPPED_FILES = 20;

const IMAGE_TYPES = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    avif: 'image/avif',
    svg: 'image/svg+xml'
};
const URI_LIST_TYPES = ['application/vnd.code.uri-list', 'text/uri-list'];

// ── Reading the clipboard and dropped files ──

const extensionOf = name => {
    const match = /\.([a-z0-9]+)$/i.exec(name || '');
    return match ? match[1].toLowerCase() : '';
};

// 'svg', 'image' or null for a file
const kindOfFile = file => {
    const type = (file.type || IMAGE_TYPES[extensionOf(file.name)] || '').toLowerCase();
    if (type === 'image/svg+xml') return 'svg';
    if (type.startsWith('image/')) return 'image';
    return null;
};

const looksLikeSvg = text => {
    if (typeof text !== 'string') return false;
    const trimmed = text.trim();
    return trimmed.startsWith('<') && /<svg[\s>]/i.test(trimmed) && /<\/svg\s*>|\/>\s*(<!--[\s\S]*?-->\s*)*$/i.test(trimmed);
};

const parseVetchItems = text => {
    if (typeof text !== 'string' || !text.includes('vetch-clipboard')) return null;
    try {
        const data = JSON.parse(text);
        if (data && data.type === 'vetch-clipboard' && Array.isArray(data.items) && data.items.length > 0) {
            return data.items;
        }
    } catch (e) {
        // Not Vetch's
    }
    return null;
};

// What a paste event (or a drop) carries: {text, files, svgTexts}
const readDataTransfer = dataTransfer => {
    if (!dataTransfer) return {text: '', files: [], svgTexts: []};
    const files = [...(dataTransfer.files || [])];
    if (files.length === 0 && dataTransfer.items) {
        for (const item of dataTransfer.items) {
            if (item.kind === 'file') {
                const file = item.getAsFile();
                if (file) files.push(file);
            }
        }
    }
    const svgTexts = [];
    const svgData = dataTransfer.getData('image/svg+xml');
    if (svgData) svgTexts.push(svgData);
    return {text: dataTransfer.getData('text/plain'), files, svgTexts};
};

// The same, read with the asynchronous clipboard API (for the Paste button, when there's no paste event)
const readClipboardApi = async () => {
    const data = {text: '', files: [], svgTexts: []};
    if (!navigator.clipboard) return data;
    try {
        for (const item of await navigator.clipboard.read()) {
            for (const type of item.types) {
                if (type === 'text/plain') {
                    data.text = await (await item.getType(type)).text();
                } else if (type === 'image/svg+xml') {
                    data.svgTexts.push(await (await item.getType(type)).text());
                } else if (type.startsWith('image/')) {
                    const blob = await item.getType(type);
                    data.files.push(new File([blob], `clipboard.${type.split('/')[1]}`, {type}));
                }
            }
        }
    } catch (e) {
        // Reading images may not be allowed; text usually is
        try {
            data.text = await navigator.clipboard.readText();
        } catch (e2) {
            // Nothing to read
        }
    }
    return data;
};

// Files dropped from VS Code's Explorer come as links, which only the extension can read
let nextRequestId = 0;
const pendingReads = new Map();
window.addEventListener('message', event => {
    const message = event.data;
    if (!message || message.type !== 'readFiles' || !pendingReads.has(message.id)) return;
    pendingReads.get(message.id)(message.files || []);
    pendingReads.delete(message.id);
});

const base64ToBytes = base64 => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
};

const readLinkedFiles = uris => {
    if (!window.vscode || uris.length === 0) return Promise.resolve([]);
    return new Promise(resolve => {
        const id = nextRequestId++;
        pendingReads.set(id, files => resolve(files.map(file =>
            new File([base64ToBytes(file.data)], file.name, {type: file.mime}))));
        window.vscode.postMessage({type: 'readFiles', id, uris: uris.slice(0, MAX_DROPPED_FILES)});
    });
};

const readUriList = dataTransfer => {
    for (const type of URI_LIST_TYPES) {
        const list = dataTransfer.getData(type);
        if (list) {
            return list.split(/\r?\n/).map(line => line.trim())
                .filter(line => line && !line.startsWith('#') && IMAGE_TYPES[extensionOf(line.split(/[?#]/)[0])]);
        }
    }
    return [];
};

const canDrop = dataTransfer => !!dataTransfer &&
    [...dataTransfer.types].some(type => type === 'Files' || URI_LIST_TYPES.includes(type));

// ── Turning images and SVGs into shapes ──

const readAsDataUrl = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
});

const whenLoaded = raster => new Promise(resolve => {
    if (raster.loaded) {
        resolve(true);
        return;
    }
    raster.onLoad = () => resolve(true);
    raster.onError = () => resolve(false);
});

const imageToItem = async blob => {
    const dataUrl = await readAsDataUrl(blob);
    // Kept as the file's own data (a JPEG stays a JPEG in the SVG)
    const raster = new paper.Raster({source: dataUrl, insert: false});
    if (!await whenLoaded(raster) || !raster.width || !raster.height) return null;
    raster.scale(EDITOR_UNITS_PER_PIXEL);
    return raster;
};

// Like scratch-paint's own SVG import (paper-canvas.jsx), without moving anything into place
const svgToItem = async svg => {
    svg = svg.trim();
    svg = svg.split(/<\s*svg:/).join('<');
    svg = svg.split(/<\/\s*svg:/).join('</');
    const svgAttrs = svg.match(/<svg [^>]*>/);
    if (svgAttrs && svgAttrs[0].indexOf('xmlns=') === -1) {
        svg = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
    }
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    if (parsed.getElementsByTagName('parsererror').length > 0 ||
        parsed.documentElement.nodeName.toLowerCase() !== 'svg') {
        return null;
    }

    let item = await new Promise(resolve => {
        try {
            paper.project.importSVG(svg, {
                expandShapes: true,
                insert: false,
                onLoad: resolve,
                onError: () => resolve(null)
            });
        } catch (e) {
            resolve(null);
        }
    });
    if (!item) return null;
    // Images in the SVG are placed once they've loaded
    await Promise.all(item.getItems({class: paper.Raster}).map(whenLoaded));

    // The SVG's own clipping to its size (Vetch has no artboard to clip to)
    if (item.clipped) {
        for (const child of item.children) {
            if (child.isClipMask()) {
                child.remove();
                break;
            }
        }
        item.clipped = false;
    }
    if (item instanceof paper.Group && item.children.length === 1) {
        item = item.reduce();
    }
    if (!item || item.bounds.width + item.bounds.height === 0) return null;
    stitchSplitPoints(item);
    ensureClockwise(item);
    scaleWithStrokes(item, EDITOR_UNITS_PER_PIXEL, new paper.Point());
    return item;
};

const loadExternalItems = async data => {
    const svgTexts = [...data.svgTexts];
    const items = [];
    for (const file of data.files) {
        const kind = kindOfFile(file);
        try {
            if (kind === 'svg') {
                svgTexts.push(await file.text());
            } else if (kind === 'image') {
                items.push(await imageToItem(file));
            }
        } catch (e) {
            // An image the browser can't read
        }
    }
    for (const svg of svgTexts) {
        items.push(await svgToItem(svg));
    }
    return items.filter(Boolean);
};

// ── Placing what's pasted ──

// The point of the editor under the cursor, or null if the cursor hasn't been over the canvas
let lastPointer = null;
const trackPointer = event => {
    lastPointer = {x: event.clientX, y: event.clientY};
};

const pointUnderCursor = () => {
    const canvas = paper.view && paper.view.element;
    if (!lastPointer || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (lastPointer.x < rect.left || lastPointer.x > rect.right ||
        lastPointer.y < rect.top || lastPointer.y > rect.bottom) {
        return null;
    }
    return paper.view.viewToProject(new paper.Point(lastPointer.x - rect.left, lastPointer.y - rect.top));
};

// What's following the cursor after Ctrl+V: {item, opacity, items, stop}
let floating = null;

const cancelFloating = () => {
    if (!floating) return;
    const {item, stop} = floating;
    floating = null;
    stop();
    item.remove();
};

// Hooks from the copy-paste HOCs (scratch-paint has two: the keyboard shortcuts' and the select tool bar's)
const registered = [];
const getHooks = () => registered[0] || null;

// Put the items in the drawing, selected, with one undo step
const commit = items => {
    const hooks = getHooks();
    if (!hooks) return;
    hooks.clearSelection();
    const layer = paper.project.activeLayer;
    for (const item of items) {
        layer.addChild(item);
        item.selected = true;
    }
    hooks.onPlaced();
};

// Center an item on a point. An image's corner goes on a whole pixel of the SVG, so it isn't drawn blurry.
const centerOn = (item, point) => {
    item.position = point;
    if (item instanceof paper.Raster) {
        const corner = item.bounds.topLeft;
        const snapped = corner.divide(EDITOR_UNITS_PER_PIXEL).round().multiply(EDITOR_UNITS_PER_PIXEL);
        item.translate(snapped.subtract(corner));
    }
};

// One item to move around for the items (a group, taken apart again when placed)
const wrap = items => (items.length === 1 ? items[0] : new paper.Group({children: items, insert: false}));
const unwrap = (wrapper, items) => {
    if (wrapper === items[0]) return items;
    wrapper.removeChildren();
    wrapper.remove();
    return items;
};

const placeAtViewCenter = items => {
    const wrapper = wrap(items);
    centerOn(wrapper, paper.view.center);
    commit(unwrap(wrapper, items));
};

const placeFloating = items => {
    cancelFloating();
    const item = wrap(items);
    const opacity = item.opacity;
    item.opacity = opacity * 0.5;
    centerOn(item, pointUnderCursor() || paper.view.center);
    getGuideLayer().addChild(item);

    const canvas = paper.view.element;
    let frame = null;
    let swallowUntilUp = false;
    const follow = () => {
        frame = requestAnimationFrame(follow);
        if (!item.parent) {
            // Removed with the rest of the image (another file loaded)
            cancelFloating();
            return;
        }
        const point = pointUnderCursor();
        if (point) centerOn(item, point);
    };
    const place = () => {
        floating = null;
        stop();
        item.opacity = opacity;
        item.remove();
        commit(unwrap(item, items));
    };
    // The click that places it, and the mouse moves over the canvas, don't reach the current tool
    const onMouseDown = event => {
        if (event.target !== canvas || event.button !== 0) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        swallowUntilUp = true;
        trackPointer(event);
        centerOn(item, pointUnderCursor() || item.position);
        place();
    };
    const onMouseMove = event => {
        trackPointer(event);
        if (event.target === canvas && event.buttons === 0) event.stopImmediatePropagation();
    };
    const onKeyDown = event => {
        if (event.key === 'Escape') {
            cancelFloating();
        } else if (event.key === 'Enter') {
            place();
        } else {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
    };
    const stop = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener('mousedown', onMouseDown, true);
        window.removeEventListener('mousemove', onMouseMove, true);
        window.removeEventListener('keydown', onKeyDown, true);
        // The rest of the placing click
        if (swallowUntilUp) {
            const swallow = event => {
                event.stopImmediatePropagation();
                if (event.type === 'mouseup') {
                    window.removeEventListener('mouseup', swallow, true);
                    window.removeEventListener('click', swallow, true);
                }
            };
            window.addEventListener('mouseup', swallow, true);
            window.addEventListener('click', swallow, true);
        }
    };
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('mousemove', onMouseMove, true);
    window.addEventListener('keydown', onKeyDown, true);
    frame = requestAnimationFrame(follow);
    floating = {item, stop};
};

// ── Pasting ──

let keyboardPasteTimer = null;
// Paste events until then are for a paste that's already done
let pastedUntil = 0;
// When a paste event came with no Ctrl+V waiting for it
let unpairedPasteAt = -Infinity;
let pastingFromButton = false;
let sawPasteEvent = false;
let pasteGeneration = 0;

/**
 * Paste what was read from the clipboard. follow: whether it follows the cursor (Ctrl+V) or goes to the center of
 * the view. externalOnly: for drops, which don't fall back to the shapes copied in this editor.
 */
const pasteData = async (data, {follow, externalOnly = false}) => {
    const hooks = getHooks();
    if (!hooks) return;
    const generation = ++pasteGeneration;

    const vetchItems = externalOnly ? null : parseVetchItems(data.text);
    if (vetchItems) {
        cancelFloating();
        hooks.pasteVetchItems(vetchItems);
        return;
    }
    if (!data.files.length && !data.svgTexts.length && looksLikeSvg(data.text)) {
        data = {...data, svgTexts: [data.text]};
    }
    if (data.files.length || data.svgTexts.length) {
        hooks.selectMode();
        let items = await loadExternalItems(data);
        // A newer paste started while these were loading
        if (generation !== pasteGeneration || !getHooks() || items.length === 0) return;
        items = hooks.prepareForFormat(items);
        if (follow) {
            placeFloating(items);
        } else {
            cancelFloating();
            placeAtViewCenter(items);
        }
        return;
    }
    if (!externalOnly) {
        cancelFloating();
        hooks.pasteVetchItems(hooks.getClipboardItems());
    }
};

// Pastes and drops in a popup (the options, the fonts) stay there
const inPopup = target => target instanceof Element && !!target.closest('.vetch-modal-backdrop');

const isTextField = target => target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable) ||
    (target instanceof HTMLInputElement && target.type !== 'number');

const handlePasteEvent = event => {
    const target = event.target;
    if (inPopup(target)) return;
    let fromKeyboard = keyboardPasteTimer !== null;
    const data = readDataTransfer(event.clipboardData);
    if (fromKeyboard && target instanceof HTMLElement && (isTextField(target) || target.type === 'number')) {
        // Ctrl+V was pressed with no field focused, but VS Code puts the focus back in the field that last had it
        // before pasting
        target.blur();
    } else if (isTextField(target)) {
        return;
    } else if (target instanceof HTMLInputElement && target.type === 'number') {
        // Numbers paste into number fields; anything else is pasted into the image
        if (/^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/.test(data.text)) return;
        target.blur();
        fromKeyboard = true;
    }
    event.preventDefault();
    sawPasteEvent = true;
    const now = Date.now();
    if (keyboardPasteTimer !== null) {
        clearTimeout(keyboardPasteTimer);
        keyboardPasteTimer = null;
    } else if (!pastingFromButton) {
        // Another paste event for a paste that's already done (see SAME_PASTE_WINDOW)
        if (now < pastedUntil) return;
        // Ctrl+V's key press may still be on its way
        unpairedPasteAt = now;
    }
    pastedUntil = now + SAME_PASTE_WINDOW;
    pasteData(data, {follow: fromKeyboard && !pastingFromButton});
};

/** Ctrl+V was pressed: paste when the paste event comes (or read the clipboard if it doesn't). */
const pasteFromKeyboard = () => {
    const now = Date.now();
    if (now - unpairedPasteAt < PASTE_EVENT_WAIT) {
        // This Ctrl+V's paste event came before the key press, and has pasted already
        unpairedPasteAt = -Infinity;
        pastedUntil = now + SAME_PASTE_WINDOW;
        return;
    }
    clearTimeout(keyboardPasteTimer);
    keyboardPasteTimer = setTimeout(async () => {
        keyboardPasteTimer = null;
        pastedUntil = Date.now() + LATE_PASTE_EVENT_WINDOW;
        pasteData(await readClipboardApi(), {follow: true});
    }, PASTE_EVENT_WAIT);
};

/** The Paste button: ask for a paste event, which VS Code allows, or else read the clipboard. */
const pasteFromButton = async () => {
    pastingFromButton = true;
    sawPasteEvent = false;
    try {
        document.execCommand('paste');
    } catch (e) {
        // Not allowed here
    }
    pastingFromButton = false;
    if (!sawPasteEvent) {
        // A paste event that comes later is for this paste too
        pastedUntil = Date.now() + LATE_PASTE_EVENT_WINDOW;
        pasteData(await readClipboardApi(), {follow: false});
    }
};

// ── Copying ──

// The last shapes copied: {text, at}
let lastCopy = null;

const handleCopyEvent = event => {
    if (!lastCopy || Date.now() - lastCopy.at > COPY_EVENT_WINDOW || !event.clipboardData) return;
    if (isTextField(event.target) || (event.target instanceof HTMLInputElement)) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;
    event.clipboardData.setData('text/plain', lastCopy.text);
    event.preventDefault();
    lastCopy.written = true;
};

/**
 * Put shapes copied in Vetch on the system clipboard, so any Vetch editor can paste them. Written right away with a
 * copy event, which works even when the editor doesn't have the focus (the clipboard API then fails, which left
 * whatever was copied before on the clipboard, to be pasted instead).
 */
const writeVetchClipboard = items => {
    let text;
    try {
        text = JSON.stringify({type: 'vetch-clipboard', items});
    } catch (e) {
        return;
    }
    lastCopy = {text, at: Date.now(), written: false};
    const copy = lastCopy;
    try {
        document.execCommand('copy');
    } catch (e) {
        // Not allowed here
    }
    if (!copy.written && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
    }
};

const handleDragOver = event => {
    if (inPopup(event.target) || !canDrop(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
};

const handleDrop = async event => {
    const dataTransfer = event.dataTransfer;
    if (inPopup(event.target) || !canDrop(dataTransfer)) return;
    event.preventDefault();
    const data = readDataTransfer(dataTransfer);
    if (data.files.length === 0) data.files = await readLinkedFiles(readUriList(dataTransfer));
    pasteData({...data, text: ''}, {follow: false, externalOnly: true});
};

const listeners = [
    [document, 'paste', handlePasteEvent],
    [document, 'copy', handleCopyEvent],
    [document, 'dragover', handleDragOver],
    [document, 'drop', handleDrop],
    [window, 'mousemove', trackPointer, true]
];

/**
 * Called by each copy-paste HOC when it mounts, with:
 *   getClipboardItems(): the shapes copied in this editor
 *   pasteVetchItems(jsonItems): paste shapes copied in Vetch, in place
 *   prepareForFormat(items): the items to paste for the editor's format (one image, in bitmap mode)
 *   selectMode(): switch to a select tool
 *   clearSelection()
 *   onPlaced(): update the selection and save, after pasted items are placed and selected
 * Returns the function to call when it unmounts.
 */
const registerPasteHooks = hooks => {
    if (registered.length === 0) {
        for (const [target, type, listener, capture] of listeners) target.addEventListener(type, listener, !!capture);
    }
    registered.push(hooks);
    return () => {
        const index = registered.indexOf(hooks);
        if (index !== -1) registered.splice(index, 1);
        if (registered.length === 0) {
            cancelFloating();
            clearTimeout(keyboardPasteTimer);
            keyboardPasteTimer = null;
            for (const [target, type, listener, capture] of listeners) {
                target.removeEventListener(type, listener, !!capture);
            }
        }
    };
};

export {
    cancelFloating as cancelFloatingPaste,
    pasteFromButton,
    pasteFromKeyboard,
    registerPasteHooks,
    writeVetchClipboard
};
