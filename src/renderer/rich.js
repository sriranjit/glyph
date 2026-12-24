'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  let rt = null;
  let lastRange = null;
  let onEditCb = null;
  let onStateChangeCb = null;
  let getMultiWordSelectCb = null;
  let onMultiSelectionChangeCb = null;
  let onReadOnlyBlockedCb = null;
  let onOpenPathInGlyphCb = null;
  let onToastCb = null;
  let isReadOnly = false;
  let pendingCustomTypingColor = '';
  let draggingPollOpt = null;
  let isTripleClickRt = false;
  let rtMouseDownX = 0;
  let rtMouseDownY = 0;
  let isRtPointerDragging = false;
  let rtLineSelAnchorIdx = -1;
  let rtLineSelFocusIdx = -1;
  let richMultiRanges = [];
  let pendingRtMultiAdd = false;
  let isApplyingRichMulti = false;
  let isRestoringSelection = false;
  let isRestoringHistory = false;
  let isBatchingHistory = false;
  let activeTabId = '__default__';
  const richHistories = new Map(); // tabId -> { stack: [{ html, start, end }], idx, lastPushAt }
  const MAX_RICH_HISTORY = 150;
  const activeTableCells = new WeakMap();

  /* Theme default ink colors that Chromium contenteditable often injects inline by accident */
  const ACCIDENTAL_DEFAULT_COLORS = new Set([
    'rgb(234,238,247)', '#eaeef7',
    'rgb(20,24,36)', '#141824',
    'rgb(230,234,244)', '#e6eaf4',
    'rgb(24,28,40)', '#181c28',
    'rgb(31,35,40)', '#1f2328',
    'rgb(36,41,47)', '#24292f',
    'rgb(17,24,39)', '#111827',
    'rgb(0,0,0)', '#000', '#000000', 'black',
    'rgb(255,255,255)', '#fff', '#ffffff', 'white'
  ]);

  function normalizeColorStr(val) {
    return String(val || '').toLowerCase().replace(/\s+/g, '');
  }

  function isAccidentalDefaultColor(val) {
    return ACCIDENTAL_DEFAULT_COLORS.has(normalizeColorStr(val));
  }

  function cleanZeroWidth(str) {
    return String(str || '').replace(/\u200B/g, '');
  }

  function escAttr(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function isSingleUrl(str) {
    return /^(?:https?:\/\/|mailto:)[^\s<>"']+$/i.test(String(str || '').trim());
  }

  /**
   * Strip accidental Chromium-injected default text colors so default text ALWAYS
   * switches cleanly between Dark Mode and Light Mode, while explicitly chosen colors stay intact!
   */
  function normalizeDefaultColors(rootEl = rt) {
    if (!rootEl) return false;
    let changed = false;
    rootEl.querySelectorAll('[style*="color"], font[color]').forEach((el) => {
      if (el.closest && el.closest('.tnef-card')) return;
      if (el.dataset && el.dataset.inkColor === 'custom') return;
      if (el.tagName === 'FONT' && el.hasAttribute('color')) {
        if (isAccidentalDefaultColor(el.getAttribute('color'))) {
          el.removeAttribute('color');
          changed = true;
        }
      }
      if (el.style && el.style.color && isAccidentalDefaultColor(el.style.color)) {
        el.style.color = '';
        changed = true;
      }
      if (el.getAttribute('style') !== null && !el.getAttribute('style').trim()) {
        el.removeAttribute('style');
      }
    });
    return changed;
  }

  /* ---------- Checklist (.rt-todo) Helpers ---------- */
  function createTodoElement(textHtml = '', checked = false) {
    const div = document.createElement('div');
    div.className = 'rt-todo' + (checked ? ' checked' : '');
    const cbWrap = document.createElement('span');
    cbWrap.className = 'rt-todo-cb';
    cbWrap.setAttribute('contenteditable', 'false');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    if (checked) {
      cb.checked = true;
      cb.setAttribute('checked', 'checked');
    }
    cbWrap.appendChild(cb);

    const span = document.createElement('span');
    span.className = 'rt-todo-text';
    if (textHtml && cleanZeroWidth(textHtml).trim()) {
      span.innerHTML = textHtml;
    } else {
      span.innerHTML = '<br>';
    }
    div.appendChild(cbWrap);
    div.appendChild(span);
    return div;
  }

  function getTodoSpan(todo) {
    if (!todo) return null;
    let span = todo.querySelector('.rt-todo-text');
    if (!span) {
      span = document.createElement('span');
      span.className = 'rt-todo-text';
      span.innerHTML = '<br>';
      todo.appendChild(span);
    }
    return span;
  }

  function getTodoCleanText(todo) {
    const span = todo && todo.querySelector('.rt-todo-text');
    return span ? cleanZeroWidth(span.textContent || '') : '';
  }

  function placeCaretInElement(el, atEnd = false) {
    if (!el) return;
    const sel = global.getSelection();
    if (!sel) return;
    const r = document.createRange();
    if (!el.firstChild) {
      el.innerHTML = '<br>';
    }
    if (el.childNodes.length === 1 && el.firstChild.nodeName === 'BR') {
      r.setStart(el, 0);
      r.collapse(true);
    } else if (atEnd) {
      r.selectNodeContents(el);
      r.collapse(false);
    } else {
      r.setStart(el, 0);
      r.collapse(true);
    }
    sel.removeAllRanges();
    sel.addRange(r);
    lastRange = r.cloneRange();
  }

  function isRangeAtStartOf(range, container) {
    if (!range || !container || !range.collapsed) return false;
    if (!container.contains(range.startContainer)) return false;
    const probe = document.createRange();
    probe.selectNodeContents(container);
    probe.setEnd(range.startContainer, range.startOffset);
    return cleanZeroWidth(probe.toString()).length === 0;
  }

  function findDirectBlockInRt(node) {
    let cur = node && (node.nodeType === 1 ? node : node.parentElement);
    while (cur && cur.parentElement && cur.parentElement !== rt) {
      cur = cur.parentElement;
    }
    return cur && cur.parentElement === rt ? cur : null;
  }

  /** Upgrade legacy .rt-todo items and sync .rt-poll states cleanly on load */
  function upgradeDom(rootEl = rt) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.rt-todo').forEach((todo) => {
      const cb = todo.querySelector('input[type="checkbox"]');
      if (cb && !cb.parentElement.classList.contains('rt-todo-cb')) {
        const cbWrap = document.createElement('span');
        cbWrap.className = 'rt-todo-cb';
        cbWrap.setAttribute('contenteditable', 'false');
        cb.parentNode.insertBefore(cbWrap, cb);
        cbWrap.appendChild(cb);
      }
      const span = getTodoSpan(todo);
      // Absorb any stray direct text nodes that leaked outside .rt-todo-text
      [...todo.childNodes].forEach((ch) => {
        if (ch.nodeType === Node.TEXT_NODE) {
          const t = cleanZeroWidth(ch.nodeValue);
          if (t) span.appendChild(document.createTextNode(t));
          ch.remove();
        }
      });
      // Replace pure \u200B placeholder with clean <br>
      if (!cleanZeroWidth(span.textContent || '').trim() && !span.querySelector('br')) {
        span.innerHTML = '<br>';
      }
      if (cb) {
        todo.classList.toggle('checked', cb.checked);
      }
    });
    // Upgrade embedded Draw Studio figures so every saved drawing is draggable & resizable!
    rootEl.querySelectorAll('.rt-draw-wrap').forEach((fig) => {
      fig.setAttribute('contenteditable', 'false');
      fig.setAttribute('draggable', 'true');
      if (!fig.querySelector('.rt-draw-resize')) {
        const rz = document.createElement('span');
        rz.className = 'rt-draw-resize';
        rz.title = 'Drag corner to resize';
        fig.appendChild(rz);
      }
      const acts = fig.querySelector('.rt-draw-actions');
      if (acts && !acts.querySelector('.rt-draw-drag-pill')) {
        const pill = document.createElement('span');
        pill.className = 'rt-draw-drag-pill';
        pill.title = 'Drag to reposition drawing in document';
        pill.textContent = '⋮⋮ Move';
        acts.prepend(pill);
      }
    });

    rootEl.querySelectorAll('.rt-poll').forEach((poll) => {
      poll.setAttribute('contenteditable', 'false');
      updatePollStats(poll);
    });

    rootEl.querySelectorAll('.rt-table-wrap').forEach((wrap) => {
      wrap.setAttribute('contenteditable', 'false');
      wrap.querySelectorAll('th, td').forEach((cell) => {
        cell.setAttribute('contenteditable', isReadOnly ? 'false' : 'true');
      });
      updateTableMeta(wrap);
    });

    rootEl.querySelectorAll('.rt-img-wrap').forEach((fig) => {
      fig.setAttribute('contenteditable', 'false');
      if (!fig.querySelector('.rt-img-resize')) {
        const handle = document.createElement('span');
        handle.className = 'rt-img-resize';
        handle.title = 'Drag to resize image';
        fig.appendChild(handle);
      }
      if (!fig.querySelector('.rt-img-del')) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'rt-img-del';
        del.title = 'Remove image';
        del.textContent = '×';
        fig.appendChild(del);
      }
    });
  }

  function setReadOnly(flag) {
    isReadOnly = Boolean(flag);
    if (!rt) return;
    rt.contentEditable = isReadOnly ? 'false' : 'true';
    rt.classList.toggle('read-only', isReadOnly);
    rt.querySelectorAll('.rt-poll-question, .rt-poll-opt-text, .rt-table th, .rt-table td').forEach((el) => {
      el.setAttribute('contenteditable', isReadOnly ? 'false' : 'true');
    });
  }

  function guardWritable() {
    if (!isReadOnly) return true;
    if (typeof onReadOnlyBlockedCb === 'function') onReadOnlyBlockedCb();
    return false;
  }

  /* ---------- Clipboard Image Paste & Resizable Inline Image (.rt-img-wrap) ---------- */
  function insertImageFromDataUrl(dataUrl, altText = 'Pasted image') {
    if (!rt || !dataUrl || !guardWritable()) return false;
    restoreSelection();
    snapshotBeforeMutation();
    const sel = global.getSelection();

    const fig = document.createElement('figure');
    fig.className = 'rt-img-wrap';
    fig.setAttribute('contenteditable', 'false');

    const img = document.createElement('img');
    img.className = 'rt-img';
    img.src = dataUrl;
    img.alt = altText || 'Pasted image';
    img.style.maxWidth = '100%';
    fig.appendChild(img);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'rt-img-del';
    del.title = 'Remove image';
    del.textContent = '×';
    fig.appendChild(del);

    const handle = document.createElement('span');
    handle.className = 'rt-img-resize';
    handle.title = 'Drag to resize image';
    fig.appendChild(handle);

    if (sel && sel.rangeCount && !sel.isCollapsed && rt.contains(sel.anchorNode)) {
      sel.getRangeAt(0).deleteContents();
    }

    const curBlock = sel && sel.anchorNode ? findDirectBlockInRt(sel.anchorNode) : null;
    if (curBlock && curBlock.parentElement === rt) {
      curBlock.insertAdjacentElement('afterend', fig);
    } else {
      rt.appendChild(fig);
    }

    if (!fig.nextElementSibling) {
      const after = document.createElement('div');
      after.innerHTML = '<br>';
      fig.insertAdjacentElement('afterend', after);
    }
    placeCaretInElement(fig.nextElementSibling, false);
    if (onEditCb) onEditCb();
    return true;
  }

  /* ---------- WhatsApp-Style Poll (.rt-poll) Helpers ---------- */
  function createPollOptionEl(text = '', checked = false) {
    const opt = document.createElement('div');
    opt.className = 'rt-poll-option' + (checked ? ' checked' : '');
    opt.innerHTML = `
      <span class="rt-poll-drag" title="Drag to reorder or move to another poll">⋮⋮</span>
      <input type="checkbox" class="rt-poll-cb"${checked ? ' checked="checked"' : ''}>
      <div class="rt-poll-opt-body">
        <div class="rt-poll-opt-top">
          <span class="rt-poll-opt-text" contenteditable="true" data-placeholder="Option…">${Glyph.Syntax.escHtml(text)}</span>
          <span class="rt-poll-opt-actions">
            <button type="button" class="rt-poll-opt-btn" data-poll-act="up" title="Move up">↑</button>
            <button type="button" class="rt-poll-opt-btn" data-poll-act="down" title="Move down">↓</button>
            <button type="button" class="rt-poll-opt-btn danger" data-poll-act="remove-opt" title="Remove option">×</button>
          </span>
        </div>
        <div class="rt-poll-bar-track"><div class="rt-poll-bar-fill"></div></div>
      </div>
    `;
    const cb = opt.querySelector('.rt-poll-cb');
    if (cb) cb.checked = Boolean(checked);
    return opt;
  }

  function updatePollStats(poll) {
    if (!poll) return;
    const opts = [...poll.querySelectorAll('.rt-poll-option')];
    let checkedCount = 0;
    for (const opt of opts) {
      const cb = opt.querySelector('.rt-poll-cb');
      const isChecked = Boolean(cb && cb.checked);
      if (isChecked) checkedCount++;
      opt.classList.toggle('checked', isChecked);
      if (cb) {
        if (isChecked) cb.setAttribute('checked', 'checked');
        else cb.removeAttribute('checked');
      }
    }
    const statEl = poll.querySelector('.rt-poll-stats');
    if (statEl) {
      statEl.textContent = `${checkedCount} / ${opts.length}`;
    }
  }

  function insertPoll() {
    if (!rt || !guardWritable()) return;
    restoreSelection();
    snapshotBeforeMutation();
    const sel = global.getSelection();
    const selectedText = sel && !sel.isCollapsed && rt.contains(sel.anchorNode) ? sel.toString().trim() : '';
    const rawLines = selectedText
      ? selectedText.split('\n').map((l) => l.trim()).filter(Boolean)
      : [];

    let title = 'Poll';
    let options = ['Option 1', 'Option 2'];
    if (rawLines.length >= 3) {
      title = rawLines[0];
      options = rawLines.slice(1);
    } else if (rawLines.length >= 1) {
      options = rawLines;
    }

    const poll = document.createElement('div');
    poll.className = 'rt-poll';
    poll.setAttribute('contenteditable', 'false');
    poll.dataset.pollId = 'p_' + Date.now().toString(36);
    poll.innerHTML = `
      <div class="rt-poll-header">
        <span class="rt-poll-icon">${Glyph.Icons.poll}</span>
        <div class="rt-poll-question" contenteditable="true" data-placeholder="Poll title / question…">${Glyph.Syntax.escHtml(title)}</div>
        <span class="rt-poll-stats">0 / ${options.length}</span>
        <div class="rt-poll-header-actions">
          <button type="button" class="rt-poll-btn" data-poll-act="add" title="Add option">+</button>
          <button type="button" class="rt-poll-btn" data-poll-act="sort" title="Group by checked">⇅</button>
          <button type="button" class="rt-poll-btn danger" data-poll-act="delete-poll" title="Delete poll">×</button>
        </div>
      </div>
      <div class="rt-poll-options"></div>
      <div class="rt-poll-footer">
        <button type="button" class="rt-poll-footer-btn" data-poll-act="add">+ Add option</button>
        <button type="button" class="rt-poll-footer-btn" data-poll-act="sort">Group by checked</button>
        <button type="button" class="rt-poll-footer-btn" data-poll-act="reset">Clear checks</button>
      </div>
    `;
    const listEl = poll.querySelector('.rt-poll-options');
    for (const optText of options) {
      listEl.appendChild(createPollOptionEl(optText, false));
    }

    // Remove selected text if any
    if (sel && sel.rangeCount && !sel.isCollapsed && rt.contains(sel.anchorNode)) {
      sel.getRangeAt(0).deleteContents();
    }

    // Always insert Poll at top block level inside #rt
    const curBlock = sel && sel.anchorNode ? findDirectBlockInRt(sel.anchorNode) : null;
    if (curBlock && curBlock.parentElement === rt) {
      curBlock.insertAdjacentElement('afterend', poll);
      if (!cleanZeroWidth(curBlock.textContent || '').trim() && !curBlock.querySelector('input, img, hr, .rt-poll')) {
        curBlock.remove();
      }
    } else {
      rt.appendChild(poll);
    }

    // Ensure an editable line always exists after the poll card
    if (!poll.nextElementSibling) {
      const after = document.createElement('div');
      after.innerHTML = '<br>';
      poll.insertAdjacentElement('afterend', after);
    }

    updatePollStats(poll);
    // Focus question for immediate editing
    const qEl = poll.querySelector('.rt-poll-question');
    if (qEl) {
      qEl.focus();
      const r = document.createRange();
      r.selectNodeContents(qEl);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    if (onEditCb) onEditCb();
  }

  function handlePollClick(e) {
    const btn = e.target.closest('[data-poll-act]');
    if (!btn) return false;
    const poll = btn.closest('.rt-poll');
    if (!poll || !rt.contains(poll)) return false;
    e.preventDefault();
    e.stopPropagation();

    const act = btn.dataset.pollAct;
    const listEl = poll.querySelector('.rt-poll-options');
    const optEl = btn.closest('.rt-poll-option');

    if (act === 'add' && listEl) {
      const newOpt = createPollOptionEl('', false);
      listEl.appendChild(newOpt);
      updatePollStats(poll);
      const txt = newOpt.querySelector('.rt-poll-opt-text');
      if (txt) {
        txt.focus();
        placeCaretInElement(txt, true);
      }
      if (onEditCb) onEditCb();
      return true;
    }

    if (act === 'remove-opt' && optEl && listEl) {
      const all = listEl.querySelectorAll('.rt-poll-option');
      if (all.length <= 1) {
        const txt = optEl.querySelector('.rt-poll-opt-text');
        const cb = optEl.querySelector('.rt-poll-cb');
        if (txt) txt.textContent = '';
        if (cb) cb.checked = false;
      } else {
        const focusTarget = optEl.previousElementSibling || optEl.nextElementSibling;
        optEl.remove();
        const txt = focusTarget && focusTarget.querySelector('.rt-poll-opt-text');
        if (txt) { txt.focus(); placeCaretInElement(txt, true); }
      }
      updatePollStats(poll);
      if (onEditCb) onEditCb();
      return true;
    }

    if (act === 'up' && optEl && optEl.previousElementSibling) {
      optEl.parentNode.insertBefore(optEl, optEl.previousElementSibling);
      if (onEditCb) onEditCb();
      return true;
    }

    if (act === 'down' && optEl && optEl.nextElementSibling) {
      optEl.nextElementSibling.insertAdjacentElement('afterend', optEl);
      if (onEditCb) onEditCb();
      return true;
    }

    if (act === 'sort' && listEl) {
      const items = [...listEl.querySelectorAll('.rt-poll-option')];
      const unchecked = items.filter((o) => !o.querySelector('.rt-poll-cb')?.checked);
      const checked = items.filter((o) => o.querySelector('.rt-poll-cb')?.checked);
      // Toggle between unchecked-first and checked-first if already cleanly grouped
      const alreadyUncheckedFirst = items.every((o, i) =>
        i < unchecked.length ? !o.querySelector('.rt-poll-cb')?.checked : Boolean(o.querySelector('.rt-poll-cb')?.checked)
      );
      const ordered = alreadyUncheckedFirst && checked.length && unchecked.length
        ? [...checked, ...unchecked]
        : [...unchecked, ...checked];
      ordered.forEach((o) => listEl.appendChild(o));
      updatePollStats(poll);
      if (onEditCb) onEditCb();
      return true;
    }

    if (act === 'reset') {
      poll.querySelectorAll('.rt-poll-cb').forEach((cb) => {
        cb.checked = false;
        cb.removeAttribute('checked');
      });
      updatePollStats(poll);
      if (onEditCb) onEditCb();
      return true;
    }

    if (act === 'delete-poll') {
      const next = poll.nextElementSibling || poll.previousElementSibling;
      poll.remove();
      if (next && rt.contains(next)) {
        placeCaretInElement(next, false);
      } else {
        rt.focus();
      }
      if (onEditCb) onEditCb();
      return true;
    }

    return false;
  }

  /* ---------- Interactive Editable Table (.rt-table-wrap) Helpers ---------- */
  function updateTableMeta(wrap) {
    if (!wrap) return;
    const table = wrap.querySelector('table.rt-table');
    if (!table) return;
    const rows = table.querySelectorAll('tr').length;
    const firstRow = table.querySelector('tr');
    const cols = firstRow ? firstRow.children.length : 0;
    const badge = wrap.querySelector('.rt-table-dims');
    if (badge) badge.textContent = `${rows} × ${cols}`;
  }

  function createTableCell(tag, text = '') {
    const cell = document.createElement(tag);
    cell.setAttribute('contenteditable', 'true');
    cell.setAttribute('data-placeholder', tag === 'th' ? 'Header' : '');
    if (text) cell.textContent = text;
    else cell.innerHTML = '<br>';
    return cell;
  }

  function insertTable(rows = 3, cols = 3) {
    if (!rt || !guardWritable()) return;
    const numRows = Math.max(2, Math.min(30, parseInt(rows, 10) || 3));
    const numCols = Math.max(1, Math.min(16, parseInt(cols, 10) || 3));
    restoreSelection();
    snapshotBeforeMutation();
    const sel = global.getSelection();

    const wrap = document.createElement('div');
    wrap.className = 'rt-table-wrap';
    wrap.setAttribute('contenteditable', 'false');
    wrap.dataset.tableId = 't_' + Date.now().toString(36);
    wrap.innerHTML = `
      <div class="rt-table-bar">
        <span class="rt-table-icon">${Glyph.Icons.table}</span>
        <span class="rt-table-title">Table</span>
        <span class="rt-table-dims">${numRows} × ${numCols}</span>
        <div class="rt-table-actions">
          <button type="button" class="rt-tbl-btn" data-tbl-act="add-row" title="Add Row Below Selected">+ Row</button>
          <button type="button" class="rt-tbl-btn" data-tbl-act="add-col" title="Add Column After Selected">+ Col</button>
          <button type="button" class="rt-tbl-btn" data-tbl-act="del-row" title="Delete Selected Row">- Row</button>
          <button type="button" class="rt-tbl-btn" data-tbl-act="del-col" title="Delete Selected Column">- Col</button>
          <button type="button" class="rt-tbl-btn danger" data-tbl-act="del-table" title="Delete Table">×</button>
        </div>
      </div>
      <div class="rt-table-scroll">
        <table class="rt-table">
          <thead><tr></tr></thead>
          <tbody></tbody>
        </table>
      </div>
    `;

    const theadRow = wrap.querySelector('thead tr');
    const tbody = wrap.querySelector('tbody');
    for (let c = 0; c < numCols; c++) {
      theadRow.appendChild(createTableCell('th', `Header ${c + 1}`));
    }
    for (let r = 0; r < numRows - 1; r++) {
      const tr = document.createElement('tr');
      for (let c = 0; c < numCols; c++) {
        tr.appendChild(createTableCell('td', ''));
      }
      tbody.appendChild(tr);
    }

    if (sel && sel.rangeCount && !sel.isCollapsed && rt.contains(sel.anchorNode)) {
      sel.getRangeAt(0).deleteContents();
    }

    const curBlock = sel && sel.anchorNode ? findDirectBlockInRt(sel.anchorNode) : null;
    if (curBlock && curBlock.parentElement === rt) {
      curBlock.insertAdjacentElement('afterend', wrap);
      if (!cleanZeroWidth(curBlock.textContent || '').trim() && !curBlock.querySelector('input, img, hr, .rt-poll, .rt-table-wrap')) {
        curBlock.remove();
      }
    } else {
      rt.appendChild(wrap);
    }

    // Always keep an editable line after the table so the user is never trapped
    if (!wrap.nextElementSibling) {
      const after = document.createElement('div');
      after.innerHTML = '<br>';
      wrap.insertAdjacentElement('afterend', after);
    }

    updateTableMeta(wrap);
    const firstCell = wrap.querySelector('thead th') || wrap.querySelector('tbody td');
    if (firstCell) {
      firstCell.focus();
      const r = document.createRange();
      r.selectNodeContents(firstCell);
      sel.removeAllRanges();
      sel.addRange(r);
      lastRange = r.cloneRange();
    }
    if (onEditCb) onEditCb();
  }

  function getActiveTableCell(wrap) {
    if (!wrap) return null;
    const sel = global.getSelection();
    if (sel && sel.rangeCount) {
      const n = sel.anchorNode;
      const liveCell = n && (n.nodeType === 1 ? n : n.parentElement)?.closest('.rt-table th, .rt-table td');
      if (liveCell && wrap.contains(liveCell)) return liveCell;
    }
    const active = document.activeElement && document.activeElement.closest('.rt-table th, .rt-table td');
    if (active && wrap.contains(active)) return active;
    const saved = activeTableCells.get(wrap);
    if (saved && wrap.contains(saved)) return saved;
    return null;
  }

  function appendTableRow(wrap, focusFirst = true, afterRow = null) {
    const tbody = wrap && wrap.querySelector('tbody');
    const headerRow = wrap && wrap.querySelector('thead tr');
    if (!tbody || !headerRow) return null;
    const cols = headerRow.children.length || 1;
    const tr = document.createElement('tr');
    for (let c = 0; c < cols; c++) {
      tr.appendChild(createTableCell('td', ''));
    }
    if (afterRow && afterRow.parentElement === tbody) {
      afterRow.insertAdjacentElement('afterend', tr);
    } else {
      tbody.appendChild(tr);
    }
    updateTableMeta(wrap);
    if (focusFirst && tr.firstElementChild) {
      activeTableCells.set(wrap, tr.firstElementChild);
      tr.firstElementChild.focus();
      placeCaretInElement(tr.firstElementChild, false);
    }
    if (onEditCb) onEditCb();
    return tr;
  }

  function handleTableClick(e) {
    const btn = e.target.closest('[data-tbl-act]');
    if (!btn) return false;
    const wrap = btn.closest('.rt-table-wrap');
    if (!wrap || !rt.contains(wrap)) return false;
    e.preventDefault();
    e.stopPropagation();

    const act = btn.dataset.tblAct;
    const table = wrap.querySelector('table.rt-table');
    const theadRow = table && table.querySelector('thead tr');
    const tbody = table && table.querySelector('tbody');
    if (!table || !theadRow || !tbody) return true;

    const curCell = getActiveTableCell(wrap);
    const curRow = curCell ? curCell.closest('tr') : null;
    const curColIdx = curCell && curRow ? [...curRow.children].indexOf(curCell) : -1;

    if (act === 'add-row') {
      const afterRow = curRow && curRow.parentElement === tbody ? curRow : null;
      appendTableRow(wrap, true, afterRow);
      return true;
    }

    if (act === 'add-col') {
      const nextIdx = theadRow.children.length + 1;
      if (nextIdx > 16) return true;
      const insertAt = curColIdx >= 0 ? curColIdx + 1 : theadRow.children.length;
      const newTh = createTableCell('th', `Header ${nextIdx}`);
      if (insertAt < theadRow.children.length) {
        theadRow.insertBefore(newTh, theadRow.children[insertAt]);
      } else {
        theadRow.appendChild(newTh);
      }
      tbody.querySelectorAll('tr').forEach((tr) => {
        const td = createTableCell('td', '');
        if (insertAt < tr.children.length) tr.insertBefore(td, tr.children[insertAt]);
        else tr.appendChild(td);
      });
      updateTableMeta(wrap);
      activeTableCells.set(wrap, newTh);
      newTh.focus();
      const sel = global.getSelection();
      if (sel) {
        const r = document.createRange();
        r.selectNodeContents(newTh);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      if (onEditCb) onEditCb();
      return true;
    }

    if (act === 'del-row') {
      const rows = [...tbody.querySelectorAll('tr')];
      if (rows.length <= 1) {
        if (Glyph.UI && Glyph.UI.toast) Glyph.UI.toast('Table must keep at least 1 data row', 'info');
        return true;
      }
      const targetRow = curRow && curRow.parentElement === tbody ? curRow : rows[rows.length - 1];
      const nextRow = targetRow.nextElementSibling || targetRow.previousElementSibling;
      targetRow.remove();
      updateTableMeta(wrap);
      const focusCol = curColIdx >= 0 ? Math.min(curColIdx, (nextRow ? nextRow.children.length - 1 : 0)) : 0;
      const nextCell = nextRow && nextRow.children[focusCol];
      if (nextCell) {
        activeTableCells.set(wrap, nextCell);
        nextCell.focus();
        placeCaretInElement(nextCell, false);
      }
      if (onEditCb) onEditCb();
      return true;
    }

    if (act === 'del-col') {
      const colCount = theadRow.children.length;
      if (colCount <= 1) {
        if (Glyph.UI && Glyph.UI.toast) Glyph.UI.toast('Table must keep at least 1 column', 'info');
        return true;
      }
      const targetCol = curColIdx >= 0 && curColIdx < colCount ? curColIdx : colCount - 1;
      if (theadRow.children[targetCol]) theadRow.children[targetCol].remove();
      tbody.querySelectorAll('tr').forEach((tr) => {
        if (tr.children[targetCol]) tr.children[targetCol].remove();
      });
      updateTableMeta(wrap);
      const focusRow = curRow && table.contains(curRow) ? curRow : theadRow;
      const nextColIdx = Math.min(targetCol, focusRow.children.length - 1);
      const nextCell = focusRow.children[nextColIdx];
      if (nextCell) {
        activeTableCells.set(wrap, nextCell);
        nextCell.focus();
        placeCaretInElement(nextCell, false);
      }
      if (onEditCb) onEditCb();
      return true;
    }

    if (act === 'del-table') {
      const next = wrap.nextElementSibling || wrap.previousElementSibling;
      wrap.remove();
      if (next && rt.contains(next)) placeCaretInElement(next, false);
      else rt.focus();
      if (onEditCb) onEditCb();
      return true;
    }

    return false;
  }

  /* ---------- Non-Contiguous Multi-Word Selection in Rich Text ---------- */
  function paintRichMultiHighlights() {
    try {
      if (global.CSS && global.CSS.highlights && typeof global.Highlight === 'function') {
        if (richMultiRanges.length) {
          global.CSS.highlights.set('glyph-multi-sel', new global.Highlight(...richMultiRanges));
        } else {
          global.CSS.highlights.delete('glyph-multi-sel');
        }
      }
    } catch {}
    if (typeof onMultiSelectionChangeCb === 'function') {
      onMultiSelectionChangeCb(richMultiRanges.length, getRichMultiSelectionText().length);
    }
  }

  function clearMultiSelections() {
    if (!richMultiRanges.length) return;
    richMultiRanges = [];
    paintRichMultiHighlights();
  }

  function expandTextNodePointToWord(node, offset) {
    if (!node || node.nodeType !== Node.TEXT_NODE) return null;
    const txt = node.nodeValue || '';
    if (!txt.length) return null;
    const isWordCh = (c) => /[\w$-]/.test(c || '');
    let idx = Math.max(0, Math.min(offset, txt.length));
    if (idx === txt.length || !isWordCh(txt[idx])) {
      if (idx > 0 && isWordCh(txt[idx - 1])) idx--;
      else return null;
    }
    let s = idx;
    let e = idx + 1;
    while (s > 0 && isWordCh(txt[s - 1])) s--;
    while (e < txt.length && isWordCh(txt[e])) e++;
    if (e <= s) return null;
    const r = document.createRange();
    r.setStart(node, s);
    r.setEnd(node, e);
    return r;
  }

  function rangesEqual(a, b) {
    try {
      return (
        a.compareBoundaryPoints(Range.START_TO_START, b) === 0 &&
        a.compareBoundaryPoints(Range.END_TO_END, b) === 0
      );
    } catch { return false; }
  }

  function rangesOverlap(a, b) {
    try {
      return (
        a.compareBoundaryPoints(Range.END_TO_START, b) < 0 &&
        a.compareBoundaryPoints(Range.START_TO_END, b) > 0
      );
    } catch { return false; }
  }

  function addOrToggleRichMultiRange(range, allowToggleOff = true) {
    if (!range || range.collapsed || !rt || !rt.contains(range.commonAncestorContainer)) return;
    const cloned = range.cloneRange();
    if (allowToggleOff) {
      const idx = richMultiRanges.findIndex((r) => rangesEqual(r, cloned));
      if (idx >= 0) {
        richMultiRanges.splice(idx, 1);
        paintRichMultiHighlights();
        return;
      }
    }
    // Remove any overlapping old ranges and keep sorted in document order
    richMultiRanges = richMultiRanges.filter((r) => !rangesOverlap(r, cloned));
    richMultiRanges.push(cloned);
    richMultiRanges.sort((a, b) => {
      try { return a.compareBoundaryPoints(Range.START_TO_START, b); }
      catch { return 0; }
    });
    paintRichMultiHighlights();
  }

  function setMultiSelections(ranges) {
    richMultiRanges = [];
    if (Array.isArray(ranges)) {
      for (const r of ranges) {
        if (r && !r.collapsed && rt && rt.contains(r.commonAncestorContainer)) {
          addOrToggleRichMultiRange(r, false);
        }
      }
    }
    paintRichMultiHighlights();
  }

  function getMultiSelections() {
    return richMultiRanges.filter((r) => rt && rt.contains(r.commonAncestorContainer) && !r.collapsed);
  }

  function getRichMultiSelectionText() {
    const valid = getMultiSelections();
    return valid.map((r) => cleanZeroWidth(r.toString())).filter(Boolean).join(' ');
  }

  function applyToRichMultiRanges(singleRangeOp) {
    const valid = getMultiSelections();
    if (!valid.length) return false;
    // Snapshot stable text-offset pairs BEFORE mutating DOM so execCommand node splits never detach earlier ranges!
    const offsetPairs = valid
      .map((r) => ({
        start: getPointTextOffset(rt, r.startContainer, r.startOffset),
        end: getPointTextOffset(rt, r.endContainer, r.endOffset)
      }))
      .filter((p) => p.end > p.start)
      .sort((a, b) => a.start - b.start);
    if (!offsetPairs.length) return false;

    isApplyingRichMulti = true;
    const prevBatch = isBatchingHistory;
    isBatchingHistory = true;
    const sel = global.getSelection();
    const updated = [];
    try {
      // Iterate in reverse document order so earlier text offsets remain 100% invariant!
      for (let i = offsetPairs.length - 1; i >= 0; i--) {
        const pair = offsetPairs[i];
        restoreSelectionOffsets(pair.start, pair.end);
        if (!sel || !sel.rangeCount || sel.isCollapsed) continue;
        const r = sel.getRangeAt(0);
        singleRangeOp(r);
        if (sel.rangeCount && !sel.isCollapsed && rt.contains(sel.anchorNode)) {
          updated.unshift(sel.getRangeAt(0).cloneRange());
        }
      }
      richMultiRanges = updated;
      paintRichMultiHighlights();
    } finally {
      isBatchingHistory = prevBatch;
      isApplyingRichMulti = false;
    }
    normalizeDefaultColors(rt);
    if (onEditCb) onEditCb();
    notifyFormatState();
    return true;
  }

  /* ---------- Init & Event Listeners ---------- */
  function init(el, callbacks) {
    rt = el;
    onEditCb = callbacks && callbacks.onEdit;
    onStateChangeCb = callbacks && callbacks.onStateChange;
    getMultiWordSelectCb = callbacks && callbacks.getMultiWordSelect;
    onMultiSelectionChangeCb = callbacks && callbacks.onMultiSelectionChange;
    onReadOnlyBlockedCb = callbacks && callbacks.onReadOnlyBlocked;
    onOpenPathInGlyphCb = callbacks && callbacks.onOpenPathInGlyph;
    onToastCb = callbacks && callbacks.onToast;

    // Resizable inline image drag handler
    let resizingImg = null;
    let resizeStartX = 0;
    let resizeStartW = 0;
    rt.addEventListener('mousedown', (e) => {
      const handle = e.target.closest('.rt-img-resize');
      if (!handle || !rt.contains(handle)) return;
      if (!guardWritable()) return;
      e.preventDefault();
      e.stopPropagation();
      const fig = handle.closest('.rt-img-wrap');
      const img = fig && fig.querySelector('img.rt-img');
      if (!img) return;
      resizingImg = img;
      resizeStartX = e.clientX;
      resizeStartW = img.getBoundingClientRect().width || 320;
      fig.classList.add('resizing');
    });
    global.addEventListener('mousemove', (e) => {
      if (!resizingImg) return;
      const dx = e.clientX - resizeStartX;
      const maxW = Math.max(240, (rt.clientWidth || 720) - 48);
      const nextW = Math.max(80, Math.min(maxW, Math.round(resizeStartW + dx)));
      resizingImg.style.width = nextW + 'px';
      resizingImg.style.height = 'auto';
    });
    global.addEventListener('mouseup', () => {
      if (!resizingImg) return;
      const fig = resizingImg.closest('.rt-img-wrap');
      if (fig) fig.classList.remove('resizing');
      resizingImg = null;
      if (onEditCb) onEditCb();
    });

    try {
      document.execCommand('styleWithCSS', false, true);
    } catch {}

    document.addEventListener('selectionchange', () => {
      if (isRestoringSelection || isRestoringHistory) return;
      const sel = global.getSelection();
      if (sel && sel.rangeCount && rt && rt.contains(sel.anchorNode) && rt.contains(sel.focusNode)) {
        const liveRange = sel.getRangeAt(0);
        // Never overwrite a saved selection with an accidental collapsed caret when #rt doesn't hold focus
        if (!liveRange.collapsed || document.activeElement === rt || rt.contains(document.activeElement)) {
          lastRange = liveRange.cloneRange();
          const cell = (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest('.rt-table th, .rt-table td');
          if (cell) {
            const wrap = cell.closest('.rt-table-wrap');
            if (wrap) activeTableCells.set(wrap, cell);
          }
          notifyFormatState();
        }
      }
    });

    rt.addEventListener('focusin', (e) => {
      const cell = e.target && e.target.closest && e.target.closest('.rt-table th, .rt-table td');
      if (cell) {
        const wrap = cell.closest('.rt-table-wrap');
        if (wrap) activeTableCells.set(wrap, cell);
      }
    });

    rt.addEventListener('keydown', onKeyDown);
    rt.addEventListener('paste', onPaste);
    rt.addEventListener('copy', onCopy);
    rt.addEventListener('cut', onCut);

    // Issue 10: Triple-click in Rich Text selects only that block's text (no trailing newline / next block bleed)
    rt.addEventListener('mousedown', (e) => {
      rtMouseDownX = e.clientX;
      rtMouseDownY = e.clientY;
      isRtPointerDragging = e.button === 0;
      pendingCustomTypingColor = '';
      // Keep focused table cell intact when clicking table toolbar buttons (- Row / - Col / + Row / + Col)
      if (e.target.closest('[data-tbl-act]')) {
        e.preventDefault();
        return;
      }
      const cell = e.target.closest('.rt-table th, .rt-table td');
      if (cell) {
        const wrap = cell.closest('.rt-table-wrap');
        if (wrap) activeTableCells.set(wrap, cell);
      }
      rtLineSelAnchorIdx = -1;
      rtLineSelFocusIdx = -1;
      const multiEnabled = typeof getMultiWordSelectCb === 'function' && getMultiWordSelectCb();
      if (multiEnabled && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const sel = global.getSelection();
        if (sel && sel.rangeCount && !sel.isCollapsed && rt.contains(sel.anchorNode)) {
          addOrToggleRichMultiRange(sel.getRangeAt(0), false);
        }
        pendingRtMultiAdd = true;
        isTripleClickRt = false;
        return;
      }
      pendingRtMultiAdd = false;
      if (richMultiRanges.length) clearMultiSelections();
      isTripleClickRt = e.detail === 3 && e.button === 0;
      // Enable option drag ONLY when grabbing the drag handle (so inline text selection inside options never conflicts!)
      const grip = e.target.closest('.rt-poll-drag');
      if (grip) {
        const opt = grip.closest('.rt-poll-option');
        if (opt) opt.setAttribute('draggable', 'true');
      }
    });

    const finalizeRtPointerUp = (e) => {
      // Remove any leftover draggable="true" on poll options when pointer is released without dragging
      if (rt && !draggingPollOpt) {
        rt.querySelectorAll('.rt-poll-option[draggable="true"]').forEach((opt) => {
          opt.removeAttribute('draggable');
        });
      }
      if (!isRtPointerDragging && !pendingRtMultiAdd && !isTripleClickRt) return;
      isRtPointerDragging = false;
      const moved = e ? Math.hypot((e.clientX || 0) - rtMouseDownX, (e.clientY || 0) - rtMouseDownY) : 999;

      if (pendingRtMultiAdd) {
        pendingRtMultiAdd = false;
        const sel = global.getSelection();
        if (sel && sel.rangeCount && rt && rt.contains(sel.anchorNode)) {
          const r = sel.getRangeAt(0);
          if (!r.collapsed) {
            addOrToggleRichMultiRange(r, true);
          } else {
            const wr = expandTextNodePointToWord(r.startContainer, r.startOffset);
            if (wr) {
              addOrToggleRichMultiRange(wr, true);
              sel.removeAllRanges();
              sel.addRange(wr);
              lastRange = wr.cloneRange();
            }
          }
        }
        return;
      }
      if ((e && e.detail === 3 && moved < 5) || (isTripleClickRt && moved < 5)) {
        isTripleClickRt = false;
        const sel = global.getSelection();
        if (sel && sel.rangeCount && !sel.isCollapsed && rt && rt.contains(sel.anchorNode)) {
          const range = sel.getRangeAt(0);
          // If Chromium extended range to offset 0 of the NEXT block, pull end back to the start block!
          const startBlock = findDirectBlockInRt(range.startContainer);
          const endBlock = findDirectBlockInRt(range.endContainer);
          if (startBlock && endBlock && startBlock !== endBlock && range.endOffset === 0) {
            const targetEl = startBlock.classList.contains('rt-todo') ? getTodoSpan(startBlock) : startBlock;
            const r = document.createRange();
            r.selectNodeContents(targetEl);
            // Exclude trailing <br> if present
            if (targetEl.lastChild && targetEl.lastChild.nodeName === 'BR') {
              r.setEndBefore(targetEl.lastChild);
            }
            sel.removeAllRanges();
            sel.addRange(r);
            lastRange = r.cloneRange();
          }
        }
      } else {
        isTripleClickRt = false;
      }
    };

    // Always clean up Rich Text drag / triple-click / poll-draggable flags even if mouse releases outside #rt!
    global.addEventListener('mouseup', finalizeRtPointerUp);
    global.addEventListener('blur', () => {
      isRtPointerDragging = false;
      isTripleClickRt = false;
      pendingRtMultiAdd = false;
      if (rt && !draggingPollOpt) {
        rt.querySelectorAll('.rt-poll-option[draggable="true"]').forEach((opt) => opt.removeAttribute('draggable'));
      }
    });

    // Click handling: Image Delete, Poll & Table buttons, Ctrl+Click links, and .rt-todo caret redirect
    rt.addEventListener('click', (e) => {
      const imgDel = e.target.closest('.rt-img-del');
      if (imgDel && rt.contains(imgDel)) {
        e.preventDefault();
        e.stopPropagation();
        if (!guardWritable()) return;
        const fig = imgDel.closest('.rt-img-wrap');
        if (fig) {
          const next = fig.nextElementSibling || fig.previousElementSibling;
          fig.remove();
          if (next && rt.contains(next)) placeCaretInElement(next, false);
          if (onEditCb) onEditCb();
        }
        return;
      }
      if (handlePollClick(e)) return;
      if (handleTableClick(e)) return;

      // Alignment toggle on embedded Draw figure
      const drawAlign = e.target.closest('.rt-draw-align');
      if (drawAlign && rt.contains(drawAlign)) {
        e.preventDefault();
        e.stopPropagation();
        if (!guardWritable()) return;
        const wrap = drawAlign.closest('.rt-draw-wrap');
        if (wrap) {
          snapshotBeforeMutation();
          const cur = wrap.dataset.align || 'left';
          const next = cur === 'left' ? 'center' : cur === 'center' ? 'right' : 'left';
          wrap.dataset.align = next;
          wrap.style.display = 'block';
          wrap.style.marginLeft = next === 'center' || next === 'right' ? 'auto' : '0';
          wrap.style.marginRight = next === 'center' || next === 'left' ? 'auto' : '0';
          if (onEditCb) onEditCb();
        }
        return;
      }

      // Click Edit or Delete on an embedded Draw Studio vector figure inside Rich Text
      const drawDel = e.target.closest('.rt-draw-del');
      if (drawDel && rt.contains(drawDel)) {
        e.preventDefault();
        e.stopPropagation();
        if (!guardWritable()) return;
        snapshotBeforeMutation();
        drawDel.closest('.rt-draw-wrap')?.remove();
        if (onEditCb) onEditCb();
        return;
      }
      const drawEdit = e.target.closest('.rt-draw-edit');
      if (drawEdit && rt.contains(drawEdit)) {
        e.preventDefault();
        e.stopPropagation();
        if (!guardWritable()) return;
        const wrap = drawEdit.closest('.rt-draw-wrap');
        if (wrap && Glyph.DrawStudio && typeof Glyph.DrawStudio.openRichModal === 'function') {
          let existingJson = '';
          try {
            existingJson = decodeURIComponent(escape(atob(wrap.dataset.gdraw || '')));
          } catch {}
          Glyph.DrawStudio.openRichModal(existingJson, ({ svgHtml, sceneJson }) => {
            snapshotBeforeMutation();
            const svgHost = wrap.querySelector('.rt-draw-svg-host');
            if (svgHost) svgHost.innerHTML = svgHtml;
            try {
              wrap.dataset.gdraw = btoa(unescape(encodeURIComponent(sceneJson)));
            } catch {}
            if (onEditCb) onEditCb();
          });
        }
        return;
      }

      // Single-click Winmail.dat document attachment link -> open in Glyph (text/code) or default OS document viewer (PDF/DOCX/etc.)
      const tnefLink = e.target.closest('[data-tnef-open]');
      if (tnefLink && rt.contains(tnefLink)) {
        e.preventDefault();
        e.stopPropagation();
        const fp = tnefLink.dataset.tnefOpen || '';
        const textLike = tnefLink.dataset.tnefTextlike === '1';
        if (textLike && !e.shiftKey && typeof onOpenPathInGlyphCb === 'function') {
          onOpenPathInGlyphCb(fp);
        } else if (global.api && typeof global.api.openPath === 'function') {
          global.api.openPath(fp).then((res) => {
            if (res && !res.ok && onToastCb) {
              onToastCb(res.error || 'Could not open attachment', 'error');
            }
          });
        }
        return;
      }

      // Single-click Winmail.dat Save attachment button
      const tnefSave = e.target.closest('[data-tnef-save]');
      if (tnefSave && rt.contains(tnefSave)) {
        e.preventDefault();
        e.stopPropagation();
        const fp = tnefSave.dataset.tnefSave || '';
        const fname = tnefSave.dataset.tnefName || 'attachment';
        if (global.api && typeof global.api.saveTnefAttachment === 'function') {
          global.api.saveTnefAttachment(fp, fname).then((res) => {
            if (res && res.ok && onToastCb) onToastCb(`Saved "${res.name}"`, 'success');
            else if (res && !res.canceled && res.error && onToastCb) onToastCb(res.error, 'error');
          });
        }
        return;
      }

      // Ctrl+Click opens links in Rich Text externally
      const link = e.target.closest('a[href]');
      if (link && (e.ctrlKey || e.metaKey)) {
        const href = link.getAttribute('href') || '';
        if (/^(https?|mailto):/i.test(href)) {
          e.preventDefault();
          if (global.api && global.api.openExternal) global.api.openExternal(href);
          else global.open(href, '_blank', 'noopener');
          return;
        }
      }

      // Clicking empty area on a .rt-todo row (not the checkbox) places caret cleanly inside .rt-todo-text
      const todo = e.target.closest('.rt-todo');
      if (todo && rt.contains(todo) && !e.target.closest('.rt-todo-cb') && !e.target.closest('.rt-todo-text')) {
        const span = getTodoSpan(todo);
        placeCaretInElement(span, true);
      }
    });

    // Drag-to-resize embedded Draw Studio figure in Rich Text
    rt.addEventListener('mousedown', (e) => {
      const rz = e.target.closest('.rt-draw-resize');
      if (!rz || !rt.contains(rz)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!guardWritable()) return;
      const fig = rz.closest('.rt-draw-wrap');
      if (!fig) return;
      const startX = e.clientX;
      const startW = fig.getBoundingClientRect().width;
      const maxW = Math.max(260, rt.clientWidth - 48);
      snapshotBeforeMutation();
      const onMove = (mv) => {
        const nextW = Math.max(160, Math.min(maxW, Math.round(startW + (mv.clientX - startX))));
        fig.style.width = `${nextW}px`;
        const svg = fig.querySelector('svg');
        if (svg) {
          svg.style.width = '100%';
          svg.style.height = 'auto';
        }
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        if (onEditCb) onEditCb();
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    // Drag-and-drop repositioning for embedded Draw Studio figures inside Rich Text (#rt)
    let draggingDrawFig = null;
    const clearDrawDropMarks = () => {
      rt.querySelectorAll('.rt-draw-drop-before, .rt-draw-drop-after').forEach((el) => {
        el.classList.remove('rt-draw-drop-before', 'rt-draw-drop-after');
      });
    };
    const findDropTargetBlock = (clientY) => {
      const blocks = [...rt.children].filter((el) => el !== draggingDrawFig && el.nodeType === 1);
      if (!blocks.length) return null;
      let best = null;
      let bestDist = Infinity;
      let after = false;
      for (const el of blocks) {
        const r = el.getBoundingClientRect();
        const mid = r.top + r.height / 2;
        const dist = Math.abs(clientY - mid);
        if (dist < bestDist) {
          bestDist = dist;
          best = el;
          after = clientY >= mid;
        }
      }
      return best ? { el: best, after } : null;
    };

    // Poll & Draw figure drag-and-drop
    rt.addEventListener('dragstart', (e) => {
      const drawFig = e.target.closest('.rt-draw-wrap');
      if (drawFig && rt.contains(drawFig)) {
        if (!guardWritable()) { e.preventDefault(); return; }
        draggingDrawFig = drawFig;
        drawFig.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/glyph-draw-el', '1');
        return;
      }
      const opt = e.target.closest('.rt-poll-option');
      if (!opt || !rt.contains(opt)) return;
      draggingPollOpt = opt;
      opt.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/glyph-poll-opt', '1');
    });

    rt.addEventListener('dragover', (e) => {
      if (draggingDrawFig) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        clearDrawDropMarks();
        const target = findDropTargetBlock(e.clientY);
        if (target && target.el) {
          target.el.classList.add(target.after ? 'rt-draw-drop-after' : 'rt-draw-drop-before');
        }
        return;
      }
      if (!draggingPollOpt) return;
      const targetOpt = e.target.closest('.rt-poll-option');
      const targetList = e.target.closest('.rt-poll-options');
      if (!targetOpt && !targetList) return;
      e.preventDefault();
      e.stopPropagation();
      rt.querySelectorAll('.rt-poll-option.drag-over-top, .rt-poll-option.drag-over-bottom').forEach((el) => {
        el.classList.remove('drag-over-top', 'drag-over-bottom');
      });
      if (targetOpt && targetOpt !== draggingPollOpt) {
        const r = targetOpt.getBoundingClientRect();
        targetOpt.classList.add(e.clientY < r.top + r.height / 2 ? 'drag-over-top' : 'drag-over-bottom');
      }
    });

    rt.addEventListener('drop', (e) => {
      if (draggingDrawFig) {
        e.preventDefault();
        e.stopPropagation();
        const target = findDropTargetBlock(e.clientY);
        clearDrawDropMarks();
        const moved = draggingDrawFig;
        moved.classList.remove('dragging');
        draggingDrawFig = null;
        if (target && target.el && target.el !== moved && rt.contains(target.el)) {
          snapshotBeforeMutation();
          if (target.after) target.el.after(moved);
          else target.el.before(moved);
          if (onEditCb) onEditCb();
        }
        return;
      }
      if (!draggingPollOpt) return;
      const targetOpt = e.target.closest('.rt-poll-option');
      const targetList = e.target.closest('.rt-poll-options');
      if (!targetOpt && !targetList) return;
      e.preventDefault();
      e.stopPropagation();

      const srcPoll = draggingPollOpt.closest('.rt-poll');
      const dstPoll = (targetOpt || targetList).closest('.rt-poll');
      const dstList = dstPoll && dstPoll.querySelector('.rt-poll-options');
      if (!dstList) return;

      if (targetOpt && targetOpt !== draggingPollOpt) {
        const r = targetOpt.getBoundingClientRect();
        const after = e.clientY >= r.top + r.height / 2;
        if (after) targetOpt.insertAdjacentElement('afterend', draggingPollOpt);
        else targetOpt.insertAdjacentElement('beforebegin', draggingPollOpt);
      } else if (targetList) {
        targetList.appendChild(draggingPollOpt);
      }

      // If source poll became empty after moving its last item to another poll, keep 1 empty option in it
      if (srcPoll && srcPoll !== dstPoll) {
        const srcList = srcPoll.querySelector('.rt-poll-options');
        if (srcList && srcList.querySelectorAll('.rt-poll-option').length === 0) {
          srcList.appendChild(createPollOptionEl('', false));
        }
        updatePollStats(srcPoll);
      }
      updatePollStats(dstPoll);
      if (onEditCb) onEditCb();
    });

    rt.addEventListener('dragend', () => {
      if (draggingDrawFig) {
        draggingDrawFig.classList.remove('dragging');
        draggingDrawFig = null;
        clearDrawDropMarks();
      }
      if (draggingPollOpt) {
        draggingPollOpt.classList.remove('dragging');
        draggingPollOpt.removeAttribute('draggable');
        draggingPollOpt = null;
      }
      rt.querySelectorAll('.rt-poll-option.drag-over-top, .rt-poll-option.drag-over-bottom').forEach((el) => {
        el.classList.remove('drag-over-top', 'drag-over-bottom');
      });
    });

    rt.addEventListener('input', () => {
      const sel = global.getSelection();
      if (pendingCustomTypingColor && sel && sel.anchorNode) {
        let el = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
        while (el && el !== rt) {
          if (el.style && el.style.color) {
            el.dataset.inkColor = 'custom';
            el.classList.remove('rt-default-color');
            break;
          }
          el = el.parentElement;
        }
      }

      // Keep <a href> synced when user edits a raw URL link inline
      if (sel && sel.anchorNode) {
        const anchorEl = (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest('a[href]');
        if (anchorEl && rt.contains(anchorEl)) {
          const txt = cleanZeroWidth(anchorEl.textContent || '').trim();
          if (isSingleUrl(txt)) {
            anchorEl.setAttribute('href', txt);
          }
        }
        // Clean stray \u200B inside .rt-todo-text once real text exists
        const todoSpan = (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest('.rt-todo-text');
        if (todoSpan && sel.anchorNode.nodeType === Node.TEXT_NODE && sel.anchorNode.nodeValue.includes('\u200B')) {
          const oldVal = sel.anchorNode.nodeValue;
          const oldOff = sel.anchorOffset;
          const before = cleanZeroWidth(oldVal.slice(0, oldOff));
          const cleaned = cleanZeroWidth(oldVal);
          if (cleaned !== oldVal) {
            sel.anchorNode.nodeValue = cleaned;
            const r = document.createRange();
            r.setStart(sel.anchorNode, Math.min(before.length, cleaned.length));
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
          }
        }
      }

      normalizeDefaultColors(rt);
      if (!isRestoringHistory) {
        recordTypingHistory();
      }
    });

    rt.addEventListener('change', (e) => {
      const pollCb = e.target.closest('.rt-poll .rt-poll-cb');
      if (pollCb) {
        const poll = pollCb.closest('.rt-poll');
        updatePollStats(poll);
        if (onEditCb) onEditCb();
        return;
      }
      const cb = e.target.closest('.rt-todo input[type="checkbox"]');
      if (cb) {
        const todo = cb.closest('.rt-todo');
        if (todo) todo.classList.toggle('checked', cb.checked);
        if (cb.checked) cb.setAttribute('checked', 'checked');
        else cb.removeAttribute('checked');
        if (onEditCb) onEditCb();
      }
    });
  }

  /* ---------- Per-Tab Rich Text Undo / Redo History & Selection Offsets ---------- */
  function getPointTextOffset(root, container, offset) {
    if (!root || !container || !root.contains(container)) return 0;
    let total = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      if (node === container) {
        return total + Math.min(offset, node.nodeValue ? node.nodeValue.length : 0);
      }
      if (container.nodeType === Node.ELEMENT_NODE && container.contains(node)) {
        let child = node;
        while (child && child.parentNode !== container) child = child.parentNode;
        const idx = child ? Array.prototype.indexOf.call(container.childNodes, child) : -1;
        if (idx >= 0 && idx < offset) {
          total += node.nodeValue ? node.nodeValue.length : 0;
        } else {
          break;
        }
      } else {
        const pos = container.compareDocumentPosition(node);
        if (pos & Node.DOCUMENT_POSITION_PRECEDING) {
          total += node.nodeValue ? node.nodeValue.length : 0;
        } else {
          break;
        }
      }
    }
    return total;
  }

  function captureSelectionOffsets() {
    if (!rt) return { start: 0, end: 0 };
    const sel = global.getSelection();
    if (sel && sel.rangeCount && rt.contains(sel.anchorNode) && rt.contains(sel.focusNode)) {
      const r = sel.getRangeAt(0);
      return {
        start: getPointTextOffset(rt, r.startContainer, r.startOffset),
        end: getPointTextOffset(rt, r.endContainer, r.endOffset)
      };
    }
    if (lastRange && rt.contains(lastRange.commonAncestorContainer)) {
      return {
        start: getPointTextOffset(rt, lastRange.startContainer, lastRange.startOffset),
        end: getPointTextOffset(rt, lastRange.endContainer, lastRange.endOffset)
      };
    }
    return { start: 0, end: 0 };
  }

  function resolveTextOffset(root, targetOffset, preferNextOnBoundary = false) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let remaining = Math.max(0, Number(targetOffset) || 0);
    let lastText = null;
    let node;
    while ((node = walker.nextNode())) {
      lastText = node;
      const len = node.nodeValue ? node.nodeValue.length : 0;
      if (preferNextOnBoundary ? remaining < len : remaining <= len) {
        return { node, offset: remaining };
      }
      remaining -= len;
    }
    if (lastText) {
      return { node: lastText, offset: lastText.nodeValue ? lastText.nodeValue.length : 0 };
    }
    return { node: root, offset: 0 };
  }

  function restoreSelectionOffsets(startOff, endOff) {
    if (!rt) return;
    const sel = global.getSelection();
    if (!sel) return;
    const endClamped = Math.max(startOff, endOff);
    const isRange = endClamped > startOff;
    const sPt = resolveTextOffset(rt, startOff, isRange);
    const ePt = resolveTextOffset(rt, endClamped, false);
    isRestoringSelection = true;
    try {
      if (document.activeElement !== rt && !rt.contains(document.activeElement)) {
        rt.focus({ preventScroll: true });
      }
      const r = document.createRange();
      r.setStart(sPt.node, sPt.offset);
      r.setEnd(ePt.node, ePt.offset);
      sel.removeAllRanges();
      sel.addRange(r);
      lastRange = r.cloneRange();
    } catch {} finally {
      isRestoringSelection = false;
    }
  }

  function getOrCreateHistory(tabId = activeTabId) {
    const key = tabId || '__default__';
    let h = richHistories.get(key);
    if (!h) {
      const offs = captureSelectionOffsets();
      h = {
        stack: [{ html: rt ? rt.innerHTML : '', start: offs.start, end: offs.end }],
        idx: 0,
        lastPushAt: 0,
        lastKind: 'init'
      };
      richHistories.set(key, h);
    }
    return h;
  }

  function setActiveTab(tabId) {
    activeTabId = tabId || '__default__';
    if (!rt) return;
    const html = rt.innerHTML;
    const existing = richHistories.get(activeTabId);
    if (!existing) {
      richHistories.set(activeTabId, {
        stack: [{ html, start: 0, end: 0 }],
        idx: 0,
        lastPushAt: 0,
        lastKind: 'init'
      });
    } else {
      const cur = existing.stack[existing.idx];
      if (!cur || cur.html !== html) {
        existing.stack = existing.stack.slice(0, existing.idx + 1);
        existing.stack.push({ html, start: 0, end: 0 });
        if (existing.stack.length > MAX_RICH_HISTORY) {
          existing.stack.shift();
        }
        existing.idx = existing.stack.length - 1;
        existing.lastPushAt = 0;
        existing.lastKind = 'sync';
      }
    }
  }

  function clearHistoryForTab(tabId) {
    if (tabId) richHistories.delete(tabId);
  }

  function snapshotBeforeMutation() {
    if (!rt || isRestoringHistory || isBatchingHistory) return;
    const h = getOrCreateHistory();
    const html = rt.innerHTML;
    const offs = captureSelectionOffsets();
    const cur = h.stack[h.idx];
    if (!cur || cur.html !== html) {
      h.stack = h.stack.slice(0, h.idx + 1);
      h.stack.push({ html, start: offs.start, end: offs.end });
      if (h.stack.length > MAX_RICH_HISTORY) h.stack.shift();
      h.idx = h.stack.length - 1;
    } else {
      cur.start = offs.start;
      cur.end = offs.end;
    }
  }

  function commitHistorySnapshot(force = true, kind = 'cmd') {
    if (!rt || isRestoringHistory || isBatchingHistory) return;
    const h = getOrCreateHistory();
    const html = rt.innerHTML;
    const offs = captureSelectionOffsets();
    const now = Date.now();
    const cur = h.stack[h.idx];
    if (cur && cur.html === html) {
      cur.start = offs.start;
      cur.end = offs.end;
      return;
    }
    if (!force && h.idx === h.stack.length - 1 && h.lastKind === 'typing' && kind === 'typing' && now - h.lastPushAt < 380 && h.idx > 0) {
      h.stack[h.idx] = { html, start: offs.start, end: offs.end };
      h.lastPushAt = now;
      return;
    }
    h.stack = h.stack.slice(0, h.idx + 1);
    h.stack.push({ html, start: offs.start, end: offs.end });
    if (h.stack.length > MAX_RICH_HISTORY) h.stack.shift();
    h.idx = h.stack.length - 1;
    h.lastPushAt = now;
    h.lastKind = kind;
  }

  function recordTypingHistory() {
    commitHistorySnapshot(false, 'typing');
  }

  /**
   * Run a programmatic Rich Text command as ONE atomic Undo/Redo entry,
   * suppressing intermediate synchronous `input` events fired by execCommand / sentinel swaps.
   */
  function runAtomicHistoryOp(fn) {
    if (isBatchingHistory) return fn();
    snapshotBeforeMutation();
    isBatchingHistory = true;
    try {
      return fn();
    } finally {
      isBatchingHistory = false;
      commitHistorySnapshot(true, 'cmd');
    }
  }

  function undo() {
    if (!rt || !guardWritable()) return false;
    const h = getOrCreateHistory();
    // Flush any live uncommitted DOM change before stepping back so Redo can restore it!
    const liveHtml = rt.innerHTML;
    const cur = h.stack[h.idx];
    if (!cur || cur.html !== liveHtml) {
      const offs = captureSelectionOffsets();
      h.stack = h.stack.slice(0, h.idx + 1);
      h.stack.push({ html: liveHtml, start: offs.start, end: offs.end });
      if (h.stack.length > MAX_RICH_HISTORY) h.stack.shift();
      h.idx = h.stack.length - 1;
    }
    if (h.idx <= 0) return false;
    h.idx--;
    const target = h.stack[h.idx];
    isRestoringHistory = true;
    try {
      clearMultiSelections();
      rt.innerHTML = target.html;
      upgradeDom(rt);
      normalizeDefaultColors(rt);
      restoreSelectionOffsets(target.start, target.end);
      h.lastKind = 'undo';
    } finally {
      isRestoringHistory = false;
    }
    if (onEditCb) onEditCb();
    notifyFormatState();
    requestAnimationFrame(scrollCaretIntoView);
    return true;
  }

  function redo() {
    if (!rt || !guardWritable()) return false;
    const h = getOrCreateHistory();
    if (h.idx >= h.stack.length - 1) return false;
    h.idx++;
    const target = h.stack[h.idx];
    isRestoringHistory = true;
    try {
      clearMultiSelections();
      rt.innerHTML = target.html;
      upgradeDom(rt);
      normalizeDefaultColors(rt);
      restoreSelectionOffsets(target.start, target.end);
      h.lastKind = 'redo';
    } finally {
      isRestoringHistory = false;
    }
    if (onEditCb) onEditCb();
    notifyFormatState();
    requestAnimationFrame(scrollCaretIntoView);
    return true;
  }

  function clearSavedSelection() {
    lastRange = null;
    pendingCustomTypingColor = '';
    clearMultiSelections();
  }

  function syncLastRangeFromLive() {
    const sel = global.getSelection();
    if (sel && sel.rangeCount && rt && rt.contains(sel.anchorNode) && rt.contains(sel.focusNode)) {
      lastRange = sel.getRangeAt(0).cloneRange();
    }
  }

  function restoreSelection() {
    if (!rt) return;
    const sel = global.getSelection();
    const hasLiveInRt = Boolean(
      sel && sel.rangeCount && rt.contains(sel.anchorNode) && rt.contains(sel.focusNode)
    );
    // Capture best range BEFORE rt.focus() so focus() cannot collapse/overwrite lastRange!
    let targetRange = null;
    if (hasLiveInRt && (!sel.isCollapsed || !lastRange || lastRange.collapsed)) {
      targetRange = sel.getRangeAt(0).cloneRange();
    } else if (lastRange && rt.contains(lastRange.commonAncestorContainer)) {
      targetRange = lastRange.cloneRange();
    } else if (hasLiveInRt) {
      targetRange = sel.getRangeAt(0).cloneRange();
    }

    isRestoringSelection = true;
    try {
      if (document.activeElement !== rt && !rt.contains(document.activeElement)) {
        rt.focus({ preventScroll: true });
      }
      if (targetRange && rt.contains(targetRange.commonAncestorContainer)) {
        sel.removeAllRanges();
        sel.addRange(targetRange);
        lastRange = targetRange.cloneRange();
      }
    } catch {} finally {
      isRestoringSelection = false;
    }
  }

  function hasNonEmptySelection() {
    if (getMultiSelections().length > 0) return true;
    const sel = global.getSelection();
    if (sel && sel.rangeCount && rt && rt.contains(sel.anchorNode) && rt.contains(sel.focusNode) && !sel.isCollapsed) {
      return true;
    }
    return Boolean(lastRange && !lastRange.collapsed && rt && rt.contains(lastRange.commonAncestorContainer));
  }

  function exec(cmd, value = null) {
    if (!guardWritable()) return;
    if (/^undo$/i.test(cmd)) { undo(); return; }
    if (/^redo$/i.test(cmd)) { redo(); return; }
    const multiEligible = !isApplyingRichMulti && getMultiSelections().length > 0 && /^(bold|italic|underline|strikeThrough|hiliteColor|foreColor|fontName|removeFormat)$/i.test(cmd);
    if (multiEligible) {
      runAtomicHistoryOp(() => {
        applyToRichMultiRanges(() => {
          try {
            document.execCommand('styleWithCSS', false, true);
            document.execCommand(cmd, false, value);
          } catch {}
        });
      });
      return;
    }
    restoreSelection();
    runAtomicHistoryOp(() => {
      try {
        document.execCommand('styleWithCSS', false, true);
        document.execCommand(cmd, false, value);
      } catch {}
      normalizeDefaultColors(rt);
      syncLastRangeFromLive();
    });
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function formatBlock(tag) {
    if (!guardWritable()) return;
    restoreSelection();
    runAtomicHistoryOp(() => {
      try {
        document.execCommand('formatBlock', false, tag === 'p' ? 'DIV' : tag.toUpperCase());
      } catch {}
      syncLastRangeFromLive();
    });
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function hasColoredAncestor(node) {
    let cur = node && (node.nodeType === 1 ? node : node.parentElement);
    while (cur && cur !== rt) {
      if (cur.classList && cur.classList.contains('rt-default-color')) return false;
      if ((cur.style && cur.style.color) || (cur.tagName === 'FONT' && cur.hasAttribute('color'))) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function getSelectedListItems() {
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !rt) return [];
    const range = sel.getRangeAt(0);
    if (!rt.contains(range.commonAncestorContainer)) return [];
    const result = [];
    const seen = new Set();
    const addLi = (li) => {
      if (li && rt.contains(li) && !seen.has(li)) {
        seen.add(li);
        result.push(li);
      }
    };
    const startLi = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest('li');
    const endLi = (range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement)?.closest('li');
    if (startLi) addLi(startLi);
    if (endLi) addLi(endLi);
    if (!range.collapsed) {
      rt.querySelectorAll('li').forEach((li) => {
        try {
          if (range.intersectsNode(li)) addLi(li);
        } catch {}
      });
    }
    return result;
  }

  function syncSelectedListItemsStyle(prop, value) {
    const items = getSelectedListItems();
    for (const li of items) {
      if (value) {
        li.style[prop] = value;
        if (prop === 'color') {
          li.dataset.inkColor = 'custom';
          li.classList.remove('rt-default-color');
        }
      } else {
        li.style[prop] = '';
        if (prop === 'color' && li.dataset && li.dataset.inkColor) {
          delete li.dataset.inkColor;
        }
        if (li.getAttribute('style') !== null && !li.getAttribute('style').trim()) {
          li.removeAttribute('style');
        }
      }
    }
  }

  function applySentinelForeColor(sentinelHex, sentinelRgb, onMatchEl) {
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('foreColor', false, sentinelHex);
    const matched = [];
    rt.querySelectorAll('[style*="color"], font[color]').forEach((el) => {
      const inlineCol = el.style ? normalizeColorStr(el.style.color) : '';
      const fontCol = el.tagName === 'FONT' ? normalizeColorStr(el.getAttribute('color')) : '';
      if (inlineCol === sentinelRgb || inlineCol === sentinelHex || fontCol === sentinelHex || fontCol === sentinelRgb) {
        matched.push(el);
      }
    });
    for (const el of matched) {
      if (!rt.contains(el)) continue;
      let target = el;
      if (el.tagName === 'FONT') {
        const sp = document.createElement('span');
        while (el.firstChild) sp.appendChild(el.firstChild);
        el.replaceWith(sp);
        target = sp;
      }
      onMatchEl(target);
    }
  }

  function setTextColor(color) {
    if (!guardWritable()) return;
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      runAtomicHistoryOp(() => applyToRichMultiRanges(() => setTextColor(color)));
      return;
    }
    restoreSelection();
    if (!color) {
      pendingCustomTypingColor = '';
      resetTextColorToDefault();
      return;
    }
    runAtomicHistoryOp(() => {
      try {
        const sel = global.getSelection();
        if (sel && sel.rangeCount && !sel.isCollapsed && rt.contains(sel.anchorNode)) {
          pendingCustomTypingColor = '';
          const offs = captureSelectionOffsets();
          syncSelectedListItemsStyle('color', color);
          const normTarget = normalizeColorStr(color);
          const isSame = normTarget === '#fe01fe' || normTarget === 'rgb(254,1,254)';
          const sentinelHex = isSame ? '#fe02fe' : '#fe01fe';
          const sentinelRgb = isSame ? 'rgb(254,2,254)' : 'rgb(254,1,254)';
          // Uses Chromium's inline range splitter so block elements (<div>, <li>, <h1>) are NEVER wrapped inside a <span>!
          applySentinelForeColor(sentinelHex, sentinelRgb, (el) => {
            el.style.color = color;
            el.dataset.inkColor = 'custom';
            el.classList.remove('rt-default-color');
            el.querySelectorAll('[style*="color"], font[color], .rt-default-color').forEach((child) => {
              if (child.style) child.style.color = '';
              if (child.dataset && child.dataset.inkColor) delete child.dataset.inkColor;
              child.classList.remove('rt-default-color');
              if (child.tagName === 'FONT') child.removeAttribute('color');
              if (child.getAttribute('style') !== null && !child.getAttribute('style').trim()) {
                child.removeAttribute('style');
              }
            });
          });
          restoreSelectionOffsets(offs.start, offs.end);
        } else {
          pendingCustomTypingColor = color;
          syncSelectedListItemsStyle('color', color);
          document.execCommand('styleWithCSS', false, true);
          document.execCommand('foreColor', false, color);
          syncLastRangeFromLive();
        }
      } catch {}
    });
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function resetTextColorToDefault() {
    if (!guardWritable()) return;
    restoreSelection();
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount) return;
    runAtomicHistoryOp(() => {
      const range = sel.getRangeAt(0);
      if (range.collapsed) {
        syncSelectedListItemsStyle('color', '');
        let node = range.startContainer;
        while (node && node !== rt) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            if (node.style && node.style.color) node.style.color = '';
            if (node.dataset && node.dataset.inkColor) delete node.dataset.inkColor;
            if (node.tagName === 'FONT') node.removeAttribute('color');
            if (node.getAttribute('style') !== null && !node.getAttribute('style').trim()) {
              node.removeAttribute('style');
            }
          }
          node = node.parentNode;
        }
      } else {
        const offs = captureSelectionOffsets();
        syncSelectedListItemsStyle('color', '');
        // Block-safe inline reset using sentinel color (never wraps <div>/<li> inside <span>)
        applySentinelForeColor('#fe01fe', 'rgb(254,1,254)', (el) => {
          el.style.color = '';
          if (el.dataset && el.dataset.inkColor) delete el.dataset.inkColor;
          el.querySelectorAll('[style*="color"], font[color], .rt-default-color').forEach((child) => {
            if (child.style) child.style.color = '';
            if (child.dataset && child.dataset.inkColor) delete child.dataset.inkColor;
            child.classList.remove('rt-default-color');
            if (child.tagName === 'FONT') child.removeAttribute('color');
          });
          if (hasColoredAncestor(el.parentElement)) {
            el.classList.add('rt-default-color');
          } else {
            el.classList.remove('rt-default-color');
          }
          if (el.getAttribute('style') !== null && !el.getAttribute('style').trim()) {
            el.removeAttribute('style');
          }
          if (el.tagName === 'SPAN' && el.attributes.length === 0) {
            el.replaceWith(...el.childNodes);
          }
        });
        restoreSelectionOffsets(offs.start, offs.end);
      }
      normalizeDefaultColors(rt);
    });
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function setHighlightColor(color) {
    if (!guardWritable()) return;
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      runAtomicHistoryOp(() => applyToRichMultiRanges(() => setHighlightColor(color)));
      return;
    }
    restoreSelection();
    if (!color) {
      removeInlineStyle('backgroundColor');
      return;
    }
    exec('hiliteColor', color);
  }

  function removeInlineStyle(prop) {
    if (!guardWritable()) return;
    restoreSelection();
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount) return;
    runAtomicHistoryOp(() => {
      const range = sel.getRangeAt(0);
      if (range.collapsed) {
        let node = range.startContainer;
        while (node && node !== rt) {
          if (node.nodeType === Node.ELEMENT_NODE && node.style && node.style[prop]) {
            node.style[prop] = '';
            if (node.getAttribute('style') !== null && !node.getAttribute('style').trim()) {
              node.removeAttribute('style');
            }
          }
          node = node.parentNode;
        }
      } else if (prop === 'backgroundColor') {
        const offs = captureSelectionOffsets();
        try {
          document.execCommand('styleWithCSS', false, true);
          document.execCommand('hiliteColor', false, 'rgb(254, 1, 254)');
          rt.querySelectorAll('[style*="background"], mark').forEach((el) => {
            const bg = el.style ? normalizeColorStr(el.style.backgroundColor) : '';
            if (bg === 'rgb(254,1,254)' || bg === '#fe01fe' || (el.tagName === 'MARK' && range.intersectsNode(el))) {
              if (el.style) el.style.backgroundColor = '';
              if (el.getAttribute('style') !== null && !el.getAttribute('style').trim()) {
                el.removeAttribute('style');
              }
              if ((el.tagName === 'SPAN' || el.tagName === 'MARK') && el.attributes.length === 0) {
                el.replaceWith(...el.childNodes);
              }
            }
          });
        } catch {}
        restoreSelectionOffsets(offs.start, offs.end);
      } else {
        const offs = captureSelectionOffsets();
        const frag = range.extractContents();
        const wrap = document.createElement('span');
        wrap.appendChild(frag);
        wrap.querySelectorAll('*').forEach((el) => {
          if (el.style) el.style[prop] = '';
        });
        const frag2 = document.createDocumentFragment();
        while (wrap.firstChild) frag2.appendChild(wrap.firstChild);
        range.insertNode(frag2);
        restoreSelectionOffsets(offs.start, offs.end);
      }
    });
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function setFontFamily(font) {
    if (!guardWritable()) return;
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      runAtomicHistoryOp(() => applyToRichMultiRanges(() => setFontFamily(font)));
      return;
    }
    restoreSelection();
    runAtomicHistoryOp(() => {
      const affectedLis = getSelectedListItems();
      try {
        document.execCommand('styleWithCSS', false, true);
        document.execCommand('fontName', false, font);
      } catch {}
      for (const li of affectedLis) {
        if (rt.contains(li)) li.style.fontFamily = font;
      }
      syncLastRangeFromLive();
    });
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function setFontSize(px) {
    if (!guardWritable()) return false;
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      return runAtomicHistoryOp(() => applyToRichMultiRanges(() => setFontSize(px)));
    }
    restoreSelection();
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return false;
    runAtomicHistoryOp(() => {
      const offs = captureSelectionOffsets();
      const affectedLis = getSelectedListItems();
      try {
        document.execCommand('styleWithCSS', false, false);
        document.execCommand('fontSize', false, '7');
        document.execCommand('styleWithCSS', false, true);
        rt.querySelectorAll('font[size="7"]').forEach((f) => {
          const s = document.createElement('span');
          s.style.fontSize = px + 'px';
          s.append(...f.childNodes);
          f.replaceWith(s);
        });
        for (const li of affectedLis) {
          if (rt.contains(li)) li.style.fontSize = px + 'px';
        }
      } catch {}
      restoreSelectionOffsets(offs.start, offs.end);
    });
    if (onEditCb) onEditCb();
    notifyFormatState();
    return true;
  }

  function toggleInlineCode() {
    if (!guardWritable()) return;
    restoreSelection();
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount) return;
    runAtomicHistoryOp(() => {
      const range = sel.getRangeAt(0);
      const parentCode = (range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement
      )?.closest('code');

      if (parentCode && rt.contains(parentCode)) {
        const txt = document.createTextNode(parentCode.textContent);
        parentCode.replaceWith(txt);
        const r = document.createRange();
        r.setStartAfter(txt);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      } else {
        const txt = range.toString() || 'code';
        const codeEl = document.createElement('code');
        codeEl.textContent = txt;
        range.deleteContents();
        range.insertNode(codeEl);
        // Place a clean boundary space after <code> so typing doesn't get trapped inside <code>
        const spacer = document.createTextNode('\u00A0');
        codeEl.after(spacer);
        const r = document.createRange();
        r.setStartAfter(spacer);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      syncLastRangeFromLive();
    });
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function insertChecklistItem() {
    if (!rt || !guardWritable()) return;
    restoreSelection();
    snapshotBeforeMutation();
    const sel = global.getSelection();
    const anchor = sel && sel.anchorNode;

    // 1. If already inside a .rt-todo (collapsed), toggle it OFF back to a normal line!
    const existingTodo = anchor && (anchor.nodeType === 1 ? anchor : anchor.parentElement)?.closest('.rt-todo');
    if (existingTodo && rt.contains(existingTodo) && sel && sel.isCollapsed) {
      const span = getTodoSpan(existingTodo);
      const div = document.createElement('div');
      if (getTodoCleanText(existingTodo).trim()) {
        while (span.firstChild) div.appendChild(span.firstChild);
      } else {
        div.innerHTML = '<br>';
      }
      existingTodo.replaceWith(div);
      placeCaretInElement(div, true);
      if (onEditCb) onEditCb();
      notifyFormatState();
      return;
    }

    // 2. If non-empty selection, turn each selected line into a clean top-level .rt-todo
    if (sel && sel.rangeCount && !sel.isCollapsed && rt.contains(anchor)) {
      const selectedText = cleanZeroWidth(sel.toString());
      const lines = selectedText.split('\n').filter((l, i, arr) => l.length > 0 || arr.length === 1);
      const range = sel.getRangeAt(0);
      const curBlock = findDirectBlockInRt(range.startContainer);
      range.deleteContents();

      const todos = lines.map((line) => createTodoElement(Glyph.Syntax.escHtml(line), false));
      let insertAfter = curBlock && curBlock.parentElement === rt ? curBlock : null;
      if (insertAfter) {
        for (const td of todos) {
          insertAfter.insertAdjacentElement('afterend', td);
          insertAfter = td;
        }
        if (!cleanZeroWidth(curBlock.textContent || '').trim() && !curBlock.querySelector('input, img, hr, .rt-poll')) {
          curBlock.remove();
        }
      } else {
        for (const td of todos) rt.appendChild(td);
      }
      const lastTodo = todos[todos.length - 1];
      if (lastTodo) placeCaretInElement(getTodoSpan(lastTodo), true);
      if (onEditCb) onEditCb();
      notifyFormatState();
      return;
    }

    // 3. Collapsed cursor on a normal line: convert current line (or insert fresh empty todo cleanly)
    const curBlock = anchor ? findDirectBlockInRt(anchor) : null;
    if (curBlock && curBlock.parentElement === rt && !curBlock.classList.contains('rt-poll')) {
      const innerHtml = curBlock.innerHTML;
      const hasText = cleanZeroWidth(curBlock.textContent || '').trim().length > 0;
      const todo = createTodoElement(hasText ? innerHtml : '', false);
      curBlock.replaceWith(todo);
      placeCaretInElement(getTodoSpan(todo), hasText);
    } else if (anchor && anchor.nodeType === Node.TEXT_NODE && anchor.parentNode === rt) {
      const todo = createTodoElement(Glyph.Syntax.escHtml(cleanZeroWidth(anchor.nodeValue || '')), false);
      anchor.replaceWith(todo);
      placeCaretInElement(getTodoSpan(todo), true);
    } else {
      const todo = createTodoElement('', false);
      rt.appendChild(todo);
      placeCaretInElement(getTodoSpan(todo), false);
    }
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function insertHr() {
    exec('insertHorizontalRule');
  }

  function clearFormatting() {
    if (!guardWritable()) return;
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      runAtomicHistoryOp(() => applyToRichMultiRanges(() => clearFormatting()));
      return;
    }
    restoreSelection();
    runAtomicHistoryOp(() => {
      const affectedLis = getSelectedListItems();
      try {
        document.execCommand('removeFormat', false, null);
        document.execCommand('unlink', false, null);
        resetTextColorToDefault();
        removeInlineStyle('backgroundColor');
        for (const li of affectedLis) {
          if (rt.contains(li)) {
            li.style.fontFamily = '';
            li.style.fontSize = '';
            li.style.color = '';
            if (li.dataset && li.dataset.inkColor) delete li.dataset.inkColor;
            if (li.getAttribute('style') !== null && !li.getAttribute('style').trim()) {
              li.removeAttribute('style');
            }
          }
        }
      } catch {}
      normalizeDefaultColors(rt);
    });
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function insertDrawing({ svgHtml, sceneJson }) {
    if (!rt || !guardWritable() || !svgHtml) return;
    restoreSelection();
    snapshotBeforeMutation();
    const fig = document.createElement('figure');
    fig.className = 'rt-draw-wrap';
    fig.setAttribute('contenteditable', 'false');
    fig.setAttribute('draggable', 'true');
    try {
      fig.dataset.gdraw = btoa(unescape(encodeURIComponent(String(sceneJson || ''))));
    } catch {}
    fig.innerHTML =
      `<div class="rt-draw-svg-host">${svgHtml}</div>` +
      '<div class="rt-draw-actions">' +
      '<span class="rt-draw-drag-pill" title="Drag to reposition drawing in document">⋮⋮ Move</span>' +
      '<button type="button" class="rt-draw-align" title="Cycle Alignment (Left / Center / Right)">Align</button>' +
      '<button type="button" class="rt-draw-edit" title="Edit Drawing / Chart">Edit</button>' +
      '<button type="button" class="rt-draw-del" title="Remove Drawing">×</button>' +
      '</div>' +
      '<span class="rt-draw-resize" title="Drag corner to resize"></span>';

    const sel = global.getSelection();
    if (sel && sel.rangeCount && rt.contains(sel.anchorNode)) {
      const r = sel.getRangeAt(0);
      r.deleteContents();
      r.insertNode(fig);
      const after = document.createElement('div');
      after.innerHTML = '<br>';
      fig.after(after);
      placeCaretInElement(after, false);
    } else {
      rt.appendChild(fig);
      const after = document.createElement('div');
      after.innerHTML = '<br>';
      rt.appendChild(after);
      placeCaretInElement(after, false);
    }
    if (onEditCb) onEditCb();
  }

  /** Delete current line / block in Rich Text — Ctrl+D */
  function deleteLine() {
    if (!rt || !guardWritable()) return;
    let sel = global.getSelection();
    if (!sel || !sel.rangeCount || !rt.contains(sel.anchorNode)) {
      restoreSelection();
      sel = global.getSelection();
    }
    snapshotBeforeMutation();
    if (!sel || !sel.rangeCount || !rt.contains(sel.anchorNode)) return;
    const node = sel.anchorNode;

    // Inside a poll option -> remove that poll option cleanly
    const pollOpt = (node.nodeType === 1 ? node : node.parentElement)?.closest('.rt-poll-option');
    if (pollOpt && rt.contains(pollOpt)) {
      const poll = pollOpt.closest('.rt-poll');
      const list = poll && poll.querySelector('.rt-poll-options');
      if (list && list.querySelectorAll('.rt-poll-option').length > 1) {
        const next = pollOpt.nextElementSibling || pollOpt.previousElementSibling;
        pollOpt.remove();
        updatePollStats(poll);
        const txt = next && next.querySelector('.rt-poll-opt-text');
        if (txt) { txt.focus(); placeCaretInElement(txt, false); }
      } else {
        const txt = pollOpt.querySelector('.rt-poll-opt-text');
        if (txt) txt.textContent = '';
      }
      if (onEditCb) onEditCb();
      return;
    }

    // Inside a table body row -> delete that row cleanly (keep at least 1 body row)
    const tblCell = (node.nodeType === 1 ? node : node.parentElement)?.closest('.rt-table td');
    if (tblCell && rt.contains(tblCell)) {
      const tr = tblCell.closest('tr');
      const tbody = tr && tr.parentElement;
      const wrap = tblCell.closest('.rt-table-wrap');
      if (tbody && tbody.tagName === 'TBODY') {
        if (tbody.querySelectorAll('tr').length > 1) {
          const nextRow = tr.nextElementSibling || tr.previousElementSibling;
          tr.remove();
          updateTableMeta(wrap);
          const nextCell = nextRow && nextRow.firstElementChild;
          if (nextCell) { nextCell.focus(); placeCaretInElement(nextCell, false); }
        } else {
          tr.querySelectorAll('td').forEach((td) => { td.innerHTML = '<br>'; });
        }
        if (onEditCb) onEditCb();
        return;
      }
    }

    const BLOCK_TAGS = new Set(['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'PRE', 'HR', 'UL', 'OL', 'TABLE', 'FIGURE']);
    const isTopBlock = (el) => Boolean(el && el.nodeType === 1 && BLOCK_TAGS.has(el.tagName));

    // Resolve direct child of #rt even when anchorNode === rt (common on empty Line 1!)
    let targetNode = node;
    if (node === rt) {
      const idx = Math.min(sel.anchorOffset, Math.max(0, rt.childNodes.length - 1));
      targetNode = rt.childNodes[sel.anchorOffset] || rt.childNodes[idx] || null;
      if (!targetNode) return;
    }

    const anchorEl = targetNode.nodeType === 1 ? targetNode : targetNode.parentElement;
    const semanticBlock = anchorEl && anchorEl.closest('.rt-todo, li, p, h1, h2, h3, h4, h5, h6, blockquote, pre');
    let directChild = targetNode;
    while (directChild && directChild.parentNode && directChild.parentNode !== rt) {
      directChild = directChild.parentNode;
    }

    const block =
      (semanticBlock && semanticBlock !== rt && rt.contains(semanticBlock) ? semanticBlock : null) ||
      (directChild && directChild.parentNode === rt && isTopBlock(directChild) ? directChild : null);

    if (block && block !== rt && rt.contains(block)) {
      const parentList = block.tagName === 'LI' && (block.parentElement?.tagName === 'UL' || block.parentElement?.tagName === 'OL')
        ? block.parentElement
        : null;
      const next = block.nextElementSibling || block.previousElementSibling || (parentList && (parentList.nextElementSibling || parentList.previousElementSibling));
      block.remove();
      if (parentList && parentList.children.length === 0) {
        parentList.remove();
      }
      if (next && rt.contains(next)) {
        const target = next.classList && next.classList.contains('rt-todo') ? getTodoSpan(next) : next;
        placeCaretInElement(target, false);
      } else {
        rt.focus();
      }
      if (onEditCb) onEditCb();
      notifyFormatState();
      return;
    }

    // Inline / raw text run directly inside #rt (classic Line 1: Text + <b>inline</b> + <br>):
    // Delete the entire visual line from previous <br>/block boundary to next <br>/block boundary!
    if (directChild && directChild.parentNode === rt) {
      const isLineBreakOrBlock = (n) => !n || (n.nodeType === 1 && (n.tagName === 'BR' || BLOCK_TAGS.has(n.tagName)));

      // Special case: caret is directly on a standalone <br> (empty Line 1)
      if (directChild.nodeType === 1 && directChild.tagName === 'BR') {
        const nextAfter = directChild.nextSibling || directChild.previousSibling;
        directChild.remove();
        if (nextAfter && rt.contains(nextAfter)) {
          if (nextAfter.nodeType === 1) placeCaretInElement(nextAfter, false);
          else {
            const r = document.createRange();
            r.setStart(nextAfter, 0);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
          }
        } else {
          rt.focus();
        }
        if (onEditCb) onEditCb();
        notifyFormatState();
        return;
      }

      let startNode = directChild;
      while (startNode.previousSibling && !isLineBreakOrBlock(startNode.previousSibling)) {
        startNode = startNode.previousSibling;
      }
      let endNode = directChild;
      while (endNode.nextSibling && !isLineBreakOrBlock(endNode.nextSibling)) {
        endNode = endNode.nextSibling;
      }
      const trailingBr = endNode.nextSibling && endNode.nextSibling.nodeType === 1 && endNode.nextSibling.tagName === 'BR'
        ? endNode.nextSibling
        : null;
      const nextAfter = (trailingBr ? trailingBr.nextSibling : endNode.nextSibling) || startNode.previousSibling;

      let cur = startNode;
      while (cur) {
        const nextSib = cur === endNode ? null : cur.nextSibling;
        cur.remove();
        cur = nextSib;
      }
      if (trailingBr) trailingBr.remove();

      if (nextAfter && rt.contains(nextAfter)) {
        if (nextAfter.nodeType === 1) {
          const target = nextAfter.classList && nextAfter.classList.contains('rt-todo') ? getTodoSpan(nextAfter) : nextAfter;
          placeCaretInElement(target, false);
        } else {
          const r = document.createRange();
          r.setStart(nextAfter, 0);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
        }
      } else {
        rt.focus();
      }
      if (onEditCb) onEditCb();
      notifyFormatState();
    }
  }

  /** Transform selected text (or entire rich doc plain text) for Format JSON/SQL/Sort/Case tools */
  function transformText(fn) {
    if (!rt) return false;
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      return applyToRichMultiRanges((r) => {
        const next = fn(r.toString());
        if (typeof next === 'string') {
          document.execCommand('insertText', false, next);
        }
      });
    }
    restoreSelection();
    const sel = global.getSelection();
    if (sel && sel.rangeCount && rt.contains(sel.anchorNode) && !sel.isCollapsed) {
      const selected = sel.toString();
      const next = fn(selected);
      if (typeof next !== 'string') return false;
      document.execCommand('insertText', false, next);
      if (onEditCb) onEditCb();
      return true;
    }
    const raw = (rt.innerText || rt.textContent || '').replace(/\r\n/g, '\n');
    const next = fn(raw);
    if (typeof next !== 'string') return false;
    rt.innerHTML = plainTextToHtml(next);
    if (onEditCb) onEditCb();
    return true;
  }

  function cssColorToHex(val) {
    const raw = String(val || '').trim();
    if (!raw) return '';
    if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
    const shortM = raw.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
    if (shortM) {
      return `#${shortM[1]}${shortM[1]}${shortM[2]}${shortM[2]}${shortM[3]}${shortM[3]}`.toLowerCase();
    }
    const rgbM = raw.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([0-9.]+))?\s*\)$/i);
    if (rgbM) {
      if (rgbM[4] !== undefined && parseFloat(rgbM[4]) === 0) return '';
      const hex = [rgbM[1], rgbM[2], rgbM[3]]
        .map((n) => Math.max(0, Math.min(255, Number(n) || 0)).toString(16).padStart(2, '0'))
        .join('');
      return '#' + hex;
    }
    return '';
  }

  function getSelectionSampleElement() {
    if (!rt) return null;
    const sel = global.getSelection();
    let range = null;
    if (sel && sel.rangeCount && rt.contains(sel.anchorNode) && rt.contains(sel.focusNode)) {
      range = sel.getRangeAt(0);
    } else if (lastRange && rt.contains(lastRange.commonAncestorContainer)) {
      range = lastRange;
    }
    if (!range) return null;

    if (!range.collapsed) {
      // For a non-collapsed range, sample the first real text node INSIDE the selection
      // (so selecting a colored span starting at (div, 0) inspects the colored <span>, not the outer plain <div>!)
      if (
        range.startContainer.nodeType === Node.TEXT_NODE &&
        range.startOffset < (range.startContainer.nodeValue || '').length
      ) {
        return range.startContainer.parentElement;
      }
      const root =
        range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement || rt;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      let node;
      while ((node = walker.nextNode())) {
        if (!cleanZeroWidth(node.nodeValue || '')) continue;
        try {
          if (range.intersectsNode(node)) {
            if (node === range.startContainer && range.startOffset >= (node.nodeValue || '').length) continue;
            if (node === range.endContainer && range.endOffset === 0) continue;
            return node.parentElement;
          }
        } catch {}
      }
    }
    return range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
  }

  function detectSelectionColors() {
    let textColor = '';
    let highlightColor = '';
    const sampleEl = getSelectionSampleElement();
    if (!sampleEl || !rt.contains(sampleEl)) {
      return { textColor: pendingCustomTypingColor ? cssColorToHex(pendingCustomTypingColor) : '', highlightColor: '' };
    }

    // Walk up from sample element to #rt to find active custom text color & highlight color
    let cur = sampleEl;
    let foundText = false;
    let foundBg = false;
    while (cur && cur !== rt) {
      if (!foundText) {
        if (cur.classList && cur.classList.contains('rt-default-color')) {
          textColor = '';
          foundText = true;
        } else {
          const inlineCol = cur.style && cur.style.color ? cur.style.color : '';
          const fontCol = cur.tagName === 'FONT' ? cur.getAttribute('color') || '' : '';
          const rawCol = inlineCol || fontCol;
          if (rawCol) {
            if (cur.dataset?.inkColor === 'custom' || !isAccidentalDefaultColor(rawCol)) {
              const computed = getComputedStyle(cur).color;
              textColor = cssColorToHex(rawCol) || cssColorToHex(computed);
              foundText = true;
            }
          }
        }
      }
      if (!foundBg) {
        const inlineBg = cur.style && cur.style.backgroundColor ? cur.style.backgroundColor : '';
        if (inlineBg && inlineBg !== 'transparent' && inlineBg !== 'initial' && inlineBg !== 'inherit') {
          const bgHex = cssColorToHex(inlineBg) || cssColorToHex(getComputedStyle(cur).backgroundColor);
          if (bgHex) {
            highlightColor = bgHex;
            foundBg = true;
          }
        } else if (cur.tagName === 'MARK') {
          const bgHex = cssColorToHex(getComputedStyle(cur).backgroundColor);
          if (bgHex) {
            highlightColor = bgHex;
            foundBg = true;
          }
        }
      }
      if (foundText && foundBg) break;
      cur = cur.parentElement;
    }

    if (!foundText && pendingCustomTypingColor) {
      textColor = cssColorToHex(pendingCustomTypingColor);
    }
    return { textColor, highlightColor };
  }

  function getFormatState() {
    const state = {
      bold: false,
      italic: false,
      underline: false,
      strike: false,
      ul: false,
      ol: false,
      check: false,
      alignLeft: false,
      alignCenter: false,
      alignRight: false,
      block: 'p',
      textColor: '',
      highlightColor: ''
    };
    if (!rt) return state;
    try {
      state.bold = document.queryCommandState('bold');
      state.italic = document.queryCommandState('italic');
      state.underline = document.queryCommandState('underline');
      state.strike = document.queryCommandState('strikeThrough');
      state.ul = document.queryCommandState('insertUnorderedList');
      state.ol = document.queryCommandState('insertOrderedList');
      state.alignLeft = document.queryCommandState('justifyLeft');
      state.alignCenter = document.queryCommandState('justifyCenter');
      state.alignRight = document.queryCommandState('justifyRight');
      const blk = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
      if (['h1', 'h2', 'h3', 'blockquote'].includes(blk)) state.block = blk;
      const sel = global.getSelection();
      const anchor = sel && sel.anchorNode;
      state.check = Boolean(anchor && (anchor.nodeType === 1 ? anchor : anchor.parentElement)?.closest('.rt-todo'));
      const colors = detectSelectionColors();
      state.textColor = colors.textColor;
      state.highlightColor = colors.highlightColor;
    } catch {}
    return state;
  }

  function notifyFormatState() {
    if (typeof onStateChangeCb === 'function') {
      onStateChangeCb(getFormatState());
    }
  }

  function getRichTopBlocks() {
    if (!rt) return [];
    return [...rt.childNodes].filter(
      (n) => (n.nodeType === Node.ELEMENT_NODE && n.tagName !== 'BR') || (n.nodeType === Node.TEXT_NODE && cleanZeroWidth(n.nodeValue).length > 0)
    );
  }

  function selectWholeBlocksByDirection(dir) {
    if (!rt) return false;
    const blocks = getRichTopBlocks();
    if (!blocks.length) return false;
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !rt.contains(sel.anchorNode)) return false;

    const findBlockIdx = (node) => {
      const top = findDirectBlockInRt(node) || (node.parentNode === rt ? node : null);
      return top ? blocks.indexOf(top) : -1;
    };

    const range = sel.getRangeAt(0);
    const sIdx = findBlockIdx(range.startContainer);
    const eIdx = findBlockIdx(range.endContainer);
    if (sIdx < 0 && eIdx < 0) return false;
    const lo = Math.max(0, Math.min(sIdx < 0 ? eIdx : sIdx, eIdx < 0 ? sIdx : eIdx));
    const hi = Math.max(lo, sIdx < 0 ? eIdx : sIdx, eIdx < 0 ? sIdx : eIdx);

    if (rtLineSelAnchorIdx >= 0 && rtLineSelFocusIdx >= 0 && Math.min(rtLineSelAnchorIdx, rtLineSelFocusIdx) === lo && Math.max(rtLineSelAnchorIdx, rtLineSelFocusIdx) === hi) {
      rtLineSelFocusIdx = Math.max(0, Math.min(blocks.length - 1, rtLineSelFocusIdx + dir));
    } else if (!range.collapsed && sIdx >= 0 && eIdx >= 0 && range.startOffset === 0 && lo === hi && cleanZeroWidth(range.toString()).trim() === cleanZeroWidth(blocks[lo].textContent || '').trim()) {
      rtLineSelAnchorIdx = dir > 0 ? lo : hi;
      rtLineSelFocusIdx = Math.max(0, Math.min(blocks.length - 1, (dir > 0 ? hi : lo) + dir));
    } else {
      rtLineSelAnchorIdx = dir > 0 ? lo : hi;
      rtLineSelFocusIdx = dir > 0 ? hi : lo;
    }

    const from = Math.min(rtLineSelAnchorIdx, rtLineSelFocusIdx);
    const to = Math.max(rtLineSelAnchorIdx, rtLineSelFocusIdx);
    const startNode = blocks[from];
    const endNode = blocks[to];
    const r = document.createRange();
    if (startNode.nodeType === Node.ELEMENT_NODE && startNode.classList.contains('rt-todo')) {
      r.setStart(getTodoSpan(startNode), 0);
    } else if (startNode.nodeType === Node.ELEMENT_NODE) {
      r.setStart(startNode, 0);
    } else {
      r.setStart(startNode, 0);
    }

    if (endNode.nodeType === Node.ELEMENT_NODE && endNode.classList.contains('rt-todo')) {
      const sp = getTodoSpan(endNode);
      r.setEnd(sp, sp.childNodes.length);
    } else if (endNode.nodeType === Node.ELEMENT_NODE) {
      let endCount = endNode.childNodes.length;
      if (endCount > 0 && endNode.lastChild.nodeName === 'BR') endCount--;
      r.setEnd(endNode, endCount);
    } else {
      r.setEnd(endNode, endNode.nodeValue.length);
    }

    sel.removeAllRanges();
    sel.addRange(r);
    lastRange = r.cloneRange();
    return true;
  }

  function onKeyDown(e) {
    // Route Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z through per-tab Rich Text Undo/Redo history!
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        undo();
        return;
      }
      if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        redo();
        return;
      }
    }
    // Create clean undo boundaries on Enter / Space / Backspace bursts
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'Enter' || e.key === ' ' || e.key === 'Backspace' || e.key === 'Delete')) {
      snapshotBeforeMutation();
    }

    // Clear Rich Text multi-word selections on Escape; delete all on Backspace/Delete
    if (richMultiRanges.length) {
      if (e.key === 'Escape') {
        clearMultiSelections();
        return;
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const valid = getMultiSelections();
        for (let i = valid.length - 1; i >= 0; i--) {
          try { valid[i].deleteContents(); } catch {}
        }
        clearMultiSelections();
        if (onEditCb) onEditCb();
        notifyFormatState();
        return;
      }
    }

    // Ctrl+Shift+ArrowUp / ArrowDown: Whole-line / whole-block selection in Rich Text
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const sel0 = global.getSelection();
      const inPoll = sel0 && sel0.anchorNode && (sel0.anchorNode.nodeType === 1 ? sel0.anchorNode : sel0.anchorNode.parentElement)?.closest('.rt-poll');
      if (!inPoll && selectWholeBlocksByDirection(e.key === 'ArrowDown' ? 1 : -1)) {
        e.preventDefault();
        return;
      }
    }
    if (!['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
      rtLineSelAnchorIdx = -1;
      rtLineSelFocusIdx = -1;
    }

    const sel = global.getSelection();
    const node = sel && sel.anchorNode;
    const activeEl = node ? (node.nodeType === 1 ? node : node.parentElement) : null;

    /* --- 1. Inside a WhatsApp-style Poll card --- */
    const pollQ = activeEl && activeEl.closest('.rt-poll-question');
    if (pollQ && rt.contains(pollQ)) {
      if (e.key === 'Enter') {
        e.preventDefault();
        const firstOpt = pollQ.closest('.rt-poll')?.querySelector('.rt-poll-opt-text');
        if (firstOpt) {
          firstOpt.focus();
          placeCaretInElement(firstOpt, true);
        }
        return;
      }
      return;
    }

    const pollOptText = activeEl && activeEl.closest('.rt-poll-opt-text');
    if (pollOptText && rt.contains(pollOptText)) {
      const optEl = pollOptText.closest('.rt-poll-option');
      const poll = pollOptText.closest('.rt-poll');
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        if (e.key === 'ArrowUp' && optEl.previousElementSibling) {
          optEl.parentNode.insertBefore(optEl, optEl.previousElementSibling);
          pollOptText.focus();
          if (onEditCb) onEditCb();
        } else if (e.key === 'ArrowDown' && optEl.nextElementSibling) {
          optEl.nextElementSibling.insertAdjacentElement('afterend', optEl);
          pollOptText.focus();
          if (onEditCb) onEditCb();
        }
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const newOpt = createPollOptionEl('', false);
        optEl.insertAdjacentElement('afterend', newOpt);
        updatePollStats(poll);
        const txt = newOpt.querySelector('.rt-poll-opt-text');
        if (txt) {
          txt.focus();
          placeCaretInElement(txt, false);
        }
        if (onEditCb) onEditCb();
        return;
      }
      if (e.key === 'Backspace' && !cleanZeroWidth(pollOptText.textContent || '').trim()) {
        const list = poll && poll.querySelector('.rt-poll-options');
        if (list && list.querySelectorAll('.rt-poll-option').length > 1) {
          e.preventDefault();
          const prev = optEl.previousElementSibling || optEl.nextElementSibling;
          optEl.remove();
          updatePollStats(poll);
          const txt = prev && prev.querySelector('.rt-poll-opt-text');
          if (txt) {
            txt.focus();
            placeCaretInElement(txt, true);
          }
          if (onEditCb) onEditCb();
          return;
        }
      }
      if (e.key === 'ArrowDown' && optEl.nextElementSibling) {
        e.preventDefault();
        const txt = optEl.nextElementSibling.querySelector('.rt-poll-opt-text');
        if (txt) { txt.focus(); placeCaretInElement(txt, true); }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (optEl.previousElementSibling) {
          const txt = optEl.previousElementSibling.querySelector('.rt-poll-opt-text');
          if (txt) { txt.focus(); placeCaretInElement(txt, true); }
        } else {
          const q = poll && poll.querySelector('.rt-poll-question');
          if (q) { q.focus(); placeCaretInElement(q, true); }
        }
        return;
      }
      return;
    }

    /* --- 1b. Inside an interactive Rich Text Table (.rt-table th / td): Tab, Shift+Tab, ArrowUp/Down, Enter --- */
    const tblCell = activeEl && activeEl.closest('.rt-table th, .rt-table td');
    if (tblCell && rt.contains(tblCell)) {
      const wrap = tblCell.closest('.rt-table-wrap');
      const table = tblCell.closest('table.rt-table');
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && table) {
        e.preventDefault();
        const cells = [...table.querySelectorAll('th, td')];
        const idx = cells.indexOf(tblCell);
        if (e.shiftKey) {
          if (idx > 0) {
            cells[idx - 1].focus();
            placeCaretInElement(cells[idx - 1], true);
          }
        } else if (idx >= 0 && idx < cells.length - 1) {
          cells[idx + 1].focus();
          placeCaretInElement(cells[idx + 1], false);
        } else if (idx === cells.length - 1) {
          appendTableRow(wrap, true);
        }
        return;
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.shiftKey && table) {
        const allRows = [...table.querySelectorAll('tr')];
        const curRow = tblCell.closest('tr');
        const rIdx = allRows.indexOf(curRow);
        const cIdx = [...curRow.children].indexOf(tblCell);
        const nextRow = allRows[rIdx + (e.key === 'ArrowDown' ? 1 : -1)];
        if (nextRow && nextRow.children[cIdx]) {
          e.preventDefault();
          nextRow.children[cIdx].focus();
          placeCaretInElement(nextRow.children[cIdx], true);
        }
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && tblCell.tagName === 'TH' && table) {
        e.preventDefault();
        const cIdx = [...tblCell.parentElement.children].indexOf(tblCell);
        const firstBodyRow = table.querySelector('tbody tr');
        if (firstBodyRow && firstBodyRow.children[cIdx]) {
          firstBodyRow.children[cIdx].focus();
          placeCaretInElement(firstBodyRow.children[cIdx], false);
        }
        return;
      }
      return;
    }

    /* --- 2. Tab indentation --- */
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const inList = activeEl && activeEl.closest('li');
      if (inList) {
        exec(e.shiftKey ? 'outdent' : 'indent');
      } else if (!e.shiftKey) {
        document.execCommand('insertText', false, '    ');
        if (onEditCb) onEditCb();
      }
      return;
    }

    /* --- 3. Inside a Checklist item (.rt-todo): rock-solid Enter, Backspace, ArrowLeft & typehead guard --- */
    const todo = activeEl && activeEl.closest('.rt-todo');
    if (todo && rt.contains(todo)) {
      const span = getTodoSpan(todo);

      // Guard: if caret landed directly on .rt-todo outside .rt-todo-text and user types a character, move caret inside span first!
      if (
        !e.ctrlKey && !e.metaKey && !e.altKey &&
        e.key.length === 1 &&
        (!span.contains(node))
      ) {
        placeCaretInElement(span, true);
      }

      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const cleanTxt = getTodoCleanText(todo).trim();
        if (!cleanTxt) {
          // Empty checklist item -> exit checklist cleanly into a normal line!
          const p = document.createElement('div');
          p.innerHTML = '<br>';
          todo.replaceWith(p);
          placeCaretInElement(p, false);
        } else {
          // Split checklist item at exact caret position!
          let tailHtml = '';
          if (sel && sel.rangeCount && span.contains(sel.anchorNode)) {
            const range = sel.getRangeAt(0);
            if (!range.collapsed) range.deleteContents();
            const tailRange = document.createRange();
            tailRange.setStart(range.endContainer, range.endOffset);
            tailRange.setEnd(span, span.childNodes.length);
            const frag = tailRange.extractContents();
            const tmp = document.createElement('div');
            tmp.appendChild(frag);
            tailHtml = tmp.innerHTML;
            // Ensure current span doesn't collapse if cursor was at offset 0
            if (!cleanZeroWidth(span.textContent || '').trim() && !span.querySelector('br')) {
              span.innerHTML = '<br>';
            }
          }
          const nextTodo = createTodoElement(tailHtml, false);
          todo.insertAdjacentElement('afterend', nextTodo);
          const nextSpan = getTodoSpan(nextTodo);
          placeCaretInElement(nextSpan, false);
        }
        if (onEditCb) onEditCb();
        notifyFormatState();
        return;
      }

      if (e.key === 'Backspace' && sel && sel.rangeCount && sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        const atStart = !span.contains(range.startContainer) || isRangeAtStartOf(range, span);
        if (atStart) {
          e.preventDefault();
          const cleanTxt = getTodoCleanText(todo).trim();
          const prevEl = todo.previousElementSibling;
          if (!cleanTxt) {
            if (prevEl && prevEl.classList.contains('rt-todo')) {
              todo.remove();
              placeCaretInElement(getTodoSpan(prevEl), true);
            } else {
              const p = document.createElement('div');
              p.innerHTML = '<br>';
              todo.replaceWith(p);
              placeCaretInElement(p, false);
            }
          } else {
            // Unwrap checklist item into a normal line keeping its text intact!
            const p = document.createElement('div');
            while (span.firstChild) p.appendChild(span.firstChild);
            todo.replaceWith(p);
            placeCaretInElement(p, false);
          }
          if (onEditCb) onEditCb();
          notifyFormatState();
          return;
        }
      }

      if (e.key === 'ArrowLeft' && !e.shiftKey && sel && sel.rangeCount && sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        if (isRangeAtStartOf(range, span)) {
          const prevEl = todo.previousElementSibling;
          if (prevEl) {
            e.preventDefault();
            const target = prevEl.classList.contains('rt-todo') ? getTodoSpan(prevEl) : prevEl;
            placeCaretInElement(target, true);
          }
          return;
        }
      }
    }
  }

  /* ---------- Clean Rich Text Copy / Cut: keeps text color, weight & styling, strips ALL background colors ---------- */
  const COPY_KEEP_STYLE_PROPS = [
    'color',
    'font-weight',
    'font-style',
    'text-decoration',
    'text-decoration-line',
    'font-size',
    'font-family',
    'text-align'
  ];
  const COPY_ANCESTOR_TAGS = new Set([
    'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL', 'SUB', 'SUP',
    'CODE', 'A', 'SPAN', 'FONT', 'MARK', 'H1', 'H2', 'H3', 'BLOCKQUOTE'
  ]);

  function sanitizeNodeForRichCopy(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return;

    // Convert <mark> to <span> so highlight background is never copied while keeping text styling
    if (el.tagName === 'MARK') {
      const span = document.createElement('span');
      if (el.getAttribute('style')) span.setAttribute('style', el.getAttribute('style'));
      while (el.firstChild) span.appendChild(el.firstChild);
      el.replaceWith(span);
      el = span;
    }

    // Remove legacy bgcolor & editor-internal classes/attributes
    el.removeAttribute('bgcolor');
    el.removeAttribute('contenteditable');
    el.removeAttribute('data-placeholder');

    if (el.style) {
      // Explicitly strip ALL background styles
      el.style.removeProperty('background');
      el.style.removeProperty('background-color');
      el.style.removeProperty('background-image');
      el.style.removeProperty('background-clip');
      el.style.removeProperty('background-position');
      el.style.removeProperty('background-repeat');
      el.style.removeProperty('background-size');

      // Keep only intentional text formatting properties (color, weight, style, decoration, font)
      const kept = [];
      for (const prop of COPY_KEEP_STYLE_PROPS) {
        const val = el.style.getPropertyValue(prop);
        if (!val) continue;
        if (prop === 'color' && (el.classList.contains('rt-default-color') || (isAccidentalDefaultColor(val) && el.dataset.inkColor !== 'custom'))) {
          continue;
        }
        kept.push(`${prop}: ${val}`);
      }
      if (kept.length) el.setAttribute('style', kept.join('; '));
      else el.removeAttribute('style');
    }

    // Convert legacy <font color="..."> safely (no background)
    if (el.tagName === 'FONT') {
      const c = el.getAttribute('color');
      if (c && !isAccidentalDefaultColor(c)) {
        el.style.color = c;
      }
    }
  }

  function buildRichCopyPayloadForRange(range) {
    const cleanedText = cleanZeroWidth(range.toString());
    const tmp = document.createElement('div');
    const frag = range.cloneContents();
    tmp.appendChild(frag);

    // Preserve enclosing inline formatting ancestors (e.g. selecting a single word inside <b style="color:red">)
    let ancestor = range.commonAncestorContainer;
    if (ancestor && ancestor.nodeType === Node.TEXT_NODE) ancestor = ancestor.parentElement;
    const wrappers = [];
    while (ancestor && ancestor !== rt && rt.contains(ancestor)) {
      if (COPY_ANCESTOR_TAGS.has(ancestor.tagName)) {
        const shallow = document.createElement(ancestor.tagName === 'MARK' ? 'span' : ancestor.tagName.toLowerCase());
        if (ancestor.tagName === 'A' && ancestor.getAttribute('href')) {
          shallow.setAttribute('href', ancestor.getAttribute('href'));
        }
        if (ancestor.getAttribute('style')) shallow.setAttribute('style', ancestor.getAttribute('style'));
        if (ancestor.getAttribute('color')) shallow.setAttribute('color', ancestor.getAttribute('color'));
        if (ancestor.dataset && ancestor.dataset.inkColor) shallow.dataset.inkColor = ancestor.dataset.inkColor;
        if (ancestor.classList && ancestor.classList.contains('rt-default-color')) shallow.classList.add('rt-default-color');
        sanitizeNodeForRichCopy(shallow);
        if (shallow.tagName !== 'SPAN' || shallow.getAttribute('style')) {
          wrappers.push(shallow);
        }
      }
      ancestor = ancestor.parentElement;
    }

    // Sanitize all copied descendants (strip all bg colors, keep text colors, weight, styling)
    [...tmp.querySelectorAll('*')].forEach((node) => sanitizeNodeForRichCopy(node));
    tmp.querySelectorAll('.rt-table-bar, .rt-poll-header-actions, .rt-poll-footer, .rt-poll-opt-actions, .rt-poll-drag, .rt-poll-bar-track, .rt-img-resize, .rt-img-del').forEach((n) => n.remove());

    let inner = tmp.innerHTML;
    for (const w of wrappers) {
      w.innerHTML = inner;
      inner = w.outerHTML;
    }
    return {
      plain: cleanedText,
      html: cleanZeroWidth(inner)
    };
  }

  function buildRichCopyPayload(sel) {
    return buildRichCopyPayloadForRange(sel.getRangeAt(0));
  }

  function onCopy(e) {
    const cd = e.clipboardData || global.clipboardData;
    if (!cd) return;
    const multi = getMultiSelections();
    if (multi.length > 0) {
      e.preventDefault();
      const parts = multi.map((r) => buildRichCopyPayloadForRange(r));
      cd.setData('text/plain', parts.map((p) => p.plain).join(' '));
      cd.setData('text/html', parts.map((p) => p.html).join(' '));
      return;
    }
    const sel = global.getSelection();
    if (!sel || sel.isCollapsed || !rt.contains(sel.anchorNode)) return;
    e.preventDefault();
    try {
      const payload = buildRichCopyPayload(sel);
      cd.setData('text/plain', payload.plain);
      cd.setData('text/html', payload.html);
    } catch {
      cd.setData('text/plain', cleanZeroWidth(sel.toString()));
    }
  }

  function onCut(e) {
    if (!guardWritable()) {
      e.preventDefault();
      return;
    }
    const cd = e.clipboardData || global.clipboardData;
    if (!cd) return;
    const multi = getMultiSelections();
    if (multi.length > 0) {
      e.preventDefault();
      const parts = multi.map((r) => buildRichCopyPayloadForRange(r));
      cd.setData('text/plain', parts.map((p) => p.plain).join(' '));
      cd.setData('text/html', parts.map((p) => p.html).join(' '));
      for (let i = multi.length - 1; i >= 0; i--) {
        try { multi[i].deleteContents(); } catch {}
      }
      clearMultiSelections();
      if (onEditCb) onEditCb();
      notifyFormatState();
      return;
    }
    const sel = global.getSelection();
    if (!sel || sel.isCollapsed || !rt.contains(sel.anchorNode)) return;
    e.preventDefault();
    try {
      const payload = buildRichCopyPayload(sel);
      cd.setData('text/plain', payload.plain);
      cd.setData('text/html', payload.html);
      document.execCommand('delete', false, null);
      if (onEditCb) onEditCb();
      notifyFormatState();
    } catch {
      cd.setData('text/plain', cleanZeroWidth(sel.toString()));
    }
  }

  /* ---------- Theme-Safe Smart Paste + Rock-Solid URL Paste (Issue 2) ---------- */
  function isNeutralPageBg(val) {
    const v = normalizeColorStr(val);
    return (
      v === 'white' || v === '#fff' || v === '#ffffff' || v === 'rgb(255,255,255)' ||
      v === 'transparent' || v === 'rgba(0,0,0,0)' ||
      v === 'black' || v === '#000' || v === '#000000' || v === 'rgb(0,0,0)' ||
      v === 'rgb(23,27,38)' || v === '#171b26' ||
      v === 'rgb(21,25,35)' || v === '#151923' ||
      v === 'rgb(29,34,48)' || v === '#1d2230' ||
      v === 'rgb(250,251,254)' || v === '#fafbfe' ||
      v === 'rgb(252,252,253)' || v === '#fcfcfd' ||
      v === 'rgb(248,249,250)' || v === '#f8f9fa'
    );
  }

  let nextPastePlain = false;

  function moveCaretAfterNode(node) {
    if (!node || !node.parentNode) return;
    const sel = global.getSelection();
    if (!sel) return;
    const r = document.createRange();
    // Insert a trailing space text node if nothing follows so typing doesn't jump back inside <a>
    if (!node.nextSibling || (node.nextSibling.nodeType === Node.TEXT_NODE && node.nextSibling.nodeValue === '')) {
      const sp = document.createTextNode(' ');
      node.parentNode.insertBefore(sp, node.nextSibling);
      r.setStart(sp, 1);
      r.collapse(true);
    } else {
      r.setStartAfter(node);
      r.collapse(true);
    }
    sel.removeAllRanges();
    sel.addRange(r);
    lastRange = r.cloneRange();
  }

  function insertLinkNodeAtSelection(url, label) {
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('rel', 'noopener noreferrer');
    a.setAttribute('title', 'Ctrl+Click to open link');
    a.textContent = label || url;
    range.insertNode(a);
    moveCaretAfterNode(a);
  }

  function onPaste(e) {
    e.preventDefault();
    if (!guardWritable()) return;
    const cd = e.clipboardData || global.clipboardData;
    if (!cd) return;
    snapshotBeforeMutation();

    const sel = global.getSelection();
    const anchor = sel && sel.anchorNode;
    const inPollInline = anchor && (anchor.nodeType === 1 ? anchor : anchor.parentElement)?.closest('.rt-poll-question, .rt-poll-opt-text');
    const inTableCell = anchor && (anchor.nodeType === 1 ? anchor : anchor.parentElement)?.closest('.rt-table th, .rt-table td');

    // Clipboard Image Paste in Rich Text (screenshots, copied images) -> resizable inline figure!
    if (!nextPastePlain && !inPollInline && !inTableCell && cd.items && cd.items.length) {
      for (let i = 0; i < cd.items.length; i++) {
        const item = cd.items[i];
        if (item && item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                insertImageFromDataUrl(reader.result, file.name || 'Pasted image');
              }
            };
            reader.readAsDataURL(file);
            return;
          }
        }
      }
    }

    let plain = cleanZeroWidth(cd.getData('text/plain') || '');
    const uriList = (cd.getData('text/uri-list') || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .join('\n');
    if (!plain && uriList) {
      plain = uriList;
    }

    const html = !nextPastePlain && !inPollInline && !inTableCell ? cd.getData('text/html') : '';
    const forcePlain = nextPastePlain || Boolean(inPollInline) || Boolean(inTableCell);
    nextPastePlain = false;

    // Inside a poll question/option or table cell: always paste clean text without breaking card DOM
    if (inPollInline) {
      document.execCommand('insertText', false, plain.replace(/\r?\n+/g, ' '));
      if (onEditCb) onEditCb();
      return;
    }
    if (inTableCell) {
      document.execCommand('insertText', false, plain);
      if (onEditCb) onEditCb();
      return;
    }

    // Check if clipboard holds a pure single URL (e.g., copied from browser address bar or Copy Link Address)
    const trimmedPlain = plain.trim();
    if (!forcePlain && isSingleUrl(trimmedPlain)) {
      // If text is selected in Rich Text, turn selection into a clickable link!
      if (sel && sel.rangeCount && !sel.isCollapsed && rt.contains(sel.anchorNode)) {
        const selectedLabel = cleanZeroWidth(sel.toString()).trim();
        insertLinkNodeAtSelection(trimmedPlain, selectedLabel || trimmedPlain);
        if (onEditCb) onEditCb();
        return;
      }
      // If HTML is empty OR is just an <a> wrapper around the same URL, insert a clean link with caret OUTSIDE <a>!
      let useCleanUrlLink = !html;
      if (html) {
        const probe = new DOMParser().parseFromString(html, 'text/html');
        Glyph.Markdown.sanitizeDom(probe.body);
        const links = probe.body.querySelectorAll('a[href]');
        const bodyTxt = cleanZeroWidth(probe.body.textContent || '').trim();
        if (!bodyTxt || (links.length === 1 && bodyTxt === cleanZeroWidth(links[0].textContent || '').trim())) {
          // If Chrome pasted <a href="URL">Page Title</a> or empty meta, use the actual URL or clean link
          const linkHref = links[0] ? links[0].getAttribute('href') : trimmedPlain;
          const label = links[0] && bodyTxt && bodyTxt !== linkHref ? bodyTxt : trimmedPlain;
          insertLinkNodeAtSelection(linkHref || trimmedPlain, label);
          if (onEditCb) onEditCb();
          return;
        }
      }
      if (useCleanUrlLink) {
        insertLinkNodeAtSelection(trimmedPlain, trimmedPlain);
        if (onEditCb) onEditCb();
        return;
      }
    }

    if (html) {
      const doc = new DOMParser().parseFromString(html, 'text/html');

      // Preserve visual column spacing for browser flex/grid/ARIA table-like structures BEFORE sanitizeDom strips layout CSS!
      const hasRealTable = Boolean(doc.body.querySelector('table'));
      const hasAriaOrCssTable = Boolean(
        doc.body.querySelector('[role="table"], [role="grid"], [role="row"], [role="cell"], [role="gridcell"], [role="columnheader"]') ||
        [...doc.body.querySelectorAll('[style]')].some((el) => {
          const st = el.getAttribute('style') || '';
          return /display\s*:\s*(?:inline-)?(?:flex|grid|table|table-row|table-cell)\b/i.test(st);
        })
      );

      // Insert explicit tab separators between sibling cells in CSS flex/grid/ARIA table rows so columns never jam together
      if (!hasRealTable && hasAriaOrCssTable) {
        const rowContainers = new Set();
        doc.body.querySelectorAll('[role="row"]').forEach((r) => rowContainers.add(r));
        doc.body.querySelectorAll('[style]').forEach((el) => {
          const st = el.getAttribute('style') || '';
          if (/display\s*:\s*(?:inline-)?(?:flex|grid|table-row)\b/i.test(st) && el.children.length >= 2) {
            rowContainers.add(el);
          }
        });
        rowContainers.forEach((rowEl) => {
          const kids = [...rowEl.children];
          for (let i = 0; i < kids.length - 1; i++) {
            const cur = kids[i];
            const nxt = kids[i + 1];
            const curTxt = cur.textContent || '';
            const nxtTxt = nxt.textContent || '';
            if (curTxt && nxtTxt && !/[\s\t]$/.test(curTxt) && !/^[\s\t]/.test(nxtTxt)) {
              cur.insertAdjacentText('afterend', '\t');
            }
          }
        });
      }

      Glyph.Markdown.sanitizeDom(doc.body);
      const cleanBodyText = cleanZeroWidth(doc.body.textContent || '').trim();
      const hasMediaOrStructure = doc.body.querySelector('img, hr, input, table, .rt-poll, .rt-todo');

      // Detect when browser copied a CSS table/grid (e.g. Tailwind/React/Flex/Grid without <table>)
      // whose HTML lost column separators when layout styles/classes are absent!
      const plainHasTabularTabs = Boolean(plain && /\t/.test(plain));
      const extractBlockAwareText = (root) => {
        const BLOCKS = new Set(['DIV', 'P', 'BR', 'LI', 'TR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER']);
        let out = '';
        const walk = (n) => {
          if (n.nodeType === Node.TEXT_NODE) {
            out += n.nodeValue || '';
          } else if (n.nodeType === Node.ELEMENT_NODE) {
            const isBlk = BLOCKS.has(n.tagName);
            if (isBlk && out && !out.endsWith('\n')) out += '\n';
            for (const c of n.childNodes) walk(c);
            if (isBlk && out && !out.endsWith('\n')) out += '\n';
          }
        };
        walk(root);
        return cleanZeroWidth(out).trim();
      };
      const blockHtmlText = extractBlockAwareText(doc.body);
      const plainWordCount = plain ? plain.trim().split(/\s+/).filter(Boolean).length : 0;
      const htmlWordCount = blockHtmlText ? blockHtmlText.split(/\s+/).filter(Boolean).length : 0;
      const htmlLostTableSpaces =
        !hasRealTable &&
        Boolean(plain) &&
        (plainHasTabularTabs || (plainWordCount > htmlWordCount && plainWordCount >= 2));

      // Fallback to plain text if sanitized HTML became empty OR lost browser table-like column spacing!
      if ((!cleanBodyText && !hasMediaOrStructure && plain) || htmlLostTableSpaces) {
        document.execCommand('insertText', false, plain);
      } else {
        // Ensure pasted HTML <table> cells always have clean spacing & styling
        doc.body.querySelectorAll('table').forEach((tbl) => {
          if (!tbl.classList.contains('rt-table')) {
            tbl.classList.add('rt-pasted-table');
          }
        });
        doc.body.querySelectorAll('*').forEach((el) => {
          if (el.tagName === 'A') {
            if (el.style) {
              el.style.color = '';
              el.style.backgroundColor = '';
              el.style.background = '';
            }
            el.setAttribute('rel', 'noopener noreferrer');
            el.setAttribute('title', 'Ctrl+Click to open link');
            if (!cleanZeroWidth(el.textContent || '').trim() && el.getAttribute('href')) {
              el.textContent = el.getAttribute('href');
            }
            return;
          }
          if (!el.style) return;
          if (isNeutralPageBg(el.style.backgroundColor) || isNeutralPageBg(el.style.background)) {
            el.style.backgroundColor = '';
            el.style.background = '';
          }
          if (isAccidentalDefaultColor(el.style.color)) {
            el.style.color = '';
          } else if (el.style.color) {
            el.dataset.inkColor = 'custom';
          }
        });
        document.execCommand('insertHTML', false, cleanZeroWidth(doc.body.innerHTML));

        // If caret ended up trapped inside a pasted <a> tag, move it cleanly outside!
        const curSel = global.getSelection();
        if (curSel && curSel.rangeCount && curSel.isCollapsed) {
          const insideA = (curSel.anchorNode.nodeType === 1 ? curSel.anchorNode : curSel.anchorNode.parentElement)?.closest('a[href]');
          if (insideA && rt.contains(insideA)) {
            moveCaretAfterNode(insideA);
          }
        }
      }
    } else if (plain) {
      document.execCommand('insertText', false, plain);
    }

    upgradeDom(rt);
    normalizeDefaultColors(rt);
    syncLastRangeFromLive();
    commitHistorySnapshot(true, 'cmd');
    if (onEditCb) onEditCb();
  }

  function pastePlainNext() {
    nextPastePlain = true;
  }

  function scrollCaretIntoView() {
    if (!rt) return;
    try {
      const sel = global.getSelection();
      if (!sel || !sel.rangeCount || !rt.contains(sel.anchorNode)) return;
      const range = sel.getRangeAt(0);
      let rect = range.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) {
        const el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
        if (el && rt.contains(el)) rect = el.getBoundingClientRect();
      }
      if (!rect || (rect.width === 0 && rect.height === 0)) return;
      const rtRect = rt.getBoundingClientRect();
      if (rect.top < rtRect.top + 28 || rect.bottom > rtRect.bottom - 28) {
        const targetTop = rt.scrollTop + (rect.top - rtRect.top) - (rt.clientHeight - rect.height) / 2;
        rt.scrollTop = Math.max(0, targetTop);
      }
    } catch {}
  }

  function getLastRange() {
    if (lastRange && rt && rt.contains(lastRange.commonAncestorContainer)) {
      return lastRange.cloneRange();
    }
    return null;
  }

  function plainTextToHtml(plain) {
    return Glyph.Syntax.escHtml(plain || '').replace(/\r\n/g, '\n').replace(/\n/g, '<br>');
  }

  Glyph.RichEditor = {
    init,
    setActiveTab,
    clearHistoryForTab,
    snapshotBeforeMutation,
    commitHistorySnapshot,
    undo,
    redo,
    clearSavedSelection,
    restoreSelection,
    hasNonEmptySelection,
    normalizeDefaultColors,
    upgradeDom,
    exec,
    formatBlock,
    setTextColor,
    resetTextColorToDefault,
    setHighlightColor,
    setFontFamily,
    setFontSize,
    toggleInlineCode,
    insertChecklistItem,
    insertPoll,
    insertTable,
    insertDrawing,
    insertHr,
    clearFormatting,
    deleteLine,
    transformText,
    getFormatState,
    notifyFormatState,
    pastePlainNext,
    plainTextToHtml,
    scrollCaretIntoView,
    getLastRange,
    getMultiSelections,
    setMultiSelections,
    clearMultiSelections,
    setReadOnly,
    isReadOnly: () => isReadOnly,
    insertImageFromDataUrl
  };
})(window);
