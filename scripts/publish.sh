#!/bin/bash
# Publishes a built version: a GitHub release with all installers, then the release feed
# (docs/latest.json) that the landing page and the update check of both apps read.
# Pushing the feed is what makes the version "the newest": the page offers it and
# installed apps update to it.
#
#   VERSION=1.5.0 ./release.sh                 # macOS: dist/*.dmg, dist/*-mac.zip
#   (cd windows && npm version 1.5.0 --no-git-tag-version && npm run dist)
#   scripts/publish.sh 1.5.0 [notes.md]        # release notes file is optional
#
# Needs the GitHub CLI (gh) with write access and a clean working tree on main.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="${1:-}"
NOTES="${2:-}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "usage: scripts/publish.sh <version> [notes.md]"; exit 1; }
TAG="v$VERSION"

[[ "$(git branch --show-current)" == "main" ]] || { echo "not on main"; exit 1; }
[[ -z "$(git status --porcelain)" ]] || { echo "working tree is not clean, commit first"; exit 1; }
WIN_VERSION="$(node -p "require('./windows/package.json').version")"
[[ "$WIN_VERSION" == "$VERSION" ]] || { echo "windows/package.json is version $WIN_VERSION, not $VERSION"; exit 1; }
if gh release view "$TAG" >/dev/null 2>&1; then echo "release $TAG already exists"; exit 1; fi

# All six files must exist; the list comes from the feed generator so both stay in sync.
FILES=()
while IFS= read -r f; do FILES+=("$f"); done < <(node scripts/make-feed.js "$VERSION" --paths)

git push origin main
if [[ -n "$NOTES" ]]; then
  gh release create "$TAG" "${FILES[@]}" --target main --title "WinterWunder $VERSION" --notes-file "$NOTES"
else
  gh release create "$TAG" "${FILES[@]}" --target main --title "WinterWunder $VERSION" --generate-notes
fi

# Only now announce the version: the downloads exist, so page and apps may point to them.
node scripts/make-feed.js "$VERSION"
git add docs/latest.json
git commit -m "Release $VERSION"
git push origin main
echo "Published $TAG. The page and the update check pick it up within a few minutes."
