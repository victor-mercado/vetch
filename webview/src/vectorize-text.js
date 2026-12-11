/**
 * Vectorize Text for the Vetch SVG editor: turns text into shapes of its letters, so it looks the same on any
 * computer and its letters can be reshaped.
 *
 * The extension reads the letter outlines from the installed font files (src/text-outlines.ts), laid out the
 * way paper.js draws the text. Each text becomes a group of letter shapes in the same place, with the text's
 * fill, outline, opacity and transform; one shape on its own if the text has only one letter.
 */
import paper from '@scratch/paper';
import {getSelectedLeafItems, setItemSelection} from './selection';

// Style properties that carry over from the text to its letters
const STYLE_PROPERTIES = ['strokeJoin', 'strokeCap', 'miterLimit', 'dashOffset'];

let nextRequestId = 0;
const pending = new Map();

window.addEventListener('message', event => {
    const message = event.data;
    if (!message || message.type !== 'textOutlines' || !pending.has(message.id)) return;
    pending.get(message.id)(message);
    pending.delete(message.id);
});

/**
 * The texts Vectorize would turn into shapes: the text being typed in, if any (textEditTargetId, from the text
 * tool), otherwise the selected texts.
 */
export function getVectorizableTexts (textEditTargetId) {
    if (typeof textEditTargetId === 'number') {
        const editing = paper.project.getItem({match: item => item.id === textEditTargetId});
        return editing instanceof paper.PointText ? [editing] : [];
    }
    return getSelectedLeafItems().filter(item => item instanceof paper.PointText);
}

/**
 * Replace the texts with shapes of their letters, and select the shapes. Resolves to true if anything changed;
 * the caller then updates the selection state and saves (one undo step). Texts that changed or were removed
 * while the outlines were on their way are left alone.
 */
export async function vectorizeTexts (texts) {
    if (!window.vscode) return false;
    const requested = texts.map(text => ({text, content: text.content}));
    const reply = await new Promise(resolve => {
        const id = nextRequestId++;
        pending.set(id, resolve);
        window.vscode.postMessage({
            type: 'textOutlines',
            id,
            items: texts.map(text => ({
                lines: text.content.split(/\r\n|\n|\r/),
                fontFamily: text.fontFamily,
                fontWeight: text.fontWeight,
                fontSize: text.fontSize,
                leading: text.leading,
                justification: text.justification
            }))
        });
    });
    if (reply.error) return false;

    const results = [];
    requested.forEach(({text, content}, i) => {
        const outlines = reply.items[i];
        if (!text.parent || text.content !== content || !outlines || outlines.glyphs.length === 0) return;
        results.push(replaceWithLetters(text, outlines.glyphs));
    });
    if (results.length === 0) return false;
    paper.project.deselectAll();
    for (const result of results) setItemSelection(result, true);
    return true;
}

function replaceWithLetters (text, glyphs) {
    const letters = glyphs.map(d => {
        const letter = paper.PathItem.create(d);
        letter.fillColor = text.fillColor ? text.fillColor.clone() : null;
        letter.strokeColor = text.strokeColor ? text.strokeColor.clone() : null;
        letter.strokeWidth = text.strokeWidth;
        for (const property of STYLE_PROPERTIES) letter[property] = text[property];
        letter.dashArray = text.dashArray;
        return letter;
    });
    const group = new paper.Group({children: letters, insert: false});
    // The letters are in the text's own coordinates; move them where the text is (this also moves gradients)
    group.transform(text.matrix);
    // The text's outline width scaled with it; the letters' outlines need to be just as wide
    const scale = Math.sqrt(Math.abs(text.matrix.a * text.matrix.d - text.matrix.b * text.matrix.c));
    for (const letter of letters) letter.strokeWidth = text.strokeWidth * scale;
    group.opacity = text.opacity;
    group.blendMode = text.blendMode;

    let result = group;
    if (letters.length === 1) {
        result = letters[0];
        result.opacity = text.opacity;
        result.blendMode = text.blendMode;
    }
    result.insertAbove(text);
    text.remove();
    return result;
}
