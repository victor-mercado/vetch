# Image Trace (prototype)

Turns ordinary images (PNG, JPG, and so on) into simple SVG shapes. This lives outside the extension so it can be
tuned on its own before it moves into Vetch. Nothing here is bundled into the extension.

The tracer aims for few, whole, editable shapes rather than an exact copy:

- **Few colors.** The image is reduced to a small palette. Anti-aliased edges and noise don't get colors of their own.
- **Few pieces.** Specks and thin slivers are merged into the shape they touch the most.
- **Whole shapes, stacked.** Shapes are layered like cut paper instead of fitted together like a jigsaw. A face is
  one whole circle with the eyes on top, not a circle with eye-shaped holes. A square partly behind a circle comes
  out as a full square under it. Shapes tuck slightly under the ones on top, so no hairline gaps show.
- **Few points.** Outlines become straight lines and smooth curves, and sharp corners stay sharp. A circle is 4
  points.

## Trying it

The page uses JavaScript modules, so it has to be served over HTTP; it won't work opened as a file.

```sh
cd prototypes/image-trace
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Drop in an image, paste one with Ctrl+V, or pick a sample. Turn on
**Show outlines and points** to see how simple the result is. `?sample=face` in the address opens a sample directly.

| Control | What it does |
| --- | --- |
| Colors | The most colors the result may use. Similar colors are merged, so it may use fewer. |
| Detail | Lower merges more small pieces and fits looser curves. Higher keeps more. |
| Smoothness | Lower keeps more sharp corners. Higher rounds more of them off. |
| Remove background | Makes the color around the image's edges transparent. |
| Trace size | The image is scaled down to this before tracing. The SVG keeps the original size. |

## Checking changes without a browser

```sh
node prototypes/image-trace/test/bench.mjs [output folder] [detail=30 colors=4 ...]
```

This traces a few built-in test scenes and prints the shapes, points, and colors used, plus the share of pixels
that come out noticeably wrong. With an output folder, it also saves a PNG per scene: the original, the result,
and the result's outlines and points. Run it before and after changing `tracer.js` to see whether a change helps.

## Files

- `tracer.js` is the whole tracer: `traceImage(imageData, options)` returns `{ svg, shapes, palette, stats }`. It
  has no dependencies and doesn't touch the DOM, so it runs in the webview, a Web Worker, or Node.
- `index.html`, `app.js`, `style.css`, and `samples.js` make up the test page.
- `test/bench.mjs` is the command-line check above.

## Moving it into Vetch

1. Copy `tracer.js` to `webview/src/image-trace.js` unchanged.
2. Add a **Trace Image** button next to **Rasterize to Bitmap**, shown when an image is selected. Rasterized
   shapes are already `paper.Raster` items, so their pixels come from `raster.getImageData(...)`. Scale them
   down to about 512 px first and pass `scale` so the shapes come back at full size.
3. Import the result with `paper.project.importSVG(result.svg)`. Place it over the image's bounds, above the
   image in the stacking order, then remove the image and select the new group, as `rasterize.js` does in reverse.
4. Large images take a few hundred milliseconds, so run `traceImage` in a Web Worker to keep the editor responsive.
5. This pairs with the todo item about pasting images into the editor: paste, then trace.

## Known limits

- Gradients and photos become flat bands of color. That's on purpose, but photos won't look like photos.
- Deciding which shape is in front is a guess based on shape. Busy artwork with many overlaps can come out
  stacked differently from the original. It still looks right; only the hidden parts differ.
- At the default Detail, lines about 1 px wide in the traced image disappear. Raise Detail or the Trace size to
  keep them.
