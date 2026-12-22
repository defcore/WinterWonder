# WinterWunder for Windows

Windows port of WinterWunder, built with Electron. Same features as the macOS app: snow piling up on windows and on the taskbar, shoveling, shaking windows, baubles, stickers, Santa hats, snowmen, light strings, snowballs, Santa with presents, the snowplow, the advent calendar (tray → Advent calendar). Snow bounces off window edges instead of drifting over the content (setting, on by default).

The UI is available in German, English and Italian (system language by default, selectable in the settings; texts come from `../i18n/strings.json`).

## Install (for users)

| File | For |
| --- | --- |
| `WinterWunder-Setup-<version>-x64.exe` | Almost all Windows PCs (Intel/AMD) |
| `WinterWunder-Setup-<version>-arm64.exe` | Windows on ARM (e.g. Snapdragon laptops) |
| `WinterWunder-<version>-<arch>-portable.zip` | No installation: unzip and run `WinterWunder.exe` |

The installer is not code-signed, so SmartScreen shows "Windows protected your PC": click **More info → Run anyway**. The app installs per user (no admin rights) and appears in the system tray (bottom right, possibly under the ^ arrow). A click on the tray icon opens the quick panel with tiles for the everyday actions and "All settings …"; a right-click opens the tray menu.

Requires Windows 10 or 11.

## Usage

- Tray icon: left click opens the settings, right click shows a menu.
- Shovel: hold **Ctrl + Shift** (configurable) and move the mouse through the snow.
- **Ctrl+Alt+D** decoration mode, **Ctrl+Alt+S** snow on/off, **Ctrl+Alt+B** blizzard, **Ctrl+Alt+P** snowplow, **Esc** leaves decoration mode.
- Shake a window to throw the snow off.

## Develop

```bash
npm install
npm start                       # on macOS/Linux this runs with fake windows for previewing
npm run demo                    # sample decorations, blizzard and Santa
npm run dist                    # Windows installers + portable zips into ./dist
```

Debug flags: `--ww-demo`, `--ww-settings` (open settings on start), `--ww-fake-windows`, `--ww-snapshot=<dir>` (PNG of every overlay after 40 s, `WW_SNAPSHOT_DELAY` in ms), `--ww-plow-test` (snow on the ground, then the plow), `--ww-advent` (open the advent calendar), `--ww-advent-day=<n>` (simulate a December day, separate test state), `--ww-advent-open=1,4,12` (open doors), `--ww-update-feed=<url>` (read another release feed), `--ww-update-force` (download the update although this is not an installed Windows copy).

## Claude usage

"Snowfall follows Claude usage" (experimental, under "Automatic" in the settings) works as on macOS: the app reads `%USERPROFILE%\.claude\winterwunder-usage.json`, which the Claude Code status line has to write (see "Claude usage" in the main README). Debug flag: `--ww-usage-file=<path>`. The code is in `src/usage.js`.

## System load

"Snowfall follows system load" works as on macOS (see "System load" in the main README). Debug flag: `--ww-load-test=<percent>`. The code is in `src/load.js`.

## Automatic updates

The app reads the release feed `latest.json` from the project page (see "Publishing a version" in the main README) 15 seconds after start and every 6 hours. An installed copy downloads the setup for its architecture in the background, verifies its SHA-256 against the feed and then offers "Install version … and restart" in the tray menu, the quick panel and the settings; the setup runs silently and starts the new version. A portable copy cannot replace itself and gets a link to the download page. "Download updates automatically" in the settings switches the background download off, "Check for updates" checks at once. The code is in `src/updater.js`.

## How it works

- `src/main.js` – one transparent, click-through, always-on-top window per display; tray, quick panel (`src/quick.html`), settings window, global shortcuts, settings persistence (`%APPDATA%/WinterWunder/settings.json`).
- `src/win32.js` – Win32 calls via [koffi](https://koffi.dev): `EnumWindows` (front-to-back order), `DwmGetWindowAttribute` for the visible frame and cloaking (other virtual desktops), `GetAsyncKeyState` for the shovel keys. No extra permissions are needed.
- `src/decostore.js` – saves placed decorations and light strings to `%APPDATA%/WinterWunder/decorations.json` and puts them back after a restart (also when the overlays are rebuilt after a display change). Window handles survive a restart of WinterWunder; after a reboot, decorations go to the window of the same app (executable and window class) whose size and position fit best as soon as one appears, and wait up to two weeks for it. `npm test` runs its tests. Demo mode neither reads nor writes the file.
- `src/overlay.js` – canvas renderer and simulation per display (snow height maps per window edge and for the taskbar, particles, decorations, light strings, Santa).
- `src/settings.html`, `src/settings.js` – settings window: areas in a sidebar, search across all areas, light and dark like Windows.
- `src/calendar.html` – advent calendar window; opened doors are stored in the settings file.

## Differences from the macOS version

- Maximized windows touch the top of the screen, so snow cannot pile up on them; it falls through to the taskbar instead.
- The shovel uses Ctrl+Shift by default because tapping Alt opens menus in many Windows apps.
- Each display runs its own simulation; light strings cannot span two displays.
