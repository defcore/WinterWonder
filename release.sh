#!/bin/bash
# Creates shareable release artifacts in ./dist:
#   WinterWunder-<version>.dmg  (drag & drop installer)
#   WinterWunder-<version>-mac.zip  (plain app bundle, also used by the in-app update)
#
# Optional environment:
#   VERSION=1.1.0                                   version string (default 1.0.0)
#   SIGN_IDENTITY="Developer ID Application: ..."  real signature instead of ad-hoc
#   NOTARY_PROFILE=<keychain profile>               notarize + staple (needs SIGN_IDENTITY)
set -euo pipefail
cd "$(dirname "$0")"

export VERSION="${VERSION:-1.0.0}"
./build.sh --universal

APP="build/WinterWunder.app"
DIST="dist"
NAME="WinterWunder-${VERSION}"
mkdir -p "$DIST"
rm -f "$DIST/$NAME.dmg" "$DIST/$NAME-mac.zip"

echo "Architectures: $(lipo -archs "$APP/Contents/MacOS/WinterWunder")"

# DMG with an Applications shortcut and install notes
STAGE="$(mktemp -d)"
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
cat > "$STAGE/Read Me First.txt" <<'TXT'
WinterWunder - Christmas snow for your Mac desktop
===================================================

Install
  1. Drag WinterWunder onto the Applications folder.
  2. Open WinterWunder from Applications.

First launch (the app is not notarized by Apple)
  macOS will say it cannot verify the developer. Then:
  - Open System Settings > Privacy & Security, scroll down and click "Open Anyway", or
  - run in Terminal:  xattr -dr com.apple.quarantine /Applications/WinterWunder.app

Usage
  - The app lives in the menu bar (Christmas tree with countdown, top right).
  - Hold Option and move the mouse through the snow to shovel it.
  - Ctrl+Option+D: decoration mode (baubles, stickers, hats, light strings, snowmen, snowballs)
  - Ctrl+Option+S: snow on/off     Ctrl+Option+B: blizzard
  - Shake a window to throw the snow off.

No permissions are required.
Requires macOS 14 or later (Apple Silicon and Intel).
TXT
hdiutil create -volname "WinterWunder" -srcfolder "$STAGE" -ov -format UDZO "$DIST/$NAME.dmg" >/dev/null
rm -rf "$STAGE"

ditto -c -k --sequesterRsrc --keepParent "$APP" "$DIST/$NAME-mac.zip"

if [[ -n "${NOTARY_PROFILE:-}" && -n "${SIGN_IDENTITY:-}" ]]; then
  codesign --force --sign "$SIGN_IDENTITY" "$DIST/$NAME.dmg"
  xcrun notarytool submit "$DIST/$NAME.dmg" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$DIST/$NAME.dmg"
fi

shasum -a 256 "$DIST/$NAME.dmg" "$DIST/$NAME-mac.zip"
ls -lh "$DIST"
