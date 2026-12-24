/**
 * The options popup for the Vetch SVG editor, opened from the button under the canvas next to the magnet and onion
 * buttons. Its tabs:
 *   Snapping: what snapping snaps to and from, which actions snap, how close things have to be and the color of the
 *     guides (see paint-snap/state.js).
 *   Onion Skinning: OnionSettings.jsx.
 * Changes apply right away and are shared by every Vetch editor. It opens on the tab last used.
 *
 * While it is open, it has the keyboard: Escape closes it, and the editor's shortcuts are off.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  getSnapSettingsState, subscribeToSnapSettings, updateSnapSettings, resetSnapSettings, closeSnapSettings,
  MIN_THRESHOLD, MAX_THRESHOLD
} from './scratch-addons/paint-snap/state.js';
import { getOnionState, subscribeToOnion, setOptionsTab, resetOnion } from './onion-state.js';
import { Row, Stepper, Switch } from './OptionsControls.jsx';
import OnionSettings from './OnionSettings.jsx';

const TABS = [['snapping', 'Snapping'], ['onion', 'Onion Skinning']];

const SNAP_WHILE = [
  ['moving', 'Moving shapes'],
  ['resizing', 'Resizing shapes'],
  ['editingPoints', 'Editing points and curves'],
];
const SNAP_TO_PAGE = [
  ['pageCenter', 'Center'],
  ['pageAxes', 'X and Y axes'],
  ['pageEdges', 'Edges'],
  ['pageCorners', 'Corners'],
];
const SNAP_TO_SHAPES = [
  ['objectCenters', 'Centers'],
  ['objectMidlines', 'Midlines'],
  ['objectEdges', 'Edges'],
  ['objectCorners', 'Corners'],
  ['objectPoints', 'Points', 'When editing points and curves'],
];
const SNAP_FROM = [
  ['boxCenter', 'Center'],
  ['boxCorners', 'Corners'],
  ['boxEdgeMids', 'Edge midpoints'],
];
const GUIDE_COLORS = ['#c40f0f', '#dc00ff', '#4c97ff', '#0fbd8c', '#ff8c1a'];

function SwitchGroup({ title, options, values, group }) {
  return (
    <div className="vetch-snap-group">
      {title && <div className="vetch-snap-group-title">{title}</div>}
      {options.map(([key, label, hint]) => (
        <Switch
          checked={values[key]}
          hint={hint}
          key={key}
          label={label}
          onChange={checked => updateSnapSettings({ [group]: { [key]: checked } })}
        />
      ))}
    </div>
  );
}

function SnappingSettings() {
  const { settings, snapOn } = useSyncExternalStore(subscribeToSnapSettings, getSnapSettingsState);
  const { threshold, guideColor, snapTo, snapFrom, snapWhile } = settings;
  return (
    <>
      <div className="vetch-snap-group vetch-snap-master">
        <Switch
          checked={snapOn}
          hint="Also the magnet button, or the S key"
          label="Snapping"
          onChange={() => window.dispatchEvent(new Event('vetch-toggle-snap'))}
        />
      </div>

      <div className={`vetch-snap-sections${snapOn ? '' : ' vetch-snap-sections-off'}`}>
        <Row hint="Pixels on screen" label="Snapping distance">
          <Stepper
            getValue={() => getSnapSettingsState().settings.threshold}
            label="snapping distance in pixels"
            max={MAX_THRESHOLD}
            min={MIN_THRESHOLD}
            value={threshold}
            onChange={value => updateSnapSettings({ threshold: value })}
          />
        </Row>

        <div className="vetch-snap-row">
          <span className="vetch-snap-row-label">Guide color</span>
          <div className="vetch-snap-colors">
            {GUIDE_COLORS.map(color => (
              <button
                aria-label={`Guide color ${color}`}
                aria-pressed={guideColor.toLowerCase() === color}
                className="vetch-snap-color"
                key={color}
                style={{ backgroundColor: color }}
                type="button"
                onClick={() => updateSnapSettings({ guideColor: color })}
              />
            ))}
            <label
              aria-label="Custom guide color"
              className={`vetch-snap-color vetch-snap-color-custom${
                GUIDE_COLORS.includes(guideColor.toLowerCase()) ? '' : ' vetch-snap-color-active'}`}
            >
              <input
                type="color"
                value={guideColor.slice(0, 7)}
                onChange={event => updateSnapSettings({ guideColor: event.target.value })}
              />
            </label>
          </div>
        </div>

        <div className="vetch-snap-section-title">Snap while</div>
        <SwitchGroup group="snapWhile" options={SNAP_WHILE} values={snapWhile} />

        <div className="vetch-snap-section-title">Snap to</div>
        <div className="vetch-snap-columns">
          <SwitchGroup group="snapTo" options={SNAP_TO_PAGE} title="Page" values={snapTo} />
          <SwitchGroup group="snapTo" options={SNAP_TO_SHAPES} title="Other shapes" values={snapTo} />
        </div>

        <div className="vetch-snap-section-title">Snap from the selection</div>
        <SwitchGroup group="snapFrom" options={SNAP_FROM} values={snapFrom} />
      </div>
    </>
  );
}

export default function SnapSettings() {
  const { open } = useSyncExternalStore(subscribeToSnapSettings, getSnapSettingsState);
  const { optionsTab } = useSyncExternalStore(subscribeToOnion, getOnionState);
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    // Give the keyboard back to whatever had it (usually the button that opened the popup)
    const previousFocus = document.activeElement;
    dialogRef.current?.focus();
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSnapSettings();
      }
      // Keep the editor's shortcuts (like Delete or S) from acting on the drawing behind the popup
      event.stopPropagation();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      if (previousFocus && document.contains(previousFocus)) previousFocus.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="vetch-modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) closeSnapSettings();
      }}
    >
      <div
        aria-labelledby="vetch-options-title"
        aria-modal="true"
        className="vetch-modal vetch-snap-settings"
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <div className="vetch-modal-header">
          <span className="vetch-modal-title" id="vetch-options-title">Options</span>
          <button aria-label="Close" className="vetch-modal-close" onClick={closeSnapSettings}>
            ×
          </button>
        </div>
        <div aria-label="Options" className="vetch-tabs" role="tablist">
          {TABS.map(([tab, label]) => (
            <button
              aria-controls="vetch-options-panel"
              aria-selected={optionsTab === tab}
              id={`vetch-options-tab-${tab}`}
              key={tab}
              role="tab"
              type="button"
              onClick={() => setOptionsTab(tab)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="vetch-modal-hint">
          Changes apply right away and are shared by every Vetch editor.
        </p>

        <div
          aria-labelledby={`vetch-options-tab-${optionsTab}`}
          className="vetch-snap-body"
          id="vetch-options-panel"
          // Each tab starts at its top
          key={optionsTab}
          role="tabpanel"
        >
          {optionsTab === 'onion' ? <OnionSettings /> : <SnappingSettings />}
        </div>

        <div className="vetch-modal-footer">
          <button
            className="vetch-modal-button-secondary"
            type="button"
            onClick={optionsTab === 'onion' ? resetOnion : resetSnapSettings}
          >
            Reset to Defaults
          </button>
          <button className="vetch-modal-button" type="button" onClick={closeSnapSettings}>Done</button>
        </div>
      </div>
    </div>
  );
}
