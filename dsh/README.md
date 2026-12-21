# OpenCode Pet for DeepSeek Harness

This folder is a self-contained DeepSeek Harness bundle. It
shows the same animated companions inside the Harness window, including every character drawn by
OpenCode, the built-in original catgirl **Mochi** (all sixteen generated drawings) and any character added later with
`npm run sheet`.

## What it does

- **Windows: a real desktop pet.** The pet lives in its own transparent, always-on-top window
  drawn with WPF. It is free to be dragged anywhere — out of Harness, over the browser, your
  editor or another monitor — and keeps animating while Harness is in the background. It shares
  one overlay engine and one single-instance lock with OpenCode's `/pet-overlay`.
- **Hover toolbar:** move the pointer over the pet and the speed pill is replaced by two buttons
  directly under it. **Pin / Pinned** toggles always-on-top; **Only here** shows the pet only while
  DeepSeek Harness is the foreground app. Both choices are saved. Dragging the speed pill with
  Alt is remembered too.
- On other platforms the same pet is drawn by the browser fallback inside Harness's overlay layer.
- The pet watches while nothing is running, types on its laptop while tools execute, thinks while
  the model is answering, panics on model errors and celebrates when an agent goes idle after a turn.
- The pill under the pet shows its name and live/estimated token speed (or the error caption).
- **Drag** the pet to move it anywhere; its place is remembered in local storage. Clicking it
  without dragging opens a compact panel to pick a character or rename it.
- The panel can pause the animation. The pet also starts still when the system asks for reduced
  motion; screen readers announce pose changes, not the changing speed.
- The pet is stored locally in `~/.local/share/opencode-pet/dsh.json`
  (`$XDG_DATA_HOME` is honoured; set `OPENCODE_PET_DSH_STATE` for another file). Nothing is
  uploaded and the adapter makes no model requests.

## Install

The bundle is the `dsh/` directory. The checked-in `host.js` and `client.js` are already built;
Node and `npm install` are only needed to rebuild them or run the tests.

In DeepSeek Harness desktop/web, open **Plugins > Add plugin** and add this local folder. When
using the agent's plugin manager, install the absolute path to `dsh/`; the package name is
`@local/opencode-pet` and the row id is `opencode-pet`.

```sh
npm run build:dsh   # regenerate dsh/host.js and dsh/client.js
npm test            # includes the DSH state-machine and host-route tests
```

## How it is put together

| File | Role |
| --- | --- |
| `index.js` | DSH **Host** half source. Listens to `agent/status`, `agent/error`, `agent/assistant-stream` and wraps `tools/execute`. Starts the native Windows overlay, saves Pin/Only here/places, and serves `GET`/`POST /opencode-pet/state` for the fallback. |
| `host.js` | Generated Node bundle loaded by DSH. Includes the shared WPF overlay engine from `src/overlay.ts` and `src/overlay-stage.ts`. |
| `core.js` | Pure pet logic: poses, holds, captions and token-speed measurement. Shared with the tests. |
| `client/entry.jsx` | DSH **Client** half source. Registers a React component in the `shell.overlay` slot. |
| `client.js` | Generated browser bundle loaded by Harness's module loader. It draws only when the native window is unavailable. |
| `cordis.patch.yml` | Inserts the Host row when the bundle is enabled. |
| `locale/en.json`, `icon.svg` | Plugin Manager title, description and original icon. |

Both halves draw through the existing `gui/art` renderers, so no sprite files are duplicated.

## Limits

- The separate always-on-top window is Windows-only. Elsewhere the overlay stays inside Harness.
- OpenCode's own-window mode is still enabled with `/pet-overlay`. Only one native pet window runs
  at a time; the first host app to start it owns it.
- It follows Harness agent/tool events. It does not read OpenCode sessions, and it does not add
  agent tools to Harness (the OpenCode `pet_status` / `pet_rename` tools are separate).
- The pet exposes only its name, chosen character, pose, caption and speed on its endpoint.
