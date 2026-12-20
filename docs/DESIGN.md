# Design

## Goal

A virtual pet that lives inside OpenCode and grows from real coding activity,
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
 hooks      │ XP, food, agent tools    sidebar, home   │
            └──────────┬──────────────────┬────────────┘
                       ▼                  ▼
                    src/store.ts  (lock + atomic write)
                               │
                               ▼
                 ~/.local/share/opencode-pet/pet.json
                               ▲
                    src/core/*  pure game rules
```

| Module | Responsibility | Depends on |
| --- | --- | --- |
| `src/core/pet.ts` | State, decay, XP, levels, care actions | nothing |
| `src/core/pose.ts` | Turn session events into a pose | nothing |
| `src/core/view.ts` | Animation frames, captions, bars, text card | `pet.ts`, `art` |
| `src/art/raster.ts` | Shapes to coloured quadrant cells | nothing |
| `gui/art/characters.ts` | The characters, per pose and time | `shapes.ts` |
| `gui/init.ts` | Desktop panel and sidebar pet | `art`, server RPC |
| `src/v2.ts` | Server part for OpenCode 2.x: hooks, tools, RPC | `core`, `store` |
| `src/store.ts` | Load, validate, lock, save | `core`, `node:fs` |
| `src/server.ts` | React to coding activity, expose agent tools | `store`, plugin API |
| `src/tui.tsx` | Sidebar, home screen, commands, toasts | `store`, TUI API |

## Two hosts

The desktop app runs OpenCode 2.x, the terminal tested here runs 1.19.x, and
their plugin formats differ. `src/server.ts` exports one object with both
`server` (1.x) and `setup` (2.x), so a single config entry works for either.
The desktop panel cannot read files or import code outside `gui/` at runtime,
so the drawings live there and the pet state comes over RPC.

## Key decisions

1. **Pure core.** Every rule is a function of `(state, now)`, so it is testable
   without OpenCode, timers or a file system.
2. **One shared file, safe writes.** Server, TUI and parallel OpenCode windows
   all write the same pet. Each change is a read-modify-write under a lock
   directory, saved with temp file + rename. A damaged file is backed up, not
   silently overwritten.
3. **Lazy time.** No background game loop: stat decay is computed from
   `updatedAt` whenever the state is read or changed. Offline decay is capped at
   24 hours and the pet never dies.
4. **Free interaction.** Slash commands run locally in the TUI. Agent tools
   exist only for when you ask the model about the pet.
5. **No farming.** Its own tools give no XP, and a finished turn is rewarded
   only if that session really did something.
6. **No build step.** OpenCode runs TypeScript directly.

## Game rules

| Activity | XP | Other |
| --- | --- | --- |
| Tool call finished | 1 | |
| File edited | 2 | |
| Turn finished (`session.idle`) | 10 | +1 food |
| Session error | 0 | happiness −5 |

| Care action | Effect | Limit |
| --- | --- | --- |
| Feed | fullness +25 | costs 1 food |
| Play | happiness +20, energy −15 | needs 15 energy |
| Nap | energy +40 | once per 10 minutes |

Level `L` starts at `25 × L × (L − 1)` XP. Stages: hatchling (level 1), baby (2–4),
adult (5–9), elder (10+).

## Out of scope

Multiple pets at once, networking, shops, sounds, and an npm release.
