'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ALLOWED_PATCH_FILE_RE =
  /^src\/(index\.html|sticky\.html|(?:renderer|styles)\/[a-zA-Z0-9._/-]+\.(?:js|css|html|svg|json))$/;

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256String(str) {
  return crypto.createHash('sha256').update(Buffer.from(String(str), 'utf8')).digest('hex');
}

function sanitizeRelPath(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.includes('\0') || norm.includes('..')) return null;
  if (!ALLOWED_PATCH_FILE_RE.test(norm)) return null;
  return norm;
}

function copyTreeSync(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const s = path.join(srcDir, entry.name);
    const d = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      // Skip unnecessary main-process modules if any subdirs appear; mirror renderer/styles/vendor cleanly
      copyTreeSync(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

function rmDirSafe(dirPath) {
  try {
    if (fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
    }
  } catch {}
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function createHotPatchManager({ userDataDir, appVersion, bundledSrcDir, logFn }) {
  const patchesRoot = path.join(userDataDir, 'patches');
  const activeVersionDir = path.join(patchesRoot, String(appVersion));
  const metaPath = path.join(activeVersionDir, 'patch-meta.json');
  const log = typeof logFn === 'function' ? logFn : () => {};

  let activePatch = null; // { patch, srcDir, installedAt, notes, bundleSha256 }

  function pruneOldVersions() {
    try {
      if (!fs.existsSync(patchesRoot)) return;
      for (const entry of fs.readdirSync(patchesRoot)) {
        if (entry !== String(appVersion)) {
          rmDirSafe(path.join(patchesRoot, entry));
        }
      }
    } catch {}
  }

  function validateMetaAndFiles(meta) {
    if (!meta || typeof meta !== 'object') return false;
    if (String(meta.version || '') !== String(appVersion)) return false;
    const patchNum = Number(meta.patch) || 0;
    if (patchNum <= 0) return false;
    if ((Number(meta.bootFailures) || 0) >= 2) return false;

    const indexFile = path.join(activeVersionDir, 'src', 'index.html');
    if (!fs.existsSync(indexFile)) return false;

    const filesMap = meta.files && typeof meta.files === 'object' ? meta.files : {};
    const keys = Object.keys(filesMap);
    if (!keys.length) return false;

    for (const rel of keys) {
      const clean = sanitizeRelPath(rel);
      if (!clean) return false;
      const fullPath = path.join(activeVersionDir, clean);
      const resolved = path.resolve(fullPath);
      if (!resolved.startsWith(path.resolve(activeVersionDir) + path.sep)) return false;
      if (!fs.existsSync(resolved)) return false;
      const expected = String(filesMap[rel] || '').toLowerCase();
      if (!expected || expected.length !== 64) return false;
      const actual = sha256Buffer(fs.readFileSync(resolved));
      if (actual !== expected) return false;
    }
    return true;
  }

  function init() {
    pruneOldVersions();
    activePatch = null;
    const meta = readJsonSafe(metaPath);
    if (!meta) return null;

    if (!validateMetaAndFiles(meta)) {
      log(`Hot-patch validation failed for v${appVersion} (patch ${meta.patch}, bootFailures=${meta.bootFailures || 0}) — rolling back to base build.`);
      rmDirSafe(activeVersionDir);
      return null;
    }

    // Arm crash-guard counter; cleared once mainWindow finishes loading successfully
    try {
      meta.bootFailures = (Number(meta.bootFailures) || 0) + 1;
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
    } catch {}

    activePatch = {
      version: String(appVersion),
      patch: Number(meta.patch) || 0,
      srcDir: path.join(activeVersionDir, 'src'),
      installedAt: meta.installedAt || '',
      notes: meta.notes || '',
      bundleSha256: meta.bundleSha256 || ''
    };
    return activePatch;
  }

  function markBootSucceeded() {
    if (!activePatch) return;
    try {
      const meta = readJsonSafe(metaPath);
      if (meta && (Number(meta.bootFailures) || 0) > 0) {
        meta.bootFailures = 0;
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
      }
    } catch {}
  }

  function rollback(reason = 'manual') {
    log(`Hot-patch rollback triggered (${reason}) for v${appVersion}.`);
    activePatch = null;
    rmDirSafe(activeVersionDir);
    return { ok: true };
  }

  function getInfo() {
    // Also read disk meta in case a patch was just installed and awaits restart
    const diskMeta = readJsonSafe(metaPath);
    const pendingPatch =
      diskMeta &&
      String(diskMeta.version) === String(appVersion) &&
      Number(diskMeta.patch) > (activePatch ? activePatch.patch : 0)
        ? Number(diskMeta.patch)
        : 0;

    return {
      patchNumber: activePatch ? activePatch.patch : 0,
      pendingPatchNumber: pendingPatch,
      installedAt: activePatch ? activePatch.installedAt : '',
      notes: activePatch ? activePatch.notes : '',
      isPatched: Boolean(activePatch)
    };
  }

  function resolveRendererFile(relFromSrc) {
    const clean = String(relFromSrc || '').replace(/^\/+/, '');
    if (activePatch) {
      const candidate = path.join(activePatch.srcDir, clean);
      if (fs.existsSync(candidate)) return candidate;
    }
    return path.join(bundledSrcDir, clean);
  }

  function installBundleBuffer(bundleBuf, opts = {}) {
    const { expectedSha256 = '', expectedPatch = 0 } = opts;
    if (!Buffer.isBuffer(bundleBuf) || !bundleBuf.length) {
      return { ok: false, error: 'Downloaded patch bundle is empty.' };
    }

    const actualSha = sha256Buffer(bundleBuf);
    if (expectedSha256 && actualSha.toLowerCase() !== String(expectedSha256).trim().toLowerCase()) {
      return {
        ok: false,
        error: 'Patch integrity check failed (SHA-256 mismatch). The download was rejected for your safety.'
      };
    }

    let bundle;
    try {
      bundle = JSON.parse(bundleBuf.toString('utf8'));
    } catch {
      return { ok: false, error: 'Patch bundle is not valid JSON.' };
    }

    if (!bundle || typeof bundle !== 'object' || !bundle.files || typeof bundle.files !== 'object') {
      return { ok: false, error: 'Patch bundle is missing its files payload.' };
    }

    if (String(bundle.version || '') !== String(appVersion)) {
      return {
        ok: false,
        error: `Patch targets Glyph v${bundle.version || '?'}, but this installation is v${appVersion}.`
      };
    }

    const patchNum = Number(bundle.patch) || Number(expectedPatch) || 0;
    if (patchNum <= 0) {
      return { ok: false, error: 'Patch bundle has an invalid patch number.' };
    }

    const entries = Object.entries(bundle.files);
    if (!entries.length) {
      return { ok: false, error: 'Patch bundle contains no files.' };
    }

    // Validate EVERY path before touching disk
    const validatedEntries = [];
    for (const [rawRel, content] of entries) {
      const cleanRel = sanitizeRelPath(rawRel);
      if (!cleanRel) {
        return { ok: false, error: `Patch contains disallowed file path: ${rawRel}` };
      }
      if (typeof content !== 'string') {
        return { ok: false, error: `Patch file content must be UTF-8 text: ${cleanRel}` };
      }
      validatedEntries.push([cleanRel, content]);
    }

    // Stage complete mirrored src/ directory so relative vendor/assets/styles always resolve cleanly
    const stagingDir = path.join(patchesRoot, `${appVersion}.staging.${Date.now()}`);
    const stagingSrcDir = path.join(stagingDir, 'src');
    const backupDir = path.join(patchesRoot, `${appVersion}.bak.${Date.now()}`);

    try {
      fs.mkdirSync(patchesRoot, { recursive: true });
      copyTreeSync(bundledSrcDir, stagingSrcDir);

      // Remove main-process-only files from mirrored src dir (not needed by renderer)
      for (const mainOnly of ['main.js', 'preload.js', 'tnef.js', 'hotpatch.js', 'schedule_main.js', 'sync.js']) {
        try {
          const p = path.join(stagingSrcDir, mainOnly);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {}
      }

      const fileHashes = {};
      for (const [cleanRel, content] of validatedEntries) {
        const dest = path.join(stagingDir, cleanRel);
        const resolved = path.resolve(dest);
        if (!resolved.startsWith(path.resolve(stagingDir) + path.sep)) {
          throw new Error(`Path traversal rejected: ${cleanRel}`);
        }
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
        fs.writeFileSync(resolved, content, 'utf8');
        fileHashes[cleanRel] = sha256String(content);
      }

      const meta = {
        version: String(appVersion),
        patch: patchNum,
        bundleSha256: actualSha,
        installedAt: new Date().toISOString(),
        notes: String(bundle.notes || ''),
        fileCount: validatedEntries.length,
        files: fileHashes,
        bootFailures: 0
      };
      fs.writeFileSync(path.join(stagingDir, 'patch-meta.json'), JSON.stringify(meta, null, 2), 'utf8');

      // Atomic swap activeVersionDir
      if (fs.existsSync(activeVersionDir)) {
        fs.renameSync(activeVersionDir, backupDir);
      }
      fs.renameSync(stagingDir, activeVersionDir);
      rmDirSafe(backupDir);

      return {
        ok: true,
        version: String(appVersion),
        patchNumber: patchNum,
        fileCount: validatedEntries.length,
        bundleSha256: actualSha
      };
    } catch (err) {
      rmDirSafe(stagingDir);
      // Restore backup if swap failed midway
      if (!fs.existsSync(activeVersionDir) && fs.existsSync(backupDir)) {
        try { fs.renameSync(backupDir, activeVersionDir); } catch {}
      }
      return { ok: false, error: (err && err.message) || 'Failed to apply hot patch.' };
    }
  }

  return {
    init,
    markBootSucceeded,
    rollback,
    getInfo,
    resolveRendererFile,
    installBundleBuffer,
    activeVersionDir,
    patchesRoot
  };
}

module.exports = {
  createHotPatchManager,
  sanitizeRelPath,
  sha256Buffer,
  sha256String
};
