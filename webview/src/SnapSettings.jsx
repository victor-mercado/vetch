/**
 * The snap settings popup for the Vetch SVG editor, opened from the button next to the magnet under the canvas:
 * what snapping snaps to and from, which actions snap, how close things have to be and the color of the guides.
 * Changes apply right away and are shared by every Vetch editor (see paint-snap/state.js).
 *
 * While it is open, it has the keyboard: Escape closes it, and the editor's shortcuts are off.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  getSnapSettingsState, subscribeToSnapSettings, updateSnapSettings, resetSnapSettings, closeSnapSettings,
  MIN_THRESHOLD, MAX_THRESHOLD
} from './scratch-addons/paint-snap/state.js';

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

function Switch({ checked, label, hint, onChange }) {
  return (
    <button
      aria-checked={checked}
      className="vetch-snap-option"
      role="switch"
      type="button"
      onClick={() => onChange(!checked)}
    >
      <span className="vetch-snap-option-label">
        {label}
        {hint && <span className="vetch-snap-option-hint">{hint}</span>}
      </span>
      <span aria-hidden="true" className="vetch-switch" />
    </button>
  );
}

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

// From the current distance, so quick clicks each count
const stepThreshold = step => updateSnapSettings({ threshold: getSnapSettingsState().settings.threshold + step });

// The snapping distance: − and + buttons around a field you can also type in
function DistanceStepper({ value }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = text => {
    const number = Number(text);
    if (text.trim() !== '' && Number.isFinite(number)) updateSnapSettings({ threshold: number });
    else setDraft(String(value));
  };

  return (
    <div className="vetch-stepper">
      <button
        aria-label="Decrease snapping distance"
        disabled={value <= MIN_THRESHOLD}
        type="button"
        onClick={() => stepThreshold(-1)}
      >
        −
      </button>
      <input
        aria-label="Snapping distance in pixels"
        inputMode="numeric"
        value={draft}
        onBlur={event => commit(event.target.value)}
        onChange={event => {
          setDraft(event.target.value);
          const number = Number(event.target.value);
          if (event.target.value.trim() !== '' && number >= MIN_THRESHOLD && number <= MAX_THRESHOLD) {
            updateSnapSettings({ threshold: number });
          }
        }}
      />
      <button
        aria-label="Increase snapping distance"
        disabled={value >= MAX_THRESHOLD}
        type="button"
        onClick={() => stepThreshold(1)}
      >
        +
      </button>
    </div>
  );
}

export default function SnapSettings() {
  const { settings, snapOn, open } = useSyncExternalStore(subscribeToSnapSettings, getSnapSettingsState);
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
  const { threshold, guideColor, snapTo, snapFrom, snapWhile } = settings;
  return (
    <div
      className="vetch-modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) closeSnapSettings();
      }}
    >
      <div
        aria-labelledby="vetch-snap-settings-title"
        aria-modal="true"
        className="vetch-modal vetch-snap-settings"
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <div className="vetch-modal-header">
          <span className="vetch-modal-title" id="vetch-snap-settings-title">Snapping</span>
          <button aria-label="Close" className="vetch-modal-close" onClick={closeSnapSettings}>
            ×
          </button>
        </div>
        <p className="vetch-modal-hint">
          Changes apply right away and are shared by every Vetch editor.
        </p>

        <div className="vetch-snap-body">
          <div className="vetch-snap-group vetch-snap-master">
            <Switch
              checked={snapOn}
              hint="Also the magnet button, or the S key"
              label="Snapping"
              onChange={() => window.dispatchEvent(new Event('vetch-toggle-snap'))}
            />
          </div>

          <div className={`vetch-snap-sections${snapOn ? '' : ' vetch-snap-sections-off'}`}>
            <div className="vetch-snap-row">
              <span className="vetch-snap-row-label">
                Snapping distance
                <span className="vetch-snap-option-hint">Pixels on screen</span>
              </span>
              <DistanceStepper value={threshold} />
            </div>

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
        </div>

        <div className="vetch-modal-footer">
          <button className="vetch-modal-button-secondary" type="button" onClick={resetSnapSettings}>
            Reset to Defaults
          </button>
          <button className="vetch-modal-button" type="button" onClick={closeSnapSettings}>Done</button>
        </div>
      </div>
    </div>
  );
}
