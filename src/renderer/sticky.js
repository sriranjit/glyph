'use strict';

(() => {
  const api = window.api && window.api.sticky;
  const $ = (id) => document.getElementById(id);

  const orbBtn = $('sticky-orb-btn');
  const orbBadge = $('sticky-orb-badge');
  const cardEl = $('sticky-card');
  const tabsEl = $('sticky-tabs');
  const titleEl = $('sticky-title');
  const bodyEl = $('sticky-body');
  const metaEl = $('sticky-meta');
  const opacityEl = $('sticky-opacity');

  const CUSTOM_THEME_VARS = [
    '--bg-editor', '--fg-editor', '--bg-toolbar', '--bg-chrome',
    '--bg-sidebar', '--accent', '--bg-selection', '--border'
  ];

  let state = {
    mode: 'card',
    activeId: 'sticky-1',
    opacity: 0.96,
    notes: [
      { id: 'sticky-1', title: 'Quick Note', content: '', updatedAt: Date.now() }
    ]
  };
  let saveTimer = null;

  function applyMainTheme(themePayload) {
    if (!themePayload || typeof themePayload !== 'object') return;
    const root = document.documentElement;
    const base = themePayload.theme === 'light' ? 'light' : 'dark';
    const appTheme = themePayload.appTheme || base;
    root.dataset.theme = base;
    if (appTheme === 'dark' || appTheme === 'light') {
      delete root.dataset.appTheme;
    } else {
      root.dataset.appTheme = appTheme;
    }
    const custom = (themePayload.customTheme && typeof themePayload.customTheme === 'object') ? themePayload.customTheme : {};
    for (const v of CUSTOM_THEME_VARS) {
      if (custom[v]) root.style.setProperty(v, custom[v]);
      else root.style.removeProperty(v);
    }
  }

  function activeNote() {
    let n = state.notes.find((x) => x.id === state.activeId);
    if (!n) {
      n = state.notes[0];
      if (n) state.activeId = n.id;
    }
    return n;
  }

  function applyModeUI(mode) {
    state.mode = mode === 'orb' ? 'orb' : 'card';
    document.body.dataset.mode = state.mode;
    if (orbBadge) orbBadge.textContent = String(state.notes.length);
  }

  function applyOpacityUI(val) {
    const clamped = Math.max(0.55, Math.min(1, Number(val) || 0.96));
    state.opacity = clamped;
    if (cardEl) cardEl.style.opacity = String(clamped);
    if (opacityEl) opacityEl.value = String(Math.round(clamped * 100));
  }

  function updateMeta() {
    const n = activeNote();
    const text = (n && n.content) || '';
    const lines = text ? text.split('\n').length : 0;
    if (metaEl) metaEl.textContent = `${text.length} ch · ${lines} ln`;
  }

  function renderTabs() {
    if (!tabsEl) return;
    tabsEl.innerHTML = '';
    state.notes.forEach((n, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'st-tab-pill' + (n.id === state.activeId ? ' active' : '');
      btn.textContent = (n.title || '').trim() || `Note ${idx + 1}`;
      btn.title = btn.textContent;
      btn.addEventListener('click', () => {
        state.activeId = n.id;
        renderAll();
        scheduleSave();
      });
      tabsEl.appendChild(btn);
    });
    if (orbBadge) orbBadge.textContent = String(state.notes.length);
  }

  function renderAll() {
    const n = activeNote();
    if (!n) return;
    if (titleEl && titleEl.value !== (n.title || '')) titleEl.value = n.title || '';
    if (bodyEl && bodyEl.value !== (n.content || '')) bodyEl.value = n.content || '';
    renderTabs();
    applyOpacityUI(state.opacity);
    applyModeUI(state.mode);
    updateMeta();
  }

  function persistNow() {
    clearTimeout(saveTimer);
    if (!api) return;
    api.save({
      activeId: state.activeId,
      opacity: state.opacity,
      notes: state.notes
    }).catch(() => {});
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistNow, 260);
  }

  /* ---------- Orb Pointer Drag + Click-to-Expand ---------- */
  if (orbBtn) {
    let dragging = false;
    let moved = false;
    let startScreenX = 0;
    let startScreenY = 0;
    let startWinX = 0;
    let startWinY = 0;

    orbBtn.addEventListener('pointerdown', async (e) => {
      if (e.button !== 0) return;
      dragging = true;
      moved = false;
      startScreenX = e.screenX;
      startScreenY = e.screenY;
      try { orbBtn.setPointerCapture(e.pointerId); } catch {}
      if (api) {
        const pos = await api.getPosition();
        startWinX = pos.x;
        startWinY = pos.y;
      }
    });

    orbBtn.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.screenX - startScreenX;
      const dy = e.screenY - startScreenY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
      if (moved && api) {
        api.setPosition(startWinX + dx, startWinY + dy);
      }
    });

    const finishPointer = (e) => {
      if (!dragging) return;
      dragging = false;
      try { orbBtn.releasePointerCapture(e.pointerId); } catch {}
      if (!moved) {
        if (api) api.setMode('card');
        else applyModeUI('card');
        setTimeout(() => { if (bodyEl) bodyEl.focus(); }, 60);
      }
    };
    orbBtn.addEventListener('pointerup', finishPointer);
    orbBtn.addEventListener('pointercancel', finishPointer);
  }

  /* ---------- Card Controls ---------- */
  $('sticky-add-btn').addEventListener('click', () => {
    const id = `sticky-${Date.now().toString(36)}`;
    state.notes.push({
      id,
      title: `Note ${state.notes.length + 1}`,
      content: '',
      updatedAt: Date.now()
    });
    state.activeId = id;
    renderAll();
    persistNow();
    if (bodyEl) bodyEl.focus();
  });

  $('sticky-collapse-btn').addEventListener('click', () => {
    persistNow();
    if (api) api.setMode('orb');
    else applyModeUI('orb');
  });

  $('sticky-close-btn').addEventListener('click', () => {
    persistNow();
    if (api) api.close();
  });

  $('sticky-send-btn').addEventListener('click', () => {
    const n = activeNote();
    if (!n || !api) return;
    persistNow();
    api.sendToMain({ title: n.title || 'Sticky Note', content: n.content || '' });
  });

  titleEl.addEventListener('input', () => {
    const n = activeNote();
    if (!n) return;
    n.title = titleEl.value;
    n.updatedAt = Date.now();
    renderTabs();
    scheduleSave();
  });

  bodyEl.addEventListener('input', () => {
    const n = activeNote();
    if (!n) return;
    n.content = bodyEl.value;
    n.updatedAt = Date.now();
    updateMeta();
    scheduleSave();
  });

  $('sticky-check-btn').addEventListener('click', () => {
    const n = activeNote();
    if (!n || !bodyEl) return;
    const pos = bodyEl.selectionStart || bodyEl.value.length;
    const before = bodyEl.value.slice(0, pos);
    const after = bodyEl.value.slice(bodyEl.selectionEnd || pos);
    const needsNl = before.length && !before.endsWith('\n');
    const insert = (needsNl ? '\n' : '') + '☐ ';
    bodyEl.value = before + insert + after;
    const nextPos = before.length + insert.length;
    bodyEl.selectionStart = bodyEl.selectionEnd = nextPos;
    n.content = bodyEl.value;
    n.updatedAt = Date.now();
    updateMeta();
    scheduleSave();
    bodyEl.focus();
  });

  $('sticky-open-glyph-btn')?.addEventListener('click', () => {
    if (api && api.openMain) api.openMain();
  });

  $('sticky-copy-btn').addEventListener('click', () => {
    const n = activeNote();
    if (!n) return;
    const text = n.content || '';
    if (window.api && window.api.clipboardWrite) window.api.clipboardWrite(text);
    else if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    const btn = $('sticky-copy-btn');
    const old = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = old; }, 1100);
  });

  $('sticky-del-btn').addEventListener('click', () => {
    if (state.notes.length <= 1) {
      const n = activeNote();
      if (n) {
        n.title = 'Quick Note';
        n.content = '';
        n.updatedAt = Date.now();
      }
    } else {
      const idx = state.notes.findIndex((x) => x.id === state.activeId);
      state.notes.splice(idx, 1);
      state.activeId = state.notes[Math.max(0, idx - 1)].id;
    }
    renderAll();
    persistNow();
  });

  opacityEl.addEventListener('input', () => {
    applyOpacityUI(Number(opacityEl.value) / 100);
    scheduleSave();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.mode === 'card') {
      e.preventDefault();
      persistNow();
      if (api) api.setMode('orb');
      else applyModeUI('orb');
    }
  });

  if (api && api.onModeChanged) {
    api.onModeChanged((mode) => {
      applyModeUI(mode);
    });
  }
  if (api && api.onThemeChanged) {
    api.onThemeChanged((themePayload) => {
      applyMainTheme(themePayload);
    });
  }

  /* ---------- Expose theme hook & Init ---------- */
  window.__glyphStickyApplyTheme = applyMainTheme;

  (async () => {
    if (api) {
      try {
        const loaded = await api.load();
        if (loaded && loaded.mainTheme) {
          applyMainTheme(loaded.mainTheme);
        }
        if (loaded && Array.isArray(loaded.notes) && loaded.notes.length) {
          state = {
            mode: loaded.mode === 'orb' ? 'orb' : 'card',
            activeId: loaded.activeId || loaded.notes[0].id,
            opacity: typeof loaded.opacity === 'number' ? loaded.opacity : 0.96,
            notes: loaded.notes
          };
        }
      } catch {}
    }
    renderAll();
  })();
})();
