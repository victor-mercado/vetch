/**
 * Fonts imported into Vetch: font files the user picks, copied into the extension's own storage so they stay
 * available after the originals move, and offered in every editor's font menu and to Vectorize Text.
 *
 * Each imported font gets a family name from its file: the font's family, plus its style when that isn't the
 * regular one (so "Roboto" and "Roboto Bold" are two fonts in the menu). Importing a font with the same name
 * again replaces it.
 */
import * as path from 'path';
import * as vscode from 'vscode';
import { setImportedFonts } from './text-outlines';

// The parts of fontkit used here (it has no type definitions)
interface FontInfo {
    familyName: string;
    subfamilyName: string;
    directory: { tables: Record<string, unknown> };
}
const fontkit = require('fontkit') as { create(buffer: Buffer): FontInfo | null };

export interface ImportedFont {
    id: string;
    family: string;
    // File name in the fonts folder
    file: string;
}

// Font files that can be imported
export const FONT_FILE_EXTENSIONS = ['ttf', 'otf'];
const STATE_KEY = 'vetch.importedFonts';
const REGULAR_STYLES = new Set(['regular', 'normal', 'book', 'roman', 'plain', 'standard']);

export class CustomFonts {
    constructor(private readonly context: vscode.ExtensionContext) {
        this.shareWithTextOutlines();
    }

    /** Where imported font files are kept. Webviews must be allowed to load from here. */
    get folder(): vscode.Uri {
        return vscode.Uri.joinPath(this.context.globalStorageUri, 'fonts');
    }

    list(): ImportedFont[] {
        return this.context.globalState.get<ImportedFont[]>(STATE_KEY, []);
    }

    /** The imported fonts for a webview: each with a URL the webview can load it from. */
    forWebview(webview: vscode.Webview): { id: string; family: string; url: string }[] {
        return this.list().map(font => ({
            id: font.id,
            family: font.family,
            url: webview.asWebviewUri(vscode.Uri.joinPath(this.folder, font.file)).toString()
        }));
    }

    /** Ask for font files and import them. Returns true if any font was imported. */
    async import(): Promise<boolean> {
        const picked = await vscode.window.showOpenDialog({
            canSelectMany: true,
            openLabel: 'Import',
            title: 'Import Fonts',
            filters: { 'Fonts': FONT_FILE_EXTENSIONS }
        });
        if (!picked || picked.length === 0) {
            return false;
        }
        await vscode.workspace.fs.createDirectory(this.folder);
        let fonts = this.list();
        const failed: string[] = [];
        let imported = 0;
        for (const source of picked) {
            const name = path.basename(source.fsPath);
            try {
                const data = await vscode.workspace.fs.readFile(source);
                const family = readFamily(Buffer.from(data));
                if (!family) {
                    failed.push(name);
                    continue;
                }
                const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
                const file = `${id}${path.extname(name).toLowerCase()}`;
                await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(this.folder, file), data);
                // The same font again replaces the one imported before
                const previous = fonts.find(font => font.family.toLowerCase() === family.toLowerCase());
                if (previous) {
                    await this.deleteFile(previous);
                    fonts = fonts.filter(font => font !== previous);
                }
                fonts.push({ id, family, file });
                imported++;
            } catch {
                failed.push(name);
            }
        }
        if (failed.length > 0) {
            vscode.window.showWarningMessage(
                `Vetch couldn't import ${failed.join(', ')}: only .ttf and .otf fonts with letter outlines can be imported.`);
        }
        if (imported > 0) {
            fonts.sort((a, b) => a.family.localeCompare(b.family));
            await this.save(fonts);
        }
        return imported > 0;
    }

    /** Remove an imported font. Returns true if it was there. */
    async delete(id: string): Promise<boolean> {
        const fonts = this.list();
        const font = fonts.find(each => each.id === id);
        if (!font) {
            return false;
        }
        await this.deleteFile(font);
        await this.save(fonts.filter(each => each !== font));
        return true;
    }

    private async deleteFile(font: ImportedFont) {
        try {
            await vscode.workspace.fs.delete(vscode.Uri.joinPath(this.folder, font.file));
        } catch {
            // Already gone
        }
    }

    private async save(fonts: ImportedFont[]) {
        await this.context.globalState.update(STATE_KEY, fonts);
        this.shareWithTextOutlines();
    }

    private shareWithTextOutlines() {
        setImportedFonts(this.list().map(font => ({
            family: font.family,
            file: path.join(this.folder.fsPath, font.file)
        })));
    }
}

/** The name to give a font file in Vetch, or null if it isn't a font with outlines Vetch can use. */
function readFamily(data: Buffer): string | null {
    const font = fontkit.create(data);
    if (!font || !font.familyName) {
        return null;
    }
    const tables = font.directory.tables;
    if (!('glyf' in tables || 'CFF ' in tables || 'CFF2' in tables)) {
        return null;
    }
    const style = (font.subfamilyName || '').trim();
    return !style || REGULAR_STYLES.has(style.toLowerCase()) ? font.familyName : `${font.familyName} ${style}`;
}
