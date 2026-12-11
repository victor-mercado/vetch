/**
 * Trace to Vector settings for the Vetch SVG editor, whether an image is being traced right now, and the colors
 * the latest preview uses. The settings are remembered between traces and shared between editors (see
 * editor-state.js).
 */
const SET_IMAGE_TRACE_ACTIVE = 'scratch-paint/image-trace/SET_IMAGE_TRACE_ACTIVE';
const CHANGE_IMAGE_TRACE_OPTIONS = 'scratch-paint/image-trace/CHANGE_IMAGE_TRACE_OPTIONS';
const SET_IMAGE_TRACE_PALETTE = 'scratch-paint/image-trace/SET_IMAGE_TRACE_PALETTE';

// The range each number setting is kept in
const LIMITS = {
    colors: [2, 100],
    detail: [0, 100],
    smoothness: [0, 100],
    // Pixels across the image is traced at. More keeps finer details but takes longer.
    resolution: [128, 1024]
};

const initialState = {
    active: false,
    colors: 6,
    detail: 50,
    smoothness: 50,
    resolution: 512,
    removeBackground: false,
    // Colors of the latest preview, as hex strings
    palette: []
};

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
    case SET_IMAGE_TRACE_ACTIVE:
        if (action.active === state.active) return state;
        return {...state, active: action.active, palette: []};
    case SET_IMAGE_TRACE_PALETTE:
        return {...state, palette: action.palette};
    case CHANGE_IMAGE_TRACE_OPTIONS: {
        const next = {...state};
        for (const [key, [min, max]] of Object.entries(LIMITS)) {
            const value = action.options[key];
            if (typeof value === 'number' && !isNaN(value)) next[key] = Math.round(Math.min(max, Math.max(min, value)));
        }
        if (typeof action.options.removeBackground === 'boolean') next.removeBackground = action.options.removeBackground;
        return next;
    }
    default:
        return state;
    }
};

// Action creators ==================================
const setImageTraceActive = function (active) {
    return {
        type: SET_IMAGE_TRACE_ACTIVE,
        active: active
    };
};

const setImageTracePalette = function (palette) {
    return {
        type: SET_IMAGE_TRACE_PALETTE,
        palette: palette
    };
};

const changeImageTraceOptions = function (options) {
    return {
        type: CHANGE_IMAGE_TRACE_OPTIONS,
        options: options
    };
};

/** The settings to trace with, from the Redux state. */
const getImageTraceOptions = function (state) {
    return {
        colors: state.colors,
        detail: state.detail,
        smoothness: state.smoothness,
        resolution: state.resolution,
        removeBackground: state.removeBackground
    };
};

export {
    reducer as default,
    setImageTraceActive,
    changeImageTraceOptions,
    setImageTracePalette,
    getImageTraceOptions
};
