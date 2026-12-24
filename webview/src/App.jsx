import React, { useEffect, useState } from 'react';
import { Provider } from 'react-intl-redux';
import { legacy_createStore as createStore, combineReducers, applyMiddleware } from 'redux';
import { intlReducer } from 'react-intl-redux';

// 1. Import the main component normally
import PaintEditor from 'scratch-paint';
import paper from '@scratch/paper';

// Expose paper globally for addons
window.paper = paper;

// 2. The Bypass: Reach directly into the package's internal files to grab the reducer
import paintReducer from 'scratch-paint/src/reducers/scratch-paint-reducer';
import { updateViewBounds } from 'scratch-paint/src/reducers/view-bounds';
import { CENTER, INNERMOST_ZOOM_LEVEL, OUTERMOST_ZOOM_LEVEL, resizeCrosshair, setWorkspaceBounds } from 'scratch-paint/src/helper/view';
import { addImageFilters } from 'scratch-paint/src/helper/image-adjust';
import { getEditorState, applyEditorState } from './editor-state.js';
import { setImportedFonts } from 'scratch-paint/src/lib/custom-fonts.js';
import FontManager from './FontManager.jsx';
import SnapSettings from './SnapSettings.jsx';
import { initOnionSkins } from './onion-skin.js';
import { isCameraLinked, subscribeToCameraLink, getOwnCamera, setOwnCamera } from './camera-link.js';

// Share the editor state (tool, colors, sizes) with the other open Vetch editors whenever it changes.
// Sharing starts once this editor has received the shared state, so its defaults never overwrite it.
const editorStateSync = { ready: false, applying: false, last: null, json: null, timer: null };
const shareEditorState = store => next => action => {
  const result = next(action);
  if (editorStateSync.ready && !editorStateSync.applying) {
    const editorState = getEditorState(store.getState(), editorStateSync.last);
    const json = JSON.stringify(editorState);
    if (json !== editorStateSync.json) {
      editorStateSync.last = editorState;
      editorStateSync.json = json;
      clearTimeout(editorStateSync.timer);
      editorStateSync.timer = setTimeout(() => {
        if (window.vscode) window.vscode.postMessage({ type: 'saveSetting', setting: 'editorState', value: editorState });
      }, 150);
    }
  }
  return result;
};

// 3. Assemble the Redux store with the missing puzzle piece
const reducers = combineReducers({
  intl: intlReducer,
  scratchPaint: paintReducer
});
const rawStore = createStore(reducers, applyMiddleware(shareEditorState));

// The snapping and skew addons hook into the select tool when they start, so every editor starts with the
// select tool and only switches to the shared tool once those addons are set up
let toolAddonsReady = false;
let pendingMode = null;

const applySharedEditorState = (editorState) => {
  if (!editorState) return;
  if (!toolAddonsReady) {
    pendingMode = editorState.mode;
    editorState = { ...editorState, mode: undefined };
  }
  editorStateSync.applying = true;
  try {
    applyEditorState(rawStore, editorState);
  } finally {
    editorStateSync.applying = false;
  }
  // Don't send the state we were just given back to the other editors
  editorStateSync.last = getEditorState(rawStore.getState(), editorState);
  editorStateSync.json = JSON.stringify(editorStateSync.last);
};

// Start from the state embedded in the page; the extension sends the latest state once the editor is ready
applySharedEditorState(window.vetchSettings?.editorState);

// Camera: start where the last active Vetch editor left it (or centered on the artboard), and remember it
// as the user pans and zooms so the next editor that loads starts in the same place. With the camera button
// off (see camera-link.js), this editor keeps a camera of its own instead.
let cameraRestored = false;
let lastSavedCamera = null;
let lastOwnCamera = null;

const restoreCamera = (camera) => {
  if (cameraRestored || !paper.view) return;
  cameraRestored = true;
  const isValid = camera && [camera.zoom, camera.x, camera.y].every(Number.isFinite) && camera.zoom > 0;
  // Within the zoom limits, for a camera saved before they changed
  paper.view.zoom = isValid ? Math.min(INNERMOST_ZOOM_LEVEL, Math.max(OUTERMOST_ZOOM_LEVEL, camera.zoom)) : 0.5;
  paper.view.center = isValid ? new paper.Point(camera.x, camera.y) : CENTER;
  resizeCrosshair();
  setWorkspaceBounds();
  rawStore.dispatch(updateViewBounds(paper.view.matrix));
};

const saveCamera = () => {
  if (!window.vscode || !paper.view || !cameraRestored) return;
  const camera = { zoom: paper.view.zoom, x: paper.view.center.x, y: paper.view.center.y };
  const json = JSON.stringify(camera);
  if (json !== lastOwnCamera) {
    lastOwnCamera = json;
    setOwnCamera(camera);
  }
  if (!isCameraLinked() || json === lastSavedCamera) return;
  lastSavedCamera = json;
  window.vscode.postMessage({ type: 'saveSetting', setting: 'camera', value: camera });
};

// Linking the camera again makes this editor's camera the one the next editor starts with
subscribeToCameraLink(linked => {
  if (linked) {
    lastSavedCamera = null;
    saveCamera();
  }
});

// Settings shared by every Vetch editor, sent by the extension when this editor loads and whenever
// another editor changes them
const applySettings = (settings) => {
  window.vetchSettings = { ...window.vetchSettings, ...settings };
  if (settings.editorState) applySharedEditorState(settings.editorState);
  editorStateSync.ready = true;
  if ('camera' in settings) restoreCamera(isCameraLinked() ? settings.camera : getOwnCamera() || settings.camera);
  // Lets the addons pick up shared settings like snapping and the canvas background
  window.dispatchEvent(new CustomEvent('vetch-settings', { detail: settings }));
};

import { createAdapter } from './scratch-addons/adapter.js';
import paintSnapSetup from './scratch-addons/paint-snap/userscript.js';
import paintSkewSetup from './scratch-addons/paint-skew/userscript.js';
import disablePasteOffsetSetup from './scratch-addons/disable-paste-offset/userscript.js';
import colorPickerSetup from './scratch-addons/color-picker/paint-editor.js';
import opacitySliderSetup from './scratch-addons/opacity-slider/userscript.js';

import './scratch-addons/color-picker/style.css';
import './scratch-addons/opacity-slider/style.css';

// Initialize addons
Promise.all([
  paintSnapSetup(createAdapter(rawStore, "paintSnap")),
  paintSkewSetup(createAdapter(rawStore, "paintSkew"))
]).catch(console.error).finally(() => {
  toolAddonsReady = true;
  // Switch to the shared tool, unless the user already picked a different one
  if (pendingMode && rawStore.getState().scratchPaint.mode === 'SELECT') {
    applySharedEditorState({ mode: pendingMode });
  }
});
disablePasteOffsetSetup(createAdapter(rawStore, "disablePasteOffset")).catch(console.error);
// Onion skinning: the frames and reference image around the drawing (onion-skin.js)
initOnionSkins(rawStore);
// The snapping addon shows the canvas once its background is set (see paint-snap/ui.js). In case it can't, the
// canvas shows anyway after a few seconds.
setTimeout(() => document.body.classList.add('vetch-canvas-ready'), 3000);
colorPickerSetup(createAdapter(rawStore, "colorPicker")).catch(console.error);
opacitySliderSetup(createAdapter(rawStore, "opacitySlider")).catch(console.error);

// A blank SVG fallback to prevent crashes on completely empty files
const emptySvg = '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="480" height="360"></svg>';

const vscode = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;
window.vscode = vscode;

function App() {
  const [svgData, setSvgData] = useState(emptySvg);
  const [imageId, setImageId] = useState('0');
  const [rotationCenterX, setRotationCenterX] = useState(undefined);
  const [rotationCenterY, setRotationCenterY] = useState(undefined);

  useEffect(() => {
    const handleMessage = event => {
      const message = event.data;
      if (message.type === 'settings') {
        applySettings(message.settings || {});
      } else if (message.type === 'fonts') {
        // Fonts imported into Vetch (see custom-fonts.js)
        setImportedFonts(message.fonts || []);
      } else if (message.type === 'update') {
        let text = message.text?.trim() ? message.text : emptySvg;

        let cx = undefined;
        let cy = undefined;

        // Parse Scratch's rotation center format: <!--rotationCenter:X:Y--> (after </svg>)
        const scratchOriginRegex = /<!--rotationCenter:(-?[\d.]+):(-?[\d.]+)-->/;
        const scratchMatch = text.match(scratchOriginRegex);
        if (scratchMatch) {
          cx = parseFloat(scratchMatch[1]);
          cy = parseFloat(scratchMatch[2]);
          // Strip the rotation center comment so it doesn't appear as SVG content
          text = text.replace(scratchOriginRegex, '').trim();
        } else {
          // Legacy fallback: parse old Vetch format <!-- x="..." y="..." -->
          const legacyRegex = /<!--\s*x="([^"]+)"\s*y="([^"]+)"\s*-->/;
          const legacyMatch = text.match(legacyRegex);
          if (legacyMatch) {
            cx = parseFloat(legacyMatch[1]);
            cy = parseFloat(legacyMatch[2]);
            text = text.replace(legacyRegex, '').trim();
          }
        }

        setRotationCenterX(cx);
        setRotationCenterY(cy);
        setSvgData(text);
        setImageId((prev) => (parseInt(prev, 10) + 1).toString());
      }
    };

    window.addEventListener('message', handleMessage);

    // Tell VS Code the webview is ready to receive the initial file contents
    if (vscode) {
      vscode.postMessage({ type: 'ready' });
    }

    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Clicking anywhere in the editor gives it the keyboard focus. A click on the canvas doesn't do that by itself (the
  // drawing tools stop the browser from moving the focus there), so after the focus went elsewhere in VS Code, the
  // editor never got it back: keyboard shortcuts went nowhere until its tab was clicked, and VS Code, thinking the
  // editor wasn't focused, also sent Cmd+V through its Edit menu, which pasted twice.
  useEffect(() => {
    const regainFocus = (e) => {
      if (!document.hasFocus()) window.focus();
      // Getting the focus back puts it in the field that had it, which ignores keyboard shortcuts. A click on the
      // canvas leaves the fields (scratch-paint does this on mousedown, which the drawing tools stop from coming).
      if (paper.view && e.target === paper.view.element && document.activeElement instanceof HTMLInputElement) {
        document.activeElement.blur();
      }
    };
    window.addEventListener('pointerdown', regainFocus, true);
    return () => window.removeEventListener('pointerdown', regainFocus, true);
  }, []);

  // Middle mouse button drag to pan the canvas
  useEffect(() => {
    let isPanning = false;
    let lastX = 0;
    let lastY = 0;

    const handleMouseDown = (e) => {
      // Middle mouse button (button === 1) to pan
      if (e.button === 1) {
        const canvas = document.querySelector('canvas');
        if (canvas && (e.target === canvas || canvas.contains(e.target))) {
          isPanning = true;
          lastX = e.clientX;
          lastY = e.clientY;
          e.preventDefault();
          e.stopPropagation();
          document.body.style.cursor = 'grabbing';
        }
      }
    };

    const handleMouseMove = (e) => {
      if (!isPanning) return;
      const dx = (lastX - e.clientX) / paper.view.zoom;
      const dy = (lastY - e.clientY) / paper.view.zoom;
      paper.view.scrollBy(new paper.Point(dx, dy));
      // Keeps the view center fields under the canvas up to date
      rawStore.dispatch(updateViewBounds(paper.view.matrix));
      lastX = e.clientX;
      lastY = e.clientY;
      e.preventDefault();
    };

    const handleMouseUp = (e) => {
      if (isPanning && (e.button === 1 || e.buttons === 0)) {
        isPanning = false;
        document.body.style.cursor = '';
        saveCamera();
      }
    };

    // Prevent default middle-click behavior (auto-scroll)
    const handleAuxClick = (e) => {
      if (e.button === 1) {
        e.preventDefault();
      }
    };

    window.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('mousemove', handleMouseMove, true);
    window.addEventListener('mouseup', handleMouseUp, true);
    window.addEventListener('auxclick', handleAuxClick, true);

    return () => {
      window.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('mousemove', handleMouseMove, true);
      window.removeEventListener('mouseup', handleMouseUp, true);
      window.removeEventListener('auxclick', handleAuxClick, true);
    };
  }, []);

  // Keep the camera centered on the same spot when the editor is resized. Paper keeps the top-left
  // corner fixed instead, which made the view drift as panels opened and the editor finished laying out.
  useEffect(() => {
    if (!paper.view) return;
    const view = paper.view;
    const keepCenter = (event) => {
      view.center = view.center.subtract(event.delta.divide(2 * view.zoom));
      rawStore.dispatch(updateViewBounds(view.matrix));
    };
    view.on('resize', keepCenter);
    return () => view.off('resize', keepCenter);
  }, []);

  // Save the camera as the user pans and zooms (canvas drags, scroll wheel, zoom buttons)
  useEffect(() => {
    const interval = setInterval(saveCamera, 250);
    // Save right away when this editor is hidden (e.g. switching tabs), before VS Code unloads it
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') saveCamera();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Let the mouse wheel scroll the top toolbars sideways when they don't fit
  useEffect(() => {
    const handleWheel = (e) => {
      const row = e.target.closest && e.target.closest('[class*="paint-editor_editor-container-top_"] > div');
      if (!row || row.scrollWidth <= row.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      row.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, []);

  const handleUpdateImage = (isVector, image, centerX, centerY) => {
    if (vscode && isVector) {
      // Images' fills and outlines, as filters (the editor exports while its images are still in place)
      let finalSVG = addImageFilters(image);

      // Remove any old-format origin comments from the SVG content
      finalSVG = finalSVG.replace(/<!--\s*x="[^"]+"\s*y="[^"]+"\s*-->/g, '').trim();
      // Remove any existing Scratch rotation center comments
      finalSVG = finalSVG.replace(/<!--rotationCenter:-?[\d.]+:-?[\d.]+-->/g, '').trim();

      if (typeof centerX !== 'undefined' && typeof centerY !== 'undefined') {
        // Append Scratch-compatible rotation center comment after </svg>
        const rcX = Math.round(centerX * 1000) / 1000;
        const rcY = Math.round(centerY * 1000) / 1000;
        finalSVG = `${finalSVG}<!--rotationCenter:${rcX}:${rcY}-->`;
      }

      vscode.postMessage({
        type: 'edit',
        newSvgData: finalSVG
      });
    }
  };

  // The extension optimizes the SVG file and saves it
  const handleOptimizeSvg = () => {
    if (vscode) vscode.postMessage({ type: 'optimize' });
  };

  return (
    <Provider store={rawStore}>
      <div style={{ width: 'calc(100vw - 25px)', height: 'calc(100vh - 25px)' }}>
        <PaintEditor
          imageFormat="svg"
          image={svgData}
          imageId={imageId}
          rotationCenterX={rotationCenterX}
          rotationCenterY={rotationCenterY}
          onOptimizeSvg={vscode ? handleOptimizeSvg : undefined}
          onUpdateImage={handleUpdateImage}
        />
      </div>
      <FontManager />
      <SnapSettings />
    </Provider>
  );
}

export default App;