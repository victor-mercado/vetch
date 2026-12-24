import {
  setSnapFrom, setSnapTo, snapOn, snapFrom, snapTo, toggle, openSnapSettings, applySavedSnapSettings
} from "./state.js";
import snapOnIcon from "../../icons/snap-on.svg";
import snapOffIcon from "../../icons/snap-off.svg";
import snapSettingsIcon from "../../icons/snap-settings.svg";
import cameraLinkedIcon from "../../icons/camera-linked.svg";
import cameraUnlinkedIcon from "../../icons/camera-unlinked.svg";
import { isCameraLinked, setCameraLinked, subscribeToCameraLink } from "../../camera-link.js";
import onionOnIcon from "../../icons/onion-on.svg";
import onionOffIcon from "../../icons/onion-off.svg";
import { getOnionState, subscribeToOnion, toggleOnion } from "../../onion-state.js";
import canvasDarkIcon from "../../icons/canvas-dark.svg";
import canvasLightIcon from "../../icons/canvas-light.svg";

/** @type {import("../../addon-api/content-script/typedef").UserscriptUtilities} */
export function initUI({ addon, msg }) {
  const createGroup = () => {
    const el = document.createElement("div");
    el.className = "sa-paint-snap-group";
    return el;
  };

  const createButton = ({ useButtonTag } = {}) => {
    const el = document.createElement(useButtonTag ? "button" : "span");
    el.className = "sa-paint-snap-button";
    el.setAttribute("role", "button");
    return el;
  };

  // Under the canvas, left of the zoom buttons: the magnet, onion skinning and the options popup, then the camera
  // and the canvas background
  const snapGroup = createGroup();
  const canvasGroup = createGroup();
  addon.tab.displayNoneWhileDisabled(snapGroup);
  addon.tab.displayNoneWhileDisabled(canvasGroup);

  const createIcon = () => {
    const el = document.createElement("img");
    el.draggable = false;
    el.style.width = "1.25rem";
    el.style.height = "1.25rem";
    el.style.verticalAlign = "middle";
    el.style.userSelect = "none";
    return el;
  };

  const toggleButton = createButton();
  const darkModeButton = createButton();

  const magnetIcon = createIcon();
  const updateMagnetIcon = () => {
    magnetIcon.src = snapOn ? snapOnIcon : snapOffIcon;
    toggleButton.setAttribute("aria-pressed", String(snapOn));
  };

  toggleButton.addEventListener("click", () => {
    if (!snapOn) {
      if (!Object.values(snapTo).some((e) => e)) {
        setSnapTo("pageCenter", true);
      }
      if (!Object.values(snapFrom).some((e) => e)) {
        setSnapFrom("boxCenter", true);
      }
    }
    toggle(!snapOn);
    toggleButton.dataset.enabled = snapOn;
    updateMagnetIcon();
    if (typeof window !== 'undefined' && window.vscode) {
      window.vscode.postMessage({ type: 'saveSetting', setting: 'snapOn', value: snapOn });
    }
  });
  toggleButton.title = "Toggle Snapping";

  updateMagnetIcon();

  toggleButton.appendChild(magnetIcon);
  toggleButton.dataset.enabled = snapOn;
  snapGroup.appendChild(toggleButton);

  // Onion skinning on or off (onion-state.js; the O key too)
  const onionButton = createButton();
  onionButton.classList.add("vetch-onion-button");
  onionButton.setAttribute("aria-label", "Onion skinning");
  const onionIcon = createIcon();
  const updateOnionIcon = () => {
    const { on } = getOnionState().onion;
    onionIcon.src = on ? onionOnIcon : onionOffIcon;
    onionButton.setAttribute("aria-pressed", String(on));
    onionButton.dataset.enabled = on;
  };
  updateOnionIcon();
  onionButton.appendChild(onionIcon);
  onionButton.addEventListener("click", () => toggleOnion());
  subscribeToOnion(updateOnionIcon);
  snapGroup.appendChild(onionButton);

  // Opens the options popup (SnapSettings.jsx): snapping and onion skinning
  const settingsButton = createButton();
  settingsButton.classList.add("vetch-snap-settings-button");
  settingsButton.setAttribute("aria-label", "Options");
  settingsButton.setAttribute("aria-haspopup", "dialog");
  const settingsIcon = createIcon();
  settingsIcon.src = snapSettingsIcon;
  settingsButton.appendChild(settingsIcon);
  settingsButton.addEventListener("click", () => openSnapSettings());
  snapGroup.appendChild(settingsButton);

  // Whether this editor's camera follows the other editors (camera-link.js)
  const cameraButton = createButton();
  cameraButton.setAttribute("aria-label", "Share the camera with other editors");
  const cameraIcon = createIcon();
  const updateCameraIcon = () => {
    cameraIcon.src = isCameraLinked() ? cameraLinkedIcon : cameraUnlinkedIcon;
    cameraButton.setAttribute("aria-pressed", String(isCameraLinked()));
  };
  updateCameraIcon();
  cameraButton.appendChild(cameraIcon);
  cameraButton.addEventListener("click", () => setCameraLinked(!isCameraLinked()));
  subscribeToCameraLink(updateCameraIcon);
  canvasGroup.appendChild(cameraButton);

  let isDarkMode = typeof window !== 'undefined' && window.vetchSettings?.isDarkMode !== undefined ? window.vetchSettings.isDarkMode : false;
  let bgRect = null;
  const moonIcon = createIcon();
  const updateMoonIcon = () => {
    moonIcon.src = isDarkMode ? canvasLightIcon : canvasDarkIcon;
    darkModeButton.setAttribute("aria-pressed", String(isDarkMode));
  };
  updateMoonIcon();

  const applyDarkMode = () => {
    if (bgRect) {
      bgRect.remove();
      bgRect = null;
    }

    if (isDarkMode && window.paper && window.paper.project) {
      const bgLayer = window.paper.project.layers.find(l => l.data && l.data.isBackgroundGuideLayer);

      bgRect = new window.paper.Path.Rectangle({
        point: [-10000, -10000],
        size: [20000, 20000],
        fillColor: new window.paper.Color(0, 0, 0, 0.6),
        locked: true,
        guide: true,
        data: { isHelperItem: true, noSelect: true, noHover: true }
      });

      if (bgLayer) {
        bgLayer.addChild(bgRect);
        bgRect.bringToFront();
      } else {
        window.paper.project.activeLayer.addChild(bgRect);
        bgRect.sendToBack();
      }
    }
  };

  // Show the canvas (hidden until now, see index.css) once its background is set. The dark background goes on as
  // soon as paper.js is ready, without waiting for the buttons, and is drawn before the canvas shows.
  applyDarkMode();
  window.paper?.view?.update();
  requestAnimationFrame(() => document.body.classList.add("vetch-canvas-ready"));

  darkModeButton.addEventListener("click", () => {
    isDarkMode = !isDarkMode;
    if (typeof window !== 'undefined' && window.vscode) {
      window.vscode.postMessage({ type: 'saveSetting', setting: 'isDarkMode', value: isDarkMode });
    }
    updateMoonIcon();
    applyDarkMode();
  });

  darkModeButton.title = "Toggle Canvas Background";
  darkModeButton.appendChild(moonIcon);
  canvasGroup.appendChild(darkModeButton);

  // The S shortcut (see keyboard-shortcuts-hoc.jsx in patch.js) works like clicking the magnet button
  window.addEventListener("vetch-toggle-snap", () => toggleButton.click());

  // Follow snapping and canvas background changes made in other Vetch editors
  window.addEventListener("vetch-settings", ({ detail }) => {
    if (detail.snapSettings) applySavedSnapSettings(detail.snapSettings);
    if (typeof detail.snapOn === "boolean" && detail.snapOn !== snapOn) {
      toggle(detail.snapOn);
      toggleButton.dataset.enabled = snapOn;
      updateMagnetIcon();
    }
    if (typeof detail.isDarkMode === "boolean" && detail.isDarkMode !== isDarkMode) {
      isDarkMode = detail.isDarkMode;
      updateMoonIcon();
      applyDarkMode();
    }
  });

  const controlsLoop = async () => {
    let hasRunOnce = false;
    while (true) {
      const canvasControls = await addon.tab.waitForElement("[class*='paint-editor_canvas-controls_']", {
        markAsSeen: true,
        reduxEvents: [
          "scratch-gui/navigation/ACTIVATE_TAB",
          "scratch-gui/mode/SET_PLAYER",
          "fontsLoaded/SET_FONTS_LOADED",
          "scratch-gui/locales/SELECT_LOCALE",
          "scratch-gui/targets/UPDATE_TARGET_LIST",
        ],
        reduxCondition: (state) =>
          state.scratchGui.editorTab.activeTabIndex === 1 && !state.scratchGui.mode.isPlayerOnly,
      });
      const zoomControlsContainer = canvasControls.querySelector("[class*='paint-editor_zoom-controls_']");
      if (!zoomControlsContainer) {
        await new Promise(r => setTimeout(r, 1000));
        continue;
      }
      // The zoom controls are laid out right to left, so the group added last is furthest left
      for (const element of [canvasGroup, snapGroup]) {
        addon.tab.appendToSharedSpace({ space: "paintEditorZoomControls", element, order: 2 });
      }

      if (!hasRunOnce) {
        hasRunOnce = true;
        const groupClass = zoomControlsContainer.firstChild?.className || "";
        const buttonClass = zoomControlsContainer.firstChild?.firstChild?.className || "";
        for (const el of document.querySelectorAll(".sa-paint-snap-group")) {
          el.className += " " + groupClass;
        }
        for (const el of document.querySelectorAll(".sa-paint-snap-button")) {
          el.className += " " + buttonClass;
        }
        if (isDarkMode) applyDarkMode();
      }

      await new Promise(r => setTimeout(r, 2000));
    }
  };
  controlsLoop();
}
