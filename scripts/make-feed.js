#!/usr/bin/env node
'use strict';
/*
 * Writes the release feed docs/latest.json for a built version:
 *   node scripts/make-feed.js 1.5.0
 * The landing page and the update check of both apps read this file from the project page,
 * so the newest version is whatever the published feed names. Each file entry carries the
 * download URL on the GitHub release and the SHA-256 the apps verify before installing.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const REPO = 'defcore/WinterWonder';
const root = path.join(__dirname, '..');
const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('usage: node scripts/make-feed.js <version>   (e.g. 1.5.0)');
  process.exit(1);
}

/** Feed key -> built file, relative to the repository root. */
const FILES = {
  macDmg: `dist/WinterWunder-${version}.dmg`,
  macZip: `dist/WinterWunder-${version}-mac.zip`,
  winSetupX64: `windows/dist/WinterWunder-Setup-${version}-x64.exe`,
  winSetupArm64: `windows/dist/WinterWunder-Setup-${version}-arm64.exe`,
  winPortableX64: `windows/dist/WinterWunder-${version}-x64-portable.zip`,
  winPortableArm64: `windows/dist/WinterWunder-${version}-arm64-portable.zip`,
};

const files = {};
for (const [key, rel] of Object.entries(FILES)) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    console.error(`missing ${rel} (build the release first)`);
    process.exit(1);
  }
  const name = path.basename(file);
  files[key] = {
    name,
    url: `https://github.com/${REPO}/releases/download/v${version}/${name}`,
    size: fs.statSync(file).size,
    sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
  };
}

const feed = {
  version,
  published: new Date().toISOString().slice(0, 10),
  notes: `https://github.com/${REPO}/releases/tag/v${version}`,
  files,
};

if (process.argv.includes('--paths')) {
  // Used by publish.sh: the files to upload, one per line.
  console.log(Object.values(FILES).join('\n'));
} else {
  fs.writeFileSync(path.join(root, 'docs', 'latest.json'), JSON.stringify(feed, null, 2) + '\n');
  console.log(`docs/latest.json: version ${version}, ${Object.keys(files).length} files`);
}
