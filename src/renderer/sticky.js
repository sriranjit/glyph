'use strict';

(() => {
  const api = window.api && window.api.sticky;
  const $ = (id) => document.getElementById(id);

  const orbBtn = $('sticky-orb-btn');
  const orbBadge = $('sticky-orb-badge');
  const cardEl = $('sticky-card');
  const tabsEl = $('sticky-tabs');
  const tabsLeftBtn = $('sticky-tabs-left');
  const tabsRightBtn = $('sticky-tabs-right');
  const findBtn = $('sticky-find-btn');
  const findBar = $('sticky-find-bar');
  const sfToggleRep = $('sf-toggle-rep');
  const sfRepRow = $('sf-rep-row');
  const sfQuery = $('sf-query');
  const sfReplace = $('sf-replace');
  const sfCase = $('sf-case');
  const sfCount = $('sf-count');
  const sfPrev = $('sf-prev');
  const sfNext = $('sf-next');
  const sfClose = $('sf-close');
  const sfRepOne = $('sf-rep-one');
  const sfRepAll = $('sf-rep-all');
  const undoToast = $('sticky-undo-toast');
  const undoMsg = $('sticky-undo-msg');
  const undoBtn = $('sticky-undo-btn');
  const titleEl = $('sticky-title');
  const bodyEl = $('sticky-body');
  const metaEl = $('sticky-meta');
  const opacityEl = $('sticky-opacity');

  let findMatches = [];
  let findIdx = -1;
  let findCaseSensitive = false;
  let lastClosedNote = null;
  let undoToastTimer = null;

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

  function syncTabScrollArrows() {
    if (!tabsEl || !tabsLeftBtn || !tabsRightBtn) return;
    const overflow = tabsEl.scrollWidth > tabsEl.clientWidth + 2;
    if (!overflow) {
      tabsLeftBtn.classList.add('hide');
      tabsRightBtn.classList.add('hide');
      return;
    }
    tabsLeftBtn.classList.toggle('hide', tabsEl.scrollLeft <= 2);
    tabsRightBtn.classList.toggle('hide', tabsEl.scrollLeft + tabsEl.clientWidth >= tabsEl.scrollWidth - 2);
  }

  function closeNoteById(id) {
    const idx = state.notes.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const target = state.notes[idx];
    const hasContent = Boolean((target.content || '').trim() || ((target.title || '').trim() && target.title !== 'Quick Note'));
    if (state.notes.length <= 1) {
      if (hasContent) lastClosedNote = { note: { ...target }, idx, wasSingle: true };
      target.title = 'Quick Note';
      target.content = '';
      target.updatedAt = Date.now();
    } else {
      lastClosedNote = { note: { ...target }, idx, wasSingle: false };
      state.notes.splice(idx, 1);
      if (state.activeId === id) {
        state.activeId = state.notes[Math.max(0, idx - 1)].id;
      }
    }
    if (hasContent && undoToast && undoMsg) {
      undoMsg.textContent = `Closed "${(lastClosedNote.note.title || 'Note').slice(0, 22)}"`;
      undoToast.classList.remove('hide');
      clearTimeout(undoToastTimer);
      undoToastTimer = setTimeout(() => { undoToast.classList.add('hide'); }, 4500);
    }
    renderAll();
    persistNow();
  }

  function renderTabs() {
    if (!tabsEl) return;
    tabsEl.innerHTML = '';
    let activePill = null;
    state.notes.forEach((n, idx) => {
      const pill = document.createElement('div');
      pill.role = 'tab';
      pill.tabIndex = 0;
      const isAct = n.id === state.activeId;
      pill.className = 'st-tab-pill' + (isAct ? ' active' : '');
      const labelText = (n.title || '').trim() || `Note ${idx + 1}`;
      pill.title = `${labelText} (middle-click to close)`;

      const lbl = document.createElement('span');
      lbl.className = 'st-tab-lbl';
      lbl.textContent = labelText;
      pill.appendChild(lbl);

      const xBtn = document.createElement('button');
      xBtn.type = 'button';
      xBtn.className = 'st-tab-x';
      xBtn.textContent = '×';
      xBtn.title = `Close ${labelText}`;
      xBtn.setAttribute('aria-label', `Close ${labelText}`);
      xBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeNoteById(n.id);
      });
      pill.appendChild(xBtn);

      pill.addEventListener('click', () => {
        state.activeId = n.id;
        renderAll();
        scheduleSave();
      });
      pill.addEventListener('auxclick', (ev) => {
        if (ev.button === 1) {
          ev.preventDefault();
          closeNoteById(n.id);
        }
      });
      tabsEl.appendChild(pill);
      if (isAct) activePill = pill;
    });
    if (orbBadge) orbBadge.textContent = String(state.notes.length);
    requestAnimationFrame(() => {
      if (activePill && typeof activePill.scrollIntoView === 'function') {
        activePill.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      }
      syncTabScrollArrows();
    });
  }

  /* ---------- Find & Replace inside Sticky Notes ---------- */
  function recomputeFind(selectCurrent = false) {
    if (!bodyEl || !sfQuery || !sfCount) return;
    const q = sfQuery.value || '';
    findMatches = [];
    if (q) {
      const hay = findCaseSensitive ? bodyEl.value : bodyEl.value.toLowerCase();
      const needle = findCaseSensitive ? q : q.toLowerCase();
      let from = 0;
      while (from <= hay.length) {
        const hit = hay.indexOf(needle, from);
        if (hit < 0) break;
        findMatches.push({ start: hit, end: hit + needle.length });
        from = hit + Math.max(1, needle.length);
      }
    }
    if (!findMatches.length) {
      findIdx = -1;
      sfCount.textContent = q ? '0/0' : '';
      return;
    }
    if (findIdx < 0 || findIdx >= findMatches.length) findIdx = 0;
    sfCount.textContent = `${findIdx + 1}/${findMatches.length}`;
    if (selectCurrent) highlightCurrentMatch();
  }

  function highlightCurrentMatch() {
    if (!bodyEl || findIdx < 0 || !findMatches[findIdx]) return;
    const m = findMatches[findIdx];
    bodyEl.focus({ preventScroll: true });
    bodyEl.setSelectionRange(m.start, m.end);
    // Scroll textarea roughly to matched line
    const lineNum = bodyEl.value.slice(0, m.start).split('\n').length - 1;
    const lineH = parseFloat(getComputedStyle(bodyEl).lineHeight) || 20;
    bodyEl.scrollTop = Math.max(0, lineNum * lineH - bodyEl.clientHeight / 3);
    if (sfCount) sfCount.textContent = `${findIdx + 1}/${findMatches.length}`;
  }

  function stepFind(delta) {
    if (!findMatches.length) recomputeFind(false);
    if (!findMatches.length) return;
    findIdx = (findIdx + delta + findMatches.length) % findMatches.length;
    highlightCurrentMatch();
  }

  function openStickyFind(showReplace = false) {
    if (!findBar || !sfQuery) return;
    findBar.classList.remove('hide');
    if (findBtn) findBtn.classList.add('active');
    if (sfRepRow && sfToggleRep) {
      sfRepRow.classList.toggle('hide', !showReplace);
      sfToggleRep.textContent = showReplace ? '▾' : '▸';
    }
    if (bodyEl && bodyEl.selectionEnd > bodyEl.selectionStart) {
      const sel = bodyEl.value.slice(bodyEl.selectionStart, bodyEl.selectionEnd);
      if (sel && !sel.includes('\n') && sel.length <= 80) sfQuery.value = sel;
    }
    recomputeFind(false);
    sfQuery.focus();
    sfQuery.select();
  }

  function closeStickyFind() {
    if (!findBar) return;
    findBar.classList.add('hide');
    if (findBtn) findBtn.classList.remove('active');
    findMatches = [];
    findIdx = -1;
    bodyEl?.focus();
  }

  function replaceOneMatch() {
    if (!bodyEl || !sfQuery || !sfReplace) return;
    if (!findMatches.length) recomputeFind(false);
    if (!findMatches.length) return;
    if (findIdx < 0) findIdx = 0;
    const m = findMatches[findIdx];
    const rep = sfReplace.value;
    bodyEl.value = bodyEl.value.slice(0, m.start) + rep + bodyEl.value.slice(m.end);
    const n = activeNote();
    if (n) { n.content = bodyEl.value; n.updatedAt = Date.now(); }
    updateMeta();
    scheduleSave();
    recomputeFind(true);
  }

  function replaceAllMatches() {
    if (!bodyEl || !sfQuery || !sfReplace) return;
    const q = sfQuery.value;
    if (!q) return;
    recomputeFind(false);
    if (!findMatches.length) return;
    const rep = sfReplace.value;
    let out = '';
    let last = 0;
    for (const m of findMatches) {
      out += bodyEl.value.slice(last, m.start) + rep;
      last = m.end;
    }
    out += bodyEl.value.slice(last);
    bodyEl.value = out;
    const n = activeNote();
    if (n) { n.content = bodyEl.value; n.updatedAt = Date.now(); }
    updateMeta();
    scheduleSave();
    recomputeFind(false);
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
    if (findBar && !findBar.classList.contains('hide')) recomputeFind(false);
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
    closeNoteById(state.activeId);
  });

  // Tab scroll arrows & horizontal wheel scrolling
  tabsLeftBtn?.addEventListener('click', () => {
    if (tabsEl) tabsEl.scrollBy({ left: -120, behavior: 'smooth' });
  });
  tabsRightBtn?.addEventListener('click', () => {
    if (tabsEl) tabsEl.scrollBy({ left: 120, behavior: 'smooth' });
  });
  tabsEl?.addEventListener('scroll', syncTabScrollArrows);
  tabsEl?.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      tabsEl.scrollLeft += e.deltaY;
      syncTabScrollArrows();
    }
  }, { passive: false });
  window.addEventListener('resize', syncTabScrollArrows);

  // Undo closed tab
  undoBtn?.addEventListener('click', () => {
    if (!lastClosedNote) return;
    clearTimeout(undoToastTimer);
    undoToast?.classList.add('hide');
    if (lastClosedNote.wasSingle && state.notes.length === 1) {
      state.notes[0] = { ...lastClosedNote.note };
      state.activeId = state.notes[0].id;
    } else {
      const pos = Math.max(0, Math.min(lastClosedNote.idx, state.notes.length));
      state.notes.splice(pos, 0, { ...lastClosedNote.note });
      state.activeId = lastClosedNote.note.id;
    }
    lastClosedNote = null;
    renderAll();
    persistNow();
  });

  // Find & Replace controls
  findBtn?.addEventListener('click', () => {
    if (findBar && !findBar.classList.contains('hide')) closeStickyFind();
    else openStickyFind(false);
  });
  sfToggleRep?.addEventListener('click', () => {
    if (!sfRepRow) return;
    const show = sfRepRow.classList.contains('hide');
    sfRepRow.classList.toggle('hide', !show);
    sfToggleRep.textContent = show ? '▾' : '▸';
    if (show) sfReplace?.focus();
  });
  sfQuery?.addEventListener('input', () => { findIdx = 0; recomputeFind(false); });
  sfQuery?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); }
    else if (e.key === 'Escape') { e.preventDefault(); closeStickyFind(); }
  });
  sfReplace?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); replaceOneMatch(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeStickyFind(); }
  });
  sfCase?.addEventListener('click', () => {
    findCaseSensitive = !findCaseSensitive;
    sfCase.classList.toggle('active', findCaseSensitive);
    findIdx = 0;
    recomputeFind(false);
  });
  sfPrev?.addEventListener('click', () => stepFind(-1));
  sfNext?.addEventListener('click', () => stepFind(1));
  sfClose?.addEventListener('click', closeStickyFind);
  sfRepOne?.addEventListener('click', replaceOneMatch);
  sfRepAll?.addEventListener('click', replaceAllMatches);

  opacityEl.addEventListener('input', () => {
    applyOpacityUI(Number(opacityEl.value) / 100);
    scheduleSave();
  });

  document.addEventListener('keydown', (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 'f' && state.mode === 'card') {
      e.preventDefault();
      openStickyFind(false);
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'h' && state.mode === 'card') {
      e.preventDefault();
      openStickyFind(true);
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'n' && state.mode === 'card') {
      e.preventDefault();
      $('sticky-add-btn')?.click();
      return;
    }
    if (e.key === 'Escape' && state.mode === 'card') {
      e.preventDefault();
      if (findBar && !findBar.classList.contains('hide')) {
        closeStickyFind();
        return;
      }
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
