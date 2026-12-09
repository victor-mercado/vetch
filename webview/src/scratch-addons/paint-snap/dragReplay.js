import { onToggle } from "./state.js";

// The drag in progress, so turning snapping on or off (like with the S key) takes effect right away,
// without waiting for the mouse to move. Every tool that records its drags here positions the selection
// from where the drag started, so going through the last drag again only switches between snapped and not.
let currentDrag = null;

export function trackDrag(tool, event) {
  currentDrag = { tool, event };
}

export function endDrag() {
  currentDrag = null;
}

onToggle(() => {
  if (currentDrag) currentDrag.tool.onMouseDrag(currentDrag.event);
});
