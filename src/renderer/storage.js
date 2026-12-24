'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const LS_KEY = 'glyph_v2';
  const LEGACY_V2_KEY = 'inkwell_v2';
  const LEGACY_LS_KEY = 'inkwell';

  const hasElectronSession = () =>
    Boolean(global.api && global.api.session && typeof global.api.session.load === 'function');

  function makeMetaSnapshot(state) {
    return {
      version: 2,
      activeId: state.activeId,
      theme: state.theme,
      appTheme: state.appTheme || state.theme || 'dark',
      customTheme: state.customTheme || {},
      syntaxTheme: state.syntaxTheme,
      customSyntax: state.customSyntax || {},
      customShortcuts: state.customShortcuts || {},
      view: state.view,
      htmlView: state.htmlView || 'split',
      splitRatio: state.splitRatio,
      font: state.font,
      richFont: state.richFont,
      fsize: state.fsize,
      zoom: state.zoom,
      wordWrap: state.wordWrap,
      lineNumbers: state.lineNumbers,
      spellCheck: state.spellCheck !== false,
      autoSuggest: state.autoSuggest !== false,
      autoSuggestWords: Boolean(state.autoSuggestWords),
      autoSuggestSql: state.autoSuggestSql !== false,
      autoSuggestTerminal: state.autoSuggestTerminal !== false,
      autoSuggestJava: state.autoSuggestJava !== false,
      autoFindOnSelect: Boolean(state.autoFindOnSelect),
      multiWordSelect: Boolean(state.multiWordSelect),
      sqlInsertPair: state.sqlInsertPair !== false,
      codeFolding: state.codeFolding !== false,
      showWhitespace: Boolean(state.showWhitespace),
      betaTemplate: Boolean(state.betaTemplate),
      betaTemplateConfig: state.betaTemplateConfig || null,
      richShortcuts: Array.isArray(state.richShortcuts) ? state.richShortcuts : [],
      firebaseDbUrl: state.firebaseDbUrl || '',
      autoCheckUpdates: state.autoCheckUpdates !== false,
      updateRepoOverride: state.updateRepoOverride || null,
      autoClose: state.autoClose,
      autoDisk: state.autoDisk,
      sidebarOpen: state.sidebarOpen,
      sidebarTab: state.sidebarTab,
      color: state.color || '',
      colorExplicit: Boolean(state.colorExplicit),
      bookmarks: (state.bookmarks || []).slice(0, 200),
      recentFiles: (state.recentFiles || []).slice(0, 20),
      closedTabs: (state.closedTabs || [])
        .filter((t) => !(t.security && t.security.enabled))
        .slice(0, 15)
        .map((t) => ({
          name: t.name,
          path: t.path,
          type: t.type,
          content: typeof t.content === 'string' ? t.content.slice(0, 200000) : ''
        })),
      tabs: (state.tabs || []).map((t) => ({
        id: t.id,
        name: t.name,
        path: t.path || null,
        type: t.type || 'text',
        saved: Boolean(t.saved),
        pinned: Boolean(t.pinned),
        readOnly: Boolean(t.readOnly),
        eol: t.eol || 'LF',
        mtime: t.mtime || null,
        view: t.view || null,
        scrollTop: t.scrollTop || 0,
        selStart: t.selStart || 0,
        selEnd: t.selEnd || 0,
        syncShareCode: t.syncShareCode || null,
        syncKind: t.syncKind || null,
        syncRole: t.syncRole || null,
        syncOwnerSecret: t.syncOwnerSecret || null,
        syncRestricted: Boolean(t.syncRestricted),
        security:
          t.security && t.security.enabled
            ? {
                enabled: true,
                mode: t.security.mode === 'pin' ? 'pin' : 'encrypt',
                hint: t.security.hint || '',
                autoLockMinutes:
                  t.security.autoLockMinutes !== undefined && Number.isFinite(Number(t.security.autoLockMinutes))
                    ? Math.max(0, Math.round(Number(t.security.autoLockMinutes)))
                    : 5
              }
            : null
      }))
    };
  }

  let metaTimer = null;
  const draftTimers = new Map();
  const dirtyDrafts = new Map(); // id -> latest content awaiting flush
  let statusCallback = null;

  function setStatus(stateStr) {
    if (typeof statusCallback === 'function') statusCallback(stateStr);
  }

  async function load() {
    if (hasElectronSession()) {
      const diskSession = await global.api.session.load();
      if (diskSession && Array.isArray(diskSession.tabs) && diskSession.tabs.length > 0) {
        return diskSession;
      }
      // First-launch migration from legacy localStorage if present
      const migrated = loadFromLocalStorage();
      if (migrated) return migrated;
      return diskSession;
    }
    return loadFromLocalStorage();
  }

  function loadFromLocalStorage() {
    try {
      const v2 = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (v2 && Array.isArray(v2.tabs) && v2.tabs.length > 0) return v2;
    } catch {}
    try {
      const prevV2 = JSON.parse(localStorage.getItem(LEGACY_V2_KEY) || 'null');
      if (prevV2 && Array.isArray(prevV2.tabs) && prevV2.tabs.length > 0) return prevV2;
    } catch {}
    try {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_LS_KEY) || 'null');
      if (legacy && Array.isArray(legacy.tabs) && legacy.tabs.length > 0) {
        const tabs = legacy.tabs.map((t, i) => ({
          id: 'tab_' + (Date.now() + i),
          name: t.name || `Untitled-${i + 1}`,
          path: t.path || null,
          type: t.type || 'text',
          saved: Boolean(t.saved),
          content: t.content || '',
          h: t.h
        }));
        const activeTab = tabs[Math.min(legacy.active || 0, tabs.length - 1)];
        return {
          tabs,
          activeId: activeTab ? activeTab.id : tabs[0].id,
          theme: legacy.theme || 'dark',
          view: legacy.view || 'split',
          fsize: legacy.fsize || 15,
          font: legacy.font || 'JetBrains Mono',
          color: legacy.color || '',
          autoDisk: legacy.autoDisk !== false,
          counter: legacy.n || tabs.length
        };
      }
    } catch {}
    return null;
  }

  function saveToLocalStorage(state) {
    try {
      const snap = makeMetaSnapshot(state);
      // Embed content when running in plain browser mode (NEVER plaintext for secured tabs!)
      snap.tabs = (state.tabs || []).map((t) => ({
        id: t.id,
        name: t.name,
        path: t.path || null,
        type: t.type || 'text',
        saved: Boolean(t.saved),
        pinned: Boolean(t.pinned),
        readOnly: Boolean(t.readOnly),
        eol: t.eol || 'LF',
        mtime: t.mtime || null,
        view: t.view || null,
        scrollTop: t.scrollTop || 0,
        selStart: t.selStart || 0,
        selEnd: t.selEnd || 0,
        syncShareCode: t.security && t.security.enabled ? null : (t.syncShareCode || null),
        security:
          t.security && t.security.enabled
            ? {
                enabled: true,
                mode: t.security.mode === 'pin' ? 'pin' : 'encrypt',
                hint: t.security.hint || '',
                autoLockMinutes:
                  t.security.autoLockMinutes !== undefined && Number.isFinite(Number(t.security.autoLockMinutes))
                    ? Math.max(0, Math.round(Number(t.security.autoLockMinutes)))
                    : 5
              }
            : null,
        content: t.security && t.security.enabled ? '' : (t.content || '')
      }));
      localStorage.setItem(LS_KEY, JSON.stringify(snap));
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  }

  function scheduleDraft(tab, state) {
    if (!tab || !tab.id) return;
    // Security invariant: NEVER write plaintext of an encrypted / password-protected tab to disk drafts!
    if (tab.security && tab.security.enabled) {
      const cipherText = typeof tab.lastEncryptedBlob === 'string' && tab.lastEncryptedBlob.includes('BEGIN GLYPH ENCRYPTED FILE')
        ? tab.lastEncryptedBlob
        : '';
      if (hasElectronSession()) {
        if (cipherText) {
          global.api.session.saveDraft(tab.id, cipherText).catch(() => {});
        } else {
          global.api.session.deleteDraft(tab.id).catch(() => {});
        }
      }
      scheduleMeta(state);
      return;
    }
    setStatus('saving');
    const contentStr = tab.content || '';
    dirtyDrafts.set(tab.id, contentStr);

    const delay =
      contentStr.length > 1000000 ? 1800 :
      contentStr.length > 200000 ? 950 : 360;

    if (!hasElectronSession()) {
      clearTimeout(metaTimer);
      metaTimer = setTimeout(() => saveToLocalStorage(state), Math.max(420, delay));
      return;
    }

    const existing = draftTimers.get(tab.id);
    if (existing) clearTimeout(existing);
    draftTimers.set(
      tab.id,
      setTimeout(async () => {
        draftTimers.delete(tab.id);
        const content = dirtyDrafts.get(tab.id);
        dirtyDrafts.delete(tab.id);
        if (content !== undefined) {
          await global.api.session.saveDraft(tab.id, content);
        }
        if (dirtyDrafts.size === 0 && !metaTimer) {
          setStatus('saved');
        }
      }, delay)
    );
    scheduleMeta(state);
  }

  function scheduleMeta(state) {
    if (!hasElectronSession()) {
      clearTimeout(metaTimer);
      metaTimer = setTimeout(() => saveToLocalStorage(state), 450);
      return;
    }
    clearTimeout(metaTimer);
    metaTimer = setTimeout(async () => {
      metaTimer = null;
      await global.api.session.saveMeta(makeMetaSnapshot(state));
      if (dirtyDrafts.size === 0) {
        setStatus('saved');
      }
    }, 500);
  }

  function deleteDraft(id) {
    dirtyDrafts.delete(id);
    const t = draftTimers.get(id);
    if (t) {
      clearTimeout(t);
      draftTimers.delete(id);
    }
    if (hasElectronSession()) {
      global.api.session.deleteDraft(id).catch(() => {});
    }
  }

  function buildFullPayload(state) {
    const drafts = {};
    for (const tab of state.tabs || []) {
      if (tab.security && tab.security.enabled) {
        if (typeof tab.lastEncryptedBlob === 'string' && tab.lastEncryptedBlob.includes('BEGIN GLYPH ENCRYPTED FILE')) {
          drafts[tab.id] = tab.lastEncryptedBlob;
        }
      } else {
        drafts[tab.id] = tab.content || '';
      }
    }
    return {
      meta: makeMetaSnapshot(state),
      drafts
    };
  }

  function flushSync(state) {
    clearTimeout(metaTimer);
    metaTimer = null;
    for (const timer of draftTimers.values()) clearTimeout(timer);
    draftTimers.clear();
    dirtyDrafts.clear();

    if (hasElectronSession()) {
      global.api.session.flushSync(buildFullPayload(state));
      setStatus('saved');
    } else {
      saveToLocalStorage(state);
    }
  }

  function flushForClose(state) {
    clearTimeout(metaTimer);
    metaTimer = null;
    for (const timer of draftTimers.values()) clearTimeout(timer);
    draftTimers.clear();
    dirtyDrafts.clear();

    if (hasElectronSession()) {
      global.api.session.flushDone(buildFullPayload(state));
    } else {
      saveToLocalStorage(state);
    }
  }

  async function flushAsync(state) {
    if (!hasElectronSession()) {
      saveToLocalStorage(state);
      return;
    }
    clearTimeout(metaTimer);
    metaTimer = null;
    for (const timer of draftTimers.values()) clearTimeout(timer);
    draftTimers.clear();

    const entries = [...dirtyDrafts.entries()];
    dirtyDrafts.clear();
    for (const [id, content] of entries) {
      await global.api.session.saveDraft(id, content);
    }
    await global.api.session.saveMeta(makeMetaSnapshot(state));
    setStatus('saved');
  }

  Glyph.Storage = {
    load,
    scheduleDraft,
    scheduleMeta,
    deleteDraft,
    flushSync,
    flushForClose,
    flushAsync,
    onStatus(cb) {
      statusCallback = cb;
    }
  };
})(window);
