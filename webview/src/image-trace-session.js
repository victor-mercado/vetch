/**
 * Trace to Vector for the Vetch SVG editor: turns the selected image into shapes with image-trace.js.
 *
 * Tracing starts a session that has the editor's full attention until it is applied or cancelled:
 *   - The canvas and everything on it is dimmed, except the image, which is replaced by a preview of the shapes.
 *     The preview is redrawn whenever the settings change.
 *   - Nothing on the canvas can be selected or changed, and tools and shortcuts are off. Panning and zooming
 *     still work, to look the preview over. The tool bar and buttons are dimmed and the top bar shows only the
 *     trace settings (the `vetch-tracing` class on the body; see index.css and image-trace-tools.jsx).
 *   - Applying (Enter) swaps the image for the shapes, as one undo step. Cancelling (Escape) brings it back.
 *
 * The dimming and the preview are on a layer of their own above the drawing. That layer is never saved or put in
 * the undo history: the export takes it out and shows the image again while it runs (suspendImageTracePreview
 * and resumeImageTracePreview).
 *
 * Tracing runs in a Web Worker so the editor stays responsive, or on the main thread if a worker can't start.
 */
import paper from '@scratch/paper';
import {getSelectedRootItems, setItemSelection} from './selection';
import {traceImage} from './image-trace';
import {getAdjustedImage} from './image-adjust';
import tracerSource from './image-trace.js?raw';

// How dark the canvas gets while tracing
const DIM_OPACITY = 0.55;
// Keys that are fine on their own while tracing
const ALLOWED_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab']);
// With Ctrl or Cmd, these keys would edit the image (undo, copy, group, ...), so they're off while tracing.
// Other Ctrl or Cmd shortcuts, like saving, still work.
const EDITING_SHORTCUTS = new Set(['a', 'c', 'd', 'g', 'v', 'x', 'y', 'z']);
// Mouse and touch events that would reach the drawing tools
const POINTER_EVENTS = [
    'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick',
    'contextmenu', 'touchstart', 'touchmove', 'touchend'
];

let session = null;

/** The selected image, if exactly one image is selected and it can be traced. */
export function getTraceableImage () {
    const items = getSelectedRootItems();
    if (items.length !== 1) return null;
    const item = items[0];
    if (!(item instanceof paper.Raster) || !item.loaded || item.width === 0 || item.height === 0) return null;
    return item;
}

export function isTracingImage () {
    return session !== null;
}

/**
 * Start tracing the selected image. callbacks are { onUpdateImage, setSelectedItems, onPreview, onEnd }:
 * onPreview gets each trace result as it is shown, and onEnd is called when the session ends, however it ends.
 * Returns false if there is no image to trace.
 */
export function startImageTrace (options, callbacks) {
    if (session) return true;
    const raster = getTraceableImage();
    if (!raster) return false;

    // A layer above the drawing with a dark veil, and the image (later its preview) on top of the veil
    const drawingLayer = paper.project.activeLayer;
    const layer = new paper.Layer();
    drawingLayer.activate();
    const veil = new paper.Path.Rectangle({
        rectangle: new paper.Rectangle(-1e6, -1e6, 2e6, 2e6),
        fillColor: new paper.Color(0, 0, 0, DIM_OPACITY),
        insert: false
    });
    const standIn = raster.clone({insert: false});
    standIn.selected = false;
    layer.addChildren([veil, standIn]);
    for (const item of layer.children) markAsHelper(item, true);
    raster.visible = false;

    session = {
        raster,
        drawingLayer,
        layer,
        shown: standIn, // what is on top of the veil: the image, then the preview
        preview: null,
        pixels: null,
        callbacks,
        wanted: null, // settings to trace with next
        requested: null,
        busy: false,
        whenIdle: []
    };
    document.body.classList.add('vetch-tracing');
    window.addEventListener('keydown', handleKeyDown, true);
    for (const type of POINTER_EVENTS) window.addEventListener(type, handlePointer, true);
    traceWith(options);
    return true;
}

/** Trace again with new settings. Only the latest settings are traced if they change faster than tracing. */
export function updateImageTrace (options) {
    if (session) traceWith(options);
}

/** Swap the image for the traced shapes, once the latest settings are traced. */
export function applyImageTrace () {
    const current = session;
    if (!current) return;
    whenIdle(current, () => {
        if (current !== session) return;
        const preview = current.preview;
        if (!preview || preview.children.length === 0) {
            cancelImageTrace();
            return;
        }
        endSession(current);
        markAsHelper(preview, false);
        // The shapes take the image's place in the drawing. One shape doesn't need a group.
        const shapes = preview.children.length === 1 ? preview.firstChild : preview;
        shapes.insertAbove(current.raster);
        if (shapes !== preview) preview.remove();
        current.raster.remove();
        paper.project.deselectAll();
        setItemSelection(shapes, true);
        current.callbacks.setSelectedItems();
        current.callbacks.onUpdateImage();
        current.callbacks.onEnd();
    });
}

/** Bring the image back and drop the preview. */
export function cancelImageTrace () {
    const current = session;
    if (!current) return;
    endSession(current);
    current.raster.visible = true;
    current.callbacks.onEnd();
}

/** Take the dimming and preview out, and show the image, while the image is exported. */
export function suspendImageTracePreview () {
    if (!session) return null;
    session.layer.remove();
    session.raster.visible = true;
    return session;
}

export function resumeImageTracePreview (suspended) {
    if (!suspended || suspended !== session) return;
    paper.project.addLayer(suspended.layer);
    suspended.drawingLayer.activate();
    suspended.raster.visible = false;
}

// ---------------------------------------------------------------------------------------------------------

function endSession (current) {
    session = null;
    current.layer.remove();
    current.drawingLayer.activate();
    document.body.classList.remove('vetch-tracing');
    window.removeEventListener('keydown', handleKeyDown, true);
    for (const type of POINTER_EVENTS) window.removeEventListener(type, handlePointer, true);
}

function handleKeyDown (event) {
    // Typing in a field, like the trace settings, is fine, but Escape still cancels
    const target = event.target;
    const inField = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
    if (inField && event.key !== 'Escape') return;
    if (ALLOWED_KEYS.has(event.key)) return;
    if ((event.ctrlKey || event.metaKey) && !EDITING_SHORTCUTS.has(event.key.toLowerCase())) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Enter') applyImageTrace();
    else if (event.key === 'Escape') cancelImageTrace();
}

/** Keep the mouse away from the drawing tools. The middle button still pans (App.jsx). */
function handlePointer (event) {
    if (event.target !== paper.view.element) return;
    if (event.button === 1 || (event.buttons & 4)) return;
    event.stopPropagation();
    if (event.type !== 'pointermove' && event.type !== 'mousemove') event.preventDefault();
}

function traceWith (options) {
    // The same settings again (say, from an unrelated change to the settings state) don't need tracing again
    const key = JSON.stringify(options);
    if (key === session.requested) return;
    session.requested = key;
    session.wanted = options;
    if (!session.busy) traceNext(session);
}

function traceNext (current) {
    if (current !== session) return;
    if (!current.wanted) {
        const callbacks = current.whenIdle;
        current.whenIdle = [];
        for (const callback of callbacks) callback();
        return;
    }
    const {resolution, ...options} = current.wanted;
    current.wanted = null;
    current.busy = true;
    if (!current.pixels || current.pixels.resolution !== resolution) {
        current.pixels = {resolution, ...readPixels(current.raster, resolution)};
    }
    runTrace(current.pixels.image, {...options, scale: current.pixels.scale}).then(
        result => {
            current.busy = false;
            if (current !== session) return;
            showPreview(current, result);
            traceNext(current);
        },
        error => {
            current.busy = false;
            console.error('Vetch: tracing the image failed', error);
            if (current === session) cancelImageTrace();
        }
    );
}

function whenIdle (current, callback) {
    if (current.busy || current.wanted) current.whenIdle.push(callback);
    else callback();
}

function showPreview (current, result) {
    const preview = buildShapes(result, current.raster, current.pixels.pad);
    markAsHelper(preview, true);
    current.shown.remove();
    current.layer.addChild(preview);
    current.shown = preview;
    current.preview = preview;
    current.callbacks.onPreview(result);
}

/**
 * A group of the traced shapes, placed exactly over the image (including any scaling, rotation or skew). pad: the
 * room around the image that was traced too, for its outline, in image pixels.
 */
function buildShapes (result, raster, pad) {
    const items = result.shapes.map(({fill, d}) => {
        const item = paper.PathItem.create(d);
        item.fillColor = fill;
        item.strokeColor = null;
        return item;
    });
    const group = new paper.Group({children: items, insert: false});
    // The shapes are in image pixels from the top left; the image's own coordinates are centered
    group.translate(new paper.Point((-raster.width / 2) - pad, (-raster.height / 2) - pad));
    group.transform(raster.matrix);
    return group;
}

/**
 * Items of the tracing session can't be selected (helper items, see selection.js), aren't hit by the mouse and
 * don't count toward the size of the drawing (guides).
 */
function markAsHelper (item, isHelper) {
    item.guide = isHelper;
    for (const each of [item, ...(item.children ? item.getItems({}) : [])]) {
        if (isHelper) each.data.isHelperItem = true;
        else delete each.data.isHelperItem;
    }
}

/**
 * The image's pixels as it's shown (with its fill's colors and its outline; see image-adjust.js), scaled down to the
 * resolution, how much to scale the shapes back up by, and the room around the image for its outline.
 */
function readPixels (raster, resolution) {
    const adjusted = getAdjustedImage(raster);
    const source = adjusted ? adjusted.canvas : raster.canvas;
    const pad = adjusted ? adjusted.pad : 0;
    const fit = Math.min(1, resolution / Math.max(source.width, source.height));
    const width = Math.max(1, Math.round(source.width * fit));
    const height = Math.max(1, Math.round(source.height * fit));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', {willReadFrequently: true});
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height);
    return {image: {width, height, data: pixels.data}, scale: source.width / width, pad};
}

// --- Tracing in a worker ---------------------------------------------------------------------------------

// The worker is image-trace.js itself plus this message handler
const WORKER_MAIN = `
self.onmessage = event => {
    const {id, image, options} = event.data;
    try {
        self.postMessage({id, result: traceImage(image, options)});
    } catch (error) {
        self.postMessage({id, error: String((error && error.message) || error)});
    }
};
`;

let worker = null;
let workerFailed = false;
let nextId = 0;
const pending = new Map(); // id to { image, options, resolve, reject }

function runTrace (image, options) {
    const worker = getWorker();
    if (!worker) return new Promise(resolve => resolve(traceImage(image, options)));
    return new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, {image, options, resolve, reject});
        worker.postMessage({id, image, options});
    });
}

function getWorker () {
    if (worker || workerFailed) return worker;
    try {
        const url = URL.createObjectURL(new Blob([tracerSource, WORKER_MAIN], {type: 'text/javascript'}));
        worker = new Worker(url, {type: 'module'});
        worker.onmessage = event => {
            const {id, result, error} = event.data;
            const request = pending.get(id);
            if (!request) return;
            pending.delete(id);
            if (error) request.reject(new Error(error));
            else request.resolve(result);
        };
        // A worker that can't start: trace on the main thread from now on, including what was sent to it
        worker.onerror = event => {
            console.warn('Vetch: tracing on the main thread, the worker failed', event.message || event);
            worker.terminate();
            worker = null;
            workerFailed = true;
            for (const request of pending.values()) {
                try {
                    request.resolve(traceImage(request.image, request.options));
                } catch (error) {
                    request.reject(error);
                }
            }
            pending.clear();
        };
    } catch (error) {
        console.warn('Vetch: tracing on the main thread, no worker', error);
        worker = null;
        workerFailed = true;
    }
    return worker;
}
