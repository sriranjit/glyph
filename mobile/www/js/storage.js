'use strict';

(function (global) {
  const GM = (global.GlyphMobile = global.GlyphMobile || {});
  const STORAGE_KEY = 'glyph_mobile_store_v1';

  function genId(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function defaultState() {
    const now = Date.now();
    return {
      notes: [
        {
          id: genId('note'),
          title: 'Welcome to Glyph Mobile.txt',
          content:
            'Welcome to Glyph Mobile!\n\n- Tap the Sync button on any Note or Tracker to get a QR / Share Code.\n- Scan a QR code from Desktop Glyph to live-edit together in real time.\n- All data works offline-first on your phone.',
          updatedAt: now,
          syncShareCode: null,
          syncStatus: '',
          syncBaseContent: null
        }
      ],
      todos: [
        { id: genId('todo'), text: 'Try Live Sync with Desktop Glyph', done: false, priority: 'High', createdAt: now, updatedAt: now },
        { id: genId('todo'), text: 'Explore Notes, Tracker & Stickies tabs', done: false, priority: 'Medium', createdAt: now, updatedAt: now }
      ],
      trackers: [],
      stickies: [
        {
          id: genId('stk'),
          title: 'Quick Thought',
          content: 'Tap + anytime to capture fast reminders or ideas.',
          color: '#7c6bff',
          updatedAt: now
        }
      ],
      schedules: [],
      bookmarks: [],
      settings: {
        theme: 'dark', // dark | light
        fontSize: 15,
        wordWrap: true,
        firebaseDbUrl: ''
      }
    };
  }

  function load() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const def = defaultState();
      const mergedSettings = {
        ...def.settings,
        ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {})
      };
      if (mergedSettings.theme !== 'dark' && mergedSettings.theme !== 'light') {
        mergedSettings.theme = 'dark';
      }
      return {
        notes: Array.isArray(parsed.notes) ? parsed.notes : def.notes,
        todos: Array.isArray(parsed.todos) ? parsed.todos : def.todos,
        trackers: Array.isArray(parsed.trackers) ? parsed.trackers : [],
        stickies: Array.isArray(parsed.stickies) ? parsed.stickies : def.stickies,
        schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
        settings: mergedSettings
      };
    } catch {
      return defaultState();
    }
  }

  function save(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  function exportBackupJson(state) {
    return JSON.stringify(
      {
        glyphMobileBackup: 1,
        exportedAt: new Date().toISOString(),
        data: state
      },
      null,
      2
    );
  }

  function parseBackupJson(rawText) {
    const parsed = JSON.parse(rawText);
    const data = parsed && parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    if (!data || (!Array.isArray(data.notes) && !Array.isArray(data.todos) && !Array.isArray(data.trackers) && !Array.isArray(data.stickies))) {
      throw new Error('Not a valid Glyph Mobile backup file.');
    }
    const def = defaultState();
    return {
      notes: Array.isArray(data.notes) ? data.notes : [],
      todos: Array.isArray(data.todos) ? data.todos : [],
      trackers: Array.isArray(data.trackers) ? data.trackers : [],
      stickies: Array.isArray(data.stickies) ? data.stickies : [],
      schedules: Array.isArray(data.schedules) ? data.schedules : [],
      bookmarks: Array.isArray(data.bookmarks) ? data.bookmarks : [],
      settings: { ...def.settings, ...(data.settings || {}) }
    };
  }

  GM.Storage = {
    STORAGE_KEY,
    genId,
    defaultState,
    load,
    save,
    exportBackupJson,
    parseBackupJson
  };
})(window);
