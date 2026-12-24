// Vetch: the snapping settings. Snapping on/off is the magnet button; the rest is set in the snap settings popup
// (SnapSettings.jsx), opened from the button next to the magnet. Both are shared by every Vetch editor: the
// extension keeps them as the `snapOn` and `snapSettings` settings and passes changes on to the other editors.

export let snapOn = typeof window !== 'undefined' && window.vetchSettings?.snapOn !== undefined ? window.vetchSettings.snapOn : true;

export const DEFAULT_SNAP_SETTINGS = Object.freeze({
  // How close, in screen pixels, something has to be to snap
  threshold: 5,
  guideColor: "#c40f0f",
  snapTo: Object.freeze({
    pageCenter: true,
    pageAxes: true,
    pageEdges: true,
    pageCorners: false,
    objectCenters: true,
    objectMidlines: true,
    objectEdges: true,
    objectCorners: false,
    // The points of other shapes, when dragging points and curve handles
    objectPoints: true,
  }),
  snapFrom: Object.freeze({
    boxCenter: true,
    boxCorners: false,
    boxEdgeMids: false,
  }),
  // Which actions snap
  snapWhile: Object.freeze({
    moving: true,
    resizing: true,
    editingPoints: true,
  }),
});

export const MIN_THRESHOLD = 1;
export const MAX_THRESHOLD = 100;

// The tools read these directly; they are changed in place so imports always see the current values
export const snapTo = { ...DEFAULT_SNAP_SETTINGS.snapTo };
export const snapFrom = { ...DEFAULT_SNAP_SETTINGS.snapFrom };
export const snapWhile = { ...DEFAULT_SNAP_SETTINGS.snapWhile };
export let threshold = DEFAULT_SNAP_SETTINGS.threshold;
export let guideColor = DEFAULT_SNAP_SETTINGS.guideColor;

/** Whether snapping is on for an action: "moving", "resizing" or "editingPoints". */
export function snapsWhile(action) {
  return snapOn && snapWhile[action] !== false;
}

// ── Settings store, for the popup (useSyncExternalStore) ──

let snapshot = null;
let popupOpen = false;
const listeners = new Set();

/**
 * { settings: { threshold, guideColor, snapTo, snapFrom, snapWhile }, snapOn, open } — a new object whenever
 * anything changes.
 */
export function getSnapSettingsState() {
  if (!snapshot) {
    snapshot = {
      settings: { threshold, guideColor, snapTo: { ...snapTo }, snapFrom: { ...snapFrom }, snapWhile: { ...snapWhile } },
      snapOn,
      open: popupOpen,
    };
  }
  return snapshot;
}

export function subscribeToSnapSettings(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  snapshot = null;
  for (const listener of listeners) listener();
}

export function openSnapSettings() {
  popupOpen = true;
  notify();
}

export function closeSnapSettings() {
  popupOpen = false;
  notify();
}

const clampThreshold = (value) => {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return threshold;
  return Math.min(MAX_THRESHOLD, Math.max(MIN_THRESHOLD, number));
};

const isColor = (value) => typeof value === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value);

// Copies the known settings from `changes` (all optional) into the live settings
function assign(changes) {
  if (!changes || typeof changes !== "object") return;
  if (changes.threshold !== undefined) threshold = clampThreshold(changes.threshold);
  if (isColor(changes.guideColor)) guideColor = changes.guideColor;
  for (const [group, target] of [
    ["snapTo", snapTo],
    ["snapFrom", snapFrom],
    ["snapWhile", snapWhile],
  ]) {
    const values = changes[group];
    if (!values || typeof values !== "object") continue;
    for (const key of Object.keys(target)) {
      if (typeof values[key] === "boolean") target[key] = values[key];
    }
  }
}

function save() {
  if (typeof window !== "undefined" && window.vscode) {
    const { settings } = getSnapSettingsState();
    window.vscode.postMessage({ type: "saveSetting", setting: "snapSettings", value: settings });
  }
}

/** Changes some of the settings (e.g. { snapTo: { pageCorners: true } }) and saves them for every editor. */
export function updateSnapSettings(changes) {
  assign(changes);
  notify();
  save();
}

export function resetSnapSettings() {
  updateSnapSettings(DEFAULT_SNAP_SETTINGS);
}

/** Settings saved by the extension (when this editor loads, or when another editor changes them). */
export function applySavedSnapSettings(saved) {
  assign(saved);
  notify();
}

// Start from the settings embedded in the page
if (typeof window !== "undefined") applySavedSnapSettings(window.vetchSettings?.snapSettings);

export function setSnapTo(point, to) {
  updateSnapSettings({ snapTo: { [point]: !!to } });
}
export function setSnapFrom(point, to) {
  updateSnapSettings({ snapFrom: { [point]: !!to } });
}

// ── Snapping on/off ──

// Called whenever snapping is turned on or off
const toggleListeners = [];

export function onToggle(listener) {
  toggleListeners.push(listener);
}

function setSnapOn(enabled) {
  if (snapOn === enabled) return;
  snapOn = enabled;
  for (const listener of toggleListeners) listener(enabled);
  notify();
}

export function enable() {
  setSnapOn(true);
}

export function disable() {
  setSnapOn(false);
}

export function toggle(enabled) {
  if (enabled) enable();
  else disable();
}
