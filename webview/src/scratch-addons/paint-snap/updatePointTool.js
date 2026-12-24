// pSVG: Snapping for points and curve handles dragged with the point selection (reshape) tool. The dragged point
// or handle snaps onto other points (if "Points of other shapes" is on), the page center and object centers; otherwise it lines up with other
// points, the page and objects along each axis. A handle also lines up with its own point, so it can be made
// level or upright.
import PointTool from "scratch-paint/src/helper/selection-tools/point-tool.js";
import HandleTool from "scratch-paint/src/helper/selection-tools/handle-tool.js";
import { getSelectedLeafItems, getSelectedSegments } from "scratch-paint/src/helper/selection.js";
import createSnapPoints from "./genSnapPoints.js";
import { loadModules } from "./helpers.js";
import { snapsWhile, snapTo, threshold, guideColor } from "./state.js";
import { trackDrag, endDrag } from "./dragReplay.js";

export const updatePointTool = (paper) => {
  const lib = loadModules(paper);
  const {
    math: { checkPointsClose },
    layer: { getLayer },
  } = lib;

  const guideData = { isHelperItem: true, noSelect: true, noHover: true, saPaintSnapGuide: true };
  let guides = [];

  const removeGuides = () => {
    for (const guide of guides) guide.remove();
    guides = [];
  };

  const addGuideLine = (from, to) => {
    const line = new paper.Path.Line({
      from,
      to,
      strokeColor: new paper.Color(guideColor),
      strokeWidth: 1 / paper.view.zoom,
      guide: true,
      data: guideData,
      insert: false,
    });
    getLayer("isGuideLayer").addChild(line);
    guides.push(line);
  };

  const addGuidePoint = (center) => {
    const point = new paper.Group({
      children: [
        new paper.Path.Circle({ center, radius: 5.5 / paper.view.zoom, fillColor: "black", opacity: 0.12, insert: false }),
        new paper.Path.Circle({ center, radius: 4 / paper.view.zoom, fillColor: new paper.Color(guideColor), insert: false }),
      ],
      guide: true,
      data: guideData,
      insert: false,
    });
    getLayer("isGuideLayer").addChild(point);
    guides.push(point);
  };

  // Everything the dragged point can snap to. The points that aren't being dragged stay where they are, so this
  // is worked out once per drag.
  const getSnapTargets = () => {
    const paintLayer = getLayer("isPaintingLayer");
    const targets = { points: [], xs: [], ys: [] };
    const { to } = createSnapPoints(paper, new paper.Rectangle(), lib, paintLayer.children);
    for (const target of Object.values(to)) {
      if (target.type === "point") targets.points.push(target.value);
      else if (target.type === "xcoord" || target.type === "itemSideVert") targets.xs.push(target.value);
      else if (target.type === "ycoord" || target.type === "itemSideHoriz") targets.ys.push(target.value);
    }
    const addSegments = (item) => {
      if (item.data.isHelperItem || item.guide || item.locked) return;
      if (item.children) {
        for (const child of item.children) addSegments(child);
      } else if (item.segments) {
        for (const segment of item.segments) {
          if (segment.selected) continue;
          targets.points.push(segment.point);
          targets.xs.push(segment.point.x);
          targets.ys.push(segment.point.y);
        }
      }
    };
    if (snapTo.objectPoints) {
      for (const item of paintLayer.children) addSegments(item);
    }
    return targets;
  };

  const closest = (values, value, maxDistance) => {
    let best = null;
    for (const candidate of values) {
      const distance = Math.abs(candidate - value);
      if (distance < maxDistance && (best === null || distance < Math.abs(best - value))) best = candidate;
    }
    return best;
  };

  // Where the dragged point goes: onto a nearby point, or lined up along each axis
  const snap = (point, targets) => {
    const maxDistance = threshold / paper.view.zoom;
    let snapPoint = null;
    for (const target of targets.points) {
      if (
        checkPointsClose(point, target, maxDistance) &&
        (!snapPoint || point.getDistance(target) < point.getDistance(snapPoint))
      ) {
        snapPoint = target;
      }
    }
    if (snapPoint) {
      addGuidePoint(snapPoint);
      return snapPoint;
    }

    const snapped = point.clone();
    const bounds = paper.view.bounds;
    const x = closest(targets.xs, point.x, maxDistance);
    const y = closest(targets.ys, point.y, maxDistance);
    if (x !== null) snapped.x = x;
    if (y !== null) snapped.y = y;
    if (x !== null) addGuideLine(new paper.Point(x, bounds.top), new paper.Point(x, bounds.bottom));
    if (y !== null) addGuideLine(new paper.Point(bounds.left, y), new paper.Point(bounds.right, y));
    return snapped;
  };

  const oldMouseDown = PointTool.prototype.onMouseDown;
  PointTool.prototype.onMouseDown = function (hitProperties) {
    oldMouseDown.call(this, hitProperties);
    this.saDraggedSegment = hitProperties.hitResult.segment;
    this.saSnapTargets = null;
  };

  const oldMouseDrag = PointTool.prototype.onMouseDrag;
  PointTool.prototype.onMouseDrag = function (event) {
    trackDrag(this, event);
    removeGuides();
    // Shift keeps the drag to 45° angles instead
    if (event.modifiers.shift || !this.saDraggedSegment) {
      oldMouseDrag.call(this, event);
      return;
    }

    // A click will deselect, but a drag will not
    this.deselectOnMouseUp = null;
    this.invertDeselect = false;
    this.deleteOnMouseUp = null;
    this.lastPoint = event.point;

    const selectedSegments = getSelectedSegments();
    for (const segment of selectedSegments) {
      if (!segment.origPoint) segment.origPoint = segment.point.clone();
    }

    // Points go where the drag puts them from where they started (scratch-paint's own drag moves them by how
    // far the mouse moved since the last event, which would keep the last snap if snapping is turned off)
    const dragged = this.saDraggedSegment;
    let moveVector = event.point.subtract(event.downPoint);
    if (snapsWhile("editingPoints")) {
      if (!this.saSnapTargets) this.saSnapTargets = getSnapTargets();
      const start = dragged.origPoint || dragged.point;
      moveVector = snap(start.add(moveVector), this.saSnapTargets).subtract(start);
    }
    for (const segment of selectedSegments) {
      segment.point = segment.origPoint.add(moveVector);
    }
  };

  const oldMouseUp = PointTool.prototype.onMouseUp;
  PointTool.prototype.onMouseUp = function (...args) {
    endDrag();
    removeGuides();
    this.saDraggedSegment = null;
    this.saSnapTargets = null;
    return oldMouseUp.apply(this, args);
  };

  // ── Curve handles ──
  // scratch-paint's own handle drag moves handles by how far the mouse moved since the last event. This one puts
  // them where the drag puts them from where they started, so they can snap (and stop snapping) cleanly.

  const oldHandleMouseDown = HandleTool.prototype.onMouseDown;
  HandleTool.prototype.onMouseDown = function (hitProperties) {
    oldHandleMouseDown.call(this, hitProperties);
    this.saDraggedSegment = hitProperties.hitResult.segment;
    this.saSnapTargets = null;
  };

  // A vector on the canvas, in the coordinates of a path
  const toPath = (path, vector) => {
    const matrix = path.globalMatrix;
    return matrix.inverseTransform(vector).subtract(matrix.inverseTransform(new paper.Point(0, 0)));
  };

  const oldHandleMouseDrag = HandleTool.prototype.onMouseDrag;
  HandleTool.prototype.onMouseDrag = function (event) {
    trackDrag(this, event);
    removeGuides();
    const dragged = this.saDraggedSegment;
    const side = this.hitType === "handle-in" ? "in" : this.hitType === "handle-out" ? "out" : null;
    if (!dragged || !side) {
      oldHandleMouseDrag.call(this, event);
      return;
    }
    const handleName = side === "in" ? "handleIn" : "handleOut";
    const otherName = side === "in" ? "handleOut" : "handleIn";

    this.selectedItems = getSelectedLeafItems();
    const segments = [];
    for (const item of this.selectedItems) {
      if (!item.segments) continue;
      for (const segment of item.segments) {
        if (!segment[handleName].selected) continue;
        // Where the point and its handles started, for the snapping and for the end of the drag
        if (!segment.origPoint) segment.origPoint = segment.point.clone();
        if (!segment.saOrigHandles) {
          segment.saOrigHandles = { handleIn: segment.handleIn.clone(), handleOut: segment.handleOut.clone() };
        }
        segments.push(segment);
      }
    }
    if (!dragged.saOrigHandles) {
      oldHandleMouseDrag.call(this, event);
      return;
    }

    let moveVector = event.point.subtract(event.downPoint);
    if (snapsWhile("editingPoints")) {
      const anchor = dragged.path.localToGlobal(dragged.point);
      if (!this.saSnapTargets) {
        this.saSnapTargets = getSnapTargets();
        this.saSnapTargets.xs.push(anchor.x);
        this.saSnapTargets.ys.push(anchor.y);
      }
      const start = dragged.path.localToGlobal(dragged.point.add(dragged.saOrigHandles[handleName]));
      let snapped = snap(start.add(moveVector), this.saSnapTargets);
      // A handle on top of its own point would flatten the curve there
      if (snapped.getDistance(anchor) < 1e-6) {
        removeGuides();
        snapped = start.add(moveVector);
      }
      moveVector = snapped.subtract(start);
    }

    for (const segment of segments) {
      const orig = segment.saOrigHandles;
      const handle = orig[handleName].add(toPath(segment.path, moveVector));
      segment[handleName] = handle;
      // Like scratch-paint: the other handle stays in line (keeping its length), unless Option/Alt is held or the
      // handles were already split
      if (!event.modifiers.option && !event.modifiers.alt && orig.handleOut.isColinear(orig.handleIn) &&
        !handle.isZero()) {
        segment[otherName] = handle.multiply(-orig[otherName].length / handle.length);
      } else {
        segment[otherName] = orig[otherName];
      }
    }
  };

  const oldHandleMouseUp = HandleTool.prototype.onMouseUp;
  HandleTool.prototype.onMouseUp = function (...args) {
    endDrag();
    removeGuides();
    for (const item of this.selectedItems || []) {
      for (const segment of item.segments || []) segment.saOrigHandles = null;
    }
    this.saDraggedSegment = null;
    this.saSnapTargets = null;
    return oldHandleMouseUp.apply(this, args);
  };
};
