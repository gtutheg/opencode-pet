# opencode-pet

A virtual pet for [OpenCode](https://opencode.ai). It lives in your terminal,
grows as you code, and costs **no model tokens** to play with.

![The characters as drawn in the terminal](docs/sprites.png)

## Features

- Four characters: chameleon, octopus, fox and cat, animated in colour
- Five live poses that follow what OpenCode is doing
- XP and food earned from real activity: tool calls, file edits, finished turns
- Fullness, energy, happiness and mood that change over time
- Shown in the sidebar and on the home screen, with level-up toasts
- Slash commands that run locally, plus optional agent tools
- One pet shared safely across all projects and open windows

## Requirements

- OpenCode 1.19.x (tested with 1.19.4)
- Node.js 22.18+ and npm, to install dependencies and run the tests

## Install

1. Clone the repository and install its dependencies:

   ```sh
   git clone <repository-url> opencode-pet
   cd opencode-pet
   npm install
   ```

2. Add the **absolute path** of that folder to both config files in
   `~/.config/opencode/`. Keep any plugins you already list.

   `opencode.json` (XP, food and agent tools):

   ```json
   { "plugin": ["/absolute/path/to/opencode-pet"] }
   ```

   `tui.json` (pet on screen and slash commands):

   ```json
   { "plugin": ["/absolute/path/to/opencode-pet"] }
   ```

   On Windows use forward slashes, e.g. `C:/Users/you/opencode-pet`.

3. Restart OpenCode.

To uninstall, remove the two entries. Delete the state file to reset the pet.

## Commands

| Command | What it does |
| --- | --- |
| `/pet` | Show the pet's status |
| `/pet-feed` | Feed it (costs 1 food) |
| `/pet-play` | Play (uses energy, adds happiness) |
| `/pet-nap` | Nap (restores energy, every 10 minutes) |
| `/pet-rename` | Give it a name (up to 16 characters) |
| `/pet-species` | Choose chameleon, octopus, fox or cat |

The sidebar shows **Full** (fullness), **Nrg** (energy) and **Joy** (happiness).

You can also ask the agent ("how is my pet?"). It uses the `pet_status`,
`pet_care` and `pet_rename` tools; this is a normal model turn.

## Poses

| Pose | When |
| --- | --- |
| Watching | nothing is running |
| Thinking | the model is reasoning or about to answer |
| Bug hunting | a tool is running |
| Panic | a session error (not when you press Esc) |
| Success | the last running session has finished |

The pictures need a terminal with true colour. They are 36×18 cells from 50
terminal rows, 28×14 from 36 rows, and hidden on shorter terminals.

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

Level `L` starts at `25 × L × (L − 1)` XP. Over time fullness drops 4 and
happiness 2 per hour, while energy recovers 6. At most 24 hours of absence are
counted, and the pet never dies.

## Configuration

The pet is saved in `~/.local/share/opencode-pet/pet.json` (or under
`$XDG_DATA_HOME`). Set `OPENCODE_PET_STATE` to use another file, for example to
keep a separate pet per project.

Nothing is sent over the network.

## Troubleshooting

- **No pet on screen:** check the entry in `tui.json`, and do not start OpenCode
  with `--pure`.
- **No XP:** check the entry in `opencode.json` and that `npm install` was run.
- **The sidebar is hidden:** it needs a wide enough terminal and an open session.
- **One-shot `opencode run`:** the process can exit before the turn-finished
  reward is saved. Tool XP still counts.

## Artwork

The characters are drawn from vector shapes in `src/art/characters.ts` and
rasterised to quadrant block characters at runtime. `node tools/preview.ts
out.png` renders them to an image.

## Development

```sh
npm test
npm run typecheck
```

There is no build step. See [docs/DESIGN.md](docs/DESIGN.md) for the
architecture and the reasoning behind it.
