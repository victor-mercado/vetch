# Vetch by MarbleStack

[![Version](https://img.shields.io/visual-studio-marketplace/v/MarbleStack.vetch?color=blue&label=Version)](https://marketplace.visualstudio.com/items?itemName=MarbleStack.vetch)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
[![Buy Me A Coffee](https://img.shields.io/badge/Support-Buy_Me_A_Coffee-FFDD00?logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/marblestack)

**Vetch** is an extension for Visual Studio Code that allows you to easily open, view, and edit `.svg` files without interrupting your workflow.

Install it on [Open VSX Registry](https://open-vsx.org/extension/MarbleStack/vetch) or [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=MarbleStack.vetch).

## Features

* **Fully Visual SVG Editing:** No need to manually edit tags; just draw, drag, and drop like a normal human being.
* **Familiar Interface:** Utilizes the intuitive and simple Scratch 3.0 vector paint editor as a base with more powerful features listed below.
* **Geometry Tools:** Includes the essential tools of Select, Reshape, Brush, Erase, Fill, Text, Line, Ellipse, Rectangle, and Squircle.
* **Transformation Tools:** Includes the essential tools to move, scale, rotate, flip, center, and layer.
* **Editor Tools:** Includes the essential tools to modify colors, gradients, copy/paste, undo/redo, group/ungroup.


* **Massive Canvas:** Easily adjust, scale, skew, rotate, and move elements around without boundaries.
* **Canvas Panning:** Use the middle mouse button to pan around the canvas.
* **Skewing:** Hold CTRL while dragging one of the four midpoints of a selection box to skew shapes.
* **Opacity and HEX Sliders:** Adjust the opacity and HEX values of selected shapes using the color picker.
* **Dark/Light Canvas Toggle:** Toggle between a light and dark canvas to make editing easier depending on your color schemes.
* **Snapping:** Switch between freehand mode and snapping mode to easily align shapes, points, and curve handles.
* **Options:** Click the sliders button next to the magnet for the Options popup, with tabs for Snapping and Onion Skinning; it opens on the tab you used last. In Snapping, choose what snapping snaps to (the page's center, axes, edges and corners, or other shapes' centers, midlines, edges, corners and points), which parts of the selection snap, which actions snap (moving, resizing, editing points), the snapping distance and the guide color. Settings are shared by every editor.
* **Onion Skinning:** See other frames of an animation faded around the one you're drawing, like in TurboWarp. Turn it on with the onion button next to the magnet (or press O), and set it up in the Onion Skinning tab of the Options popup: where frames come from (open SVG tabs in tab order, SVGs in the same folder by name, or your own list of pictures and SVGs; Auto uses open tabs, or the folder if no other SVG is open), how many previous and next frames, their opacity and how much it drops for each frame further away, Merge or Tint (with colors for previous and next frames), in front of or behind the drawing, and Wrap around for looping animations. The tab shows which files you're seeing, and frames update live as they're edited in other tabs or change on disk. Frames line up by their origins. Onion skins are never saved or selectable.
* **Reference Image:** In the Onion Skinning tab, choose or Shift-drag in a picture or SVG to show under the drawing in every editor, for tracing, with its own opacity, position, and size. It isn't saved in your SVGs.
* **Shared or Separate Camera:** Each editor starts where you last left the view in any editor. Turn off the camera button next to the canvas background button to give an editor its own view instead, which stays where you left it. New editors start with the choice of the last one you used.
* **View Position and Zoom Fields:** The fields under the canvas show the point at the center of the view (in pixels from the image's origin, with right and up positive) and the zoom, which goes from 1% to 15,000,000,000%. Type in them to move or zoom the view, or use the up and down arrow keys. Zooming with Ctrl/Cmd and the scroll wheel goes at the same pace at any zoom. When the editor is narrow, the buttons on the left show only their icons, and the position fields hide if there still isn't room.
* **Copy/Pasting Between Editors:** Copy and paste between open Vetch instances to easily transfer graphics.
* **Paste and Drop Images and SVGs:** Paste images (PNG, JPEG, GIF, WebP and more) and SVGs copied from other apps, or SVG code. With Ctrl/Cmd+V, what you paste follows the cursor, half see-through, until you click to place it (Enter places it where it is, Escape cancels). With the Paste button, it's placed at the center of the view. Hold Shift while dragging image or SVG files from your computer or VS Code's Explorer to drop them in at the center of the view. Images keep their size: one image pixel is one SVG pixel.
* **Transfer between Vetch and Scratch:** Transformation offsets from the origin and preserved between Vetch and Scratch.
* **Quick Transforms:** Press G, then X or Y and type a distance to move the selection, R and type an angle to rotate it, or S and type a percentage to scale it from its center. Works on shapes and on selected points.
* **Precise Curves:** Select a curved point to type its Curve Angle and the lengths of its two handles. Hover a length to see which handle it changes.
* **Keyboard Shortcuts:** Switch tools with V, A, B, E, F, T, L, C, and R, press S to turn snapping on or off, O to turn onion skinning on or off, and press P to toggle the selected points between curved and pointed. Each tool's key is shown in the corner of its button.
* **Shared Settings:** Your tool, colors, sizes, and view carry over between open Vetch editors.


* **Boolean Operations:** Use the union and difference tools to combine, subtract, and intersect shapes. Union also works on groups: they're ungrouped first, and their shapes are combined.
* **Expand Stroke:** Use the expand stroke tool to solidify outlines and edit them as geometric shapes.
* **Squircle Tool:** Draw rectangles with rounded corners, then change the corner radius of any shape's corners (or just the corners at the selected points) from the toolbar.
* **Midpoint Tool:** Add a point exactly halfway between two selected points, or Shift-click an outline to add a centered point.
* **Line Caps:** Give lines butt, round, or square ends. Expand Stroke keeps the cap style.
* **Optimize:** Shrink the file by removing unneeded data and save it in one click.
* **Rasterize:** Turn shapes into a flat image inside the SVG.
* **Image Colors and Outlines:** Select an image and use Fill to recolor it: Color turns its colors around the color wheel, Saturation and Brightness leave it as it is at 50 (lower for gray or darker, higher for more vivid or lighter), and Opacity fades it out. Outline draws a line around the image's visible shape, like a sticker. The image itself isn't changed, so you can adjust it again anytime; the SVG uses a filter, so it looks the same everywhere. Gradients don't apply to images, so the gradient buttons are off while one is selected, and an image's outline can't be expanded. Trace to Vector traces the image as it looks, with its colors and outline.
* **Trace to Vector:** Turn an image back into a few simple, editable shapes. Select an image and the Rasterize button becomes Trace to Vector. While tracing, the rest of the canvas dims and the top bar shows only the trace settings (Colors, Detail, Smoothness, Resolution, and No Background), the colors the shapes use, and a live preview. Press Enter to apply or Escape to cancel.
* **Installed Fonts:** The text tool uses fonts installed on your computer, each with a standard fallback so the text still shows up on computers without that font.
* **Import Fonts:** Choose **Add more fonts...** at the bottom of the font menu to import your own .ttf or .otf fonts, or delete ones you've imported. Imported fonts are kept in Vetch and show up in every editor. Text in them shows only where the font is installed, so use Vectorize Text to make it look the same everywhere.
* **Vectorize Text:** Turn text into shapes of its letters, read from the fonts installed on your computer, so it looks the same everywhere and each letter can be reshaped. Click Vectorize next to the font in the text tool, or in the select tool with text selected.

![Screenshot of Vetch editor.](screenshot.png)

## Usage

1. Open an SVG file.
2. Enjoy the feeling of superiority of the fact you have a graphic editor inside your code editor.

*Tip 1: You may need to set the default editor for SVG files to Vetch. To do this, right-click the file in the Explorer, select "Open With...", and choose "Vetch".*  
*Tip 2: If you ever need to view the raw SVG code, right-click the file in the Explorer, select "Open With...", and choose the default "Text Editor".*  

## Support the Project

If this extension saves you time or makes your life easier, consider giving me money. If it doesn't, consider giving me money.

<a href="https://buymeacoffee.com/marblestack" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" style="height: 50px !important;width: 200px !important;" ></a>

## License & Attribution

This extension is open-source and licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. 

**Attribution:** Vetch utilizes a modified version of `scratch-paint`, an open-source project originally developed by the MIT Scratch Team. The original Scratch source code is also licensed under the AGPL-3.0. "Scratch" is a trademark of the Massachusetts Institute of Technology. This project is not affiliated with, sponsored by, or endorsed by MIT or the Scratch Team.
