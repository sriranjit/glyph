'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  isElectron: true,
  platform: process.platform,

  // File operations
  open: () => ipcRenderer.invoke('dialog:open'),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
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

  // App Info & GitHub Releases Auto-Updater
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  checkForUpdates: (override) => ipcRenderer.invoke('update:check', override),
  downloadAndInstallUpdate: (opts) => ipcRenderer.invoke('update:downloadAndInstall', opts),
  onUpdateProgress: (cb) => {
    const listener = (_e, data) => cb(data);
    ipcRenderer.on('update:progress', listener);
    return () => ipcRenderer.removeListener('update:progress', listener);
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
