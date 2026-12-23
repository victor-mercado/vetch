/**
 * Fonts imported into the Vetch SVG editor. The extension keeps the font files (src/custom-fonts.ts) and sends
 * the list whenever it changes; this loads each font into the page so text can use it, and lets the font menu
 * (font-dropdown.jsx) and the font manager (FontManager.jsx) follow the list.
 *
 * Text in an imported font uses the font's name as its font family, with sans-serif as the fallback.
 */
import paper from '@scratch/paper';

let state = {fonts: [], managerOpen: false};
const listeners = new Set();
const loadedFaces = new Map(); // id to FontFace

/** { fonts: [{ id, name, family }], managerOpen } — a new object whenever anything changes. */
export function getCustomFontsState () {
    return state;
}

export function subscribeToCustomFonts (listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function setState (changes) {
    state = {...state, ...changes};
    for (const listener of listeners) listener();
}

/** The font family to give text in an imported font. */
export function familyForFont (name) {
    return `'${name.replace(/\\/g, '\\\\').replace(/'/g, '\\\'')}', sans-serif`;
}

/** The imported fonts from the extension: [{ id, family, url }], where family is the font's name. */
export function setImportedFonts (list) {
    const ids = new Set(list.map(font => font.id));
    const changedNames = [];
    for (const [id, face] of loadedFaces) {
        if (ids.has(id)) continue;
        document.fonts.delete(face);
        loadedFaces.delete(id);
        changedNames.push(face.family);
    }
    for (const font of list) {
        if (loadedFaces.has(font.id)) continue;
        const face = new FontFace(font.family, `url("${font.url}")`);
        loadedFaces.set(font.id, face);
        face.load().then(
            () => {
                if (loadedFaces.get(font.id) !== face) return;
                document.fonts.add(face);
                redrawTexts([font.family]);
                // Font names in the menus are drawn in their own fonts
                setState({fonts: state.fonts.slice()});
            },
            error => console.warn(`Vetch: couldn't load the font ${font.family}`, error)
        );
    }
    setState({fonts: list.map(font => ({id: font.id, name: font.family, family: familyForFont(font.family)}))});
    if (changedNames.length > 0) redrawTexts(changedNames);
}

/** Text measured before its font loaded (or after it was removed) is redrawn and measured again. */
function redrawTexts (names) {
    if (!paper.project) return;
    const lowerNames = names.map(name => name.toLowerCase());
    const texts = paper.project.getItems({class: paper.PointText});
    for (const text of texts) {
        const family = (text.fontFamily || '').toLowerCase();
        if (!lowerNames.some(name => family.includes(name))) continue;
        // Setting the same content does nothing, so change it and back
        const content = text.content;
        text.content = `${content} `;
        text.content = content;
    }
    paper.view.update();
}

export function importFonts () {
    if (window.vscode) window.vscode.postMessage({type: 'importFonts'});
}

export function deleteFont (id) {
    if (window.vscode) window.vscode.postMessage({type: 'deleteFont', id});
}

export function openFontManager () {
    setState({managerOpen: true});
}

export function closeFontManager () {
    setState({managerOpen: false});
}
