/**
 * Image Trace for Vetch: turns a bitmap into a small number of simple, filled vector shapes.
 *
 * The tracer prefers few, whole shapes over exact detail:
 *   1. Reduce the image to a small palette of flat colors. Noise is smoothed out first, and anti-aliased edge
 *      pixels don't get colors of their own.
 *   2. Clean up stray pixels and merge small or thin regions into the neighbor they touch the most.
 *   3. Stack the regions like cut paper. Shapes that surround others go underneath with their holes filled;
 *      of two touching shapes, the one that bulges into the other goes on top. Every shape tucks a little
 *      under the shapes on top of it, so no gaps show between them.
 *   4. Outline each shape and fit a few lines and smooth curves to it, keeping sharp corners where the image
 *      has them. Parts of an outline that end up covered are completed underneath in the simplest way, so a
 *      square partly behind a circle still comes out as a square.
 *
 * This module has no dependencies and doesn't use the DOM, so it runs in a browser, a Web Worker or Node.
 * Input is anything shaped like ImageData: { width, height, data } with RGBA bytes.
 */

export const DEFAULT_OPTIONS = {
    // Most colors the result may use. Similar colors are merged, so the result may use fewer.
    colors: 6,
    // 0 to 100. Lower merges more small pieces and fits looser curves; higher keeps more detail.
    detail: 50,
    // 0 to 100. Lower keeps more sharp corners; higher rounds more of them off.
    smoothness: 50,
    // Make the color that fills the image's edges transparent (only the part connected to the edges).
    removeBackground: false,
    // Pixels at least this opaque (0 to 255) are traced; the rest are treated as empty.
    alphaThreshold: 128,
    // Output units per input pixel, for tracing a downscaled copy of a larger image.
    scale: 1,
};

/**
 * Trace an image into SVG.
 * Returns { svg, shapes: [{ fill, d, nodes }], palette, width, height, stats }, shapes back to front.
 */
export function traceImage(image, options = {}) {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    const start = now();
    const { width: W, height: H } = image;
    const settings = resolveSettings(opts, W, H);

    const { labels, palette, noise } = quantize(image, settings);
    adaptToNoise(settings, noise);
    cleanStrayPixels(labels, W, H);
    if (opts.removeBackground) removeBackground(labels, W, H);

    mergeSmallRegions(labels, W, H, palette, settings);
    const regions = findRegions(labels, W, H);
    const shapes = buildShapes(regions, labels, W, H, palette, settings);

    const outW = round(W * opts.scale, 2);
    const outH = round(H * opts.scale, 2);
    const svg = toSvg(shapes, outW, outH);
    const usedColors = new Set(shapes.map(shape => shape.fill));
    return {
        svg,
        shapes,
        palette: palette.map(color => color.hex).filter(hex => usedColors.has(hex)),
        width: outW,
        height: outH,
        // The color of every pixel after cleanup, as palette indexes (-1 for empty), with the debug option
        debug: opts.debug ? { labels, colors: palette.map(color => color.hex) } : undefined,
        stats: {
            shapes: shapes.length,
            nodes: shapes.reduce((sum, shape) => sum + shape.nodes, 0),
            bytes: svg.length,
            ms: Math.round(now() - start),
        },
    };
}

// ---------------------------------------------------------------------------------------------------------
// Settings

function resolveSettings(opts, W, H) {
    const detail = clamp(opts.detail, 0, 100) / 100;
    const smooth = clamp(opts.smoothness, 0, 100) / 100;
    const pixels = W * H;
    // Curve fitting tolerance in pixels: how far a curve may stray from the traced outline
    const tolerance = lerpExp(2.5, 0.35, detail);
    return {
        colors: Math.round(clamp(opts.colors, 2, 100)),
        alphaThreshold: opts.alphaThreshold,
        scale: opts.scale,
        // Regions smaller than this many pixels are merged into a neighbor
        minArea: Math.max(2, pixels * lerpExp(0.01, 0.00005, detail)),
        // Regions thinner than this (area divided by outline length, about half the width) are merged
        minThickness: lerp(0.7, 0.4, detail),
        // Palette colors closer than this (OKLab distance) are merged into one
        colorMerge: lerp(0.08, 0.03, detail),
        tolerance,
        // Turning angle in degrees above which an outline point is kept as a sharp corner
        cornerAngle: lerp(25, 95, smooth),
        // How far each shape reaches under the shapes stacked on top of it, in pixels
        overlap: clamp(Math.round(tolerance) + 2, 2, 4),
        // Times the outline is smoothed before fitting, to iron out the pixel stair steps
        smoothPasses: Math.round(lerp(1, 4, smooth)),
        precision: W * opts.scale >= 256 || H * opts.scale >= 256 ? 1 : 2,
    };
}

/**
 * Outlines in noisy images are ragged, so smooth them more before fitting. (Fitting them more loosely instead
 * just lets the curves wander.)
 */
function adaptToNoise(settings, noise) {
    const amount = clamp((noise - 0.004) * 20, 0, 1);
    settings.smoothPasses += Math.round(amount * 8);
}

// ---------------------------------------------------------------------------------------------------------
// 1. Color quantization

const TRANSPARENT = -1;
// OKLab distance between neighbors above which a pixel counts as an edge, and is left out of color picking
const EDGE_DISTANCE = 0.04;
const MAX_SAMPLES = 20000;
// How much more a difference in hue and colorfulness counts than a difference in lightness, so that colors of
// different hues are told apart before shades of the same color
const HUE_WEIGHT = 2;
// A color takes part in picking the palette once this share of the image has it, so stray blends don't
const MIN_COLOR_SHARE = 0.002;
// Width of the color boxes the picked colors are counted in, in OKLab units (with HUE_WEIGHT applied)
const COLOR_BOX = 0.02;
const KMEANS_ITERATIONS = 12;

function quantize(image, settings) {
    const { width: W, height: H, data } = image;
    const N = W * H;
    const lab = new Float32Array(N * 3);
    const labels = new Int32Array(N).fill(TRANSPARENT);
    const opaque = [];
    for (let p = 0; p < N; p++) {
        if (data[p * 4 + 3] < settings.alphaThreshold) continue;
        opaque.push(p);
        srgbToOklab(data[p * 4], data[p * 4 + 1], data[p * 4 + 2], lab, p * 3);
        lab[p * 3 + 1] *= HUE_WEIGHT;
        lab[p * 3 + 2] *= HUE_WEIGHT;
    }
    if (opaque.length === 0) return { labels, palette: [], noise: 0 };

    // Smooth out noise (from scans, photos and compression) while keeping edges, so it doesn't turn into
    // speckles. Clean images measure no noise and are left alone.
    const noise = measureNoise(lab, data, W, H, settings.alphaThreshold);
    if (noise > 0.004) removeNoise(lab, data, W, H, settings.alphaThreshold, noise);

    // Pixels on a color edge are often a blend of two colors (anti-aliasing). Pick the palette from flat
    // pixels only, so blends don't become colors of their own.
    const isEdge = new Uint8Array(N);
    const edgeSq = EDGE_DISTANCE * EDGE_DISTANCE;
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const p = y * W + x;
            if (x + 1 < W && labDistSq(lab, p, p + 1) > edgeSq) isEdge[p] = isEdge[p + 1] = 1;
            if (y + 1 < H && labDistSq(lab, p, p + W) > edgeSq) isEdge[p] = isEdge[p + W] = 1;
        }
    }
    let pool = opaque.filter(p => !isEdge[p]);
    // Photos and noisy images have few flat pixels; use all of them then
    if (pool.length < opaque.length * 0.05) pool = opaque;
    const stride = Math.max(1, Math.floor(pool.length / MAX_SAMPLES));
    const samples = [];
    for (let i = 0; i < pool.length; i += stride) samples.push(pool[i]);

    let centers = kmeans(lab, samples, settings.colors);

    // Give every opaque pixel its nearest color
    const counts = new Float64Array(centers.length);
    for (const p of opaque) {
        const c = nearestCenter(lab, p, centers);
        labels[p] = c;
        counts[c]++;
    }

    // Merge colors that are almost the same, and colors almost nobody uses
    const remap = mergeSimilarColors(centers, counts, Math.max(settings.colorMerge, noise * 3), opaque.length);
    for (const p of opaque) labels[p] = remap[labels[p]];

    // The palette color is the average of the flat pixels of each color, in sRGB
    const used = Math.max(...remap) + 1;
    const sums = new Float64Array(used * 4);
    const sumsAll = new Float64Array(used * 4);
    for (const p of opaque) {
        const c = labels[p];
        const target = isEdge[p] ? sumsAll : sums;
        target[c * 4] += data[p * 4];
        target[c * 4 + 1] += data[p * 4 + 1];
        target[c * 4 + 2] += data[p * 4 + 2];
        target[c * 4 + 3]++;
    }
    const palette = [];
    for (let c = 0; c < used; c++) {
        const s = sums[c * 4 + 3] > 0 ? sums : sumsAll;
        const n = s[c * 4 + 3] || 1;
        const rgb = [s[c * 4] / n, s[c * 4 + 1] / n, s[c * 4 + 2] / n];
        const l = new Float32Array(3);
        srgbToOklab(rgb[0], rgb[1], rgb[2], l, 0);
        l[1] *= HUE_WEIGHT;
        l[2] *= HUE_WEIGHT;
        palette.push({ rgb, lab: l, hex: toHex(rgb) });
    }
    return { labels, palette, noise };
}

/** Typical lightness difference between neighboring pixels: about 0 for clean images, more for noisy ones. */
function measureNoise(lab, data, W, H, alphaThreshold) {
    const differences = [];
    for (let y = 0; y < H; y++) {
        for (let x = 0; x + 1 < W; x++) {
            const p = y * W + x;
            if (data[p * 4 + 3] >= alphaThreshold && data[p * 4 + 7] >= alphaThreshold) {
                differences.push(Math.abs(lab[p * 3] - lab[p * 3 + 3]));
            }
        }
    }
    if (differences.length === 0) return 0;
    const sorted = Float32Array.from(differences).sort();
    // Most neighbors are in flat areas, so the median difference reflects the noise, not the edges
    return sorted[sorted.length >> 1];
}

/** An edge-preserving blur: neighbors count less the more their color differs. */
function removeNoise(lab, data, W, H, alphaThreshold, noise) {
    const R = 2;
    const rangeFalloff = 1 / (2 * (3 * noise) ** 2);
    const spatial = [];
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) spatial.push([dx, dy, Math.exp(-(dx * dx + dy * dy) / 4.5)]);
    for (let pass = 0; pass < 2; pass++) {
        const source = lab.slice();
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const p = y * W + x;
                if (data[p * 4 + 3] < alphaThreshold) continue;
                let total = 0;
                let l = 0;
                let a = 0;
                let b = 0;
                for (const [dx, dy, weight] of spatial) {
                    const nx = x + dx;
                    const ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                    const q = ny * W + nx;
                    if (data[q * 4 + 3] < alphaThreshold) continue;
                    const w = weight * Math.exp(-labDistSq(source, p, q) * rangeFalloff);
                    total += w;
                    l += source[q * 3] * w;
                    a += source[q * 3 + 1] * w;
                    b += source[q * 3 + 2] * w;
                }
                lab[p * 3] = l / total;
                lab[p * 3 + 1] = a / total;
                lab[p * 3 + 2] = b / total;
            }
        }
    }
}

function kmeans(lab, samples, k) {
    const centers = pickDistinctColors(lab, samples, k);

    const assignment = new Int32Array(samples.length);
    for (let iter = 0; iter < KMEANS_ITERATIONS; iter++) {
        const sums = centers.map(() => [0, 0, 0, 0]);
        let changed = false;
        for (let i = 0; i < samples.length; i++) {
            const c = nearestCenter(lab, samples[i], centers);
            if (c !== assignment[i]) changed = true;
            assignment[i] = c;
            const s = sums[c];
            s[0] += lab[samples[i] * 3];
            s[1] += lab[samples[i] * 3 + 1];
            s[2] += lab[samples[i] * 3 + 2];
            s[3]++;
        }
        for (let c = 0; c < centers.length; c++) {
            const s = sums[c];
            if (s[3] > 0) centers[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
        }
        if (!changed && iter > 0) break;
    }
    return centers;
}

/**
 * Starting colors for k-means, farthest first: the most common color, then again and again the color that is
 * the most different from every color picked so far. A distinct hue that covers only a small part of the image,
 * like a brown tree trunk in a green landscape, is picked before more shades of the big areas.
 */
function pickDistinctColors(lab, samples, k) {
    // Count the samples in small color boxes
    const boxes = new Map();
    for (const p of samples) {
        const key = [0, 1, 2].map(j => Math.round(lab[p * 3 + j] / COLOR_BOX)).join(',');
        let box = boxes.get(key);
        if (!box) boxes.set(key, (box = { count: 0, sum: [0, 0, 0] }));
        box.count++;
        for (let j = 0; j < 3; j++) box.sum[j] += lab[p * 3 + j];
    }
    const list = [...boxes.values()].map(box => ({ count: box.count, color: box.sum.map(v => v / box.count) }));
    // Boxes with fewer samples than this count for less, so a stray blend isn't picked for being unusual
    const support = Math.max(2, samples.length * MIN_COLOR_SHARE);

    let first = list[0];
    for (const box of list) if (box.count > first.count) first = box;
    const centers = [first.color];
    const nearest = list.map(box => centerDistSq(box.color, first.color));
    while (centers.length < Math.min(k, list.length)) {
        let best = -1;
        let bestScore = 0;
        for (let i = 0; i < list.length; i++) {
            const score = nearest[i] * Math.min(1, list[i].count / support);
            if (score > bestScore) {
                bestScore = score;
                best = i;
            }
        }
        if (best < 0) break; // fewer distinct colors than k
        const color = list[best].color;
        centers.push(color.slice());
        for (let i = 0; i < list.length; i++) nearest[i] = Math.min(nearest[i], centerDistSq(list[i].color, color));
    }
    return centers;
}

/** Returns a map from old color index to new, compact color index. Updates centers in place. */
function mergeSimilarColors(centers, counts, maxDistance, total) {
    const parent = centers.map((_, i) => i);
    const alive = centers.map((_, i) => counts[i] > 0);
    const merge = (a, b) => {
        // b goes into a; the center moves to the weighted average
        const wa = counts[a];
        const wb = counts[b];
        for (let j = 0; j < 3; j++) centers[a][j] = (centers[a][j] * wa + centers[b][j] * wb) / (wa + wb);
        counts[a] += wb;
        alive[b] = false;
        for (let i = 0; i < parent.length; i++) if (parent[i] === b) parent[i] = a;
    };
    for (;;) {
        let best = null;
        for (let a = 0; a < centers.length; a++) {
            if (!alive[a]) continue;
            for (let b = a + 1; b < centers.length; b++) {
                if (!alive[b]) continue;
                const d = Math.sqrt(centerDistSq(centers[a], centers[b]));
                if (d < maxDistance && (!best || d < best.d)) best = { a, b, d };
            }
        }
        if (!best) break;
        if (counts[best.a] >= counts[best.b]) merge(best.a, best.b);
        else merge(best.b, best.a);
    }
    // Colors used by under 0.05% of pixels join their nearest color
    for (let a = 0; a < centers.length; a++) {
        if (!alive[a] || counts[a] >= total * 0.0005) continue;
        let nearest = -1;
        let nearestD = Infinity;
        for (let b = 0; b < centers.length; b++) {
            if (b === a || !alive[b]) continue;
            const d = centerDistSq(centers[a], centers[b]);
            if (d < nearestD) {
                nearestD = d;
                nearest = b;
            }
        }
        if (nearest >= 0) merge(nearest, a);
    }
    const compact = new Map();
    return parent.map(p => {
        if (!compact.has(p)) compact.set(p, compact.size);
        return compact.get(p);
    });
}

// ---------------------------------------------------------------------------------------------------------
// 2. Cleanup

/** A pixel whose neighbors are nearly all one other color takes that color. Leaves real corners alone. */
function cleanStrayPixels(labels, W, H) {
    const source = labels.slice();
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const p = y * W + x;
            const own = source[p];
            let other = null;
            let otherCount = 0;
            let total = 0;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) continue;
                    const nx = x + dx;
                    const ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                    total++;
                    const l = source[ny * W + nx];
                    if (l === own) continue;
                    if (other === null) other = l;
                    if (l === other) otherCount++;
                }
            }
            if (other !== null && otherCount >= Math.min(6, total - 1)) labels[p] = other;
        }
    }
}

/** Make the most common color on the image's edges transparent, where it connects to the edges. */
function removeBackground(labels, W, H) {
    const counts = new Map();
    const border = [];
    for (let x = 0; x < W; x++) border.push(x, (H - 1) * W + x);
    for (let y = 1; y < H - 1; y++) border.push(y * W, y * W + W - 1);
    for (const p of border) {
        if (labels[p] !== TRANSPARENT) counts.set(labels[p], (counts.get(labels[p]) || 0) + 1);
    }
    if (counts.size === 0) return;
    const background = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const stack = border.filter(p => labels[p] === background);
    for (const p of stack) labels[p] = TRANSPARENT;
    while (stack.length) {
        const p = stack.pop();
        const x = p % W;
        for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
            if (q >= 0 && q < labels.length && labels[q] === background) {
                labels[q] = TRANSPARENT;
                stack.push(q);
            }
        }
    }
}

/**
 * Merge regions that are too small or too thin into the neighbor they share the longest border with,
 * then recolor the pixels. Empty (transparent) regions are merged only when small.
 */
function mergeSmallRegions(labels, W, H, palette, settings) {
    const { regionOf, regions } = findRegions(labels, W, H);
    const neighbors = regions.map(() => new Map());
    const perimeter = new Float64Array(regions.length);
    const touch = (a, b) => {
        perimeter[a]++;
        perimeter[b]++;
        neighbors[a].set(b, (neighbors[a].get(b) || 0) + 1);
        neighbors[b].set(a, (neighbors[b].get(a) || 0) + 1);
    };
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const p = y * W + x;
            const r = regionOf[p];
            if (x + 1 < W && regionOf[p + 1] !== r) touch(r, regionOf[p + 1]);
            if (y + 1 < H && regionOf[p + W] !== r) touch(r, regionOf[p + W]);
            if (x === 0 || x === W - 1) perimeter[r]++;
            if (y === 0 || y === H - 1) perimeter[r]++;
        }
    }

    const area = regions.map(r => r.area);
    const color = regions.map(r => r.color);
    const parent = regions.map((_, i) => i);
    const find = i => {
        while (parent[i] !== i) i = parent[i] = parent[parent[i]];
        return i;
    };
    const tooSmall = r =>
        area[r] < settings.minArea ||
        (color[r] !== TRANSPARENT && area[r] / Math.max(1, perimeter[r]) < settings.minThickness);
    const colorDistance = (a, b) => {
        if (a === TRANSPARENT || b === TRANSPARENT) return a === b ? 0 : 10;
        return centerDistSq(palette[a].lab, palette[b].lab);
    };

    for (let pass = 0; pass < 6; pass++) {
        const candidates = [];
        for (let r = 0; r < regions.length; r++) if (find(r) === r && tooSmall(r)) candidates.push(r);
        if (candidates.length === 0) break;
        candidates.sort((a, b) => area[a] - area[b]);
        let merged = 0;
        for (const r of candidates) {
            if (find(r) !== r || !tooSmall(r) || neighbors[r].size === 0) continue;
            let target = -1;
            let bestShared = -1;
            for (const [n, shared] of neighbors[r]) {
                if (
                    shared > bestShared ||
                    (shared === bestShared && colorDistance(color[r], color[n]) < colorDistance(color[r], color[target]))
                ) {
                    target = n;
                    bestShared = shared;
                }
            }
            // Region r joins target
            parent[r] = target;
            area[target] += area[r];
            perimeter[target] += perimeter[r] - 2 * bestShared;
            neighbors[target].delete(r);
            for (const [n, shared] of neighbors[r]) {
                if (n === target) continue;
                neighbors[n].delete(r);
                neighbors[n].set(target, (neighbors[n].get(target) || 0) + shared);
                neighbors[target].set(n, (neighbors[target].get(n) || 0) + shared);
            }
            neighbors[r] = new Map();
            merged++;
        }
        if (merged === 0) break;
    }
    for (let p = 0; p < labels.length; p++) labels[p] = color[find(regionOf[p])];
}

/** Connected areas of one color (pixels touching by a side). */
function findRegions(labels, W, H) {
    const N = W * H;
    const regionOf = new Int32Array(N).fill(-1);
    const regions = [];
    const stack = [];
    for (let start = 0; start < N; start++) {
        if (regionOf[start] !== -1) continue;
        const id = regions.length;
        const color = labels[start];
        const region = { id, color, area: 0, minX: W, minY: H, maxX: 0, maxY: 0 };
        regions.push(region);
        regionOf[start] = id;
        stack.push(start);
        while (stack.length) {
            const p = stack.pop();
            const x = p % W;
            const y = (p - x) / W;
            region.area++;
            if (x < region.minX) region.minX = x;
            if (x > region.maxX) region.maxX = x;
            if (y < region.minY) region.minY = y;
            if (y > region.maxY) region.maxY = y;
            if (x > 0 && regionOf[p - 1] === -1 && labels[p - 1] === color) (regionOf[p - 1] = id), stack.push(p - 1);
            if (x < W - 1 && regionOf[p + 1] === -1 && labels[p + 1] === color) (regionOf[p + 1] = id), stack.push(p + 1);
            if (y > 0 && regionOf[p - W] === -1 && labels[p - W] === color) (regionOf[p - W] = id), stack.push(p - W);
            if (y < H - 1 && regionOf[p + W] === -1 && labels[p + W] === color) (regionOf[p + W] = id), stack.push(p + W);
        }
    }
    return { regionOf, regions };
}

// ---------------------------------------------------------------------------------------------------------
// 3. Stacking

/**
 * Turn regions into shapes, back to front. A region that surrounds another is drawn before it, with the hole
 * filled in, so a face stays one whole circle with the eyes on top instead of a circle with eye-shaped holes.
 * Holes that show through to empty space are kept. Each shape reaches a little under the shapes on top of it,
 * and where its outline is covered, the outline is completed underneath in the simplest way.
 */
function buildShapes({ regionOf, regions }, labels, W, H, palette, settings) {
    const order = stackingOrder(regions, regionOf, W, H);
    const rank = new Int32Array(regions.length).fill(-1);
    order.forEach((region, i) => (rank[region.id] = i));

    const shapes = [];
    for (const region of order) {
        const mask = regionMask(region, regionOf, W, settings.overlap, H);
        growUnder(mask, region, regionOf, rank, settings.overlap);
        fillHoles(mask, (x, y) => labels[y * W + x] === TRANSPARENT);
        const own = rank[region.id];
        // 1 for pixels a shape stacked on top will cover, 0 for this region's own pixels, -1 for anything else
        const coverAt = (x, y) => {
            if (x < 0 || y < 0 || x >= W || y >= H) return -1;
            const id = regionOf[y * W + x];
            if (id === region.id) return 0;
            return rank[id] > own ? 1 : -1;
        };
        const isCovered = ([x, y]) => coverAt(x + mask.x0, y + mask.y0) === 1;
        let d = '';
        let nodes = 0;
        for (const loop of traceOutlines(mask)) {
            if (Math.abs(polygonArea(loop.points)) < 1) continue;
            const points = loop.points.map(([x, y]) => [x + mask.x0, y + mask.y0]);
            const covered = { outside: loop.outside.map(isCovered), inside: loop.inside.map(isCovered) };
            const path = fitOutline(points, covered, coverAt, settings);
            d += pathData(path, settings.scale, settings.precision);
            nodes += path.segments.length;
        }
        if (d) shapes.push({ fill: palette[region.color].hex, d, nodes });
    }
    return shapes;
}

// Total turning, in radians, a shared border needs before it says which shape is in front
const FRONT_TURNING = 0.5;

/**
 * The order to draw the opaque regions in, back to front:
 *   - A region inside another region's hole goes on top of it.
 *   - Of two touching regions, the one whose shared border bulges into the other goes on top, like a circle
 *     overlapping a square. That lets the shape underneath be traced whole.
 *   - Otherwise, and to break any contradictions, larger regions go first.
 */
function stackingOrder(regions, regionOf, W, H) {
    const opaque = regions.filter(r => r.color !== TRANSPARENT);
    const isOpaque = id => id >= 0 && regions[id].color !== TRANSPARENT;
    const above = new Map(opaque.map(r => [r.id, new Set()])); // regions that must be drawn after each region
    const votes = new Map(); // "a,b" (a < b) to how strongly a is in front of b

    for (const region of opaque) {
        const mask = regionMask(region, regionOf, W, 0, H);
        const outside = markOutside(mask);
        let holes = 0;
        for (let i = 0; i < mask.bits.length; i++) {
            if (mask.bits[i] || outside[i]) continue;
            holes++;
            const x = i % mask.w;
            const y = (i - x) / mask.w;
            const id = regionOf[(y + mask.y0) * W + (x + mask.x0)];
            if (isOpaque(id)) above.get(region.id).add(id);
        }
        region.filledArea = region.area + holes;

        for (const loop of traceOutlines(mask)) {
            const neighbor = loop.outside.map(([x, y]) => {
                const ix = x + mask.x0;
                const iy = y + mask.y0;
                return ix >= 0 && iy >= 0 && ix < W && iy < H ? regionOf[iy * W + ix] : -1;
            });
            for (const { other, turning } of borderTurning(loop.points, neighbor)) {
                if (!isOpaque(other)) continue;
                const key = region.id < other ? `${region.id},${other}` : `${other},${region.id}`;
                const sign = region.id < other ? 1 : -1;
                votes.set(key, (votes.get(key) || 0) + sign * turning);
            }
        }
    }
    for (const [key, turning] of votes) {
        const [a, b] = key.split(',').map(Number);
        if (above.get(a).has(b) || above.get(b).has(a)) continue;
        if (turning > FRONT_TURNING) above.get(b).add(a);
        else if (turning < -FRONT_TURNING) above.get(a).add(b);
    }

    // Draw a region once everything that must be under it is drawn, largest first
    const waiting = new Map(opaque.map(r => [r.id, 0]));
    for (const ids of above.values()) for (const id of ids) waiting.set(id, waiting.get(id) + 1);
    const before = (a, b) => b.filledArea - a.filledArea || b.area - a.area || a.id - b.id;
    const remaining = new Set(opaque);
    const order = [];
    while (remaining.size) {
        let pick = null;
        for (const r of remaining) if (waiting.get(r.id) <= 0 && (!pick || before(r, pick) < 0)) pick = r;
        // A loop of contradicting votes: break it at the largest region
        if (!pick) for (const r of remaining) if (!pick || before(r, pick) < 0) pick = r;
        remaining.delete(pick);
        order.push(pick);
        for (const id of above.get(pick.id)) waiting.set(id, waiting.get(id) - 1);
    }
    return order;
}

/**
 * For each stretch of an outline that borders one neighbor, how much it turns toward the shape (positive:
 * the shape bulges into the neighbor) in radians.
 */
function borderTurning(points, neighbor) {
    const n = points.length;
    let start = -1;
    for (let i = 0; i < n; i++) {
        if (neighbor[i] !== neighbor[(i + n - 1) % n]) {
            start = i;
            break;
        }
    }
    // One neighbor all the way around: the region is inside a hole, which is handled separately
    if (start < 0) return [];
    const result = [];
    for (let i = start; i < start + n; ) {
        const other = neighbor[i % n];
        let j = i;
        while (j < start + n && neighbor[j % n] === other) j++;
        if (j - i >= 8 && other >= 0) {
            const step = 4;
            let turning = 0;
            let previous = null;
            for (let k = i; k + step <= j; k += step) {
                const a = points[k % n];
                const b = points[(k + step) % n];
                const direction = [b[0] - a[0], b[1] - a[1]];
                if (previous) {
                    // With y pointing down and the shape on the right, a clockwise turn bends around the shape
                    turning += Math.atan2(
                        previous[0] * direction[1] - previous[1] * direction[0],
                        dot(previous, direction)
                    );
                }
                previous = direction;
            }
            result.push({ other, turning });
        }
        i = j;
    }
    return result;
}

/** A local mask of one region: its bounding box plus a margin, with a one pixel empty border for tracing. */
function regionMask(region, regionOf, W, margin, H = Infinity) {
    const x0 = Math.max(0, region.minX - margin);
    const y0 = Math.max(0, region.minY - margin);
    const x1 = Math.min(W - 1, region.maxX + margin);
    const y1 = Math.min(H - 1, region.maxY + margin);
    const w = x1 - x0 + 3;
    const h = y1 - y0 + 3;
    const bits = new Uint8Array(w * h);
    for (let y = region.minY; y <= region.maxY; y++) {
        for (let x = region.minX; x <= region.maxX; x++) {
            if (regionOf[y * W + x] === region.id) bits[(y - y0 + 1) * w + (x - x0 + 1)] = 1;
        }
    }
    // x0 and y0 are where mask cell (1, 1) is in the image
    return { bits, w, h, x0: x0 - 1, y0: y0 - 1, W };
}

/** Reach a few pixels into the neighboring regions that are stacked on top, so no gaps show between shapes. */
function growUnder(mask, region, regionOf, rank, steps) {
    const { bits, w, h, x0, y0, W } = mask;
    const own = rank[region.id];
    let frontier = [];
    for (let i = 0; i < bits.length; i++) if (bits[i]) frontier.push(i);
    for (let step = 0; step < steps; step++) {
        const next = [];
        for (const i of frontier) {
            for (const j of [i - 1, i + 1, i - w, i + w]) {
                if (bits[j]) continue;
                const x = j % w;
                const y = (j - x) / w;
                if (x === 0 || y === 0 || x === w - 1 || y === h - 1) continue;
                if (rank[regionOf[(y + y0) * W + (x + x0)]] > own) {
                    bits[j] = 1;
                    next.push(j);
                }
            }
        }
        frontier = next;
    }
}

/**
 * Mark empty mask cells that the outside can reach (touching by side or corner, the opposite of how
 * shapes connect). The rest are holes.
 */
function markOutside(mask) {
    const { bits, w, h } = mask;
    const outside = new Uint8Array(w * h);
    const stack = [0];
    outside[0] = 1;
    while (stack.length) {
        const i = stack.pop();
        const x = i % w;
        const y = (i - x) / w;
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const nx = x + dx;
                const ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                const j = ny * w + nx;
                if (!outside[j] && !bits[j]) {
                    outside[j] = 1;
                    stack.push(j);
                }
            }
        }
    }
    return outside;
}

/** Fill the mask's holes, except holes with any empty (transparent) pixel in them. */
function fillHoles(mask, isEmptyAt) {
    const { bits, w, x0, y0 } = mask;
    const outside = markOutside(mask);
    const seen = new Uint8Array(bits.length);
    for (let start = 0; start < bits.length; start++) {
        if (bits[start] || outside[start] || seen[start]) continue;
        const hole = [start];
        seen[start] = 1;
        let keep = false;
        for (let k = 0; k < hole.length; k++) {
            const i = hole[k];
            const x = i % w;
            const y = (i - x) / w;
            if (isEmptyAt(x + x0, y + y0)) keep = true;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const j = (y + dy) * w + (x + dx);
                    if (!bits[j] && !outside[j] && !seen[j]) {
                        seen[j] = 1;
                        hole.push(j);
                    }
                }
            }
        }
        if (!keep) for (const i of hole) bits[i] = 1;
    }
}

// ---------------------------------------------------------------------------------------------------------
// 4. Outlines

// Directions: right, down, left, up (image coordinates, y pointing down)
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

/**
 * Follow the edges between filled and empty mask cells. Returns closed loops of pixel corner points, one point
 * per pixel step, each with the mask cells just outside and inside the edge that starts there. Outer outlines run
 * clockwise on screen (positive area) and holes counterclockwise.
 */
// The cells outside and inside an edge, relative to the edge's start corner, for each direction
const OUTSIDE_DX = [0, 0, -1, -1];
const OUTSIDE_DY = [-1, 0, 0, -1];
const INSIDE_DX = [0, -1, -1, 0];
const INSIDE_DY = [0, 0, -1, -1];

function traceOutlines(mask) {
    const { bits, w, h } = mask;
    const vw = w + 1;
    // edges[v * 4 + dir] is 1 if a boundary edge leaves corner v in that direction, with the shape on its right
    const edges = new Uint8Array(vw * (h + 1) * 4);
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            if (!bits[i]) continue;
            if (!bits[i - w]) edges[(y * vw + x) * 4 + 0] = 1;
            if (!bits[i + 1]) edges[(y * vw + x + 1) * 4 + 1] = 1;
            if (!bits[i + w]) edges[((y + 1) * vw + x + 1) * 4 + 2] = 1;
            if (!bits[i - 1]) edges[((y + 1) * vw + x) * 4 + 3] = 1;
        }
    }
    const loops = [];
    for (let e = 0; e < edges.length; e++) {
        if (!edges[e]) continue;
        const points = [];
        const outside = [];
        const inside = [];
        let v = e >> 2;
        let dir = e & 3;
        while (edges[v * 4 + dir]) {
            edges[v * 4 + dir] = 0;
            const x = v % vw;
            const y = Math.floor(v / vw);
            points.push([x, y]);
            outside.push([x + OUTSIDE_DX[dir], y + OUTSIDE_DY[dir]]);
            inside.push([x + INSIDE_DX[dir], y + INSIDE_DY[dir]]);
            v += DY[dir] * vw + DX[dir];
            // Prefer turning right, toward the shape, so shapes touching only at a corner stay separate
            const right = (dir + 1) & 3;
            const left = (dir + 3) & 3;
            if (edges[v * 4 + right]) dir = right;
            else if (!edges[v * 4 + dir]) {
                if (edges[v * 4 + left]) dir = left;
                else break;
            }
        }
        if (points.length >= 4) loops.push({ points, outside, inside });
    }
    return loops;
}

/**
 * Fit a closed pixel outline with as few lines and curves as the tolerance allows, keeping sharp corners.
 * covered.outside[i] and covered.inside[i] say whether a shape stacked on top will cover the pixel on either side
 * of the edge that starts at pixelLoop[i]; coverAt(x, y) says the same for any pixel (see buildShapes).
 * Returns { start, segments } where a segment is ['L', p] or ['C', c1, c2, p].
 */
function fitOutline(pixelLoop, covered, coverAt, settings) {
    // The middle of each pixel edge: stair steps along slanted edges become straight lines
    const n = pixelLoop.length;
    const pts = pixelLoop.map((p, i) => {
        const q = pixelLoop[(i + 1) % n];
        return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    });
    const wrap = i => ((i % n) + n) % n;
    const at = i => pts[wrap(i)];
    const reach = Math.min(3, Math.floor(n / 4));

    // How far the curve may stray from each point, outward and inward. Where a shape on top will cover the
    // pixels, it may stray about as far as this shape reaches under it.
    const loose = settings.tolerance + settings.overlap - 0.5;
    const tight = settings.tolerance;
    const slackOut = covered.outside.map(out => (out ? loose : tight));
    const slackIn = covered.outside.map((out, i) => (out || covered.inside[i] ? loose : tight));
    // Hidden stretches of the outline, widened by a point on each side so they start and end on the visible
    // outline rather than partway up the step where this shape starts reaching under another
    const coveredAt = covered.outside.map((out, i) => out || covered.inside[i]);
    const hidden = coveredAt.map((h, i) => h || coveredAt[wrap(i - 1)] || coveredAt[wrap(i + 1)]);

    // Corners: points where the outline turns sharply, compared to points a few steps away, or turns within a
    // short distance between two straight edges (a corner rounded off by blur or scaling). Only where the
    // outline is visible on both sides: corners made by reaching under another shape are hidden anyway.
    const turnAt = (i, k) => angleBetween(sub(at(i), at(i - k)), sub(at(i + k), at(i)));
    const isStraight = (from, to) => {
        for (let i = from + 1; i < to; i++) if (distToLine(at(i), at(from), at(to)) > 0.6) return false;
        return true;
    };
    // How far to look for rounded corners. Small outlines are left out: their pixel steps look straight.
    const wide = n >= 64 ? 8 : 0;
    const cornerLimit = (settings.cornerAngle * Math.PI) / 180;
    // Between two straight edges a gentler turn is still a corner
    const roundedLimit = Math.max(Math.PI / 6, cornerLimit * 0.75);
    const score = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const sharp = turnAt(i, reach);
        if (sharp >= cornerLimit) score[i] = sharp;
        else if (wide > reach) {
            const rounded = turnAt(i, wide);
            if (rounded >= roundedLimit && isStraight(i - 4 - wide, i - 4) && isStraight(i + 4, i + 4 + wide)) {
                score[i] = rounded;
            }
        }
    }
    const isCorner = new Uint8Array(n);
    const window = Math.max(reach, wide);
    for (let i = 0; i < n; i++) {
        if (score[i] === 0 || hidden[i]) continue;
        let isPeak = true;
        for (let k = 1; k <= window && isPeak; k++) {
            if (score[wrap(i - k)] >= score[i] || score[wrap(i + k)] > score[i]) isPeak = false;
            if (k <= reach && (hidden[wrap(i - k)] || hidden[wrap(i + k)])) isPeak = false;
        }
        if (isPeak) isCorner[i] = 1;
    }
    // Move each corner to where the straight edges on either side of it meet, so a square stays square
    const snapped = [];
    for (let i = 0; i < n; i++) {
        if (!isCorner[i]) continue;
        let hit = null;
        // Long straight edges first: they can sharpen a rounded corner. Then the points right next to it.
        // (The detected point may be a little off the middle of a rounded corner, so try a few gaps.)
        for (let before = 2; before <= 6 && !hit && wide > reach; before++) {
            for (let after = 2; after <= 6 && !hit; after++) {
                if (!isStraight(i - before - wide, i - before) || !isStraight(i + after, i + after + wide)) continue;
                hit = lineIntersection(at(i - before - wide), at(i - before), at(i + after), at(i + after + wide));
                if (hit && dist(hit, at(i)) > 4) hit = null;
            }
        }
        if (!hit) {
            hit = lineIntersection(at(i - reach), at(i - 1), at(i + 1), at(i + reach));
            if (hit && dist(hit, at(i)) > 1.5) hit = null;
        }
        if (hit) snapped.push([i, hit]);
    }
    for (const [i, hit] of snapped) pts[i] = hit;

    // The outline is fitted piece by piece, between corners and the ends of hidden stretches
    const stops = [];
    for (let i = 0; i < n; i++) if (isCorner[i] || hidden[i] !== hidden[wrap(i - 1)]) stops.push(i);
    const isStop = new Uint8Array(n);
    for (const i of stops) isStop[i] = 1;

    // Smooth everything else, to iron out the pixel stair steps
    for (let pass = 0; pass < settings.smoothPasses; pass++) {
        const previous = pts.map(p => p.slice());
        for (let i = 0; i < n; i++) {
            if (isStop[i]) continue;
            const a = previous[wrap(i - 1)];
            const b = previous[i];
            const c = previous[wrap(i + 1)];
            pts[i] = [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4];
        }
    }

    // Tangents from points further apart are steadier, which keeps long curves from looking lumpy
    const span = Math.min(6, Math.floor(n / 6) || 1);
    const tangentAt = i => normalize(sub(at(i + span), at(i - span)));
    const runBetween = (from, to) => {
        const run = [];
        const limits = [];
        for (let i = from; i <= to; i++) {
            const j = wrap(i);
            run.push(at(i));
            // The shape is on the right of the direction of travel, so outward is to the left
            const t = tangentAt(i);
            limits.push({ outward: [t[1], -t[0]], out: slackOut[j], in: slackIn[j] });
        }
        return { run, limits };
    };
    const segments = [];
    if (stops.length === 0) {
        // One smooth closed curve, fitted in quarters that meet smoothly (a circle needs no more than that)
        const quarters = n >= 16 ? 4 : 2;
        for (let q = 0; q < quarters; q++) {
            const from = Math.floor((q * n) / quarters);
            const to = Math.floor(((q + 1) * n) / quarters);
            const { run, limits } = runBetween(from, to);
            fitRun(run, limits, tangentAt(from), neg(tangentAt(to)), segments);
        }
        return { start: pts[0], segments };
    }

    /** The direction of the outline next to a stop, if it is straight there; step is -1 for before, 1 for after. */
    const straightDirection = (stop, step) => {
        const run = [at(stop)];
        for (let k = 1; k <= 8; k++) {
            const i = stop + step * k;
            if (hidden[wrap(i)] && k > 1) break;
            run.push(at(i));
            if (isCorner[wrap(i)]) break;
        }
        if (run.length < 5) return null;
        const far = run[run.length - 1];
        for (const p of run) if (distToLine(p, run[0], far) > 0.6) return null;
        return normalize(step < 0 ? sub(run[0], far) : sub(far, run[0]));
    };

    /**
     * Whether an outline through these points is safe: just inside it there must be nothing that would show
     * (only pixels shapes on top will cover, or this region's own), and just outside it none of this region's
     * own pixels may be left out.
     */
    const isCoveredPath = polyline => {
        const from = polyline[0];
        const to = polyline[polyline.length - 1];
        const pixel = p => coverAt(Math.floor(p[0]), Math.floor(p[1]));
        for (let s = 1; s < polyline.length; s++) {
            const a = polyline[s - 1];
            const b = polyline[s];
            const length = dist(a, b);
            if (length === 0) continue;
            // The shape is on the right of the direction of travel
            const right = scale([-(b[1] - a[1]) / length, (b[0] - a[0]) / length], 0.3);
            const count = Math.max(1, Math.ceil(length * 2));
            for (let k = 0; k <= count; k++) {
                const p = add(a, scale(sub(b, a), k / count));
                if (dist(p, from) < 2 || dist(p, to) < 2) continue;
                if (pixel(add(p, right)) < 0 || pixel(sub(p, right)) === 0) return false;
            }
        }
        return true;
    };

    /**
     * Replace a hidden stretch with the simplest outline that stays under the shapes on top: straight edges
     * meeting at a corner, or one curve continuing the visible outline on both sides.
     */
    const completeHidden = (from, to) => {
        const S = at(from);
        const E = at(to);
        const chord = dist(S, E);
        if (chord < 1) return [['L', E]];
        const arriving = straightDirection(from, -1);
        const leaving = straightDirection(to, 1);
        if (arriving && leaving) {
            const X = lineIntersection(S, add(S, arriving), E, add(E, leaving));
            if (X && dot(sub(X, S), arriving) > 0.5 && dot(sub(E, X), leaving) > 0.5 && isCoveredPath([S, X, E])) {
                return [['L', X], ['L', E]];
            }
        }
        const d1 = normalize(sub(S, at(from - reach)));
        const d2 = normalize(sub(at(to + reach), E));
        const theta = angleBetween(d1, d2);
        if (theta < Math.PI * 0.75) {
            // Handle length for a circular arc through both ends
            const h = theta < 1e-3 ? chord / 3 : ((4 / 3) * Math.tan(theta / 4) * chord) / (2 * Math.sin(theta / 2));
            const curve = [S, add(S, scale(d1, h)), sub(E, scale(d2, h)), E];
            const samples = [];
            const count = Math.max(8, Math.ceil(chord));
            for (let k = 0; k <= count; k++) samples.push(bezierPoint(curve, k / count));
            if (isCoveredPath(samples)) return [['C', curve[1], curve[2], E]];
        }
        return null;
    };

    for (let k = 0; k < stops.length; k++) {
        const from = stops[k];
        const to = k + 1 < stops.length ? stops[k + 1] : stops[0] + n;
        if (hidden[from]) {
            const completed = completeHidden(from, to);
            if (completed) {
                segments.push(...completed);
                continue;
            }
        }
        const { run, limits } = runBetween(from, to);
        // At a corner the tangent can only come from one side; elsewhere it comes from both
        const ends = Math.min(span, run.length - 1);
        const t1 = isCorner[wrap(from)] ? normalize(sub(run[ends], run[0])) : tangentAt(from);
        const t2 = isCorner[wrap(to)] ? normalize(sub(run[run.length - 1 - ends], run[run.length - 1])) : neg(tangentAt(to));
        fitRun(run, limits, t1, t2, segments);
    }
    let start = pts[stops[0]];
    let joined = joinLines(start, segments);
    // If the start is partway along a straight edge, start at the previous point instead
    const first = joined[0];
    const last = joined[joined.length - 1];
    if (joined.length > 2 && first[0] === 'L' && last[0] === 'L') {
        const previous = joined[joined.length - 2];
        const before = previous[previous.length - 1];
        if (distToLine(start, before, first[1]) < 0.05 && isBetween(start, before, first[1])) {
            start = before;
            joined = joined.slice(0, -1);
        }
    }
    return { start, segments: joined };
}

/** Drop the points between lines that continue in the same direction. */
function joinLines(start, segments) {
    const out = [];
    let previous = start;
    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const next = segments[i + 1];
        if (
            seg[0] === 'L' &&
            next &&
            next[0] === 'L' &&
            distToLine(seg[1], previous, next[1]) < 0.05 &&
            isBetween(seg[1], previous, next[1])
        ) {
            continue;
        }
        out.push(seg);
        previous = seg[seg.length - 1];
    }
    return out;
}

/** Fit an open run of points: a straight line if it is close to one, otherwise cubic curves. */
function fitRun(run, limits, t1, t2, out) {
    const first = run[0];
    const last = run[run.length - 1];
    let straight = dist(first, last) > 0;
    for (let i = 1; i < run.length - 1 && straight; i++) {
        // Lines are allowed a little more slack than curves, since they're the simplest result
        const onLine = closestOnLine(run[i], first, last);
        if (fitError(onLine, run[i], limits[i], 0.75) > 1 && dist(onLine, run[i]) > 0.5) straight = false;
    }
    if (straight) {
        out.push(['L', last]);
        return;
    }
    const curves = [];
    fitCubic(run, 0, run.length - 1, t1, t2, limits, curves);
    for (const [p0, c1, c2, p3] of curves) {
        // A curve whose handles lie on its chord is a line
        if (distToLine(c1, p0, p3) < 0.15 && distToLine(c2, p0, p3) < 0.15 && isBetween(c1, p0, p3) && isBetween(c2, p0, p3)) {
            out.push(['L', p3]);
        } else {
            out.push(['C', c1, c2, p3]);
        }
    }
}

/**
 * Philip J. Schneider's curve fitting ("An Algorithm for Automatically Fitting Digitized Curves", Graphics
 * Gems), with a tolerance per point. t1 points from the first point into the run, t2 from the last point back.
 */
function fitCubic(P, first, last, t1, t2, limits, out) {
    if (last - first === 1) {
        const d = dist(P[first], P[last]) / 3;
        out.push([P[first], add(P[first], scale(t1, d)), add(P[last], scale(t2, d)), P[last]]);
        return;
    }
    let u = chordLengths(P, first, last);
    let split = Math.floor((first + last) / 2);
    let previousError = Infinity;
    // Fit, then adjust where each point falls on the curve and fit again, while that keeps helping
    for (let i = 0; i <= 4; i++) {
        const bez = generateBezier(P, first, last, u, t1, t2);
        const [error, worst] = maxFitError(P, first, last, bez, u, limits);
        if (error <= 1) {
            out.push(bez);
            return;
        }
        if (i === 0) split = worst;
        if (error >= previousError || error > 16) break;
        previousError = error;
        split = worst;
        u = u.map((ui, k) => newtonRaphson(bez, P[first + k], ui));
    }
    split = clamp(split, first + 1, last - 1);
    const reach = Math.min(6, split - first, last - split);
    const a = P[split - reach];
    const b = P[split + reach];
    let center = normalize(sub(a, b));
    if (center[0] === 0 && center[1] === 0) center = normalize(sub(P[split - 1], P[split + 1]));
    fitCubic(P, first, split, t1, center, limits, out);
    fitCubic(P, split, last, neg(center), t2, limits, out);
}

function generateBezier(P, first, last, u, t1, t2) {
    const p0 = P[first];
    const p3 = P[last];
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i < u.length; i++) {
        const t = u[i];
        const mt = 1 - t;
        const b0 = mt * mt * mt;
        const b1 = 3 * t * mt * mt;
        const b2 = 3 * t * t * mt;
        const b3 = t * t * t;
        const a0 = scale(t1, b1);
        const a1 = scale(t2, b2);
        c00 += dot(a0, a0);
        c01 += dot(a0, a1);
        c11 += dot(a1, a1);
        const p = P[first + i];
        const tmp = [p[0] - p0[0] * (b0 + b1) - p3[0] * (b2 + b3), p[1] - p0[1] * (b0 + b1) - p3[1] * (b2 + b3)];
        x0 += dot(a0, tmp);
        x1 += dot(a1, tmp);
    }
    const det = c00 * c11 - c01 * c01;
    let alpha1 = Math.abs(det) > 1e-12 ? (x0 * c11 - x1 * c01) / det : 0;
    let alpha2 = Math.abs(det) > 1e-12 ? (c00 * x1 - c01 * x0) / det : 0;
    const length = dist(p0, p3);
    const eps = 1e-6 * length;
    if (alpha1 < eps || alpha2 < eps || alpha1 > length * 2 || alpha2 > length * 2) {
        alpha1 = alpha2 = length / 3;
    }
    return [p0, add(p0, scale(t1, alpha1)), add(p3, scale(t2, alpha2)), p3];
}

/** The worst point's error (see fitError) and its index. */
function maxFitError(P, first, last, bez, u, limits) {
    let maxError = 0;
    let worst = Math.floor((first + last) / 2);
    for (let i = first + 1; i < last; i++) {
        const e = fitError(bezierPoint(bez, u[i - first]), P[i], limits[i], 1);
        if (e >= maxError) {
            maxError = e;
            worst = i;
        }
    }
    return [maxError, worst];
}

/**
 * How far q strays from outline point p, squared and relative to the point's tolerance on that side: over 1 is
 * too far. limit is { outward, out, in }: the outward direction and the tolerance outward and inward.
 */
function fitError(q, p, limit, extra) {
    const d = sub(q, p);
    const slack = (dot(d, limit.outward) > 0 ? limit.out : limit.in) / extra;
    return dot(d, d) / (slack * slack);
}

function newtonRaphson(bez, p, t) {
    const q = bezierPoint(bez, t);
    const d1 = [];
    for (let i = 0; i < 3; i++) d1.push(scale(sub(bez[i + 1], bez[i]), 3));
    const d2 = [];
    for (let i = 0; i < 2; i++) d2.push(scale(sub(d1[i + 1], d1[i]), 2));
    const q1 = quadPoint(d1, t);
    const q2 = linePoint(d2, t);
    const diff = sub(q, p);
    const denominator = dot(q1, q1) + dot(diff, q2);
    if (Math.abs(denominator) < 1e-12) return t;
    return clamp(t - dot(diff, q1) / denominator, 0, 1);
}

function chordLengths(P, first, last) {
    const u = [0];
    for (let i = first + 1; i <= last; i++) u.push(u[u.length - 1] + dist(P[i], P[i - 1]));
    const total = u[u.length - 1] || 1;
    return u.map(v => v / total);
}

// ---------------------------------------------------------------------------------------------------------
// Output

function pathData({ start, segments }, s, precision) {
    const f = v => String(round(v * s, precision));
    const pt = p => `${f(p[0])} ${f(p[1])}`;
    let d = `M${pt(start)}`;
    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        // The last line back to the start is drawn by Z
        if (seg[0] === 'L' && i === segments.length - 1) break;
        d += seg[0] === 'L' ? `L${pt(seg[1])}` : `C${pt(seg[1])} ${pt(seg[2])} ${pt(seg[3])}`;
    }
    return d + 'Z';
}

function toSvg(shapes, w, h) {
    const body = shapes.map(shape => `<path fill="${shape.fill}" d="${shape.d}"/>`).join('\n');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${body}\n</svg>\n`;
}

// ---------------------------------------------------------------------------------------------------------
// Color helpers

const LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
    const c = i / 255;
    LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function srgbToOklab(r, g, b, out, o) {
    const lr = Number.isInteger(r) ? LINEAR[r] : linear(r);
    const lg = Number.isInteger(g) ? LINEAR[g] : linear(g);
    const lb = Number.isInteger(b) ? LINEAR[b] : linear(b);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    out[o] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    out[o + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    out[o + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
}

function linear(v) {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function labDistSq(lab, p, q) {
    const a = p * 3;
    const b = q * 3;
    return (lab[a] - lab[b]) ** 2 + (lab[a + 1] - lab[b + 1]) ** 2 + (lab[a + 2] - lab[b + 2]) ** 2;
}

function pointCenterDistSq(lab, p, c) {
    const a = p * 3;
    return (lab[a] - c[0]) ** 2 + (lab[a + 1] - c[1]) ** 2 + (lab[a + 2] - c[2]) ** 2;
}

function centerDistSq(a, b) {
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

function nearestCenter(lab, p, centers) {
    let best = 0;
    let bestD = Infinity;
    for (let c = 0; c < centers.length; c++) {
        const d = pointCenterDistSq(lab, p, centers[c]);
        if (d < bestD) {
            bestD = d;
            best = c;
        }
    }
    return best;
}

function toHex(rgb) {
    return '#' + rgb.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------------------------------------------------
// Geometry helpers

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const scale = (a, s) => [a[0] * s, a[1] * s];
const neg = a => [-a[0], -a[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function normalize(a) {
    const l = Math.hypot(a[0], a[1]);
    return l > 0 ? [a[0] / l, a[1] / l] : [0, 0];
}

function angleBetween(a, b) {
    const la = Math.hypot(a[0], a[1]);
    const lb = Math.hypot(b[0], b[1]);
    if (la === 0 || lb === 0) return 0;
    return Math.acos(clamp(dot(a, b) / (la * lb), -1, 1));
}

function distToLine(p, a, b) {
    const ab = sub(b, a);
    const l = Math.hypot(ab[0], ab[1]);
    if (l === 0) return dist(p, a);
    return Math.abs(ab[0] * (p[1] - a[1]) - ab[1] * (p[0] - a[0])) / l;
}

function closestOnLine(p, a, b) {
    const ab = sub(b, a);
    const t = dot(sub(p, a), ab) / (dot(ab, ab) || 1);
    return add(a, scale(ab, t));
}

function isBetween(p, a, b) {
    const ab = sub(b, a);
    const t = dot(sub(p, a), ab) / (dot(ab, ab) || 1);
    return t >= -0.01 && t <= 1.01;
}

function lineIntersection(a1, a2, b1, b2) {
    const r = sub(a2, a1);
    const s = sub(b2, b1);
    const denominator = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(denominator) < 1e-9) return null;
    const t = ((b1[0] - a1[0]) * s[1] - (b1[1] - a1[1]) * s[0]) / denominator;
    return [a1[0] + r[0] * t, a1[1] + r[1] * t];
}

function polygonArea(loop) {
    let sum = 0;
    for (let i = 0; i < loop.length; i++) {
        const [x1, y1] = loop[i];
        const [x2, y2] = loop[(i + 1) % loop.length];
        sum += x1 * y2 - x2 * y1;
    }
    return sum / 2;
}

function bezierPoint([p0, p1, p2, p3], t) {
    const mt = 1 - t;
    const a = mt * mt * mt;
    const b = 3 * mt * mt * t;
    const c = 3 * mt * t * t;
    const d = t * t * t;
    return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

function quadPoint([p0, p1, p2], t) {
    const mt = 1 - t;
    return [mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0], mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1]];
}

function linePoint([p0, p1], t) {
    return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
}

// ---------------------------------------------------------------------------------------------------------
// Small helpers

function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}

/** Interpolate on a log scale, for settings that span orders of magnitude. */
function lerpExp(a, b, t) {
    return a * (b / a) ** t;
}

function round(v, digits) {
    const f = 10 ** digits;
    return Math.round(v * f) / f;
}

function now() {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
