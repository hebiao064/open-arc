# Open Arc

An open-source web browser in the style of [Arc](https://arc.net), built with Electron, React and TypeScript.

Open Arc is moving to a patched Chromium so that Google sign-in, extensions and DRM video work as they do in Chrome. That work lives in [`chromium/`](chromium/README.md). The Electron version described below still works in the meantime.

Open Arc is an independent project. It is not affiliated with or endorsed by The Browser Company.

![Open Arc](docs/screenshot.png)

## Features

- **Vertical sidebar** with the address bar, back/forward and reload built in. Collapse it with ⌘S and hover the left edge to peek.
- **Favorites, Pinned and Today tabs.** Drag tabs between sections. Unpinned tabs are archived when closed and can be restored from the archive (⌘⇧A).
- **Spaces**, each with its own color and, optionally, its own profile so logins stay separate. Switch with a two-finger swipe or ⌥⌘←/→.
- **Command bar** (⌘T) that searches open tabs, history and commands.
- **Split view** (⌃⇧=) for showing two tabs side by side.
- Find in page, zoom, downloads, permission prompts, popups, page fullscreen, crashed-tab recovery and a friendly error page.
- Light and dark appearance.
- Your tabs, spaces and history are restored when you reopen the app.

## Getting started

Requires Node.js 22 or newer.

```bash
npm install
npm run dev      # run with live reload while developing
npm start        # build and run
npm run dist     # package as a desktop app into release/
```

Set `OPEN_ARC_PROFILE_DIR` to run with a separate profile directory, for example a throwaway one for testing.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| New tab / command bar | ⌘T |
| Edit current address | ⌘L |
| Close tab | ⌘W |
| Reopen closed tab | ⌘⇧T |
| Pin or unpin tab | ⌘D |
| Toggle sidebar | ⌘S |
| Copy URL | ⌘⇧C |
| Split view | ⌃⇧= |
| Next / previous space | ⌥⌘→ / ⌥⌘← |
| New space | ⌘⇧N |
| Archived tabs | ⌘⇧A |
| Settings | ⌘, |

On Windows and Linux, use Ctrl in place of ⌘.

## Project layout

```
src/main/       Electron main process: windows, tabs, downloads, permissions, menus, storage
src/preload/    Bridge between the UI and the main process
src/renderer/   React UI: sidebar, command bar, dialogs
src/shared/     Types and helpers used by both sides
```

## License

[MIT](LICENSE)
