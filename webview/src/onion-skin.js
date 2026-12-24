/**
 * Draws onion skinning in the Vetch SVG editor (settings and frames from onion-state.js): the previous and next
 * frames, faded (and tinted, in Tint mode), over or under the drawing, and the reference image under everything.
 *
 * They're on two layers of their own, just under and just over the drawing's layer. Nothing on them can be
 * selected, snapped to or saved: the editor takes them out while it saves or takes an undo snapshot (see the
 * layer.js patch in patch.js), and keeps them when it clears its layers (undo, reloading the file).
 *
 * Frames line up the way each file opens in its own editor: by its origin (rotation center), or centered if it
 * has none. Pictures are centered, one pixel to one SVG pixel.
 */
import paper from '@scratch/paper';
import {CENTER} from 'scratch-paint/src/helper/view.js';
import {scaleWithStrokes} from 'scratch-paint/src/helper/math.js';
import {getOnionState, subscribeToOnion} from './onion-state.js';

const ROTATION_CENTER = /<!--rotationCenter:(-?[\d.]+):(-?[\d.]+)-->/;
const EDITOR_UNITS_PER_PIXEL = 2;

let behindLayer = null;
let frontLayer = null;
let store = null;
let renderGeneration = 0;

// ── Layers ──

const getPaintingLayer = () => paper.project && paper.project.layers.find(layer => layer.data.isPaintingLayer);

const makeLayer = side => {
  const active = paper.project.activeLayer;
  const layer = new paper.Layer();
  layer.data.isVetchOnionLayer = true;
  layer.data.onionSide = side;
  layer.locked = true;
  if (active) active.activate();
  return layer;
};

/**
 * Keep the layers just under and over the drawing (an undo puts a new drawing layer on top). Returns false while
 * they can't be drawn on: before the editor is ready, and while it saves (it takes them out meanwhile).
 */
const placeLayers = () => {
  const painting = getPaintingLayer();
  if (!painting) return false;
  if (!behindLayer) behindLayer = makeLayer('behind');
  if (!frontLayer) frontLayer = makeLayer('front');
  const layers = paper.project.layers;
  if (!layers.includes(behindLayer) || !layers.includes(frontLayer)) return false;
  if (behindLayer.index !== painting.index - 1) behindLayer.insertBelow(painting);
  if (frontLayer.index !== painting.index + 1) frontLayer.insertAbove(painting);
  return true;
};

// ── Turning files into shapes ──

const whenLoaded = raster => new Promise(resolve => {
  if (raster.loaded) resolve();
  else {
    raster.onLoad = () => resolve();
    raster.onError = () => resolve();
  }
});

/** An SVG frame placed the way the editor opens it (paper-canvas.jsx importSvg and initializeSvg). */
const importSvgFrame = async text => {
  let svg = text;
  let rotationCenter = null;
  const match = svg.match(ROTATION_CENTER);
  if (match) {
    rotationCenter = new paper.Point(parseFloat(match[1]), parseFloat(match[2]));
    svg = svg.replace(ROTATION_CENTER, '');
  }
  svg = svg.replace(/<!--\s*x="[^"]+"\s*y="[^"]+"\s*-->/g, '').trim();
  if (!svg) return null;
  svg = svg.split(/<\s*svg:/).join('<').split(/<\/\s*svg:/).join('</');
  const svgAttrs = svg.match(/<svg [^>]*>/);
  if (svgAttrs && svgAttrs[0].indexOf('xmlns=') === -1) {
    svg = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  }
  const svgDom = new DOMParser().parseFromString(svg, 'image/svg+xml');
  if (svgDom.getElementsByTagName('parsererror').length > 0) return null;
  const viewBox = svgDom.documentElement.getAttribute('viewBox');
  const viewBoxOrigin = viewBox ? viewBox.trim().split(/[\s,]+/).map(parseFloat) : null;

  let item = await new Promise(resolve => {
    try {
      paper.project.importSVG(svg, {expandShapes: true, insert: false, onLoad: resolve, onError: () => resolve(null)});
    } catch (e) {
      resolve(null);
    }
  });
  if (!item) return null;
  await Promise.all(item.getItems({class: paper.Raster}).map(whenLoaded));
  const width = item.bounds.width;
  const height = item.bounds.height;
  if (item.clipped) {
    for (const child of item.children) {
      if (child.isClipMask()) {
        child.remove();
        break;
      }
    }
    item.clipped = false;
  }
  if (item instanceof paper.Group && item.children.length === 1) item = item.reduce();
  scaleWithStrokes(item, EDITOR_UNITS_PER_PIXEL, new paper.Point());
  if (rotationCenter) {
    if (viewBoxOrigin && viewBoxOrigin.length >= 2 && !isNaN(viewBoxOrigin[0]) && !isNaN(viewBoxOrigin[1])) {
      rotationCenter = rotationCenter.subtract(viewBoxOrigin[0], viewBoxOrigin[1]);
    }
    item.translate(CENTER.subtract(rotationCenter.multiply(EDITOR_UNITS_PER_PIXEL)));
  } else {
    item.translate(CENTER.subtract(width, height));
  }
  return item;
};

/** A picture, centered on the origin, one pixel to one SVG pixel. */
const importPicture = async source => {
  const raster = new paper.Raster({source, insert: false});
  await whenLoaded(raster);
  if (!raster.width || !raster.height) return null;
  raster.scale(EDITOR_UNITS_PER_PIXEL);
  raster.position = CENTER;
  return raster;
};

const hash = text => {
  let value = 5381;
  for (let i = 0; i < text.length; i += Math.ceil(text.length / 20000) || 1) {
    value = ((value * 33) ^ text.charCodeAt(i)) >>> 0;
  }
  return `${text.length}:${value}`;
};

// Imported frames and reference images, by what they were made from
const templates = new Map();
const getTemplate = (key, make) => {
  if (!templates.has(key)) templates.set(key, make().catch(() => null));
  return templates.get(key);
};

const frameTemplate = frame => {
  const content = frame.kind === 'svg' ? frame.text || '' : frame.dataUrl || '';
  return getTemplate(`frame:${frame.id}:${hash(content)}`, () =>
    (frame.kind === 'svg' ? importSvgFrame(content) : importPicture(content)));
};

// The reference image is fetched (not loaded straight from its URL) so the canvas never holds an image from
// another origin, which would stop the editor from reading its pixels
const referenceTemplate = (url, file) => getTemplate(`reference:${file}`, async () => {
  const response = await fetch(url);
  if (!response.ok) return null;
  if (/\.svg$/i.test(file)) return importSvgFrame(await response.text());
  const objectUrl = URL.createObjectURL(await response.blob());
  try {
    return await importPicture(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
});

// ── Styling ──

// A color in the tint's hue: lighter parts lighter, darker parts darker, the same opacity
const tintColor = (color, tint) => {
  const lightness = (0.299 * color.red) + (0.587 * color.green) + (0.114 * color.blue);
  const k = 0.45 + (0.55 * lightness);
  return new paper.Color(tint.red * k, tint.green * k, tint.blue * k, color.alpha);
};

const tintPaint = (paint, tint) => {
  if (!paint) return paint;
  if (paint.type === 'gradient') {
    const copy = paint.clone();
    copy.gradient = {
      stops: paint.gradient.stops.map(stop => [tintColor(stop.color, tint), stop.offset]),
      radial: paint.gradient.radial
    };
    return copy;
  }
  return tintColor(paint, tint);
};

const styledCopy = (template, opacity, tint) => {
  const copy = template.clone({insert: false, deep: true});
  for (const item of [copy, ...(copy.children ? copy.getItems({}) : [])]) {
    item.guide = true;
    item.locked = true;
    item.data = {...item.data, isHelperItem: true, noSelect: true, noHover: true};
    if (!tint) continue;
    if (item instanceof paper.Raster) {
      // Images go gray (their own colors would fight the tint)
      item.fillColor = new paper.Color({hue: 0, saturation: 0, brightness: 0.5});
    } else {
      if (item.fillColor) item.fillColor = tintPaint(item.fillColor, tint);
      if (item.strokeColor) item.strokeColor = tintPaint(item.strokeColor, tint);
    }
  }
  copy.opacity = opacity;
  return copy;
};

// ── Drawing ──

const render = async () => {
  const generation = ++renderGeneration;
  if (!paper.project || !placeLayers()) {
    // The editor isn't ready yet
    requestAnimationFrame(() => {
      if (generation === renderGeneration) render();
    });
    return;
  }
  const {onion, frames, reference, referenceUrl} = getOnionState();
  const wanted = [];
  if (onion.on) {
    for (const side of ['previous', 'next']) {
      frames[side].forEach((frame, distance) => {
        const opacity = Math.max(0, onion.opacity - (distance * onion.step)) / 100;
        if (opacity > 0) {
          const tint = onion.mode === 'tint' ? new paper.Color(side === 'previous' ? onion.tintPrevious : onion.tintNext) : null;
          wanted.push({frame, distance, opacity, tint});
        }
      });
    }
  }
  const showReference = onion.on && reference && reference.visible !== false && referenceUrl;
  const [frameItems, referenceItem] = await Promise.all([
    Promise.all(wanted.map(({frame}) => frameTemplate(frame))),
    showReference ? referenceTemplate(referenceUrl, reference.file) : null
  ]);
  if (generation !== renderGeneration) return;
  if (!placeLayers()) {
    requestAnimationFrame(() => {
      if (generation === renderGeneration) render();
    });
    return;
  }

  behindLayer.removeChildren();
  frontLayer.removeChildren();
  if (referenceItem) {
    const copy = styledCopy(referenceItem, Math.max(0, Math.min(100, reference.opacity ?? 50)) / 100, null);
    const scale = Math.max(1, reference.scale ?? 100) / 100;
    copy.scale(scale, CENTER);
    // x and y are in SVG pixels, right and up
    copy.translate(new paper.Point((reference.x || 0) * EDITOR_UNITS_PER_PIXEL, -(reference.y || 0) * EDITOR_UNITS_PER_PIXEL));
    behindLayer.addChild(copy);
  }
  const target = onion.layering === 'behind' ? behindLayer : frontLayer;
  // The farthest frames first, so nearer ones are on top
  wanted
    .map((entry, i) => ({...entry, template: frameItems[i]}))
    .filter(entry => entry.template)
    .sort((a, b) => b.distance - a.distance)
    .forEach(entry => target.addChild(styledCopy(entry.template, entry.opacity, entry.tint)));

  // Forget frames that aren't shown any more
  const used = new Set(wanted.map(({frame}) => {
    const content = frame.kind === 'svg' ? frame.text || '' : frame.dataUrl || '';
    return `frame:${frame.id}:${hash(content)}`;
  }));
  if (showReference) used.add(`reference:${reference.file}`);
  for (const key of templates.keys()) {
    if (!used.has(key)) templates.delete(key);
  }
  if (paper.view) paper.view.update();
};

/** Start drawing onion skinning. reduxStore: the editor's store (its changes can put the layers out of order). */
export function initOnionSkins (reduxStore) {
  if (store) return;
  store = reduxStore;
  subscribeToOnion(render);
  store.subscribe(() => {
    if (paper.project && behindLayer) placeLayers();
  });
  render();
}
