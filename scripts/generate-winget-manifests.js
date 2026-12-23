#!/usr/bin/env node
'use strict';

/**
 * Generates official Microsoft WinGet (Schema 1.28.0) multi-file YAML manifests
 * for SriRanjit.GlyphBook, including the exact electron-builder NSIS ProductCode UUIDv5!
 *
 * Usage:
 *   node scripts/generate-winget-manifests.js --version 1.2.0
 *   node scripts/generate-winget-manifests.js --version 1.2.0 --exe dist/GlyphBook-Setup-1.2.0.exe
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const PKG = require(path.join(ROOT, 'package.json'));

const OWNER = (PKG.glyphUpdate && PKG.glyphUpdate.owner) || 'sriranjit';
const REPO = (PKG.glyphUpdate && PKG.glyphUpdate.repo) || 'glyph';
const APP_ID = (PKG.build && PKG.build.appId) || 'com.sriranjit.glyphbook';
const PKG_ID = 'SriRanjit.GlyphBook';
const SCHEMA_VER = '1.28.0';

function computeElectronBuilderNsisGuid(appId) {
  // Exact UUIDv5 algorithm used by electron-builder NsisTarget (namespace 50e065bc-3134-11e6-9bab-38c9862bdaf3)
  const nsHex = '50e065bc313411e69bab38c9862bdaf3';
  const nsBuf = Buffer.from(nsHex, 'hex');
  const hash = crypto.createHash('sha1').update(nsBuf).update(Buffer.from(String(appId), 'utf8')).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50; // version 5
  hash[8] = (hash[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function parseArgs(argv) {
  const out = {
    version: String(PKG.version || '1.2.0').replace(/^v/i, ''),
    exe: '',
    url: '',
    sha256: '',
    releaseDate: '',
    outRoot: path.join(ROOT, 'winget', 'manifests')
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if ((a === '--version' || a === '-v') && argv[i + 1]) out.version = argv[++i].replace(/^v/i, '');
    else if (a === '--exe' && argv[i + 1]) out.exe = path.resolve(argv[++i]);
    else if (a === '--url' && argv[i + 1]) out.url = argv[++i];
    else if (a === '--sha256' && argv[i + 1]) out.sha256 = argv[++i].toUpperCase();
    else if (a === '--date' && argv[i + 1]) out.releaseDate = argv[++i];
    else if (a === '--out' && argv[i + 1]) out.outRoot = path.resolve(argv[++i]);
  }
  return out;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex').toUpperCase();
}

async function resolveFromGitHubRelease(version) {
  const tag = `v${version}`;
  const apiUrl = `https://api.github.com/repos/${OWNER}/${REPO}/releases/tags/${tag}`;
  const res = await fetch(apiUrl, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'GlyphBook-WinGet-Gen' } });
  if (!res.ok) throw new Error(`GitHub Release ${tag} not found (HTTP ${res.status})`);
  const rel = await res.json();
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const setupAsset =
    assets.find((a) => /GlyphBook-Setup-.*\.exe$/i.test(a.name || '')) ||
    assets.find((a) => /setup.*\.exe$/i.test(a.name || '')) ||
    assets.find((a) => /\.exe$/i.test(a.name || ''));
  if (!setupAsset || !setupAsset.browser_download_url) {
    throw new Error(`No Windows Setup .exe asset found on release ${tag}`);
  }
  console.log(`Downloading ${setupAsset.name} to compute exact SHA-256...`);
  const dl = await fetch(setupAsset.browser_download_url, { redirect: 'follow' });
  if (!dl.ok) throw new Error(`Failed downloading installer (HTTP ${dl.status})`);
  const buf = Buffer.from(await dl.arrayBuffer());
  const sha = crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
  const date = (rel.published_at || new Date().toISOString()).slice(0, 10);
  return { url: setupAsset.browser_download_url, sha256: sha, releaseDate: date, assetName: setupAsset.name };
}

async function main() {
  const args = parseArgs(process.argv);
  const tag = `v${args.version}`;
  let installerUrl = args.url || `https://github.com/${OWNER}/${REPO}/releases/download/${tag}/GlyphBook-Setup-${args.version}.exe`;
  let installerSha256 = args.sha256;
  let releaseDate = args.releaseDate || new Date().toISOString().slice(0, 10);
  const productCode = computeElectronBuilderNsisGuid(APP_ID);

  if (args.exe) {
    if (!fs.existsSync(args.exe)) throw new Error(`Installer not found: ${args.exe}`);
    installerSha256 = sha256File(args.exe);
  } else if (!installerSha256) {
    const info = await resolveFromGitHubRelease(args.version);
    installerUrl = info.url;
    installerSha256 = info.sha256;
    if (!args.releaseDate) releaseDate = info.releaseDate;
  }

  const outDir = path.join(args.outRoot, 's', 'SriRanjit', 'GlyphBook', args.version);
  fs.mkdirSync(outDir, { recursive: true });

  const versionYaml = `# Created with GlyphBook WinGet manifest generator
# yaml-language-server: $schema=https://aka.ms/winget-manifest.version.${SCHEMA_VER}.schema.json

PackageIdentifier: ${PKG_ID}
PackageVersion: ${args.version}
DefaultLocale: en-US
ManifestType: version
ManifestVersion: ${SCHEMA_VER}
`;

  const installerYaml = `# Created with GlyphBook WinGet manifest generator
# yaml-language-server: $schema=https://aka.ms/winget-manifest.installer.${SCHEMA_VER}.schema.json

PackageIdentifier: ${PKG_ID}
PackageVersion: ${args.version}
InstallerType: nullsoft
Scope: user
UpgradeBehavior: install
ProductCode: ${productCode}
ReleaseDate: ${releaseDate}
Installers:
- Architecture: x64
  InstallerUrl: ${installerUrl}
  InstallerSha256: ${installerSha256}
ManifestType: installer
ManifestVersion: ${SCHEMA_VER}
`;

  const localeYaml = `# Created with GlyphBook WinGet manifest generator
# yaml-language-server: $schema=https://aka.ms/winget-manifest.defaultLocale.${SCHEMA_VER}.schema.json

PackageIdentifier: ${PKG_ID}
PackageVersion: ${args.version}
PackageLocale: en-US
Publisher: Sri Ranjit M
PublisherUrl: https://github.com/${OWNER}
PublisherSupportUrl: https://github.com/${OWNER}/${REPO}/issues
Author: Sri Ranjit M
PackageName: GlyphBook
PackageUrl: https://${OWNER}.github.io/${REPO}
License: MIT
LicenseUrl: https://github.com/${OWNER}/${REPO}/blob/main/LICENSE
Copyright: Copyright (c) 2026 Sri Ranjit M
ShortDescription: Modern desktop workspace for text, Markdown, code, Excel, Draw & live sync
Description: |-
  GlyphBook is a fast, crash-proof desktop workspace combining plain text, Rich Text, Markdown with live Mermaid diagrams, HTML preview, code syntax highlighting, a Google Sheets-style Excel (.xlsx/.csv) viewer & editor, pure-vector Draw & Charts Studio, .eml and winmail.dat email viewers, AES-256-GCM password/PIN file vault, floating sticky notes, calendar reminders, diff checker, and encrypted Desktop-to-Mobile Live Sync.
Moniker: glyphbook
Tags:
- editor
- text-editor
- markdown
- notes
- spreadsheet
- excel
- drawing
- sticky-notes
- productivity
ReleaseNotesUrl: https://github.com/${OWNER}/${REPO}/releases/tag/${tag}
ManifestType: defaultLocale
ManifestVersion: ${SCHEMA_VER}
`;

  fs.writeFileSync(path.join(outDir, `${PKG_ID}.yaml`), versionYaml, 'utf8');
  fs.writeFileSync(path.join(outDir, `${PKG_ID}.installer.yaml`), installerYaml, 'utf8');
  fs.writeFileSync(path.join(outDir, `${PKG_ID}.locale.en-US.yaml`), localeYaml, 'utf8');

  console.log(`Generated WinGet ${SCHEMA_VER} manifests in: ${outDir}`);
  console.log(`  PackageIdentifier : ${PKG_ID}`);
  console.log(`  PackageVersion    : ${args.version}`);
  console.log(`  ProductCode       : ${productCode}`);
  console.log(`  InstallerUrl      : ${installerUrl}`);
  console.log(`  InstallerSha256   : ${installerSha256}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
