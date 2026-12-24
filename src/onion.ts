import * as vscode from 'vscode';

/**
 * Onion skinning for Vetch editors: which files are each editor's previous and next frames, sent to the editor with
 * their contents, and kept up to date as tabs move, files change on disk, or a frame is edited in another tab.
 * Also keeps the reference image, a copy of a picture or SVG shown under every editor.
 *
 * The frames come from (the `source` of the onionSkin setting):
 *   tabs: the open SVG tabs, in tab order (tab groups from left to right)
 *   folder: the SVGs in the edited file's folder, by name (with numbers in order: walk-2 before walk-10)
 *   list: files chosen in the options popup, in the order there (pictures as well as SVGs)
 *   auto: the open tabs if any other SVG is open, otherwise the folder
 */

export interface OnionSettings {
    on?: boolean;
    source?: 'auto' | 'tabs' | 'folder' | 'list';
    previous?: number;
    next?: number;
    wrap?: boolean;
    list?: string[];
}

export interface Frame {
    id: string;
    name: string;
    kind: 'svg' | 'image';
    text?: string;
    dataUrl?: string;
}

const FRAME_TYPES: Record<string, string> = {
    svg: 'image/svg+xml',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    avif: 'image/avif'
};
const MAX_FRAME_SIZE = 20 * 1024 * 1024;
const MAX_FRAMES = 20;
// Changes come in bursts (typing in another tab, saving several files), so frames are sent a moment later
const UPDATE_DELAY = 150;

const extensionOf = (uri: vscode.Uri) => (/\.([a-z0-9]+)$/i.exec(uri.path)?.[1] || '').toLowerCase();
const nameOf = (uri: vscode.Uri) => uri.path.split('/').pop() || uri.path;
const isSvg = (uri: vscode.Uri) => extensionOf(uri) === 'svg';
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * Which positions in a sequence of n files are the previous and next frames (nearest first) of the file at index
 * (-1 if it isn't in the sequence: then it counts as coming after the last file). With wrap, the sequence loops
 * around; a file is never shown twice.
 */
export function pickFrames(n: number, index: number, previousCount: number, nextCount: number, wrap: boolean) {
    const used = new Set<number>(index >= 0 ? [index] : []);
    const start = index >= 0 ? index : n;
    const previous: number[] = [];
    const next: number[] = [];
    let previousDone = n === 0;
    let nextDone = n === 0;
    for (let k = 1; k <= Math.max(previousCount, nextCount); k++) {
        if (k <= previousCount && !previousDone) {
            let i = start - k;
            if (i < 0 && wrap) {
                i = ((i % n) + n) % n;
            }
            if (i < 0 || used.has(i)) {
                previousDone = true;
            } else {
                used.add(i);
                previous.push(i);
            }
        }
        if (k <= nextCount && !nextDone) {
            // Past the end, wrapping goes back to the start (to the first file, when the edited file comes after the
            // last one)
            let i = start + k;
            if (i >= n && wrap) {
                i = (index >= 0 ? i : i - 1) % n;
            }
            if (i >= n || used.has(i)) {
                nextDone = true;
            } else {
                used.add(i);
                next.push(i);
            }
        }
    }
    return { previous, next };
}

interface Editor {
    document: vscode.TextDocument;
    webview: vscode.Webview;
    frameIds: Set<string>;
    lastSent: string;
    timer?: ReturnType<typeof setTimeout>;
    watcher?: vscode.FileSystemWatcher;
}

export class OnionSkins implements vscode.Disposable {
    private readonly editors = new Set<Editor>();
    private readonly disposables: vscode.Disposable[] = [];
    private listWatchers: vscode.FileSystemWatcher[] = [];

    constructor(
        private readonly context: vscode.ExtensionContext,
        private readonly getSettings: () => OnionSettings
    ) {
        this.disposables.push(
            // A frame edited in another tab (or another Vetch editor)
            vscode.workspace.onDidChangeTextDocument(event => {
                const id = event.document.uri.toString();
                for (const editor of this.editors) {
                    if (editor.frameIds.has(id)) {
                        this.schedule(editor);
                    }
                }
            }),
            vscode.window.tabGroups.onDidChangeTabs(() => this.scheduleAll()),
            vscode.window.tabGroups.onDidChangeTabGroups(() => this.scheduleAll()),
            vscode.workspace.onDidCreateFiles(() => this.scheduleAll()),
            vscode.workspace.onDidDeleteFiles(() => this.scheduleAll()),
            vscode.workspace.onDidRenameFiles(() => this.scheduleAll())
        );
        this.watchList();
    }

    dispose() {
        for (const editor of this.editors) {
            this.remove(editor);
        }
        for (const watcher of this.listWatchers) {
            watcher.dispose();
        }
        for (const disposable of this.disposables) {
            disposable.dispose();
        }
    }

    get referenceFolder(): vscode.Uri {
        return vscode.Uri.joinPath(this.context.globalStorageUri, 'reference');
    }

    /** Start keeping an editor's frames. Returns what to call when the editor closes. */
    add(document: vscode.TextDocument, webview: vscode.Webview): vscode.Disposable {
        const editor: Editor = { document, webview, frameIds: new Set(), lastSent: '' };
        if (document.uri.scheme !== 'untitled') {
            // SVGs added, changed or removed in the file's folder
            const folder = vscode.Uri.joinPath(document.uri, '..');
            editor.watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, '*.svg'));
            const changed = () => this.schedule(editor);
            editor.watcher.onDidCreate(changed);
            editor.watcher.onDidChange(changed);
            editor.watcher.onDidDelete(changed);
        }
        this.editors.add(editor);
        return new vscode.Disposable(() => this.remove(editor));
    }

    private remove(editor: Editor) {
        clearTimeout(editor.timer);
        editor.watcher?.dispose();
        this.editors.delete(editor);
    }

    /** The editor (re)loaded: send its frames even if they haven't changed. */
    resend(webview: vscode.Webview) {
        for (const editor of this.editors) {
            if (editor.webview === webview) {
                editor.lastSent = '';
                this.schedule(editor, 0);
            }
        }
    }

    /** The onion skinning settings changed. */
    settingsChanged() {
        this.watchList();
        this.scheduleAll();
    }

    private watchList() {
        for (const watcher of this.listWatchers) {
            watcher.dispose();
        }
        this.listWatchers = [];
        const settings = this.getSettings();
        if (!settings.on || settings.source !== 'list') {
            return;
        }
        for (const value of (settings.list || []).slice(0, 200)) {
            try {
                const uri = vscode.Uri.parse(value, true);
                const folder = vscode.Uri.joinPath(uri, '..');
                const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, nameOf(uri)));
                watcher.onDidChange(() => this.scheduleAll());
                watcher.onDidCreate(() => this.scheduleAll());
                watcher.onDidDelete(() => this.scheduleAll());
                this.listWatchers.push(watcher);
            } catch {
                // Not a file we can watch
            }
        }
    }

    private scheduleAll() {
        for (const editor of this.editors) {
            this.schedule(editor);
        }
    }

    private schedule(editor: Editor, delay = UPDATE_DELAY) {
        clearTimeout(editor.timer);
        editor.timer = setTimeout(() => {
            this.send(editor).catch(err => console.error('Vetch: onion skinning failed', err));
        }, delay);
    }

    private async send(editor: Editor) {
        const settings = this.getSettings();
        let message;
        if (!settings.on) {
            editor.frameIds = new Set();
            message = { type: 'onionFrames', source: 'none', previous: [], next: [] };
        } else {
            const { source, files } = await this.getSequence(editor.document, settings);
            const index = files.findIndex(uri => uri.toString() === editor.document.uri.toString());
            const clamp = (value: number | undefined) => Math.max(0, Math.min(MAX_FRAMES, Math.round(value ?? 0)));
            const picked = pickFrames(files.length, index, clamp(settings.previous), clamp(settings.next), !!settings.wrap);
            const read = async (indices: number[]) =>
                (await Promise.all(indices.map(i => readFrame(files[i])))).filter((frame): frame is Frame => !!frame);
            const previous = await read(picked.previous);
            const next = await read(picked.next);
            editor.frameIds = new Set([...previous, ...next].map(frame => frame.id));
            message = { type: 'onionFrames', source, previous, next };
        }
        const json = JSON.stringify(message);
        if (json === editor.lastSent) {
            return;
        }
        if (await editor.webview.postMessage(message)) {
            editor.lastSent = json;
        }
    }

    private async getSequence(document: vscode.TextDocument, settings: OnionSettings) {
        const source = settings.source || 'auto';
        if (source === 'list') {
            const files: vscode.Uri[] = [];
            for (const value of settings.list || []) {
                try {
                    files.push(vscode.Uri.parse(value, true));
                } catch {
                    // Skip it
                }
            }
            return { source, files };
        }
        if (source === 'tabs' || source === 'auto') {
            const files = openSvgTabs();
            const others = files.filter(uri => uri.toString() !== document.uri.toString());
            if (source === 'tabs' || others.length > 0) {
                return { source: 'tabs', files };
            }
        }
        return { source: 'folder', files: await folderSvgs(document.uri) };
    }
}

/** The SVGs open in tabs, in tab order, tab groups from left to right. */
function openSvgTabs(): vscode.Uri[] {
    const seen = new Set<string>();
    const files: vscode.Uri[] = [];
    for (const group of vscode.window.tabGroups.all) {
        for (const tab of group.tabs) {
            const input = tab.input;
            const uri = input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText ?
                input.uri : undefined;
            if (uri && isSvg(uri) && !seen.has(uri.toString())) {
                seen.add(uri.toString());
                files.push(uri);
            }
        }
    }
    return files;
}

/** The SVGs in a file's folder, by name. */
async function folderSvgs(uri: vscode.Uri): Promise<vscode.Uri[]> {
    if (uri.scheme === 'untitled') {
        return [];
    }
    const folder = vscode.Uri.joinPath(uri, '..');
    try {
        const entries = await vscode.workspace.fs.readDirectory(folder);
        return entries
            .filter(([name, type]) => (type & vscode.FileType.File) !== 0 && /\.svg$/i.test(name))
            .map(([name]) => name)
            .sort(byName.compare)
            .map(name => vscode.Uri.joinPath(folder, name));
    } catch {
        return [];
    }
}

/** A frame's contents: an open document's current text (unsaved changes too), or the file's. */
async function readFrame(uri: vscode.Uri): Promise<Frame | null> {
    const mime = FRAME_TYPES[extensionOf(uri)];
    if (!mime) {
        return null;
    }
    const id = uri.toString();
    const name = nameOf(uri);
    const open = vscode.workspace.textDocuments.find(document => document.uri.toString() === id);
    if (open && mime === 'image/svg+xml') {
        return { id, name, kind: 'svg', text: open.getText() };
    }
    try {
        if ((await vscode.workspace.fs.stat(uri)).size > MAX_FRAME_SIZE) {
            return null;
        }
        const data = await vscode.workspace.fs.readFile(uri);
        if (mime === 'image/svg+xml') {
            return { id, name, kind: 'svg', text: new TextDecoder().decode(data) };
        }
        return { id, name, kind: 'image', dataUrl: `data:${mime};base64,${Buffer.from(data).toString('base64')}` };
    } catch {
        return null;
    }
}

/** Files to show as frames or as the reference image: SVGs and pictures. */
export const PICTURE_FILTERS = { 'Pictures and SVGs': Object.keys(FRAME_TYPES) };

export function isPicture(uri: vscode.Uri) {
    return !!FRAME_TYPES[extensionOf(uri)];
}

export function extensionOfName(name: string) {
    return (/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase();
}

export { FRAME_TYPES, MAX_FRAME_SIZE };
