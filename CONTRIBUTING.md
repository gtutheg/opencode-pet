# Contributing

## Setup

```sh
npm install
npm test
npm run typecheck
```

Node.js 22.18 or newer runs the TypeScript sources directly; there is no build step.

## Layout

| Folder | Contents |
| --- | --- |
| `src/core` | pet state, poses, speed meter; pure functions only |
| `src` | storage, the 1.x and 2.x server parts, the terminal UI |
| `gui` | the desktop panel and the character drawings |
| `test` | `node:test` suites |

Anything under `gui` must not import runtime code from outside it: the desktop
app loads only that folder. Type-only imports are fine.

## Adding a character

There are two ways: draw vector shapes in code, or import an AI-generated sheet.

### From an AI-generated image

1. Generate one image with every state using the prompt layout in
   [docs/IMAGE_CHARACTERS.md](docs/IMAGE_CHARACTERS.md).
2. Import it from the repository root:
   `npm run sheet -- path/to/sheet.png --id mochi --name "Mochi" --cols 4 --rows 4 --order all --preview mochi-preview.png`
3. Check the preview, run the tests and restart OpenCode. The importer registers
   the character in `SPECIES` and both pickers; do not edit the generated files
   in `gui/art/sheets/` by hand.

### From vector shapes

1. Write a function in `gui/art/characters.ts` that returns shapes on a 100×100
   canvas for a given pose and time. Reuse `eye`, `mouth` and `paws` where possible.
2. Register it in `CHARACTERS` and add its id to `SPECIES` in `src/core/pet.ts`
   and to the picker in `gui/init.ts`.
3. Check every pose with `npm run preview -- preview.png`, then redraw the
   README picture with `npm run gallery`.
4. Run the tests; they verify animation, size and the desktop canvas budget.

Keep features chunky: the smallest terminal picture is only 28 cells wide.

## Pull requests

Keep one topic per pull request, add a test for new rules, and note user-visible
changes in `CHANGELOG.md`.
