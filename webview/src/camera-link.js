/**
 * Whether this Vetch editor's camera follows the other editors (the camera button under the canvas, next to the
 * canvas background button).
 *
 * Linked (the default): the editor starts where the last active Vetch editor left the camera, and its own panning
 * and zooming is where the next one starts. Unlinked: the editor keeps its own camera, starting where it was left,
 * and doesn't move the other editors' camera.
 *
 * Each editor remembers its own choice (in VS Code's state for this webview, which lasts while the tab is open,
 * even when it's hidden). A new editor starts with the choice of the last editor that was used.
 */

// App.jsx gets VS Code's API after this file loads, so it's looked up each time
const getVscode = () => (typeof window !== 'undefined' ? window.vscode : null);

const getWebviewState = () => {
    const vscode = getVscode();
    return (vscode && vscode.getState && vscode.getState()) || {};
};

const setWebviewState = changes => {
    const vscode = getVscode();
    if (vscode && vscode.setState) vscode.setState({...getWebviewState(), ...changes});
};

// This editor's choice if it made one before (it was hidden and shown again), or else the last editor's
let linked = null;
const getLinked = () => {
    if (linked === null) {
        const own = getWebviewState().cameraLinked;
        const last = typeof window !== 'undefined' ? window.vetchSettings?.cameraLinked : undefined;
        linked = typeof own === 'boolean' ? own : typeof last === 'boolean' ? last : true;
        setWebviewState({cameraLinked: linked});
    }
    return linked;
};

const listeners = new Set();

export function isCameraLinked () {
    return getLinked();
}

export function subscribeToCameraLink (listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

// New editors start with the choice of the last editor that was used
const shareChoice = () => {
    const vscode = getVscode();
    if (vscode) vscode.postMessage({type: 'saveSetting', setting: 'cameraLinked', value: getLinked()});
};

export function setCameraLinked (value) {
    if (getLinked() === value) return;
    linked = value;
    setWebviewState({cameraLinked: linked});
    shareChoice();
    for (const listener of listeners) listener(linked);
}

/** Where this editor's camera was left ({ zoom, x, y }), or null. */
export function getOwnCamera () {
    return getWebviewState().camera || null;
}

export function setOwnCamera (camera) {
    setWebviewState({camera});
}

if (typeof window !== 'undefined') window.addEventListener('focus', shareChoice);
