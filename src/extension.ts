import * as vscode from 'vscode';
import type { Config } from 'svgo' with { 'resolution-mode': 'import' };
import { getTextOutlines } from './text-outlines';
import { CustomFonts } from './custom-fonts';
import { OnionSkins, OnionSettings, PICTURE_FILTERS, FRAME_TYPES, MAX_FRAME_SIZE, extensionOfName, isPicture } from './onion';

// SVGO is an ES module that also ships a CommonJS build, which require() loads
const { optimize } = require('svgo') as typeof import('svgo', { with: { 'resolution-mode': 'import' } });

// Settings shared by every Vetch editor and their defaults. `camera` is where the last active editor's
// view was; `editorState` is its tool, colors and sizes; `snapSettings` is what snapping snaps to and from
// (set in the snap settings popup; the editor fills in its defaults). `cameraLinked` is whether the last editor
// used had its camera button on; each editor keeps its own choice, and new ones start with this. `onionSkin` is onion
// skinning (on/off, which frames and how they look; the editor fills in its defaults), `referenceImage` the picture
// shown under every editor ({ name, file in the reference folder, opacity, x, y, scale, visible }), and
// `optionsTab` the tab the options popup opens on.
const SHARED_SETTINGS: Record<string, unknown> = {
    snapOn: true,
    snapSettings: null,
    isDarkMode: false,
    camera: null,
    cameraLinked: true,
    editorState: null,
    onionSkin: null,
    referenceImage: null,
    optionsTab: 'snapping'
};
// Settings that are passed on to the other open editors as soon as they change
const LIVE_SETTINGS = new Set([
    'snapOn', 'snapSettings', 'isDarkMode', 'editorState', 'onionSkin', 'referenceImage', 'optionsTab'
]);

// Vetch keeps the image's origin (its rotation center in Scratch) in a comment after </svg>
const ROTATION_CENTER = /<!--rotationCenter:-?[\d.]+:-?[\d.]+-->/;

// "Optimize" (which also saves): SVGO's default optimizations, which don't change how the image looks, plus
// removing the extra data the editor writes on every export
const SVGO_CONFIG: Config = {
    multipass: true,
    plugins: [
        // Also remove the editor's data-paper-data attributes
        { name: 'preset-default', params: { overrides: { removeUnknownsAndDefaults: { keepDataAttrs: false } } } },
        {
            // mix-blend-mode: normal is the default, but the editor writes it on its layer group
            name: 'removeNormalBlendMode',
            fn: () => ({
                element: {
                    enter: node => {
                        if (!node.attributes.style) {
                            return;
                        }
                        const declarations = node.attributes.style.split(';').map(declaration => declaration.trim())
                            .filter(declaration => declaration && !/^mix-blend-mode\s*:\s*normal$/i.test(declaration));
                        if (declarations.length > 0) {
                            node.attributes.style = declarations.join(';');
                        } else {
                            delete node.attributes.style;
                        }
                    }
                }
            })
        }
    ]
};

function optimizeSvg(svg: string): string {
    const rotationCenter = svg.match(ROTATION_CENTER)?.[0] ?? '';
    return optimize(svg.replace(ROTATION_CENTER, '').trim(), SVGO_CONFIG).data + rotationCenter;
}

// Image and SVG files dropped into an editor from VS Code's Explorer, which the editor can't read itself
const DROPPABLE_TYPES: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    avif: 'image/avif',
    svg: 'image/svg+xml'
};
const MAX_DROPPED_FILES = 20;
const MAX_DROPPED_FILE_SIZE = 50 * 1024 * 1024;

async function readDroppedFiles(uris: unknown): Promise<{ name: string; mime: string; data: string }[]> {
    const files = [];
    for (const value of Array.isArray(uris) ? uris.slice(0, MAX_DROPPED_FILES) : []) {
        try {
            const uri = vscode.Uri.parse(String(value), true);
            const name = uri.path.split('/').pop() || '';
            const mime = DROPPABLE_TYPES[(/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase()];
            if (!mime) {
                continue;
            }
            if ((await vscode.workspace.fs.stat(uri)).size > MAX_DROPPED_FILE_SIZE) {
                vscode.window.showWarningMessage(`Vetch didn't add ${name}: it's larger than 50 MB.`);
                continue;
            }
            const data = await vscode.workspace.fs.readFile(uri);
            files.push({ name, mime, data: Buffer.from(data).toString('base64') });
        } catch (err) {
            vscode.window.showErrorMessage(`Vetch couldn't read a dropped file: ${err instanceof Error ? err.message : err}`);
        }
    }
    return files;
}

function formatSize(text: string): string {
    return `${(Buffer.byteLength(text, 'utf8') / 1024).toFixed(1)} KB`;
}

export function activate(context: vscode.ExtensionContext) {
    // Register our custom editor provider
    context.subscriptions.push(ScratchEditorProvider.register(context));
}

class ScratchEditorProvider implements vscode.CustomTextEditorProvider {

    public static register(context: vscode.ExtensionContext): vscode.Disposable {
        const provider = new ScratchEditorProvider(context);
        context.subscriptions.push(provider.onion);
        return vscode.window.registerCustomEditorProvider(ScratchEditorProvider.viewType, provider);
    }

    // Must match the custom editor's viewType in package.json
    private static readonly viewType = 'vetchSvgEditor';

    // Webviews of all open Vetch editors
    private readonly webviews = new Set<vscode.Webview>();

    // Current shared settings. Kept in memory and saved to global state as a single object: saving
    // separate keys in quick succession (the camera is saved several times a second while panning)
    // could lose some of the updates.
    private readonly settings: Record<string, unknown>;

    // Fonts imported into Vetch, shared by every editor
    private readonly customFonts: CustomFonts;

    // Each editor's onion skin frames, and the reference image
    readonly onion: OnionSkins;

    constructor(private readonly context: vscode.ExtensionContext) {
        this.customFonts = new CustomFonts(context);
        const state = context.globalState;
        // Settings saved by Vetch 1.0 under separate keys
        const legacyCamera = [state.get('vetch.cameraZoom'), state.get('vetch.cameraX'), state.get('vetch.cameraY')];
        const legacy: Record<string, unknown> = {
            snapOn: state.get('vetch.snapOn', SHARED_SETTINGS.snapOn),
            isDarkMode: state.get('vetch.isDarkMode', SHARED_SETTINGS.isDarkMode),
            camera: legacyCamera.every(value => typeof value === 'number') ?
                { zoom: legacyCamera[0], x: legacyCamera[1], y: legacyCamera[2] } : null
        };
        this.settings = { ...SHARED_SETTINGS, ...legacy, ...state.get<Record<string, unknown>>('vetch.settings', {}) };
        this.onion = new OnionSkins(context, () => ({ ...(this.settings.onionSkin as OnionSettings | null) }));
    }

    // Change a shared setting from here (not from an editor): every editor is told
    private setSharedSetting(name: string, value: unknown) {
        this.saveSetting(name, value);
        for (const webview of this.webviews) {
            webview.postMessage({ type: 'settings', settings: { [name]: value } });
        }
        if (name === 'onionSkin') {
            this.onion.settingsChanged();
        }
    }

    // Add files to the onion skin frames list
    private addOnionFrames(uris: vscode.Uri[]) {
        const settings = { ...(this.settings.onionSkin as OnionSettings | null) };
        const list = [...(settings.list || [])];
        for (const uri of uris) {
            if (isPicture(uri) && !list.includes(uri.toString())) {
                list.push(uri.toString());
            }
        }
        this.setSharedSetting('onionSkin', { ...settings, list });
    }

    // Keep a copy of a picture or SVG as the reference image (replacing the last one), placed back at the origin
    private async setReferenceImage(name: string, data: Uint8Array) {
        if (!FRAME_TYPES[extensionOfName(name)]) {
            vscode.window.showWarningMessage(`Vetch can't use ${name} as a reference image: choose a picture or an SVG.`);
            return;
        }
        if (data.byteLength > MAX_FRAME_SIZE) {
            vscode.window.showWarningMessage(`Vetch can't use ${name} as a reference image: it's larger than 20 MB.`);
            return;
        }
        const folder = this.onion.referenceFolder;
        await vscode.workspace.fs.createDirectory(folder);
        for (const [file] of await vscode.workspace.fs.readDirectory(folder)) {
            await vscode.workspace.fs.delete(vscode.Uri.joinPath(folder, file));
        }
        const file = `reference-${Date.now()}.${extensionOfName(name)}`;
        await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(folder, file), data);
        const previous = (this.settings.referenceImage || {}) as Record<string, unknown>;
        this.setSharedSetting('referenceImage', {
            opacity: previous.opacity ?? 50,
            visible: previous.visible ?? true,
            x: 0,
            y: 0,
            scale: 100,
            name,
            file
        });
    }

    private async removeReferenceImage() {
        try {
            await vscode.workspace.fs.delete(this.onion.referenceFolder, { recursive: true });
        } catch {
            // Already gone
        }
        this.setSharedSetting('referenceImage', null);
    }

    private getSettings(): Record<string, unknown> {
        return { ...this.settings };
    }

    // Tell every open editor which fonts are imported
    private sendFontsToAll() {
        for (const webview of this.webviews) {
            webview.postMessage({ type: 'fonts', fonts: this.customFonts.forWebview(webview) });
        }
    }

    private saveSetting(name: string, value: unknown) {
        this.settings[name] = value;
        this.context.globalState.update('vetch.settings', this.settings);
    }

    public async resolveCustomTextEditor(
        document: vscode.TextDocument,
        webviewPanel: vscode.WebviewPanel,
        _token: vscode.CancellationToken
    ): Promise<void> {
        // Setup initial content for the webview
        webviewPanel.webview.options = {
            enableScripts: true,
            localResourceRoots: [
                vscode.Uri.joinPath(this.context.extensionUri, 'webview', 'dist'),
                this.customFonts.folder,
                this.onion.referenceFolder
            ]
        };

        webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview);

        // Send the SVG data to the React app
        const updateWebview = () => {
            webviewPanel.webview.postMessage({
                type: 'update',
                text: document.getText(),
            });
        };

        let isUpdatingFromWebview = false;

        // Change the document one request at a time, so an optimization never works on text that an
        // edit is still replacing
        let documentQueue: Promise<unknown> = Promise.resolve();
        const queueDocumentChange = (change: () => Promise<unknown>) => {
            documentQueue = documentQueue.then(change, change);
            return documentQueue;
        };

        // Listen for changes to the file (like undo/redo)
        const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument(e => {
            // Saving fires a change with no content changes (only the dirty state changed); nothing to reload
            if (e.document.uri.toString() === document.uri.toString() && e.contentChanges.length > 0) {
                if (isUpdatingFromWebview) return;
                updateWebview();
            }
        });

        this.webviews.add(webviewPanel.webview);
        const onionRegistration = this.onion.add(document, webviewPanel.webview);

        webviewPanel.onDidDispose(() => {
            changeDocumentSubscription.dispose();
            onionRegistration.dispose();
            this.webviews.delete(webviewPanel.webview);
        });

        // Listen for messages coming FROM the React app
        webviewPanel.webview.onDidReceiveMessage(async e => {
            switch (e.type) {
                case 'ready':
                    // VS Code reloads a webview whenever its tab is shown again, so always send the
                    // latest shared settings rather than relying on the ones embedded in the page
                    webviewPanel.webview.postMessage({ type: 'settings', settings: this.getSettings() });
                    // The fonts before the image, so text in them can show right away
                    webviewPanel.webview.postMessage({ type: 'fonts', fonts: this.customFonts.forWebview(webviewPanel.webview) });
                    updateWebview();
                    // Where the reference image is kept, and this editor's onion skin frames
                    webviewPanel.webview.postMessage({
                        type: 'onionReferenceBase',
                        url: webviewPanel.webview.asWebviewUri(this.onion.referenceFolder).toString()
                    });
                    this.onion.resend(webviewPanel.webview);
                    return;
                case 'importFonts':
                    if (await this.customFonts.import()) {
                        this.sendFontsToAll();
                    }
                    return;
                case 'deleteFont':
                    if (await this.customFonts.delete(e.id)) {
                        this.sendFontsToAll();
                    }
                    return;
                case 'saveSetting':
                    if (!Object.prototype.hasOwnProperty.call(SHARED_SETTINGS, e.setting)) {
                        return;
                    }
                    this.saveSetting(e.setting, e.value);
                    if (LIVE_SETTINGS.has(e.setting)) {
                        for (const webview of this.webviews) {
                            if (webview !== webviewPanel.webview) {
                                webview.postMessage({ type: 'settings', settings: { [e.setting]: e.value } });
                            }
                        }
                    }
                    if (e.setting === 'onionSkin') {
                        this.onion.settingsChanged();
                    }
                    return;
                case 'chooseOnionFrames': {
                    const uris = await vscode.window.showOpenDialog({
                        canSelectMany: true,
                        filters: PICTURE_FILTERS,
                        openLabel: 'Add Frames'
                    });
                    if (uris) {
                        this.addOnionFrames(uris);
                    }
                    return;
                }
                case 'addOnionFrames':
                    this.addOnionFrames((Array.isArray(e.uris) ? e.uris : []).flatMap((value: unknown) => {
                        try {
                            return [vscode.Uri.parse(String(value), true)];
                        } catch {
                            return [];
                        }
                    }));
                    return;
                case 'chooseReferenceImage': {
                    const uris = await vscode.window.showOpenDialog({ filters: PICTURE_FILTERS, openLabel: 'Use as Reference' });
                    if (uris?.[0]) {
                        await this.setReferenceImage(uris[0].path.split('/').pop() || 'image', await vscode.workspace.fs.readFile(uris[0]));
                    }
                    return;
                }
                case 'setReferenceImage':
                    try {
                        if (typeof e.uri === 'string') {
                            const uri = vscode.Uri.parse(e.uri, true);
                            await this.setReferenceImage(uri.path.split('/').pop() || 'image', await vscode.workspace.fs.readFile(uri));
                        } else if (typeof e.data === 'string') {
                            await this.setReferenceImage(String(e.name || 'image'), Buffer.from(e.data, 'base64'));
                        }
                    } catch (err) {
                        vscode.window.showErrorMessage(`Vetch couldn't use that reference image: ${err instanceof Error ? err.message : err}`);
                    }
                    return;
                case 'removeReferenceImage':
                    await this.removeReferenceImage();
                    return;
                case 'edit':
                    await queueDocumentChange(async () => {
                        isUpdatingFromWebview = true;
                        try {
                            await this.updateTextDocument(document, e.newSvgData);
                        } finally {
                            isUpdatingFromWebview = false;
                        }
                    });
                    return;
                case 'textOutlines': {
                    // Vectorize Text: the outlines of the text, from the installed font files
                    let message;
                    try {
                        const items = await getTextOutlines(e.items);
                        const missing = [...new Set(items.flatMap(item => item.missing))];
                        if (missing.length > 0) {
                            vscode.window.showWarningMessage(
                                `Vetch couldn't find outlines for these characters in your fonts, so they were left out: ${missing.join(' ')}`);
                        }
                        message = { type: 'textOutlines', id: e.id, items };
                    } catch (err) {
                        vscode.window.showErrorMessage(`Vetch couldn't vectorize the text: ${err instanceof Error ? err.message : err}`);
                        message = { type: 'textOutlines', id: e.id, error: String(err) };
                    }
                    webviewPanel.webview.postMessage(message);
                    return;
                }
                case 'readFiles':
                    webviewPanel.webview.postMessage({ type: 'readFiles', id: e.id, files: await readDroppedFiles(e.uris) });
                    return;
                case 'optimize':
                    await queueDocumentChange(async () => {
                        const text = document.getText();
                        let optimized: string;
                        try {
                            optimized = optimizeSvg(text);
                        } catch (err) {
                            vscode.window.showErrorMessage(`Vetch couldn't optimize this SVG: ${err instanceof Error ? err.message : err}`);
                            return;
                        }
                        // The editor already shows this image, so don't send it back to be reloaded
                        isUpdatingFromWebview = true;
                        try {
                            await this.updateTextDocument(document, optimized);
                        } finally {
                            isUpdatingFromWebview = false;
                        }
                        await document.save();
                        vscode.window.setStatusBarMessage(`Vetch: optimized SVG from ${formatSize(text)} to ${formatSize(optimized)}`, 5000);
                    });
                    return;
            }
        });
    }

    // Helper to replace the file contents
    private updateTextDocument(document: vscode.TextDocument, newContent: string) {
        if (document.getText() === newContent) {
            return Promise.resolve(false);
        }
        const edit = new vscode.WorkspaceEdit();

        // Robust way to replace the entire document spanning all lines safely
        const lastLine = document.lineAt(document.lineCount - 1);
        const endPosition = lastLine.range.end;

        edit.replace(
            document.uri,
            new vscode.Range(new vscode.Position(0, 0), endPosition),
            newContent
        );
        return vscode.workspace.applyEdit(edit);
    }

    // Generate the HTML that loads our Vite build
    // Generate the HTML that loads our Vite build
    // Generate the HTML that loads our Vite build
    private getHtmlForWebview(webview: vscode.Webview): string {
        const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'webview', 'dist', 'assets', 'index.js'));
        const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'webview', 'dist', 'assets', 'index.css'));
        // Escape "<" so stored values can't close the script tag
        const settingsJson = JSON.stringify(this.getSettings()).replace(/</g, '\\u003c');

        return `
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <link href="${styleUri}" rel="stylesheet">
                <title>Scratch SVG Editor</title>
                <style>
                    body, html { margin: 0; padding: 0; height: 100vh; overflow: hidden; background-color: #1e1e1e; }
                </style>
                <script>
                    window.vetchSettings = ${settingsJson};
                </script>
            </head>
            <body>
                <div id="root"></div>
                <script type="module" src="${scriptUri}"></script>
            </body>
            </html>
        `;
    }
}