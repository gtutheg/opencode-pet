# Design

## Goal

A virtual pet that lives inside OpenCode and reacts to what the agent is doing,
without costing any model tokens for everyday interaction.

## Target

OpenCode 2.x (desktop app) and 1.19.x (terminal). The 1.x side uses the
`@opencode-ai/plugin` v1 module format. A v1 module
may export `server` **or** `tui`, never both, so the package ships two
entrypoints.

## Architecture

```
            ┌──────────────── OpenCode ────────────────┐
 events ──► │ src/server.ts            src/tui.tsx     │ ◄── slash commands
 hooks      │ agent tools              sidebar, home   │
            └──────────┬──────────────────┬────────────┘
                       ▼                  ▼
                    src/store.ts  (lock + atomic write)
                               │
                               ▼
                 ~/.local/share/opencode-pet/pet.json
                               ▲
                    src/core/*  pure pet logic
```

| Module | Responsibility | Depends on |
| --- | --- | --- |
| `src/core/pet.ts` | Name and character, validation | generated sheet ids |
| `src/core/pose.ts` | Turn session events into a pose | nothing |
| `src/core/view.ts` | Animation frames, captions, text card | `pet.ts`, `art` |
| `src/art/raster.ts` | Shapes to coloured quadrant cells | nothing |
| `gui/art/characters.ts` | The characters, per pose and time | `shapes.ts`, `bitmap.ts` |
| `gui/art/bitmap.ts` | Imported sheet pixels as shapes, motion, idle props | `shapes.ts`, `idle.ts` |
| `gui/art/sheets/` | Generated sheet data and catalogue of imported characters | `bitmap.ts` (types) |
| `gui/art/idle.ts` | What it does while idle, and the props | `shapes.ts` |
| `gui/art/flight.ts` | The way home after a drag | `shapes.ts` |
| `gui/init.ts` | Desktop panel and floating pet | `art`, server RPC |
| `src/v2.ts` | Server part for OpenCode 2.x: hooks, tools, RPC | `core`, `store` |
| `src/music.ts` | The song playing on the computer (Windows) | PowerShell |
| `src/overlay.ts` | The pet in its own always-on-top window (Windows) | PowerShell, WPF |
| `src/overlay-stage.ts` | Frames and dragging for that window; pure | `gui/art` |
| `tools/import-sheet.ts` | Offline: one generated image to a sheet module | `sharp`, `gui/art/bitmap.ts` |
| `dsh/index.js`, `dsh/core.js` | DeepSeek Harness Host half: events, state, local endpoint | Node built-ins |
| `dsh/client/entry.jsx` → `dsh/client.js` | Harness Client bundle: `shell.overlay` canvas, drag, picker | `gui/art`, React from Harness |
| `src/store.ts` | Load, validate, lock, save | `core`, `node:fs` |
| `src/server.ts` | Expose agent tools; entry point for both hosts | `store`, plugin API |
| `src/tui.tsx` | Sidebar, home screen, commands | `store`, TUI API |

## Two hosts

The desktop app runs OpenCode 2.x, the terminal tested here runs 1.19.x, and
their plugin formats differ. `src/server.ts` exports one object with both
`server` (1.x) and `setup` (2.x), so a single config entry works for either.
The desktop panel cannot read files or import code outside `gui/` at runtime,
so the drawings live there and the pet state comes over RPC.

## Key decisions

1. **Pure core.** Poses and speed are functions of `(state, event, now)`, so they are testable
   without OpenCode, timers or a file system.
2. **One shared file, safe writes.** Server, TUI and parallel OpenCode windows
   all write the same pet. Each change is a read-modify-write under a lock
   directory, saved with temp file + rename. A damaged file is backed up, not
   silently overwritten.
3. **Free interaction.** Slash commands run locally in the TUI. Agent tools
   exist only for when you ask the model about the pet.
4. **Not a game.** The pet only reflects what the agent is doing; the file keeps
   its name, character and the places the user moved it to.
5. **No build step.** OpenCode runs TypeScript directly.
6. **A floating pet.** It is drawn on the window overlay, which lets clicks
   through everywhere but the pet and its label. Places are stored as distances
   from the left and bottom edges, so they survive a resize.
7. **RPC replies are plain JSON.** The host rejects a reply containing
   `undefined`, so unset fields are left out.

## Out of scope

Multiple pets at once, networking, shops, sounds, and an npm release.
