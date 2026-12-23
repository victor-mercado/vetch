/**
 * Vectorize Text for Vetch: the outlines of text, read from the font files installed on this computer.
 *
 * The editor draws text with the browser, which picks the first font in the text's font list that is installed,
 * and borrows other fonts for characters that font doesn't have. This does the same with the font files:
 *   1. Index the installed fonts by family name, reading only the names stored in each file (fast).
 *   2. For each character, use the first font in the text's list that has it; then the generic family's usual
 *      fonts (like Helvetica for sans-serif on macOS); then a few fonts that cover many scripts.
 *   3. Lay each line out with fontkit (kerning and ligatures, like the browser), the way paper.js places lines:
 *      each line's baseline is one leading below the last, aligned left, centered or right at x = 0.
 *
 * Characters no font has outlines for (like color emoji, which are pictures) are left out and reported. Fonts
 * whose outlines fontkit can't read (like PingFang on recent macOS, in Apple's newer hvgl format) are skipped, so
 * those characters come from the next font that has them.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// The parts of fontkit Vetch uses (it has no type definitions)
interface PathCommand { command: string; args: number[] }
interface Glyph { path: { commands: PathCommand[] } }
interface GlyphPosition { xAdvance: number; xOffset: number; yOffset: number }
interface Font {
    unitsPerEm: number;
    directory: {tables: Record<string, unknown>};
    layout(text: string): { glyphs: Glyph[]; positions: GlyphPosition[] };
    hasGlyphForCodePoint(codePoint: number): boolean;
}
const fontkit = require('fontkit') as { openSync(file: string, postscriptName?: string): Font | null };

/** Text to vectorize: the properties of a paper.PointText that decide how it looks. */
export interface TextRequest {
    lines: string[];
    fontFamily: string;
    fontWeight: string | number;
    fontSize: number;
    leading: number;
    justification: string;
}

export interface TextOutlines {
    // SVG path data for each drawn character, in the text's own coordinates (the first baseline at y = 0)
    glyphs: string[];
    // Characters left out because no installed font has outlines for them
    missing: string[];
}

/** One font in a font file (a collection file has several). */
interface Face {
    file: string;
    postscriptName: string;
    inCollection: boolean;
    weight: number;
    italic: boolean;
}

const FONT_EXTENSIONS = new Set(['.ttf', '.otf', '.ttc', '.otc']);

function fontFolders(): string[] {
    const home = os.homedir();
    switch (process.platform) {
        case 'darwin':
            return [
                '/System/Library/Fonts', '/Library/Fonts', path.join(home, 'Library/Fonts'),
                // Fonts macOS downloads or keeps outside the font folders (some Chinese, Japanese and Korean fonts)
                '/System/Library/AssetsV2',
                '/System/Library/PrivateFrameworks/FontServices.framework/Versions/A/Resources/Reserved'
            ];
        case 'win32': {
            const windows = process.env.WINDIR || 'C:\\Windows';
            const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
            return [path.join(windows, 'Fonts'), path.join(local, 'Microsoft', 'Windows', 'Fonts')];
        }
        default:
            return [
                '/usr/share/fonts', '/usr/local/share/fonts', path.join(home, '.fonts'),
                path.join(home, '.local/share/fonts')
            ];
    }
}

// The fonts browsers usually use for each generic family, by platform
const GENERIC_FONTS: Record<string, Record<string, string[]>> = {
    darwin: {
        'sans-serif': ['Helvetica', 'Arial'],
        serif: ['Times', 'Times New Roman'],
        monospace: ['Courier', 'Courier New', 'Menlo'],
        cursive: ['Apple Chancery', 'Brush Script MT'],
        fantasy: ['Papyrus', 'Impact'],
        'system-ui': ['Helvetica Neue', 'Helvetica']
    },
    win32: {
        'sans-serif': ['Arial'],
        serif: ['Times New Roman'],
        monospace: ['Consolas', 'Courier New'],
        cursive: ['Comic Sans MS'],
        fantasy: ['Impact'],
        'system-ui': ['Segoe UI']
    },
    linux: {
        'sans-serif': ['DejaVu Sans', 'Liberation Sans', 'Noto Sans', 'Arial'],
        serif: ['DejaVu Serif', 'Liberation Serif', 'Noto Serif', 'Times New Roman'],
        monospace: ['DejaVu Sans Mono', 'Liberation Mono', 'Noto Sans Mono', 'Courier New'],
        cursive: ['Comic Sans MS'],
        fantasy: ['Impact'],
        'system-ui': ['Ubuntu', 'Cantarell', 'DejaVu Sans', 'Noto Sans']
    }
};

// Fonts that cover many scripts, for characters the text's own fonts don't have
const FALLBACK_FONTS: Record<string, string[]> = {
    darwin: [
        'Helvetica', 'Arial Unicode MS', 'PingFang SC', 'Hiragino Sans', 'Apple SD Gothic Neo', 'Apple Symbols'
    ],
    win32: ['Arial', 'Segoe UI', 'Microsoft YaHei', 'Yu Gothic', 'Malgun Gothic', 'Segoe UI Symbol'],
    linux: ['DejaVu Sans', 'Noto Sans', 'Noto Sans CJK SC', 'Noto Sans CJK JP', 'Noto Sans CJK KR', 'FreeSans']
};

// --- Font index ----------------------------------------------------------------------------------------

let fontIndex: Promise<Map<string, Face[]>> | null = null;

/** Installed fonts by lowercase family name. Built once, the first time text is vectorized. */
function getFontIndex(): Promise<Map<string, Face[]>> {
    fontIndex = fontIndex || buildFontIndex();
    return fontIndex;
}

async function buildFontIndex(): Promise<Map<string, Face[]>> {
    const index = new Map<string, Face[]>();
    const files: string[] = [];
    for (const folder of fontFolders()) {await findFontFiles(folder, files, 0);}
    await Promise.all(files.map(async file => {
        try {
            for (const {face, families} of await readFaces(file)) {
                for (const family of families) {
                    const key = family.toLowerCase();
                    const faces = index.get(key) || [];
                    if (!faces.some(f => f.postscriptName === face.postscriptName)) {faces.push(face);}
                    index.set(key, faces);
                }
            }
        } catch {
            // Not a font file this can read; skip it
        }
    }));
    return index;
}

async function findFontFiles(folder: string, files: string[], depth: number) {
    if (depth > 8) {return;}
    let entries: fs.Dirent[];
    try {
        entries = await fs.promises.readdir(folder, {withFileTypes: true});
    } catch {
        return;
    }
    for (const entry of entries) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) {await findFontFiles(full, files, depth + 1);}
        else if (FONT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {files.push(full);}
    }
}

/** The fonts in a file, with their family names, read from the file's name and OS/2 tables only. */
async function readFaces(file: string): Promise<{face: Face; families: string[]}[]> {
    const handle = await fs.promises.open(file, 'r');
    try {
        const read = async (offset: number, length: number) => {
            const buffer = Buffer.alloc(length);
            await handle.read(buffer, 0, length, offset);
            return buffer;
        };
        const header = await read(0, 12);
        let offsets = [0];
        const inCollection = header.toString('latin1', 0, 4) === 'ttcf';
        if (inCollection) {
            const count = header.readUInt32BE(8);
            const list = await read(12, count * 4);
            offsets = Array.from({length: count}, (_, i) => list.readUInt32BE(i * 4));
        }
        const faces = [];
        for (const offset of offsets) {
            const face = await readFace(read, offset, file, inCollection);
            if (face) {faces.push(face);}
        }
        return faces;
    } finally {
        await handle.close();
    }
}

async function readFace(
    read: (offset: number, length: number) => Promise<Buffer>, offset: number, file: string, inCollection: boolean
): Promise<{face: Face; families: string[]} | null> {
    const numTables = (await read(offset, 12)).readUInt16BE(4);
    const directory = await read(offset + 12, numTables * 16);
    const tables = new Map<string, {offset: number; length: number}>();
    for (let i = 0; i < numTables; i++) {
        tables.set(directory.toString('latin1', i * 16, i * 16 + 4), {
            offset: directory.readUInt32BE(i * 16 + 8),
            length: directory.readUInt32BE(i * 16 + 12)
        });
    }
    const nameTable = tables.get('name');
    if (!nameTable) {return null;}
    const name = await read(nameTable.offset, nameTable.length);
    const count = name.readUInt16BE(2);
    const stringsStart = name.readUInt16BE(4);
    // Every family name (any language) and the English PostScript name
    const families = new Set<string>();
    let postscriptName = '';
    for (let i = 0; i < count; i++) {
        const record = 6 + i * 12;
        const platform = name.readUInt16BE(record);
        const nameId = name.readUInt16BE(record + 6);
        if (nameId !== 1 && nameId !== 16 && nameId !== 6) {continue;}
        const start = stringsStart + name.readUInt16BE(record + 10);
        const bytes = name.subarray(start, start + name.readUInt16BE(record + 8));
        let text: string;
        if (platform === 0 || platform === 3) {
            if (bytes.length % 2 !== 0) {continue;}
            text = Buffer.from(bytes).swap16().toString('utf16le');
        }
        else if (platform === 1) {text = bytes.toString('latin1');}
        else {continue;}
        if (nameId === 6) {postscriptName = postscriptName || text;}
        else if (text) {families.add(text);}
    }
    if (!postscriptName || families.size === 0) {return null;}
    let weight = 400;
    let italic = false;
    const os2 = tables.get('OS/2');
    if (os2 && os2.length >= 64) {
        const table = await read(os2.offset, 64);
        weight = table.readUInt16BE(4);
        italic = (table.readUInt16BE(62) & 1) !== 0;
    }
    return {face: {file, postscriptName, inCollection, weight, italic}, families: [...families]};
}

// --- Picking fonts -------------------------------------------------------------------------------------

const openFonts = new Map<string, Font | null>();

// Fonts imported into Vetch (custom-fonts.ts), by lowercase family name. They come first, like in the editor.
let importedFonts = new Map<string, string>();

export function setImportedFonts(fonts: { family: string; file: string }[]) {
    importedFonts = new Map(fonts.map(font => [font.family.toLowerCase(), font.file]));
}

function openFace(face: Face): Font | null {
    const key = `${face.file}#${face.postscriptName}`;
    if (!openFonts.has(key)) {
        let font: Font | null = null;
        try {
            // (fontkit reads a second argument as a font in a collection, or else as a variation of the font)
            font = face.inCollection ? fontkit.openSync(face.file, face.postscriptName) : fontkit.openSync(face.file);
            // Only fonts with outlines fontkit can read: TrueType or CFF (not bitmaps or Apple's hvgl)
            const tables = font ? font.directory.tables : {};
            if (!('glyf' in tables || 'CFF ' in tables || 'CFF2' in tables)) {font = null;}
        } catch {
            font = null;
        }
        openFonts.set(key, font);
    }
    return openFonts.get(key) ?? null;
}

/** The face of a family closest to the weight, preferring upright faces, like CSS font matching. */
function pickFace(faces: Face[], weight: number): Face {
    const score = (face: Face) => (face.italic ? 10000 : 0) + Math.abs(face.weight - weight);
    return [...faces].sort((a, b) => score(a) - score(b))[0];
}

function familyNames(fontFamily: string): string[] {
    return fontFamily.split(',').map(name => name.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}

/** The fonts to try for a text, in order. */
async function candidateFonts(fontFamily: string, fontWeight: string | number): Promise<Font[]> {
    const index = await getFontIndex();
    const platform = GENERIC_FONTS[process.platform] ? process.platform : 'linux';
    const weight = fontWeight === 'bold' ? 700 : Number(fontWeight) || 400;
    const names: string[] = [];
    for (const name of familyNames(fontFamily)) {
        names.push(...(GENERIC_FONTS[platform][name.toLowerCase()] || [name]));
    }
    names.push(...GENERIC_FONTS[platform]['sans-serif'], ...FALLBACK_FONTS[platform]);
    const fonts: Font[] = [];
    for (const name of names) {
        const importedFile = importedFonts.get(name.toLowerCase());
        const faces = index.get(name.toLowerCase());
        let font: Font | null = null;
        if (importedFile) {
            font = openFace({ file: importedFile, postscriptName: '', inCollection: false, weight: 400, italic: false });
        } else if (faces) {
            font = openFace(pickFace(faces, weight));
        }
        if (font && !fonts.includes(font)) {fonts.push(font);}
    }
    return fonts;
}

// --- Outlines ------------------------------------------------------------------------------------------

export async function getTextOutlines(requests: TextRequest[]): Promise<TextOutlines[]> {
    const results: TextOutlines[] = [];
    for (const request of requests) {
        results.push(outlineText(request, await candidateFonts(request.fontFamily, request.fontWeight)));
    }
    return results;
}

function outlineText(request: TextRequest, fonts: Font[]): TextOutlines {
    const glyphs: string[] = [];
    const missing = new Set<string>();
    request.lines.forEach((line, lineIndex) => {
        // Split the line into runs of characters drawn in the same font
        const runs: {font: Font; text: string}[] = [];
        for (const character of line) {
            const codePoint = character.codePointAt(0) as number;
            const font = /\s/.test(character) ? (runs.length ? runs[runs.length - 1].font : fonts[0]) :
                fonts.find(f => f.hasGlyphForCodePoint(codePoint));
            if (!font) {
                missing.add(character);
                continue;
            }
            const last = runs[runs.length - 1];
            if (last && last.font === font) {last.text += character;}
            else {runs.push({font, text: character});}
        }
        // Lay the runs out from x = 0, then shift the line for its alignment
        const lineGlyphs: {commands: PathCommand[]; scale: number; x: number; y: number}[] = [];
        let penX = 0;
        for (const {font, text} of runs) {
            const scale = request.fontSize / font.unitsPerEm;
            let laidOut;
            try {
                laidOut = font.layout(text);
            } catch {
                for (const character of text) {missing.add(character);}
                continue;
            }
            const {glyphs: runGlyphs, positions} = laidOut;
            runGlyphs.forEach((glyph, i) => {
                const position = positions[i];
                if (glyph && glyph.path.commands.length > 0) {
                    lineGlyphs.push({
                        commands: glyph.path.commands,
                        scale,
                        x: penX + position.xOffset * scale,
                        y: lineIndex * request.leading - position.yOffset * scale
                    });
                }
                penX += position.xAdvance * scale;
            });
        }
        const shift = request.justification === 'center' ? -penX / 2 : request.justification === 'right' ? -penX : 0;
        for (const glyph of lineGlyphs) {glyphs.push(pathData(glyph.commands, glyph.scale, glyph.x + shift, glyph.y));}
    });
    return {glyphs, missing: [...missing]};
}

/** SVG path data for a glyph: font units (y up) to text coordinates (y down). */
function pathData(commands: PathCommand[], scale: number, x: number, y: number): string {
    const point = (px: number, py: number) => `${round(x + px * scale)} ${round(y - py * scale)}`;
    let d = '';
    for (const {command, args} of commands) {
        switch (command) {
            case 'moveTo':
                d += `M${point(args[0], args[1])}`;
                break;
            case 'lineTo':
                d += `L${point(args[0], args[1])}`;
                break;
            case 'quadraticCurveTo':
                d += `Q${point(args[0], args[1])} ${point(args[2], args[3])}`;
                break;
            case 'bezierCurveTo':
                d += `C${point(args[0], args[1])} ${point(args[2], args[3])} ${point(args[4], args[5])}`;
                break;
            case 'closePath':
                d += 'Z';
                break;
        }
    }
    return d;
}

function round(value: number): number {
    return Math.round(value * 1000) / 1000;
}
