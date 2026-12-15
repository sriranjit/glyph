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
    isApplyingRichMulti = true;
    const sel = global.getSelection();
    const updated = [];
    try {
      // Iterate in reverse document order so earlier DOM ranges remain valid!
      for (let i = valid.length - 1; i >= 0; i--) {
        const r = valid[i];
        if (!rt.contains(r.commonAncestorContainer)) continue;
        sel.removeAllRanges();
        sel.addRange(r);
        lastRange = r.cloneRange();
        singleRangeOp(r);
        if (sel.rangeCount && !sel.isCollapsed && rt.contains(sel.anchorNode)) {
          updated.unshift(sel.getRangeAt(0).cloneRange());
        }
      }
      richMultiRanges = updated;
      paintRichMultiHighlights();
    } finally {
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
      const sel = global.getSelection();
      if (sel && sel.rangeCount && rt && rt.contains(sel.anchorNode)) {
        lastRange = sel.getRangeAt(0).cloneRange();
        const cell = (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest('.rt-table th, .rt-table td');
        if (cell) {
          const wrap = cell.closest('.rt-table-wrap');
          if (wrap) activeTableCells.set(wrap, cell);
        }
        notifyFormatState();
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

    // Poll drag-and-drop (reorder within poll OR regroup across different polls!)
    rt.addEventListener('dragstart', (e) => {
      const opt = e.target.closest('.rt-poll-option');
      if (!opt || !rt.contains(opt)) return;
      draggingPollOpt = opt;
      opt.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/glyph-poll-opt', '1');
    });

    rt.addEventListener('dragover', (e) => {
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

  function clearSavedSelection() {
    lastRange = null;
    clearMultiSelections();
  }

  function restoreSelection() {
    if (!rt) return;
    const sel = global.getSelection();
    if (sel && sel.rangeCount && rt.contains(sel.anchorNode)) {
      if (document.activeElement !== rt && !rt.contains(document.activeElement)) {
        rt.focus();
      }
      return;
    }
    rt.focus();
    if (lastRange && rt.contains(lastRange.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(lastRange);
    }
  }

  function hasNonEmptySelection() {
    if (getMultiSelections().length > 0) return true;
    const sel = global.getSelection();
    if (sel && sel.rangeCount && rt && rt.contains(sel.anchorNode) && !sel.isCollapsed) {
      return true;
    }
    return Boolean(lastRange && !lastRange.collapsed && rt && rt.contains(lastRange.commonAncestorContainer));
  }

  function exec(cmd, value = null) {
    if (!guardWritable()) return;
    const multiEligible = !isApplyingRichMulti && getMultiSelections().length > 0 && /^(bold|italic|underline|strikeThrough|hiliteColor|foreColor|fontName|removeFormat)$/i.test(cmd);
    if (multiEligible) {
      applyToRichMultiRanges(() => {
        try {
          document.execCommand('styleWithCSS', false, true);
          document.execCommand(cmd, false, value);
        } catch {}
      });
      return;
    }
    restoreSelection();
    try {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand(cmd, false, value);
    } catch {}
    normalizeDefaultColors(rt);
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function formatBlock(tag) {
    if (!guardWritable()) return;
    restoreSelection();
    try {
      document.execCommand('formatBlock', false, tag === 'p' ? 'DIV' : tag.toUpperCase());
    } catch {}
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
      }
    }
  }

  function setTextColor(color) {
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      applyToRichMultiRanges(() => setTextColor(color));
      return;
    }
    restoreSelection();
    if (!color) {
      pendingCustomTypingColor = '';
      resetTextColorToDefault();
      return;
    }
    try {
      const sel = global.getSelection();
      if (sel && sel.rangeCount && !sel.isCollapsed && rt.contains(sel.anchorNode)) {
        pendingCustomTypingColor = '';
        syncSelectedListItemsStyle('color', color);
        const range = sel.getRangeAt(0);
        const frag = range.extractContents();
        const span = document.createElement('span');
        span.style.color = color;
        span.dataset.inkColor = 'custom';
        span.appendChild(frag);
        span.querySelectorAll('[style*="color"], font[color], .rt-default-color').forEach((el) => {
          if (el.style) el.style.color = '';
          if (el.dataset && el.dataset.inkColor) delete el.dataset.inkColor;
          el.classList.remove('rt-default-color');
          if (el.tagName === 'FONT') el.removeAttribute('color');
        });
        range.insertNode(span);
        range.selectNodeContents(span);
        sel.removeAllRanges();
        sel.addRange(range);
        lastRange = range.cloneRange();
      } else {
        pendingCustomTypingColor = color;
        syncSelectedListItemsStyle('color', color);
        document.execCommand('styleWithCSS', false, true);
        document.execCommand('foreColor', false, color);
      }
    } catch {}
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  function resetTextColorToDefault() {
    restoreSelection();
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);

    if (range.collapsed) {
      let node = range.startContainer;
      while (node && node !== rt) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          if (node.style && node.style.color) node.style.color = '';
          if (node.dataset && node.dataset.inkColor) delete node.dataset.inkColor;
          if (node.tagName === 'FONT') node.removeAttribute('color');
        }
        node = node.parentNode;
      }
    } else {
      const insideColoredParent = hasColoredAncestor(range.commonAncestorContainer);
      const frag = range.extractContents();
      const wrap = document.createElement('span');
      wrap.appendChild(frag);
      wrap.querySelectorAll('*').forEach((el) => {
        if (el.style) el.style.color = '';
        if (el.dataset && el.dataset.inkColor) delete el.dataset.inkColor;
        if (el.tagName === 'FONT') el.removeAttribute('color');
      });

      if (insideColoredParent) {
        wrap.className = 'rt-default-color';
        range.insertNode(wrap);
        range.selectNodeContents(wrap);
      } else {
        const frag2 = document.createDocumentFragment();
        while (wrap.firstChild) frag2.appendChild(wrap.firstChild);
        range.insertNode(frag2);
      }
      sel.removeAllRanges();
      sel.addRange(range);
      lastRange = range.cloneRange();
    }
    normalizeDefaultColors(rt);
    if (onEditCb) onEditCb();
  }

  function setHighlightColor(color) {
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      applyToRichMultiRanges(() => setHighlightColor(color));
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
    restoreSelection();
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (range.collapsed) {
      let node = range.startContainer;
      while (node && node !== rt) {
        if (node.nodeType === Node.ELEMENT_NODE && node.style && node.style[prop]) {
          node.style[prop] = '';
        }
        node = node.parentNode;
      }
    } else {
      const frag = range.extractContents();
      const wrap = document.createElement('span');
      wrap.appendChild(frag);
      wrap.querySelectorAll('*').forEach((el) => {
        if (el.style) el.style[prop] = '';
        if (prop === 'backgroundColor' && el.tagName === 'MARK') {
          const span = document.createElement('span');
          span.append(...el.childNodes);
          el.replaceWith(span);
        }
      });
      const frag2 = document.createDocumentFragment();
      while (wrap.firstChild) frag2.appendChild(wrap.firstChild);
      range.insertNode(frag2);
    }
    if (onEditCb) onEditCb();
  }

  function setFontFamily(font) {
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      applyToRichMultiRanges(() => setFontFamily(font));
      return;
    }
    restoreSelection();
    const affectedLis = getSelectedListItems();
    exec('fontName', font);
    for (const li of affectedLis) {
      if (rt.contains(li)) li.style.fontFamily = font;
    }
    if (affectedLis.length && onEditCb) onEditCb();
  }

  function setFontSize(px) {
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      return applyToRichMultiRanges(() => setFontSize(px));
    }
    restoreSelection();
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return false;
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
    if (onEditCb) onEditCb();
    return true;
  }

  function toggleInlineCode() {
    restoreSelection();
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount) return;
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
    if (onEditCb) onEditCb();
  }

  function insertChecklistItem() {
    if (!rt) return;
    restoreSelection();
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
    if (!isApplyingRichMulti && getMultiSelections().length > 0) {
      applyToRichMultiRanges(() => clearFormatting());
      return;
    }
    restoreSelection();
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
        }
      }
    } catch {}
    normalizeDefaultColors(rt);
    if (onEditCb) onEditCb();
    notifyFormatState();
  }

  /** Delete current line / block in Rich Text — Ctrl+D */
  function deleteLine() {
    if (!rt) return;
    restoreSelection();
    const sel = global.getSelection();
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

    const block = (node.nodeType === 1 ? node : node.parentElement)?.closest('.rt-todo, li, p, h1, h2, h3, blockquote') || findDirectBlockInRt(node);
    if (block && block !== rt && rt.contains(block)) {
      const next = block.nextElementSibling || block.previousElementSibling;
      block.remove();
      if (next && rt.contains(next)) {
        const target = next.classList.contains('rt-todo') ? getTodoSpan(next) : next;
        placeCaretInElement(target, false);
      } else {
        rt.focus();
      }
      if (onEditCb) onEditCb();
      notifyFormatState();
      return;
    }

    // Raw text node directly inside #rt: remove that line
    if (node.nodeType === Node.TEXT_NODE && node.parentNode === rt) {
      const next = node.nextSibling;
      node.remove();
      if (next && next.nodeName === 'BR') next.remove();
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
      block: 'p'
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
    // After Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z native Undo/Redo in Rich Text, scroll caret cleanly into view!
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'z' || k === 'y') {
        requestAnimationFrame(scrollCaretIntoView);
      }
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
      if (e.key === 'Tab' && table) {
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
    if (e.key === 'Tab') {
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
