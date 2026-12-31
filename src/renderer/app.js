'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});
  const $ = (s) => document.querySelector(s);
  const esc = (s) => Glyph.Syntax.escHtml(s);

  const FONTS = [
    'JetBrains Mono', 'Cascadia Code', 'Fira Code', 'Consolas', 'Courier New',
    'Inter', 'Segoe UI', 'system-ui', 'Arial', 'Verdana', 'Georgia', 'Times New Roman'
  ];
  const FONT_SIZES = [11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 40, 48];

  /* ---------- Application State ---------- */
  let S = {
    tabs: [],
    activeId: null,
    theme: 'dark',
    appTheme: 'dark',
    customTheme: {},
    syntaxTheme: 'one',
    customSyntax: {},
    customShortcuts: {},
    view: 'split', // source | split | preview
    htmlView: 'split', // source | split | preview
    splitRatio: 0.5,
    font: 'JetBrains Mono',
    richFont: 'Inter',
    fsize: 15,
    zoom: 100,
    wordWrap: true,
    lineNumbers: true,
    spellCheck: true,
    autoSuggest: true,
    autoSuggestWords: false,
    autoSuggestSql: true,
    autoSuggestTerminal: true,
    autoSuggestJava: true,
    autoFindOnSelect: false,
    multiWordSelect: false,
    sqlInsertPair: true,
    codeFolding: true,
    showWhitespace: false,
    betaTemplate: false,
    betaTemplateConfig: null,
    richShortcuts: [],
    firebaseDbUrl: '',
    splitTabId: null,
    csvView: 'source', // source | table
    autoCheckUpdates: true,
    updateRepoOverride: null,
    autoClose: true,
    autoDisk: true,
    sidebarOpen: false,
    sidebarTab: 'tabs', // tabs | outline | recent | bookmarks
    color: '',
    colorExplicit: false,
    bookmarks: [],
    recentFiles: [],
    closedTabs: []
  };

  let bookmarkFilter = 'all'; // all | doc | photo
  let isWindowFullScreen = false;
  let dragCopyState = null; // { text, sourceTabId, dwellTimer, dwellTabId }

  let lastTextColor = '';
  let lastHighlightColor = '#fef08a';
  let diskSaveTimer = null;
  let encDraftTimer = null;
  let draggingTabId = null;
  let isSyncingScroll = false;
  // In-memory unlocked secrets & last activity timestamps ONLY (NEVER persisted!)
  const tabSecrets = new Map();
  const tabLastActivity = new Map();
  let autoLockInterval = null;

  // Performance timers (prevent typing lags on large documents)
  let mdRenderRaf = 0;
  let mdRenderTimer = 0;
  let htmlRenderTimer = 0;
  let htmlRenderSeq = 0;
  let lastHtmlRenderKey = '';
  let lastHtmlBlobUrl = '';
  let findRecomputeTimer = 0;
  let statsTimer = 0;
  let outlineTimer = 0;

  /* ---------- DOM References ---------- */
  let els = {};

  function cacheDom() {
    els = {
      btnRecentBrand: $('#btn-recent-brand'),
      brandChev: $('#brand-chev'),
      tabsBarWrap: $('#tabs-bar-wrap'),
      tabsPinned: $('#tabs-pinned'),
      tabsScrollWrap: $('#tabs-scroll-wrap'),
      btnTabsLeft: $('#btn-tabs-left'),
      tabsScroll: $('#tabs-scroll'),
      btnTabsRight: $('#btn-tabs-right'),
      btnAddTab: $('#btn-add-tab'),
      btnUpdatePill: $('#btn-update-pill'),
      btnSchedule: $('#btn-schedule'),
      btnStickyNotes: $('#btn-sticky-notes'),
      btnTabsList: $('#btn-tabs-list'),
      btnCmdPalette: $('#btn-cmd-palette'),
      btnBookmarks: $('#btn-bookmarks'),
      btnSidebar: $('#btn-sidebar'),
      btnFullscreen: $('#btn-fullscreen'),
      btnZen: $('#btn-zen'),
      btnZenExit: $('#btn-zen-exit'),
      btnSettings: $('#btn-settings'),
      btnTheme: $('#btn-theme'),

      // Toolbar
      toolbar: $('#main-toolbar'),
      btnOpen: $('#btn-open'),
      btnSave: $('#btn-save'),
      btnSaveAs: $('#btn-save-as'),
      btnSecurity: $('#btn-security'),
      btnUndo: $('#btn-undo'),
      btnRedo: $('#btn-redo'),
      selType: $('#sel-type'),
      btnHeading: $('#btn-heading'),
      btnBold: $('#btn-bold'),
      btnItalic: $('#btn-italic'),
      btnUnderline: $('#btn-underline'),
      btnStrike: $('#btn-strike'),
      btnCode: $('#btn-code'),
      btnUl: $('#btn-ul'),
      btnOl: $('#btn-ol'),
      btnCheck: $('#btn-check'),
      btnPoll: $('#btn-poll'),
      btnTable: $('#btn-table'),
      btnDraw: $('#btn-draw'),
      btnRtSnippets: $('#btn-rt-snippets'),
      btnQuote: $('#btn-quote'),
      btnColor: $('#btn-color'),
      colorBar: $('#color-bar'),
      btnHighlight: $('#btn-highlight'),
      hlBar: $('#hl-bar'),
      btnClearFmt: $('#btn-clear-fmt'),
      selFont: $('#sel-font'),
      selSize: $('#sel-size'),
      btnComment: $('#btn-comment'),
      btnFormat: $('#btn-format'),
      btnSqlSingle: $('#btn-sql-single'),
      btnSqlPair: $('#btn-sql-pair'),
      btnFileSync: $('#btn-file-sync'),
      btnSyntaxPal: $('#btn-syntax-pal'),
      segMd: $('#seg-md'),
      segCsv: $('#seg-csv'),
      segCsvSource: $('#seg-csv-source'),
      segCsvTable: $('#seg-csv-table'),
      btnAi: $('#btn-ai'),
      btnDiff: $('#btn-diff'),
      btnWrap: $('#btn-wrap'),
      btnLineNum: $('#btn-linenum'),
      btnFind: $('#btn-find'),
      btnTbOverflow: $('#btn-tb-overflow'),
      btnMore: $('#btn-more'),

      // Sidebar
      sidebar: $('#sidebar'),
      sidebarSearchWrap: $('#sidebar-search-wrap'),
      sidebarSearch: $('#sidebar-search'),
      sidebarBody: $('#sidebar-body'),

      // Banner & Workspace
      infoBanner: $('#info-banner'),
      bannerMsg: $('#banner-msg'),
      bannerActions: $('#banner-actions'),
      workspace: $('#workspace'),
      editorPane: $('#editor-pane'),
      gutter: $('#gutter'),
      gutterInner: $('#gutter-inner'),
      editorWrap: $('#editor-wrap'),
      activeLineBar: $('#active-line-bar'),
      hl: $('#hl'),
      hlInner: $('#hl-inner'),
      ed: $('#ed'),
      rt: $('#rt'),
      trk: $('#trk'),
      csvView: $('#csv-view'),
      excelView: $('#excel-view'),
      drawView: $('#draw-view'),
      pdfView: $('#pdf-view'),
      lockOverlay: $('#lock-overlay'),
      splitHandle: $('#split-handle'),
      pv: $('#pv'),
      htmlPv: $('#html-pv'),
      htmlPvTitle: $('#html-pv-title'),
      htmlPvErr: $('#html-pv-err'),
      htmlPvFrame: $('#html-pv-frame'),
      btnHtmlRefresh: $('#btn-html-refresh'),
      splitPane: $('#split-pane'),
      splitTabSelect: $('#split-tab-select'),
      splitRoBadge: $('#split-ro-badge'),
      splitSwapBtn: $('#split-swap-btn'),
      splitCloseBtn: $('#split-close-btn'),
      splitEd: $('#split-ed'),
      splitRt: $('#split-rt'),

      // Find widget
      findWidget: $('#find-widget'),
      findQuery: $('#find-query'),
      findReplaceRow: $('#find-replace-row'),
      findReplace: $('#find-replace'),
      findCount: $('#find-count'),
      findToggleReplace: $('#find-toggle-replace'),
      findCase: $('#find-case'),
      findWord: $('#find-word'),
      findRegex: $('#find-regex'),
      findInSel: $('#find-in-sel'),
      findAllTabs: $('#find-all-tabs'),
      findPrev: $('#find-prev'),
      findNext: $('#find-next'),
      findRepOne: $('#find-rep-one'),
      findRepAll: $('#find-rep-all'),
      findClose: $('#find-close'),

      // Status bar
      sbLang: $('#sb-lang'),
      sbReadonly: $('#sb-readonly'),
      sbPos: $('#sb-pos'),
      sbSel: $('#sb-sel'),
      sbSqlPair: $('#sb-sql-pair'),
      sbStats: $('#sb-stats'),
      sbEol: $('#sb-eol'),
      sbZoom: $('#sb-zoom'),
      sbDiskCheck: $('#sb-disk-check'),
      sbSessionDot: $('#sb-session-dot'),
      sbSessionText: $('#sb-session-text'),

      // Drop overlay
      dropOverlay: $('#drop-overlay')
    };
  }

  /* ---------- Helpers ---------- */
  function genId() {
    return 't_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function curTab() {
    let t = S.tabs.find((x) => x.id === S.activeId);
    if (!t && S.tabs.length) {
      t = S.tabs[0];
      S.activeId = t.id;
    }
    return t;
  }

  function isRich() {
    const t = curTab();
    return Boolean(t && t.type === 'text');
  }

  function isMd() {
    const t = curTab();
    return Boolean(t && t.type === 'md');
  }

  function isHtml() {
    const t = curTab();
    return Boolean(t && t.type === 'html');
  }

  function isPreviewableTab(t = curTab()) {
    return Boolean(t && (t.type === 'md' || t.type === 'html'));
  }

  function isTracker() {
    const t = curTab();
    return Boolean(t && t.type === 'tracker');
  }

  function isExcel() {
    const t = curTab();
    return Boolean(t && t.type === 'excel');
  }

  function isDraw() {
    const t = curTab();
    return Boolean(t && t.type === 'draw');
  }

  function isPdf() {
    const t = curTab();
    return Boolean(t && t.type === 'pdf');
  }

  function isSpecialSurface(t = curTab()) {
    return Boolean(t && (t.type === 'tracker' || t.type === 'excel' || t.type === 'draw' || t.type === 'pdf'));
  }

  function isSecuredTab(t = curTab()) {
    return Boolean(t && t.security && t.security.enabled);
  }

  function currentMdView(tab = curTab()) {
    const t = tab;
    if (t && t.type === 'html') {
      if (t.view) return t.view;
      return /\.xml$/i.test(t.name || '') ? 'source' : (S.htmlView || 'split');
    }
    return (t && t.view) || S.view || 'split';
  }

  function addRecentFile(filePath, name) {
    if (!filePath) return;
    S.recentFiles = S.recentFiles.filter((r) => r.path !== filePath);
    S.recentFiles.unshift({ path: filePath, name: name || filePath.split(/[\\/]/).pop() });
    if (S.recentFiles.length > 20) S.recentFiles.length = 20;
  }

  function detectEol(text) {
    return /\r\n/.test(text || '') ? 'CRLF' : 'LF';
  }

  function normalizeLf(text) {
    return String(text || '').replace(/\r\n/g, '\n');
  }

  function scLabel(id) {
    return Glyph.Shortcuts.getCombo(id) || '';
  }

  function syncShortcutTooltips() {
    const tip = (base, id) => {
      const k = scLabel(id);
      return k ? `${base} (${k})` : base;
    };
    els.btnAddTab.title = tip('New Tab', 'file.newTab');
    els.btnCmdPalette.title = tip('Command Palette', 'view.commandPalette');
    const cmdKbd = els.btnCmdPalette.querySelector('kbd');
    if (cmdKbd) cmdKbd.textContent = scLabel('view.commandPalette') || 'Cmd';
    els.btnSidebar.title = tip('Toggle Sidebar', 'view.sidebar');
    if (els.btnFullscreen) els.btnFullscreen.title = tip('Toggle Full Screen', 'view.fullscreen');
    els.btnZen.title = tip('Focus / Zen Mode', 'view.zen');
    els.btnTheme.title = tip(S.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode', 'view.theme');
    els.btnOpen.title = tip('Open File(s)', 'file.open');
    els.btnSave.title = tip('Save', 'file.save');
    els.btnSaveAs.title = tip('Save As', 'file.saveAs');
    els.btnBold.title = tip('Bold', 'format.bold');
    els.btnItalic.title = tip('Italic', 'format.italic');
    els.btnUnderline.title = tip('Underline', 'format.underline');
    els.btnStrike.title = tip('Strikethrough', 'format.strike');
    els.btnComment.title = tip('Toggle Comment', 'edit.comment');
    els.btnSqlSingle.title = tip('SQL: Make Each Query Single Line', 'edit.singleLineSql');
    els.btnWrap.title = tip('Toggle Word Wrap', 'view.wordWrap');
    els.btnFind.title = tip('Find & Replace', 'edit.find');
    els.sbPos.title = tip('Go to Line', 'edit.goToLine');
  }

  /* ---------- Theme & Syntax Palette Application ---------- */
  function hexToRgba(hex, alpha) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim());
    if (!m) return '';
    return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
  }

  function applyThemeAndPalette() {
    const root = document.documentElement;
    const themePreset = (Glyph.UI.APP_THEMES || []).find((x) => x.id === S.appTheme);
    const baseMode = themePreset ? themePreset.base : (S.theme === 'light' ? 'light' : 'dark');
    S.theme = baseMode;
    const appThemeId = themePreset ? themePreset.id : baseMode;
    S.appTheme = appThemeId;

    root.dataset.theme = baseMode;
    if (appThemeId === 'dark' || appThemeId === 'light') {
      delete root.dataset.appTheme;
    } else {
      root.dataset.appTheme = appThemeId;
    }
    root.dataset.syntax = S.syntaxTheme || 'one';

    // Apply user-customized theme colors (and derived accent soft/ring tints)
    const customTheme = S.customTheme || {};
    for (const item of (Glyph.UI.CUSTOMIZABLE_THEME_COLORS || [])) {
      const override = customTheme[item.varName];
      if (override) root.style.setProperty(item.varName, override);
      else root.style.removeProperty(item.varName);
    }
    if (customTheme['--accent']) {
      root.style.setProperty('--accent-hover', customTheme['--accent']);
      const soft = hexToRgba(customTheme['--accent'], 0.16);
      const ring = hexToRgba(customTheme['--accent'], 0.40);
      if (soft) root.style.setProperty('--accent-soft', soft);
      if (ring) root.style.setProperty('--accent-ring', ring);
    } else {
      root.style.removeProperty('--accent-hover');
      root.style.removeProperty('--accent-soft');
      root.style.removeProperty('--accent-ring');
    }
    if (customTheme['--bg-selection'] && /^#[0-9a-f]{6}$/i.test(customTheme['--bg-selection'])) {
      const selRgba = hexToRgba(customTheme['--bg-selection'], 0.34);
      if (selRgba) root.style.setProperty('--bg-selection', selRgba);
    }

    for (const tok of Glyph.Syntax.CUSTOMIZABLE_TOKENS) {
      const override = S.customSyntax && S.customSyntax[tok.varName];
      if (override) root.style.setProperty(tok.varName, override);
      else root.style.removeProperty(tok.varName);
    }

    // Ensure default-colored text adapts seamlessly between Light Mode & Dark Mode (custom colors stay intact!)
    if (els.rt) {
      Glyph.RichEditor.normalizeDefaultColors(els.rt);
    }
    if (!lastTextColor) {
      els.colorBar.style.background = 'var(--fg-editor)';
    }

    els.btnTheme.innerHTML = S.theme === 'dark' ? Glyph.Icons.sun : Glyph.Icons.moon;
    syncShortcutTooltips();

    if (global.api && global.api.setThemeColor) {
      global.api.setThemeColor(S.theme);
    }
    if (global.api && global.api.sticky && typeof global.api.sticky.syncTheme === 'function') {
      global.api.sticky.syncTheme({
        theme: S.theme,
        appTheme: S.appTheme,
        customTheme: S.customTheme || {}
      });
    }
    // Re-render Mermaid diagrams or Excel sheet adaptive colors when switching Light / Dark
    if (isMd() && els.pv && !els.pv.classList.contains('hide') && els.pv.querySelector('.md-mermaid-wrap')) {
      const t = curTab();
      if (t) Glyph.Markdown.renderToElement(t.content, els.pv);
    } else if (isExcel() && Glyph.ExcelView) {
      Glyph.ExcelView.render();
    } else if (isHtml() && els.htmlPv && !els.htmlPv.classList.contains('hide')) {
      const t = curTab();
      if (t && !(t.content || '').trim()) renderHtmlPreview(t.content, t.id, false);
    }
  }

  let lastAppliedCodeTypoKey = '';
  function applyTypography(skipGutter = false) {
    const root = document.documentElement;
    const effectiveSize = Math.round(((S.fsize * (S.zoom || 100)) / 100) * 10) / 10;
    const lineHeightPx = Math.max(16, Math.round(effectiveSize * 1.68));
    root.style.setProperty('--fs', effectiveSize + 'px');
    root.style.setProperty('--lh-px', lineHeightPx + 'px');
    const activeFont = isRich() ? S.richFont || 'Inter' : S.font || 'JetBrains Mono';
    const isMono = ['JetBrains Mono', 'Cascadia Code', 'Fira Code', 'Consolas', 'Courier New'].includes(activeFont);
    root.style.setProperty(
      '--ef',
      `'${activeFont}', ${isMono ? "'JetBrains Mono', Consolas, ui-monospace, monospace" : '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'}`
    );
    els.selFont.value = activeFont;
    els.selSize.value = String(S.fsize);
    els.sbZoom.textContent = (S.zoom || 100) + '%';
    if (!isRich() && !isSpecialSurface()) {
      const typoKey = `${effectiveSize}|${lineHeightPx}|${activeFont}`;
      if (typoKey !== lastAppliedCodeTypoKey) {
        lastAppliedCodeTypoKey = typoKey;
        Glyph.CodeEditor.invalidateMetrics();
      }
      if (!skipGutter) {
        Glyph.CodeEditor.updateGutter(true);
        Glyph.CodeEditor.updateActiveLine();
      }
    }
  }

  /* ---------- Tab Operations ---------- */
  function nextUntitledName() {
    const used = new Set();
    for (const t of S.tabs) {
      const m = /^Untitled-(\d+)$/i.exec(String(t.name || '').trim());
      if (m) used.add(Number(m[1]));
    }
    let n = 1;
    while (used.has(n)) n++;
    return `Untitled-${n}`;
  }

  function createTab(overrides = {}) {
    const tab = {
      id: genId(),
      name: overrides.name || nextUntitledName(),
      path: null,
      type: 'plain',
      content: '',
      saved: true,
      pinned: false,
      readOnly: false,
      eol: 'LF',
      mtime: null,
      view: null,
      scrollTop: 0,
      selStart: 0,
      selEnd: 0,
      ...overrides
    };
    S.tabs.push(tab);
    S.activeId = tab.id;
    renderAll();
    focusEditor();
    notifySyncActiveTab();
    Glyph.Storage.scheduleDraft(tab, S);
    return tab;
  }

  function createTrackerTab(name = '') {
    const label = name || `Tracker-${S.tabs.filter((t) => t.type === 'tracker').length + 1}`;
    return createTab({
      name: label,
      type: 'tracker',
      content: Glyph.Tracker.serialize(Glyph.Tracker.createDefaultData(label)),
      saved: false
    });
  }

  function createExcelTab(name = '') {
    const label = name || `Sheet-${S.tabs.filter((t) => t.type === 'excel').length + 1}.xlsx`;
    return createTab({
      name: label,
      type: 'excel',
      content: Glyph.ExcelView.serialize(Glyph.ExcelView.createDefaultWorkbook(label)),
      saved: false
    });
  }

  function createDrawTab(name = '') {
    const label = name || `Drawing-${S.tabs.filter((t) => t.type === 'draw').length + 1}.gdraw`;
    return createTab({
      name: label,
      type: 'draw',
      content: Glyph.DrawStudio.serialize(Glyph.DrawStudio.createDefaultScene(label)),
      saved: false
    });
  }

  function setBetaTemplate(on) {
    S.betaTemplate = Boolean(on);
    Glyph.Storage.scheduleMeta(S);
    Glyph.UI.toast(`BETA Template ${S.betaTemplate ? 'enabled' : 'disabled'}`, 'info');
  }

  function getBetaTemplateConfig() {
    if (Glyph.BetaTemplate && typeof Glyph.BetaTemplate.normalizeConfig === 'function') {
      return Glyph.BetaTemplate.normalizeConfig(S.betaTemplateConfig);
    }
    return S.betaTemplateConfig || {};
  }

  function setBetaTemplateConfig(cfg) {
    S.betaTemplateConfig =
      Glyph.BetaTemplate && typeof Glyph.BetaTemplate.normalizeConfig === 'function'
        ? Glyph.BetaTemplate.normalizeConfig(cfg)
        : cfg;
    Glyph.Storage.scheduleMeta(S);
  }

  function openBetaTemplateSettings(onSavedCb) {
    if (!Glyph.BetaTemplate || typeof Glyph.BetaTemplate.openSettingsModal !== 'function') return;
    Glyph.BetaTemplate.openSettingsModal(getBetaTemplateConfig(), (savedCfg) => {
      setBetaTemplateConfig(savedCfg);
      Glyph.UI.toast('BETA Template settings saved', 'success');
      if (typeof onSavedCb === 'function') onSavedCb(savedCfg);
    });
  }

  async function syncBetaParsedToCommonExcel(parsed, dateObj, cfg) {
    if (!Glyph.BetaTemplate || !Glyph.ExcelView || !global.api || !global.api.excel) return null;
    try {
      const defaultPath = await global.api.excel.getDefaultBetaPath();
      const targetPath = (cfg && cfg.excelPath && cfg.excelPath.trim()) || defaultPath;
      if (!targetPath) return null;

      let existingTab = S.tabs.find((t) => t.path && t.path === targetPath && t.type === 'excel');
      let existingWb = null;
      if (existingTab && !existingTab.isLocked) {
        existingWb = Glyph.ExcelView.parseOrCreate(existingTab.content, existingTab.name);
      } else {
        const readRes = await global.api.excel.readWorkbook(targetPath);
        if (readRes && readRes.ok && readRes.exists && readRes.workbook) {
          existingWb = readRes.workbook;
        }
      }

      const appended = Glyph.BetaTemplate.appendParsedToWorkbook(existingWb, parsed, dateObj);
      const writeRes = await global.api.excel.writeWorkbook({
        filePath: targetPath,
        workbook: appended.workbook
      });
      if (!writeRes || !writeRes.ok) {
        Glyph.UI.toast(`Could not update BETA Excel sheet: ${(writeRes && writeRes.error) || 'Write error'}`, 'error');
        return null;
      }

      const nextJson = Glyph.ExcelView.serialize(appended.workbook);
      if (existingTab) {
        existingTab.content = nextJson;
        existingTab.saved = true;
        existingTab.mtime = writeRes.mtime || Date.now();
        existingTab.externallyModified = false;
        existingTab.fileMissing = false;
        existingTab.pendingScrollRow = { sheetIndex: appended.sheetIndex, rowIndex: appended.insertedRowIndex, pulse: true };
        Glyph.Storage.scheduleDraft(existingTab, S);
      } else {
        existingTab = {
          id: genId(),
          name: writeRes.name || 'Beta Update.xlsx',
          path: writeRes.path || targetPath,
          type: 'excel',
          content: nextJson,
          saved: true,
          pinned: false,
          readOnly: false,
          eol: 'LF',
          mtime: writeRes.mtime || Date.now(),
          view: null,
          scrollTop: 0,
          selStart: 0,
          selEnd: 0,
          pendingScrollRow: { sheetIndex: appended.sheetIndex, rowIndex: appended.insertedRowIndex, pulse: true }
        };
        S.tabs.push(existingTab);
        addRecentFile(existingTab.path, existingTab.name);
        Glyph.Storage.scheduleDraft(existingTab, S);
      }
      renderTabs();
      renderSidebar();
      return { tab: existingTab, ...appended };
    } catch (err) {
      Glyph.UI.toast(`BETA Excel update warning: ${(err && err.message) || 'Unknown error'}`, 'warning');
      return null;
    }
  }

  function openBetaTemplate() {
    if (!Glyph.BetaTemplate || typeof Glyph.BetaTemplate.openModal !== 'function') return;
    Glyph.BetaTemplate.openModal(
      async ({ html, parsed }) => {
        const now = new Date();
        const cfg = getBetaTemplateConfig();
        const existingCount = S.tabs.filter((t) => /^BETA Notes/i.test(t.name || '')).length;
        const tabName = existingCount ? `BETA Notes (${existingCount + 1})` : 'BETA Notes';
        createTab({
          name: tabName,
          type: 'text',
          content: html,
          saved: false
        });
        const stats = (parsed && parsed.stats) || { repoCount: 0, commitCount: 0 };
        let excelInfo = null;
        if (cfg.syncToExcel !== false) {
          excelInfo = await syncBetaParsedToCommonExcel(parsed, now, cfg);
        }
        if (excelInfo && excelInfo.addedCount > 0) {
          Glyph.UI.toast(
            `Generated BETA notes & stored ${excelInfo.addedCount} item${excelInfo.addedCount === 1 ? '' : 's'} in "${excelInfo.tab.name}" (click tab to auto-scroll to today's entries)`,
            'success',
            4500
          );
        } else {
          Glyph.UI.toast(
            `Generated BETA notes (${stats.repoCount} repo${stats.repoCount === 1 ? '' : 's'}, ${stats.commitCount} item${stats.commitCount === 1 ? '' : 's'})`,
            'success'
          );
        }
      },
      {
        getConfig: getBetaTemplateConfig,
        onOpenSettings: (cb) => openBetaTemplateSettings(cb)
      }
    );
  }

  function captureCurrentTabCursor() {
    const t = curTab();
    if (!t || t.isLocked) return;
    if (t.type === 'text') {
      t.scrollTop = els.rt.scrollTop;
    } else if (t.type === 'tracker') {
      t.scrollTop = els.trk.scrollTop;
    } else if (t.type === 'excel' || t.type === 'draw') {
      // Content is already synced on every edit
    } else {
      t.content = Glyph.CodeEditor.getUnfoldedValue();
      t.scrollTop = els.ed.scrollTop;
      t.selStart = els.ed.selectionStart;
      t.selEnd = els.ed.selectionEnd;
    }
  }

  function switchTab(id) {
    if (id === S.activeId) return;
    if (!S.tabs.some((t) => t.id === id)) return;
    captureCurrentTabCursor();
    clearSelectedWordHighlights();
    clearSqlInsertPairHighlight();
    if (Glyph.Find && Glyph.Find.clearSelectionScope) Glyph.Find.clearSelectionScope();
    if (Glyph.AutoComplete && Glyph.AutoComplete.hide) Glyph.AutoComplete.hide();
    if (Glyph.DrawStudio && typeof Glyph.DrawStudio.setFullScreen === 'function' && document.body.classList.contains('draw-pad-fullscreen')) {
      Glyph.DrawStudio.setFullScreen(false);
    }
    if (Glyph.PdfViewer && typeof Glyph.PdfViewer.setFullScreen === 'function' && document.body.classList.contains('pdf-pad-fullscreen')) {
      Glyph.PdfViewer.setFullScreen(false);
    }
    S.activeId = id;
    if (S.splitTabId === id) {
      const other = S.tabs.find((x) => x.id !== id);
      S.splitTabId = other ? other.id : null;
    }
    renderAll();
    focusEditor();
    notifySyncActiveTab();
    Glyph.Storage.scheduleMeta(S);
  }

  async function closeTabById(id, force = false, allowPinned = false) {
    const idx = S.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const tab = S.tabs[idx];

    if (!force && !allowPinned && tab.pinned) {
      Glyph.UI.toast(`"${tab.name}" is pinned — unpin or right-click → Close`, 'info');
      return;
    }

    const hasContent =
      tab.type === 'text'
        ? (tab.content || '').replace(/<br\s*\/?>|\s|&nbsp;/gi, '').length > 0
        : (tab.content || '').length > 0;

    if (!force && !tab.saved && hasContent) {
      const ok = await Glyph.UI.confirmModal({
        title: `Close "${tab.name}"?`,
        message: 'This tab has unsaved changes. You can reopen recently closed tabs anytime with ' + (scLabel('tab.reopen') || 'Reopen Closed Tab') + '.',
        confirmLabel: 'Close Tab',
        cancelLabel: 'Keep Open',
        danger: true
      });
      if (!ok) return;
    }

    if ((hasContent || tab.path) && !isSecuredTab(tab)) {
      S.closedTabs.unshift({
        name: tab.name,
        path: tab.path,
        type: tab.type,
        content: tab.content
      });
      if (S.closedTabs.length > 15) S.closedTabs.length = 15;
    }

    S.tabs.splice(idx, 1);
    tabSecrets.delete(tab.id);
    tabLastActivity.delete(tab.id);
    if (tab.syncShareCode && global.api && global.api.sync && global.api.sync.unsubscribe) {
      global.api.sync.unsubscribe({ tabId: tab.id }).catch(() => {});
    }
    clearSyncPushTimer(tab.id);
    fileSyncState.delete(tab.id);
    Glyph.Storage.deleteDraft(tab.id);
    Glyph.CodeEditor.clearTabHistory(tab.id);
    Glyph.Tracker.clearTabHistory(tab.id);
    Glyph.RichEditor.clearHistoryForTab(tab.id);
    if (Glyph.ExcelView && Glyph.ExcelView.clearTabHistory) Glyph.ExcelView.clearTabHistory(tab.id);
    if (Glyph.PdfViewer && Glyph.PdfViewer.clearTab) Glyph.PdfViewer.clearTab(tab.id);

    if (S.splitTabId === id) {
      S.splitTabId = null;
    }
    if (!S.tabs.length) {
      createTab();
      return;
    }
    if (S.activeId === id) {
      const next = S.tabs[Math.min(idx, S.tabs.length - 1)];
      S.activeId = next.id;
    }
    renderAll();
    Glyph.Storage.scheduleMeta(S);
  }

  function reopenClosedTab() {
    if (!S.closedTabs.length) {
      Glyph.UI.toast('No recently closed tabs', 'info');
      return;
    }
    const last = S.closedTabs.shift();
    createTab({
      name: last.name,
      path: last.path,
      type: last.type,
      content: last.content,
      saved: Boolean(last.path)
    });
    Glyph.UI.toast(`Reopened "${last.name}"`, 'success');
  }

  function duplicateTab(id) {
    const src = S.tabs.find((t) => t.id === id);
    if (!src) return;
    createTab({
      name: src.name.replace(/(\.[^.]+)?$/, ' (copy)$1'),
      path: null,
      type: src.type,
      content: src.content,
      saved: false,
      eol: src.eol
    });
  }

  function togglePinTab(id) {
    const idx = S.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const [tab] = S.tabs.splice(idx, 1);
    tab.pinned = !tab.pinned;
    let insertAt = 0;
    while (insertAt < S.tabs.length && S.tabs[insertAt].pinned) insertAt++;
    S.tabs.splice(insertAt, 0, tab);
    renderTabs();
    renderSidebar();
    Glyph.Storage.scheduleMeta(S);
  }

  function startInlineRename(tabId) {
    const tab = S.tabs.find((t) => t.id === tabId);
    if (!tab) return;
    const container = els.tabsBarWrap || els.tabsScroll;
    const titleSpan = container.querySelector(`.tab[data-id="${tabId}"] .tab-title, .tab[data-id="${tabId}"] .tab-initials`);
    if (!titleSpan) return;

    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'tab-rename-input';
    inp.value = tab.name;
    titleSpan.replaceWith(inp);
    inp.focus();
    inp.select();

    const commit = () => {
      const next = inp.value.trim();
      if (next && next !== tab.name) {
        tab.name = next;
        updateWindowTitle();
        Glyph.Storage.scheduleMeta(S);
        if (isLiveFileTab(tab) && tab.syncShareCode) {
          scheduleSyncPush(tab, 200);
        }
      }
      renderTabs();
      renderSidebar();
    };
    inp.addEventListener('blur', commit);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
      else if (e.key === 'Escape') { inp.value = tab.name; inp.blur(); }
    });
  }

  /* ---------- Rendering Tabs ---------- */
  function getPinnedInitials(name) {
    const base = String(name || 'T').trim().replace(/\.[^.\s]{1,8}$/, '').trim() || String(name || 'T').trim();
    // Split on spaces, underscores, hyphens, dots, or camelCase transitions
    const tokens = base
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/([A-Za-z])(\d)/g, '$1 $2')
      .split(/[\s_\-.]+/)
      .filter(Boolean);
    if (tokens.length >= 2) {
      const a = tokens[0][0] || '';
      const b = tokens[1][0] || '';
      return (a + b).toUpperCase();
    }
    const clean = base.replace(/[^A-Za-z0-9]/g, '');
    return (clean.slice(0, 2) || base.slice(0, 2) || 'T').toUpperCase();
  }

  function buildTabChipHtml(t) {
    const lang = Glyph.Syntax.LANGUAGES[t.type] || Glyph.Syntax.LANGUAGES.plain;
    const active = t.id === S.activeId;
    const dirty = !t.saved;
    const sec = isSecuredTab(t);
    const secIconHtml = sec
      ? `<span class="tab-sec-icon${t.isLocked ? ' locked' : ''}" title="${t.isLocked ? 'Locked Encrypted File' : t.security.mode === 'pin' ? 'Password / PIN Protected' : 'AES-256 Encrypted'}">${Glyph.Icons.shieldLock}</span>`
      : '';
    const lockHtml = t.readOnly ? `<span class="tab-lock-icon" title="Read-Only Locked">${Glyph.Icons.lock}</span>` : '';
    const syncLabel =
      t.type === 'draw'
        ? 'Live Shared Drawing (Real-Time Sync)'
        : t.type === 'md'
          ? 'Live Shared Markdown (Real-Time Sync)'
          : t.type === 'plain'
            ? 'Live Shared Note (Real-Time Sync)'
            : 'Live Shared Tracker (Real-Time Sync)';
    if (t.pinned) {
      const initials = getPinnedInitials(t.name);
      const tip = `${t.name} (${lang.label})${sec ? ' [Encrypted/Protected]' : ''}${t.readOnly ? ' [Read-Only]' : ''}${t.syncShareCode ? ' [Live Shared]' : ''}${t.path ? '\n' + t.path : ''}\nPinned — right-click to unpin or close`;
      const dotHtml = t.syncShareCode
        ? `<span class="tab-live-dot" title="${syncLabel}"></span>`
        : `<span class="tab-lang-dot" style="--badge-color:${lang.badgeColor}"></span>`;
      return `
        <div class="tab pinned${active ? ' active' : ''}${dirty ? ' dirty' : ''}" data-id="${t.id}" draggable="true" title="${esc(tip)}">
          <span class="tab-pin-icon">${Glyph.Icons.pin}</span>
          ${secIconHtml}${lockHtml}${dotHtml}
          <span class="tab-initials">${esc(initials)}</span>
          ${dirty ? '<span class="tab-dot" title="Unsaved edits"></span>' : ''}
        </div>
      `;
    }
    const badgeHtml = t.isLocked
      ? `<span class="tab-badge tab-badge-locked" title="Encrypted File — Unlock Required">LOCK</span>`
      : t.syncShareCode
        ? `<span class="tab-badge tab-badge-live" title="${syncLabel}">LIVE</span>`
        : `<span class="tab-badge" style="--badge-color:${lang.badgeColor}">${lang.badge}</span>`;
    return `
      <div class="tab${active ? ' active' : ''}${dirty ? ' dirty' : ''}" data-id="${t.id}" draggable="true" title="${esc((t.path || t.name) + (sec ? ' [Encrypted/Protected]' : '') + (t.readOnly ? ' [Read-Only]' : '') + (t.syncShareCode ? ' [Live Shared]' : ''))}">
        ${badgeHtml}
        ${secIconHtml}${lockHtml}
        <span class="tab-title">${esc(t.name)}</span>
        <span class="tab-end">
          ${dirty ? '<span class="tab-dot" title="Unsaved edits"></span>' : ''}
          <button type="button" class="tab-close" data-close-id="${t.id}" title="Close">${Glyph.Icons.close}</button>
        </span>
      </div>
    `;
  }

  function renderTabs(scrollActive = false) {
    const pinnedTabs = S.tabs.filter((t) => t.pinned);
    const unpinnedTabs = S.tabs.filter((t) => !t.pinned);

    if (els.tabsPinned) {
      els.tabsPinned.innerHTML = pinnedTabs.map(buildTabChipHtml).join('');
      els.tabsPinned.classList.toggle('hide', pinnedTabs.length === 0);
      els.tabsPinned.classList.toggle('no-unpinned', unpinnedTabs.length === 0);
    }
    els.tabsScroll.innerHTML = (els.tabsPinned ? unpinnedTabs : S.tabs).map(buildTabChipHtml).join('');

    if (scrollActive) {
      requestAnimationFrame(() => {
        const activeEl = els.tabsScroll.querySelector('.tab.active');
        if (activeEl) {
          if (activeEl === els.tabsScroll.lastElementChild) {
            els.tabsScroll.scrollLeft = els.tabsScroll.scrollWidth;
          } else {
            activeEl.scrollIntoView({ inline: 'nearest', block: 'nearest' });
          }
        }
        updateTabScrollArrows();
      });
    } else {
      requestAnimationFrame(updateTabScrollArrows);
    }
  }

  function updateTabScrollArrows() {
    if (!els.tabsScroll || !els.btnTabsLeft || !els.btnTabsRight) return;
    const sc = els.tabsScroll;
    const overflows = sc.scrollWidth > sc.clientWidth + 4;
    const canLeft = overflows && sc.scrollLeft > 2;
    const canRight = overflows && sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 4;
    if (els.tabsScrollWrap) {
      els.tabsScrollWrap.classList.toggle('has-overflow', overflows);
      els.tabsScrollWrap.classList.toggle('can-scroll-left', canLeft);
      els.tabsScrollWrap.classList.toggle('can-scroll-right', canRight);
    }
    els.btnTabsLeft.classList.toggle('hide', !overflows);
    els.btnTabsRight.classList.toggle('hide', !overflows);
    els.btnTabsLeft.disabled = !canLeft;
    els.btnTabsRight.disabled = !canRight;
    els.btnTabsLeft.setAttribute('aria-hidden', canLeft ? 'false' : 'true');
    els.btnTabsRight.setAttribute('aria-hidden', canRight ? 'false' : 'true');
  }

  /* ---------- Responsive Single-Row Toolbar Grouping (No Wrapping on Narrow Windows!) ---------- */
  const TB_COLLAPSE_ORDER = ['color', 'insert', 'format', 'history', 'typo', 'code', 'ai-diff'];
  let collapsedToolbarGroups = [];
  let tbResizeRaf = 0;

  function syncResponsiveToolbar() {
    const tb = els.toolbar;
    if (!tb || !els.btnTbOverflow) return;

    // 1. Restore all groups first so wide screens NEVER force grouping!
    collapsedToolbarGroups = [];
    tb.querySelectorAll('.tb-overflow-hidden').forEach((n) => n.classList.remove('tb-overflow-hidden'));
    els.btnTbOverflow.classList.add('hide');

    // 2. If everything fits on a single row, we're done!
    if (tb.scrollWidth <= tb.clientWidth + 2) return;

    // 3. Progressively collapse secondary groups until toolbar fits cleanly on 1 row
    els.btnTbOverflow.classList.remove('hide');
    for (const grpKey of TB_COLLAPSE_ORDER) {
      if (tb.scrollWidth <= tb.clientWidth + 2) break;
      const grpEl = tb.querySelector(`.tb-group[data-tb-group="${grpKey}"]`);
      if (!grpEl || grpEl.classList.contains('tb-group-empty')) continue;
      // Skip groups whose buttons are ALL hidden in the current mode
      const hasVisibleChild = [...grpEl.children].some((c) => !c.classList.contains('hide'));
      if (!hasVisibleChild) continue;
      grpEl.classList.add('tb-overflow-hidden');
      const sep = tb.querySelector(`.tb-sep[data-tb-sep-for="${grpKey}"]`);
      if (sep) sep.classList.add('tb-overflow-hidden');
      collapsedToolbarGroups.push(grpKey);
    }

    if (!collapsedToolbarGroups.length) {
      els.btnTbOverflow.classList.add('hide');
    }
  }

  function openToolbarOverflowPopover() {
    if (!collapsedToolbarGroups.length) return;
    const tb = els.toolbar;
    const sectionsHtml = collapsedToolbarGroups
      .map((grpKey) => {
        const grpEl = tb.querySelector(`.tb-group[data-tb-group="${grpKey}"]`);
        if (!grpEl) return '';
        const label = grpEl.dataset.tbLabel || grpKey;
        const itemsHtml = [...grpEl.children]
          .filter((c) => !c.classList.contains('hide') && !c.classList.contains('glyph-select-btn'))
          .map((child) => {
            if (child.tagName === 'SELECT') {
              const selOpt = child.selectedOptions && child.selectedOptions[0];
              const lbl = selOpt ? selOpt.textContent : child.value;
              return `<button type="button" class="glyph-select-btn" data-ov-select-btn="${child.id}" title="${esc(child.title || '')}" style="${child.id === 'sel-size' ? 'width:76px' : 'flex:1;min-width:126px'}"><span class="glyph-sel-content"><span class="glyph-sel-label">${esc(lbl)}</span></span><span class="glyph-sel-chev" aria-hidden="true">${Glyph.Icons.chevDown}</span></button>`;
            }
            const disabled = child.classList.contains('disabled') || child.disabled;
            const active = child.classList.contains('active');
            const isColor = child.classList.contains('color-btn');
            const isAi = child.classList.contains('ai-toolbar-btn');
            const cls = isColor ? 'color-btn' : isAi ? 'ai-toolbar-btn' : 'icon-btn';
            return `<button type="button" class="${cls}${active ? ' active' : ''}${disabled ? ' disabled' : ''}" data-ov-click="${child.id}" title="${esc(child.title || '')}">${child.innerHTML}</button>`;
          })
          .join('');
        return `<div class="tb-ov-section"><div class="tb-ov-label">${esc(label)}</div><div class="tb-ov-row">${itemsHtml}</div></div>`;
      })
      .filter(Boolean)
      .join('');

    Glyph.UI.openPopover(
      els.btnTbOverflow,
      sectionsHtml,
      (pop, close) => {
        pop.addEventListener('click', (e) => {
          const selBtn = e.target.closest('[data-ov-select-btn]');
          if (selBtn) {
            const real = document.getElementById(selBtn.dataset.ovSelectBtn);
            const r = selBtn.getBoundingClientRect();
            close();
            if (real) {
              const opts =
                real.id === 'sel-font'
                  ? { minWidth: 196, getOptionStyle: (v) => `font-family:'${v}',sans-serif` }
                  : real.id === 'sel-size'
                    ? { minWidth: 108 }
                    : {
                        minWidth: 204,
                        getBadge: (v) => {
                          const l = Glyph.Syntax.LANGUAGES[v];
                          return l ? { text: l.badge, color: l.badgeColor } : null;
                        }
                      };
              Glyph.UI.openSelectPopover(real, { x: r.left, y: r.bottom + 4 }, opts);
            }
            return;
          }
          const btn = e.target.closest('[data-ov-click]');
          if (!btn || btn.classList.contains('disabled')) return;
          const real = document.getElementById(btn.dataset.ovClick);
          close();
          if (real) real.click();
        });
      },
      'tb-overflow-popover'
    );
  }

  async function closeMultipleTabsWithConfirm(targets, titlePrefix, keepTabId) {
    if (!targets.length) {
      Glyph.UI.toast('No unpinned tabs to close', 'info');
      return;
    }
    const unsavedCount = targets.filter((t) => !t.saved).length;
    const plural = targets.length === 1 ? 'tab' : 'tabs';
    const unsavedNote = unsavedCount > 0 ? ` (${unsavedCount} with unsaved changes)` : '';
    const ok = await Glyph.UI.confirmCloseTabsModal({
      title: `${titlePrefix} (${targets.length} ${plural})?`,
      message: `This will close ${targets.length} ${plural}${unsavedNote}. Pinned tabs stay open, and closed tabs can still be reopened with ${scLabel('tab.reopen') || 'Reopen Closed Tab'}.`,
      tabs: targets,
      confirmLabel: `Close ${targets.length} ${targets.length === 1 ? 'Tab' : 'Tabs'}`,
      cancelLabel: 'Cancel'
    });
    if (!ok) return;

    const idSet = new Set(targets.map((t) => t.id));
    for (const tab of targets) {
      const hasContent =
        tab.type === 'text'
          ? (tab.content || '').replace(/<br\s*\/?>|\s|&nbsp;/gi, '').length > 0
          : (tab.content || '').length > 0;
      if (hasContent || tab.path) {
        S.closedTabs.unshift({
          name: tab.name,
          path: tab.path,
          type: tab.type,
          content: tab.content
        });
      }
      if (tab.syncShareCode && global.api && global.api.sync && global.api.sync.unsubscribe) {
        global.api.sync.unsubscribe({ tabId: tab.id }).catch(() => {});
      }
      clearSyncPushTimer(tab.id);
      fileSyncState.delete(tab.id);
      Glyph.Storage.deleteDraft(tab.id);
      Glyph.CodeEditor.clearTabHistory(tab.id);
      Glyph.Tracker.clearTabHistory(tab.id);
    }
    if (S.closedTabs.length > 15) S.closedTabs.length = 15;

    S.tabs = S.tabs.filter((t) => !idSet.has(t.id));
    if (S.splitTabId && idSet.has(S.splitTabId)) {
      S.splitTabId = null;
    }
    if (!S.tabs.length) {
      createTab();
      return;
    }
    if (keepTabId && S.tabs.some((t) => t.id === keepTabId)) {
      S.activeId = keepTabId;
    } else if (!S.tabs.some((t) => t.id === S.activeId)) {
      S.activeId = S.tabs[0].id;
    }
    renderAll();
    Glyph.Storage.scheduleMeta(S);
    Glyph.UI.toast(`Closed ${targets.length} ${plural}`, 'info');
  }

  function closeOtherTabs(keepTabId = S.activeId) {
    const targets = S.tabs.filter((x) => x.id !== keepTabId && !x.pinned);
    return closeMultipleTabsWithConfirm(targets, 'Close Other Tabs', keepTabId);
  }

  function closeTabsToRight(fromTabId = S.activeId) {
    const idx = S.tabs.findIndex((x) => x.id === fromTabId);
    if (idx < 0) return;
    const targets = S.tabs.slice(idx + 1).filter((x) => !x.pinned);
    return closeMultipleTabsWithConfirm(targets, 'Close Tabs to Right', fromTabId);
  }

  function showTabContextMenu(tabId, x, y) {
    const tab = S.tabs.find((t) => t.id === tabId);
    if (!tab) return;
    const html = `
      <button type="button" class="popover-menu-item" data-act="rename"><span>Rename Tab</span></button>
      <button type="button" class="popover-menu-item" data-act="pin"><span>${tab.pinned ? 'Unpin Tab' : 'Pin Tab'}</span></button>
      <button type="button" class="popover-menu-item" data-act="readOnly"><span>${tab.readOnly ? 'Unlock Read-Only' : 'Lock Read-Only'}</span></button>
      <button type="button" class="popover-menu-item" data-act="security"><span>${isSecuredTab(tab) ? 'Manage File Encryption / Lock…' : 'Encrypt / Protect with Password or PIN…'}</span></button>
      <button type="button" class="popover-menu-item" data-act="openSide"><span>Open to the Side (Split Edit)</span></button>
      <button type="button" class="popover-menu-item" data-act="dup"><span>Duplicate Tab</span></button>
      <button type="button" class="popover-menu-item" data-act="diffTab"><span>Compare in Diff Checker…</span></button>
      ${tab.path ? `<div class="popover-divider"></div>
      <button type="button" class="popover-menu-item" data-act="copyPath"><span>Copy File Path</span></button>
      <button type="button" class="popover-menu-item" data-act="reveal"><span>Reveal in File Explorer</span></button>` : ''}
      <div class="popover-divider"></div>
      <button type="button" class="popover-menu-item" data-act="close"><span>Close${tab.pinned ? ' Pinned Tab' : ''}</span><span class="shortcut">${esc(scLabel('tab.close'))}</span></button>
      <button type="button" class="popover-menu-item" data-act="closeOthers"><span>Close Other Tabs…</span></button>
      <button type="button" class="popover-menu-item" data-act="closeRight"><span>Close Tabs to Right…</span></button>
      <button type="button" class="popover-menu-item" data-act="closeSaved"><span>Close Saved Tabs</span></button>
    `;
    Glyph.UI.openPopover({ x, y }, html, (pop, close) => {
      pop.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const act = btn.dataset.act;
        close();
        if (act === 'rename') startInlineRename(tabId);
        else if (act === 'pin') togglePinTab(tabId);
        else if (act === 'readOnly') toggleReadOnlyTab(tabId);
        else if (act === 'security') { switchTab(tabId); openFileSecurity(tab); }
        else if (act === 'openSide') openTabToSide(tabId);
        else if (act === 'dup') duplicateTab(tabId);
        else if (act === 'diffTab') openDiffChecker(tabId);
        else if (act === 'copyPath' && tab.path) {
          navigator.clipboard?.writeText(tab.path);
          Glyph.UI.toast('File path copied', 'info');
        } else if (act === 'reveal' && tab.path && global.api) {
          global.api.revealInFolder(tab.path);
        } else if (act === 'close') closeTabById(tabId, false, true);
        else if (act === 'closeOthers') {
          closeOtherTabs(tabId);
        } else if (act === 'closeRight') {
          closeTabsToRight(tabId);
        } else if (act === 'closeSaved') {
          S.tabs.filter((x) => x.saved && !x.pinned).forEach((x) => closeTabById(x.id, true));
        }
      });
    });
  }

  /* ---------- Sidebar (Open Tabs / Outline / Recent) ---------- */
  function renderSidebar() {
    els.sidebar.classList.toggle('hide', !S.sidebarOpen);
    els.btnSidebar.classList.toggle('active', S.sidebarOpen);
    if (!S.sidebarOpen) return;

    document.querySelectorAll('.sidebar-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.sb === S.sidebarTab);
    });
    els.sidebarSearchWrap.classList.toggle('hide', S.sidebarTab !== 'tabs');

    if (S.sidebarTab === 'tabs') {
      els.sidebarBody.classList.add('sb-tabs-mode');
      const q = (els.sidebarSearch.value || '').trim().toLowerCase();
      const list = S.tabs.filter((t) => !q || t.name.toLowerCase().includes(q) || (t.path || '').toLowerCase().includes(q));
      if (!list.length) {
        els.sidebarBody.innerHTML = '<div class="sb-empty">No matching open tabs</div>';
        return;
      }
      const buildSidebarTabRow = (t) => {
        const lang = Glyph.Syntax.LANGUAGES[t.type] || Glyph.Syntax.LANGUAGES.plain;
        return `
          <div class="sb-item${t.id === S.activeId ? ' active' : ''}${t.pinned ? ' is-pinned' : ''}" data-sb-tab="${t.id}" title="${esc(t.path || t.name)}">
            <span class="tab-badge" style="--badge-color:${lang.badgeColor}">${lang.badge}</span>
            ${t.readOnly ? `<span class="tab-lock-icon" title="Read-Only Locked">${Glyph.Icons.lock}</span>` : ''}
            <span class="sb-item-text">
              ${esc(t.name)}${!t.saved ? ' •' : ''}
              ${t.path ? `<span class="sb-item-sub">${esc(t.path)}</span>` : ''}
            </span>
            <button type="button" class="sb-item-pin${t.pinned ? ' pinned' : ''}" data-sb-pin="${t.id}" title="${t.pinned ? 'Unpin' : 'Pin'} ${esc(t.name)}" aria-label="${t.pinned ? 'Unpin' : 'Pin'} ${esc(t.name)}">${Glyph.Icons.pin}</button>
            <button type="button" class="sb-item-close" data-sb-close="${t.id}" title="Close ${esc(t.name)}" aria-label="Close ${esc(t.name)}">${Glyph.Icons.close}</button>
          </div>
        `;
      };
      const pinnedList = list.filter((t) => t.pinned);
      const unpinnedList = list.filter((t) => !t.pinned);
      const pinnedHtml = pinnedList.length
        ? `<div class="sb-pinned-section" id="sb-pinned-section"><div class="sb-section-hdr">${Glyph.Icons.pin}<span>Pinned (${pinnedList.length})</span></div>${pinnedList.map(buildSidebarTabRow).join('')}</div>`
        : '';
      const unpinnedHtml = `<div class="sb-unpinned-section" id="sb-unpinned-section">${unpinnedList.map(buildSidebarTabRow).join('')}</div>`;
      els.sidebarBody.innerHTML = pinnedHtml + unpinnedHtml;
    } else if (S.sidebarTab === 'outline') {
      els.sidebarBody.classList.remove('sb-tabs-mode');
      const t = curTab();
      const items = t ? Glyph.Syntax.extractOutline(t.type, t.content, els.rt) : [];
      if (!items.length) {
        els.sidebarBody.innerHTML = '<div class="sb-empty">No headings or symbols found in this document yet.</div>';
        return;
      }
      els.sidebarBody.innerHTML = items
        .map((item, idx) => {
          const indent = Math.max(0, (item.level - 1) * 12);
          return `
            <div class="outline-item" style="padding-left:${8 + indent}px" data-ol-idx="${idx}" data-ol-line="${item.line || ''}" data-ol-slug="${esc(item.slug || '')}" data-ol-sec="${esc(item.sectionId || '')}" data-ol-node="${item.nodeIndex !== undefined ? item.nodeIndex : ''}">
              <span class="outline-tag">${esc(item.tag)}</span>
              <span style="overflow:hidden;text-overflow:ellipsis">${esc(item.text)}</span>
            </div>
          `;
        })
        .join('');
    } else if (S.sidebarTab === 'recent') {
      els.sidebarBody.classList.remove('sb-tabs-mode');
      if (!S.recentFiles.length) {
        els.sidebarBody.innerHTML = '<div class="sb-empty">No recent files yet.<br>Open or save a file to see it here.</div>';
        return;
      }
      els.sidebarBody.innerHTML = S.recentFiles
        .map(
          (r) => `
          <div class="sb-item" data-recent-path="${esc(r.path)}" title="${esc(r.path)}">
            <span class="sb-item-text">
              ${esc(r.name)}
              <span class="sb-item-sub">${esc(r.path)}</span>
            </span>
          </div>
        `
        )
        .join('');
    } else if (S.sidebarTab === 'bookmarks') {
      els.sidebarBody.classList.remove('sb-tabs-mode');
      const allBm = Array.isArray(S.bookmarks) ? S.bookmarks : [];
      const docCount = allBm.filter((b) => b.kind !== 'photo').length;
      const photoCount = allBm.filter((b) => b.kind === 'photo').length;
      const filtered = allBm.filter((b) =>
        bookmarkFilter === 'all' ? true : bookmarkFilter === 'photo' ? b.kind === 'photo' : b.kind !== 'photo'
      );
      const headerHtml = `
        <div class="bm-toolbar">
          <div class="bm-filter-pills">
            <button type="button" class="bm-pill${bookmarkFilter === 'all' ? ' active' : ''}" data-bm-filter="all">All (${allBm.length})</button>
            <button type="button" class="bm-pill${bookmarkFilter === 'doc' ? ' active' : ''}" data-bm-filter="doc">Docs (${docCount})</button>
            <button type="button" class="bm-pill${bookmarkFilter === 'photo' ? ' active' : ''}" data-bm-filter="photo">Photos (${photoCount})</button>
          </div>
          <div class="bm-add-row">
            <button type="button" class="bm-add-btn" data-bm-add="doc">+ Document</button>
            <button type="button" class="bm-add-btn" data-bm-add="photo">+ Photo</button>
          </div>
        </div>
      `;
      if (!filtered.length) {
        els.sidebarBody.innerHTML = headerHtml + `
          <div class="sb-empty">
            No ${bookmarkFilter === 'photo' ? 'photo' : bookmarkFilter === 'doc' ? 'document' : ''} bookmarks yet.<br>
            Bookmark local Documents &amp; Photos for instant access inside GlyphBook without copying files.
          </div>`;
        return;
      }
      const listHtml = filtered
        .map((b) => {
          const isPhoto = b.kind === 'photo';
          const extTag = (b.ext || (isPhoto ? 'IMG' : 'DOC')).toUpperCase().slice(0, 4);
          const badgeCol = isPhoto ? '#ec4899' : extTag === 'PDF' ? '#ef4444' : extTag === 'XLSX' ? '#10b981' : 'var(--accent)';
          return `
            <div class="sb-item bm-item" data-bm-open="${esc(b.id)}" title="${esc(b.path || b.name)}">
              <span class="tab-badge" style="--badge-color:${badgeCol}">${esc(extTag)}</span>
              <span class="sb-item-text">
                ${esc(b.name)}
                <span class="sb-item-sub">${esc(b.path || '')}</span>
              </span>
              <button type="button" class="sb-item-close" data-bm-del="${esc(b.id)}" title="Remove bookmark" aria-label="Remove bookmark">${Glyph.Icons.close}</button>
            </div>
          `;
        })
        .join('');
      els.sidebarBody.innerHTML = headerHtml + `<div class="bm-list">${listHtml}</div>`;
    }
  }

  /* ---------- Documents & Photos Bookmarks + Built-in Photo Lightbox ---------- */
  async function addBookmarksOfKind(kind) {
    if (!global.api || !global.api.pickBookmarks) {
      Glyph.UI.toast('Local file bookmarks require the GlyphBook desktop app', 'info');
      return;
    }
    const picked = await global.api.pickBookmarks(kind);
    if (!Array.isArray(picked) || !picked.length) return;
    if (!Array.isArray(S.bookmarks)) S.bookmarks = [];
    let added = 0;
    for (const item of picked) {
      if (!item.path) continue;
      const exists = S.bookmarks.find((b) => b.path === item.path);
      if (exists) continue;
      S.bookmarks.unshift({
        id: 'bm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
        name: item.name,
        path: item.path,
        ext: item.ext || '',
        size: item.size || 0,
        kind: item.kind === 'photo' ? 'photo' : 'doc',
        addedAt: Date.now()
      });
      added++;
    }
    if (S.bookmarks.length > 200) S.bookmarks.length = 200;
    renderSidebar();
    Glyph.Storage.scheduleMeta(S);
    if (added > 0) Glyph.UI.toast(`Bookmarked ${added} ${kind === 'photo' ? 'photo' : 'document'}${added === 1 ? '' : 's'}`, 'success');
    else Glyph.UI.toast('Already bookmarked', 'info');
  }

  async function openPhotoLightbox(startBmId) {
    const photos = (S.bookmarks || []).filter((b) => b.kind === 'photo');
    let idx = photos.findIndex((b) => b.id === startBmId);
    if (idx < 0) return;

    let zoom = 1;
    let rot = 0;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop photo-lb-backdrop';
    backdrop.innerHTML = `
      <div class="photo-lb-shell" role="dialog" aria-label="Photo Viewer">
        <div class="photo-lb-bar">
          <div class="photo-lb-meta">
            <span class="photo-lb-name" id="plb-name"></span>
            <span class="photo-lb-path" id="plb-path"></span>
          </div>
          <div class="photo-lb-actions">
            <button type="button" class="pdf-btn" id="plb-prev" title="Previous photo (←)">‹</button>
            <span class="photo-lb-idx" id="plb-idx"></span>
            <button type="button" class="pdf-btn" id="plb-next" title="Next photo (→)">›</button>
            <button type="button" class="pdf-btn" id="plb-zout" title="Zoom out">−</button>
            <button type="button" class="pdf-btn pdf-btn-wide" id="plb-zrst" title="Reset zoom">100%</button>
            <button type="button" class="pdf-btn" id="plb-zin" title="Zoom in">+</button>
            <button type="button" class="pdf-btn" id="plb-rot" title="Rotate 90°">↻</button>
            <button type="button" class="pdf-btn pdf-btn-wide" id="plb-reveal" title="Show in file manager">Folder</button>
            <button type="button" class="pdf-btn" id="plb-close" title="Close (Esc)">×</button>
          </div>
        </div>
        <div class="photo-lb-stage" id="plb-stage">
          <img id="plb-img" class="photo-lb-img" alt="Bookmarked photo">
          <div id="plb-err" class="pdf-status err hide"></div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const imgEl = backdrop.querySelector('#plb-img');
    const errEl = backdrop.querySelector('#plb-err');
    const nameEl = backdrop.querySelector('#plb-name');
    const pathEl = backdrop.querySelector('#plb-path');
    const idxEl = backdrop.querySelector('#plb-idx');
    const zrstEl = backdrop.querySelector('#plb-zrst');

    const applyTransform = () => {
      imgEl.style.transform = `scale(${zoom}) rotate(${rot}deg)`;
      zrstEl.textContent = `${Math.round(zoom * 100)}%`;
    };

    const loadCurrent = async () => {
      const bm = photos[idx];
      if (!bm) return;
      zoom = 1;
      rot = 0;
      applyTransform();
      nameEl.textContent = bm.name;
      pathEl.textContent = bm.path || '';
      idxEl.textContent = `${idx + 1} / ${photos.length}`;
      errEl.classList.add('hide');
      imgEl.classList.remove('hide');
      if (global.api && global.api.readBinaryBase64) {
        const res = await global.api.readBinaryBase64(bm.path);
        if (res && res.ok && res.base64) {
          imgEl.src = `data:${res.mime};base64,${res.base64}`;
        } else {
          imgEl.classList.add('hide');
          errEl.textContent = `Could not load photo: ${(res && res.error) || 'File moved or deleted'}`;
          errEl.classList.remove('hide');
        }
      }
    };

    const close = () => {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); close(); }
      else if (ev.key === 'ArrowLeft' && photos.length > 1) { idx = (idx - 1 + photos.length) % photos.length; loadCurrent(); }
      else if (ev.key === 'ArrowRight' && photos.length > 1) { idx = (idx + 1) % photos.length; loadCurrent(); }
      else if (ev.key === '+' || ev.key === '=') { zoom = Math.min(5, zoom + 0.25); applyTransform(); }
      else if (ev.key === '-') { zoom = Math.max(0.25, zoom - 0.25); applyTransform(); }
    };
    document.addEventListener('keydown', onKey);

    backdrop.addEventListener('click', (ev) => { if (ev.target === backdrop) close(); });
    backdrop.querySelector('#plb-close').addEventListener('click', close);
    backdrop.querySelector('#plb-prev').addEventListener('click', () => { if (photos.length > 1) { idx = (idx - 1 + photos.length) % photos.length; loadCurrent(); } });
    backdrop.querySelector('#plb-next').addEventListener('click', () => { if (photos.length > 1) { idx = (idx + 1) % photos.length; loadCurrent(); } });
    backdrop.querySelector('#plb-zin').addEventListener('click', () => { zoom = Math.min(5, zoom + 0.25); applyTransform(); });
    backdrop.querySelector('#plb-zout').addEventListener('click', () => { zoom = Math.max(0.25, zoom - 0.25); applyTransform(); });
    backdrop.querySelector('#plb-zrst').addEventListener('click', () => { zoom = 1; rot = 0; applyTransform(); });
    backdrop.querySelector('#plb-rot').addEventListener('click', () => { rot = (rot + 90) % 360; applyTransform(); });
    backdrop.querySelector('#plb-reveal').addEventListener('click', () => {
      const bm = photos[idx];
      if (bm && bm.path && global.api && global.api.revealInFolder) global.api.revealInFolder(bm.path);
    });
    backdrop.querySelector('#plb-stage').addEventListener('wheel', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      zoom = Math.max(0.25, Math.min(5, zoom + (ev.deltaY < 0 ? 0.18 : -0.18)));
      applyTransform();
    }, { passive: false });

    loadCurrent();
  }

  async function openBookmarkById(bmId) {
    const bm = (S.bookmarks || []).find((b) => b.id === bmId);
    if (!bm) return;
    if (bm.kind === 'photo') {
      await openPhotoLightbox(bm.id);
      return;
    }
    const ext = (bm.ext || '').toLowerCase();
    const externalOnly = new Set(['doc', 'docx', 'ppt', 'pptx', 'xls', 'odt', 'odp', 'zip', 'tar', 'gz', 'mp4', 'mp3']);
    if (externalOnly.has(ext) && global.api && global.api.openPath) {
      await global.api.openPath(bm.path);
      return;
    }
    await openFileByPath(bm.path);
  }

  /* ---------- Info Banner (external file changes / missing files) ---------- */
  function renderBanner() {
    const t = curTab();
    if (!t || (!t.externallyModified && !t.fileMissing)) {
      els.infoBanner.classList.add('hide');
      return;
    }
    els.infoBanner.classList.remove('hide');
    if (t.fileMissing) {
      els.bannerMsg.textContent = `"${t.name}" was moved or deleted on disk. Your draft is safely preserved here.`;
      els.bannerActions.innerHTML = `
        <button type="button" class="banner-btn primary" data-bact="saveas">Save As…</button>
        <button type="button" class="banner-btn" data-bact="dismiss">Dismiss</button>
      `;
    } else if (t.externallyModified) {
      els.bannerMsg.textContent = `"${t.name}" changed on disk while you had unsaved edits.`;
      els.bannerActions.innerHTML = `
        <button type="button" class="banner-btn primary" data-bact="reload">Reload from Disk</button>
        <button type="button" class="banner-btn" data-bact="dismiss">Keep My Draft</button>
      `;
    }
  }

  /* ---------- View Mode & Contextual Toolbar State ---------- */
  function applyViewLayout() {
    const t = curTab();
    if (!t) return;
    const rich = t.type === 'text';
    const md = t.type === 'md';
    const html = t.type === 'html';
    const previewable = md || html;
    const tracker = t.type === 'tracker';
    const excel = t.type === 'excel';
    const draw = t.type === 'draw';
    const special = tracker || excel || draw;
    const isCode = !rich && !special;
    const view = currentMdView(t);
    const locked = Boolean(t.isLocked);

    els.selType.value = t.type;
    const langInfo = Glyph.Syntax.LANGUAGES[t.type] || Glyph.Syntax.LANGUAGES.plain;
    els.sbLang.textContent = locked ? 'Encrypted' : langInfo.label;

    updateSecurityButton();

    const canRichOrMd = !locked && (rich || md);
    const canList = !locked && (rich || md || t.type === 'plain');
    // Hide inapplicable tools cleanly (NEVER show grayed-out disabled buttons that clutter the toolbar!)
    [els.btnHeading, els.btnBold, els.btnItalic, els.btnUnderline, els.btnStrike, els.btnCode, els.btnCheck, els.btnPoll, els.btnTable, els.btnQuote, els.btnHighlight].forEach((b) => {
      b.classList.remove('disabled');
      b.classList.toggle('hide', !canRichOrMd);
    });
    if (els.btnDraw) els.btnDraw.classList.toggle('hide', locked || !rich);
    if (els.btnRtSnippets) els.btnRtSnippets.classList.toggle('hide', locked || !rich);
    [els.btnUl, els.btnOl].forEach((b) => {
      b.classList.remove('disabled');
      b.classList.toggle('hide', !canList);
    });
    els.btnColor.classList.remove('disabled');
    els.btnColor.classList.toggle('hide', locked || special);
    els.selFont.classList.toggle('hide', locked || special);
    els.selSize.classList.toggle('hide', locked || special);
    els.btnClearFmt.classList.toggle('hide', locked || !rich);
    els.btnComment.classList.toggle('hide', locked || !isCode || !langInfo.comment);
    els.btnFormat.classList.toggle('hide', locked || !(t.type === 'sql' || t.type === 'json' || t.type === 'html'));
    els.btnFormat.title =
      t.type === 'sql' ? 'Format SQL Query' : t.type === 'html' ? 'Format HTML / XML' : 'Pretty-print JSON';
    els.btnSqlSingle.classList.toggle('hide', locked || t.type !== 'sql');
    if (els.btnSqlPair) {
      els.btnSqlPair.classList.toggle('hide', locked || t.type !== 'sql');
      els.btnSqlPair.classList.toggle('active', S.sqlInsertPair !== false);
      els.btnSqlPair.title = `SQL: Match INSERT Columns & Values (${S.sqlInsertPair !== false ? 'ON' : 'OFF'} — click to toggle)`;
    }
    if (t.type !== 'sql') clearSqlInsertPairHighlight();
    updateFileSyncButton();
    els.btnSyntaxPal.classList.toggle('hide', locked || !isCode || t.type === 'plain');

    // Automatically hide empty toolbar groups & their paired dividers so zero orphan separators appear!
    if (els.toolbar) {
      els.toolbar.querySelectorAll('.tb-group[data-tb-group]').forEach((grp) => {
        const key = grp.dataset.tbGroup;
        const hasVisible = [...grp.children].some((c) => !c.classList.contains('hide'));
        grp.classList.toggle('tb-group-empty', !hasVisible);
        const sep = els.toolbar.querySelector(`.tb-sep[data-tb-sep-for="${key}"]`);
        if (sep) sep.classList.toggle('tb-group-empty', !hasVisible);
      });
    }

    els.segMd.classList.toggle('hide', locked || !previewable);
    els.segMd.setAttribute('aria-label', html ? 'HTML view mode' : 'Markdown view mode');
    els.segMd.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === view);
    });

    const isCsv = !locked && t.type === 'csv';
    const csvTableMode = isCsv && S.csvView === 'table';
    if (els.segCsv) {
      els.segCsv.classList.toggle('hide', !isCsv);
      els.segCsv.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('active', b.dataset.csvView === (csvTableMode ? 'table' : 'source'));
      });
    }
    if (els.csvView) {
      els.csvView.classList.toggle('hide', !csvTableMode);
      if (csvTableMode && Glyph.CsvView) {
        Glyph.CsvView.render(t.content || '');
      }
    }
    const pdf = t.type === 'pdf';
    if (els.excelView) els.excelView.classList.toggle('hide', locked || !excel);
    if (els.drawView) els.drawView.classList.toggle('hide', locked || !draw);
    if (els.pdfView) els.pdfView.classList.toggle('hide', locked || !pdf);

    // Render Lock Overlay when active tab is locked
    if (els.lockOverlay && Glyph.Security) {
      Glyph.Security.renderLockOverlay(els.lockOverlay, locked ? t : null, unlockTab);
    }

    const splitTab = !locked && S.splitTabId ? S.tabs.find((x) => x.id === S.splitTabId && x.id !== t.id && !x.isLocked) : null;
    if (S.splitTabId && !splitTab) S.splitTabId = null;

    const hideEditor = locked || (previewable && view === 'preview');
    const showMdPreview = !locked && md && (view === 'preview' || (view === 'split' && !splitTab));
    const showHtmlPreview = !locked && html && (view === 'preview' || (view === 'split' && !splitTab));
    const showPreviewSplit = (showMdPreview || showHtmlPreview) && view === 'split';
    const showSideSplit = Boolean(splitTab) && !hideEditor && !showPreviewSplit;
    const htmlWasHidden = els.htmlPv ? els.htmlPv.classList.contains('hide') : false;

    els.editorPane.classList.toggle('hide', hideEditor);
    els.splitHandle.classList.toggle('hide', !(showPreviewSplit || showSideSplit));
    els.pv.classList.toggle('hide', !showMdPreview);
    els.pv.classList.toggle('pv-full-width', Boolean(showMdPreview && view === 'preview'));
    if (els.htmlPv) els.htmlPv.classList.toggle('hide', !showHtmlPreview);
    if (els.splitPane) {
      els.splitPane.classList.toggle('hide', !showSideSplit);
      if (showSideSplit) renderSplitPane(splitTab);
    }

    if (showPreviewSplit || showSideSplit) {
      const pct = Math.max(20, Math.min(80, Math.round((S.splitRatio || 0.5) * 100)));
      els.editorPane.style.flex = `0 0 ${pct}%`;
      els.pv.style.flex = '1 1 0';
      if (els.htmlPv) els.htmlPv.style.flex = '1 1 0';
      if (els.splitPane) els.splitPane.style.flex = '1 1 0';
    } else {
      els.editorPane.style.flex = '1 1 0';
      els.pv.style.flex = '1 1 0';
      if (els.htmlPv) els.htmlPv.style.flex = '1 1 0';
    }

    els.editorWrap.classList.toggle('rich-mode', !locked && rich);
    els.editorWrap.classList.toggle('tracker-mode', !locked && tracker);
    els.editorWrap.classList.toggle('excel-mode', !locked && excel);
    els.editorWrap.classList.toggle('draw-mode', !locked && draw);
    els.editorWrap.classList.toggle('pdf-mode', !locked && pdf);
    els.editorWrap.classList.toggle('code-mode', !locked && isCode && !csvTableMode);
    els.editorWrap.classList.toggle('csv-table-mode', csvTableMode);
    els.editorWrap.classList.toggle('plain-mode', !locked && t.type === 'plain');
    els.editorWrap.classList.toggle('word-wrap', S.wordWrap);
    els.gutter.classList.toggle('hide', locked || !isCode || csvTableMode || !S.lineNumbers);

    els.btnWrap.classList.toggle('active', S.wordWrap);
    els.btnWrap.classList.toggle('hide', locked || !isCode || csvTableMode);
    els.btnLineNum.classList.toggle('active', S.lineNumbers);
    els.btnLineNum.classList.toggle('hide', locked || !isCode || csvTableMode);

    // Editor default foreground tint: empty string inherits theme-adaptive var(--fg-editor)!
    const customFg = S.color || '';
    els.hl.style.color = customFg;
    els.rt.style.color = customFg;
    els.ed.style.color = Glyph.Syntax.hasHighlight(t.type) ? '' : customFg;

    applySpellCheck();
    applyReadOnlyState();

    syncRichToolbarButtons(!locked && rich ? Glyph.RichEditor.getFormatState() : {});
    const findState = Glyph.Find.getState();
    if (!locked && isCode && !csvTableMode) {
      Glyph.CodeEditor.paint(t.type, findState.matches, findState.activeIdx, true, findState.scope);
    }
    if (!locked && md && showMdPreview) {
      Glyph.Markdown.renderToElement(t.content, els.pv);
    } else if (!locked && html && showHtmlPreview) {
      renderHtmlPreview(t.content, t.id, htmlWasHidden);
    }
    requestAnimationFrame(syncResponsiveToolbar);
  }

  /* ---------- Zero-Lag Status Bar Updates ---------- */
  function updateCursorPosOnly() {
    const t = curTab();
    if (!t) return;
    if (t.isLocked || isSpecialSurface(t)) {
      els.sbPos.classList.add('hide');
      els.sbSel.classList.add('hide');
    } else if (t.type === 'text') {
      els.sbPos.classList.add('hide');
      const rtMulti = Glyph.RichEditor.getMultiSelections ? Glyph.RichEditor.getMultiSelections() : [];
      if (rtMulti.length > 0) {
        const chars = rtMulti.reduce((a, r) => a + r.toString().length, 0);
        els.sbSel.textContent = `${rtMulti.length} selection${rtMulti.length === 1 ? '' : 's'} (${chars} chars)`;
        els.sbSel.classList.remove('hide');
      } else {
        const selTxt = (global.getSelection() || '').toString();
        els.sbSel.textContent = selTxt ? `${selTxt.length} selected` : '';
        els.sbSel.classList.toggle('hide', !selTxt);
      }
    } else {
      els.sbPos.classList.remove('hide');
      const pos = Glyph.CodeEditor.getCursorLineCol();
      els.sbPos.textContent = `Ln ${pos.line}, Col ${pos.col}`;
      const codeMulti = Glyph.CodeEditor.getMultiSelections ? Glyph.CodeEditor.getMultiSelections() : [];
      if (codeMulti.length > 0) {
        const chars = codeMulti.reduce((a, r) => a + (r.end - r.start), 0);
        els.sbSel.textContent = `${codeMulti.length} selection${codeMulti.length === 1 ? '' : 's'} (${chars} chars)`;
        els.sbSel.classList.remove('hide');
      } else {
        const selLen = Math.abs(els.ed.selectionEnd - els.ed.selectionStart);
        els.sbSel.textContent = selLen ? `${selLen} selected` : '';
        els.sbSel.classList.toggle('hide', !selLen);
      }
    }
  }

  function updateStatsNow() {
    const t = curTab();
    if (!t) return;
    if (t.isLocked) {
      els.sbStats.textContent = 'Encrypted · Unlock required';
      els.sbEol.textContent = 'AES-256';
      els.sbDiskCheck.checked = S.autoDisk;
      return;
    }
    if (t.type === 'tracker') {
      const st = Glyph.Tracker.getStats(t.content);
      els.sbStats.textContent = `${st.sections} sections · ${st.totalRows} items · ${st.doneRows} done`;
      els.sbEol.textContent = 'JSON';
      els.sbDiskCheck.checked = S.autoDisk;
      return;
    }
    if (t.type === 'excel') {
      const st = Glyph.ExcelView.getStats(t.content, t.id);
      els.sbStats.textContent = `${st.sheets} sheet${st.sheets === 1 ? '' : 's'} · ${st.rows} rows · ${st.cols} cols`;
      els.sbEol.textContent = 'XLSX';
      els.sbDiskCheck.checked = S.autoDisk;
      return;
    }
    if (t.type === 'draw') {
      const st = Glyph.DrawStudio.getStats(t.content);
      els.sbStats.textContent = `${st.elements} item${st.elements === 1 ? '' : 's'}${st.charts ? ` · ${st.charts} chart${st.charts === 1 ? '' : 's'}` : ''}`;
      els.sbEol.textContent = 'SVG';
      els.sbDiskCheck.checked = S.autoDisk;
      return;
    }
    if (t.type === 'pdf') {
      const st = Glyph.PdfViewer ? Glyph.PdfViewer.getStats() : { pages: 0, page: 1 };
      els.sbStats.textContent = st.pages ? `PDF · Page ${st.page} of ${st.pages}` : 'PDF Document';
      els.sbEol.textContent = 'PDF';
      els.sbDiskCheck.checked = S.autoDisk;
      return;
    }
    // Use textContent in Rich Text (zero layout reflow!) and ed.value in code mode
    const text = t.type === 'text' ? (els.rt.textContent || '') : els.ed.value;
    const chars = text.length;
    const lines = t.type === 'text' ? text.split('\n').length : Glyph.CodeEditor.getLineCount();

    if (chars > 400000) {
      const kb = (chars / 1024).toFixed(chars > 1048576 ? 0 : 1);
      els.sbStats.textContent = `${chars.toLocaleString()} chars (${kb} KB) · ${lines.toLocaleString()} ln`;
    } else {
      let words = 0;
      let inWord = false;
      for (let i = 0; i < chars; i++) {
        const c = text.charCodeAt(i);
        const isSpace = c === 32 || c === 9 || c === 10 || c === 13 || c === 160;
        if (!isSpace && !inWord) {
          words++;
          inWord = true;
        } else if (isSpace) {
          inWord = false;
        }
      }
      const readMins = Math.max(1, Math.ceil(words / 220));
      els.sbStats.textContent = `${words} words · ${chars} chars · ${lines} ln${words >= 80 ? ` · ~${readMins} min` : ''}`;
    }
    els.sbEol.textContent = t.eol || 'LF';
    els.sbDiskCheck.checked = S.autoDisk;
  }

  function scheduleStatsUpdate() {
    clearTimeout(statsTimer);
    const len = !isRich() && !isTracker() && els.ed ? els.ed.value.length : 0;
    const delay = len > 300000 ? 350 : 130;
    statsTimer = setTimeout(updateStatsNow, delay);
  }

  function updateStatusBar() {
    updateCursorPosOnly();
    updateStatsNow();
  }

  function updateWindowTitle() {
    const t = curTab();
    const label = t ? `${t.saved ? '' : '● '}${t.name} — GlyphBook` : 'GlyphBook';
    document.title = label;
    if (global.api && global.api.setTitle) {
      global.api.setTitle(label);
    }
  }

  function renderAll() {
    const t = curTab();
    if (!t) return;
    Glyph.RichEditor.clearSavedSelection();
    renderTabs(true);
    renderBanner();

    if (t.isLocked) {
      if (els.rt) els.rt.innerHTML = '';
      if (els.ed) els.ed.value = '';
    } else if (t.type === 'text') {
      els.rt.innerHTML = t.content || '';
      Glyph.RichEditor.upgradeDom(els.rt);
      Glyph.RichEditor.normalizeDefaultColors(els.rt);
      Glyph.RichEditor.setActiveTab(t.id);
      els.rt.scrollTop = t.scrollTop || 0;
    } else if (t.type === 'tracker') {
      t.content = Glyph.Tracker.loadTab(t.id, t.content, t.name);
      els.trk.scrollTop = t.scrollTop || 0;
    } else if (t.type === 'excel') {
      t.content = Glyph.ExcelView.loadTab(t.id, t.content, t.name);
    } else if (t.type === 'draw') {
      t.content = Glyph.DrawStudio.loadTab(t.id, t.content, t.name);
    } else if (t.type === 'pdf') {
      if (Glyph.PdfViewer) {
        Glyph.PdfViewer.loadTab(t.id, { pdfBase64: t.pdfBase64 || null, filePath: t.path || '', title: t.name });
      }
    } else {
      Glyph.CodeEditor.setActiveTab(t.id, t.content || '', t.selStart || 0, t.selEnd || 0, t.scrollTop || 0);
    }

    // Pass skipGutter=true so applyViewLayout does a single unified paint/gutter pass (2x faster tab switches!)
    applyTypography(true);
    applyViewLayout();
    updateStatusBar();
    updateWindowTitle();
    renderSidebar();
    if (!t.isLocked && t.type === 'excel' && t.pendingScrollRow) {
      const target = t.pendingScrollRow;
      t.pendingScrollRow = null;
      requestAnimationFrame(() => {
        Glyph.ExcelView.scrollToRow(target.sheetIndex, target.rowIndex, target.pulse !== false);
      });
    }
    if (!t.isLocked && Glyph.Find.getState().isOpen) {
      Glyph.Find.recompute(false);
    }
  }

  function focusEditor() {
    const t = curTab();
    if (!t || t.isLocked) return;
    if (t.type === 'text') {
      els.rt.focus();
    } else if (t.type === 'tracker') {
      const inp = els.trk.querySelector('.trk-cell-input, #trk-title-input');
      if (inp) inp.focus();
    } else if (t.type === 'excel') {
      const wrap = els.excelView && els.excelView.querySelector('.xls-grid-wrap');
      if (wrap) wrap.focus({ preventScroll: true });
    } else if (t.type === 'draw') {
      // Canvas handles click focus
    } else if (!(isPreviewableTab(t) && currentMdView(t) === 'preview')) {
      els.ed.focus();
    }
  }

  /* ---------- File Security (Single Clean Modal + Auto-Lock Expiry · Default 5 min) ---------- */
  function touchSecuredTabActivity(tab = curTab()) {
    if (!tab || !isSecuredTab(tab) || tab.isLocked) return;
    tabLastActivity.set(tab.id, Date.now());
  }

  function getTabAutoLockMinutes(tab) {
    if (!tab) return 5;
    if (tab.security && tab.security.autoLockMinutes !== undefined && Number.isFinite(Number(tab.security.autoLockMinutes))) {
      return Math.max(0, Math.min(1440, Math.round(Number(tab.security.autoLockMinutes))));
    }
    if (tab.encMeta && tab.encMeta.autoLockMinutes !== undefined && Number.isFinite(Number(tab.encMeta.autoLockMinutes))) {
      return Math.max(0, Math.min(1440, Math.round(Number(tab.encMeta.autoLockMinutes))));
    }
    return 5;
  }

  async function checkAutoLockExpiredTabs(nowMs = Date.now()) {
    const lockedIds = [];
    for (const tab of S.tabs) {
      if (!isSecuredTab(tab) || tab.isLocked) continue;
      const mins = getTabAutoLockMinutes(tab);
      if (mins <= 0) continue; // "No expiry while open"
      const last = tabLastActivity.get(tab.id) || nowMs;
      if (nowMs - last >= mins * 60 * 1000) {
        tab.autoLockedReason = `Session expired after ${mins} minute${mins === 1 ? '' : 's'} of inactivity.`;
        await lockTabNow(tab, true);
        lockedIds.push(tab.id);
      }
    }
    return lockedIds;
  }

  function ensureAutoLockTicker() {
    if (autoLockInterval) return;
    autoLockInterval = setInterval(() => {
      checkAutoLockExpiredTabs(Date.now()).catch(() => {});
    }, 10000);
  }

  function updateSecurityButton() {
    const btn = els.btnSecurity;
    if (!btn) return;
    const t = curTab();
    const sec = isSecuredTab(t);
    btn.classList.toggle('active', sec);
    btn.classList.toggle('sec-active', sec);
    btn.innerHTML = sec ? Glyph.Icons.shieldCheck : Glyph.Icons.shield;
    btn.title = sec
      ? (t.isLocked
          ? 'Encrypted File (Locked)'
          : `Encrypted (${t.security.mode === 'pin' ? 'PIN' : 'Password'} · Auto-lock: ${Glyph.Security.formatExpiryLabel(getTabAutoLockMinutes(t))}) — click to manage`)
      : 'Encrypt & Protect File (Password / PIN)';
  }

  function scheduleEncryptedDraftRefresh(tab) {
    if (!tab || !isSecuredTab(tab) || tab.isLocked) return;
    touchSecuredTabActivity(tab);
    const secret = tabSecrets.get(tab.id);
    if (!secret || !global.api || !global.api.security) return;
    clearTimeout(encDraftTimer);
    encDraftTimer = setTimeout(async () => {
      if (!isSecuredTab(tab) || tab.isLocked) return;
      const curSecret = tabSecrets.get(tab.id);
      if (!curSecret) return;
      const res = await global.api.security.encrypt({
        content: serializeTabForDisk(tab, true),
        type: tab.type,
        eol: tab.eol || 'LF',
        secret: curSecret,
        mode: tab.security.mode,
        hint: tab.security.hint || '',
        autoLockMinutes: getTabAutoLockMinutes(tab)
      });
      if (res && res.ok) {
        tab.lastEncryptedBlob = res.armored;
        tab.rawEncrypted = res.armored;
        Glyph.Storage.scheduleDraft(tab, S);
      }
    }, 550);
  }

  async function lockTabNow(tab = curTab(), isAutoExpire = false) {
    if (!tab || !isSecuredTab(tab) || tab.isLocked) return;
    const secret = tabSecrets.get(tab.id);
    const mins = getTabAutoLockMinutes(tab);
    if (secret && global.api && global.api.security) {
      const res = await global.api.security.encrypt({
        content: serializeTabForDisk(tab, true),
        type: tab.type,
        eol: tab.eol || 'LF',
        secret,
        mode: tab.security.mode,
        hint: tab.security.hint || '',
        autoLockMinutes: mins
      });
      if (res && res.ok) {
        tab.lastEncryptedBlob = res.armored;
        tab.rawEncrypted = res.armored;
      }
    }
    tabSecrets.delete(tab.id);
    tabLastActivity.delete(tab.id);
    tab.isLocked = true;
    tab.content = '';
    if (!isAutoExpire) tab.autoLockedReason = '';
    tab.encMeta = { valid: true, mode: tab.security.mode, hint: tab.security.hint || '', autoLockMinutes: mins };
    Glyph.Storage.scheduleDraft(tab, S);
    if (tab.id === S.activeId) renderAll();
    else renderTabs();
    Glyph.UI.toast(
      isAutoExpire
        ? `Auto-locked "${tab.name}" after ${mins} min of inactivity`
        : `Locked "${tab.name}"`,
      'info'
    );
  }

  async function unlockTab(tab, secret) {
    if (!tab || !tab.rawEncrypted || !global.api || !global.api.security) {
      return { ok: false, error: 'Encrypted file payload unavailable.' };
    }
    const res = await global.api.security.decrypt({ armored: tab.rawEncrypted, secret });
    if (!res || !res.ok) {
      return { ok: false, error: (res && res.error) || 'Incorrect password or PIN.' };
    }
    const restoredType = Glyph.Syntax.LANGUAGES[res.type] ? res.type : 'plain';
    let restoredContent = res.content || '';
    if (restoredType === 'text' && /<!doctype\s+html|<html\b/i.test(restoredContent)) {
      const doc = new DOMParser().parseFromString(restoredContent, 'text/html');
      Glyph.Markdown.sanitizeDom(doc.body);
      restoredContent = doc.body.innerHTML;
    }
    const autoLockMinutes =
      res.autoLockMinutes !== undefined && Number.isFinite(Number(res.autoLockMinutes))
        ? Math.max(0, Math.round(Number(res.autoLockMinutes)))
        : getTabAutoLockMinutes(tab);
    tab.type = restoredType;
    tab.eol = res.eol || 'LF';
    tab.content = restoredContent;
    tab.isLocked = false;
    tab.autoLockedReason = '';
    tab.security = { enabled: true, mode: res.mode === 'pin' ? 'pin' : 'encrypt', hint: res.hint || '', autoLockMinutes };
    tab.lastEncryptedBlob = tab.rawEncrypted;
    tabSecrets.set(tab.id, secret);
    tabLastActivity.set(tab.id, Date.now());
    ensureAutoLockTicker();
    renderAll();
    focusEditor();
    Glyph.UI.toast(`Unlocked "${tab.name}"`, 'success');
    return { ok: true };
  }

  function openFileSecurity(targetTab = curTab()) {
    const tab = targetTab;
    if (!tab || !Glyph.Security) return;
    if (!global.api || !global.api.security) {
      Glyph.UI.toast('File encryption requires the Glyph desktop app', 'info');
      return;
    }
    if (tab.isLocked) {
      const inp = els.lockOverlay && els.lockOverlay.querySelector('#lock-secret-input');
      if (inp) inp.focus();
      Glyph.UI.toast('Unlock this file first to manage security settings', 'info');
      return;
    }

    const sec = isSecuredTab(tab);
    Glyph.Security.openSecurityModal({
      tab,
      isSecured: sec,
      currentMode: sec ? tab.security.mode : 'encrypt',
      currentHint: sec ? tab.security.hint : '',
      currentAutoLockMinutes: getTabAutoLockMinutes(tab),
      isLiveSynced: Boolean(tab.syncShareCode),
      async onEnable({ mode, secret, hint, autoLockMinutes = 5 }) {
        const cleanMins = Number.isFinite(Number(autoLockMinutes)) ? Math.max(0, Math.min(1440, Math.round(Number(autoLockMinutes)))) : 5;
        const raw = serializeTabForDisk(tab, true);
        const encRes = await global.api.security.encrypt({
          content: raw,
          type: tab.type,
          eol: tab.eol || 'LF',
          secret,
          mode,
          hint,
          autoLockMinutes: cleanMins
        });
        if (!encRes || !encRes.ok) return encRes || { ok: false, error: 'Encryption failed' };

        tab.security = { enabled: true, mode, hint, autoLockMinutes: cleanMins };
        tab.isLocked = false;
        tab.autoLockedReason = '';
        tab.lastEncryptedBlob = encRes.armored;
        tab.rawEncrypted = encRes.armored;
        tabSecrets.set(tab.id, secret);
        tabLastActivity.set(tab.id, Date.now());
        ensureAutoLockTicker();

        if (tab.path && !tab.fileMissing) {
          const saveRes = await global.api.save(tab.path, encRes.armored);
          if (saveRes && saveRes.ok) {
            tab.saved = true;
            tab.mtime = saveRes.mtime || Date.now();
          } else {
            tab.saved = false;
          }
        } else {
          tab.saved = false;
        }

        Glyph.Storage.scheduleDraft(tab, S);
        if (tab.syncShareCode && tab.syncRole !== 'viewer') {
          scheduleSyncPush(tab, 200);
        }
        renderTabs();
        updateSecurityButton();
        updateFileSyncButton();
        updateWindowTitle();
        Glyph.UI.toast(
          `Encrypted "${tab.name}" (${mode === 'pin' ? 'PIN' : 'Password'} · Auto-lock: ${Glyph.Security.formatExpiryLabel(cleanMins)})`,
          'success',
          4200
        );
        return { ok: true };
      },
      onLockNow: () => lockTabNow(tab, false),
      async onUpdateExpiry(nextMins) {
        const cleanMins = Number.isFinite(Number(nextMins)) ? Math.max(0, Math.min(1440, Math.round(Number(nextMins)))) : 5;
        tab.security.autoLockMinutes = cleanMins;
        tabLastActivity.set(tab.id, Date.now());
        ensureAutoLockTicker();
        const curSecret = tabSecrets.get(tab.id);
        if (curSecret && global.api && global.api.security) {
          const encRes = await global.api.security.encrypt({
            content: serializeTabForDisk(tab, true),
            type: tab.type,
            eol: tab.eol || 'LF',
            secret: curSecret,
            mode: tab.security.mode,
            hint: tab.security.hint || '',
            autoLockMinutes: cleanMins
          });
          if (encRes && encRes.ok) {
            tab.lastEncryptedBlob = encRes.armored;
            tab.rawEncrypted = encRes.armored;
            if (tab.path && !tab.fileMissing) {
              const sr = await global.api.save(tab.path, encRes.armored);
              if (sr && sr.ok) { tab.saved = true; tab.mtime = sr.mtime || Date.now(); }
            }
          }
        }
        Glyph.Storage.scheduleDraft(tab, S);
        updateSecurityButton();
        Glyph.UI.toast(`Auto-lock updated: ${Glyph.Security.formatExpiryLabel(cleanMins)}`, 'success');
        return { ok: true };
      },
      async onChangeSecret({ currentSecret, newSecret, mode, hint, autoLockMinutes }) {
        const cur = tabSecrets.get(tab.id);
        if (cur !== currentSecret) {
          return { ok: false, error: 'Current password / PIN is incorrect.' };
        }
        const cleanMins =
          autoLockMinutes !== undefined && Number.isFinite(Number(autoLockMinutes))
            ? Math.max(0, Math.min(1440, Math.round(Number(autoLockMinutes))))
            : getTabAutoLockMinutes(tab);
        const encRes = await global.api.security.encrypt({
          content: serializeTabForDisk(tab, true),
          type: tab.type,
          eol: tab.eol || 'LF',
          secret: newSecret,
          mode,
          hint,
          autoLockMinutes: cleanMins
        });
        if (!encRes || !encRes.ok) return encRes || { ok: false, error: 'Re-encryption failed' };
        tab.security = { enabled: true, mode, hint, autoLockMinutes: cleanMins };
        tab.lastEncryptedBlob = encRes.armored;
        tab.rawEncrypted = encRes.armored;
        tabSecrets.set(tab.id, newSecret);
        tabLastActivity.set(tab.id, Date.now());
        if (tab.path && !tab.fileMissing) {
          const sr = await global.api.save(tab.path, encRes.armored);
          if (sr && sr.ok) { tab.saved = true; tab.mtime = sr.mtime || Date.now(); }
        }
        Glyph.Storage.scheduleDraft(tab, S);
        if (tab.syncShareCode && tab.syncRole !== 'viewer') {
          scheduleSyncPush(tab, 200);
        }
        renderTabs();
        updateSecurityButton();
        Glyph.UI.toast('Updated encryption credentials', 'success');
        return { ok: true };
      },
      async onRemove({ currentSecret }) {
        const cur = tabSecrets.get(tab.id);
        if (cur !== currentSecret) {
          return { ok: false, error: 'Current password / PIN is incorrect.' };
        }
        tab.security = null;
        tab.isLocked = false;
        tab.autoLockedReason = '';
        tab.lastEncryptedBlob = '';
        tab.rawEncrypted = '';
        tabSecrets.delete(tab.id);
        tabLastActivity.delete(tab.id);
        if (tab.path && !tab.fileMissing) {
          await saveTab(tab, true);
        }
        Glyph.Storage.scheduleDraft(tab, S);
        if (tab.syncShareCode && tab.syncRole !== 'viewer') {
          scheduleSyncPush(tab, 200);
        }
        renderTabs();
        updateSecurityButton();
        updateFileSyncButton();
        Glyph.UI.toast(`Removed encryption from "${tab.name}"`, 'info');
        return { ok: true };
      }
    });
  }

  /* ---------- Live Real-Time Sync Pipeline (Shared Trackers, Plain Text, Markdown & Draw · AES-256-GCM) ---------- */
  const syncPushTimers = new Map(); // tabId -> timeoutId
  const fileSyncState = new Map(); // tabId -> { status, detail, baseContent }
  const trackerNotifCooldown = new Map(); // tabId -> lastNotifiedTs

  function summarizeTrackerChanges(prevObj, nextObj) {
    if (!prevObj || !nextObj) return 'Tracker updated';
    const doneCol = (nextObj.columns || []).find((c) => c.type === 'checkbox');
    const textCol = (nextObj.columns || []).find((c) => c.type === 'text') || (nextObj.columns || []).find((c) => c.type !== 'checkbox');
    const colNames = new Map((nextObj.columns || []).map((c) => [c.id, c.name || 'Field']));
    const mapRows = (obj) => {
      const m = new Map();
      for (const s of obj.sections || []) {
        for (const r of s.rows || []) m.set(r.id, { row: r, secName: s.name || '' });
      }
      return m;
    };
    const prevRows = mapRows(prevObj);
    const nextRows = mapRows(nextObj);
    const changes = [];

    for (const [id, info] of nextRows.entries()) {
      const label = String((textCol && info.row.cells && info.row.cells[textCol.id]) || '').trim().slice(0, 40) || 'an item';
      if (!prevRows.has(id)) {
        changes.push(`Added "${label}"`);
        continue;
      }
      const old = prevRows.get(id).row;
      if (doneCol && Boolean(old.cells?.[doneCol.id]) !== Boolean(info.row.cells?.[doneCol.id])) {
        changes.push(`${info.row.cells[doneCol.id] ? 'Completed' : 'Reopened'} "${label}"`);
      } else {
        for (const [cid, val] of Object.entries(info.row.cells || {})) {
          if (cid === (doneCol && doneCol.id)) continue;
          if (String(old.cells?.[cid] ?? '') !== String(val ?? '')) {
            changes.push(`Updated ${colNames.get(cid) || 'field'} on "${label}"`);
            break;
          }
        }
      }
    }
    let removed = 0;
    for (const id of prevRows.keys()) {
      if (!nextRows.has(id)) removed++;
    }
    if (removed > 0) changes.push(`Removed ${removed} item${removed === 1 ? '' : 's'}`);
    if (!changes.length && prevObj.title !== nextObj.title) {
      changes.push(`Renamed tracker to "${nextObj.title}"`);
    }
    if (!changes.length && (prevObj.sections || []).length !== (nextObj.sections || []).length) {
      changes.push((nextObj.sections || []).length > (prevObj.sections || []).length ? 'Added a new section' : 'Removed a section');
    }
    if (!changes.length) return 'Updated tracker';
    return changes.length === 1 ? changes[0] : `${changes[0]} (+${changes.length - 1} more)`;
  }

  function notifyPeerTrackerChange(tab, summary) {
    if (!tab || !summary) return;
    const now = Date.now();
    const last = trackerNotifCooldown.get(tab.id) || 0;
    if (now - last < 2200) return;
    trackerNotifCooldown.set(tab.id, now);
    const title = `Shared Tracker · ${tab.name || 'Tracker'}`;
    Glyph.UI.toast(`🔔 ${tab.name || 'Tracker'}: ${summary}`, 'info', 4600);
    if (global.api && typeof global.api.showNotification === 'function') {
      global.api.showNotification({ title, body: summary, tabId: tab.id }).catch(() => {});
    } else if (typeof global.Notification === 'function' && global.Notification.permission === 'granted') {
      try { new global.Notification(title, { body: summary }); } catch {}
    }
  }
  let syncServerConfig = {
    defaultDbUrl: 'https://glyph-ranjit-default-rtdb.firebaseio.com',
    rulesJson: '',
    maxSizeKb: 150
  };

  function isLiveFileTab(tab) {
    return Boolean(
      tab &&
      (tab.type === 'plain' ||
        tab.type === 'md' ||
        tab.type === 'draw' ||
        (isSecuredTab(tab) && tab.type !== 'tracker' && tab.type !== 'pdf' && tab.type !== 'excel'))
    );
  }

  function isLiveSyncableTab(tab) {
    return Boolean(tab && (tab.type === 'tracker' || isLiveFileTab(tab)));
  }

  function updateFileSyncButton() {
    const btn = els.btnFileSync;
    if (!btn) return;
    const t = curTab();
    const isFile = isLiveFileTab(t);
    btn.classList.toggle('hide', !isFile);
    if (!isFile) return;

    const isShared = Boolean(t.syncShareCode);
    btn.classList.toggle('sync-active', isShared);
    btn.classList.remove('status-live', 'status-standby', 'status-syncing', 'status-connecting', 'status-offline', 'status-offline-queued', 'status-error');

    if (isShared) {
      const info = fileSyncState.get(t.id) || { status: 'connecting', detail: '' };
      const st = info.status || 'connecting';
      btn.classList.add('status-' + st);
      const lbl =
        st === 'live'
          ? 'Live'
          : st === 'standby'
            ? 'Standby'
            : st === 'syncing'
              ? 'Syncing…'
              : st === 'offline-queued'
                ? 'Queued'
                : st === 'offline'
                  ? 'Offline'
                  : st === 'error'
                    ? 'Error'
                    : 'Sync…';
      btn.innerHTML = `<span class="trk-sync-dot"></span><span>${esc(lbl)}</span>`;
      btn.title = info.detail
        ? `Live Sync (${lbl}): ${info.detail} — click for QR / Share Code`
        : `Live Sync active (${lbl}) — click to view QR / Share Code or stop syncing`;
    } else {
      btn.innerHTML = Glyph.Icons.shareSync;
      btn.title = isSecuredTab(t)
        ? 'Live Sync Protected File (Ciphertext Only — Password Required to View)'
        : t.type === 'draw'
          ? 'Live Sync Drawing & Charts (Real-Time Sync)'
          : t.type === 'md'
            ? 'Live Sync Markdown File (Desktop & Mobile)'
            : 'Live Sync Plain Text Note (Desktop & Mobile)';
    }
  }

  function notifySyncActiveTab() {
    if (!global.api || !global.api.sync || !global.api.sync.setActiveTab) return;
    const active = curTab();
    const activeSharedId = active && isLiveSyncableTab(active) && active.syncShareCode ? active.id : null;
    global.api.sync.setActiveTab({ tabId: activeSharedId }).catch(() => {});
  }

  function clearSyncPushTimer(tabId) {
    const tmr = syncPushTimers.get(tabId);
    if (tmr) {
      clearTimeout(tmr);
      syncPushTimers.delete(tabId);
    }
  }

  async function buildEncryptedSyncArmored(tab) {
    if (!tab || !isSecuredTab(tab)) return '';
    if (tab.isLocked && tab.rawEncrypted) return tab.rawEncrypted;
    const secret = tabSecrets.get(tab.id);
    if (secret && global.api && global.api.security) {
      const raw = serializeTabForDisk(tab, true);
      const encRes = await global.api.security.encrypt({
        content: raw,
        type: tab.type,
        eol: tab.eol || 'LF',
        secret,
        mode: tab.security.mode || 'encrypt',
        hint: tab.security.hint || '',
        autoLockMinutes: getTabAutoLockMinutes(tab)
      });
      if (encRes && encRes.ok && encRes.armored) {
        tab.lastEncryptedBlob = encRes.armored;
        tab.rawEncrypted = encRes.armored;
        return encRes.armored;
      }
    }
    return tab.lastEncryptedBlob || tab.rawEncrypted || '';
  }

  function scheduleSyncPush(tab, delayMs = null) {
    if (!tab || !isLiveSyncableTab(tab) || !tab.syncShareCode) return;
    if (tab.syncRole === 'viewer' || (tab.syncRestricted && tab.readOnly)) return;
    if (!global.api || !global.api.sync || !global.api.sync.push) return;
    const wait = typeof delayMs === 'number' ? delayMs : isLiveFileTab(tab) ? 450 : 220;
    clearSyncPushTimer(tab.id);
    if (tab.type === 'tracker') {
      Glyph.Tracker.setSyncState(tab.id, { isShared: true, status: 'syncing', shareCode: tab.syncShareCode });
    } else {
      const prev = fileSyncState.get(tab.id) || {};
      fileSyncState.set(tab.id, { ...prev, status: 'syncing' });
      if (tab.id === S.activeId) updateFileSyncButton();
    }
    const pushCode = tab.syncOwnerShareCode || tab.syncShareCode;
    const doPush = async () => {
      syncPushTimers.delete(tab.id);
      if (!tab.syncShareCode || tab.syncRole === 'viewer') return;
      try {
        if (isSecuredTab(tab)) {
          const armored = await buildEncryptedSyncArmored(tab);
          if (!armored) return;
          const payload = {
            v: 1,
            kind: 'file',
            encrypted: true,
            fileType: tab.type,
            title: tab.name || 'Protected File.gsec',
            content: armored,
            updatedAt: Date.now()
          };
          await global.api.sync.push({ tabId: tab.id, shareCode: pushCode, payload });
          return;
        }
        if (tab.type === 'tracker') {
          const parsed = Glyph.Tracker.parseOrCreate(tab.content, tab.name);
          await global.api.sync.push({
            tabId: tab.id,
            shareCode: pushCode,
            trackerData: parsed
          });
        } else if (tab.type === 'draw') {
          const scene = Glyph.DrawStudio.parseOrCreate(tab.content, tab.name);
          scene.title = tab.name || scene.title;
          await global.api.sync.push({
            tabId: tab.id,
            shareCode: pushCode,
            payload: scene
          });
        } else if (isLiveFileTab(tab)) {
          const text = normalizeLf(tab.id === S.activeId ? Glyph.CodeEditor.getUnfoldedValue() : (tab.content || ''));
          const payload = {
            v: 1,
            kind: 'file',
            fileType: tab.type === 'md' ? 'md' : 'plain',
            title: tab.name || (tab.type === 'md' ? 'Shared Note.md' : 'Shared Note.txt'),
            content: text,
            updatedAt: Date.now()
          };
          const res = await global.api.sync.push({
            tabId: tab.id,
            shareCode: pushCode,
            payload
          });
          if (res && res.ok) {
            const st = fileSyncState.get(tab.id) || {};
            st.baseContent = text;
            fileSyncState.set(tab.id, st);
          } else if (res && res.error && /150 KB/i.test(res.error)) {
            Glyph.UI.toast(res.error, 'error', 3800);
          }
        }
      } catch {}
    };
    if (wait <= 0) {
      doPush();
    } else {
      const tmr = setTimeout(doPush, wait);
      syncPushTimers.set(tab.id, tmr);
    }
  }

  async function startSharingTab(tab, dbUrl, shareOpts = {}) {
    if (!tab || !isLiveSyncableTab(tab)) {
      return { ok: false, error: 'Open a Plain Text, Markdown, Draw, or TODO Tracker tab to live sync it.' };
    }
    if (!global.api || !global.api.sync || !global.api.sync.createRoom) {
      return { ok: false, error: 'Live Sync requires the Glyph desktop app.' };
    }
    const customUrl = String(dbUrl || '').trim();
    const restricted = Boolean(shareOpts && shareOpts.restricted);
    const applyRoomMeta = (res, kind, extraSt = {}) => {
      tab.syncShareCode = res.shareCode;
      tab.syncOwnerShareCode = res.ownerShareCode || '';
      tab.syncOwnerSecret = res.ownerSecret || '';
      tab.syncRestricted = Boolean(res.restricted);
      tab.syncRole = res.restricted ? 'owner' : 'editor';
      tab.syncKind = kind;
      S.firebaseDbUrl = customUrl && !res.isDefault ? (res.dbUrl || customUrl) : '';
      fileSyncState.set(tab.id, { status: 'live', detail: '', ...extraSt });
      notifySyncActiveTab();
      updateFileSyncButton();
      renderTabs();
      Glyph.Storage.scheduleMeta(S);
    };

    if (isSecuredTab(tab)) {
      const armored = await buildEncryptedSyncArmored(tab);
      if (!armored) return { ok: false, error: 'Unlock this protected file once before starting live sync.' };
      const fileData = {
        v: 1,
        kind: 'file',
        encrypted: true,
        fileType: tab.type,
        title: tab.name || 'Protected File.gsec',
        content: armored,
        updatedAt: Date.now()
      };
      const res = await global.api.sync.createRoom({ tabId: tab.id, dbUrl: customUrl, kind: 'file', fileData, restricted });
      if (res && res.ok) applyRoomMeta(res, 'file');
      return res;
    }

    let res;
    if (tab.type === 'draw') {
      const drawData = Glyph.DrawStudio.parseOrCreate(tab.content, tab.name);
      drawData.title = tab.name || drawData.title;
      res = await global.api.sync.createRoom({ tabId: tab.id, dbUrl: customUrl, kind: 'draw', drawData, restricted });
      if (res && res.ok) applyRoomMeta(res, 'draw');
      return res;
    }
    if (isLiveFileTab(tab)) {
      const text = normalizeLf(tab.id === S.activeId ? Glyph.CodeEditor.getUnfoldedValue() : (tab.content || ''));
      const fileData = {
        v: 1,
        kind: 'file',
        fileType: tab.type === 'md' ? 'md' : 'plain',
        title: tab.name || (tab.type === 'md' ? 'Shared Note.md' : 'Shared Note.txt'),
        content: text,
        updatedAt: Date.now()
      };
      res = await global.api.sync.createRoom({ tabId: tab.id, dbUrl: customUrl, kind: 'file', fileData, restricted });
      if (res && res.ok) applyRoomMeta(res, 'file', { baseContent: text });
      return res;
    }

    const parsed = Glyph.Tracker.parseOrCreate(tab.content, tab.name);
    res = await global.api.sync.createRoom({ tabId: tab.id, dbUrl: customUrl, kind: 'tracker', trackerData: parsed, restricted });
    if (res && res.ok) {
      applyRoomMeta(res, 'tracker');
      Glyph.Tracker.setSyncState(tab.id, { isShared: true, status: 'live', shareCode: res.shareCode });
    }
    return res;
  }

  async function stopSharingTab(tab, silent = false) {
    if (!tab) return;
    clearSyncPushTimer(tab.id);
    if (global.api && global.api.sync && global.api.sync.unsubscribe) {
      await global.api.sync.unsubscribe({ tabId: tab.id }).catch(() => {});
    }
    tab.syncShareCode = null;
    tab.syncOwnerShareCode = null;
    tab.syncOwnerSecret = null;
    tab.syncRestricted = false;
    tab.syncRole = null;
    fileSyncState.delete(tab.id);
    Glyph.Tracker.setSyncState(tab.id, { isShared: false });
    updateFileSyncButton();
    renderTabs();
    Glyph.Storage.scheduleMeta(S);
    if (!silent) Glyph.UI.toast('Stopped live sync — local copy kept', 'info');
  }

  async function joinSharedTrackerByCode(shareCode) {
    if (!global.api || !global.api.sync || !global.api.sync.joinRoom) {
      return { ok: false, error: 'Live Sync requires the Glyph desktop app.' };
    }
    const cleanCode = String(shareCode || '').trim();
    const existing = S.tabs.find((x) => x.syncShareCode === cleanCode || x.syncOwnerShareCode === cleanCode);
    if (existing) {
      switchTab(existing.id);
      return { ok: true, tab: existing, kind: isLiveFileTab(existing) ? 'file' : 'tracker', alreadyOpen: true };
    }

    const newTabId = genId();
    const res = await global.api.sync.joinRoom({ tabId: newTabId, shareCode: cleanCode });
    if (!res || !res.ok) return res || { ok: false, error: 'Could not join shared room.' };

    const isViewer = Boolean(res.readOnly);
    const syncExtra = {
      readOnly: isViewer,
      syncShareCode: res.shareCode,
      syncRestricted: Boolean(res.restricted),
      syncRole: isViewer ? 'viewer' : res.ownerSecret ? 'owner' : 'editor',
      syncOwnerSecret: res.ownerSecret || '',
      syncOwnerShareCode: res.ownerSecret ? res.shareCode : ''
    };

    const rawContentStr = String((res.data && res.data.content) || '');
    const isEncryptedRoom = Boolean((res.data && res.data.encrypted) || rawContentStr.trim().startsWith('-----BEGIN GLYPH ENCRYPTED FILE-----'));
    if (isEncryptedRoom) {
      let encMeta = { mode: 'encrypt', hint: '', autoLockMinutes: 5 };
      if (global.api && global.api.security && global.api.security.inspect) {
        const insp = await global.api.security.inspect(rawContentStr).catch(() => null);
        if (insp && insp.valid) encMeta = insp;
      }
      const rawTitle = String((res.data && res.data.title) || 'Protected Synced Note').trim();
      const targetType = (res.data && res.data.fileType && Glyph.Syntax.LANGUAGES[res.data.fileType]) ? res.data.fileType : 'plain';
      fileSyncState.set(newTabId, { status: 'live', detail: '' });
      const tab = createTab({
        id: newTabId,
        name: rawTitle,
        type: targetType,
        content: '',
        saved: false,
        syncKind: 'file',
        ...syncExtra,
        security: { enabled: true, mode: encMeta.mode === 'pin' ? 'pin' : 'encrypt', hint: encMeta.hint || '', autoLockMinutes: encMeta.autoLockMinutes ?? 5 },
        isLocked: true,
        rawEncrypted: rawContentStr,
        lastEncryptedBlob: rawContentStr,
        encMeta
      });
      notifySyncActiveTab();
      updateFileSyncButton();
      renderAll();
      Glyph.Storage.scheduleMeta(S);
      return { ok: true, tab, roomId: res.roomId, kind: 'file', encrypted: true };
    }

    const isDrawRoom = res.kind === 'draw' || (res.data && res.data.kind === 'glyph-draw');
    if (isDrawRoom) {
      const scene = Glyph.DrawStudio.parseOrCreate(res.data || {}, 'Shared Drawing.gdraw');
      const title = String(scene.title || 'Shared Drawing.gdraw').trim();
      fileSyncState.set(newTabId, { status: 'live', detail: '' });
      const tab = createTab({
        id: newTabId,
        name: title.endsWith('.gdraw') ? title : `${title}.gdraw`,
        type: 'draw',
        content: Glyph.DrawStudio.serialize(scene),
        saved: false,
        syncKind: 'draw',
        ...syncExtra
      });
      notifySyncActiveTab();
      updateFileSyncButton();
      renderTabs();
      Glyph.Storage.scheduleMeta(S);
      return { ok: true, tab, roomId: res.roomId, kind: 'draw' };
    }

    const isFileRoom = res.kind === 'file' || (res.data && res.data.kind === 'file');
    if (isFileRoom) {
      const content = normalizeLf(String((res.data && res.data.content) ?? ''));
      const rawTitle = String((res.data && res.data.title) || '').trim();
      const isMdFile =
        (res.data && res.data.fileType === 'md') ||
        /\.(md|markdown)$/i.test(rawTitle);
      const title = rawTitle || (isMdFile ? 'Shared Note.md' : 'Shared Note.txt');
      fileSyncState.set(newTabId, { status: 'live', detail: '', baseContent: content });
      const tab = createTab({
        id: newTabId,
        name: title,
        type: isMdFile ? 'md' : 'plain',
        content,
        saved: false,
        syncKind: 'file',
        ...syncExtra
      });
      notifySyncActiveTab();
      updateFileSyncButton();
      renderTabs();
      Glyph.Storage.scheduleMeta(S);
      return { ok: true, tab, roomId: res.roomId, kind: 'file', fileType: isMdFile ? 'md' : 'plain' };
    }

    const normalized = Glyph.Tracker.parseOrCreate(JSON.stringify(res.data || {}), 'Shared Tracker');
    const json = Glyph.Tracker.serialize(normalized);
    const tab = createTab({
      id: newTabId,
      name: normalized.title || 'Shared Tracker',
      type: 'tracker',
      content: json,
      saved: false,
      syncKind: 'tracker',
      ...syncExtra
    });
    Glyph.Tracker.setSyncState(tab.id, { isShared: true, status: 'live', shareCode: res.shareCode });
    notifySyncActiveTab();
    renderTabs();
    Glyph.Storage.scheduleMeta(S);
    return { ok: true, tab, roomId: res.roomId, kind: 'tracker' };
  }

  function openSharedTrackerModal(initialMode = 'share') {
    const t = curTab();
    const targetTab = t && isLiveSyncableTab(t) ? t : null;
    const mode = !targetTab ? 'join' : initialMode;
    const modeKind = targetTab && targetTab.type === 'draw' ? 'draw' : targetTab && isLiveFileTab(targetTab) ? 'file' : 'tracker';
    Glyph.Tracker.openShareModal({
      tab: targetTab,
      modeKind,
      firebaseDbUrl: S.firebaseDbUrl || '',
      defaultDbUrl: syncServerConfig.defaultDbUrl || '',
      rulesJson: syncServerConfig.rulesJson || '',
      initialMode: mode,
      onSaveDbUrl(url) {
        const clean = String(url || '').trim();
        S.firebaseDbUrl = clean && clean !== syncServerConfig.defaultDbUrl ? clean : '';
        Glyph.Storage.scheduleMeta(S);
      },
      onStartShare: (dbUrl, shareOpts) => startSharingTab(targetTab, dbUrl, shareOpts),
      onStopShare: () => stopSharingTab(targetTab),
      onJoinRoom: (code) => joinSharedTrackerByCode(code)
    });
  }

  function mapCaretAcrossMerge(oldText, newText, pos) {
    const p = Math.max(0, Math.min(pos || 0, oldText.length));
    if (oldText === newText) return p;
    // Common prefix: if edit happened AFTER cursor, caret stays at exact offset!
    let pref = 0;
    const minLen = Math.min(oldText.length, newText.length);
    while (pref < minLen && oldText.charCodeAt(pref) === newText.charCodeAt(pref)) pref++;
    if (p <= pref) return p;
    // Common suffix: preserve distance from end of document
    let suff = 0;
    while (
      suff < oldText.length - pref &&
      suff < newText.length - pref &&
      oldText.charCodeAt(oldText.length - 1 - suff) === newText.charCodeAt(newText.length - 1 - suff)
    ) {
      suff++;
    }
    const distFromEnd = oldText.length - p;
    if (distFromEnd <= suff) {
      return Math.max(0, newText.length - distFromEnd);
    }
    return Math.min(p, newText.length);
  }

  async function handleIncomingRemoteSync(payload) {
    if (!payload || !payload.tabId || !payload.data) return;
    const tab = S.tabs.find((x) => x.id === payload.tabId && isLiveSyncableTab(x));
    if (!tab || !tab.syncShareCode) return;

    const remoteRaw = String(payload.data.content || '');
    const isEncPayload = Boolean(payload.data.encrypted || remoteRaw.trim().startsWith('-----BEGIN GLYPH ENCRYPTED FILE-----'));
    if (isEncPayload) {
      tab.rawEncrypted = remoteRaw;
      tab.lastEncryptedBlob = remoteRaw;
      if (tab.isLocked) {
        Glyph.Storage.scheduleDraft(tab, S);
        return;
      }
      const sec = tabSecrets.get(tab.id);
      if (sec && global.api && global.api.security && global.api.security.decrypt) {
        const dec = await global.api.security.decrypt({ armored: remoteRaw, secret: sec }).catch(() => null);
        if (dec && dec.ok) {
          const nextPlain = normalizeLf(dec.content || '');
          if (nextPlain !== tab.content) {
            tab.content = nextPlain;
            if (tab.id === S.activeId) {
              if (tab.type === 'draw') Glyph.DrawStudio.applyRemoteUpdateToActive(tab.id, Glyph.DrawStudio.parseOrCreate(nextPlain, tab.name));
              else if (tab.type === 'tracker') Glyph.Tracker.applyRemoteUpdateToActive(tab.id, Glyph.Tracker.parseOrCreate(nextPlain, tab.name));
              else if (tab.type === 'text' && els.rt) {
                els.rt.innerHTML = sanitizeRichHtml(nextPlain);
              } else if (els.ed) {
                els.ed.value = nextPlain;
                const findState = Glyph.Find.getState();
                Glyph.CodeEditor.paint(tab.type, findState.matches, findState.activeIdx, true, findState.scope);
                if (tab.type === 'md' && currentMdView() !== 'source') scheduleMarkdownPreview(nextPlain);
              }
              updateStatsNow();
            }
          }
        }
      }
      Glyph.Storage.scheduleDraft(tab, S);
      return;
    }

    if (tab.type === 'draw') {
      const localScene = Glyph.DrawStudio.parseOrCreate(tab.content, tab.name);
      const mergedScene = Glyph.DrawStudio.mergeScenes(localScene, payload.data);
      const mergedJson = Glyph.DrawStudio.serialize(mergedScene);
      const remoteNormJson = Glyph.DrawStudio.serialize(Glyph.DrawStudio.parseOrCreate(payload.data, tab.name));
      if (mergedJson !== tab.content) {
        tab.content = mergedJson;
        if (tab.id === S.activeId) {
          Glyph.DrawStudio.applyRemoteUpdateToActive(tab.id, mergedScene);
          updateStatsNow();
        }
        Glyph.Storage.scheduleDraft(tab, S);
      }
      if (mergedJson !== remoteNormJson) {
        scheduleSyncPush(tab, 200);
      }
      return;
    }

    if (isLiveFileTab(tab)) {
      const remoteContent = normalizeLf(String(payload.data.content ?? ''));
      const remoteTitle = String(payload.data.title || '').trim();
      const st = fileSyncState.get(tab.id) || { status: 'live', detail: '', baseContent: null };
      const localContent = normalizeLf(
        tab.id === S.activeId ? Glyph.CodeEditor.getUnfoldedValue() : (tab.content || '')
      );
      const merged = Glyph.UI.mergeText3Way(st.baseContent, localContent, remoteContent);
      st.baseContent = merged;
      fileSyncState.set(tab.id, st);

      if (!tab.path && remoteTitle && remoteTitle !== tab.name) {
        tab.name = remoteTitle;
        renderTabs();
        updateWindowTitle();
      }

      if (merged !== localContent) {
        tab.content = merged;
        if (tab.id === S.activeId && els.ed) {
          const wasFocused = document.activeElement === els.ed;
          const prevStart = els.ed.selectionStart || 0;
          const prevEnd = els.ed.selectionEnd || 0;
          const prevScroll = els.ed.scrollTop;
          const hadFolds = Glyph.CodeEditor.hasActiveFolds && Glyph.CodeEditor.hasActiveFolds();
          if (hadFolds) Glyph.CodeEditor.unfoldAll();
          els.ed.value = merged;
          const nextStart = mapCaretAcrossMerge(localContent, merged, prevStart);
          const nextEnd = mapCaretAcrossMerge(localContent, merged, prevEnd);
          const findState = Glyph.Find.getState();
          Glyph.CodeEditor.paint(tab.type, findState.matches, findState.activeIdx, true, findState.scope);
          if (tab.type === 'md' && currentMdView() !== 'source') {
            scheduleMarkdownPreview(merged);
          }
          if (wasFocused) {
            try { els.ed.setSelectionRange(nextStart, nextEnd); } catch {}
          }
          els.ed.scrollTop = prevScroll;
          Glyph.CodeEditor.syncOverlayBox();
          updateCursorPosOnly();
          updateStatsNow();
        }
        Glyph.Storage.scheduleDraft(tab, S);
      }

      // If our 3-way merge preserved concurrent local lines not yet on remote, push the merged result back!
      if (merged !== remoteContent) {
        scheduleSyncPush(tab, 200);
      }
      return;
    }

    const localObj = Glyph.Tracker.parseOrCreate(tab.content, tab.name);
    const mergedObj = Glyph.Tracker.mergeRemoteData(localObj, payload.data);
    const mergedJson = Glyph.Tracker.serialize(mergedObj);
    const remoteNormJson = Glyph.Tracker.serialize(Glyph.Tracker.parseOrCreate(JSON.stringify(payload.data), tab.name));

    if (mergedJson !== tab.content) {
      const changeSummary = (!payload.isInitial && !payload.isOwnSender) ? summarizeTrackerChanges(localObj, mergedObj) : '';
      tab.content = mergedJson;
      if (mergedObj.title && mergedObj.title !== tab.name) {
        tab.name = mergedObj.title;
        renderTabs();
      }
      if (tab.id === S.activeId) {
        Glyph.Tracker.applyRemoteUpdateToActive(tab.id, mergedObj);
        updateStatsNow();
      }
      Glyph.Storage.scheduleDraft(tab, S);
      if (changeSummary) {
        notifyPeerTrackerChange(tab, changeSummary);
      }
    }

    // If our smart row/cell-level merge preserved local concurrent edits that weren't in remote, push merged result!
    if (mergedJson !== remoteNormJson) {
      scheduleSyncPush(tab, 180);
    }
  }

  function handleExcelEdited(nextJson) {
    const t = curTab();
    if (!t || t.type !== 'excel' || t.isLocked) return;
    t.content = nextJson;
    if (t.saved) {
      t.saved = false;
      renderTabs();
      updateWindowTitle();
    }
    scheduleStatsUpdate();
    if (isSecuredTab(t)) scheduleEncryptedDraftRefresh(t);
    else Glyph.Storage.scheduleDraft(t, S);
    if (t.path && S.autoDisk && !t.fileMissing && !t.externallyModified) {
      clearTimeout(diskSaveTimer);
      diskSaveTimer = setTimeout(() => saveTab(t, true), 1200);
    }
  }

  function handleDrawEdited(nextJson) {
    const t = curTab();
    if (!t || t.type !== 'draw' || t.isLocked) return;
    t.content = nextJson;
    if (t.saved) {
      t.saved = false;
      renderTabs();
      updateWindowTitle();
    }
    scheduleStatsUpdate();
    if (isSecuredTab(t)) scheduleEncryptedDraftRefresh(t);
    else Glyph.Storage.scheduleDraft(t, S);
    if (t.syncShareCode) {
      scheduleSyncPush(t, 280);
    }
    if (t.path && S.autoDisk && !t.fileMissing && !t.externallyModified) {
      clearTimeout(diskSaveTimer);
      diskSaveTimer = setTimeout(() => saveTab(t, true), 1200);
    }
  }

  function handleTrackerEdited(nextJson) {
    const t = curTab();
    if (!t || t.type !== 'tracker') return;
    t.content = nextJson;
    if (t.saved) {
      t.saved = false;
      renderTabs();
      updateWindowTitle();
    }
    scheduleStatsUpdate();
    Glyph.Storage.scheduleDraft(t, S);
    if (t.syncShareCode) {
      scheduleSyncPush(t, 220);
    }
    if (S.sidebarOpen && S.sidebarTab === 'outline') {
      clearTimeout(outlineTimer);
      outlineTimer = setTimeout(renderSidebar, 280);
    }
    if (t.path && S.autoDisk && !t.fileMissing && !t.externallyModified) {
      clearTimeout(diskSaveTimer);
      diskSaveTimer = setTimeout(() => saveTab(t, true), 1100);
    }
  }

  /* ---------- High-Performance Edit Pipeline ---------- */
  function scheduleMarkdownPreview(content) {
    if (mdRenderRaf) { cancelAnimationFrame(mdRenderRaf); mdRenderRaf = 0; }
    if (mdRenderTimer) { clearTimeout(mdRenderTimer); mdRenderTimer = 0; }
    const len = content.length;
    if (len < 6000) {
      mdRenderRaf = requestAnimationFrame(() => {
        mdRenderRaf = 0;
        Glyph.Markdown.renderToElement(curTab().content, els.pv);
      });
    } else {
      const delay = len > 30000 ? 150 : 65;
      mdRenderTimer = setTimeout(() => {
        mdRenderTimer = 0;
        if (isMd() && currentMdView() !== 'source') {
          Glyph.Markdown.renderToElement(curTab().content, els.pv);
        }
      }, delay);
    }
  }

  const HTML_PREVIEW_SHIM =
    '<script>(function(){' +
    'var mk=function(){var m=Object.create(null);return{' +
    'getItem:function(k){return Object.prototype.hasOwnProperty.call(m,String(k))?m[String(k)]:null},' +
    'setItem:function(k,v){m[String(k)]=String(v)},' +
    'removeItem:function(k){delete m[String(k)]},' +
    'clear:function(){m=Object.create(null)},' +
    'key:function(i){return Object.keys(m)[i]||null},' +
    'get length(){return Object.keys(m).length}}};' +
    'try{void window.localStorage}catch(_){try{Object.defineProperty(window,"localStorage",{value:mk(),configurable:true})}catch(__){}}' +
    'try{void window.sessionStorage}catch(_){try{Object.defineProperty(window,"sessionStorage",{value:mk(),configurable:true})}catch(__){}}' +
    'try{void document.cookie}catch(_){var ck="";try{Object.defineProperty(document,"cookie",{get:function(){return ck},set:function(v){ck=String(v||"")},configurable:true})}catch(__){}}' +
    'document.addEventListener("click",function(e){' +
    'var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(!a)return;' +
    'var h=(a.getAttribute("href")||"").trim();' +
    'if(/^https?:\\/\\//i.test(h)||/^mailto:/i.test(h)){e.preventDefault();window.open(h,"_blank","noopener");}' +
    '},true);' +
    'var report=function(msg){try{window.parent.postMessage({__glyphHtmlPreviewErr:String(msg||"Script error")},"*")}catch(_){}};' +
    'window.addEventListener("error",function(e){report(e&&(e.message||(e.error&&e.error.message))||"Script error")});' +
    'window.addEventListener("unhandledrejection",function(e){var r=e&&e.reason;report((r&&r.message)||String(r||"Unhandled error"))});' +
    '})();</script>';

  function decodeHtmlEntities(str) {
    if (!str || !/&[#a-z0-9]+;/i.test(str)) return str;
    const ta = document.createElement('textarea');
    ta.innerHTML = str;
    return ta.value;
  }

  function makeExternalStylesNonBlocking(htmlStr) {
    // Prevent slow/offline/firewalled CDN <link rel="stylesheet" href="https://..."> from
    // blocking first paint (blank white screen) and blocking inline <script> execution!
    return String(htmlStr || '').replace(/<link\b([^>]*?)>/gi, (match, attrs) => {
      if (!/\brel\s*=\s*["']?stylesheet\b/i.test(attrs)) return match;
      if (!/\bhref\s*=\s*(?:"(?:https?:)?\/\/[^"]+"|'(?:https?:)?\/\/[^']+'|(?:https?:)?\/\/[^\s>]+)/i.test(attrs)) {
        return match;
      }
      if (/\b(?:media|onload)\s*=/i.test(attrs)) return match;
      const selfClose = /\/\s*>$/.test(match);
      const cleanAttrs = attrs.replace(/\/\s*$/, '').trimEnd();
      return `<link${cleanAttrs} media="print" onload="this.media='all'"${selfClose ? ' />' : '>'}`;
    });
  }

  function injectHtmlPreviewShim(htmlStr) {
    const raw = makeExternalStylesNonBlocking(htmlStr);
    if (/<head(?:\s[^>]*)?>/i.test(raw)) {
      return raw.replace(/<head(?:\s[^>]*)?>/i, (m) => m + HTML_PREVIEW_SHIM);
    }
    if (/<html(?:\s[^>]*)?>/i.test(raw)) {
      return raw.replace(/<html(?:\s[^>]*)?>/i, (m) => m + '<head>' + HTML_PREVIEW_SHIM + '</head>');
    }
    if (/^\s*<!doctype\b[^>]*>/i.test(raw)) {
      return raw.replace(/^\s*<!doctype\b[^>]*>/i, (m) => m + HTML_PREVIEW_SHIM);
    }
    return HTML_PREVIEW_SHIM + raw;
  }

  function clearHtmlPreviewError() {
    if (!els.htmlPvErr) return;
    els.htmlPvErr.textContent = '';
    els.htmlPvErr.title = '';
    els.htmlPvErr.classList.add('hide');
  }

  function mountHtmlPreviewDoc(htmlStr) {
    if (!els.htmlPvFrame || !els.htmlPvFrame.parentNode) return;
    const prevUrl = lastHtmlBlobUrl;
    const blob = new Blob([String(htmlStr || '')], { type: 'text/html;charset=utf-8' });
    const nextUrl = URL.createObjectURL(blob);
    lastHtmlBlobUrl = nextUrl;

    const nextFrame = document.createElement('iframe');
    nextFrame.id = 'html-pv-frame';
    nextFrame.className = 'html-pv-frame';
    nextFrame.setAttribute(
      'sandbox',
      'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox'
    );
    nextFrame.setAttribute('referrerpolicy', 'no-referrer');
    nextFrame.title = 'HTML Preview';
    nextFrame.src = nextUrl;

    els.htmlPvFrame.replaceWith(nextFrame);
    els.htmlPvFrame = nextFrame;

    if (prevUrl) {
      setTimeout(() => {
        try { URL.revokeObjectURL(prevUrl); } catch {}
      }, 2000);
    }
  }

  function renderHtmlPreview(content, tabId = S.activeId, force = false) {
    if (!els.htmlPvFrame) return;
    const raw = String(content || '');
    const trimmed = raw.trim();
    const tab = S.tabs.find((x) => x.id === tabId) || curTab();
    const filePath = tab && tab.path ? tab.path : '';
    const themeTag = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    const renderKey = `${tabId || ''}::${filePath}::${trimmed ? 'doc' : themeTag}::${raw}`;
    if (!force && renderKey === lastHtmlRenderKey) return;
    lastHtmlRenderKey = renderKey;
    const seq = ++htmlRenderSeq;
    clearHtmlPreviewError();

    if (!trimmed) {
      if (els.htmlPvTitle) els.htmlPvTitle.textContent = 'HTML Preview';
      const isDark = themeTag !== 'light';
      mountHtmlPreviewDoc(
        `<!DOCTYPE html><html><head><meta charset="utf-8"><style>` +
        `html,body{height:100%;margin:0;display:flex;align-items:center;justify-content:center;` +
        `font-family:system-ui,-apple-system,sans-serif;background:${isDark ? '#14171f' : '#ffffff'};` +
        `color:${isDark ? '#8b95a7' : '#64748b'};font-size:14px;}` +
        `</style></head><body>Write HTML in Source or Split mode to see a live preview here.</body></html>`
      );
      return;
    }

    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (els.htmlPvTitle) {
      const cleanTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '';
      els.htmlPvTitle.textContent = cleanTitle ? `HTML Preview — ${cleanTitle}` : 'HTML Preview';
    }

    const applyDoc = (finalHtml) => {
      if (seq !== htmlRenderSeq || !els.htmlPvFrame) return;
      mountHtmlPreviewDoc(injectHtmlPreviewShim(finalHtml));
    };

    const mayHaveLocalRefs =
      Boolean(filePath) &&
      /<(?:link|script|img)\b[^>]*\b(?:href|src)\s*=\s*["']?(?!(?:https?:|data:|blob:|\/\/|#))/i.test(raw);
    if (mayHaveLocalRefs && global.api && global.api.htmlPreview && typeof global.api.htmlPreview.inlineLocalAssets === 'function') {
      global.api.htmlPreview
        .inlineLocalAssets({ html: raw, filePath })
        .then((res) => applyDoc(res && typeof res.html === 'string' ? res.html : raw))
        .catch(() => applyDoc(raw));
    } else {
      applyDoc(raw);
    }
  }

  function scheduleHtmlPreview(content) {
    if (htmlRenderTimer) { clearTimeout(htmlRenderTimer); htmlRenderTimer = 0; }
    const len = String(content || '').length;
    const delay = len > 40000 ? 260 : 140;
    htmlRenderTimer = setTimeout(() => {
      htmlRenderTimer = 0;
      const t = curTab();
      if (t && t.type === 'html' && currentMdView(t) !== 'source') {
        renderHtmlPreview(t.content, t.id, false);
      }
    }, delay);
  }

  function handleContentEdited() {
    const t = curTab();
    if (!t) return;
    if (t.readOnly) return;
    clearSelectedWordHighlights();
    t.content = t.type === 'text' ? els.rt.innerHTML : Glyph.CodeEditor.getUnfoldedValue();
    if (t.saved) {
      t.saved = false;
      renderTabs();
      updateWindowTitle();
    }

    if (t.type === 'text') {
      Glyph.RichEditor.commitHistorySnapshot(false, 'typing');
    }
    const findState = Glyph.Find.getState();
    if (t.type === 'md' && currentMdView(t) !== 'source') {
      scheduleMarkdownPreview(t.content);
    } else if (t.type === 'html' && currentMdView(t) !== 'source') {
      scheduleHtmlPreview(t.content);
    }
    if (t.type !== 'text' && t.type !== 'tracker') {
      Glyph.CodeEditor.paint(t.type, findState.matches, findState.activeIdx, false, findState.scope);
      if (t.type === 'sql') scheduleSqlInsertPairUpdate(60);
    }
    if (findState.isOpen) {
      clearTimeout(findRecomputeTimer);
      findRecomputeTimer = setTimeout(() => Glyph.Find.recompute(false), 110);
    }

    updateCursorPosOnly();
    scheduleStatsUpdate();
    if (isSecuredTab(t)) {
      scheduleEncryptedDraftRefresh(t);
    } else {
      Glyph.Storage.scheduleDraft(t, S);
    }
    if (isLiveFileTab(t) && t.syncShareCode) {
      scheduleSyncPush(t, 450);
    }

    if (S.sidebarOpen && S.sidebarTab === 'outline') {
      clearTimeout(outlineTimer);
      outlineTimer = setTimeout(renderSidebar, 320);
    }

    if (t.path && S.autoDisk && !t.fileMissing && !t.externallyModified) {
      clearTimeout(diskSaveTimer);
      diskSaveTimer = setTimeout(() => saveTab(t, true), 1100);
    }
  }

  /* ---------- File I/O ---------- */
  function serializeTabForDisk(tab, forceHtml = false) {
    if (tab.type === 'excel') {
      if (!forceHtml && /\.csv$/i.test(tab.path || '')) {
        return Glyph.ExcelView.toCsv(Glyph.ExcelView.parseOrCreate(tab.content, tab.name));
      }
      return tab.content || Glyph.ExcelView.serialize(Glyph.ExcelView.createDefaultWorkbook(tab.name));
    }
    if (tab.type === 'draw') {
      return tab.content || Glyph.DrawStudio.serialize(Glyph.DrawStudio.createDefaultScene(tab.name));
    }
    if (tab.type === 'tracker') {
      if (!forceHtml && /\.(md|markdown)$/i.test(tab.path || '')) {
        return Glyph.Tracker.toMarkdown(tab.content || '');
      }
      if (!forceHtml && /\.csv$/i.test(tab.path || '')) {
        return Glyph.Tracker.toCsv(tab.content || '');
      }
      if (!forceHtml && /\.html?$/i.test(tab.path || '')) {
        return Glyph.Markdown.buildStandaloneHtml(tab.name, Glyph.Tracker.toExportHtml(tab.content || ''), S.theme);
      }
      return tab.content || Glyph.Tracker.serialize(Glyph.Tracker.createDefaultData(tab.name));
    }
    if (tab.type === 'text') {
      if (!forceHtml && /\.txt$/i.test(tab.path || '')) {
        const tmp = document.createElement('div');
        tmp.innerHTML = tab.content || '';
        return tmp.innerText || tmp.textContent || '';
      }
      if (!forceHtml && /\.(md|markdown)$/i.test(tab.path || '')) {
        return Glyph.Markdown.htmlToMarkdown(tab.content || '');
      }
      return (
        '<!DOCTYPE html>\n<html><head><meta charset="utf-8"><meta name="glyph-rich-text" content="1"><title>' +
        esc(tab.name) +
        '</title></head><body>' +
        (tab.content || '') +
        '</body></html>'
      );
    }
    const raw = normalizeLf(tab.id === S.activeId && tab.type !== 'text' && tab.type !== 'tracker' ? Glyph.CodeEditor.getUnfoldedValue() : (tab.content || ''));
    return tab.eol === 'CRLF' ? raw.replace(/\n/g, '\r\n') : raw;
  }

  async function saveTab(tab = curTab(), silent = false) {
    if (!tab) return false;
    if (tab.isLocked) {
      if (!silent) Glyph.UI.toast('Unlock this encrypted file before saving', 'warning');
      return false;
    }
    if (tab.syncShareCode && isLiveSyncableTab(tab)) {
      scheduleSyncPush(tab, 0);
    }
    if (!tab.path || tab.fileMissing) {
      return saveTabAs(tab);
    }
    if (!global.api || !global.api.save) {
      downloadInBrowser(tab.name, serializeTabForDisk(tab));
      tab.saved = true;
      renderTabs();
      updateWindowTitle();
      return true;
    }
    let content = serializeTabForDisk(tab);
    if (isSecuredTab(tab)) {
      const secret = tabSecrets.get(tab.id);
      if (!secret) {
        if (!silent) Glyph.UI.toast('Unlock this file first to save encrypted changes', 'warning');
        return false;
      }
      const encRes = await global.api.security.encrypt({
        content: serializeTabForDisk(tab, true),
        type: tab.type,
        eol: tab.eol || 'LF',
        secret,
        mode: tab.security.mode,
        hint: tab.security.hint || '',
        autoLockMinutes: getTabAutoLockMinutes(tab)
      });
      if (!encRes || !encRes.ok) {
        Glyph.UI.toast(`Encryption failed: ${(encRes && encRes.error) || 'Error'}`, 'error');
        return false;
      }
      content = encRes.armored;
      tab.lastEncryptedBlob = content;
      tab.rawEncrypted = content;
    }
    const res = await global.api.save(tab.path, content);
    if (!res || !res.ok) {
      Glyph.UI.toast(`Save failed: ${(res && res.error) || 'Unknown error'}`, 'error');
      return false;
    }
    tab.saved = true;
    tab.mtime = res.mtime || Date.now();
    tab.externallyModified = false;
    tab.fileMissing = false;
    addRecentFile(tab.path, tab.name);
    renderTabs();
    renderBanner();
    updateWindowTitle();
    Glyph.Storage.scheduleMeta(S);
    if (!silent) {
      const msg = isSecuredTab(tab)
        ? `Saved encrypted "${tab.name}"`
        : tab.type === 'text' && /\.txt$/i.test(tab.path)
          ? 'Saved as plain text (.html keeps bold & colors)'
          : `Saved "${tab.name}"`;
      Glyph.UI.toast(msg, 'success');
    }
    return true;
  }

  async function saveTabAs(tab = curTab()) {
    if (!tab) return false;
    if (tab.isLocked) {
      Glyph.UI.toast('Unlock this encrypted file before saving', 'warning');
      return false;
    }
    const lang = Glyph.Syntax.LANGUAGES[tab.type] || Glyph.Syntax.LANGUAGES.plain;
    const secured = isSecuredTab(tab);
    const defaultName = tab.path
      ? tab.name
      : tab.name.replace(/\.\w+$/, '') + '.' + (secured ? 'gsec' : lang.ext);

    if (!global.api || !global.api.saveAs) {
      downloadInBrowser(defaultName, serializeTabForDisk(tab, true));
      tab.saved = true;
      renderTabs();
      updateWindowTitle();
      return true;
    }

    let contentToWrite = serializeTabForDisk(tab, true);
    if (secured) {
      const secret = tabSecrets.get(tab.id);
      if (!secret) {
        Glyph.UI.toast('Unlock this file first to save encrypted changes', 'warning');
        return false;
      }
      const encRes = await global.api.security.encrypt({
        content: contentToWrite,
        type: tab.type,
        eol: tab.eol || 'LF',
        secret,
        mode: tab.security.mode,
        hint: tab.security.hint || '',
        autoLockMinutes: getTabAutoLockMinutes(tab)
      });
      if (!encRes || !encRes.ok) {
        Glyph.UI.toast(`Encryption failed: ${(encRes && encRes.error) || 'Error'}`, 'error');
        return false;
      }
      contentToWrite = encRes.armored;
      tab.lastEncryptedBlob = contentToWrite;
      tab.rawEncrypted = contentToWrite;
    }

    const tmpPlain = tab.type === 'text' ? els.rt.innerText || '' : undefined;
    const tmpMd =
      tab.type === 'text'
        ? Glyph.Markdown.htmlToMarkdown(tab.content || '')
        : tab.type === 'tracker'
          ? Glyph.Tracker.toMarkdown(tab.content || '')
          : undefined;
    const tmpCsv =
      tab.type === 'tracker'
        ? Glyph.Tracker.toCsv(tab.content || '')
        : tab.type === 'excel'
          ? Glyph.ExcelView.toCsv(Glyph.ExcelView.parseOrCreate(tab.content, tab.name))
          : undefined;
    const tmpHtml =
      tab.type === 'tracker'
        ? Glyph.Markdown.buildStandaloneHtml(tab.name, Glyph.Tracker.toExportHtml(tab.content || ''), S.theme)
        : undefined;

    const res = await global.api.saveAs({
      defaultName,
      content: contentToWrite,
      plainContent: tmpPlain,
      markdownContent: tmpMd,
      csvContent: tmpCsv,
      htmlContent: tmpHtml,
      type: tab.type,
      isEncrypted: secured
    });
    if (!res) return false;

    tab.path = res.path;
    tab.name = res.name;
    if (tab.type === 'plain' && /\.html?$/i.test(tab.name || '')) {
      tab.type = 'html';
    }
    tab.mtime = res.mtime || Date.now();
    tab.saved = true;
    tab.fileMissing = false;
    tab.externallyModified = false;
    addRecentFile(tab.path, tab.name);
    renderAll();
    Glyph.Storage.scheduleDraft(tab, S);
    Glyph.UI.toast(`Saved as "${tab.name}"`, 'success');
    return true;
  }

  function downloadInBrowser(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function ingestOpenedFiles(files) {
    if (!Array.isArray(files) || !files.length) return;
    let openedAny = false;
    for (const f of files) {
      if (f.error) {
        Glyph.UI.toast(`Could not open ${f.name}: ${f.error}`, 'error');
        continue;
      }
      if (f.path) {
        const existing = S.tabs.find((t) => t.path === f.path || (t.sourceDatPath && t.sourceDatPath === f.path));
        if (existing) {
          const extEx = (f.name || '').split('.').pop().toLowerCase();
          const rawEx = normalizeLf(f.content || '');
          const isWebHtmlEx =
            (extEx === 'html' || extEx === 'htm') &&
            existing.type === 'text' &&
            existing.saved &&
            !/<meta\s+name=["']glyph-rich-text["']/i.test(rawEx) &&
            !/class=["'][^"']*\b(?:rt-todo|rt-poll|beta-wrap)\b/i.test(rawEx) &&
            /<(?:style|script|link|canvas|nav|header|main|footer|section)\b/i.test(rawEx);
          if (isWebHtmlEx) {
            existing.type = 'html';
            existing.content = rawEx;
            existing.view = null;
            Glyph.Storage.scheduleDraft(existing, S);
          }
          S.activeId = existing.id;
          openedAny = true;
          continue;
        }
      }

      if (f.isEncrypted) {
        const active = curTab();
        const isBlankUntitled = active && !active.path && active.saved && !(active.content || '').trim();
        if (isBlankUntitled) {
          const idx = S.tabs.indexOf(active);
          if (idx >= 0) {
            Glyph.Storage.deleteDraft(active.id);
            S.tabs.splice(idx, 1);
          }
        }
        const meta = f.encMeta || { valid: true, mode: 'encrypt', hint: '' };
        const tab = {
          id: genId(),
          name: f.name,
          path: f.path || null,
          type: 'plain',
          content: '',
          saved: true,
          pinned: false,
          readOnly: false,
          eol: 'LF',
          mtime: f.mtime || null,
          view: null,
          scrollTop: 0,
          selStart: 0,
          selEnd: 0,
          isLocked: true,
          rawEncrypted: f.rawEncrypted || '',
          lastEncryptedBlob: f.rawEncrypted || '',
          encMeta: meta,
          security: {
            enabled: true,
            mode: meta.mode === 'pin' ? 'pin' : 'encrypt',
            hint: meta.hint || '',
            autoLockMinutes: meta.autoLockMinutes !== undefined ? meta.autoLockMinutes : 5
          }
        };
        S.tabs.push(tab);
        S.activeId = tab.id;
        addRecentFile(tab.path, tab.name);
        Glyph.Storage.scheduleDraft(tab, S);
        openedAny = true;
        continue;
      }

      const ext = (f.name || '').split('.').pop().toLowerCase();
      const isTnef = Boolean(f.isTnef);
      const rawContent = normalizeLf(f.content || '');
      let type = isTnef ? 'text' : (f.forcedType || Glyph.Syntax.detectTypeFromName(f.name));
      if (!isTnef && !f.forcedType && (ext === 'html' || ext === 'htm')) {
        const isGlyphRichDoc =
          /<meta\s+name=["']glyph-rich-text["']/i.test(rawContent) ||
          /class=["'][^"']*\b(?:rt-todo|rt-poll|beta-wrap)\b/i.test(rawContent);
        type = isGlyphRichDoc ? 'text' : 'html';
      }
      const eol = detectEol(f.content);
      let content = rawContent;

      if (type === 'text' && !isTnef) {
        if (ext === 'html' || ext === 'htm') {
          const doc = new DOMParser().parseFromString(content, 'text/html');
          Glyph.Markdown.sanitizeDom(doc.body);
          content = doc.body.innerHTML;
        } else {
          content = Glyph.RichEditor.plainTextToHtml(content);
        }
      }

      const active = curTab();
      const isBlankUntitled = active && !active.path && active.saved && !(active.content || '').trim();
      if (isBlankUntitled) {
        const idx = S.tabs.indexOf(active);
        if (idx >= 0) {
          Glyph.Storage.deleteDraft(active.id);
          S.tabs.splice(idx, 1);
        }
      }

      // For BETA configured Excel files: by default hide all previous dates and show ONLY latest date!
      let pendingScrollRow = null;
      if (type === 'excel' && content && S.betaTemplate) {
        try {
          const betaCfg = getBetaTemplateConfig();
          const pathOrNameBeta =
            Boolean(betaCfg && betaCfg.excelPath && f.path && f.path === betaCfg.excelPath) ||
            /^beta\s*update\.xlsx$/i.test(String(f.name || '').trim()) ||
            content.slice(0, 400).includes('"Beta Updates"');
          if (pathOrNameBeta && Glyph.BetaTemplate && typeof Glyph.BetaTemplate.hideAllExceptLatestDate === 'function') {
            const wbParsed = JSON.parse(content);
            const hid = Glyph.BetaTemplate.hideAllExceptLatestDate(wbParsed, 0);
            if (hid && hid.latestStartRow > 0) {
              content = JSON.stringify(wbParsed);
              pendingScrollRow = { sheetIndex: 0, rowIndex: hid.latestStartRow, pulse: true };
            }
          }
        } catch {}
      }

      const tab = {
        id: genId(),
        name: f.name,
        // Keep path null for decoded winmail.dat / .eml so Ctrl+S prompts Save As (.html) instead of overwriting original!
        path: isTnef ? null : (f.path || null),
        sourceDatPath: isTnef ? (f.path || null) : null,
        type,
        content,
        saved: true,
        pinned: false,
        readOnly: false,
        eol,
        mtime: f.mtime || null,
        pdfBase64: f.isPdf ? (f.pdfBase64 || null) : null,
        view: null,
        scrollTop: 0,
        selStart: 0,
        selEnd: 0,
        pendingScrollRow
      };
      S.tabs.push(tab);
      S.activeId = tab.id;
      addRecentFile(f.path || tab.path, tab.name);
      Glyph.Storage.scheduleDraft(tab, S);
      if (isTnef) {
        Glyph.UI.toast(`Decoded ${f.name}${f.tnefSummary ? ` (${f.tnefSummary})` : ''}`, 'success');
      }
      openedAny = true;
    }

    if (openedAny) {
      renderAll();
      focusEditor();
    }
  }

  async function openFilesDialog() {
    if (global.api && global.api.open) {
      const files = await global.api.open();
      ingestOpenedFiles(files);
      return;
    }
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.multiple = true;
    inp.onchange = async () => {
      const loaded = [];
      for (const file of inp.files) {
        loaded.push({ name: file.name, path: null, content: await file.text() });
      }
      ingestOpenedFiles(loaded);
    };
    inp.click();
  }

  async function openFileByPath(filePath) {
    if (!filePath || !global.api || !global.api.readFile) return;
    const res = await global.api.readFile(filePath);
    if (!res || !res.ok) {
      Glyph.UI.toast(`Could not open file: ${(res && res.error) || 'Not found'}`, 'error');
      return;
    }
    ingestOpenedFiles([res.file]);
  }

  async function exportCurrentAsHtml() {
    const t = curTab();
    if (!t) return;
    let bodyHtml = '';
    if (t.type === 'md') {
      const tmp = document.createElement('div');
      Glyph.Markdown.renderToElement(t.content, tmp);
      bodyHtml = tmp.innerHTML;
    } else if (t.type === 'text') {
      bodyHtml = t.content || '';
    } else if (t.type === 'tracker') {
      bodyHtml = Glyph.Tracker.toExportHtml(t.content || '');
    } else {
      bodyHtml = `<pre><code>${Glyph.Syntax.highlight(t.content, t.type)}</code></pre>`;
    }
    const html = Glyph.Markdown.buildStandaloneHtml(t.name, bodyHtml, S.theme);
    const outName = t.name.replace(/\.\w+$/, '') + '.html';
    if (global.api && global.api.exportHtml) {
      const res = await global.api.exportHtml(outName, html);
      if (res && res.ok) Glyph.UI.toast(`Exported "${res.name}"`, 'success');
      else if (res && !res.canceled) Glyph.UI.toast(`Export failed: ${res.error}`, 'error');
    } else {
      downloadInBrowser(outName, html);
    }
  }

  async function exportCurrentAsPdf() {
    const t = curTab();
    if (!t) return;
    let bodyHtml = '';
    if (t.type === 'md') {
      const tmp = document.createElement('div');
      Glyph.Markdown.renderToElement(t.content, tmp);
      bodyHtml = tmp.innerHTML;
    } else if (t.type === 'text') {
      bodyHtml = t.content || '';
    } else if (t.type === 'tracker') {
      bodyHtml = Glyph.Tracker.toExportHtml(t.content || '');
    } else {
      bodyHtml = `<pre><code>${Glyph.Syntax.highlight(t.content, t.type)}</code></pre>`;
    }
    const html = Glyph.Markdown.buildStandaloneHtml(t.name, bodyHtml, 'light');
    const outName = t.name.replace(/\.\w+$/, '') + '.pdf';
    if (global.api && global.api.printPdf) {
      const res = await global.api.printPdf(outName, html);
      if (res && res.ok) Glyph.UI.toast(`Exported PDF "${res.name}"`, 'success');
      else if (res && !res.canceled) Glyph.UI.toast(`PDF export failed: ${res.error}`, 'error');
    } else {
      global.print();
    }
  }

  /* ---------- Mode Switching ---------- */
  async function changeTabType(newType) {
    const t = curTab();
    if (!t || t.type === newType) return;

    if (t.type === 'excel' && newType !== 'excel') {
      const csvTxt = Glyph.ExcelView.toCsv(Glyph.ExcelView.parseOrCreate(t.content, t.name));
      t.content = newType === 'text' ? Glyph.RichEditor.plainTextToHtml(csvTxt) : csvTxt;
    } else if (newType === 'excel') {
      const rawText = t.type === 'text' ? normalizeLf(els.rt.innerText || '') : (t.content || '');
      t.content = Glyph.ExcelView.serialize(Glyph.ExcelView.parseOrCreate(rawText, t.name));
    } else if (t.type === 'draw' && newType !== 'draw') {
      if (newType === 'json') {
        // Keep raw JSON scene
      } else if (newType === 'text') {
        const sc = Glyph.DrawStudio.parseOrCreate(t.content, t.name);
        t.content = Glyph.DrawStudio.sceneToStandaloneSvg(sc, { isDark: S.theme === 'dark', tightCrop: true });
      } else {
        t.content = Glyph.DrawStudio.sceneToStandaloneSvg(Glyph.DrawStudio.parseOrCreate(t.content, t.name), { isDark: false, tightCrop: true });
      }
    } else if (newType === 'draw') {
      t.content = Glyph.DrawStudio.serialize(Glyph.DrawStudio.parseOrCreate(t.content, t.name));
    } else if (t.type === 'tracker' && newType !== 'tracker') {
      const mdText = Glyph.Tracker.toMarkdown(t.content || '');
      if (newType === 'md') {
        t.content = mdText;
        Glyph.UI.toast('Converted Tracker to Markdown tables', 'info');
      } else if (newType === 'text') {
        t.content = Glyph.Tracker.toExportHtml(t.content || '');
      } else if (newType === 'json') {
        // Keep exact Tracker JSON when switching to JSON mode
      } else {
        t.content = mdText;
      }
    } else if (newType === 'tracker') {
      const rawText = t.type === 'text' ? normalizeLf(els.rt.innerText || '') : (t.content || '');
      const data = rawText.trim()
        ? Glyph.Tracker.parseOrCreate(rawText, t.name)
        : Glyph.Tracker.createDefaultData(t.name);
      t.content = Glyph.Tracker.serialize(data);
    } else if (t.type === 'text' && newType !== 'text') {
      const hasRichTags = /<(b|strong|i|em|u|s|strike|h[1-6]|ul|ol|li|span|font|mark|blockquote|code|div\s+class="rt-(?:todo|poll)")\b/i.test(t.content || '');
      if (newType === 'md' && hasRichTags) {
        t.content = Glyph.Markdown.htmlToMarkdown(t.content);
        Glyph.UI.toast('Converted rich formatting to Markdown', 'info');
      } else if (newType === 'html') {
        const plainTxt = normalizeLf(els.rt.innerText || '');
        const looksLikeRawHtmlCode = /<(?:!doctype|html|head|body|div|p|h[1-6]|section|article|main|header|footer|nav|style|script|table|form|ul|ol|span|a|img)\b/i.test(plainTxt);
        if (looksLikeRawHtmlCode || !hasRichTags) {
          t.content = plainTxt;
        } else {
          const rawRichHtml = String(els.rt.innerHTML || t.content || '').trim();
          t.content = Glyph.Syntax && Glyph.Syntax.formatXmlHtml ? Glyph.Syntax.formatXmlHtml(rawRichHtml) : rawRichHtml;
          Glyph.UI.toast('Switched to HTML source & live preview', 'info');
        }
      } else {
        if (hasRichTags) {
          const ok = await Glyph.UI.confirmModal({
            title: `Switch to ${Glyph.Syntax.LANGUAGES[newType].label}?`,
            message: 'Switching from Rich Text to a code/plain mode converts content to plain text (bold/color formatting will not carry over).',
            confirmLabel: 'Switch Mode',
            cancelLabel: 'Cancel'
          });
          if (!ok) {
            els.selType.value = t.type;
            return;
          }
        }
        t.content = normalizeLf(els.rt.innerText || '');
      }
    } else if (t.type !== 'text' && newType === 'text') {
      t.content = Glyph.RichEditor.plainTextToHtml(t.content);
    }

    const wasFileSync = isLiveFileTab(t);
    const nextIsFileSync = newType === 'plain' || newType === 'md' || newType === 'draw' || (isSecuredTab(t) && newType !== 'tracker' && newType !== 'pdf' && newType !== 'excel');
    if (t.syncShareCode && ((wasFileSync && !nextIsFileSync) || (t.type === 'tracker' && newType !== 'tracker') || (t.type === 'draw' && newType !== 'draw') || (t.type !== 'draw' && newType === 'draw'))) {
      await stopSharingTab(t, true);
      Glyph.UI.toast('Live Sync stopped because file type changed', 'info');
    }

    t.type = newType;
    if (t.syncShareCode && wasFileSync && nextIsFileSync) {
      scheduleSyncPush(t, 200);
    }
    t.saved = false;
    clearSelectedWordHighlights();
    if (Glyph.AutoComplete && Glyph.AutoComplete.hide) Glyph.AutoComplete.hide();
    renderAll();
    Glyph.Storage.scheduleDraft(t, S);
    focusEditor();
  }

  /* ---------- Text Transformations & Code Formatters (Works in ALL Modes!) ---------- */
  function transformSelectionOrDoc(fn, label) {
    const t = curTab();
    if (!t) return false;
    if (t.readOnly) {
      Glyph.UI.toast('This tab is Read-Only — unlock to edit', 'info');
      return false;
    }
    try {
      if (t.type !== 'text' && t.type !== 'tracker' && Glyph.CodeEditor.hasActiveFolds()) {
        Glyph.CodeEditor.unfoldAll();
      }
      if (t.type === 'text') {
        const ok = Glyph.RichEditor.transformText(fn);
        if (ok && label) Glyph.UI.toast(label, 'success');
        return ok;
      }
      const multiSel = Glyph.CodeEditor.getMultiSelections ? Glyph.CodeEditor.getMultiSelections() : [];
      if (multiSel.length > 0) {
        Glyph.CodeEditor.transformMultiRanges(fn);
      } else {
        const s = els.ed.selectionStart;
        const e = els.ed.selectionEnd;
        if (s !== e) {
          const next = fn(els.ed.value.slice(s, e));
          Glyph.CodeEditor.replaceRange(s, e, next, s, s + next.length);
        } else {
          const next = fn(els.ed.value);
          Glyph.CodeEditor.replaceRange(0, els.ed.value.length, next, 0, 0);
        }
      }
      // Immediately recompute Find (if open) and force-sync gutter, wrap metrics & overlay
      const findState = Glyph.Find.getState();
      if (findState.isOpen) {
        clearTimeout(findRecomputeTimer);
        Glyph.Find.recompute(false);
      } else {
        Glyph.CodeEditor.paintNow(t.type, [], -1, true);
      }
      if (label) Glyph.UI.toast(label, 'success');
      return true;
    } catch (err) {
      Glyph.UI.toast(err && err.message ? err.message : 'Transform failed', 'error');
      return false;
    }
  }

  function formatJsonAction(minify = false) {
    return transformSelectionOrDoc(
      (src) => {
        try {
          return Glyph.Syntax.formatJson(src, minify);
        } catch (err) {
          throw new Error('Invalid JSON: ' + err.message);
        }
      },
      minify ? 'JSON minified' : 'JSON formatted'
    );
  }

  function formatSqlAction() {
    return transformSelectionOrDoc((src) => Glyph.Syntax.formatSql(src), 'SQL formatted');
  }

  function singleLineSqlAction() {
    return transformSelectionOrDoc((src) => Glyph.Syntax.minifySql(src), 'SQL converted to single line per query');
  }

  function insertMarkdownPoll() {
    if (!isMd()) return;
    const s = els.ed.selectionStart;
    const e = els.ed.selectionEnd;
    const sel = els.ed.value.slice(s, e).trim();
    const lines = sel ? sel.split('\n').map((l) => l.trim()).filter(Boolean) : ['Option 1', 'Option 2'];
    const mdPoll = `\n> **Poll**\n` + lines.map((l) => `> - [ ] ${l}`).join('\n') + '\n';
    Glyph.CodeEditor.replaceRange(s, e, mdPoll, s + mdPoll.length, s + mdPoll.length);
  }

  function insertTextTable(rows = 3, cols = 3) {
    const numRows = Math.max(2, Math.min(30, parseInt(rows, 10) || 3));
    const numCols = Math.max(1, Math.min(16, parseInt(cols, 10) || 3));
    const headers = Array.from({ length: numCols }, (_, i) => `Column ${i + 1}`);
    const sep = Array.from({ length: numCols }, () => '---');
    const bodyRows = Array.from({ length: numRows - 1 }, (_, r) =>
      `| ${Array.from({ length: numCols }, (_, c) => `Cell ${r + 1}.${c + 1}`).join(' | ')} |`
    );
    const mdTable = `\n| ${headers.join(' | ')} |\n| ${sep.join(' | ')} |\n${bodyRows.join('\n')}\n`;
    const s = els.ed.selectionStart;
    const e = els.ed.selectionEnd;
    Glyph.CodeEditor.replaceRange(s, e, mdTable, s + mdTable.length, s + mdTable.length);
  }

  function insertTableAction(rows = 3, cols = 3) {
    if (!isRich() && !isMd()) {
      Glyph.UI.toast('Switch to Rich Text or Markdown to insert a Table', 'info');
      return;
    }
    if (isRich()) {
      Glyph.RichEditor.insertTable(rows, cols);
    } else if (isMd()) {
      insertTextTable(rows, cols);
    }
  }

  function openTablePickerPopover(anchorEl) {
    if (!isRich() && !isMd()) {
      Glyph.UI.toast('Switch to Rich Text or Markdown to insert a Table', 'info');
      return;
    }
    const maxR = 6;
    const maxC = 8;
    let cellsHtml = '';
    for (let r = 1; r <= maxR; r++) {
      for (let c = 1; c <= maxC; c++) {
        cellsHtml += `<button type="button" class="tbl-pick-cell" data-r="${r}" data-c="${c}" aria-label="${r} rows by ${c} columns"></button>`;
      }
    }
    const html = `
      <div class="tbl-picker">
        <div class="tbl-picker-head">
          <span>Insert Table</span>
          <span class="tbl-picker-dim" id="tbl-picker-dim">3 × 3</span>
        </div>
        <div class="tbl-picker-grid" id="tbl-picker-grid" style="grid-template-columns:repeat(${maxC}, 1fr)">${cellsHtml}</div>
        <div class="tbl-picker-custom">
          <label><span>Rows</span><input type="number" id="tbl-custom-r" min="2" max="30" value="3"></label>
          <label><span>Cols</span><input type="number" id="tbl-custom-c" min="1" max="16" value="3"></label>
          <button type="button" class="btn-primary" id="tbl-custom-go" style="height:26px;padding:0 10px;font-size:11.5px">Insert</button>
        </div>
      </div>
    `;
    Glyph.UI.openPopover(anchorEl || els.btnTable, html, (pop, close) => {
      const grid = pop.querySelector('#tbl-picker-grid');
      const dimEl = pop.querySelector('#tbl-picker-dim');
      const inpR = pop.querySelector('#tbl-custom-r');
      const inpC = pop.querySelector('#tbl-custom-c');
      const btnGo = pop.querySelector('#tbl-custom-go');

      const paint = (rows, cols) => {
        const rr = Math.max(2, rows);
        dimEl.textContent = `${rr} × ${cols}`;
        grid.querySelectorAll('.tbl-pick-cell').forEach((cell) => {
          const cr = Number(cell.dataset.r);
          const cc = Number(cell.dataset.c);
          cell.classList.toggle('active', cr <= rr && cc <= cols);
        });
      };
      paint(3, 3);

      grid.addEventListener('mouseover', (e) => {
        const cell = e.target.closest('.tbl-pick-cell');
        if (!cell) return;
        const r = Math.max(2, Number(cell.dataset.r));
        const c = Number(cell.dataset.c);
        inpR.value = String(r);
        inpC.value = String(c);
        paint(r, c);
      });

      grid.addEventListener('click', (e) => {
        const cell = e.target.closest('.tbl-pick-cell');
        if (!cell) return;
        const r = Math.max(2, Number(cell.dataset.r));
        const c = Number(cell.dataset.c);
        close();
        insertTableAction(r, c);
      });

      const doCustom = () => {
        const r = Math.max(2, Math.min(30, parseInt(inpR.value, 10) || 3));
        const c = Math.max(1, Math.min(16, parseInt(inpC.value, 10) || 3));
        close();
        insertTableAction(r, c);
      };
      btnGo.addEventListener('click', doCustom);
      [inpR, inpC].forEach((inp) => {
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            doCustom();
          }
        });
      });
    });
  }

  function formatHtmlXmlAction() {
    return transformSelectionOrDoc((src) => Glyph.Syntax.formatXmlHtml(src), 'HTML / XML formatted');
  }

  function formatCurrentCode() {
    const t = curTab();
    if (!t) return;
    if (t.type === 'sql') formatSqlAction();
    else if (t.type === 'html') formatHtmlXmlAction();
    else formatJsonAction(false);
  }

  function insertTimestamp() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    if (isRich()) {
      Glyph.RichEditor.exec('insertText', stamp);
    } else if (!isTracker()) {
      const s = els.ed.selectionStart;
      const e = els.ed.selectionEnd;
      Glyph.CodeEditor.replaceRange(s, e, stamp, s + stamp.length, s + stamp.length);
    }
  }

  /* ---------- Change Case Transforms (All 8 Modes) ---------- */
  function convertCaseString(str, kind) {
    const s = String(str ?? '');
    switch (kind) {
      case 'upper':
        return s.toUpperCase();
      case 'lower':
        return s.toLowerCase();
      case 'title':
        return s.toLowerCase().replace(/(^|[\s\-_/([{"'])(\w)/g, (_m, sep, ch) => sep + ch.toUpperCase());
      case 'sentence':
        return s.toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)([a-z])/g, (_m, pre, ch) => pre + ch.toUpperCase());
      case 'toggle':
        return [...s]
          .map((ch) => (ch === ch.toUpperCase() && ch !== ch.toLowerCase() ? ch.toLowerCase() : ch.toUpperCase()))
          .join('');
      case 'camel':
        return s.replace(/[A-Za-z0-9]+(?:[\s_\-]+[A-Za-z0-9]+)*/g, (phrase) => {
          const words = phrase.split(/[\s_\-]+/).filter(Boolean);
          if (!words.length) return phrase;
          return words[0].toLowerCase() + words.slice(1).map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
        });
      case 'snake':
        return s.replace(/[A-Za-z0-9]+(?:[\s_\-]+[A-Za-z0-9]+)*/g, (phrase) =>
          phrase
            .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
            .replace(/[\s\-]+/g, '_')
            .toLowerCase()
        );
      case 'kebab':
        return s.replace(/[A-Za-z0-9]+(?:[\s_\-]+[A-Za-z0-9]+)*/g, (phrase) =>
          phrase
            .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
            .replace(/[\s_]+/g, '-')
            .toLowerCase()
        );
      default:
        return s;
    }
  }

  function applyCaseToTarget(kind, targetSnap) {
    const labels = {
      upper: 'Converted to UPPERCASE',
      lower: 'Converted to lowercase',
      title: 'Converted to Title Case',
      sentence: 'Converted to Sentence case',
      toggle: 'Toggled case',
      camel: 'Converted to camelCase',
      snake: 'Converted to snake_case',
      kebab: 'Converted to kebab-case'
    };
    const label = labels[kind] || 'Case updated';

    // If right-clicked inside an auxiliary <input> (e.g., Tracker cell or Find input)
    if (targetSnap && targetSnap.kind === 'input' && targetSnap.el && targetSnap.el.isConnected) {
      const inp = targetSnap.el;
      const s = targetSnap.start;
      const e = targetSnap.end;
      const hasSel = e > s;
      const src = hasSel ? inp.value.slice(s, e) : inp.value;
      const next = convertCaseString(src, kind);
      inp.focus();
      if (hasSel) {
        inp.setRangeText(next, s, e, 'select');
      } else {
        inp.value = next;
        inp.setSelectionRange(0, next.length);
      }
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      Glyph.UI.toast(label, 'success');
      return;
    }

    transformSelectionOrDoc((src) => convertCaseString(src, kind), label);
  }

  /* ---------- Capture & Restore Caret for Emoji Picker / Right-Click Menu ---------- */
  function captureEditTarget() {
    const active = document.activeElement;
    if (active && active !== els.ed && active.tagName === 'INPUT' && !['checkbox', 'radio', 'color', 'date'].includes(active.type)) {
      return {
        kind: 'input',
        el: active,
        start: active.selectionStart || 0,
        end: active.selectionEnd || 0
      };
    }
    if (isRich()) {
      const sel = global.getSelection();
      const range = sel && sel.rangeCount && els.rt.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
      return { kind: 'rich', range };
    }
    if (!isTracker()) {
      return {
        kind: 'code',
        start: els.ed.selectionStart || 0,
        end: els.ed.selectionEnd || 0
      };
    }
    return { kind: 'none' };
  }

  function insertTextIntoTarget(targetSnap, text) {
    if (!text) return;
    if (targetSnap && targetSnap.kind === 'input' && targetSnap.el && targetSnap.el.isConnected) {
      const inp = targetSnap.el;
      inp.focus();
      const s = Math.min(targetSnap.start || 0, inp.value.length);
      const e = Math.min(targetSnap.end || s, inp.value.length);
      inp.setRangeText(text, s, e, 'end');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if ((targetSnap && targetSnap.kind === 'rich') || isRich()) {
      els.rt.focus();
      if (targetSnap && targetSnap.range && els.rt.contains(targetSnap.range.commonAncestorContainer)) {
        const sel = global.getSelection();
        sel.removeAllRanges();
        sel.addRange(targetSnap.range);
      }
      Glyph.RichEditor.exec('insertText', text);
      return;
    }
    if (!isTracker()) {
      const s = targetSnap && typeof targetSnap.start === 'number' ? targetSnap.start : els.ed.selectionStart;
      const e = targetSnap && typeof targetSnap.end === 'number' ? targetSnap.end : els.ed.selectionEnd;
      Glyph.CodeEditor.replaceRange(s, e, text, s + text.length, s + text.length);
    }
  }

  function openEmojiPickerAt(anchorOrPoint, existingTarget) {
    const snap = existingTarget || captureEditTarget();
    let point = anchorOrPoint;
    if (!point) {
      // Position near center-top of editor when opened via Ctrl+. or Command Palette
      const r = els.workspace.getBoundingClientRect();
      point = { x: Math.round(r.left + Math.min(260, r.width * 0.35)), y: Math.round(r.top + 48) };
    }
    Glyph.UI.openEmojiPicker(point, (emoji) => {
      insertTextIntoTarget(snap, emoji);
    });
  }

  /* ---------- Editor Right-Click Context Menu Handler ---------- */
  function showEditorContextMenu(params) {
    const x = typeof params.x === 'number' ? params.x : 120;
    const y = typeof params.y === 'number' ? params.y : 120;
    const elAtPoint = document.elementFromPoint(x, y);

    // Don't override tab strip context menu, and ignore chrome/toolbar clicks without selection
    if (elAtPoint && elAtPoint.closest('.tabs-bar-wrap')) return;

    const targetSnap = captureEditTarget();
    const isInputTarget = Boolean(
      elAtPoint &&
      elAtPoint.tagName === 'INPUT' &&
      !['checkbox', 'radio', 'color', 'date'].includes(elAtPoint.type)
    );
    const inRich = Boolean(elAtPoint && elAtPoint.closest('#rt'));
    const inCode = Boolean(elAtPoint && elAtPoint.closest('#ed'));
    const inPreview = Boolean(elAtPoint && elAtPoint.closest('#pv'));

    const isEditable =
      typeof params.isEditable === 'boolean'
        ? params.isEditable
        : Boolean(isInputTarget || inRich || inCode);

    let hasSelection = Boolean(params.selectionText && params.selectionText.length > 0);
    if (!hasSelection) {
      if (isInputTarget) hasSelection = elAtPoint.selectionEnd > elAtPoint.selectionStart;
      else if (inCode) hasSelection = els.ed.selectionEnd > els.ed.selectionStart;
      else hasSelection = Boolean((global.getSelection() || '').toString());
    }

    if (!isEditable && !inPreview && !hasSelection) return;

    let canUndo = true;
    let canRedo = true;
    if (inCode && !isInputTarget) {
      canUndo = Glyph.CodeEditor.canUndo();
      canRedo = Glyph.CodeEditor.canRedo();
    } else if (params.editFlags && typeof params.editFlags.canUndo === 'boolean') {
      canUndo = params.editFlags.canUndo || inRich;
      canRedo = params.editFlags.canRedo || inRich;
    }

    const effectiveSnap = isInputTarget
      ? { kind: 'input', el: elAtPoint, start: elAtPoint.selectionStart || 0, end: elAtPoint.selectionEnd || 0 }
      : targetSnap;

    Glyph.UI.openContextMenu(
      { x, y },
      {
        isEditable: isEditable && !inPreview,
        hasSelection,
        canUndo,
        canRedo,
        misspelledWord: params.misspelledWord || '',
        suggestions: params.dictionarySuggestions || [],
        async onAction(act, payload) {
          if (act === 'spellReplace') {
            if (global.api && global.api.replaceMisspelling) {
              await global.api.replaceMisspelling(payload);
            }
            return;
          }
          if (act === 'spellAddWord') {
            if (global.api && global.api.addWordToDictionary) {
              await global.api.addWordToDictionary(payload);
              Glyph.UI.toast(`Added "${payload}" to dictionary`, 'success');
            }
            return;
          }
          if (act === 'undo') {
            if (isInputTarget) {
              elAtPoint.focus();
              if (global.api && global.api.editAction) global.api.editAction('undo');
              else document.execCommand('undo');
            } else if (isTracker()) Glyph.Tracker.undo();
            else if (isRich()) Glyph.RichEditor.undo();
            else Glyph.CodeEditor.undo();
            return;
          }
          if (act === 'redo') {
            if (isInputTarget) {
              elAtPoint.focus();
              if (global.api && global.api.editAction) global.api.editAction('redo');
              else document.execCommand('redo');
            } else if (isTracker()) Glyph.Tracker.redo();
            else if (isRich()) Glyph.RichEditor.redo();
            else Glyph.CodeEditor.redo();
            return;
          }
          if (act === 'cut') {
            if (inCode && !isInputTarget) {
              const s = els.ed.selectionStart;
              const e = els.ed.selectionEnd;
              if (e > s) {
                const sel = els.ed.value.slice(s, e);
                await writeSystemClipboard(sel);
                recordClipSafe(sel, '');
                Glyph.CodeEditor.replaceRange(s, e, '', s, s);
              }
            } else if (global.api && global.api.editAction) {
              await global.api.editAction('cut');
              setTimeout(captureClipboardFromActiveTab, 35);
            } else {
              document.execCommand('cut');
              setTimeout(captureClipboardFromActiveTab, 35);
            }
            return;
          }
          if (act === 'copy') {
            if (inCode && !isInputTarget) {
              const sel = els.ed.value.slice(els.ed.selectionStart, els.ed.selectionEnd);
              if (sel) {
                await writeSystemClipboard(sel);
                recordClipSafe(sel, '');
              }
            } else if (global.api && global.api.editAction) {
              await global.api.editAction('copy');
              setTimeout(captureClipboardFromActiveTab, 35);
            } else {
              document.execCommand('copy');
              setTimeout(captureClipboardFromActiveTab, 35);
            }
            return;
          }
          if (act === 'paste') {
            if (inCode && !isInputTarget) {
              let txt = '';
              if (global.api && global.api.clipboardRead) {
                const res = await global.api.clipboardRead();
                txt = (res && res.text) || '';
              } else {
                txt = await navigator.clipboard?.readText().catch(() => '') || '';
              }
              if (txt) {
                const s = els.ed.selectionStart;
                const e = els.ed.selectionEnd;
                Glyph.CodeEditor.replaceRange(s, e, txt, s + txt.length, s + txt.length);
              }
            } else if (global.api && global.api.editAction) {
              await global.api.editAction('paste');
            } else {
              const txt = await navigator.clipboard?.readText().catch(() => '') || '';
              if (txt) insertTextIntoTarget(effectiveSnap, txt);
            }
            return;
          }
          if (act === 'delete') {
            if (inCode && !isInputTarget) {
              const s = els.ed.selectionStart;
              const e = els.ed.selectionEnd;
              if (e > s) {
                Glyph.CodeEditor.replaceRange(s, e, '', s, s);
              } else if (s < els.ed.value.length) {
                Glyph.CodeEditor.replaceRange(s, s + 1, '', s, s);
              }
            } else if (global.api && global.api.editAction) {
              await global.api.editAction('delete');
            } else {
              document.execCommand('delete');
            }
            return;
          }
          if (act === 'selectAll') {
            if (isInputTarget) {
              elAtPoint.focus();
              elAtPoint.select();
            } else if (inCode) {
              els.ed.focus();
              els.ed.setSelectionRange(0, els.ed.value.length);
              Glyph.CodeEditor.updateCursorVisuals();
              updateCursorPosOnly();
            } else if (inRich) {
              els.rt.focus();
              const sel = global.getSelection();
              const r = document.createRange();
              r.selectNodeContents(els.rt);
              sel.removeAllRanges();
              sel.addRange(r);
              updateCursorPosOnly();
            } else if (global.api && global.api.editAction) {
              await global.api.editAction('selectAll');
            } else {
              document.execCommand('selectAll');
            }
            return;
          }
          if (act === 'emoji') {
            openEmojiPickerAt({ x, y }, effectiveSnap);
            return;
          }
          if (act === 'changeCase') {
            applyCaseToTarget(payload, effectiveSnap);
            return;
          }
          if (act === 'aiRefine') {
            openAiRefine(effectiveSnap);
            return;
          }
          if (act === 'aiSummarize') {
            openAiSummary();
          }
        }
      }
    );
  }

  /* ---------- Google Gemini AI Studio Helpers ---------- */
  function openAiRefine(existingSnap) {
    const t = curTab();
    if (!t) return;
    if (t.type === 'tracker') {
      openAiSummary();
      return;
    }

    const snap = existingSnap || captureEditTarget();
    let text = '';
    let isSelection = false;

    if (snap && snap.kind === 'input' && snap.el && snap.el.isConnected) {
      const hasSel = snap.end > snap.start;
      isSelection = hasSel;
      text = hasSel ? snap.el.value.slice(snap.start, snap.end) : snap.el.value;
    } else if (t.type === 'text') {
      const sel = global.getSelection();
      const range = (snap && snap.range) || (sel && sel.rangeCount && els.rt.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null);
      if (range && !range.collapsed) {
        isSelection = true;
        text = range.toString();
      } else {
        text = (els.rt.innerText || els.rt.textContent || '').replace(/\r\n/g, '\n');
      }
      Glyph.AI.openRefineModal({
        text,
        isSelection,
        docType: 'Rich Text',
        onReplace(refined) {
          if (isSelection && range && els.rt.contains(range.commonAncestorContainer)) {
            els.rt.focus();
            const s = global.getSelection();
            s.removeAllRanges();
            s.addRange(range);
            Glyph.RichEditor.exec('insertText', refined);
          } else {
            Glyph.RichEditor.snapshotBeforeMutation();
            els.rt.innerHTML = Glyph.RichEditor.plainTextToHtml(refined);
            Glyph.RichEditor.commitHistorySnapshot(true, 'cmd');
            handleContentEdited();
          }
          Glyph.UI.toast('Refined text applied', 'success');
        },
        onInsertBelow(refined) {
          Glyph.RichEditor.snapshotBeforeMutation();
          const div = document.createElement('div');
          div.innerHTML = '<br>' + Glyph.RichEditor.plainTextToHtml(refined);
          els.rt.appendChild(div);
          Glyph.RichEditor.commitHistorySnapshot(true, 'cmd');
          handleContentEdited();
          Glyph.UI.toast('Refined text inserted below', 'success');
        }
      });
      return;
    } else {
      const s = snap && typeof snap.start === 'number' ? snap.start : els.ed.selectionStart;
      const e = snap && typeof snap.end === 'number' ? snap.end : els.ed.selectionEnd;
      isSelection = e > s;
      text = isSelection ? els.ed.value.slice(s, e) : els.ed.value;
      Glyph.AI.openRefineModal({
        text,
        isSelection,
        docType: (Glyph.Syntax.LANGUAGES[t.type] && Glyph.Syntax.LANGUAGES[t.type].label) || t.type,
        onReplace(refined) {
          if (isSelection) {
            Glyph.CodeEditor.replaceRange(s, e, refined, s, s + refined.length);
          } else {
            Glyph.CodeEditor.replaceRange(0, els.ed.value.length, refined, 0, 0);
          }
          Glyph.UI.toast('Refined text applied (Ctrl+Z to undo)', 'success');
        },
        onInsertBelow(refined) {
          const pos = isSelection ? e : els.ed.value.length;
          const prefix = pos > 0 && els.ed.value[pos - 1] !== '\n' ? '\n\n' : '\n';
          const ins = prefix + refined;
          Glyph.CodeEditor.replaceRange(pos, pos, ins, pos + prefix.length, pos + ins.length);
          Glyph.UI.toast('Refined text inserted below', 'success');
        }
      });
      return;
    }

    // Auxiliary input refine (e.g. Tracker cell)
    Glyph.AI.openRefineModal({
      text,
      isSelection,
      docType: 'Field',
      onReplace(refined) {
        if (snap && snap.el && snap.el.isConnected) {
          snap.el.focus();
          if (isSelection) snap.el.setRangeText(refined, snap.start, snap.end, 'select');
          else snap.el.value = refined;
          snap.el.dispatchEvent(new Event('input', { bubbles: true }));
          snap.el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      },
      onInsertBelow(refined) {
        if (snap && snap.el && snap.el.isConnected) {
          snap.el.value = (snap.el.value ? snap.el.value + ' ' : '') + refined;
          snap.el.dispatchEvent(new Event('input', { bubbles: true }));
          snap.el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    });
  }

  function openAiSummary() {
    const t = curTab();
    if (!t) return;
    let docText = '';
    if (t.type === 'tracker') {
      docText = Glyph.Tracker.toMarkdown(t.content || '');
    } else if (t.type === 'text') {
      docText = (els.rt.innerText || els.rt.textContent || '').replace(/\r\n/g, '\n');
    } else {
      docText = els.ed.value || '';
    }
    const langLabel = (Glyph.Syntax.LANGUAGES[t.type] && Glyph.Syntax.LANGUAGES[t.type].label) || t.type;

    Glyph.AI.openSummaryModal({
      title: t.name,
      text: docText,
      docType: langLabel,
      onInsertTop(summaryMd) {
        if (t.type === 'tracker') {
          createTab({ name: `${t.name} — Summary.md`, type: 'md', content: `# Summary: ${t.name}\n\n${summaryMd}\n`, saved: false });
          return;
        }
        if (t.type === 'text') {
          const wrap = document.createElement('div');
          wrap.innerHTML = `<h3>Summary</h3>${Glyph.RichEditor.plainTextToHtml(summaryMd)}<hr><br>`;
          els.rt.prepend(wrap);
          handleContentEdited();
        } else {
          const block = `## Summary\n\n${summaryMd}\n\n---\n\n`;
          Glyph.CodeEditor.replaceRange(0, 0, block, 0, block.length);
        }
        Glyph.UI.toast('Summary inserted at top', 'success');
      },
      onOpenNewTab(summaryMd) {
        const cleanTitle = t.name.replace(/\.[^.]+$/, '');
        createTab({
          name: `${cleanTitle} — Summary.md`,
          type: 'md',
          content: `# Summary: ${t.name}\n\n${summaryMd}\n`,
          saved: false
        });
      }
    });
  }

  function openAiMenuPopover() {
    const t = curTab();
    const hasSel =
      t && t.type === 'text'
        ? Boolean((global.getSelection() || '').toString().trim())
        : t && t.type !== 'tracker'
          ? els.ed.selectionEnd > els.ed.selectionStart
          : false;

    const html = `
      <div class="popover-title" style="display:flex;align-items:center;gap:6px;color:var(--accent)">
        ${Glyph.Icons.sparkle}
        <span>Google Gemini AI (Free)</span>
      </div>
      <button type="button" class="popover-menu-item" data-ai-m="refine">
        <span>✨ Refine ${hasSel ? 'Selected Text' : 'Document Text'}…</span>
        <span class="shortcut">${esc(scLabel('ai.refine'))}</span>
      </button>
      <button type="button" class="popover-menu-item" data-ai-m="summary">
        <span>📄 Summarize Document…</span>
        <span class="shortcut">${esc(scLabel('ai.summarize'))}</span>
      </button>
      <div class="popover-divider"></div>
      <button type="button" class="popover-menu-item" data-ai-m="setup">
        <span>⚙️ Gemini Free API Settings…</span>
      </button>
    `;
    Glyph.UI.openPopover(els.btnAi, html, (pop, close) => {
      pop.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-ai-m]');
        if (!btn) return;
        const act = btn.dataset.aiM;
        close();
        if (act === 'refine') openAiRefine();
        else if (act === 'summary') openAiSummary();
        else if (act === 'setup') Glyph.AI.openAiSettingsModal();
      });
    });
  }

  /* ---------- GitHub Releases Software Update Checker ---------- */
  function handleUpdateBadge(res) {
    if (!els.btnUpdatePill) return;
    if (res && res.ok && res.hasUpdate && res.isHotPatch && res.patchNumber) {
      els.btnUpdatePill.innerHTML = `${Glyph.Icons.update}<span>Patch ${res.patchNumber}</span>`;
      els.btnUpdatePill.title = `GlyphBook v${res.currentVersion} (Patch ${res.patchNumber}) is available — instant update`;
      els.btnUpdatePill.classList.remove('hide');
    } else if (res && res.ok && res.hasUpdate && res.latestVersion) {
      const label = res.isSameVersionBuild && res.patchNumber
        ? `Update v${res.latestVersion} P${res.patchNumber}`
        : `Update v${res.latestVersion}`;
      els.btnUpdatePill.innerHTML = `${Glyph.Icons.update}<span>${esc(label)}</span>`;
      els.btnUpdatePill.title = 'A new version of GlyphBook is available';
      els.btnUpdatePill.classList.remove('hide');
    } else {
      els.btnUpdatePill.classList.add('hide');
    }
  }

  function openUpdateChecker() {
    Glyph.UI.openUpdateModal({
      state: S,
      onSaveRepoOverride(ov) {
        S.updateRepoOverride = ov;
        Glyph.Storage.scheduleMeta(S);
      },
      onResult: handleUpdateBadge
    });
  }

  async function checkUpdatesSilentlyOnBoot() {
    if (S.autoCheckUpdates === false) return;
    if (!global.api || !global.api.checkForUpdates) return;
    try {
      const res = await global.api.checkForUpdates(S.updateRepoOverride || undefined);
      if (res && res.ok && res.configured && res.hasUpdate) {
        handleUpdateBadge(res);
      }
    } catch {}
  }

  function setZoom(nextZoom) {
    S.zoom = Math.max(60, Math.min(200, nextZoom));
    applyTypography();
    Glyph.Storage.scheduleMeta(S);
  }

  function toggleZenMode() {
    const isZen = document.body.classList.toggle('zen-mode');
    els.btnZenExit.classList.toggle('hide', !isZen);
    if (!isRich() && !isTracker()) {
      Glyph.CodeEditor.syncOverlayBox();
      Glyph.CodeEditor.updateGutter(true);
    }
  }

  function syncFullScreenUi(isFs) {
    isWindowFullScreen = Boolean(isFs);
    document.body.classList.toggle('is-fullscreen', isWindowFullScreen);
    if (!isWindowFullScreen) {
      if (Glyph.DrawStudio && typeof Glyph.DrawStudio.setFullScreen === 'function') Glyph.DrawStudio.setFullScreen(false, true);
      if (Glyph.PdfViewer && typeof Glyph.PdfViewer.setFullScreen === 'function') Glyph.PdfViewer.setFullScreen(false, true);
    }
  }

  async function toggleFullScreen() {
    const t = curTab();
    if (t && t.type === 'draw' && Glyph.DrawStudio && typeof Glyph.DrawStudio.toggleFullScreen === 'function') {
      Glyph.DrawStudio.toggleFullScreen();
      return;
    }
    if (t && t.type === 'pdf' && Glyph.PdfViewer && typeof Glyph.PdfViewer.toggleFullScreen === 'function') {
      Glyph.PdfViewer.toggleFullScreen();
      return;
    }
  }

  /* ---------- Formatting Toolbar Actions ---------- */
  function syncRichToolbarButtons(fstate) {
    if (!isRich()) {
      [els.btnBold, els.btnItalic, els.btnUnderline, els.btnStrike, els.btnUl, els.btnOl, els.btnCheck, els.btnColor, els.btnHighlight].forEach((b) =>
        b && b.classList.remove('active')
      );
      return;
    }
    els.btnBold.classList.toggle('active', Boolean(fstate.bold));
    els.btnItalic.classList.toggle('active', Boolean(fstate.italic));
    els.btnUnderline.classList.toggle('active', Boolean(fstate.underline));
    els.btnStrike.classList.toggle('active', Boolean(fstate.strike));
    els.btnUl.classList.toggle('active', Boolean(fstate.ul));
    els.btnOl.classList.toggle('active', Boolean(fstate.ol));
    els.btnCheck.classList.toggle('active', Boolean(fstate.check));

    if (typeof fstate.textColor === 'string') {
      lastTextColor = fstate.textColor;
      els.colorBar.style.background = fstate.textColor || 'var(--fg-editor)';
      els.btnColor.classList.toggle('active', Boolean(fstate.textColor));
    }
    if (typeof fstate.highlightColor === 'string') {
      lastHighlightColor = fstate.highlightColor;
      els.hlBar.style.background = fstate.highlightColor || '#facc15';
      els.btnHighlight.classList.toggle('active', Boolean(fstate.highlightColor));
    }
  }

  function applyBold() {
    if (isRich()) Glyph.RichEditor.exec('bold');
    else if (isMd()) Glyph.CodeEditor.wrapSelection('**', '**', 'bold text');
  }
  function applyItalic() {
    if (isRich()) Glyph.RichEditor.exec('italic');
    else if (isMd()) Glyph.CodeEditor.wrapSelection('*', '*', 'italic text');
  }
  function applyUnderline() {
    if (isRich()) Glyph.RichEditor.exec('underline');
    else if (isMd()) Glyph.CodeEditor.wrapSelection('<u>', '</u>', 'underlined');
  }
  function applyStrike() {
    if (isRich()) Glyph.RichEditor.exec('strikeThrough');
    else if (isMd()) Glyph.CodeEditor.wrapSelection('~~', '~~', 'strikethrough');
  }
  function applyInlineCode() {
    if (isRich()) Glyph.RichEditor.toggleInlineCode();
    else if (isMd()) {
      const sel = els.ed.value.slice(els.ed.selectionStart, els.ed.selectionEnd);
      if (sel.includes('\n')) Glyph.CodeEditor.wrapSelection('```\n', '\n```', 'code');
      else Glyph.CodeEditor.wrapSelection('`', '`', 'code');
    }
  }
  function applyTextColor(color) {
    lastTextColor = color || '';
    els.colorBar.style.background = color || 'var(--fg-editor)';
    if (isRich()) {
      if (!color && !Glyph.RichEditor.hasNonEmptySelection()) {
        S.color = '';
        S.colorExplicit = false;
        els.rt.style.color = '';
        Glyph.Storage.scheduleMeta(S);
      }
      Glyph.RichEditor.setTextColor(color);
    } else if (isMd() && els.ed.selectionStart !== els.ed.selectionEnd) {
      if (color) Glyph.CodeEditor.wrapSelection(`<span style="color:${color}">`, '</span>');
    } else {
      S.color = color || '';
      S.colorExplicit = Boolean(color);
      applyViewLayout();
      Glyph.Storage.scheduleMeta(S);
    }
  }
  function applyHighlightColor(color) {
    if (color) {
      lastHighlightColor = color;
      els.hlBar.style.background = color;
    }
    if (isRich()) {
      Glyph.RichEditor.setHighlightColor(color);
    } else if (isMd()) {
      if (color) Glyph.CodeEditor.wrapSelection(`<mark style="background:${color}">`, '</mark>', 'highlighted');
    }
  }

  /* ---------- Central Action Dispatcher (used by Shortcuts, Palette, Toolbar) ---------- */
  function runActionById(actionId) {
    switch (actionId) {
      case 'file.newTab':
      case 'file.newTabAlt':
        createTab();
        return true;
      case 'file.open':
        openFilesDialog();
        return true;
      case 'file.save':
        saveTab();
        return true;
      case 'file.saveAs':
        saveTabAs();
        return true;
      case 'tab.close':
        closeTabById(S.activeId);
        return true;
      case 'tab.reopen':
        reopenClosedTab();
        return true;
      case 'tab.next':
      case 'tab.prev':
        cycleTabByDir(actionId === 'tab.next' ? 1 : -1);
        return true;
      case 'view.commandPalette':
        openPalette();
        return true;
      case 'view.sidebar':
        toggleSidebar();
        return true;
      case 'view.fullscreen':
        toggleFullScreen();
        return true;
      case 'view.zen':
        toggleZenMode();
        return true;
      case 'view.theme':
        toggleTheme();
        return true;
      case 'view.wordWrap':
        setWordWrap(!S.wordWrap);
        return true;
      case 'view.mdCycle':
        if (isPreviewableTab()) {
          const order = ['source', 'split', 'preview'];
          setMdView(order[(order.indexOf(currentMdView()) + 1) % order.length]);
          return true;
        }
        if (isRich()) {
          Glyph.RichEditor.pastePlainNext();
          return false; // allow native paste to continue if Ctrl+Shift+V
        }
        return false;
      case 'view.zoomIn':
        setZoom((S.zoom || 100) + 10);
        return true;
      case 'view.zoomOut':
        setZoom((S.zoom || 100) - 10);
        return true;
      case 'view.zoomReset':
        setZoom(100);
        return true;
      case 'edit.find':
        if (isExcel() && Glyph.ExcelView && Glyph.ExcelView.openFind) {
          Glyph.ExcelView.openFind();
          return true;
        }
        Glyph.Find.open(false);
        return true;
      case 'edit.replace':
        if (isExcel() && Glyph.ExcelView && Glyph.ExcelView.openFind) {
          Glyph.ExcelView.openFind();
          return true;
        }
        Glyph.Find.open(true);
        return true;
      case 'edit.searchAll':
        openSearchAllTabs();
        return true;
      case 'edit.findNext':
        Glyph.Find.navigate(1);
        return true;
      case 'edit.findPrev':
        Glyph.Find.navigate(-1);
        return true;
      case 'edit.goToLine':
        openGoToLine();
        return true;
      case 'edit.toggleBookmark':
        toggleBookmarkAction();
        return true;
      case 'edit.nextBookmark':
        nextBookmarkAction();
        return true;
      case 'edit.prevBookmark':
        prevBookmarkAction();
        return true;
      case 'edit.fold':
        if (!isRich() && !isTracker()) {
          if (!S.codeFolding) setCodeFolding(true);
          if (!Glyph.CodeEditor.foldAtCursor()) Glyph.UI.toast('No foldable block at cursor', 'info');
          return true;
        }
        return false;
      case 'edit.unfold':
        if (!isRich() && !isTracker()) {
          if (!Glyph.CodeEditor.unfoldAtCursor()) Glyph.CodeEditor.unfoldAll();
          return true;
        }
        return false;
      case 'edit.comment':
        if (!isRich() && !isTracker()) {
          Glyph.CodeEditor.toggleComment(curTab().type);
          return true;
        }
        return false;
      case 'edit.deleteLine':
        if (isRich()) {
          Glyph.RichEditor.deleteLine();
          return true;
        }
        if (!isTracker()) {
          Glyph.CodeEditor.deleteLine();
          return true;
        }
        return false;
      case 'edit.selectLine':
        if (!isRich() && !isTracker()) {
          Glyph.CodeEditor.selectLine();
          return true;
        }
        return false;
      case 'edit.duplicate':
        if (!isRich() && !isTracker()) {
          Glyph.CodeEditor.duplicateSelectionOrLine();
          return true;
        }
        return false;
      case 'edit.formatJson':
        formatJsonAction(false);
        return true;
      case 'edit.formatSql':
        formatSqlAction();
        return true;
      case 'edit.singleLineSql':
        singleLineSqlAction();
        return true;
      case 'edit.timestamp':
        insertTimestamp();
        return true;
      case 'edit.emoji':
        openEmojiPickerAt(null);
        return true;
      case 'ai.refine':
        openAiRefine();
        return true;
      case 'ai.summarize':
        openAiSummary();
        return true;
      case 'tools.diff':
        openDiffChecker();
        return true;
      case 'tools.stickyNotes':
        openStickyNotes();
        return true;
      case 'tools.schedule':
        openScheduleEvents();
        return true;
      case 'tools.clipboardRing':
        openClipboardRing();
        return true;
      case 'tools.quickCapture':
        if (global.api && typeof global.api.openQuickCapture === 'function') global.api.openQuickCapture();
        return true;
      case 'edit.smartPaste':
        runSmartPaste('clean');
        return true;
      case 'format.bold':
        if (isMd() || isRich()) { applyBold(); return true; }
        return false;
      case 'format.italic':
        if (isMd() || isRich()) { applyItalic(); return true; }
        return false;
      case 'format.underline':
        if (isMd() || isRich()) { applyUnderline(); return true; }
        return false;
      case 'format.strike':
        if (isMd() || isRich()) { applyStrike(); return true; }
        return false;
      case 'help.shortcuts':
        openShortcutsEditor();
        return true;
      default:
        return false;
    }
  }

  function openDiffChecker(initialLeftTabId, initialRightTabId) {
    // Sync current active editor content into state before diffing
    const active = curTab();
    if (active) {
      if (active.type === 'text') active.content = els.rt.innerHTML;
      else if (active.type !== 'tracker') active.content = Glyph.CodeEditor.getUnfoldedValue();
    }
    Glyph.Diff.openModal({
      tabs: S.tabs,
      activeTabId: S.activeId,
      initialLeftTabId: initialLeftTabId || S.activeId,
      initialRightTabId: initialRightTabId || '',
      onOpenNewTab: (name, patchText) => {
        createTab({ name, type: 'plain', content: patchText });
      },
      onApplyToTab: (tabId, newText) => {
        const target = S.tabs.find((x) => x.id === tabId);
        if (!target || target.type === 'tracker') return false;
        const normalized = normalizeLf(newText);
        if (target.type === 'text') {
          target.content = Glyph.RichEditor.plainTextToHtml(normalized);
          if (target.id === S.activeId) {
            els.rt.innerHTML = target.content;
            Glyph.RichEditor.upgradeDom(els.rt);
            Glyph.RichEditor.normalizeDefaultColors(els.rt);
          }
        } else {
          target.content = normalized;
          if (target.id === S.activeId) {
            Glyph.CodeEditor.replaceRange(0, els.ed.value.length, normalized, 0, 0, { focus: false });
            Glyph.CodeEditor.paintNow(target.type, [], -1, true);
          } else {
            Glyph.CodeEditor.clearTabHistory(target.id);
          }
        }
        target.saved = false;
        renderTabs();
        updateWindowTitle();
        updateStatusBar();
        Glyph.Storage.scheduleDraft(target, S);
        Glyph.UI.toast(`Applied merged changes to "${target.name}"`, 'success');
        return true;
      }
    });
  }

  /* ========================================================================
     v1.0.4 Feature Controllers:
     Read-Only Lock, Split Editing, Global Search, Bookmarks, Filter Lines,
     Bulk Edits, Folding, Whitespace, CSV Mode, Image Paste, Micro-Utilities,
     and Floating Sticky Notes
     ======================================================================== */
  function notifyReadOnlyBlocked() {
    Glyph.UI.toast('Tab is locked Read-Only — click the lock in the status bar to unlock', 'info');
  }

  function applyReadOnlyState() {
    const t = curTab();
    const ro = Boolean(t && t.readOnly);
    if (Glyph.CodeEditor && Glyph.CodeEditor.setReadOnly) Glyph.CodeEditor.setReadOnly(ro);
    if (Glyph.RichEditor && Glyph.RichEditor.setReadOnly) Glyph.RichEditor.setReadOnly(ro);
    if (Glyph.ExcelView && Glyph.ExcelView.setReadOnly) Glyph.ExcelView.setReadOnly(ro);
    if (Glyph.DrawStudio && Glyph.DrawStudio.setReadOnly) Glyph.DrawStudio.setReadOnly(ro);
    if (els.sbReadonly) {
      els.sbReadonly.classList.toggle('locked', ro);
      els.sbReadonly.innerHTML = ro
        ? `${Glyph.Icons.lock}<span>Read-Only</span>`
        : `${Glyph.Icons.unlock}<span>Writable</span>`;
      els.sbReadonly.title = ro
        ? 'Tab is Read-Only — click to unlock editing'
        : 'Tab is Writable — click to lock Read-Only';
    }
  }

  function toggleReadOnlyTab(tabId = S.activeId) {
    const tab = S.tabs.find((x) => x.id === tabId);
    if (!tab) return;
    tab.readOnly = !tab.readOnly;
    if (tab.id === S.activeId) applyReadOnlyState();
    if (tab.id === S.splitTabId) {
      renderSplitPane(tab);
    }
    renderTabs();
    renderSidebar();
    Glyph.Storage.scheduleMeta(S);
    Glyph.UI.toast(tab.readOnly ? `Locked "${tab.name}" as Read-Only` : `Unlocked "${tab.name}" for editing`, 'info');
  }

  function setSqlInsertPair(on, silent = false) {
    S.sqlInsertPair = Boolean(on);
    if (els.btnSqlPair) {
      els.btnSqlPair.classList.toggle('active', S.sqlInsertPair);
      els.btnSqlPair.title = `SQL: Match INSERT Columns & Values (${S.sqlInsertPair ? 'ON' : 'OFF'} — click to toggle)`;
    }
    if (!S.sqlInsertPair) {
      clearSqlInsertPairHighlight();
    } else {
      updateSqlInsertPairHighlight();
    }
    Glyph.Storage.scheduleMeta(S);
    if (!silent) {
      Glyph.UI.toast(`SQL INSERT column ↔ value highlight ${S.sqlInsertPair ? 'enabled' : 'disabled'}`, 'info');
    }
  }

  function setCodeFolding(on) {
    S.codeFolding = Boolean(on);
    if (!S.codeFolding && Glyph.CodeEditor && Glyph.CodeEditor.unfoldAll) {
      Glyph.CodeEditor.unfoldAll();
    }
    Glyph.CodeEditor.invalidateMetrics();
    Glyph.CodeEditor.updateGutter(true);
    Glyph.Storage.scheduleMeta(S);
    Glyph.UI.toast(`Code / Block Folding ${S.codeFolding ? 'enabled' : 'disabled'}`, 'info');
  }

  function setShowWhitespace(on) {
    S.showWhitespace = Boolean(on);
    const t = curTab();
    if (t && t.type !== 'text' && t.type !== 'tracker') {
      const findState = Glyph.Find.getState();
      Glyph.CodeEditor.paintNow(t.type, findState.matches, findState.activeIdx, false, findState.scope);
    }
    Glyph.Storage.scheduleMeta(S);
    Glyph.UI.toast(`Show Whitespace ${S.showWhitespace ? 'enabled' : 'disabled'}`, 'info');
  }

  function setCsvView(mode) {
    S.csvView = mode === 'table' ? 'table' : 'source';
    applyViewLayout();
  }

  /* ---------- Side-by-Side Split Editing of Two Tabs ---------- */
  function renderSplitPane(splitTab) {
    if (!els.splitPane || !splitTab) return;
    if (els.splitTabSelect) {
      els.splitTabSelect.innerHTML = S.tabs
        .filter((x) => x.id !== S.activeId && x.type !== 'tracker')
        .map((x) => `<option value="${esc(x.id)}"${x.id === splitTab.id ? ' selected' : ''}>${esc(x.name)}${x.readOnly ? ' 🔒' : ''}</option>`)
        .join('');
    }
    if (els.splitRoBadge) {
      els.splitRoBadge.classList.toggle('hide', !splitTab.readOnly);
    }
    const isRichSplit = splitTab.type === 'text';
    if (els.splitEd && els.splitRt) {
      els.splitEd.classList.toggle('hide', isRichSplit);
      els.splitRt.classList.toggle('hide', !isRichSplit);
      if (isRichSplit) {
        if (document.activeElement !== els.splitRt) {
          els.splitRt.innerHTML = splitTab.content || '';
        }
        els.splitRt.contentEditable = splitTab.readOnly ? 'false' : 'true';
      } else {
        if (document.activeElement !== els.splitEd) {
          els.splitEd.value = splitTab.content || '';
        }
        els.splitEd.readOnly = Boolean(splitTab.readOnly);
      }
    }
  }

  function openTabToSide(tabId) {
    let targetId = tabId;
    if (!targetId || targetId === S.activeId) {
      const candidate = S.tabs.find((x) => x.id !== S.activeId && x.type !== 'tracker');
      if (candidate) {
        targetId = candidate.id;
      } else {
        const created = createTab({ name: nextUntitledName(), type: 'plain', content: '' });
        // Switch back so original stays on left and newly created scratch opens on right
        const prev = S.tabs.find((x) => x.id !== created.id);
        if (prev) S.activeId = prev.id;
        targetId = created.id;
      }
    }
    const target = S.tabs.find((x) => x.id === targetId);
    if (!target) return;
    if (target.type === 'tracker') {
      Glyph.UI.toast('Select a text, Markdown, or code tab to edit side-by-side', 'info');
      return;
    }
    if (isMd() && currentMdView() === 'split') {
      const t = curTab();
      if (t) t.view = 'source';
    }
    S.splitTabId = target.id;
    renderAll();
    Glyph.UI.toast(`Editing "${target.name}" side-by-side`, 'info');
  }

  function closeSplitPane() {
    if (!S.splitTabId) return;
    S.splitTabId = null;
    applyViewLayout();
    Glyph.CodeEditor.syncOverlayBox();
    Glyph.CodeEditor.updateGutter(true);
  }

  function swapSplitTabs() {
    if (!S.splitTabId) return;
    const leftId = S.activeId;
    const rightId = S.splitTabId;
    if (!S.tabs.some((x) => x.id === rightId)) return;
    captureCurrentTabCursor();
    S.activeId = rightId;
    S.splitTabId = leftId;
    renderAll();
  }

  /* ---------- Search & Replace Across All Open Tabs (Ctrl+Shift+F) ---------- */
  function openSearchAllTabs() {
    const active = curTab();
    if (active) {
      if (active.type === 'text') active.content = els.rt.innerHTML;
      else if (active.type !== 'tracker') active.content = Glyph.CodeEditor.getUnfoldedValue();
    }
    let initialQuery = '';
    if (active && active.type !== 'text' && active.type !== 'tracker' && els.ed.selectionEnd > els.ed.selectionStart) {
      const sel = els.ed.value.slice(els.ed.selectionStart, els.ed.selectionEnd);
      if (sel && !sel.includes('\n') && sel.length <= 80) initialQuery = sel;
    }
    if (!Glyph.GlobalSearch) return;
    Glyph.GlobalSearch.openModal({
      tabs: S.tabs,
      activeId: S.activeId,
      edEl: els.ed,
      rtEl: els.rt,
      initialQuery,
      onJump(tabId, hit) {
        const target = S.tabs.find((x) => x.id === tabId);
        if (!target || !hit) return;
        if (S.activeId !== tabId) switchTab(tabId);
        if (target.type !== 'text' && target.type !== 'tracker') {
          if (Glyph.CodeEditor.hasActiveFolds()) Glyph.CodeEditor.unfoldAll();
          els.ed.focus();
          Glyph.CodeEditor.scrollMatchToCenter(hit.start, hit.end, true);
          updateCursorPosOnly();
        }
      },
      onReplaceTabs({ re, rep, regex, tabs: targetTabs }) {
        let updatedTabs = 0;
        let skippedRo = 0;
        for (const target of targetTabs || []) {
          if (!target || target.type === 'tracker') continue;
          if (target.readOnly) { skippedRo++; continue; }
          const srcText = target.type === 'text'
            ? (target.id === S.activeId ? (els.rt.innerText || els.rt.textContent || '') : (() => { const d = document.createElement('div'); d.innerHTML = target.content || ''; return d.innerText || d.textContent || ''; })())
            : (target.id === S.activeId ? Glyph.CodeEditor.getUnfoldedValue() : String(target.content || ''));
          const r = new RegExp(re.source, re.flags);
          const nextText = regex ? srcText.replace(r, rep) : srcText.replace(r, () => rep);
          if (nextText === srcText) continue;
          const normalized = normalizeLf(nextText);
          if (target.type === 'text') {
            target.content = Glyph.RichEditor.plainTextToHtml(normalized);
            if (target.id === S.activeId) {
              els.rt.innerHTML = target.content;
              Glyph.RichEditor.upgradeDom(els.rt);
            }
          } else {
            target.content = normalized;
            if (target.id === S.activeId) {
              if (Glyph.CodeEditor.hasActiveFolds()) Glyph.CodeEditor.unfoldAll();
              Glyph.CodeEditor.replaceRange(0, els.ed.value.length, normalized, 0, 0, { focus: false });
              Glyph.CodeEditor.paintNow(target.type, [], -1, true);
            } else {
              Glyph.CodeEditor.clearTabHistory(target.id);
            }
          }
          target.saved = false;
          if (target.id === S.splitTabId) renderSplitPane(target);
          Glyph.Storage.scheduleDraft(target, S);
          updatedTabs++;
        }
        renderTabs();
        updateWindowTitle();
        const roNote = skippedRo ? ` (${skippedRo} Read-Only skipped)` : '';
        Glyph.UI.toast(`Replaced across ${updatedTabs} tab${updatedTabs === 1 ? '' : 's'}${roNote}`, 'success');
        return updatedTabs > 0;
      }
    });
  }

  /* ---------- Line Bookmarks & Log Extraction ---------- */
  function toggleBookmarkAction() {
    if (isRich() || isTracker()) {
      Glyph.UI.toast('Line Bookmarks work in Code, Markdown, CSV, and Plain Text modes', 'info');
      return;
    }
    const added = Glyph.CodeEditor.toggleBookmark();
    const pos = Glyph.CodeEditor.getCursorLineCol();
    Glyph.UI.toast(added ? `Bookmarked line ${pos.line}` : `Removed bookmark on line ${pos.line}`, 'info');
  }

  function nextBookmarkAction() {
    if (isRich() || isTracker()) return;
    const ln = Glyph.CodeEditor.nextBookmark();
    if (ln < 0) Glyph.UI.toast('No bookmarked lines in this tab (press Ctrl+F2 to bookmark)', 'info');
    else updateCursorPosOnly();
  }

  function prevBookmarkAction() {
    if (isRich() || isTracker()) return;
    const ln = Glyph.CodeEditor.prevBookmark();
    if (ln < 0) Glyph.UI.toast('No bookmarked lines in this tab (press Ctrl+F2 to bookmark)', 'info');
    else updateCursorPosOnly();
  }

  function copyBookmarkedAction(keepBookmarked = true) {
    if (isRich() || isTracker()) return;
    const txt = Glyph.CodeEditor.getBookmarkedText(keepBookmarked);
    if (!txt) {
      Glyph.UI.toast('No matching bookmarked lines', 'info');
      return;
    }
    if (global.api && global.api.clipboardWrite) global.api.clipboardWrite(txt);
    else navigator.clipboard?.writeText(txt).catch(() => {});
    Glyph.UI.toast(`Copied ${txt.split('\n').length} ${keepBookmarked ? 'bookmarked' : 'unbookmarked'} lines`, 'success');
  }

  function extractBookmarkedAction(keepBookmarked = true) {
    if (isRich() || isTracker()) return;
    const txt = Glyph.CodeEditor.getBookmarkedText(keepBookmarked);
    if (!txt) {
      Glyph.UI.toast('No matching bookmarked lines to extract', 'info');
      return;
    }
    const cur = curTab();
    createTab({
      name: `${(cur && cur.name) || 'Lines'} (${keepBookmarked ? 'bookmarked' : 'unbookmarked'}).txt`,
      type: cur && cur.type !== 'text' && cur.type !== 'tracker' ? cur.type : 'plain',
      content: txt,
      saved: false
    });
    Glyph.UI.toast(`Extracted ${txt.split('\n').length} lines to new tab`, 'success');
  }

  function deleteBookmarkedAction(deleteBookmarked = true) {
    if (isRich() || isTracker()) return;
    const n = Glyph.CodeEditor.deleteBookmarkedLines(deleteBookmarked);
    if (!n) Glyph.UI.toast('No bookmarked lines to delete', 'info');
    else Glyph.UI.toast(`Deleted ${n} ${deleteBookmarked ? 'bookmarked' : 'unbookmarked'} line${n === 1 ? '' : 's'}`, 'success');
  }

  function openFilterLinesAction() {
    const t = curTab();
    if (!t || t.type === 'tracker') return;
    const src = t.type === 'text' ? (els.rt.innerText || els.rt.textContent || '') : Glyph.CodeEditor.getUnfoldedValue();
    Glyph.Utils.openFilterLinesModal((opts) => {
      try {
        const res = Glyph.Utils.filterLines(src, opts.query, opts);
        if (!res.count) {
          Glyph.UI.toast('No lines matched that filter', 'info');
          return;
        }
        createTab({
          name: `Filtered (${opts.invert ? 'exclude ' : ''}${opts.query.slice(0, 18)}).txt`,
          type: t.type !== 'text' && t.type !== 'tracker' ? t.type : 'plain',
          content: res.text,
          saved: false
        });
        Glyph.UI.toast(`Extracted ${res.count} line${res.count === 1 ? '' : 's'} to new tab`, 'success');
      } catch (err) {
        Glyph.UI.toast('Invalid filter pattern: ' + (err && err.message ? err.message : ''), 'error');
      }
    });
  }

  function openPrefixSuffixAction() {
    const t = curTab();
    if (!t || t.type === 'tracker') return;
    if (t.readOnly) { notifyReadOnlyBlocked(); return; }
    const hasSel = t.type !== 'text' && els.ed.selectionEnd > els.ed.selectionStart;
    const sample = t.type === 'text'
      ? (els.rt.innerText || '').slice(0, 800)
      : (hasSel ? els.ed.value.slice(els.ed.selectionStart, els.ed.selectionEnd) : els.ed.value.slice(0, 800));
    Glyph.Utils.openPrefixSuffixModal(sample, (transformFn) => {
      transformSelectionOrDoc(transformFn, 'Added prefix / suffix to lines');
    });
  }

  /* ---------- Built-in Micro-Utilities Dispatcher ---------- */
  async function runMicroUtility(kind) {
    const t = curTab();
    if (!Glyph.Utils) return;
    if (kind === 'urlEncode') return transformSelectionOrDoc(Glyph.Utils.urlEncode, 'URL encoded');
    if (kind === 'urlDecode') return transformSelectionOrDoc(Glyph.Utils.urlDecode, 'URL decoded');
    if (kind === 'htmlEncode') return transformSelectionOrDoc(Glyph.Utils.htmlEncode, 'HTML entities encoded');
    if (kind === 'htmlDecode') return transformSelectionOrDoc(Glyph.Utils.htmlDecode, 'HTML entities decoded');
    if (kind === 'uuid') {
      if (t && t.readOnly) { notifyReadOnlyBlocked(); return; }
      const id = Glyph.Utils.generateUuidV4();
      insertTextIntoTarget(captureEditTarget(), id);
      Glyph.UI.toast(`Inserted UUID: ${id}`, 'success');
      return;
    }
    if (kind === 'epoch') {
      const sel = !isRich() && !isTracker() && els.ed.selectionEnd > els.ed.selectionStart
        ? els.ed.value.slice(els.ed.selectionStart, els.ed.selectionEnd).trim()
        : '';
      Glyph.Utils.openEpochModal(sel, (txt) => {
        if (t && t.readOnly) { notifyReadOnlyBlocked(); return; }
        insertTextIntoTarget(captureEditTarget(), txt);
      });
      return;
    }
    if (kind === 'jwt') {
      const sel = !isRich() && !isTracker() && els.ed.selectionEnd > els.ed.selectionStart
        ? els.ed.value.slice(els.ed.selectionStart, els.ed.selectionEnd).trim()
        : (t && t.type !== 'text' && t.type !== 'tracker' ? els.ed.value.trim() : '');
      Glyph.Utils.openJwtModal(sel.includes('.') ? sel : '');
      return;
    }
    if (kind === 'jsonToYaml') return transformSelectionOrDoc(Glyph.Utils.jsonToYaml, 'Converted JSON → YAML');
    if (kind === 'yamlToJson') return transformSelectionOrDoc(Glyph.Utils.yamlToJson, 'Converted YAML → JSON');
    if (kind === 'csvToMd') return transformSelectionOrDoc(Glyph.Utils.csvToMarkdownTable, 'Converted CSV/TSV → Markdown Table');
    if (kind === 'joinLines') return transformSelectionOrDoc((s) => Glyph.Utils.joinLines(s, ', '), 'Joined lines with comma');
    if (kind === 'sqlIn') return transformSelectionOrDoc((s) => Glyph.Utils.formatLinesAsSqlIn(s, 'auto'), 'Formatted as SQL IN (...)');
    if (kind === 'prefixSuffix') return openPrefixSuffixAction();
    if (kind === 'sha256') {
      const src =
        t && t.type === 'text'
          ? (global.getSelection()?.toString() || els.rt.innerText || '')
          : t && t.type !== 'tracker'
            ? (els.ed.selectionEnd > els.ed.selectionStart ? els.ed.value.slice(els.ed.selectionStart, els.ed.selectionEnd) : Glyph.CodeEditor.getUnfoldedValue())
            : '';
      try {
        const hash = await Glyph.Utils.sha256Hex(src);
        if (global.api && global.api.clipboardWrite) global.api.clipboardWrite(hash);
        else navigator.clipboard?.writeText(hash).catch(() => {});
        Glyph.UI.toast(`SHA-256 copied: ${hash.slice(0, 20)}…`, 'success');
      } catch (err) {
        Glyph.UI.toast('SHA-256 failed: ' + (err && err.message ? err.message : 'Unavailable'), 'error');
      }
    }
  }

  /* ---------- Markdown Clipboard Image Paste ---------- */
  function handleMarkdownImagePaste(file) {
    const t = curTab();
    if (!t || t.type !== 'md' || t.readOnly || !file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      let targetRef = dataUrl;
      if (global.api && typeof global.api.savePastedImage === 'function') {
        const res = await global.api.savePastedImage({ dataUrl, docPath: t.path || '' });
        if (res && res.ok) {
          targetRef = res.fileUrl || res.relativePath || dataUrl;
        }
      }
      const mdImg = `![pasted-image](${targetRef})`;
      const s = els.ed.selectionStart || 0;
      const e = els.ed.selectionEnd || s;
      Glyph.CodeEditor.replaceRange(s, e, mdImg, s + mdImg.length, s + mdImg.length);
      Glyph.UI.toast('Pasted image into Markdown', 'success');
    };
    reader.readAsDataURL(file);
  }

  /* ---------- Floating Always-on-Top Sticky Notes & Schedule Launcher ---------- */
  function openStickyNotes(mode = 'card') {
    if (global.api && global.api.sticky && typeof global.api.sticky.open === 'function') {
      global.api.sticky.open({ mode });
    } else {
      Glyph.UI.toast('Floating Sticky Notes runs in the Glyph desktop app', 'info');
    }
  }

  function openScheduleEvents(opts = {}) {
    if (Glyph.Schedule && typeof Glyph.Schedule.openModal === 'function') {
      Glyph.Schedule.openModal(opts);
    }
  }

  function openShortcutsEditor() {
    Glyph.UI.openShortcutsModal(() => {
      S.customShortcuts = Glyph.Shortcuts.exportCustom();
      syncShortcutTooltips();
      Glyph.Storage.scheduleMeta(S);
    });
  }

  /* ---------- Command Palette Registry ---------- */
  function openPalette() {
    const cmds = [
      { category: 'File', label: 'New Tab', shortcut: scLabel('file.newTab'), run: () => createTab() },
      { category: 'File', label: 'New TODO Tracker Tab', keywords: 'tracker todo board table tasks', run: () => createTrackerTab() },
      { category: 'File', label: 'New Excel Sheet (.xlsx)', keywords: 'excel xlsx spreadsheet table sheet grid', run: () => createExcelTab() },
      { category: 'File', label: 'New Draw & Charts Canvas (.gdraw)', keywords: 'draw sketch shapes chart bar graph pie canvas', run: () => createDrawTab() },
      { category: 'Security', label: 'Encrypt / Protect Current File with Password or PIN…', keywords: 'encrypt password pin lock secure vault protect aes', run: () => openFileSecurity() },
      { category: 'Tools', label: 'Rich Text Custom Shortcuts & Snippets…', keywords: 'rich text shortcuts snippets beta quick insert', run: () => openRichShortcutsManager() },
      { category: 'Tools', label: 'Live Sync / Share Plain Text, Markdown, Draw or Tracker…', keywords: 'shared tracker file note plain text markdown md draw sync firebase realtime collaborate room code qr mobile', run: () => openSharedTrackerModal(isLiveSyncableTab(curTab()) ? 'share' : 'join') },
      { category: 'Tools', label: 'Quick Capture Spotlight…', shortcut: scLabel('tools.quickCapture') || 'Ctrl+Shift+Space', keywords: 'quick capture inbox daily note sticky task global hotkey', run: () => global.api?.openQuickCapture?.() },
      { category: 'Tools', label: 'Clipboard Ring / Paste Stack…', shortcut: scLabel('tools.clipboardRing') || 'Ctrl+Shift+V', keywords: 'clipboard history paste stack ring snippets recent', run: openClipboardRing },
      { category: 'Tools', label: 'Smart Paste Auto-Clean', shortcut: scLabel('edit.smartPaste') || 'Ctrl+Alt+V', keywords: 'smart paste clean strip html formatting markdown table', run: () => runSmartPaste('clean') },
      { category: 'Tools', label: 'Smart Paste as Markdown Table', keywords: 'paste table excel csv html markdown', run: () => runSmartPaste('md-table') },
      { category: 'Tools', label: 'Instant Format Converter (CSV / Excel / Markdown / JSON)…', keywords: 'convert table csv excel markdown json format', run: openFormatConverter },
      { category: 'Tools', label: 'Schedule Events, Calendar & Reminders…', shortcut: scLabel('tools.schedule'), keywords: 'calendar schedule reminder event alarm notification tray', run: () => openScheduleEvents() },
      ...(S.betaTemplate ? [
        { category: 'File', label: 'BETA Template…', keywords: 'beta template release notes git log rich text', run: openBetaTemplate },
        { category: 'File', label: 'BETA Template Settings…', keywords: 'beta template settings colors name mapper', run: () => openBetaTemplateSettings() }
      ] : []),
      { category: 'File', label: 'Open File(s)…', shortcut: scLabel('file.open'), run: openFilesDialog },
      { category: 'File', label: 'Save', shortcut: scLabel('file.save'), run: () => saveTab() },
      { category: 'File', label: 'Save As…', shortcut: scLabel('file.saveAs'), run: () => saveTabAs() },
      { category: 'File', label: 'Close Current Tab', shortcut: scLabel('tab.close'), run: () => closeTabById(S.activeId) },
      { category: 'File', label: 'Close Other Tabs…', run: () => closeOtherTabs(S.activeId) },
      { category: 'File', label: 'Reopen Recently Closed Tab', shortcut: scLabel('tab.reopen'), run: reopenClosedTab },
      { category: 'File', label: 'Duplicate Current Tab', run: () => duplicateTab(S.activeId) },
      { category: 'File', label: 'Rename Current Tab', run: () => startInlineRename(S.activeId) },
      { category: 'File', label: 'Export as Standalone HTML…', run: exportCurrentAsHtml },
      { category: 'File', label: 'Export / Print as PDF…', run: exportCurrentAsPdf },

      { category: 'Edit', label: 'Find', shortcut: scLabel('edit.find'), run: () => runActionById('edit.find') },
      { category: 'Edit', label: 'Find and Replace', shortcut: scLabel('edit.replace'), run: () => runActionById('edit.replace') },
      { category: 'Edit', label: 'Search & Replace Across All Open Tabs…', shortcut: scLabel('edit.searchAll'), keywords: 'global search all tabs grep find files', run: openSearchAllTabs },
      { category: 'Edit', label: 'Filter / Extract Matching Lines to New Tab…', keywords: 'grep log extract lines filter', run: openFilterLinesAction },
      { category: 'Edit', label: 'Go to Line…', shortcut: scLabel('edit.goToLine'), run: openGoToLine },
      { category: 'Bookmarks', label: 'Toggle Line Bookmark', shortcut: scLabel('edit.toggleBookmark'), keywords: 'bookmark mark line', run: toggleBookmarkAction },
      { category: 'Bookmarks', label: 'Next Line Bookmark', shortcut: scLabel('edit.nextBookmark'), run: nextBookmarkAction },
      { category: 'Bookmarks', label: 'Previous Line Bookmark', shortcut: scLabel('edit.prevBookmark'), run: prevBookmarkAction },
      { category: 'Bookmarks', label: 'Copy Bookmarked Lines', run: () => copyBookmarkedAction(true) },
      { category: 'Bookmarks', label: 'Extract Bookmarked Lines to New Tab', run: () => extractBookmarkedAction(true) },
      { category: 'Bookmarks', label: 'Extract Unbookmarked Lines to New Tab', run: () => extractBookmarkedAction(false) },
      { category: 'Bookmarks', label: 'Delete Bookmarked Lines', run: () => deleteBookmarkedAction(true) },
      { category: 'Bookmarks', label: 'Delete Unbookmarked Lines', run: () => deleteBookmarkedAction(false) },
      { category: 'Bookmarks', label: 'Clear All Bookmarks', run: () => { Glyph.CodeEditor.clearBookmarks(); Glyph.UI.toast('Cleared bookmarks', 'info'); } },
      { category: 'Edit', label: 'Add Prefix / Suffix to Every Line…', keywords: 'bulk column prepend append lines', run: openPrefixSuffixAction },
      { category: 'Edit', label: 'Join Selected Lines (Comma)', keywords: 'bulk merge single line join', run: () => runMicroUtility('joinLines') },
      { category: 'Edit', label: 'Format Lines as SQL IN (…)', keywords: 'sql in list quotes bulk column', run: () => runMicroUtility('sqlIn') },
      { category: 'Edit', label: 'SQL: Toggle INSERT Column ↔ Value Highlight', keywords: 'sql insert column value match highlight pair', run: () => setSqlInsertPair(!(S.sqlInsertPair !== false)) },
      { category: 'Folding', label: 'Fold Current Code / Block', shortcut: scLabel('edit.fold'), keywords: 'collapse block fold', run: () => runActionById('edit.fold') },
      { category: 'Folding', label: 'Unfold Current Code / Block', shortcut: scLabel('edit.unfold'), keywords: 'expand block unfold', run: () => runActionById('edit.unfold') },
      { category: 'Folding', label: 'Fold All Blocks', keywords: 'collapse all blocks', run: () => { if (!S.codeFolding) setCodeFolding(true); const n = Glyph.CodeEditor.foldAll(); Glyph.UI.toast(n ? `Folded ${n} block${n === 1 ? '' : 's'}` : 'No foldable blocks found', 'info'); } },
      { category: 'Folding', label: 'Unfold All Blocks', keywords: 'expand all blocks', run: () => { Glyph.CodeEditor.unfoldAll(); Glyph.UI.toast('Unfolded all blocks', 'info'); } },
      { category: 'Tabs', label: 'Split Edit Tab Side-by-Side', keywords: 'split view two tabs side by side dual pane', run: () => openTabToSide() },
      { category: 'Tabs', label: 'Close Side-by-Side Split Editor', run: closeSplitPane },
      { category: 'Tabs', label: 'Toggle Read-Only Lock for Current Tab', keywords: 'lock unlock readonly protect log', run: () => toggleReadOnlyTab(S.activeId) },
      { category: 'Tools', label: 'Open Floating Sticky Notes (Always on Top)', shortcut: scLabel('tools.stickyNotes'), keywords: 'sticky note floating pin always on top orb widget', run: () => openStickyNotes('card') },
      { category: 'Utilities', label: 'URL Encode', keywords: 'percent encode uri', run: () => runMicroUtility('urlEncode') },
      { category: 'Utilities', label: 'URL Decode', keywords: 'percent decode uri', run: () => runMicroUtility('urlDecode') },
      { category: 'Utilities', label: 'HTML Entities Encode', run: () => runMicroUtility('htmlEncode') },
      { category: 'Utilities', label: 'HTML Entities Decode', run: () => runMicroUtility('htmlDecode') },
      { category: 'Utilities', label: 'Insert Random UUID v4', keywords: 'guid uuid id generate', run: () => runMicroUtility('uuid') },
      { category: 'Utilities', label: 'Epoch Timestamp ↔ Human Date Converter…', keywords: 'unix time timestamp date convert', run: () => runMicroUtility('epoch') },
      { category: 'Utilities', label: 'JWT Token Inspector (Offline)…', keywords: 'jwt decode header payload token expiry', run: () => runMicroUtility('jwt') },
      { category: 'Utilities', label: 'Convert JSON → YAML', keywords: 'yaml json convert', run: () => runMicroUtility('jsonToYaml') },
      { category: 'Utilities', label: 'Convert YAML → JSON', keywords: 'yaml json convert', run: () => runMicroUtility('yamlToJson') },
      { category: 'Utilities', label: 'Convert CSV / TSV → Markdown Table', keywords: 'csv tsv markdown table convert', run: () => runMicroUtility('csvToMd') },
      { category: 'Utilities', label: 'Compute SHA-256 Hash (Copy to Clipboard)', keywords: 'sha256 hash checksum digest', run: () => runMicroUtility('sha256') },
      { category: 'Edit', label: 'Delete Line', shortcut: scLabel('edit.deleteLine'), keywords: 'remove line ctrl+d', run: () => runActionById('edit.deleteLine') },
      { category: 'Edit', label: 'Select Line', shortcut: scLabel('edit.selectLine'), run: () => runActionById('edit.selectLine') },
      { category: 'Edit', label: 'Toggle Line Comment', shortcut: scLabel('edit.comment'), run: () => !isRich() && !isTracker() && Glyph.CodeEditor.toggleComment(curTab().type) },
      { category: 'Edit', label: 'Format JSON (Pretty Print)', shortcut: scLabel('edit.formatJson'), keywords: 'beautify json', run: () => formatJsonAction(false) },
      { category: 'Edit', label: 'Minify JSON', keywords: 'compact json', run: () => formatJsonAction(true) },
      { category: 'Edit', label: 'Format SQL Query', shortcut: scLabel('edit.formatSql'), keywords: 'beautify pretty sql', run: formatSqlAction },
      { category: 'Edit', label: 'SQL: Make Each Query Single Line', shortcut: scLabel('edit.singleLineSql'), keywords: 'minify compact single line oneline sql', run: singleLineSqlAction },
      { category: 'Edit', label: 'Format HTML / XML', keywords: 'beautify xml', run: formatHtmlXmlAction },
      { category: 'Format', label: 'Insert Poll (WhatsApp Style)', keywords: 'poll checklist vote group rich', run: () => { if (isRich()) Glyph.RichEditor.insertPoll(); else if (isMd()) insertMarkdownPoll(); else Glyph.UI.toast('Switch to Rich Text or Markdown to insert a Poll', 'info'); } },
      { category: 'Format', label: 'Insert Table…', keywords: 'table grid rows columns spreadsheet rich markdown', run: () => openTablePickerPopover(els.btnTable) },
      { category: 'Edit', label: 'Convert to UPPERCASE', run: () => transformSelectionOrDoc((s) => convertCaseString(s, 'upper'), 'Converted to UPPERCASE') },
      { category: 'Edit', label: 'Convert to lowercase', run: () => transformSelectionOrDoc((s) => convertCaseString(s, 'lower'), 'Converted to lowercase') },
      { category: 'Edit', label: 'Convert to Title Case', run: () => transformSelectionOrDoc((s) => convertCaseString(s, 'title'), 'Converted to Title Case') },
      { category: 'Edit', label: 'Convert to Sentence case', run: () => transformSelectionOrDoc((s) => convertCaseString(s, 'sentence'), 'Converted to Sentence case') },
      { category: 'Edit', label: 'Convert to camelCase', run: () => transformSelectionOrDoc((s) => convertCaseString(s, 'camel'), 'Converted to camelCase') },
      { category: 'Edit', label: 'Convert to snake_case', run: () => transformSelectionOrDoc((s) => convertCaseString(s, 'snake'), 'Converted to snake_case') },
      { category: 'Edit', label: 'Convert to kebab-case', run: () => transformSelectionOrDoc((s) => convertCaseString(s, 'kebab'), 'Converted to kebab-case') },
      { category: 'Edit', label: 'Insert Emoji…', shortcut: scLabel('edit.emoji'), keywords: 'smiley icon symbol', run: () => openEmojiPickerAt(null) },
      { category: 'AI', label: 'AI Refine Text (Google Gemini)…', shortcut: scLabel('ai.refine'), keywords: 'gemini polish grammar rewrite improve', run: () => openAiRefine() },
      { category: 'AI', label: 'AI Summarize Document (Google Gemini)…', shortcut: scLabel('ai.summarize'), keywords: 'gemini summary tldr bullets takeaways', run: () => openAiSummary() },
      { category: 'Tools', label: 'Diff Checker — Side-by-Side Compare…', shortcut: scLabel('tools.diff'), keywords: 'diff compare side by side changes additions deletions patch', run: () => openDiffChecker() },
      { category: 'AI', label: 'Configure Google Gemini Free API Key…', keywords: 'ai key settings model', run: () => Glyph.AI.openAiSettingsModal() },
      { category: 'Help', label: 'Check for Updates (GitHub Releases)…', keywords: 'update upgrade deb apt version', run: openUpdateChecker },
      { category: 'Edit', label: 'Sort Lines (A → Z)', run: () => transformSelectionOrDoc((s) => s.split('\n').sort((a, b) => a.localeCompare(b)).join('\n'), 'Lines sorted A → Z') },
      { category: 'Edit', label: 'Sort Lines (Z → A)', run: () => transformSelectionOrDoc((s) => s.split('\n').sort((a, b) => b.localeCompare(a)).join('\n'), 'Lines sorted Z → A') },
      { category: 'Edit', label: 'Remove Duplicate Lines', run: () => transformSelectionOrDoc((s) => [...new Set(s.split('\n'))].join('\n'), 'Duplicate lines removed') },
      { category: 'Edit', label: 'Trim Trailing Whitespace', run: () => transformSelectionOrDoc((s) => s.split('\n').map((l) => l.trimEnd()).join('\n'), 'Trailing spaces trimmed') },
      { category: 'Edit', label: 'Base64 Encode', run: () => transformSelectionOrDoc((s) => btoa(unescape(encodeURIComponent(s))), 'Encoded to Base64') },
      { category: 'Edit', label: 'Base64 Decode', run: () => transformSelectionOrDoc((s) => decodeURIComponent(escape(atob(s.trim()))), 'Decoded from Base64') },
      { category: 'Edit', label: 'Insert Date & Time', shortcut: scLabel('edit.timestamp'), run: insertTimestamp },

      { category: 'View', label: 'Toggle Light / Dark Theme', shortcut: scLabel('view.theme'), run: toggleTheme },
      { category: 'View', label: 'Toggle Sidebar (Tabs / Outline / Recent / Bookmarks)', shortcut: scLabel('view.sidebar'), run: toggleSidebar },
      { category: 'View', label: 'Open Documents & Photos Bookmarks', keywords: 'bookmark photo document pdf', run: () => { S.sidebarOpen = true; S.sidebarTab = 'bookmarks'; renderSidebar(); Glyph.Storage.scheduleMeta(S); } },
      { category: 'View', label: 'Toggle Focus / Zen Mode', shortcut: scLabel('view.zen'), run: toggleZenMode },
      { category: 'View', label: 'Toggle Word Wrap', shortcut: scLabel('view.wordWrap'), run: () => setWordWrap(!S.wordWrap) },
      { category: 'View', label: 'Toggle Line Numbers', run: () => setLineNumbers(!S.lineNumbers) },
      { category: 'View', label: 'Toggle Code / Block Folding', keywords: 'fold collapse gutter chevrons', run: () => setCodeFolding(!S.codeFolding) },
      { category: 'View', label: 'Toggle Show Whitespace & Invisible Characters', keywords: 'spaces tabs eol invisibles whitespace', run: () => setShowWhitespace(!S.showWhitespace) },
      { category: 'View', label: 'CSV Mode: Source (Rainbow Columns)', run: () => setCsvView('source') },
      { category: 'View', label: 'CSV Mode: Interactive Table Reading Mode', run: () => setCsvView('table') },
      { category: 'View', label: 'Toggle Spell Checker', keywords: 'spelling dictionary grammar', run: () => setSpellCheck(!(S.spellCheck !== false)) },
      { category: 'View', label: 'Toggle Auto-Suggest (Words, SQL, Terminal, Java)', keywords: 'autocomplete suggest intellisense sql java terminal words', run: () => setAutoSuggest('enabled', !(S.autoSuggest !== false)) },
      { category: 'View', label: 'Markdown / HTML View: Source Only', keywords: 'html viewer preview source', run: () => setMdView('source') },
      { category: 'View', label: 'Markdown / HTML View: Split (Source + Preview)', keywords: 'html viewer split preview', run: () => setMdView('split') },
      { category: 'View', label: 'Markdown / HTML View: Preview Only', keywords: 'html viewer preview render', run: () => setMdView('preview') },
      { category: 'View', label: 'Zoom In', shortcut: scLabel('view.zoomIn'), run: () => setZoom((S.zoom || 100) + 10) },
      { category: 'View', label: 'Zoom Out', shortcut: scLabel('view.zoomOut'), run: () => setZoom((S.zoom || 100) - 10) },
      { category: 'View', label: 'Reset Zoom (100%)', shortcut: scLabel('view.zoomReset'), run: () => setZoom(100) },
      { category: 'Settings', label: 'Customize Syntax Colors & Settings…', run: openSettings },
      { category: 'Settings', label: 'Customize Keyboard Shortcuts…', shortcut: scLabel('help.shortcuts'), keywords: 'keybindings rebind hotkeys', run: openShortcutsEditor }
    ];

    for (const [key, info] of Object.entries(Glyph.Syntax.LANGUAGES)) {
      cmds.push({
        category: 'Language',
        label: `Set Mode: ${info.label}`,
        keywords: `syntax highlight ${key} ${info.badge}`,
        run: () => changeTabType(key)
      });
    }

    for (const th of (Glyph.UI.APP_THEMES || [])) {
      cmds.push({
        category: 'Theme',
        label: `Editor Theme: ${th.name}`,
        keywords: `appearance colors theme ${th.base} ${th.id}`,
        run: () => {
          setAppTheme(th.id);
          Glyph.UI.toast(`Theme: ${th.name}`, 'info');
        }
      });
    }

    for (const pal of Glyph.Syntax.SYNTAX_PALETTES) {
      cmds.push({
        category: 'Syntax',
        label: `Syntax Palette: ${pal.name}`,
        keywords: 'colors theme highlight',
        run: () => {
          S.syntaxTheme = pal.id;
          applyThemeAndPalette();
          Glyph.Storage.scheduleMeta(S);
          Glyph.UI.toast(`Syntax theme: ${pal.name}`, 'info');
        }
      });
    }

    for (const t of S.tabs) {
      cmds.push({
        category: 'Tab',
        label: t.name,
        keywords: t.path || '',
        run: () => switchTab(t.id)
      });
    }

    for (const r of S.recentFiles) {
      cmds.push({
        category: 'Recent',
        label: r.name,
        keywords: r.path,
        run: () => openFileByPath(r.path)
      });
    }

    Glyph.UI.openCommandPalette(cmds);
  }

  /* ---------- Settings & Toggles ---------- */
  function toggleTheme() {
    const nextBase = S.theme === 'dark' ? 'light' : 'dark';
    S.theme = nextBase;
    S.appTheme = nextBase;
    S.customTheme = {};
    applyThemeAndPalette();
    Glyph.Storage.scheduleMeta(S);
  }

  function setAppTheme(themeId) {
    const found = (Glyph.UI.APP_THEMES || []).find((x) => x.id === themeId);
    if (!found) return;
    S.appTheme = found.id;
    S.theme = found.base;
    // Clear previous custom overrides so every pre-defined theme renders its true color combination!
    S.customTheme = {};
    if (found.syntax) {
      S.syntaxTheme = found.syntax;
      S.customSyntax = {};
    }
    applyThemeAndPalette();
    Glyph.Storage.scheduleMeta(S);
  }

  function setAutoSuggest(key, on) {
    const val = Boolean(on);
    if (key === 'enabled' || typeof key === 'boolean') {
      const flag = typeof key === 'boolean' ? key : val;
      S.autoSuggest = flag;
      if (!flag && Glyph.AutoComplete && Glyph.AutoComplete.hidePopup) Glyph.AutoComplete.hidePopup();
      Glyph.UI.toast(`Syntax Auto-Suggest ${flag ? 'enabled' : 'disabled'}`, 'info');
    } else if (key === 'words') {
      S.autoSuggestWords = val;
      if (!val && Glyph.AutoComplete && Glyph.AutoComplete.hideGhost) Glyph.AutoComplete.hideGhost();
      Glyph.UI.toast(`Document word ghost-text ${val ? 'enabled' : 'disabled'}`, 'info');
    } else if (key === 'sql') {
      S.autoSuggestSql = val;
    } else if (key === 'terminal') {
      S.autoSuggestTerminal = val;
    } else if (key === 'java') {
      S.autoSuggestJava = val;
    }
    Glyph.Storage.scheduleMeta(S);
  }

  function setAutoFindOnSelect(on) {
    S.autoFindOnSelect = Boolean(on);
    if (!S.autoFindOnSelect) clearSelectedWordHighlights();
    Glyph.Storage.scheduleMeta(S);
    Glyph.UI.toast(`Selected-word highlight ${S.autoFindOnSelect ? 'enabled' : 'disabled'}`, 'info');
  }

  function setMultiWordSelect(on) {
    S.multiWordSelect = Boolean(on);
    if (!S.multiWordSelect) {
      if (Glyph.CodeEditor.clearMultiSelections) Glyph.CodeEditor.clearMultiSelections();
      if (Glyph.RichEditor.clearMultiSelections) Glyph.RichEditor.clearMultiSelections();
    }
    Glyph.Storage.scheduleMeta(S);
    Glyph.UI.toast(`Multi-word Ctrl+Click selection ${S.multiWordSelect ? 'enabled' : 'disabled'}`, 'info');
  }

  let autoFindSelTimer = 0;

  function clearSelectedWordHighlights() {
    clearTimeout(autoFindSelTimer);
    if (Glyph.CodeEditor && Glyph.CodeEditor.clearWordHighlights) {
      Glyph.CodeEditor.clearWordHighlights();
    }
    try {
      if (global.CSS && global.CSS.highlights) {
        global.CSS.highlights.delete('glyph-word-hl');
      }
    } catch {}
  }

  function highlightRichSelectedWord(word) {
    try {
      if (!global.CSS || !global.CSS.highlights || typeof global.Highlight !== 'function' || !els.rt) return;
      global.CSS.highlights.delete('glyph-word-hl');
      const nodes = [];
      const walker = document.createTreeWalker(els.rt, NodeFilter.SHOW_TEXT);
      let text = '';
      let n;
      while ((n = walker.nextNode())) {
        if (!n.data.length) continue;
        nodes.push({ node: n, offset: text.length, len: n.data.length });
        text += n.data;
      }
      if (!nodes.length) return;
      const locate = (pos) => {
        let lo = 0, hi = nodes.length - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const it = nodes[mid];
          if (pos < it.offset) hi = mid - 1;
          else if (pos >= it.offset + it.len) lo = mid + 1;
          else return [it.node, pos - it.offset];
        }
        const last = nodes[nodes.length - 1];
        return [last.node, last.len];
      };
      const hay = text.toLowerCase();
      const target = word.toLowerCase();
      const nLen = target.length;
      const ranges = [];
      let pos = 0;
      while ((pos = hay.indexOf(target, pos)) !== -1 && ranges.length < 2000) {
        const sLoc = locate(pos);
        const eLoc = locate(pos + nLen - 1);
        const r = document.createRange();
        r.setStart(sLoc[0], sLoc[1]);
        r.setEnd(eLoc[0], eLoc[1] + 1);
        ranges.push(r);
        pos += nLen;
      }
      if (ranges.length >= 1) {
        global.CSS.highlights.set('glyph-word-hl', new global.Highlight(...ranges));
      }
    } catch {}
  }

  let sqlPairTimer = null;
  let activeSqlInsertPair = null;

  function clearSqlInsertPairHighlight() {
    clearTimeout(sqlPairTimer);
    activeSqlInsertPair = null;
    if (Glyph.CodeEditor && Glyph.CodeEditor.clearSqlPairHighlights) {
      Glyph.CodeEditor.clearSqlPairHighlights();
    }
    if (els.sbSqlPair) {
      els.sbSqlPair.classList.add('hide');
      els.sbSqlPair.classList.remove('warn');
      els.sbSqlPair.textContent = '';
    }
  }

  function clipSqlLabel(s, maxLen = 28) {
    const clean = String(s || '').replace(/\s+/g, ' ').trim();
    return clean.length > maxLen ? clean.slice(0, maxLen - 1) + '…' : clean;
  }

  function updateSqlInsertPairHighlight() {
    clearTimeout(sqlPairTimer);
    const t = curTab();
    if (!t || t.type !== 'sql' || S.sqlInsertPair === false || !els.ed) {
      clearSqlInsertPairHighlight();
      return;
    }
    const offset = els.ed.selectionStart || 0;
    const pair = Glyph.Syntax && Glyph.Syntax.findSqlInsertPair
      ? Glyph.Syntax.findSqlInsertPair(els.ed.value, offset)
      : null;
    if (!pair || !pair.marks || !pair.marks.length) {
      clearSqlInsertPairHighlight();
      return;
    }
    activeSqlInsertPair = pair;
    Glyph.CodeEditor.setSqlPairHighlights(pair.marks);
    if (els.sbSqlPair) {
      const colNum = pair.colIndex + 1;
      const colName = pair.colItem ? clipSqlLabel(pair.colItem.text, 24) : '';
      let label = '';
      let title = '';
      if (pair.side === 'value') {
        const valText = pair.valItems[0] ? clipSqlLabel(pair.valItems[0].text, 26) : '';
        if (pair.mismatch || !pair.colItem) {
          label = `SQL #${colNum} · No matching column (only ${pair.totalCols} col${pair.totalCols === 1 ? '' : 's'})`;
          title = `Value #${colNum} exceeds column count (${pair.totalCols})`;
        } else {
          label = `SQL #${colNum} · ${colName} ↔ ${valText || '(empty)'}`;
          title = `Column #${colNum} of ${pair.totalCols} (${pair.colItem.text}) — click to jump to column`;
        }
      } else {
        if (pair.mismatch && !pair.valItems.length) {
          label = `SQL #${colNum} · ${colName} → missing value`;
          title = `No matching value for column "${pair.colItem.text}"`;
        } else if (pair.totalRows > 1) {
          label = `SQL #${colNum} · ${colName} ↔ ${pair.valItems.length}/${pair.totalRows} values${pair.mismatch ? ' (mismatch)' : ''}`;
          title = `Column "${pair.colItem.text}" — click to jump to Row 1 value`;
        } else {
          const valText = pair.valItems[0] ? clipSqlLabel(pair.valItems[0].text, 26) : '';
          label = `SQL #${colNum} · ${colName} ↔ ${valText || '(empty)'}`;
          title = `Column "${pair.colItem.text}" — click to jump to value`;
        }
      }
      els.sbSqlPair.textContent = label;
      els.sbSqlPair.title = title;
      els.sbSqlPair.classList.toggle('warn', Boolean(pair.mismatch));
      els.sbSqlPair.classList.remove('hide');
    }
  }

  function scheduleSqlInsertPairUpdate(delayMs = 20) {
    clearTimeout(sqlPairTimer);
    sqlPairTimer = setTimeout(updateSqlInsertPairHighlight, delayMs);
  }

  /**
   * Highlight all matching occurrences of the currently selected word WITHOUT opening Find!
   * Immediately removes highlights when unselected!
   */
  function maybeAutoFindSelectedWord(e) {
    clearTimeout(autoFindSelTimer);
    if (!S.autoFindOnSelect) {
      clearSelectedWordHighlights();
      return;
    }
    if (e && (e.ctrlKey || e.metaKey) && S.multiWordSelect) return;
    const t = curTab();
    if (!t || t.type === 'tracker') {
      clearSelectedWordHighlights();
      return;
    }
    autoFindSelTimer = setTimeout(() => {
      if (!S.autoFindOnSelect) {
        clearSelectedWordHighlights();
        return;
      }
      if (t.type === 'text') {
        const sel = global.getSelection();
        if (!sel || sel.isCollapsed || !els.rt.contains(sel.anchorNode)) {
          clearSelectedWordHighlights();
          return;
        }
        const word = sel.toString().trim();
        if (!word || word.length < 2 || word.length > 80 || /\s/.test(word)) {
          clearSelectedWordHighlights();
          return;
        }
        highlightRichSelectedWord(word);
        return;
      }

      const s = els.ed.selectionStart || 0;
      const end = els.ed.selectionEnd || 0;
      if (end <= s) {
        clearSelectedWordHighlights();
        return;
      }
      const rawSel = els.ed.value.slice(s, end);
      const word = rawSel.trim();
      if (!word || word.length < 2 || word.length > 80 || /\s/.test(word)) {
        clearSelectedWordHighlights();
        return;
      }
      // Fast occurrence scan (bounded for multi-MB files so selecting a word is always instant!)
      const val = els.ed.value;
      const hay = val.toLowerCase();
      const target = word.toLowerCase();
      const nLen = target.length;
      const hits = [];
      let curIdx = -1;
      let pos = 0;
      while ((pos = hay.indexOf(target, pos)) !== -1 && hits.length < 5000) {
        if (s >= pos && s <= pos + nLen) curIdx = hits.length;
        hits.push({ start: pos, end: pos + nLen });
        pos += nLen;
      }
      Glyph.CodeEditor.setWordHighlights(hits, curIdx);
    }, 35);
  }

  function toggleSidebar() {
    S.sidebarOpen = !S.sidebarOpen;
    renderSidebar();
    if (!isRich() && !isTracker()) Glyph.CodeEditor.syncOverlayBox();
    Glyph.Storage.scheduleMeta(S);
  }

  function setMdView(v) {
    const t = curTab();
    if (!t) return;
    if (v !== 'source' && S.splitTabId) {
      S.splitTabId = null;
    }
    if (t.type === 'html') S.htmlView = v;
    else S.view = v;
    t.view = v;
    applyViewLayout();
    if (Glyph.Find && Glyph.Find.getState().isOpen) {
      Glyph.Find.recompute(false);
    }
    Glyph.Storage.scheduleMeta(S);
  }

  function setWordWrap(on) {
    S.wordWrap = Boolean(on);
    Glyph.CodeEditor.invalidateMetrics();
    applyViewLayout();
    const t = curTab();
    if (t && t.type !== 'text' && t.type !== 'tracker') {
      const findState = Glyph.Find.getState();
      Glyph.CodeEditor.paintNow(t.type, findState.matches, findState.activeIdx, true, findState.scope);
    }
    Glyph.Storage.scheduleMeta(S);
  }

  function setLineNumbers(on) {
    S.lineNumbers = Boolean(on);
    applyViewLayout();
    Glyph.Storage.scheduleMeta(S);
  }

  function applySpellCheck() {
    const enabled = S.spellCheck !== false;
    const t = curTab();
    const proseCodeMode = Boolean(t && (t.type === 'plain' || t.type === 'md'));
    if (els.rt) els.rt.spellcheck = enabled;
    if (els.ed) els.ed.spellcheck = enabled && proseCodeMode;
    if (els.trk) els.trk.spellcheck = enabled;
    if (global.api && global.api.setSpellCheckEnabled) {
      global.api.setSpellCheckEnabled(enabled);
    }
  }

  function setSpellCheck(on) {
    S.spellCheck = Boolean(on);
    applySpellCheck();
    Glyph.Storage.scheduleMeta(S);
    Glyph.UI.toast(`Spell checker ${S.spellCheck ? 'enabled' : 'disabled'}`, 'info');
  }

  function openSettings() {
    Glyph.UI.openSettingsModal(S, {
      setTheme(th) {
        setAppTheme(th === 'light' ? 'light' : 'dark');
      },
      setAppTheme,
      setCustomThemeColor(varName, hex) {
        S.customTheme = S.customTheme || {};
        S.customTheme[varName] = hex;
        applyThemeAndPalette();
        Glyph.Storage.scheduleMeta(S);
      },
      resetCustomTheme() {
        S.customTheme = {};
        applyThemeAndPalette();
        Glyph.Storage.scheduleMeta(S);
      },
      setSyntaxTheme(pal) {
        S.syntaxTheme = pal;
        applyThemeAndPalette();
        Glyph.Storage.scheduleMeta(S);
      },
      setCustomSyntaxToken(varName, hex) {
        S.customSyntax = S.customSyntax || {};
        S.customSyntax[varName] = hex;
        applyThemeAndPalette();
        Glyph.Storage.scheduleMeta(S);
      },
      resetCustomSyntax() {
        S.customSyntax = {};
        applyThemeAndPalette();
        Glyph.Storage.scheduleMeta(S);
      },
      setWordWrap,
      setLineNumbers,
      setCodeFolding,
      setSqlInsertPair,
      setShowWhitespace,
      setBetaTemplate,
      setSpellCheck,
      setAutoSuggest,
      setAutoFindOnSelect,
      setMultiWordSelect,
      setAutoClose(on) {
        S.autoClose = Boolean(on);
        Glyph.Storage.scheduleMeta(S);
      },
      setAutoDisk(on) {
        S.autoDisk = Boolean(on);
        els.sbDiskCheck.checked = S.autoDisk;
        Glyph.Storage.scheduleMeta(S);
      },
      setAutoCheckUpdates(on) {
        S.autoCheckUpdates = Boolean(on);
        Glyph.Storage.scheduleMeta(S);
      },
      openAiSettings() {
        Glyph.AI.openAiSettingsModal();
      },
      openUpdates: openUpdateChecker,
      onShortcutsChanged() {
        S.customShortcuts = Glyph.Shortcuts.exportCustom();
        syncShortcutTooltips();
        Glyph.Storage.scheduleMeta(S);
      }
    });
  }

  function openGoToLine() {
    if (isRich() || isTracker()) {
      Glyph.UI.toast('Go to Line works in Code, Markdown, and Plain Text modes', 'info');
      return;
    }
    const pos = Glyph.CodeEditor.getCursorLineCol();
    Glyph.UI.openGoToLineModal(pos.line, pos.lineCount, (line) => {
      Glyph.CodeEditor.jumpToLine(line);
      updateCursorPosOnly();
    });
  }

  function openRecentFilesDropdown() {
    const recents = (S.recentFiles || []).slice(0, 10);
    const openPaths = new Set(S.tabs.map((t) => t.path).filter(Boolean));
    const listHtml = recents.length
      ? recents
          .map((r) => {
            const type = Glyph.Syntax.detectTypeFromName(r.name);
            const lang = Glyph.Syntax.LANGUAGES[type] || Glyph.Syntax.LANGUAGES.plain;
            const isOpen = openPaths.has(r.path);
            const dirPath = String(r.path || '').replace(/[^\\/]+$/, '').replace(/[\\/]$/, '');
            return `
              <button type="button" class="recent-item" data-brand-recent="${esc(r.path)}" title="${esc(r.path)}">
                <span class="tab-badge" style="--badge-color:${lang.badgeColor}">${lang.badge}</span>
                <span class="recent-item-meta">
                  <span class="recent-item-name">${esc(r.name)}</span>
                  <span class="recent-item-path">${esc(dirPath || r.path)}</span>
                </span>
                ${isOpen ? '<span class="recent-open-tag">Open</span>' : ''}
              </button>
            `;
          })
          .join('')
      : '<div class="sb-empty" style="padding:16px 10px">No recent saved files yet.<br>Open or save a file to see it here.</div>';

    const html = `
      <div class="popover-title" style="display:flex;align-items:center;justify-content:space-between">
        <span>Recent Files (${recents.length})</span>
        ${recents.length ? '<button type="button" class="shortcut-reset-btn" data-brand-act="clear">Clear</button>' : ''}
      </div>
      <div style="max-height:340px;overflow-y:auto;display:flex;flex-direction:column;gap:2px">${listHtml}</div>
      <div class="popover-divider"></div>
      <button type="button" class="popover-menu-item" data-brand-act="open">
        <span>Open File…</span>
        <span class="shortcut">${esc(scLabel('file.open'))}</span>
      </button>
      <button type="button" class="popover-menu-item" data-brand-act="newTracker">
        <span>New TODO Tracker</span>
        <span class="shortcut">TRK</span>
      </button>
      <button type="button" class="popover-menu-item" data-brand-act="newExcel">
        <span>New Excel Sheet</span>
        <span class="shortcut">XLS</span>
      </button>
      <button type="button" class="popover-menu-item" data-brand-act="newDraw">
        <span>New Draw &amp; Charts</span>
        <span class="shortcut">DRAW</span>
      </button>
      ${S.betaTemplate ? `
      <div class="popover-menu-split">
        <button type="button" class="popover-menu-item popover-menu-split-main" data-brand-act="betaTemplate">
          <span>BETA Template</span>
          <span class="shortcut">BETA</span>
        </button>
        <button type="button" class="popover-menu-split-gear" data-brand-act="betaTemplateSettings" title="BETA Template Settings" aria-label="BETA Template Settings">
          ${Glyph.Icons.settings}
        </button>
      </div>
      ` : ''}
      <button type="button" class="popover-menu-item" data-brand-act="joinTracker">
        <span>Join Shared Note / Tracker…</span>
        <span class="shortcut">SYNC</span>
      </button>
      <button type="button" class="popover-menu-item" data-brand-act="schedule">
        <span>Schedule Events &amp; Calendar…</span>
        <span class="shortcut">${esc(scLabel('tools.schedule'))}</span>
      </button>
    `;

    const pop = Glyph.UI.openPopover(
      els.btnRecentBrand,
      html,
      (popEl, close) => {
        els.btnRecentBrand.classList.add('open');
        popEl.addEventListener('click', (e) => {
          const item = e.target.closest('[data-brand-recent]');
          if (item) {
            close();
            const fp = item.dataset.brandRecent;
            const existing = S.tabs.find((t) => t.path === fp);
            if (existing) switchTab(existing.id);
            else openFileByPath(fp);
            return;
          }
          const act = e.target.closest('[data-brand-act]');
          if (!act) return;
          const kind = act.dataset.brandAct;
          close();
          if (kind === 'open') openFilesDialog();
          else if (kind === 'newTracker') createTrackerTab();
          else if (kind === 'newExcel') createExcelTab();
          else if (kind === 'newDraw') createDrawTab();
          else if (kind === 'joinTracker') openSharedTrackerModal('join');
          else if (kind === 'schedule') openScheduleEvents();
          else if (kind === 'betaTemplate') openBetaTemplate();
          else if (kind === 'betaTemplateSettings') openBetaTemplateSettings();
          else if (kind === 'clear') {
            S.recentFiles = [];
            renderSidebar();
            Glyph.Storage.scheduleMeta(S);
            Glyph.UI.toast('Recent files list cleared', 'info');
          }
        });
      },
      'recent-popover',
      () => {
        els.btnRecentBrand.classList.remove('open');
      }
    );
    if (!pop) {
      els.btnRecentBrand.classList.remove('open');
    }
  }

  /* ---------- Event Wiring ---------- */
  function bindEvents() {
    els.selType.innerHTML = Object.entries(Glyph.Syntax.LANGUAGES)
      .map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`)
      .join('');
    els.selFont.innerHTML = FONTS.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join('');
    els.selSize.innerHTML = FONT_SIZES.map((n) => `<option value="${n}">${n}px</option>`).join('');

    // Upgrade toolbar & split dropdowns into sleek More-menu-style custom popovers!
    Glyph.UI.upgradeSelect(els.selType, {
      btnClass: 'glyph-select-type',
      minWidth: 214,
      getBadge(val) {
        const lang = Glyph.Syntax.LANGUAGES[val];
        return lang ? { text: lang.badge, color: lang.badgeColor } : null;
      }
    });
    Glyph.UI.upgradeSelect(els.selFont, {
      btnClass: 'glyph-select-font',
      minWidth: 204,
      getOptionStyle(val) {
        return `font-family:'${val}',sans-serif`;
      }
    });
    Glyph.UI.upgradeSelect(els.selSize, {
      btnClass: 'glyph-select-size',
      minWidth: 108
    });
    if (els.splitTabSelect) {
      Glyph.UI.upgradeSelect(els.splitTabSelect, {
        btnClass: 'glyph-select-split',
        minWidth: 230,
        getBadge(tabId) {
          const tb = S.tabs.find((x) => x.id === tabId);
          const lang = tb && (Glyph.Syntax.LANGUAGES[tb.type] || Glyph.Syntax.LANGUAGES.plain);
          return lang ? { text: lang.badge, color: lang.badgeColor } : null;
        }
      });
    }

    document.querySelectorAll('.toolbar button').forEach((btn) => {
      btn.addEventListener('mousedown', (e) => e.preventDefault());
    });

    els.btnRecentBrand.addEventListener('click', openRecentFilesDropdown);
    els.btnUpdatePill.addEventListener('click', openUpdateChecker);
    els.btnSchedule?.addEventListener('click', () => openScheduleEvents());
    els.btnStickyNotes?.addEventListener('click', () => openStickyNotes('card'));
    els.btnAddTab.addEventListener('click', () => createTab());
    els.btnCmdPalette.addEventListener('click', openPalette);
    els.btnSidebar.addEventListener('click', toggleSidebar);
    els.btnBookmarks?.addEventListener('click', () => {
      if (S.sidebarOpen && S.sidebarTab === 'bookmarks') {
        S.sidebarOpen = false;
      } else {
        S.sidebarOpen = true;
        S.sidebarTab = 'bookmarks';
      }
      renderSidebar();
      Glyph.Storage.scheduleMeta(S);
    });
    els.btnFullscreen?.addEventListener('click', toggleFullScreen);
    els.btnZen.addEventListener('click', toggleZenMode);
    els.btnZenExit.addEventListener('click', toggleZenMode);
    els.btnSettings.addEventListener('click', openSettings);
    els.btnTheme.addEventListener('click', toggleTheme);

    els.btnTabsList.addEventListener('click', () => {
      const html = S.tabs
        .map((t) => {
          const lang = Glyph.Syntax.LANGUAGES[t.type] || Glyph.Syntax.LANGUAGES.plain;
          return `<button type="button" class="popover-menu-item" data-jump-tab="${t.id}">
            <span style="display:flex;align-items:center;gap:7px;min-width:0">
              <span class="tab-badge" style="--badge-color:${lang.badgeColor}">${lang.badge}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.name)}${!t.saved ? ' •' : ''}</span>
            </span>
            ${t.id === S.activeId ? '<span class="shortcut">Active</span>' : ''}
          </button>`;
        })
        .join('');
      Glyph.UI.openPopover(els.btnTabsList, html, (pop, close) => {
        pop.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-jump-tab]');
          if (!btn) return;
          close();
          switchTab(btn.dataset.jumpTab);
        });
      });
    });

    const tabContainers = [els.tabsPinned, els.tabsScroll].filter(Boolean);
    tabContainers.forEach((container) => {
      container.addEventListener('click', (e) => {
        const closeBtn = e.target.closest('[data-close-id]');
        if (closeBtn) {
          e.stopPropagation();
          closeTabById(closeBtn.dataset.closeId);
          return;
        }
        const tabEl = e.target.closest('.tab');
        if (tabEl) switchTab(tabEl.dataset.id);
      });

      container.addEventListener('auxclick', (e) => {
        if (e.button === 1) {
          const tabEl = e.target.closest('.tab');
          if (tabEl) {
            e.preventDefault();
            closeTabById(tabEl.dataset.id);
          }
        }
      });

      container.addEventListener('dblclick', (e) => {
        const tabEl = e.target.closest('.tab');
        if (tabEl) startInlineRename(tabEl.dataset.id);
        else if (container === els.tabsScroll) createTab();
      });

      container.addEventListener('contextmenu', (e) => {
        const tabEl = e.target.closest('.tab');
        if (!tabEl) return;
        e.preventDefault();
        showTabContextMenu(tabEl.dataset.id, e.clientX, e.clientY);
      });

      container.addEventListener('dragstart', (e) => {
        const tabEl = e.target.closest('.tab');
        if (!tabEl) return;
        draggingTabId = tabEl.dataset.id;
        tabEl.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/glyph-tab', draggingTabId);
      });

      container.addEventListener('dragover', (e) => {
        const tabEl = e.target.closest('.tab');
        // 1. Drag-and-copy selected text onto another tab!
        if (!draggingTabId && dragCopyState && dragCopyState.text) {
          if (!tabEl) return;
          const targetId = tabEl.dataset.id;
          const targetTab = S.tabs.find((t) => t.id === targetId);
          if (!targetTab || targetTab.isLocked || targetTab.readOnly || targetTab.type === 'pdf') return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          (els.tabsBarWrap || container).querySelectorAll('.tab.drop-copy-target').forEach((t) => {
            if (t !== tabEl) t.classList.remove('drop-copy-target');
          });
          tabEl.classList.add('drop-copy-target');
          if (targetId !== S.activeId && dragCopyState.dwellTabId !== targetId) {
            clearTimeout(dragCopyState.dwellTimer);
            dragCopyState.dwellTabId = targetId;
            dragCopyState.dwellTimer = setTimeout(() => {
              if (dragCopyState && dragCopyState.dwellTabId === targetId) {
                switchTab(targetId);
              }
            }, 450);
          }
          return;
        }
        if (!draggingTabId) return;
        if (!tabEl || tabEl.dataset.id === draggingTabId) return;
        const draggedTab = S.tabs.find((t) => t.id === draggingTabId);
        const targetTab = S.tabs.find((t) => t.id === tabEl.dataset.id);
        if (!draggedTab || !targetTab || Boolean(draggedTab.pinned) !== Boolean(targetTab.pinned)) return;
        e.preventDefault();
        (els.tabsBarWrap || container).querySelectorAll('.tab').forEach((t) => t.classList.remove('drag-over-left', 'drag-over-right'));
        const r = tabEl.getBoundingClientRect();
        tabEl.classList.add(e.clientX < r.left + r.width / 2 ? 'drag-over-left' : 'drag-over-right');
      });

      container.addEventListener('dragleave', (e) => {
        const tabEl = e.target.closest('.tab');
        if (tabEl) tabEl.classList.remove('drop-copy-target');
        if (dragCopyState && dragCopyState.dwellTabId === (tabEl && tabEl.dataset.id)) {
          clearTimeout(dragCopyState.dwellTimer);
          dragCopyState.dwellTabId = null;
        }
      });

      container.addEventListener('drop', (e) => {
        // 1. Drop dragged text directly onto another tab -> copy & insert cleanly without modifying source tab!
        if (!draggingTabId && dragCopyState && dragCopyState.text) {
          e.preventDefault();
          e.stopPropagation();
          const copiedText = dragCopyState.text;
          clearTimeout(dragCopyState.dwellTimer);
          dragCopyState = null;
          (els.tabsBarWrap || container).querySelectorAll('.tab.drop-copy-target').forEach((t) => t.classList.remove('drop-copy-target'));
          const targetEl = e.target.closest('.tab');
          if (!targetEl) return;
          const targetTab = S.tabs.find((t) => t.id === targetEl.dataset.id);
          if (!targetTab || targetTab.isLocked || targetTab.readOnly || targetTab.type === 'pdf') return;
          insertCopiedTextIntoTab(targetTab, copiedText);
          return;
        }
        if (!draggingTabId) return;
        e.preventDefault();
        const targetEl = e.target.closest('.tab');
        if (!targetEl || targetEl.dataset.id === draggingTabId) return;
        const fromIdx = S.tabs.findIndex((t) => t.id === draggingTabId);
        let toIdx = S.tabs.findIndex((t) => t.id === targetEl.dataset.id);
        if (fromIdx < 0 || toIdx < 0) return;
        if (Boolean(S.tabs[fromIdx].pinned) !== Boolean(S.tabs[toIdx].pinned)) return;
        const r = targetEl.getBoundingClientRect();
        const after = e.clientX >= r.left + r.width / 2;
        const [moved] = S.tabs.splice(fromIdx, 1);
        toIdx = S.tabs.findIndex((t) => t.id === targetEl.dataset.id);
        S.tabs.splice(after ? toIdx + 1 : toIdx, 0, moved);
        renderTabs();
        renderSidebar();
        Glyph.Storage.scheduleMeta(S);
      });

      container.addEventListener('dragend', () => {
        draggingTabId = null;
        (els.tabsBarWrap || container).querySelectorAll('.tab').forEach((t) => t.classList.remove('dragging', 'drag-over-left', 'drag-over-right'));
      });
    });

    els.tabsScroll.addEventListener(
      'wheel',
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) els.tabsScroll.scrollLeft += e.deltaY;
      },
      { passive: true }
    );
    els.tabsScroll.addEventListener('scroll', updateTabScrollArrows, { passive: true });
    els.btnTabsLeft?.addEventListener('click', () => {
      const step = Math.max(180, Math.round(els.tabsScroll.clientWidth * 0.65));
      els.tabsScroll.scrollBy({ left: -step, behavior: 'smooth' });
      setTimeout(updateTabScrollArrows, 220);
    });
    els.btnTabsRight?.addEventListener('click', () => {
      const step = Math.max(180, Math.round(els.tabsScroll.clientWidth * 0.65));
      els.tabsScroll.scrollBy({ left: step, behavior: 'smooth' });
      setTimeout(updateTabScrollArrows, 220);
    });
    els.btnTbOverflow?.addEventListener('click', openToolbarOverflowPopover);

    if (typeof ResizeObserver !== 'undefined') {
      const chromeRo = new ResizeObserver(() => {
        updateTabScrollArrows();
        if (tbResizeRaf) cancelAnimationFrame(tbResizeRaf);
        tbResizeRaf = requestAnimationFrame(() => {
          tbResizeRaf = 0;
          syncResponsiveToolbar();
        });
      });
      if (els.tabsScroll) chromeRo.observe(els.tabsScroll);
      if (els.toolbar) chromeRo.observe(els.toolbar);
    }
    window.addEventListener('resize', () => {
      updateTabScrollArrows();
      syncResponsiveToolbar();
    });

    // Keep Rich Text selection intact when clicking formatting / color / font / undo / redo toolbar buttons
    if (els.toolbar) {
      els.toolbar.addEventListener('mousedown', (e) => {
        if (!isRich()) return;
        const btn = e.target && e.target.closest && e.target.closest('button');
        if (btn) {
          e.preventDefault();
        }
      });
    }

    els.btnOpen.addEventListener('click', openFilesDialog);
    els.btnSave.addEventListener('click', () => saveTab());
    els.btnSaveAs.addEventListener('click', () => saveTabAs());
    els.btnSecurity?.addEventListener('click', () => openFileSecurity());
    els.btnUndo.addEventListener('click', () => {
      if (isTracker()) Glyph.Tracker.undo();
      else if (isExcel()) Glyph.ExcelView.undo();
      else if (isDraw()) Glyph.DrawStudio.undo();
      else if (isRich()) Glyph.RichEditor.undo();
      else Glyph.CodeEditor.undo();
    });
    els.btnRedo.addEventListener('click', () => {
      if (isTracker()) Glyph.Tracker.redo();
      else if (isExcel()) Glyph.ExcelView.redo();
      else if (isDraw()) Glyph.DrawStudio.redo();
      else if (isRich()) Glyph.RichEditor.redo();
      else Glyph.CodeEditor.redo();
    });
    els.selType.addEventListener('change', (e) => changeTabType(e.target.value));

    els.btnHeading.addEventListener('click', () => {
      const html = `
        <button type="button" class="popover-menu-item" data-h="0"><span>Normal text</span></button>
        <button type="button" class="popover-menu-item" data-h="1"><span style="font-size:16px;font-weight:700">Heading 1</span></button>
        <button type="button" class="popover-menu-item" data-h="2"><span style="font-size:14.5px;font-weight:700">Heading 2</span></button>
        <button type="button" class="popover-menu-item" data-h="3"><span style="font-size:13px;font-weight:650">Heading 3</span></button>
        ${isRich() ? `
        <div class="popover-divider"></div>
        <button type="button" class="popover-menu-item" data-align="justifyLeft"><span>Align Left</span></button>
        <button type="button" class="popover-menu-item" data-align="justifyCenter"><span>Align Center</span></button>
        <button type="button" class="popover-menu-item" data-align="justifyRight"><span>Align Right</span></button>
        <button type="button" class="popover-menu-item" data-hr="1"><span>Insert Horizontal Divider</span></button>
        ` : `
        <div class="popover-divider"></div>
        <button type="button" class="popover-menu-item" data-md-ins="link"><span>Insert Link</span></button>
        <button type="button" class="popover-menu-item" data-md-ins="table"><span>Insert Markdown Table</span></button>
        <button type="button" class="popover-menu-item" data-md-ins="codeblock"><span>Insert Code Block</span></button>
        <button type="button" class="popover-menu-item" data-md-ins="hr"><span>Insert Horizontal Rule</span></button>
        `}
      `;
      Glyph.UI.openPopover(els.btnHeading, html, (pop, close) => {
        pop.addEventListener('click', (e) => {
          const btn = e.target.closest('button');
          if (!btn) return;
          close();
          if (btn.dataset.h !== undefined) {
            const lvl = Number(btn.dataset.h);
            if (isRich()) Glyph.RichEditor.formatBlock(lvl ? 'h' + lvl : 'p');
            else if (isMd()) Glyph.CodeEditor.setHeadingPrefix(lvl);
          } else if (btn.dataset.align) {
            Glyph.RichEditor.exec(btn.dataset.align);
          } else if (btn.dataset.hr) {
            Glyph.RichEditor.insertHr();
          } else if (btn.dataset.mdIns === 'link') {
            Glyph.CodeEditor.wrapSelection('[', '](https://example.com)', 'link text');
          } else if (btn.dataset.mdIns === 'table') {
            const tbl = '\n| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Value 1 | Value 2 | Value 3 |\n';
            Glyph.CodeEditor.replaceRange(els.ed.selectionStart, els.ed.selectionEnd, tbl);
          } else if (btn.dataset.mdIns === 'codeblock') {
            Glyph.CodeEditor.wrapSelection('```sql\n', '\n```', 'SELECT * FROM users;');
          } else if (btn.dataset.mdIns === 'hr') {
            Glyph.CodeEditor.replaceRange(els.ed.selectionStart, els.ed.selectionEnd, '\n---\n');
          }
        });
      });
    });

    els.btnBold.addEventListener('click', applyBold);
    els.btnItalic.addEventListener('click', applyItalic);
    els.btnUnderline.addEventListener('click', applyUnderline);
    els.btnStrike.addEventListener('click', applyStrike);
    els.btnCode.addEventListener('click', applyInlineCode);
    els.btnUl.addEventListener('click', () => (isRich() ? Glyph.RichEditor.exec('insertUnorderedList') : Glyph.CodeEditor.toggleLineList('ul')));
    els.btnOl.addEventListener('click', () => (isRich() ? Glyph.RichEditor.exec('insertOrderedList') : Glyph.CodeEditor.toggleLineList('ol')));
    els.btnCheck.addEventListener('click', () => (isRich() ? Glyph.RichEditor.insertChecklistItem() : Glyph.CodeEditor.toggleLineList('task')));
    els.btnPoll.addEventListener('click', () => {
      if (isRich()) Glyph.RichEditor.insertPoll();
      else if (isMd()) insertMarkdownPoll();
    });
    els.btnTable.addEventListener('click', () => openTablePickerPopover(els.btnTable));
    els.btnDraw?.addEventListener('click', () => {
      if (!isRich() || !Glyph.DrawStudio) return;
      const t = curTab();
      if (t && t.readOnly) { notifyReadOnlyBlocked(); return; }
      Glyph.DrawStudio.openRichModal('', ({ svgHtml, sceneJson }) => {
        Glyph.RichEditor.insertDrawing({ svgHtml, sceneJson });
      });
    });
    els.btnRtSnippets?.addEventListener('click', () => {
      if (!isRich() || !Glyph.RichShortcuts) return;
      Glyph.RichShortcuts.openQuickPopover(els.btnRtSnippets, {
        customList: S.richShortcuts,
        betaEnabled: Boolean(S.betaTemplate),
        onInsert: (item) => {
          const t = curTab();
          if (t && t.readOnly) { notifyReadOnlyBlocked(); return; }
          Glyph.RichShortcuts.insertIntoRichEditor(els.rt, item, handleContentEdited);
        },
        onManage: () => openRichShortcutsManager()
      });
    });
    els.btnQuote.addEventListener('click', () => (isRich() ? Glyph.RichEditor.formatBlock('blockquote') : Glyph.CodeEditor.toggleBlockquote()));
    els.btnClearFmt.addEventListener('click', () => Glyph.RichEditor.clearFormatting());

    els.btnColor.addEventListener('click', () => {
      const activeCol = isRich() ? Glyph.RichEditor.getFormatState().textColor : lastTextColor;
      if (isRich()) {
        lastTextColor = activeCol || '';
        els.colorBar.style.background = activeCol || 'var(--fg-editor)';
      }
      Glyph.UI.openColorPopover(els.btnColor, {
        title: isRich() ? 'Text Color' : isMd() ? 'Text Color (Selection or Editor)' : 'Editor Text Color',
        swatches: Glyph.UI.TEXT_SWATCHES,
        currentColor: activeCol || '',
        resetLabel: 'Default (Auto)',
        onPick: (c) => applyTextColor(c),
        onReset: () => applyTextColor('')
      });
    });

    els.btnHighlight.addEventListener('click', () => {
      const activeHl = isRich() ? Glyph.RichEditor.getFormatState().highlightColor : lastHighlightColor;
      if (isRich()) {
        lastHighlightColor = activeHl || '';
        els.hlBar.style.background = activeHl || '#facc15';
      }
      Glyph.UI.openColorPopover(els.btnHighlight, {
        title: 'Highlight Color',
        swatches: Glyph.UI.HIGHLIGHT_SWATCHES,
        currentColor: activeHl || '',
        resetLabel: 'No Highlight',
        onPick: (c) => applyHighlightColor(c),
        onReset: () => applyHighlightColor('')
      });
    });

    els.selFont.addEventListener('change', (e) => {
      const f = e.target.value;
      if (isRich() && Glyph.RichEditor.hasNonEmptySelection()) {
        Glyph.RichEditor.setFontFamily(f);
      } else if (isMd() && els.ed.selectionStart !== els.ed.selectionEnd) {
        Glyph.CodeEditor.wrapSelection(`<span style="font-family:'${f}'">`, '</span>');
      } else {
        if (isRich()) S.richFont = f;
        else S.font = f;
        applyTypography();
        Glyph.Storage.scheduleMeta(S);
        focusEditor();
      }
    });

    els.selSize.addEventListener('change', (e) => {
      const px = Number(e.target.value);
      if (isRich() && Glyph.RichEditor.hasNonEmptySelection()) {
        Glyph.RichEditor.setFontSize(px);
      } else if (isMd() && els.ed.selectionStart !== els.ed.selectionEnd) {
        Glyph.CodeEditor.wrapSelection(`<span style="font-size:${px}px">`, '</span>');
      } else {
        S.fsize = px;
        applyTypography();
        Glyph.Storage.scheduleMeta(S);
        focusEditor();
      }
    });

    els.btnComment.addEventListener('click', () => Glyph.CodeEditor.toggleComment(curTab().type));
    els.btnFormat.addEventListener('click', formatCurrentCode);
    els.btnSqlSingle.addEventListener('click', singleLineSqlAction);
    els.btnSqlPair?.addEventListener('click', () => setSqlInsertPair(!(S.sqlInsertPair !== false)));
    els.btnFileSync?.addEventListener('click', () => openSharedTrackerModal('share'));
    els.sbSqlPair?.addEventListener('click', () => {
      if (!activeSqlInsertPair || !activeSqlInsertPair.jumpTarget || !els.ed) return;
      const jt = activeSqlInsertPair.jumpTarget;
      els.ed.focus();
      if (Glyph.CodeEditor && Glyph.CodeEditor.scrollMatchToCenter) {
        Glyph.CodeEditor.scrollMatchToCenter(jt.start, jt.end, true);
      } else {
        els.ed.setSelectionRange(jt.start, jt.end);
      }
      updateCursorPosOnly();
      updateSqlInsertPairHighlight();
    });
    els.btnSyntaxPal.addEventListener('click', openSettings);
    els.segMd.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => setMdView(btn.dataset.view));
    });
    els.btnHtmlRefresh?.addEventListener('click', () => {
      const t = curTab();
      if (t && t.type === 'html') renderHtmlPreview(t.content, t.id, true);
    });
    global.addEventListener('message', (e) => {
      if (!els.htmlPvFrame || e.source !== els.htmlPvFrame.contentWindow) return;
      const d = e.data;
      if (d && typeof d === 'object' && d.__glyphHtmlPreviewErr && els.htmlPvErr) {
        const msg = String(d.__glyphHtmlPreviewErr).slice(0, 180);
        els.htmlPvErr.textContent = `JS Error: ${msg}`;
        els.htmlPvErr.title = msg;
        els.htmlPvErr.classList.remove('hide');
      }
    });
    if (els.segCsv) {
      els.segCsv.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => setCsvView(btn.dataset.csvView));
      });
    }
    els.findAllTabs?.addEventListener('click', openSearchAllTabs);
    els.sbReadonly?.addEventListener('click', () => toggleReadOnlyTab(S.activeId));

    // Side-by-Side Split Editor pane wiring
    els.splitTabSelect?.addEventListener('change', (e) => {
      const nextId = e.target.value;
      if (nextId && nextId !== S.activeId) {
        S.splitTabId = nextId;
        const t2 = S.tabs.find((x) => x.id === nextId);
        if (t2) renderSplitPane(t2);
      }
    });
    els.splitSwapBtn?.addEventListener('click', swapSplitTabs);
    els.splitCloseBtn?.addEventListener('click', closeSplitPane);
    els.splitEd?.addEventListener('input', () => {
      const t2 = S.tabs.find((x) => x.id === S.splitTabId);
      if (!t2 || t2.readOnly || t2.type === 'text' || t2.type === 'tracker') return;
      t2.content = els.splitEd.value;
      if (t2.saved) {
        t2.saved = false;
        renderTabs();
      }
      Glyph.Storage.scheduleDraft(t2, S);
    });
    els.splitRt?.addEventListener('input', () => {
      const t2 = S.tabs.find((x) => x.id === S.splitTabId);
      if (!t2 || t2.readOnly || t2.type !== 'text') return;
      t2.content = els.splitRt.innerHTML;
      if (t2.saved) {
        t2.saved = false;
        renderTabs();
      }
      Glyph.Storage.scheduleDraft(t2, S);
    });
    els.btnAi.addEventListener('click', openAiMenuPopover);
    els.btnDiff.addEventListener('click', () => openDiffChecker());
    els.btnWrap.addEventListener('click', () => setWordWrap(!S.wordWrap));
    els.btnLineNum.addEventListener('click', () => setLineNumbers(!S.lineNumbers));
    els.btnFind.addEventListener('click', () => runActionById('edit.find'));

    // More Tools & Export Menu (4 submenus for Workspace, Bookmarks, Micro-Utilities & Export; format/line actions directly at top level!)
    els.btnMore.addEventListener('click', () => {
      const t = curTab();
      const isCode = t && t.type !== 'text' && t.type !== 'tracker';
      const html = `
        <div class="ctx-submenu-wrap" data-more-sub="workspace">
          <button type="button" class="popover-menu-item more-sub-trigger">
            <span>Workspace &amp; Tools</span>
            <span class="more-sub-arrow">▸</span>
          </button>
          <div class="ctx-submenu">
            <button type="button" class="popover-menu-item" data-m="searchAll"><span>Search Across All Tabs…</span><span class="shortcut">${esc(scLabel('edit.searchAll'))}</span></button>
            <button type="button" class="popover-menu-item" data-m="splitSide"><span>${S.splitTabId ? 'Close Side-by-Side Split' : 'Split Edit Side-by-Side'}</span></button>
            <button type="button" class="popover-menu-item" data-m="stickyNotes"><span>Floating Sticky Notes</span><span class="shortcut">${esc(scLabel('tools.stickyNotes'))}</span></button>
            <button type="button" class="popover-menu-item" data-m="schedule"><span>Schedule Events &amp; Calendar…</span><span class="shortcut">${esc(scLabel('tools.schedule'))}</span></button>
            <button type="button" class="popover-menu-item" data-m="toggleRo"><span>${t && t.readOnly ? 'Unlock Read-Only Tab' : 'Lock Tab as Read-Only'}</span></button>
            <button type="button" class="popover-menu-item" data-m="security"><span>${t && isSecuredTab(t) ? 'Manage Encryption / Password Lock…' : 'Encrypt / Secure with Password or PIN…'}</span><span class="shortcut">AES</span></button>
            <div class="popover-divider"></div>
            <button type="button" class="popover-menu-item" data-m="newTracker"><span>New TODO Tracker Tab</span><span class="shortcut">TRK</span></button>
            <button type="button" class="popover-menu-item" data-m="newExcel"><span>New Excel Sheet (.xlsx)</span><span class="shortcut">XLS</span></button>
            <button type="button" class="popover-menu-item" data-m="newDraw"><span>New Draw &amp; Charts (.gdraw)</span><span class="shortcut">DRAW</span></button>
            <button type="button" class="popover-menu-item" data-m="joinTracker"><span>Live Sync Note / Draw / Tracker…</span><span class="shortcut">SYNC</span></button>
            <button type="button" class="popover-menu-item" data-m="diffCheck"><span>Diff Checker…</span><span class="shortcut">${esc(scLabel('tools.diff'))}</span></button>
          </div>
        </div>

        <div class="ctx-submenu-wrap" data-more-sub="bookmarks">
          <button type="button" class="popover-menu-item more-sub-trigger">
            <span>Bookmarks &amp; Logs</span>
            <span class="more-sub-arrow">▸</span>
          </button>
          <div class="ctx-submenu">
            <button type="button" class="popover-menu-item" data-m="filterLines"><span>Filter / Extract Lines…</span></button>
            ${isCode ? `
            <button type="button" class="popover-menu-item" data-m="bmToggle"><span>Toggle Line Bookmark</span><span class="shortcut">${esc(scLabel('edit.toggleBookmark'))}</span></button>
            <button type="button" class="popover-menu-item" data-m="bmExtract"><span>Extract Bookmarked Lines</span></button>
            <button type="button" class="popover-menu-item" data-m="bmDel"><span>Delete Bookmarked Lines</span></button>
            <div class="popover-divider"></div>
            <button type="button" class="popover-menu-item" data-m="foldAll"><span>Fold All Blocks</span></button>
            <button type="button" class="popover-menu-item" data-m="unfoldAll"><span>Unfold All Blocks</span></button>
            ` : ''}
            <div class="popover-divider"></div>
            <button type="button" class="popover-menu-item" data-m="prefixSuffix"><span>Add Prefix / Suffix…</span></button>
            <button type="button" class="popover-menu-item" data-m="joinLines"><span>Join Lines (Comma)</span></button>
            <button type="button" class="popover-menu-item" data-m="sqlIn"><span>Format as SQL IN (…)</span></button>
          </div>
        </div>

        <div class="ctx-submenu-wrap" data-more-sub="utilities">
          <button type="button" class="popover-menu-item more-sub-trigger">
            <span>Micro-Utilities</span>
            <span class="more-sub-arrow">▸</span>
          </button>
          <div class="ctx-submenu">
            <button type="button" class="popover-menu-item" data-m="uEpoch"><span>Epoch Timestamp ↔ Date…</span></button>
            <button type="button" class="popover-menu-item" data-m="uJwt"><span>JWT Token Inspector…</span></button>
            <button type="button" class="popover-menu-item" data-m="uUuid"><span>Insert UUID v4</span></button>
            <button type="button" class="popover-menu-item" data-m="uSha256"><span>Copy SHA-256 Hash</span></button>
            <div class="popover-divider"></div>
            <button type="button" class="popover-menu-item" data-m="uUrlEnc"><span>URL Encode</span></button>
            <button type="button" class="popover-menu-item" data-m="uUrlDec"><span>URL Decode</span></button>
            <button type="button" class="popover-menu-item" data-m="uHtmlEnc"><span>HTML Entities Encode</span></button>
            <button type="button" class="popover-menu-item" data-m="uHtmlDec"><span>HTML Entities Decode</span></button>
            <div class="popover-divider"></div>
            <button type="button" class="popover-menu-item" data-m="uJsonYaml"><span>Convert JSON → YAML</span></button>
            <button type="button" class="popover-menu-item" data-m="uYamlJson"><span>Convert YAML → JSON</span></button>
            <button type="button" class="popover-menu-item" data-m="uCsvMd"><span>CSV / TSV → Markdown Table</span></button>
            <div class="popover-divider"></div>
            <button type="button" class="popover-menu-item" data-m="clipRing"><span>Clipboard Ring / Paste Stack…</span><span class="shortcut">${esc(scLabel('tools.clipboardRing') || 'Ctrl+Shift+V')}</span></button>
            <button type="button" class="popover-menu-item" data-m="quickCapture"><span>Quick Capture Spotlight…</span><span class="shortcut">${esc(scLabel('tools.quickCapture') || 'Ctrl+Shift+Space')}</span></button>
            <button type="button" class="popover-menu-item" data-m="smartPaste"><span>Smart Paste Auto-Clean</span><span class="shortcut">${esc(scLabel('edit.smartPaste') || 'Ctrl+Alt+V')}</span></button>
            <button type="button" class="popover-menu-item" data-m="fmtConv"><span>Instant Format Converter…</span></button>
          </div>
        </div>

        <div class="ctx-submenu-wrap" data-more-sub="export">
          <button type="button" class="popover-menu-item more-sub-trigger">
            <span>Export</span>
            <span class="more-sub-arrow">▸</span>
          </button>
          <div class="ctx-submenu">
            <button type="button" class="popover-menu-item" data-m="expHtml"><span>Export Styled HTML…</span></button>
            <button type="button" class="popover-menu-item" data-m="expPdf"><span>Export / Print PDF…</span></button>
          </div>
        </div>

        <div class="popover-divider"></div>
        <button type="button" class="popover-menu-item" data-m="fmtJson"><span>Format JSON</span><span class="shortcut">${esc(scLabel('edit.formatJson'))}</span></button>
        <button type="button" class="popover-menu-item" data-m="minJson"><span>Minify JSON</span></button>
        <button type="button" class="popover-menu-item" data-m="fmtSql"><span>Format SQL</span><span class="shortcut">${esc(scLabel('edit.formatSql'))}</span></button>
        <button type="button" class="popover-menu-item" data-m="singleSql"><span>SQL: Single Line per Query</span><span class="shortcut">${esc(scLabel('edit.singleLineSql'))}</span></button>
        <button type="button" class="popover-menu-item" data-m="fmtHtml"><span>Format HTML / XML</span></button>

        <div class="popover-divider"></div>
        <button type="button" class="popover-menu-item" data-m="sortAsc"><span>Sort Lines (A → Z)</span></button>
        <button type="button" class="popover-menu-item" data-m="sortDesc"><span>Sort Lines (Z → A)</span></button>
        <button type="button" class="popover-menu-item" data-m="dedup"><span>Remove Duplicate Lines</span></button>
        <button type="button" class="popover-menu-item" data-m="trim"><span>Trim Trailing Spaces</span></button>
        <button type="button" class="popover-menu-item" data-m="stamp"><span>Insert Timestamp</span><span class="shortcut">${esc(scLabel('edit.timestamp'))}</span></button>
        <button type="button" class="popover-menu-item" data-m="toggleWs"><span>${S.showWhitespace ? 'Hide Whitespace' : 'Show Whitespace'}</span></button>

        <div class="popover-divider"></div>
        <button type="button" class="popover-menu-item" data-m="reopen"><span>Reopen Closed Tab</span><span class="shortcut">${esc(scLabel('tab.reopen'))}</span></button>
        <button type="button" class="popover-menu-item" data-m="shortcuts"><span>Customize Shortcuts…</span><span class="shortcut">${esc(scLabel('help.shortcuts'))}</span></button>
        <button type="button" class="popover-menu-item" data-m="updates"><span>Check for Updates…</span></button>
      `;
      Glyph.UI.openPopover(els.btnMore, html, (pop, close) => {
        // Flip submenus left/up dynamically so they never clip off viewport edges!
        const positionSubmenu = (wrap) => {
          const sub = wrap && wrap.querySelector('.ctx-submenu');
          if (!sub) return;
          const wr = wrap.getBoundingClientRect();
          const vw = window.innerWidth || 1200;
          const vh = window.innerHeight || 800;
          const subH = sub.offsetHeight || 260;
          sub.classList.toggle('flip-left', wr.right + 258 > vw - 8);
          sub.classList.toggle('flip-up', wr.top + subH > vh - 12 && wr.top > 180);
        };
        pop.querySelectorAll('.ctx-submenu-wrap').forEach((wrap) => {
          wrap.addEventListener('mouseenter', () => {
            pop.querySelectorAll('.ctx-submenu-wrap.open').forEach((o) => { if (o !== wrap) o.classList.remove('open'); });
            positionSubmenu(wrap);
          });
          wrap.querySelector('.more-sub-trigger')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const isOpen = wrap.classList.contains('open');
            pop.querySelectorAll('.ctx-submenu-wrap.open').forEach((o) => o.classList.remove('open'));
            if (!isOpen) {
              positionSubmenu(wrap);
              wrap.classList.add('open');
            }
          });
        });

        pop.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-m]');
          if (!btn) return;
          const m = btn.dataset.m;
          close();
          if (m === 'searchAll') openSearchAllTabs();
          else if (m === 'splitSide') S.splitTabId ? closeSplitPane() : openTabToSide();
          else if (m === 'stickyNotes') openStickyNotes('card');
          else if (m === 'schedule') openScheduleEvents();
          else if (m === 'toggleRo') toggleReadOnlyTab(S.activeId);
          else if (m === 'security') openFileSecurity();
          else if (m === 'newTracker') createTrackerTab();
          else if (m === 'newExcel') createExcelTab();
          else if (m === 'newDraw') createDrawTab();
          else if (m === 'joinTracker') openSharedTrackerModal(isLiveSyncableTab(curTab()) ? 'share' : 'join');
          else if (m === 'diffCheck') openDiffChecker();
          else if (m === 'filterLines') openFilterLinesAction();
          else if (m === 'bmToggle') toggleBookmarkAction();
          else if (m === 'bmExtract') extractBookmarkedAction(true);
          else if (m === 'bmDel') deleteBookmarkedAction(true);
          else if (m === 'foldAll') { if (!S.codeFolding) setCodeFolding(true); Glyph.CodeEditor.foldAll(); }
          else if (m === 'unfoldAll') Glyph.CodeEditor.unfoldAll();
          else if (m === 'prefixSuffix') openPrefixSuffixAction();
          else if (m === 'joinLines') runMicroUtility('joinLines');
          else if (m === 'sqlIn') runMicroUtility('sqlIn');
          else if (m === 'uEpoch') runMicroUtility('epoch');
          else if (m === 'uJwt') runMicroUtility('jwt');
          else if (m === 'uUuid') runMicroUtility('uuid');
          else if (m === 'uUrlEnc') runMicroUtility('urlEncode');
          else if (m === 'uUrlDec') runMicroUtility('urlDecode');
          else if (m === 'uHtmlEnc') runMicroUtility('htmlEncode');
          else if (m === 'uHtmlDec') runMicroUtility('htmlDecode');
          else if (m === 'uJsonYaml') runMicroUtility('jsonToYaml');
          else if (m === 'uYamlJson') runMicroUtility('yamlToJson');
          else if (m === 'uCsvMd') runMicroUtility('csvToMd');
          else if (m === 'clipRing') openClipboardRing();
          else if (m === 'quickCapture') global.api?.openQuickCapture?.();
          else if (m === 'smartPaste') runSmartPaste('clean');
          else if (m === 'fmtConv') openFormatConverter();
          else if (m === 'uSha256') runMicroUtility('sha256');
          else if (m === 'toggleWs') setShowWhitespace(!S.showWhitespace);
          else if (m === 'expHtml') exportCurrentAsHtml();
          else if (m === 'expPdf') exportCurrentAsPdf();
          else if (m === 'fmtJson') formatJsonAction(false);
          else if (m === 'minJson') formatJsonAction(true);
          else if (m === 'fmtSql') formatSqlAction();
          else if (m === 'singleSql') singleLineSqlAction();
          else if (m === 'fmtHtml') formatHtmlXmlAction();
          else if (m === 'sortAsc') transformSelectionOrDoc((s) => s.split('\n').sort((a, b) => a.localeCompare(b)).join('\n'), 'Sorted A → Z');
          else if (m === 'sortDesc') transformSelectionOrDoc((s) => s.split('\n').sort((a, b) => b.localeCompare(a)).join('\n'), 'Sorted Z → A');
          else if (m === 'dedup') transformSelectionOrDoc((s) => [...new Set(s.split('\n'))].join('\n'), 'Removed duplicate lines');
          else if (m === 'trim') transformSelectionOrDoc((s) => s.split('\n').map((l) => l.trimEnd()).join('\n'), 'Trailing spaces trimmed');
          else if (m === 'stamp') insertTimestamp();
          else if (m === 'reopen') reopenClosedTab();
          else if (m === 'shortcuts') openShortcutsEditor();
          else if (m === 'updates') openUpdateChecker();
        });
      }, 'more-menu-popover');
    });

    // Sidebar controls
    document.querySelectorAll('.sidebar-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        S.sidebarTab = btn.dataset.sb;
        renderSidebar();
        Glyph.Storage.scheduleMeta(S);
      });
    });
    els.sidebarSearch.addEventListener('input', renderSidebar);
    els.sidebarBody.addEventListener('click', (e) => {
      const pinBtn = e.target.closest('[data-sb-pin]');
      if (pinBtn) {
        e.stopPropagation();
        togglePinTab(pinBtn.dataset.sbPin);
        return;
      }
      const closeBtn = e.target.closest('[data-sb-close]');
      if (closeBtn) {
        e.stopPropagation();
        closeTabById(closeBtn.dataset.sbClose);
        return;
      }
      const tabItem = e.target.closest('[data-sb-tab]');
      if (tabItem) { switchTab(tabItem.dataset.sbTab); return; }
      const bmFilterBtn = e.target.closest('[data-bm-filter]');
      if (bmFilterBtn) {
        bookmarkFilter = bmFilterBtn.dataset.bmFilter || 'all';
        renderSidebar();
        return;
      }
      const bmAddBtn = e.target.closest('[data-bm-add]');
      if (bmAddBtn) {
        addBookmarksOfKind(bmAddBtn.dataset.bmAdd);
        return;
      }
      const bmDelBtn = e.target.closest('[data-bm-del]');
      if (bmDelBtn) {
        e.stopPropagation();
        const delId = bmDelBtn.dataset.bmDel;
        S.bookmarks = (S.bookmarks || []).filter((b) => b.id !== delId);
        renderSidebar();
        Glyph.Storage.scheduleMeta(S);
        Glyph.UI.toast('Bookmark removed', 'info');
        return;
      }
      const bmOpenItem = e.target.closest('[data-bm-open]');
      if (bmOpenItem) {
        openBookmarkById(bmOpenItem.dataset.bmOpen);
        return;
      }
      const recentItem = e.target.closest('[data-recent-path]');
      if (recentItem) { openFileByPath(recentItem.dataset.recentPath); return; }
      const olItem = e.target.closest('.outline-item');
      if (olItem) {
        const line = olItem.dataset.olLine;
        const slug = olItem.dataset.olSlug;
        const secId = olItem.dataset.olSec;
        const nodeIdx = olItem.dataset.olNode;
        if (isTracker() && secId) {
          Glyph.Tracker.scrollToSection(secId);
        } else if (isRich() && nodeIdx !== '') {
          els.rt.querySelectorAll('h1, h2, h3')[Number(nodeIdx)]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          if (line && !(isMd() && currentMdView() === 'preview')) {
            Glyph.CodeEditor.jumpToLine(Number(line));
            updateCursorPosOnly();
          }
          if (slug && isMd() && currentMdView() !== 'source') {
            els.pv.querySelector('#md-' + CSS.escape(slug))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
      }
    });

    els.sidebarBody.addEventListener('contextmenu', (e) => {
      const tabItem = e.target.closest('[data-sb-tab]');
      if (!tabItem) return;
      e.preventDefault();
      showTabContextMenu(tabItem.dataset.sbTab, e.clientX, e.clientY);
    });

    els.bannerActions.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-bact]');
      if (!btn) return;
      const t = curTab();
      if (!t) return;
      const act = btn.dataset.bact;
      if (act === 'dismiss') {
        t.externallyModified = false;
        t.fileMissing = false;
        renderBanner();
      } else if (act === 'saveas') {
        await saveTabAs(t);
      } else if (act === 'reload' && t.path && global.api) {
        const res = await global.api.readFile(t.path);
        if (res && res.ok) {
          t.content = t.type === 'text' ? Glyph.RichEditor.plainTextToHtml(res.file.content) : normalizeLf(res.file.content);
          t.mtime = res.file.mtime;
          t.saved = true;
          t.externallyModified = false;
          renderAll();
          Glyph.Storage.scheduleDraft(t, S);
          Glyph.UI.toast('Reloaded from disk', 'success');
        }
      }
    });

    // Editor input & cursor listeners (lightweight cursor-only updates on navigation!)
    els.ed.addEventListener('input', handleContentEdited);
    els.rt.addEventListener('input', handleContentEdited);

    // Drag-and-Copy selected text to another tab (or exact cursor position after hover-switching tabs!)
    const insertCopiedTextIntoTab = (targetTab, copiedText, dropAtCaret = false, dropEvent = null) => {
      if (!targetTab || !copiedText) return;
      if (targetTab.readOnly || targetTab.isLocked) {
        Glyph.UI.toast(`"${targetTab.name}" is locked / read-only`, 'warning');
        return;
      }
      if (S.activeId !== targetTab.id) switchTab(targetTab.id);
      if (targetTab.type === 'text') {
        els.rt.focus();
        if (dropAtCaret && dropEvent && document.caretRangeFromPoint) {
          try {
            const rng = document.caretRangeFromPoint(dropEvent.clientX, dropEvent.clientY);
            if (rng && els.rt.contains(rng.startContainer)) {
              const sel = global.getSelection();
              sel.removeAllRanges();
              sel.addRange(rng);
            }
          } catch {}
        } else {
          // Place at end of Rich Text document
          const sel = global.getSelection();
          const rng = document.createRange();
          rng.selectNodeContents(els.rt);
          rng.collapse(false);
          sel.removeAllRanges();
          sel.addRange(rng);
        }
        document.execCommand('insertText', false, copiedText);
        handleContentEdited();
      } else if (!isSpecialSurface(targetTab)) {
        const curVal = els.ed.value || '';
        const pos = dropAtCaret
          ? (els.ed.selectionStart ?? curVal.length)
          : Math.max(0, Math.min(curVal.length, Number(targetTab.selEnd ?? targetTab.selStart ?? curVal.length)));
        const needsSep = !dropAtCaret && pos > 0 && curVal[pos - 1] !== '\n' && !/\s$/.test(curVal.slice(0, pos));
        const insertStr = (needsSep ? '\n' : '') + copiedText;
        Glyph.CodeEditor.replaceRange(pos, pos, insertStr, pos + (needsSep ? 1 : 0), pos + insertStr.length);
        handleContentEdited();
        els.ed.focus();
      } else {
        Glyph.UI.toast(`Cannot drop plain text into ${targetTab.type.toUpperCase()} tab`, 'info');
        return;
      }
      Glyph.UI.toast(`Copied text to "${targetTab.name}"`, 'success');
    };

    const startTextDragCopy = (e, kind) => {
      const srcTab = curTab();
      if (!srcTab || srcTab.isLocked) return;
      let selText = '';
      if (kind === 'code') {
        const s = els.ed.selectionStart || 0;
        const en = els.ed.selectionEnd || 0;
        if (en > s) selText = els.ed.value.slice(s, en);
      } else {
        const sel = global.getSelection();
        if (sel && !sel.isCollapsed && els.rt.contains(sel.anchorNode)) {
          selText = sel.toString();
        }
      }
      if (!selText) return;
      dragCopyState = { text: selText, sourceTabId: srcTab.id, dwellTimer: null, dwellTabId: null };
      try {
        e.dataTransfer.effectAllowed = 'copyMove';
        e.dataTransfer.setData('text/glyph-copy-tab', selText);
        e.dataTransfer.setData('text/plain', selText);
      } catch {}
    };

    const cleanupTextDragCopy = () => {
      if (dragCopyState) clearTimeout(dragCopyState.dwellTimer);
      dragCopyState = null;
      document.querySelectorAll('.tab.drop-copy-target').forEach((t) => t.classList.remove('drop-copy-target'));
    };

    els.ed.addEventListener('dragstart', (e) => startTextDragCopy(e, 'code'));
    els.rt.addEventListener('dragstart', (e) => startTextDragCopy(e, 'rich'));
    els.ed.addEventListener('dragend', cleanupTextDragCopy);
    els.rt.addEventListener('dragend', cleanupTextDragCopy);
    document.addEventListener('dragend', cleanupTextDragCopy);

    [els.ed, els.rt].forEach((editorEl) => {
      editorEl.addEventListener('dragover', (e) => {
        if (dragCopyState && dragCopyState.text && dragCopyState.sourceTabId !== S.activeId) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      });
      editorEl.addEventListener('drop', (e) => {
        if (dragCopyState && dragCopyState.text && dragCopyState.sourceTabId !== S.activeId) {
          e.preventDefault();
          e.stopPropagation();
          const txt = dragCopyState.text;
          cleanupTextDragCopy();
          const t = curTab();
          if (t) insertCopiedTextIntoTab(t, txt, true, e);
        }
      });
    });
    els.ed.addEventListener('mousedown', () => clearSelectedWordHighlights());
    els.rt.addEventListener('mousedown', () => clearSelectedWordHighlights());
    els.ed.addEventListener('keyup', (e) => { updateCursorPosOnly(); maybeAutoFindSelectedWord(e); updateSqlInsertPairHighlight(); });
    els.ed.addEventListener('click', (e) => { updateCursorPosOnly(); maybeAutoFindSelectedWord(e); updateSqlInsertPairHighlight(); });
    els.ed.addEventListener('mouseup', (e) => { updateCursorPosOnly(); maybeAutoFindSelectedWord(e); updateSqlInsertPairHighlight(); });
    els.ed.addEventListener('dblclick', (e) => { maybeAutoFindSelectedWord(e); updateSqlInsertPairHighlight(); });
    els.ed.addEventListener('select', updateCursorPosOnly);
    els.rt.addEventListener('keyup', (e) => { updateCursorPosOnly(); maybeAutoFindSelectedWord(e); });
    els.rt.addEventListener('click', (e) => { updateCursorPosOnly(); maybeAutoFindSelectedWord(e); });
    els.rt.addEventListener('mouseup', (e) => { updateCursorPosOnly(); maybeAutoFindSelectedWord(e); });
    els.rt.addEventListener('dblclick', (e) => maybeAutoFindSelectedWord(e));

    els.pv.addEventListener('click', async (e) => {
      const copyBtn = e.target.closest('.md-copy-btn[data-copy-code]');
      if (copyBtn) {
        const code = decodeURIComponent(copyBtn.dataset.copyCode || '');
        try {
          await navigator.clipboard.writeText(code);
          copyBtn.textContent = 'Copied ✓';
          setTimeout(() => (copyBtn.textContent = 'Copy'), 1500);
        } catch {
          Glyph.UI.toast('Could not copy to clipboard', 'error');
        }
        return;
      }
      const link = e.target.closest('a[href]');
      if (link) {
        e.preventDefault();
        const href = link.getAttribute('href') || '';
        if (href.startsWith('#')) {
          const targetSlug = Glyph.Syntax.slugify(href.slice(1));
          els.pv.querySelector('#md-' + CSS.escape(targetSlug))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (/^(https?|mailto):/i.test(href)) {
          if (global.api && global.api.openExternal) global.api.openExternal(href);
          else global.open(href, '_blank', 'noopener');
        }
      }
    });

    els.pv.addEventListener('change', (e) => {
      const cb = e.target.closest('input[type="checkbox"][data-task-idx]');
      if (!cb || !isMd()) return;
      const idx = Number(cb.dataset.taskIdx);
      const t = curTab();
      const updated = Glyph.Markdown.toggleTaskInSource(t.content, idx, cb.checked);
      if (updated !== t.content) {
        const prevScroll = els.ed.scrollTop;
        const pvScroll = els.pv.scrollTop;
        t.content = updated;
        els.ed.value = updated;
        Glyph.CodeEditor.syncTabContentExternal(updated);
        els.ed.scrollTop = prevScroll;
        t.saved = false;
        renderTabs();
        Glyph.CodeEditor.paint('md', Glyph.Find.getState().matches, Glyph.Find.getState().activeIdx, true);
        Glyph.Markdown.renderToElement(updated, els.pv);
        els.pv.scrollTop = pvScroll;
        Glyph.Storage.scheduleDraft(t, S);
      }
    });

    els.pv.addEventListener(
      'scroll',
      () => {
        if (isSyncingScroll || !isMd() || currentMdView() !== 'split') return;
        const maxPv = els.pv.scrollHeight - els.pv.clientHeight;
        const maxEd = els.ed.scrollHeight - els.ed.clientHeight;
        if (maxPv > 0 && maxEd > 0) {
          isSyncingScroll = true;
          els.ed.scrollTop = (els.pv.scrollTop / maxPv) * maxEd;
          Glyph.CodeEditor.syncScroll(true);
          requestAnimationFrame(() => (isSyncingScroll = false));
        }
      },
      { passive: true }
    );

    els.splitHandle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      els.splitHandle.classList.add('dragging');
      const rect = els.workspace.getBoundingClientRect();
      const onMove = (mv) => {
        const ratio = Math.max(0.2, Math.min(0.8, (mv.clientX - rect.left) / rect.width));
        S.splitRatio = ratio;
        els.editorPane.style.flex = `0 0 ${(ratio * 100).toFixed(2)}%`;
        Glyph.CodeEditor.syncOverlayBox();
      };
      const onUp = () => {
        els.splitHandle.classList.remove('dragging');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        Glyph.CodeEditor.updateGutter(true);
        Glyph.Storage.scheduleMeta(S);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
    els.splitHandle.addEventListener('dblclick', () => {
      S.splitRatio = 0.5;
      applyViewLayout();
      Glyph.Storage.scheduleMeta(S);
    });

    els.sbLang.addEventListener('click', () => {
      const html = Object.entries(Glyph.Syntax.LANGUAGES)
        .map(
          ([k, v]) => `
          <button type="button" class="popover-menu-item" data-pick-lang="${k}">
            <span style="display:flex;align-items:center;gap:8px">
              <span class="tab-badge" style="--badge-color:${v.badgeColor}">${v.badge}</span>
              <span>${esc(v.label)}</span>
            </span>
            ${curTab() && curTab().type === k ? '<span class="shortcut">✓</span>' : ''}
          </button>`
        )
        .join('');
      Glyph.UI.openPopover(els.sbLang, html, (pop, close) => {
        pop.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-pick-lang]');
          if (!btn) return;
          close();
          changeTabType(btn.dataset.pickLang);
        });
      });
    });

    els.sbPos.addEventListener('click', openGoToLine);
    els.sbEol.addEventListener('click', () => {
      const t = curTab();
      if (!t || t.type === 'text' || t.type === 'tracker') return;
      t.eol = t.eol === 'CRLF' ? 'LF' : 'CRLF';
      t.saved = false;
      updateStatsNow();
      renderTabs();
      Glyph.Storage.scheduleMeta(S);
      Glyph.UI.toast(`Line endings set to ${t.eol}`, 'info');
    });
    els.sbZoom.addEventListener('click', () => setZoom(100));
    els.sbDiskCheck.addEventListener('change', (e) => {
      S.autoDisk = e.target.checked;
      Glyph.Storage.scheduleMeta(S);
    });

    // Drag-and-drop OS files (strictly ignore internal tab, poll-option, draw-figure, or text selection drags!)
    let dragDepth = 0;
    const isOsFileDrag = (e) => {
      if (draggingTabId || !e.dataTransfer || !e.dataTransfer.types) return false;
      const types = [...e.dataTransfer.types];
      return (
        types.includes('Files') &&
        !types.includes('text/glyph-tab') &&
        !types.includes('text/glyph-poll-opt') &&
        !types.includes('text/glyph-draw-el')
      );
    };

    // Keep unlocked secured tab's inactivity timer fresh on active user interaction
    ['keydown', 'mousedown'].forEach((evName) => {
      document.addEventListener(evName, () => {
        const cur = curTab();
        if (cur && isSecuredTab(cur) && !cur.isLocked) touchSecuredTabActivity(cur);
      }, { passive: true });
    });
    document.addEventListener('dragenter', (e) => {
      if (isOsFileDrag(e)) {
        dragDepth++;
        els.dropOverlay.classList.remove('hide');
      }
    });
    document.addEventListener('dragover', (e) => {
      if (isOsFileDrag(e)) e.preventDefault();
    });
    document.addEventListener('dragleave', () => {
      if (dragDepth > 0) {
        dragDepth--;
        if (dragDepth === 0) els.dropOverlay.classList.add('hide');
      }
    });
    document.addEventListener('drop', async (e) => {
      if (!isOsFileDrag(e)) {
        dragDepth = 0;
        els.dropOverlay.classList.add('hide');
        return;
      }
      dragDepth = 0;
      els.dropOverlay.classList.add('hide');
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      const loaded = [];
      for (const file of e.dataTransfer.files) {
        const fp = global.api && global.api.getPathForFile ? global.api.getPathForFile(file) : '';
        if (fp && global.api && global.api.readFile) {
          const res = await global.api.readFile(fp);
          if (res && res.ok) loaded.push(res.file);
          else loaded.push({ name: file.name, error: (res && res.error) || 'Could not read file' });
        } else {
          loaded.push({ name: file.name, path: null, content: await file.text() });
        }
      }
      ingestOpenedFiles(loaded);
    });

    document.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey) {
          const t = curTab();
          // PDF, Draw, and Photo Lightbox own their own dedicated smooth Ctrl+Scroll zoom!
          if ((t && (t.type === 'pdf' || t.type === 'draw')) || e.target?.closest?.('#pdf-view, #draw-view, .drm-studio-host, #photo-lightbox')) {
            e.preventDefault();
            return;
          }
          e.preventDefault();
          setZoom((S.zoom || 100) + (e.deltaY < 0 ? 10 : -10));
        }
      },
      { passive: false }
    );

    // Global Customizable Keyboard Shortcut Handler
    const EDITOR_ONLY_ACTIONS = new Set([
      'edit.deleteLine', 'edit.selectLine', 'edit.comment', 'edit.duplicate',
      'format.bold', 'format.italic', 'format.underline', 'format.strike'
    ]);

    // Capture-phase Ctrl+Tab / Ctrl+Shift+Tab guard (prevents editors/inputs from indenting or stealing Tab)
    window.addEventListener('keydown', (e) => {
      if (document.body.dataset.recordingShortcut === '1') return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'Tab' || e.key === 'Tab' || e.key === 'ISO_Left_Tab')) {
        if (document.querySelector('.modal-backdrop')) return;
        const matched = Glyph.Shortcuts.matchEvent(e);
        if (matched === 'tab.next' || matched === 'tab.prev') {
          e.preventDefault();
          e.stopPropagation();
          cycleTabByDir(matched === 'tab.next' ? 1 : -1);
        }
      }
    }, true);

    // Sync shortcut-recording state to Electron main process so before-input-event yields during recording
    if (global.api && typeof global.api.setRecordingShortcut === 'function' && typeof MutationObserver !== 'undefined') {
      const recObs = new MutationObserver(() => {
        global.api.setRecordingShortcut(document.body.dataset.recordingShortcut === '1');
      });
      recObs.observe(document.body, { attributes: true, attributeFilter: ['data-recording-shortcut'] });
    }

    document.addEventListener('keydown', (e) => {
      if (document.body.dataset.recordingShortcut === '1') return;

      if (e.key === 'Escape' && document.body.classList.contains('zen-mode')) {
        toggleZenMode();
        return;
      }

      // Clipboard Ring / Paste Stack (Ctrl+Shift+V) & Smart Paste Auto-Clean (Ctrl+Alt+V)
      if (!e.defaultPrevented && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        const inModal = Boolean(e.target && e.target.closest && e.target.closest('.modal-backdrop'));
        if (!inModal && e.shiftKey && !e.altKey) {
          const scMatch = Glyph.Shortcuts.matchEvent(e);
          if (!scMatch || scMatch === 'tools.clipboardRing') {
            e.preventDefault();
            openClipboardRing();
            return;
          }
        }
        if (!inModal && e.altKey && !e.shiftKey) {
          const scMatch = Glyph.Shortcuts.matchEvent(e);
          if (!scMatch || scMatch === 'edit.smartPaste') {
            e.preventDefault();
            runSmartPaste('clean');
            return;
          }
        }
      }

      // Rich Text Custom Shortcuts & BETA Default Snippets (e.g. Alt+1..Alt+5 when BETA is enabled!)
      if (!e.defaultPrevented && isRich() && Glyph.RichShortcuts && els.rt && (document.activeElement === els.rt || els.rt.contains(document.activeElement))) {
        const cur = curTab();
        if (cur && !cur.isLocked && !cur.readOnly) {
          const matchedRtSc = Glyph.RichShortcuts.matchShortcutEvent(e, S.richShortcuts, Boolean(S.betaTemplate));
          if (matchedRtSc) {
            e.preventDefault();
            e.stopPropagation();
            Glyph.RichShortcuts.insertIntoRichEditor(els.rt, matchedRtSc, handleContentEdited);
            return;
          }
        }
      }

      // Excel Sheet global shortcuts (Copy, Cut, Paste, Ctrl+D Fill Down, Undo/Redo)
      // Ensures Ctrl+D isn't hijacked by text-editor deleteLine and Ctrl+C/V work reliably!
      if (!e.defaultPrevented && isExcel() && Glyph.ExcelView && !Glyph.ExcelView.isEditing() && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const inModalOrInput = Boolean(
          e.target && e.target.closest && e.target.closest('.modal-backdrop, .find-widget, .sidebar, .popover, input, textarea, select')
        );
        if (!inModalOrInput) {
          const lk = e.key.toLowerCase();
          if (lk === 'c' && !e.shiftKey) { e.preventDefault(); Glyph.ExcelView.copy(); return; }
          if (lk === 'x' && !e.shiftKey) { e.preventDefault(); Glyph.ExcelView.cut(); return; }
          if (lk === 'v' && !e.shiftKey) { e.preventDefault(); Glyph.ExcelView.paste(); return; }
          if (lk === 'd' && !e.shiftKey) { e.preventDefault(); Glyph.ExcelView.fillDown(); return; }
          if (lk === 'z' && !e.shiftKey) { e.preventDefault(); Glyph.ExcelView.undo(); return; }
          if (lk === 'y' || (lk === 'z' && e.shiftKey)) { e.preventDefault(); Glyph.ExcelView.redo(); return; }
        }
      }

      // Draw Studio Undo / Redo
      if (!e.defaultPrevented && isDraw()) {
        const inModalOrInput = Boolean(e.target && e.target.closest && e.target.closest('.modal-backdrop, .find-widget, .sidebar, .popover, input, textarea, select'));
        if (!inModalOrInput) {
          if ((e.ctrlKey || e.metaKey) && !e.altKey) {
            const lk = e.key.toLowerCase();
            if (lk === 'z' && !e.shiftKey) { if (Glyph.DrawStudio.undo()) { e.preventDefault(); return; } }
            else if (lk === 'y' || (lk === 'z' && e.shiftKey)) { if (Glyph.DrawStudio.redo()) { e.preventDefault(); return; } }
          }
        }
      }

      // Rich Text Undo / Redo even when focus is on toolbar/chrome (not inside modal/find/input)
      if (!e.defaultPrevented && isRich() && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const inAuxOrInput = Boolean(
          e.target && e.target.closest && e.target.closest('.modal-backdrop, .find-widget, .sidebar, .popover, input, textarea')
        );
        if (!inAuxOrInput) {
          const lk = e.key.toLowerCase();
          if (lk === 'z' && !e.shiftKey) {
            e.preventDefault();
            Glyph.RichEditor.undo();
            return;
          } else if (lk === 'y' || (lk === 'z' && e.shiftKey)) {
            e.preventDefault();
            Glyph.RichEditor.redo();
            return;
          }
        }
      }

      // Tracker Undo / Redo when focus is outside a text input (e.g. after deleting/moving a row or section)
      if (isTracker() && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const inTextInput = e.target && e.target.matches && e.target.matches('input:not([type="checkbox"]), textarea');
        if (!inTextInput) {
          const lk = e.key.toLowerCase();
          if (lk === 'z' && !e.shiftKey) {
            if (Glyph.Tracker.undo()) { e.preventDefault(); return; }
          } else if (lk === 'y' || (lk === 'z' && e.shiftKey)) {
            if (Glyph.Tracker.redo()) { e.preventDefault(); return; }
          }
        }
      }

      const matchedAction = Glyph.Shortcuts.matchEvent(e);
      if (matchedAction) {
        const inAuxUi = e.target && e.target.closest && e.target.closest('.modal-backdrop, .find-widget, .sidebar, .popover');
        if (inAuxUi && EDITOR_ONLY_ACTIONS.has(matchedAction)) {
          return;
        }
        const handled = runActionById(matchedAction);
        if (handled) {
          e.preventDefault();
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        openPalette();
        return;
      }

      // Ctrl+1..9 quick tab jump
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const i = Number(e.key) - 1;
        if (S.tabs[i]) {
          e.preventDefault();
          switchTab(S.tabs[i].id);
        }
      }
    });

    // Crash-safe persistence hooks
    window.addEventListener('focus', () => {
      syncOsClipboardToRing();
    });
    window.addEventListener('blur', () => {
      captureCurrentTabCursor();
      Glyph.Storage.flushAsync(S);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        captureCurrentTabCursor();
        Glyph.Storage.flushAsync(S);
      }
    });
    window.addEventListener('beforeunload', () => {
      captureCurrentTabCursor();
      Glyph.Storage.flushSync(S);
    });

    if (global.api) {
      if (global.api.onTabCycle) {
        global.api.onTabCycle((dir) => {
          if (document.body.dataset.recordingShortcut === '1') return;
          if (document.querySelector('.modal-backdrop')) return;
          cycleTabByDir(dir);
        });
      }
      if (global.api.onOpenFiles) global.api.onOpenFiles((files) => ingestOpenedFiles(files));
      if (global.api.onOpenStickyTab) {
        global.api.onOpenStickyTab((note) => {
          if (!note) return;
          const title = String(note.title || 'Sticky Note').trim() || 'Sticky Note';
          createTab({
            name: title.endsWith('.txt') ? title : `${title}.txt`,
            type: 'plain',
            content: String(note.content || ''),
            saved: false
          });
          Glyph.UI.toast(`Opened Sticky Note "${title}" in tab`, 'success');
        });
      }
      if (global.api.onContextMenu) global.api.onContextMenu((params) => showEditorContextMenu(params));
      if (global.api.onRequestFlush) {
        global.api.onRequestFlush(() => {
          captureCurrentTabCursor();
          Glyph.Storage.flushForClose(S);
        });
      }
    }

    // Global document clipboard events for Excel mode (covers native OS/menu paste/copy/cut regardless of focus!)
    const isExcelClipboardEligible = (e) => {
      if (!isExcel() || !Glyph.ExcelView || Glyph.ExcelView.isEditing()) return false;
      const t = e.target;
      if (t && t.closest && t.closest('.modal-backdrop, .find-widget, .sidebar, .popover, input, textarea, select')) return false;
      return true;
    };
    document.addEventListener('paste', (e) => {
      if (!isExcelClipboardEligible(e)) return;
      const txt = e.clipboardData && e.clipboardData.getData('text/plain');
      e.preventDefault();
      Glyph.ExcelView.paste(txt || null);
    });
    document.addEventListener('copy', (e) => {
      if (!isExcelClipboardEligible(e)) return;
      e.preventDefault();
      Glyph.ExcelView.copy();
    });
    document.addEventListener('cut', (e) => {
      if (!isExcelClipboardEligible(e)) return;
      e.preventDefault();
      Glyph.ExcelView.cut();
    });

    // Fallback contextmenu handler when running in plain browser or tests without Electron preload IPC
    document.addEventListener('contextmenu', (e) => {
      if (global.api && global.api.isElectron && global.api.onContextMenu) return;
      if (e.target.closest('.tabs-bar-wrap')) return;
      const inEditable = Boolean(e.target.closest('#ed, #rt') || (e.target.tagName === 'INPUT' && !['checkbox', 'radio', 'color', 'date'].includes(e.target.type)));
      const inPreview = Boolean(e.target.closest('#pv'));
      if (!inEditable && !inPreview) return;
      e.preventDefault();
      showEditorContextMenu({
        x: e.clientX,
        y: e.clientY,
        isEditable: inEditable,
        selectionText: (global.getSelection() || '').toString()
      });
    });
  }

  /* ---------- Bootstrap ---------- */
  async function boot() {
    cacheDom();

    // Top-left app icon: matching Glyph document + caret icon + recent files chevron
    $('#brand-icon').innerHTML = Glyph.Icons.glyphDoc;
    els.brandChev.innerHTML = Glyph.Icons.chevDown;
    if (els.btnTabsLeft) els.btnTabsLeft.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
    if (els.btnTabsRight) els.btnTabsRight.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
    if (els.btnTbOverflow) els.btnTbOverflow.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg><span>Tools</span>';
    els.btnAddTab.innerHTML = Glyph.Icons.plus;
    if (els.btnSchedule) els.btnSchedule.innerHTML = Glyph.Icons.calendar;
    if (els.btnStickyNotes) els.btnStickyNotes.innerHTML = Glyph.Icons.sticky;
    els.btnTabsList.innerHTML = Glyph.Icons.listTabs;
    if (els.btnBookmarks) els.btnBookmarks.innerHTML = Glyph.Icons.bookmark;
    els.btnSidebar.innerHTML = Glyph.Icons.sidebar;
    if (els.btnFullscreen) els.btnFullscreen.innerHTML = Glyph.Icons.fullscreen;
    els.btnZen.innerHTML = Glyph.Icons.zen;
    els.btnSettings.innerHTML = Glyph.Icons.settings;
    els.btnOpen.innerHTML = Glyph.Icons.open;
    els.btnSave.innerHTML = Glyph.Icons.save;
    els.btnSaveAs.innerHTML = Glyph.Icons.saveAs;
    if (els.btnSecurity) els.btnSecurity.innerHTML = Glyph.Icons.shield;
    els.btnUndo.innerHTML = Glyph.Icons.undo;
    els.btnRedo.innerHTML = Glyph.Icons.redo;
    els.btnHeading.innerHTML = Glyph.Icons.heading + Glyph.Icons.chevDown;
    els.btnBold.innerHTML = Glyph.Icons.bold;
    els.btnItalic.innerHTML = Glyph.Icons.italic;
    els.btnUnderline.innerHTML = Glyph.Icons.underline;
    els.btnStrike.innerHTML = Glyph.Icons.strike;
    els.btnCode.innerHTML = Glyph.Icons.code;
    els.btnUl.innerHTML = Glyph.Icons.ul;
    els.btnOl.innerHTML = Glyph.Icons.ol;
    els.btnCheck.innerHTML = Glyph.Icons.checkList;
    els.btnPoll.innerHTML = Glyph.Icons.poll;
    els.btnTable.innerHTML = Glyph.Icons.table;
    if (els.btnDraw) els.btnDraw.innerHTML = Glyph.Icons.draw;
    if (els.btnRtSnippets) els.btnRtSnippets.innerHTML = Glyph.Icons.bolt;
    els.btnQuote.innerHTML = Glyph.Icons.quote;
    els.btnClearFmt.innerHTML = Glyph.Icons.clearFmt;
    els.btnComment.innerHTML = Glyph.Icons.comment;
    els.btnFormat.innerHTML = Glyph.Icons.wand;
    els.btnSqlSingle.innerHTML = Glyph.Icons.singleLine;
    if (els.btnSqlPair) els.btnSqlPair.innerHTML = Glyph.Icons.sqlPair;
    if (els.btnFileSync) els.btnFileSync.innerHTML = Glyph.Icons.shareSync;
    els.btnSyntaxPal.innerHTML = Glyph.Icons.palette;
    els.btnAi.innerHTML = Glyph.Icons.sparkle + '<span>AI</span>';
    els.btnDiff.innerHTML = Glyph.Icons.diff;
    els.btnWrap.innerHTML = Glyph.Icons.wrap;
    els.btnLineNum.innerHTML = Glyph.Icons.lineNum;
    els.btnFind.innerHTML = Glyph.Icons.search;
    els.btnMore.innerHTML = Glyph.Icons.more;
    $('#seg-btn-source').innerHTML = Glyph.Icons.source + '<span>Source</span>';
    $('#seg-btn-split').innerHTML = Glyph.Icons.split + '<span>Split</span>';
    $('#seg-btn-preview').innerHTML = Glyph.Icons.eye + '<span>Preview</span>';
    $('#drop-icon').innerHTML = Glyph.Icons.upload;
    els.findPrev.innerHTML = Glyph.Icons.chevUp;
    els.findNext.innerHTML = Glyph.Icons.chevDown;
    els.findClose.innerHTML = Glyph.Icons.close;
    els.findToggleReplace.innerHTML = Glyph.Icons.chevRight;
    if (els.findInSel) els.findInSel.innerHTML = Glyph.Icons.inSelection;
    if (els.findAllTabs) els.findAllTabs.innerHTML = Glyph.Icons.searchAll;
    if (els.splitSwapBtn) els.splitSwapBtn.innerHTML = Glyph.Icons.swap;
    if (els.splitCloseBtn) els.splitCloseBtn.innerHTML = Glyph.Icons.close;

    Glyph.CodeEditor.init(
      {
        ed: els.ed,
        hl: els.hl,
        hlInner: els.hlInner,
        wrapEl: els.editorWrap,
        gutterEl: els.gutter,
        gutterInner: els.gutterInner,
        activeLineEl: els.activeLineBar
      },
      {
        getType: () => (curTab() ? curTab().type : 'plain'),
        getAutoClose: () => S.autoClose,
        getMultiWordSelect: () => Boolean(S.multiWordSelect),
        getCodeFolding: () => S.codeFolding !== false,
        getShowWhitespace: () => Boolean(S.showWhitespace),
        onReadOnlyBlocked: notifyReadOnlyBlocked,
        onPasteImage: handleMarkdownImagePaste,
        onSelectionChange: updateCursorPosOnly,
        onScroll: (ed) => {
          if (isSyncingScroll || !isMd() || currentMdView() !== 'split') return;
          const maxEd = ed.scrollHeight - ed.clientHeight;
          const maxPv = els.pv.scrollHeight - els.pv.clientHeight;
          if (maxEd > 0 && maxPv > 0) {
            isSyncingScroll = true;
            els.pv.scrollTop = (ed.scrollTop / maxEd) * maxPv;
            requestAnimationFrame(() => (isSyncingScroll = false));
          }
        }
      }
    );

    Glyph.RichEditor.init(els.rt, {
      onEdit: handleContentEdited,
      onStateChange: syncRichToolbarButtons,
      getMultiWordSelect: () => Boolean(S.multiWordSelect),
      onMultiSelectionChange: updateCursorPosOnly,
      onReadOnlyBlocked: notifyReadOnlyBlocked,
      onOpenPathInGlyph: (fp) => openFileByPath(fp),
      onToast: (msg, kind) => Glyph.UI.toast(msg, kind)
    });

    Glyph.Tracker.init(els.trk, {
      onEdit: handleTrackerEdited,
      onOpenShare: () => openSharedTrackerModal('share')
    });

    if (Glyph.CsvView && els.csvView) {
      Glyph.CsvView.init(els.csvView, {
        onToast: Glyph.UI.toast
      });
    }

    if (Glyph.ExcelView && els.excelView) {
      Glyph.ExcelView.init(els.excelView, {
        onEdit: handleExcelEdited,
        onReadOnlyBlocked: notifyReadOnlyBlocked,
        onClipboardWrite: (tsv) => recordClipSafe(tsv, ''),
        onToast: Glyph.UI.toast
      });
    }

    if (Glyph.DrawStudio && els.drawView) {
      Glyph.DrawStudio.init(els.drawView, {
        onEdit: handleDrawEdited,
        onOpenShare: () => openSharedTrackerModal('share'),
        onToast: Glyph.UI.toast
      });
    }

    if (Glyph.PdfViewer && els.pdfView) {
      Glyph.PdfViewer.init(els.pdfView);
    }

    if (global.api && global.api.onFullScreenChanged) {
      global.api.onFullScreenChanged(syncFullScreenUi);
      if (global.api.isFullScreen) {
        global.api.isFullScreen().then(syncFullScreenUi).catch(() => {});
      }
    }

    if (Glyph.AutoComplete && Glyph.AutoComplete.init) {
      Glyph.AutoComplete.init(
        { ed: els.ed, rt: els.rt },
        {
          getType: () => (curTab() ? curTab().type : 'plain'),
          getTabId: () => S.activeId || 'default',
          isRich,
          isTracker,
          getOtherTabsText: () =>
            S.tabs
              .filter((x) => x.id !== S.activeId && x.type !== 'tracker' && x.type !== 'text' && x.content)
              .map((x) => String(x.content).slice(0, 8000))
              .join('\n'),
          getConfig: () => ({
            enabled: S.autoSuggest !== false,
            words: S.autoSuggestWords === true,
            sql: S.autoSuggestSql !== false,
            terminal: S.autoSuggestTerminal !== false,
            java: S.autoSuggestJava !== false
          }),
          onRichAccepted: handleContentEdited
        }
      );
    }

    Glyph.Find.init(
      {
        widget: els.findWidget,
        query: els.findQuery,
        replaceRow: els.findReplaceRow,
        replace: els.findReplace,
        count: els.findCount,
        btnToggleReplace: els.findToggleReplace,
        btnCase: els.findCase,
        btnWord: els.findWord,
        btnRegex: els.findRegex,
        btnInSel: els.findInSel,
        btnPrev: els.findPrev,
        btnNext: els.findNext,
        btnRepOne: els.findRepOne,
        btnRepAll: els.findRepAll,
        btnClose: els.findClose
      },
      {
        isRich,
        isTracker,
        isMdPreviewOnly: () => isMd() && currentMdView() === 'preview',
        getMdPreviewEl: () => els.pv,
        getRichEl: () => els.rt,
        getTrackerEl: () => els.trk,
        getCodeEl: () => els.ed,
        onVisualUpdate: (hits, curIdx, scope) => {
          const t = curTab();
          if (t && t.type !== 'text' && t.type !== 'tracker') {
            Glyph.CodeEditor.paint(t.type, hits, curIdx, true, scope || null);
          }
        },
        onRichEdited: handleContentEdited,
        onFocusEditor: focusEditor,
        onToast: Glyph.UI.toast
      }
    );

    Glyph.Storage.onStatus((status) => {
      els.sbSessionDot.classList.toggle('saving', status === 'saving');
      els.sbSessionText.textContent =
        status === 'saving' ? 'Saving session…' : status === 'error' ? 'Storage warning' : 'Session saved';
    });

    Glyph.Shortcuts.onChange((custom) => {
      S.customShortcuts = custom;
      syncShortcutTooltips();
      Glyph.Storage.scheduleMeta(S);
    });

    bindEvents();

    const loaded = await Glyph.Storage.load();
    if (loaded && typeof loaded === 'object') {
      const { tabs, ...prefs } = loaded;
      Object.assign(S, prefs);
      // Clear legacy auto-saved #ffffff / #000000 default color so Dark=white / Light=black works cleanly
      if (S.color && !S.colorExplicit && /^#(?:fff|ffffff|000|000000)$/i.test(String(S.color).trim())) {
        S.color = '';
      }
      if (S.color) {
        lastTextColor = S.color;
        els.colorBar.style.background = S.color;
      }
      if (Array.isArray(tabs) && tabs.length) {
        S.tabs = tabs.map((t, i) => {
          const rawDiskHtml = t.type === 'text' && t.diskLoaded && /\.html?$/i.test(t.path || '') ? String(t.content || '') : '';
          const upgradeLegacyHtml =
            Boolean(rawDiskHtml) &&
            !/<meta\s+name=["']glyph-rich-text["']/i.test(rawDiskHtml) &&
            !/class=["'][^"']*\b(?:rt-todo|rt-poll|beta-wrap)\b/i.test(rawDiskHtml) &&
            /<(?:style|script|link|canvas|nav|header|main|footer|section)\b/i.test(rawDiskHtml);
          const resolvedType = upgradeLegacyHtml
            ? 'html'
            : Glyph.Syntax.LANGUAGES[t.type]
              ? t.type
              : 'plain';
          return {
            id: t.id || genId(),
            name: t.name || `Untitled-${i + 1}`,
            path: t.path || null,
            type: resolvedType,
            content:
              resolvedType === 'text' && t.diskLoaded && !/\.html?$/i.test(t.path || '')
                ? Glyph.RichEditor.plainTextToHtml(t.content || '')
                : resolvedType === 'text' && t.diskLoaded && /\.html?$/i.test(t.path || '')
                  ? (() => {
                      const doc = new DOMParser().parseFromString(t.content || '', 'text/html');
                      Glyph.Markdown.sanitizeDom(doc.body);
                      return doc.body.innerHTML;
                    })()
                  : normalizeLf(t.content || ''),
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
            security: t.security && t.security.enabled ? t.security : null,
            isLocked: Boolean(t.isLocked || (t.security && t.security.enabled)),
            rawEncrypted: t.rawEncrypted || '',
            lastEncryptedBlob: t.rawEncrypted || '',
            encMeta: t.encMeta || null,
            externallyModified: Boolean(t.externallyModified),
            fileMissing: Boolean(t.fileMissing)
          };
        });
      }
    }

    Glyph.Shortcuts.loadCustom(S.customShortcuts);

    if (!S.tabs.length) {
      S.tabs.push({
        id: genId(),
        name: 'Untitled-1',
        path: null,
        type: 'plain',
        content: '',
        saved: true,
        pinned: false,
        readOnly: false,
        eol: 'LF',
        mtime: null,
        view: null,
        scrollTop: 0,
        selStart: 0,
        selEnd: 0
      });
      S.activeId = S.tabs[0].id;
    } else if (
      S.tabs.length === 1 &&
      !S.tabs[0].path &&
      S.tabs[0].saved &&
      !(S.tabs[0].content || '').trim() &&
      /^Untitled-\d+$/i.test(S.tabs[0].name || '')
    ) {
      // Fresh app start with a single empty untitled tab always resets cleanly to Untitled-1
      S.tabs[0].name = 'Untitled-1';
    }

    applyThemeAndPalette();
    renderAll();

    // Initialize Schedule Events & Live Shared Tracker subscriptions
    if (Glyph.Schedule && typeof Glyph.Schedule.init === 'function') {
      Glyph.Schedule.init(els.btnSchedule);
    }
    if (global.api && global.api.sync) {
      if (typeof global.api.sync.getConfig === 'function') {
        try {
          const cfg = await global.api.sync.getConfig();
          if (cfg && cfg.ok) syncServerConfig = { ...syncServerConfig, ...cfg };
        } catch {}
      }
      global.api.sync.onRemoteUpdate((payload) => handleIncomingRemoteSync(payload));
      global.api.sync.onStatus((st) => {
        if (st && st.tabId) {
          const tab = S.tabs.find((x) => x.id === st.tabId);
          if (tab && tab.syncShareCode) {
            if (tab.type === 'tracker') {
              Glyph.Tracker.setSyncState(st.tabId, {
                isShared: true,
                status: st.status,
                detail: st.detail || '',
                shareCode: tab.syncShareCode
              });
            } else if (isLiveFileTab(tab)) {
              const prev = fileSyncState.get(st.tabId) || {};
              fileSyncState.set(st.tabId, {
                ...prev,
                status: st.status,
                detail: st.detail || ''
              });
              if (st.tabId === S.activeId) updateFileSyncButton();
            }
          }
        }
      });
      // Smart connection conservation: connect ONLY the active live-synced tab on startup;
      // background live trackers, markdown & plain text notes stay in zero-connection standby until clicked!
      for (const tab of S.tabs) {
        if (isLiveSyncableTab(tab) && tab.syncShareCode) {
          const isCurrent = tab.id === S.activeId;
          const keepLive = isCurrent || tab.type === 'tracker';
          if (tab.type === 'tracker') {
            Glyph.Tracker.setSyncState(tab.id, {
              isShared: true,
              status: 'connecting',
              shareCode: tab.syncShareCode
            });
          } else if (isLiveFileTab(tab)) {
            fileSyncState.set(tab.id, {
              status: isCurrent ? 'connecting' : 'standby',
              detail: '',
              baseContent: normalizeLf(tab.content || '')
            });
            if (isCurrent) updateFileSyncButton();
          }
          global.api.sync.subscribe({
            tabId: tab.id,
            shareCode: tab.syncOwnerShareCode || tab.syncShareCode,
            startPaused: !keepLive
          }).catch(() => {});
        }
      }
      if (typeof global.api.onFocusTab === 'function') {
        global.api.onFocusTab((tabId) => {
          if (tabId && S.tabs.some((x) => x.id === tabId)) switchTab(tabId);
        });
      }
      const applyQuickCaptureItem = (item) => {
        if (!item || !item.text) return;
        const txt = String(item.text).trim();
        if (!txt) return;
        const now = new Date();
        const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        if (item.target === 'daily') {
          const dayName = `Daily-${now.toISOString().slice(0, 10)}.md`;
          let tab = S.tabs.find((x) => x.name === dayName && !x.isLocked);
          const entry = `- **[${hhmm}]** ${txt}`;
          if (!tab) {
            createTab({ name: dayName, type: 'md', content: `# Daily Notes (${now.toISOString().slice(0, 10)})\n\n${entry}\n`, saved: false });
          } else {
            tab.content = (tab.content ? tab.content.replace(/\s+$/, '') + '\n' : '') + entry + '\n';
            tab.saved = false;
            if (tab.id === S.activeId && els.ed) {
              els.ed.value = tab.content;
              handleContentEdited();
            } else {
              Glyph.Storage.scheduleDraft(tab, S);
              renderTabs();
            }
          }
          Glyph.UI.toast(`Captured to ${dayName}`, 'success');
        } else if (item.target === 'tracker') {
          let trkTab = S.tabs.find((x) => x.type === 'tracker' && !x.isLocked && !x.readOnly);
          if (!trkTab) {
            createTrackerTab('Quick Tasks');
            trkTab = curTab();
          }
          if (trkTab && trkTab.type === 'tracker') {
            const parsed = Glyph.Tracker.parseOrCreate(trkTab.content, trkTab.name);
            const textCol = (parsed.columns || []).find((c) => c.type === 'text') || (parsed.columns || []).find((c) => c.type !== 'checkbox');
            const sec = parsed.sections && parsed.sections[0];
            if (sec && textCol) {
              const row = Glyph.Tracker.createEmptyRow(parsed.columns);
              row.cells[textCol.id] = txt;
              sec.rows.unshift(row);
              trkTab.content = Glyph.Tracker.serialize(parsed);
              trkTab.saved = false;
              if (trkTab.id === S.activeId) Glyph.Tracker.loadTab(trkTab.id, trkTab.content, trkTab.name);
              Glyph.Storage.scheduleDraft(trkTab, S);
              if (trkTab.syncShareCode) scheduleSyncPush(trkTab, 250);
              renderTabs();
              Glyph.UI.toast(`Added task to "${trkTab.name}"`, 'success');
            }
          }
        } else {
          const title = txt.split('\n')[0].replace(/[^\w\s-]/g, '').trim().slice(0, 28) || 'Quick-Note';
          createTab({ name: `${title}.txt`, type: 'plain', content: txt, saved: false });
          Glyph.UI.toast('Captured as new Note', 'success');
        }
      };
      if (typeof global.api.onQuickCapture === 'function') {
        global.api.onQuickCapture(applyQuickCaptureItem);
      }
      if (typeof global.api.takePendingQuickCaptures === 'function') {
        global.api.takePendingQuickCaptures().then((list) => {
          if (Array.isArray(list)) list.forEach(applyQuickCaptureItem);
        }).catch(() => {});
      }
    }

    // Pull any files passed on cold-start launch (double-click from Files / CLI) AFTER session restore
    if (global.api && typeof global.api.takePendingFiles === 'function') {
      try {
        const launchFiles = await global.api.takePendingFiles();
        if (Array.isArray(launchFiles) && launchFiles.length) {
          ingestOpenedFiles(launchFiles);
        }
      } catch {}
    }

    focusEditor();

    // Non-blocking silent update check on launch (only when GitHub repo is configured)
    setTimeout(checkUpdatesSilentlyOnBoot, 4500);
  }

  /* ---------- Visual Tab Cycling (Matches Left-to-Right Pinned + Unpinned Order) ---------- */
  function cycleTabByDir(dir = 1) {
    const ordered = [...S.tabs.filter((t) => t.pinned), ...S.tabs.filter((t) => !t.pinned)];
    if (ordered.length < 2) return;
    const idx = ordered.findIndex((t) => t.id === S.activeId);
    const cur = idx >= 0 ? idx : 0;
    const step = dir < 0 ? -1 : 1;
    const next = ordered[(cur + step + ordered.length) % ordered.length];
    if (next) switchTab(next.id);
  }

  /* ---------- Clipboard Ring, Smart Paste Auto-Clean & Instant Format Converter ---------- */
  // In-memory ONLY: remembers snippets copied inside secured/encrypted tabs so OS-focus sync never records them
  const sensitiveClipSet = new Set();
  let lastSyncedOsClipText = '';

  function normalizeClipKey(txt) {
    return String(txt || '').replace(/\r\n/g, '\n');
  }

  function markSensitiveClip(text) {
    const k = normalizeClipKey(text);
    if (!k.trim()) return;
    sensitiveClipSet.add(k);
    if (sensitiveClipSet.size > 40) {
      const first = sensitiveClipSet.values().next().value;
      if (first !== undefined) sensitiveClipSet.delete(first);
    }
    lastSyncedOsClipText = k;
  }

  async function readSystemClipboard() {
    let text = '';
    let html = '';
    if (global.api && typeof global.api.clipboardRead === 'function') {
      try {
        const res = await global.api.clipboardRead();
        if (typeof res === 'string') {
          text = res;
        } else if (res && typeof res === 'object') {
          text = typeof res.text === 'string' ? res.text : '';
          html = typeof res.html === 'string' ? res.html : '';
        }
      } catch {}
    }
    if (!text && !html && navigator.clipboard && typeof navigator.clipboard.read === 'function') {
      try {
        const clipItems = await navigator.clipboard.read();
        for (const ci of clipItems) {
          if (!html && ci.types.includes('text/html')) html = await (await ci.getType('text/html')).text();
          if (!text && ci.types.includes('text/plain')) text = await (await ci.getType('text/plain')).text();
        }
      } catch {}
    }
    if (!text && navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      try {
        text = (await navigator.clipboard.readText()) || '';
      } catch {}
    }
    return { text: String(text || ''), html: String(html || '') };
  }

  async function writeSystemClipboard(text) {
    const str = String(text ?? '');
    lastSyncedOsClipText = normalizeClipKey(str);
    try {
      if (global.api && typeof global.api.clipboardWrite === 'function') {
        await global.api.clipboardWrite(str);
        return true;
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch {}
    return false;
  }

  function recordClipSafe(text, html = '') {
    if (!Glyph.ClipTools) return false;
    const norm = normalizeClipKey(text);
    if (!norm.trim()) return false;
    const t = curTab();
    if (t && (isSecuredTab(t) || t.isLocked)) {
      markSensitiveClip(norm);
      return false;
    }
    if (sensitiveClipSet.has(norm)) return false;
    lastSyncedOsClipText = norm;
    return Glyph.ClipTools.record(norm, { isSensitive: false, html: String(html || '') });
  }

  async function captureClipboardFromActiveTab() {
    const t = curTab();
    const isSens = Boolean(t && (isSecuredTab(t) || t.isLocked));
    const clip = await readSystemClipboard();
    let txt = clip.text;
    let html = clip.html;
    if (!txt) {
      const sel = global.getSelection && global.getSelection();
      if (sel && sel.toString()) txt = sel.toString();
      else if (els.ed && els.ed.selectionEnd > els.ed.selectionStart) {
        txt = els.ed.value.slice(els.ed.selectionStart, els.ed.selectionEnd);
      }
    }
    if (!txt) return;
    if (isSens) {
      markSensitiveClip(txt);
      return;
    }
    recordClipSafe(txt, html);
  }

  async function syncOsClipboardToRing() {
    if (!Glyph.ClipTools) return;
    const t = curTab();
    if (t && (isSecuredTab(t) || t.isLocked)) return;
    const clip = await readSystemClipboard();
    const norm = normalizeClipKey(clip.text);
    if (!norm.trim() || norm === lastSyncedOsClipText || sensitiveClipSet.has(norm)) return;
    lastSyncedOsClipText = norm;
    const existing = Glyph.ClipTools.getItems();
    if (existing.length && existing[0].text === norm) return;
    Glyph.ClipTools.record(norm, { isSensitive: false, html: clip.html });
  }

  function capturePasteTarget() {
    const active = document.activeElement;
    const t = curTab();
    if (active && (active.tagName === 'TEXTAREA' || (active.tagName === 'INPUT' && /^(text|search|url|tel|email|)$/i.test(active.type || '')))) {
      return {
        kind: 'input',
        el: active,
        start: typeof active.selectionStart === 'number' ? active.selectionStart : active.value.length,
        end: typeof active.selectionEnd === 'number' ? active.selectionEnd : active.value.length
      };
    }
    if (active && els.rt && (active === els.rt || els.rt.contains(active))) {
      const sel = global.getSelection && global.getSelection();
      const range = sel && sel.rangeCount > 0 && els.rt.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
      return { kind: 'rt', el: els.rt, range, isSplit: false };
    }
    if (active && els.splitRt && (active === els.splitRt || els.splitRt.contains(active))) {
      const sel = global.getSelection && global.getSelection();
      const range = sel && sel.rangeCount > 0 && els.splitRt.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
      return { kind: 'rt', el: els.splitRt, range, isSplit: true };
    }
    if (isExcel() && Glyph.ExcelView) return { kind: 'excel' };
    if (isRich() && els.rt) return { kind: 'rt', el: els.rt, range: null, isSplit: false };
    if (t && !isSpecialSurface(t) && els.ed) {
      return {
        kind: 'input',
        el: els.ed,
        start: typeof els.ed.selectionStart === 'number' ? els.ed.selectionStart : els.ed.value.length,
        end: typeof els.ed.selectionEnd === 'number' ? els.ed.selectionEnd : els.ed.value.length
      };
    }
    return { kind: 'copy-only' };
  }

  function insertSnippetIntoActiveTab(text, html = '', target = null) {
    const t = curTab();
    const outText = String(text ?? '');
    const tgt = target || capturePasteTarget();

    // 1. Direct input / textarea target (Main CodeEditor, Split Editor, Tracker row input, Find bar, etc.)
    if (tgt && tgt.kind === 'input' && tgt.el && document.contains(tgt.el)) {
      if (tgt.el === els.ed) {
        if (!t || t.isLocked || t.readOnly) {
          writeSystemClipboard(outText);
          Glyph.UI.toast('Tab is read-only — copied snippet to clipboard', 'info');
          return;
        }
        const s = Math.min(tgt.start ?? els.ed.value.length, els.ed.value.length);
        const en = Math.min(Math.max(s, tgt.end ?? s), els.ed.value.length);
        els.ed.focus();
        Glyph.CodeEditor.replaceRange(s, en, outText, s + outText.length, s + outText.length);
        handleContentEdited();
        return;
      }
      if (!tgt.el.disabled && !tgt.el.readOnly) {
        const curVal = tgt.el.value || '';
        const s = Math.min(tgt.start ?? curVal.length, curVal.length);
        const en = Math.min(Math.max(s, tgt.end ?? s), curVal.length);
        tgt.el.focus();
        tgt.el.value = curVal.slice(0, s) + outText + curVal.slice(en);
        try { tgt.el.setSelectionRange(s + outText.length, s + outText.length); } catch {}
        tgt.el.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
    }

    // 2. Rich Text surface (#rt or #split-rt) with exact saved Range restoration
    if (tgt && tgt.kind === 'rt' && tgt.el && document.contains(tgt.el)) {
      if (!tgt.isSplit && (!t || t.isLocked || t.readOnly)) {
        writeSystemClipboard(outText);
        Glyph.UI.toast('Tab is read-only — copied snippet to clipboard', 'info');
        return;
      }
      if (tgt.el.contentEditable === 'false') {
        writeSystemClipboard(outText);
        Glyph.UI.toast('Pane is read-only — copied snippet to clipboard', 'info');
        return;
      }
      tgt.el.focus();
      try {
        const sel = global.getSelection && global.getSelection();
        if (sel) {
          sel.removeAllRanges();
          if (tgt.range && tgt.el.contains(tgt.range.startContainer)) {
            sel.addRange(tgt.range);
          } else {
            const r = document.createRange();
            r.selectNodeContents(tgt.el);
            r.collapse(false);
            sel.addRange(r);
          }
        }
      } catch {}
      if (html) document.execCommand('insertHTML', false, html);
      else document.execCommand('insertText', false, outText);
      if (tgt.isSplit) tgt.el.dispatchEvent(new Event('input', { bubbles: true }));
      else handleContentEdited();
      return;
    }

    // 3. Excel Sheet
    if ((tgt && tgt.kind === 'excel') || (isExcel() && Glyph.ExcelView)) {
      if (!t || t.isLocked || t.readOnly) {
        writeSystemClipboard(outText);
        Glyph.UI.toast('Sheet is read-only — copied snippet to clipboard', 'info');
        return;
      }
      Glyph.ExcelView.paste(outText);
      return;
    }

    // 4. Fallback for non-editable tabs (PDF, Draw, etc.): copy directly to OS clipboard
    writeSystemClipboard(outText);
    Glyph.UI.toast('Copied snippet to clipboard', 'info');
  }

  async function openClipboardRing() {
    if (!Glyph.ClipTools) return;
    const savedTarget = capturePasteTarget();
    await syncOsClipboardToRing();
    Glyph.ClipTools.openRingModal({
      onPaste(entry, mode) {
        if (!entry) return;
        const isClean = mode === 'clean';
        const pasteText = isClean ? Glyph.ClipTools.cleanPlainText(entry.text) : entry.text;
        const pasteHtml = isClean && savedTarget.kind === 'rt' && entry.html
          ? Glyph.ClipTools.cleanRichHtml(entry.html)
          : '';
        writeSystemClipboard(pasteText);
        insertSnippetIntoActiveTab(pasteText, pasteHtml, savedTarget);
        if (isClean) Glyph.UI.toast('Smart Pasted cleaned snippet', 'success', 1600);
      },
      onToast: Glyph.UI.toast
    });
  }

  async function runSmartPaste(mode = 'clean') {
    if (!Glyph.ClipTools) return;
    const savedTarget = capturePasteTarget();
    const clip = await readSystemClipboard();
    const rawText = clip.text;
    const rawHtml = clip.html;
    if (!rawText && !rawHtml) {
      Glyph.UI.toast('Clipboard is empty', 'info');
      return;
    }
    const t = curTab();
    if (mode === 'md-table') {
      const parsed = Glyph.ClipTools.detectAndParseGrid({ text: rawText, html: rawHtml });
      if (!parsed) {
        Glyph.UI.toast('No table / CSV / TSV found in clipboard', 'info');
        return;
      }
      insertSnippetIntoActiveTab(Glyph.ClipTools.gridToMarkdownTable(parsed.grid), '', savedTarget);
      Glyph.UI.toast(`Pasted ${parsed.format} as Markdown Table`, 'success');
      return;
    }
    if (savedTarget.kind === 'rt' && rawHtml) {
      const cleanedHtml = Glyph.ClipTools.cleanRichHtml(rawHtml);
      insertSnippetIntoActiveTab(Glyph.ClipTools.cleanPlainText(rawText), cleanedHtml, savedTarget);
      Glyph.UI.toast('Smart Pasted (cleaned formatting)', 'success', 1600);
      return;
    }
    if (t && t.type === 'md' && savedTarget.el === els.ed) {
      const parsed = Glyph.ClipTools.detectAndParseGrid({ text: rawText, html: rawHtml });
      if (parsed && parsed.grid.length >= 2 && parsed.grid[0].length >= 2) {
        insertSnippetIntoActiveTab(Glyph.ClipTools.gridToMarkdownTable(parsed.grid), '', savedTarget);
        Glyph.UI.toast(`Smart Pasted ${parsed.format} as Markdown Table`, 'success');
        return;
      }
    }
    insertSnippetIntoActiveTab(Glyph.ClipTools.cleanPlainText(rawText), '', savedTarget);
    Glyph.UI.toast('Smart Pasted cleaned text', 'success', 1600);
  }

  function openFormatConverter() {
    if (!Glyph.ClipTools) return;
    const t = curTab();
    if (!t || t.isLocked) { Glyph.UI.toast('Unlock tab first', 'warning'); return; }
    let sourceText = '';
    let sourceHtml = '';
    let excelJson = null;
    if (t.type === 'excel') {
      excelJson = Glyph.ExcelView ? Glyph.ExcelView.serialize() : t.content;
    } else if (t.type === 'text' && els.rt) {
      const sel = global.getSelection();
      if (sel && !sel.isCollapsed && els.rt.contains(sel.anchorNode)) {
        const div = document.createElement('div');
        div.appendChild(sel.getRangeAt(0).cloneContents());
        sourceHtml = div.innerHTML;
        sourceText = sel.toString();
      } else {
        sourceHtml = els.rt.innerHTML;
        sourceText = els.rt.innerText || '';
      }
    } else if (!isSpecialSurface(t) && els.ed) {
      const s = els.ed.selectionStart || 0;
      const en = els.ed.selectionEnd || 0;
      sourceText = en > s ? els.ed.value.slice(s, en) : (els.ed.value || '');
    }
    Glyph.ClipTools.openConverterModal({
      sourceText,
      sourceHtml,
      excelJson,
      tabName: t.name,
      onOpenTab({ name, type, content }) {
        createTab({ name, type, content, saved: false });
      },
      onReplace(nextText, msg) {
        if (t.type === 'text' && els.rt) {
          els.rt.innerText = nextText;
          handleContentEdited();
        } else if (!isSpecialSurface(t) && els.ed) {
          const s = els.ed.selectionStart || 0;
          const en = els.ed.selectionEnd || 0;
          if (en > s) Glyph.CodeEditor.replaceRange(s, en, nextText, s, s + nextText.length);
          else Glyph.CodeEditor.replaceRange(0, els.ed.value.length, nextText, 0, 0);
          handleContentEdited();
        }
        if (msg) Glyph.UI.toast(msg, 'success');
      },
      onToast: Glyph.UI.toast
    });
  }

  document.addEventListener('copy', () => {
    setTimeout(captureClipboardFromActiveTab, 30);
  });
  document.addEventListener('cut', () => {
    setTimeout(captureClipboardFromActiveTab, 30);
  });

  function openRichShortcutsManager() {
    if (!Glyph.RichShortcuts) return;
    Glyph.RichShortcuts.openManagerModal({
      customList: S.richShortcuts,
      betaEnabled: Boolean(S.betaTemplate),
      onSave(nextList) {
        S.richShortcuts = Array.isArray(nextList) ? nextList : [];
        Glyph.Storage.scheduleMeta(S);
        Glyph.UI.toast('Rich Text shortcuts saved', 'success');
      }
    });
  }

  Glyph.App = {
    getState: () => S,
    createTab,
    createTrackerTab,
    createExcelTab,
    createDrawTab,
    openFileSecurity,
    lockTabNow,
    unlockTab,
    checkAutoLockExpiredTabs,
    getTabAutoLockMinutes,
    openRichShortcutsManager,
    switchTab,
    togglePinTab,
    closeTabById,
    closeOtherTabs,
    reopenClosedTab,
    changeTabType,
    setMdView,
    toggleTheme,
    setAppTheme,
    setWordWrap,
    setSpellCheck,
    setAutoSuggest,
    setAutoFindOnSelect,
    setMultiWordSelect,
    setCodeFolding,
    setSqlInsertPair,
    updateSqlInsertPairHighlight,
    setShowWhitespace,
    setBetaTemplate,
    getBetaTemplateConfig,
    setBetaTemplateConfig,
    openBetaTemplate,
    openBetaTemplateSettings,
    toggleReadOnlyTab,
    openTabToSide,
    closeSplitPane,
    swapSplitTabs,
    openSearchAllTabs,
    setCsvView,
    openClipboardRing,
    runSmartPaste,
    openFormatConverter,
    openStickyNotes,
    openScheduleEvents,
    openSharedTrackerModal,
    startSharingTab,
    stopSharingTab,
    joinSharedTrackerByCode,
    toggleBookmarkAction,
    nextBookmarkAction,
    prevBookmarkAction,
    copyBookmarkedAction,
    extractBookmarkedAction,
    deleteBookmarkedAction,
    openFilterLinesAction,
    openPrefixSuffixAction,
    runMicroUtility,
    syncResponsiveToolbar,
    updateTabScrollArrows,
    openEmojiPickerAt,
    showEditorContextMenu,
    convertCaseString,
    openAiRefine,
    openAiSummary,
    openDiffChecker,
    openUpdateChecker,
    openSettings,
    openShortcutsEditor,
    openPalette,
    openRecentFilesDropdown,
    formatJsonAction,
    formatSqlAction,
    singleLineSqlAction,
    formatHtmlXmlAction,
    transformSelectionOrDoc,
    applyTextColor,
    runActionById
  };

  document.addEventListener('DOMContentLoaded', boot);
})(window);
