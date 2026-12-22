#!/bin/bash
# Builds WinterWunder.app into ./build
#   ./build.sh              release build for this Mac's architecture
#   ./build.sh --universal  release build for Apple Silicon + Intel
set -euo pipefail
cd "$(dirname "$0")"

VERSION="${VERSION:-1.0.0}"
BUILD_NUMBER="${BUILD_NUMBER:-1}"

ARCH_FLAGS=()
if [[ "${1:-}" == "--universal" ]]; then
  ARCH_FLAGS=(--arch arm64 --arch x86_64)
fi

# App icon (rendered once, then reused)
ICNS="Resources/AppIcon.icns"
if [[ ! -f "$ICNS" ]]; then
  TMP="$(mktemp -d)"
  swift scripts/make-icon.swift "$TMP/icon.png" >/dev/null
  ICONSET="$TMP/AppIcon.iconset"
  mkdir -p "$ICONSET"
  for s in 16 32 128 256 512; do
    sips -z $s $s "$TMP/icon.png" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
    sips -z $((s * 2)) $((s * 2)) "$TMP/icon.png" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
  done
  mkdir -p Resources
  iconutil -c icns "$ICONSET" -o "$ICNS"
  rm -rf "$TMP"
fi

# Language tables from i18n/strings.json and the live wallpaper page from wallpaper/
node scripts/gen-i18n.js
node scripts/gen-wallpaper.js

swift build -c release ${ARCH_FLAGS[@]+"${ARCH_FLAGS[@]}"}
BIN="$(swift build -c release ${ARCH_FLAGS[@]+"${ARCH_FLAGS[@]}"} --show-bin-path)/WinterWunder"

APP="build/WinterWunder.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/WinterWunder"
cp "$ICNS" "$APP/Contents/Resources/AppIcon.icns"
cp -R wallpaper/thumbs "$APP/Contents/Resources/thumbs"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>WinterWunder</string>
  <key>CFBundleDisplayName</key><string>WinterWunder</string>
  <key>CFBundleIdentifier</key><string>eu.infominds.winterwunder</string>
  <key>CFBundleExecutable</key><string>WinterWunder</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundleVersion</key><string>${BUILD_NUMBER}</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSUIElement</key><true/>
  <key>LSApplicationCategoryType</key><string>public.app-category.entertainment</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>Frohe Weihnachten!</string>
</dict>
</plist>
PLIST

# Use a real identity when SIGN_IDENTITY is set (e.g. "Developer ID Application: ..."), otherwise ad-hoc.
if [[ -n "${SIGN_IDENTITY:-}" ]]; then
  codesign --force --options runtime --timestamp --sign "$SIGN_IDENTITY" "$APP"
else
  # Ad-hoc signatures change with every build, and macOS keys the Accessibility permission to the
  # signature's designated requirement. Pin that requirement to the bundle identifier so an update
  # keeps the permission instead of silently losing it.
  codesign --force --sign - -r="designated => identifier \"eu.infominds.winterwunder\"" "$APP"
fi
echo "Built $APP ($VERSION)"
