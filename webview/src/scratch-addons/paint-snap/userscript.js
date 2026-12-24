import { isSelectTool, updateSelectTool } from "./updateSelectTool.js";
import { enable, disable } from "./state.js";
import { initUI } from "./ui.js";
import { updateScaleTool } from "./updateScaleTool.js";
import { updatePointTool } from "./updatePointTool.js";

// Vetch: the snapping settings come from the extension (see state.js), not from the addon's settings
/** @type {(api: import("../../addon-api/content-script/typedef").UserscriptUtilities) => Promise<void>} */
export default async function (api) {
  const { addon } = api;
  addon.self.addEventListener("disabled", disable);
  addon.self.addEventListener("reenabled", enable);
  const paper = await addon.tab.traps.getPaper();
  const tool = paper.tools.find(isSelectTool);

  if (isSelectTool(tool)) {
    updateSelectTool(paper, tool);
    updateScaleTool(paper, tool);
  }
  updatePointTool(paper);
  initUI(api);
}
