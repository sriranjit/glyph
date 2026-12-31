'use strict';

const { app, BrowserWindow, Menu, globalShortcut, ipcMain, dialog, shell, powerMonitor, screen, clipboard, safeStorage, Notification } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { fileURLToPath, pathToFileURL } = require('url');
const PKG = require('../package.json');
const tnef = require('./tnef');
const eml = require('./eml');
const xlsx = require('./xlsx');
const cryptoFile = require('./crypto_file');
const { createHotPatchManager } = require('./hotpatch');
const { createScheduleManager } = require('./schedule_main');
const { createSyncManager, DEFAULT_SHARED_DB_URL, HARDENED_RULES_JSON } = require('./sync');

/* ---------- Crash-safe atomic session storage ---------- */
const SESSION_DIR = () => path.join(app.getPath('userData'), 'glyph-session');
const TNEF_CACHE_DIR = () => path.join(app.getPath('userData'), 'glyph-tnef-cache');
const LEGACY_SESSION_DIR = () => path.join(app.getPath('userData'), 'inkwell-session');
const DRAFTS_DIR = () => path.join(SESSION_DIR(), 'drafts');
const META_PATH = () => path.join(SESSION_DIR(), 'session.json');
const META_BAK_PATH = () => path.join(SESSION_DIR(), 'session.json.bak');

function ensureSessionDirs() {
  fs.mkdirSync(DRAFTS_DIR(), { recursive: true });
}

/** One-time seamless migration if user had previous drafts/stickies/schedule under legacy Glyph or Inkwell userData */
function migrateLegacySessionIfNeeded() {
  if (fs.existsSync(META_PATH())) return;
  const userDataDir = app.getPath('userData');
  const parentDir = path.dirname(userDataDir);

  // 1) Migrate full GlyphDesk / Glyph -> GlyphBook workspace data (session, drafts, AI key, stickies, schedule)
  const legacyGlyphRoots = [
    path.join(parentDir, 'GlyphDesk'),
    path.join(parentDir, 'glyphdesk'),
    path.join(parentDir, 'Glyph'),
    path.join(parentDir, 'glyph')
  ].filter((d) => path.resolve(d) !== path.resolve(userDataDir));

  for (const oldRoot of legacyGlyphRoots) {
    try {
      const oldSessionDir = path.join(oldRoot, 'glyph-session');
      const oldMeta = path.join(oldSessionDir, 'session.json');
      if (!fs.existsSync(oldMeta)) continue;
      ensureSessionDirs();
      fs.copyFileSync(oldMeta, META_PATH());
      const oldDrafts = path.join(oldSessionDir, 'drafts');
      if (fs.existsSync(oldDrafts)) {
        for (const f of fs.readdirSync(oldDrafts)) {
          if (f.endsWith('.draft')) {
            fs.copyFileSync(path.join(oldDrafts, f), path.join(DRAFTS_DIR(), f));
          }
        }
      }
      const oldAi = path.join(oldSessionDir, 'gemini-ai.dat');
      if (fs.existsSync(oldAi) && !fs.existsSync(AI_KEY_PATH())) {
        fs.copyFileSync(oldAi, AI_KEY_PATH());
      }
      const oldStickies = path.join(oldRoot, 'glyph-stickies.json');
      if (fs.existsSync(oldStickies) && !fs.existsSync(STICKIES_PATH())) {
        fs.copyFileSync(oldStickies, STICKIES_PATH());
      }
      const oldSchedule = path.join(oldRoot, 'schedule.json');
      const newSchedule = path.join(userDataDir, 'schedule.json');
      if (fs.existsSync(oldSchedule) && !fs.existsSync(newSchedule)) {
        fs.copyFileSync(oldSchedule, newSchedule);
      }
      return;
    } catch {}
  }

  // 2) Legacy Inkwell fallback
  const candidates = [
    LEGACY_SESSION_DIR(),
    path.join(parentDir, 'inkwell', 'inkwell-session'),
    path.join(parentDir, 'Inkwell', 'inkwell-session')
  ];
  for (const oldDir of candidates) {
    try {
      const oldMeta = path.join(oldDir, 'session.json');
      if (!fs.existsSync(oldMeta)) continue;
      ensureSessionDirs();
      fs.copyFileSync(oldMeta, META_PATH());
      const oldDrafts = path.join(oldDir, 'drafts');
      if (fs.existsSync(oldDrafts)) {
        for (const f of fs.readdirSync(oldDrafts)) {
          if (f.endsWith('.draft')) {
            fs.copyFileSync(path.join(oldDrafts, f), path.join(DRAFTS_DIR(), f));
          }
        }
      }
      break;
    } catch {}
  }
}

function safeId(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

/**
 * Crash-safe atomic file write with Windows NTFS EPERM/EBUSY resilience:
 * write to temp file, best-effort fsync, rename with fallback so Windows Defender
 * or OneDrive transient locks never crash the app.
 */
function atomicWriteFileSync(targetPath, data) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeSync(fd, data, 0, 'utf8');
    try { fs.fsyncSync(fd); } catch {}
  } finally {
    fs.closeSync(fd);
  }
  try {
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    // On Windows NTFS, antivirus/indexer can briefly lock targetPath on rename (EPERM/EBUSY/EACCES)
    try {
      fs.writeFileSync(targetPath, data, 'utf8');
    } finally {
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  }
}

const asyncWriteQueues = new Map();

function atomicWriteBufferSync(targetPath, buf) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeSync(fd, buf, 0, buf.length);
    try { fs.fsyncSync(fd); } catch {}
  } finally {
    fs.closeSync(fd);
  }
  try {
    fs.renameSync(tmpPath, targetPath);
  } catch {
    try {
      fs.writeFileSync(targetPath, buf);
    } finally {
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  }
}

function enqueueAtomicWriteAsync(targetPath, data) {
  const prev = asyncWriteQueues.get(targetPath) || Promise.resolve();
  const isBuf = Buffer.isBuffer(data);
  const next = prev
    .catch(() => {})
    .then(async () => {
      const dir = path.dirname(targetPath);
      await fs.promises.mkdir(dir, { recursive: true });
      const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
      const fh = await fs.promises.open(tmpPath, 'w');
      try {
        if (isBuf) await fh.writeFile(data);
        else await fh.writeFile(data, 'utf8');
        try { await fh.datasync(); } catch {}
      } finally {
        await fh.close();
      }
      let renamed = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await fs.promises.rename(tmpPath, targetPath);
          renamed = true;
          break;
        } catch (err) {
          const code = err && err.code;
          if ((code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') && attempt < 2) {
            await new Promise((r) => setTimeout(r, 45 * (attempt + 1)));
            continue;
          }
          break;
        }
      }
      if (!renamed) {
        try {
          if (isBuf) await fs.promises.writeFile(targetPath, data);
          else await fs.promises.writeFile(targetPath, data, 'utf8');
        } finally {
          try { await fs.promises.unlink(tmpPath); } catch {}
        }
      }
    });
  asyncWriteQueues.set(targetPath, next);
  next.finally(() => {
    if (asyncWriteQueues.get(targetPath) === next) {
      asyncWriteQueues.delete(targetPath);
    }
  });
  return next;
}

async function saveMetaAtomicAsync(meta) {
  ensureSessionDirs();
  const json = JSON.stringify(meta, null, 2);
  const metaPath = META_PATH();
  const bakPath = META_BAK_PATH();
  try {
    if (fs.existsSync(metaPath)) {
      await fs.promises.copyFile(metaPath, bakPath);
    }
  } catch {
    // non-fatal backup copy error
  }
  await enqueueAtomicWriteAsync(metaPath, json);
}

async function saveDraftAtomicAsync(id, content) {
  const sid = safeId(id);
  if (!sid) return;
  ensureSessionDirs();
  const draftPath = path.join(DRAFTS_DIR(), `${sid}.draft`);
  await enqueueAtomicWriteAsync(draftPath, typeof content === 'string' ? content : '');
}

function saveMetaAtomic(meta) {
  ensureSessionDirs();
  const json = JSON.stringify(meta, null, 2);
  const metaPath = META_PATH();
  const bakPath = META_BAK_PATH();
  try {
    if (fs.existsSync(metaPath)) {
      fs.copyFileSync(metaPath, bakPath);
    }
  } catch {
    // non-fatal backup copy error
  }
  atomicWriteFileSync(metaPath, json);
}

function saveDraftAtomic(id, content) {
  const sid = safeId(id);
  if (!sid) return;
  ensureSessionDirs();
  const draftPath = path.join(DRAFTS_DIR(), `${sid}.draft`);
  atomicWriteFileSync(draftPath, typeof content === 'string' ? content : '');
}

function deleteDraftFile(id) {
  const sid = safeId(id);
  if (!sid) return;
  const draftPath = path.join(DRAFTS_DIR(), `${sid}.draft`);
  try {
    if (fs.existsSync(draftPath)) fs.unlinkSync(draftPath);
  } catch {
    // ignore cleanup errors
  }
}

function cleanupOrphanDrafts(validIds) {
  try {
    const keep = new Set((validIds || []).map(safeId));
    const dir = DRAFTS_DIR();
    if (!fs.existsSync(dir)) return;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.draft')) continue;
      const id = file.slice(0, -6);
      if (!keep.has(id)) {
        try { fs.unlinkSync(path.join(dir, file)); } catch {}
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function loadFullSession() {
  ensureSessionDirs();
  migrateLegacySessionIfNeeded();
  let meta = readJsonSafe(META_PATH()) || readJsonSafe(META_BAK_PATH());
  if (!meta || typeof meta !== 'object') {
    // Attempt orphan draft recovery if session.json was somehow missing
    const dir = DRAFTS_DIR();
    const recoveredTabs = [];
    try {
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.draft')) continue;
        const id = file.slice(0, -6);
        const content = fs.readFileSync(path.join(dir, file), 'utf8');
        if (content) {
          recoveredTabs.push({
            id,
            name: `Recovered-${recoveredTabs.length + 1}`,
            path: null,
            type: 'plain',
            saved: false,
            content
          });
        }
      }
    } catch {}
    if (recoveredTabs.length) {
      return { tabs: recoveredTabs, activeId: recoveredTabs[0].id };
    }
    return null;
  }

  const draftsDir = DRAFTS_DIR();
  const tabs = Array.isArray(meta.tabs) ? meta.tabs : [];
  for (const tab of tabs) {
    const sid = safeId(tab.id);
    const draftPath = path.join(draftsDir, `${sid}.draft`);
    let draftContent = null;
    if (sid && fs.existsSync(draftPath)) {
      try {
        draftContent = fs.readFileSync(draftPath, 'utf8');
      } catch {
        draftContent = null;
      }
    }

    // Secured / encrypted tabs MUST ALWAYS reopen locked and NEVER restore plaintext from drafts!
    if (tab.security && tab.security.enabled) {
      let encryptedBlob = '';
      if (tab.path) {
        try {
          const stat = fs.statSync(tab.path);
          const buf = fs.readFileSync(tab.path);
          if (cryptoFile.isEncryptedBuffer(buf)) {
            encryptedBlob = buf.toString('utf8');
            tab.mtime = stat.mtimeMs;
          }
        } catch {
          tab.fileMissing = true;
        }
      }
      if (!encryptedBlob && draftContent && cryptoFile.isEncryptedContent(draftContent)) {
        encryptedBlob = draftContent;
      } else if (draftContent && !cryptoFile.isEncryptedContent(draftContent)) {
        // Scrub any accidental plaintext draft immediately
        deleteDraftFile(tab.id);
      }
      tab.content = '';
      tab.isLocked = true;
      tab.rawEncrypted = encryptedBlob;
      tab.encMeta = encryptedBlob ? cryptoFile.parseEnvelopeMeta(encryptedBlob) : {
        valid: Boolean(encryptedBlob),
        mode: tab.security.mode === 'pin' ? 'pin' : 'encrypt',
        hint: tab.security.hint || ''
      };
      continue;
    }

    // Check linked disk file metadata for external change / deletion detection
    if (tab.path) {
      try {
        const stat = fs.statSync(tab.path);
        const diskMtime = stat.mtimeMs;
        const staleXlsxDraft = Boolean(
          /\.xlsx$/i.test(tab.path) &&
          typeof draftContent === 'string' &&
          (!draftContent.includes('"merges":') || !draftContent.includes('"rowHeights":'))
        );
        if (tab.saved && (!tab.mtime || diskMtime > tab.mtime + 500 || draftContent === null || staleXlsxDraft)) {
          // Tab was clean and disk file is available — load fresh disk version (UTF-16 / size / encrypted / xlsx safe)
          const diskFile = readDiskFile(tab.path);
          if (diskFile.isEncrypted) {
            tab.content = '';
            tab.isLocked = true;
            tab.rawEncrypted = diskFile.rawEncrypted;
            tab.encMeta = diskFile.encMeta;
            tab.security = { enabled: true, mode: diskFile.encMeta.mode, hint: diskFile.encMeta.hint || '' };
          } else {
            tab.content = diskFile.content;
            if (diskFile.forcedType) tab.type = diskFile.forcedType;
          }
          tab.mtime = diskMtime;
          tab.diskLoaded = true;
        } else {
          // Tab has unsaved edits — preserve user's draft; flag if disk also changed externally
          tab.content = draftContent !== null ? draftContent : (tab.content || '');
          if (tab.mtime && diskMtime > tab.mtime + 1000) {
            tab.externallyModified = true;
          }
        }
      } catch {
        // File missing or moved on disk — keep cached draft and mark unsaved so nothing is lost
        tab.content = draftContent !== null ? draftContent : (tab.content || '');
        tab.saved = false;
        tab.fileMissing = true;
      }
    } else {
      tab.content = draftContent !== null ? draftContent : (tab.content || '');
    }
  }

  // Also restore closed tabs history content if embedded
  return meta;
}

function getSavedWindowState() {
  const meta = readJsonSafe(META_PATH()) || readJsonSafe(META_BAK_PATH());
  const w = meta && meta.windowState;
  const defaults = { width: 1320, height: 860, theme: (meta && meta.theme) || 'dark' };
  if (!w || typeof w !== 'object') return defaults;
  const state = {
    width: Math.max(760, Math.min(Number(w.width) || 1320, 4096)),
    height: Math.max(520, Math.min(Number(w.height) || 860, 2560)),
    maximized: Boolean(w.maximized),
    theme: (meta && meta.theme) || 'dark'
  };
  if (typeof w.x === 'number' && typeof w.y === 'number') {
    // Ensure saved position is visible on at least one current display
    const displays = screen.getAllDisplays();
    const visible = displays.some(d => {
      const b = d.workArea;
      return w.x + 80 > b.x && w.x < b.x + b.width - 80 &&
             w.y + 40 > b.y && w.y < b.y + b.height - 40;
    });
    if (visible) {
      state.x = w.x;
      state.y = w.y;
    }
  }
  return state;
}

/* ---------- File helpers (Windows UTF-16 BOM, size & binary safe) ---------- */
const MAX_OPEN_FILE_BYTES = 25 * 1024 * 1024; // 25 MB safe cap to prevent renderer OOM/freeze
const IGNORED_CLI_EXT_RE = /\.(exe|dll|msi|sys|asar|bin|zip|7z|rar|tar|gz|png|jpe?g|gif|webp|ico|bmp|pdf|mp3|mp4|avi|mkv|mov|woff2?|ttf|otf)$/i;

function decodeTextBuffer(buf) {
  if (!buf || !buf.length) return '';
  // UTF-16 LE BOM (FF FE) — common on Windows Notepad & PowerShell redirection
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  // UTF-16 BE BOM (FE FF)
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.allocUnsafe(buf.length - 2);
    for (let i = 2; i + 1 < buf.length; i += 2) {
      swapped[i - 2] = buf[i + 1];
      swapped[i - 1] = buf[i];
    }
    return swapped.toString('utf16le');
  }
  // UTF-8 BOM (EF BB BF)
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf8');
  }
  // Heuristic UTF-16 LE without BOM (alternating ASCII + NUL bytes) vs binary NUL check
  const sampleLen = Math.min(buf.length, 8192);
  let nulEven = 0;
  let nulOdd = 0;
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) {
      if (i % 2 === 0) nulEven++;
      else nulOdd++;
    }
  }
  const totalNul = nulEven + nulOdd;
  if (totalNul > 0) {
    if (nulOdd > sampleLen * 0.25 && nulEven < sampleLen * 0.02) {
      return buf.toString('utf16le');
    }
    if (totalNul > 16) {
      throw new Error('This file appears to be a binary file and cannot be opened as text.');
    }
    // Strip stray single NUL bytes so Chromium textarea/IPC never chokes on them
    return buf.toString('utf8').replace(/\u0000/g, '');
  }
  return buf.toString('utf8');
}

function readDiskFile(filePath) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    throw new Error('Target path is not a readable file.');
  }
  const isPdfExt = /\.pdf$/i.test(String(filePath || ''));
  const maxBytes = isPdfExt ? 50 * 1024 * 1024 : MAX_OPEN_FILE_BYTES;
  if (stat.size > maxBytes) {
    const mb = (stat.size / (1024 * 1024)).toFixed(1);
    throw new Error(`File is too large (${mb} MB). Maximum supported size is ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
  const buf = fs.readFileSync(filePath);
  if (cryptoFile.isEncryptedBuffer(buf)) {
    const rawEncrypted = buf.toString('utf8');
    const encMeta = cryptoFile.parseEnvelopeMeta(rawEncrypted);
    return {
      path: filePath,
      name: path.basename(filePath),
      content: '',
      isEncrypted: true,
      encMeta,
      rawEncrypted,
      mtime: stat.mtimeMs,
      size: stat.size
    };
  }
  if (tnef.isTnefBuffer(buf)) {
    const decoded = tnef.decodeTnefFileToRichHtml(buf, filePath, TNEF_CACHE_DIR());
    return {
      path: filePath,
      name: path.basename(filePath),
      content: decoded.html,
      forcedType: 'text',
      isTnef: true,
      tnefSummary: decoded.summary,
      tnefAttachments: decoded.attachments,
      mtime: stat.mtimeMs,
      size: stat.size
    };
  }
  if (eml.isEmlFile(filePath, buf)) {
    const decoded = eml.decodeEmlFileToRichHtml(buf, filePath, TNEF_CACHE_DIR());
    return {
      path: filePath,
      name: path.basename(filePath),
      content: decoded.html,
      forcedType: 'text',
      isTnef: true,
      isEml: true,
      tnefSummary: decoded.summary,
      tnefAttachments: decoded.attachments,
      mtime: stat.mtimeMs,
      size: stat.size
    };
  }
  if (xlsx.isXlsxFile(filePath, buf)) {
    const wb = xlsx.parseXlsxBuffer(buf);
    return {
      path: filePath,
      name: path.basename(filePath),
      content: JSON.stringify(wb),
      forcedType: 'excel',
      isXlsx: true,
      mtime: stat.mtimeMs,
      size: stat.size
    };
  }
  const isPdfMagic = buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  if (isPdfExt || isPdfMagic) {
    return {
      path: filePath,
      name: path.basename(filePath),
      content: '',
      forcedType: 'pdf',
      isPdf: true,
      pdfBase64: buf.toString('base64'),
      mtime: stat.mtimeMs,
      size: stat.size
    };
  }
  const content = decodeTextBuffer(buf);
  return {
    path: filePath,
    name: path.basename(filePath),
    content,
    mtime: stat.mtimeMs,
    size: stat.size
  };
}

function normalizePathForCompare(p) {
  if (!p) return '';
  try {
    const resolved = path.resolve(p);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  } catch {
    return '';
  }
}

function extractCliFiles(argv, baseDir) {
  const files = [];
  const execSelf = normalizePathForCompare(process.execPath);
  const portableSelf = normalizePathForCompare(process.env.PORTABLE_EXECUTABLE_FILE);
  const appEntry = normalizePathForCompare(path.join(__dirname, 'main.js'));
  const startIdx = app.isPackaged ? 1 : 2;
  for (let i = startIdx; i < argv.length; i++) {
    let arg = String(argv[i] || '').trim();
    if (!arg || arg.startsWith('-')) continue;
    // Strip accidental surrounding quotes passed by Windows shell associations
    arg = arg.replace(/^"+|"+$/g, '').trim();
    if (!arg || arg === '.' || arg === './') continue;
    try {
      if (/^file:\/\//i.test(arg)) {
        arg = fileURLToPath(arg);
      }
      const resolved = baseDir && !path.isAbsolute(arg) ? path.resolve(baseDir, arg) : path.resolve(arg);
      const cmp = normalizePathForCompare(resolved);
      if (!cmp || cmp === execSelf || (portableSelf && cmp === portableSelf) || cmp === appEntry) {
        continue;
      }
      if (IGNORED_CLI_EXT_RE.test(resolved)) continue;
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        files.push(resolved);
      }
    } catch {
      // ignore non-file args
    }
  }
  return files;
}

/* ---------- Window management, Hot Patch, Schedule & Sync ---------- */
let mainWindow = null;
let pendingOpenFiles = [];
let rendererReady = false;
let isForceClosing = false;
let isQuitting = false;
let hotPatchManager = null;
let scheduleManager = null;
let syncManager = null;
let pendingOpenScheduleEvent = null;

function getAppVersion() {
  const v = app.isPackaged ? app.getVersion() : '';
  return (v && /^\d+\.\d+\.\d+/.test(v) ? v : '') || String((PKG && PKG.version) || app.getVersion() || '1.0.0');
}

function initHotPatchSystem() {
  if (hotPatchManager) return hotPatchManager;
  hotPatchManager = createHotPatchManager({
    userDataDir: app.getPath('userData'),
    appVersion: getAppVersion(),
    bundledSrcDir: __dirname,
    logFn: logCrashDiagnostics
  });
  hotPatchManager.init();
  return hotPatchManager;
}

function resolveRendererHtml(relName) {
  if (hotPatchManager) {
    return hotPatchManager.resolveRendererFile(relName);
  }
  return path.join(__dirname, relName);
}

function raiseMainWindow(win) {
  if (!win || win.isDestroyed()) return;
  try {
    if (win.isMinimized()) win.restore();
    win.setSkipTaskbar(false);
    win.show();
    if (typeof win.moveTop === 'function') win.moveTop();
    if (process.platform === 'linux') {
      // Bypass Mutter/GNOME focus-stealing suppression when reopening alongside always-on-top Sticky Notes or from tray
      win.setAlwaysOnTop(true);
      win.show();
      win.focus();
      setTimeout(() => {
        if (win && !win.isDestroyed()) {
          try {
            win.setAlwaysOnTop(false);
            if (stickyWindow && !stickyWindow.isDestroyed()) {
              stickyWindow.setAlwaysOnTop(true, 'floating');
            }
            win.focus();
          } catch {}
        }
      }, 90);
    } else {
      try { app.focus({ steal: true }); } catch {}
      win.focus();
    }
  } catch {}
}

const BOOT_ASAR_PATH = path.join(process.resourcesPath || '', 'app.asar');
const BOOT_ASAR_STAT = (() => {
  try {
    if (app.isPackaged && fs.existsSync(BOOT_ASAR_PATH)) {
      const st = fs.statSync(BOOT_ASAR_PATH);
      return { ino: st.ino, size: st.size, mtimeMs: st.mtimeMs };
    }
  } catch {}
  return null;
})();

function isBinaryReplacedOnDisk() {
  if (process.platform !== 'linux' || !app.isPackaged) return false;
  try {
    const exeLink = fs.readlinkSync('/proc/self/exe');
    if (exeLink && exeLink.endsWith(' (deleted)')) return true;
  } catch {}
  if (BOOT_ASAR_STAT) {
    try {
      const st = fs.statSync(BOOT_ASAR_PATH);
      if (st.ino !== BOOT_ASAR_STAT.ino || st.size !== BOOT_ASAR_STAT.size || st.mtimeMs !== BOOT_ASAR_STAT.mtimeMs) {
        return true;
      }
    } catch {}
  }
  return false;
}

function relaunchUpgradedBinary(extraArgs = []) {
  try {
    const rawExe = process.execPath || '';
    const cleanExe = rawExe.replace(/ \(deleted\)$/, '');
    const execPath = cleanExe && fs.existsSync(cleanExe) ? cleanExe : undefined;
    const baseArgs = process.argv.slice(1).filter((a) => a !== '--background');
    app.relaunch({ execPath, args: [...baseArgs, ...extraArgs] });
  } catch {
    try { app.relaunch(); } catch {}
  }
  isQuitting = true;
  app.exit(0);
}

function showOrCreateMainWindow(opts = {}) {
  if (!mainWindow || mainWindow.isDestroyed() || isForceClosing) {
    if (isForceClosing) {
      setTimeout(() => showOrCreateMainWindow(opts), 140);
      return;
    }
    // Self-heal: if dpkg/apt upgraded Glyph on disk while this process stayed in System Tray,
    // relaunch the new binary instead of spawning a broken renderer from deleted app.asar FDs!
    if (isBinaryReplacedOnDisk()) {
      relaunchUpgradedBinary(Array.isArray(opts.cliFiles) ? opts.cliFiles : []);
      return;
    }
    createWindow({ startHidden: false });
  } else {
    raiseMainWindow(mainWindow);
  }
  if (opts.openSchedule) {
    const payload = opts.schedulePayload || {};
    if (rendererReady && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('schedule:open-ui', payload);
    } else {
      pendingOpenScheduleEvent = payload;
    }
  }
}

function registerTaskbarJumpList() {
  // Windows Taskbar right-click Jump List: "Open Sticky Notes" (works even when Glyph is closed — zero background process!)
  if (process.platform === 'win32' && typeof app.setUserTasks === 'function') {
    try {
      app.setUserTasks([
        {
          program: process.execPath,
          arguments: '--sticky-notes',
          iconPath: process.execPath,
          iconIndex: 0,
          title: 'Open Sticky Notes',
          description: 'Open GlyphBook floating Sticky Notes'
        }
      ]);
    } catch {}
  }
}

function emitNativeScheduleNotification(item) {
  const evt = item && item.event;
  if (!evt) return;
  const prefs = scheduleManager ? scheduleManager.getSnapshot().prefs : { soundEnabled: true };

  // 1. Native OS Notification (fires while Glyph is open)
  try {
    if (Notification && typeof Notification.isSupported === 'function' && Notification.isSupported()) {
      const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
      const leadText = item.isSnooze
        ? 'Snoozed reminder'
        : item.leadMin > 0
          ? `Starts in ${item.leadMin} min (${evt.time})`
          : `Scheduled for ${evt.time}`;
      const bodyParts = [leadText];
      if (evt.notes && evt.notes.trim()) bodyParts.push(evt.notes.trim().slice(0, 140));

      const notif = new Notification({
        title: `GlyphBook Reminder: ${evt.title}`,
        body: bodyParts.join(' — '),
        icon: fs.existsSync(iconPath) ? iconPath : undefined,
        silent: prefs.soundEnabled === false,
        urgency: 'critical'
      });
      notif.on('click', () => {
        showOrCreateMainWindow({
          openSchedule: true,
          schedulePayload: { focusEventId: evt.id, date: item.occurrenceDate || evt.date }
        });
      });
      notif.show();
    }
  } catch (err) {
    logCrashDiagnostics(`Schedule notification error: ${(err && err.message) || err}`);
  }

  // 2. Also notify renderer so in-app interactive toast card (with Snooze / Mark Done) displays
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('schedule:reminder', item);
    }
  } catch {}
}

function initScheduleAndSyncSystems() {
  if (!scheduleManager) {
    scheduleManager = createScheduleManager({
      userDataDir: app.getPath('userData'),
      app,
      onFireReminder: emitNativeScheduleNotification,
      onStoreChanged: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          try {
            mainWindow.webContents.send('schedule:updated', scheduleManager.getSnapshot());
          } catch {}
        }
      }
    });
    scheduleManager.start(10000);
  }

  if (!syncManager) {
    syncManager = createSyncManager({
      onRemoteUpdate(payload) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          try {
            mainWindow.webContents.send('sync:remoteUpdate', payload);
          } catch {}
        }
      },
      onStatus(payload) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          try {
            mainWindow.webContents.send('sync:status', payload);
          } catch {}
        }
      }
    });
  }
}

function getWindowBoundsSnapshot() {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const maximized = mainWindow.isMaximized();
  const bounds = maximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
  return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, maximized };
}

function readPendingFileList(filePaths) {
  const loaded = [];
  for (const fp of filePaths) {
    try {
      loaded.push(readDiskFile(fp));
    } catch {
      // skip unreadable file
    }
  }
  return loaded;
}

function sendFilesToRenderer(filePaths) {
  if (!filePaths.length) return;
  if (!mainWindow || mainWindow.isDestroyed() || !rendererReady || mainWindow.webContents.isLoading()) {
    pendingOpenFiles.push(...filePaths);
    return;
  }
  const loaded = readPendingFileList(filePaths);
  if (loaded.length) {
    mainWindow.webContents.send('app:open-files', loaded);
  }
}

let isRecordingShortcutMain = false;
ipcMain.on('shortcuts:recording', (_e, flag) => {
  isRecordingShortcutMain = Boolean(flag);
});

function createWindow(opts = {}) {
  const isHeadlessOzone = process.argv.some((a) => /ozone-platform=headless/i.test(String(a || '')));
  const startHidden = Boolean(opts && opts.startHidden) || isHeadlessOzone;
  const ws = getSavedWindowState();
  const winIconIco = path.join(__dirname, '..', 'build', 'icon.ico');
  const winIconPng = path.join(__dirname, '..', 'build', 'icon.png');
  const iconPath = process.platform === 'win32' && fs.existsSync(winIconIco) ? winIconIco : winIconPng;
  const winOpts = {
    width: ws.width,
    height: ws.height,
    minWidth: 760,
    minHeight: 500,
    backgroundColor: ws.theme === 'light' ? '#eef0f5' : '#0d0f14',
    autoHideMenuBar: true,
    title: 'GlyphBook',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: true,
      ...(isHeadlessOzone ? { offscreen: true } : {})
    }
  };
  if (typeof ws.x === 'number' && typeof ws.y === 'number') {
    winOpts.x = ws.x;
    winOpts.y = ws.y;
  }
  if (fs.existsSync(iconPath)) {
    winOpts.icon = iconPath;
  }

  rendererReady = false;
  isForceClosing = false;
  if (process.platform !== 'darwin') {
    try { Menu.setApplicationMenu(null); } catch {}
  }
  mainWindow = new BrowserWindow(winOpts);

  // Initialize Chromium's built-in Hunspell spell checker
  try {
    const ses = mainWindow.webContents.session;
    const avail = ses.availableSpellCheckerLanguages || [];
    if (avail.includes('en-US')) ses.setSpellCheckerLanguages(['en-US']);
    else if (avail.includes('en-GB')) ses.setSpellCheckerLanguages(['en-GB']);
    else if (avail.length) ses.setSpellCheckerLanguages([avail[0]]);
  } catch {}

  // Ensure Ctrl+Tab / Ctrl+Shift+Tab and Ctrl+Shift+Space / Ctrl+Alt+N (Quick Capture)
  // always work reliably on Linux (X11/Wayland/ISO_Left_Tab and embedded HTML Preview iframes).
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || isRecordingShortcutMain) return;
    const mod = process.platform === 'darwin' ? input.meta : input.control;
    if (!mod) return;
    if (!input.alt && (input.code === 'Tab' || input.key === 'Tab' || input.key === 'ISO_Left_Tab')) {
      event.preventDefault();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('app:tab-cycle', input.shift ? -1 : 1);
      }
      return;
    }
    if (input.shift && !input.alt && (input.code === 'Space' || input.key === ' ')) {
      event.preventDefault();
      toggleQuickCaptureWindow();
      return;
    }
    if (input.alt && !input.shift && (input.code === 'KeyN' || String(input.key || '').toLowerCase() === 'n')) {
      event.preventDefault();
      toggleQuickCaptureWindow();
    }
  });

  // Forward native context-menu (with real spelling suggestions!) to renderer's themed menu
  mainWindow.webContents.on('context-menu', (_event, params) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('app:context-menu', {
      x: params.x,
      y: params.y,
      isEditable: Boolean(params.isEditable),
      selectionText: params.selectionText || '',
      misspelledWord: params.misspelledWord || '',
      dictionarySuggestions: Array.isArray(params.dictionarySuggestions)
        ? params.dictionarySuggestions.slice(0, 6)
        : [],
      editFlags: params.editFlags || {}
    });
  });

  // Always show BEFORE maximizing (prevents Linux/GNOME Electron bug where maximize() before show leaves window unmapped!)
  let didInitialShow = false;
  const revealWindow = () => {
    if (didInitialShow || startHidden || !mainWindow || mainWindow.isDestroyed()) return;
    didInitialShow = true;
    if (ws.maximized) {
      mainWindow.show();
      mainWindow.maximize();
    }
    raiseMainWindow(mainWindow);
  };
  mainWindow.once('ready-to-show', revealWindow);

  const entryHtml = resolveRendererHtml('index.html');
  mainWindow.loadFile(entryHtml);

  mainWindow.webContents.on('did-finish-load', () => {
    if (hotPatchManager) hotPatchManager.markBootSucceeded();
    // Safety fallback if ready-to-show was missed on Linux recreate alongside Sticky Notes
    setTimeout(revealWindow, 70);
  });

  // Crash-guard: if a hot-patched index.html fails to load, auto-rollback to bundled app.asar cleanly!
  mainWindow.webContents.on('did-fail-load', (_e, errorCode, errorDesc, _validatedUrl, isMainFrame) => {
    if (!isMainFrame) return;
    if (hotPatchManager && hotPatchManager.getInfo().isPatched) {
      logCrashDiagnostics(`Patched renderer did-fail-load (${errorCode}: ${errorDesc}) — rolling back`);
      hotPatchManager.rollback('did-fail-load');
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadFile(path.join(__dirname, 'index.html')).catch(() => {});
      }
    }
  });

  mainWindow.webContents.on('did-start-navigation', (_e, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) {
      rendererReady = false;
    }
  });

  // Recover gracefully if Chromium's renderer process ever crashes unexpectedly
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    logCrashDiagnostics(`render-process-gone: ${JSON.stringify(details || {})}`);
    if (mainWindow && !mainWindow.isDestroyed() && !isForceClosing) {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadFile(resolveRendererHtml('index.html')).catch(() => {});
        }
      }, 300);
    }
  });

  // Prevent navigation away from app (e.g., accidental file drop onto window)
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!/^file:\/\/.*\/src\/index\.html$/i.test(url)) {
      e.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  // Persist session cleanly on close; never linger in background when no windows remain!
  // (If Sticky Notes is open, mainWindow destroys cleanly while Sticky Notes stays open,
  // and once Sticky Notes is also closed, window-all-closed quits Glyph completely.)
  mainWindow.on('close', (e) => {
    if (isForceClosing) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;

    e.preventDefault();
    isForceClosing = true;

    let done = false;
    const finishClose = () => {
      if (done) return;
      done = true;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.destroy();
      }
      isForceClosing = false;
    };

    // Safety fallback so shutdown/close is never hung even if renderer is unresponsive
    const timer = setTimeout(finishClose, 900);
    ipcMain.once('session:flush-ack', () => {
      clearTimeout(timer);
      finishClose();
    });

    try {
      mainWindow.webContents.send('app:request-flush', getWindowBoundsSnapshot());
    } catch {
      clearTimeout(timer);
      finishClose();
    }
  });

  mainWindow.on('enter-full-screen', () => {
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('window:fullscreen-changed', true); } catch {}
  });
  mainWindow.on('leave-full-screen', () => {
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('window:fullscreen-changed', false); } catch {}
  });

  mainWindow.on('closed', () => {
    rendererReady = false;
    isForceClosing = false;
    mainWindow = null;
    // Free Firebase SSE connections whenever main window closes
    if (syncManager) syncManager.disposeAll();
    // If no other windows (e.g. Sticky Notes) are open, exit cleanly with zero background processes!
    if (!isQuitting && (!stickyWindow || stickyWindow.isDestroyed())) {
      app.quit();
    }
  });
}

/* ---------- IPC Handlers ---------- */
ipcMain.handle('app:takePendingFiles', async () => {
  rendererReady = true;
  if (pendingOpenScheduleEvent && mainWindow && !mainWindow.isDestroyed()) {
    const payload = pendingOpenScheduleEvent;
    pendingOpenScheduleEvent = null;
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('schedule:open-ui', payload);
      }
    }, 120);
  }
  if (!pendingOpenFiles.length) return [];
  const files = pendingOpenFiles.splice(0);
  return readPendingFileList(files);
});
let isFileDialogOpen = false;

ipcMain.handle('dialog:open', async () => {
  if (isFileDialogOpen) return [];
  isFileDialogOpen = true;
  try {
    const parentWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const dialogOpts = {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'All Files', extensions: ['*'] },
        { name: 'Text & Documents', extensions: ['txt', 'md', 'markdown', 'pdf', 'html', 'htm', 'tracker', 'xlsx', 'gdraw', 'eml', 'dat', 'gsec', 'log', 'csv', 'tsv'] },
        { name: 'Code & Config', extensions: ['sql', 'java', 'sh', 'bash', 'ps1', 'bat', 'cmd', 'json', 'js', 'ts', 'py', 'css', 'xml', 'yml', 'yaml'] }
      ]
    };
    const r = parentWin
      ? await dialog.showOpenDialog(parentWin, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);
    if (!r || r.canceled || !Array.isArray(r.filePaths)) return [];
    const files = [];
    for (const fp of r.filePaths) {
      try {
        files.push(readDiskFile(fp));
      } catch (err) {
        files.push({ path: fp, name: path.basename(fp), error: (err && err.message) || 'Could not read file' });
      }
    }
    return files;
  } catch (err) {
    logCrashDiagnostics(`dialog:open error: ${(err && err.stack) || err}`);
    return [];
  } finally {
    isFileDialogOpen = false;
  }
});

ipcMain.handle('file:read', async (_e, filePath) => {
  try {
    return { ok: true, file: readDiskFile(filePath) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('file:stat', async (_e, filePath) => {
  try {
    const stat = fs.statSync(filePath);
    return { exists: true, mtime: stat.mtimeMs, size: stat.size };
  } catch {
    return { exists: false };
  }
});

ipcMain.handle('file:save', async (_e, filePath, content) => {
  try {
    let payload = content;
    if (/\.xlsx$/i.test(String(filePath || '')) && typeof content === 'string' && !cryptoFile.isEncryptedContent(content)) {
      payload = xlsx.buildXlsxBuffer(content);
    }
    await enqueueAtomicWriteAsync(filePath, payload);
    const stat = await fs.promises.stat(filePath);
    return { ok: true, mtime: stat.mtimeMs };
  } catch (err) {
    try {
      let payload = content;
      if (/\.xlsx$/i.test(String(filePath || '')) && typeof content === 'string' && !cryptoFile.isEncryptedContent(content)) {
        payload = xlsx.buildXlsxBuffer(content);
      }
      if (Buffer.isBuffer(payload)) await fs.promises.writeFile(filePath, payload);
      else await fs.promises.writeFile(filePath, payload, 'utf8');
      const stat = await fs.promises.stat(filePath);
      return { ok: true, mtime: stat.mtimeMs };
    } catch (err2) {
      return { ok: false, error: err2.message || err.message };
    }
  }
});

ipcMain.handle('file:saveAs', async (_e, opts) => {
  const { defaultName, content, plainContent, markdownContent, csvContent, htmlContent, type, isEncrypted } = opts || {};
  const filterMap = {
    text: [
      { name: 'Rich Text Document (*.html)', extensions: ['html', 'htm'] },
      { name: 'Plain Text (*.txt)', extensions: ['txt'] },
      { name: 'Markdown (*.md)', extensions: ['md'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    tracker: [
      { name: 'Glyph Tracker (*.tracker)', extensions: ['tracker'] },
      { name: 'Markdown (*.md)', extensions: ['md'] },
      { name: 'CSV Spreadsheet (*.csv)', extensions: ['csv'] },
      { name: 'HTML Document (*.html)', extensions: ['html'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    excel: [
      { name: 'Excel Workbook (*.xlsx)', extensions: ['xlsx'] },
      { name: 'CSV Spreadsheet (*.csv)', extensions: ['csv'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    draw: [
      { name: 'Glyph Draw & Charts (*.gdraw)', extensions: ['gdraw'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    md: [
      { name: 'Markdown (*.md)', extensions: ['md', 'markdown'] },
      { name: 'Plain Text (*.txt)', extensions: ['txt'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    sql: [
      { name: 'SQL Script (*.sql)', extensions: ['sql'] },
      { name: 'Plain Text (*.txt)', extensions: ['txt'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    java: [
      { name: 'Java Source (*.java)', extensions: ['java'] },
      { name: 'Plain Text (*.txt)', extensions: ['txt'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    terminal: [
      { name: 'Shell Script (*.sh)', extensions: ['sh', 'bash', 'zsh'] },
      { name: 'Plain Text (*.txt)', extensions: ['txt'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    csv: [
      { name: 'CSV Spreadsheet (*.csv)', extensions: ['csv'] },
      { name: 'TSV Tab-Separated (*.tsv)', extensions: ['tsv'] },
      { name: 'Plain Text (*.txt)', extensions: ['txt'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  };
  const filters = isEncrypted
    ? [
        { name: 'Glyph Encrypted File (*.gsec)', extensions: ['gsec'] },
        { name: 'Plain Text (*.txt)', extensions: ['txt'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    : filterMap[type] || [
        { name: 'All Files', extensions: ['*'] },
        { name: 'Plain Text (*.txt)', extensions: ['txt'] }
      ];

  if (isFileDialogOpen) return null;
  isFileDialogOpen = true;
  let r = null;
  try {
    const parentWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const optsDlg = { defaultPath: defaultName, filters };
    r = parentWin
      ? await dialog.showSaveDialog(parentWin, optsDlg)
      : await dialog.showSaveDialog(optsDlg);
  } catch (err) {
    logCrashDiagnostics(`file:saveAs dialog error: ${(err && err.stack) || err}`);
    return null;
  } finally {
    isFileDialogOpen = false;
  }
  if (!r || r.canceled || !r.filePath) return null;

  let toWrite = content;
  const contentIsEncrypted = Boolean(isEncrypted) || (typeof content === 'string' && cryptoFile.isEncryptedContent(content));
  if (!contentIsEncrypted) {
    if (type === 'text') {
      if (/\.txt$/i.test(r.filePath) && typeof plainContent === 'string') {
        toWrite = plainContent;
      } else if (/\.(md|markdown)$/i.test(r.filePath) && typeof markdownContent === 'string') {
        toWrite = markdownContent;
      }
    } else if (type === 'tracker') {
      if (/\.(md|markdown)$/i.test(r.filePath) && typeof markdownContent === 'string') {
        toWrite = markdownContent;
      } else if (/\.csv$/i.test(r.filePath) && typeof csvContent === 'string') {
        toWrite = csvContent;
      } else if (/\.html?$/i.test(r.filePath) && typeof htmlContent === 'string') {
        toWrite = htmlContent;
      }
    } else if (type === 'excel') {
      if (/\.csv$/i.test(r.filePath) && typeof csvContent === 'string') {
        toWrite = csvContent;
      } else if (/\.xlsx$/i.test(r.filePath)) {
        toWrite = xlsx.buildXlsxBuffer(content);
      }
    }
  }

  try {
    if (Buffer.isBuffer(toWrite)) atomicWriteBufferSync(r.filePath, toWrite);
    else atomicWriteFileSync(r.filePath, toWrite);
  } catch {
    if (Buffer.isBuffer(toWrite)) fs.writeFileSync(r.filePath, toWrite);
    else fs.writeFileSync(r.filePath, toWrite, 'utf8');
  }
  const stat = fs.statSync(r.filePath);
  return { path: r.filePath, name: path.basename(r.filePath), mtime: stat.mtimeMs };
});

/* ---------- File Security (AES-256-GCM Encrypt & Password/PIN Lock) IPC ---------- */
ipcMain.handle('security:encrypt', (_e, opts) => {
  try {
    const armored = cryptoFile.encryptDocument(opts || {});
    return { ok: true, armored };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Encryption failed' };
  }
});

ipcMain.handle('security:decrypt', (_e, opts) => {
  try {
    const res = cryptoFile.decryptDocument(opts && opts.armored, opts && opts.secret);
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Decryption failed' };
  }
});

ipcMain.handle('security:inspect', (_e, armored) => {
  return cryptoFile.parseEnvelopeMeta(armored);
});

/* ---------- Excel Workbook & BETA Persistent Sheet IPC ---------- */
function resolveDefaultBetaExcelPath() {
  const home = os.homedir();
  try {
    const docsDir = app.getPath('documents');
    if (docsDir && path.resolve(docsDir) !== path.resolve(home) && fs.existsSync(docsDir)) {
      return path.join(docsDir, 'Beta Update.xlsx');
    }
  } catch {}
  const homeDocs = path.join(home, 'Documents');
  if (fs.existsSync(homeDocs)) {
    return path.join(homeDocs, 'Beta Update.xlsx');
  }
  if (process.platform === 'linux' && fs.existsSync('/home/software/Documents')) {
    return '/home/software/Documents/Beta Update.xlsx';
  }
  return path.join(homeDocs, 'Beta Update.xlsx');
}

ipcMain.handle('excel:getDefaultBetaPath', () => {
  return resolveDefaultBetaExcelPath();
});

ipcMain.handle('excel:pickBetaPath', async (_e, currentPath) => {
  const parentWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const optsDlg = {
    title: 'Select Common BETA Excel Workbook (.xlsx)',
    defaultPath: currentPath || resolveDefaultBetaExcelPath(),
    filters: [{ name: 'Excel Workbook (*.xlsx)', extensions: ['xlsx'] }]
  };
  const r = parentWin ? await dialog.showSaveDialog(parentWin, optsDlg) : await dialog.showSaveDialog(optsDlg);
  if (!r || r.canceled || !r.filePath) return { canceled: true };
  const fp = /\.xlsx$/i.test(r.filePath) ? r.filePath : `${r.filePath}.xlsx`;
  return { ok: true, path: fp };
});

ipcMain.handle('excel:readWorkbook', async (_e, filePath) => {
  try {
    const target = String(filePath || '').trim() || resolveDefaultBetaExcelPath();
    if (!fs.existsSync(target)) {
      return { ok: true, exists: false, path: target, name: path.basename(target) };
    }
    const stat = fs.statSync(target);
    const buf = fs.readFileSync(target);
    const wb = xlsx.parseXlsxBuffer(buf);
    return {
      ok: true,
      exists: true,
      path: target,
      name: path.basename(target),
      mtime: stat.mtimeMs,
      workbook: wb
    };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Could not read Excel workbook' };
  }
});

ipcMain.handle('excel:writeWorkbook', async (_e, opts) => {
  try {
    const target = String((opts && opts.filePath) || '').trim() || resolveDefaultBetaExcelPath();
    const buf = xlsx.buildXlsxBuffer(opts && opts.workbook);
    atomicWriteBufferSync(target, buf);
    const stat = fs.statSync(target);
    return {
      ok: true,
      path: target,
      name: path.basename(target),
      mtime: stat.mtimeMs
    };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Could not save Excel workbook' };
  }
});

ipcMain.handle('file:exportHtml', async (_e, defaultName, html) => {
  const r = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName || 'document.html',
    filters: [{ name: 'HTML Document (*.html)', extensions: ['html'] }]
  });
  if (r.canceled || !r.filePath) return { canceled: true };
  try {
    atomicWriteFileSync(r.filePath, html);
    return { ok: true, path: r.filePath, name: path.basename(r.filePath) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Safely inline sibling/child relative CSS, JS & images for local HTML files opened from disk
// so sandboxed HTML Preview renders multi-file local HTML projects faithfully without exposing file:// origin.
ipcMain.handle('html:inlineLocalAssets', async (_e, opts) => {
  const rawHtml = String((opts && opts.html) || '');
  const filePath = String((opts && opts.filePath) || '').trim();
  if (!rawHtml || !filePath) return { ok: true, html: rawHtml };

  const baseDir = path.dirname(path.resolve(filePath));
  const basePrefix = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
  const isRemoteOrSpecial = (ref) =>
    !ref || /^(?:https?:|data:|blob:|mailto:|tel:|javascript:|#|\/\/)/i.test(ref.trim());

  const resolveSafeLocal = (ref) => {
    if (isRemoteOrSpecial(ref)) return null;
    const cleaned = ref.trim().split(/[?#]/)[0];
    if (!cleaned) return null;
    try {
      const decoded = decodeURIComponent(cleaned);
      const abs = path.resolve(baseDir, decoded);
      if (abs !== baseDir && !abs.startsWith(basePrefix)) return null;
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return null;
      return abs;
    } catch {
      return null;
    }
  };

  const MIME_MAP = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.bmp': 'image/bmp',
    '.avif': 'image/avif'
  };

  let out = rawHtml;
  try {
    // 1. Inline local <link rel="stylesheet" href="...">
    out = out.replace(/<link\b([^>]*?)>/gi, (match, attrs) => {
      if (!/\brel\s*=\s*["']?stylesheet\b/i.test(attrs)) return match;
      const hm = /\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(attrs);
      const href = hm && (hm[1] || hm[2] || hm[3]);
      const abs = resolveSafeLocal(href);
      if (!abs) return match;
      try {
        const st = fs.statSync(abs);
        if (st.size > 512 * 1024) return match;
        const css = fs.readFileSync(abs, 'utf8').replace(/<\/style/gi, '<\\/style');
        return `<style data-glyph-inlined="${path.basename(abs)}">\n${css}\n</style>`;
      } catch {
        return match;
      }
    });

    // 2. Inline local <script src="..."></script>
    out = out.replace(/<script\b([^>]*?)><\/script>/gi, (match, attrs) => {
      const sm = /\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(attrs);
      const src = sm && (sm[1] || sm[2] || sm[3]);
      const abs = resolveSafeLocal(src);
      if (!abs) return match;
      try {
        const st = fs.statSync(abs);
        if (st.size > 512 * 1024) return match;
        const js = fs.readFileSync(abs, 'utf8').replace(/<\/script/gi, '<\\/script');
        const typeAttr = /\btype\s*=\s*(?:"[^"]+"|'[^']+'|[^\s>]+)/i.exec(attrs);
        return `<script${typeAttr ? ' ' + typeAttr[0] : ''}>\n${js}\n</script>`;
      } catch {
        return match;
      }
    });

    // 3. Inline local <img src="..."> as data URIs
    out = out.replace(/<img\b([^>]*?)\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')([^>]*?)>/gi, (match, pre, d1, d2, post) => {
      const src = d1 || d2;
      const abs = resolveSafeLocal(src);
      if (!abs) return match;
      try {
        const ext = path.extname(abs).toLowerCase();
        const mime = MIME_MAP[ext];
        if (!mime) return match;
        const st = fs.statSync(abs);
        if (st.size > 2 * 1024 * 1024) return match;
        const b64 = fs.readFileSync(abs).toString('base64');
        return `<img${pre}src="data:${mime};base64,${b64}"${post}>`;
      } catch {
        return match;
      }
    });
  } catch {
    return { ok: true, html: rawHtml };
  }
  return { ok: true, html: out };
});

ipcMain.handle('file:printPdf', async (_e, defaultName, html) => {
  const r = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName || 'document.pdf',
    filters: [{ name: 'PDF Document (*.pdf)', extensions: ['pdf'] }]
  });
  if (r.canceled || !r.filePath) return { canceled: true };

  let printWin = null;
  try {
    printWin = new BrowserWindow({
      show: false,
      width: 900,
      height: 1100,
      webPreferences: { contextIsolation: true, nodeIntegration: false }
    });
    await printWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const pdfBuf = await printWin.webContents.printToPDF({
      printBackground: true,
      margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 }
    });
    fs.writeFileSync(r.filePath, pdfBuf);
    return { ok: true, path: r.filePath, name: path.basename(r.filePath) };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    if (printWin && !printWin.isDestroyed()) printWin.destroy();
  }
});

ipcMain.handle('shell:reveal', async (_e, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
    return true;
  }
  return false;
});

ipcMain.handle('shell:openExternal', async (_e, url) => {
  if (typeof url === 'string' && /^(https?|mailto):/i.test(url)) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});

function isInsideTnefCache(filePath) {
  if (typeof filePath !== 'string' || !filePath) return false;
  try {
    const base = path.resolve(TNEF_CACHE_DIR());
    const resolved = path.resolve(filePath);
    const rel = path.relative(base, resolved);
    return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
  } catch {
    return false;
  }
}

ipcMain.handle('shell:openPath', async (_e, filePath) => {
  try {
    if (!isInsideTnefCache(filePath) || !fs.existsSync(filePath)) {
      return { ok: false, error: 'Attachment file is no longer cached on disk. Reopen the .dat file to re-extract it.' };
    }
    const errMsg = await shell.openPath(filePath);
    return errMsg ? { ok: false, error: errMsg } : { ok: true };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Could not open attachment' };
  }
});

ipcMain.handle('tnef:saveAttachment', async (_e, srcPath, defaultName) => {
  try {
    if (!isInsideTnefCache(srcPath) || !fs.existsSync(srcPath)) {
      return { ok: false, error: 'Attachment file is no longer cached. Reopen the .dat file.' };
    }
    const parentWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const opts = {
      defaultPath: path.basename(String(defaultName || path.basename(srcPath))),
      filters: [{ name: 'All Files', extensions: ['*'] }]
    };
    const r = parentWin ? await dialog.showSaveDialog(parentWin, opts) : await dialog.showSaveDialog(opts);
    if (!r || r.canceled || !r.filePath) return { canceled: true };
    fs.copyFileSync(srcPath, r.filePath);
    return { ok: true, path: r.filePath, name: path.basename(r.filePath) };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Could not save attachment' };
  }
});

ipcMain.handle('window:setTitle', (_e, title) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle(String(title || 'GlyphBook'));
  }
});

let currentMainTheme = null;
ipcMain.handle('window:setThemeColor', (_e, theme) => {
  currentMainTheme = theme === 'light' ? 'light' : 'dark';
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(currentMainTheme === 'light' ? '#eef0f5' : '#0d0f14');
  }
});

ipcMain.handle('window:toggleFullScreen', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('window:setFullScreen', (_e, enabled) => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const next = Boolean(enabled);
  if (mainWindow.isFullScreen() !== next) mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('window:isFullScreen', () => {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen());
});

let quickCaptureWindow = null;
let activeQuickCaptureHotkey = '';
let pendingQuickCaptures = [];
let lastQuickCaptureShownAt = 0;
let lastQuickCaptureToggleAt = 0;

function getQuickCaptureMetaPayload() {
  const snap = getStickyThemeSnapshot();
  return {
    hotkey: activeQuickCaptureHotkey || 'Ctrl+Shift+Space',
    theme: currentMainTheme || (snap && snap.theme) || 'dark'
  };
}

function showQuickCaptureToastNotification(title, body) {
  try {
    if (!Notification || (typeof Notification.isSupported === 'function' && !Notification.isSupported())) return;
    const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
    const n = new Notification({
      title: String(title || 'GlyphBook Quick Capture'),
      body: String(body || ''),
      icon: fs.existsSync(iconPath) ? iconPath : undefined
    });
    n.show();
  } catch {}
}

function revealQuickCaptureWindow(win, bounds) {
  if (!win || win.isDestroyed()) return;
  lastQuickCaptureShownAt = Date.now();
  const payload = getQuickCaptureMetaPayload();
  try {
    if (bounds) win.setBounds(bounds);
    win.setSkipTaskbar(true);
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setAlwaysOnTop(true, 'floating');
    win.show();
    if (typeof win.moveTop === 'function') win.moveTop();
    win.focus();
    win.webContents.focus();
    win.webContents.send('quickCapture:shown', payload);
  } catch {}
  // Second focus pulse after X11/Mutter releases the global Ctrl+Shift+Space key grab
  setTimeout(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    try {
      win.setAlwaysOnTop(true, 'floating');
      if (typeof win.moveTop === 'function') win.moveTop();
      win.focus();
      win.webContents.focus();
      win.webContents.send('quickCapture:shown', getQuickCaptureMetaPayload());
    } catch {}
  }, 70);
}

function openQuickCaptureWindow() {
  const cursorPt = screen.getCursorScreenPoint ? screen.getCursorScreenPoint() : { x: 400, y: 300 };
  const disp = screen.getDisplayNearestPoint ? screen.getDisplayNearestPoint(cursorPt) : screen.getPrimaryDisplay();
  const wa = (disp && disp.workArea) || { x: 0, y: 0, width: 1280, height: 800 };
  const w = 560;
  const h = 240;
  const x = Math.round(wa.x + (wa.width - w) / 2);
  const y = Math.round(wa.y + Math.min(140, Math.max(40, wa.height * 0.15)));
  const bounds = { x, y, width: w, height: h };

  if (quickCaptureWindow && !quickCaptureWindow.isDestroyed()) {
    revealQuickCaptureWindow(quickCaptureWindow, bounds);
    return;
  }

  quickCaptureWindow = new BrowserWindow({
    x,
    y,
    width: w,
    height: h,
    frame: false,
    transparent: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    focusable: true,
    alwaysOnTop: true,
    show: false,
    title: 'GlyphBook Quick Capture',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  quickCaptureWindow.loadFile(resolveRendererHtml('quick_capture.html'));
  quickCaptureWindow.once('ready-to-show', () => {
    revealQuickCaptureWindow(quickCaptureWindow, bounds);
  });
  quickCaptureWindow.on('blur', () => {
    // Grace period prevents Linux GNOME/Mutter focus-handoff blur from immediately hiding Quick Capture
    if (Date.now() - lastQuickCaptureShownAt < 500) return;
    if (quickCaptureWindow && !quickCaptureWindow.isDestroyed() && quickCaptureWindow.isVisible()) {
      quickCaptureWindow.hide();
    }
  });
  quickCaptureWindow.on('closed', () => { quickCaptureWindow = null; });
}

function toggleQuickCaptureWindow() {
  const now = Date.now();
  if (now - lastQuickCaptureToggleAt < 220) return;
  lastQuickCaptureToggleAt = now;
  if (quickCaptureWindow && !quickCaptureWindow.isDestroyed() && quickCaptureWindow.isVisible()) {
    quickCaptureWindow.hide();
  } else {
    openQuickCaptureWindow();
  }
}

function registerGlobalQuickCaptureHotkey() {
  try {
    globalShortcut.unregisterAll();
    const candidates = ['CommandOrControl+Shift+Space', 'CommandOrControl+Alt+N'];
    const registered = [];
    for (const acc of candidates) {
      try {
        if (globalShortcut.register(acc, () => {
          // Slight defer on Linux lets X11 release the GrabKey before focusing Quick Capture
          if (process.platform === 'linux') setTimeout(toggleQuickCaptureWindow, 25);
          else toggleQuickCaptureWindow();
        })) {
          registered.push(acc.replace('CommandOrControl', process.platform === 'darwin' ? 'Cmd' : 'Ctrl'));
        }
      } catch {}
    }
    activeQuickCaptureHotkey = registered[0] || (process.platform === 'darwin' ? 'Cmd+Shift+Space' : 'Ctrl+Shift+Space');
  } catch {}
}

ipcMain.handle('quickCapture:open', () => {
  openQuickCaptureWindow();
  return { ok: true, hotkey: activeQuickCaptureHotkey };
});
ipcMain.handle('quickCapture:hide', () => {
  if (quickCaptureWindow && !quickCaptureWindow.isDestroyed()) quickCaptureWindow.hide();
  return { ok: true };
});
ipcMain.handle('quickCapture:getMeta', () => getQuickCaptureMetaPayload());
ipcMain.handle('quickCapture:takePending', () => {
  const out = pendingQuickCaptures.slice();
  pendingQuickCaptures = [];
  return out;
});
ipcMain.handle('quickCapture:submit', (_e, { target = 'daily', text = '' } = {}) => {
  const cleanText = String(text || '').trim();
  if (quickCaptureWindow && !quickCaptureWindow.isDestroyed()) quickCaptureWindow.hide();
  if (!cleanText) return { ok: false };

  if (target === 'sticky') {
    const existing = loadStickiesData();
    const notes = Array.isArray(existing.notes) ? existing.notes : [];
    const newNote = {
      id: 'stk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      title: cleanText.split('\n')[0].slice(0, 36) || 'Quick Sticky',
      content: cleanText,
      updatedAt: Date.now()
    };
    notes.unshift(newNote);
    saveStickiesData({ ...existing, notes, activeId: newNote.id });
    if (stickyWindow && !stickyWindow.isDestroyed()) {
      try { stickyWindow.webContents.reload(); } catch {}
    } else {
      showQuickCaptureToastNotification('Captured to Sticky Notes', newNote.title);
    }
    return { ok: true, target: 'sticky' };
  }

  const item = { target, text: cleanText, ts: Date.now() };
  if (mainWindow && !mainWindow.isDestroyed() && rendererReady) {
    try { mainWindow.webContents.send('app:quick-capture', item); } catch {}
    if (!mainWindow.isFocused()) {
      const label = target === 'daily' ? 'Daily Note' : (target === 'tracker' ? 'Tracker Task' : 'New Note');
      showQuickCaptureToastNotification(`Captured to ${label}`, cleanText.split('\n')[0].slice(0, 72));
    }
  } else {
    pendingQuickCaptures.push(item);
    showOrCreateMainWindow({});
  }
  return { ok: true, target };
});

ipcMain.handle('notify:show', (_e, { title, body, tabId } = {}) => {
  try {
    if (!Notification || (typeof Notification.isSupported === 'function' && !Notification.isSupported())) {
      return { ok: false };
    }
    const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
    const notif = new Notification({
      title: String(title || 'GlyphBook'),
      body: String(body || ''),
      icon: fs.existsSync(iconPath) ? iconPath : undefined
    });
    notif.on('click', () => {
      showOrCreateMainWindow({});
      if (tabId && mainWindow && !mainWindow.isDestroyed()) {
        try { mainWindow.webContents.send('app:focus-tab', String(tabId)); } catch {}
      }
    });
    notif.show();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Notification failed' };
  }
});

ipcMain.handle('dialog:pickBookmarks', async (_e, kind = 'doc') => {
  if (isFileDialogOpen) return [];
  isFileDialogOpen = true;
  try {
    const parentWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const isPhoto = kind === 'photo';
    const filters = isPhoto
      ? [
          { name: 'Photos & Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'avif'] },
          { name: 'All Files', extensions: ['*'] }
        ]
      : [
          { name: 'Documents', extensions: ['pdf', 'txt', 'md', 'markdown', 'xlsx', 'csv', 'tsv', 'html', 'htm', 'gdraw', 'tracker', 'eml', 'dat', 'gsec', 'json', 'sql', 'doc', 'docx', 'ppt', 'pptx'] },
          { name: 'All Files', extensions: ['*'] }
        ];
    const optsDlg = { properties: ['openFile', 'multiSelections'], filters };
    const r = parentWin ? await dialog.showOpenDialog(parentWin, optsDlg) : await dialog.showOpenDialog(optsDlg);
    if (!r || r.canceled || !Array.isArray(r.filePaths)) return [];
    const out = [];
    for (const fp of r.filePaths) {
      try {
        const st = fs.statSync(fp);
        if (!st.isFile()) continue;
        const ext = path.extname(fp).replace(/^\./, '').toLowerCase();
        const detectedPhoto = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'avif'].includes(ext);
        out.push({
          path: fp,
          name: path.basename(fp),
          ext,
          size: st.size,
          mtime: st.mtimeMs,
          kind: isPhoto || detectedPhoto ? 'photo' : 'doc'
        });
      } catch {}
    }
    return out;
  } catch {
    return [];
  } finally {
    isFileDialogOpen = false;
  }
});

ipcMain.handle('file:readBinaryBase64', async (_e, filePath) => {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return { ok: false, error: 'Not a file' };
    if (stat.size > 50 * 1024 * 1024) return { ok: false, error: 'File exceeds 50 MB limit' };
    const buf = fs.readFileSync(filePath);
    const ext = path.extname(filePath).replace(/^\./, '').toLowerCase();
    const mimeMap = {
      pdf: 'application/pdf',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      bmp: 'image/bmp',
      svg: 'image/svg+xml',
      avif: 'image/avif'
    };
    return {
      ok: true,
      name: path.basename(filePath),
      size: stat.size,
      mime: mimeMap[ext] || 'application/octet-stream',
      base64: buf.toString('base64'),
      fileUrl: pathToFileURL(filePath).href
    };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Could not read file' };
  }
});

/* ---------- Spell Checker & Clipboard / Edit IPC ---------- */
ipcMain.handle('spell:setEnabled', (_e, enabled) => {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.session.setSpellCheckerEnabled(Boolean(enabled));
      return true;
    }
  } catch {}
  return false;
});

ipcMain.handle('spell:replace', (_e, word) => {
  try {
    if (mainWindow && !mainWindow.isDestroyed() && typeof word === 'string') {
      mainWindow.webContents.replaceMisspelling(word);
      return true;
    }
  } catch {}
  return false;
});

ipcMain.handle('spell:addWord', (_e, word) => {
  try {
    if (mainWindow && !mainWindow.isDestroyed() && typeof word === 'string' && word.trim()) {
      mainWindow.webContents.session.addWordToSpellCheckerDictionary(word.trim());
      return true;
    }
  } catch {}
  return false;
});

ipcMain.handle('edit:action', (_e, act) => {
  try {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const wc = mainWindow.webContents;
    const allowed = ['cut', 'copy', 'paste', 'delete', 'selectAll', 'undo', 'redo'];
    if (allowed.includes(act) && typeof wc[act] === 'function') {
      wc[act]();
      return true;
    }
  } catch {}
  return false;
});

ipcMain.handle('clipboard:read', () => {
  try {
    let text = clipboard.readText() || '';
    if (!text) {
      try {
        const uriBuf = clipboard.read('text/uri-list');
        if (uriBuf) {
          text = String(uriBuf)
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith('#'))
            .join('\n');
        }
      } catch {}
    }
    return { text, html: clipboard.readHTML() || '' };
  } catch {
    return { text: '', html: '' };
  }
});

ipcMain.handle('clipboard:write', (_e, text) => {
  try {
    clipboard.writeText(String(text ?? ''));
    return true;
  } catch {
    return false;
  }
});

/* ---------- Google Gemini Free API Integration (Secure OS Keyring + Live Free-Tier Auto-Discovery) ---------- */
const AI_KEY_PATH = () => path.join(SESSION_DIR(), 'gemini-ai.dat');
const GEMINI_API_BASE = (process.env.GLYPH_GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
const FALLBACK_FREE_GEMINI_MODELS = [
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite'
];
const MODEL_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // Refresh live catalog every 6 hours automatically
const PER_MODEL_TIMEOUT_MS = 18000; // Fail over quickly if a Free-Tier endpoint stalls
const NON_WRITING_MODEL_RE = /embedding|imagen|veo|tts|audio|live|robotics|computer-use|deep-research|aqa|bisection|vision|image|learnlm|nano|tuning|realtime/i;

let activeAiAbort = null;
const modelDiscoveryCache = {
  keySig: '',
  models: [],
  activeModel: '',
  fetchedAt: 0
};
// Cache per-model thinkingConfig support ('budget0' | 'minimal' | 'none') to avoid repeated 400 retries
const modelThinkingMode = new Map();

function sendAiChunk(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('ai:chunk', payload);
  }
}

function buildThinkingConfig(mode) {
  if (mode === 'minimal') return { thinkingLevel: 'MINIMAL' };
  if (mode === 'low') return { thinkingLevel: 'LOW' };
  if (mode === 'budget0') return { thinkingBudget: 0 };
  return null;
}

function thinkingFallbackChain(cleanModel) {
  if (modelThinkingMode.has(cleanModel)) {
    const cached = modelThinkingMode.get(cleanModel);
    return cached === 'none' ? ['none'] : [cached, 'none'];
  }
  const id = String(cleanModel || '').toLowerCase();
  if (/^gemini-[3-9]|^gemini-\d{2}/.test(id)) return ['minimal', 'low', 'none'];
  if (/^gemini-flash(-lite)?-latest$/.test(id)) return ['budget0', 'minimal', 'low', 'none'];
  if (/^gemini-2\.5/.test(id)) return ['budget0', 'none'];
  return ['none'];
}

function createTimedSignal(parentSignal, timeoutMs) {
  const ac = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ac.abort();
  }, timeoutMs);
  const onParentAbort = () => ac.abort();
  if (parentSignal) {
    if (parentSignal.aborted) ac.abort();
    else parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  return {
    signal: ac.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
    }
  };
}

function keySignature(apiKey) {
  const k = String(apiKey || '').trim();
  if (!k) return '';
  return `${k.length}:${k.slice(0, 6)}:${k.slice(-6)}`;
}

function loadAiStore() {
  try {
    const p = AI_KEY_PATH();
    if (!fs.existsSync(p)) return { apiKey: '', activeModel: '' };
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    let apiKey = '';
    if (raw && raw.data) {
      const buf = Buffer.from(raw.data, 'base64');
      if (raw.enc && safeStorage && safeStorage.isEncryptionAvailable()) {
        apiKey = safeStorage.decryptString(buf);
      } else if (!raw.enc) {
        apiKey = buf.toString('utf8');
      }
    }
    return {
      apiKey: String(apiKey || '').trim(),
      activeModel: String((raw && raw.activeModel) || '')
    };
  } catch {
    return { apiKey: '', activeModel: '' };
  }
}

function saveAiStore(apiKey, activeModel = '') {
  ensureSessionDirs();
  const cleanKey = String(apiKey || '').trim();
  const cleanActive = String(activeModel || '').replace(/^models\//, '').trim();
  let payload;
  if (cleanKey && safeStorage && safeStorage.isEncryptionAvailable()) {
    const encBuf = safeStorage.encryptString(cleanKey);
    payload = { enc: true, data: encBuf.toString('base64'), autoModel: true, activeModel: cleanActive };
  } else {
    payload = { enc: false, data: cleanKey ? Buffer.from(cleanKey, 'utf8').toString('base64') : '', autoModel: true, activeModel: cleanActive };
  }
  const p = AI_KEY_PATH();
  atomicWriteFileSync(p, JSON.stringify(payload, null, 2));
  try { fs.chmodSync(p, 0o600); } catch {}
}

function maskApiKey(key) {
  const k = String(key || '').trim();
  if (!k) return '';
  if (k.length <= 10) return '••••••';
  return k.slice(0, 6) + '••••••••' + k.slice(-4);
}

function scoreFreeTierGeminiModel(rawId) {
  const id = String(rawId || '').replace(/^models\//, '').trim().toLowerCase();
  if (!id || !id.startsWith('gemini-')) return -1;
  if (NON_WRITING_MODEL_RE.test(id)) return -1;

  // Prefer Google's official always-current free-tier floating Flash aliases first
  if (id === 'gemini-flash-latest') return 10000;
  if (id === 'gemini-flash-lite-latest') return 9800;

  // Dynamically score versioned models (Gemini 3.5, 4.0, etc. always outrank older versions automatically)
  const verMatch = id.match(/^gemini-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? parseInt(verMatch[1], 10) : 0;
  const minor = verMatch && verMatch[2] ? parseInt(verMatch[2], 10) : 0;
  let score = major * 1000 + minor * 100;

  if (/-flash-lite\b/.test(id)) score += 450;
  else if (/-flash\b/.test(id)) score += 500;
  else if (/-pro\b/.test(id)) score -= 1500; // Pro is often paid/0-quota on Free Tier — keep as last resort
  else score -= 400;

  if (/-latest\b/.test(id)) score += 90;
  else if (!/-(preview|exp|experimental|\d{3}|\d{2}-\d{2,4})/.test(id)) score += 80;
  else if (/-preview$/.test(id)) score += 40;
  else if (/-preview/.test(id)) score += 20;
  else if (/-exp/.test(id)) score += 10;

  return score;
}

async function discoverGeminiFreeModels(apiKey, { forceRefresh = false, signal } = {}) {
  const sig = keySignature(apiKey);
  const now = Date.now();
  if (
    !forceRefresh &&
    modelDiscoveryCache.keySig === sig &&
    modelDiscoveryCache.models.length > 0 &&
    now - modelDiscoveryCache.fetchedAt < MODEL_CACHE_TTL_MS
  ) {
    return modelDiscoveryCache.models;
  }

  const collected = [];
  let pageToken = '';
  for (let page = 0; page < 2; page++) {
    const qs = pageToken ? `?pageSize=200&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=200';
    const url = `${GEMINI_API_BASE}/models${qs}`;
    const timed = createTimedSignal(signal, 8000);
    let res;
    try {
      res = await fetch(url, {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal: timed.signal
      });
    } catch (err) {
      timed.cleanup();
      if (err && err.name === 'AbortError' && !timed.didTimeout()) throw err;
      break;
    }
    timed.cleanup();

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
      if ((res.status === 400 && /api.?key/i.test(msg)) || res.status === 401) {
        throw new Error('Invalid Gemini API key. Verify your free key from Google AI Studio.');
      }
      if (res.status === 403) {
        throw new Error('API key permission denied. Check your Gemini API key in Google AI Studio.');
      }
      break;
    }

    if (Array.isArray(data.models)) {
      for (const m of data.models) {
        if (!m || !m.name) continue;
        const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        if (methods.length && !methods.includes('generateContent')) continue;
        const id = String(m.name).replace(/^models\//, '').trim();
        const sc = scoreFreeTierGeminiModel(id);
        if (sc >= 0) collected.push({ id, score: sc });
      }
    }
    pageToken = data.nextPageToken || '';
    if (!pageToken) break;
  }

  collected.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const ordered = [];
  const seen = new Set();
  for (const item of collected) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      ordered.push(item.id);
    }
  }
  // Append built-in floating/fallback aliases at the tail in case the catalog returned empty
  for (const fb of FALLBACK_FREE_GEMINI_MODELS) {
    if (!seen.has(fb)) {
      seen.add(fb);
      ordered.push(fb);
    }
  }

  modelDiscoveryCache.keySig = sig;
  modelDiscoveryCache.models = ordered;
  modelDiscoveryCache.fetchedAt = now;
  return ordered;
}

function extractAnswerTextFromCandidate(candidate) {
  const parts = candidate && candidate.content && candidate.content.parts;
  if (!Array.isArray(parts)) return '';
  const answerParts = parts.filter((p) => p && !p.thought && typeof p.text === 'string');
  return answerParts.map((p) => p.text || '').join('');
}

async function invokeSingleGeminiModel({
  apiKey,
  model,
  systemInstruction,
  userPrompt,
  temperature = 0.35,
  maxOutputTokens = 2048,
  stream = false,
  onChunk = null,
  signal
}) {
  const cleanModel = String(model).replace(/^models\//, '').trim();
  const modesToTry = thinkingFallbackChain(cleanModel);
  let useStream = Boolean(stream);

  for (let mi = 0; mi < modesToTry.length; mi++) {
    const tMode = modesToTry[mi];
    const tCfg = buildThinkingConfig(tMode);
    const generationConfig = { temperature, maxOutputTokens };
    if (tCfg) generationConfig.thinkingConfig = tCfg;

    const body = {
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig
    };
    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: systemInstruction }] };
    }

    const endpoint = useStream
      ? `${GEMINI_API_BASE}/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse`
      : `${GEMINI_API_BASE}/models/${encodeURIComponent(cleanModel)}:generateContent`;

    const timed = createTimedSignal(signal, PER_MODEL_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(body),
        signal: timed.signal
      });
    } catch (err) {
      const wasTimeout = timed.didTimeout();
      timed.cleanup();
      if (wasTimeout) {
        const te = new Error(`Model "${cleanModel}" timed out.`);
        te.httpStatus = 504;
        te.model = cleanModel;
        te.retryableModel = true;
        throw te;
      }
      throw err;
    }

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      timed.cleanup();
      const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
      const isAuthErr = (res.status === 400 && /api.?key/i.test(msg)) || res.status === 401 || res.status === 403;

      // Google often returns generic HTTP 400 ("Request contains an invalid argument.") when a model
      // rejects thinkingConfig (thinkingBudget / thinkingLevel) — always fall back cleanly down to 'none'!
      if (res.status === 400 && !isAuthErr && tCfg && mi < modesToTry.length - 1) {
        continue;
      }
      // If streaming itself returned a non-auth 400 even without thinkingConfig, retry non-streaming once
      if (res.status === 400 && !isAuthErr && !tCfg && useStream) {
        useStream = false;
        mi--;
        continue;
      }

      const err = new Error(msg);
      err.httpStatus = res.status;
      err.model = cleanModel;
      if ((res.status === 400 && /api.?key/i.test(msg)) || res.status === 401) {
        err.fatalAuth = true;
        err.message = 'Invalid Gemini API key. Verify your free key from Google AI Studio.';
      } else if (res.status === 403) {
        err.fatalAuth = true;
        err.message = 'API key permission denied. Check your Gemini API key in Google AI Studio.';
      } else if (
        res.status === 404 ||
        res.status === 429 ||
        res.status === 503 ||
        res.status === 500 ||
        res.status === 400
      ) {
        err.retryableModel = true;
      }
      throw err;
    }

    // Remember the working thinkingConfig mode for this model so future calls have zero retries!
    modelThinkingMode.set(cleanModel, tMode);

    const contentType = (res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') : '') || '';
    const isSse = useStream && /text\/event-stream/i.test(contentType) && res.body && typeof res.body[Symbol.asyncIterator] === 'function';

    if (isSse) {
      // Clear initial-response timeout once stream starts flowing
      timed.cleanup();
      const decoder = new TextDecoder('utf-8');
      let buf = '';
      let fullText = '';
      let usage = null;
      let finishReason = '';

      const processSseLine = (rawLine) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') return;
        let obj;
        try { obj = JSON.parse(jsonStr); } catch { return; }
        if (obj.usageMetadata) usage = obj.usageMetadata;
        const cand = obj.candidates && obj.candidates[0];
        if (cand && cand.finishReason) finishReason = cand.finishReason;
        const delta = extractAnswerTextFromCandidate(cand);
        if (delta) {
          fullText += delta;
          if (typeof onChunk === 'function') onChunk({ delta, text: fullText, model: cleanModel });
        }
      };

      for await (const rawChunk of res.body) {
        buf += typeof rawChunk === 'string' ? rawChunk : decoder.decode(rawChunk, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          processSseLine(buf.slice(0, nl));
          buf = buf.slice(nl + 1);
        }
      }
      buf += decoder.decode();
      if (buf.trim()) processSseLine(buf);
      const trimmed = fullText.trim();
      if (!trimmed) {
        const err = new Error(`Gemini returned no text (${finishReason || 'Empty response'}).`);
        err.httpStatus = 200;
        err.model = cleanModel;
        throw err;
      }
      return { text: trimmed, model: cleanModel, usage };
    }

    // Standard JSON response (non-streaming or JSON fallback)
    const data = await res.json().catch(() => ({}));
    timed.cleanup();
    const candidate = data && data.candidates && data.candidates[0];
    let text = extractAnswerTextFromCandidate(candidate).trim();
    if (!text) {
      const parts = candidate && candidate.content && candidate.content.parts;
      if (Array.isArray(parts)) {
        text = parts.map((p) => (p && p.text) || '').join('').trim();
      }
    }
    if (!text) {
      const reason = (candidate && candidate.finishReason) || 'Empty response';
      const err = new Error(`Gemini returned no text (${reason}).`);
      err.httpStatus = 200;
      err.model = cleanModel;
      throw err;
    }
    if (typeof onChunk === 'function') onChunk({ delta: text, text, model: cleanModel });
    return {
      text,
      model: cleanModel,
      usage: (data && data.usageMetadata) || null
    };
  }
}

async function callGeminiAuto({
  apiKey,
  preferredModel = '',
  systemInstruction,
  userPrompt,
  temperature = 0.35,
  maxOutputTokens = 2048,
  stream = false,
  onChunk = null,
  signal,
  forceRefresh = false
}) {
  const sig = keySignature(apiKey);
  const cleanPreferred = String(preferredModel || '').replace(/^models\//, '').trim();

  // Fast path: if we already know a working Free-Tier model (RAM cache or disk-persisted activeModel),
  // invoke it IMMEDIATELY with zero blocking GET /v1beta/models round-trip!
  const cachedWarm = modelDiscoveryCache.keySig === sig ? modelDiscoveryCache.activeModel : '';
  const fastModel = !forceRefresh ? (cachedWarm || cleanPreferred) : '';
  const tried = new Set();
  let lastErr = null;
  let sawRateLimit = false;

  if (fastModel) {
    tried.add(fastModel);
    try {
      const res = await invokeSingleGeminiModel({
        apiKey,
        model: fastModel,
        systemInstruction,
        userPrompt,
        temperature,
        maxOutputTokens,
        stream,
        onChunk,
        signal
      });
      modelDiscoveryCache.keySig = sig;
      modelDiscoveryCache.activeModel = res.model;
      return res;
    } catch (err) {
      if (err && (err.name === 'AbortError' || err.fatalAuth)) throw err;
      lastErr = err;
      if (err && err.httpStatus === 429) sawRateLimit = true;
      if (!err || !err.retryableModel) throw err;
      if (err.httpStatus === 404) {
        modelDiscoveryCache.activeModel = '';
      }
    }
  }

  // Lazy discovery path: only runs on first setup, forceRefresh, or when the fast-path model failed!
  let refreshedOnce = forceRefresh || Boolean(lastErr && lastErr.httpStatus === 404);
  let discovered = await discoverGeminiFreeModels(apiKey, { forceRefresh: refreshedOnce, signal });
  let candidates = discovered.filter((m) => !tried.has(m)).slice(0, 8);

  for (let i = 0; i < candidates.length; i++) {
    const candidateModel = candidates[i];
    if (tried.has(candidateModel)) continue;
    tried.add(candidateModel);
    try {
      const res = await invokeSingleGeminiModel({
        apiKey,
        model: candidateModel,
        systemInstruction,
        userPrompt,
        temperature,
        maxOutputTokens,
        stream,
        onChunk,
        signal
      });
      modelDiscoveryCache.keySig = sig;
      modelDiscoveryCache.activeModel = res.model;
      return res;
    } catch (err) {
      if (err && (err.name === 'AbortError' || err.fatalAuth)) {
        throw err;
      }
      lastErr = err;
      if (err && err.httpStatus === 429) sawRateLimit = true;

      if (err && err.httpStatus === 404 && !refreshedOnce) {
        refreshedOnce = true;
        modelDiscoveryCache.activeModel = '';
        discovered = await discoverGeminiFreeModels(apiKey, { forceRefresh: true, signal });
        const fresh = discovered.filter((m) => !tried.has(m) && !candidates.includes(m));
        candidates = candidates.concat(fresh).slice(0, 10);
      }

      if (!err || !err.retryableModel) {
        throw err;
      }
    }
  }

  if (sawRateLimit) {
    throw new Error('Google Gemini Free Tier rate limit reached across available models. Please wait a few seconds and try again.');
  }
  throw new Error((lastErr && lastErr.message) || 'No available Google Gemini Free Tier model responded. Please check your API key in Google AI Studio.');
}

ipcMain.handle('ai:getConfig', () => {
  const st = loadAiStore();
  const sig = keySignature(st.apiKey);
  const liveActive = modelDiscoveryCache.keySig === sig && modelDiscoveryCache.activeModel
    ? modelDiscoveryCache.activeModel
    : st.activeModel;
  return {
    hasKey: Boolean(st.apiKey),
    maskedKey: maskApiKey(st.apiKey),
    autoModel: true,
    model: liveActive || 'Auto · Free Tier'
  };
});

ipcMain.handle('ai:saveConfig', (_e, opts) => {
  const cur = loadAiStore();
  const nextKey = opts && typeof opts.apiKey === 'string' ? opts.apiKey.trim() : cur.apiKey;
  const sig = keySignature(nextKey);
  const resolved = (opts && opts.activeModel)
    || (modelDiscoveryCache.keySig === sig && modelDiscoveryCache.activeModel)
    || (nextKey === cur.apiKey ? cur.activeModel : '');
  if (modelDiscoveryCache.keySig !== sig) {
    modelDiscoveryCache.keySig = '';
    modelDiscoveryCache.models = [];
    modelDiscoveryCache.activeModel = resolved || '';
    modelDiscoveryCache.fetchedAt = 0;
  }
  saveAiStore(nextKey, resolved);
  return {
    ok: true,
    hasKey: Boolean(nextKey),
    maskedKey: maskApiKey(nextKey),
    autoModel: true,
    model: resolved || 'Auto · Free Tier'
  };
});

ipcMain.handle('ai:clearKey', () => {
  modelDiscoveryCache.keySig = '';
  modelDiscoveryCache.models = [];
  modelDiscoveryCache.activeModel = '';
  modelDiscoveryCache.fetchedAt = 0;
  saveAiStore('', '');
  return { ok: true, hasKey: false, maskedKey: '', autoModel: true, model: 'Auto · Free Tier' };
});

ipcMain.handle('ai:testKey', async (_e, opts) => {
  const cur = loadAiStore();
  const key = (opts && typeof opts.apiKey === 'string' && opts.apiKey.trim()) || cur.apiKey;
  if (!key) return { ok: false, error: 'Please enter a Gemini API key first.' };
  const t0 = Date.now();
  try {
    const r = await callGeminiAuto({
      apiKey: key,
      userPrompt: 'Reply with only the single word: OK',
      temperature: 0,
      maxOutputTokens: 256,
      stream: false,
      forceRefresh: true
    });
    if (cur.apiKey && key === cur.apiKey) {
      saveAiStore(cur.apiKey, r.model);
    }
    return { ok: true, model: r.model, latencyMs: Date.now() - t0 };
  } catch (err) {
    return { ok: false, error: err.message || 'Connection failed' };
  }
});

ipcMain.handle('ai:cancel', () => {
  if (activeAiAbort) {
    try { activeAiAbort.abort(); } catch {}
    activeAiAbort = null;
  }
  return true;
});

ipcMain.handle('ai:generate', async (event, req) => {
  const st = loadAiStore();
  if (!st.apiKey) {
    return { ok: false, needsKey: true, error: 'Connect your free Google Gemini API key to use AI features.' };
  }
  if (activeAiAbort) {
    try { activeAiAbort.abort(); } catch {}
  }
  const ac = new AbortController();
  activeAiAbort = ac;

  const mode = (req && req.mode) || 'refine';
  const inputText = String((req && req.text) || '');
  const instruction = String((req && req.instruction) || '').trim();
  const style = String((req && req.style) || 'bullets');
  const docType = String((req && req.docType) || 'plain');

  if (!inputText.trim()) {
    return { ok: false, error: 'There is no text to process.' };
  }

  let systemInstruction = '';
  let userPrompt = '';
  let temperature = 0.35;

  if (mode === 'summarize') {
    const styleGuides = {
      brief: 'Write a crisp TL;DR summary in 2-4 sentences capturing the core purpose and conclusion.',
      bullets: 'Provide a concise 1-sentence overview followed by 4-7 scannable bullet points of the key takeaways. Use **bold** lead-ins for each bullet.',
      detailed: 'Provide a structured Markdown summary with ### Overview, ### Key Points, and ### Notable Details sections.',
      actions: 'Extract concrete action items, decisions, open questions, and next steps formatted as a clean Markdown checklist (- [ ] ...).'
    };
    systemInstruction =
      'You are an expert editor embedded inside the Glyph desktop text editor. Summarize the provided document accurately and clearly using clean Markdown. Never invent facts not present in the source.';
    userPrompt = `${styleGuides[style] || styleGuides.bullets}\n\nDocument type: ${docType}\n\n---\n${inputText.slice(0, 120000)}`;
    temperature = 0.25;
  } else {
    systemInstruction =
      'You are a precision writing editor embedded inside the Glyph desktop text editor. Refine the user text strictly following their instruction while preserving the original meaning, technical terms, identifiers, URLs, and formatting structure. CRITICAL: Return ONLY the refined text itself — no greetings, no explanations, no quotes, and no surrounding markdown code fences unless the original text was fenced.';
    userPrompt = `Instruction: ${instruction || 'Improve clarity, grammar, flow, and readability while keeping the original intent.'}\n\nText to refine:\n${inputText.slice(0, 60000)}`;
    temperature = 0.3;
  }

  const t0 = Date.now();
  const reqId = (req && req.reqId) || String(t0);
  const maxOutputTokens = mode === 'summarize'
    ? 4096
    : Math.min(8192, Math.max(1024, Math.ceil(inputText.length / 2) + 1024));
  try {
    const result = await callGeminiAuto({
      apiKey: st.apiKey,
      preferredModel: st.activeModel,
      systemInstruction,
      userPrompt,
      temperature,
      maxOutputTokens,
      stream: true,
      onChunk: ({ text: partialText, model: liveModel }) => {
        const target = event && event.sender && !event.sender.isDestroyed() ? event.sender : (mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null);
        if (target) target.send('ai:chunk', { reqId, text: partialText, model: liveModel, elapsedMs: Date.now() - t0 });
      },
      signal: ac.signal
    });
    if (result.model && result.model !== st.activeModel) {
      saveAiStore(st.apiKey, result.model);
    }
    return { ok: true, text: result.text, model: result.model, latencyMs: Date.now() - t0 };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { ok: false, aborted: true, error: 'Request canceled' };
    }
    return { ok: false, error: (err && err.message) || 'AI request failed' };
  } finally {
    if (activeAiAbort === ac) activeAiAbort = null;
  }
});

/* ---------- GitHub Releases Auto-Updater & App Metadata IPC ---------- */
function detectInstallType() {
  if (process.platform === 'win32') {
    if (process.windowsStore) return 'ms-store';
    return process.env.PORTABLE_EXECUTABLE_FILE ? 'win-portable' : 'win-exe';
  }
  if (process.platform === 'linux') {
    if (process.env.SNAP) return 'snap';
    if (process.env.APPIMAGE) return 'appimage';
    if (app.isPackaged) return 'deb';
    return 'dev';
  }
  return process.platform;
}

function getConfiguredUpdateRepo(override) {
  const pkgRepo = (PKG && PKG.glyphUpdate) || {};
  const owner = String((override && override.owner) || pkgRepo.owner || '').trim();
  const repo = String((override && override.repo) || pkgRepo.repo || 'glyph').trim();
  return { owner, repo };
}

function compareSemver(a, b) {
  const parse = (v) =>
    String(v || '0.0.0')
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function pickReleaseAsset(assets, installType) {
  const list = Array.isArray(assets) ? assets : [];
  const findBy = (re) => list.find((a) => a && a.name && re.test(a.name));
  if (installType === 'ms-store') return null;
  if (installType === 'snap') return findBy(/\.snap$/i) || null;
  if (installType === 'deb') return findBy(/glyphbook.*\.deb$/i) || findBy(/\.deb$/i) || findBy(/\.AppImage$/i) || null;
  if (installType === 'appimage') return findBy(/\.AppImage$/i) || findBy(/\.deb$/i) || null;
  if (installType === 'win-portable') return findBy(/portable.*\.exe$/i) || findBy(/\.exe$/i) || null;
  if (installType === 'win-exe') return findBy(/setup.*\.exe$/i) || findBy(/\.exe$/i) || null;
  return findBy(/\.deb$/i) || findBy(/\.AppImage$/i) || findBy(/\.exe$/i) || null;
}

function sendUpdateProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:progress', payload);
  }
}

function isAllowedUpdateDownloadUrl(url) {
  if (typeof url !== 'string' || !url) return false;
  if (/^https:\/\//i.test(url)) return true;
  if (process.env.GLYPH_GITHUB_API_BASE && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(url)) {
    return true;
  }
  return false;
}

function getBasePatchNumber() {
  return Math.max(0, Number(PKG && PKG.glyphPatch) || 0);
}

ipcMain.handle('app:getInfo', () => {
  const repoInfo = getConfiguredUpdateRepo();
  const basePatch = getBasePatchNumber();
  const patchInfo = hotPatchManager
    ? hotPatchManager.getInfo()
    : { patchNumber: 0, pendingPatchNumber: 0, installedAt: '', notes: '', isPatched: false };
  return {
    version: getAppVersion(),
    basePatchNumber: basePatch,
    patchNumber: Math.max(basePatch, Number(patchInfo.patchNumber) || 0),
    pendingPatchNumber: Number(patchInfo.pendingPatchNumber) || 0,
    patchInstalledAt: patchInfo.installedAt,
    isPatched: patchInfo.isPatched,
    platform: process.platform,
    installType: detectInstallType(),
    updateRepo: repoInfo,
    aptRepoUrl: repoInfo.owner ? `https://${repoInfo.owner}.github.io/${repoInfo.repo}` : ''
  };
});

ipcMain.handle('update:check', async (_e, override) => {
  const currentVersion = getAppVersion();
  const basePatch = getBasePatchNumber();
  const patchInfo = hotPatchManager ? hotPatchManager.getInfo() : { patchNumber: 0, pendingPatchNumber: 0 };
  const installedPatch = Math.max(basePatch, Number(patchInfo.patchNumber) || 0, Number(patchInfo.pendingPatchNumber) || 0);
  const installType = detectInstallType();
  const { owner, repo } = getConfiguredUpdateRepo(override);

  if (!owner || !repo) {
    return {
      ok: true,
      configured: false,
      currentVersion,
      installedPatch,
      installType,
      error: 'GitHub release repository is not configured yet. Set owner/repo in Settings or package.json.'
    };
  }

  try {
    const githubApiBase = (process.env.GLYPH_GITHUB_API_BASE || 'https://api.github.com').replace(/\/+$/, '');
    const apiUrl = `${githubApiBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/latest`;
    const res = await fetch(apiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Glyph/${currentVersion}`
      }
    });
    if (res.status === 404) {
      return {
        ok: true,
        configured: true,
        hasUpdate: false,
        currentVersion,
        installedPatch,
        latestVersion: currentVersion,
        installType,
        releaseUrl: `https://github.com/${owner}/${repo}/releases`,
        note: 'No published GitHub releases found yet.'
      };
    }
    if (!res.ok) {
      throw new Error(`GitHub API returned HTTP ${res.status}`);
    }
    const data = await res.json();
    const latestVersion = String(data.tag_name || data.name || currentVersion).replace(/^v/i, '');
    const cmp = compareSemver(latestVersion, currentVersion);
    const picked = pickReleaseAsset(data.assets, installType);
    const assetPayload = picked
      ? {
          name: picked.name,
          size: picked.size || 0,
          downloadUrl: picked.browser_download_url
        }
      : null;

    // Same-version Option A Hot Patch / Same-Version Build Detection
    // Microsoft Store (MSIX/APPX) Policy 10.2.4: updates are delivered strictly through the Store.
    if (installType !== 'ms-store' && cmp === 0 && Array.isArray(data.assets)) {
      const manifestAsset = data.assets.find((a) => a && a.name === 'patch-manifest.json');
      if (manifestAsset && isAllowedUpdateDownloadUrl(manifestAsset.browser_download_url)) {
        try {
          const mRes = await fetch(manifestAsset.browser_download_url, {
            redirect: 'follow',
            headers: { 'User-Agent': `Glyph/${currentVersion}` }
          });
          if (mRes.ok) {
            const manifest = await mRes.json();
            const remotePatch = Number(manifest && manifest.patch) || 0;
            const targetVer = String((manifest && manifest.version) || latestVersion).replace(/^v/i, '');
            if (targetVer === currentVersion && remotePatch > installedPatch) {
              const requiresFull = Boolean(manifest.requiresFullInstaller);
              const bundleName = String(manifest.bundleName || 'patch-bundle.json');
              const bundleAsset = data.assets.find((a) => a && a.name === bundleName);
              const patchDownloadUrl =
                (bundleAsset && bundleAsset.browser_download_url) ||
                (isAllowedUpdateDownloadUrl(manifest.bundleUrl) ? manifest.bundleUrl : '');

              if (!requiresFull && patchDownloadUrl) {
                return {
                  ok: true,
                  configured: true,
                  hasUpdate: true,
                  isHotPatch: true,
                  currentVersion,
                  latestVersion,
                  installedPatch,
                  patchNumber: remotePatch,
                  patchNotes: String(manifest.notes || ''),
                  patchSize: Number(manifest.bundleSize) || (bundleAsset && bundleAsset.size) || 0,
                  patchSha256: String(manifest.bundleSha256 || ''),
                  patchDownloadUrl,
                  releaseName: `GlyphBook v${currentVersion} (Patch ${remotePatch})`,
                  releaseNotes: String(manifest.notes || data.body || ''),
                  publishedAt: manifest.releasedAt || data.published_at || '',
                  releaseUrl: data.html_url || `https://github.com/${owner}/${repo}/releases`,
                  installType,
                  aptRepoUrl: `https://${owner}.github.io/${repo}`,
                  asset: assetPayload
                };
              }
              // Same-version full installer fallback (e.g. when main.js or native binaries changed)
              return {
                ok: true,
                configured: true,
                hasUpdate: true,
                isHotPatch: false,
                isSameVersionBuild: true,
                currentVersion,
                latestVersion,
                installedPatch,
                patchNumber: remotePatch,
                releaseName: `GlyphBook v${currentVersion} (Patch ${remotePatch} — Full Update)`,
                releaseNotes: String(manifest.notes || data.body || ''),
                publishedAt: manifest.releasedAt || data.published_at || '',
                releaseUrl: data.html_url || `https://github.com/${owner}/${repo}/releases`,
                installType,
                aptRepoUrl: `https://${owner}.github.io/${repo}`,
                asset: assetPayload
              };
            }
          }
        } catch {
          // Non-fatal: fall through to up-to-date status if patch-manifest cannot be fetched
        }
      }
    }

    const hasUpdate = cmp > 0;
    return {
      ok: true,
      configured: true,
      hasUpdate,
      isHotPatch: false,
      currentVersion,
      installedPatch,
      latestVersion,
      releaseName: data.name || `GlyphBook v${latestVersion}`,
      releaseNotes: data.body || '',
      publishedAt: data.published_at || '',
      releaseUrl: data.html_url || `https://github.com/${owner}/${repo}/releases`,
      installType,
      aptRepoUrl: `https://${owner}.github.io/${repo}`,
      asset: assetPayload
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      currentVersion,
      installedPatch,
      installType,
      error: (err && err.message) || 'Could not check for updates'
    };
  }
});

ipcMain.handle('update:installPatch', async (_e, opts) => {
  if (process.windowsStore) {
    return { ok: false, error: 'Microsoft Store builds are updated automatically via the Microsoft Store.' };
  }
  const { downloadUrl, expectedSha256, patchNumber } = opts || {};
  if (!isAllowedUpdateDownloadUrl(downloadUrl)) {
    return { ok: false, error: 'Invalid patch download URL' };
  }
  const mgr = initHotPatchSystem();
  try {
    sendUpdateProgress({
      phase: 'downloading',
      percent: 5,
      downloadedBytes: 0,
      totalBytes: 0,
      message: `Downloading Patch ${patchNumber || ''}…`
    });
    const res = await fetch(downloadUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': `Glyph/${app.getVersion()}` }
    });
    if (!res.ok || !res.body) {
      throw new Error(`Patch download failed (HTTP ${res.status})`);
    }
    const totalBytes = Number(res.headers.get('content-length') || 0);
    const chunks = [];
    let downloadedBytes = 0;
    for await (const chunk of res.body) {
      const buf = Buffer.from(chunk);
      chunks.push(buf);
      downloadedBytes += buf.length;
      const pct = totalBytes > 0 ? Math.min(85, Math.round((downloadedBytes / totalBytes) * 85)) : 45;
      sendUpdateProgress({
        phase: 'downloading',
        percent: pct,
        downloadedBytes,
        totalBytes,
        message: `Downloading Patch ${patchNumber || ''}…`
      });
    }
    const fullBuf = Buffer.concat(chunks);
    sendUpdateProgress({
      phase: 'installing',
      percent: 90,
      downloadedBytes,
      totalBytes: totalBytes || downloadedBytes,
      message: 'Verifying SHA-256 & applying hot patch…'
    });
    const result = mgr.installBundleBuffer(fullBuf, {
      expectedSha256: String(expectedSha256 || ''),
      expectedPatch: Number(patchNumber) || 0
    });
    if (!result.ok) {
      sendUpdateProgress({ phase: 'error', percent: 0, message: result.error });
      return result;
    }
    sendUpdateProgress({
      phase: 'done',
      percent: 100,
      downloadedBytes,
      totalBytes: totalBytes || downloadedBytes,
      message: `Patch ${result.patchNumber} applied! Ready to restart.`
    });
    return { ...result, readyToRestart: true };
  } catch (err) {
    const msg = (err && err.message) || 'Patch installation failed';
    sendUpdateProgress({ phase: 'error', percent: 0, message: msg });
    return { ok: false, error: msg };
  }
});

ipcMain.handle('update:rollbackPatch', () => {
  const mgr = initHotPatchSystem();
  return mgr.rollback('user-requested');
});

ipcMain.handle('app:relaunch', () => {
  isQuitting = true;
  if (syncManager) syncManager.disposeAll();
  if (scheduleManager) scheduleManager.stop();
  setTimeout(() => {
    app.relaunch();
    app.exit(0);
  }, 150);
  return { ok: true };
});

ipcMain.handle('app:quitFull', () => {
  isQuitting = true;
  app.quit();
  return { ok: true };
});

/* ---------- Schedule Events & Notification IPC (Active While Glyph Is Open) ---------- */
ipcMain.handle('schedule:getAll', () => {
  initScheduleAndSyncSystems();
  return {
    ok: true,
    ...scheduleManager.getSnapshot(),
    notificationSupported: Boolean(Notification && typeof Notification.isSupported === 'function' && Notification.isSupported())
  };
});

ipcMain.handle('schedule:saveEvent', (_e, evt) => {
  initScheduleAndSyncSystems();
  return scheduleManager.saveEvent(evt);
});

ipcMain.handle('schedule:deleteEvent', (_e, id) => {
  initScheduleAndSyncSystems();
  return scheduleManager.deleteEvent(id);
});

ipcMain.handle('schedule:snoozeEvent', (_e, opts) => {
  initScheduleAndSyncSystems();
  const { id, minutes } = opts || {};
  return scheduleManager.snoozeEvent(id, minutes);
});

ipcMain.handle('schedule:markDone', (_e, opts) => {
  initScheduleAndSyncSystems();
  const { id, done, occurrenceDate } = opts || {};
  return scheduleManager.markDone(id, done, occurrenceDate);
});

ipcMain.handle('schedule:setPrefs', (_e, partial) => {
  initScheduleAndSyncSystems();
  return scheduleManager.setPrefs(partial);
});

ipcMain.handle('schedule:checkNow', (_e, nowMs) => {
  initScheduleAndSyncSystems();
  const fired = scheduleManager.checkDueReminders(typeof nowMs === 'number' ? nowMs : Date.now());
  return { ok: true, firedCount: fired.length, fired };
});

ipcMain.handle('schedule:testNotification', () => {
  initScheduleAndSyncSystems();
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  emitNativeScheduleNotification({
    event: {
      id: '__test__',
      title: 'Test Scheduled Reminder',
      date: today,
      time: `${hh}:${mm}`,
      color: '#6366f1',
      notes: 'Notifications are working! Reminders will fire even when Glyph is closed to the tray.'
    },
    occurrenceDate: today,
    isSnooze: false,
    leadMin: 0,
    firedAt: Date.now()
  });
  return { ok: true };
});

/* ---------- Shared Tracker Real-Time Sync IPC (Firebase RTDB Spark + AES-256-GCM) ---------- */
ipcMain.handle('sync:getConfig', () => ({
  ok: true,
  defaultDbUrl: DEFAULT_SHARED_DB_URL,
  rulesJson: HARDENED_RULES_JSON,
  maxSizeKb: 150
}));

ipcMain.handle('sync:testDbUrl', async (_e, opts) => {
  initScheduleAndSyncSystems();
  return syncManager.testDbUrl(opts && opts.dbUrl);
});

ipcMain.handle('sync:createRoom', async (_e, opts) => {
  initScheduleAndSyncSystems();
  return syncManager.createRoom(opts || {});
});

ipcMain.handle('sync:joinRoom', async (_e, opts) => {
  initScheduleAndSyncSystems();
  return syncManager.joinRoom(opts || {});
});

ipcMain.handle('sync:subscribe', (_e, opts) => {
  initScheduleAndSyncSystems();
  const { tabId, shareCode, startPaused } = opts || {};
  return syncManager.subscribe(tabId, shareCode, { startPaused: Boolean(startPaused) });
});

ipcMain.handle('sync:unsubscribe', (_e, opts) => {
  initScheduleAndSyncSystems();
  return syncManager.unsubscribe(opts && opts.tabId);
});

ipcMain.handle('sync:setActiveTab', (_e, opts) => {
  initScheduleAndSyncSystems();
  const { tabId, graceMs } = opts || {};
  return syncManager.setActiveTab(tabId || null, typeof graceMs === 'number' ? { graceMs } : {});
});

ipcMain.handle('sync:push', async (_e, opts) => {
  initScheduleAndSyncSystems();
  const { tabId, shareCode, trackerData, fileData, payload } = opts || {};
  const body = payload !== undefined ? payload : fileData !== undefined ? fileData : trackerData;
  return syncManager.pushTrackerData(tabId, shareCode, body);
});

ipcMain.handle('update:downloadAndInstall', async (_e, opts) => {
  if (process.windowsStore) {
    return { ok: false, error: 'Microsoft Store builds are updated automatically via the Microsoft Store.' };
  }
  const { downloadUrl, fileName, installType: reqType } = opts || {};
  if (!downloadUrl || !/^https:\/\//i.test(downloadUrl)) {
    return { ok: false, error: 'Invalid download URL' };
  }
  const installType = reqType || detectInstallType();
  const safeName = path.basename(fileName || 'glyph-update').replace(/[^a-zA-Z0-9._ -]/g, '_');
  const tmpFile = path.join(os.tmpdir(), `glyph-upd-${Date.now()}-${safeName}`);

  try {
    sendUpdateProgress({ phase: 'downloading', percent: 0, downloadedBytes: 0, totalBytes: 0, message: `Downloading ${safeName}…` });
    const res = await fetch(downloadUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': `Glyph/${app.getVersion()}` }
    });
    if (!res.ok || !res.body) {
      throw new Error(`Download failed (HTTP ${res.status})`);
    }
    const totalBytes = Number(res.headers.get('content-length') || 0);
    const outStream = fs.createWriteStream(tmpFile);
    let downloadedBytes = 0;
    let lastEmit = 0;

    for await (const chunk of res.body) {
      outStream.write(chunk);
      downloadedBytes += chunk.length;
      const now = Date.now();
      if (now - lastEmit > 120) {
        lastEmit = now;
        const percent = totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
        sendUpdateProgress({ phase: 'downloading', percent, downloadedBytes, totalBytes, message: `Downloading ${safeName}…` });
      }
    }
    await new Promise((resolve, reject) => {
      outStream.on('finish', resolve);
      outStream.on('error', reject);
      outStream.end();
    });
    sendUpdateProgress({ phase: 'downloading', percent: 100, downloadedBytes, totalBytes: totalBytes || downloadedBytes, message: 'Download complete' });

    if (installType === 'deb' && /\.deb$/i.test(safeName)) {
      sendUpdateProgress({ phase: 'installing', percent: 100, message: 'Installing update (authenticate in system prompt)…' });
      const exitCode = await new Promise((resolve, reject) => {
        const child = spawn('pkexec', ['dpkg', '-i', tmpFile], { stdio: 'ignore' });
        child.on('error', reject);
        child.on('close', (code) => resolve(code));
      });
      try { fs.unlinkSync(tmpFile); } catch {}
      if (exitCode !== 0) {
        if (exitCode === 126 || exitCode === 127) {
          return { ok: false, canceled: true, error: 'System authentication was canceled.' };
        }
        return { ok: false, error: `dpkg installation exited with code ${exitCode}` };
      }
      sendUpdateProgress({ phase: 'done', percent: 100, message: 'Update installed! Restarting GlyphBook…' });
      isQuitting = true;
      setTimeout(() => {
        if (syncManager) syncManager.disposeAll();
        app.relaunch();
        app.exit(0);
      }, 650);
      return { ok: true, relaunching: true };
    }

    if (installType === 'appimage' && process.env.APPIMAGE && /\.AppImage$/i.test(safeName)) {
      sendUpdateProgress({ phase: 'installing', percent: 100, message: 'Replacing AppImage…' });
      fs.chmodSync(tmpFile, 0o755);
      const target = process.env.APPIMAGE;
      try {
        fs.renameSync(tmpFile, target);
      } catch {
        fs.copyFileSync(tmpFile, target);
        fs.chmodSync(target, 0o755);
        try { fs.unlinkSync(tmpFile); } catch {}
      }
      sendUpdateProgress({ phase: 'done', percent: 100, message: 'AppImage updated! Restarting GlyphBook…' });
      isQuitting = true;
      setTimeout(() => {
        if (syncManager) syncManager.disposeAll();
        app.relaunch({ execPath: target });
        app.exit(0);
      }, 650);
      return { ok: true, relaunching: true };
    }

    // Windows Setup installer (.exe NSIS): launch installer directly & exit cleanly
    if (process.platform === 'win32' && /setup.*\.exe$/i.test(safeName)) {
      sendUpdateProgress({ phase: 'done', percent: 100, message: 'Launching GlyphBook Setup installer…' });
      try {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('app:request-flush', getWindowBoundsSnapshot());
        }
      } catch {}
      isQuitting = true;
      setTimeout(() => {
        if (syncManager) syncManager.disposeAll();
        try {
          const child = spawn(tmpFile, [], { detached: true, stdio: 'ignore' });
          child.unref();
        } catch {}
        app.exit(0);
      }, 450);
      return { ok: true, relaunching: true };
    }

    // Windows Portable .exe: replace running executable IN PLACE (preserving all Desktop, Start Menu, Taskbar & PATH shortcuts!)
    if (process.platform === 'win32' && /\.exe$/i.test(safeName)) {
      const runningExe = process.env.PORTABLE_EXECUTABLE_FILE || (app.isPackaged ? process.execPath : '');
      const defaultInstallDir = path.join(process.env.LOCALAPPDATA || os.homedir(), 'GlyphBook');
      const isTempLaunch = !runningExe || runningExe.toLowerCase().startsWith(os.tmpdir().toLowerCase());
      const targetExe = isTempLaunch ? path.join(defaultInstallDir, 'GlyphBook.exe') : runningExe;
      const targetDir = path.dirname(targetExe);

      try {
        fs.mkdirSync(targetDir, { recursive: true });
        const batPath = path.join(os.tmpdir(), `glyph-win-update-${Date.now()}.cmd`);
        const escBat = (p) => String(p).replace(/%/g, '%%');
        const batBody = [
          '@echo off',
          'setlocal',
          `set "PID=${process.pid}"`,
          `set "SRC=${escBat(tmpFile)}"`,
          `set "DST=${escBat(targetExe)}"`,
          'set /a TRIES=0',
          ':wait_exit',
          'tasklist /FI "PID eq %PID%" 2>NUL | find /I "%PID%" >NUL',
          'if not errorlevel 1 (',
          '  set /a TRIES+=1',
          '  if %TRIES% LSS 40 (',
          '    ping -n 2 127.0.0.1 >NUL',
          '    goto wait_exit',
          '  )',
          ')',
          'set /a COPY_TRIES=0',
          ':copy_retry',
          'move /Y "%SRC%" "%DST%" >NUL 2>&1',
          'if errorlevel 1 (',
          '  copy /Y "%SRC%" "%DST%" >NUL 2>&1',
          '  if errorlevel 1 (',
          '    set /a COPY_TRIES+=1',
          '    if %COPY_TRIES% LSS 15 (',
          '      ping -n 2 127.0.0.1 >NUL',
          '      goto copy_retry',
          '    )',
          '  ) else (',
          '    del /F /Q "%SRC%" >NUL 2>&1',
          '  )',
          ')',
          'start "" "%DST%"',
          'del /F /Q "%~f0" >NUL 2>&1'
        ].join('\r\n') + '\r\n';

        fs.writeFileSync(batPath, batBody, 'ascii');
        sendUpdateProgress({ phase: 'done', percent: 100, message: 'Applying update in place & restarting GlyphBook…' });

        // Flush session before exiting so zero unsaved drafts are lost
        try {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('app:request-flush', getWindowBoundsSnapshot());
          }
        } catch {}

        isQuitting = true;
        setTimeout(() => {
          if (syncManager) syncManager.disposeAll();
          try {
            const child = spawn('cmd.exe', ['/d', '/s', '/c', `"${batPath}"`], {
              detached: true,
              stdio: 'ignore',
              windowsHide: true,
              windowsVerbatimArguments: true
            });
            child.unref();
          } catch {}
          app.exit(0);
        }, 650);
        return { ok: true, relaunching: true, targetPath: targetExe };
      } catch (winErr) {
        // Fallback: save to Downloads if target folder is read-only
        const downloadsDir = app.getPath('downloads');
        const finalPath = path.join(downloadsDir, safeName);
        try {
          fs.copyFileSync(tmpFile, finalPath);
          fs.unlinkSync(tmpFile);
        } catch {}
        const outPath = fs.existsSync(finalPath) ? finalPath : tmpFile;
        sendUpdateProgress({ phase: 'done', percent: 100, message: `Saved to Downloads. Launching ${safeName}…` });
        shell.openPath(outPath).catch(() => {});
        return { ok: true, downloadedPath: outPath };
      }
    }

    // Non-Windows dev/fallback: move cleanly to Downloads and reveal!
    const downloadsDir = app.getPath('downloads');
    const finalPath = path.join(downloadsDir, safeName);
    try {
      fs.copyFileSync(tmpFile, finalPath);
      fs.unlinkSync(tmpFile);
    } catch {
      // keep tmpFile if downloads copy fails
    }
    const outPath = fs.existsSync(finalPath) ? finalPath : tmpFile;
    shell.showItemInFolder(outPath);
    sendUpdateProgress({ phase: 'done', percent: 100, message: `Downloaded to ${outPath}` });
    return { ok: true, downloadedPath: outPath };
  } catch (err) {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
    sendUpdateProgress({ phase: 'error', percent: 0, message: (err && err.message) || 'Update failed' });
    return { ok: false, error: (err && err.message) || 'Update failed' };
  }
});

/* ---------- Clipboard Pasted Image Save (Markdown & Rich Text) ---------- */
ipcMain.handle('image:savePasted', async (_e, opts) => {
  try {
    const dataUrl = String((opts && opts.dataUrl) || '');
    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) return { ok: false, error: 'Invalid image data' };
    let ext = match[1].toLowerCase().replace('jpeg', 'jpg').replace('svg+xml', 'svg').replace(/[^a-z0-9]/g, '');
    if (!ext || ext.length > 5) ext = 'png';
    const buf = Buffer.from(match[2], 'base64');
    if (!buf.length || buf.length > 20 * 1024 * 1024) {
      return { ok: false, error: 'Image is empty or exceeds 20 MB limit' };
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const rand = Math.random().toString(36).slice(2, 6);
    const fileName = `glyph-img-${stamp}-${rand}.${ext}`;

    let targetDir = '';
    let relativePath = '';
    const docPath = opts && typeof opts.docPath === 'string' ? opts.docPath.trim() : '';
    if (docPath) {
      try {
        const candidateDir = path.join(path.dirname(docPath), 'assets');
        fs.mkdirSync(candidateDir, { recursive: true });
        targetDir = candidateDir;
        relativePath = `assets/${fileName}`;
      } catch {
        targetDir = '';
      }
    }
    if (!targetDir) {
      targetDir = path.join(SESSION_DIR(), 'pasted-images');
      fs.mkdirSync(targetDir, { recursive: true });
    }
    const filePath = path.join(targetDir, fileName);
    fs.writeFileSync(filePath, buf);
    const fileUrl = pathToFileURL(filePath).href;
    return {
      ok: true,
      filePath,
      fileName,
      relativePath: relativePath || fileUrl,
      fileUrl
    };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Failed to save pasted image' };
  }
});

/* ---------- Floating Always-on-Top Sticky Notes Window ---------- */
let stickyWindow = null;
let stickyMode = 'card';
let stickyCardBounds = { width: 376, height: 438 };
let stickyThemeSnapshot = null;
// Generous 128x128 transparent canvas around the 54px orb so Gaussian blur fades smoothly to 0 alpha without square window clipping
const STICKY_ORB_SIZE = 128;
const STICKIES_PATH = () => path.join(app.getPath('userData'), 'glyph-stickies.json');

function getStickyThemeSnapshot() {
  if (stickyThemeSnapshot) return stickyThemeSnapshot;
  const meta = readJsonSafe(META_PATH()) || readJsonSafe(META_BAK_PATH()) || {};
  return {
    theme: meta.theme === 'light' ? 'light' : 'dark',
    appTheme: meta.appTheme || meta.theme || 'dark',
    customTheme: (meta.customTheme && typeof meta.customTheme === 'object') ? meta.customTheme : {}
  };
}

function loadStickiesData() {
  const saved = readJsonSafe(STICKIES_PATH());
  if (saved && Array.isArray(saved.notes) && saved.notes.length) {
    return saved;
  }
  const now = Date.now();
  return {
    activeId: 'sticky-1',
    opacity: 0.94,
    mode: 'card',
    notes: [
      {
        id: 'sticky-1',
        title: 'Quick Note',
        content: '',
        color: 'amber',
        updatedAt: now
      }
    ]
  };
}

function saveStickiesData(data) {
  if (!data || typeof data !== 'object') return false;
  try {
    atomicWriteFileSync(STICKIES_PATH(), JSON.stringify(data, null, 2));
    return true;
  } catch {
    return false;
  }
}

function clampWindowToWorkArea(x, y, width, height) {
  let display = null;
  try {
    display = screen.getDisplayMatching({ x: Math.round(x), y: Math.round(y), width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });
  } catch {
    display = screen.getPrimaryDisplay();
  }
  const wa = (display && display.workArea) || { x: 0, y: 0, width: 1280, height: 800 };
  const clampedX = Math.max(wa.x + 8, Math.min(Math.round(x), wa.x + wa.width - width - 8));
  const clampedY = Math.max(wa.y + 8, Math.min(Math.round(y), wa.y + wa.height - height - 8));
  return { x: clampedX, y: clampedY, width: Math.round(width), height: Math.round(height) };
}

function createOrShowStickyWindow(opts) {
  const requestedMode = opts && (opts.mode === 'orb' || opts.mode === 'card') ? opts.mode : null;
  if (stickyWindow && !stickyWindow.isDestroyed()) {
    if (requestedMode && requestedMode !== stickyMode) {
      applyStickyWindowMode(requestedMode);
    } else if (stickyMode === 'orb' && !(opts && opts.keepOrb)) {
      applyStickyWindowMode('card');
    }
    stickyWindow.show();
    stickyWindow.focus();
    stickyWindow.webContents.send('sticky:mode-changed', stickyMode);
    return { ok: true, mode: stickyMode };
  }

  const data = loadStickiesData();
  stickyMode = requestedMode || (data.mode === 'orb' ? 'orb' : 'card');
  const savedBounds = data.cardBounds || {};
  stickyCardBounds = {
    width: Math.max(304, Math.min(Number(savedBounds.width) || 376, 700)),
    height: Math.max(308, Math.min(Number(savedBounds.height) || 438, 840))
  };

  const primary = screen.getPrimaryDisplay().workArea;
  const initW = stickyMode === 'orb' ? STICKY_ORB_SIZE : stickyCardBounds.width;
  const initH = stickyMode === 'orb' ? STICKY_ORB_SIZE : stickyCardBounds.height;
  const defaultX = typeof data.posX === 'number' ? data.posX : (primary.x + primary.width - initW - 28);
  const defaultY = typeof data.posY === 'number' ? data.posY : (primary.y + 92);
  const clamped = clampWindowToWorkArea(defaultX, defaultY, initW, initH);

  const winIconIco = path.join(__dirname, '..', 'build', 'icon.ico');
  const winIconPng = path.join(__dirname, '..', 'build', 'icon.png');
  const iconPath = process.platform === 'win32' && fs.existsSync(winIconIco) ? winIconIco : winIconPng;

  const stickyWinOpts = {
    x: clamped.x,
    y: clamped.y,
    width: clamped.width,
    height: clamped.height,
    minWidth: stickyMode === 'orb' ? STICKY_ORB_SIZE : 304,
    minHeight: stickyMode === 'orb' ? STICKY_ORB_SIZE : 308,
    maxWidth: 700,
    maxHeight: 840,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: true,
    resizable: stickyMode !== 'orb',
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    focusable: true,
    backgroundColor: '#00000000',
    title: 'GlyphBook Sticky Notes',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: true
    }
  };
  // On Linux/GNOME/Ubuntu Dock, setting window type='utility' prevents an extra window dot under Glyph's dock icon!
  if (process.platform === 'linux') {
    stickyWinOpts.type = 'utility';
  } else if (fs.existsSync(iconPath)) {
    stickyWinOpts.icon = iconPath;
  }

  stickyWindow = new BrowserWindow(stickyWinOpts);

  stickyWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const mod = process.platform === 'darwin' ? input.meta : input.control;
    if (!mod) return;
    if (input.shift && !input.alt && (input.code === 'Space' || input.key === ' ')) {
      event.preventDefault();
      toggleQuickCaptureWindow();
    } else if (input.alt && !input.shift && (input.code === 'KeyN' || String(input.key || '').toLowerCase() === 'n')) {
      event.preventDefault();
      toggleQuickCaptureWindow();
    }
  });

  try {
    stickyWindow.setSkipTaskbar(true);
    stickyWindow.setAlwaysOnTop(true, 'floating');
    stickyWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {}

  stickyWindow.once('ready-to-show', () => {
    if (!stickyWindow || stickyWindow.isDestroyed()) return;
    try {
      stickyWindow.setSkipTaskbar(true);
      stickyWindow.setAlwaysOnTop(true, 'floating');
    } catch {}
    stickyWindow.show();
  });

  stickyWindow.on('show', () => {
    if (!stickyWindow || stickyWindow.isDestroyed()) return;
    try {
      stickyWindow.setSkipTaskbar(true);
    } catch {}
  });

  stickyWindow.loadFile(resolveRendererHtml('sticky.html'));

  stickyWindow.on('resized', () => {
    if (!stickyWindow || stickyWindow.isDestroyed() || stickyMode !== 'card') return;
    const b = stickyWindow.getBounds();
    stickyCardBounds = { width: b.width, height: b.height };
  });

  stickyWindow.on('moved', () => {
    if (!stickyWindow || stickyWindow.isDestroyed()) return;
    const b = stickyWindow.getBounds();
    const cur = loadStickiesData();
    cur.posX = b.x;
    cur.posY = b.y;
    cur.cardBounds = stickyCardBounds;
    cur.mode = stickyMode;
    saveStickiesData(cur);
  });

  stickyWindow.on('closed', () => {
    stickyWindow = null;
  });

  return { ok: true, mode: stickyMode };
}

function applyStickyWindowMode(nextMode) {
  if (!stickyWindow || stickyWindow.isDestroyed()) return;
  const target = nextMode === 'orb' ? 'orb' : 'card';
  const curBounds = stickyWindow.getBounds();
  if (stickyMode === 'card') {
    stickyCardBounds = {
      width: Math.max(304, Math.min(curBounds.width, 700)),
      height: Math.max(308, Math.min(curBounds.height, 840))
    };
  }
  stickyMode = target;

  if (target === 'orb') {
    // Anchor orb to top-right corner of the card (accounting for transparent blur bleed) so collapsing feels natural
    const orbX = curBounds.x + curBounds.width - STICKY_ORB_SIZE + 12;
    const orbY = curBounds.y - 12;
    const next = clampWindowToWorkArea(orbX, orbY, STICKY_ORB_SIZE, STICKY_ORB_SIZE);
    stickyWindow.setResizable(false);
    stickyWindow.setMinimumSize(STICKY_ORB_SIZE, STICKY_ORB_SIZE);
    stickyWindow.setBounds(next, false);
  } else {
    // Expand leftward from the orb's right edge so it stays pinned where user placed it
    const cardX = curBounds.x + curBounds.width - stickyCardBounds.width - 12;
    const cardY = curBounds.y + 12;
    const next = clampWindowToWorkArea(cardX, cardY, stickyCardBounds.width, stickyCardBounds.height);
    stickyWindow.setMinimumSize(304, 308);
    stickyWindow.setResizable(true);
    stickyWindow.setBounds(next, false);
  }
  try {
    stickyWindow.setSkipTaskbar(true);
    stickyWindow.setAlwaysOnTop(true, 'floating');
  } catch {}
  const data = loadStickiesData();
  const b = stickyWindow.getBounds();
  data.mode = stickyMode;
  data.posX = b.x;
  data.posY = b.y;
  data.cardBounds = stickyCardBounds;
  saveStickiesData(data);
  if (!stickyWindow.isDestroyed()) {
    stickyWindow.webContents.send('sticky:mode-changed', stickyMode);
  }
}

ipcMain.handle('sticky:open', (_e, opts) => createOrShowStickyWindow(opts));
ipcMain.handle('sticky:close', () => {
  if (stickyWindow && !stickyWindow.isDestroyed()) {
    stickyWindow.close();
  }
  return { ok: true };
});
ipcMain.handle('sticky:load', () => ({ ...loadStickiesData(), mode: stickyMode, mainTheme: getStickyThemeSnapshot() }));
ipcMain.handle('sticky:syncTheme', (_e, themePayload) => {
  if (themePayload && typeof themePayload === 'object') {
    stickyThemeSnapshot = {
      theme: themePayload.theme === 'light' ? 'light' : 'dark',
      appTheme: themePayload.appTheme || themePayload.theme || 'dark',
      customTheme: (themePayload.customTheme && typeof themePayload.customTheme === 'object') ? themePayload.customTheme : {}
    };
    if (stickyWindow && !stickyWindow.isDestroyed()) {
      stickyWindow.webContents.send('sticky:theme-changed', stickyThemeSnapshot);
    }
  }
  return { ok: true };
});
ipcMain.handle('sticky:save', (_e, payload) => {
  const existing = loadStickiesData();
  const merged = {
    ...existing,
    ...(payload && typeof payload === 'object' ? payload : {}),
    mode: stickyMode,
    cardBounds: stickyCardBounds
  };
  return { ok: saveStickiesData(merged) };
});
ipcMain.handle('sticky:setMode', (_e, mode) => {
  applyStickyWindowMode(mode);
  return { ok: true, mode: stickyMode };
});
ipcMain.handle('sticky:getPosition', () => {
  if (!stickyWindow || stickyWindow.isDestroyed()) return { x: 0, y: 0 };
  const [x, y] = stickyWindow.getPosition();
  return { x, y };
});
ipcMain.on('sticky:setPosition', (_e, pos) => {
  if (!stickyWindow || stickyWindow.isDestroyed() || !pos) return;
  const x = Math.round(Number(pos.x) || 0);
  const y = Math.round(Number(pos.y) || 0);
  stickyWindow.setPosition(x, y, false);
});
ipcMain.handle('sticky:openMain', () => {
  showOrCreateMainWindow();
  return { ok: true };
});
ipcMain.handle('sticky:sendToMain', (_e, note) => {
  if (!note || typeof note !== 'object') return { ok: false };
  const payload = {
    title: String(note.title || 'Sticky Note').trim() || 'Sticky Note',
    content: String(note.content || '')
  };
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow({ startHidden: false });
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('app:open-sticky-tab', payload);
        }
      }, 350);
    });
  } else {
    raiseMainWindow(mainWindow);
    mainWindow.webContents.send('app:open-sticky-tab', payload);
  }
  return { ok: true };
});

/* ---------- Session Persistence IPC ---------- */
ipcMain.handle('session:load', async () => {
  try {
    return loadFullSession();
  } catch {
    return null;
  }
});

ipcMain.handle('session:saveMeta', async (_e, meta) => {
  try {
    const winState = getWindowBoundsSnapshot();
    const fullMeta = { ...meta, windowState: winState || meta.windowState };
    await saveMetaAtomicAsync(fullMeta);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('session:saveDraft', async (_e, id, content) => {
  try {
    await saveDraftAtomicAsync(id, content);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('session:deleteDraft', async (_e, id) => {
  deleteDraftFile(id);
  return { ok: true };
});

// Synchronous full flush used on close / shutdown / beforeunload
ipcMain.on('session:flushSync', (event, payload) => {
  try {
    if (payload && typeof payload === 'object') {
      const { meta, drafts } = payload;
      if (drafts && typeof drafts === 'object') {
        for (const [id, content] of Object.entries(drafts)) {
          saveDraftAtomic(id, content);
        }
      }
      if (meta && typeof meta === 'object') {
        const winState = getWindowBoundsSnapshot();
        saveMetaAtomic({ ...meta, windowState: winState || meta.windowState });
        cleanupOrphanDrafts((meta.tabs || []).map(t => t.id));
      }
    }
    event.returnValue = true;
  } catch {
    event.returnValue = false;
  }
});

ipcMain.on('session:flush-done', (_e, payload) => {
  try {
    if (payload && typeof payload === 'object') {
      const { meta, drafts } = payload;
      if (drafts && typeof drafts === 'object') {
        for (const [id, content] of Object.entries(drafts)) {
          saveDraftAtomic(id, content);
        }
      }
      if (meta && typeof meta === 'object') {
        const winState = getWindowBoundsSnapshot();
        saveMetaAtomic({ ...meta, windowState: winState || meta.windowState });
        cleanupOrphanDrafts((meta.tabs || []).map(t => t.id));
      }
    }
  } catch {
    // ignore errors during shutdown
  }
  ipcMain.emit('session:flush-ack');
});

/* ---------- Crash Diagnostics & Windows Stability Guards ---------- */
function logCrashDiagnostics(msg) {
  try {
    ensureSessionDirs();
    const p = path.join(SESSION_DIR(), 'crash.log');
    fs.appendFileSync(p, `[${new Date().toISOString()}] ${String(msg || '')}\n`, 'utf8');
  } catch {}
}

process.on('uncaughtException', (err) => {
  logCrashDiagnostics(`uncaughtException: ${(err && err.stack) || err}`);
});
process.on('unhandledRejection', (reason) => {
  logCrashDiagnostics(`unhandledRejection: ${(reason && reason.stack) || reason}`);
});

/* ---------- App lifecycle & Single-Instance Lock ---------- */
app.setName('GlyphBook');
if (process.platform === 'win32') {
  try { app.setAppUserModelId('com.sriranjit.glyphbook'); } catch {}
}
const INITIAL_LAUNCH_CWD = (() => {
  try { return process.cwd(); } catch { return ''; }
})();
const STARTED_STICKY_ONLY = process.argv.includes('--sticky-notes');

// Prevent Chromium 130 / Electron 33 IsolateSandboxedIframes OOPIF gray/blank frame bug in HTML Preview
// (Blink DOM sandbox without allow-same-origin still strictly isolates opaque origin & blocks window.parent.api)
const disabledChromiumFeatures = ['IsolateSandboxedIframes'];
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('no-sandbox');
}
if (process.platform === 'win32') {
  // Prevent Chromium 130 / Electron 33 WDDM GPU-sandbox & native IFileOpenDialog crashes on Windows
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  disabledChromiumFeatures.push('CalculateNativeWinOcclusion');
  try {
    process.chdir(path.dirname(process.execPath));
  } catch {}
}
app.commandLine.appendSwitch('disable-features', disabledChromiumFeatures.join(','));

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  pendingOpenFiles = extractCliFiles(process.argv, INITIAL_LAUNCH_CWD);

  app.on('second-instance', (_event, argv, workingDirectory) => {
    app.whenReady().then(() => {
      const wantsSticky = Array.isArray(argv) && argv.includes('--sticky-notes');
      if (wantsSticky) {
        if ((!mainWindow || mainWindow.isDestroyed()) && (!stickyWindow || stickyWindow.isDestroyed()) && isBinaryReplacedOnDisk()) {
          relaunchUpgradedBinary(['--sticky-notes']);
          return;
        }
        createOrShowStickyWindow({ mode: 'card' });
        return;
      }
      const files = extractCliFiles(argv, workingDirectory);
      showOrCreateMainWindow({ cliFiles: files });
      if (files.length) sendFilesToRenderer(files);
    });
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    showOrCreateMainWindow();
    sendFilesToRenderer([filePath]);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    try { globalShortcut.unregisterAll(); } catch {}
    if (syncManager) syncManager.disposeAll();
    if (scheduleManager) scheduleManager.stop();
  });

  app.whenReady().then(() => {
    initHotPatchSystem();
    initScheduleAndSyncSystems();
    registerTaskbarJumpList();
    registerGlobalQuickCaptureHotkey();
    if (STARTED_STICKY_ONLY) {
      createOrShowStickyWindow({ mode: 'card' });
    } else {
      createWindow({ startHidden: false });
    }

    // Flush drafts immediately when OS signals shutdown or suspend; catch up reminders on wake!
    try {
      powerMonitor.on('shutdown', () => {
        isQuitting = true;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('app:request-flush', getWindowBoundsSnapshot());
        }
      });
      powerMonitor.on('suspend', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('app:request-flush', getWindowBoundsSnapshot());
        }
      });
      powerMonitor.on('resume', () => {
        if (scheduleManager) scheduleManager.checkDueReminders(Date.now());
      });
    } catch {
      // powerMonitor may not be supported in minimal headless environments
    }

    app.on('activate', () => {
      showOrCreateMainWindow();
    });
  });

  // Never keep Glyph running in the background after all windows (main & sticky) are closed!
  app.on('window-all-closed', () => {
    app.quit();
  });
}
