<div align="center">

# 🐾 opencode-pet

**An animated coding companion for [OpenCode](https://opencode.ai).**<br>
It reacts to what the agent is doing and costs no model tokens.

[![CI](https://github.com/gtutheg/opencode-pet/actions/workflows/ci.yml/badge.svg)](https://github.com/gtutheg/opencode-pet/actions/workflows/ci.yml)
![OpenCode desktop 2.x](https://img.shields.io/badge/OpenCode%20desktop-2.x-4be38a)
![OpenCode terminal 1.19](https://img.shields.io/badge/OpenCode%20terminal-1.19-4ee6ff)
[![License: MIT](https://img.shields.io/badge/license-MIT-b46bff)](LICENSE)

<img src="docs/characters.svg" alt="The nine characters" width="820">

</div>

## Contents

- [Features](#features)
- [Characters and poses](#characters-and-poses)
- [Install](#install)
- [Usage](#usage)
- [Configuration and privacy](#configuration-and-privacy)
- [Troubleshooting](#troubleshooting)
- [Development](#development)

## Features

- **Nine characters:** eight drawn from vector shapes plus **Mochi**, an original AI-generated
  catgirl with art for every pose and idle activity, all animated in colour
- **Bring your own character:** import one AI-generated sheet with every pose and it becomes a selectable,
  animated pet ([how](docs/IMAGE_CHARACTERS.md),
  [original copyright-safe catgirl prompt with every idle activity](docs/prompts/original-catgirl-all-activities.md))
- **Five live poses** that follow the session, shown by the picture rather than by text
- **A life of its own** when nothing is running: reading, snacking, roller skating, napping and more
- **Music:** when something plays on your computer (Windows, desktop app), it puts on headphones and shows the song
- **Drag it around** (desktop app): it struggles while held, then parachutes home; dropped low,
  it first climbs a ladder to the middle of the window
- **Its own window** (Windows): `/pet-overlay` puts the pet on top of every program
- **Move it for good:** Alt + drag places the pet and the speed label wherever you like
- **Tokens per second**, separately for every session
- **Error reporting:** on "Too many requests" and other failures the pet panics and shows the message
- **Both front ends:** the desktop app and the terminal UI share one pet
- **DeepSeek Harness:** the [DSH bundle](dsh/README.md) shows the same animated characters in a
  draggable floating overlay inside DeepSeek Harness, with a picker and rename panel
- **No model cost:** the panel and slash commands run locally

## Characters and poses

| Pose | When |
| --- | --- |
| Watching | nothing is running |
| Bug hunting | a tool is running |
| Thinking | the model is reasoning or about to answer |
| Panic | a session error or retry (not when you press Esc) |
| Success | the last running session has finished |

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

Add the same entry to `opencode.json` (agent tools) **and** to `tui.json`
(the pet on screen and the slash commands), then restart OpenCode.

### Update and uninstall

Update with `git pull && npm install` and restart. To uninstall, remove the
config entries; delete the state file to reset the pet.

## Usage

### Desktop app

The pet lives at the bottom of the sidebar, floating over the window, with the
speed under it.

| Do this | What happens |
| --- | --- |
| Drag the pet | it struggles, and when let go it goes home by itself |
| Alt + drag the pet | it stays where you put it, also after a restart |
| Alt + drag the speed label | the label moves there for good |
| `/pet` | opens the **Pet** panel with the speed and the character picker |
| `/pet-overlay` | moves the pet out into its own window, or back into the app |
| `/pet-speed` | hides or shows the speed label |
| `/pet-song` | hides or shows the song title (the headphones stay) |

While something plays on the computer (Windows), the pet wears headphones when
idle, and the song's title and artist appear above the speed.

### Own window

`/pet-overlay` (desktop app, Windows) switches between the two modes, and the
choice is remembered. In window mode the pet stays on top of the browser, chat
apps and games, with the same dragging, parachute, ladder, music and speed. The
speed is that of the session that was active last.

- It is a window of this plugin, not part of Discord's overlay.
- Games in **exclusive** full screen cover it; use borderless or windowed mode.
- It runs while OpenCode runs.

### Terminal UI

| Command | What it does |
| --- | --- |
| `/pet` | Show the pet |
| `/pet-rename` | Give it a name (up to 16 characters) |
| `/pet-species` | Choose a character |
| `/pet-speed` | Hide or show the speed |

The pictures need true colour. They are 36×18 cells from 50 terminal rows,
28×14 from 36 rows, and hidden on shorter terminals.

### DeepSeek Harness

The [DSH adapter](dsh/README.md) is a self-contained bundle in `dsh/`. Add that folder under
DeepSeek Harness **Plugins > Add plugin** and a draggable pet floats over the Harness window.
It follows Harness agent and tool activity with its own poses and token speed; click it to choose
any character (including Mochi) or rename it.

### Asking the agent

"Show my pet" or "rename my pet to Pixel" use the `pet_status` and
`pet_rename` tools. This is a normal model turn.

### Reading the speed

| Label | Meaning |
| --- | --- |
| `~57 t/s` | live estimate while the answer streams |
| `84 t/s` | finished step, from the provider's token counts |
| `– t/s` | nothing measured in this session yet |

## Configuration and privacy

The pet is saved in `~/.local/share/opencode-pet/pet.json` (or under
`$XDG_DATA_HOME`). Set `OPENCODE_PET_STATE` to use another file, for example to
keep a separate pet per project.

The plugin sends nothing over the network. On Windows it reads the title and artist
of the current song from the system media controls, to show them; they are not stored. It counts streamed characters to
estimate speed and does not store any conversation content.

## Troubleshooting

| Problem | Check |
| --- | --- |
| No pet in the app | the plugin is enabled under Settings > Extensions > Plugins; restart the app |
| `Pet: …` text instead of the pet | the pet's server part failed; the text and `~/.local/share/opencode/log/opencode.log` say why |
| No song shown | Windows only; the player must show up in the Windows media controls |
| No pet in the terminal | the entry in `tui.json`; do not start with `--pure` |
| Terminal sidebar hidden | it needs a wide enough terminal and an open session |

## Development

```sh
npm test            # rules, storage, rendering, the 2.x server
npm run typecheck
npm run gallery     # redraw the README picture
npm run preview -- preview.png   # check the terminal drawing
npm run sheet -- sheet.png --id mochi --name "Mochi" --cols 4 --rows 4 --order all   # import a full activity sheet
```

There is no build step. See [docs/DESIGN.md](docs/DESIGN.md) for the
architecture, [CONTRIBUTING.md](CONTRIBUTING.md) to add a character, and
[CHANGELOG.md](CHANGELOG.md) for the history.

## License

[MIT](LICENSE)
