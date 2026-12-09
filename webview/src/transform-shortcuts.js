/**
 * Blender-style transform shortcuts for the Vetch SVG editor, in the select and point selection tools.
 * Press G, then:
 *   X or Y, then a number: move the selection that many pixels along that axis (right and up are positive)
 *   R, then a number: rotate the selection that many degrees around its center (clockwise is positive)
 *   S, then a number: scale the selection to that percentage of its size, around its center
 * The change shows while it's typed. Enter or a click applies it; Escape or a right click cancels it.
 * While a transform is being typed, X, Y, R and S switch to another one, and G goes back to choosing.
 * In point selection mode the selected points change (or, if a whole shape is selected, the shape).
 */
import paper from '@scratch/paper';
import Modes from '../lib/modes';
import { getSelectedLeafItems, getSelectedRootItems, getSelectedSegments } from './selection';

const EDITOR_UNITS_PER_PIXEL = 2;

/** The transform each key after G starts */
const TRANSFORM_KEYS = { x: 'move', y: 'move', r: 'rotate', s: 'scale' };

/** How each transform is labeled in the HUD, and the unit of its number */
const TRANSFORM_INFO = {
    move: { label: 'Move', unit: 'px' },
    rotate: { label: 'Rotate', unit: '°' },
    scale: { label: 'Scale', unit: '%' }
};

/**
 * Get what the shortcuts transform, and the center to rotate and scale around.
 */
function getTargets(mode) {
    if (mode === Modes.RESHAPE) {
        const segments = getSelectedSegments();
        if (segments.length > 0) {
            const points = segments.map(segment => segment.point);
            const bounds = points.reduce((united, point) => united.include(point), new paper.Rectangle(points[0], points[0]));
            return {
                // Where each point and its handles started, so the points can be put back exactly
                segments: segments.map(segment => ({
                    segment,
                    point: segment.point.clone(),
                    handleIn: segment.handleIn.clone(),
                    handleOut: segment.handleOut.clone()
                })),
                center: bounds.center
            };
        }
    }
    const items = mode === Modes.RESHAPE ? getSelectedLeafItems() : getSelectedRootItems();
    if (items.length === 0) return null;
    const bounds = items.reduce((united, item) => united.unite(item.bounds), items[0].bounds);
    return { items, center: bounds.center };
}

class TransformShortcuts {
    /**
     * @param {function} getEditor Gets the editor's current mode, whether text is being edited, and its
     *     onUpdateImage and setSelectedItems callbacks
     */
    constructor(getEditor) {
        this.getEditor = getEditor;
        // The transform being typed: its type ('move', 'rotate', 'scale', or null while choosing one after G),
        // the axis to move along, the typed number, what it applies to, and the matrix applied to them so far
        this.transform = null;
        this.hud = null;
        this.blockContextMenu = false;
        this.handleKeyDown = this.handleKeyDown.bind(this);
        this.handlePointerDown = this.handlePointerDown.bind(this);
        this.handleContextMenu = this.handleContextMenu.bind(this);
        this.handleBlur = this.handleBlur.bind(this);
    }
    attach() {
        // Listen before everything else, so the keys typed for a transform don't also switch tools or delete things
        window.addEventListener('keydown', this.handleKeyDown, true);
        window.addEventListener('pointerdown', this.handlePointerDown, true);
        window.addEventListener('contextmenu', this.handleContextMenu, true);
        window.addEventListener('blur', this.handleBlur);
    }
    detach() {
        this.cancel();
        window.removeEventListener('keydown', this.handleKeyDown, true);
        window.removeEventListener('pointerdown', this.handlePointerDown, true);
        window.removeEventListener('contextmenu', this.handleContextMenu, true);
        window.removeEventListener('blur', this.handleBlur);
        if (this.hud) this.hud.remove();
        this.hud = null;
    }
    isShortcut(event) {
        if (event.repeat || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || !event.key) return false;
        if (event.key.toLowerCase() !== 'g') return false;
        const target = event.target;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable) {
            return false;
        }
        const editor = this.getEditor();
        return !editor.textEditing && (editor.mode === Modes.SELECT || editor.mode === Modes.RESHAPE);
    }
    start() {
        const targets = getTargets(this.getEditor().mode);
        if (!targets) return false;
        this.transform = { type: null, axis: null, text: '', targets, matrix: new paper.Matrix() };
        this.update();
        return true;
    }
    handleKeyDown(event) {
        if (!this.transform) {
            if (this.isShortcut(event) && this.start()) {
                event.preventDefault();
                event.stopPropagation();
            }
            return;
        }
        // Shortcuts like save and undo apply the transform first
        if (event.ctrlKey || event.metaKey) {
            this.confirm();
            return;
        }
        event.preventDefault();
        event.stopPropagation();

        const transform = this.transform;
        const key = event.key || '';
        const lowerKey = key.toLowerCase();
        if (key === 'Escape') {
            this.cancel();
            return;
        } else if (key === 'Enter') {
            this.confirm();
            return;
        } else if (TRANSFORM_KEYS[lowerKey]) {
            const type = TRANSFORM_KEYS[lowerKey];
            if (type !== transform.type) {
                // Switching to another transform starts it over
                this.reset();
                transform.type = type;
            }
            transform.axis = type === 'move' ? lowerKey : null;
        } else if (lowerKey === 'g') {
            // Back to choosing a transform
            this.reset();
            transform.type = null;
            transform.axis = null;
        } else if (!transform.type) {
            // Nothing to type a number into until a transform is chosen
            return;
        } else if (key === 'Backspace') {
            transform.text = transform.text.slice(0, -1);
        } else if (key === '-') {
            // Like Blender, minus flips the direction (or, when scaling, mirrors)
            transform.text = transform.text.startsWith('-') ? transform.text.slice(1) : `-${transform.text}`;
        } else if (/^[0-9]$/.test(key)) {
            transform.text += key;
        } else if (key === '.' || key === ',') {
            if (!transform.text.includes('.')) transform.text += '.';
        } else {
            return;
        }
        this.update();
    }
    handlePointerDown(event) {
        if (!this.transform) return;
        if (event.button === 2) {
            this.cancel();
            this.blockContextMenu = true;
        } else {
            this.confirm();
        }
        // A click on the canvas only finishes the transform, without also selecting or drawing
        if (event.target === paper.view.element) {
            event.preventDefault();
            event.stopPropagation();
        }
    }
    handleContextMenu(event) {
        if (this.blockContextMenu) {
            this.blockContextMenu = false;
            event.preventDefault();
        }
    }
    handleBlur() {
        this.confirm();
    }
    /** The typed number, or null if nothing (or only a minus or point) has been typed */
    getValue() {
        const value = parseFloat(this.transform.text);
        return isNaN(value) ? null : value;
    }
    /**
     * The matrix for the transform as typed so far, from where the targets started.
     */
    getMatrix() {
        const { type, axis, targets } = this.transform;
        const value = this.getValue();
        const matrix = new paper.Matrix();
        if (value === null) return matrix;
        if (type === 'move') {
            const distance = value * EDITOR_UNITS_PER_PIXEL;
            matrix.translate(axis === 'x' ? new paper.Point(distance, 0) : new paper.Point(0, -distance));
        } else if (type === 'rotate') {
            matrix.rotate(value, targets.center);
        } else if (type === 'scale' && value !== 0) {
            // Scaling to 0 would flatten the selection for good, so it waits for the rest of the number (like 0.5)
            matrix.scale(value / 100, targets.center);
        }
        return matrix;
    }
    /**
     * Transform the targets by `matrix` from where they started.
     */
    apply(matrix) {
        const transform = this.transform;
        const { segments, items } = transform.targets;
        if (segments) {
            const origin = matrix.transform(new paper.Point(0, 0));
            for (const start of segments) {
                start.segment.point = matrix.transform(start.point);
                // Handles are relative to their point, so they only turn and stretch, without moving
                start.segment.handleIn = matrix.transform(start.handleIn).subtract(origin);
                start.segment.handleOut = matrix.transform(start.handleOut).subtract(origin);
            }
        } else {
            // Undo the transform applied so far and apply the new one, in one step
            const change = matrix.appended(transform.matrix.inverted());
            if (!change.isIdentity()) {
                for (const item of items) item.transform(change);
            }
        }
        transform.matrix = matrix;
    }
    /** Put the targets back where they started, keeping the transform open */
    reset() {
        this.apply(new paper.Matrix());
        this.transform.text = '';
    }
    update() {
        if (this.transform.type) this.apply(this.getMatrix());
        // Redraw the selection box around the changed shapes
        this.getEditor().setSelectedItems();
        this.showHud();
    }
    confirm() {
        const transform = this.transform;
        if (!transform) return;
        this.transform = null;
        this.hideHud();
        if (!transform.matrix.isIdentity()) {
            const editor = this.getEditor();
            editor.onUpdateImage();
            editor.setSelectedItems();
        }
    }
    cancel() {
        if (!this.transform) return;
        this.apply(new paper.Matrix());
        this.transform = null;
        this.hideHud();
        this.getEditor().setSelectedItems();
    }
    /** Which way the typed number moves, turns or scales the selection, for the HUD */
    getDirection() {
        const { type, axis } = this.transform;
        const value = this.getValue();
        if (!value) return '';
        if (type === 'rotate') return value > 0 ? 'clockwise' : 'counterclockwise';
        if (type === 'scale') {
            if (value < 0) return 'mirrored';
            return value > 100 ? 'larger' : value < 100 ? 'smaller' : '';
        }
        if (axis === 'x') return value > 0 ? 'right' : 'left';
        return value > 0 ? 'up' : 'down';
    }
    showHud() {
        if (!this.hud) {
            this.hud = document.createElement('div');
            this.hud.className = 'vetch-transform-hud';
            document.body.appendChild(this.hud);
        }
        const transform = this.transform;
        const element = (className, text, children) => {
            const el = document.createElement('span');
            el.className = className;
            if (text) el.textContent = text;
            if (children) el.append(...children);
            return el;
        };
        const key = letter => element('vetch-transform-key', letter);
        const option = (keys, text) => element('vetch-transform-option', null, [...keys.map(key), text]);
        const divider = () => element('vetch-transform-divider');
        const hint = text => element('vetch-transform-hint', text);

        let parts;
        if (!transform.type) {
            parts = [
                element('vetch-transform-label', 'Transform'),
                divider(),
                option(['X', 'Y'], 'Move'),
                option(['R'], 'Rotate'),
                option(['S'], 'Scale'),
                divider(),
                hint('Esc to cancel')
            ];
        } else {
            const info = TRANSFORM_INFO[transform.type];
            const label = transform.type === 'move' ? `${info.label} ${transform.axis.toUpperCase()}` : info.label;
            // Looks like a focused number field, with a caret where the next digit goes
            const field = element('vetch-transform-field', null, [
                element('vetch-transform-number', transform.text || (transform.type === 'scale' ? '100' : '0')),
                element('vetch-transform-caret'),
                element('vetch-transform-unit', info.unit)
            ]);
            if (!transform.text) field.classList.add('vetch-transform-field-empty');
            const direction = this.getDirection();
            parts = [
                element('vetch-transform-label', label),
                field,
                ...(direction ? [element('vetch-transform-readout', direction)] : []),
                divider(),
                hint('Enter to apply · Esc to cancel')
            ];
        }
        this.hud.replaceChildren(...parts);

        // Centered at the bottom of the canvas
        const canvas = paper.view && paper.view.element;
        if (canvas) {
            const rect = canvas.getBoundingClientRect();
            this.hud.style.left = `${rect.left + (rect.width / 2)}px`;
            this.hud.style.top = `${rect.bottom - 16}px`;
        }
        this.hud.style.display = '';
    }
    hideHud() {
        if (this.hud) this.hud.style.display = 'none';
    }
}

export default TransformShortcuts;
