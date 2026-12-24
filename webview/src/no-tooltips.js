/**
 * No tooltips: hovering a button or any other control shows nothing. The editor's controls (scratch-paint's, its
 * addons' and Vetch's own) describe themselves with the HTML title attribute, which browsers show as a tooltip. Each
 * title is taken off as it appears and kept as the control's aria-label, so screen readers still name the control.
 */

// Set on controls whose aria-label came from their title, so it follows the title if that changes
const LABEL_FROM_TITLE = 'data-vetch-label-from-title';

const moveTitle = element => {
    const title = element.getAttribute('title');
    element.removeAttribute('title');
    if (!title) return;
    if (!element.hasAttribute('aria-label') || element.hasAttribute(LABEL_FROM_TITLE)) {
        element.setAttribute('aria-label', title);
        element.setAttribute(LABEL_FROM_TITLE, '');
    }
};

const moveTitles = node => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.hasAttribute('title')) moveTitle(node);
    for (const element of node.querySelectorAll('[title]')) moveTitle(element);
};

export function removeTooltips (root = document.body) {
    moveTitles(root);
    new MutationObserver(records => {
        for (const record of records) {
            if (record.type === 'attributes') {
                if (record.target.hasAttribute('title')) moveTitle(record.target);
            } else {
                record.addedNodes.forEach(moveTitles);
            }
        }
    }).observe(root, {subtree: true, childList: true, attributes: true, attributeFilter: ['title']});
}
