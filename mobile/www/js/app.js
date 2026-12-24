'use strict';

(function (global) {
  const GM = (global.GlyphMobile = global.GlyphMobile || {});
  const $ = (s) => document.querySelector(s);

  const ICONS = {
    glyph: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="7.8" y="2.8" width="11.2" height="14.6" rx="2.3" transform="rotate(7 13.4 10.1)" fill="#ffffff" fill-opacity="0.28"/><rect x="6.2" y="3.6" width="11.5" height="15" rx="2.3" transform="rotate(3 12 11.1)" fill="#ffffff" fill-opacity="0.52"/><rect x="4.6" y="4.5" width="12.2" height="15.4" rx="2.4" fill="#ffffff"/><path d="M13.2 4.5h2.1v4.2l-1.05-.9-1.05.9V4.5Z" fill="#38bdf8"/><rect x="8.2" y="10.4" width="6.2" height="1.35" rx="0.68" fill="#4f46e5"/><rect x="8.2" y="12.8" width="4.6" height="1.35" rx="0.68" fill="#8b7bff"/><rect x="8.2" y="15.2" width="5.5" height="1.2" rx="0.6" fill="#c4b5fd"/></svg>',
    back: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
    plus: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    qr: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3h-3M14 20h3M20 20h0"/></svg>',
    expand: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
    trash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    archive: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5" rx="1"/><line x1="10" y1="12" x2="14" y2="12"/></svg>',
    settings: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/></svg>',
    notes: '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    todo: '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
    tracker: '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>',
    stickies: '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3z"/><polyline points="15 3 15 9 21 9"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    sync: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>',
    check: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    floatWin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><rect x="11" y="11" width="8" height="8" rx="1.5" fill="currentColor" fill-opacity="0.22"/></svg>',
    draw: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/></svg>',
    bell: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
    calendar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    bookmark: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>',
    fullscreen: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>',
    fullscreenExit: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>',
    shield: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    lock: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    pdf: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
    photo: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>',
    upload: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
  };

  const STICKY_COLORS = ['#7c6bff', '#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#ef4444'];

  let state = GM.Storage.load();
  let activeTab = 'notes'; // notes | todo | tracker | stickies
  let activeNoteId = null;
  let activeTrackerId = null;
  let activePdfView = null; // { id, title, blobId, bytes, ctrl }
  let activeDrawController = null;
  let userFullScreen = false;
  let landscapeAutoFs = false;
  let landscapeFsDismissed = false;
  let unlockedNoteSecrets = new Map(); // noteId -> plaintext secret in-memory ONLY
  let firedScheduleIds = new Set();
  let importMode = 'txt'; // 'txt' | 'json' | 'bm-doc' | 'bm-photo' | 'pdf'
  let noteSearch = '';
  let noteSelectMode = false;
  let selectedNoteIds = new Set();
  let noteMdView = 'preview'; // 'preview' | 'source' (Markdown opens in Preview by default on mobile; no Split!)
  let todoFilter = 'all'; // all | active | done
  let showArchivedByTab = { notes: false, todo: false, tracker: false, stickies: false };
  let syncPushTimer = null;
  let noteHistory = { noteId: null, undo: [], redo: [] };
  let activeScannerCleanup = null;
  let overlayStatus = { supported: false, hasPermission: false, isRunning: false };
  let overlayPushTimer = null;
  let suppressOverlayPush = false;

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatRelTime(ts) {
    if (!ts) return '';
    const diff = Math.max(0, Date.now() - Number(ts));
    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function toast(msg, kind = 'info', duration = 2400, onUndo = null) {
    const root = $('#toast-root');
    if (!root) return;
    if (typeof onUndo === 'function') {
      root.innerHTML = '';
    } else {
      while (root.children.length >= 2) root.firstElementChild.remove();
    }
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    const span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);
    let timer = null;
    let dismissed = false;
    const dismiss = (dirX = 0, dirY = 0) => {
      if (dismissed) return;
      dismissed = true;
      if (timer) clearTimeout(timer);
      if (dirX || dirY) {
        el.style.transition = 'transform 0.18s ease-out, opacity 0.18s ease-out';
        el.style.transform = `translate3d(${dirX}px, ${dirY}px, 0)`;
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 180);
      } else {
        el.remove();
      }
    };
    if (typeof onUndo === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-undo-btn';
      btn.textContent = 'Undo';
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        dismiss();
        onUndo();
      });
      el.appendChild(btn);
    }

    // Swipe left, right, or down to dismiss any in-app mobile notification/toast
    let sx = 0;
    let sy = 0;
    let dx = 0;
    let dy = 0;
    let dragging = false;
    el.addEventListener('pointerdown', (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('button')) return;
      dragging = true;
      sx = ev.clientX;
      sy = ev.clientY;
      dx = 0;
      dy = 0;
      el.style.transition = 'none';
      try { el.setPointerCapture(ev.pointerId); } catch {}
    });
    el.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      dx = ev.clientX - sx;
      dy = Math.max(0, ev.clientY - sy);
      const dist = Math.max(Math.abs(dx), dy);
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      el.style.opacity = String(Math.max(0.2, 1 - dist / 140));
    });
    const finishSwipe = () => {
      if (!dragging) return;
      dragging = false;
      if (Math.abs(dx) >= 48) {
        dismiss(dx > 0 ? 220 : -220, dy);
      } else if (dy >= 40) {
        dismiss(dx, 120);
      } else {
        el.style.transition = 'transform 0.16s ease, opacity 0.16s ease';
        el.style.transform = '';
        el.style.opacity = '';
      }
    };
    el.addEventListener('pointerup', finishSwipe);
    el.addEventListener('pointercancel', finishSwipe);

    root.appendChild(el);
    timer = setTimeout(() => dismiss(), typeof onUndo === 'function' ? Math.max(duration, 4200) : duration);
  }

  function isMarkdownNote(note) {
    return Boolean(note && (note.fileType === 'md' || /\.(md|markdown)$/i.test(note.title || '')));
  }

  function isDrawNote(note) {
    return Boolean(note && (note.fileType === 'draw' || /\.gdraw$/i.test(note.title || '')));
  }

  function cleanupActiveDraw() {
    if (activeDrawController) {
      try { activeDrawController.destroy(); } catch {}
      activeDrawController = null;
    }
    userFullScreen = false;
    document.body.classList.remove('mob-draw-fs');
    syncNativeFullScreen(false);
  }

  function renderSanitizedMarkdown(mdText) {
    const raw = String(mdText || '');
    if (!raw.trim()) {
      return '<p class="md-preview-empty">Empty Markdown document — tap <b>Source</b> to start writing.</p>';
    }
    let html = '';
    try {
      if (global.marked && typeof global.marked.parse === 'function') {
        html = global.marked.parse(raw, { gfm: true, breaks: true });
      } else {
        html = `<pre>${esc(raw)}</pre>`;
      }
    } catch {
      html = `<pre>${esc(raw)}</pre>`;
    }
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    tpl.content.querySelectorAll('script, iframe, object, embed, style, link, meta, form').forEach((n) => n.remove());
    tpl.content.querySelectorAll('*').forEach((el) => {
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        const val = String(attr.value || '').trim().toLowerCase();
        if (name.startsWith('on') || ((name === 'href' || name === 'src') && /^javascript:/i.test(val))) {
          el.removeAttribute(attr.name);
        }
      }
      if (el.tagName === 'A') {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
      if (el.tagName === 'INPUT' && el.type === 'checkbox') {
        el.removeAttribute('disabled');
      }
    });
    return tpl.innerHTML;
  }

  /* ---------- Swipe-to-Archive (Right) & Swipe-to-Delete (Left) Engine ---------- */
  function wrapSwipeHtml(innerHtml, { kind, id, archived = false, extraClass = '' }) {
    const archLbl = archived ? 'Unarchive' : 'Archive';
    return `
      <div class="swipe-row${extraClass ? ' ' + extraClass : ''}${archived ? ' is-archived' : ''}" data-swipe-kind="${esc(kind)}" data-swipe-id="${esc(id)}">
        <div class="swipe-bg">
          <div class="swipe-act swipe-act-arch">${ICONS.archive}<span>${archLbl}</span></div>
          <div class="swipe-act swipe-act-del"><span>Delete</span>${ICONS.trash}</div>
        </div>
        <div class="swipe-fg">${innerHtml}</div>
      </div>
    `;
  }

  function deleteItemWithUndo(kind, id) {
    const map = { note: 'notes', todo: 'todos', tracker: 'trackers', sticky: 'stickies' };
    const listKey = map[kind];
    if (!listKey) return;
    const arr = state[listKey];
    const idx = arr.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const [removed] = arr.splice(idx, 1);
    if (removed.syncShareCode && (activeNoteId === id || activeTrackerId === id)) {
      syncClient.unwatch();
    }
    persist();
    render();
    toast('Deleted item', 'info', 4200, () => {
      state[listKey].splice(Math.min(idx, state[listKey].length), 0, removed);
      persist();
      render();
      toast('Restored', 'success', 1600);
    });
  }

  function toggleArchiveItemWithUndo(kind, id) {
    const map = { note: 'notes', todo: 'todos', tracker: 'trackers', sticky: 'stickies' };
    const listKey = map[kind];
    if (!listKey) return;
    const item = state[listKey].find((x) => x.id === id);
    if (!item) return;
    const prev = Boolean(item.archived);
    item.archived = !prev;
    item.updatedAt = Date.now();
    // If unarchiving last archived item, switch back to active view cleanly
    if (prev && state[listKey].filter((x) => x.archived).length === 0) {
      const tabKey = kind === 'note' ? 'notes' : kind === 'sticky' ? 'stickies' : kind;
      showArchivedByTab[tabKey] = false;
    }
    persist();
    render();
    toast(item.archived ? 'Archived' : 'Unarchived', 'info', 4200, () => {
      item.archived = prev;
      persist();
      render();
      toast('Undone', 'success', 1600);
    });
  }

  function bindSwipeRows(container) {
    if (!container) return;
    container.querySelectorAll('.swipe-row').forEach((row) => {
      const fg = row.querySelector('.swipe-fg');
      if (!fg) return;
      const kind = row.dataset.swipeKind;
      const id = row.dataset.swipeId;

      let startX = 0;
      let startY = 0;
      let dx = 0;
      let active = false;
      let horizontal = false;
      let trackingTouch = false;

      const begin = (x, y, target) => {
        if (target && target.closest('input, button, select, textarea, a')) return false;
        startX = x;
        startY = y;
        dx = 0;
        active = true;
        horizontal = false;
        row.classList.remove('swiping-right', 'swiping-left');
        return true;
      };

      const move = (x, y, cancelEvent) => {
        if (!active) return;
        const deltaX = x - startX;
        const deltaY = y - startY;
        if (!horizontal) {
          if (Math.abs(deltaY) > 10 && Math.abs(deltaY) > Math.abs(deltaX)) {
            active = false;
            return;
          }
          if (Math.abs(deltaX) > 10 && Math.abs(deltaX) > Math.abs(deltaY) * 1.15) {
            horizontal = true;
            row.classList.add('is-dragging');
          } else {
            return;
          }
        }
        if (cancelEvent) cancelEvent();
        dx = Math.max(-140, Math.min(140, deltaX));
        fg.style.transform = `translateX(${dx}px)`;
        row.classList.toggle('swiping-right', dx > 12);
        row.classList.toggle('swiping-left', dx < -12);
      };

      const finish = () => {
        if (!active) return;
        active = false;
        row.classList.remove('is-dragging');
        if (!horizontal) return;

        row.dataset.swipedAt = String(Date.now());
        const threshold = Math.min(92, Math.max(64, (row.offsetWidth || 320) * 0.27));
        if (dx >= threshold) {
          // Swipe RIGHT -> Archive / Unarchive
          fg.style.transform = 'translateX(108%)';
          setTimeout(() => toggleArchiveItemWithUndo(kind, id), 165);
        } else if (dx <= -threshold) {
          // Swipe LEFT -> Delete
          fg.style.transform = 'translateX(-108%)';
          setTimeout(() => deleteItemWithUndo(kind, id), 165);
        } else {
          fg.style.transform = '';
          row.classList.remove('swiping-right', 'swiping-left');
        }
        horizontal = false;
      };

      row.addEventListener('touchstart', (e) => {
        if (!e.touches || e.touches.length !== 1) return;
        trackingTouch = true;
        begin(e.touches[0].clientX, e.touches[0].clientY, e.target);
      }, { passive: true });
      row.addEventListener('touchmove', (e) => {
        if (!trackingTouch || !e.touches || !e.touches.length) return;
        move(e.touches[0].clientX, e.touches[0].clientY, () => { if (e.cancelable) e.preventDefault(); });
      }, { passive: false });
      row.addEventListener('touchend', () => {
        if (!trackingTouch) return;
        trackingTouch = false;
        finish();
      });
      row.addEventListener('touchcancel', () => {
        trackingTouch = false;
        active = false;
        horizontal = false;
        row.classList.remove('is-dragging', 'swiping-right', 'swiping-left');
        fg.style.transform = '';
      });

      // Mouse / Pointer support for desktop preview & automated E2E verification
      row.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch' || e.button !== 0) return;
        if (begin(e.clientX, e.clientY, e.target)) {
          try { row.setPointerCapture(e.pointerId); } catch {}
        }
      });
      row.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch' || !active) return;
        move(e.clientX, e.clientY, null);
      });
      row.addEventListener('pointerup', (e) => {
        if (e.pointerType === 'touch') return;
        finish();
      });
      row.addEventListener('pointercancel', (e) => {
        if (e.pointerType === 'touch') return;
        active = false;
        horizontal = false;
        row.classList.remove('is-dragging', 'swiping-right', 'swiping-left');
        fg.style.transform = '';
      });
    });
  }

  function wasJustSwiped(el) {
    const row = el && el.closest ? el.closest('.swipe-row') : null;
    if (!row || !row.dataset.swipedAt) return false;
    return Date.now() - Number(row.dataset.swipedAt) < 380;
  }

  function renderArchiveBarHtml(tabKey, archivedCount) {
    const viewing = Boolean(showArchivedByTab[tabKey]);
    if (!archivedCount && !viewing) return '';
    return `
      <div class="archive-bar">
        <button type="button" class="pill-btn${!viewing ? ' active' : ''}" data-arch-mode="active">Active</button>
        <button type="button" class="pill-btn${viewing ? ' active' : ''}" data-arch-mode="archived">Archived (${archivedCount})</button>
      </div>
    `;
  }

  function bindArchiveBar(tabKey, rerenderFn) {
    document.querySelectorAll('[data-arch-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        showArchivedByTab[tabKey] = btn.dataset.archMode === 'archived';
        rerenderFn();
      });
    });
  }

  function buildQrSvg(text, sizePx = 180) {
    if (!text || typeof global.qrcode !== 'function') return '';
    try {
      const qr = global.qrcode(0, 'M');
      qr.addData(String(text), 'Byte');
      qr.make();
      const n = qr.getModuleCount();
      const m = 4;
      const tot = n + m * 2;
      let path = '';
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (qr.isDark(r, c)) path += `M${c + m},${r + m}h1v1h-1z`;
        }
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tot} ${tot}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges"><rect width="${tot}" height="${tot}" fill="#ffffff"/><path d="${path}" fill="#0f172a"/></svg>`;
    } catch {
      return '';
    }
  }

  function recordMobileClip(text, sensitive = false) {
    if (sensitive) return;
    const clean = String(text || '').trim();
    if (!clean || clean.length > 20000) return;
    state.clipRing = state.clipRing || [];
    state.clipRing = state.clipRing.filter((x) => x.text !== clean);
    state.clipRing.unshift({ id: GM.Storage.genId('clp'), text: clean, ts: Date.now() });
    if (state.clipRing.length > 15) state.clipRing.length = 15;
    persist();
  }

  function openMobileClipRingSheet(onInsert = null) {
    state.clipRing = state.clipRing || [];
    const listHtml = state.clipRing.length
      ? `<div class="msch-list">${state.clipRing.map((c) => `
          <div class="msch-card">
            <div class="msch-info" data-mclip-use="${esc(c.id)}">
              <div class="msch-title">${esc(c.text.replace(/\s+/g, ' ').slice(0, 80))}</div>
              <div class="msch-meta">${c.text.length} chars · ${esc(formatRelTime(c.ts))}</div>
            </div>
            <button type="button" class="mini-del" data-mclip-del="${esc(c.id)}" aria-label="Remove">×</button>
          </div>`).join('')}</div>`
      : '<div style="text-align:center;padding:22px 8px;color:var(--fg-muted);font-size:13px">Clipboard Ring is empty. Copy non-encrypted notes or stickies to populate your paste stack.</div>';

    openSheet({
      title: 'Clipboard Ring',
      bodyHtml: `
        <div style="font-size:12px;color:var(--fg-muted);margin-bottom:10px">Tap any snippet to ${onInsert ? 'insert at cursor' : 'copy'}. Encrypted notes are never stored here.</div>
        ${listHtml}
      `,
      onBind(body, close) {
        body.querySelectorAll('[data-mclip-use]').forEach((el) => {
          el.addEventListener('click', async () => {
            const it = (state.clipRing || []).find((x) => x.id === el.dataset.mclipUse);
            if (!it) return;
            close();
            if (typeof onInsert === 'function') onInsert(it.text);
            else { await copyText(it.text); toast('Copied snippet', 'success'); }
          });
        });
        body.querySelectorAll('[data-mclip-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.clipRing = (state.clipRing || []).filter((x) => x.id !== btn.dataset.mclipDel);
            persist();
            openMobileClipRingSheet(onInsert);
          });
        });
      }
    });
  }

  async function copyText(text, sensitive = false) {
    if (!sensitive) recordMobileClip(text, false);
    try {
      if (global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.Clipboard) {
        await global.Capacitor.Plugins.Clipboard.write({ string: String(text || '') });
        return true;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(String(text || ''));
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = String(text || '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      return true;
    } catch {
      return false;
    }
  }

  function getOverlayPlugin() {
    if (global.__GLYPH_MOCK_OVERLAY) return global.__GLYPH_MOCK_OVERLAY;
    return (global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.GlyphStickyOverlay) || null;
  }

  function activeStickiesPayload() {
    return (state.stickies || []).filter((s) => !s.archived);
  }

  function pushStickiesToOverlay() {
    if (suppressOverlayPush) return;
    const plug = getOverlayPlugin();
    if (!plug || typeof plug.syncStickies !== 'function') return;
    clearTimeout(overlayPushTimer);
    overlayPushTimer = setTimeout(() => {
      const th = state.settings.theme === 'light' ? 'light' : 'dark';
      plug.syncStickies({ stickies: JSON.stringify(activeStickiesPayload()), theme: th }).catch(() => {});
    }, 120);
  }

  function mergeOverlayStickies(rawJson) {
    if (!rawJson) return;
    try {
      const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
      if (!Array.isArray(parsed)) return;
      const archived = (state.stickies || []).filter((s) => Boolean(s.archived));
      const cleanActive = parsed
        .filter((s) => s && typeof s === 'object')
        .map((s) => ({
          id: String(s.id || GM.Storage.genId('stk')),
          title: String(s.title ?? 'Sticky Note'),
          content: String(s.content ?? ''),
          color: String(s.color || STICKY_COLORS[0]),
          updatedAt: Number(s.updatedAt) || Date.now(),
          archived: false
        }));
      suppressOverlayPush = true;
      state.stickies = [...cleanActive, ...archived];
      GM.Storage.save(state);
      suppressOverlayPush = false;
      if (activeTab === 'stickies' && !activeNoteId && !activeTrackerId) {
        renderStickiesTab();
      }
    } catch {}
  }

  async function refreshOverlayStatus(andPull = false) {
    const plug = getOverlayPlugin();
    if (!plug || typeof plug.getStatus !== 'function') {
      overlayStatus = { supported: false, hasPermission: false, isRunning: false };
      return overlayStatus;
    }
    try {
      const st = await plug.getStatus();
      overlayStatus = {
        supported: st && st.supported !== false,
        hasPermission: Boolean(st && st.hasPermission),
        isRunning: Boolean(st && st.isRunning)
      };
      if (andPull && typeof plug.pullOverlayStickies === 'function') {
        const pulled = await plug.pullOverlayStickies();
        if (pulled && pulled.dirty && pulled.stickies) {
          mergeOverlayStickies(pulled.stickies);
        }
      }
      if (activeTab === 'stickies' && !activeNoteId && !activeTrackerId) {
        renderStickiesTab();
      }
    } catch {}
    return overlayStatus;
  }

  function openOverlayPermissionSheet() {
    const plug = getOverlayPlugin();
    openSheet({
      title: 'Float Sticky Notes Over Apps',
      bodyHtml: `
        <div style="font-size:13.5px;color:var(--fg-secondary);line-height:1.55;margin-bottom:14px">
          Allow <b>Display over other apps</b> for GlyphBook so your Sticky Notes can float as a draggable GlyphBook bubble on top of any app — just like Desktop GlyphBook.
        </div>
        <div style="font-size:12.5px;color:var(--fg-muted);margin-bottom:14px">
          You can close the floating bubble anytime with <b>×</b> — it never runs in the background once closed.
        </div>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-primary" id="btn-ovl-perm-open" style="flex:1">Open Android Settings</button>
          <button type="button" class="btn" id="btn-ovl-perm-cancel">Cancel</button>
        </div>
      `,
      onBind(body, close) {
        body.querySelector('#btn-ovl-perm-cancel').addEventListener('click', close);
        body.querySelector('#btn-ovl-perm-open').addEventListener('click', async () => {
          try {
            if (plug && typeof plug.requestPermission === 'function') {
              await plug.requestPermission();
            }
            close();
            toast('Enable "Display over other apps", then tap Float Now', 'info', 3600);
          } catch (err) {
            toast((err && err.message) || 'Could not open permission settings', 'error');
          }
        });
      }
    });
  }

  async function toggleFloatingStickyOverlay() {
    const plug = getOverlayPlugin();
    if (!plug) {
      toast('Floating overlay is available in the Android app', 'info');
      return;
    }
    try {
      const st = await refreshOverlayStatus(false);
      if (st.isRunning) {
        await plug.stopOverlay();
        overlayStatus.isRunning = false;
        renderStickiesTab();
        toast('Floating Sticky Notes stopped', 'info');
        return;
      }
      if (!st.hasPermission) {
        openOverlayPermissionSheet();
        return;
      }
      const th = state.settings.theme === 'light' ? 'light' : 'dark';
      await plug.startOverlay({
        stickies: JSON.stringify(activeStickiesPayload()),
        theme: th
      });
      overlayStatus.isRunning = true;
      renderStickiesTab();
      toast('Floating Sticky Notes active over apps!', 'success');
    } catch (err) {
      const msg = (err && err.message) || 'Could not toggle floating sticky notes';
      if (/permission|draw over|display over/i.test(msg)) {
        openOverlayPermissionSheet();
      } else {
        toast(msg, 'error');
      }
    }
  }

  function getSafeStateForStorage() {
    return {
      ...state,
      notes: (state.notes || []).map((n) => (n && n.encrypted ? { ...n, content: '' } : n))
    };
  }

  function persist() {
    GM.Storage.save(getSafeStateForStorage());
    pushStickiesToOverlay();
  }

  function applyTheme() {
    const th = state.settings.theme === 'light' ? 'light' : 'dark';
    state.settings.theme = th;
    document.documentElement.dataset.theme = th;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.content = th === 'light' ? '#ffffff' : '#171a23';
    }
    if (global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.StatusBar) {
      const sb = global.Capacitor.Plugins.StatusBar;
      try {
        sb.setOverlaysWebView({ overlay: true }).catch(() => {});
        sb.setStyle({ style: th === 'light' ? 'LIGHT' : 'DARK' }).catch(() => {});
      } catch {}
    }
    const sys = getSystemPlugin();
    if (sys && typeof sys.setSystemBarsTheme === 'function') {
      sys.setSystemBarsTheme({ theme: th }).catch(() => {});
    }
    pushStickiesToOverlay();
  }

  /* ---------- Live Sync Engine Wiring ---------- */
  const syncClient = GM.Sync.createSyncClient({
    onStatus({ itemId, status }) {
      const note = state.notes.find((n) => n.id === itemId);
      if (note) {
        note.syncStatus = status;
        if (activeNoteId === itemId) updateEditorSyncPill(note);
        return;
      }
      const trk = state.trackers.find((t) => t.id === itemId);
      if (trk) {
        trk.syncStatus = status;
        if (activeTrackerId === itemId) updateTrackerSyncPill(trk);
      }
    },
    onRemoteUpdate({ itemId, kind, data, isInitial = false, isOwnSender = false }) {
      if (kind === 'draw' || (data && data.kind === 'glyph-draw')) {
        const note = state.notes.find((n) => n.id === itemId);
        if (!note || !note.syncShareCode || !GM.Draw) return;
        const localScene = GM.Draw.parseOrCreate(note.content, note.title);
        const mergedScene = GM.Draw.mergeScenes(localScene, data);
        const mergedJson = GM.Draw.serialize(mergedScene);
        const remoteNormJson = GM.Draw.serialize(GM.Draw.parseOrCreate(data, note.title));
        const remoteTitle = String((data && data.title) || '').trim();
        if (remoteTitle) {
          const titled = remoteTitle.endsWith('.gdraw') ? remoteTitle : `${remoteTitle}.gdraw`;
          if (titled !== note.title) {
            note.title = titled;
            if (activeNoteId === note.id) {
              const titleEl = $('#note-editor-title');
              if (titleEl && document.activeElement !== titleEl) titleEl.value = note.title;
              $('#top-title').textContent = note.title;
            }
          }
        }
        if (mergedJson !== note.content) {
          note.content = mergedJson;
          note.updatedAt = Date.now();
          persist();
          if (activeNoteId === note.id && activeDrawController) {
            activeDrawController.applyRemoteScene(mergedScene);
          }
        }
        if (mergedJson !== remoteNormJson) {
          scheduleLivePush('draw', note, 250);
        }
        return;
      }

      if (kind === 'file') {
        const note = state.notes.find((n) => n.id === itemId);
        if (!note || !note.syncShareCode) return;
        const remoteContent = String((data && data.content) ?? '').replace(/\r\n/g, '\n');
        const remoteTitle = String((data && data.title) || '').trim();
        const isEncRemote = Boolean((data && data.encrypted) || (GM.CryptoFile && GM.CryptoFile.isEncryptedContent(remoteContent)));
        if (isEncRemote) {
          note.encrypted = true;
          note.encryptedBlob = remoteContent;
          if (remoteTitle && remoteTitle !== note.title) note.title = remoteTitle;
          const sec = unlockedNoteSecrets.get(note.id);
          if (sec && GM.CryptoFile) {
            GM.CryptoFile.decryptDocument(remoteContent, sec).then((dec) => {
              note.content = dec.content;
              note.updatedAt = Date.now();
              persist();
              if (activeNoteId === note.id) renderNoteEditor(note);
            }).catch(() => {});
          } else {
            note.content = '';
            persist();
            if (activeNoteId === note.id) renderNoteEditor(note);
          }
          return;
        }
        const remoteIsMd = Boolean((data && data.fileType === 'md') || /\.(md|markdown)$/i.test(remoteTitle));
        if (remoteIsMd && note.fileType !== 'md') note.fileType = 'md';
        const merged = note.syncReadOnly
          ? remoteContent
          : GM.Merge.mergeText3Way(note.syncBaseContent, note.content, remoteContent);
        note.syncBaseContent = merged;
        if (remoteTitle && remoteTitle !== note.title) note.title = remoteTitle;
        if (merged !== note.content) {
          note.content = merged;
          note.updatedAt = Date.now();
          persist();
          if (activeNoteId === note.id) {
            const ta = $('#note-editor-ta');
            const pv = $('#note-md-preview');
            const titleEl = $('#note-editor-title');
            if (titleEl && document.activeElement !== titleEl) titleEl.value = note.title;
            if (ta) {
              const s = ta.selectionStart || 0;
              const sc = ta.scrollTop;
              ta.value = merged;
              try { ta.setSelectionRange(Math.min(s, merged.length), Math.min(s, merged.length)); } catch {}
              ta.scrollTop = sc;
            }
            if (pv && isMarkdownNote(note) && noteMdView === 'preview') {
              pv.innerHTML = renderSanitizedMarkdown(merged);
              bindMarkdownPreviewCheckboxes(pv, note);
            }
            updateNoteStats(merged);
          }
        }
        if (!note.syncReadOnly && merged !== remoteContent) {
          scheduleLivePush('file', note, 250);
        }
        return;
      }

      const trk = state.trackers.find((t) => t.id === itemId);
      if (!trk || !trk.syncShareCode) return;
      const beforeObj = trk.data;
      const mergedData = trk.syncReadOnly
        ? GM.Merge.normalizeTrackerData(data, trk.data.title)
        : GM.Merge.mergeTrackerRemoteData(trk.data, data);
      const mergedStr = JSON.stringify(mergedData);
      const remoteStr = JSON.stringify(GM.Merge.normalizeTrackerData(data, trk.data.title));
      if (mergedStr !== JSON.stringify(beforeObj)) {
        trk.data = mergedData;
        trk.updatedAt = Date.now();
        persist();
        if (activeTrackerId === trk.id) renderTrackerDetail(trk);
        else if (activeTab === 'tracker' && !activeNoteId && !activePdfView) renderTrackerList();
      }
      if (!trk.syncReadOnly && mergedStr !== remoteStr) {
        scheduleLivePush('tracker', trk, 250);
      }
    }
  });

  function scheduleLivePush(kind, item, delayMs = 450) {
    if (!item || !item.syncShareCode || item.syncReadOnly) return;
    clearTimeout(syncPushTimer);
    syncPushTimer = setTimeout(async () => {
      syncPushTimer = null;
      if (!item.syncShareCode || item.syncReadOnly) return;
      const pushCode = item.syncOwnerShareCode || item.syncShareCode;
      if (item.encrypted && GM.CryptoFile) {
        const sec = unlockedNoteSecrets.get(item.id);
        let armored = item.encryptedBlob || '';
        if (sec) {
          try {
            armored = await GM.CryptoFile.encryptDocument({
              content: String(item.content || ''),
              type: isDrawNote(item) ? 'draw' : isMarkdownNote(item) ? 'md' : 'plain',
              secret: sec,
              mode: item.encMode || 'encrypt',
              hint: item.encHint || ''
            });
            item.encryptedBlob = armored;
            persist();
          } catch {}
        }
        if (!armored) return;
        await syncClient.pushPayload(item.id, pushCode, {
          v: 1,
          kind: 'file',
          encrypted: true,
          fileType: isDrawNote(item) ? 'draw' : isMarkdownNote(item) ? 'md' : 'plain',
          title: item.title || 'Protected Note.gsec',
          content: armored,
          updatedAt: Date.now()
        });
        return;
      }
      if (kind === 'draw') {
        if (!GM.Draw) return;
        const scene = GM.Draw.parseOrCreate(item.content, item.title);
        scene.title = String(item.title || scene.title || 'Shared Drawing').replace(/\.gdraw$/i, '');
        await syncClient.pushPayload(item.id, pushCode, scene);
      } else if (kind === 'file') {
        const text = String(item.content || '').replace(/\r\n/g, '\n');
        const isMd = isMarkdownNote(item);
        const res = await syncClient.pushPayload(item.id, pushCode, {
          v: 1,
          kind: 'file',
          fileType: isMd ? 'md' : 'plain',
          title: item.title || (isMd ? 'Shared Note.md' : 'Shared Note.txt'),
          content: text,
          updatedAt: Date.now()
        });
        if (res && res.ok) {
          item.syncBaseContent = text;
          persist();
        }
      } else {
        await syncClient.pushPayload(item.id, pushCode, item.data);
      }
    }, delayMs);
  }

  function syncLabel(st) {
    if (st === 'live') return 'Live';
    if (st === 'syncing') return 'Syncing…';
    if (st === 'connecting') return 'Connecting…';
    if (st === 'standby') return 'Standby';
    if (st === 'offline-queued') return 'Queued';
    if (st === 'offline') return 'Offline';
    if (st === 'error') return 'Error';
    return 'Sync';
  }

  function updateEditorSyncPill(note) {
    const btn = $('#btn-note-sync');
    if (!btn || !note) return;
    if (note.syncShareCode) {
      const st = note.syncStatus || 'connecting';
      btn.className = `sync-pill status-${st}`;
      btn.innerHTML = `<span class="dot"></span><span>${esc(syncLabel(st))}</span>`;
    } else {
      btn.className = 'sync-pill';
      btn.innerHTML = `${ICONS.sync}<span>Live Sync</span>`;
    }
  }

  function updateTrackerSyncPill(trk) {
    const btn = $('#btn-trk-sync');
    if (!btn || !trk) return;
    if (trk.syncShareCode) {
      const st = trk.syncStatus || 'connecting';
      btn.className = `sync-pill status-${st}`;
      btn.innerHTML = `<span class="dot"></span><span>${esc(syncLabel(st))}</span>`;
    } else {
      btn.className = 'sync-pill';
      btn.innerHTML = `${ICONS.sync}<span>Live Sync</span>`;
    }
  }

  /* ---------- Sheet / Modal Helper ---------- */
  function closeSheet() {
    if (typeof activeScannerCleanup === 'function') {
      activeScannerCleanup();
      activeScannerCleanup = null;
    }
    const root = $('#modal-root');
    if (root) root.innerHTML = '';
  }

  function openSheet({ title, bodyHtml, onBind }) {
    closeSheet();
    const root = $('#modal-root');
    root.innerHTML = `
      <div class="sheet-backdrop" id="sheet-backdrop">
        <div class="sheet-card" role="dialog" aria-modal="true">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <div class="sheet-title">${esc(title)}</div>
            <button type="button" class="icon-btn" id="sheet-close" aria-label="Close">${ICONS.close}</button>
          </div>
          <div id="sheet-body">${bodyHtml}</div>
        </div>
      </div>
    `;
    $('#sheet-close').addEventListener('click', closeSheet);
    $('#sheet-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'sheet-backdrop') closeSheet();
    });
    if (typeof onBind === 'function') onBind($('#sheet-body'), closeSheet);
  }

  /* ---------- Large QR Lightbox Overlay (Easy Scan) ---------- */
  function closeLargeQrLightbox() {
    const lb = $('#qr-lightbox');
    if (lb) lb.remove();
  }

  function exportQrPng(shareCode, label = 'GlyphBook-QR') {
    if (!shareCode || typeof global.qrcode !== 'function') return false;
    try {
      const qr = global.qrcode(0, 'M');
      qr.addData(String(shareCode), 'Byte');
      qr.make();
      const n = qr.getModuleCount();
      const scale = Math.max(8, Math.floor(640 / (n + 8)));
      const quiet = 4;
      const qrPx = (n + quiet * 2) * scale;
      const padX = 44;
      const topPad = 48;
      const botPad = 56;
      const canvas = document.createElement('canvas');
      canvas.width = qrPx + padX * 2;
      canvas.height = qrPx + topPad + botPad;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 22px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(label || 'GlyphBook Live Sync').slice(0, 38), canvas.width / 2, 32);
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(padX + (c + quiet) * scale, topPad + (r + quiet) * scale, scale, scale);
          }
        }
      }
      ctx.fillStyle = '#64748b';
      ctx.font = '600 15px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText('Scan or Upload in GlyphBook Live Sync', canvas.width / 2, canvas.height - 22);
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      const safeName = String(label || 'glyphbook').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'glyphbook';
      a.download = `${safeName}-qr.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast(`Exported ${safeName}-qr.png`, 'success');
      return true;
    } catch {
      toast('Could not export QR image', 'error');
      return false;
    }
  }

  function openLargeQrLightbox(shareCode, label = 'Live Sync QR') {
    closeLargeQrLightbox();
    const bigSvg = buildQrSvg(shareCode, 340);
    if (!bigSvg) return;
    const el = document.createElement('div');
    el.id = 'qr-lightbox';
    el.className = 'qr-lightbox';
    el.innerHTML = `
      <div class="qr-lightbox-title">${esc(label)}</div>
      <div class="qr-lightbox-sub">Hold camera steady to scan or export PNG</div>
      <div class="qr-lightbox-card" id="qr-lightbox-card">${bigSvg}</div>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        <button type="button" class="btn" id="qr-lightbox-export" style="min-width:130px">Export QR (PNG)</button>
        <button type="button" class="btn btn-primary" id="qr-lightbox-close" style="min-width:130px">Close Large QR</button>
      </div>
    `;
    el.querySelector('#qr-lightbox-export')?.addEventListener('click', (e) => {
      e.stopPropagation();
      exportQrPng(shareCode, label);
    });
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('#qr-lightbox-close')) closeLargeQrLightbox();
    });
    document.body.appendChild(el);
  }

  /* ---------- Full Screen (Portrait Manual + Auto Landscape on Rotate) & Native System ---------- */
  function getSystemPlugin() {
    if (global.__GLYPH_MOCK_SYSTEM) return global.__GLYPH_MOCK_SYSTEM;
    return (global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.GlyphSystem) || null;
  }

  function detectLandscape() {
    const orientType = (global.screen && global.screen.orientation && global.screen.orientation.type) || '';
    const isWideShort = global.innerWidth > global.innerHeight && global.innerHeight <= 640;
    if (/^landscape/i.test(orientType) && global.innerWidth > global.innerHeight) return true;
    return isWideShort;
  }

  function syncNativeFullScreen(enabled) {
    const on = Boolean(enabled);
    const exitPill = $('#btn-exit-fs');
    if (exitPill) exitPill.classList.toggle('hide', !on);
    const sys = getSystemPlugin();
    if (sys && typeof sys.setFullScreen === 'function') {
      sys.setFullScreen({ enabled: on }).catch(() => {});
    }
  }

  function applyFullScreenState() {
    const isLand = detectLandscape();
    if (!isLand) landscapeFsDismissed = false;
    landscapeAutoFs = isLand;
    const inDraw = Boolean(activeDrawController);
    const inPdf = Boolean(activePdfView && activePdfView.ctrl);

    // Full Screen Mode ONLY inside Draw Pad or PDF Viewer (auto-engages on landscape phone rotation!)
    if (!inDraw && !inPdf) {
      document.body.classList.remove('mob-draw-fs', 'mob-pdf-fs');
      syncNativeFullScreen(false);
      return;
    }

    const wantAutoLand = Boolean(landscapeAutoFs && !landscapeFsDismissed);
    if (inDraw && typeof activeDrawController.setFullScreen === 'function') {
      const target = wantAutoLand || userFullScreen;
      if (activeDrawController.isFullScreen() !== target) activeDrawController.setFullScreen(target, true);
      syncNativeFullScreen(target);
    } else if (inPdf && typeof activePdfView.ctrl.setFullScreen === 'function') {
      const target = wantAutoLand || userFullScreen;
      if (activePdfView.ctrl.isFullScreen() !== target) activePdfView.ctrl.setFullScreen(target, true);
      syncNativeFullScreen(target);
    }
  }

  function toggleMobileFullScreen() {
    const inDraw = Boolean(activeDrawController);
    const inPdf = Boolean(activePdfView && activePdfView.ctrl);
    if (!inDraw && !inPdf) {
      userFullScreen = false;
      syncNativeFullScreen(false);
      return;
    }
    const currentlyFs = inDraw ? activeDrawController.isFullScreen() : activePdfView.ctrl.isFullScreen();
    if (currentlyFs) {
      userFullScreen = false;
      if (landscapeAutoFs) landscapeFsDismissed = true;
    } else {
      userFullScreen = true;
      landscapeFsDismissed = false;
    }
    applyFullScreenState();
  }

  function cleanupActivePdf() {
    if (activePdfView) {
      if (activePdfView.ctrl && typeof activePdfView.ctrl.destroy === 'function') {
        try { activePdfView.ctrl.destroy(); } catch {}
      }
      activePdfView = null;
    }
    userFullScreen = false;
    document.body.classList.remove('mob-pdf-fs');
    syncNativeFullScreen(false);
  }

  async function openPdfViewer({ title = 'Document.pdf', blobId = null, bytes = null }) {
    cleanupActiveDraw();
    cleanupActivePdf();
    syncClient.unwatch();
    activeNoteId = null;
    activeTrackerId = null;
    activePdfView = { title, blobId, bytes, ctrl: null };
    updateChrome();
    if (!GM.PdfViewer) {
      toast('PDF viewer unavailable', 'error');
      return;
    }
    activePdfView.ctrl = await GM.PdfViewer.mount($('#main-surface'), {
      title,
      blobId,
      bytes,
      openSheet,
      onFullScreenChange(enabled, isAuto) {
        if (!isAuto) {
          userFullScreen = Boolean(enabled);
          if (!enabled && landscapeAutoFs) landscapeFsDismissed = true;
        }
        syncNativeFullScreen(enabled);
      }
    });
    applyFullScreenState();
  }

  /* ---------- Navigation & Header Chrome ---------- */
  function updateChrome() {
    const isDetail = Boolean(activeNoteId || activeTrackerId || activePdfView);
    const pill = $('#top-section-pill');
    $('#btn-back').classList.toggle('hide', !isDetail);
    $('#brand-icon').classList.toggle('hide', isDetail);
    if (pill) pill.classList.toggle('hide', isDetail);
    $('#bottom-nav').classList.toggle('hide', isDetail);
    $('#fab-add').classList.toggle('hide', isDetail || activeTab === 'todo' || (activeTab === 'notes' && noteSelectMode));
    $('#main-surface').classList.toggle('editor-mode', Boolean(activeNoteId || activePdfView));

    document.querySelectorAll('.nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === activeTab);
    });

    if (activePdfView) {
      $('#top-title').textContent = activePdfView.title || 'PDF Document';
    } else if (activeNoteId) {
      const note = state.notes.find((n) => n.id === activeNoteId);
      $('#top-title').textContent = (note && note.title) || 'Note';
    } else if (activeTrackerId) {
      const trk = state.trackers.find((t) => t.id === activeTrackerId);
      $('#top-title').textContent = (trk && trk.data && trk.data.title) || 'Tracker';
    } else {
      // Show app name "GlyphBook" cleanly on Home screens (like WhatsApp / Instagram), with subtle tab pill!
      const labels = { notes: 'Notes', todo: 'Todo', tracker: 'Tracker', stickies: 'Stickies' };
      $('#top-title').textContent = 'GlyphBook';
      if (pill) pill.textContent = labels[activeTab] || 'Notes';
    }
  }

  function exitNoteSelectMode(rerender = false) {
    noteSelectMode = false;
    selectedNoteIds.clear();
    if (rerender) render();
  }

  function enterNoteSelectMode(initialId = null) {
    noteSelectMode = true;
    selectedNoteIds.clear();
    if (initialId) selectedNoteIds.add(initialId);
    render();
  }

  function goBack() {
    if (noteSelectMode && activeTab === 'notes' && !activeNoteId && !activePdfView) {
      exitNoteSelectMode(true);
      return true;
    }
    if (activePdfView) {
      cleanupActivePdf();
      render();
      return true;
    }
    if (activeNoteId || activeTrackerId) {
      cleanupActiveDraw();
      syncClient.unwatch();
      activeNoteId = null;
      activeTrackerId = null;
      render();
      return true;
    }
    return false;
  }

  function switchTab(tab) {
    if (noteSelectMode) exitNoteSelectMode(false);
    if (activePdfView) cleanupActivePdf();
    if (activeNoteId || activeTrackerId) {
      cleanupActiveDraw();
      syncClient.unwatch();
      activeNoteId = null;
      activeTrackerId = null;
    }
    activeTab = tab;
    render();
  }

  function batchArchiveSelectedNotes(viewingArchived) {
    const ids = [...selectedNoteIds];
    if (!ids.length) return;
    const snapshots = [];
    ids.forEach((id) => {
      const n = state.notes.find((x) => x.id === id);
      if (n) {
        snapshots.push({ id: n.id, prevArchived: Boolean(n.archived) });
        n.archived = !viewingArchived;
        n.updatedAt = Date.now();
      }
    });
    if (!snapshots.length) return;
    if (viewingArchived && state.notes.filter((n) => n.archived).length === 0) {
      showArchivedByTab.notes = false;
    }
    exitNoteSelectMode(false);
    persist();
    render();
    const count = snapshots.length;
    const verb = viewingArchived ? 'Unarchived' : 'Archived';
    toast(`${verb} ${count} note${count === 1 ? '' : 's'}`, 'info', 4400, () => {
      snapshots.forEach((s) => {
        const n = state.notes.find((x) => x.id === s.id);
        if (n) n.archived = s.prevArchived;
      });
      persist();
      render();
      toast('Undone', 'success', 1600);
    });
  }

  function batchDeleteSelectedNotes() {
    const ids = new Set(selectedNoteIds);
    if (!ids.size) return;
    const removedEntries = [];
    for (let i = state.notes.length - 1; i >= 0; i--) {
      const n = state.notes[i];
      if (ids.has(n.id)) {
        if (n.syncShareCode && activeNoteId === n.id) syncClient.unwatch();
        removedEntries.push({ item: n, idx: i });
        state.notes.splice(i, 1);
      }
    }
    if (!removedEntries.length) return;
    removedEntries.reverse(); // ascending original indices for exact Undo restoration
    exitNoteSelectMode(false);
    persist();
    render();
    const count = removedEntries.length;
    toast(`Deleted ${count} note${count === 1 ? '' : 's'}`, 'info', 4400, () => {
      removedEntries.forEach(({ item, idx }) => {
        state.notes.splice(Math.min(idx, state.notes.length), 0, item);
      });
      persist();
      render();
      toast('Restored', 'success', 1600);
    });
  }

  /* ---------- TAB 1: NOTES ---------- */
  function renderNotesList() {
    const q = noteSearch.trim().toLowerCase();
    const archivedCount = state.notes.filter((n) => Boolean(n.archived)).length;
    const viewingArchived = Boolean(showArchivedByTab.notes);
    const list = [...state.notes]
      .filter((n) => Boolean(n.archived) === viewingArchived)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .filter((n) => !q || (n.title || '').toLowerCase().includes(q) || (!n.encrypted && (n.content || '').toLowerCase().includes(q)));

    // Keep selection scoped cleanly to currently visible notes
    if (noteSelectMode) {
      const visibleIds = new Set(list.map((n) => n.id));
      for (const id of [...selectedNoteIds]) {
        if (!visibleIds.has(id)) selectedNoteIds.delete(id);
      }
      if (!list.length) noteSelectMode = false;
    }

    const selCount = selectedNoteIds.size;
    const allSelected = list.length > 0 && selCount === list.length;

    const cardsHtml = list.length
      ? `<div class="card-list">${list
          .map((n) => {
            const isDraw = isDrawNote(n);
            const isMd = !isDraw && isMarkdownNote(n);
            const isLocked = isNoteLocked(n);
            const isSel = noteSelectMode && selectedNoteIds.has(n.id);
            let bodySnippetHtml = '';
            let metaLeft = '';
            if (isLocked) {
              bodySnippetHtml = '<div class="card-snippet">🔒 Password-protected note — tap to unlock</div>';
              metaLeft = 'AES-256-GCM Encrypted';
            } else if (isDraw && GM.Draw) {
              const st = GM.Draw.getStats(n.content);
              const thumbSvg = GM.Draw.renderThumbnailSvg(n.content);
              bodySnippetHtml = thumbSvg
                ? `<div class="draw-card-thumb">${thumbSvg}</div>`
                : '<div class="card-snippet">Empty drawing canvas — tap to sketch or add charts…</div>';
              metaLeft = `${st.elements} item${st.elements === 1 ? '' : 's'}${st.charts ? ` · ${st.charts} chart${st.charts === 1 ? '' : 's'}` : ''}`;
            } else {
              const snippet = String(n.content || '').replace(/\n\s*\n+/g, '\n').trim().slice(0, 140) || 'Empty note…';
              const lines = String(n.content || '').split('\n').length;
              bodySnippetHtml = `<div class="card-snippet">${esc(snippet)}</div>`;
              metaLeft = `${lines} line${lines === 1 ? '' : 's'} · ${String(n.content || '').length} chars`;
            }
            const inner = `
              <div class="item-card${noteSelectMode ? ' is-selectable' : ''}${isSel ? ' is-selected' : ''}" data-open-note="${esc(n.id)}">
                <div class="card-head">
                  <div style="display:flex;align-items:center;gap:9px;min-width:0;flex:1">
                    ${noteSelectMode ? `<span class="note-sel-box" aria-hidden="true">${ICONS.check}</span>` : ''}
                    <div class="card-title">${esc(n.title || (isDraw ? 'Untitled Drawing' : 'Untitled Note'))}</div>
                  </div>
                  <div style="display:flex;align-items:center;gap:5px;flex-shrink:0">
                    ${n.encrypted ? `<span class="mob-sync-badge lock" style="margin:0;padding:1px 6px;font-size:9.5px">${isLocked ? 'LOCKED' : 'ENC'}</span>` : ''}
                    ${n.syncReadOnly ? '<span class="mob-ro-badge" style="margin:0;padding:1px 6px;font-size:9.5px">VIEW</span>' : ''}
                    ${isDraw ? '<span class="badge-draw">DRAW</span>' : ''}
                    ${isMd ? '<span class="badge-md">MD</span>' : ''}
                    ${n.syncShareCode ? '<span class="badge-live">LIVE</span>' : ''}
                  </div>
                </div>
                ${bodySnippetHtml}
                <div class="card-meta">
                  <span>${metaLeft}</span>
                  <span>${esc(formatRelTime(n.updatedAt))}</span>
                </div>
              </div>
            `;
            if (noteSelectMode) return inner;
            return wrapSwipeHtml(inner, { kind: 'note', id: n.id, archived: Boolean(n.archived) });
          })
          .join('')}</div>`
      : `<div class="empty-state">
           <div class="empty-ico">${ICONS.notes}</div>
           <h3>${q ? 'No matching notes' : viewingArchived ? 'No archived notes' : 'No notes yet'}</h3>
           <p>${q ? 'Try a different search keyword.' : viewingArchived ? 'Swipe right on any note to archive it here.' : 'Tap + to create a note or Markdown file, or scan a Desktop GlyphBook QR code to live sync.'}</p>
         </div>`;

    const topBarHtml = noteSelectMode
      ? `
        <div class="select-bar" id="notes-select-bar">
          <div class="select-bar-top">
            <div class="select-bar-left">
              <button type="button" class="icon-btn" id="btn-sel-cancel" aria-label="Cancel selection" style="width:32px;height:32px">${ICONS.close}</button>
              <span class="select-count" id="notes-sel-count">${selCount} selected</span>
            </div>
            <button type="button" class="btn btn-sm" id="btn-sel-all">${allSelected ? 'Deselect All' : 'Select All'}</button>
          </div>
          <div class="select-bar-actions">
            <button type="button" class="btn" id="btn-sel-archive"${selCount ? '' : ' disabled'}>${ICONS.archive}<span>${viewingArchived ? 'Unarchive' : 'Archive'}</span></button>
            <button type="button" class="btn btn-danger" id="btn-sel-delete"${selCount ? '' : ' disabled'}>${ICONS.trash}<span>Delete</span></button>
          </div>
        </div>
      `
      : `
        <div class="search-bar">
          ${ICONS.search}
          <input type="search" id="notes-search-inp" placeholder="Search notes…" value="${esc(noteSearch)}">
          ${list.length ? '<button type="button" class="btn btn-sm" id="btn-notes-select">Select</button>' : ''}
          <button type="button" class="btn btn-sm" id="btn-import-txt">Import</button>
        </div>
      `;

    $('#main-surface').innerHTML = `
      ${topBarHtml}
      ${renderArchiveBarHtml('notes', archivedCount)}
      ${cardsHtml}
    `;

    bindArchiveBar('notes', () => {
      if (noteSelectMode) exitNoteSelectMode(false);
      render();
    });
    if (!noteSelectMode) {
      bindSwipeRows($('#main-surface'));
    }

    $('#notes-search-inp')?.addEventListener('input', (e) => {
      noteSearch = e.target.value;
      renderNotesList();
      const inp = $('#notes-search-inp');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    $('#btn-notes-select')?.addEventListener('click', () => enterNoteSelectMode(null));
    $('#btn-import-txt')?.addEventListener('click', () => triggerImportFile('txt'));

    $('#btn-sel-cancel')?.addEventListener('click', () => exitNoteSelectMode(true));
    $('#btn-sel-all')?.addEventListener('click', () => {
      if (allSelected) selectedNoteIds.clear();
      else list.forEach((n) => selectedNoteIds.add(n.id));
      renderNotesList();
    });
    $('#btn-sel-archive')?.addEventListener('click', () => batchArchiveSelectedNotes(viewingArchived));
    $('#btn-sel-delete')?.addEventListener('click', () => batchDeleteSelectedNotes());

    document.querySelectorAll('[data-open-note]').forEach((card) => {
      const noteId = card.dataset.openNote;
      let lpTimer = null;
      let lpFired = false;
      let lpStartX = 0;
      let lpStartY = 0;

      const cancelLp = () => {
        if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
      };

      if (!noteSelectMode) {
        card.addEventListener('touchstart', (e) => {
          if (!e.touches || e.touches.length !== 1) return;
          lpFired = false;
          lpStartX = e.touches[0].clientX;
          lpStartY = e.touches[0].clientY;
          cancelLp();
          lpTimer = setTimeout(() => {
            lpFired = true;
            enterNoteSelectMode(noteId);
          }, 460);
        }, { passive: true });
        card.addEventListener('touchmove', (e) => {
          if (!lpTimer || !e.touches || !e.touches.length) return;
          if (Math.hypot(e.touches[0].clientX - lpStartX, e.touches[0].clientY - lpStartY) > 10) cancelLp();
        }, { passive: true });
        card.addEventListener('touchend', cancelLp);
        card.addEventListener('touchcancel', cancelLp);
      }

      card.addEventListener('click', () => {
        if (lpFired) { lpFired = false; return; }
        if (noteSelectMode) {
          if (selectedNoteIds.has(noteId)) selectedNoteIds.delete(noteId);
          else selectedNoteIds.add(noteId);
          renderNotesList();
          return;
        }
        if (wasJustSwiped(card)) return;
        openNote(noteId);
      });
    });
  }

  function updateNoteStats(text) {
    const el = $('#note-editor-stats');
    if (!el) return;
    const str = String(text || '');
    const lines = str ? str.split('\n').length : 1;
    const words = str.trim() ? str.trim().split(/\s+/).length : 0;
    el.textContent = `${lines} lines · ${words} words · ${str.length} chars`;
  }

  /* ---------- Mobile Password Encryption (AES-256-GCM + PBKDF2-SHA256) ---------- */
  function isNoteLocked(note) {
    return Boolean(note && note.encrypted && !unlockedNoteSecrets.has(note.id));
  }

  function renderLockedNoteView(note) {
    const meta = (note.encryptedBlob && GM.CryptoFile && GM.CryptoFile.parseMeta(note.encryptedBlob)) || {};
    const hint = note.encHint || meta.hint || '';
    const isPin = (note.encMode || meta.mode) === 'pin';
    $('#main-surface').innerHTML = `
      <div class="editor-meta-bar">
        <div style="flex:1;font-weight:700;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(note.title || 'Protected Note')}</div>
        <button type="button" class="sync-pill" id="btn-note-sync"></button>
      </div>
      <div class="mob-lock-screen">
        <div class="mob-lock-ico">${ICONS.lock}</div>
        <h3>Protected ${isDrawNote(note) ? 'Drawing' : 'Note'}</h3>
        <p>Encrypted with AES-256-GCM. Enter your ${isPin ? 'PIN' : 'Password / PIN'} to unlock and view.</p>
        ${hint ? `<div class="mob-lock-hint">Hint: ${esc(hint)}</div>` : ''}
        <form id="mob-unlock-form" style="width:100%;max-width:300px;display:flex;flex-direction:column;gap:10px;margin-top:6px">
          <input type="password" class="text-input" id="mob-unlock-inp" inputmode="${isPin ? 'numeric' : 'text'}" placeholder="Enter ${isPin ? 'PIN' : 'Password / PIN'}…" autocomplete="off" required>
          <div id="mob-unlock-err" style="font-size:12.5px;color:var(--danger);min-height:16px"></div>
          <button type="submit" class="btn btn-primary" id="mob-unlock-btn" style="width:100%">Unlock</button>
        </form>
        <button type="button" class="btn btn-sm btn-danger" id="mob-lock-del" style="margin-top:8px">Delete Local Copy</button>
      </div>
    `;
    updateEditorSyncPill(note);
    $('#btn-note-sync')?.addEventListener('click', () => openItemSyncSheet(isDrawNote(note) ? 'draw' : 'file', note));
    $('#mob-lock-del')?.addEventListener('click', () => {
      if (note.syncShareCode) syncClient.unwatch();
      unlockedNoteSecrets.delete(note.id);
      state.notes = state.notes.filter((n) => n.id !== note.id);
      persist();
      activeNoteId = null;
      render();
      toast('Protected note deleted', 'info');
    });
    const form = $('#mob-unlock-form');
    const inp = $('#mob-unlock-inp');
    const errEl = $('#mob-unlock-err');
    const btn = $('#mob-unlock-btn');
    setTimeout(() => inp && inp.focus(), 80);
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!GM.CryptoFile) { errEl.textContent = 'Encryption engine unavailable.'; return; }
      const sec = inp.value;
      if (!sec) { errEl.textContent = 'Enter your password or PIN.'; return; }
      btn.disabled = true;
      btn.textContent = 'Unlocking…';
      errEl.textContent = '';
      try {
        const dec = await GM.CryptoFile.decryptDocument(note.encryptedBlob || '', sec);
        unlockedNoteSecrets.set(note.id, sec);
        note.content = dec.content;
        if (dec.type === 'md') note.fileType = 'md';
        else if (dec.type === 'draw') note.fileType = 'draw';
        noteHistory = { noteId: note.id, undo: [note.content || ''], redo: [] };
        if (isDrawNote(note)) renderDrawEditor(note);
        else renderNoteEditor(note);
        toast('Unlocked!', 'success', 1600);
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Unlock';
        errEl.textContent = (err && err.message) || 'Incorrect Password / PIN.';
        inp.select();
      }
    });
  }

  function openMobileSecuritySheet(note) {
    if (!GM.CryptoFile) { toast('Encryption engine unavailable', 'error'); return; }
    const isProt = Boolean(note.encrypted);
    openSheet({
      title: isProt ? 'Protected Note Security' : 'Protect with Password / PIN',
      bodyHtml: isProt
        ? `
          <div style="font-size:13px;color:var(--live);font-weight:700;margin-bottom:10px">
            ● Protected with AES-256-GCM Encryption
          </div>
          <p style="font-size:12.5px;color:var(--fg-secondary);margin:0 0 12px;line-height:1.5">
            Plaintext is never saved to storage or sent over Live Sync. Lock anytime to clear memory immediately.
          </p>
          <div style="display:flex;gap:8px;margin-bottom:14px">
            <button type="button" class="btn btn-primary" id="mob-sec-lock-now" style="flex:1">${ICONS.lock}<span>Lock Now</span></button>
            <button type="button" class="btn btn-danger" id="mob-sec-remove">Remove Lock</button>
          </div>
          <div style="border-top:1px solid var(--border);padding-top:12px">
            <div style="font-size:12.5px;font-weight:700;margin-bottom:8px">Change Password / PIN</div>
            <div class="field-group"><label>New Password / PIN (min 4 chars)</label><input type="password" class="text-input" id="mob-sec-p1" autocomplete="off"></div>
            <div class="field-group"><label>Confirm</label><input type="password" class="text-input" id="mob-sec-p2" autocomplete="off"></div>
            <div class="field-group"><label>Hint (optional)</label><input type="text" class="text-input" id="mob-sec-hint" value="${esc(note.encHint || '')}" placeholder="Optional memory hint…"></div>
            <div id="mob-sec-err" style="font-size:12px;color:var(--danger);margin-bottom:8px"></div>
            <button type="button" class="btn" id="mob-sec-save" style="width:100%">Update Password / PIN</button>
          </div>
        `
        : `
          <p style="font-size:13px;color:var(--fg-secondary);margin:0 0 12px;line-height:1.5">
            Encrypt this note with <b>AES-256-GCM</b>. Anyone opening the file outside GlyphBook—or via Live Sync—will only see encrypted ciphertext until they enter your Password / PIN.
          </p>
          <div class="field-group"><label>Password or PIN (min 4 chars)</label><input type="password" class="text-input" id="mob-sec-p1" placeholder="Enter password or PIN…" autocomplete="off"></div>
          <div class="field-group"><label>Confirm Password / PIN</label><input type="password" class="text-input" id="mob-sec-p2" placeholder="Re-enter to confirm…" autocomplete="off"></div>
          <div class="field-group"><label>Optional Hint</label><input type="text" class="text-input" id="mob-sec-hint" placeholder="e.g. Bank vault PIN"></div>
          <div id="mob-sec-err" style="font-size:12px;color:var(--danger);margin-bottom:8px"></div>
          <button type="button" class="btn btn-primary" id="mob-sec-save" style="width:100%">Encrypt &amp; Protect</button>
        `,
      onBind(body, close) {
        const errEl = body.querySelector('#mob-sec-err');
        body.querySelector('#mob-sec-lock-now')?.addEventListener('click', () => {
          unlockedNoteSecrets.delete(note.id);
          note.content = '';
          persist();
          close();
          if (activeNoteId === note.id) renderLockedNoteView(note);
          toast('Note locked', 'info');
        });
        body.querySelector('#mob-sec-remove')?.addEventListener('click', () => {
          if (isNoteLocked(note)) { errEl.textContent = 'Unlock the note first to remove protection.'; return; }
          note.encrypted = false;
          note.encryptedBlob = null;
          note.encHint = '';
          note.encMode = '';
          unlockedNoteSecrets.delete(note.id);
          note.updatedAt = Date.now();
          persist();
          if (note.syncShareCode) scheduleLivePush(isDrawNote(note) ? 'draw' : 'file', note, 200);
          close();
          if (activeNoteId === note.id) {
            if (isDrawNote(note)) renderDrawEditor(note);
            else renderNoteEditor(note);
          }
          toast('Encryption removed', 'info');
        });
        body.querySelector('#mob-sec-save')?.addEventListener('click', async () => {
          const p1 = body.querySelector('#mob-sec-p1').value;
          const p2 = body.querySelector('#mob-sec-p2').value;
          const hint = (body.querySelector('#mob-sec-hint').value || '').trim();
          if (!p1 || p1.length < 4) { errEl.textContent = 'Must be at least 4 characters.'; return; }
          if (p1 !== p2) { errEl.textContent = 'Passwords / PINs do not match.'; return; }
          const saveBtn = body.querySelector('#mob-sec-save');
          saveBtn.disabled = true;
          saveBtn.textContent = 'Encrypting…';
          errEl.textContent = '';
          try {
            const mode = /^\d{4,12}$/.test(p1) ? 'pin' : 'encrypt';
            const armored = await GM.CryptoFile.encryptDocument({
              content: String(note.content || ''),
              type: isDrawNote(note) ? 'draw' : isMarkdownNote(note) ? 'md' : 'plain',
              secret: p1,
              mode,
              hint
            });
            note.encrypted = true;
            note.encryptedBlob = armored;
            note.encMode = mode;
            note.encHint = hint;
            unlockedNoteSecrets.set(note.id, p1);
            note.updatedAt = Date.now();
            persist();
            if (note.syncShareCode) scheduleLivePush(isDrawNote(note) ? 'draw' : 'file', note, 200);
            close();
            if (activeNoteId === note.id) {
              if (isDrawNote(note)) renderDrawEditor(note);
              else renderNoteEditor(note);
            }
            toast('Protected with AES-256-GCM!', 'success');
          } catch (err) {
            saveBtn.disabled = false;
            saveBtn.textContent = isProt ? 'Update Password / PIN' : 'Encrypt & Protect';
            errEl.textContent = (err && err.message) || 'Encryption failed.';
          }
        });
      }
    });
  }

  function openNote(id, initialMdMode = 'preview') {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;
    cleanupActiveDraw();
    cleanupActivePdf();
    activeNoteId = id;
    activeTrackerId = null;
    if (isNoteLocked(note)) {
      updateChrome();
      renderLockedNoteView(note);
      if (note.syncShareCode) syncClient.watch(note.id, note.syncOwnerShareCode || note.syncShareCode);
      else syncClient.unwatch();
      return;
    }
    if (isDrawNote(note)) {
      updateChrome();
      renderDrawEditor(note);
      if (note.syncShareCode) syncClient.watch(note.id, note.syncOwnerShareCode || note.syncShareCode);
      else syncClient.unwatch();
      return;
    }
    // Markdown notes ALWAYS open in Preview by default on mobile; user taps Source to edit!
    noteMdView = isMarkdownNote(note) ? initialMdMode : 'source';
    noteHistory = { noteId: id, undo: [note.content || ''], redo: [] };
    updateChrome();
    renderNoteEditor(note);
    if (note.syncShareCode) {
      syncClient.watch(note.id, note.syncOwnerShareCode || note.syncShareCode);
    } else {
      syncClient.unwatch();
    }
  }

  function renderDrawEditor(note) {
    cleanupActiveDraw();
    if (isNoteLocked(note)) { renderLockedNoteView(note); return; }
    if (!GM.Draw) {
      toast('Draw module unavailable', 'error');
      return;
    }
    const readOnly = Boolean(note.syncReadOnly);
    $('#main-surface').innerHTML = `
      <div class="editor-meta-bar">
        <input type="text" class="editor-title-inp" id="note-editor-title" value="${esc(note.title || '')}" placeholder="Drawing title…"${readOnly ? ' readonly' : ''}>
        ${readOnly ? '<span class="mob-ro-badge" style="margin:0">View Only</span>' : ''}
        <button type="button" class="icon-btn" id="btn-draw-protect" title="Password Protection" style="width:32px;height:32px;color:${note.encrypted ? 'var(--warn)' : 'var(--fg-secondary)'}">${note.encrypted ? ICONS.lock : ICONS.shield}</button>
        <button type="button" class="sync-pill" id="btn-note-sync"></button>
        <button type="button" class="mini-del" id="btn-draw-delete" title="Delete Drawing" aria-label="Delete">${ICONS.trash}</button>
      </div>
      <div class="mdraw-host" id="mdraw-host"></div>
    `;
    updateEditorSyncPill(note);

    const titleInp = $('#note-editor-title');
    if (!readOnly) {
      titleInp.addEventListener('input', () => {
        note.title = titleInp.value;
        note.updatedAt = Date.now();
        $('#top-title').textContent = note.title || 'Drawing';
        persist();
        if (note.syncShareCode) scheduleLivePush('draw', note, 450);
      });
    }

    $('#btn-draw-protect')?.addEventListener('click', () => openMobileSecuritySheet(note));
    $('#btn-note-sync').addEventListener('click', () => openItemSyncSheet('draw', note));
    $('#btn-draw-delete').addEventListener('click', () => {
      cleanupActiveDraw();
      if (note.syncShareCode) syncClient.unwatch();
      unlockedNoteSecrets.delete(note.id);
      state.notes = state.notes.filter((n) => n.id !== note.id);
      persist();
      activeNoteId = null;
      render();
      toast('Drawing deleted', 'info');
    });

    activeDrawController = GM.Draw.mountStudio($('#mdraw-host'), {
      initialScene: GM.Draw.parseOrCreate(note.content, note.title),
      readOnly,
      openSheet,
      onToast: toast,
      onFullScreenChange(enabled, isAuto) {
        if (!isAuto) {
          userFullScreen = Boolean(enabled);
          if (!enabled && landscapeAutoFs) landscapeFsDismissed = true;
        }
        syncNativeFullScreen(enabled);
      },
      onChange(nextJson) {
        if (readOnly) return;
        note.content = nextJson;
        note.updatedAt = Date.now();
        if (note.encrypted && unlockedNoteSecrets.has(note.id) && GM.CryptoFile) {
          GM.CryptoFile.encryptDocument({
            content: nextJson,
            type: 'draw',
            secret: unlockedNoteSecrets.get(note.id),
            mode: note.encMode || 'encrypt',
            hint: note.encHint || ''
          }).then((arm) => { note.encryptedBlob = arm; persist(); }).catch(() => {});
        } else {
          persist();
        }
        if (note.syncShareCode) scheduleLivePush('draw', note, 380);
      }
    });
    applyFullScreenState();
  }

  function createNewDrawing(name = '') {
    const count = state.notes.filter((n) => isDrawNote(n)).length + 1;
    const title = name || `Drawing ${count}.gdraw`;
    const scene = GM.Draw ? GM.Draw.createDefaultScene(title) : { v: 1, kind: 'glyph-draw', title, width: 1120, height: 680, elements: [], deletedIds: {} };
    const note = {
      id: GM.Storage.genId('note'),
      title,
      fileType: 'draw',
      content: JSON.stringify(scene),
      updatedAt: Date.now(),
      syncShareCode: null,
      syncStatus: '',
      syncBaseContent: null
    };
    state.notes.unshift(note);
    persist();
    activeTab = 'notes';
    openNote(note.id);
    return note;
  }

  function bindMarkdownPreviewCheckboxes(pvEl, note) {
    if (!pvEl || !note) return;
    const readOnly = Boolean(note.syncReadOnly);
    const boxes = [...pvEl.querySelectorAll('input[type="checkbox"]')];
    boxes.forEach((cb, cbIdx) => {
      if (readOnly) { cb.disabled = true; return; }
      cb.addEventListener('change', () => {
        let seen = 0;
        const nextText = String(note.content || '').replace(/^(\s*[-*+]\s+\[)([ xX])(\])/gm, (m, pre, mark, post) => {
          if (seen++ === cbIdx) return `${pre}${cb.checked ? 'x' : ' '}${post}`;
          return m;
        });
        if (nextText !== note.content) {
          note.content = nextText;
          note.updatedAt = Date.now();
          persist();
          updateNoteStats(nextText);
          if (note.syncShareCode) scheduleLivePush('file', note, 250);
        }
      });
    });
  }

  let encReencryptTimer = null;
  function queueNoteReencrypt(note) {
    if (!note || !note.encrypted || !GM.CryptoFile) return;
    const sec = unlockedNoteSecrets.get(note.id);
    if (!sec) return;
    clearTimeout(encReencryptTimer);
    encReencryptTimer = setTimeout(async () => {
      try {
        note.encryptedBlob = await GM.CryptoFile.encryptDocument({
          content: String(note.content || ''),
          type: isMarkdownNote(note) ? 'md' : 'plain',
          secret: sec,
          mode: note.encMode || 'encrypt',
          hint: note.encHint || ''
        });
        persist();
      } catch {}
    }, 300);
  }

  function renderNoteEditor(note) {
    if (isNoteLocked(note)) { renderLockedNoteView(note); return; }
    const isMd = isMarkdownNote(note);
    const readOnly = Boolean(note.syncReadOnly);
    const showingPreview = isMd && noteMdView === 'preview';
    const wrapClass = state.settings.wordWrap ? '' : ' no-wrap';
    $('#main-surface').innerHTML = `
      <div class="editor-meta-bar">
        <input type="text" class="editor-title-inp" id="note-editor-title" value="${esc(note.title || '')}" placeholder="Note title…"${readOnly ? ' readonly' : ''}>
        ${readOnly ? '<span class="mob-ro-badge" style="margin:0">View Only</span>' : ''}
        <button type="button" class="sync-pill" id="btn-note-sync"></button>
      </div>
      <div class="editor-tools-bar">
        ${isMd ? `
        <div class="md-mode-seg" id="md-mode-seg">
          <button type="button" data-mdv="preview" class="${showingPreview ? 'active' : ''}">Preview</button>
          <button type="button" data-mdv="source" class="${!showingPreview ? 'active' : ''}">Source</button>
        </div>
        ` : ''}
        ${!readOnly ? `<button type="button" class="editor-tool-btn" id="btn-ed-type" title="Switch between Plain Text & Markdown">${isMd ? 'MD' : 'TXT'}</button>` : ''}
        ${!readOnly && !showingPreview ? `
        <button type="button" class="editor-tool-btn" id="btn-ed-undo">Undo</button>
        <button type="button" class="editor-tool-btn" id="btn-ed-redo">Redo</button>
        ` : ''}
        ${!readOnly ? `<button type="button" class="editor-tool-btn" id="btn-ed-protect" style="${note.encrypted ? 'color:var(--warn);border-color:rgba(245,158,11,0.45)' : ''}">${note.encrypted ? '🔒 Locked' : '🛡 Protect'}</button>` : ''}
        ${!readOnly && !showingPreview ? '<button type="button" class="editor-tool-btn" id="btn-ed-ring" title="Clipboard Ring">Ring</button>' : ''}
        <button type="button" class="editor-tool-btn" id="btn-ed-copy">Copy</button>
        <button type="button" class="editor-tool-btn" id="btn-ed-export">Export ${note.encrypted ? '.gsec' : isMd ? '.md' : '.txt'}</button>
        <button type="button" class="editor-tool-btn" id="btn-ed-delete" style="color:var(--danger)">Delete</button>
      </div>
      ${showingPreview
        ? `<div class="md-preview-surface" id="note-md-preview" style="font-size:${Number(state.settings.fontSize) || 15}px">${renderSanitizedMarkdown(note.content || '')}</div>`
        : `<textarea class="editor-textarea${wrapClass}" id="note-editor-ta" style="font-size:${Number(state.settings.fontSize) || 15}px" placeholder="${isMd ? 'Write Markdown…' : 'Start typing…'}"${readOnly ? ' readonly' : ''}>${esc(note.content || '')}</textarea>`
      }
      <div class="editor-status-bar">
        <span id="note-editor-stats"></span>
        <span>${readOnly ? 'View-Only Live Sync' : note.encrypted ? '🔒 AES-256-GCM Protected' : note.syncShareCode ? 'AES-256-GCM Live Sync' : isMd ? (showingPreview ? 'Markdown Preview' : 'Markdown Source') : 'Saved locally'}</span>
      </div>
    `;
    updateEditorSyncPill(note);
    updateNoteStats(note.content || '');

    const titleInp = $('#note-editor-title');
    const ta = $('#note-editor-ta');
    const pv = $('#note-md-preview');

    if (pv) bindMarkdownPreviewCheckboxes(pv, note);

    document.querySelectorAll('#md-mode-seg button').forEach((btn) => {
      btn.addEventListener('click', () => {
        noteMdView = btn.dataset.mdv === 'source' ? 'source' : 'preview';
        renderNoteEditor(note);
      });
    });

    $('#btn-ed-protect')?.addEventListener('click', () => openMobileSecuritySheet(note));

    $('#btn-ed-type')?.addEventListener('click', () => {
      if (readOnly) return;
      const nextMd = !isMarkdownNote(note);
      note.fileType = nextMd ? 'md' : 'plain';
      if (nextMd && /\.txt$/i.test(note.title || '')) {
        note.title = note.title.replace(/\.txt$/i, '.md');
      } else if (!nextMd && /\.(md|markdown)$/i.test(note.title || '')) {
        note.title = note.title.replace(/\.(md|markdown)$/i, '.txt');
      }
      noteMdView = nextMd ? (String(note.content || '').trim() ? 'preview' : 'source') : 'source';
      note.updatedAt = Date.now();
      $('#top-title').textContent = note.title || 'Note';
      persist();
      queueNoteReencrypt(note);
      if (note.syncShareCode) scheduleLivePush('file', note, 250);
      renderNoteEditor(note);
    });

    if (!readOnly) {
      titleInp.addEventListener('input', () => {
        note.title = titleInp.value;
        const nowMd = /\.(md|markdown)$/i.test(note.title || '');
        if (nowMd && note.fileType !== 'md') note.fileType = 'md';
        note.updatedAt = Date.now();
        $('#top-title').textContent = note.title || 'Note';
        persist();
        if (note.syncShareCode) scheduleLivePush('file', note, 450);
      });

      ta?.addEventListener('input', () => {
        note.content = ta.value;
        note.updatedAt = Date.now();
        if (noteHistory.undo[noteHistory.undo.length - 1] !== ta.value) {
          noteHistory.undo.push(ta.value);
          if (noteHistory.undo.length > 60) noteHistory.undo.shift();
          noteHistory.redo = [];
        }
        updateNoteStats(ta.value);
        persist();
        queueNoteReencrypt(note);
        if (note.syncShareCode) scheduleLivePush('file', note, 450);
      });
    }

    $('#btn-ed-undo')?.addEventListener('click', () => {
      if (readOnly || !ta || noteHistory.undo.length <= 1) return;
      const cur = noteHistory.undo.pop();
      noteHistory.redo.push(cur);
      const prev = noteHistory.undo[noteHistory.undo.length - 1];
      ta.value = prev;
      note.content = prev;
      note.updatedAt = Date.now();
      updateNoteStats(prev);
      persist();
      queueNoteReencrypt(note);
      if (note.syncShareCode) scheduleLivePush('file', note, 300);
    });

    $('#btn-ed-redo')?.addEventListener('click', () => {
      if (readOnly || !ta || !noteHistory.redo.length) return;
      const next = noteHistory.redo.pop();
      noteHistory.undo.push(next);
      ta.value = next;
      note.content = next;
      note.updatedAt = Date.now();
      updateNoteStats(next);
      persist();
      queueNoteReencrypt(note);
      if (note.syncShareCode) scheduleLivePush('file', note, 300);
    });

    $('#btn-ed-ring')?.addEventListener('click', () => {
      openMobileClipRingSheet((txt) => {
        if (!ta || readOnly) return;
        const s = ta.selectionStart ?? ta.value.length;
        const en = ta.selectionEnd ?? s;
        ta.value = ta.value.slice(0, s) + txt + ta.value.slice(en);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.focus();
        try { ta.setSelectionRange(s + txt.length, s + txt.length); } catch {}
      });
    });

    $('#btn-ed-copy').addEventListener('click', async () => {
      await copyText(note.content || '', Boolean(note.encrypted));
      toast('Note copied', 'success');
    });

    $('#btn-ed-export').addEventListener('click', async () => {
      if (note.encrypted && GM.CryptoFile) {
        let blob = note.encryptedBlob || '';
        const sec = unlockedNoteSecrets.get(note.id);
        if (sec) {
          try {
            blob = await GM.CryptoFile.encryptDocument({
              content: String(note.content || ''),
              type: isMarkdownNote(note) ? 'md' : 'plain',
              secret: sec,
              mode: note.encMode || 'encrypt',
              hint: note.encHint || ''
            });
            note.encryptedBlob = blob;
          } catch {}
        }
        const base = (note.title || 'protected-note').replace(/\.(txt|md|markdown|gsec)$/i, '');
        downloadTextFile(`${base}.gsec`, blob, 'text/plain');
        toast(`Exported encrypted ${base}.gsec`, 'success');
        return;
      }
      const ext = isMarkdownNote(note) ? '.md' : '.txt';
      const base = (note.title || 'note').replace(/\.(txt|md|markdown)$/i, '');
      const fname = base + ext;
      downloadTextFile(fname, note.content || '', isMarkdownNote(note) ? 'text/markdown' : 'text/plain');
      toast(`Exported ${fname}`, 'success');
    });

    $('#btn-ed-delete').addEventListener('click', () => {
      if (note.syncShareCode) syncClient.unwatch();
      unlockedNoteSecrets.delete(note.id);
      state.notes = state.notes.filter((n) => n.id !== note.id);
      persist();
      activeNoteId = null;
      render();
      toast('Note deleted', 'info');
    });

    $('#btn-note-sync').addEventListener('click', () => openItemSyncSheet('file', note));
  }

  /* ---------- TAB 2: TODO ---------- */
  function renderTodoTab() {
    const archivedCount = state.todos.filter((t) => Boolean(t.archived)).length;
    const viewingArchived = Boolean(showArchivedByTab.todo);
    const pool = state.todos.filter((t) => Boolean(t.archived) === viewingArchived);
    const total = pool.length;
    const done = pool.filter((t) => t.done).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const visible = pool.filter((t) => {
      if (todoFilter === 'active') return !t.done;
      if (todoFilter === 'done') return t.done;
      return true;
    });

    const listHtml = visible.length
      ? `<div class="card-list">${visible
          .map((t) => {
            const linkedSched = (state.schedules || []).find((s) => s.sourceTodoId === t.id && !s.done);
            const inner = `
              <div class="todo-item${t.done ? ' done' : ''}" data-todo-id="${esc(t.id)}">
                <input type="checkbox" class="todo-check" data-todo-toggle="${esc(t.id)}"${t.done ? ' checked' : ''}>
                <div class="todo-text">
                  <div>${esc(t.text)}</div>
                  ${linkedSched ? `<div class="todo-sched-tag">${ICONS.bell}<span>${esc(linkedSched.date)} ${esc(linkedSched.time || '')}</span></div>` : ''}
                </div>
                <button type="button" class="todo-sched-btn${linkedSched ? ' has-sched' : ''}" data-todo-sched="${esc(t.id)}" title="Schedule reminder notification" aria-label="Schedule reminder">${ICONS.bell}</button>
                <button type="button" class="prio-chip prio-${esc(t.priority || 'Medium')}" data-todo-prio="${esc(t.id)}" title="Tap to change priority">${esc(t.priority || 'Medium')}</button>
                <button type="button" class="mini-del" data-todo-del="${esc(t.id)}" aria-label="Delete">×</button>
              </div>`;
            return wrapSwipeHtml(inner, { kind: 'todo', id: t.id, archived: Boolean(t.archived), extraClass: 'swipe-todo' });
          })
          .join('')}</div>`
      : `<div class="empty-state">
           <div class="empty-ico">${ICONS.todo}</div>
           <h3>${viewingArchived ? 'No archived tasks' : todoFilter === 'done' ? 'No completed tasks yet' : 'All caught up!'}</h3>
           <p>${viewingArchived ? 'Swipe right on any task to archive it here.' : 'Add quick daily tasks above and check them off on the go.'}</p>
         </div>`;

    $('#main-surface').innerHTML = `
      ${!viewingArchived ? `
      <form class="todo-add-row" id="todo-add-form">
        <input type="text" id="todo-new-inp" placeholder="Add a quick task…" autocomplete="off">
        <button type="submit" class="btn btn-primary" style="height:44px">Add</button>
      </form>
      ` : ''}
      ${renderArchiveBarHtml('todo', archivedCount)}
      <div class="progress-card">
        <div class="progress-top">
          <span>${viewingArchived ? 'Archived Progress' : 'Daily Progress'}</span>
          <span>${done} / ${total} done (${pct}%)</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      </div>
      <div class="filter-pills">
        <button type="button" class="pill-btn${todoFilter === 'all' ? ' active' : ''}" data-tf="all">All (${total})</button>
        <button type="button" class="pill-btn${todoFilter === 'active' ? ' active' : ''}" data-tf="active">Active (${total - done})</button>
        <button type="button" class="pill-btn${todoFilter === 'done' ? ' active' : ''}" data-tf="done">Done (${done})</button>
        ${done > 0 ? '<button type="button" class="btn btn-sm" id="btn-clear-done" style="margin-left:auto">Clear Done</button>' : ''}
      </div>
      ${listHtml}
    `;

    bindArchiveBar('todo', renderTodoTab);
    bindSwipeRows($('#main-surface'));

    $('#todo-add-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = $('#todo-new-inp');
      const text = (inp.value || '').trim();
      if (!text) return;
      state.todos.unshift({
        id: GM.Storage.genId('todo'),
        text,
        done: false,
        priority: 'Medium',
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
      persist();
      renderTodoTab();
    });

    document.querySelectorAll('[data-tf]').forEach((b) => {
      b.addEventListener('click', () => {
        todoFilter = b.dataset.tf;
        renderTodoTab();
      });
    });

    $('#btn-clear-done')?.addEventListener('click', () => {
      state.todos = state.todos.filter((t) => Boolean(t.archived) !== viewingArchived || !t.done);
      persist();
      renderTodoTab();
      toast('Cleared completed tasks', 'info');
    });

    document.querySelectorAll('[data-todo-toggle]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const item = state.todos.find((t) => t.id === cb.dataset.todoToggle);
        if (item) {
          item.done = cb.checked;
          item.updatedAt = Date.now();
          persist();
          renderTodoTab();
        }
      });
    });

    document.querySelectorAll('[data-todo-prio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = state.todos.find((t) => t.id === btn.dataset.todoPrio);
        if (item) {
          const order = ['Medium', 'High', 'Low'];
          item.priority = order[(order.indexOf(item.priority || 'Medium') + 1) % order.length];
          item.updatedAt = Date.now();
          persist();
          renderTodoTab();
        }
      });
    });

    document.querySelectorAll('[data-todo-del]').forEach((btn) => {
      btn.addEventListener('click', () => deleteItemWithUndo('todo', btn.dataset.todoDel));
    });

    document.querySelectorAll('[data-todo-sched]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = state.todos.find((t) => t.id === btn.dataset.todoSched);
        if (item) {
          openScheduleSheet({
            prefillTitle: item.text,
            prefillNotes: 'Todo reminder',
            sourceTodoId: item.id
          });
        }
      });
    });
  }

  /* ---------- TAB 3: TRACKER (100% Compatible with Desktop Glyph TODO Tracker) ---------- */
  function trackerStats(data) {
    const doneCol = (data.columns || []).find((c) => c.type === 'checkbox');
    let total = 0, done = 0;
    for (const s of data.sections || []) {
      for (const r of s.rows || []) {
        total++;
        if (doneCol && r.cells && r.cells[doneCol.id]) done++;
      }
    }
    return { sections: (data.sections || []).length, total, done, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  function renderTrackerList() {
    const archivedCount = state.trackers.filter((t) => Boolean(t.archived)).length;
    const viewingArchived = Boolean(showArchivedByTab.tracker);
    const list = [...state.trackers]
      .filter((t) => Boolean(t.archived) === viewingArchived)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const bodyHtml = !list.length
      ? `
        <div class="empty-state">
          <div class="empty-ico">${ICONS.tracker}</div>
          <h3>${viewingArchived ? 'No Archived Trackers' : 'No Trackers Yet'}</h3>
          <p>${viewingArchived ? 'Swipe right on any tracker to archive it here.' : 'Create a structured TODO Tracker or scan a QR code from Desktop GlyphBook to edit a Live Shared Tracker in real time.'}</p>
          ${!viewingArchived ? `
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
            <button type="button" class="btn btn-primary" id="btn-trk-create-empty">+ New Tracker</button>
            <button type="button" class="btn" id="btn-trk-join-empty">Scan / Join Shared</button>
          </div>
          ` : ''}
        </div>
      `
      : `<div class="card-list">${list
          .map((t) => {
            const st = trackerStats(t.data);
            const inner = `
              <div class="item-card" data-open-trk="${esc(t.id)}">
                <div class="card-head">
                  <div class="card-title">${esc(t.data.title || 'TODO Tracker')}</div>
                  ${t.syncShareCode ? '<span class="badge-live">LIVE</span>' : ''}
                </div>
                <div class="progress-track" style="margin:4px 0"><div class="progress-fill" style="width:${st.pct}%"></div></div>
                <div class="card-meta">
                  <span>${st.sections} sections · ${st.done}/${st.total} done (${st.pct}%)</span>
                  <span>${esc(formatRelTime(t.updatedAt))}</span>
                </div>
              </div>
            `;
            return wrapSwipeHtml(inner, { kind: 'tracker', id: t.id, archived: Boolean(t.archived) });
          })
          .join('')}</div>`;

    $('#main-surface').innerHTML = `${renderArchiveBarHtml('tracker', archivedCount)}${bodyHtml}`;
    bindArchiveBar('tracker', renderTrackerList);
    bindSwipeRows($('#main-surface'));
    $('#btn-trk-create-empty')?.addEventListener('click', createNewTracker);
    $('#btn-trk-join-empty')?.addEventListener('click', openJoinSyncSheet);
    document.querySelectorAll('[data-open-trk]').forEach((el) => {
      el.addEventListener('click', () => {
        if (wasJustSwiped(el)) return;
        openTracker(el.dataset.openTrk);
      });
    });
  }

  function createNewTracker() {
    const n = state.trackers.length + 1;
    const item = {
      id: GM.Storage.genId('trk'),
      data: GM.Merge.createDefaultTracker(`Tracker ${n}`),
      updatedAt: Date.now(),
      syncShareCode: null,
      syncStatus: ''
    };
    state.trackers.unshift(item);
    persist();
    openTracker(item.id);
  }

  function openTracker(id) {
    const trk = state.trackers.find((t) => t.id === id);
    if (!trk) return;
    cleanupActiveDraw();
    cleanupActivePdf();
    activeTrackerId = id;
    activeNoteId = null;
    updateChrome();
    renderTrackerDetail(trk);
    if (trk.syncShareCode) syncClient.watch(trk.id, trk.syncOwnerShareCode || trk.syncShareCode);
    else syncClient.unwatch();
  }

  function renderTrackerDetail(trk) {
    const data = trk.data;
    const readOnly = Boolean(trk.syncReadOnly);
    const st = trackerStats(data);
    const doneCol = data.columns.find((c) => c.type === 'checkbox');
    const primaryTextCol = data.columns.find((c) => c.type === 'text') || data.columns.find((c) => c.type !== 'checkbox');
    const extraCols = data.columns.filter((c) => c !== doneCol && c !== primaryTextCol);

    const sectionsHtml = data.sections
      .map((sec) => {
        const rowsHtml = sec.rows
          .map((row) => {
            const isDone = Boolean(doneCol && row.cells[doneCol.id]);
            const taskVal = primaryTextCol ? row.cells[primaryTextCol.id] || '' : '';
            const extrasHtml = extraCols
              .map((col) => {
                const v = row.cells[col.id] ?? '';
                if (col.type === 'select') {
                  const opts = col.options && col.options.length ? col.options : ['High', 'Medium', 'Low'];
                  return `<label class="trk-field-chip">${esc(col.name)}:
                    <select data-trk-cell="${esc(sec.id)}|${esc(row.id)}|${esc(col.id)}"${readOnly ? ' disabled' : ''}>
                      ${opts.map((o) => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}
                    </select>
                  </label>`;
                }
                if (col.type === 'date') {
                  return `<label class="trk-field-chip">${esc(col.name)}:
                    <input type="date" value="${esc(v)}" data-trk-date="1" data-trk-cell="${esc(sec.id)}|${esc(row.id)}|${esc(col.id)}"${readOnly ? ' disabled' : ''}>
                    ${v ? `<button type="button" class="trk-mob-sched-btn" data-trk-sched="${esc(v)}|${esc(taskVal || data.title || 'Tracker Task')}|${esc(col.name)}" title="Schedule notification for ${esc(v)}" aria-label="Schedule">${ICONS.bell}</button>` : ''}
                  </label>`;
                }
                return `<label class="trk-field-chip">${esc(col.name)}:
                  <input type="${col.type === 'number' ? 'number' : 'text'}" value="${esc(v)}" placeholder="…" data-trk-cell="${esc(sec.id)}|${esc(row.id)}|${esc(col.id)}"${readOnly ? ' readonly' : ''}>
                </label>`;
              })
              .join('');

            return `
              <div class="trk-row-card${isDone ? ' row-done' : ''}">
                <div class="trk-row-top">
                  ${doneCol ? `<input type="checkbox" class="todo-check" data-trk-cb="${esc(sec.id)}|${esc(row.id)}|${esc(doneCol.id)}"${isDone ? ' checked' : ''}${readOnly ? ' disabled' : ''}>` : ''}
                  ${primaryTextCol ? `<input type="text" class="trk-row-task" value="${esc(taskVal)}" placeholder="Task description…" data-trk-cell="${esc(sec.id)}|${esc(row.id)}|${esc(primaryTextCol.id)}"${readOnly ? ' readonly' : ''}>` : ''}
                  ${!readOnly ? `<button type="button" class="mini-del" data-trk-del-row="${esc(sec.id)}|${esc(row.id)}" aria-label="Delete item">×</button>` : ''}
                </div>
                ${extrasHtml ? `<div class="trk-row-fields">${extrasHtml}</div>` : ''}
              </div>
            `;
          })
          .join('');

        return `
          <div class="trk-section">
            <div class="trk-sec-hdr">
              <span class="trk-sec-dot" style="background:${esc(sec.color || '#3b82f6')}"></span>
              <input type="text" class="trk-sec-title" value="${esc(sec.name)}" data-trk-sec-name="${esc(sec.id)}"${readOnly ? ' readonly' : ''}>
              <span class="trk-sec-cnt">${sec.rows.length}</span>
              ${!readOnly ? `<button type="button" class="mini-del" data-trk-del-sec="${esc(sec.id)}" aria-label="Delete section">×</button>` : ''}
            </div>
            <div>${rowsHtml || '<div style="padding:10px 12px;font-size:12.5px;color:var(--fg-muted)">No items yet</div>'}</div>
            ${!readOnly ? `<button type="button" class="trk-add-row" data-trk-add-row="${esc(sec.id)}">+ Add Item</button>` : ''}
          </div>
        `;
      })
      .join('');

    $('#main-surface').innerHTML = `
      ${readOnly ? '<div class="mob-ro-badge">View-Only Restricted Live Tracker</div>' : ''}
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
        <input type="text" class="text-input" id="trk-title-inp" value="${esc(data.title || 'TODO Tracker')}" style="flex:1;font-weight:700"${readOnly ? ' readonly' : ''}>
        <button type="button" class="sync-pill" id="btn-trk-sync"></button>
      </div>
      <div class="progress-card">
        <div class="progress-top">
          <span>${st.sections} sections · ${st.total} items</span>
          <span>${st.done} done (${st.pct}%)</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${st.pct}%"></div></div>
      </div>
      ${sectionsHtml}
      <div style="display:flex;gap:8px;margin-top:8px">
        ${!readOnly ? '<button type="button" class="btn" id="btn-trk-add-sec" style="flex:1">+ Add Section</button>' : ''}
        <button type="button" class="btn btn-danger" id="btn-trk-delete" style="${readOnly ? 'flex:1' : ''}">Delete Tracker</button>
      </div>
    `;
    updateTrackerSyncPill(trk);

    const commitTrk = (rerender = false) => {
      if (readOnly) return;
      trk.updatedAt = Date.now();
      persist();
      if (trk.syncShareCode) scheduleLivePush('tracker', trk, 260);
      if (rerender) renderTrackerDetail(trk);
    };

    $('#btn-trk-sync').addEventListener('click', () => openItemSyncSheet('tracker', trk));

    document.querySelectorAll('[data-trk-sched]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const [dt, taskLabel, colName] = btn.dataset.trkSched.split('|');
        openScheduleSheet({
          prefillTitle: taskLabel || data.title || 'Tracker Task',
          prefillDate: dt,
          prefillNotes: `${data.title || 'Tracker'} (${colName || 'Date'})`
        });
      });
    });

    if (!readOnly) {
      $('#trk-title-inp').addEventListener('input', (e) => {
        data.title = e.target.value;
        data.titleUpdatedAt = Date.now();
        $('#top-title').textContent = data.title || 'Tracker';
        commitTrk(false);
      });

      document.querySelectorAll('[data-trk-sec-name]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const sec = data.sections.find((s) => s.id === inp.dataset.trkSecName);
          if (sec) { sec.name = inp.value; sec.updatedAt = Date.now(); commitTrk(false); }
        });
      });

      document.querySelectorAll('[data-trk-cb]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const [sid, rid, cid] = cb.dataset.trkCb.split('|');
          const sec = data.sections.find((s) => s.id === sid);
          const row = sec && sec.rows.find((r) => r.id === rid);
          if (row) {
            const now = Date.now();
            row.cells[cid] = cb.checked;
            row.cellTimes = row.cellTimes || {};
            row.cellTimes[cid] = now;
            row.updatedAt = now;
            commitTrk(true);
          }
        });
      });

      document.querySelectorAll('[data-trk-cell]').forEach((el) => {
        const isDate = el.type === 'date';
        const ev = el.tagName === 'SELECT' || isDate ? 'change' : 'input';
        el.addEventListener(ev, () => {
          const [sid, rid, cid] = el.dataset.trkCell.split('|');
          const sec = data.sections.find((s) => s.id === sid);
          const row = sec && sec.rows.find((r) => r.id === rid);
          if (row) {
            const now = Date.now();
            row.cells[cid] = el.value;
            row.cellTimes = row.cellTimes || {};
            row.cellTimes[cid] = now;
            row.updatedAt = now;
            commitTrk(isDate);
          }
        });
      });

      document.querySelectorAll('[data-trk-add-row]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sec = data.sections.find((s) => s.id === btn.dataset.trkAddRow);
          if (sec) {
            sec.rows.push(GM.Merge.createEmptyRow(data.columns));
            commitTrk(true);
          }
        });
      });

      document.querySelectorAll('[data-trk-del-row]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const [sid, rid] = btn.dataset.trkDelRow.split('|');
          const sec = data.sections.find((s) => s.id === sid);
          if (sec) {
            sec.rows = sec.rows.filter((r) => r.id !== rid);
            data.deletedRows = data.deletedRows || {};
            data.deletedRows[rid] = Date.now();
            commitTrk(true);
          }
        });
      });

      document.querySelectorAll('[data-trk-del-sec]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sid = btn.dataset.trkDelSec;
          data.sections = data.sections.filter((s) => s.id !== sid);
          data.deletedSections = data.deletedSections || {};
          data.deletedSections[sid] = Date.now();
          commitTrk(true);
        });
      });

      $('#btn-trk-add-sec')?.addEventListener('click', () => {
        const idx = data.sections.length;
        data.sections.push({
          id: GM.Storage.genId('sec'),
          name: `Section ${idx + 1}`,
          color: GM.Merge.SECTION_COLORS[idx % GM.Merge.SECTION_COLORS.length],
          collapsed: false,
          updatedAt: Date.now(),
          rows: []
        });
        commitTrk(true);
      });
    }

    $('#btn-trk-delete').addEventListener('click', () => {
      if (trk.syncShareCode) syncClient.unwatch();
      state.trackers = state.trackers.filter((t) => t.id !== trk.id);
      persist();
      activeTrackerId = null;
      render();
      toast('Tracker deleted', 'info');
    });
  }

  /* ---------- TAB 4: STICKY NOTES ---------- */
  function renderStickiesTab() {
    const archivedCount = state.stickies.filter((s) => Boolean(s.archived)).length;
    const viewingArchived = Boolean(showArchivedByTab.stickies);
    const list = [...state.stickies]
      .filter((s) => Boolean(s.archived) === viewingArchived)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const bodyHtml = !list.length
      ? `
        <div class="empty-state">
          <div class="empty-ico">${ICONS.stickies}</div>
          <h3>${viewingArchived ? 'No Archived Stickies' : 'No Sticky Notes Yet'}</h3>
          <p>${viewingArchived ? 'Swipe right on any sticky note to archive it here.' : 'Tap + to jot down quick reminders, snippets, or phone numbers.'}</p>
        </div>
      `
      : `<div class="sticky-grid">${list
          .map((s) => {
            const inner = `
              <div class="sticky-card" style="--sticky-accent:${esc(s.color || '#7c6bff')}" data-edit-sticky="${esc(s.id)}">
                <div class="sticky-title">${esc(s.title || 'Sticky Note')}</div>
                <div class="sticky-body">${esc(s.content || 'Tap to edit…')}</div>
                <div class="sticky-foot">
                  <span>${esc(formatRelTime(s.updatedAt))}</span>
                </div>
              </div>`;
            return wrapSwipeHtml(inner, { kind: 'sticky', id: s.id, archived: Boolean(s.archived), extraClass: 'swipe-sticky' });
          })
          .join('')}</div>`;

    const hasOverlayPlug = Boolean(getOverlayPlugin());
    const overlayActive = Boolean(overlayStatus.isRunning);
    const overlayBannerHtml = `
      <div class="overlay-banner${overlayActive ? ' is-active' : ''}" id="sticky-overlay-banner">
        <div class="overlay-banner-info">
          <div class="overlay-banner-title">
            ${overlayActive ? '<span class="overlay-live-dot"></span>' : ICONS.floatWin}
            <span>${overlayActive ? 'Floating Over Apps' : 'Float Over Other Apps'}</span>
          </div>
          <div class="overlay-banner-sub">${
            overlayActive
              ? 'Draggable GlyphBook bubble is active on screen'
              : hasOverlayPlug
                ? 'Keep quick sticky notes floating above any app'
                : 'Available in GlyphBook Mobile Android app'
          }</div>
        </div>
        <button type="button" class="btn btn-sm ${overlayActive ? 'btn-danger' : 'btn-primary'}" id="btn-toggle-sticky-overlay">${overlayActive ? 'Stop' : 'Float Now'}</button>
      </div>
    `;

    $('#main-surface').innerHTML = `${overlayBannerHtml}${renderArchiveBarHtml('stickies', archivedCount)}${bodyHtml}`;
    $('#btn-toggle-sticky-overlay')?.addEventListener('click', toggleFloatingStickyOverlay);
    bindArchiveBar('stickies', renderStickiesTab);
    bindSwipeRows($('#main-surface'));
    document.querySelectorAll('[data-edit-sticky]').forEach((el) => {
      el.addEventListener('click', () => {
        if (wasJustSwiped(el)) return;
        openStickyEditor(el.dataset.editSticky);
      });
    });
  }

  function openStickyEditor(id = null) {
    const existing = id ? state.stickies.find((s) => s.id === id) : null;
    let chosenColor = (existing && existing.color) || STICKY_COLORS[0];

    openSheet({
      title: existing ? 'Edit Sticky Note' : 'New Sticky Note',
      bodyHtml: `
        <div class="field-group">
          <label>Title</label>
          <input type="text" class="text-input" id="stk-title" value="${esc(existing ? existing.title : '')}" placeholder="Quick title…">
        </div>
        <div class="field-group">
          <label>Note</label>
          <textarea class="text-area" id="stk-body" rows="5" style="font-family:var(--font-ui);font-size:14.5px" placeholder="Write something quick…">${esc(existing ? existing.content : '')}</textarea>
        </div>
        <div class="field-group">
          <label>Accent Color</label>
          <div class="color-dots" id="stk-colors">
            ${STICKY_COLORS.map((c) => `<button type="button" class="color-dot-btn${c === chosenColor ? ' active' : ''}" data-sc="${c}" style="background:${c}"></button>`).join('')}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
          <button type="button" class="btn btn-primary" id="stk-save" style="flex:1">Save Sticky</button>
          ${existing ? '<button type="button" class="btn" id="stk-copy">Copy</button>' : ''}
          ${existing ? '<button type="button" class="btn" id="stk-to-note">→ Note</button>' : ''}
          ${existing ? '<button type="button" class="btn btn-danger" id="stk-del">Delete</button>' : ''}
        </div>
      `,
      onBind(body, close) {
        body.querySelectorAll('[data-sc]').forEach((btn) => {
          btn.addEventListener('click', () => {
            chosenColor = btn.dataset.sc;
            body.querySelectorAll('[data-sc]').forEach((b) => b.classList.toggle('active', b === btn));
          });
        });

        body.querySelector('#stk-save').addEventListener('click', () => {
          const title = (body.querySelector('#stk-title').value || '').trim() || 'Sticky Note';
          const content = body.querySelector('#stk-body').value || '';
          if (existing) {
            existing.title = title;
            existing.content = content;
            existing.color = chosenColor;
            existing.updatedAt = Date.now();
          } else {
            state.stickies.unshift({
              id: GM.Storage.genId('stk'),
              title,
              content,
              color: chosenColor,
              updatedAt: Date.now()
            });
          }
          persist();
          close();
          renderStickiesTab();
        });

        body.querySelector('#stk-copy')?.addEventListener('click', async () => {
          await copyText(body.querySelector('#stk-body').value || '');
          toast('Copied sticky text', 'success');
        });

        body.querySelector('#stk-to-note')?.addEventListener('click', () => {
          const title = (body.querySelector('#stk-title').value || '').trim() || 'Sticky Note';
          const content = body.querySelector('#stk-body').value || '';
          const note = {
            id: GM.Storage.genId('note'),
            title: title.endsWith('.txt') ? title : `${title}.txt`,
            content,
            updatedAt: Date.now(),
            syncShareCode: null,
            syncStatus: '',
            syncBaseContent: null
          };
          state.notes.unshift(note);
          persist();
          close();
          activeTab = 'notes';
          openNote(note.id);
          toast('Converted to Note', 'success');
        });

        body.querySelector('#stk-del')?.addEventListener('click', () => {
          state.stickies = state.stickies.filter((s) => s.id !== existing.id);
          persist();
          close();
          renderStickiesTab();
          toast('Sticky deleted', 'info');
        });
      }
    });
  }

  /* ---------- LIVE SYNC SHARE SHEET (QR + Share Code + Restricted + Protected) ---------- */
  function openItemSyncSheet(kind, item) {
    const isFile = kind === 'file';
    const isDraw = kind === 'draw';
    const isShared = Boolean(item.syncShareCode);
    const label = isDraw ? 'Drawing' : isFile ? 'Note' : 'Tracker';
    const qrHtml = isShared ? buildQrSvg(item.syncShareCode, 176) : '';
    const isRestrictedOwner = Boolean(item.syncRestricted && item.syncOwnerShareCode && !item.syncReadOnly);

    openSheet({
      title: `Live Sync — ${label}`,
      bodyHtml: isShared
        ? `
          <div style="font-size:13px;color:var(--live);font-weight:700;margin-bottom:8px">
            ● Live Sync Active (AES-256-GCM Encrypted)
          </div>
          ${item.syncReadOnly ? '<div class="mob-ro-badge">View-Only Restricted Share</div>' : ''}
          ${isRestrictedOwner ? '<div class="mob-sync-badge">Restricted: Only You Can Edit (Viewers Read-Only)</div>' : ''}
          ${item.encrypted ? '<div class="mob-sync-badge lock">🔒 Password-Protected Sync (Ciphertext Only)</div>' : ''}
          ${qrHtml ? `<div class="qr-center">
            <div class="qr-frame" id="mob-qr-frame" title="Tap for large scannable QR">${qrHtml}</div>
            <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
              <button type="button" class="btn btn-sm" id="mob-big-qr-btn">${ICONS.expand}<span>Large QR</span></button>
              <button type="button" class="btn btn-sm" id="mob-export-qr-btn"><span>Export QR (PNG)</span></button>
            </div>
            <div style="font-size:12px;color:var(--fg-muted)">${isRestrictedOwner ? 'Share this Viewer QR — others can only view' : 'Tap QR to enlarge or export as PNG'}</div>
          </div>` : ''}
          <div class="field-group">
            <label>${isRestrictedOwner ? 'Viewer Share Code (Read-Only)' : 'Share Code'}</label>
            <textarea class="text-area" id="mob-share-code" rows="3" readonly>${esc(item.syncShareCode)}</textarea>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary" id="mob-copy-code" style="flex:1">Copy ${isRestrictedOwner ? 'Viewer ' : ''}Code</button>
            ${isRestrictedOwner ? '<button type="button" class="btn" id="mob-copy-owner-code">Copy Owner Code</button>' : ''}
            <button type="button" class="btn btn-danger" id="mob-stop-sync">Stop Sync</button>
          </div>
        `
        : `
          <p style="margin:0 0 12px;font-size:13.5px;color:var(--fg-secondary);line-height:1.5">
            Start 1-tap Live Sync to collaborate in real time between <b>Desktop GlyphBook</b> and <b>GlyphBook Mobile</b>. Everything is encrypted locally (AES-256-GCM) before upload.
          </p>
          ${item.encrypted ? '<div class="mob-sync-badge lock">🔒 Protected Note: Only encrypted ciphertext is synced — viewers must enter your Password / PIN to unlock.</div>' : ''}
          <label class="mob-check-row">
            <input type="checkbox" id="mob-sync-restricted">
            <span>
              <b>Restricted Sharing (View-Only for others)</b><br>
              <span style="color:var(--fg-muted)">Optional: Only you (the creator) can edit. Anyone who joins can view live updates without making changes.</span>
            </span>
          </label>
          <div id="mob-sync-fb" style="font-size:12.5px;color:var(--danger);margin-bottom:8px"></div>
          <button type="button" class="btn btn-primary" id="mob-start-sync" style="width:100%">Start Live Sync &amp; Generate QR</button>
        `,
      onBind(body, close) {
        const qrTitle = isDraw ? (item.title || 'Shared Drawing') : isFile ? (item.title || 'Shared Note') : (item.data && item.data.title) || 'Shared Tracker';
        const openBig = () => openLargeQrLightbox(item.syncShareCode, qrTitle);
        body.querySelector('#mob-qr-frame')?.addEventListener('click', openBig);
        body.querySelector('#mob-big-qr-btn')?.addEventListener('click', openBig);
        body.querySelector('#mob-export-qr-btn')?.addEventListener('click', () => exportQrPng(item.syncShareCode, qrTitle));

        body.querySelector('#mob-copy-code')?.addEventListener('click', async () => {
          await copyText(item.syncShareCode);
          toast('Share Code copied!', 'success');
        });
        body.querySelector('#mob-copy-owner-code')?.addEventListener('click', async () => {
          await copyText(item.syncOwnerShareCode || item.syncShareCode);
          toast('Owner Edit Code copied!', 'success');
        });

        body.querySelector('#mob-stop-sync')?.addEventListener('click', () => {
          syncClient.unwatch();
          item.syncShareCode = null;
          item.syncOwnerShareCode = null;
          item.syncRestricted = false;
          item.syncReadOnly = false;
          item.syncStatus = '';
          if (isFile) item.syncBaseContent = null;
          persist();
          close();
          if (isFile || isDraw) updateEditorSyncPill(item);
          else updateTrackerSyncPill(item);
          toast('Stopped Live Sync — local copy kept', 'info');
        });

        body.querySelector('#mob-start-sync')?.addEventListener('click', async () => {
          const btn = body.querySelector('#mob-start-sync');
          const fb = body.querySelector('#mob-sync-fb');
          const restricted = Boolean(body.querySelector('#mob-sync-restricted')?.checked);
          btn.disabled = true;
          btn.textContent = 'Encrypting & creating room…';
          fb.textContent = '';

          let payload;
          let pushKind = kind;
          if (item.encrypted && GM.CryptoFile) {
            let armored = item.encryptedBlob || '';
            const sec = unlockedNoteSecrets.get(item.id);
            if (sec) {
              try {
                armored = await GM.CryptoFile.encryptDocument({
                  content: String(item.content || ''),
                  type: isDraw ? 'draw' : isMarkdownNote(item) ? 'md' : 'plain',
                  secret: sec,
                  mode: item.encMode || 'encrypt',
                  hint: item.encHint || ''
                });
                item.encryptedBlob = armored;
              } catch {}
            }
            pushKind = 'file';
            payload = {
              v: 1,
              kind: 'file',
              encrypted: true,
              fileType: isDraw ? 'draw' : isMarkdownNote(item) ? 'md' : 'plain',
              title: item.title || 'Protected Note.gsec',
              content: armored,
              updatedAt: Date.now()
            };
          } else if (isDraw && GM.Draw) {
            payload = GM.Draw.parseOrCreate(item.content, item.title);
            payload.title = String(item.title || payload.title || 'Shared Drawing').replace(/\.gdraw$/i, '');
          } else if (isFile) {
            const isMd = isMarkdownNote(item);
            payload = {
              v: 1,
              kind: 'file',
              fileType: isMd ? 'md' : 'plain',
              title: item.title || (isMd ? 'Shared Note.md' : 'Shared Note.txt'),
              content: String(item.content || '').replace(/\r\n/g, '\n'),
              updatedAt: Date.now()
            };
          } else {
            payload = item.data;
          }

          const res = await syncClient.createRoom({
            itemId: item.id,
            kind: pushKind,
            payload,
            dbUrl: state.settings.firebaseDbUrl || '',
            restricted
          });
          if (res && res.ok) {
            item.syncShareCode = res.shareCode;
            item.syncOwnerShareCode = res.ownerShareCode || null;
            item.syncRestricted = Boolean(res.restricted);
            item.syncReadOnly = false;
            item.syncStatus = 'live';
            if (isFile && !item.encrypted) item.syncBaseContent = payload.content;
            persist();
            if (isFile || isDraw) updateEditorSyncPill(item);
            else updateTrackerSyncPill(item);
            openItemSyncSheet(kind, item);
            toast(res.restricted ? 'Restricted Live Sync active!' : 'Live Sync active!', 'success');
          } else {
            btn.disabled = false;
            btn.textContent = 'Start Live Sync & Generate QR';
            fb.textContent = (res && res.error) || 'Could not start Live Sync.';
          }
        });
      }
    });
  }

  /* ---------- UNIFIED JOIN SHEET (Camera QR Scanner + Upload QR Image + Paste Share Code) ---------- */
  async function joinByCode(rawCode) {
    const code = String(rawCode || '').trim();
    if (!code) return { ok: false, error: 'Please paste or scan a GLYPH1:… Share Code.' };

    const existingNote = state.notes.find((n) => n.syncShareCode === code || n.syncOwnerShareCode === code);
    if (existingNote) {
      closeSheet();
      activeTab = 'notes';
      openNote(existingNote.id);
      return { ok: true, kind: isDrawNote(existingNote) ? 'draw' : 'file', alreadyOpen: true };
    }
    const existingTrk = state.trackers.find((t) => t.syncShareCode === code || t.syncOwnerShareCode === code);
    if (existingTrk) {
      closeSheet();
      activeTab = 'tracker';
      openTracker(existingTrk.id);
      return { ok: true, kind: 'tracker', alreadyOpen: true };
    }

    const res = await syncClient.joinRoom(code);
    if (!res || !res.ok) return res || { ok: false, error: 'Could not join shared room.' };

    const readOnly = Boolean(res.readOnly);
    const restricted = Boolean(res.restricted);
    const ownerShareCode = (!readOnly && restricted) ? res.shareCode : null;

    const isDraw = res.kind === 'draw' || (res.data && res.data.kind === 'glyph-draw');
    if (isDraw && GM.Draw) {
      const scene = GM.Draw.parseOrCreate(res.data || {}, 'Shared Drawing.gdraw');
      const rawTitle = String(scene.title || 'Shared Drawing').trim();
      const title = rawTitle.endsWith('.gdraw') ? rawTitle : `${rawTitle}.gdraw`;
      const note = {
        id: GM.Storage.genId('note'),
        title,
        fileType: 'draw',
        content: GM.Draw.serialize(scene),
        updatedAt: Date.now(),
        syncShareCode: res.shareCode,
        syncOwnerShareCode: ownerShareCode,
        syncRestricted: restricted,
        syncReadOnly: readOnly,
        syncStatus: 'live',
        syncBaseContent: null
      };
      state.notes.unshift(note);
      persist();
      closeSheet();
      activeTab = 'notes';
      openNote(note.id);
      toast(readOnly ? 'Joined Live Drawing (View Only)!' : 'Joined Live Drawing!', 'success');
      return { ok: true, kind: 'draw', readOnly, item: note };
    }

    const isFile = res.kind === 'file' || (res.data && res.data.kind === 'file');
    if (isFile) {
      const content = String((res.data && res.data.content) ?? '').replace(/\r\n/g, '\n');
      const rawTitle = String((res.data && res.data.title) || '').trim();
      const isEnc = Boolean((res.data && res.data.encrypted) || (GM.CryptoFile && GM.CryptoFile.isEncryptedContent(content)));
      if (isEnc) {
        const meta = (GM.CryptoFile && GM.CryptoFile.parseMeta(content)) || {};
        const note = {
          id: GM.Storage.genId('note'),
          title: rawTitle || 'Protected Note.gsec',
          fileType: (res.data && res.data.fileType) || 'plain',
          content: '',
          encrypted: true,
          encryptedBlob: content,
          encMode: meta.mode || 'encrypt',
          encHint: meta.hint || '',
          updatedAt: Date.now(),
          syncShareCode: res.shareCode,
          syncOwnerShareCode: ownerShareCode,
          syncRestricted: restricted,
          syncReadOnly: readOnly,
          syncStatus: 'live',
          syncBaseContent: null
        };
        state.notes.unshift(note);
        persist();
        closeSheet();
        activeTab = 'notes';
        openNote(note.id);
        toast('Joined Protected Note — enter password to unlock!', 'info');
        return { ok: true, kind: 'file', encrypted: true, readOnly, item: note };
      }

      const isMd = Boolean((res.data && res.data.fileType === 'md') || /\.(md|markdown)$/i.test(rawTitle));
      const note = {
        id: GM.Storage.genId('note'),
        title: rawTitle || (isMd ? 'Shared Note.md' : 'Shared Note.txt'),
        fileType: isMd ? 'md' : 'plain',
        content,
        updatedAt: Date.now(),
        syncShareCode: res.shareCode,
        syncOwnerShareCode: ownerShareCode,
        syncRestricted: restricted,
        syncReadOnly: readOnly,
        syncStatus: 'live',
        syncBaseContent: content
      };
      state.notes.unshift(note);
      persist();
      closeSheet();
      activeTab = 'notes';
      openNote(note.id, 'preview');
      toast(readOnly ? 'Joined Live Note (View Only)!' : isMd ? 'Joined Live Markdown Note!' : 'Joined Live Shared Note!', 'success');
      return { ok: true, kind: 'file', fileType: note.fileType, readOnly, item: note };
    }

    const trk = {
      id: GM.Storage.genId('trk'),
      data: GM.Merge.normalizeTrackerData(res.data || {}, 'Shared Tracker'),
      updatedAt: Date.now(),
      syncShareCode: res.shareCode,
      syncOwnerShareCode: ownerShareCode,
      syncRestricted: restricted,
      syncReadOnly: readOnly,
      syncStatus: 'live'
    };
    state.trackers.unshift(trk);
    persist();
    closeSheet();
    activeTab = 'tracker';
    openTracker(trk.id);
    toast(readOnly ? 'Joined Live Tracker (View Only)!' : 'Joined Live Shared Tracker!', 'success');
    return { ok: true, kind: 'tracker', readOnly, item: trk };
  }

  function decodeQrFromImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || typeof global.jsQR !== 'function') {
        reject(new Error('QR image decoder unavailable.'));
        return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxDims = [1400, 900, 520];
          for (const maxSide of maxDims) {
            const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
            const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
            const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            const imgData = ctx.getImageData(0, 0, w, h);
            const qr = global.jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
            if (qr && qr.data) {
              URL.revokeObjectURL(url);
              resolve(qr.data);
              return;
            }
          }
          URL.revokeObjectURL(url);
          reject(new Error('No QR code found in this image.'));
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read the selected image.'));
      };
      img.src = url;
    });
  }

  function openJoinSyncSheet() {
    openSheet({
      title: 'Join Live Note, Drawing or Tracker',
      bodyHtml: `
        <div id="qr-scan-area" class="hide">
          <div class="scanner-box">
            <video id="qr-video" playsinline muted></video>
            <div class="scanner-reticle"></div>
          </div>
          <div style="text-align:center;font-size:12px;color:var(--fg-muted);margin-bottom:10px">
            Point camera at Desktop GlyphBook's QR code…
          </div>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:12px">
          <button type="button" class="btn" id="btn-toggle-qr-cam" style="flex:1">
            ${ICONS.qr}<span>Scan Camera</span>
          </button>
          <button type="button" class="btn" id="btn-upload-qr-img" style="flex:1">
            ${ICONS.upload}<span>Upload QR Image</span>
          </button>
          <input type="file" id="qr-img-file-inp" class="sr-file-inp" accept="image/*">
        </div>
        <div class="field-group">
          <label>Or Paste GLYPH1:… Share Code</label>
          <textarea class="text-area" id="join-code-inp" rows="3" placeholder="GLYPH1:…"></textarea>
        </div>
        <div id="join-fb" style="font-size:12.5px;color:var(--danger);margin-bottom:8px"></div>
        <button type="button" class="btn btn-primary" id="btn-join-submit" style="width:100%">Join &amp; Open Live</button>
      `,
      onBind(body) {
        const scanArea = body.querySelector('#qr-scan-area');
        const video = body.querySelector('#qr-video');
        const camBtn = body.querySelector('#btn-toggle-qr-cam');
        const uploadBtn = body.querySelector('#btn-upload-qr-img');
        const qrFileInp = body.querySelector('#qr-img-file-inp');
        const codeInp = body.querySelector('#join-code-inp');
        const fb = body.querySelector('#join-fb');
        const submitBtn = body.querySelector('#btn-join-submit');
        let stream = null;
        let rafId = 0;

        const stopCam = () => {
          if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
          if (stream) {
            stream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
            stream = null;
          }
          scanArea.classList.add('hide');
          camBtn.innerHTML = `${ICONS.qr}<span>Scan Camera</span>`;
        };
        activeScannerCleanup = stopCam;

        const runJoin = async (code) => {
          submitBtn.disabled = true;
          fb.textContent = '';
          submitBtn.textContent = 'Connecting & decrypting…';
          const res = await joinByCode(code);
          if (!res || !res.ok) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Join & Open Live';
            fb.textContent = (res && res.error) || 'Could not join shared room.';
          }
        };

        uploadBtn.addEventListener('click', () => {
          stopCam();
          qrFileInp.value = '';
          qrFileInp.click();
        });

        qrFileInp.addEventListener('change', async () => {
          const f = qrFileInp.files && qrFileInp.files[0];
          if (!f) return;
          fb.textContent = '';
          try {
            const decodedText = await decodeQrFromImageFile(f);
            if (!decodedText.startsWith('GLYPH1:')) {
              fb.textContent = 'QR decoded, but it is not a GlyphBook Share Code (GLYPH1:…).';
              return;
            }
            codeInp.value = decodedText;
            toast('QR code detected from image!', 'success', 1600);
            runJoin(decodedText);
          } catch (err) {
            fb.textContent = (err && err.message) || 'Could not decode QR from image.';
          }
        });

        camBtn.addEventListener('click', async () => {
          if (stream) { stopCam(); return; }
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            fb.textContent = 'Camera unavailable — upload a QR image or paste the Share Code below.';
            return;
          }
          try {
            fb.textContent = '';
            stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
            video.srcObject = stream;
            await video.play();
            scanArea.classList.remove('hide');
            camBtn.textContent = 'Stop Camera';
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            const tick = () => {
              if (!stream) return;
              if (video.readyState === video.HAVE_ENOUGH_DATA && typeof global.jsQR === 'function') {
                canvas.width = video.videoWidth || 480;
                canvas.height = video.videoHeight || 480;
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const qr = global.jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
                if (qr && qr.data && qr.data.startsWith('GLYPH1:')) {
                  stopCam();
                  codeInp.value = qr.data;
                  runJoin(qr.data);
                  return;
                }
              }
              rafId = requestAnimationFrame(tick);
            };
            rafId = requestAnimationFrame(tick);
          } catch {
            stopCam();
            fb.textContent = 'Camera permission denied — upload a QR image or paste the Share Code below.';
          }
        });

        submitBtn.addEventListener('click', () => runJoin(codeInp.value));
      }
    });
  }

  /* ---------- MOBILE SCHEDULE EVENTS & NOTIFICATIONS ---------- */
  function scheduleAlarmNumericId(strId) {
    let h = 0;
    const s = String(strId || '');
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return Math.abs(h) % 2000000000 || 1001;
  }

  function getScheduleTriggerMs(ev) {
    if (!ev || !ev.date) return 0;
    const parts = String(ev.date).split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return 0;
    const [hh, mm] = String(ev.time || '09:00').split(':').map((x) => Number(x) || 0);
    return new Date(parts[0], parts[1] - 1, parts[2], hh, mm, 0, 0).getTime();
  }

  async function scheduleNativeReminder(ev) {
    const sys = getSystemPlugin();
    const triggerAtMs = getScheduleTriggerMs(ev);
    if (!sys || !triggerAtMs || triggerAtMs <= Date.now()) return;
    try {
      if (typeof sys.requestNotificationPermission === 'function') {
        await sys.requestNotificationPermission();
      }
      if (typeof sys.scheduleNotification === 'function') {
        await sys.scheduleNotification({
          id: String(ev.id),
          title: ev.title || 'GlyphBook Reminder',
          body: ev.notes || `Scheduled for ${ev.date} ${ev.time || ''}`,
          triggerAtMs
        });
      }
    } catch {}
  }

  function cancelNativeReminder(evId) {
    const sys = getSystemPlugin();
    if (sys && typeof sys.cancelNotification === 'function') {
      sys.cancelNotification({ id: String(evId) }).catch(() => {});
    }
  }

  function checkDueMobileSchedules() {
    const now = Date.now();
    const hasNativeAlarm = Boolean(getSystemPlugin() && typeof getSystemPlugin().scheduleNotification === 'function');
    let changed = false;
    for (const ev of state.schedules || []) {
      if (!ev || ev.done || ev.notified || firedScheduleIds.has(ev.id)) continue;
      const ms = getScheduleTriggerMs(ev);
      if (ms && ms <= now && now - ms < 15 * 60 * 1000) {
        firedScheduleIds.add(ev.id);
        ev.notified = true;
        changed = true;
        if (!document.hidden) {
          toast(`🔔 Reminder: ${ev.title}`, 'info', 6000);
        }
        // Only use Web Notification fallback outside native Android (native AlarmManager already posts 1 OS notification!)
        if (!hasNativeAlarm && typeof global.Notification === 'function' && global.Notification.permission === 'granted') {
          try { new global.Notification(`GlyphBook: ${ev.title}`, { body: ev.notes || 'Scheduled reminder' }); } catch {}
        }
      }
    }
    if (changed) persist();
  }

  function openScheduleSheet(opts = {}) {
    state.schedules = state.schedules || [];
    const todayStr = new Date().toISOString().slice(0, 10);
    const nextSlot = new Date(Date.now() + 30 * 60000);
    const defaultTime = `${String(nextSlot.getHours()).padStart(2, '0')}:${String(nextSlot.getMinutes()).padStart(2, '0')}`;
    const sorted = [...state.schedules].sort((a, b) => {
      if (Boolean(a.done) !== Boolean(b.done)) return a.done ? 1 : -1;
      return getScheduleTriggerMs(a) - getScheduleTriggerMs(b);
    });

    const listHtml = sorted.length
      ? `<div class="msch-list">${sorted.map((ev) => `
          <div class="msch-card${ev.done ? ' done' : ''}">
            <input type="checkbox" class="todo-check" data-sch-done="${esc(ev.id)}"${ev.done ? ' checked' : ''}>
            <div class="msch-info">
              <div class="msch-title">${esc(ev.title)}</div>
              <div class="msch-meta">${esc(ev.date)} · ${esc(ev.time || '09:00')}</div>
              ${ev.notes ? `<div class="msch-notes">${esc(ev.notes)}</div>` : ''}
            </div>
            <button type="button" class="mini-del" data-sch-del="${esc(ev.id)}" aria-label="Delete">×</button>
          </div>`).join('')}</div>`
      : '<div style="text-align:center;padding:18px 8px;color:var(--fg-muted);font-size:13px">No scheduled events yet. Add one above for a reminder notification.</div>';

    openSheet({
      title: 'Schedule Events & Reminders',
      bodyHtml: `
        <form id="msch-add-form" style="margin-bottom:14px;padding:11px;border-radius:12px;background:var(--bg);border:1px solid var(--border)">
          <div class="field-group" style="margin-bottom:8px">
            <label>Event / Reminder Title</label>
            <input type="text" class="text-input" id="msch-title" value="${esc(opts.prefillTitle || '')}" placeholder="e.g. Review release notes…" required>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
            <div class="field-group" style="margin:0"><label>Date</label><input type="date" class="text-input" id="msch-date" value="${esc(opts.prefillDate || todayStr)}" required></div>
            <div class="field-group" style="margin:0"><label>Time</label><input type="time" class="text-input" id="msch-time" value="${esc(opts.prefillTime || defaultTime)}" required></div>
          </div>
          <div class="field-group" style="margin-bottom:10px">
            <label>Notes (optional)</label>
            <input type="text" class="text-input" id="msch-notes" value="${esc(opts.prefillNotes || '')}" placeholder="Details…">
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%">${ICONS.bell}<span>Schedule Notification</span></button>
        </form>
        <div style="font-size:12px;font-weight:700;color:var(--fg-secondary);margin-bottom:8px">Scheduled (${sorted.length})</div>
        ${listHtml}
      `,
      onBind(body) {
        body.querySelector('#msch-add-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const title = (body.querySelector('#msch-title').value || '').trim();
          const date = body.querySelector('#msch-date').value || todayStr;
          const time = body.querySelector('#msch-time').value || '09:00';
          const notes = (body.querySelector('#msch-notes').value || '').trim();
          if (!title) return;
          // Prevent duplicate schedule notifications for identical active title + date + time
          const existing = (state.schedules || []).find(
            (s) => s && !s.done && s.title.trim().toLowerCase() === title.toLowerCase() && s.date === date && (s.time || '09:00') === time
          );
          let ev = existing;
          if (ev) {
            ev.notes = notes || ev.notes;
            ev.notified = false;
            firedScheduleIds.delete(ev.id);
          } else {
            ev = {
              id: GM.Storage.genId('sch'),
              title,
              date,
              time,
              notes,
              done: false,
              notified: false,
              sourceTodoId: opts.sourceTodoId || null,
              createdAt: Date.now()
            };
            state.schedules.unshift(ev);
          }
          persist();
          await scheduleNativeReminder(ev);
          toast(`${existing ? 'Updated' : 'Scheduled'} for ${date} at ${time}`, 'success');
          if (activeTab === 'todo' && !activeNoteId && !activeTrackerId && !activePdfView) renderTodoTab();
          openScheduleSheet({});
        });

        body.querySelectorAll('[data-sch-done]').forEach((cb) => {
          cb.addEventListener('change', () => {
            const ev = state.schedules.find((s) => s.id === cb.dataset.schDone);
            if (!ev) return;
            ev.done = cb.checked;
            if (ev.done) cancelNativeReminder(ev.id);
            else scheduleNativeReminder(ev);
            persist();
            if (activeTab === 'todo') renderTodoTab();
            openScheduleSheet({});
          });
        });

        body.querySelectorAll('[data-sch-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.dataset.schDel;
            cancelNativeReminder(id);
            state.schedules = state.schedules.filter((s) => s.id !== id);
            persist();
            if (activeTab === 'todo') renderTodoTab();
            openScheduleSheet({});
          });
        });
      }
    });
  }

  /* ---------- MOBILE DOCUMENTS & PHOTOS BOOKMARKS + PHOTO LIGHTBOX ---------- */
  function closeMobilePhotoViewer() {
    const lb = $('#mob-photo-lb');
    if (lb) {
      const url = lb.dataset.blobUrl;
      if (url) { try { URL.revokeObjectURL(url); } catch {} }
      lb.remove();
    }
  }

  async function openMobilePhotoViewer(bm) {
    closeMobilePhotoViewer();
    if (!GM.Vault) return;
    const raw = await GM.Vault.getBlob(bm.blobId);
    if (!raw) { toast('Photo file not found in local vault', 'error'); return; }
    const blob = raw instanceof Blob ? raw : new Blob([raw], { type: bm.mime || 'image/png' });
    const url = URL.createObjectURL(blob);
    let zoom = 1;
    let rot = 0;

    const lb = document.createElement('div');
    lb.id = 'mob-photo-lb';
    lb.className = 'qr-lightbox';
    lb.dataset.blobUrl = url;
    lb.innerHTML = `
      <div class="qr-lightbox-title">${esc(bm.name || 'Photo')}</div>
      <div class="mob-photo-stage">
        <img id="mob-photo-img" src="${url}" alt="${esc(bm.name || 'Photo')}" style="max-width:92vw;max-height:68vh;border-radius:10px;transition:transform 0.15s ease">
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
        <button type="button" class="btn btn-sm" id="mph-zout">−</button>
        <button type="button" class="btn btn-sm" id="mph-zrst">100%</button>
        <button type="button" class="btn btn-sm" id="mph-zin">+</button>
        <button type="button" class="btn btn-sm" id="mph-rot">↻ Rotate</button>
        <button type="button" class="btn btn-primary btn-sm" id="mph-close">Close</button>
      </div>
    `;
    const img = lb.querySelector('#mob-photo-img');
    const apply = () => { img.style.transform = `scale(${zoom}) rotate(${rot}deg)`; };
    lb.querySelector('#mph-zout').addEventListener('click', () => { zoom = Math.max(0.5, zoom - 0.25); apply(); });
    lb.querySelector('#mph-zin').addEventListener('click', () => { zoom = Math.min(3.5, zoom + 0.25); apply(); });
    lb.querySelector('#mph-zrst').addEventListener('click', () => { zoom = 1; rot = 0; apply(); });
    lb.querySelector('#mph-rot').addEventListener('click', () => { rot = (rot + 90) % 360; apply(); });
    lb.querySelector('#mph-close').addEventListener('click', closeMobilePhotoViewer);
    lb.addEventListener('click', (e) => { if (e.target === lb) closeMobilePhotoViewer(); });
    document.body.appendChild(lb);
  }

  async function openBookmarkItem(bm) {
    if (!bm || !GM.Vault) return;
    closeSheet();
    if (bm.kind === 'photo') {
      await openMobilePhotoViewer(bm);
      return;
    }
    if (/\.pdf$/i.test(bm.name || '') || bm.mime === 'application/pdf') {
      await openPdfViewer({ title: bm.name, blobId: bm.blobId });
      return;
    }
    const raw = await GM.Vault.getBlob(bm.blobId);
    if (!raw) { toast('Bookmarked file not found locally', 'error'); return; }
    const blob = raw instanceof Blob ? raw : new Blob([raw]);
    const text = await blob.text();
    const fname = bm.name || 'Document.txt';
    const isEnc = Boolean(GM.CryptoFile && GM.CryptoFile.isEncryptedContent(text));
    const isDraw = !isEnc && /\.gdraw$/i.test(fname);
    const isMd = !isEnc && !isDraw && /\.(md|markdown)$/i.test(fname);
    const note = {
      id: GM.Storage.genId('note'),
      title: fname,
      fileType: isDraw ? 'draw' : isMd ? 'md' : 'plain',
      content: isEnc ? '' : (isDraw && GM.Draw ? GM.Draw.serialize(GM.Draw.parseOrCreate(text, fname)) : text.replace(/\r\n/g, '\n')),
      encrypted: isEnc,
      encryptedBlob: isEnc ? text : null,
      encMode: isEnc && GM.CryptoFile ? (GM.CryptoFile.parseMeta(text).mode || 'encrypt') : '',
      encHint: isEnc && GM.CryptoFile ? (GM.CryptoFile.parseMeta(text).hint || '') : '',
      updatedAt: Date.now(),
      syncShareCode: null,
      syncStatus: '',
      syncBaseContent: null
    };
    state.notes.unshift(note);
    persist();
    activeTab = 'notes';
    openNote(note.id, 'preview');
  }

  function openBookmarksSheet(filter = 'all') {
    state.bookmarks = state.bookmarks || [];
    const visible = state.bookmarks.filter((b) => filter === 'all' || b.kind === filter);
    const listHtml = visible.length
      ? `<div class="msch-list">${visible.map((b) => `
          <div class="msch-card">
            <span style="color:var(--accent);display:inline-flex">${b.kind === 'photo' ? ICONS.photo : /\.pdf$/i.test(b.name || '') ? ICONS.pdf : ICONS.notes}</span>
            <div class="msch-info" data-bm-open="${esc(b.id)}">
              <div class="msch-title">${esc(b.name)}</div>
              <div class="msch-meta">${b.kind === 'photo' ? 'Photo' : 'Document'}${b.size ? ` · ${GM.Updater ? GM.Updater.formatBytes(b.size) : b.size + ' B'}` : ''}</div>
            </div>
            <button type="button" class="mini-del" data-bm-del="${esc(b.id)}" aria-label="Remove bookmark">×</button>
          </div>`).join('')}</div>`
      : `<div style="text-align:center;padding:20px 8px;color:var(--fg-muted);font-size:13px">No ${filter === 'all' ? '' : filter + ' '}bookmarks yet. Add local PDFs, documents, or photos to open anytime right inside GlyphBook.</div>`;

    openSheet({
      title: 'Documents & Photos Bookmarks',
      bodyHtml: `
        <div style="display:flex;gap:8px;margin-bottom:10px">
          <button type="button" class="btn btn-primary btn-sm" id="btn-bm-add-doc" style="flex:1">${ICONS.pdf}<span>+ Document / PDF</span></button>
          <button type="button" class="btn btn-sm" id="btn-bm-add-photo" style="flex:1">${ICONS.photo}<span>+ Photo</span></button>
        </div>
        <div class="filter-pills" style="margin-bottom:10px">
          <button type="button" class="pill-btn${filter === 'all' ? ' active' : ''}" data-bmf="all">All (${state.bookmarks.length})</button>
          <button type="button" class="pill-btn${filter === 'doc' ? ' active' : ''}" data-bmf="doc">Docs (${state.bookmarks.filter((x) => x.kind === 'doc').length})</button>
          <button type="button" class="pill-btn${filter === 'photo' ? ' active' : ''}" data-bmf="photo">Photos (${state.bookmarks.filter((x) => x.kind === 'photo').length})</button>
        </div>
        ${listHtml}
      `,
      onBind(body) {
        body.querySelector('#btn-bm-add-doc')?.addEventListener('click', () => triggerImportFile('bm-doc'));
        body.querySelector('#btn-bm-add-photo')?.addEventListener('click', () => triggerImportFile('bm-photo'));
        body.querySelectorAll('[data-bmf]').forEach((b) => {
          b.addEventListener('click', () => openBookmarksSheet(b.dataset.bmf));
        });
        body.querySelectorAll('[data-bm-open]').forEach((el) => {
          el.addEventListener('click', () => {
            const bm = state.bookmarks.find((x) => x.id === el.dataset.bmOpen);
            if (bm) openBookmarkItem(bm);
          });
        });
        body.querySelectorAll('[data-bm-del]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const idx = state.bookmarks.findIndex((x) => x.id === btn.dataset.bmDel);
            if (idx >= 0) {
              const [rem] = state.bookmarks.splice(idx, 1);
              if (rem.blobId && GM.Vault) await GM.Vault.deleteBlob(rem.blobId);
              persist();
              openBookmarksSheet(filter);
              toast('Bookmark removed', 'info');
            }
          });
        });
      }
    });
  }

  /* ---------- SETTINGS & CHECK FOR UPDATES SHEET ---------- */
  function openSettingsSheet() {
    openSheet({
      title: 'Settings & Updates',
      bodyHtml: `
        <div class="setting-row">
          <div>
            <div class="setting-name">Theme</div>
            <div class="setting-sub">Dark or Light appearance</div>
          </div>
          <div class="seg-group" id="set-theme-seg">
            <button type="button" data-th="dark" class="${state.settings.theme !== 'light' ? 'active' : ''}">Dark</button>
            <button type="button" data-th="light" class="${state.settings.theme === 'light' ? 'active' : ''}">Light</button>
          </div>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-name">Editor Font Size</div>
            <div class="setting-sub"><span id="set-fsize-lbl">${state.settings.fontSize}px</span></div>
          </div>
          <div style="display:flex;gap:6px;align-items:center">
            <button type="button" class="btn btn-sm" id="set-fs-dec">A-</button>
            <button type="button" class="btn btn-sm" id="set-fs-inc">A+</button>
          </div>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-name">Word Wrap</div>
            <div class="setting-sub">Wrap long lines inside Notes editor</div>
          </div>
          <button type="button" class="btn btn-sm${state.settings.wordWrap ? ' btn-primary' : ''}" id="set-wrap-btn">${state.settings.wordWrap ? 'ON' : 'OFF'}</button>
        </div>

        <div class="setting-row" style="flex-direction:column;align-items:stretch">
          <div>
            <div class="setting-name">Custom Firebase URL (Optional)</div>
            <div class="setting-sub">Leave empty to use GlyphBook's built-in free Live Sync server</div>
          </div>
          <div style="display:flex;gap:6px;margin-top:6px">
            <input type="url" class="text-input" id="set-fb-url" placeholder="Default: GlyphBook Built-in Cloud Sync" value="${esc(state.settings.firebaseDbUrl || '')}" style="flex:1;height:36px">
            <button type="button" class="btn btn-sm" id="set-fb-save">Save</button>
          </div>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-name">Local Backup</div>
            <div class="setting-sub">Export or restore all Notes, Todos, Trackers &amp; Stickies</div>
          </div>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn btn-sm" id="btn-export-bkp">Export</button>
            <button type="button" class="btn btn-sm" id="btn-import-bkp">Restore</button>
          </div>
        </div>

        <div style="margin-top:12px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div class="setting-name">GlyphBook Mobile v${esc(GM.Updater.APP_VERSION)}${GM.Updater.APP_PATCH ? ` (Patch ${GM.Updater.APP_PATCH})` : ''}</div>
            <button type="button" class="btn btn-primary btn-sm" id="btn-check-updates">Check for Updates</button>
          </div>
          <div id="upd-result-area"></div>
        </div>
        <div class="settings-credit">Created by Sri Ranjit M &copy; 2026</div>
      `,
      onBind(body) {
        body.querySelectorAll('#set-theme-seg button').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.settings.theme = btn.dataset.th;
            persist();
            applyTheme();
            body.querySelectorAll('#set-theme-seg button').forEach((b) => b.classList.toggle('active', b === btn));
          });
        });

        const updateFs = (delta) => {
          state.settings.fontSize = Math.max(12, Math.min(22, (Number(state.settings.fontSize) || 15) + delta));
          persist();
          body.querySelector('#set-fsize-lbl').textContent = `${state.settings.fontSize}px`;
          const ta = $('#note-editor-ta');
          if (ta) ta.style.fontSize = `${state.settings.fontSize}px`;
        };
        body.querySelector('#set-fs-dec').addEventListener('click', () => updateFs(-1));
        body.querySelector('#set-fs-inc').addEventListener('click', () => updateFs(1));

        const wrapBtn = body.querySelector('#set-wrap-btn');
        wrapBtn.addEventListener('click', () => {
          state.settings.wordWrap = !state.settings.wordWrap;
          persist();
          wrapBtn.textContent = state.settings.wordWrap ? 'ON' : 'OFF';
          wrapBtn.classList.toggle('btn-primary', state.settings.wordWrap);
          const ta = $('#note-editor-ta');
          if (ta) ta.classList.toggle('no-wrap', !state.settings.wordWrap);
        });

        body.querySelector('#set-fb-save').addEventListener('click', () => {
          const val = (body.querySelector('#set-fb-url').value || '').trim();
          state.settings.firebaseDbUrl = val;
          persist();
          toast(val ? 'Saved custom Firebase URL' : 'Using GlyphBook built-in sync server', 'success');
        });

        body.querySelector('#btn-export-bkp').addEventListener('click', () => {
          downloadTextFile(`glyph-mobile-backup-${new Date().toISOString().slice(0, 10)}.json`, GM.Storage.exportBackupJson(getSafeStateForStorage()), 'application/json');
          toast('Backup exported!', 'success');
        });
        body.querySelector('#btn-import-bkp').addEventListener('click', () => triggerImportFile('json'));

        const chkBtn = body.querySelector('#btn-check-updates');
        const updArea = body.querySelector('#upd-result-area');
        chkBtn.addEventListener('click', async () => {
          chkBtn.disabled = true;
          updArea.innerHTML = '<div class="update-card" style="font-size:13px;color:var(--fg-secondary)">Checking GitHub Releases…</div>';
          const res = await GM.Updater.checkForUpdates();
          chkBtn.disabled = false;
          if (!res.ok) {
            updArea.innerHTML = `<div class="update-card" style="color:var(--danger);font-size:13px">${esc(res.error)}</div>`;
            return;
          }
          if (!res.hasUpdate) {
            updArea.innerHTML = `<div class="update-card" style="color:var(--live);font-size:13px;font-weight:600">✓ You're up to date (v${esc(res.currentVersion)}${res.currentPatch ? ` · Patch ${res.currentPatch}` : ''})</div>`;
            return;
          }
          const updHeading = res.isPatch
            ? `Patch Update Available: v${esc(res.latestVersion)} (Patch ${res.patchNumber})`
            : `Update Available: v${esc(res.latestVersion)}`;
          const isStore = Boolean(res.isStoreBuild);
          updArea.innerHTML = `
            <div class="update-card">
              <div style="font-weight:700;color:var(--accent);font-size:14px">${updHeading}</div>
              <div style="font-size:12px;color:var(--fg-muted);margin-top:2px">
                ${isStore ? 'Managed by your App Store (IzzyOnDroid / Galaxy Store)' : res.apkAsset ? `${esc(res.apkAsset.name)} (${esc(GM.Updater.formatBytes(res.apkAsset.size))})` : 'APK release asset pending'}
              </div>
              ${res.releaseNotes ? `<div class="update-notes">${esc(res.releaseNotes)}</div>` : ''}
              <div id="upd-prog-wrap" class="hide" style="margin:8px 0">
                <div class="progress-track"><div class="progress-fill" id="upd-prog-fill" style="width:0%"></div></div>
                <div id="upd-prog-lbl" style="font-size:11.5px;color:var(--fg-muted);margin-top:4px">Downloading…</div>
              </div>
              <div style="display:flex;gap:8px;margin-top:8px">
                ${!isStore && res.apkAsset ? '<button type="button" class="btn btn-primary btn-sm" id="btn-install-apk" style="flex:1">Download &amp; Install APK</button>' : ''}
                <a class="btn btn-sm" href="${esc(res.releaseUrl)}" target="_blank" rel="noopener" style="text-decoration:none">Release Page ↗</a>
              </div>
            </div>
          `;
          updArea.querySelector('#btn-install-apk')?.addEventListener('click', async () => {
            const instBtn = updArea.querySelector('#btn-install-apk');
            const pWrap = updArea.querySelector('#upd-prog-wrap');
            const pFill = updArea.querySelector('#upd-prog-fill');
            const pLbl = updArea.querySelector('#upd-prog-lbl');
            instBtn.disabled = true;
            pWrap.classList.remove('hide');
            const instRes = await GM.Updater.downloadAndInstallApk(res.apkAsset, (pct) => {
              pFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
              pLbl.textContent = `Downloading update… ${pct}%`;
            });
            if (!instRes || !instRes.ok) {
              instBtn.disabled = false;
              toast((instRes && instRes.error) || 'Update failed', 'error');
            } else {
              pFill.style.width = '100%';
              pLbl.textContent = instRes.native ? 'Opening Android installer…' : 'APK download started!';
              toast(instRes.native ? 'Launching Android update installer…' : 'APK download started!', 'success');
            }
          });
        });
      }
    });
  }

  /* ---------- File Helpers (Fixed Android WebView Import) ---------- */
  function triggerImportFile(mode) {
    importMode = mode || 'txt';
    const inp = $('#hidden-file-input');
    if (!inp) return;
    // Always use image/* for photos and */* for all documents/notes/PDFs so Android DocumentsUI never grays out .md/.gdraw/.gsec/.pdf!
    inp.accept = importMode === 'bm-photo' ? 'image/*' : '*/*';
    inp.value = '';
    inp.click();
  }

  function downloadTextFile(fileName, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- Main Render ---------- */
  function render() {
    updateChrome();
    if (activePdfView) {
      return;
    }
    if (activeNoteId) {
      const note = state.notes.find((n) => n.id === activeNoteId);
      if (note) {
        if (isNoteLocked(note)) renderLockedNoteView(note);
        else if (isDrawNote(note)) renderDrawEditor(note);
        else renderNoteEditor(note);
        return;
      }
      cleanupActiveDraw();
      activeNoteId = null;
      updateChrome();
    }
    cleanupActiveDraw();
    if (activeTrackerId) {
      const trk = state.trackers.find((t) => t.id === activeTrackerId);
      if (trk) { renderTrackerDetail(trk); return; }
      activeTrackerId = null;
      updateChrome();
    }
    if (activeTab === 'notes') renderNotesList();
    else if (activeTab === 'todo') renderTodoTab();
    else if (activeTab === 'tracker') renderTrackerList();
    else if (activeTab === 'stickies') renderStickiesTab();
  }

  /* ---------- Mobile Quick Capture Sheet (Triggered from Android Quick Settings Tile or '+' Menu) ---------- */
  function openMobileQuickCaptureSheet(defaultMode = 'todo') {
    let mode = defaultMode;
    openSheet({
      title: 'Quick Capture',
      bodyHtml: `
        <div class="filter-pills" id="mqc-modes" style="margin-bottom:10px">
          <button type="button" class="pill-btn${mode === 'todo' ? ' active' : ''}" data-mqc="todo">Todo</button>
          <button type="button" class="pill-btn${mode === 'daily' ? ' active' : ''}" data-mqc="daily">Daily Note</button>
          <button type="button" class="pill-btn${mode === 'sticky' ? ' active' : ''}" data-mqc="sticky">Sticky</button>
          <button type="button" class="pill-btn${mode === 'note' ? ' active' : ''}" data-mqc="note">New Note</button>
        </div>
        <div class="field-group">
          <textarea class="text-area" id="mqc-inp" rows="4" style="font-family:var(--font-ui);font-size:15px" placeholder="Jot down a task, OTP, or quick note…"></textarea>
        </div>
        <button type="button" class="btn btn-primary" id="mqc-save" style="width:100%">Capture Now</button>
      `,
      onBind(body, close) {
        const inp = body.querySelector('#mqc-inp');
        setTimeout(() => inp && inp.focus(), 60);
        body.querySelectorAll('[data-mqc]').forEach((b) => {
          b.addEventListener('click', () => {
            mode = b.dataset.mqc;
            body.querySelectorAll('[data-mqc]').forEach((x) => x.classList.toggle('active', x === b));
            inp && inp.focus();
          });
        });
        body.querySelector('#mqc-save').addEventListener('click', () => {
          const text = (inp.value || '').trim();
          if (!text) { close(); return; }
          const now = new Date();
          const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
          if (mode === 'todo') {
            state.todos.unshift({
              id: GM.Storage.genId('todo'),
              text,
              done: false,
              priority: 'Medium',
              createdAt: Date.now(),
              updatedAt: Date.now()
            });
            persist();
            close();
            if (activeTab === 'todo') renderTodoTab();
            toast('Captured to Todo!', 'success');
          } else if (mode === 'sticky') {
            state.stickies.unshift({
              id: GM.Storage.genId('stk'),
              title: text.split('\n')[0].slice(0, 32) || 'Quick Sticky',
              content: text,
              color: STICKY_COLORS[0],
              updatedAt: Date.now()
            });
            persist();
            close();
            if (activeTab === 'stickies') renderStickiesTab();
            toast('Captured to Sticky Notes!', 'success');
          } else if (mode === 'daily') {
            const dayName = `Daily-${now.toISOString().slice(0, 10)}.md`;
            let note = state.notes.find((n) => n.title === dayName && !n.encrypted);
            const line = `- **[${hhmm}]** ${text}`;
            if (!note) {
              note = {
                id: GM.Storage.genId('note'),
                title: dayName,
                fileType: 'md',
                content: `# Daily Notes (${now.toISOString().slice(0, 10)})\n\n${line}\n`,
                updatedAt: Date.now(),
                syncShareCode: null,
                syncStatus: '',
                syncBaseContent: null
              };
              state.notes.unshift(note);
            } else {
              note.content = (note.content ? note.content.replace(/\s+$/, '') + '\n' : '') + line + '\n';
              note.updatedAt = Date.now();
            }
            persist();
            close();
            if (activeTab === 'notes' && !activeNoteId) renderNotesList();
            toast(`Captured to ${dayName}`, 'success');
          } else {
            const note = {
              id: GM.Storage.genId('note'),
              title: `${text.split('\n')[0].slice(0, 26).trim() || 'Quick Note'}.txt`,
              fileType: 'plain',
              content: text,
              updatedAt: Date.now(),
              syncShareCode: null,
              syncStatus: '',
              syncBaseContent: null
            };
            state.notes.unshift(note);
            persist();
            close();
            if (activeTab === 'notes' && !activeNoteId) renderNotesList();
            toast('Captured as new Note!', 'success');
          }
        });
      }
    });
  }

  function checkPendingQuickCaptureFromNative() {
    const sys = getSystemPlugin();
    if (!sys || typeof sys.consumeQuickCapture !== 'function') return;
    sys.consumeQuickCapture().then((res) => {
      if (res && res.pending) openMobileQuickCaptureSheet('todo');
    }).catch(() => {});
  }

  function openNewNoteChooser() {
    openSheet({
      title: 'Create New',
      bodyHtml: `
        <div class="new-note-choices">
          <button type="button" class="new-note-choice" data-new-kind="plain">
            <span class="nnc-ico">${ICONS.notes}</span>
            <div class="nnc-txt">
              <div class="nnc-title">Plain Text Note</div>
              <div class="nnc-sub">Fast offline note with optional Live Sync (.txt)</div>
            </div>
          </button>
          <button type="button" class="new-note-choice" data-new-kind="md">
            <span class="nnc-ico"><span class="badge-md" style="font-size:11px;padding:4px 7px">MD</span></span>
            <div class="nnc-txt">
              <div class="nnc-title">Markdown Note</div>
              <div class="nnc-sub">Formatted preview + source toggle (.md)</div>
            </div>
          </button>
          <button type="button" class="new-note-choice" data-new-kind="draw">
            <span class="nnc-ico nnc-ico-draw">${ICONS.draw}</span>
            <div class="nnc-txt">
              <div class="nnc-title">Drawing &amp; Charts</div>
              <div class="nnc-sub">Pen, Pencil, Brush, Eraser, Zoom &amp; Live Sync (.gdraw)</div>
            </div>
          </button>
          <button type="button" class="new-note-choice" data-new-kind="pdf">
            <span class="nnc-ico">${ICONS.pdf}</span>
            <div class="nnc-txt">
              <div class="nnc-title">Open PDF Document</div>
              <div class="nnc-sub">Offline PDF viewer with zoom, rotate &amp; night mode (.pdf)</div>
            </div>
          </button>
        </div>
      `,
      onBind(body, close) {
        body.querySelectorAll('[data-new-kind]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const k = btn.dataset.newKind;
            close();
            if (k === 'pdf') {
              triggerImportFile('pdf');
            } else if (k === 'draw') {
              createNewDrawing();
            } else {
              const isMd = k === 'md';
              const note = {
                id: GM.Storage.genId('note'),
                title: `Note ${state.notes.length + 1}.${isMd ? 'md' : 'txt'}`,
                fileType: isMd ? 'md' : 'plain',
                content: '',
                updatedAt: Date.now(),
                syncShareCode: null,
                syncStatus: '',
                syncBaseContent: null
              };
              state.notes.unshift(note);
              persist();
              openNote(note.id, 'source');
            }
          });
        });
      }
    });
  }

  function handleFabClick() {
    if (activeTab === 'notes') {
      openNewNoteChooser();
    } else if (activeTab === 'tracker') {
      createNewTracker();
    } else if (activeTab === 'stickies') {
      openStickyEditor(null);
    }
  }

  /* ---------- Boot ---------- */
  function boot() {
    $('#brand-icon').innerHTML = ICONS.glyph;
    $('#btn-back').innerHTML = ICONS.back;
    $('#btn-mob-schedule').innerHTML = ICONS.calendar;
    $('#btn-mob-bookmarks').innerHTML = ICONS.bookmark;
    $('#btn-join-sync').innerHTML = ICONS.qr;
    $('#btn-settings').innerHTML = ICONS.settings;
    $('#fab-add').innerHTML = ICONS.plus;
    $('#nav-ico-notes').innerHTML = ICONS.notes;
    $('#nav-ico-todo').innerHTML = ICONS.todo;
    $('#nav-ico-tracker').innerHTML = ICONS.tracker;
    $('#nav-ico-stickies').innerHTML = ICONS.stickies;

    applyTheme();
    applyFullScreenState();

    $('#btn-back').addEventListener('click', goBack);
    $('#btn-mob-schedule').addEventListener('click', () => openScheduleSheet({}));
    $('#btn-mob-bookmarks').addEventListener('click', () => openBookmarksSheet('all'));
    $('#btn-exit-fs').addEventListener('click', toggleMobileFullScreen);
    $('#btn-join-sync').addEventListener('click', openJoinSyncSheet);
    $('#btn-settings').addEventListener('click', openSettingsSheet);
    $('#fab-add').addEventListener('click', handleFabClick);

    global.addEventListener('resize', applyFullScreenState);
    global.addEventListener('orientationchange', () => setTimeout(applyFullScreenState, 60));
    if (global.screen && global.screen.orientation && typeof global.screen.orientation.addEventListener === 'function') {
      global.screen.orientation.addEventListener('change', () => setTimeout(applyFullScreenState, 60));
    }

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    $('#hidden-file-input').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const fname = file.name || 'Imported File';
      const isPdf = /\.pdf$/i.test(fname) || file.type === 'application/pdf';
      const isImage = /^image\//i.test(file.type || '') || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(fname);

      try {
        if (importMode === 'bm-doc' || importMode === 'bm-photo') {
          if (!GM.Vault) { toast('Local vault unavailable', 'error'); return; }
          const blobId = GM.Storage.genId('blob');
          const buf = await file.arrayBuffer();
          await GM.Vault.putBlob(blobId, new Blob([buf], { type: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream') }));
          const kind = importMode === 'bm-photo' || isImage ? 'photo' : 'doc';
          state.bookmarks = state.bookmarks || [];
          state.bookmarks.unshift({
            id: GM.Storage.genId('bm'),
            name: fname,
            kind,
            mime: file.type || '',
            size: file.size || buf.byteLength,
            blobId,
            addedAt: Date.now()
          });
          persist();
          toast(`Bookmarked ${fname}`, 'success');
          openBookmarksSheet(kind);
          return;
        }

        if (importMode === 'pdf' || isPdf) {
          const buf = await file.arrayBuffer();
          let blobId = null;
          if (GM.Vault) {
            blobId = GM.Storage.genId('blob');
            await GM.Vault.putBlob(blobId, new Blob([buf], { type: 'application/pdf' }));
            state.bookmarks = state.bookmarks || [];
            state.bookmarks.unshift({
              id: GM.Storage.genId('bm'),
              name: fname,
              kind: 'doc',
              mime: 'application/pdf',
              size: file.size || buf.byteLength,
              blobId,
              addedAt: Date.now()
            });
            persist();
          }
          await openPdfViewer({ title: fname, blobId, bytes: new Uint8Array(buf) });
          toast(`Opened ${fname}`, 'success');
          return;
        }

        if (isImage && importMode === 'txt') {
          if (GM.Vault) {
            const blobId = GM.Storage.genId('blob');
            const buf = await file.arrayBuffer();
            await GM.Vault.putBlob(blobId, new Blob([buf], { type: file.type || 'image/png' }));
            const bm = {
              id: GM.Storage.genId('bm'),
              name: fname,
              kind: 'photo',
              mime: file.type || 'image/png',
              size: file.size || buf.byteLength,
              blobId,
              addedAt: Date.now()
            };
            state.bookmarks = state.bookmarks || [];
            state.bookmarks.unshift(bm);
            persist();
            await openMobilePhotoViewer(bm);
            toast(`Bookmarked & opened ${fname}`, 'success');
          }
          return;
        }

        const text = await file.text();
        if (importMode === 'json') {
          state = GM.Storage.parseBackupJson(text);
          persist();
          applyTheme();
          closeSheet();
          render();
          toast('Backup restored!', 'success');
          return;
        }

        const isEnc = Boolean(GM.CryptoFile && GM.CryptoFile.isEncryptedContent(text));
        if (isEnc) {
          const meta = GM.CryptoFile.parseMeta(text);
          const note = {
            id: GM.Storage.genId('note'),
            title: fname,
            fileType: 'plain',
            content: '',
            encrypted: true,
            encryptedBlob: text,
            encMode: meta.mode || 'encrypt',
            encHint: meta.hint || '',
            updatedAt: Date.now(),
            syncShareCode: null,
            syncStatus: '',
            syncBaseContent: null
          };
          state.notes.unshift(note);
          persist();
          openNote(note.id);
          toast(`Imported protected file ${fname}`, 'info');
          return;
        }

        const isDraw = /\.gdraw$/i.test(fname);
        const isMd = !isDraw && /\.(md|markdown)$/i.test(fname);
        const note = {
          id: GM.Storage.genId('note'),
          title: fname,
          fileType: isDraw ? 'draw' : isMd ? 'md' : 'plain',
          content: isDraw && GM.Draw ? GM.Draw.serialize(GM.Draw.parseOrCreate(text, fname)) : text.replace(/\r\n/g, '\n'),
          updatedAt: Date.now(),
          syncShareCode: null,
          syncStatus: '',
          syncBaseContent: null
        };
        state.notes.unshift(note);
        persist();
        openNote(note.id, 'preview');
        toast(`Imported ${note.title}`, 'success');
      } catch (err) {
        toast((err && err.message) || 'Could not import file', 'error');
      }
    });

    // Battery & Firebase Spark Free-Tier protection: drop SSE immediately when app is backgrounded!
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) syncClient.pauseForBackground();
      else {
        syncClient.resumeFromBackground();
        refreshOverlayStatus(true);
        checkDueMobileSchedules();
      }
    });

    if (global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.App) {
      const CapApp = global.Capacitor.Plugins.App;
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          syncClient.resumeFromBackground();
          refreshOverlayStatus(true);
          checkDueMobileSchedules();
          checkPendingQuickCaptureFromNative();
        } else {
          syncClient.pauseForBackground();
        }
      });
      CapApp.addListener('backButton', () => {
        if ($('#mob-photo-lb')) { closeMobilePhotoViewer(); return; }
        if ($('#qr-lightbox')) { closeLargeQrLightbox(); return; }
        if ($('#sheet-backdrop')) { closeSheet(); return; }
        if (goBack()) return;
        CapApp.exitApp();
      });
    }

    const overlayPlug = getOverlayPlugin();
    if (overlayPlug && typeof overlayPlug.addListener === 'function') {
      try {
        overlayPlug.addListener('stickiesUpdated', (ev) => {
          if (ev && ev.stickies) mergeOverlayStickies(ev.stickies);
        });
        overlayPlug.addListener('overlayStateChanged', (ev) => {
          overlayStatus.isRunning = Boolean(ev && ev.isRunning);
          if (activeTab === 'stickies' && !activeNoteId && !activeTrackerId && !activePdfView) {
            renderStickiesTab();
          }
        });
      } catch {}
    }
    const applyNativeSafeInsets = (ins) => {
      if (!ins || typeof ins !== 'object') return;
      const r = document.documentElement.style;
      if (typeof ins.top === 'number') r.setProperty('--safe-top', `${Math.max(0, ins.top)}px`);
      if (typeof ins.bottom === 'number') r.setProperty('--safe-bottom', `${Math.max(0, ins.bottom)}px`);
      if (typeof ins.left === 'number') r.setProperty('--safe-left', `${Math.max(0, ins.left)}px`);
      if (typeof ins.right === 'number') r.setProperty('--safe-right', `${Math.max(0, ins.right)}px`);
    };
    const sysPlug = getSystemPlugin();
    if (sysPlug) {
      if (typeof sysPlug.addListener === 'function') {
        try {
          sysPlug.addListener('quickCaptureRequested', () => {
            openMobileQuickCaptureSheet('todo');
          });
          sysPlug.addListener('systemInsetsChanged', applyNativeSafeInsets);
        } catch {}
      }
      if (typeof sysPlug.getSystemInsets === 'function') {
        sysPlug.getSystemInsets().then(applyNativeSafeInsets).catch(() => {});
      }
    }
    refreshOverlayStatus(true);
    checkDueMobileSchedules();
    checkPendingQuickCaptureFromNative();
    setInterval(checkDueMobileSchedules, 15000);

    // Record native copy/cut text inside non-encrypted mobile notes into Clipboard Ring
    const captureMobNativeCopy = () => {
      const curNote = activeNoteId ? (state.notes || []).find((n) => n.id === activeNoteId) : null;
      if (curNote && (curNote.encrypted || isNoteLocked(curNote))) return;
      setTimeout(() => {
        try {
          let txt = '';
          const ae = document.activeElement;
          if (ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT') && typeof ae.selectionStart === 'number' && ae.selectionEnd > ae.selectionStart) {
            txt = ae.value.slice(ae.selectionStart, ae.selectionEnd);
          } else {
            const sel = global.getSelection && global.getSelection();
            if (sel && sel.toString()) txt = sel.toString();
          }
          if (txt && txt.trim()) recordMobileClip(txt, false);
        } catch {}
      }, 20);
    };
    document.addEventListener('copy', captureMobNativeCopy);
    document.addEventListener('cut', captureMobNativeCopy);

    render();
  }

  GM.App = {
    getState: () => state,
    switchTab,
    openNote,
    openPdfViewer,
    createNewDrawing,
    openNewNoteChooser,
    openTracker,
    openStickyEditor,
    openJoinSyncSheet,
    openScheduleSheet,
    openBookmarksSheet,
    openMobileSecuritySheet,
    openMobileClipRingSheet,
    openMobileQuickCaptureSheet,
    openSettingsSheet,
    openLargeQrLightbox,
    closeLargeQrLightbox,
    closeMobilePhotoViewer,
    toggleMobileFullScreen,
    applyFullScreenState,
    deleteItemWithUndo,
    toggleArchiveItemWithUndo,
    enterNoteSelectMode,
    exitNoteSelectMode,
    toggleFloatingStickyOverlay,
    refreshOverlayStatus,
    joinByCode,
    goBack,
    syncClient,
    render
  };

  document.addEventListener('DOMContentLoaded', boot);
})(window);
