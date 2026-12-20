<div align="center">

# 🐾 opencode-pet

**An animated coding companion for [OpenCode](https://opencode.ai).**<br>
It reacts to what the agent is doing, grows as you code, and costs no model tokens to play with.

[![CI](https://github.com/gtutheg/opencode-pet/actions/workflows/ci.yml/badge.svg)](https://github.com/gtutheg/opencode-pet/actions/workflows/ci.yml)
![OpenCode desktop 2.x](https://img.shields.io/badge/OpenCode%20desktop-2.x-4be38a)
![OpenCode terminal 1.19](https://img.shields.io/badge/OpenCode%20terminal-1.19-4ee6ff)
[![License: MIT](https://img.shields.io/badge/license-MIT-b46bff)](LICENSE)

<img src="docs/demo.png" alt="Seven animated characters cycling through their poses" width="760">

</div>

## Contents

- [Features](#features)
- [Characters and poses](#characters-and-poses)
- [Install](#install)
- [Usage](#usage)
- [How it grows](#how-it-grows)
- [Configuration and privacy](#configuration-and-privacy)
- [Troubleshooting](#troubleshooting)
- [Development](#development)

## Features

- **Seven characters** drawn from vector shapes and animated in colour
- **Five live poses** that follow the session
- **Tokens per second** under the pet, separately for every session
- **Error reporting:** on "Too many requests" and other failures the pet panics and shows the message
- **A light game:** XP and food from real work; fullness, energy, happiness and mood over time
- **Both front ends:** the desktop app and the terminal UI share one pet
- **No model cost:** buttons and slash commands run locally

## Characters and poses

One row each: chameleon, octopus, fox, cat, dragon, Hex and anime.

![All characters in all poses](docs/sprites.png)

| Column | Pose | When |
| --- | --- | --- |
| 1 | Watching | nothing is running |
| 2 | Bug hunting | a tool is running |
| 3 | Thinking | the model is reasoning or about to answer |
| 4 | Panic | a session error or retry (not when you press Esc) |
| 5 | Success | the last running session has finished |

## Install

**Requirements:** OpenCode desktop 2.x (server tested with 2.6.6) and/or the 1.19.x
terminal UI (tested with 1.19.4), plus Node.js 22.18+ with npm.

```sh
git clone https://github.com/gtutheg/opencode-pet.git
cd opencode-pet
npm install
```

Then add the **absolute path** of the folder to OpenCode's global config in
`~/.config/opencode/`. Keep any plugins you already list. On Windows use forward
slashes, for example `C:/Users/you/opencode-pet`.

### Desktop app

1. In `opencode.json`:

   ```json
   { "plugin": ["/absolute/path/to/opencode-pet"] }
   ```

2. Restart the app.
3. When asked, or under **Settings > Extensions > Plugins**, enable **OpenCode Pet**.
   It requests one capability, `server-rpc`, to read the pet from its own server part.

The app may ask again after an update, because the plugin's files have changed.
Its GUI plugin API is experimental and may change between releases.

### Terminal UI

Add the same entry to `opencode.json` (XP and agent tools) **and** to `tui.json`
(the pet on screen and the slash commands), then restart OpenCode.

### Update and uninstall

Update with `git pull && npm install` and restart. To uninstall, remove the
config entries; delete the state file to reset the pet.

## Usage

### Desktop app

A small pet sits at the bottom of the sidebar. `/pet` opens the **Pet** panel
with the current speed, Feed, Play and Nap buttons and the character picker.

### Terminal UI

| Command | What it does |
| --- | --- |
| `/pet` | Show the pet's status |
| `/pet-feed` | Feed it (costs 1 food) |
| `/pet-play` | Play (uses energy, adds happiness) |
| `/pet-nap` | Nap (restores energy, every 10 minutes) |
| `/pet-rename` | Give it a name (up to 16 characters) |
| `/pet-species` | Choose a character |

The pictures need true colour. They are 36×18 cells from 50 terminal rows,
28×14 from 36 rows, and hidden on shorter terminals.

### Asking the agent

"How is my pet?" or "rename my pet to Pixel" use the `pet_status`, `pet_care`
and `pet_rename` tools. This is a normal model turn.

### Reading the speed

| Label | Meaning |
| --- | --- |
| `~57 t/s` | live estimate while the answer streams |
| `84 t/s` | finished step, from the provider's token counts |
| `– t/s` | nothing measured in this session yet |

## How it grows

| Activity | XP | Other |
| --- | --- | --- |
| Tool call finished | 1 | |
| File edited | 2 | |
| Turn with activity finished | 10 | +1 food (max 20) |
| Session error | 0 | happiness −5 |

| Level | 1 | 2–4 | 5–9 | 10+ |
| --- | --- | --- | --- | --- |
| Stage | hatchling | baby | adult | elder |

Level `L` starts at `25 × L × (L − 1)` XP. Per hour fullness drops 4 and
happiness 2, while energy recovers 6. At most 24 hours of absence are counted,
and the pet never dies.

## Configuration and privacy

The pet is saved in `~/.local/share/opencode-pet/pet.json` (or under
`$XDG_DATA_HOME`). Set `OPENCODE_PET_STATE` to use another file, for example to
keep a separate pet per project.

The plugin sends nothing over the network. It counts streamed characters to
estimate speed and does not store any conversation content.

## Troubleshooting

| Problem | Check |
| --- | --- |
| No pet in the app | the plugin is enabled under Settings > Extensions > Plugins; restart the app |
| No pet in the terminal | the entry in `tui.json`; do not start with `--pure` |
| No XP | the entry in `opencode.json`; `npm install` was run |
| Terminal sidebar hidden | it needs a wide enough terminal and an open session |
| `opencode run` gives no turn reward | the one-shot process can exit first; tool XP still counts |

## Development

```sh
npm test            # rules, storage, rendering, the 2.x server
npm run typecheck
npm run preview -- preview.png   # render the characters to an image
```

There is no build step. See [docs/DESIGN.md](docs/DESIGN.md) for the
architecture, [CONTRIBUTING.md](CONTRIBUTING.md) to add a character, and
[CHANGELOG.md](CHANGELOG.md) for the history.

## License

[MIT](LICENSE)
