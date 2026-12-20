# Changelog

All notable changes to this project are listed here. Dates are in ISO format.

## 0.11.1 - 2026-12-20

### Fixed
- Dragging the pet in its own window lagged seconds behind the mouse and kept going after the
  button was released. The window now follows the mouse itself.
- Smoother parachute and ladder in the window.

## 0.11.0 - 2026-12-20

### Added
- `/pet-overlay` shows the pet in its own window on top of every program (Windows), or back inside
  the app.

## 0.10.0 - 2026-12-20

### Added
- `/pet-speed` and `/pet-song` hide or show the speed and the song title.

## 0.9.2 - 2026-12-20

### Fixed
- The pet was invisible in the desktop app since 0.9.0: the host rejected the server's reply when
  no place had been saved.
- If the pet cannot be read, the sidebar now says why instead of showing nothing.

## 0.9.1 - 2026-12-20

### Changed
- A carried pet swings and struggles, and does nothing else while carried or on its way home.

## 0.9.0 - 2026-12-20

### Added
- Headphones and the song's title while music plays (Windows, desktop app).
- Alt + drag moves the pet or the speed label for good.

## 0.8.1 - 2026-12-20

### Changed
- The speed is back at the bottom of the sidebar, and no status text is written under the pet
  (errors and rate limits still are).
- Dropped low, the pet climbs to the middle of the window and parachutes home.

## 0.8.0 - 2026-12-20

### Added
- Ten things to do while idle.
- The desktop pet floats over the window and can be dragged; it returns by parachute or ladder.

## 0.7.0 - 2026-12-20

### Removed
- The game: food, Feed, Play and Nap (buttons, commands and the `pet_care` tool),
  and the hungry, tired and mood states.

## 0.6.1 - 2026-12-20

### Changed
- A rate limit ("Too many requests") is shown apart from other errors.

## 0.6.0 - 2026-12-20

### Removed
- Levels, growth stages and XP.

### Changed
- The README shows one still picture instead of an animation.

## 0.5.0 - 2026-12-20

### Added
- Anna, a gothic variant of the anime character.

### Changed
- The anime character is now a chibi girl with long black hair and a school sweater.

## 0.4.0 - 2026-12-20

### Added
- Three characters: dragon, Hex and anime.
- Tokens-per-second counter under the pet, kept separately per session.
- The pet panics on model errors and retries and shows the message.

### Removed
- The fullness, energy and happiness bars in the desktop panel and terminal sidebar.

## 0.3.0 - 2026-12-20

### Added
- Desktop app support (OpenCode 2.x): animated panel, sidebar pet, agent tools.

## 0.2.0 - 2026-12-20

### Added
- Animated characters (chameleon, octopus, fox, cat) with five activity poses.

## 0.1.0 - 2026-12-20

### Added
- First version for the terminal UI: XP, food, care commands and a shared pet file.
