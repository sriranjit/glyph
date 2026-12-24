'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  isElectron: true,
  platform: process.platform,

  // File operations
  open: () => ipcRenderer.invoke('dialog:open'),
  pickBookmarks: (kind) => ipcRenderer.invoke('dialog:pickBookmarks', kind),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  readBinaryBase64: (filePath) => ipcRenderer.invoke('file:readBinaryBase64', filePath),
  statFile: (filePath) => ipcRenderer.invoke('file:stat', filePath),
  save: (filePath, content) => ipcRenderer.invoke('file:save', filePath, content),
  saveAs: (opts) => ipcRenderer.invoke('file:saveAs', opts),
  exportHtml: (defaultName, html) => ipcRenderer.invoke('file:exportHtml', defaultName, html),
  printPdf: (defaultName, html) => ipcRenderer.invoke('file:printPdf', defaultName, html),
  savePastedImage: (opts) => ipcRenderer.invoke('image:savePasted', opts),
  revealInFolder: (filePath) => ipcRenderer.invoke('shell:reveal', filePath),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  openPath: (filePath) => ipcRenderer.invoke('shell:openPath', filePath),
  saveTnefAttachment: (srcPath, defaultName) => ipcRenderer.invoke('tnef:saveAttachment', srcPath, defaultName),
  getPathForFile: (file) => {
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        return webUtils.getPathForFile(file);
      }
      return file && file.path ? file.path : '';
    } catch {
      return '';
    }
  },

  // Window helpers
  setTitle: (title) => ipcRenderer.invoke('window:setTitle', title),
  setThemeColor: (theme) => ipcRenderer.invoke('window:setThemeColor', theme),
  toggleFullScreen: () => ipcRenderer.invoke('window:toggleFullScreen'),
  setFullScreen: (enabled) => ipcRenderer.invoke('window:setFullScreen', Boolean(enabled)),
  isFullScreen: () => ipcRenderer.invoke('window:isFullScreen'),
  onFullScreenChanged: (cb) => {
    const listener = (_e, isFs) => cb(Boolean(isFs));
    ipcRenderer.on('window:fullscreen-changed', listener);
    return () => ipcRenderer.removeListener('window:fullscreen-changed', listener);
  },
  showNotification: (opts) => ipcRenderer.invoke('notify:show', opts),
  onFocusTab: (cb) => {
    const listener = (_e, tabId) => cb(tabId);
    ipcRenderer.on('app:focus-tab', listener);
    return () => ipcRenderer.removeListener('app:focus-tab', listener);
  },
  onTabCycle: (cb) => {
    const listener = (_e, dir) => cb(dir);
    ipcRenderer.on('app:tab-cycle', listener);
    return () => ipcRenderer.removeListener('app:tab-cycle', listener);
  },
  setRecordingShortcut: (flag) => ipcRenderer.send('shortcuts:recording', Boolean(flag)),
  openQuickCapture: () => ipcRenderer.invoke('quickCapture:open'),
  hideQuickCapture: () => ipcRenderer.invoke('quickCapture:hide'),
  submitQuickCapture: (payload) => ipcRenderer.invoke('quickCapture:submit', payload),
  getQuickCaptureMeta: () => ipcRenderer.invoke('quickCapture:getMeta'),
  takePendingQuickCaptures: () => ipcRenderer.invoke('quickCapture:takePending'),
  onQuickCapture: (cb) => {
    const listener = (_e, item) => cb(item);
    ipcRenderer.on('app:quick-capture', listener);
    return () => ipcRenderer.removeListener('app:quick-capture', listener);
  },
  onQuickCaptureShown: (cb) => {
    const listener = (_e, meta) => cb(meta);
    ipcRenderer.on('quickCapture:shown', listener);
    return () => ipcRenderer.removeListener('quickCapture:shown', listener);
  },

  // Spell checker, clipboard & native edit actions
  setSpellCheckEnabled: (enabled) => ipcRenderer.invoke('spell:setEnabled', enabled),
  replaceMisspelling: (word) => ipcRenderer.invoke('spell:replace', word),
  addWordToDictionary: (word) => ipcRenderer.invoke('spell:addWord', word),
  editAction: (act) => ipcRenderer.invoke('edit:action', act),
  clipboardRead: () => ipcRenderer.invoke('clipboard:read'),
  clipboardWrite: (text) => ipcRenderer.invoke('clipboard:write', text),
  onContextMenu: (cb) => {
    const listener = (_e, params) => cb(params);
    ipcRenderer.on('app:context-menu', listener);
    return () => ipcRenderer.removeListener('app:context-menu', listener);
  },

  // Google Gemini Free AI
  ai: {
    getConfig: () => ipcRenderer.invoke('ai:getConfig'),
    saveConfig: (opts) => ipcRenderer.invoke('ai:saveConfig', opts),
    clearKey: () => ipcRenderer.invoke('ai:clearKey'),
    testKey: (opts) => ipcRenderer.invoke('ai:testKey', opts),
    generate: (req) => ipcRenderer.invoke('ai:generate', req),
    cancel: () => ipcRenderer.invoke('ai:cancel'),
    onChunk: (cb) => {
      const listener = (_e, data) => cb(data);
      ipcRenderer.on('ai:chunk', listener);
      return () => ipcRenderer.removeListener('ai:chunk', listener);
    }
  },

  // App Info, GitHub Releases Auto-Updater & Same-Version Hot Patches
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  checkForUpdates: (override) => ipcRenderer.invoke('update:check', override),
  downloadAndInstallUpdate: (opts) => ipcRenderer.invoke('update:downloadAndInstall', opts),
  installPatchUpdate: (opts) => ipcRenderer.invoke('update:installPatch', opts),
  rollbackPatchUpdate: () => ipcRenderer.invoke('update:rollbackPatch'),
  relaunchApp: () => ipcRenderer.invoke('app:relaunch'),
  quitAppFull: () => ipcRenderer.invoke('app:quitFull'),
  onUpdateProgress: (cb) => {
    const listener = (_e, data) => cb(data);
    ipcRenderer.on('update:progress', listener);
    return () => ipcRenderer.removeListener('update:progress', listener);
  },

  // Schedule Events & Background OS Notifications
  schedule: {
    getAll: () => ipcRenderer.invoke('schedule:getAll'),
    saveEvent: (evt) => ipcRenderer.invoke('schedule:saveEvent', evt),
    deleteEvent: (id) => ipcRenderer.invoke('schedule:deleteEvent', id),
    snoozeEvent: (opts) => ipcRenderer.invoke('schedule:snoozeEvent', opts),
    markDone: (opts) => ipcRenderer.invoke('schedule:markDone', opts),
    setPrefs: (partial) => ipcRenderer.invoke('schedule:setPrefs', partial),
    checkNow: (nowMs) => ipcRenderer.invoke('schedule:checkNow', nowMs),
    testNotification: () => ipcRenderer.invoke('schedule:testNotification'),
    onReminder: (cb) => {
      const listener = (_e, item) => cb(item);
      ipcRenderer.on('schedule:reminder', listener);
      return () => ipcRenderer.removeListener('schedule:reminder', listener);
    },
    onUpdated: (cb) => {
      const listener = (_e, data) => cb(data);
      ipcRenderer.on('schedule:updated', listener);
      return () => ipcRenderer.removeListener('schedule:updated', listener);
    },
    onOpenUi: (cb) => {
      const listener = (_e, payload) => cb(payload);
      ipcRenderer.on('schedule:open-ui', listener);
      return () => ipcRenderer.removeListener('schedule:open-ui', listener);
    }
  },

  // Shared Tracker Real-Time Auto-Sync (Firebase RTDB Spark + AES-256-GCM)
  sync: {
    getConfig: () => ipcRenderer.invoke('sync:getConfig'),
    testDbUrl: (opts) => ipcRenderer.invoke('sync:testDbUrl', opts),
    createRoom: (opts) => ipcRenderer.invoke('sync:createRoom', opts),
    joinRoom: (opts) => ipcRenderer.invoke('sync:joinRoom', opts),
    subscribe: (opts) => ipcRenderer.invoke('sync:subscribe', opts),
    unsubscribe: (opts) => ipcRenderer.invoke('sync:unsubscribe', opts),
    setActiveTab: (opts) => ipcRenderer.invoke('sync:setActiveTab', opts),
    push: (opts) => ipcRenderer.invoke('sync:push', opts),
    onRemoteUpdate: (cb) => {
      const listener = (_e, data) => cb(data);
      ipcRenderer.on('sync:remoteUpdate', listener);
      return () => ipcRenderer.removeListener('sync:remoteUpdate', listener);
    },
    onStatus: (cb) => {
      const listener = (_e, data) => cb(data);
      ipcRenderer.on('sync:status', listener);
      return () => ipcRenderer.removeListener('sync:status', listener);
    }
  },

  // HTML Live Preview local relative asset inliner (strictly confined to document folder)
  htmlPreview: {
    inlineLocalAssets: (opts) => ipcRenderer.invoke('html:inlineLocalAssets', opts)
  },

  // File Security (AES-256-GCM Encrypt & Password/PIN Lock)
  security: {
    encrypt: (opts) => ipcRenderer.invoke('security:encrypt', opts),
    decrypt: (opts) => ipcRenderer.invoke('security:decrypt', opts),
    inspect: (armored) => ipcRenderer.invoke('security:inspect', armored)
  },

  // Excel Workbook & Persistent BETA Sheet
  excel: {
    getDefaultBetaPath: () => ipcRenderer.invoke('excel:getDefaultBetaPath'),
    pickBetaPath: (currentPath) => ipcRenderer.invoke('excel:pickBetaPath', currentPath),
    readWorkbook: (filePath) => ipcRenderer.invoke('excel:readWorkbook', filePath),
    writeWorkbook: (opts) => ipcRenderer.invoke('excel:writeWorkbook', opts)
  },

  // Crash-safe session persistence
  session: {
    load: () => ipcRenderer.invoke('session:load'),
    saveMeta: (meta) => ipcRenderer.invoke('session:saveMeta', meta),
    saveDraft: (id, content) => ipcRenderer.invoke('session:saveDraft', id, content),
    deleteDraft: (id) => ipcRenderer.invoke('session:deleteDraft', id),
    flushSync: (payload) => ipcRenderer.sendSync('session:flushSync', payload),
    flushDone: (payload) => ipcRenderer.send('session:flush-done', payload)
  },

  // Floating Always-on-Top Sticky Notes
  sticky: {
    open: (opts) => ipcRenderer.invoke('sticky:open', opts),
    close: () => ipcRenderer.invoke('sticky:close'),
    load: () => ipcRenderer.invoke('sticky:load'),
    save: (data) => ipcRenderer.invoke('sticky:save', data),
    setMode: (mode) => ipcRenderer.invoke('sticky:setMode', mode),
    syncTheme: (themePayload) => ipcRenderer.invoke('sticky:syncTheme', themePayload),
    getPosition: () => ipcRenderer.invoke('sticky:getPosition'),
    setPosition: (x, y) => ipcRenderer.send('sticky:setPosition', { x, y }),
    openMain: () => ipcRenderer.invoke('sticky:openMain'),
    sendToMain: (note) => ipcRenderer.invoke('sticky:sendToMain', note),
    onModeChanged: (cb) => {
      const listener = (_e, mode) => cb(mode);
      ipcRenderer.on('sticky:mode-changed', listener);
      return () => ipcRenderer.removeListener('sticky:mode-changed', listener);
    },
    onThemeChanged: (cb) => {
      const listener = (_e, themePayload) => cb(themePayload);
      ipcRenderer.on('sticky:theme-changed', listener);
      return () => ipcRenderer.removeListener('sticky:theme-changed', listener);
    }
  },

  // Main -> Renderer events & cold-start file pull
  takePendingFiles: () => ipcRenderer.invoke('app:takePendingFiles'),
  onOpenFiles: (cb) => {
    const listener = (_e, files) => cb(files);
    ipcRenderer.on('app:open-files', listener);
    return () => ipcRenderer.removeListener('app:open-files', listener);
  },
  onOpenStickyTab: (cb) => {
    const listener = (_e, note) => cb(note);
    ipcRenderer.on('app:open-sticky-tab', listener);
    return () => ipcRenderer.removeListener('app:open-sticky-tab', listener);
  },
  onRequestFlush: (cb) => {
    const listener = (_e, winBounds) => cb(winBounds);
    ipcRenderer.on('app:request-flush', listener);
    return () => ipcRenderer.removeListener('app:request-flush', listener);
  }
});
