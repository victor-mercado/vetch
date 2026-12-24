/**
 * Fields under the canvas of the Vetch SVG editor (copied to components/paint-editor/view-fields.jsx; see patch.js):
 *   ViewCenterFields, to the right of the Optimize and Rasterize buttons: the point at the center of the view, in
 *     pixels from the image's origin (right and up are positive, like the G shortcuts). Typing one moves the view.
 *   ZoomField, to the left of the zoom buttons: the zoom, where 100% shows the image at its actual size. Typing one
 *     zooms in or out around the center of the view, from 1% to 15,000,000,000%.
 * Enter or clicking away applies what was typed, Escape cancels it, and the up and down arrow keys step by 1 (10
 * with Shift).
 *
 * ViewCenterFields also fits the bar under the canvas to its width: when everything doesn't fit, the Optimize and
 * Rasterize buttons show only their icons, and if that's still too wide the view center fields are hidden.
 */
import paper from '@scratch/paper';
import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {connect} from 'react-redux';

import Input from '../forms/input.jsx';
import {CENTER, INNERMOST_ZOOM_LEVEL, OUTERMOST_ZOOM_LEVEL, setWorkspaceBounds, zoomOnFixedPoint} from '../../helper/view';
import {getSelectedLeafItems} from '../../helper/selection';
import {updateViewBounds} from '../../reducers/view-bounds';
import {setSelectedItems} from '../../reducers/selected-items';
import {isBitmap} from '../../lib/format';

// The image is drawn at twice its size in the editor (the zoom is 0.5 at 100%)
const EDITOR_UNITS_PER_PIXEL = 2;

const toPercent = zoom => zoom * 100 * EDITOR_UNITS_PER_PIXEL;
const fromPercent = percent => percent / 100 / EDITOR_UNITS_PER_PIXEL;

const noNegativeZero = number => (Object.is(number, -0) ? 0 : number);
// Positions in whole pixels
const formatPosition = value => String(noNegativeZero(Math.round(value)));
// Zooms in whole percents with thousands separators, or to one decimal place for small zooms like 12.5%
const formatZoom = value => `${value < 100 ?
    noNegativeZero(Math.round(value * 10) / 10) :
    Math.round(value).toLocaleString('en-US')}%`;

const parseNumber = text => {
    const number = parseFloat(String(text).replace(/[%,\s]/g, ''));
    return Number.isFinite(number) ? number : null;
};

/**
 * A field for a number: what's typed is applied with Enter or by clicking away, Escape puts back the current value,
 * and the up and down arrow keys step it by 1 (10 with Shift).
 */
const NumberField = ({className, format, label, value, onChange}) => {
    // What's being typed, or null to show the current value
    const [draft, setDraft] = useState(null);
    const draftRef = useRef(null);
    const updateDraft = text => {
        draftRef.current = text;
        setDraft(text);
    };
    const shown = format(value);

    const apply = () => {
        const number = draftRef.current === null ? null : parseNumber(draftRef.current);
        updateDraft(null);
        if (number !== null) onChange(number);
    };

    const handleKeyDown = event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            event.target.blur(); // which applies it
        } else if (event.key === 'Escape') {
            event.preventDefault();
            updateDraft(null);
            event.target.blur();
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const current = parseNumber(draftRef.current === null ? shown : draftRef.current);
            updateDraft(null);
            if (current === null) return;
            onChange(current + ((event.shiftKey ? 10 : 1) * (event.key === 'ArrowUp' ? 1 : -1)));
        }
    };

    return (
        <Input
            aria-label={label}
            autoComplete="off"
            className={className}
            inputMode="decimal"
            spellCheck={false}
            type="text"
            value={draft === null ? shown : draft}
            onBlur={apply}
            onChange={event => updateDraft(event.target.value)}
            onFocus={event => event.target.select()}
            onKeyDown={handleKeyDown}
        />
    );
};

NumberField.propTypes = {
    className: PropTypes.string,
    format: PropTypes.func.isRequired,
    label: PropTypes.string.isRequired,
    value: PropTypes.number.isRequired,
    onChange: PropTypes.func.isRequired
};

const mapStateToProps = state => ({
    // Changes whenever the view is panned or zoomed, so the fields update
    viewBounds: state.scratchPaint.viewBounds,
    format: state.scratchPaint.format
});

const mapDispatchToProps = dispatch => ({
    onViewChanged: format => {
        dispatch(updateViewBounds(paper.view.matrix));
        // Selection handles are sized for the zoom
        dispatch(setSelectedItems(getSelectedLeafItems(), isBitmap(format)));
    }
});

// ── Fitting the bar under the canvas to its width ──

const BAR_SELECTOR = '[class*="paint-editor_canvas-controls_"]';
const START_SELECTOR = '[class*="paint-editor_canvas-controls-start_"]';
const END_SELECTOR = '[class*="paint-editor_zoom-controls_"]';
const MIN_GAP = 16; // pixels between the buttons on the left and the ones on the right
const LAYOUTS = [
    [],
    ['vetch-controls-condensed'],
    ['vetch-controls-condensed', 'vetch-controls-no-center']
];
const ALL_LAYOUT_CLASSES = ['vetch-controls-condensed', 'vetch-controls-no-center'];

const fitBar = bar => {
    const start = bar.querySelector(START_SELECTOR);
    const end = bar.querySelector(END_SELECTOR);
    if (!start || !end) return;
    for (const layout of LAYOUTS) {
        bar.classList.remove(...ALL_LAYOUT_CLASSES);
        bar.classList.add(...layout);
        if (start.offsetWidth + end.offsetWidth + MIN_GAP <= bar.clientWidth) return;
    }
};

const useFitBar = ref => {
    useEffect(() => {
        const bar = ref.current && ref.current.closest(BAR_SELECTOR);
        if (!bar) return undefined;
        let frame = null;
        const scheduleFit = () => {
            if (frame === null) {
                frame = requestAnimationFrame(() => {
                    frame = null;
                    fitBar(bar);
                });
            }
        };
        fitBar(bar);
        // When the editor is resized, when the fields widen to fit their numbers, and when the buttons change (like
        // Rasterize becoming Trace to Vector, or the snapping buttons being added)
        const resizeObserver = new ResizeObserver(scheduleFit);
        resizeObserver.observe(bar);
        for (const selector of [START_SELECTOR, END_SELECTOR]) {
            const element = bar.querySelector(selector);
            if (element) resizeObserver.observe(element);
        }
        const mutationObserver = new MutationObserver(scheduleFit);
        mutationObserver.observe(bar, {childList: true, subtree: true, characterData: true});
        return () => {
            resizeObserver.disconnect();
            mutationObserver.disconnect();
            if (frame !== null) cancelAnimationFrame(frame);
            bar.classList.remove(...ALL_LAYOUT_CLASSES);
        };
    }, []);
};

// ── The fields ──

const ViewCenterFieldsComponent = ({format, onViewChanged}) => {
    const ref = useRef(null);
    useFitBar(ref);

    const center = paper.view ? paper.view.center : CENTER;
    const x = (center.x - CENTER.x) / EDITOR_UNITS_PER_PIXEL;
    const y = (CENTER.y - center.y) / EDITOR_UNITS_PER_PIXEL;

    const moveTo = (newX, newY) => {
        if (!paper.view) return;
        paper.view.center = new paper.Point(
            CENTER.x + (newX * EDITOR_UNITS_PER_PIXEL),
            CENTER.y - (newY * EDITOR_UNITS_PER_PIXEL)
        );
        setWorkspaceBounds();
        onViewChanged(format);
    };

    return (
        <div
            className="vetch-view-center"
            ref={ref}
        >
            <span
                aria-hidden="true"
                className="vetch-view-field-label"
            >X</span>
            <NumberField
                format={formatPosition}
                label="View center X"
                value={x}
                onChange={newX => moveTo(newX, y)}
            />
            <span
                aria-hidden="true"
                className="vetch-view-field-label"
            >Y</span>
            <NumberField
                format={formatPosition}
                label="View center Y"
                value={y}
                onChange={newY => moveTo(x, newY)}
            />
        </div>
    );
};

ViewCenterFieldsComponent.propTypes = {
    format: PropTypes.string,
    onViewChanged: PropTypes.func.isRequired
};

const ZoomFieldComponent = ({format, onViewChanged}) => {
    const zoom = paper.view ? paper.view.zoom : 0.5;

    const zoomTo = percent => {
        if (!paper.view) return;
        // From 1% to 15,000,000,000%, like the zoom buttons and scroll wheel (patch.js)
        const newZoom = Math.min(INNERMOST_ZOOM_LEVEL, Math.max(OUTERMOST_ZOOM_LEVEL, fromPercent(percent)));
        zoomOnFixedPoint(newZoom - paper.view.zoom, paper.view.center);
        onViewChanged(format);
    };

    return (
        <div className="vetch-zoom-field">
            <NumberField
                format={formatZoom}
                label="Zoom"
                value={toPercent(zoom)}
                onChange={zoomTo}
            />
        </div>
    );
};

ZoomFieldComponent.propTypes = {
    format: PropTypes.string,
    onViewChanged: PropTypes.func.isRequired
};

const ViewCenterFields = connect(mapStateToProps, mapDispatchToProps)(ViewCenterFieldsComponent);
const ZoomField = connect(mapStateToProps, mapDispatchToProps)(ZoomFieldComponent);

export {ViewCenterFields, ZoomField};
