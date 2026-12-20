# Smart Room Simulator

The project is split into levels. Level 1 is the 5.00 m × 4.00 m Smart Office.
Level 2 adds a 3.50 m × 6.00 m garage on the office's east side, with a red saloon car,
an electric garage door and a ceiling light. Pick a level from the dropdown at the top.

## Open it

Double-click `index.html` to open it in Chrome or Edge. Nothing to install.
The 3D view loads the free Three.js library from `cdn.jsdelivr.net`, so it needs
internet. The 2D plan works offline.

## Use it

- **2D + 3D / 2D / 3D**: choose which views to show.
- **3D**: drag to orbit, right-drag to pan, scroll to zoom. The camera buttons jump to set views.
  "Cut away walls" hides the walls between you and the room.
- **Devices**: switch the light, AC and camera on or off, move the shutter, lock or unlock the door and open it.
- **Move furniture**: drag it in the 2D plan. It snaps to a 5 cm grid; hold Shift for 1 cm steps.
  The selected panel lets you type exact X / Z / rotation, rotate in 15° or 90° steps, and shows the
  clearance to each wall. Keyboard: arrows nudge, R rotates, Ctrl+Z undoes, Esc deselects.
  Your layout is saved in your browser; **Reset to original** goes back to the level file.
- **Click any object** in either view to see its id and data. Use that id when you ask the AI for changes,
  for example "move desk-2 0.3 m east" or "make the window 2.5 m wide".
- **Show ids** labels everything in the 2D plan.
- **Copy level data** copies the current room, including device states, to paste into a chat.

## Next levels

Ask the AI to "make Level 3" and say what changes. It follows `AI_GUIDE.md`.
