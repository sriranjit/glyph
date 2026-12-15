#!/usr/bin/env node
'use strict';

/**
 * Glyph Same-Version Hot Patch Builder (Option A)
 *
 * Usage:
 *   node scripts/build-patch.js --patch 1 --notes "Fixed XYZ & improved ABC"
 *   node scripts/build-patch.js --patch 2 --full-installer --notes "Includes main.js changes"
 *
 * Outputs into dist/:
 *   - patch-bundle.json    (renderer/styles/html payload, ~100-350 KB)
 *   - patch-manifest.json  (metadata + SHA-256 hash read by Glyph's Check for Updates)
 *
 * Attach both files to the existing GitHub Release (e.g. v1.0.5) so existing users receive
 * instant in-app updates within the same version without reinstalling .deb/.exe!
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const PKG = require(path.join(ROOT, 'package.json'));

function parseArgs(argv) {
  const out = { patch: 1, mobilePatch: null, notes: '', requiresFullInstaller: false, outDir: path.join(ROOT, 'dist') };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if ((a === '--patch' || a === '-p') && argv[i + 1]) {
      out.patch = Math.max(1, parseInt(argv[++i], 10) || 1);
    } else if (a === '--mobile-patch' && argv[i + 1]) {
      out.mobilePatch = Math.max(0, parseInt(argv[++i], 10) || 0);
    } else if ((a === '--notes' || a === '-n') && argv[i + 1]) {
      out.notes = argv[++i];
    } else if (a === '--full-installer') {
      out.requiresFullInstaller = true;
    } else if ((a === '--out' || a === '-o') && argv[i + 1]) {
      out.outDir = path.resolve(argv[++i]);
    }
  }
  return out;
}

function collectFiles(baseDir, relPrefix, outMap) {
  if (!fs.existsSync(baseDir)) return;
  for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
    const abs = path.join(baseDir, entry.name);
    const rel = `${relPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      collectFiles(abs, rel, outMap);
    } else if (entry.isFile() && /\.(js|css|html|svg|json)$/i.test(entry.name)) {
      outMap[rel] = fs.readFileSync(abs, 'utf8');
    }
  }
}

function main() {
  const args = parseArgs(process.argv);
  const version = String(PKG.version || '1.0.0');
  const files = {};

  for (const rootHtml of ['index.html', 'sticky.html']) {
    const abs = path.join(ROOT, 'src', rootHtml);
    if (fs.existsSync(abs)) {
      files[`src/${rootHtml}`] = fs.readFileSync(abs, 'utf8');
    }
  }
  collectFiles(path.join(ROOT, 'src', 'renderer'), 'src/renderer', files);
  collectFiles(path.join(ROOT, 'src', 'styles'), 'src/styles', files);

  const bundle = {
    version,
    patch: args.patch,
    releasedAt: new Date().toISOString(),
    notes: args.notes || `Glyph v${version} Patch ${args.patch}`,
    files
  };

  fs.mkdirSync(args.outDir, { recursive: true });
  const bundleBuf = Buffer.from(JSON.stringify(bundle), 'utf8');
  const bundleSha256 = crypto.createHash('sha256').update(bundleBuf).digest('hex');

  const bundlePath = path.join(args.outDir, 'patch-bundle.json');
  const manifestPath = path.join(args.outDir, 'patch-manifest.json');

  fs.writeFileSync(bundlePath, bundleBuf);

  const manifest = {
    version,
    patch: args.patch,
    ...(args.mobilePatch !== null ? { mobilePatch: args.mobilePatch } : {}),
    releasedAt: bundle.releasedAt,
    notes: bundle.notes,
    requiresFullInstaller: Boolean(args.requiresFullInstaller),
    bundleName: 'patch-bundle.json',
    bundleSha256,
    bundleSize: bundleBuf.length,
    fileCount: Object.keys(files).length
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log(`Built Glyph v${version} Patch ${args.patch}:`);
  console.log(`  Bundle:   ${bundlePath} (${(bundleBuf.length / 1024).toFixed(1)} KB, ${manifest.fileCount} files)`);
  console.log(`  SHA-256:  ${bundleSha256}`);
  console.log(`  Manifest: ${manifestPath}`);
}

main();
