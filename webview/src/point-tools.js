/**
 * Point editing helpers for the Vetch SVG editor.
 * Provides midpoint insertion, line caps, and the angle and handle lengths of curved points for the point
 * selection (reshape) tool, and stitches back together points that were split in two.
 */
import paper from '@scratch/paper';
import { getGuideLayer } from './layer';
import { getSelectedLeafItems, getSelectedSegments } from './selection';

const EDITOR_UNITS_PER_PIXEL = 2;
// How close two points must be to count as one, in the SVG's pixels. Saving rounds a path's points to 5 decimals,
// so a closed path could load with its last point a hair away from its first.
const SAME_POINT_TOLERANCE = 1e-3;

/**
 * Get the curve that directly connects two points of the same path, or null if they aren't neighbors.
 */
function getConnectingCurve(segmentA, segmentB) {
    if (segmentA.path !== segmentB.path) return null;
    // A segment's curve runs from it to the next segment (wrapping around on closed paths)
    if (segmentA.next === segmentB) return segmentA.curve;
    if (segmentB.next === segmentA) return segmentB.curve;
    return null;
}

/**
 * Get the curve between the two selected points, if exactly two connected points are selected.
 */
function getSelectedCurve() {
    const segments = getSelectedSegments();
    if (segments.length !== 2) return null;
    return getConnectingCurve(segments[0], segments[1]);
}

/**
 * Check if Midpoint can be used (exactly two selected points joined by a line or curve).
 */
export function canInsertMidpoint() {
    return getSelectedCurve() !== null;
}

/**
 * Split a curve halfway along its length, keeping its shape.
 * @returns {paper.Segment} the new point
 */
export function divideCurveAtMidpoint(curve) {
    return curve.path.divideAt(curve.getLocationAt(curve.length / 2));
}

/**
 * Midpoint: Add a point exactly halfway between the two selected points and select it.
 */
export function insertMidpoint(setSelectedItems, onUpdateImage) {
    const curve = getSelectedCurve();
    if (!curve) return;

    const newSegment = divideCurveAtMidpoint(curve);
    if (!newSegment) return;
    // Match clicking on a line: a point added to a straight line is made smooth
    if (!newSegment.hasHandles()) newSegment.smooth();

    // Select only the new point so it can be dragged right away
    for (const segment of getSelectedSegments()) {
        segment.selected = false;
    }
    newSegment.selected = true;

    setSelectedItems();
    onUpdateImage();
    if (document.activeElement) document.activeElement.blur();
}

/**
 * Get the selected paths that have ends, and so line caps (compound paths hold the style for their parts).
 */
function getSelectedOpenPaths() {
    const paths = [];
    for (const item of getSelectedLeafItems()) {
        if (!(item instanceof paper.Path) || item.closed) continue;
        const styled = item.parent instanceof paper.CompoundPath ? item.parent : item;
        if (!paths.includes(styled)) paths.push(styled);
    }
    return paths;
}

/**
 * Check if a line cap can be applied (an open path is selected).
 */
export function canSetLineCap() {
    return getSelectedOpenPaths().length > 0;
}

/**
 * Get the line cap shared by the selected open paths: 'butt', 'round', 'square', or null if they differ.
 */
export function getSelectedLineCap() {
    const paths = getSelectedOpenPaths();
    if (paths.length === 0) return null;
    const cap = paths[0].strokeCap;
    return paths.every(path => path.strokeCap === cap) ? cap : null;
}

/**
 * Apply a line cap ('butt', 'round' or 'square') to the selected open paths.
 */
export function setLineCap(cap, onUpdateImage) {
    let changed = false;
    for (const path of getSelectedOpenPaths()) {
        if (path.strokeCap !== cap) {
            path.strokeCap = cap;
            changed = true;
        }
    }
    if (changed) onUpdateImage();
    return changed;
}

// ── Curve angle and handle lengths ──
// A curved point's handles are measured as they look on the canvas (after any scaling or rotating of the groups
// they're in), in SVG pixels. The angle is the direction the curve leaves the point in: 0° points right and
// angles go counterclockwise, so 90° points up.

const SIDES = ['in', 'out'];

function getHandle(segment, side) {
    return side === 'in' ? segment.handleIn : segment.handleOut;
}

function setHandle(segment, side, handle) {
    if (side === 'in') segment.handleIn = handle;
    else segment.handleOut = handle;
}

/** Whether a side of a point has a handle that shapes a curve (the ends of open paths have one side only) */
function hasSide(segment, side) {
    return !!(side === 'in' ? segment.getPrevious() : segment.getNext());
}

/** A handle as it looks on the canvas */
function toCanvas(segment, handle) {
    const matrix = segment.path.globalMatrix;
    return matrix.transform(handle).subtract(matrix.transform(new paper.Point(0, 0)));
}

/** A handle as it looks on the canvas, back in the coordinates of its path */
function fromCanvas(segment, handle) {
    const matrix = segment.path.globalMatrix;
    return matrix.inverseTransform(handle).subtract(matrix.inverseTransform(new paper.Point(0, 0)));
}

/**
 * Get the selected points that are curved: those with a handle sticking out on a side that has a curve.
 */
function getSelectedCurvedSegments() {
    return getSelectedSegments().filter(segment =>
        SIDES.some(side => hasSide(segment, side) && !getHandle(segment, side).isZero()));
}

/** The direction (on the canvas) the curve leaves a curved point in */
function getDirection(segment) {
    if (hasSide(segment, 'out') && !segment.handleOut.isZero()) return toCanvas(segment, segment.handleOut);
    return toCanvas(segment, segment.handleIn).negate();
}

/** Angle in degrees from 0 to 360, counterclockwise from pointing right */
function getAngle(segment) {
    const angle = -getDirection(segment).angle;
    return ((angle % 360) + 360) % 360;
}

/**
 * Get the value shared by all `values`: undefined if there are none, or null if they differ.
 */
function sharedValue(values, isSame) {
    if (values.length === 0) return undefined;
    return values.every(value => isSame(value, values[0])) ? values[0] : null;
}

/**
 * Get the angle of the selected curved points, in degrees.
 * @returns {?number} the angle; undefined if no curved points are selected, or null if their angles differ
 */
export function getSelectedCurveAngle() {
    const angles = getSelectedCurvedSegments().map(getAngle);
    return sharedValue(angles, (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180) < 0.01);
}

/**
 * Turn the selected curved points so their curves leave them at `angle` degrees. Both handles of a point turn
 * together, so a point whose handles have been split keeps the angle between them.
 * @returns {boolean} whether anything changed
 */
export function setSelectedCurveAngle(angle) {
    let changed = false;
    for (const segment of getSelectedCurvedSegments()) {
        // Turning counterclockwise on the canvas is a negative angle for paper.js, whose y axis points down
        const turn = getAngle(segment) - angle;
        if (Math.abs(turn) < 1e-9) continue;
        for (const side of SIDES) {
            const handle = getHandle(segment, side);
            if (!handle.isZero()) setHandle(segment, side, fromCanvas(segment, toCanvas(segment, handle).rotate(turn)));
        }
        changed = true;
    }
    refreshCurveHandleHighlight();
    return changed;
}

/**
 * Get the lengths of the handles of the selected curved points, in SVG pixels.
 * @returns {?{in: ?number, out: ?number}} null if no curved points are selected. Each length is undefined if
 *     none of the points have that side (like the start of an open path), or null if they differ.
 */
export function getSelectedCurveLengths() {
    const segments = getSelectedCurvedSegments();
    if (segments.length === 0) return null;
    const lengths = {};
    for (const side of SIDES) {
        const values = segments.filter(segment => hasSide(segment, side))
            .map(segment => toCanvas(segment, getHandle(segment, side)).length / EDITOR_UNITS_PER_PIXEL);
        lengths[side] = sharedValue(values, (a, b) => Math.abs(a - b) < 0.01);
    }
    return lengths;
}

/**
 * Set the length of one handle ('in' for the one toward the previous point, 'out' for the next) of the selected
 * curved points, keeping its direction.
 * @param {number} length Length in SVG pixels (0 removes the handle)
 * @returns {boolean} whether anything changed
 */
export function setSelectedCurveLength(side, length) {
    const otherSide = side === 'in' ? 'out' : 'in';
    let changed = false;
    for (const segment of getSelectedCurvedSegments()) {
        if (!hasSide(segment, side)) continue;
        const handle = toCanvas(segment, getHandle(segment, side));
        // A handle that has been pulled in all the way points away from the other one again
        const direction = handle.isZero() ? toCanvas(segment, getHandle(segment, otherSide)).negate() : handle;
        if (direction.isZero()) continue;
        const newHandle = direction.normalize(Math.max(0, length) * EDITOR_UNITS_PER_PIXEL);
        if (newHandle.getDistance(handle) < 1e-9) continue;
        setHandle(segment, side, fromCanvas(segment, newHandle));
        changed = true;
    }
    refreshCurveHandleHighlight();
    return changed;
}

// Rings around the handles a length field changes, while the field is hovered or focused
let highlightedSide = null;
let highlights = [];

function drawHandleHighlight() {
    for (const highlight of highlights) highlight.remove();
    highlights = [];
    if (!highlightedSide) return;
    const segments = getSelectedCurvedSegments();
    // Without curved points the length fields are gone, so nothing is hovered anymore
    if (segments.length === 0) highlightedSide = null;
    const zoom = paper.view.zoom;
    for (const segment of segments) {
        if (!hasSide(segment, highlightedSide)) continue;
        const handle = getHandle(segment, highlightedSide);
        const highlight = new paper.Path.Circle({
            center: segment.path.localToGlobal(segment.point.add(handle)),
            radius: 8 / zoom,
            strokeColor: '#C000E0',
            strokeWidth: 2 / zoom,
            guide: true,
            data: { isHelperItem: true, noSelect: true, noHover: true },
            insert: false
        });
        getGuideLayer().addChild(highlight);
        highlights.push(highlight);
    }
}

/**
 * Redraw the rings around the highlighted handles, after the points or the selection changed.
 */
export function refreshCurveHandleHighlight() {
    if (highlightedSide) drawHandleHighlight();
}

/**
 * Ring the handles on one side ('in' or 'out') of the selected curved points, or remove the rings (null).
 */
export function highlightCurveHandles(side) {
    highlightedSide = side;
    drawHandleHighlight();
}

/**
 * Whether the curve from one point to the next goes nowhere: the points are in the same place, with no handles
 * between them.
 */
function isEmptyCurve(from, to) {
    return from.point.isClose(to.point, SAME_POINT_TOLERANCE) &&
        from.handleOut.length <= SAME_POINT_TOLERANCE && to.handleIn.length <= SAME_POINT_TOLERANCE;
}

/**
 * Stitch points that were split in two back together: two neighboring points of a path in the same place, one with
 * the handle for the curve on one side and the other with the handle for the other side, become one point with both
 * handles. This happened to curved points where closed paths start and end, each time an SVG saved by an older
 * Vetch was loaded.
 * @param {paper.Item} item The item to fix, with any paths in it (groups and compound paths)
 * @returns {boolean} whether any points were stitched
 */
export function stitchSplitPoints(item) {
    const paths = item instanceof paper.Path ? [item] : item.getItems({ class: paper.Path });
    let stitched = false;
    for (const path of paths) {
        const segments = path.segments;
        let i = 0;
        while (segments.length > 2 && i < segments.length) {
            const isLast = i === segments.length - 1;
            if (isLast && !path.closed) break;
            const segment = segments[i];
            const next = isLast ? segments[0] : segments[i + 1];
            if (!isEmptyCurve(segment, next)) {
                i++;
                continue;
            }
            // Where a closed path starts, keep its first point
            if (isLast) {
                next.handleIn = segment.handleIn;
                segment.remove();
            } else {
                segment.handleOut = next.handleOut;
                next.remove();
            }
            stitched = true;
        }
    }
    return stitched;
}
