import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const basePath = path.resolve(__dirname, 'node_modules/scratch-paint/src');
const viewPath = path.join(basePath, 'helper/view.js');
const layerPath = path.join(basePath, 'helper/layer.js');
const undoPath = path.join(basePath, 'helper/undo.js');
const movePath = path.join(basePath, 'helper/selection-tools/move-tool.js');
const scalePath = path.join(basePath, 'helper/selection-tools/scale-tool.js');
const nudgePath = path.join(basePath, 'helper/selection-tools/nudge-tool.js');
const pointPath = path.join(basePath, 'helper/selection-tools/point-tool.js');
const paperCanvasPath = path.join(basePath, 'containers/paper-canvas.jsx');
const updateImageHocPath = path.join(basePath, 'hocs/update-image-hoc.jsx');
const paintEditorPath = path.join(basePath, 'containers/paint-editor.jsx');
const fontDropdownPath = path.join(basePath, 'components/font-dropdown/font-dropdown.jsx');
const fontReducerPath = path.join(basePath, 'reducers/font.js');
const layoutConstantsPath = path.join(basePath, 'lib/layout-constants.js');
const copyPasteHocPath = path.join(basePath, 'hocs/copy-paste-hoc.jsx');
const bbToolPath = path.join(basePath, 'helper/selection-tools/bounding-box-tool.js');
const modeToolsPath = path.join(basePath, 'components/mode-tools/mode-tools.jsx');
const fixedToolsComponentPath = path.join(basePath, 'components/fixed-tools/fixed-tools.jsx');
const fixedToolsContainerPath = path.join(basePath, 'containers/fixed-tools.jsx');
const fixedToolsCssPath = path.join(basePath, 'components/fixed-tools/fixed-tools.css');
const fixedToolsIconsDir = path.join(basePath, 'components/fixed-tools/icons');
const colorStyleReducerPath = path.join(basePath, 'lib/make-color-style-reducer.js');
const fillStylePath = path.join(basePath, 'reducers/fill-style.js');
const colorPickerContainerPath = path.join(basePath, 'containers/color-picker.jsx');
const colorPickerComponentPath = path.join(basePath, 'components/color-picker/color-picker.jsx');
const colorIndicatorPath = path.join(basePath, 'containers/color-indicator.jsx');
const colorButtonPath = path.join(basePath, 'components/color-button/color-button.jsx');
const colorsCssPath = path.join(basePath, 'css/colors.css');
const reshapeToolPath = path.join(basePath, 'helper/selection-tools/reshape-tool.js');
const textToolPath = path.join(basePath, 'helper/tools/text-tool.js');
const textModePath = path.join(basePath, 'containers/text-mode.jsx');
const paintEditorComponentPath = path.join(basePath, 'components/paint-editor/paint-editor.jsx');
const keyboardShortcutsHocPath = path.join(basePath, 'hocs/keyboard-shortcuts-hoc.jsx');
const strokeWidthContainerPath = path.join(basePath, 'containers/stroke-width-indicator.jsx');
const strokeWidthComponentPath = path.join(basePath, 'components/stroke-width-indicator.jsx');
const strokeWidthReducerPath = path.join(basePath, 'reducers/stroke-width.js');
const paintEditorCssPath = path.join(basePath, 'components/paint-editor/paint-editor.css');
const paintEditorIconsDir = path.join(basePath, 'components/paint-editor/icons');
const modeToolsContainerPath = path.join(basePath, 'containers/mode-tools.jsx');
const modeToolsIconsDir = path.join(basePath, 'components/mode-tools/icons');
const toolSelectBasePath = path.join(basePath, 'components/tool-select-base/tool-select-base.jsx');
const labeledIconButtonPath = path.join(basePath, 'components/labeled-icon-button/labeled-icon-button.jsx');
const modesPath = path.join(basePath, 'lib/modes.js');
const messagesPath = path.join(basePath, 'lib/messages.js');
const scratchPaintReducerPath = path.join(basePath, 'reducers/scratch-paint-reducer.js');
const roundedRectComponentPath = path.join(basePath, 'components/rounded-rect-mode/rounded-rect-mode.jsx');
const roundedRectIconsDir = path.join(basePath, 'components/rounded-rect-mode');
const fontDropdownContainerPath = path.join(basePath, 'containers/font-dropdown.jsx');
const scrollableCanvasPath = path.join(basePath, 'containers/scrollable-canvas.jsx');
const stylePathPath = path.join(basePath, 'helper/style-path.js');
const vetchIconsDir = path.resolve(__dirname, 'src/icons');

// Vetch theme colors
const VETCH_VIOLET = '#DC00FF';
const SCRATCH_PURPLE = /#855cd6/gi;

function patchFile(filePath, label, replacements) {
    if (!fs.existsSync(filePath)) {
        console.warn(`[patch.js] SKIP: ${filePath} not found`);
        return;
    }
    let content = fs.readFileSync(filePath, 'utf8');
    for (const [search, replace] of replacements) {
        if (typeof search === 'string') {
            if (content.includes(search)) {
                if (!content.includes(replace)) {
                    content = content.split(search).join(replace);
                }
            } else if (!content.includes(replace)) {
                console.warn(`[patch.js] WARN: ${label}: search text not found:\n${search.split('\n')[0]}`);
            }
        } else {
            // For regex, we don't do a strict include check but we can assume regexes are designed carefully
            content = content.replace(search, replace);
        }
    }
    fs.writeFileSync(filePath, content);
    console.log(`[patch.js] Patched ${label}`);
}

try {
    // ── view.js ──
    // Keep SVG_ART_BOARD at 480x360 so content loads centered.
    // Expand MAX_WORKSPACE_BOUNDS to be enormous.
    // Neuter clampViewBounds so panning is never restricted.
    // Remove getActionBounds intersection so dragging is unrestricted.
    patchFile(viewPath, 'view.js', [
        // Expand MAX_WORKSPACE_BOUNDS to ~20x in each direction
        [
            /const MAX_WORKSPACE_BOUNDS = new paper\.Rectangle\(\s*-ART_BOARD_WIDTH \/ 4,\s*-ART_BOARD_HEIGHT \/ 4,\s*ART_BOARD_WIDTH \* 1\.5,\s*ART_BOARD_HEIGHT \* 1\.5\);/,
            `const MAX_WORKSPACE_BOUNDS = new paper.Rectangle(
    -ART_BOARD_WIDTH * 10,
    -ART_BOARD_HEIGHT * 10,
    ART_BOARD_WIDTH * 21,
    ART_BOARD_HEIGHT * 21);`
        ],
        // Stop workspace bounds from being clamped to MAX_WORKSPACE_BOUNDS
        [
            'bounds = bounds.intersect(MAX_WORKSPACE_BOUNDS.expand(BUFFER));',
            '// pSVG: removed workspace bounds intersection\n    // bounds = bounds.intersect(MAX_WORKSPACE_BOUNDS.expand(BUFFER));'
        ],
        // Re-center on zoom reset
        [
            'paper.project.view.zoom = .5;',
            'paper.project.view.zoom = .5;\n    paper.project.view.center = CENTER;'
        ],
        // Neuter clampViewBounds - make it a no-op so panning is never restricted
        [
            /const clampViewBounds = \(\) => \{[\s\S]*?setWorkspaceBounds\(\);\s*\};/,
            `const clampViewBounds = () => {
    // pSVG: clamping disabled for unbounded canvas
    setWorkspaceBounds();
};`
        ],
        // Remove getActionBounds intersection with MAX_WORKSPACE_BOUNDS
        [
            'return paper.view.bounds.unite(ART_BOARD_BOUNDS).intersect(MAX_WORKSPACE_BOUNDS);',
            '// pSVG: return huge bounds for unrestricted dragging\n    return new paper.Rectangle(-1e6, -1e6, 2e6, 2e6);'
        ],
        // Allow zooming out much further: down to 1% (the zoom is 0.5 at 100%). Zooming in stops at 15,000,000,000%,
        // past which drawing starts to break up
        [
            'const OUTERMOST_ZOOM_LEVEL = 0.333;',
            'const OUTERMOST_ZOOM_LEVEL = 0.005;\nconst INNERMOST_ZOOM_LEVEL = 7.5e7; // pSVG'
        ],
        [
            '    const newZoom = Math.max(OUTERMOST_ZOOM_LEVEL, view.zoom + deltaZoom);',
            '    const newZoom = Math.min(INNERMOST_ZOOM_LEVEL, Math.max(OUTERMOST_ZOOM_LEVEL, view.zoom + deltaZoom));'
        ],
        [
            '    CENTER,\n    OUTERMOST_ZOOM_LEVEL,',
            '    CENTER,\n    INNERMOST_ZOOM_LEVEL,\n    OUTERMOST_ZOOM_LEVEL,'
        ]
    ]);

    // ── scrollable-canvas.jsx ──
    // Zoom with Ctrl/Cmd and the scroll wheel (or a trackpad pinch) by a proportion of the zoom, not a fixed amount,
    // so it's as quick at 5% as at 5000%. Five notches of a mouse wheel double or halve the zoom, the same as they
    // took from 100% to 200% before.
    patchFile(scrollableCanvasPath, 'scrollable-canvas.jsx', [
        [
            `            zoomOnFixedPoint(-deltaY / 1000, fixedPoint);`,
            `            // pSVG: zoom in proportion to the zoom (each 500 pixels of scrolling doubles or halves it)
            const newZoom = paper.view.zoom * Math.pow(2, -deltaY / 500);
            zoomOnFixedPoint(newZoom - paper.view.zoom, fixedPoint);`
        ]
    ]);

    // ── layer.js ──
    // Hide outline layer, keep checkerboard as-is for visual reference
    // Disable workspaceMask clipMask to prevent bounds clamping of vectors outside the main box
    patchFile(layerPath, 'layer.js', [
        [
            'outlineLayer.data.isOutlineLayer = true;',
            'outlineLayer.data.isOutlineLayer = true;\n    outlineLayer.visible = false;'
        ],
        [
            'workspaceMask.clipMask = true;',
            '// pSVG: Don\'t constrain graphics mathematically outside MAX bounds\n        // workspaceMask.clipMask = true;'
        ]
    ]);

    // ── move-tool.js ──
    // Remove action bounds clamping from drag
    patchFile(movePath, 'move-tool.js', [
        [
            /const point = event\.point;\s*\n\s*const actionBounds = getActionBounds\(this\.mode in BitmapModes\);\s*\n\s*point\.x = Math\.max\(actionBounds\.left, Math\.min\(point\.x, actionBounds\.right\)\);\s*\n\s*point\.y = Math\.max\(actionBounds\.top, Math\.min\(point\.y, actionBounds\.bottom\)\);/,
            `const point = event.point;
        const actionBounds = getActionBounds(this.mode in BitmapModes);
        // pSVG: drag clamping removed for unbounded canvas`
        ]
    ]);

    // ── scale-tool.js ──
    // Remove action bounds clamping from scaling
    patchFile(scalePath, 'scale-tool.js', [
        [
            /const point = event\.point;\s*\n\s*const bounds = getActionBounds\(this\.isBitmap\);\s*\n\s*point\.x = Math\.max\(bounds\.left, Math\.min\(point\.x, bounds\.right\)\);\s*\n\s*point\.y = Math\.max\(bounds\.top, Math\.min\(point\.y, bounds\.bottom\)\);/,
            `const point = event.point;
        const bounds = getActionBounds(this.isBitmap);
        // pSVG: scale clamping removed for unbounded canvas`
        ]
    ]);

    // ── nudge-tool.js ──
    // Remove bounds clamping from arrow key nudging
    patchFile(nudgePath, 'nudge-tool.js', [
        [
            /const bounds = getActionBounds\(this\.boundingBoxTool\.isBitmap\);[\s\S]*?let translation;\s*\n\s*if \(event\.key === 'up'\) \{\s*\n\s*translation = new paper\.Point\(0, Math\.min\([\s\S]*?\) \{\s*\n\s*translation = new paper\.Point\(Math\.max\(left, Math\.min\(nudgeAmount, right\)\), 0\);\s*\n\s*\}/,
            `// pSVG: nudge clamping removed for unbounded canvas
        let translation;
        if (event.key === 'up') {
            translation = new paper.Point(0, -nudgeAmount);
        } else if (event.key === 'down') {
            translation = new paper.Point(0, nudgeAmount);
        } else if (event.key === 'left') {
            translation = new paper.Point(-nudgeAmount, 0);
        } else if (event.key === 'right') {
            translation = new paper.Point(nudgeAmount, 0);
        }`
        ]
    ]);

    // ── point-tool.js ──
    // Remove action bounds clamping from point dragging
    patchFile(pointPath, 'point-tool.js', [
        [
            /const point = event\.point;\s*\n\s*const bounds = getActionBounds\(\);\s*\n\s*point\.x = Math\.max\(bounds\.left, Math\.min\(point\.x, bounds\.right\)\);\s*\n\s*point\.y = Math\.max\(bounds\.top, Math\.min\(point\.y, bounds\.bottom\)\);/,
            `const point = event.point;
        const bounds = getActionBounds();
        // pSVG: point clamping removed for unbounded canvas`
        ],
        // Midpoint clicks (see reshape-tool.js) split the curve halfway along its length
        [
            `import {HANDLE_RATIO, snapDeltaToAngle} from '../math';`,
            `import {HANDLE_RATIO, snapDeltaToAngle} from '../math';
import {divideCurveAtMidpoint} from '../point-tools';`
        ],
        [
            `        const newSegment = hitProperties.hitResult.item.divideAt(hitProperties.hitResult.location);`,
            `        // pSVG: Midpoint clicks add the point exactly halfway between the curve's two points
        const newSegment = hitProperties.midpoint ?
            divideCurveAtMidpoint(hitProperties.hitResult.location.curve) :
            hitProperties.hitResult.item.divideAt(hitProperties.hitResult.location);`
        ]
    ]);

    // ── reshape-tool.js ──
    // Shift-click on a selected shape's outline adds a point centered between its two neighbors
    patchFile(reshapeToolPath, 'reshape-tool.js', [
        [
            `            hitResult.type === 'curve') {
            this.mode = ReshapeModes.POINT;
            this._modeMap[this.mode].addPoint(hitProperties);`,
            `            hitResult.type === 'curve') {
            this.mode = ReshapeModes.POINT;
            // pSVG: Shift-click adds the point at the curve's midpoint and selects only that point
            if (event.modifiers.shift) {
                hitProperties.midpoint = true;
                hitProperties.multiselect = false;
            }
            this._modeMap[this.mode].addPoint(hitProperties);`
        ]
    ]);

    // ── paint-editor.jsx ──
    // Slow down zoom out from immediate 0.05 step, pass the Optimize handler to the component,
    // and make Rasterize turn shapes into a high resolution image instead of entering bitmap mode.
    // With just an image selected, the same button is Trace to Vector instead (see image-trace-session.js).
    patchFile(paintEditorPath, 'paint-editor.jsx', [
        [
            'zoomOnSelection(-PaintEditor.ZOOM_INCREMENT);',
            '// pSVG zoom slower\n        const centerPoint = paper.project.view.center;\n        zoomOnSelection(Math.max(-paper.view.zoom / 2, -PaintEditor.ZOOM_INCREMENT));'
        ],
        [
            `import EyeDropperTool from '../helper/tools/eye-dropper';`,
            `import EyeDropperTool from '../helper/tools/eye-dropper';
import {rasterizeItems} from '../helper/rasterize';
import {
    getTraceableImage, isTracingImage, startImageTrace, updateImageTrace, applyImageTrace, cancelImageTrace
} from '../helper/image-trace-session';
import {setImageTraceActive, setImageTracePalette, getImageTraceOptions} from '../reducers/image-trace';`
        ],
        [
            `            'handleZoomReset'
        ]);`,
            `            'handleZoomReset',
            'handleRasterize'
        ]);`
        ],
        [
            `    handleSetSelectedItems () {`,
            `    handleRasterize () {
        // pSVG: Trace the selected image into shapes (pressed again while tracing, apply the trace), or else
        // rasterize the selection (or everything) into an image, staying in vector mode
        if (isTracingImage()) {
            applyImageTrace();
        } else if (getTraceableImage()) {
            const started = startImageTrace(getImageTraceOptions(this.props.imageTrace), {
                onUpdateImage: this.props.onUpdateImage,
                setSelectedItems: this.handleSetSelectedItems,
                onPreview: result => this.props.setImageTracePalette(result.palette),
                onEnd: () => this.props.setImageTraceActive(false)
            });
            if (started) this.props.setImageTraceActive(true);
        } else {
            rasterizeItems(this.handleSetSelectedItems, this.props.onUpdateImage);
        }
    }
    canTrace () {
        return isVector(this.props.format) && (isTracingImage() || getTraceableImage() !== null);
    }
    syncImageTrace (prevProps) {
        // pSVG: Trace again when the settings change, and stop tracing when the selection, tool or format does.
        // (Zooming sets the same selection again, which shouldn't stop tracing.)
        if (!isTracingImage()) return;
        const before = prevProps.selectedItems || [];
        const after = this.props.selectedItems || [];
        const selectionChanged = before.length !== after.length || after.some((item, i) => item !== before[i]);
        if (selectionChanged || this.props.mode !== prevProps.mode || this.props.format !== prevProps.format) {
            cancelImageTrace();
        } else if (this.props.imageTrace !== prevProps.imageTrace) {
            updateImageTrace(getImageTraceOptions(this.props.imageTrace));
        }
    }
    handleSetSelectedItems () {`
        ],
        [
            `                onUndo={this.props.onUndo}
                onUpdateImage={this.props.onUpdateImage}`,
            `                canTrace={this.canTrace()}
                onOptimizeSvg={this.props.onOptimizeSvg}
                onRasterize={this.handleRasterize}
                onUndo={this.props.onUndo}
                onUpdateImage={this.props.onUpdateImage}`
        ],
        [
            `    onKeyPress: PropTypes.func.isRequired,`,
            `    onKeyPress: PropTypes.func.isRequired,
    onOptimizeSvg: PropTypes.func,
    imageTrace: PropTypes.shape({
        active: PropTypes.bool
    }).isRequired,
    selectedItems: PropTypes.arrayOf(PropTypes.instanceOf(paper.Item)),
    setImageTraceActive: PropTypes.func.isRequired,
    setImageTracePalette: PropTypes.func.isRequired,`
        ],
        [
            `    componentDidUpdate (prevProps) {
        if (this.props.isEyeDropping && !prevProps.isEyeDropping) {`,
            `    componentDidUpdate (prevProps) {
        this.syncImageTrace(prevProps);
        if (this.props.isEyeDropping && !prevProps.isEyeDropping) {`
        ],
        [
            `    previousTool: state.scratchPaint.color.eyeDropper.previousTool,
    viewBounds: state.scratchPaint.viewBounds
});`,
            `    previousTool: state.scratchPaint.color.eyeDropper.previousTool,
    viewBounds: state.scratchPaint.viewBounds,
    imageTrace: state.scratchPaint.imageTrace,
    selectedItems: state.scratchPaint.selectedItems
});`
        ],
        [
            `    updateViewBounds: matrix => {
        dispatch(updateViewBounds(matrix));
    }
});`,
            `    updateViewBounds: matrix => {
        dispatch(updateViewBounds(matrix));
    },
    setImageTraceActive: active => {
        dispatch(setImageTraceActive(active));
    },
    setImageTracePalette: palette => {
        dispatch(setImageTracePalette(palette));
    }
});`
        ],
        // The squircle tool becomes the bitmap rectangle tool if the image is converted to a bitmap
        [
            `            case Modes.RECT:
                this.props.changeMode(Modes.BIT_RECT);`,
            `            case Modes.ROUNDED_RECT:
                /* falls through */
            case Modes.RECT:
                this.props.changeMode(Modes.BIT_RECT);`
        ]
    ]);

    // ── text-mode.jsx ──
    // New text is drawn with the fill color only, so a transparent fill (e.g. right after selecting
    // an outline-only line) made typed text invisible. Fall back to the outline color or the default.
    patchFile(textModePath, 'text-mode.jsx', [
        [
            `        const fillColorPresent = fillColor !== MIXED && fillColor !== null;`,
            `        // pSVG: A fully transparent fill counts as no fill
        const fillColorPresent = fillColor !== MIXED && fillColor !== null && new paper.Color(fillColor).alpha > 0;`
        ],
        [
            `        if (!fillColorPresent && !strokeColorPresent) {
            this.props.onChangeFillColor(DEFAULT_COLOR);
            this.props.onChangeStrokeColor(null);
        } else if (!fillColorPresent && strokeColorPresent) {
            this.props.onChangeFillColor(null);
        } else if (fillColorPresent && !strokeColorPresent) {
            this.props.onChangeStrokeColor(null);
        }`,
            `        // pSVG: Never start typing with an invisible fill; borrow the outline color if there is one
        if (!fillColorPresent) {
            this.props.onChangeFillColor(strokeColorPresent ? strokeColor : DEFAULT_COLOR);
            this.props.onChangeStrokeColor(null);
        } else if (!strokeColorPresent) {
            this.props.onChangeStrokeColor(null);
        }`
        ]
    ]);

    // ── text-tool.js ──
    // Redraw the canvas as soon as the text changes instead of waiting for paper's next animation
    // frame, so the drawn text never lags behind (or disagrees with) the hidden textarea being typed in.
    patchFile(textToolPath, 'text-tool.js', [
        [
            `        if (this.mode === TextTool.TEXT_EDIT_MODE) {
            this.textBox.content = this.element.value;
        }
        this.resizeGuide();
    }`,
            `        if (this.mode === TextTool.TEXT_EDIT_MODE) {
            this.textBox.content = this.element.value;
        }
        this.resizeGuide();
        // pSVG: Draw immediately so added/deleted characters show up right away
        paper.view.update();
    }`
        ]
    ]);

    // ── paint-editor.jsx (component) ──
    // The hidden textarea used for text editing shouldn't get OS autocorrect/autocapitalize (macOS).
    // Rename "Convert to Bitmap" and add an "Optimize" button (which also saves) to its left. With just an image
    // selected, "Rasterize" becomes "Trace to Vector", and while tracing, the Trace to Vector bar covers
    // the tools at the top (see image-trace-tools.jsx).
    patchFile(paintEditorComponentPath, 'paint-editor component', [
        [
            `                <div className={styles.editorContainerTop}>`,
            `                <div className={classNames(styles.editorContainerTop, 'vetch-editor-top')}>
                    <ImageTraceBar />`
        ],
        [
            `import bitmapIcon from './icons/bitmap.svg';`,
            `import bitmapIcon from './icons/bitmap.svg';
import optimizeIcon from './icons/optimize.svg';
import traceIcon from './icons/trace.svg';
import rasterIcon from './icons/raster.svg';
import ImageTraceBar from '../mode-tools/image-trace-tools.jsx';`
        ],
        [
            `    bitmap: {
        defaultMessage: 'Convert to Bitmap',`,
            `    optimize: {
        defaultMessage: 'Optimize',
        description: 'Label for button that removes unneeded data from the SVG file and saves it',
        id: 'paint.paintEditor.optimize'
    },
    trace: {
        defaultMessage: 'Trace to Vector',
        description: 'Label for button that turns the selected image into shapes',
        id: 'paint.paintEditor.trace'
    },
    bitmap: {
        defaultMessage: 'Rasterize',`
        ],
        [
            `                    <div className={styles.canvasControls}>
                        {isVector(props.format) ?`,
            `                    <div className={styles.canvasControls}>
                        {/* pSVG: Optimize (and save), then the bitmap/vector conversion button */}
                        <div className={styles.canvasControlsStart}>
                        {isVector(props.format) && props.onOptimizeSvg ?
                            <Button
                                className={styles.bitmapButton}
                                onClick={props.onOptimizeSvg}
                            >
                                <img
                                    className={styles.bitmapButtonIcon}
                                    draggable={false}
                                    src={optimizeIcon}
                                />
                                <span className={styles.buttonText}>
                                    {intl.formatMessage(messages.optimize)}
                                </span>
                            </Button> : null
                        }
                        {isVector(props.format) ?`
        ],
        [
            `                                        {intl.formatMessage(messages.vector)}
                                    </span>
                                </Button> : null
                        }`,
            `                                        {intl.formatMessage(messages.vector)}
                                    </span>
                                </Button> : null
                        }
                        <ViewCenterFields />
                        </div>`
        ],
        [
            `                                onClick={props.onSwitchToBitmap}
                            >
                                <img
                                    className={styles.bitmapButtonIcon}
                                    draggable={false}
                                    src={bitmapIcon}
                                />
                                <span className={styles.buttonText}>
                                    {intl.formatMessage(messages.bitmap)}
                                </span>`,
            `                                onClick={props.onRasterize}
                            >
                                <img
                                    className={styles.bitmapButtonIcon}
                                    draggable={false}
                                    src={props.canTrace ? traceIcon : rasterIcon}
                                />
                                <span className={styles.buttonText}>
                                    {intl.formatMessage(props.canTrace ? messages.trace : messages.bitmap)}
                                </span>`
        ],
        [
            `    onSwitchToBitmap: PropTypes.func.isRequired,`,
            `    canTrace: PropTypes.bool,
    onOptimizeSvg: PropTypes.func,
    onRasterize: PropTypes.func,
    onSwitchToBitmap: PropTypes.func.isRequired,`
        ],
        [
            `                            ref={props.setTextArea}
                            spellCheck={false}`,
            `                            autoCapitalize="off"
                            autoComplete="off"
                            autoCorrect="off"
                            ref={props.setTextArea}
                            spellCheck={false}`
        ],
        // Squircle tool after the rectangle tool
        [
            `import RectMode from '../../containers/rect-mode.jsx';`,
            `import RectMode from '../../containers/rect-mode.jsx';
import SquircleMode from '../../containers/squircle-mode.jsx';`
        ],
        [
            `                        <RectMode
                            onUpdateImage={props.onUpdateImage}
                        />`,
            `                        <RectMode
                            onUpdateImage={props.onUpdateImage}
                        />
                        <SquircleMode
                            onUpdateImage={props.onUpdateImage}
                        />`
        ]
    ]);

    // ── Squircle tool ──
    // scratch-paint's unused "rounded rectangle" mode becomes the squircle tool: it gets gradient fills like the
    // other shape tools, its name and icon, and the corner radius in the editor state
    patchFile(modesPath, 'modes.js', [
        [
            `    RECT: null,
    LINE: null,`,
            `    RECT: null,
    ROUNDED_RECT: null,
    LINE: null,`
        ]
    ]);
    patchFile(messagesPath, 'messages.js', [
        [
            `        defaultMessage: 'Rounded Rectangle',`,
            `        defaultMessage: 'Squircle',`
        ]
    ]);
    patchFile(roundedRectComponentPath, 'rounded-rect-mode.jsx', [
        [
            `import roundedRectIcon from './rounded-rectangle.svg';`,
            `import roundedRectIcon from './squircle.svg';`
        ]
    ]);
    patchFile(scratchPaintReducerPath, 'scratch-paint-reducer.js', [
        [
            `import colorReducer from './color';`,
            `import colorReducer from './color';
import cornerRadiusReducer from './corner-radius';
import imageTraceReducer from './image-trace';`
        ],
        [
            `    color: colorReducer,`,
            `    color: colorReducer,
    cornerRadius: cornerRadiusReducer,
    imageTrace: imageTraceReducer,`
        ]
    ]);

    // ── keyboard-shortcuts-hoc.jsx ──
    // In VS Code, Cmd/Ctrl+V while a number field (e.g. the outline width) has focus pastes the Vetch
    // clipboard JSON into it as text, which the field reads as a tiny number like 8e-3003503...
    // Paste onto the canvas instead unless the clipboard actually holds a number (clipboard-paste.js does the
    // pasting; this switches to a select tool for it).
    // Also sets up the Blender-style G transform shortcuts (see transform-shortcuts.js).
    patchFile(keyboardShortcutsHocPath, 'keyboard-shortcuts-hoc.jsx', [
        [
            `import CopyPasteHOC from './copy-paste-hoc.jsx';`,
            `import CopyPasteHOC from './copy-paste-hoc.jsx';
import TransformShortcuts from '../helper/transform-shortcuts';`
        ],
        [
            `            bindAll(this, [
                'handleKeyPress',
                'changeToASelectMode',
                'selectAll'
            ]);
        }`,
            `            bindAll(this, [
                'handleKeyPress',
                'handleNumberInputPaste',
                'changeToASelectMode',
                'selectAll'
            ]);
            this.transformShortcuts = new TransformShortcuts(() => ({
                mode: this.props.mode,
                textEditing: this.props.textEditing,
                onUpdateImage: this.props.onUpdateImage,
                setSelectedItems: () => this.props.setSelectedItems(this.props.format)
            }));
        }
        componentDidMount () {
            document.addEventListener('paste', this.handleNumberInputPaste, true);
            this.transformShortcuts.attach();
        }
        componentWillUnmount () {
            document.removeEventListener('paste', this.handleNumberInputPaste, true);
            this.transformShortcuts.detach();
        }
        handleNumberInputPaste (event) {
            // pSVG: Only let real numbers be pasted into number fields; anything else is pasted into the image
            const target = event.target;
            if (!(target instanceof HTMLInputElement) || target.type !== 'number') return;
            const text = event.clipboardData ? event.clipboardData.getData('text/plain') : '';
            if (/^\\s*[-+]?(\\d+\\.?\\d*|\\.\\d+)\\s*$/.test(text)) return;
            this.changeToASelectMode();
        }`
        ]
    ]);

    // ── stroke-width-indicator.jsx (container + component) ──
    // Keep outline widths to 2 decimals so stray values can't become microscopic widths,
    // and show long decimals (e.g. from imported SVGs) rounded
    patchFile(strokeWidthContainerPath, 'stroke-width-indicator container', [
        [
            `    handleChangeStrokeWidth (newWidth) {
        let changed`,
            `    handleChangeStrokeWidth (newWidth) {
        // pSVG: Round to 2 decimals
        newWidth = Math.round(newWidth * 100) / 100;
        let changed`
        ]
    ]);
    patchFile(strokeWidthComponentPath, 'stroke-width-indicator component', [
        [
            `            value={props.strokeWidth ? props.strokeWidth : 0}`,
            `            value={props.strokeWidth ? Math.round(props.strokeWidth * 100) / 100 : 0}`
        ],
        // No upper limit on outline width
        [/\n\s*max=\{MAX_STROKE_WIDTH\}/, ''],
        [/import \{MAX_STROKE_WIDTH\} from '\.\.\/reducers\/stroke-width';\n/, '']
    ]);
    // Outline width has no upper limit (brush and eraser sizes keep theirs)
    patchFile(strokeWidthReducerPath, 'stroke-width.js', [
        [
            `        return Math.min(MAX_STROKE_WIDTH, Math.max(0, action.strokeWidth));`,
            `        return Math.max(0, action.strokeWidth); // pSVG: no upper limit`
        ]
    ]);

    // ── keyboard-shortcuts-hoc.jsx ──
    // Single-key tool shortcuts, only without modifier keys (Cmd/Ctrl combinations are handled above them)
    patchFile(keyboardShortcutsHocPath, 'keyboard-shortcuts-hoc.jsx (paste)', [
        // Ctrl+V: what's pasted from outside follows the cursor until a click places it (clipboard-paste.js)
        [
            `                } else if (event.key === 'v') {
                    this.changeToASelectMode();
                    this.props.onPasteFromClipboard();`,
            `                } else if (event.key === 'v') {
                    this.changeToASelectMode();
                    this.props.onPasteFromClipboard({fromKeyboard: true}); // pSVG`
        ]
    ]);

    patchFile(keyboardShortcutsHocPath, 'keyboard-shortcuts-hoc.jsx (tool shortcuts)', [
        [
            `const KeyboardShortcutsHOC = function (WrappedComponent) {`,
            `// pSVG: Tool for each shortcut key in vector and bitmap mode (the point selection tool is vector only)
const TOOL_SHORTCUTS = {
    v: [Modes.SELECT, Modes.BIT_SELECT],
    a: [Modes.RESHAPE, null],
    b: [Modes.BRUSH, Modes.BIT_BRUSH],
    e: [Modes.ERASER, Modes.BIT_ERASER],
    f: [Modes.FILL, Modes.BIT_FILL],
    t: [Modes.TEXT, Modes.BIT_TEXT],
    l: [Modes.LINE, Modes.BIT_LINE],
    c: [Modes.OVAL, Modes.BIT_OVAL],
    r: [Modes.RECT, Modes.BIT_RECT]
};

const KeyboardShortcutsHOC = function (WrappedComponent) {`
        ],
        [
            `                } else if (event.key === 'a') {
                    this.changeToASelectMode();
                    event.preventDefault();
                    this.selectAll();
                }
            }
        }`,
            `                } else if (event.key === 'a') {
                    this.changeToASelectMode();
                    event.preventDefault();
                    this.selectAll();
                }
            } else if (!event.shiftKey && !event.altKey && event.key && event.key.toLowerCase() === 's') {
                // pSVG: S turns snapping on or off (the magnet button listens for this)
                window.dispatchEvent(new CustomEvent('vetch-toggle-snap'));
            } else if (!event.shiftKey && !event.altKey && event.key && event.key.toLowerCase() === 'o') {
                // pSVG: O turns onion skinning on or off (onion-state.js listens for this)
                window.dispatchEvent(new CustomEvent('vetch-toggle-onion'));
            } else if (!event.shiftKey && !event.altKey && event.key && TOOL_SHORTCUTS[event.key.toLowerCase()]) {
                // pSVG: Switch tools with a single key
                const mode = TOOL_SHORTCUTS[event.key.toLowerCase()][isBitmap(this.props.format) ? 1 : 0];
                if (mode && mode !== this.props.mode) this.props.changeMode(mode);
            }
        }`
        ]
    ]);

    // ── tool-select-base.jsx ──
    // Show each tool's shortcut key in the corner of its button and in its name for screen readers (no-tooltips.js)
    patchFile(toolSelectBasePath, 'tool-select-base.jsx', [
        [
            `const ToolSelectComponent = props => {
    const intl = useIntl();`,
            `// pSVG: Shortcut key for each tool (see keyboard-shortcuts-hoc.jsx), by the tool's label
const TOOL_SHORTCUTS = {
    'paint.selectMode.select': 'V',
    'paint.reshapeMode.reshape': 'A',
    'paint.brushMode.brush': 'B',
    'paint.eraserMode.eraser': 'E',
    'paint.fillMode.fill': 'F',
    'paint.textMode.text': 'T',
    'paint.lineMode.line': 'L',
    'paint.ovalMode.oval': 'C',
    'paint.rectMode.rect': 'R'
};

const ToolSelectComponent = props => {
    const intl = useIntl();
    const shortcut = TOOL_SHORTCUTS[props.imgDescriptor.id];`
        ],
        [
            `            title={intl.formatMessage(props.imgDescriptor)}`,
            `            title={intl.formatMessage(props.imgDescriptor) + (shortcut ? ' (' + shortcut + ')' : '')}`
        ],
        [
            `                src={props.imgSrc}
            />
        </Button>`,
            `                src={props.imgSrc}
            />
            {shortcut ? <span className="vetch-shortcut">{shortcut}</span> : null}
        </Button>`
        ]
    ]);

    // ── labeled-icon-button.jsx ──
    // Optional shortcut key shown in the corner of the button (used for P on Curved/Pointed)
    patchFile(labeledIconButtonPath, 'labeled-icon-button.jsx', [
        [
            `    onClick,
    title,
    ...props
}) => (`,
            `    onClick,
    shortcut,
    title,
    ...props
}) => (`
        ],
        [
            `        {!hideLabel && <span className={styles.editFieldTitle}>{title}</span>}`,
            `        {!hideLabel && <span className={styles.editFieldTitle}>{title}</span>}
        {shortcut ? <span className="vetch-shortcut">{shortcut}</span> : null}`
        ],
        [
            `    onClick: PropTypes.func.isRequired,
    title: PropTypes.string.isRequired`,
            `    onClick: PropTypes.func.isRequired,
    shortcut: PropTypes.string,
    title: PropTypes.string.isRequired`
        ]
    ]);

    // ── mode-tools.jsx (container) ──
    // In point selection mode: P toggles the selected points between curved and pointed, and line caps.
    // Corner radius for the squircle tool and the selected shapes (or, in point selection mode, points).
    // Vectorize Text for the text tool and for selected texts (see vectorize-text.js).
    patchFile(modeToolsContainerPath, 'mode-tools container', [
        [
            `import Modes from '../lib/modes';`,
            `import Modes from '../lib/modes';
import {
    canSetLineCap, getSelectedLineCap, setLineCap, getSelectedCurveAngle, setSelectedCurveAngle,
    getSelectedCurveLengths, setSelectedCurveLength, highlightCurveHandles, refreshCurveHandleHighlight
} from '../helper/point-tools';
import {getSelectedCornerRadius, setSelectedCornerRadius} from '../helper/corner-radius';
import {changeCornerRadius} from '../reducers/corner-radius';
import {getVectorizableTexts, vectorizeTexts} from '../helper/vectorize-text';
import {changeMode} from '../reducers/modes';
import {setTextEditTarget} from '../reducers/text-edit-target';`
        ],
        [
            `            'handlePasteFromClipboard',
            'handlePointPoints'
        ]);
    }`,
            `            'handlePasteFromClipboard',
            'handlePointPoints',
            'handleKeyDown',
            'handleSetLineCap',
            'handleChangeCornerRadius',
            'handleChangeCurveAngle',
            'handleChangeCurveLength',
            'handleVectorizeText'
        ]);
    }
    canVectorizeText () {
        return (this.props.mode === Modes.TEXT || this.props.mode === Modes.SELECT) &&
            getVectorizableTexts(this.props.textEditTarget).length > 0;
    }
    handleVectorizeText () {
        // pSVG: Turn the text being typed, or the selected texts, into shapes of their letters. Typing ends first
        // (the outlines come from the extension, so it has ended by the time they're here).
        const texts = getVectorizableTexts(this.props.textEditTarget);
        if (texts.length === 0) return;
        if (this.props.textEditTarget !== null) this.props.setTextEditTarget(null);
        vectorizeTexts(texts).then(changed => {
            if (!changed) return;
            // The select tool, to move the shapes right away (the text tool would start new text)
            if (this.props.mode !== Modes.SELECT) this.props.changeMode(Modes.SELECT);
            this.props.setSelectedItems(this.props.format);
            this.props.onUpdateImage();
        });
    }
    handleChangeCurveAngle (angle) {
        // pSVG: Angle and handle lengths of the selected curved points
        if (setSelectedCurveAngle(angle)) {
            this.props.onUpdateImage();
            this.props.setSelectedItems(this.props.format);
        }
    }
    handleChangeCurveLength (side, length) {
        if (setSelectedCurveLength(side, length)) {
            this.props.onUpdateImage();
            this.props.setSelectedItems(this.props.format);
        }
    }
    getCornerRadius () {
        switch (this.props.mode) {
        case Modes.SELECT:
            return getSelectedCornerRadius(false);
        case Modes.RESHAPE:
            return getSelectedCornerRadius(true);
        case Modes.ROUNDED_RECT: {
            // The squircle that was just drawn, or the radius for the next one
            const radius = getSelectedCornerRadius(false);
            return typeof radius === 'undefined' ? this.props.cornerRadius : radius;
        }
        default:
            return undefined;
        }
    }
    handleChangeCornerRadius (radius) {
        // pSVG: In the squircle tool, the radius is also used for the next squircles
        if (this.props.mode === Modes.ROUNDED_RECT) {
            this.props.changeCornerRadius(radius);
        }
        if (setSelectedCornerRadius(radius, this.props.mode === Modes.RESHAPE)) {
            this.props.onUpdateImage();
            this.props.setSelectedItems(this.props.format);
        }
    }
    componentDidMount () {
        document.addEventListener('keydown', this.handleKeyDown);
    }
    componentWillUnmount () {
        document.removeEventListener('keydown', this.handleKeyDown);
        highlightCurveHandles(null);
    }
    componentDidUpdate (prevProps) {
        // pSVG: Keep the rings around the handles a hovered length field changes on the selected points
        if (prevProps.mode !== this.props.mode) {
            highlightCurveHandles(null);
        } else if (prevProps.selectedItems !== this.props.selectedItems) {
            refreshCurveHandleHighlight();
        }
    }
    handleKeyDown (event) {
        // pSVG: P makes the selected points curved, or pointed if they're all curved already
        if (this.props.mode !== Modes.RESHAPE || !event.key || event.key.toLowerCase() !== 'p') return;
        if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
        if (this.hasSelectedUncurvedPoints()) {
            this.handleCurvePoints();
        } else {
            this.handlePointPoints();
        }
    }
    handleSetLineCap (cap) {
        if (setLineCap(cap, this.props.onUpdateImage)) {
            this.props.setSelectedItems(this.props.format);
        }
    }`
        ],
        [
            `                hasSelectedUnpointedPoints={this.hasSelectedUnpointedPoints()}`,
            `                hasSelectedUnpointedPoints={this.hasSelectedUnpointedPoints()}
                canSetLineCap={this.props.mode === Modes.RESHAPE && canSetLineCap()}
                lineCap={this.props.mode === Modes.RESHAPE ? getSelectedLineCap() : null}
                onSetLineCap={this.handleSetLineCap}
                cornerRadius={this.getCornerRadius()}
                curveAngle={this.props.mode === Modes.RESHAPE ? getSelectedCurveAngle() : undefined}
                curveLengths={this.props.mode === Modes.RESHAPE ? getSelectedCurveLengths() : null}
                onChangeCornerRadius={this.handleChangeCornerRadius}
                onChangeCurveAngle={this.handleChangeCurveAngle}
                onChangeCurveLength={this.handleChangeCurveLength}
                onHighlightCurveHandles={highlightCurveHandles}
                canVectorizeText={this.canVectorizeText()}
                onVectorizeText={this.handleVectorizeText}`
        ],
        [
            `    onUpdateImage: PropTypes.func.isRequired,
    // Listen on selected items to update hasSelectedPoints`,
            `    onUpdateImage: PropTypes.func.isRequired,
    changeCornerRadius: PropTypes.func.isRequired,
    changeMode: PropTypes.func.isRequired,
    cornerRadius: PropTypes.number,
    setTextEditTarget: PropTypes.func.isRequired,
    textEditTarget: PropTypes.number,
    // Listen on selected items to update hasSelectedPoints`
        ],
        [
            `    mode: state.scratchPaint.mode,
    selectedItems: state.scratchPaint.selectedItems
});
const mapDispatchToProps = dispatch => ({
    clearSelectedItems: () => {
        dispatch(clearSelectedItems());
    },`,
            `    mode: state.scratchPaint.mode,
    selectedItems: state.scratchPaint.selectedItems,
    cornerRadius: state.scratchPaint.cornerRadius,
    textEditTarget: state.scratchPaint.textEditTarget
});
const mapDispatchToProps = dispatch => ({
    clearSelectedItems: () => {
        dispatch(clearSelectedItems());
    },
    changeCornerRadius: cornerRadius => {
        dispatch(changeCornerRadius(cornerRadius));
    },
    changeMode: mode => {
        dispatch(changeMode(mode));
    },
    setTextEditTarget: id => {
        dispatch(setTextEditTarget(id));
    },`
        ]
    ]);

    // ── mode-tools.jsx (component) ──
    // Point selection mode: show P on the button it will press, and add line cap buttons.
    // Corner radius field for the squircle tool, the select tool and the point selection tool.
    // Vectorize next to the text tool's font, and in the select tool when texts are selected.
    patchFile(modeToolsPath, 'mode-tools component (point selection, corner radius)', [
        [
            `import straightPointIcon from './icons/straight-point.svg';`,
            `import straightPointIcon from './icons/straight-point.svg';
import capButtIcon from './icons/cap-butt.svg';
import capRoundIcon from './icons/cap-round.svg';
import capSquareIcon from './icons/cap-square.svg';
import cornerRadiusIcon from './icons/corner-radius.svg';
import vectorizeTextIcon from './icons/vectorize-text.svg';`
        ],
        [
            `        pointed: {
            defaultMessage: 'Pointed',
            description: 'Label for the button that converts selected points to sharp points',
            id: 'paint.modeTools.pointed'
        },`,
            `        pointed: {
            defaultMessage: 'Pointed',
            description: 'Label for the button that converts selected points to sharp points',
            id: 'paint.modeTools.pointed'
        },
        capButt: {
            defaultMessage: 'Butt',
            description: 'Label for the button that ends lines flat at their end points',
            id: 'paint.modeTools.capButt'
        },
        capRound: {
            defaultMessage: 'Round',
            description: 'Label for the button that gives lines rounded ends',
            id: 'paint.modeTools.capRound'
        },
        capSquare: {
            defaultMessage: 'Square',
            description: 'Label for the button that ends lines with a square past their end points',
            id: 'paint.modeTools.capSquare'
        },
        cornerRadius: {
            defaultMessage: 'Corner Radius',
            description: 'Tooltip for the input that sets how rounded the corners of shapes are',
            id: 'paint.modeTools.cornerRadius'
        },
        radius: {
            defaultMessage: 'Radius',
            description: 'Short label for the input that sets how rounded the corners of shapes are',
            id: 'paint.modeTools.radius'
        },
        curveAngle: {
            defaultMessage: 'Curve Angle',
            description: 'Label for the input that sets the direction a curve leaves the selected points in',
            id: 'paint.modeTools.curveAngle'
        },
        curveAngleTitle: {
            defaultMessage: 'Direction the curve leaves the point in, in degrees (0 is right, 90 is up)',
            description: 'Tooltip for the curve angle input',
            id: 'paint.modeTools.curveAngleTitle'
        },
        curveLengths: {
            defaultMessage: 'Curve Lengths',
            description: 'Label for the inputs that set how far the handles of the selected points reach',
            id: 'paint.modeTools.curveLengths'
        },
        curveLengthIn: {
            defaultMessage: 'Length of the handle toward the previous point, in pixels',
            description: 'Tooltip for the first curve length input',
            id: 'paint.modeTools.curveLengthIn'
        },
        curveLengthOut: {
            defaultMessage: 'Length of the handle toward the next point, in pixels',
            description: 'Tooltip for the second curve length input',
            id: 'paint.modeTools.curveLengthOut'
        },
        vectorizeText: {
            defaultMessage: 'Vectorize',
            description: 'Label for the button that turns text into shapes of its letters',
            id: 'paint.modeTools.vectorizeText'
        },`
        ],
        [
            `    switch (props.mode) {`,
            `    // pSVG: A number field's value rounded to 2 decimals, or blank if the selected things' values differ
    const fieldValue = value => (typeof value === 'number' ? Math.round(value * 100) / 100 : '');
    // pSVG: Corner radius of the squircle tool, or of the selected shapes' (or points') corners
    const renderCornerRadius = className => (
        <InputGroup className={classNames(className, styles.modLabeledIconHeight)}>
            <Label text={intl.formatMessage(messages.radius)}>
                <div className="vetch-field-row">
                    <img
                        alt={intl.formatMessage(messages.cornerRadius)}
                        className={styles.modeToolsIcon}
                        draggable={false}
                        src={cornerRadiusIcon}
                        title={intl.formatMessage(messages.cornerRadius)}
                    />
                    <LiveInput
                        range
                        small
                        disabled={typeof props.cornerRadius === 'undefined'}
                        min="0"
                        title={intl.formatMessage(messages.cornerRadius)}
                        type="number"
                        value={fieldValue(props.cornerRadius)}
                        onSubmit={props.onChangeCornerRadius}
                    />
                </div>
            </Label>
        </InputGroup>
    );
    // pSVG: Curve angle and handle lengths of the selected curved points (point selection mode). Hovering or
    // focusing a length field rings the handles it changes.
    const renderCurveLength = (side, title) => {
        const hasSide = typeof props.curveLengths[side] !== 'undefined';
        const highlight = () => props.onHighlightCurveHandles(hasSide ? side : null);
        const unhighlight = () => props.onHighlightCurveHandles(null);
        return (
            <span
                onBlur={unhighlight}
                onFocus={highlight}
                onMouseEnter={highlight}
                onMouseLeave={unhighlight}
            >
                <LiveInput
                    range
                    small
                    disabled={!hasSide}
                    min="0"
                    title={intl.formatMessage(title)}
                    type="number"
                    value={fieldValue(props.curveLengths[side])}
                    onSubmit={length => props.onChangeCurveLength(side, length)}
                />
            </span>
        );
    };
    // pSVG: Vectorize Text: turns the text being typed, or the selected texts, into shapes of their letters
    const renderVectorize = className => (
        <InputGroup className={classNames(className, styles.modLabeledIconHeight)}>
            <LabeledIconButton
                disabled={!props.canVectorizeText}
                hideLabel={hideLabel(intl.locale)}
                imgSrc={vectorizeTextIcon}
                title={intl.formatMessage(messages.vectorizeText)}
                onClick={props.onVectorizeText}
            />
        </InputGroup>
    );
    const renderCurveFields = () => (
        <InputGroup className={styles.modLabeledIconHeight}>
            <Label text={intl.formatMessage(messages.curveAngle)}>
                <div className="vetch-field-row">
                    <LiveInput
                        range
                        small
                        title={intl.formatMessage(messages.curveAngleTitle)}
                        type="number"
                        value={fieldValue(props.curveAngle)}
                        onSubmit={props.onChangeCurveAngle}
                    />
                </div>
            </Label>
            <Label text={intl.formatMessage(messages.curveLengths)}>
                <div className="vetch-field-row">
                    {renderCurveLength('in', messages.curveLengthIn)}
                    {renderCurveLength('out', messages.curveLengthOut)}
                </div>
            </Label>
        </InputGroup>
    );

    switch (props.mode) {`
        ],
        [
            `    case Modes.RESHAPE:
        return (
            <div className={classNames(props.className, styles.modeTools)}>
                <InputGroup className={classNames(styles.modDashedBorder, styles.modLabeledIconHeight)}>
                    <LabeledIconButton
                        disabled={!props.hasSelectedUncurvedPoints}
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={curvedPointIcon}
                        title={intl.formatMessage(messages.curved)}
                        onClick={props.onCurvePoints}
                    />
                    <LabeledIconButton
                        disabled={!props.hasSelectedUnpointedPoints}
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={straightPointIcon}
                        title={intl.formatMessage(messages.pointed)}
                        onClick={props.onPointPoints}
                    />
                </InputGroup>`,
            `    case Modes.RESHAPE: {
        // pSVG: P curves the selected points, or points them once they're all curved
        const pCurves = props.hasSelectedUncurvedPoints || !props.hasSelectedUnpointedPoints;
        // pSVG: Corner radius, curve angle and curve lengths only show when they apply to the selected points
        const showRadius = typeof props.cornerRadius !== 'undefined';
        const showCurve = typeof props.curveAngle !== 'undefined' && props.curveLengths !== null;
        return (
            <div className={classNames(props.className, styles.modeTools)}>
                <InputGroup className={classNames(styles.modDashedBorder, styles.modLabeledIconHeight)}>
                    <LabeledIconButton
                        disabled={!props.hasSelectedUncurvedPoints}
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={curvedPointIcon}
                        shortcut={pCurves ? 'P' : null}
                        title={intl.formatMessage(messages.curved)}
                        onClick={props.onCurvePoints}
                    />
                    <LabeledIconButton
                        disabled={!props.hasSelectedUnpointedPoints}
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={straightPointIcon}
                        shortcut={pCurves ? null : 'P'}
                        title={intl.formatMessage(messages.pointed)}
                        onClick={props.onPointPoints}
                    />
                </InputGroup>
                <InputGroup className={classNames(styles.modDashedBorder, styles.modLabeledIconHeight)}>
                    <LabeledIconButton
                        disabled={!props.canSetLineCap}
                        highlighted={props.lineCap === 'butt'}
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={capButtIcon}
                        title={intl.formatMessage(messages.capButt)}
                        onClick={() => props.onSetLineCap('butt')}
                    />
                    <LabeledIconButton
                        disabled={!props.canSetLineCap}
                        highlighted={props.lineCap === 'round'}
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={capRoundIcon}
                        title={intl.formatMessage(messages.capRound)}
                        onClick={() => props.onSetLineCap('round')}
                    />
                    <LabeledIconButton
                        disabled={!props.canSetLineCap}
                        highlighted={props.lineCap === 'square'}
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={capSquareIcon}
                        title={intl.formatMessage(messages.capSquare)}
                        onClick={() => props.onSetLineCap('square')}
                    />
                </InputGroup>`
        ],
        [
            `                <InputGroup className={classNames(styles.modLabeledIconHeight)}>
                    <LabeledIconButton
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={deleteIcon}
                        title={intl.formatMessage(messages.delete)}
                        onClick={props.onDelete}
                    />
                </InputGroup>
            </div>
        );
    case Modes.BIT_SELECT:`,
            `                <InputGroup
                    className={classNames(
                        {[styles.modDashedBorder]: showRadius || showCurve},
                        styles.modLabeledIconHeight
                    )}
                >
                    <LabeledIconButton
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={deleteIcon}
                        title={intl.formatMessage(messages.delete)}
                        onClick={props.onDelete}
                    />
                </InputGroup>
                {showRadius ? renderCornerRadius(classNames({[styles.modDashedBorder]: showCurve})) : null}
                {showCurve ? renderCurveFields() : null}
            </div>
        );
    }
    case Modes.BIT_SELECT:`
        ],
        // Corner radius after the flip buttons in the select tool, and on its own for the squircle tool
        [
            `                <InputGroup className={classNames(styles.modLabeledIconHeight)}>
                    <LabeledIconButton
                        hideLabel={intl.locale !== 'en'}
                        imgSrc={flipHorizontalIcon}`,
            `                <InputGroup
                    className={classNames(
                        {[styles.modDashedBorder]: props.mode === Modes.SELECT},
                        styles.modLabeledIconHeight
                    )}
                >
                    <LabeledIconButton
                        hideLabel={intl.locale !== 'en'}
                        imgSrc={flipHorizontalIcon}`
        ],
        [
            `                        onClick={props.onFlipVertical}
                    />
                </InputGroup>`,
            `                        onClick={props.onFlipVertical}
                    />
                </InputGroup>
                {props.mode === Modes.SELECT ?
                    renderCornerRadius(classNames({[styles.modDashedBorder]: props.canVectorizeText})) : null}
                {props.mode === Modes.SELECT && props.canVectorizeText ? renderVectorize() : null}`
        ],
        [
            `    case Modes.BIT_TEXT:`,
            `    case Modes.ROUNDED_RECT:
        return (
            <div className={classNames(props.className, styles.modeTools)}>
                {renderCornerRadius()}
            </div>
        );
    case Modes.BIT_TEXT:`
        ],
        // Vectorize next to the font (vector text only)
        [
            `                <InputGroup>
                    <FontDropdown
                        onUpdateImage={props.onUpdateImage}
                    />
                </InputGroup>`,
            `                <InputGroup className={classNames({[styles.modDashedBorder]: props.mode === Modes.TEXT})}>
                    <FontDropdown
                        onUpdateImage={props.onUpdateImage}
                    />
                </InputGroup>
                {props.mode === Modes.TEXT ? renderVectorize() : null}`
        ],
        [
            `    hasSelectedUnpointedPoints: PropTypes.bool,`,
            `    hasSelectedUnpointedPoints: PropTypes.bool,
    canSetLineCap: PropTypes.bool,
    cornerRadius: PropTypes.number,
    curveAngle: PropTypes.number,
    curveLengths: PropTypes.shape({
        in: PropTypes.number,
        out: PropTypes.number
    }),
    lineCap: PropTypes.string,
    onChangeCornerRadius: PropTypes.func,
    onChangeCurveAngle: PropTypes.func,
    onChangeCurveLength: PropTypes.func,
    onHighlightCurveHandles: PropTypes.func,
    onSetLineCap: PropTypes.func,
    canVectorizeText: PropTypes.bool,
    onVectorizeText: PropTypes.func,`
        ],
        // No upper limit on brush and eraser sizes
        [/\n\s*max=\{MAX_STROKE_WIDTH\}/g, ''],
        [/import \{MAX_STROKE_WIDTH\} from '\.\.\/\.\.\/reducers\/stroke-width';\n/, '']
    ]);

    // The view center fields (right of the Optimize and Rasterize buttons) and the zoom field (left of the zoom
    // buttons) under the canvas. See view-fields.jsx.
    patchFile(paintEditorComponentPath, 'paint-editor component (view fields)', [
        [
            `import ImageTraceBar from '../mode-tools/image-trace-tools.jsx';`,
            `import ImageTraceBar from '../mode-tools/image-trace-tools.jsx';
import {ViewCenterFields, ZoomField} from './view-fields.jsx';`
        ],
        [
            `                            </ButtonGroup>
                        </InputGroup>`,
            `                            </ButtonGroup>
                            {/* The zoom controls are laid out right to left, so this is left of the buttons */}
                            <ZoomField />
                        </InputGroup>`
        ]
    ]);

    // ── paint-editor.css ──
    // Row for the buttons at the bottom left (Optimize, Rasterize)
    patchFile(paintEditorCssPath, 'paint-editor.css', [
        [
            `.canvas-controls {
    display: flex;
    height: 36px;`,
            `.canvas-controls-start {
    display: flex;
    gap: calc(2 * $grid-unit);
}

.canvas-controls {
    display: flex;
    height: 36px;`
        ]
    ]);

    // ── font.js reducer, text-mode.jsx ──
    // Scratch's fonts are replaced by fonts installed on this computer (lib/fonts.js is replaced by Vetch's
    // fonts.js below); start with the first of them
    patchFile(fontReducerPath, 'font.js', [
        [
            `import Fonts from '../lib/fonts';`,
            `import {DEFAULT_FONT} from '../lib/fonts';`
        ],
        [
            'const initialState = Fonts.SANS_SERIF;',
            'const initialState = DEFAULT_FONT;'
        ]
    ]);
    patchFile(textModePath, 'text-mode.jsx (fonts)', [
        [
            `import Fonts from '../lib/fonts';`,
            `import Fonts, {DEFAULT_FONT} from '../lib/fonts';`
        ],
        [
            `            this.props.changeFont(Fonts.SANS_SERIF);`,
            `            this.props.changeFont(DEFAULT_FONT);`
        ]
    ]);

    // ── layout-constants.js ──
    // Prevent the front/back toolbar from collapsing into the 'More' menu
    patchFile(layoutConstantsPath, 'layout-constants.js', [
        [
            'fullSizeEditorMinWidth: 1274',
            'fullSizeEditorMinWidth: 0'
        ]
    ]);

    // ── font-dropdown.jsx (component + container) ──
    // List the installed fonts and the fonts imported into Vetch, each shown in its own font, instead of a fixed
    // button per Scratch font; then "Add more fonts...", which opens the font manager (FontManager.jsx)
    patchFile(fontDropdownPath, 'font-dropdown.jsx', [
        [/import Fonts from '\.\.\/\.\.\/lib\/fonts';\n/, ''],
        [
            /<InputGroup className=\{styles\.modContextMenu\}>[\s\S]*?\n {12}<\/InputGroup>/,
            `<InputGroup className={styles.modContextMenu}>
                {props.fonts.map(font => (
                    <Button
                        className={classNames(styles.modMenuItem)}
                        key={font.family}
                        onClick={props.onChoose}
                        onMouseOver={() => props.onHoverFont(font.family)}
                    >
                        <span style={{fontFamily: font.family}}>
                            {font.name}
                        </span>
                    </Button>
                ))}
                <Button
                    className={classNames(styles.modMenuItem, 'vetch-font-menu-more')}
                    onClick={props.onAddFonts}
                >
                    <span>Add more fonts...</span>
                </Button>
            </InputGroup>`
        ],
        [
            `        <span className={classNames(props.getFontStyle(props.font), styles.displayedFontName)}>`,
            `        <span
            className={styles.displayedFontName}
            style={{fontFamily: props.font}}
        >`
        ],
        [
            /    getFontStyle: PropTypes\.func\.isRequired,\n/,
            ''
        ],
        [
            /    onHoverChinese: PropTypes\.func,\n[\s\S]*?    onHoverSerif: PropTypes\.func,\n/,
            `    fonts: PropTypes.arrayOf(PropTypes.shape({
        family: PropTypes.string,
        name: PropTypes.string
    })).isRequired,
    onAddFonts: PropTypes.func.isRequired,
    onHoverFont: PropTypes.func.isRequired,\n`
        ]
    ]);
    patchFile(fontDropdownContainerPath, 'font-dropdown container', [
        [
            `import Fonts from '../lib/fonts';`,
            `import {FONTS, getFontName} from '../lib/fonts';
import {getCustomFontsState, subscribeToCustomFonts, openFontManager} from '../lib/custom-fonts';`
        ],
        [
            /import styles from '\.\.\/components\/font-dropdown\/font-dropdown\.css';\n/,
            ''
        ],
        [
            /            'getFontStyle',\n            'getFontName',\n[\s\S]*?            'handleChangeFontKorean',\n/,
            `            'handleHoverFont',\n            'handleAddFonts',\n`
        ],
        [
            /    getFontStyle \(font\) \{[\s\S]*?\n    handleChoose \(\) \{/,
            `    componentDidMount () {
        // pSVG: Follow the fonts imported into Vetch
        this.unsubscribeFromFonts = subscribeToCustomFonts(() => this.forceUpdate());
    }
    componentWillUnmount () {
        this.unsubscribeFromFonts();
    }
    handleHoverFont (font) {
        // pSVG: Preview each font while hovering it
        if (this.dropDown.isOpen()) {
            this.props.changeFont(font);
        }
    }
    handleAddFonts () {
        // pSVG: Add more fonts...: put back the font from before the menu opened, and open the font manager
        if (this.dropDown.isOpen()) {
            this.handleClickOutsideDropdown({stopPropagation () {}});
        }
        openFontManager();
    }
    handleChoose () {`
        ],
        [
            /                getFontName=\{this\.getFontName\}\n                getFontStyle=\{this\.getFontStyle\}\n/,
            `                fonts={[...FONTS, ...getCustomFontsState().fonts]}\n                getFontName={getFontName}\n                onAddFonts={this.handleAddFonts}\n`
        ],
        [
            /                onHoverChinese=\{this\.handleChangeFontChinese\}\n[\s\S]*?                onHoverSerif=\{this\.handleChangeFontSerif\}\n/,
            `                onHoverFont={this.handleHoverFont}\n`
        ]
    ]);

    // ── paper-canvas.jsx ──
    // Remove the clip mask that hides artwork outside MAX_WORKSPACE_BOUNDS
    patchFile(paperCanvasPath, 'paper-canvas.jsx', [
        [
            /\/\/ Get reference to viewbox\s*\n\s*let mask;\s*\n\s*if \(item\.clipped\) \{[\s\S]*?mask\.clipMask = true;/,
            `// pSVG: Remove any clip mask from the imported SVG entirely
        // (no clipping - allow artwork to exist anywhere on the canvas)
        if (item.clipped) {
            for (const child of item.children) {
                if (child.isClipMask()) {
                    child.clipMask = false;
                    child.remove();
                    break;
                }
            }
        }`
        ]
    ]);

    // ── update-image-hoc.jsx ──
    // Prevent re-adding the workspace clip mask after every SVG export.
    // Save the image being traced, not its Trace to Vector preview, in the file and the undo history.
    patchFile(updateImageHocPath, 'update-image-hoc.jsx', [
        [
            `import {performSnapshot} from '../helper/undo';`,
            `import {performSnapshot} from '../helper/undo';
import {suspendImageTracePreview, resumeImageTracePreview} from '../helper/image-trace-session';`
        ],
        [
            `            const guideLayers = hideGuideLayers(true /* includeRaster */);`,
            `            // pSVG: Put the image being traced back in place of its preview while saving
            const tracePreview = suspendImageTracePreview();
            const guideLayers = hideGuideLayers(true /* includeRaster */);`
        ],
        [
            `            if (!skipSnapshot) {
                performSnapshot(this.props.undoSnapshot, Formats.VECTOR);
            }`,
            `            if (!skipSnapshot) {
                performSnapshot(this.props.undoSnapshot, Formats.VECTOR);
            }
            resumeImageTracePreview(tracePreview);`
        ],
        [
            '            // Add back viewbox\n            if (workspaceMask) {\n                paper.project.activeLayer.addChild(workspaceMask);\n                workspaceMask.clipMask = true;\n            }',
            '            // pSVG: Don\'t re-add the workspace clip mask - allow unbounded canvas\n            // if (workspaceMask) {\n            //     paper.project.activeLayer.addChild(workspaceMask);\n            //     workspaceMask.clipMask = true;\n            // }'
        ]
    ]);

    // ── make-color-style-reducer.js ──
    // Accept rgb()/rgba() colors (not just hex) so the fill/outline colors in Redux can carry opacity.
    // The fill tool, color swatches and opacity slider all read their color from Redux.
    patchFile(colorStyleReducerPath, 'make-color-style-reducer.js', [
        [
            'const hexRegex = /^#([0-9a-f]{3}){1,2}$/i;',
            '// pSVG: Also accept rgb()/rgba() so colors keep their opacity\nconst hexRegex = /^(#([0-9a-f]{3}){1,2}|rgba?\\([\\d\\s.,%]+\\))$/i;'
        ]
    ]);

    // ── fill-style.js ──
    // Default fill color is red
    patchFile(fillStylePath, 'fill-style.js', [
        [
            `const DEFAULT_COLOR = '#9966FF';`,
            `const DEFAULT_COLOR = '#FF0000';`
        ]
    ]);

    // ── color-picker.jsx (container and component) ──
    // Gradients don't apply to images (see image-adjust.js), so the gradient buttons are off while one is selected
    patchFile(colorPickerContainerPath, 'color-picker container (gradients off for images)', [
        [
            `import Modes from '../lib/modes';`,
            `import Modes from '../lib/modes';
import {isBitmap} from '../lib/format';`
        ],
        [
            `                gradientType={this.props.gradientType}`,
            `                gradientType={this.props.gradientType}
                gradientsDisabled={this.props.gradientsDisabled}`
        ],
        [
            `    colorIndex: state.scratchPaint.fillMode.colorIndex,
    isEyeDropping: state.scratchPaint.color.eyeDropper.active,`,
            `    colorIndex: state.scratchPaint.fillMode.colorIndex,
    gradientsDisabled: !isBitmap(state.scratchPaint.format) && // pSVG
        state.scratchPaint.selectedItems.some(item => item instanceof paper.Raster),
    isEyeDropping: state.scratchPaint.color.eyeDropper.active,`
        ]
    ]);
    patchFile(colorPickerComponentPath, 'color-picker component (gradients off for images)', [
        ...[
            ['HORIZONTAL', 'fillHorzGradientIcon', 'Horizontal'],
            ['VERTICAL', 'fillVertGradientIcon', 'Vertical'],
            ['RADIAL', 'fillRadialIcon', 'Radial']
        ].map(([type, icon, name]) => [
            new RegExp(`(\\[styles\\.inactiveGradient\\]:\\s*this\\.props\\.gradientType !== GradientTypes\\.${type},\\s*\\[styles\\.clickable\\]: true)(\\s*\\}\\)\\}\\s*draggable=\\{false\\}\\s*src=\\{${icon}\\}\\s*onClick=)\\{this\\.props\\.onChangeGradientType${name}\\}`),
            `$1,\n                                        'vetch-gradient-disabled': this.props.gradientsDisabled$2{this.props.gradientsDisabled ? null : this.props.onChangeGradientType${name}}`
        ])
    ]);

    patchFile(colorPickerContainerPath, 'color-picker container', [
        // Expose the open picker so the HEX and opacity addons can set colors directly
        // (and keep the HSV sliders in sync) instead of faking an eyedropper pick
        [
            `    getHsv (color) {`,
            `    componentDidMount () {
        window.vetchColorPicker = this;
    }
    componentWillUnmount () {
        if (window.vetchColorPicker === this) window.vetchColorPicker = null;
    }
    setColor (color) {
        const hsv = this.getHsv(color);
        this.setState({
            hue: hsv[0],
            saturation: hsv[1],
            brightness: hsv[2]
        });
        this.props.onChangeColor(color);
    }
    getHsv (color) {`
        ],
        // Keep the current opacity when the hue/saturation/brightness sliders move
        [
            `    handleColorChange () {
        this.props.onChangeColor(hsvToHex(
            this.state.hue,
            this.state.saturation,
            this.state.brightness
        ));
    }`,
            `    handleColorChange () {
        const hex = hsvToHex(
            this.state.hue,
            this.state.saturation,
            this.state.brightness
        );
        // pSVG: Keep the current opacity when the hue/saturation/brightness sliders move
        const current = this.props.colorIndex === 0 ? this.props.color : this.props.color2;
        const alpha = current && current !== MIXED ? parseColor(current).rgba[3] : 1;
        if (alpha < 1) {
            const [r, g, b] = parseColor(hex).rgb;
            this.props.onChangeColor('rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')');
        } else {
            this.props.onChangeColor(hex);
        }
    }`
        ],
        // Use the browser's EyeDropper when available so colors can be picked from anywhere on
        // screen, not just inside the paint canvas. Falls back to Scratch's canvas eyedropper.
        [
            `    handleActivateEyeDropper () {
        this.props.onActivateEyeDropper(`,
            `    handleActivateEyeDropper () {
        // pSVG: Pick from anywhere on screen with the native EyeDropper when it's available
        if (typeof window.EyeDropper === 'function' && !this.props.isEyeDropping) {
            const useCanvasEyeDropper = () => this.props.onActivateEyeDropper(paper.tool, this.props.onChangeColor);
            try {
                new window.EyeDropper().open()
                    .then(result => this.setColor(result.sRGBHex))
                    .catch(err => {
                        // AbortError means the user cancelled (e.g. pressed Escape)
                        if (!err || err.name !== 'AbortError') useCanvasEyeDropper();
                    });
            } catch (err) {
                useCanvasEyeDropper();
            }
            return;
        }
        this.props.onActivateEyeDropper(`
        ]
    ]);

    // ── color-indicator.jsx ──
    // Swapping gradient colors without a selection converted them to hex, dropping their opacity
    patchFile(colorIndicatorPath, 'color-indicator.jsx', [
        [
            `                color1 = color1 === null || color1 === MIXED ? color1 : parseColor(color1).hex;
                color2 = color2 === null || color2 === MIXED ? color2 : parseColor(color2).hex;
`,
            `                // pSVG: Colors may carry opacity, so swap them as-is instead of converting to hex
`
        ]
    ]);

    // ── color-button.jsx ──
    // Draw the Fill/Outline swatches over a checkerboard so their opacity is visible
    patchFile(colorButtonPath, 'color-button.jsx', [
        [
            `const ColorButtonComponent = props => (`,
            `// pSVG: Layer the swatch color over a checkerboard so semi-transparent colors read as such
const CHECKERBOARD = 'repeating-conic-gradient(#d9d9d9 0% 25%, #ffffff 0% 50%) 50% / 10px 10px';
const withCheckerboard = background => {
    if (!background || background === 'white') return background;
    const colorLayer = background.includes('gradient(') ? background : 'linear-gradient(' + background + ', ' + background + ')';
    return colorLayer + ', ' + CHECKERBOARD;
};

const ColorButtonComponent = props => (`
        ],
        [
            `                background: colorToBackground(props.color, props.color2, props.gradientType)`,
            `                background: withCheckerboard(colorToBackground(props.color, props.color2, props.gradientType))`
        ]
    ]);

    // ── bounding-box-tool.js ──
    // Redraw selection bounds during drag so the outline follows items
    patchFile(bbToolPath, 'bounding-box-tool.js', [
        [
            `    onMouseDrag (event) {
        if (event.event.button > 0 || !this.mode) return; // only first mouse button
        this._modeMap[this.mode].onMouseDrag(event);

        // Set the cursor for moving a sprite once the drag has actually started (i.e. the mouse has been moved while
        // pressed), so that the mouse doesn't "flash" to the grabbing cursor every time a sprite is clicked.
        if (this.mode === BoundingBoxModes.MOVE) {
            this.setCursor(Cursors.GRABBING);
        }
    }`,
            `    onMouseDrag (event) {
        if (event.event.button > 0 || !this.mode) return; // only first mouse button
        this._modeMap[this.mode].onMouseDrag(event);

        // pSVG: Update selection bounds outline during drag so it follows the items
        if (this.mode === BoundingBoxModes.MOVE) {
            this.setSelectionBounds();
            this.removeBoundsHandles();
            this.setCursor(Cursors.GRABBING);
        }
    }`
        ]
    ]);

    // ── style-path.js ──
    // An image's fill changes its colors (see image-adjust.js); without one, the color picker shows the fill that
    // leaves it as it is (color 0, saturation 50, brightness 50)
    patchFile(stylePathPath, 'style-path.js', [
        [
            `import log from '../log/log';`,
            `import log from '../log/log';
import {IMAGE_NEUTRAL_FILL} from './image-adjust';`
        ],
        [
            `        let itemFillColorString;
        let itemFillColor2String;`,
            `        // pSVG: An image without a fill shows the fill that leaves it as it is
        let itemFillColorString = item instanceof paper.Raster && !bitmapMode ? IMAGE_NEUTRAL_FILL : undefined;
        let itemFillColor2String;`
        ]
    ]);

    // ── Onion skinning's layers (see onion-skin.js) ──
    // They're never saved or put in the undo history, like the editor's guides, and stay when the editor clears its
    // layers (undo, loading the file)
    patchFile(layerPath, 'layer.js (onion skinning)', [
        [
            `    return {
        dragCrosshairLayer: dragCrosshairLayer,`,
            `    // pSVG: Onion skinning's layers (onion-skin.js) aren't saved either
    const vetchLayers = paper.project.layers.filter(layer => layer.data.isVetchOnionLayer);
    for (const layer of vetchLayers) layer.remove();
    return {
        vetchLayers: vetchLayers,
        dragCrosshairLayer: dragCrosshairLayer,`
        ],
        [
            `    if (paper.project.activeLayer !== _getPaintingLayer()) {`,
            `    // pSVG: Onion skinning's layers go back just under and over the drawing
    const paintingLayer = _getPaintingLayer();
    for (const layer of guideLayers.vetchLayers || []) {
        if (paintingLayer && !paper.project.layers.includes(layer)) {
            paper.project.insertLayer(paintingLayer.index + (layer.data.onionSide === 'front' ? 1 : 0), layer);
        }
    }
    if (paper.project.activeLayer !== _getPaintingLayer()) {`
        ]
    ]);
    patchFile(undoPath, 'undo.js (onion skinning)', [
        [
            `            !layer.data.isOutlineLayer) {
            layer.removeChildren();`,
            `            !layer.data.isOutlineLayer &&
            !layer.data.isVetchOnionLayer) { // pSVG: onion skinning keeps its layers
            layer.removeChildren();`
        ]
    ]);
    // Stitch back together curved points that loading an SVG split in two (see stitchSplitPoints in point-tools.js)
    patchFile(paperCanvasPath, 'paper-canvas.jsx (split points)', [
        [
            `import {ensureClockwise, scaleWithStrokes} from '../helper/math';`,
            `import {ensureClockwise, scaleWithStrokes} from '../helper/math';
import {stitchSplitPoints} from '../helper/point-tools';`
        ],
        [
            `        ensureClockwise(item);
        scaleWithStrokes(item, 2, new paper.Point()); // Import at 2x`,
            `        stitchSplitPoints(item); // pSVG
        ensureClockwise(item);
        scaleWithStrokes(item, 2, new paper.Point()); // Import at 2x`
        ]
    ]);

    patchFile(paperCanvasPath, 'paper-canvas.jsx (onion skinning)', [
        [
            `                !layer.data.isOutlineLayer) {
                layer.removeChildren();`,
            `                !layer.data.isOutlineLayer &&
                !layer.data.isVetchOnionLayer) { // pSVG: onion skinning keeps its layers
                layer.removeChildren();`
        ]
    ]);

    // ── paper.js: path data ──
    // Paper writes each step of a path from the exact previous point, rounded to 5 decimals, so the rounding adds
    // up when the path is read back: a curved closed path ended a hair away from where it started, and loading it
    // split its first point in two. Measure each step from where a reader puts the previous point instead, and write
    // the curve that closes a path in absolute numbers, so it ends exactly where the path started.
    for (const paperFile of ['paper-full.js', 'paper-core.js']) {
        patchFile(path.resolve(__dirname, 'node_modules/@scratch/paper/dist', paperFile), `${paperFile} (path data)`, [
            [
                `			prevX, prevY,
			inX, inY,
			outX, outY,
			parts = [];`,
                `			prevX, prevY,
			inX, inY,
			outX, outY,
			readX, readY, startX, startY, dx, dy,
			parts = [];`
            ],
            [
                `			if (first) {
				parts.push('M' + f.pair(curX, curY));
				first = false;
			} else {
				inX = coords[2];
				inY = coords[3];
				if (inX === curX && inY === curY
						&& outX === prevX && outY === prevY) {
					if (!skipLine) {
						var dx = curX - prevX,
							dy = curY - prevY;
						parts.push(
							  dx === 0 ? 'v' + f.number(dy)
							: dy === 0 ? 'h' + f.number(dx)
							: 'l' + f.pair(dx, dy));
					}
				} else {
					parts.push('c' + f.pair(outX - prevX, outY - prevY)
							 + ' ' + f.pair( inX - prevX,  inY - prevY)
							 + ' ' + f.pair(curX - prevX, curY - prevY));
				}
			}`,
                `			if (first) {
				parts.push('M' + f.pair(curX, curY));
				startX = readX = f.number(curX);
				startY = readY = f.number(curY);
				first = false;
			} else {
				inX = coords[2];
				inY = coords[3];
				dx = f.number(curX - readX);
				dy = f.number(curY - readY);
				if (inX === curX && inY === curY
						&& outX === prevX && outY === prevY) {
					if (!skipLine) {
						if (curX === prevX) {
							parts.push('v' + dy);
							dx = 0;
						} else if (curY === prevY) {
							parts.push('h' + dx);
							dy = 0;
						} else {
							parts.push('l' + dx + ',' + dy);
						}
					}
				} else if (skipLine) {
					parts.push('C' + f.pair(outX, outY)
							 + ' ' + f.pair(inX, inY)
							 + ' ' + startX + ',' + startY);
				} else {
					parts.push('c' + f.pair(outX - readX, outY - readY)
							 + ' ' + f.pair( inX - readX,  inY - readY)
							 + ' ' + dx + ',' + dy);
				}
				readX += dx;
				readY += dy;
			}`
            ]
        ]);
    }

    // ── copy-paste-hoc.jsx ──
    // Write to the system clipboard on copy, so shapes can be pasted in other Vetch editors
    patchFile(copyPasteHocPath, 'copy-paste-hoc.jsx', [
        [
            '            this.props.setClipboardItems(clipboardItems);',
            `            this.props.setClipboardItems(clipboardItems);

            // pSVG: Also write to the system clipboard, for pasting in other editors (see clipboard-paste.js)
            writeVetchClipboard(clipboardItems);`
        ],
        // In point selection mode, copy each shape once, however many of its parts are selected (a compound path
        // was copied once for itself and once for each of its paths, so it pasted several times over)
        [
            `                for (const item of leafItems) {
                    if (item.parent && item.parent instanceof paper.CompoundPath) {
                        selectedItems.push(item.parent);
                    } else {
                        selectedItems.push(item);
                    }
                }`,
            `                for (const item of leafItems) {
                    const copiedItem = item.parent && item.parent instanceof paper.CompoundPath ? item.parent : item;
                    if (!selectedItems.includes(copiedItem)) selectedItems.push(copiedItem); // pSVG
                }`
        ],
        // Paste from the system clipboard: shapes copied in any Vetch editor, or images and SVGs from elsewhere, and
        // drop image and SVG files in (see clipboard-paste.js)
        [
            `import {incrementPasteOffset, setClipboardItems} from '../reducers/clipboard';`,
            `import {incrementPasteOffset, setClipboardItems} from '../reducers/clipboard';
import {changeMode} from '../reducers/modes';
import {
    cancelFloatingPaste, pasteFromButton, pasteFromKeyboard, registerPasteHooks, writeVetchClipboard
} from '../helper/clipboard-paste';`
        ],
        [
            `        handlePaste () {
            clearSelection(this.props.clearSelectedItems);

            if (this.props.clipboardItems.length === 0) return;

            let items = [];
            for (let i = 0; i < this.props.clipboardItems.length; i++) {
                const item = paper.Base.importJSON(this.props.clipboardItems[i]);
                if (item) {
                    items.push(item);
                }
            }
            if (!items.length) return;
            // If pasting a group or non-raster to bitmap, rasterize first
            if (isBitmap(this.props.format) && !(items.length === 1 && items[0] instanceof paper.Raster)) {
                const group = new paper.Group(items);
                items = [group.rasterize()];
                group.remove();
            }
            for (const item of items) {
                const placedItem = paper.project.getActiveLayer().addChild(item);
                placedItem.selected = true;
                placedItem.position.x += 10 * this.props.pasteOffset;
                placedItem.position.y += 10 * this.props.pasteOffset;
            }
            this.props.incrementPasteOffset();
            this.props.setSelectedItems(this.props.format);
            this.props.onUpdateImage();
        }
        render () {`,
            `        componentDidMount () {
            // pSVG: Pasting and dropping (see clipboard-paste.js)
            this.unregisterPaste = registerPasteHooks({
                getClipboardItems: () => this.props.clipboardItems,
                pasteVetchItems: items => {
                    clearSelection(this.props.clearSelectedItems);
                    this._doPaste(items);
                },
                prepareForFormat: items => {
                    // In bitmap mode, one image
                    if (isBitmap(this.props.format) && !(items.length === 1 && items[0] instanceof paper.Raster)) {
                        const group = new paper.Group({children: items, insert: false});
                        return [group.rasterize(undefined, false)];
                    }
                    return items;
                },
                selectMode: () => {
                    if (isBitmap(this.props.format)) {
                        if (this.props.mode !== Modes.BIT_SELECT) this.props.vetchChangeMode(Modes.BIT_SELECT);
                    } else if (this.props.mode !== Modes.SELECT && this.props.mode !== Modes.RESHAPE) {
                        this.props.vetchChangeMode(Modes.SELECT);
                    }
                },
                clearSelection: () => clearSelection(this.props.clearSelectedItems),
                onPlaced: () => {
                    this.props.setSelectedItems(this.props.format);
                    this.props.onUpdateImage();
                }
            });
        }
        componentDidUpdate (prevProps) {
            // pSVG: Changing to a drawing tool drops what's following the cursor after Ctrl+V
            if (this.props.mode !== prevProps.mode &&
                ![Modes.SELECT, Modes.RESHAPE, Modes.BIT_SELECT].includes(this.props.mode)) {
                cancelFloatingPaste();
            }
        }
        componentWillUnmount () {
            this.unregisterPaste();
        }
        handlePaste (options) {
            // pSVG: Ctrl+V waits for the browser's paste event, which carries the clipboard; the Paste button asks
            // for one
            if (options && options.fromKeyboard) {
                pasteFromKeyboard();
            } else {
                pasteFromButton();
            }
        }
        _doPaste (clipboardItems) {
            if (!clipboardItems || clipboardItems.length === 0) return;

            let items = [];
            for (let i = 0; i < clipboardItems.length; i++) {
                const item = paper.Base.importJSON(clipboardItems[i]);
                if (item) {
                    items.push(item);
                }
            }
            if (!items.length) return;
            // If pasting a group or non-raster to bitmap, rasterize first
            if (isBitmap(this.props.format) && !(items.length === 1 && items[0] instanceof paper.Raster)) {
                const group = new paper.Group(items);
                items = [group.rasterize()];
                group.remove();
            }
            for (const item of items) {
                const placedItem = paper.project.getActiveLayer().addChild(item);
                placedItem.selected = true;
                // pSVG: No paste offset - paste at same position for cross-tab consistency
            }
            this.props.setSelectedItems(this.props.format);
            this.props.onUpdateImage();
        }
        render () {`
        ],
        [
            `                'setClipboardItems',
                'setSelectedItems']);`,
            `                'setClipboardItems',
                'setSelectedItems',
                'vetchChangeMode']);`
        ],
        [
            `        clearSelectedItems: () => {
            dispatch(clearSelectedItems());
        },`,
            `        clearSelectedItems: () => {
            dispatch(clearSelectedItems());
        },
        vetchChangeMode: mode => {
            dispatch(changeMode(mode));
        },`
        ]
    ]);

    // ── mode-tools.jsx ──
    // Make paste button always enabled (system clipboard may have content even if Redux clipboard is empty)
    patchFile(modeToolsPath, 'mode-tools.jsx', [
        [
            `                    <LabeledIconButton
                        disabled={!(props.clipboardItems.length > 0)}
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={pasteIcon}
                        title={intl.formatMessage(messages.paste)}
                        onClick={props.onPasteFromClipboard}
                    />`,
            `                    <LabeledIconButton
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={pasteIcon}
                        title={intl.formatMessage(messages.paste)}
                        onClick={props.onPasteFromClipboard}
                    />`
        ]
    ]);

    // ── Copy Vetch icons into scratch-paint icons dirs ──
    const iconsToCopy = {
        [fixedToolsIconsDir]: ['expand-stroke.svg', 'union.svg', 'subtract.svg', 'midpoint.svg'],
        [modeToolsIconsDir]: [
            'cap-butt.svg', 'cap-round.svg', 'cap-square.svg', 'corner-radius.svg',
            'trace-remove-background.svg', 'trace-cancel.svg', 'trace-apply.svg', 'vectorize-text.svg'
        ],
        [paintEditorIconsDir]: ['optimize.svg', 'trace.svg', 'raster.svg'],
        [roundedRectIconsDir]: ['squircle.svg']
    };
    for (const [dir, icons] of Object.entries(iconsToCopy)) {
        for (const icon of icons) {
            const src = path.join(vetchIconsDir, icon);
            if (fs.existsSync(src)) {
                fs.copyFileSync(src, path.join(dir, icon));
            }
        }
    }
    console.log('[patch.js] Copied Vetch icons');

    // ── Copy Vetch's own scratch-paint files ──
    const filesToCopy = {
        'boolean-tools.js': 'helper/boolean-tools.js', // Expand, Union and Subtract
        'point-tools.js': 'helper/point-tools.js', // Midpoint and line caps
        'rasterize.js': 'helper/rasterize.js', // Rasterize
        'image-trace.js': 'helper/image-trace.js', // Trace to Vector: the tracer
        'image-trace-session.js': 'helper/image-trace-session.js', // Trace to Vector: preview, apply, cancel
        'image-trace-reducer.js': 'reducers/image-trace.js', // Trace to Vector: settings
        'image-trace-tools.jsx': 'components/mode-tools/image-trace-tools.jsx', // Trace to Vector: the top bar
        'vectorize-text.js': 'helper/vectorize-text.js', // Vectorize Text
        'custom-fonts.js': 'lib/custom-fonts.js', // Fonts imported into Vetch
        'clipboard-paste.js': 'helper/clipboard-paste.js', // Pasting and dropping images and SVGs
        'image-adjust.js': 'helper/image-adjust.js', // Images' fill and outline
        'view-fields.jsx': 'components/paint-editor/view-fields.jsx', // View center and zoom fields
        'corner-radius.js': 'helper/corner-radius.js',
        'corner-radius-reducer.js': 'reducers/corner-radius.js',
        'squircle-tool.js': 'helper/tools/squircle-tool.js',
        'squircle-mode.jsx': 'containers/squircle-mode.jsx',
        'transform-shortcuts.js': 'helper/transform-shortcuts.js', // G shortcuts: move, rotate and scale
        'fonts.js': 'lib/fonts.js' // Replaces Scratch's fonts
    };
    for (const [file, destination] of Object.entries(filesToCopy)) {
        const src = path.resolve(__dirname, 'src', file);
        if (fs.existsSync(src)) {
            fs.copyFileSync(src, path.join(basePath, destination));
            console.log(`[patch.js] Copied ${file}`);
        } else {
            console.warn(`[patch.js] WARN: ${src} not found`);
        }
    }

    // ── fixed-tools.jsx (container) ──
    // Add handlers for Expand Stroke, Union, Subtract and Midpoint
    patchFile(fixedToolsContainerPath, 'fixed-tools container', [
        // Add imports for boolean tools
        [
            `import {bringToFront, sendBackward, sendToBack, bringForward} from '../helper/order';`,
            `import {bringToFront, sendBackward, sendToBack, bringForward} from '../helper/order';
import {expandStroke, unionItems, subtractItems, canExpandStroke, canUnion, canSubtract} from '../helper/boolean-tools';
import {insertMidpoint} from '../helper/point-tools';`
        ],
        // Add handler methods to bindAll
        [
            `        bindAll(this, [
            'handleSendBackward',
            'handleSendForward',
            'handleSendToBack',
            'handleSendToFront',
            'handleSetSelectedItems',
            'handleGroup',
            'handleUngroup'
        ]);`,
            `        bindAll(this, [
            'handleSendBackward',
            'handleSendForward',
            'handleSendToBack',
            'handleSendToFront',
            'handleSetSelectedItems',
            'handleGroup',
            'handleUngroup',
            'handleExpandStroke',
            'handleUnion',
            'handleSubtract',
            'handleMidpoint'
        ]);`
        ],
        // Add handler method implementations after handleUngroup
        [
            `    handleSendBackward () {`,
            `    handleExpandStroke () {
        expandStroke(this.props.clearSelectedItems, this.handleSetSelectedItems, this.props.onUpdateImage);
    }
    handleUnion () {
        unionItems(this.props.clearSelectedItems, this.handleSetSelectedItems, this.props.onUpdateImage);
    }
    handleSubtract () {
        subtractItems(this.props.clearSelectedItems, this.handleSetSelectedItems, this.props.onUpdateImage);
    }
    handleMidpoint () {
        insertMidpoint(this.handleSetSelectedItems, this.props.onUpdateImage);
    }
    handleSendBackward () {`
        ],
        // Pass new handlers as props in render
        [
            `                onUngroup={this.handleUngroup}`,
            `                onUngroup={this.handleUngroup}
                onExpandStroke={this.handleExpandStroke}
                onUnion={this.handleUnion}
                onSubtract={this.handleSubtract}
                onMidpoint={this.handleMidpoint}`
        ]
    ]);

    // ── fixed-tools.css ──
    // Dashed separator on the start side, used to set the boolean tools apart from Front/Back
    patchFile(fixedToolsCssPath, 'fixed-tools.css', [
        [
            `.mod-unselect {`,
            `[dir="ltr"] .mod-dashed-border-start {
    border-left: 1px dashed $ui-pane-border;
    padding-left: calc(2 * $grid-unit);
}

[dir="rtl"] .mod-dashed-border-start {
    border-right: 1px dashed $ui-pane-border;
    padding-right: calc(2 * $grid-unit);
}

.mod-unselect {`
        ]
    ]);

    // ── fixed-tools.jsx (component) ──
    // Remove the costume name field, and add boolean tool buttons (and Midpoint, in point selection mode)
    patchFile(fixedToolsComponentPath, 'fixed-tools component', [
        [
            `            {/* Name field */}
            <InputGroup>
                <MediaQuery minWidth={layout.fullSizeEditorMinWidth}>
                    <Label text={intl.formatMessage(messages.costume)}>
                        <BufferedInput
                            className={styles.costumeInput}
                            type="text"
                            value={props.name}
                            onSubmit={props.onUpdateName}
                        />
                    </Label>
                </MediaQuery>
                <MediaQuery maxWidth={layout.fullSizeEditorMinWidth - 1}>
                    <BufferedInput
                        className={styles.costumeInput}
                        type="text"
                        value={props.name}
                        onSubmit={props.onUpdateName}
                    />
                </MediaQuery>
            </InputGroup>
`,
            `            {/* pSVG: Costume name field removed (SVG files don't have a costume name) */}
`
        ],
        // Add icon imports
        [
            `import ungroupIcon from './icons/ungroup.svg';`,
            `import ungroupIcon from './icons/ungroup.svg';
import expandStrokeIcon from './icons/expand-stroke.svg';
import unionIcon from './icons/union.svg';
import subtractIcon from './icons/subtract.svg';
import midpointIcon from './icons/midpoint.svg';

import {canExpandStroke, canUnion, canSubtract} from '../../helper/boolean-tools';
import {canInsertMidpoint} from '../../helper/point-tools';
import Modes from '../../lib/modes';`
        ],
        // Add message definitions
        [
            `    more: {
        defaultMessage: 'More',
        description: 'Label for dropdown to access more action buttons',
        id: 'paint.paintEditor.more'
    }`,
            `    more: {
        defaultMessage: 'More',
        description: 'Label for dropdown to access more action buttons',
        id: 'paint.paintEditor.more'
    },
    expandStroke: {
        defaultMessage: 'Expand',
        description: 'Label for the button to expand stroke into geometry',
        id: 'paint.paintEditor.expandStroke'
    },
    union: {
        defaultMessage: 'Union',
        description: 'Label for the button to merge selected shapes',
        id: 'paint.paintEditor.union'
    },
    subtract: {
        defaultMessage: 'Subtract',
        description: 'Label for the button to subtract shapes',
        id: 'paint.paintEditor.subtract'
    },
    midpoint: {
        defaultMessage: 'Midpoint',
        description: 'Label for the button to add a point halfway between two selected points',
        id: 'paint.paintEditor.midpoint'
    }`
        ],
        // Add buttons after the Back button section (after the InputGroup that contains Front/Back)
        [
            `                    {/* To be rotation point */}
                    {/* <InputGroup>
                        <LabeledIconButton
                            imgAlt="Rotation Point"
                            imgSrc={rotationPointIcon}
                            title="Rotation Point"
                            onClick={function () {}}
                        />
                    </InputGroup> */}
                </MediaQuery> : null
            }`,
            `                    {/* To be rotation point */}
                    {/* <InputGroup>
                        <LabeledIconButton
                            imgAlt="Rotation Point"
                            imgSrc={rotationPointIcon}
                            title="Rotation Point"
                            onClick={function () {}}
                        />
                    </InputGroup> */}
                    <InputGroup className={styles.modDashedBorderStart}>
                        <LabeledIconButton
                            disabled={!canExpandStroke()}
                            hideLabel={hideLabel(intl.locale)}
                            imgSrc={expandStrokeIcon}
                            title={intl.formatMessage(messages.expandStroke)}
                            onClick={props.onExpandStroke}
                        />
                        <LabeledIconButton
                            disabled={!canUnion()}
                            hideLabel={hideLabel(intl.locale)}
                            imgSrc={unionIcon}
                            title={intl.formatMessage(messages.union)}
                            onClick={props.onUnion}
                        />
                        <LabeledIconButton
                            disabled={!canSubtract()}
                            hideLabel={hideLabel(intl.locale)}
                            imgSrc={subtractIcon}
                            title={intl.formatMessage(messages.subtract)}
                            onClick={props.onSubtract}
                        />
                        {props.mode === Modes.RESHAPE && canInsertMidpoint() ?
                            <LabeledIconButton
                                hideLabel={hideLabel(intl.locale)}
                                imgSrc={midpointIcon}
                                title={intl.formatMessage(messages.midpoint)}
                                onClick={props.onMidpoint}
                            /> : null
                        }
                    </InputGroup>
                </MediaQuery> : null
            }`
        ],
        // Add propTypes for the new handlers
        [
            `    onUngroup: PropTypes.func.isRequired,`,
            `    onUngroup: PropTypes.func.isRequired,
    onExpandStroke: PropTypes.func.isRequired,
    onUnion: PropTypes.func.isRequired,
    onSubtract: PropTypes.func.isRequired,
    onMidpoint: PropTypes.func.isRequired,
    mode: PropTypes.oneOf(Object.keys(Modes)),`
        ],
        // Re-render when the mode changes so Midpoint shows up only in point selection mode
        [
            `    rtl: state.scratchPaint.layout.rtl,
    selectedItems: state.scratchPaint.selectedItems,
    undoState: state.scratchPaint.undo`,
            `    mode: state.scratchPaint.mode,
    rtl: state.scratchPaint.layout.rtl,
    selectedItems: state.scratchPaint.selectedItems,
    undoState: state.scratchPaint.undo`
        ]
    ]);

    // ── Vetch theme ──
    // Replace Scratch's purple accent with Vetch violet. Filled accents (selected tool, Convert button,
    // focus rings) use a slightly deeper violet so white icons/text on them stay readable.
    patchFile(colorsCssPath, 'colors.css', [
        [
            '$looks-secondary: #855CD6;',
            '$looks-secondary: #C000E0; /* pSVG: Vetch violet */'
        ],
        [
            '$looks-transparent: hsla(260, 60%, 60%, 0.35); /* 35% transparent version of looks-secondary */',
            '$looks-transparent: rgba(220, 0, 255, 0.35); /* pSVG: 35% transparent Vetch violet */'
        ]
    ]);
    // Recolor every scratch-paint icon that uses the Scratch purple
    const recolorSvgs = dir => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                recolorSvgs(fullPath);
            } else if (entry.name.endsWith('.svg')) {
                const content = fs.readFileSync(fullPath, 'utf8');
                const recolored = content.replace(SCRATCH_PURPLE, VETCH_VIOLET);
                if (recolored !== content) fs.writeFileSync(fullPath, recolored);
            }
        }
    };
    recolorSvgs(path.join(basePath, 'components'));
    console.log('[patch.js] Recolored icons to Vetch violet');

} catch (error) {
    console.error('[patch.js] Failed:', error);
}
