'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  let ed = null;
  let hl = null;
  let hlInner = null;
  let wrapEl = null;
  let gutterEl = null;
  let gutterInner = null;
  let activeLineEl = null;
  let mirrorEl = null;
  let opts = {};

  // Performance & viewport virtualization state
  let paintRaf = 0;
  let paintTimer = 0;
  let pendingPaintArgs = null;
  let scrollRaf = 0;
  let lastOverlayMode = false;

  // Cached line geometry for O(1) cursor/gutter updates (zero substring allocations on keystroke!)
  let cachedText = '';
  let cachedLineStarts = [0];
  let cachedLineCount = 1;
  let lastOverlayLineCount = -1;
  let cachedWrapHeights = null;
  let cachedWrapTops = null;
  let cachedWrapHeightsExact = true;
  let cachedWrapWidth = -1;
  let cachedCharWidth = 0;
  let cachedFontKey = '';
  let cachedLineHeight = 0;
  let cachedPadTop = 0;
  let cachedClientHeight = 700;
  let cachedClientWidth = 900;
  let cachedScrollTop = 0;
  let cachedScrollLeft = 0;
  let cachedEdRect = { left: 60, top: 84, right: 960, bottom: 784 };
  let lastSbWidth = -1;
  let lastSbHeight = -1;
  let lastGutterElWidth = -1;
  let renderedStartY = 0;
  let gutterStartY = 0;
  let lastRenderedGutterSig = '';
  let lastRenderedWindowSig = '';

  // Fast per-tab delta Undo/Redo history (instant even on multi-MB files & survives tab switches!)
  const tabHistories = new Map();
  let activeTabId = '__default__';
  let isApplyingHistory = false;
  let pendingBeforeInput = null;
  let isTripleClickSelecting = false;
  let edMouseDownX = 0;
  let edMouseDownY = 0;
  let isPointerDragging = false;
  let isGutterDragging = false;
  let edDragAnchorStart = -1;
  let edDragAnchorEnd = -1;
  let edDragAnchorCaptured = false;
  let edDragInGutter = false;
  let gutterAnchorLine = -1;
  let lineSelAnchor = -1;
  let lineSelFocus = -1;
  let multiRanges = [];
  let pendingMultiSelectAdd = false;
  let activeFindScope = null;
  let wordHighlights = [];
  let wordHighlightCurIdx = -1;
  let sqlPairHighlights = [];

  // v1.0.4: Read-Only Lock, Line Bookmarks, Column/Box Selection, and Lossless Code/Block Folding
  let isReadOnly = false;
  const tabBookmarks = new Map(); // tabId -> Set<lineIdx>
  const tabFolds = new Map();     // tabId -> Map<foldId, { hiddenBody, hiddenLineCount }>
  let foldSeq = 1;
  let colSel = null;              // { anchorLine, anchorCol, focusLine, focusCol }
  let isColDragging = false;

  const FOLD_SENTINEL_RE = /  ⋯ \[\+\d+ lines\]\u2060([\u2061\u2062]+)\u2063/g;
  const FOLD_SENTINEL_ONE = /  ⋯ \[\+\d+ lines\]\u2060([\u2061\u2062]+)\u2063/;

  function encodeFoldId(id) {
    return Number(id)
      .toString(2)
      .replace(/0/g, '\u2061')
      .replace(/1/g, '\u2062');
  }

  function decodeFoldId(bits) {
    return parseInt(String(bits).replace(/\u2061/g, '0').replace(/\u2062/g, '1'), 2);
  }

  function getBookmarkSet(tabId = activeTabId) {
    let s = tabBookmarks.get(tabId);
    if (!s) {
      s = new Set();
      tabBookmarks.set(tabId, s);
    }
    return s;
  }

  function getFoldMap(tabId = activeTabId) {
    let m = tabFolds.get(tabId);
    if (!m) {
      m = new Map();
      tabFolds.set(tabId, m);
    }
    return m;
  }

  function setReadOnly(flag) {
    isReadOnly = Boolean(flag);
    if (ed) ed.readOnly = isReadOnly;
    if (wrapEl) wrapEl.classList.toggle('read-only', isReadOnly);
    if (isReadOnly) {
      colSel = null;
      isColDragging = false;
    }
  }

  function guardWritable() {
    if (!isReadOnly) return true;
    if (typeof opts.onReadOnlyBlocked === 'function') opts.onReadOnlyBlocked();
    return false;
  }

  function unfoldString(str, tabId = activeTabId) {
    const raw = typeof str === 'string' ? str : '';
    if (!raw || raw.indexOf('\u2060') === -1) return raw;
    const fMap = tabFolds.get(tabId);
    if (!fMap || !fMap.size) return raw.replace(FOLD_SENTINEL_RE, '');
    let out = raw;
    let guard = 0;
    while (out.indexOf('\u2060') !== -1 && guard++ < 32) {
      let replaced = false;
      out = out.replace(FOLD_SENTINEL_RE, (full, bits) => {
        const id = decodeFoldId(bits);
        const rec = fMap.get(id);
        if (rec) {
          replaced = true;
          return '\n' + rec.hiddenBody;
        }
        return '';
      });
      if (!replaced) break;
    }
    return out;
  }

  function getUnfoldedValue() {
    if (!ed) return '';
    return unfoldString(ed.value, activeTabId);
  }

  function hasActiveFolds(tabId = activeTabId) {
    const fMap = tabFolds.get(tabId);
    return Boolean(fMap && fMap.size > 0 && ed && ed.value.indexOf('\u2060') !== -1);
  }

  const VIEWPORT_THRESHOLD_LINES = 200;
  const LARGE_FILE_CHARS = 35000;
  const HUGE_LAYOUT_GUARD_CHARS = 400000;
  const WRAP_MEASURE_MAX_LINES = 15000;
  const WRAP_MEASURE_MAX_CHARS = 800000;
  const WRAP_MEASURE_MAX_LONG_LINES = 3500;
  const SINGLE_LINE_OVERLAY_MAX_CHARS = 350000;
  const BUFFER_LINES = 35;
  const MAX_UNDO_ENTRIES = 250;
  const MAX_UNDO_BYTES = 30000000;
  const COALESCE_MS = 450;

  function getHistory(tabId = activeTabId) {
    let h = tabHistories.get(tabId);
    if (!h) {
      h = {
        undo: [],
        redo: [],
        lastVal: ed ? ed.value : '',
        lastSelStart: ed ? ed.selectionStart || 0 : 0,
        lastSelEnd: ed ? ed.selectionEnd || 0 : 0,
        totalBytes: 0
      };
      tabHistories.set(tabId, h);
    }
    return h;
  }

  function trimHistoryBytes(h) {
    while (h.undo.length > MAX_UNDO_ENTRIES || (h.undo.length > 8 && h.totalBytes > MAX_UNDO_BYTES)) {
      const dropped = h.undo.shift();
      if (dropped) h.totalBytes -= (dropped.oldText.length + dropped.newText.length);
    }
    if (h.totalBytes < 0) h.totalBytes = 0;
  }

  function pushUndoEntry(h, start, oldText, newText, selBefore, selAfter, allowCoalesce) {
    if (oldText === newText) return;
    const now = Date.now();
    const prev = h.undo.length ? h.undo[h.undo.length - 1] : null;
    if (allowCoalesce && prev && now - prev.ts <= COALESCE_MS) {
      // Coalesce consecutive single-character typing on the same line
      if (
        prev.oldText === '' &&
        oldText === '' &&
        newText.length === 1 &&
        newText !== '\n' &&
        prev.newText.length < 64 &&
        prev.start + prev.newText.length === start &&
        !(prev.newText.endsWith(' ') && newText !== ' ')
      ) {
        prev.newText += newText;
        prev.selAfter = selAfter;
        prev.ts = now;
        h.totalBytes += newText.length;
        h.redo.length = 0;
        return;
      }
      // Coalesce consecutive single-character backspaces
      if (
        prev.newText === '' &&
        newText === '' &&
        oldText.length === 1 &&
        oldText !== '\n' &&
        prev.oldText.length < 64 &&
        start + 1 === prev.start
      ) {
        prev.start = start;
        prev.oldText = oldText + prev.oldText;
        prev.selAfter = selAfter;
        prev.ts = now;
        h.totalBytes += oldText.length;
        h.redo.length = 0;
        return;
      }
    }
    h.undo.push({
      start,
      oldText,
      newText,
      selBefore,
      selAfter,
      ts: now
    });
    h.totalBytes += oldText.length + newText.length;
    h.redo.length = 0;
    trimHistoryBytes(h);
  }

  function computeMinimalDelta(oldStr, newStr, hint) {
    const oldLen = oldStr.length;
    const newLen = newStr.length;

    // O(edit size) fast path using beforeinput selection bounds (instant on 10MB files!)
    if (hint && typeof hint.start === 'number' && typeof hint.end === 'number') {
      const hs = Math.max(0, Math.min(hint.start, oldLen));
      const he = Math.max(hs, Math.min(hint.end, oldLen));
      const diff = newLen - oldLen;
      const it = hint.inputType || '';

      if (it === 'deleteContentBackward' && hs === he && diff < 0) {
        const delStart = Math.max(0, hs + diff);
        const delEnd = hs;
        if (
          (delStart === 0 || oldStr.charCodeAt(delStart - 1) === newStr.charCodeAt(delStart - 1)) &&
          (delEnd === oldLen || oldStr.charCodeAt(delEnd) === newStr.charCodeAt(delStart))
        ) {
          return { start: delStart, oldText: oldStr.slice(delStart, delEnd), newText: '' };
        }
      } else if (it === 'deleteContentForward' && hs === he && diff < 0) {
        const delEnd = Math.min(oldLen, hs - diff);
        if (
          (hs === 0 || oldStr.charCodeAt(hs - 1) === newStr.charCodeAt(hs - 1)) &&
          (delEnd === oldLen || oldStr.charCodeAt(delEnd) === newStr.charCodeAt(hs))
        ) {
          return { start: hs, oldText: oldStr.slice(hs, delEnd), newText: '' };
        }
      } else {
        const insLen = diff + (he - hs);
        if (insLen >= 0 && hs + insLen <= newLen) {
          const leftOk = hs === 0 || oldStr.charCodeAt(hs - 1) === newStr.charCodeAt(hs - 1);
          const rightOk = he === oldLen || oldStr.charCodeAt(he) === newStr.charCodeAt(hs + insLen);
          const tailOk = oldLen - he === 0 || oldStr.charCodeAt(oldLen - 1) === newStr.charCodeAt(newLen - 1);
          if (leftOk && rightOk && tailOk) {
            return {
              start: hs,
              oldText: oldStr.slice(hs, he),
              newText: newStr.slice(hs, hs + insLen)
            };
          }
        }
      }
    }

    // Exact common-prefix / common-suffix fallback
    let start = 0;
    const minLen = Math.min(oldLen, newLen);
    while (start < minLen && oldStr.charCodeAt(start) === newStr.charCodeAt(start)) start++;
    let oldEnd = oldLen;
    let newEnd = newLen;
    while (oldEnd > start && newEnd > start && oldStr.charCodeAt(oldEnd - 1) === newStr.charCodeAt(newEnd - 1)) {
      oldEnd--;
      newEnd--;
    }
    return {
      start,
      oldText: oldStr.slice(start, oldEnd),
      newText: newStr.slice(start, newEnd)
    };
  }

  function recordNativeInput() {
    if (!ed || isApplyingHistory) return;
    const h = getHistory();
    const curVal = ed.value;
    if (curVal === h.lastVal) {
      pendingBeforeInput = null;
      return;
    }
    const hint = pendingBeforeInput;
    pendingBeforeInput = null;
    const delta = computeMinimalDelta(h.lastVal, curVal, hint);
    const selBefore = hint ? [hint.start, hint.end] : [h.lastSelStart, h.lastSelEnd];
    const selAfter = [ed.selectionStart || 0, ed.selectionEnd || 0];
    pushUndoEntry(h, delta.start, delta.oldText, delta.newText, selBefore, selAfter, true);
    h.lastVal = curVal;
    h.lastSelStart = selAfter[0];
    h.lastSelEnd = selAfter[1];
  }

  function setActiveTab(tabId, content, selStart = 0, selEnd = 0, scrollTop = 0) {
    activeTabId = tabId || '__default__';
    multiRanges = [];
    pendingMultiSelectAdd = false;
    colSel = null;
    isColDragging = false;
    wordHighlights = [];
    wordHighlightCurIdx = -1;
    // Clear any stale fold map for newly loaded unfolded content
    tabFolds.delete(activeTabId);
    const text = typeof content === 'string' ? content : '';
    cachedScrollTop = scrollTop || 0;
    cachedScrollLeft = 0;
    if (ed) {
      isApplyingHistory = true;
      ed.value = text;
      const maxPos = text.length;
      const s = Math.max(0, Math.min(selStart || 0, maxPos));
      const e = Math.max(s, Math.min(selEnd || s, maxPos));
      ed.setSelectionRange(s, e);
      if (scrollTop > 0) {
        requestAnimationFrame(() => {
          if (ed) ed.scrollTop = scrollTop;
        });
      }
      isApplyingHistory = false;
      const h = getHistory(activeTabId);
      if (h.lastVal !== text) {
        h.undo.length = 0;
        h.redo.length = 0;
        h.totalBytes = 0;
        h.lastVal = text;
      }
      h.lastSelStart = s;
      h.lastSelEnd = e;
    }
  }

  function syncTabContentExternal(content) {
    const text = typeof content === 'string' ? content : '';
    const h = getHistory();
    if (h.lastVal !== text) {
      const sel = ed ? [ed.selectionStart || 0, ed.selectionEnd || 0] : [0, 0];
      const delta = computeMinimalDelta(h.lastVal, text, null);
      pushUndoEntry(h, delta.start, delta.oldText, delta.newText, [h.lastSelStart, h.lastSelEnd], sel, false);
      h.lastVal = text;
      h.lastSelStart = sel[0];
      h.lastSelEnd = sel[1];
    }
  }

  function clearTabHistory(tabId) {
    if (tabId) {
      tabHistories.delete(tabId);
      tabBookmarks.delete(tabId);
      tabFolds.delete(tabId);
    }
  }

  function applyHistoryEntry(entry, isUndo) {
    if (!ed || !entry) return false;
    const h = getHistory();
    const curVal = ed.value;
    const replaceStart = Math.max(0, Math.min(entry.start, curVal.length));
    const expectedOld = isUndo ? entry.newText : entry.oldText;
    const nextText = isUndo ? entry.oldText : entry.newText;
    const replaceEnd = replaceStart + expectedOld.length;
    const targetSel = isUndo ? entry.selBefore : entry.selAfter;

    isApplyingHistory = true;
    try {
      const isHugeDoc = curVal.length > HUGE_LAYOUT_GUARD_CHARS || nextText.length > HUGE_LAYOUT_GUARD_CHARS;
      if (document.activeElement !== ed) {
        if (isHugeDoc) requestAnimationFrame(() => ed && ed.focus({ preventScroll: true }));
        else ed.focus({ preventScroll: true });
      }
      if (replaceStart === 0 && replaceEnd === curVal.length) {
        ed.value = nextText;
      } else if (replaceEnd <= curVal.length) {
        ed.setRangeText(nextText, replaceStart, replaceEnd, 'preserve');
      } else {
        ed.value = curVal.slice(0, replaceStart) + nextText + curVal.slice(Math.min(replaceEnd, curVal.length));
      }
      const maxPos = ed.value.length;
      const restoredEnd = Math.min(maxPos, replaceStart + nextText.length);
      let s = Math.max(0, Math.min(targetSel[0] || 0, maxPos));
      let e = Math.max(s, Math.min(targetSel[1] || 0, maxPos));
      // Guarantee caret/focus lands on the actual undone/redone location (never stranded at an unrelated line!)
      if (s < replaceStart || s > restoredEnd || e < replaceStart || e > restoredEnd) {
        s = restoredEnd;
        e = restoredEnd;
      }
      ed.setSelectionRange(s, e);
      h.lastVal = ed.value;
      h.lastSelStart = s;
      h.lastSelEnd = e;
      cachedWrapHeights = null;
      cachedWrapTops = null;
      cachedWrapWidth = -1;
      lastRenderedGutterSig = '';
      lastRenderedWindowSig = '';
      rebuildLineIndex(ed.value);
      scrollOffsetIntoViewForHistory(e, maxPos > HUGE_LAYOUT_GUARD_CHARS);
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    } finally {
      isApplyingHistory = false;
    }
    updateCursorVisuals();
    if (typeof opts.onSelectionChange === 'function') opts.onSelectionChange();
    return true;
  }

  function undo() {
    if (!ed || !guardWritable()) return false;
    const h = getHistory();
    if (!h.undo.length) return false;
    const entry = h.undo.pop();
    h.totalBytes = Math.max(0, h.totalBytes - (entry.oldText.length + entry.newText.length));
    h.redo.push(entry);
    return applyHistoryEntry(entry, true);
  }

  function redo() {
    if (!ed || !guardWritable()) return false;
    const h = getHistory();
    if (!h.redo.length) return false;
    const entry = h.redo.pop();
    h.undo.push(entry);
    h.totalBytes += entry.oldText.length + entry.newText.length;
    return applyHistoryEntry(entry, false);
  }

  function init(elements, callbacks) {
    ed = elements.ed;
    hl = elements.hl;
    hlInner = elements.hlInner;
    wrapEl = elements.wrapEl;
    gutterEl = elements.gutterEl;
    gutterInner = elements.gutterInner;
    activeLineEl = elements.activeLineEl;
    opts = callbacks || {};

    ed.addEventListener('beforeinput', (e) => {
      if (isApplyingHistory) return;
      pendingBeforeInput = {
        start: ed.selectionStart || 0,
        end: ed.selectionEnd || 0,
        inputType: e.inputType || ''
      };
    });
    ed.addEventListener('input', recordNativeInput);
    ed.addEventListener('scroll', onScroll, { passive: true });
    ed.addEventListener('keydown', onKeyDown);
    ed.addEventListener('keyup', () => {
      const h = getHistory();
      h.lastSelStart = ed.selectionStart || 0;
      h.lastSelEnd = ed.selectionEnd || 0;
      updateCursorVisuals();
    });

    // Issue 10: Triple-click selects whole line cleanly WITHOUT trailing \n
    const trimTrailingNewline = () => {
      if (!ed) return;
      const s = ed.selectionStart;
      const end = ed.selectionEnd;
      if (end > s && ed.value.charCodeAt(end - 1) === 10) {
        ed.setSelectionRange(s, end - 1);
        updateCursorVisuals();
        if (typeof opts.onSelectionChange === 'function') opts.onSelectionChange();
      }
    };

    const captureEdDragAnchor = () => {
      if (!isPointerDragging || edDragAnchorCaptured || !ed) return;
      edDragAnchorStart = ed.selectionStart || 0;
      edDragAnchorEnd = ed.selectionEnd || 0;
      edDragAnchorCaptured = true;
    };

    const getLineFromClientY = (clientY) => {
      rebuildLineIndex(ed.value);
      const rect = ed.getBoundingClientRect();
      const lh = getLineHeightPx();
      const padTop = getPaddingTopPx();
      const isWrap = Boolean(wrapEl && wrapEl.classList.contains('word-wrap'));
      if (isWrap && !cachedWrapTops) {
        computeWrappedHeightsIfNeeded();
      }
      const y = clientY - rect.top + ed.scrollTop - padTop;
      if (y < 0) return { line: 0, belowEnd: false };
      if (isWrap && cachedWrapTops && cachedWrapHeights) {
        const lastIdx = cachedLineCount - 1;
        const totalH = cachedWrapTops[lastIdx] + cachedWrapHeights[lastIdx];
        if (y >= totalH) return { line: lastIdx, belowEnd: true };
        return { line: findWrapLineAtY(y), belowEnd: false };
      }
      const totalH = cachedLineCount * lh;
      if (y >= totalH) return { line: cachedLineCount - 1, belowEnd: true };
      return { line: Math.max(0, Math.min(Math.floor(y / lh), cachedLineCount - 1)), belowEnd: false };
    };

    const applyGutterLineSelection = (targetLine) => {
      if (!ed || gutterAnchorLine < 0) return;
      rebuildLineIndex(ed.value);
      const clampedAnchor = Math.max(0, Math.min(gutterAnchorLine, cachedLineCount - 1));
      const clampedTarget = Math.max(0, Math.min(targetLine, cachedLineCount - 1));
      const fromLine = Math.min(clampedAnchor, clampedTarget);
      const toLine = Math.max(clampedAnchor, clampedTarget);
      const s = cachedLineStarts[fromLine];
      const end = toLine + 1 < cachedLineCount ? cachedLineStarts[toLine + 1] - 1 : ed.value.length;
      const dir = clampedTarget < clampedAnchor ? 'backward' : 'forward';
      ed.focus();
      ed.setSelectionRange(s, end, dir);
      updateCursorVisuals();
      if (typeof opts.onSelectionChange === 'function') opts.onSelectionChange();
    };

    document.addEventListener('selectionchange', () => {
      if (isPointerDragging && !edDragAnchorCaptured && document.activeElement === ed) {
        captureEdDragAnchor();
      }
    });

    ed.addEventListener('mousedown', (e) => {
      edMouseDownX = e.clientX;
      edMouseDownY = e.clientY;
      isPointerDragging = e.button === 0;
      isGutterDragging = false;
      edDragInGutter = false;
      lineSelAnchor = -1;
      lineSelFocus = -1;

      if (isPointerDragging) {
        if (gutterEl) gutterEl.classList.add('ed-dragging');
        if (e.shiftKey) {
          const anc = ed.selectionDirection === 'backward' ? (ed.selectionEnd || 0) : (ed.selectionStart || 0);
          edDragAnchorStart = anc;
          edDragAnchorEnd = anc;
          edDragAnchorCaptured = true;
        } else {
          edDragAnchorStart = -1;
          edDragAnchorEnd = -1;
          edDragAnchorCaptured = false;
          requestAnimationFrame(captureEdDragAnchor);
        }
      }

      // Alt+Drag: Column / Box Selection!
      if (e.button === 0 && e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        ed.focus();
        const pt = getLineColFromClientPoint(e.clientX, e.clientY);
        colSel = { anchorLine: pt.line, anchorCol: pt.col, focusLine: pt.line, focusCol: pt.col };
        isColDragging = true;
        isTripleClickSelecting = false;
        pendingMultiSelectAdd = false;
        multiRanges = [];
        repaintWithMulti();
        return;
      }

      if (colSel) {
        clearColumnSelection();
      }

      const multiEnabled = typeof opts.getMultiWordSelect === 'function' && opts.getMultiWordSelect();
      if (multiEnabled && (e.ctrlKey || e.metaKey) && !e.altKey) {
        // Preserve any existing single selection before browser moves caret on Ctrl+Click
        const curS = ed.selectionStart || 0;
        const curE = ed.selectionEnd || 0;
        if (curE > curS) {
          addOrToggleMultiRange(curS, curE, false);
        }
        pendingMultiSelectAdd = true;
        isTripleClickSelecting = false;
        return;
      }
      pendingMultiSelectAdd = false;
      if (multiRanges.length) {
        clearMultiSelections();
      }
      isTripleClickSelecting = e.detail === 3 && e.button === 0;
      if (isTripleClickSelecting) {
        queueMicrotask(() => {
          if (isTripleClickSelecting) trimTrailingNewline();
        });
      }
    });

    global.addEventListener('mousemove', (e) => {
      if (!ed) return;
      if ((isPointerDragging || isGutterDragging || isColDragging) && e.buttons === 0) {
        finalizePointerUp(e);
        return;
      }
      if (isColDragging && colSel) {
        const pt = getLineColFromClientPoint(e.clientX, e.clientY);
        if (pt.line !== colSel.focusLine || pt.col !== colSel.focusCol) {
          colSel.focusLine = pt.line;
          colSel.focusCol = pt.col;
          repaintWithMulti();
        }
        return;
      }
      if (isGutterDragging) {
        e.preventDefault();
        const edRect = ed.getBoundingClientRect();
        if (e.clientY < edRect.top) {
          ed.scrollTop = Math.max(0, ed.scrollTop - getLineHeightPx());
        } else if (e.clientY > edRect.bottom) {
          ed.scrollTop = Math.min(ed.scrollHeight, ed.scrollTop + getLineHeightPx());
        }
        const hit = getLineFromClientY(e.clientY);
        applyGutterLineSelection(hit.line);
        return;
      }
      if (!isPointerDragging || pendingMultiSelectAdd) return;

      // Capture exact mousedown anchor right before Blink processes the first drag move
      if (!edDragAnchorCaptured) {
        captureEdDragAnchor();
      }

      const edRect = ed.getBoundingClientRect();
      // When pointer moves leftward over line numbers gutter (or sidebar), clamp cleanly to column 0 of the line at clientY
      // so Chromium's out-of-bounds textarea drag hit-test never jumps selection to offset 0 or corrupts the range!
      if (e.clientX <= edRect.left + 2) {
        e.preventDefault();
        edDragInGutter = true;
        if (e.clientY < edRect.top) {
          ed.scrollTop = Math.max(0, ed.scrollTop - getLineHeightPx());
        } else if (e.clientY > edRect.bottom) {
          ed.scrollTop = Math.min(ed.scrollHeight, ed.scrollTop + getLineHeightPx());
        }
        if (ed.scrollLeft > 0) {
          ed.scrollLeft = 0;
        }
        const hit = getLineFromClientY(e.clientY);
        const targetOffset = hit.belowEnd ? ed.value.length : (cachedLineStarts[hit.line] || 0);
        const ancS = edDragAnchorStart >= 0 ? edDragAnchorStart : (ed.selectionStart || 0);
        const ancE = edDragAnchorEnd >= 0 ? edDragAnchorEnd : (ed.selectionEnd || 0);
        if (targetOffset < ancS) {
          ed.setSelectionRange(targetOffset, ancE, 'backward');
        } else if (targetOffset > ancE) {
          ed.setSelectionRange(ancS, targetOffset, 'forward');
        } else {
          ed.setSelectionRange(ancS, ancE, 'forward');
        }
        updateCursorVisuals();
        if (typeof opts.onSelectionChange === 'function') opts.onSelectionChange();
      } else {
        edDragInGutter = false;
      }
    }, true);

    const finalizePointerUp = (e) => {
      if (gutterEl) gutterEl.classList.remove('ed-dragging');
      if (isGutterDragging) {
        isGutterDragging = false;
        if (ed) {
          const h = getHistory();
          h.lastSelStart = ed.selectionStart || 0;
          h.lastSelEnd = ed.selectionEnd || 0;
        }
        return;
      }
      if (isColDragging) {
        isColDragging = false;
        isPointerDragging = false;
        edDragAnchorCaptured = false;
        edDragInGutter = false;
        if (colSel && colSel.anchorLine === colSel.focusLine && colSel.anchorCol === colSel.focusCol) {
          const lineStart = cachedLineStarts[Math.min(colSel.anchorLine, cachedLineCount - 1)] || 0;
          const lineLen = getLineLength(Math.min(colSel.anchorLine, cachedLineCount - 1));
          const pos = lineStart + Math.min(colSel.anchorCol, lineLen);
          colSel = null;
          ed.setSelectionRange(pos, pos);
          repaintWithMulti();
        }
        return;
      }
      if (!isPointerDragging && !pendingMultiSelectAdd && !isTripleClickSelecting) return;
      isPointerDragging = false;
      edDragAnchorCaptured = false;
      edDragInGutter = false;
      const moved = e ? Math.hypot((e.clientX || 0) - edMouseDownX, (e.clientY || 0) - edMouseDownY) : 999;

      if (pendingMultiSelectAdd) {
        pendingMultiSelectAdd = false;
        const s = ed.selectionStart || 0;
        const end = ed.selectionEnd || 0;
        if (end > s) {
          addOrToggleMultiRange(s, end, true);
        } else {
          const wb = getWordBoundsAt(ed.value, s);
          if (wb) addOrToggleMultiRange(wb.start, wb.end, true);
        }
        const h = getHistory();
        h.lastSelStart = ed.selectionStart || 0;
        h.lastSelEnd = ed.selectionEnd || 0;
        return;
      }
      if ((e && e.detail === 3 && moved < 5) || (isTripleClickSelecting && moved < 5)) {
        isTripleClickSelecting = false;
        trimTrailingNewline();
      } else {
        isTripleClickSelecting = false;
      }
      if (ed) {
        const h = getHistory();
        h.lastSelStart = ed.selectionStart || 0;
        h.lastSelEnd = ed.selectionEnd || 0;
      }
    };

    // Always clean up drag/triple-click/multi-select flags even when mouse is released outside #ed!
    global.addEventListener('mouseup', finalizePointerUp);
    global.addEventListener('blur', () => {
      if (gutterEl) gutterEl.classList.remove('ed-dragging');
      isPointerDragging = false;
      isGutterDragging = false;
      edDragAnchorCaptured = false;
      edDragInGutter = false;
      isTripleClickSelecting = false;
      pendingMultiSelectAdd = false;
      isColDragging = false;
    });

    ed.addEventListener('copy', (e) => {
      const cd = e.clipboardData || global.clipboardData;
      if (!cd) return;
      if (colSel) {
        e.preventDefault();
        cd.setData('text/plain', getColumnSelectedText());
        return;
      }
      if (multiRanges.length) {
        e.preventDefault();
        cd.setData('text/plain', unfoldString(getMultiSelectionJoinedText()));
        return;
      }
      // If normal selection contains a folded block marker, transparently copy the unfolded original text!
      const s = ed.selectionStart || 0;
      const end = ed.selectionEnd || 0;
      if (end > s) {
        const raw = ed.value.slice(s, end);
        if (raw.indexOf('\u2060') !== -1) {
          e.preventDefault();
          cd.setData('text/plain', unfoldString(raw));
        }
      }
    });

    ed.addEventListener('cut', (e) => {
      if (!guardWritable()) {
        e.preventDefault();
        return;
      }
      const cd = e.clipboardData || global.clipboardData;
      if (!cd) return;
      if (colSel) {
        e.preventDefault();
        cd.setData('text/plain', getColumnSelectedText());
        applyColumnTextEdit('', 'replace');
        return;
      }
      if (!multiRanges.length) return;
      e.preventDefault();
      cd.setData('text/plain', unfoldString(getMultiSelectionJoinedText()));
      transformMultiRanges(() => '');
      clearMultiSelections();
    });

    ed.addEventListener('click', (e) => {
      const multiEnabled = typeof opts.getMultiWordSelect === 'function' && opts.getMultiWordSelect();
      // Ctrl+Click on URLs opens them in default browser (skip if user just added a multi-word selection!)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && !multiEnabled) {
        const url = getUrlAtCursor();
        if (url) {
          e.preventDefault();
          if (global.api && global.api.openExternal) global.api.openExternal(url);
          else global.open(url, '_blank', 'noopener');
          return;
        }
      }
      updateCursorVisuals();
    });
    ed.addEventListener('select', updateCursorVisuals);

    // Clipboard paste: Read-only guard, Column-Selection paste, Markdown image paste, and URL fallback
    ed.addEventListener('paste', (e) => {
      if (!guardWritable()) {
        e.preventDefault();
        return;
      }
      const cd = e.clipboardData || global.clipboardData;
      if (!cd) return;

      // Markdown Clipboard Image Paste
      const curType = typeof opts.getType === 'function' ? opts.getType() : 'plain';
      if (curType === 'md' && typeof opts.onPasteImage === 'function' && cd.items && cd.items.length) {
        for (let i = 0; i < cd.items.length; i++) {
          const item = cd.items[i];
          if (item && item.type && item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              opts.onPasteImage(file);
              return;
            }
          }
        }
      }

      const plain = cd.getData('text/plain');
      if (colSel && plain) {
        e.preventDefault();
        applyColumnPaste(plain);
        return;
      }
      if (!plain) {
        const uriList = (cd.getData('text/uri-list') || '')
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('#'))
          .join('\n');
        if (uriList) {
          e.preventDefault();
          const s = ed.selectionStart || 0;
          const end = ed.selectionEnd || 0;
          replaceRange(s, end, uriList, s + uriList.length, s + uriList.length);
        }
      }
    });

    // Click line number in gutter to select line, Ctrl+Click for Bookmark, or click Fold chevron!
    if (gutterEl) {
      gutterEl.addEventListener('mousedown', (e) => {
        const foldBtn = e.target.closest('.gutter-fold-btn');
        if (foldBtn && ed) {
          e.preventDefault();
          e.stopPropagation();
          const lineIdx = Number(foldBtn.dataset.ln);
          if (!Number.isNaN(lineIdx)) {
            if (foldBtn.classList.contains('folded')) unfoldLine(lineIdx);
            else foldLine(lineIdx);
          }
          return;
        }
        const lnEl = e.target.closest('.gutter-ln');
        if (!lnEl || !ed) {
          if (e.button === 0) e.preventDefault();
          return;
        }
        e.preventDefault();
        rebuildLineIndex(ed.value);
        const lineIdx = Number(lnEl.dataset.ln);
        if (Number.isNaN(lineIdx) || lineIdx < 0 || lineIdx >= cachedLineCount) return;

        // Ctrl+Click or Middle-Click toggles Line Bookmark!
        if (e.ctrlKey || e.metaKey || e.button === 1) {
          toggleBookmark(lineIdx);
          return;
        }

        if (!(e.shiftKey && gutterAnchorLine >= 0 && gutterAnchorLine < cachedLineCount)) {
          gutterAnchorLine = lineIdx;
        }
        isGutterDragging = e.button === 0;
        applyGutterLineSelection(lineIdx);
      });
    }

    if (typeof ResizeObserver !== 'undefined') {
      let resizeRaf = 0;
      const ro = new ResizeObserver((entries) => {
        if (entries && entries[0] && entries[0].contentRect) {
          cachedClientHeight = entries[0].contentRect.height || cachedClientHeight;
          cachedClientWidth = entries[0].contentRect.width || cachedClientWidth;
        }
        if (resizeRaf) cancelAnimationFrame(resizeRaf);
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = 0;
          syncOverlayBox();
          cachedClientHeight = ed.clientHeight || cachedClientHeight;
          cachedClientWidth = ed.clientWidth || cachedClientWidth;
          cachedWrapWidth = -1;
          cachedWrapHeights = null;
          cachedWrapTops = null;
          cachedLineHeight = 0;
          cachedPadTop = 0;
          lastRenderedGutterSig = '';
          lastRenderedWindowSig = '';
          if (pendingPaintArgs) {
            paintNow(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, true);
          } else {
            updateGutter(true);
            updateActiveLine();
          }
        });
      });
      ro.observe(ed);
    }
  }

  function rebuildLineIndex(val) {
    if (val === cachedText) return;
    cachedText = val;
    const starts = [0];
    let pos = 0;
    let idx;
    while ((idx = val.indexOf('\n', pos)) !== -1) {
      starts.push(idx + 1);
      pos = idx + 1;
    }
    cachedLineStarts = starts;
    cachedLineCount = starts.length;
    cachedWrapHeights = null;
    cachedWrapTops = null;
  }

  function getLineLength(i) {
    const start = cachedLineStarts[i];
    const end = i + 1 < cachedLineCount ? cachedLineStarts[i + 1] - 1 : cachedText.length;
    return Math.max(0, end - start);
  }

  /** Fast O(log N) binary search for line index at character offset (zero allocations!) */
  function getLineIndexAt(offset) {
    const starts = cachedLineStarts;
    let lo = 0;
    let hi = starts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid] <= offset) lo = mid + 1;
      else hi = mid - 1;
    }
    return Math.max(0, hi);
  }

  function lineStartOf(v, pos) {
    return pos > 0 ? v.lastIndexOf('\n', pos - 1) + 1 : 0;
  }

  function getUrlAtCursor() {
    if (!ed) return '';
    const v = ed.value;
    const pos = ed.selectionStart || 0;
    const ls = lineStartOf(v, pos);
    let le = v.indexOf('\n', pos);
    if (le < 0) le = v.length;
    const line = v.slice(ls, le);
    const col = pos - ls;
    const urlRe = /https?:\/\/[^\s<>"'`)\]]+/gi;
    let m;
    while ((m = urlRe.exec(line)) !== null) {
      if (col >= m.index && col <= m.index + m[0].length) {
        return m[0].replace(/[.,;:!?]+$/, '');
      }
    }
    return '';
  }

  function getLineCount() {
    if (!ed) return 1;
    rebuildLineIndex(ed.value);
    return cachedLineCount;
  }

  function getLineStart(lineIdx) {
    if (!ed) return 0;
    rebuildLineIndex(ed.value);
    const clamped = Math.max(0, Math.min(lineIdx, cachedLineCount - 1));
    return cachedLineStarts[clamped] || 0;
  }

  function getCursorLineCol() {
    if (!ed) return { line: 1, col: 1, lineCount: 1 };
    rebuildLineIndex(ed.value);
    const pos = ed.selectionStart || 0;
    const idx = getLineIndexAt(pos);
    return {
      line: idx + 1,
      col: pos - cachedLineStarts[idx] + 1,
      lineCount: cachedLineCount
    };
  }

  /**
   * Keep syntax overlay width & height 100% pixel-identical to textarea clientWidth/clientHeight
   * so wrapped lines never drift when vertical or horizontal scrollbars appear or resize.
   */
  function syncOverlayBox() {
    if (!ed || !hl) return;
    const sbWidth = Math.max(0, ed.offsetWidth - ed.clientWidth);
    const sbHeight = Math.max(0, ed.offsetHeight - ed.clientHeight);
    if (sbWidth !== lastSbWidth) {
      lastSbWidth = sbWidth;
      hl.style.right = sbWidth + 'px';
    }
    if (sbHeight !== lastSbHeight) {
      lastSbHeight = sbHeight;
      hl.style.bottom = sbHeight + 'px';
    }
  }

  function syncGutterWidth(lineCount) {
    if (!gutterEl || gutterEl.classList.contains('hide')) return false;
    const foldingOn = typeof opts.getCodeFolding === 'function' ? opts.getCodeFolding() : true;
    const digits = Math.max(2, String(lineCount).length);
    const desiredW = Math.round(Math.max(40, digits * 8.5 + (foldingOn ? 32 : 20)));
    if (desiredW !== lastGutterElWidth) {
      lastGutterElWidth = desiredW;
      gutterEl.style.width = desiredW + 'px';
      return true;
    }
    return false;
  }

  function getLineHeightPx(force = false) {
    if (!ed) return 25;
    if (!force && cachedLineHeight > 0) return cachedLineHeight;
    const cs = getComputedStyle(ed);
    const lh = parseFloat(cs.lineHeight);
    cachedLineHeight = !Number.isNaN(lh) && lh > 0 ? lh : parseFloat(cs.fontSize || '15') * 1.65;
    return cachedLineHeight;
  }

  function getPaddingTopPx(force = false) {
    if (!ed) return 10;
    if (!force && cachedPadTop > 0) return cachedPadTop;
    cachedPadTop = parseFloat(getComputedStyle(ed).paddingTop) || 10;
    return cachedPadTop;
  }

  function syncScrollFromDom() {
    if (!ed) return;
    cachedScrollTop = ed.scrollTop;
    cachedScrollLeft = ed.scrollLeft;
    cachedClientHeight = ed.clientHeight || cachedClientHeight;
    cachedClientWidth = ed.clientWidth || cachedClientWidth;
    const r = ed.getBoundingClientRect();
    if (r && r.width > 0) {
      cachedEdRect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }
  }

  function invalidateMetrics() {
    cachedLineHeight = 0;
    cachedPadTop = 0;
    cachedFontKey = '';
    cachedCharWidth = 0;
    cachedWrapWidth = -1;
    cachedWrapHeights = null;
    cachedWrapTops = null;
    cachedWrapHeightsExact = true;
    lastSbWidth = -1;
    lastSbHeight = -1;
    lastRenderedGutterSig = '';
    lastRenderedWindowSig = '';
    if (ed && ed.value.length <= HUGE_LAYOUT_GUARD_CHARS) {
      syncScrollFromDom();
    }
  }

  function ensureMirror() {
    if (mirrorEl) return mirrorEl;
    mirrorEl = document.createElement('div');
    mirrorEl.style.cssText =
      'position:fixed;top:-99999px;left:-99999px;visibility:hidden;pointer-events:none;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:break-word;box-sizing:border-box;letter-spacing:0;font-variant-ligatures:none;';
    document.body.appendChild(mirrorEl);
    return mirrorEl;
  }

  function measureCharWidth(cs) {
    const key = cs.fontFamily + '|' + cs.fontSize;
    if (key === cachedFontKey && cachedCharWidth > 0) return cachedCharWidth;
    const m = ensureMirror();
    m.style.fontFamily = cs.fontFamily;
    m.style.fontSize = cs.fontSize;
    m.style.lineHeight = cs.lineHeight;
    m.style.letterSpacing = cs.letterSpacing || '0px';
    m.style.width = 'auto';
    m.style.whiteSpace = 'pre';
    m.textContent = 'MMMMMMMMMM';
    const w = m.getBoundingClientRect().width / 10;
    m.style.whiteSpace = 'pre-wrap';
    cachedFontKey = key;
    cachedCharWidth = w > 2 ? w : parseFloat(cs.fontSize || '15') * 0.62;
    return cachedCharWidth;
  }

  /** Fast O(lineLen) word-wrap row estimator for mega files (>15,000 lines or >3,500 wrapped lines) */
  function estimateWrappedRowsForSlice(start, end, cols, tabSize) {
    const len = end - start;
    if (len <= 0) return 1;
    let rows = 1;
    let col = 0;
    let i = start;
    while (i < end) {
      const ch = cachedText.charCodeAt(i);
      if (ch === 9) {
        const step = tabSize - (col % tabSize);
        if (col + step > cols) { rows++; col = step; }
        else col += step;
        i++;
      } else if (ch === 32) {
        if (col + 1 > cols) { rows++; col = 1; }
        else col++;
        i++;
      } else {
        let wEnd = i + 1;
        while (wEnd < end) {
          const c = cachedText.charCodeAt(wEnd);
          if (c === 32 || c === 9) break;
          wEnd++;
        }
        const wLen = wEnd - i;
        if (col > 0 && col + wLen > cols) {
          rows++;
          col = 0;
        }
        if (wLen <= cols) {
          col += wLen;
        } else {
          const extraRows = Math.floor((wLen - 1) / cols);
          rows += extraRows;
          col = wLen - extraRows * cols;
        }
        i = wEnd;
      }
    }
    return rows;
  }

  function findWrapLineAtY(y) {
    const tops = cachedWrapTops;
    const heights = cachedWrapHeights;
    let lo = 0;
    let hi = cachedLineCount - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tops[mid] + heights[mid] < y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function computeWrappedHeightsIfNeeded() {
    const isWrap = wrapEl && wrapEl.classList.contains('word-wrap');
    if (!isWrap) {
      cachedWrapHeights = null;
      cachedWrapTops = null;
      cachedWrapHeightsExact = true;
      return false;
    }

    const isMegaFile = cachedText.length > HUGE_LAYOUT_GUARD_CHARS;
    const lh = isMegaFile && cachedLineHeight > 0 ? cachedLineHeight : getLineHeightPx();
    const cs = isMegaFile ? null : getComputedStyle(ed);
    const padL = cs ? (parseFloat(cs.paddingLeft) || 12) : 12;
    const padR = cs ? (parseFloat(cs.paddingRight) || 16) : 16;
    const clientW = isMegaFile ? (cachedClientWidth || 900) : (ed.clientWidth || cachedClientWidth || 900);
    if (!isMegaFile && clientW > 0) cachedClientWidth = clientW;
    const innerW = Math.max(40, clientW - padL - padR);
    if (cachedWrapHeights && cachedWrapTops && Math.abs(innerW - cachedWrapWidth) <= 0.5) {
      return true;
    }

    const cw = isMegaFile ? (cachedCharWidth || 9) : measureCharWidth(cs);
    const tabSize = cs ? Math.max(1, parseInt(cs.tabSize, 10) || 2) : 2;
    const cols = Math.max(8, Math.floor(innerW / cw));
    // Conservative threshold so lines containing tabs or wide glyphs are always measured accurately
    const safeCols = Math.max(6, Math.floor((innerW / cw) * 0.72));

    const heights = new Float32Array(cachedLineCount);
    heights.fill(lh);

    const canScanForDom =
      !isMegaFile &&
      cachedLineCount <= WRAP_MEASURE_MAX_LINES &&
      cachedText.length <= WRAP_MEASURE_MAX_CHARS;

    let usedExactDom = false;
    if (canScanForDom) {
      const longIndices = [];
      for (let i = 0; i < cachedLineCount; i++) {
        const len = getLineLength(i);
        if (len > safeCols) {
          longIndices.push(i);
        } else if (len > 0 && len * tabSize > safeCols) {
          const s = cachedLineStarts[i];
          const tabAt = cachedText.indexOf('\t', s);
          if (tabAt !== -1 && tabAt < s + len) {
            longIndices.push(i);
          }
        }
      }

      if (longIndices.length === 0) {
        usedExactDom = true;
      } else if (longIndices.length <= WRAP_MEASURE_MAX_LONG_LINES) {
        const m = ensureMirror();
        m.style.fontFamily = cs.fontFamily;
        m.style.fontSize = cs.fontSize;
        m.style.lineHeight = cs.lineHeight;
        m.style.tabSize = cs.tabSize;
        m.style.letterSpacing = cs.letterSpacing || '0px';
        m.style.fontVariantLigatures = cs.fontVariantLigatures || 'none';
        m.style.width = innerW + 'px';

        let mHtml = '';
        for (let k = 0; k < longIndices.length; k++) {
          const li = longIndices[k];
          const s = cachedLineStarts[li];
          const e = li + 1 < cachedLineCount ? cachedLineStarts[li + 1] - 1 : cachedText.length;
          mHtml += '<div>' + Glyph.Syntax.escHtml(cachedText.slice(s, e)) + '</div>';
        }
        m.innerHTML = mHtml;
        const children = m.children;
        for (let k = 0; k < longIndices.length; k++) {
          const rectH = children[k] ? children[k].getBoundingClientRect().height : lh;
          const rows = Math.max(1, Math.round(rectH / lh));
          heights[longIndices[k]] = rows * lh;
        }
        m.textContent = '';
        usedExactDom = true;
      }
    }

    if (!usedExactDom) {
      // Ultra-fast O(lines) arithmetic for multi-MB mega files (< 0.3ms for 60,000 lines, zero DOM reads!)
      if (isMegaFile) {
        for (let i = 0; i < cachedLineCount; i++) {
          const len = getLineLength(i);
          if (len > cols) heights[i] = Math.ceil(len / cols) * lh;
        }
      } else {
        for (let i = 0; i < cachedLineCount; i++) {
          const s = cachedLineStarts[i];
          const e = i + 1 < cachedLineCount ? cachedLineStarts[i + 1] - 1 : cachedText.length;
          if (e - s > safeCols) {
            heights[i] = estimateWrappedRowsForSlice(s, e, cols, tabSize) * lh;
          }
        }
      }
    }

    const tops = new Float32Array(cachedLineCount);
    let y = 0;
    for (let i = 0; i < cachedLineCount; i++) {
      tops[i] = y;
      y += heights[i];
    }

    cachedWrapHeights = heights;
    cachedWrapTops = tops;
    cachedWrapHeightsExact = usedExactDom;
    cachedWrapWidth = innerW;
    return true;
  }

  /* ========================================================================
     Line Bookmarks, Code/Block Folding & Column/Box Selection Helpers
     ======================================================================== */
  function getLineSlice(lineIdx) {
    if (lineIdx < 0 || lineIdx >= cachedLineCount) return '';
    const s = cachedLineStarts[lineIdx];
    const e = lineIdx + 1 < cachedLineCount ? cachedLineStarts[lineIdx + 1] - 1 : cachedText.length;
    return cachedText.slice(s, e);
  }

  function toggleBookmark(lineIdx) {
    if (!ed) return false;
    rebuildLineIndex(ed.value);
    const idx = typeof lineIdx === 'number' ? lineIdx : getLineIndexAt(ed.selectionStart || 0);
    if (idx < 0 || idx >= cachedLineCount) return false;
    const bm = getBookmarkSet();
    let added = false;
    if (bm.has(idx)) bm.delete(idx);
    else { bm.add(idx); added = true; }
    lastRenderedGutterSig = '';
    updateGutter(true);
    if (typeof opts.onBookmarksChange === 'function') opts.onBookmarksChange([...bm]);
    return added;
  }

  function getBookmarks() {
    if (!ed) return [];
    rebuildLineIndex(ed.value);
    const bm = getBookmarkSet();
    return [...bm].filter((n) => n >= 0 && n < cachedLineCount).sort((a, b) => a - b);
  }

  function clearBookmarks() {
    const bm = getBookmarkSet();
    if (!bm.size) return;
    bm.clear();
    lastRenderedGutterSig = '';
    updateGutter(true);
    if (typeof opts.onBookmarksChange === 'function') opts.onBookmarksChange([]);
  }

  function nextBookmark() {
    const list = getBookmarks();
    if (!list.length || !ed) return -1;
    const cur = getLineIndexAt(ed.selectionStart || 0);
    const target = list.find((n) => n > cur);
    const next = typeof target === 'number' ? target : list[0];
    jumpToLine(next + 1);
    return next + 1;
  }

  function prevBookmark() {
    const list = getBookmarks();
    if (!list.length || !ed) return -1;
    const cur = getLineIndexAt(ed.selectionStart || 0);
    let prev = list[list.length - 1];
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i] < cur) { prev = list[i]; break; }
    }
    jumpToLine(prev + 1);
    return prev + 1;
  }

  function getBookmarkedText(keepBookmarked = true) {
    if (!ed) return '';
    const raw = getUnfoldedValue();
    const lines = raw.split('\n');
    const bm = getBookmarkSet();
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      if (keepBookmarked ? bm.has(i) : !bm.has(i)) out.push(lines[i]);
    }
    return out.join('\n');
  }

  function deleteBookmarkedLines(deleteBookmarked = true) {
    if (!ed || !guardWritable()) return 0;
    if (hasActiveFolds()) unfoldAll();
    const bm = getBookmarkSet();
    if (!bm.size) return 0;
    const lines = ed.value.split('\n');
    const kept = [];
    let removed = 0;
    for (let i = 0; i < lines.length; i++) {
      const hit = bm.has(i);
      if (deleteBookmarked ? hit : !hit) removed++;
      else kept.push(lines[i]);
    }
    if (!removed) return 0;
    bm.clear();
    replaceRange(0, ed.value.length, kept.join('\n'), 0, 0, { preserveScroll: true });
    lastRenderedGutterSig = '';
    updateGutter(true);
    if (typeof opts.onBookmarksChange === 'function') opts.onBookmarksChange([]);
    return removed;
  }

  /* ---------- Code / Block Folding (Fast Viewport Scan + 100% Lossless Restore) ---------- */
  function isLineFolded(lineIdx) {
    const line = getLineSlice(lineIdx);
    return line.indexOf('\u2060') !== -1 && FOLD_SENTINEL_ONE.test(line);
  }

  function findFoldEndLine(lineIdx, type) {
    if (lineIdx < 0 || lineIdx >= cachedLineCount - 1) return -1;
    const line = getLineSlice(lineIdx);
    if (!line || line.indexOf('\u2060') !== -1) return -1;
    const trimmed = line.trim();
    if (!trimmed) return -1;

    const maxScan = Math.min(cachedLineCount - 1, lineIdx + 600);

    // 1. Markdown Heading Section (# .. ######)
    if (type === 'md') {
      const hm = /^(#{1,6})\s+\S/.exec(trimmed);
      if (hm) {
        const level = hm[1].length;
        let end = lineIdx;
        for (let j = lineIdx + 1; j <= maxScan; j++) {
          const l = getLineSlice(j);
          const nh = /^(#{1,6})\s+\S/.exec(l.trim());
          if (nh && nh[1].length <= level) break;
          end = j;
        }
        while (end > lineIdx && !getLineSlice(end).trim()) end--;
        return end > lineIdx ? end : -1;
      }
      if (/^```/.test(trimmed)) {
        for (let j = lineIdx + 1; j <= maxScan; j++) {
          if (/^```/.test(getLineSlice(j).trim())) return j;
        }
        return -1;
      }
    }

    // 2. Brace / Bracket matching ({ ... } or [ ... ])
    const lastCh = trimmed.replace(/\/\/.*$|\/\*.*?\*\/$/g, '').trim().slice(-1);
    if (lastCh === '{' || lastCh === '[') {
      const openCh = lastCh;
      const closeCh = openCh === '{' ? '}' : ']';
      let depth = 0;
      for (let j = lineIdx; j <= maxScan; j++) {
        const s = getLineSlice(j);
        let inStr = '';
        for (let k = 0; k < s.length; k++) {
          const ch = s[k];
          if (inStr) {
            if (ch === '\\') { k++; continue; }
            if (ch === inStr) inStr = '';
            continue;
          }
          if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
          if (ch === openCh) depth++;
          else if (ch === closeCh) {
            depth--;
            if (depth === 0) return j > lineIdx ? j : -1;
          }
        }
      }
      return -1;
    }

    // 3. XML / HTML open tag (<tag ...> ... </tag>)
    if (type === 'xml' || type === 'html') {
      const tm = /^<([A-Za-z_][\w:.-]*)(?:\s[^>]*)?>$/.exec(trimmed);
      if (tm && !trimmed.endsWith('/>') && !trimmed.includes(`</${tm[1]}>`)) {
        const tag = tm[1];
        const openRe = new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'g');
        const closeRe = new RegExp(`</${tag}>`, 'g');
        let depth = 1;
        for (let j = lineIdx + 1; j <= maxScan; j++) {
          const s = getLineSlice(j);
          const closes = (s.match(closeRe) || []).length;
          const opens = (s.match(openRe) || []).filter((t) => !t.endsWith('/>')).length;
          depth += opens - closes;
          if (depth <= 0) return j;
        }
        return -1;
      }
    }

    // 4. Indentation-based block (Python, YAML, SQL, Shell, Plain)
    const indentOf = (s) => {
      let n = 0;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === ' ') n += 1;
        else if (s[i] === '\t') n += 2;
        else break;
      }
      return n;
    };
    const baseIndent = indentOf(line);
    let nextNonEmpty = -1;
    for (let j = lineIdx + 1; j <= Math.min(cachedLineCount - 1, lineIdx + 4); j++) {
      if (getLineSlice(j).trim()) { nextNonEmpty = j; break; }
    }
    if (nextNonEmpty > lineIdx && indentOf(getLineSlice(nextNonEmpty)) > baseIndent) {
      let end = nextNonEmpty;
      for (let j = nextNonEmpty + 1; j <= maxScan; j++) {
        const l = getLineSlice(j);
        if (!l.trim()) continue;
        if (indentOf(l) <= baseIndent) break;
        end = j;
      }
      return end > lineIdx ? end : -1;
    }

    return -1;
  }

  function foldLine(lineIdx) {
    if (!ed) return false;
    rebuildLineIndex(ed.value);
    const type = typeof opts.getType === 'function' ? opts.getType() : 'plain';
    const endLine = findFoldEndLine(lineIdx, type);
    if (endLine <= lineIdx) return false;

    const lineStart = cachedLineStarts[lineIdx];
    const lineEnd = cachedLineStarts[lineIdx + 1] - 1; // position of '\n' at end of startLine
    const blockEnd = endLine + 1 < cachedLineCount ? cachedLineStarts[endLine + 1] - 1 : ed.value.length;
    const hiddenBody = ed.value.slice(lineEnd + 1, blockEnd);
    const hiddenLineCount = endLine - lineIdx;
    const id = foldSeq++;
    getFoldMap().set(id, { hiddenBody, hiddenLineCount });
    const marker = `  ⋯ [+${hiddenLineCount} lines]\u2060${encodeFoldId(id)}\u2063`;

    // Mutate ed.value directly WITHOUT marking tab dirty or polluting undo stack!
    const prevScroll = ed.scrollTop;
    isApplyingHistory = true;
    try {
      ed.setRangeText(marker, lineEnd, blockEnd, 'end');
      const caret = lineStart;
      ed.setSelectionRange(caret, caret);
      ed.scrollTop = prevScroll;
      const h = getHistory();
      h.lastVal = ed.value;
    } finally {
      isApplyingHistory = false;
    }
    invalidateMetrics();
    if (pendingPaintArgs) {
      paintNow(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, true, pendingPaintArgs.findScope);
    } else {
      updateGutter(true);
    }
    return true;
  }

  function unfoldLine(lineIdx) {
    if (!ed) return false;
    rebuildLineIndex(ed.value);
    if (lineIdx < 0 || lineIdx >= cachedLineCount) return false;
    const lineStart = cachedLineStarts[lineIdx];
    const lineEnd = lineIdx + 1 < cachedLineCount ? cachedLineStarts[lineIdx + 1] - 1 : ed.value.length;
    const lineText = ed.value.slice(lineStart, lineEnd);
    const m = FOLD_SENTINEL_ONE.exec(lineText);
    if (!m) return false;

    const fMap = getFoldMap();
    const id = decodeFoldId(m[1]);
    const rec = fMap.get(id);
    const markerAbsStart = lineStart + m.index;
    const markerAbsEnd = markerAbsStart + m[0].length;
    const restored = rec ? '\n' + rec.hiddenBody : '';
    fMap.delete(id);

    const prevScroll = ed.scrollTop;
    isApplyingHistory = true;
    try {
      ed.setRangeText(restored, markerAbsStart, markerAbsEnd, 'end');
      ed.setSelectionRange(lineStart, lineStart);
      ed.scrollTop = prevScroll;
      const h = getHistory();
      h.lastVal = ed.value;
    } finally {
      isApplyingHistory = false;
    }
    invalidateMetrics();
    if (pendingPaintArgs) {
      paintNow(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, true, pendingPaintArgs.findScope);
    } else {
      updateGutter(true);
    }
    return true;
  }

  function foldAtCursor() {
    if (!ed) return false;
    rebuildLineIndex(ed.value);
    const cur = getLineIndexAt(ed.selectionStart || 0);
    if (isLineFolded(cur)) return false;
    if (foldLine(cur)) return true;
    // Walk upward up to 60 lines to fold enclosing block
    const type = typeof opts.getType === 'function' ? opts.getType() : 'plain';
    for (let i = cur - 1; i >= Math.max(0, cur - 60); i--) {
      const end = findFoldEndLine(i, type);
      if (end >= cur) return foldLine(i);
    }
    return false;
  }

  function unfoldAtCursor() {
    if (!ed) return false;
    rebuildLineIndex(ed.value);
    const cur = getLineIndexAt(ed.selectionStart || 0);
    return unfoldLine(cur);
  }

  function foldAll() {
    if (!ed) return 0;
    if (ed.value.length > HUGE_LAYOUT_GUARD_CHARS) return 0;
    rebuildLineIndex(ed.value);
    const type = typeof opts.getType === 'function' ? opts.getType() : 'plain';
    let foldedCount = 0;
    let i = 0;
    while (i < cachedLineCount) {
      const end = findFoldEndLine(i, type);
      if (end > i) {
        if (foldLine(i)) {
          foldedCount++;
          rebuildLineIndex(ed.value);
        }
      }
      i++;
    }
    return foldedCount;
  }

  function unfoldAll() {
    if (!ed || !hasActiveFolds()) return false;
    const restored = getUnfoldedValue();
    tabFolds.delete(activeTabId);
    const prevScroll = ed.scrollTop;
    const prevSel = Math.min(ed.selectionStart || 0, restored.length);
    isApplyingHistory = true;
    try {
      ed.value = restored;
      ed.setSelectionRange(prevSel, prevSel);
      ed.scrollTop = prevScroll;
      const h = getHistory();
      h.lastVal = ed.value;
    } finally {
      isApplyingHistory = false;
    }
    invalidateMetrics();
    if (pendingPaintArgs) {
      paintNow(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, true, pendingPaintArgs.findScope);
    } else {
      updateGutter(true);
    }
    return true;
  }

  /* ---------- Column / Box Selection Engine (Alt+Shift+Arrows & Alt+Drag) ---------- */
  function getLineColFromClientPoint(clientX, clientY) {
    rebuildLineIndex(ed.value);
    const rect = ed.getBoundingClientRect();
    const cs = getComputedStyle(ed);
    const lh = getLineHeightPx();
    const padTop = getPaddingTopPx();
    const padL = parseFloat(cs.paddingLeft) || 12;
    const cw = measureCharWidth(cs);
    const y = clientY - rect.top + ed.scrollTop - padTop;
    let line = 0;
    if (cachedWrapTops && cachedWrapHeights && wrapEl && wrapEl.classList.contains('word-wrap')) {
      line = findWrapLineAtY(Math.max(0, y));
    } else {
      line = Math.floor(Math.max(0, y) / lh);
    }
    line = Math.max(0, Math.min(line, cachedLineCount - 1));
    const x = clientX - rect.left + ed.scrollLeft - padL;
    const col = Math.max(0, Math.round(x / Math.max(2, cw)));
    return { line, col };
  }

  function clearColumnSelection() {
    if (!colSel) return;
    colSel = null;
    isColDragging = false;
    repaintWithMulti();
  }

  function getColumnSelection() {
    return colSel ? { ...colSel } : null;
  }

  function setColumnSelection(sel) {
    if (!sel) { clearColumnSelection(); return; }
    rebuildLineIndex(ed.value);
    colSel = {
      anchorLine: Math.max(0, Math.min(sel.anchorLine || 0, cachedLineCount - 1)),
      anchorCol: Math.max(0, sel.anchorCol || 0),
      focusLine: Math.max(0, Math.min(sel.focusLine || 0, cachedLineCount - 1)),
      focusCol: Math.max(0, sel.focusCol || 0)
    };
    repaintWithMulti();
  }

  function getColumnBoxBounds() {
    if (!colSel) return null;
    rebuildLineIndex(ed.value);
    return {
      loLine: Math.max(0, Math.min(colSel.anchorLine, colSel.focusLine)),
      hiLine: Math.min(cachedLineCount - 1, Math.max(colSel.anchorLine, colSel.focusLine)),
      loCol: Math.min(colSel.anchorCol, colSel.focusCol),
      hiCol: Math.max(colSel.anchorCol, colSel.focusCol)
    };
  }

  function getColumnSelectedText() {
    const b = getColumnBoxBounds();
    if (!b || !ed) return '';
    const out = [];
    for (let li = b.loLine; li <= b.hiLine; li++) {
      const s = getLineSlice(li);
      out.push(s.slice(b.loCol, b.hiCol));
    }
    return out.join('\n');
  }

  function moveColumnSelection(dLine, dCol) {
    if (!ed) return;
    rebuildLineIndex(ed.value);
    if (!colSel) {
      const pos = ed.selectionStart || 0;
      const li = getLineIndexAt(pos);
      const col = pos - cachedLineStarts[li];
      colSel = { anchorLine: li, anchorCol: col, focusLine: li, focusCol: col };
    }
    colSel.focusLine = Math.max(0, Math.min(cachedLineCount - 1, colSel.focusLine + dLine));
    colSel.focusCol = Math.max(0, colSel.focusCol + dCol);
    const focusOffset = cachedLineStarts[colSel.focusLine] + Math.min(colSel.focusCol, getLineLength(colSel.focusLine));
    scrollOffsetIntoViewIfNeeded(focusOffset);
    repaintWithMulti();
  }

  function applyColumnTextEdit(insertStr, mode = 'replace') {
    if (!ed || !colSel || !guardWritable()) return false;
    const b = getColumnBoxBounds();
    if (!b) return false;

    const lines = ed.value.split('\n');
    let nextCol = b.loCol;
    for (let li = b.loLine; li <= b.hiLine && li < lines.length; li++) {
      let line = lines[li];
      if (mode === 'backspace' && b.loCol === b.hiCol) {
        if (b.loCol > 0 && b.loCol <= line.length) {
          lines[li] = line.slice(0, b.loCol - 1) + line.slice(b.loCol);
        }
        nextCol = Math.max(0, b.loCol - 1);
      } else if (mode === 'delete' && b.loCol === b.hiCol) {
        if (b.loCol < line.length) {
          lines[li] = line.slice(0, b.loCol) + line.slice(b.loCol + 1);
        }
        nextCol = b.loCol;
      } else {
        if (line.length < b.loCol && insertStr) {
          line = line + ' '.repeat(b.loCol - line.length);
        }
        const startC = Math.min(b.loCol, line.length);
        const endC = Math.min(b.hiCol, line.length);
        lines[li] = line.slice(0, startC) + insertStr + line.slice(endC);
        nextCol = b.loCol + insertStr.length;
      }
    }

    const out = lines.join('\n');
    replaceRange(0, ed.value.length, out, 0, 0, { preserveScroll: true });
    colSel = { anchorLine: b.loLine, anchorCol: nextCol, focusLine: b.hiLine, focusCol: nextCol };
    repaintWithMulti();
    return true;
  }

  function applyColumnPaste(plainText) {
    if (!ed || !colSel || !guardWritable()) return false;
    const b = getColumnBoxBounds();
    if (!b) return false;
    const pasteLines = String(plainText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const rowCount = b.hiLine - b.loLine + 1;
    const lines = ed.value.split('\n');
    let maxInserted = 0;

    for (let idx = 0; idx < rowCount; idx++) {
      const li = b.loLine + idx;
      if (li >= lines.length) break;
      const chunk = pasteLines.length === 1 ? pasteLines[0] : (pasteLines[idx] ?? '');
      if (chunk.length > maxInserted) maxInserted = chunk.length;
      let line = lines[li];
      if (line.length < b.loCol && chunk) {
        line = line + ' '.repeat(b.loCol - line.length);
      }
      const startC = Math.min(b.loCol, line.length);
      const endC = Math.min(b.hiCol, line.length);
      lines[li] = line.slice(0, startC) + chunk + line.slice(endC);
    }

    replaceRange(0, ed.value.length, lines.join('\n'), 0, 0, { preserveScroll: true });
    const nextCol = b.loCol + maxInserted;
    colSel = { anchorLine: b.loLine, anchorCol: nextCol, focusLine: b.hiLine, focusCol: nextCol };
    repaintWithMulti();
    return true;
  }

  /** Build per-line gutter HTML with true original line number, bookmark dot, and fold chevron */
  function buildGutterRowHtml(i, displayLn, curLine, heightPx, bmSet, foldingOn, type) {
    const isCur = i === curLine;
    const isBm = bmSet && bmSet.has(i);
    let foldHtml = '';
    if (foldingOn) {
      if (isLineFolded(i)) {
        foldHtml = `<span class="gutter-fold-btn folded" data-ln="${i}" title="Unfold block">▸</span>`;
      } else if (findFoldEndLine(i, type) > i) {
        foldHtml = `<span class="gutter-fold-btn" data-ln="${i}" title="Fold block">▾</span>`;
      } else {
        foldHtml = `<span class="gutter-fold-spacer"></span>`;
      }
    }
    return `<div class="gutter-ln${isCur ? ' current' : ''}${isBm ? ' bookmarked' : ''}" data-ln="${i}" style="height:${heightPx}px"><span class="gutter-num">${displayLn}</span>${foldHtml}</div>`;
  }

  /** Compute cumulative hidden folded line counts up to `start` so gutter shows true original file line numbers */
  function computeHiddenBefore(startLine) {
    const fMap = tabFolds.get(activeTabId);
    if (!fMap || !fMap.size) return 0;
    let hidden = 0;
    for (let i = 0; i < startLine && i < cachedLineCount; i++) {
      const s = getLineSlice(i);
      if (s.indexOf('\u2060') !== -1) {
        const m = FOLD_SENTINEL_ONE.exec(s);
        if (m) {
          const rec = fMap.get(decodeFoldId(m[1]));
          if (rec) hidden += rec.hiddenLineCount;
        }
      }
    }
    return hidden;
  }

  /** Viewport-windowed gutter rendering: fast O(log N + visibleLines) even for 50,000+ lines! */
  function updateGutter(force = false) {
    if (!gutterEl || !gutterInner || !ed) return;
    if (gutterEl.classList.contains('hide')) return;

    rebuildLineIndex(ed.value);
    const lineCount = cachedLineCount;
    const curLine = getLineIndexAt(ed.selectionStart || 0);
    const lh = getLineHeightPx();
    const bmSet = getBookmarkSet();
    const foldingOn = typeof opts.getCodeFolding === 'function' ? opts.getCodeFolding() : true;
    const type = typeof opts.getType === 'function' ? opts.getType() : 'plain';
    const fMap = tabFolds.get(activeTabId);
    const bmSig = bmSet.size ? [...bmSet].sort((a, b) => a - b).join(',') : '';
    const foldSig = (foldingOn ? '1' : '0') + ':' + (fMap ? fMap.size : 0);

    const resized = syncGutterWidth(lineCount);
    if (resized) {
      cachedWrapWidth = -1;
      cachedWrapHeights = null;
      cachedWrapTops = null;
      if (cachedText.length > HUGE_LAYOUT_GUARD_CHARS) requestAnimationFrame(syncOverlayBox);
      else syncOverlayBox();
    }

    const hasWrap = computeWrappedHeightsIfNeeded();

    if (hasWrap && cachedWrapHeights && cachedWrapTops) {
      // O(log N) binary-search viewport-windowed gutter with exact wrap heights!
      const scrollTop = cachedScrollTop;
      const viewBottom = scrollTop + (cachedClientHeight || 700) + 250;
      const viewTop = Math.max(0, scrollTop - 250);
      const start = findWrapLineAtY(viewTop);
      let end = start;
      while (end < lineCount && cachedWrapTops[end] < viewBottom) end++;

      const sig = `W:${lineCount}:${start}:${end}:${cachedWrapWidth.toFixed(1)}:${lh.toFixed(1)}:${bmSig}:${foldSig}:${type}`;
      gutterStartY = cachedWrapTops[start] || 0;
      if (force || resized || sig !== lastRenderedGutterSig) {
        gutterInner.style.paddingTop = '';
        gutterInner.style.height = '';
        let hiddenAcc = computeHiddenBefore(start);
        let html = '';
        for (let i = start; i < end; i++) {
          html += buildGutterRowHtml(i, i + 1 + hiddenAcc, curLine, cachedWrapHeights[i], bmSet, foldingOn, type);
          if (fMap && fMap.size) {
            const s = getLineSlice(i);
            if (s.indexOf('\u2060') !== -1) {
              const m = FOLD_SENTINEL_ONE.exec(s);
              if (m) {
                const rec = fMap.get(decodeFoldId(m[1]));
                if (rec) hiddenAcc += rec.hiddenLineCount;
              }
            }
          }
        }
        gutterInner.innerHTML = html;
        lastRenderedGutterSig = sig;
      } else {
        highlightCurrentGutterLine(curLine);
      }
      gutterInner.style.transform = `translateY(${gutterStartY - scrollTop}px)`;
      return;
    }

    // Fixed-height virtualized gutter (O(visibleLines) + tiny ~2,500px layer, ZERO forced layout reads!)
    const visCount = Math.ceil((cachedClientHeight || 700) / lh);
    const start = Math.max(0, Math.floor(cachedScrollTop / lh) - BUFFER_LINES);
    const end = Math.min(lineCount, start + visCount + BUFFER_LINES * 2);

    const sig = `F:${lineCount}:${start}:${end}:${lh.toFixed(1)}:${bmSig}:${foldSig}:${type}`;
    gutterStartY = start * lh;
    if (force || resized || sig !== lastRenderedGutterSig) {
      gutterInner.style.paddingTop = '';
      gutterInner.style.height = '';
      let hiddenAcc = computeHiddenBefore(start);
      let html = '';
      for (let i = start; i < end; i++) {
        html += buildGutterRowHtml(i, i + 1 + hiddenAcc, curLine, lh, bmSet, foldingOn, type);
        if (fMap && fMap.size) {
          const s = getLineSlice(i);
          if (s.indexOf('\u2060') !== -1) {
            const m = FOLD_SENTINEL_ONE.exec(s);
            if (m) {
              const rec = fMap.get(decodeFoldId(m[1]));
              if (rec) hiddenAcc += rec.hiddenLineCount;
            }
          }
        }
      }
      gutterInner.innerHTML = html;
      lastRenderedGutterSig = sig;
    } else {
      highlightCurrentGutterLine(curLine);
    }
    gutterInner.style.transform = `translateY(${gutterStartY - cachedScrollTop}px)`;
  }

  function highlightCurrentGutterLine(curLine) {
    if (!gutterInner) return;
    const prev = gutterInner.querySelector('.gutter-ln.current');
    if (prev) {
      if (Number(prev.dataset.ln) === curLine) return;
      prev.classList.remove('current');
    }
    const next = gutterInner.querySelector(`.gutter-ln[data-ln="${curLine}"]`);
    if (next) next.classList.add('current');
  }

  function updateActiveLine() {
    if (!activeLineEl || !ed || !wrapEl.classList.contains('code-mode')) return;
    rebuildLineIndex(ed.value);
    const curLine = getLineIndexAt(ed.selectionStart || 0);
    const padTop = getPaddingTopPx();
    const lh = getLineHeightPx();

    if (cachedWrapTops && cachedWrapHeights && curLine < cachedWrapTops.length) {
      activeLineEl.style.top = (padTop + cachedWrapTops[curLine] - cachedScrollTop) + 'px';
      activeLineEl.style.height = cachedWrapHeights[curLine] + 'px';
    } else {
      activeLineEl.style.top = (padTop + curLine * lh - cachedScrollTop) + 'px';
      activeLineEl.style.height = lh + 'px';
    }
  }

  function updateCursorVisuals() {
    if (!ed) return;
    rebuildLineIndex(ed.value);
    if (gutterEl && !gutterEl.classList.contains('hide')) {
      highlightCurrentGutterLine(getLineIndexAt(ed.selectionStart || 0));
    }
    updateActiveLine();
  }

  function syncScroll(readDom = false) {
    if (!ed) return;
    if (readDom) {
      cachedScrollTop = ed.scrollTop;
      cachedScrollLeft = ed.scrollLeft;
    }
    if (hlInner) {
      hlInner.style.transform = `translate(${-cachedScrollLeft}px, ${renderedStartY - cachedScrollTop}px)`;
    }
    if (gutterInner) {
      gutterInner.style.transform = `translateY(${gutterStartY - cachedScrollTop}px)`;
    }
    updateActiveLine();
  }

  function onScroll() {
    syncScroll(true);
    if (!scrollRaf) {
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        updateGutter(false);
        if (pendingPaintArgs && canUseViewportVirtualization()) {
          renderOverlayContent(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, false, false, pendingPaintArgs.findScope);
        }
      });
    }
    if (typeof opts.onScroll === 'function') {
      opts.onScroll(ed);
    }
  }

  function canUseViewportVirtualization() {
    if (!ed || !wrapEl) return false;
    if (cachedLineCount < VIEWPORT_THRESHOLD_LINES) return false;
    const isWrap = wrapEl.classList.contains('word-wrap');
    if (!isWrap) return true;
    return Boolean(cachedWrapHeights && cachedWrapTops);
  }

  /** Filter global find matches into a local slice [sliceStart, sliceEnd) */
  function sliceFindMatches(findMatches, currentFindIdx, sliceStart, sliceEnd) {
    if (!Array.isArray(findMatches) || !findMatches.length) {
      return { local: null, localCur: -1 };
    }
    const local = [];
    let localCur = -1;
    // Binary search first match with end > sliceStart
    let lo = 0, hi = findMatches.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (findMatches[mid].end <= sliceStart) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < findMatches.length; i++) {
      const m = findMatches[i];
      if (m.start >= sliceEnd) break;
      const s = Math.max(0, m.start - sliceStart);
      const e = Math.min(sliceEnd - sliceStart, m.end - sliceStart);
      if (i === currentFindIdx) localCur = local.length;
      local.push(m.cls ? { start: s, end: e, cls: m.cls } : { start: s, end: e });
    }
    return { local, localCur };
  }

  /* ---------- Non-Contiguous Multi-Word Selection Helpers ---------- */
  function getWordBoundsAt(text, pos) {
    if (!text) return null;
    const isWordCh = (c) => /[\w$-]/.test(c || '');
    let idx = Math.max(0, Math.min(pos, text.length));
    if (idx === text.length || !isWordCh(text[idx])) {
      if (idx > 0 && isWordCh(text[idx - 1])) idx--;
      else return null;
    }
    let start = idx;
    let end = idx + 1;
    while (start > 0 && isWordCh(text[start - 1])) start--;
    while (end < text.length && isWordCh(text[end])) end++;
    return end > start ? { start, end } : null;
  }

  function normalizeMultiRanges(list) {
    if (!ed || !Array.isArray(list) || !list.length) return [];
    const maxLen = ed.value.length;
    const cleaned = list
      .map((r) => ({
        start: Math.max(0, Math.min(Number(r.start) || 0, maxLen)),
        end: Math.max(0, Math.min(Number(r.end) || 0, maxLen))
      }))
      .filter((r) => r.end > r.start)
      .sort((a, b) => a.start - b.start || a.end - b.end);
    const merged = [];
    for (const r of cleaned) {
      if (!merged.length || r.start > merged[merged.length - 1].end) {
        merged.push(r);
      } else {
        merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, r.end);
      }
    }
    return merged;
  }

  function repaintWithMulti() {
    if (pendingPaintArgs) {
      paintNow(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, false, pendingPaintArgs.findScope);
    } else if (ed) {
      const type = typeof opts.getType === 'function' ? opts.getType() : 'plain';
      paintNow(type, [], -1, false, null);
    }
    if (typeof opts.onSelectionChange === 'function') opts.onSelectionChange();
  }

  function addOrToggleMultiRange(start, end, allowToggleOff = true) {
    if (end <= start) return;
    if (allowToggleOff) {
      const exactIdx = multiRanges.findIndex((r) => r.start === start && r.end === end);
      if (exactIdx >= 0) {
        multiRanges.splice(exactIdx, 1);
        repaintWithMulti();
        return;
      }
    }
    multiRanges = normalizeMultiRanges([...multiRanges, { start, end }]);
    repaintWithMulti();
  }

  function setMultiSelections(list) {
    multiRanges = normalizeMultiRanges(list);
    repaintWithMulti();
  }

  function clearMultiSelections() {
    if (!multiRanges.length) return;
    multiRanges = [];
    repaintWithMulti();
  }

  function getMultiSelections() {
    return multiRanges.map((r) => ({ start: r.start, end: r.end }));
  }

  function getMultiSelectionJoinedText() {
    if (!ed || !multiRanges.length) return '';
    rebuildLineIndex(ed.value);
    let out = '';
    for (let i = 0; i < multiRanges.length; i++) {
      const r = multiRanges[i];
      if (i > 0) {
        const prevLine = getLineIndexAt(multiRanges[i - 1].end);
        const curLine = getLineIndexAt(r.start);
        out += curLine === prevLine ? ' ' : '\n';
      }
      out += ed.value.slice(r.start, r.end);
    }
    return out;
  }

  function transformMultiRanges(fn) {
    if (!ed || !multiRanges.length) return false;
    const orig = ed.value;
    const sorted = normalizeMultiRanges(multiRanges);
    if (!sorted.length) return false;
    let out = '';
    let pos = 0;
    const nextRanges = [];
    for (const r of sorted) {
      out += orig.slice(pos, r.start);
      const rep = String(fn(orig.slice(r.start, r.end)) ?? '');
      const newStart = out.length;
      out += rep;
      const newEnd = out.length;
      if (newEnd > newStart) nextRanges.push({ start: newStart, end: newEnd });
      pos = r.end;
    }
    out += orig.slice(pos);
    const lastEnd = nextRanges.length ? nextRanges[nextRanges.length - 1].end : 0;
    replaceRange(0, orig.length, out, lastEnd, lastEnd, { preserveScroll: true });
    multiRanges = nextRanges;
    repaintWithMulti();
    return true;
  }

  function setWordHighlights(list, curIdx = -1) {
    const next = Array.isArray(list) ? list : [];
    const same =
      next.length === wordHighlights.length &&
      curIdx === wordHighlightCurIdx &&
      (next.length === 0 || (next[0].start === wordHighlights[0].start && next[next.length - 1].end === wordHighlights[wordHighlights.length - 1].end));
    if (same) return;
    wordHighlights = next;
    wordHighlightCurIdx = curIdx;
    lastRenderedWindowSig = '';
    if (pendingPaintArgs) {
      paintNow(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, false, pendingPaintArgs.findScope);
    } else if (ed) {
      const type = typeof opts.getType === 'function' ? opts.getType() : 'plain';
      paintNow(type, [], -1, false, null);
    }
  }

  function clearWordHighlights() {
    if (!wordHighlights.length) return;
    setWordHighlights([], -1);
  }

  function getWordHighlights() {
    return wordHighlights.slice();
  }

  function setSqlPairHighlights(list) {
    const next = Array.isArray(list) ? list : [];
    const same =
      next.length === sqlPairHighlights.length &&
      next.every((m, i) => m.start === sqlPairHighlights[i].start && m.end === sqlPairHighlights[i].end && m.cls === sqlPairHighlights[i].cls);
    if (same) return;
    sqlPairHighlights = next;
    lastRenderedWindowSig = '';
    if (pendingPaintArgs) {
      paintNow(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, false, pendingPaintArgs.findScope);
    } else if (ed) {
      const type = typeof opts.getType === 'function' ? opts.getType() : 'plain';
      paintNow(type, [], -1, false, null);
    }
  }

  function clearSqlPairHighlights() {
    if (!sqlPairHighlights.length) return;
    setSqlPairHighlights([]);
  }

  function getSqlPairHighlights() {
    return sqlPairHighlights.slice();
  }

  /** Merge Find Scope (pri 0) + Selected-Word / SQL Pair Highlights (pri 1) + Find matches (pri 2) + Multi-Word (pri 3) + Column Selection (pri 4) */
  function buildOverlayMarks(findMatches, currentFindIdx, findScope) {
    const hasFind = Array.isArray(findMatches) && findMatches.length > 0;
    const hasWordHl = !hasFind && wordHighlights.length > 0;
    const hasSqlPair = sqlPairHighlights.length > 0;
    const hasMulti = multiRanges.length > 0;
    const hasColSel = Boolean(colSel);
    const hasScope = Boolean(findScope && typeof findScope.start === 'number' && findScope.end > findScope.start);
    if (!hasMulti && !hasScope && !hasWordHl && !hasSqlPair && !hasColSel) {
      return { marks: findMatches, activeIdx: currentFindIdx };
    }
    const combined = [];
    if (hasScope) {
      combined.push({
        start: findScope.start,
        end: findScope.end,
        cls: 'fsel-scope',
        pri: 0
      });
    }
    if (hasWordHl) {
      for (let i = 0; i < wordHighlights.length; i++) {
        combined.push({
          start: wordHighlights[i].start,
          end: wordHighlights[i].end,
          cls: i === wordHighlightCurIdx ? 'word-hl-cur' : 'word-hl',
          pri: 1
        });
      }
    }
    if (hasSqlPair) {
      for (let i = 0; i < sqlPairHighlights.length; i++) {
        combined.push({
          start: sqlPairHighlights[i].start,
          end: sqlPairHighlights[i].end,
          cls: sqlPairHighlights[i].cls || 'sql-pair-dst',
          pri: 1.5
        });
      }
    }
    if (hasFind) {
      for (let i = 0; i < findMatches.length; i++) {
        combined.push({
          start: findMatches[i].start,
          end: findMatches[i].end,
          cls: i === currentFindIdx ? 'fm-cur' : 'fm-hit',
          pri: 2
        });
      }
    }
    for (let i = 0; i < multiRanges.length; i++) {
      combined.push({
        start: multiRanges[i].start,
        end: multiRanges[i].end,
        cls: 'msel-hit',
        pri: 3
      });
    }
    if (hasColSel) {
      const b = getColumnBoxBounds();
      if (b) {
        for (let li = b.loLine; li <= b.hiLine; li++) {
          const lineStart = cachedLineStarts[li];
          const lineLen = getLineLength(li);
          if (b.hiCol > b.loCol) {
            const s = lineStart + Math.min(b.loCol, lineLen);
            const e = lineStart + Math.min(b.hiCol, lineLen);
            if (e > s) combined.push({ start: s, end: e, cls: 'col-sel-hit', pri: 4 });
          } else {
            const s = lineStart + Math.min(b.loCol, lineLen);
            if (s < cachedText.length) {
              combined.push({ start: s, end: s + 1, cls: 'col-sel-caret', pri: 4 });
            }
          }
        }
      }
    }
    combined.sort((a, b) => a.start - b.start || b.pri - a.pri);
    const clean = [];
    for (const m of combined) {
      if (m.end <= m.start) continue;
      if (!clean.length) { clean.push(m); continue; }
      const prev = clean[clean.length - 1];
      if (m.start >= prev.end) {
        clean.push(m);
      } else if (m.pri > prev.pri) {
        // Higher priority wins overlap; preserve any trailing tail of prev!
        const origPrevEnd = prev.end;
        const origPrevCls = prev.cls;
        const origPrevPri = prev.pri;
        if (m.start > prev.start) {
          prev.end = m.start;
          clean.push(m);
        } else {
          clean[clean.length - 1] = m;
        }
        if (origPrevEnd > m.end) {
          clean.push({ start: m.end, end: origPrevEnd, cls: origPrevCls, pri: origPrevPri });
        }
      } else if (m.end > prev.end) {
        // Lower priority extends beyond higher priority: emit only the non-overlapping tail
        clean.push({ start: prev.end, end: m.end, cls: m.cls, pri: m.pri });
      }
    }
    return { marks: clean, activeIdx: -1 };
  }

  function renderOverlayContent(type, findMatches, currentFindIdx, contentChanged, checkBox = false, findScope = null) {
    if (!ed || !hlInner || !wrapEl) return;
    const val = ed.value;
    rebuildLineIndex(val);

    const hasSyntax = Glyph.Syntax.hasHighlight(type);
    const hasFind = Array.isArray(findMatches) && findMatches.length > 0;
    const hasWordHl = !hasFind && wordHighlights.length > 0;
    const hasSqlPair = sqlPairHighlights.length > 0;
    const hasMulti = multiRanges.length > 0;
    const hasColSel = Boolean(colSel);
    const showWs = typeof opts.getShowWhitespace === 'function' && opts.getShowWhitespace();
    const hasScope = Boolean(findScope && typeof findScope.start === 'number' && findScope.end > findScope.start);
    const isWrap = wrapEl.classList.contains('word-wrap');
    if (isWrap) {
      computeWrappedHeightsIfNeeded();
    }
    const canVirtualize = canUseViewportVirtualization();
    // Only disable overlay for giant un-virtualizable single/few-line files (>350KB with <200 lines)
    const tooLargeUnvirtualized =
      !canVirtualize && isWrap && val.length > SINGLE_LINE_OVERLAY_MAX_CHARS && !hasFind && !hasMulti && !hasColSel && !hasScope && !hasWordHl && !hasSqlPair && !showWs;
    const useOverlay = (hasSyntax || hasFind || hasMulti || hasColSel || hasScope || hasWordHl || hasSqlPair || showWs) && !tooLargeUnvirtualized;

    const overlayToggled = useOverlay !== lastOverlayMode;
    if (overlayToggled) {
      wrapEl.classList.toggle('overlay-on', useOverlay);
      lastOverlayMode = useOverlay;
    }
    if (!useOverlay) {
      if (overlayToggled) hlInner.innerHTML = '';
      hlInner.style.paddingTop = '';
      hlInner.style.minHeight = '';
      lastOverlayLineCount = cachedLineCount;
      return;
    }

    if (checkBox || overlayToggled || cachedLineCount !== lastOverlayLineCount) {
      lastOverlayLineCount = cachedLineCount;
      if (val.length > HUGE_LAYOUT_GUARD_CHARS) {
        requestAnimationFrame(syncOverlayBox);
      } else {
        syncOverlayBox();
      }
      if (isWrap) computeWrappedHeightsIfNeeded();
    }
    const lh = getLineHeightPx();
    const { marks: mergedMarks, activeIdx: mergedActiveIdx } = buildOverlayMarks(findMatches, currentFindIdx, findScope);
    const multiSig = hasMulti ? multiRanges.map((r) => r.start + '-' + r.end).join(',') : '';
    const colSig = hasColSel ? `${colSel.anchorLine},${colSel.anchorCol}-${colSel.focusLine},${colSel.focusCol}` : '';
    const scopeSig = hasScope ? `${findScope.start}-${findScope.end}` : '';
    const wordSig = hasWordHl ? `${wordHighlights.length}:${wordHighlights[0].start}:${wordHighlightCurIdx}` : '';
    const sqlPairSig = hasSqlPair ? sqlPairHighlights.map((m) => `${m.start}-${m.end}-${m.cls}`).join(',') : '';
    const wsSig = showWs ? '1' : '0';

    // Fast Viewport Virtualization (works for BOTH unwrapped AND wrapped large files!)
    if (canUseViewportVirtualization()) {
      const lineCount = cachedLineCount;
      let startLine;
      let endLine;
      let startY;

      if (isWrap && cachedWrapHeights && cachedWrapTops) {
        const viewTop = Math.max(0, cachedScrollTop - 250);
        const viewBottom = cachedScrollTop + (cachedClientHeight || 700) + 250;
        const visStart = findWrapLineAtY(viewTop);
        startLine = Math.max(0, visStart - BUFFER_LINES);
        let visEnd = visStart;
        while (visEnd < lineCount && cachedWrapTops[visEnd] < viewBottom) visEnd++;
        endLine = Math.min(lineCount, visEnd + BUFFER_LINES);
        startY = cachedWrapTops[startLine] || 0;
      } else {
        const visCount = Math.ceil((cachedClientHeight || 700) / lh);
        startLine = Math.max(0, Math.floor(cachedScrollTop / lh) - BUFFER_LINES);
        endLine = Math.min(lineCount, startLine + visCount + BUFFER_LINES * 2);
        startY = startLine * lh;
      }

      const sig = `${isWrap ? 'W' : 'F'}:${type}:${startLine}:${endLine}:${isWrap ? cachedWrapWidth.toFixed(1) : '0'}:${hasFind ? findMatches.length + ':' + currentFindIdx : '0'}:${multiSig}:${colSig}:${scopeSig}:${wordSig}:${sqlPairSig}:${wsSig}`;
      if (!contentChanged && sig === lastRenderedWindowSig) {
        return;
      }
      lastRenderedWindowSig = sig;

      const sliceStart = cachedLineStarts[startLine];
      const sliceEnd = endLine < lineCount ? cachedLineStarts[endLine] : val.length;
      const sliceText = val.slice(sliceStart, sliceEnd);
      const { local, localCur } = sliceFindMatches(mergedMarks, mergedActiveIdx, sliceStart, sliceEnd);

      renderedStartY = startY;
      hlInner.style.paddingTop = '';
      hlInner.style.minHeight = '';
      hlInner.innerHTML = Glyph.Syntax.highlight(sliceText, type, local, localCur, showWs) + '\n ';
      syncScroll(false);
      return;
    }

    renderedStartY = 0;
    hlInner.style.paddingTop = '';
    hlInner.style.minHeight = '';
    lastRenderedWindowSig = '';

    hlInner.innerHTML = Glyph.Syntax.highlight(val, type, mergedMarks, mergedActiveIdx, showWs) + '\n ';
    syncScroll(false);
  }

  function paintNow(type, findMatches, currentFindIdx, forceGutter = false, findScope = undefined) {
    if (paintRaf) { cancelAnimationFrame(paintRaf); paintRaf = 0; }
    if (paintTimer) { clearTimeout(paintTimer); paintTimer = 0; }
    if (findScope !== undefined) activeFindScope = findScope;
    const scope = findScope !== undefined ? findScope : activeFindScope;
    pendingPaintArgs = { type, findMatches, currentFindIdx, findScope: scope };
    const val = ed ? ed.value : '';
    rebuildLineIndex(val);

    // 1. Settle gutter width & overlay box FIRST so ed.clientWidth is final before measuring wraps!
    const gutterResized = syncGutterWidth(cachedLineCount);
    if (gutterResized) {
      cachedWrapWidth = -1;
      cachedWrapHeights = null;
      cachedWrapTops = null;
      lastRenderedGutterSig = '';
      lastRenderedWindowSig = '';
    }
    if ((forceGutter || gutterResized) && val.length <= HUGE_LAYOUT_GUARD_CHARS) {
      syncScrollFromDom();
      syncOverlayBox();
    } else if (gutterResized && val.length > HUGE_LAYOUT_GUARD_CHARS) {
      requestAnimationFrame(syncOverlayBox);
    }
    const isWrap = wrapEl && wrapEl.classList.contains('word-wrap');
    if (isWrap) {
      computeWrappedHeightsIfNeeded();
    }

    // 2. Render syntax + find overlay and gutter using identical settled metrics
    renderOverlayContent(type, findMatches, currentFindIdx, true, forceGutter || gutterResized, scope);
    updateGutter(forceGutter || gutterResized);
    updateActiveLine();
  }

  /**
   * Smart scheduled paint:
   * - Small/medium docs or virtualized docs: single coalesced requestAnimationFrame (< 2ms!)
   * - Huge un-virtualized wrapped docs (> 35KB): short adaptive debounce so rapid typing never drops frames!
   */
  function paint(type, findMatches, currentFindIdx, immediate = false, findScope = undefined) {
    if (findScope !== undefined) activeFindScope = findScope;
    const scope = findScope !== undefined ? findScope : activeFindScope;
    pendingPaintArgs = { type, findMatches, currentFindIdx, findScope: scope };
    if (immediate) {
      paintNow(type, findMatches, currentFindIdx, false, scope);
      return;
    }

    const len = ed ? ed.value.length : 0;
    const isWrap = wrapEl && wrapEl.classList.contains('word-wrap');
    const needsDebounce = isWrap && len > LARGE_FILE_CHARS && cachedLineCount < VIEWPORT_THRESHOLD_LINES;

    if (needsDebounce) {
      if (paintTimer) clearTimeout(paintTimer);
      paintTimer = setTimeout(() => {
        paintTimer = 0;
        if (pendingPaintArgs) {
          paintNow(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, false, pendingPaintArgs.findScope);
        }
      }, len > 120000 ? 110 : 45);
      return;
    }

    if (!paintRaf) {
      paintRaf = requestAnimationFrame(() => {
        paintRaf = 0;
        if (pendingPaintArgs) {
          paintNow(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, false, pendingPaintArgs.findScope);
        }
      });
    }
  }

  /* ---------- Fast Undo-Safe Text Mutation Helper (Zero execCommand lag!) ---------- */
  function replaceRange(start, end, text, selectStart, selectEnd, mutOpts) {
    if (!ed || !guardWritable()) return;
    const shouldFocus = !mutOpts || mutOpts.focus !== false;
    const preserveScroll = Boolean(mutOpts && mutOpts.preserveScroll);
    const h = getHistory();
    const curVal = ed.value;
    const s = Math.max(0, Math.min(start, curVal.length));
    const e = Math.max(s, Math.min(end, curVal.length));
    const rep = String(text ?? '');
    const selBefore = [ed.selectionStart || 0, ed.selectionEnd || 0];
    const outStart = typeof selectStart === 'number' ? selectStart : s + rep.length;
    const outEnd = typeof selectEnd === 'number' ? selectEnd : outStart;
    const oldSlice = curVal.slice(s, e);
    const isFullDocReplace = s === 0 && e === curVal.length;

    pushUndoEntry(h, s, oldSlice, rep, selBefore, [outStart, outEnd], false);

    isApplyingHistory = true;
    try {
      if (shouldFocus && document.activeElement !== ed) ed.focus();
      if (isFullDocReplace) {
        ed.value = rep;
      } else {
        ed.setRangeText(rep, s, e, 'preserve');
      }
      const maxPos = ed.value.length;
      const clampedS = Math.max(0, Math.min(outStart, maxPos));
      const clampedE = Math.max(0, Math.min(outEnd, maxPos));
      ed.setSelectionRange(clampedS, clampedE);
      if (isFullDocReplace && clampedS === 0 && clampedE === 0 && !preserveScroll) {
        cachedScrollTop = 0;
        cachedScrollLeft = 0;
        if (maxPos > HUGE_LAYOUT_GUARD_CHARS) {
          requestAnimationFrame(() => {
            if (ed) { ed.scrollTop = 0; ed.scrollLeft = 0; syncScroll(false); }
          });
        } else {
          ed.scrollTop = 0;
          ed.scrollLeft = 0;
        }
      } else if (maxPos <= HUGE_LAYOUT_GUARD_CHARS) {
        cachedScrollTop = ed.scrollTop;
        cachedScrollLeft = ed.scrollLeft;
      }
      cachedWrapHeights = null;
      cachedWrapTops = null;
      cachedWrapWidth = -1;
      lastRenderedGutterSig = '';
      lastRenderedWindowSig = '';
      h.lastVal = ed.value;
      h.lastSelStart = clampedS;
      h.lastSelEnd = clampedE;
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    } finally {
      isApplyingHistory = false;
    }
    updateCursorVisuals();
  }

  /** Delete current line (or all lines touched by selection) — Ctrl+D */
  function deleteLine() {
    if (!ed) return;
    ed.focus();
    const v = ed.value;
    if (!v.length) return;
    const selStart = ed.selectionStart || 0;
    let selEnd = ed.selectionEnd || 0;
    // If multi-line selection ends right at col 0 of a line, don't delete that trailing line too
    if (selEnd > selStart && v.charCodeAt(selEnd - 1) === 10) {
      selEnd--;
    }

    const lineStart = lineStartOf(v, selStart);
    const col = selStart - lineStart;
    let lineEnd = v.indexOf('\n', selEnd);
    if (lineEnd < 0) lineEnd = v.length;

    let delStart = lineStart;
    let delEnd = lineEnd;
    let nextCaret = lineStart;

    if (lineEnd < v.length && v.charCodeAt(lineEnd) === 10) {
      // Remove line + its trailing newline
      delEnd = lineEnd + 1;
      const nextLineEnd = v.indexOf('\n', delEnd);
      const nextLineLen = (nextLineEnd < 0 ? v.length : nextLineEnd) - delEnd;
      nextCaret = lineStart + Math.min(col, nextLineLen);
    } else if (lineStart > 0) {
      // Last line in file: also remove preceding newline so no phantom empty line stays
      delStart = lineStart - 1;
      const prevLineStart = lineStartOf(v, delStart);
      const prevLineLen = delStart - prevLineStart;
      nextCaret = prevLineStart + Math.min(col, prevLineLen);
    } else {
      // Only line in file
      delStart = 0;
      delEnd = v.length;
      nextCaret = 0;
    }

    replaceRange(delStart, delEnd, '', nextCaret, nextCaret);
  }

  /** Select current line cleanly WITHOUT trailing \n — Ctrl+L */
  function selectLine() {
    if (!ed) return;
    ed.focus();
    const v = ed.value;
    const s = ed.selectionStart || 0;
    const e = ed.selectionEnd || 0;
    const ls = lineStartOf(v, s);
    let le = v.indexOf('\n', e);
    if (le < 0) le = v.length;

    // If current line is already fully selected, extend selection to include the next line (still without trailing \n!)
    if (s === ls && e === le && le < v.length) {
      let nextLe = v.indexOf('\n', le + 1);
      if (nextLe < 0) nextLe = v.length;
      ed.setSelectionRange(ls, nextLe);
    } else {
      ed.setSelectionRange(ls, le);
    }
    updateCursorVisuals();
    if (typeof opts.onSelectionChange === 'function') opts.onSelectionChange();
  }

  function wrapSelection(prefix, suffix, placeholder = 'text') {
    ed.focus();
    if (multiRanges.length) {
      transformMultiRanges((sel) => {
        if (sel.startsWith(prefix) && sel.endsWith(suffix) && sel.length >= prefix.length + suffix.length) {
          return sel.slice(prefix.length, sel.length - suffix.length);
        }
        return prefix + sel + suffix;
      });
      return;
    }
    const s = ed.selectionStart;
    const e = ed.selectionEnd;
    const val = ed.value;
    const sel = val.slice(s, e);

    if (
      sel &&
      s >= prefix.length &&
      val.slice(s - prefix.length, s) === prefix &&
      val.slice(e, e + suffix.length) === suffix
    ) {
      replaceRange(s - prefix.length, e + suffix.length, sel, s - prefix.length, e - prefix.length);
      return;
    }

    const inner = sel || placeholder;
    replaceRange(s, e, prefix + inner + suffix, s + prefix.length, s + prefix.length + inner.length);
  }

  function toggleLineList(kind) {
    ed.focus();
    const v = ed.value;
    const s = lineStartOf(v, ed.selectionStart);
    let e = v.indexOf('\n', ed.selectionEnd);
    if (e < 0) e = v.length;

    const lines = v.slice(s, e).split('\n');
    const matchRe =
      kind === 'ul' ? /^\s*[-*+] (?!\[[ xX]\])/ :
      kind === 'ol' ? /^\s*\d+\. / :
      /^\s*[-*+] \[[ xX]\] /;
    const allHave = lines.every((l) => !l.trim() || matchRe.test(l));
    let num = 0;

    const out = lines
      .map((line) => {
        const m = line.match(/^(\s*)(?:(?:[-*+]\s+\[[ xX]\]\s+)|(?:[-*+]\s+)|(?:\d+\.\s+))?(.*)$/);
        const indent = m[1] || '';
        const body = m[2] || '';
        if (allHave) return indent + body;
        if (kind === 'ul') return `${indent}- ${body}`;
        if (kind === 'ol') return `${indent}${++num}. ${body}`;
        return `${indent}- [ ] ${body}`;
      })
      .join('\n');

    replaceRange(s, e, out, s, s + out.length);
  }

  function toggleBlockquote() {
    ed.focus();
    const v = ed.value;
    const s = lineStartOf(v, ed.selectionStart);
    let e = v.indexOf('\n', ed.selectionEnd);
    if (e < 0) e = v.length;
    const lines = v.slice(s, e).split('\n');
    const allQuoted = lines.every((l) => /^\s*>\s?/.test(l));
    const out = lines
      .map((l) => (allQuoted ? l.replace(/^(\s*)>\s?/, '$1') : '> ' + l))
      .join('\n');
    replaceRange(s, e, out, s, s + out.length);
  }

  function setHeadingPrefix(level) {
    ed.focus();
    const v = ed.value;
    const s = lineStartOf(v, ed.selectionStart);
    let e = v.indexOf('\n', ed.selectionEnd);
    if (e < 0) e = v.length;
    const line = v.slice(s, e);
    const cleaned = line.replace(/^#{1,6}\s+/, '');
    const out = level > 0 ? '#'.repeat(level) + ' ' + cleaned : cleaned;
    replaceRange(s, e, out, s + out.length, s + out.length);
  }

  function toggleComment(type) {
    const lang = Glyph.Syntax.LANGUAGES[type];
    const token = lang && lang.comment;
    if (!token) return;
    ed.focus();
    const v = ed.value;
    const s = lineStartOf(v, ed.selectionStart);
    let e = v.indexOf('\n', ed.selectionEnd);
    if (e < 0) e = v.length;
    const lines = v.slice(s, e).split('\n');

    if (token.includes(' ')) {
      const parts = token.split(' ');
      if (parts[1]) {
        const open = parts[0] + ' ';
        const close = ' ' + parts[1];
        const block = v.slice(s, e);
        if (block.trim().startsWith(parts[0]) && block.trim().endsWith(parts[1])) {
          const out = block
            .replace(new RegExp('^(\\s*)' + escapeReg(parts[0]) + '\\s?'), '$1')
            .replace(new RegExp('\\s?' + escapeReg(parts[1]) + '(\\s*)$'), '$1');
          replaceRange(s, e, out, s, s + out.length);
        } else {
          const out = open + block + close;
          replaceRange(s, e, out, s, s + out.length);
        }
        return;
      }
    }

    const rawPrefix = token.trim();
    const prefRe = new RegExp('^(\\s*)' + escapeReg(rawPrefix) + ' ?');
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    const allCommented = nonEmpty.length > 0 && nonEmpty.every((l) => prefRe.test(l));

    const out = lines
      .map((l) => {
        if (!l.trim()) return l;
        return allCommented ? l.replace(prefRe, '$1') : l.replace(/^(\s*)/, '$1' + token);
      })
      .join('\n');
    replaceRange(s, e, out, s, s + out.length);
  }

  function indentLines(outdent) {
    ed.focus();
    const v = ed.value;
    const selStart = ed.selectionStart;
    const selEnd = ed.selectionEnd;

    if (!outdent && selStart === selEnd) {
      replaceRange(selStart, selEnd, '  ', selStart + 2, selStart + 2);
      return;
    }

    const s = lineStartOf(v, selStart);
    let e = v.indexOf('\n', selEnd);
    if (e < 0) e = v.length;
    if (selEnd > selStart && v[selEnd - 1] === '\n') {
      e = selEnd - 1;
    }
    const lines = v.slice(s, e).split('\n');
    const out = lines
      .map((l) => (outdent ? l.replace(/^(?:  |\t)/, '') : '  ' + l))
      .join('\n');
    replaceRange(s, e, out, s, s + out.length);
  }

  function moveLines(dir) {
    ed.focus();
    const v = ed.value;
    const s = lineStartOf(v, ed.selectionStart);
    let e = v.indexOf('\n', ed.selectionEnd);
    if (e < 0) e = v.length;

    if (dir < 0) {
      if (s === 0) return;
      const prevStart = lineStartOf(v, s - 1);
      const prevLine = v.slice(prevStart, s - 1);
      const block = v.slice(s, e);
      const out = block + '\n' + prevLine;
      replaceRange(prevStart, e, out, prevStart, prevStart + block.length);
    } else {
      if (e >= v.length) return;
      let nextEnd = v.indexOf('\n', e + 1);
      if (nextEnd < 0) nextEnd = v.length;
      const block = v.slice(s, e);
      const nextLine = v.slice(e + 1, nextEnd);
      const out = nextLine + '\n' + block;
      const newStart = s + nextLine.length + 1;
      replaceRange(s, nextEnd, out, newStart, newStart + block.length);
    }
  }

  function duplicateSelectionOrLine() {
    ed.focus();
    const s = ed.selectionStart;
    const e = ed.selectionEnd;
    const v = ed.value;
    if (s !== e) {
      const sel = v.slice(s, e);
      const startsAtLineStart = s === 0 || v[s - 1] === '\n';
      const endsAtLineEnd = e === v.length || v[e] === '\n';
      if (startsAtLineStart && endsAtLineEnd) {
        replaceRange(e, e, '\n' + sel, e + 1, e + 1 + sel.length);
      } else {
        replaceRange(e, e, sel, e, e + sel.length);
      }
      return;
    }
    const ls = lineStartOf(v, s);
    let le = v.indexOf('\n', s);
    if (le < 0) le = v.length;
    const line = v.slice(ls, le);
    replaceRange(le, le, '\n' + line, le + 1 + (s - ls), le + 1 + (s - ls));
  }

  /** Compute visual Y (relative to top of scrollable content) of any character offset, wrap-aware! */
  function getVisualOffsetY(offset) {
    if (!ed) return 0;
    rebuildLineIndex(ed.value);
    const pos = Math.max(0, Math.min(offset, ed.value.length));
    const lineIdx = getLineIndexAt(pos);
    const lh = getLineHeightPx();
    const padTop = getPaddingTopPx();
    const isWrap = wrapEl && wrapEl.classList.contains('word-wrap');

    if (!isWrap) {
      return padTop + lineIdx * lh;
    }

    // Wrap ON: try exact cached wrap tops first + sub-line offset if line wraps
    if (cachedWrapTops && lineIdx < cachedWrapTops.length) {
      let y = padTop + cachedWrapTops[lineIdx];
      if (cachedWrapHeights && cachedWrapHeights[lineIdx] > lh * 1.3) {
        const lineStart = cachedLineStarts[lineIdx];
        if (pos > lineStart) {
          const cs = getComputedStyle(ed);
          const padL = parseFloat(cs.paddingLeft) || 12;
          const padR = parseFloat(cs.paddingRight) || 16;
          const innerW = Math.max(40, ed.clientWidth - padL - padR);
          const m = ensureMirror();
          m.style.fontFamily = cs.fontFamily;
          m.style.fontSize = cs.fontSize;
          m.style.lineHeight = cs.lineHeight;
          m.style.tabSize = cs.tabSize;
          m.style.width = innerW + 'px';
          m.innerHTML = Glyph.Syntax.escHtml(ed.value.slice(lineStart, pos)) + '<span id="__glyph_m">\u200B</span>';
          const marker = m.firstElementChild;
          if (marker) y += marker.offsetTop;
        }
      }
      return y;
    }

    // Fast O(lineIdx) zero-DOM wrap row estimate for huge wrapped files (< 0.3ms for 50,000 lines!)
    const cs = getComputedStyle(ed);
    const padL = parseFloat(cs.paddingLeft) || 12;
    const padR = parseFloat(cs.paddingRight) || 16;
    const innerW = Math.max(40, ed.clientWidth - padL - padR);
    const cw = measureCharWidth(cs);
    const cols = Math.max(8, Math.floor(innerW / cw));
    let rows = 0;
    for (let i = 0; i < lineIdx; i++) {
      const len = getLineLength(i);
      rows += len <= cols ? 1 : Math.ceil(len / cols);
    }
    const subCol = pos - cachedLineStarts[lineIdx];
    rows += Math.floor(subCol / cols);
    return padTop + rows * lh;
  }

  /** Scroll both vertically and horizontally right to the exact undone/redone caret location */
  function scrollOffsetIntoViewForHistory(offset, isHuge) {
    if (!ed) return;
    const isWrap = wrapEl && wrapEl.classList.contains('word-wrap');

    if (isHuge) {
      // Zero synchronous Blink layout on 400KB+ / 25,000+ line files — compute target from cached index & jump on rAF!
      const lineIdx = getLineIndexAt(offset);
      const lh = cachedLineHeight || 25;
      const padTop = cachedPadTop || 10;
      const approxY =
        cachedWrapTops && lineIdx < cachedWrapTops.length
          ? padTop + cachedWrapTops[lineIdx]
          : padTop + lineIdx * lh;
      const viewTop = cachedScrollTop;
      const viewH = cachedClientHeight || 700;
      let nextTop = viewTop;
      let verticalChanged = false;
      if (approxY < viewTop + lh * 1.5 || approxY > viewTop + viewH - lh * 2.5) {
        nextTop = Math.max(0, approxY - viewH * 0.45);
        cachedScrollTop = nextTop;
        verticalChanged = true;
      }
      let nextLeft = cachedScrollLeft;
      let horizChanged = false;
      if (!isWrap) {
        const col = Math.max(0, offset - cachedLineStarts[lineIdx]);
        const cw = cachedCharWidth || 9;
        const x = 12 + col * cw;
        const viewW = cachedClientWidth || 800;
        if (x < cachedScrollLeft + 24 || x > cachedScrollLeft + viewW - 60) {
          nextLeft = Math.max(0, x - viewW * 0.4);
          cachedScrollLeft = nextLeft;
          horizChanged = true;
        }
      }
      if (verticalChanged || horizChanged) {
        requestAnimationFrame(() => {
          if (!ed) return;
          if (verticalChanged) ed.scrollTop = nextTop;
          if (horizChanged) ed.scrollLeft = nextLeft;
          syncScroll(true);
          updateGutter(false);
          if (pendingPaintArgs && canUseViewportVirtualization()) {
            renderOverlayContent(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, false, false, pendingPaintArgs.findScope);
          }
          updateActiveLine();
        });
      }
      return;
    }

    if (isWrap) computeWrappedHeightsIfNeeded();
    const lh = getLineHeightPx();
    const y = getVisualOffsetY(offset);
    const curTop = ed.scrollTop;
    const viewH = ed.clientHeight || cachedClientHeight || 700;
    if (y < curTop + lh * 1.5 || y > curTop + viewH - lh * 2.5) {
      ed.scrollTop = Math.max(0, y - viewH * 0.45);
    }
    if (!isWrap) {
      const lineIdx = getLineIndexAt(offset);
      const col = Math.max(0, offset - cachedLineStarts[lineIdx]);
      const cs = getComputedStyle(ed);
      const cw = measureCharWidth(cs);
      const padL = parseFloat(cs.paddingLeft) || 12;
      const x = padL + col * cw;
      const viewW = ed.clientWidth || cachedClientWidth || 800;
      if (x < ed.scrollLeft + 24 || x > ed.scrollLeft + viewW - 60) {
        ed.scrollLeft = Math.max(0, x - viewW * 0.4);
      }
    }
    syncScroll(true);
    updateGutter(false);
    if (pendingPaintArgs && canUseViewportVirtualization()) {
      renderOverlayContent(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, false, false, pendingPaintArgs.findScope);
    }
    updateActiveLine();
  }

  function scrollOffsetIntoViewIfNeeded(offset) {
    if (!ed) return;
    // Use cached scroll & viewport metrics (NEVER force synchronous Blink layout right after mutating a huge ed.value!)
    if (cachedText.length > HUGE_LAYOUT_GUARD_CHARS) {
      const lineIdx = getLineIndexAt(offset);
      const lh = cachedLineHeight || 25;
      const padTop = cachedPadTop || 10;
      const approxY =
        cachedWrapTops && lineIdx < cachedWrapTops.length
          ? padTop + cachedWrapTops[lineIdx]
          : padTop + lineIdx * lh;
      const viewTop = cachedScrollTop;
      const viewH = cachedClientHeight || 700;
      if (approxY < viewTop + lh || approxY > viewTop + viewH - lh * 2) {
        const nextTop = Math.max(0, approxY - viewH * 0.45);
        cachedScrollTop = nextTop;
        requestAnimationFrame(() => {
          if (ed) { ed.scrollTop = nextTop; syncScroll(false); }
        });
      }
      return;
    }
    const y = getVisualOffsetY(offset);
    const lh = getLineHeightPx();
    const viewTop = cachedScrollTop;
    const viewH = cachedClientHeight || 700;
    if (y < viewTop + lh || y > viewTop + viewH - lh * 2) {
      const nextTop = Math.max(0, y - viewH * 0.45);
      cachedScrollTop = nextTop;
      requestAnimationFrame(() => {
        if (ed) { ed.scrollTop = nextTop; syncScroll(false); }
      });
    }
  }

  /** Fast caret viewport coordinates (< 0.2ms on normal files, < 0.05ms zero-layout on 25,000+ line / 3MB files!) */
  function getCaretViewportCoords(offset) {
    if (!ed) return null;
    rebuildLineIndex(ed.value);
    const pos = Math.max(0, Math.min(typeof offset === 'number' ? offset : (ed.selectionStart || 0), ed.value.length));
    const lineIdx = getLineIndexAt(pos);
    const lineStart = cachedLineStarts[lineIdx] || 0;
    const isWrap = wrapEl && wrapEl.classList.contains('word-wrap');

    // Zero synchronous Blink layout on huge files (> 400KB / 25,000+ lines)
    if (ed.value.length > HUGE_LAYOUT_GUARD_CHARS) {
      const lh = cachedLineHeight || 25;
      const padTop = cachedPadTop || 10;
      const cw = cachedCharWidth || 9;
      const padL = 12;
      const col = Math.max(0, pos - lineStart);
      const edRect = cachedEdRect;
      const lineTopY =
        isWrap && cachedWrapTops && lineIdx < cachedWrapTops.length
          ? padTop + cachedWrapTops[lineIdx]
          : padTop + lineIdx * lh;
      const top = edRect.top + lineTopY - cachedScrollTop;
      const left = edRect.left + padL + col * cw - (isWrap ? 0 : cachedScrollLeft);
      return {
        left: Math.max(edRect.left + 8, Math.min(left, edRect.right - 20)),
        top: Math.max(edRect.top, Math.min(top, edRect.bottom - lh)),
        bottom: Math.max(edRect.top + lh, Math.min(top + lh, edRect.bottom)),
        lineHeight: lh
      };
    }

    const edRect = ed.getBoundingClientRect();
    cachedEdRect = { left: edRect.left, top: edRect.top, right: edRect.right, bottom: edRect.bottom };
    const lh = getLineHeightPx();
    const padTop = getPaddingTopPx();
    const cs = getComputedStyle(ed);
    const padL = parseFloat(cs.paddingLeft) || 12;
    const padR = parseFloat(cs.paddingRight) || 16;

    // Measure ONLY the current line up to caret (capped to last 600 chars for giant single-line files)
    const beforeLine = ed.value.slice(lineStart, pos);
    const m = ensureMirror();
    m.style.fontFamily = cs.fontFamily;
    m.style.fontSize = cs.fontSize;
    m.style.lineHeight = cs.lineHeight;
    m.style.tabSize = cs.tabSize;
    m.style.letterSpacing = cs.letterSpacing || '0px';
    m.style.fontVariantLigatures = cs.fontVariantLigatures || 'none';
    if (isWrap) {
      const innerW = Math.max(40, (ed.clientWidth || cachedClientWidth || 800) - padL - padR);
      m.style.width = innerW + 'px';
      m.style.whiteSpace = 'pre-wrap';
    } else {
      m.style.width = 'auto';
      m.style.whiteSpace = 'pre';
    }
    const sample = beforeLine.length > 600 ? beforeLine.slice(-600) : beforeLine;
    m.innerHTML = Glyph.Syntax.escHtml(sample) + '<span id="__glyph_caret_m">\u200B</span>';
    const marker = m.firstElementChild;
    const markerLeft = marker ? marker.offsetLeft : 0;
    const rawMarkerTop = marker ? marker.offsetTop : 0;
    m.textContent = '';

    // Snap sub-row wrap offset to exact lineHeight multiples so inline-baseline (+2px) never misaligns ghost text!
    const wrapSubRowTop = isWrap && rawMarkerTop > lh * 0.5 ? Math.round(rawMarkerTop / lh) * lh : 0;
    if (isWrap && !cachedWrapTops) {
      computeWrappedHeightsIfNeeded();
    }

    let lineTopY;
    if (isWrap && cachedWrapTops && lineIdx < cachedWrapTops.length) {
      lineTopY = padTop + cachedWrapTops[lineIdx];
    } else {
      lineTopY = padTop + lineIdx * lh;
    }

    const top = edRect.top + lineTopY + wrapSubRowTop - ed.scrollTop;
    const left = edRect.left + padL + markerLeft - (isWrap ? 0 : ed.scrollLeft);
    return {
      left: Math.max(edRect.left + 8, Math.min(left, edRect.right - 20)),
      top: Math.max(edRect.top, Math.min(top, edRect.bottom - lh)),
      bottom: Math.max(edRect.top + lh, Math.min(top + lh, edRect.bottom)),
      lineHeight: lh
    };
  }

  /** Center a match or offset cleanly in the viewport (handles wrap, virtualized overlay, exact .fm-cur, and horizontal scroll!) */
  function scrollMatchToCenter(start, end, selectInTextarea = true) {
    if (!ed) return;
    rebuildLineIndex(ed.value);
    if (selectInTextarea) {
      ed.setSelectionRange(start, end);
    }

    const lh = getLineHeightPx();
    const viewH = ed.clientHeight || cachedClientHeight || 700;
    const isWrap = wrapEl && wrapEl.classList.contains('word-wrap');
    if (isWrap) {
      computeWrappedHeightsIfNeeded();
    }
    let targetY = null;
    let targetH = lh;

    // 1. If overlay is rendered with the exact .fm-cur mark already in DOM, read its pixel-exact Y!
    if (lastOverlayMode && hlInner) {
      const curMark = hlInner.querySelector('.fm-cur');
      if (curMark) {
        const markRect = curMark.getBoundingClientRect();
        const innerRect = hlInner.getBoundingClientRect();
        const padTop = getPaddingTopPx();
        targetY = padTop + renderedStartY + (markRect.top - innerRect.top);
        targetH = markRect.height || lh;
      }
    }

    // 2. Fallback: exact wrap-aware visual Y (works even when virtualized window doesn't hold .fm-cur yet!)
    if (targetY === null) {
      targetY = getVisualOffsetY(start);
    }

    // Center vertically in the visible editor pane
    ed.scrollTop = Math.max(0, targetY - (viewH - targetH) / 2);

    // Center horizontally when word-wrap is OFF and match is off-screen
    if (!isWrap) {
      const lineIdx = getLineIndexAt(start);
      const col = start - cachedLineStarts[lineIdx];
      const cs = getComputedStyle(ed);
      const cw = measureCharWidth(cs);
      const padL = parseFloat(cs.paddingLeft) || 12;
      const x = padL + col * cw;
      const viewW = ed.clientWidth || 800;
      if (x < ed.scrollLeft + 24 || x > ed.scrollLeft + viewW - 60) {
        ed.scrollLeft = Math.max(0, x - viewW * 0.4);
      }
    }

    syncScroll(true);
    updateGutter(false);
    if (pendingPaintArgs && canUseViewportVirtualization()) {
      renderOverlayContent(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, false, false, pendingPaintArgs.findScope);
      // Post-render fine-tune: now that .fm-cur is in the rendered window, verify pixel-exact centering!
      if (lastOverlayMode && hlInner) {
        const curMark = hlInner.querySelector('.fm-cur');
        if (curMark) {
          const edRect = ed.getBoundingClientRect();
          const mRect = curMark.getBoundingClientRect();
          const desiredMid = edRect.top + viewH / 2;
          const actualMid = (mRect.top + mRect.bottom) / 2;
          const delta = actualMid - desiredMid;
          if (Math.abs(delta) > lh * 1.2) {
            ed.scrollTop = Math.max(0, ed.scrollTop + delta);
            syncScroll(true);
            updateGutter(false);
            renderOverlayContent(pendingPaintArgs.type, pendingPaintArgs.findMatches, pendingPaintArgs.currentFindIdx, false, false, pendingPaintArgs.findScope);
          }
        }
      }
    }
    updateCursorVisuals();
  }

  function jumpToLine(lineNum) {
    if (!ed) return;
    rebuildLineIndex(ed.value);
    const target = Math.max(1, Math.min(Number(lineNum) || 1, cachedLineCount));
    const offset = cachedLineStarts[target - 1] || 0;
    ed.focus();
    scrollMatchToCenter(offset, offset, true);
  }

  /* ---------- Smart Keydown Handling ---------- */
  const PAIRS = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
  const CLOSERS = new Set([')', ']', '}', '"', "'", '`']);

  function getWholeLineBounds(fromLine, toLine) {
    const lo = Math.max(0, Math.min(fromLine, toLine));
    const hi = Math.min(cachedLineCount - 1, Math.max(fromLine, toLine));
    const start = cachedLineStarts[lo];
    const end = hi + 1 < cachedLineCount ? cachedLineStarts[hi + 1] - 1 : ed.value.length;
    return { start, end };
  }

  /** Whole-line selection via Ctrl+Shift+ArrowUp / Ctrl+Shift+ArrowDown (never leaves partial lines!) */
  function selectWholeLinesByDirection(dir) {
    if (!ed) return;
    rebuildLineIndex(ed.value);
    if (!cachedLineCount) return;

    const s = ed.selectionStart || 0;
    const end = ed.selectionEnd || 0;

    // Check if we are continuing an active whole-line selection
    let continuing = false;
    if (lineSelAnchor >= 0 && lineSelFocus >= 0 && lineSelAnchor < cachedLineCount && lineSelFocus < cachedLineCount) {
      const expected = getWholeLineBounds(lineSelAnchor, lineSelFocus);
      if (s === expected.start && end === expected.end) {
        continuing = true;
      }
    }

    if (continuing) {
      lineSelFocus = Math.max(0, Math.min(cachedLineCount - 1, lineSelFocus + dir));
    } else {
      const startLine = getLineIndexAt(s);
      const endOffset = end > s && ed.value.charCodeAt(end - 1) === 10 ? end - 1 : end;
      const endLine = getLineIndexAt(endOffset);
      const wholeBounds = getWholeLineBounds(startLine, endLine);
      const alreadyWhole = s === wholeBounds.start && end === wholeBounds.end && (end > s || wholeBounds.start === wholeBounds.end);

      if (alreadyWhole) {
        if (dir > 0) {
          lineSelAnchor = startLine;
          lineSelFocus = Math.min(cachedLineCount - 1, endLine + 1);
        } else {
          lineSelAnchor = endLine;
          lineSelFocus = Math.max(0, startLine - 1);
        }
      } else {
        // Snap partial / caret line selection to the FULL line(s) immediately!
        if (dir > 0) {
          lineSelAnchor = startLine;
          lineSelFocus = endLine;
        } else {
          lineSelAnchor = endLine;
          lineSelFocus = startLine;
        }
      }
    }

    const bounds = getWholeLineBounds(lineSelAnchor, lineSelFocus);
    const direction = lineSelFocus < lineSelAnchor ? 'backward' : 'forward';
    ed.focus();
    ed.setSelectionRange(bounds.start, bounds.end, direction);
    const focusOffset = lineSelFocus < lineSelAnchor ? bounds.start : bounds.end;
    scrollOffsetIntoViewIfNeeded(focusOffset);
    updateCursorVisuals();
    if (typeof opts.onSelectionChange === 'function') opts.onSelectionChange();
  }

  function onKeyDown(e) {
    // Alt+Shift+Arrows: Column / Box Selection!
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      if (e.key === 'ArrowUp') moveColumnSelection(-1, 0);
      else if (e.key === 'ArrowDown') moveColumnSelection(1, 0);
      else if (e.key === 'ArrowLeft') moveColumnSelection(0, -1);
      else if (e.key === 'ArrowRight') moveColumnSelection(0, 1);
      return;
    }

    // Active Column / Box Selection editing (simultaneous multi-line typing, Backspace, Delete, Esc)
    if (colSel) {
      if (e.key === 'Escape') {
        e.preventDefault();
        clearColumnSelection();
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'Backspace') {
          e.preventDefault();
          applyColumnTextEdit('', 'backspace');
          return;
        }
        if (e.key === 'Delete') {
          e.preventDefault();
          applyColumnTextEdit('', 'delete');
          return;
        }
        if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          applyColumnTextEdit('  ', 'replace');
          return;
        }
        if (e.key.length === 1) {
          e.preventDefault();
          applyColumnTextEdit(e.key, 'replace');
          return;
        }
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'].includes(e.key)) {
          clearColumnSelection();
        }
      }
    }

    // Clear multi-word selection on Escape; delete all multi-selected words on Backspace/Delete
    if (multiRanges.length) {
      if (e.key === 'Escape') {
        clearMultiSelections();
        return;
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (!guardWritable()) return;
        transformMultiRanges(() => '');
        clearMultiSelections();
        return;
      }
    }

    // Ctrl+Shift+ArrowUp / ArrowDown: Whole-line selection (without partial-line cutoff or trailing \n!)
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      selectWholeLinesByDirection(e.key === 'ArrowDown' ? 1 : -1);
      return;
    }

    // Reset whole-line anchor on any other non-modifier key
    if (!['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
      lineSelAnchor = -1;
      lineSelFocus = -1;
    }

    // Fast per-tab Undo / Redo (zero Chromium EditCommand lag!)
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault();
        redo();
        return;
      }
    }

    const type = typeof opts.getType === 'function' ? opts.getType() : 'plain';
    const autoClose = typeof opts.getAutoClose === 'function' ? opts.getAutoClose() : true;

    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      indentLines(e.shiftKey);
      return;
    }

    if (e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      moveLines(e.key === 'ArrowUp' ? -1 : 1);
      return;
    }

    // Block mutating shortcuts/pairs immediately in Read-Only mode
    if (isReadOnly && !e.ctrlKey && !e.metaKey && (e.key === 'Tab' || e.key === 'Enter' || e.key === 'Backspace' || e.key === 'Delete' || e.key.length === 1)) {
      e.preventDefault();
      guardWritable();
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && ed.selectionStart === ed.selectionEnd) {
      const p = ed.selectionStart;
      const ls = lineStartOf(ed.value, p);
      const lineBefore = ed.value.slice(ls, p);
      const nextChar = ed.value[p] || '';

      if (type === 'md') {
        const taskM = lineBefore.match(/^(\s*)([-*+])\s+\[[ xX]\]\s(.*)$/);
        if (taskM) {
          e.preventDefault();
          if (!taskM[3].trim()) replaceRange(ls, p, '', ls, ls);
          else replaceRange(p, p, `\n${taskM[1]}${taskM[2]} [ ] `, p + taskM[1].length + 7, p + taskM[1].length + 7);
          return;
        }
        const listM = lineBefore.match(/^(\s*)(?:([-*+])|(\d+)\.)\s(.*)$/);
        if (listM) {
          e.preventDefault();
          if (!listM[4].trim()) {
            replaceRange(ls, p, '', ls, ls);
          } else {
            const marker = listM[3] ? `${Number(listM[3]) + 1}. ` : `${listM[2]} `;
            const ins = `\n${listM[1]}${marker}`;
            replaceRange(p, p, ins, p + ins.length, p + ins.length);
          }
          return;
        }
        const bqM = lineBefore.match(/^(\s*>\s?)(.*)$/);
        if (bqM) {
          e.preventDefault();
          if (!bqM[2].trim()) replaceRange(ls, p, '', ls, ls);
          else replaceRange(p, p, `\n${bqM[1]}`, p + bqM[1].length + 1, p + bqM[1].length + 1);
          return;
        }
      }

      const indentM = lineBefore.match(/^(\s+)/);
      const baseIndent = indentM ? indentM[1] : '';
      const trimmed = lineBefore.trimEnd();
      const opensBlock = trimmed.endsWith('{') || (type === 'py' && trimmed.endsWith(':'));

      if (opensBlock && nextChar === '}') {
        e.preventDefault();
        const ins = `\n${baseIndent}  \n${baseIndent}`;
        const caret = p + 1 + baseIndent.length + 2;
        replaceRange(p, p, ins, caret, caret);
        return;
      }
      if (baseIndent || opensBlock) {
        e.preventDefault();
        const extra = opensBlock ? '  ' : '';
        const ins = `\n${baseIndent}${extra}`;
        replaceRange(p, p, ins, p + ins.length, p + ins.length);
        return;
      }
    }

    if (autoClose && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const s = ed.selectionStart;
      const end = ed.selectionEnd;

      if (e.key === 'Backspace' && s === end && s > 0) {
        const prev = ed.value[s - 1];
        const next = ed.value[s];
        if (PAIRS[prev] && PAIRS[prev] === next) {
          e.preventDefault();
          replaceRange(s - 1, s + 1, '', s - 1, s - 1);
          return;
        }
      }

      if (CLOSERS.has(e.key) && s === end && ed.value[s] === e.key) {
        e.preventDefault();
        ed.setSelectionRange(s + 1, s + 1);
        return;
      }

      if (PAIRS[e.key]) {
        const close = PAIRS[e.key];
        if (s !== end) {
          e.preventDefault();
          const sel = ed.value.slice(s, end);
          replaceRange(s, end, e.key + sel + close, s + 1, end + 1);
          return;
        }
        const prevChar = ed.value[s - 1] || '';
        const nextChar = ed.value[s] || '';
        if (e.key === "'" && /\w/.test(prevChar)) return;
        if (!nextChar || /[\s)\]},;:.]/.test(nextChar)) {
          e.preventDefault();
          replaceRange(s, s, e.key + close, s + 1, s + 1);
          return;
        }
      }
    }
  }

  function escapeReg(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  Glyph.CodeEditor = {
    init,
    paint,
    paintNow,
    invalidateMetrics,
    syncOverlayBox,
    syncScroll,
    updateGutter,
    updateActiveLine,
    updateCursorVisuals,
    getCursorLineCol,
    getLineIndexAt,
    getLineCount,
    getLineStart,
    setActiveTab,
    syncTabContentExternal,
    clearTabHistory,
    canUndo: () => getHistory().undo.length > 0,
    canRedo: () => getHistory().redo.length > 0,
    undo,
    redo,
    replaceRange,
    deleteLine,
    selectLine,
    selectWholeLinesByDirection,
    wrapSelection,
    toggleLineList,
    toggleBlockquote,
    setHeadingPrefix,
    toggleComment,
    indentLines,
    moveLines,
    duplicateSelectionOrLine,
    scrollMatchToCenter,
    jumpToLine,
    getCaretViewportCoords,
    getLineHeightPx,
    getScrollTop: () => cachedScrollTop,
    getMultiSelections,
    setMultiSelections,
    clearMultiSelections,
    setWordHighlights,
    clearWordHighlights,
    getWordHighlights,
    setSqlPairHighlights,
    clearSqlPairHighlights,
    getSqlPairHighlights,
    transformMultiRanges,
    getMultiSelectionJoinedText,
    // v1.0.4 APIs: Read-Only, Bookmarks, Code Folding, Column Selection
    setReadOnly,
    isReadOnly: () => isReadOnly,
    toggleBookmark,
    getBookmarks,
    clearBookmarks,
    nextBookmark,
    prevBookmark,
    getBookmarkedText,
    deleteBookmarkedLines,
    foldLine,
    unfoldLine,
    foldAtCursor,
    unfoldAtCursor,
    foldAll,
    unfoldAll,
    hasActiveFolds,
    getUnfoldedValue,
    unfoldString,
    getColumnSelection,
    setColumnSelection,
    clearColumnSelection,
    moveColumnSelection,
    getColumnSelectedText,
    applyColumnTextEdit
  };
})(window);
