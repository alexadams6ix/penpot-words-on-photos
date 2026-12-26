# Words on Photos, a plugin for Penpot

Checks whether people can read the words on your photo, and repairs it with one press.

A normal contrast checker compares two flat colours. A photo has no single colour: a headline can be easy to read on the
left and gone on the right. This plugin measures right where the letters stand, square by square, and marks the weak
spots.

## Use it

1. In Penpot open **Plugins > Plugins manager** and paste this address:

   ```
   https://alexadams6ix.github.io/penpot-words-on-photos/manifest.json
   ```
2. Select a text that stands on a photo, or a whole board (up to 12 texts at a time).
3. Press **Check**.

For each text you see its weakest spot, what WCAG 2.2 AA asks for (4.5 to 1, or 3 to 1 for large letters), and how many
of the letters fall short. Where a repair exists there are up to two keys:

- **Add a soft shade** puts a blurred black or white rectangle under the words, with the lowest strength that brings
  every spot up to the mark.
- **Make the letters white** (or black) shows up only when that alone is enough.

One undo takes a repair back. A check changes nothing in your file.

## How it measures

- Penpot draws the words alone, and each layer under them. The panel puts these pictures on top of each other.
- The text is cut into squares about a third of the letter size. In each square that holds a piece of a letter, the
  colour of the letter is compared with the average colour under it, with the formula of WCAG 2.2.
- The weakest square decides. One average over the whole text would hide a bright corner.

## Limits

- A drop shadow makes Penpot's picture of a layer larger on one side, so the check can be off by a few pixels there.
- The opacity of a group or board around the text is not taken into account.
- Words that are part of a picture cannot be found. The text has to be a Penpot text.
- Contrast is one part of readable text. Size, length and the typeface count as well.

## Privacy

The plugin has no server and sends nothing to anyone. The pictures it measures come from Penpot and stay in the panel.

## Work on it

There is no build step. `npm test` runs the tests of the measuring part, `measure.js`. `plugin.js` is the part inside
Penpot, `ui.js` and `index.html` are the panel.

Made by the team of [Imagera](https://imagera.ai), an AI studio for pictures and video in the browser. We wrote it after
we found that the menu of 12 of our own 25 film websites could not be read on the film behind it. MIT licence.
