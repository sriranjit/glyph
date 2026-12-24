'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  /* ---------- Complete Customizable Shortcuts Registry ---------- */
  const DEFINITIONS = [
    { id: 'file.newTab',         category: 'File',   label: 'New Tab',                    defaultCombo: 'Ctrl+N' },
    { id: 'file.newTabAlt',      category: 'File',   label: 'New Tab (Alt)',              defaultCombo: 'Ctrl+T' },
    { id: 'file.open',           category: 'File',   label: 'Open File(s)',               defaultCombo: 'Ctrl+O' },
    { id: 'file.save',           category: 'File',   label: 'Save',                       defaultCombo: 'Ctrl+S' },
    { id: 'file.saveAs',         category: 'File',   label: 'Save As',                    defaultCombo: 'Ctrl+Shift+S' },
    { id: 'tab.close',           category: 'Tabs',   label: 'Close Current Tab',          defaultCombo: 'Ctrl+W' },
    { id: 'tab.reopen',          category: 'Tabs',   label: 'Reopen Closed Tab',          defaultCombo: 'Ctrl+Shift+T' },
    { id: 'tab.next',            category: 'Tabs',   label: 'Next Tab',                   defaultCombo: 'Ctrl+Tab' },
    { id: 'tab.prev',            category: 'Tabs',   label: 'Previous Tab',               defaultCombo: 'Ctrl+Shift+Tab' },

    { id: 'view.commandPalette', category: 'View',   label: 'Command Palette',            defaultCombo: 'Ctrl+K' },
    { id: 'view.sidebar',        category: 'View',   label: 'Toggle Sidebar',             defaultCombo: 'Ctrl+\\' },
    { id: 'view.fullscreen',     category: 'View',   label: 'Toggle Full Screen',         defaultCombo: 'Shift+F11' },
    { id: 'view.zen',            category: 'View',   label: 'Focus / Zen Mode',           defaultCombo: 'F11' },
    { id: 'view.theme',          category: 'View',   label: 'Toggle Light / Dark Mode',   defaultCombo: 'Ctrl+Shift+L' },
    { id: 'view.wordWrap',       category: 'View',   label: 'Toggle Word Wrap',           defaultCombo: 'Alt+Z' },
    { id: 'view.mdCycle',        category: 'View',   label: 'Cycle Markdown View',        defaultCombo: 'Ctrl+Alt+M' },
    { id: 'view.zoomIn',         category: 'View',   label: 'Zoom In',                    defaultCombo: 'Ctrl+=' },
    { id: 'view.zoomOut',        category: 'View',   label: 'Zoom Out',                   defaultCombo: 'Ctrl+-' },
    { id: 'view.zoomReset',      category: 'View',   label: 'Reset Zoom (100%)',          defaultCombo: 'Ctrl+0' },

    { id: 'edit.find',           category: 'Edit',   label: 'Find',                       defaultCombo: 'Ctrl+F' },
    { id: 'edit.replace',        category: 'Edit',   label: 'Find & Replace',             defaultCombo: 'Ctrl+H' },
    { id: 'edit.searchAll',      category: 'Edit',   label: 'Search Across All Open Tabs',defaultCombo: 'Ctrl+Shift+F' },
    { id: 'edit.findNext',       category: 'Edit',   label: 'Next Find Match',            defaultCombo: 'F3' },
    { id: 'edit.findPrev',       category: 'Edit',   label: 'Previous Find Match',        defaultCombo: 'Shift+F3' },
    { id: 'edit.goToLine',       category: 'Edit',   label: 'Go to Line',                 defaultCombo: 'Ctrl+G' },
    { id: 'edit.toggleBookmark', category: 'Edit',   label: 'Toggle Line Bookmark',       defaultCombo: 'Ctrl+F2' },
    { id: 'edit.nextBookmark',   category: 'Edit',   label: 'Next Line Bookmark',         defaultCombo: 'F2' },
    { id: 'edit.prevBookmark',   category: 'Edit',   label: 'Previous Line Bookmark',     defaultCombo: 'Shift+F2' },
    { id: 'edit.fold',           category: 'Edit',   label: 'Fold Code / Block',          defaultCombo: 'Ctrl+Shift+[' },
    { id: 'edit.unfold',         category: 'Edit',   label: 'Unfold Code / Block',        defaultCombo: 'Ctrl+Shift+]' },
    { id: 'edit.comment',        category: 'Edit',   label: 'Toggle Line Comment',        defaultCombo: 'Ctrl+/' },
    { id: 'edit.deleteLine',     category: 'Edit',   label: 'Delete Line',                defaultCombo: 'Ctrl+D' },
    { id: 'edit.selectLine',     category: 'Edit',   label: 'Select Line',                defaultCombo: 'Ctrl+L' },
    { id: 'edit.duplicate',      category: 'Edit',   label: 'Duplicate Line / Selection', defaultCombo: 'Ctrl+Shift+D' },
    { id: 'edit.formatJson',     category: 'Edit',   label: 'Format JSON',                defaultCombo: 'Ctrl+Alt+J' },
    { id: 'edit.formatSql',      category: 'Edit',   label: 'Format SQL',                 defaultCombo: 'Ctrl+Alt+Q' },
    { id: 'edit.singleLineSql',  category: 'Edit',   label: 'SQL: Single Line per Query', defaultCombo: 'Ctrl+Alt+Shift+Q' },
    { id: 'edit.timestamp',      category: 'Edit',   label: 'Insert Date & Time',         defaultCombo: 'F5' },
    { id: 'edit.emoji',          category: 'Edit',   label: 'Insert Emoji',               defaultCombo: 'Ctrl+.' },
    { id: 'ai.refine',           category: 'AI',     label: 'AI Refine Text (Gemini)',    defaultCombo: 'Ctrl+Shift+R' },
    { id: 'ai.summarize',        category: 'AI',     label: 'AI Summarize Document',      defaultCombo: 'Ctrl+Shift+M' },
    { id: 'tools.diff',          category: 'Tools',  label: 'Diff Checker (Side-by-Side)',defaultCombo: 'Ctrl+Alt+D' },
    { id: 'tools.stickyNotes',   category: 'Tools',  label: 'Floating Sticky Notes',      defaultCombo: 'Ctrl+Alt+S' },
    { id: 'tools.schedule',      category: 'Tools',  label: 'Schedule Events & Calendar', defaultCombo: 'Ctrl+Alt+E' },
    { id: 'tools.clipboardRing', category: 'Tools',  label: 'Clipboard Ring & Paste Stack', defaultCombo: 'Ctrl+Shift+V' },
    { id: 'tools.quickCapture',  category: 'Tools',  label: 'Quick Capture Spotlight',    defaultCombo: 'Ctrl+Shift+Space' },
    { id: 'edit.smartPaste',     category: 'Edit',   label: 'Smart Paste Auto-Clean',     defaultCombo: 'Ctrl+Alt+V' },

    { id: 'format.bold',         category: 'Format', label: 'Bold (Rich & Markdown)',     defaultCombo: 'Ctrl+B' },
    { id: 'format.italic',       category: 'Format', label: 'Italic (Rich & Markdown)',   defaultCombo: 'Ctrl+I' },
    { id: 'format.underline',    category: 'Format', label: 'Underline (Rich & Markdown)',defaultCombo: 'Ctrl+U' },
    { id: 'format.strike',       category: 'Format', label: 'Strikethrough',              defaultCombo: 'Ctrl+Shift+X' },

    { id: 'help.shortcuts',      category: 'Help',   label: 'Keyboard Shortcuts Editor',  defaultCombo: 'F1' }
  ];

  const DEF_MAP = new Map(DEFINITIONS.map((d) => [d.id, d]));
  let customMap = {}; // id -> combo string ('' means intentionally unbound)
  let onChangeCb = null;

  const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta']);

  function normalizeKeyName(rawKey, code) {
    if (code === 'Tab' || rawKey === 'ISO_Left_Tab') return 'Tab';
    if (!rawKey) return '';
    if (rawKey === ' ') return 'Space';
    if (rawKey === '+' || rawKey === '=') return '=';
    if (rawKey === '_' || rawKey === '-') return '-';
    if (rawKey === '?' && code === 'Slash') return '/';
    if (rawKey === '|' && code === 'Backslash') return '\\';
    if (/^f\d{1,2}$/i.test(rawKey)) return rawKey.toUpperCase();
    if (rawKey.length === 1) return rawKey.toUpperCase();
    if (rawKey === 'ArrowUp') return 'Up';
    if (rawKey === 'ArrowDown') return 'Down';
    if (rawKey === 'ArrowLeft') return 'Left';
    if (rawKey === 'ArrowRight') return 'Right';
    if (rawKey === 'Escape') return 'Esc';
    return rawKey;
  }

  function eventToCombo(e) {
    if (!e || MODIFIER_KEYS.has(e.key)) return '';
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    const key = normalizeKeyName(e.key, e.code);
    if (!key) return '';
    // Require a modifier unless it's a function key (F1..F12)
    const isFnKey = /^F\d{1,2}$/.test(key);
    if (!parts.length && !isFnKey) return '';
    parts.push(key);
    return parts.join('+');
  }

  function normalizeComboString(combo) {
    if (!combo) return '';
    const rawParts = String(combo).split('+').map((p) => p.trim()).filter(Boolean);
    let ctrl = false, alt = false, shift = false, key = '';
    for (const p of rawParts) {
      const low = p.toLowerCase();
      if (low === 'ctrl' || low === 'cmd' || low === 'meta' || low === 'cmdorctrl') ctrl = true;
      else if (low === 'alt' || low === 'option') alt = true;
      else if (low === 'shift') shift = true;
      else key = normalizeKeyName(p);
    }
    if (!key) return '';
    const out = [];
    if (ctrl) out.push('Ctrl');
    if (alt) out.push('Alt');
    if (shift) out.push('Shift');
    out.push(key);
    return out.join('+');
  }

  function loadCustom(saved) {
    customMap = {};
    if (saved && typeof saved === 'object') {
      for (const [id, combo] of Object.entries(saved)) {
        if (!DEF_MAP.has(id)) continue;
        customMap[id] = combo === '' ? '' : normalizeComboString(combo);
      }
    }
  }

  function exportCustom() {
    return { ...customMap };
  }

  function getCombo(id) {
    if (Object.prototype.hasOwnProperty.call(customMap, id)) {
      return customMap[id];
    }
    const def = DEF_MAP.get(id);
    return def ? def.defaultCombo : '';
  }

  function isCustomized(id) {
    if (!Object.prototype.hasOwnProperty.call(customMap, id)) return false;
    const def = DEF_MAP.get(id);
    return !def || customMap[id] !== def.defaultCombo;
  }

  function findConflict(combo, excludeId) {
    const norm = normalizeComboString(combo);
    if (!norm) return null;
    for (const def of DEFINITIONS) {
      if (def.id === excludeId) continue;
      if (getCombo(def.id) === norm) return def;
    }
    return null;
  }

  function setCustom(id, combo) {
    if (!DEF_MAP.has(id)) return { ok: false };
    const norm = combo === '' ? '' : normalizeComboString(combo);
    const conflict = norm ? findConflict(norm, id) : null;
    if (conflict) {
      // Unbind conflicting command so two actions never double-fire on one keystroke
      customMap[conflict.id] = '';
    }
    const def = DEF_MAP.get(id);
    if (norm === def.defaultCombo) {
      delete customMap[id];
    } else {
      customMap[id] = norm;
    }
    if (typeof onChangeCb === 'function') onChangeCb(exportCustom());
    return { ok: true, combo: norm, clearedConflict: conflict };
  }

  function resetOne(id) {
    if (!DEF_MAP.has(id)) return;
    const def = DEF_MAP.get(id);
    // If another command stole this default combo, clear that conflict too
    const conflict = findConflict(def.defaultCombo, id);
    if (conflict) customMap[conflict.id] = '';
    delete customMap[id];
    if (typeof onChangeCb === 'function') onChangeCb(exportCustom());
  }

  function resetAll() {
    customMap = {};
    if (typeof onChangeCb === 'function') onChangeCb(exportCustom());
  }

  function matchEvent(e) {
    const combo = eventToCombo(e);
    if (!combo) return null;
    for (const def of DEFINITIONS) {
      if (getCombo(def.id) === combo) return def.id;
    }
    return null;
  }

  Glyph.Shortcuts = {
    DEFINITIONS,
    loadCustom,
    exportCustom,
    getCombo,
    isCustomized,
    findConflict,
    setCustom,
    resetOne,
    resetAll,
    eventToCombo,
    normalizeComboString,
    matchEvent,
    onChange(cb) {
      onChangeCb = cb;
    }
  };
})(window);
