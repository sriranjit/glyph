'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, powerMonitor, screen, clipboard, safeStorage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { fileURLToPath } = require('url');
const PKG = require('../package.json');

/* ---------- Crash-safe atomic session storage ---------- */
const SESSION_DIR = () => path.join(app.getPath('userData'), 'glyph-session');
const LEGACY_SESSION_DIR = () => path.join(app.getPath('userData'), 'inkwell-session');
const DRAFTS_DIR = () => path.join(SESSION_DIR(), 'drafts');
const META_PATH = () => path.join(SESSION_DIR(), 'session.json');
const META_BAK_PATH = () => path.join(SESSION_DIR(), 'session.json.bak');

function ensureSessionDirs() {
  fs.mkdirSync(DRAFTS_DIR(), { recursive: true });
}

/** One-time seamless migration if user had previous drafts under legacy Inkwell userData */
function migrateLegacySessionIfNeeded() {
  if (fs.existsSync(META_PATH())) return;
  const candidates = [
    LEGACY_SESSION_DIR(),
    path.join(path.dirname(app.getPath('userData')), 'inkwell', 'inkwell-session'),
    path.join(path.dirname(app.getPath('userData')), 'Inkwell', 'inkwell-session')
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
 * Atomic file write: write to temp file, flush to disk (fsync), then atomic rename.
 * Protects against partial/corrupt files on sudden power loss or OS shutdown.
 */
function atomicWriteFileSync(targetPath, data) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeSync(fd, data, 0, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, targetPath);
}

const asyncWriteQueues = new Map();

function enqueueAtomicWriteAsync(targetPath, data) {
  const prev = asyncWriteQueues.get(targetPath) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      const dir = path.dirname(targetPath);
      await fs.promises.mkdir(dir, { recursive: true });
      const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
      const fh = await fs.promises.open(tmpPath, 'w');
      try {
        await fh.writeFile(data, 'utf8');
        await fh.datasync();
      } finally {
        await fh.close();
      }
      await fs.promises.rename(tmpPath, targetPath);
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

    // Check linked disk file metadata for external change / deletion detection
    if (tab.path) {
      try {
        const stat = fs.statSync(tab.path);
        const diskMtime = stat.mtimeMs;
        if (tab.saved && (!tab.mtime || diskMtime > tab.mtime + 500 || draftContent === null)) {
          // Tab was clean and disk file is available — load fresh disk version
          tab.content = fs.readFileSync(tab.path, 'utf8');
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

/* ---------- File helpers ---------- */
function readDiskFile(filePath) {
  const stat = fs.statSync(filePath);
  const content = fs.readFileSync(filePath, 'utf8');
  return {
    path: filePath,
    name: path.basename(filePath),
    content,
    mtime: stat.mtimeMs,
    size: stat.size
  };
}

function extractCliFiles(argv, baseDir) {
  const files = [];
  // Skip electron executable and script path (or packaged app binary)
  const startIdx = app.isPackaged ? 1 : 2;
  for (let i = startIdx; i < argv.length; i++) {
    let arg = argv[i];
    if (!arg || arg.startsWith('-')) continue;
    try {
      if (/^file:\/\//i.test(arg)) {
        arg = fileURLToPath(arg);
      }
      const resolved = baseDir && !path.isAbsolute(arg) ? path.resolve(baseDir, arg) : path.resolve(arg);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        files.push(resolved);
      }
    } catch {
      // ignore non-file args
    }
  }
  return files;
}

/* ---------- Window management ---------- */
let mainWindow = null;
let pendingOpenFiles = [];
let rendererReady = false;
let isForceClosing = false;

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

function createWindow() {
  const ws = getSavedWindowState();
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  const winOpts = {
    width: ws.width,
    height: ws.height,
    minWidth: 760,
    minHeight: 500,
    backgroundColor: ws.theme === 'light' ? '#eef0f5' : '#0d0f14',
    autoHideMenuBar: true,
    title: 'Glyph',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: true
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
  mainWindow = new BrowserWindow(winOpts);
  if (ws.maximized) mainWindow.maximize();

  // Initialize Chromium's built-in Hunspell spell checker
  try {
    const ses = mainWindow.webContents.session;
    const avail = ses.availableSpellCheckerLanguages || [];
    if (avail.includes('en-US')) ses.setSpellCheckerLanguages(['en-US']);
    else if (avail.includes('en-GB')) ses.setSpellCheckerLanguages(['en-GB']);
    else if (avail.length) ses.setSpellCheckerLanguages([avail[0]]);
  } catch {}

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

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.webContents.on('did-start-loading', () => {
    rendererReady = false;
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

  // Persist session cleanly before closing window (Notepad-style hot exit: never blocks user with save prompts)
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

  mainWindow.on('closed', () => {
    rendererReady = false;
    mainWindow = null;
  });
}

/* ---------- IPC Handlers ---------- */
ipcMain.handle('app:takePendingFiles', async () => {
  rendererReady = true;
  if (!pendingOpenFiles.length) return [];
  const files = pendingOpenFiles.splice(0);
  return readPendingFileList(files);
});
ipcMain.handle('dialog:open', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'All Supported Files', extensions: ['md', 'markdown', 'txt', 'html', 'htm', 'tracker', 'sql', 'java', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd', 'json', 'js', 'ts', 'jsx', 'tsx', 'py', 'css', 'xml', 'yml', 'yaml', 'log', 'csv', 'ini', 'conf', 'env'] },
      { name: 'Markdown', extensions: ['md', 'markdown'] },
      { name: 'Rich Text / HTML', extensions: ['html', 'htm'] },
      { name: 'Tracker', extensions: ['tracker'] },
      { name: 'Plain Text', extensions: ['txt', 'log'] },
      { name: 'SQL', extensions: ['sql'] },
      { name: 'Java', extensions: ['java'] },
      { name: 'Shell / Terminal', extensions: ['sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  if (r.canceled) return [];
  const files = [];
  for (const fp of r.filePaths) {
    try {
      files.push(readDiskFile(fp));
    } catch (err) {
      files.push({ path: fp, name: path.basename(fp), error: err.message });
    }
  }
  return files;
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
    await enqueueAtomicWriteAsync(filePath, content);
    const stat = await fs.promises.stat(filePath);
    return { ok: true, mtime: stat.mtimeMs };
  } catch (err) {
    try {
      // Fallback for filesystems where rename over existing file may fail (e.g., special mounts)
      await fs.promises.writeFile(filePath, content, 'utf8');
      const stat = await fs.promises.stat(filePath);
      return { ok: true, mtime: stat.mtimeMs };
    } catch (err2) {
      return { ok: false, error: err2.message || err.message };
    }
  }
});

ipcMain.handle('file:saveAs', async (_e, opts) => {
  const { defaultName, content, plainContent, markdownContent, csvContent, htmlContent, type } = opts || {};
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
    ]
  };
  const filters = filterMap[type] || [
    { name: 'All Files', extensions: ['*'] },
    { name: 'Plain Text (*.txt)', extensions: ['txt'] }
  ];

  const r = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName,
    filters
  });
  if (r.canceled || !r.filePath) return null;

  let toWrite = content;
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
  }

  try {
    atomicWriteFileSync(r.filePath, toWrite);
  } catch {
    fs.writeFileSync(r.filePath, toWrite, 'utf8');
  }
  const stat = fs.statSync(r.filePath);
  return { path: r.filePath, name: path.basename(r.filePath), mtime: stat.mtimeMs };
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

ipcMain.handle('window:setTitle', (_e, title) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle(String(title || 'Glyph'));
  }
});

ipcMain.handle('window:setThemeColor', (_e, theme) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(theme === 'light' ? '#eef0f5' : '#0d0f14');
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

/* ---------- Google Gemini Free API Integration (Secure OS Keyring + Native Fetch) ---------- */
const AI_KEY_PATH = () => path.join(SESSION_DIR(), 'gemini-ai.dat');
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
let activeAiAbort = null;

function loadAiStore() {
  try {
    const p = AI_KEY_PATH();
    if (!fs.existsSync(p)) return { apiKey: '', model: DEFAULT_GEMINI_MODEL };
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
      model: String((raw && raw.model) || DEFAULT_GEMINI_MODEL)
    };
  } catch {
    return { apiKey: '', model: DEFAULT_GEMINI_MODEL };
  }
}

function saveAiStore(apiKey, model) {
  ensureSessionDirs();
  const cleanKey = String(apiKey || '').trim();
  const cleanModel = String(model || DEFAULT_GEMINI_MODEL);
  let payload;
  if (cleanKey && safeStorage && safeStorage.isEncryptionAvailable()) {
    const encBuf = safeStorage.encryptString(cleanKey);
    payload = { enc: true, data: encBuf.toString('base64'), model: cleanModel };
  } else {
    payload = { enc: false, data: cleanKey ? Buffer.from(cleanKey, 'utf8').toString('base64') : '', model: cleanModel };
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

async function callGeminiApi({ apiKey, model, systemInstruction, userPrompt, temperature = 0.35, signal }) {
  const cleanModel = String(model || DEFAULT_GEMINI_MODEL).replace(/^models\//, '');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const body = {
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature,
      maxOutputTokens: 4096
    }
  };
  if (systemInstruction) {
    body.systemInstruction = { parts: [{ text: systemInstruction }] };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
    if (res.status === 400 && /api key/i.test(msg)) {
      throw new Error('Invalid Gemini API key. Verify your free key from Google AI Studio.');
    }
    if (res.status === 403) {
      throw new Error('API key permission denied. Check your Gemini API key in Google AI Studio.');
    }
    if (res.status === 429) {
      throw new Error('Free-tier rate limit reached. Wait a few seconds or switch to Gemini 2.5 Flash-Lite.');
    }
    if (res.status === 404) {
      throw new Error(`Model "${cleanModel}" is unavailable. Try selecting another Gemini model in Settings.`);
    }
    throw new Error(msg);
  }

  const candidate = data && data.candidates && data.candidates[0];
  const parts = candidate && candidate.content && candidate.content.parts;
  const text = Array.isArray(parts) ? parts.map((p) => p.text || '').join('').trim() : '';
  if (!text) {
    const reason = (candidate && candidate.finishReason) || 'Empty response';
    throw new Error(`Gemini returned no text (${reason}).`);
  }
  return {
    text,
    model: cleanModel,
    usage: (data && data.usageMetadata) || null
  };
}

ipcMain.handle('ai:getConfig', () => {
  const st = loadAiStore();
  return {
    hasKey: Boolean(st.apiKey),
    maskedKey: maskApiKey(st.apiKey),
    model: st.model || DEFAULT_GEMINI_MODEL
  };
});

ipcMain.handle('ai:saveConfig', (_e, opts) => {
  const cur = loadAiStore();
  const nextKey = opts && typeof opts.apiKey === 'string' ? opts.apiKey.trim() : cur.apiKey;
  const nextModel = (opts && opts.model) || cur.model || DEFAULT_GEMINI_MODEL;
  saveAiStore(nextKey, nextModel);
  return {
    ok: true,
    hasKey: Boolean(nextKey),
    maskedKey: maskApiKey(nextKey),
    model: nextModel
  };
});

ipcMain.handle('ai:clearKey', () => {
  const cur = loadAiStore();
  saveAiStore('', cur.model || DEFAULT_GEMINI_MODEL);
  return { ok: true, hasKey: false, maskedKey: '', model: cur.model || DEFAULT_GEMINI_MODEL };
});

ipcMain.handle('ai:testKey', async (_e, opts) => {
  const cur = loadAiStore();
  const key = (opts && typeof opts.apiKey === 'string' && opts.apiKey.trim()) || cur.apiKey;
  const model = (opts && opts.model) || cur.model || DEFAULT_GEMINI_MODEL;
  if (!key) return { ok: false, error: 'Please enter a Gemini API key first.' };
  const t0 = Date.now();
  try {
    const r = await callGeminiApi({
      apiKey: key,
      model,
      userPrompt: 'Reply with only the single word: OK',
      temperature: 0
    });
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

ipcMain.handle('ai:generate', async (_e, req) => {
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
  const model = (req && req.model) || st.model || DEFAULT_GEMINI_MODEL;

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
  try {
    const result = await callGeminiApi({
      apiKey: st.apiKey,
      model,
      systemInstruction,
      userPrompt,
      temperature,
      signal: ac.signal
    });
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
  if (process.platform === 'win32') return 'win-exe';
  if (process.platform === 'linux') {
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
  if (installType === 'deb') return findBy(/\.deb$/i) || findBy(/\.AppImage$/i) || null;
  if (installType === 'appimage') return findBy(/\.AppImage$/i) || findBy(/\.deb$/i) || null;
  if (installType === 'win-exe') return findBy(/\.exe$/i) || null;
  return findBy(/\.deb$/i) || findBy(/\.AppImage$/i) || findBy(/\.exe$/i) || null;
}

function sendUpdateProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:progress', payload);
  }
}

ipcMain.handle('app:getInfo', () => {
  const repoInfo = getConfiguredUpdateRepo();
  return {
    version: app.getVersion(),
    platform: process.platform,
    installType: detectInstallType(),
    updateRepo: repoInfo,
    aptRepoUrl: repoInfo.owner ? `https://${repoInfo.owner}.github.io/${repoInfo.repo}` : ''
  };
});

ipcMain.handle('update:check', async (_e, override) => {
  const currentVersion = app.getVersion();
  const installType = detectInstallType();
  const { owner, repo } = getConfiguredUpdateRepo(override);

  if (!owner || !repo) {
    return {
      ok: true,
      configured: false,
      currentVersion,
      installType,
      error: 'GitHub release repository is not configured yet. Set owner/repo in Settings or package.json.'
    };
  }

  try {
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/latest`;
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
    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
    const picked = pickReleaseAsset(data.assets, installType);

    return {
      ok: true,
      configured: true,
      hasUpdate,
      currentVersion,
      latestVersion,
      releaseName: data.name || `Glyph v${latestVersion}`,
      releaseNotes: data.body || '',
      publishedAt: data.published_at || '',
      releaseUrl: data.html_url || `https://github.com/${owner}/${repo}/releases`,
      installType,
      aptRepoUrl: `https://${owner}.github.io/${repo}`,
      asset: picked
        ? {
            name: picked.name,
            size: picked.size || 0,
            downloadUrl: picked.browser_download_url
          }
        : null
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      currentVersion,
      installType,
      error: (err && err.message) || 'Could not check for updates'
    };
  }
});

ipcMain.handle('update:downloadAndInstall', async (_e, opts) => {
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
      sendUpdateProgress({ phase: 'done', percent: 100, message: 'Update installed! Restarting Glyph…' });
      setTimeout(() => {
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
      sendUpdateProgress({ phase: 'done', percent: 100, message: 'AppImage updated! Restarting Glyph…' });
      setTimeout(() => {
        app.relaunch({ execPath: target });
        app.exit(0);
      }, 650);
      return { ok: true, relaunching: true };
    }

    // Windows .exe or dev/fallback: move cleanly to Downloads and reveal/open!
    const downloadsDir = app.getPath('downloads');
    const finalPath = path.join(downloadsDir, safeName);
    try {
      fs.copyFileSync(tmpFile, finalPath);
      fs.unlinkSync(tmpFile);
    } catch {
      // keep tmpFile if downloads copy fails
    }
    const outPath = fs.existsSync(finalPath) ? finalPath : tmpFile;
    if (process.platform === 'win32' && /\.exe$/i.test(outPath)) {
      sendUpdateProgress({ phase: 'done', percent: 100, message: `Saved to Downloads. Launching ${safeName}…` });
      shell.openPath(outPath).catch(() => {});
      return { ok: true, downloadedPath: outPath };
    }
    shell.showItemInFolder(outPath);
    sendUpdateProgress({ phase: 'done', percent: 100, message: `Downloaded to ${outPath}` });
    return { ok: true, downloadedPath: outPath };
  } catch (err) {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
    sendUpdateProgress({ phase: 'error', percent: 0, message: (err && err.message) || 'Update failed' });
    return { ok: false, error: (err && err.message) || 'Update failed' };
  }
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

/* ---------- App lifecycle & Single-Instance Lock ---------- */
app.setName('Glyph');
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('no-sandbox');
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  pendingOpenFiles = extractCliFiles(process.argv);

  app.on('second-instance', (_event, argv, workingDirectory) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    const files = extractCliFiles(argv, workingDirectory);
    if (files.length) sendFilesToRenderer(files);
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    sendFilesToRenderer([filePath]);
  });

  app.whenReady().then(() => {
    createWindow();

    // Flush drafts immediately when OS signals shutdown or suspend
    try {
      powerMonitor.on('shutdown', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('app:request-flush', getWindowBoundsSnapshot());
        }
      });
      powerMonitor.on('suspend', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('app:request-flush', getWindowBoundsSnapshot());
        }
      });
    } catch {
      // powerMonitor may not be supported in minimal headless environments
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
