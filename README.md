# WinterWunder

A playful Christmas overlay for macOS (a Windows port lives in [`windows/`](windows/README.md)). Snow falls across the desktop, piles up on top of windows and along the bottom of every screen, and can be shoveled away with the mouse. Decorate windows with baubles, stickers, Santa hats, snowmen and glowing light strings.

## Build & run

Requirements: macOS 14+, Xcode command line tools (Swift 5.9+).

```bash
./build.sh
open build/WinterWunder.app
```

The app lives in the menu bar (🎄 with a countdown to Christmas Eve). Click it to open the quick panel (tiles for snowfall, decorating, the advent calendar, blizzard, Santa, the plow and more); "All settings …" there opens the window with every option: seven areas in a sidebar, a search across all of them and pictures to pick the wallpaper scene.

## Release

```bash
./release.sh                 # VERSION=1.1.0 ./release.sh for another version
```

Creates `dist/WinterWunder-<version>.dmg` (drag & drop installer with install notes) and `dist/WinterWunder-<version>-mac.zip` (also the file the in-app update downloads). Both contain a universal app (Apple Silicon + Intel, macOS 14+).

The app is signed ad-hoc and not notarized, so on first launch macOS asks to confirm it: *System Settings → Privacy & Security → Open Anyway*, or `xattr -dr com.apple.quarantine /Applications/WinterWunder.app`. With a Developer ID certificate the script can sign and notarize instead:

```bash
SIGN_IDENTITY="Developer ID Application: <Team>" NOTARY_PROFILE=<notarytool keychain profile> ./release.sh
```

The app icon is rendered by `scripts/make-icon.swift` into `Resources/AppIcon.icns` (delete the file to regenerate it).

### Publishing a version

The landing page (`docs/`, served by GitHub Pages at <https://defcore.github.io/WinterWonder/>) and the update check of both apps read one file: `docs/latest.json`, the release feed. It names the newest version and, for every download, the URL on the GitHub release and its SHA-256. Whatever the published feed names is "the newest version".

```bash
VERSION=1.5.0 ./release.sh                                              # macOS files into ./dist
(cd windows && npm version 1.5.0 --no-git-tag-version && npm run dist)  # Windows files into ./windows/dist
git commit -am "Version 1.5.0"
scripts/publish.sh 1.5.0 notes.md                                       # notes file is optional
```

`scripts/publish.sh` creates the GitHub release `v<version>` with all six files, then writes the feed (`scripts/make-feed.js`), commits it and pushes. A few minutes later the page offers the new version and installed apps pick it up.

### Automatic updates

The app checks the feed 15 seconds after launch and every 6 hours. With "Download updates automatically" on (default) a newer version is downloaded in the background, verified against the SHA-256 from the feed and unpacked; a bubble, a ⬆️ in the menu bar and an orange button in the quick panel then offer "Install version … and restart". One click swaps the app bundle and relaunches. With the setting off, the same button appears and downloads first. "Check for updates" in the settings checks at once.

A copy that cannot replace itself (opened from the disk image, or in a folder the user may not write to) gets a button that opens the download page instead. Versions before 1.5.0 have no update check and must be updated by hand once.

### Claude usage

**Experimental:** this feature sits under "Automatic" in the settings, marked as experimental, because the usage numbers do not arrive reliably yet (they depend on the Claude Code status line running and receiving `rate_limits`).

With "Snowfall follows Claude usage" on, the snowfall follows how much of your Claude subscription limit is used: the 5-hour window, the weekly window or the fuller of the two. The settings choose the direction (more snow the more is used, or the more is left), the snowfall at both ends of the scale and whether a blizzard starts when usage passes 90 %. Without usage data the normal "How much" slider applies.

The numbers come from Claude Code: it passes `rate_limits` to the [status line](https://code.claude.com/docs/en/statusline) command, and the app reads them from `~/.claude/winterwunder-usage.json`. So the status line has to save them there. Claude Code only provides them for claude.ai subscriptions (Pro, Max, Ultra) and only while a session runs; a window whose reset time has passed counts as empty.

No status line yet: use `scripts/claude-usage-statusline.sh` (needs `jq`), which saves the numbers and prints a short usage line. In `~/.claude/settings.json`:

```json
{ "statusLine": { "type": "command", "command": "/path/to/WinterWunder/scripts/claude-usage-statusline.sh" } }
```

Already have a status line: let it save the `rate_limits` part of its stdin JSON. In a shell script:

```bash
input=$(cat)   # the JSON Claude Code sends
f="$HOME/.claude/winterwunder-usage.json"
printf '%s' "$input" | jq -e -c 'select(.rate_limits) | {rate_limits}' > "$f.tmp" && mv "$f.tmp" "$f"
```

On Windows the file is `%USERPROFILE%\.claude\winterwunder-usage.json`. Test without Claude Code by writing the file by hand, or point the app to another file with `-WWUsageFile <path>` (macOS) or `--ww-usage-file=<path>` (Windows):

```json
{ "rate_limits": { "five_hour": { "used_percentage": 80, "resets_at": 1900000000 }, "seven_day": { "used_percentage": 30, "resets_at": 1900000000 } } }
```

### System load

With "Snowfall follows system load" on, the snowfall follows how busy the computer is: the processor (all cores together), the memory in use, or the higher of the two. As with Claude usage, the settings choose the snowfall at both ends of the scale and whether a blizzard starts at 90 % (it can start again after the load fell below 75 %). The load is sampled every 2 seconds and smoothed, so the snowfall changes gently. No setup is needed.

With both drivers on (Claude usage and system load), the one asking for more snow wins. Debug: `-WWLoadTest <percent>` (macOS) or `--ww-load-test=<percent>` (Windows) reports a fixed load.

## Features

- **Snow** – falling flakes (soft dots and crystal flakes), wind and gusts, blizzard mode.
- **Snow piles** – snow lands on the visible top edges of windows (parts covered by other windows are excluded) and on the bottom of each screen. Piles slide (angle of repose), spill off window edges, melt slowly and move with their window. While a window is in native macOS full screen, no snow falls on that screen and none lies on the top edge of the window; snow already on the ground stays (macOS app).
- **Snow stays outside windows** – windows are solid for snow: flakes blown sideways bounce off window edges and slide down instead of drifting over the content (setting "Keep snow outside windows", on by default).
- **Shake it off** – shaking a window back and forth throws the snow off; closing a window drops its snow.
- **Shovel** – hold ⌥ Option (configurable) and move the mouse through the snow. Shoveled snow flies and lands somewhere else.
- **Mouse wind** – fast mouse movements blow flakes around.
- **Decoration mode** (⌃⌥D or the "Dekorieren" button) – toolbar with:
  - baubles (6 colors) that swing on a pendulum when windows move or the mouse brushes past,
  - emoji stickers, Santa hats, snowmen whose eyes follow the mouse,
  - light strings: drag between windows and/or screen edges; they sag, bounce and snap when stretched too far,
  - snowballs that splat on the screen, shovel and eraser.
- **Light modes** – steady, twinkle, chase, pulse, disco and "loose connection", with palettes and brightness/speed.
- **Santa** – flies across the screen now and then with Rudolph, says something silly and drops presents that land on windows. Open them in decoration mode for a surprise.
- **Snowplow** – now and then (when the ground has snow) a snowplow with a flashing beacon drives along the bottom of a screen, scrapes the ground clean, pushes a berm of snow off the screen and spreads salt. The driver changes every time. Frequency in the settings, or call it with ⌃⌥P.
- **Advent calendar** – 24 doors (Advent tile in the quick panel), one per December day: new stickers for decoration mode, jokes and effects (golden snow, cookie rain, shooting stars, giant flakes, a light garland in disco mode, confetti, Santa, the snowplow) and a finale on the 24th. Missed doors can be opened later, opened ones replayed. A 🚪 in the menu bar and a daily bubble remind you while today's door is closed. The doors are defined in `i18n/strings.json` (`advent`).
- **Claude usage (experimental)** – optionally the snowfall follows how much of your Claude subscription limit is used or left (see "Claude usage" above).
- **System load** – optionally the snowfall follows the processor or memory load: the busier the computer, the more snow (see "System load" above).
- **Live wallpaper** (settings → Wallpaper, off by default) – replaces the desktop picture with an animated scene that adapts to the desktop icons: trees (corals underwater) grow where folders and shortcuts are, grow or sink back when icons are added, moved or removed, and everything else keeps clear of them. Winter: ski slope with skiers and a chairlift (built where there are the fewest icons), skating on a frozen lake, Christmas village, sledding hill with snowmen and a snowball fight, winter forest where deer, foxes and hares leave tracks, Christmas market with a carousel, steam railway with tunnels under the forests, Antarctic floe with penguins, northern lights over an igloo with a husky team (seen from the side), Santa's workshop with elves and a sleigh that takes off (most often on Christmas Eve), ice stock sport and ice fishing, old town houses where lights go on and off and people move behind the windows while old-timers drive past (a house under an icon grows tall enough to carry it on a plain wall), a snowy town on a hillside, a mountain refuge with a hiker who walks up and goes in, a mountain pass with cars whose lights sweep over the snow. Autumn: a town of colourful houses with drifting leaves. Summer: sea and beach (the sea lies on the side with fewer icons), forest with a clearing, flower meadow, farm with pasture and tractor, underwater world. "Size around the icons" makes the scenery around each icon smaller or larger (default as is), and "Join nearby icons" (on by default) lets the scenery of icons close to each other grow into one patch. "Keep icon names clear" (off by default) lets the scenery grow only under the icon pictures and keeps the plain background under the names, so that they stay readable on bright scenery. The option "A different scene every day" picks a random scene at local midnight (the same one on every screen, never yesterday's). The light follows the time of day (sun position from the clock and time zone): sunrise, day, sunset, night with glowing lamps, windows and fireflies, or a fixed time of day. See "Live wallpaper" below.
- **Languages** – German, English and Italian; follows the system language (fallback English) or can be chosen in the settings. All texts live in `i18n/strings.json` and are generated into Swift and JavaScript by `scripts/gen-i18n.js` (run automatically by the builds).
- **Extras** – automatic Santa hats on all windows, optional sounds and speech, Christmas countdown in the menu bar, launch at login, 30/60 FPS.

## Shortcuts

| Shortcut | Action |
| --- | --- |
| ⌃⌥D | Toggle decoration mode |
| ⌃⌥S | Toggle snowfall |
| ⌃⌥B | Blizzard |
| ⌃⌥P | Call the snowplow |
| Esc | Leave decoration mode |

## How it works

- One transparent, click-through `NSWindow` per screen (level above the menu bar, joins all Spaces) hosts a SpriteKit scene.
- Window geometry comes from `CGWindowListCopyWindowInfo` (bounds only, so no Screen Recording permission is needed). Window occlusion is computed from the front-to-back order.
- `SnowWorld` holds a height map per window top edge and per screen bottom and runs the shared simulation once per frame; each `OverlayScene` renders its own screen.
- Decorations are anchored to a window (offset from its top-left/top-right corner) or to a fixed screen point.
- Placed decorations and light strings are saved to `~/Library/Application Support/WinterWunder/decorations.json` (every few seconds and on quit) and come back after a restart. Window numbers survive a restart of WinterWunder, so decorations return to the same window while it stays open. After a reboot, or when the window's app was restarted, they go to the window of the same app whose size and position fit best as soon as one appears, and wait up to two weeks for it. Splats, presents and automatic hats are not saved. `-WWDecorationsFile <path>` uses another file; `-WWDemo` neither reads nor writes it.
- Global hot keys use Carbon `RegisterEventHotKey`; modifier state for the shovel is polled via `NSEvent.modifierFlags`. No Accessibility permission is required.

## Live wallpaper

- The scenes are plain canvas JavaScript in `wallpaper/` (`engine.js` runs a scene, `forest.js` has the trees, tracks and people, `houses.js` windows with lights and inhabitants, passers-by, mountains and lamp light for scenes seen from the side, `hilltown.js` the town shared by the `hillside` and `autumn` scenes, `scenes/*.js` one file per scene). `scripts/gen-wallpaper.js` bundles them into `windows/src/wallpaper.generated.js` and `Sources/WinterWunder/Wallpaper.generated.swift`, and copies the scene pictures to `windows/src/thumbs` (run by `build.sh` and `npm start` / `npm run dist`). Open `wallpaper/preview.html?scene=ski&time=night` in a browser to work on a scene with fake icons (`scale=1.5` and `merge=0` set the icon shape, `layout=grid` spreads the icons like large Finder icons). `daylight.js` computes the sun's elevation and the lighting; a scene may add a `lights(time, level)` pass for things that glow in the dark. The landing page (`docs/index.html`) runs the same bundle (`docs/wallpaper.js`) as an interactive demo.
- A new scene is one file in `wallpaper/scenes/` that calls `WW.scene(id, factory)`, plus its name in `i18n/strings.json` (`wallpaper.<id>`), `WallpaperScene` with its scene lists (Swift), `WALLPAPER_SCENES` and the scene list (`data-scenes`) in `settings.html` (Windows), a 400×250 picture `wallpaper/thumbs/<id>.jpg` for the settings window (a screenshot of `preview.html?icons=0`), and the demo list in `docs/index.html`.
- **macOS**: one borderless window per screen at desktop level + 1 (above the desktop picture, below the Finder icons, all Spaces, click-through) with a `WKWebView`. Icon positions come from Finder through the Accessibility API, which needs the Accessibility permission (asked for when a scene is picked; without it the scene runs without forests). Builds are ad-hoc signed, so macOS may ask again after an update.
- **Windows**: one window per display is placed behind the desktop icons: on Windows 11 24H2 and later as a layered child of `Progman` right below the icon view, on older versions inside the `WorkerW` that Progman creates behind the icons. Icon positions are read from the desktop list view (`SysListView32`) every 1.5 s. Turning the scene off makes Explorer repaint the normal wallpaper.

## Developer options

```bash
open build/WinterWunder.app --args -WWDemo YES                 # place sample decorations, start a blizzard, call Santa
open build/WinterWunder.app --args -WWSnapshotDir /some/dir    # after 40 s write overlay PNGs + report.txt
                                                               #   (-WWSnapshotDelay <s>, -WWSnapshotCount <n> for a series)
open build/WinterWunder.app --args -WWAdventDay 24 -WWAdventShow YES   # simulate December 24 and open the calendar (separate test state)
build/WinterWunder.app/Contents/MacOS/WinterWunder -WWUpdateFeed file:///path/latest.json -WWUpdateInstall YES   # read another release feed, install without the click
open build/WinterWunder.app --args -WWAdventDay 24 -WWAdventOpen 1,4,12 # open doors to watch their effects
open build/WinterWunder.app --args -WWPlowTest YES             # cover the ground with snow and send the plow (-WWPlowScreen <i>)
```

## Limitations

- After a reboot, decorations find their window again only by app, size and position (window titles would need the Screen Recording permission), so with several similar windows of one app they can land on a different one.
- Decorations and light strings are drawn in front of all windows; snow piles and decorations on windows hide when another window covers them.
