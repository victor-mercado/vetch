/**
 * The font manager for the Vetch SVG editor, opened from "Add more fonts..." in the text tool's font menu: the
 * fonts imported into Vetch, each shown in its own font with a button to delete it, and a button to import
 * more (.ttf or .otf). Imported fonts are kept by the extension and show up in every editor (custom-fonts.js).
 *
 * While it is open, it has the keyboard: Escape closes it, and the editor's shortcuts are off.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  getCustomFontsState, subscribeToCustomFonts, importFonts, deleteFont, closeFontManager
} from 'scratch-paint/src/lib/custom-fonts.js';

function TrashIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
      <path
        d="M6 2.5h4M3 4.5h10M4.5 4.5l.6 8.4a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.4M6.75 7v4.5M9.25 7v4.5"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.25"
      />
    </svg>
  );
}

export default function FontManager() {
  const { fonts, managerOpen } = useSyncExternalStore(subscribeToCustomFonts, getCustomFontsState);
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!managerOpen) return undefined;
    dialogRef.current?.focus();
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeFontManager();
      }
      // Keep the editor's shortcuts (like Delete) from acting on the drawing behind the popup
      event.stopPropagation();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [managerOpen]);

  if (!managerOpen) return null;
  return (
    <div
      className="vetch-modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) closeFontManager();
      }}
    >
      <div
        aria-labelledby="vetch-font-manager-title"
        aria-modal="true"
        className="vetch-modal"
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <div className="vetch-modal-header">
          <span className="vetch-modal-title" id="vetch-font-manager-title">Fonts</span>
          <button aria-label="Close" className="vetch-modal-close" title="Close (Esc)" onClick={closeFontManager}>
            ×
          </button>
        </div>
        <p className="vetch-modal-hint">
          Fonts you import are kept in Vetch and show up in the font menu of every editor.
        </p>
        <div className="vetch-font-list">
          {fonts.length === 0 ? (
            <div className="vetch-font-empty">No fonts imported yet.</div>
          ) : (
            fonts.map(font => (
              <div className="vetch-font-row" key={font.id}>
                <span className="vetch-font-sample" style={{ fontFamily: font.family }} title={font.name}>
                  {font.name}
                </span>
                <button
                  aria-label={`Delete ${font.name}`}
                  className="vetch-font-delete"
                  title={`Delete ${font.name}`}
                  onClick={() => deleteFont(font.id)}
                >
                  <TrashIcon />
                </button>
              </div>
            ))
          )}
        </div>
        <div className="vetch-modal-footer">
          <span className="vetch-modal-hint">.ttf or .otf files</span>
          <button className="vetch-modal-button" onClick={importFonts}>Import Fonts…</button>
        </div>
      </div>
    </div>
  );
}
