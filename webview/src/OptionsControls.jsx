/**
 * Controls for the options popup (SnapSettings.jsx and OnionSettings.jsx): switches, number steppers, segmented
 * choices and color swatches, styled in index.css.
 */
import { useEffect, useState } from 'react';

/** A setting with a switch: the whole row can be clicked. */
export function Switch({ checked, label, hint, onChange }) {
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

/**
 * A number with − and + buttons around a field you can also type in. getValue reads the current value, so quick
 * clicks each count; onChange gets values already kept between min and max.
 */
export function Stepper({ value, getValue = () => value, min, max, step = 1, label, onChange }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const clamp = number => Math.min(max, Math.max(min, number));

  const commit = text => {
    const number = Number(text);
    if (text.trim() !== '' && Number.isFinite(number)) onChange(clamp(number));
    else setDraft(String(value));
  };

  return (
    <div className="vetch-stepper">
      <button
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        type="button"
        onClick={() => onChange(clamp(getValue() - step))}
      >
        −
      </button>
      <input
        aria-label={label}
        inputMode="numeric"
        value={draft}
        onBlur={event => commit(event.target.value)}
        onChange={event => {
          setDraft(event.target.value);
          const number = Number(event.target.value);
          if (event.target.value.trim() !== '' && number >= min && number <= max) onChange(number);
        }}
        onKeyDown={event => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      <button
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        type="button"
        onClick={() => onChange(clamp(getValue() + step))}
      >
        +
      </button>
    </div>
  );
}

/** One of a few choices, side by side. options: [[value, label], ...] */
export function Segmented({ value, options, label, onChange }) {
  return (
    <div aria-label={label} className="vetch-segmented" role="radiogroup">
      {options.map(([optionValue, optionLabel]) => (
        <button
          aria-checked={value === optionValue}
          key={optionValue}
          role="radio"
          type="button"
          onClick={() => onChange(optionValue)}
        >
          {optionLabel}
        </button>
      ))}
    </div>
  );
}

/** A label on the left and a control on the right. */
export function Row({ label, hint, children, className = '' }) {
  return (
    <div className={`vetch-snap-row ${className}`}>
      <span className="vetch-snap-row-label">
        {label}
        {hint && <span className="vetch-snap-option-hint">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

/** A swatch showing a color, which opens the color picker. */
export function ColorSwatch({ value, label, onChange }) {
  return (
    <label aria-label={label} className="vetch-snap-color vetch-color-swatch" style={{ backgroundColor: value }}>
      <input type="color" value={value.slice(0, 7)} onChange={event => onChange(event.target.value)} />
    </label>
  );
}
