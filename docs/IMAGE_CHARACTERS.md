# AI-generated characters

The built-in companions are vector drawings. If a model-generated picture looks
better to you, import it as a **sheet character** instead. One generated image
holds every state; the importer turns it into small pixel drawings that the
desktop app and the terminal UI can both animate. Nothing is uploaded, and no
image-generation service is called by the plugin.

**Included example:** **Mochi** (`mochi`) is an original catgirl already built
in. Her generated source sheet is [sheets/mochi-catgirl.jpg](sheets/mochi-catgirl.jpg)
(a 4×4 sheet with all sixteen drawings) and the prompt that produced it is
[prompts/original-catgirl-all-activities.md](prompts/original-catgirl-all-activities.md).

## 1. Generate one sheet with every state

Ask the image model for a landscape **3 columns × 2 rows** grid, one full-body
character per equal cell, in this order:

| Cell | State | When it shows |
| --- | --- | --- |
| 1 (top-left) | `idle` | watching / nothing is running |
| 2 (top-center) | `work` | bug hunting / a tool is running |
| 3 (top-right) | `think` | thinking / the model is reasoning |
| 4 (bottom-left) | `error` | panic / an error or retry |
| 5 (bottom-center) | `success` | the last running session finished |
| 6 (bottom-right) | `held` | optional surprised face while dragged (falls back to `error`) |

**Full 4×4 sheet — every idle activity drawn by the model.** Optionally add ten
more cells for `read`, `drink`, `eat`, `skate`, `nap`, `music`, `water`,
`bubbles`, `yoyo` and `chair`, in that order after the six core states. Use
`--cols 4 --rows 4 --order all` when importing. A sheet that contains one of
these drawings uses it instead of the shared procedural book, drink, yoyo,
bubble wand, headphones, etc.; older six-state sheets keep working with the
procedural props. The finished full prompt is
[prompts/original-catgirl-all-activities.md](prompts/original-catgirl-all-activities.md)
for a complete original catgirl design.

For clean automatic cut-out, ask for a flat **pure green `#00FF00`** background
with no green on the character or props, no text, labels, borders or dividing
lines. A ready-to-paste copyright-safe prompt for the original catgirl Mochi is in
[prompts/original-catgirl-all-activities.md](prompts/original-catgirl-all-activities.md).

### Generic prompt template

Replace the bracketed parts:

```text
Create ONE single high-resolution character sprite sheet of [CHARACTER NAME AND SERIES], drawn as a cute polished anime chibi virtual desktop pet.

LAYOUT: landscape 3:2 image, exactly 6 equal cells in a 3-column by 2-row grid filling the canvas edge to edge. The ENTIRE background is one flat solid chroma-key green (#00FF00), no gradients, texture, scenery or shadows. One full-body figure per cell, centered with a small green margin, identical design, outfit, camera, scale and foot baseline in every cell. NO text, letters, numbers, labels, captions, logos, watermarks, borders, frames or dividing lines anywhere.

CHARACTER: [APPEARANCE, HAIR, EYES, OUTFIT AND STYLE]. Clean bold dark outlines, flat cel shading, vivid colours, crisp edges, readable at 120 pixels tall. Do not put green anywhere on the character or her props.

CELLS, left to right, top row first:
1. TOP-LEFT — WATCHING / IDLE: calm, relaxed, gentle smile, looking at the viewer. [POSE AND PROPS]
2. TOP-CENTER — WORKING / BUG HUNTING: focused, leaning forward, typing on a small pink/cyan laptop, tiny bug hovering nearby. No readable text on screen.
3. TOP-RIGHT — THINKING: hand on chin, eyes looking up, thoughtful pout, white thought bubble with three cyan dots above her head.
4. BOTTOM-LEFT — PANIC / ERROR: teary wide eyes, wavy open mouth, hands on cheeks, blue sweat drops, red-orange alarm burst above her head.
5. BOTTOM-CENTER — SUCCESS: big joyful smile, both arms raised in a victory pose, small gold stars and pink and cyan confetti around her, no green confetti.
6. BOTTOM-RIGHT — CARRIED / SURPRISED: flustered, eyes squeezed shut, blushing, shoulders raised, both hands near her shoulders, one blue sweat drop.

COLOUR RULES: pure flat #00FF00 backdrop only. No green on the character, clothes, props, sweat, sparkles or reflections. Everything except the character and her props must be exactly that flat green.

OUTPUT: one clean raster illustration, six complete consistent poses in one image, exact 3x2 order.
```

If you use a different layout, pass `--cols`, `--rows` and `--order` to the
importer. States are read row by row. `held` is optional; `idle`, `work`,
`think`, `error` and `success` are required.

## 2. Import the image

```sh
npm run sheet -- path/to/sheet.png --id mochi --name "Mochi" --cols 4 --rows 4 --order all --preview mochi-preview.png
```

- `--id` is the lowercase id saved in your pet settings and used by the picker
  (letters and digits, up to 24 characters). It must not be a built-in id.
- `--name` is what the picker shows.
- `--preview` writes an enlarged PNG of the **imported pixels**, useful to check
  the cut-out before restarting OpenCode. It is optional.
- `--key auto` (default) samples the border for the backdrop colour. Use
  `--key "#00ff00"` to force a colour, or `--key none` for a PNG that already has
  real transparency.
- `--size 80` and `--colors 32` control the pixel-art resolution and palette.
  The importer automatically lowers them a little if a detailed picture would
  otherwise exceed the desktop canvas budget.
- `--out gui/art/sheets` writes somewhere else. This is mainly for testing.

`--order` takes a comma-separated list of states, or the presets `core` (default
six for a 3×2 sheet) and `all` (sixteen for a 4×4 sheet). The full row-major
order is: `idle, work, think, error, success, held, read, drink, eat, skate,
nap, music, water, bubbles, yoyo, chair`.

The importer needs the image file locally. It uses the bundled `sharp` dev
dependency to decode PNG, JPEG or WebP; the running plugin only loads the small
generated TypeScript module and never needs an image decoder or network access.

It writes `gui/art/sheets/<id>.ts`, updates `gui/art/sheets/index.ts`, and thereby
adds the character to `SPECIES`, the desktop picker and the `/pet-species` list.
Restart OpenCode (desktop may ask to enable the changed plugin again), open
`/pet`, and choose the new character. From the terminal, `/pet-species` lists it
by display name.

## What the importer does

1. Decodes the image and finds the flat backdrop colour.
2. Cuts the image into the requested equal grid.
3. Keys out the backdrop, including partly covered edge pixels, and recovers
   their foreground colour.
4. Trims each pose, scales all poses together, and bottom-aligns them.
5. Averages each pose down to a small indexed bitmap and reduces it to a warm
   palette without dithering.
6. Stores it as rows of palette symbols. At runtime each horizontal run becomes
   one vector rectangle, so the same character works with the desktop canvas,
   the terminal rasteriser, drag/parachute handling and the shared idle props.

The six still drawings are brought to life procedurally: idle breathes, thinking
sways, working bounces, panic shivers, success jumps, and the held drawing
swings while dragged. Idle activities (reading, drinking, music, napping and so
on) reuse the same procedural props as the drawn characters.

## Troubleshooting the cut-out

| Symptom | Try |
| --- | --- |
| `No artwork found for "idle"` | Check the cell count/order. Pass the right `--cols`, `--rows`, `--order`; the first cell must contain the idle drawing. |
| Leftover green fringe | Regenerate with the flat `#00FF00` backdrop and no green reflections. Make sure the PNG/JPEG was not resized with sharpening. |
| Pieces of a label or panel border in the preview | Regenerate without text or frames; the importer expects only the character on the backdrop inside each cell. |
| "Too many shapes" | Use flatter cel-shaded art, fewer tiny details, or pass a smaller `--size` / `--colors`. |
| Image is a different grid | Example for five cells in one row: `--cols 5 --rows 1 --order idle,work,think,error,success`. |
