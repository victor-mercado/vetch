/**
 * Onion skinning settings for the Vetch SVG editor, shared by every editor (the extension keeps them as the
 * `onionSkin` and `referenceImage` settings and passes changes on), and what the extension sends for this editor:
 * its previous and next frames (see src/onion.ts) and where the reference image is kept.
 *
 * Onion skinning is turned on and off with the onion button under the canvas or the O key, and set up in the
 * Onion Skinning tab of the options popup (OnionSettings.jsx). onion-skin.js draws it.
 */

export const DEFAULT_ONION = Object.freeze({
  on: false,
  // Where the frames come from: 'auto' (open tabs, or the folder if no other SVG is open), 'tabs', 'folder', 'list'
  source: 'auto',
  previous: 1,
  next: 0,
  // Opacity of the nearest frames, and how much less each frame further away gets (percent)
  opacity: 25,
  step: 10,
  wrap: false,
  // 'merge' shows frames as they are; 'tint' colors them (previous and next frames in their own color)
  mode: 'merge',
  tintPrevious: '#ff0000',
  tintNext: '#0000ff',
  // 'front' draws frames over the drawing, 'behind' under it
  layering: 'front',
  // Files chosen for the 'list' source, in order (URIs)
  list: Object.freeze([]),
});

export const DEFAULT_REFERENCE_PLACEMENT = Object.freeze({ opacity: 50, visible: true, x: 0, y: 0, scale: 100 });

export const MAX_FRAMES = 20;

const getVscode = () => window.vscode || null;
const saveSetting = (setting, value) => getVscode()?.postMessage({ type: 'saveSetting', setting, value });
const post = message => getVscode()?.postMessage(message);

const normalize = settings => {
  const merged = { ...DEFAULT_ONION, ...(settings || {}) };
  return { ...merged, list: Array.isArray(merged.list) ? [...merged.list] : [] };
};

const initial = window.vetchSettings || {};
let onion = normalize(initial.onionSkin);
let reference = initial.referenceImage || null;
let optionsTab = initial.optionsTab === 'onion' ? 'onion' : 'snapping';
let referenceBase = null;
// The frames the extension found for this editor
let frames = { source: 'none', previous: [], next: [] };

let snapshot = null;
const listeners = new Set();

/** { onion, reference, referenceUrl, frames, optionsTab }: a new object whenever anything changes. */
export function getOnionState() {
  if (!snapshot) {
    snapshot = {
      onion,
      reference,
      referenceUrl: reference && reference.file && referenceBase ? `${referenceBase}/${reference.file}` : null,
      frames,
      optionsTab,
    };
  }
  return snapshot;
}

export function subscribeToOnion(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  snapshot = null;
  for (const listener of listeners) listener();
}

/** Change onion skinning settings; changes to `list` replace it. */
export function updateOnion(changes) {
  onion = normalize({ ...onion, ...changes });
  saveSetting('onionSkin', onion);
  notify();
}

export function toggleOnion(on = !onion.on) {
  updateOnion({ on });
}

/** Back to the defaults, keeping it on or off and the chosen files. */
export function resetOnion() {
  updateOnion({ ...DEFAULT_ONION, on: onion.on, list: onion.list });
  if (reference) updateReference(DEFAULT_REFERENCE_PLACEMENT);
}

export function updateReference(changes) {
  if (!reference) return;
  reference = { ...reference, ...changes };
  saveSetting('referenceImage', reference);
  notify();
}

export function setOptionsTab(tab) {
  if (tab === optionsTab) return;
  optionsTab = tab;
  saveSetting('optionsTab', tab);
  notify();
}

// Files: the extension shows the file dialogs and keeps the reference image
export const chooseFrameFiles = () => post({ type: 'chooseOnionFrames' });
export const addFrameUris = uris => post({ type: 'addOnionFrames', uris });
export const chooseReferenceImage = () => post({ type: 'chooseReferenceImage' });
export const removeReferenceImage = () => post({ type: 'removeReferenceImage' });
export const setReferenceFromUri = uri => post({ type: 'setReferenceImage', uri });

export async function setReferenceFromFile(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  post({ type: 'setReferenceImage', name: file.name || 'image', data: String(dataUrl).split(',')[1] || '' });
}

window.addEventListener('vetch-settings', ({ detail }) => {
  let changed = false;
  if ('onionSkin' in detail && detail.onionSkin) {
    onion = normalize(detail.onionSkin);
    changed = true;
  }
  if ('referenceImage' in detail) {
    reference = detail.referenceImage || null;
    changed = true;
  }
  if (detail.optionsTab === 'onion' || detail.optionsTab === 'snapping') {
    optionsTab = detail.optionsTab;
    changed = true;
  }
  if (changed) notify();
});

window.addEventListener('message', event => {
  const message = event.data;
  if (!message) return;
  if (message.type === 'onionFrames') {
    frames = {
      source: message.source || 'none',
      previous: Array.isArray(message.previous) ? message.previous : [],
      next: Array.isArray(message.next) ? message.next : [],
    };
    notify();
  } else if (message.type === 'onionReferenceBase') {
    referenceBase = message.url || null;
    notify();
  }
});

// The O key (keyboard-shortcuts-hoc.jsx)
window.addEventListener('vetch-toggle-onion', () => toggleOnion());
