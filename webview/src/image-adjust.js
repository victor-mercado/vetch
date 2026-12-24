/**
 * Image colors and outlines for the Vetch SVG editor (copied to helper/image-adjust.js; see patch.js). An image's
 * Fill and Outline, chosen with the color pickers like a shape's, change how it looks:
 *   Fill: Color turns its hues around the color wheel (0 leaves them), Saturation goes from gray (0) through the image
 *     as it is (50) to twice as vivid (100), Brightness from black (0) through the image as it is (50) to white (100),
 *     and Opacity from invisible (0) to fully visible (100). An image with no fill is left as it is.
 *   Outline: a line of the outline's color and width around the visible (not transparent) part of the image, outside
 *     it, like a sticker's.
 * The image's own pixels never change. The SVG gets an SVG filter on the image (addImageFilters), and the editor
 * draws the image through the same filter, so both look the same. The fill and outline themselves are saved on the
 * <image> as fill, stroke and stroke-width, which is how the editor reads them back.
 */
import paper from '@scratch/paper';

// The fill that leaves an image as it is: color 0, saturation 50, brightness 50 (as the color picker shows it)
const IMAGE_NEUTRAL_FILL = 'rgb(128,64,64)';

const SVG_NS = 'http://www.w3.org/2000/svg';

const colorOf = color => {
    if (!color) return null;
    if (color.type === 'gradient') {
        const stops = color.gradient && color.gradient.stops;
        return stops && stops.length ? stops[0].color : null;
    }
    return color;
};

/**
 * What the image's fill and outline do, or null if they leave it as it is: {hue (degrees), saturation (0 to 2),
 * brightness (-1 black to 1 white), opacity (0 to 1), outline: {color, opacity, width (editor units)} or null}.
 * The fill is read the way the color picker shows it, in whole steps of 0 to 100.
 */
const getImageAdjustments = raster => {
    const fill = colorOf(raster.fillColor);
    let hue = 0;
    let saturation = 1;
    let brightness = 0;
    let opacity = 1;
    if (fill) {
        // HSB, as the color picker uses (paper's saturation of an RGB color is HSL's)
        const hsb = fill.convert('hsb');
        hue = (Math.round(hsb.hue / 3.6) % 100) * 3.6;
        saturation = Math.round(hsb.saturation * 100) / 50;
        brightness = (Math.round(hsb.brightness * 100) - 50) / 50;
        opacity = Math.max(0, Math.min(1, fill.alpha));
    }
    const stroke = colorOf(raster.strokeColor);
    const outline = stroke && stroke.alpha > 0 && raster.strokeWidth > 0 ? {
        color: new paper.Color(stroke.red, stroke.green, stroke.blue).toCSS(true),
        opacity: stroke.alpha,
        width: raster.strokeWidth
    } : null;
    if (hue === 0 && saturation === 1 && brightness === 0 && opacity === 1 && !outline) return null;
    return {hue, saturation, brightness, opacity, outline};
};

// How far the outline reaches past the image, in the image's pixels (across, down)
const outlineReach = (raster, outline) => {
    if (!outline) return {x: 0, y: 0};
    const {a, b, c, d} = raster.matrix;
    const scaleX = Math.hypot(a, b) || 1;
    const scaleY = Math.hypot(c, d) || 1;
    return {x: outline.width / scaleX, y: outline.width / scaleY};
};

const round = value => Math.round(value * 10000) / 10000;

// The filter's steps, in the image's pixels
const filterPrimitives = (adjust, reach) => {
    const steps = [];
    let last = 'SourceGraphic';
    if (adjust.hue !== 0) {
        steps.push(`<feColorMatrix in="${last}" type="hueRotate" values="${round(adjust.hue)}" result="hue"/>`);
        last = 'hue';
    }
    if (adjust.saturation !== 1) {
        steps.push(`<feColorMatrix in="${last}" type="saturate" values="${round(adjust.saturation)}" ` +
            'result="saturation"/>');
        last = 'saturation';
    }
    if (adjust.brightness !== 0 || adjust.opacity !== 1) {
        // Darker scales toward black; brighter mixes toward white
        const slope = adjust.brightness < 0 ? 1 + adjust.brightness : 1 - adjust.brightness;
        const intercept = adjust.brightness > 0 ? adjust.brightness : 0;
        const channel = name => `<feFunc${name} type="linear" slope="${round(slope)}" intercept="${round(intercept)}"/>`;
        steps.push(`<feComponentTransfer in="${last}" result="image">${channel('R')}${channel('G')}${channel('B')}` +
            `<feFuncA type="linear" slope="${round(adjust.opacity)}"/></feComponentTransfer>`);
        last = 'image';
    }
    if (adjust.outline) {
        // The visible part spread out in a rough circle (three spreads at different angles), in the outline's color,
        // under the image
        const spreads = [[1, 0.4142], [0.4142, 1], [0.7071, 0.7071]].map(([x, y], i) => {
            const radius = `${round(Math.max(0.01, reach.x * x))} ${round(Math.max(0.01, reach.y * y))}`;
            return `<feMorphology in="SourceAlpha" operator="dilate" radius="${radius}" result="spread${i}"/>`;
        });
        steps.push(...spreads,
            '<feMerge result="spread"><feMergeNode in="spread0"/><feMergeNode in="spread1"/>' +
                '<feMergeNode in="spread2"/></feMerge>',
            `<feFlood flood-color="${adjust.outline.color}" flood-opacity="${round(adjust.outline.opacity)}" ` +
                'result="outlineColor"/>',
            '<feComposite in="outlineColor" in2="spread" operator="in" result="outline"/>',
            `<feMerge><feMergeNode in="outline"/><feMergeNode in="${last}"/></feMerge>`);
    } else if (last === 'SourceGraphic') {
        return '';
    }
    return steps.join('');
};

// ── Drawing images in the editor ──

let filterHost = null;
let nextFilterId = 0;
const getFilterHost = () => {
    if (!filterHost || !filterHost.isConnected) {
        filterHost = document.createElementNS(SVG_NS, 'svg');
        filterHost.setAttribute('aria-hidden', 'true');
        filterHost.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
        document.body.appendChild(filterHost);
    }
    return filterHost;
};

// The image drawn through its filter, cached until it or its fill, outline or size changes
const drawn = new WeakMap();
const getAdjustedImage = raster => {
    const adjust = getImageAdjustments(raster);
    const element = raster.getElement();
    if (!adjust || !element || !raster.width || !raster.height) return null;
    const reach = outlineReach(raster, adjust.outline);
    const pad = adjust.outline ? Math.ceil(Math.max(reach.x, reach.y)) + 2 : 0;
    const key = JSON.stringify([adjust, round(reach.x), round(reach.y), raster.width, raster.height,
        raster._vetchPixels || 0]);
    const cached = drawn.get(raster);
    if (cached && cached.key === key && cached.element === element) return cached;

    const canvas = cached ? cached.canvas : document.createElement('canvas');
    canvas.width = raster.width + (2 * pad);
    canvas.height = raster.height + (2 * pad);
    const filter = document.createElementNS(SVG_NS, 'filter');
    filter.id = `vetch-image-preview-${nextFilterId++}`;
    for (const [name, value] of Object.entries({
        'filterUnits': 'userSpaceOnUse',
        'primitiveUnits': 'userSpaceOnUse',
        'x': 0,
        'y': 0,
        'width': canvas.width,
        'height': canvas.height,
        'color-interpolation-filters': 'sRGB'
    })) {
        filter.setAttribute(name, value);
    }
    filter.innerHTML = filterPrimitives(adjust, reach);
    getFilterHost().appendChild(filter);
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.filter = `url(#${filter.id})`;
    context.drawImage(element, pad, pad, raster.width, raster.height);
    context.filter = 'none';
    filter.remove();

    const result = {key, element, canvas, pad};
    drawn.set(raster, result);
    return result;
};

const RasterPrototype = paper.Raster.prototype;
if (!RasterPrototype._vetchAdjust) {
    RasterPrototype._vetchAdjust = true;

    const draw = RasterPrototype._draw;
    RasterPrototype._draw = function (ctx, param, viewMatrix) {
        const adjusted = getAdjustedImage(this);
        if (!adjusted) {
            draw.call(this, ctx, param, viewMatrix);
            return;
        }
        ctx.globalAlpha = Math.max(0, Math.min(1, this._opacity));
        ctx.imageSmoothingEnabled = this._smoothing !== false && this._smoothing !== 'off';
        ctx.drawImage(adjusted.canvas,
            (-this._size.width / 2) - adjusted.pad, (-this._size.height / 2) - adjusted.pad,
            this._size.width + (2 * adjusted.pad), this._size.height + (2 * adjusted.pad));
    };

    // The outline counts in the image's bounds with its stroke (like a shape's outline), so it isn't cut off when
    // saving
    const getBounds = RasterPrototype._getBounds;
    RasterPrototype._getBounds = function (matrix, options) {
        const adjust = options && options.stroke ? getImageAdjustments(this) : null;
        if (!adjust || !adjust.outline) return getBounds.call(this, matrix, options);
        const reach = outlineReach(this, adjust.outline);
        const rect = new paper.Rectangle(this._size).setCenter(0, 0).expand(2 * reach.x, 2 * reach.y);
        return matrix ? matrix._transformBounds(rect) : rect;
    };

    const changed = RasterPrototype._changed;
    RasterPrototype._changed = function (flags) {
        // Style changes (the outline) change the bounds with the stroke; pixel changes need drawing again
        if (flags & 64) this._bounds = undefined;
        if (flags & (256 | 1024)) this._vetchPixels = (this._vetchPixels || 0) + 1;
        return changed.call(this, flags);
    };
}

// ── Saving ──

/**
 * Add the filters to the images in an SVG just exported from the editor: the SVG's images are the rasters in the
 * project, in the same order. Returns the SVG unchanged if no image has a fill or outline.
 */
const addImageFilters = svg => {
    if (!paper.project) return svg;
    const rasters = paper.project.getItems({class: paper.Raster});
    const adjustments = rasters.map(getImageAdjustments);
    if (!adjustments.some(Boolean)) return svg;

    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const root = doc.documentElement;
    const images = root.getElementsByTagName('image');
    if (root.nodeName !== 'svg' || images.length !== rasters.length) return svg;

    let defs = null;
    for (let i = 0; i < images.length; i++) {
        const adjust = adjustments[i];
        if (!adjust) continue;
        const reach = outlineReach(rasters[i], adjust.outline);
        const primitives = filterPrimitives(adjust, reach);
        if (!primitives) continue;
        if (!defs) {
            defs = doc.createElementNS(SVG_NS, 'defs');
            root.insertBefore(defs, root.firstChild);
        }
        const id = `vetch-image-${i + 1}`;
        const filter = new DOMParser().parseFromString(
            `<filter xmlns="${SVG_NS}" id="${id}" color-interpolation-filters="sRGB">${primitives}</filter>`,
            'image/svg+xml').documentElement;
        if (adjust.outline) {
            // Room around the image for the outline (a fraction of the image's size)
            const width = rasters[i].width;
            const height = rasters[i].height;
            filter.setAttribute('x', round(-(reach.x + 2) / width));
            filter.setAttribute('y', round(-(reach.y + 2) / height));
            filter.setAttribute('width', round(1 + (2 * (reach.x + 2) / width)));
            filter.setAttribute('height', round(1 + (2 * (reach.y + 2) / height)));
        }
        defs.appendChild(doc.importNode(filter, true));
        images[i].setAttribute('filter', `url(#${id})`);
    }
    return defs ? new XMLSerializer().serializeToString(doc) : svg;
};

export {
    IMAGE_NEUTRAL_FILL,
    addImageFilters,
    getAdjustedImage,
    getImageAdjustments
};
