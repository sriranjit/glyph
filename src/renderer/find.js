'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const opts = { matchCase: false, wholeWord: false, regex: false, escape: false };
  const MAX_VISUAL_MATCHES = 20000;
  let matches = []; // For code: [{start, end}]. For rich: [Range]. For tracker: [Element]
  let matchesTruncated = false;
  let activeIdx = -1;
  let isOpen = false;
  let els = {};
  let hooks = {};
  let queryDebounceTimer = 0;

  /** Interpret \n, \r, \t, \\ escape sequences safely in a single pass */
  function unescapeEscapes(str) {
    return String(str || '').replace(/\\([nrt\\])/g, (_m, ch) => {
      if (ch === 'n') return '\n';
      if (ch === 'r') return '\r';
      if (ch === 't') return '\t';
      if (ch === '\\') return '\\';
      return _m;
    });
  }

  function init(elements, callbacks) {
    els = elements;
    hooks = callbacks || {};

    els.query.addEventListener('input', () => {
      activeIdx = -1;
      clearTimeout(queryDebounceTimer);
      const ed = hooks.getCodeEl && hooks.getCodeEl();
      const len = !isRichMode() && !isTrackerMode() && ed ? ed.value.length : 0;
      const delay = len > 500000 ? 150 : len > 80000 ? 75 : 0;
      if (delay > 0) {
        queryDebounceTimer = setTimeout(() => recompute(true), delay);
      } else {
        recompute(true);
      }
    });
    els.query.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(queryDebounceTimer);
        if (!matches.length && els.query.value) recompute(false);
        navigate(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });
    els.replace.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) replaceAll();
        else replaceOne();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });

    els.btnCase.addEventListener('click', () => {
      opts.matchCase = !opts.matchCase;
      els.btnCase.classList.toggle('active', opts.matchCase);
      activeIdx = -1;
      recompute(true);
    });
    els.btnWord.addEventListener('click', () => {
      opts.wholeWord = !opts.wholeWord;
      els.btnWord.classList.toggle('active', opts.wholeWord);
      activeIdx = -1;
      recompute(true);
    });
    els.btnRegex.addEventListener('click', () => {
      opts.regex = !opts.regex;
      els.btnRegex.classList.toggle('active', opts.regex);
      activeIdx = -1;
      recompute(true);
    });
    if (els.btnEscape) {
      els.btnEscape.addEventListener('click', () => {
        opts.escape = !opts.escape;
        els.btnEscape.classList.toggle('active', opts.escape);
        activeIdx = -1;
        recompute(true);
      });
    }

    els.btnToggleReplace.addEventListener('click', () => {
      els.replaceRow.classList.toggle('hide');
      els.btnToggleReplace.classList.toggle('active', !els.replaceRow.classList.contains('hide'));
    });

    els.btnPrev.addEventListener('click', () => navigate(-1));
    els.btnNext.addEventListener('click', () => navigate(1));
    els.btnRepOne.addEventListener('click', replaceOne);
    els.btnRepAll.addEventListener('click', replaceAll);
    els.btnClose.addEventListener('click', close);
  }

  function buildRegex(globalFlag = true) {
    const q = els.query ? els.query.value : '';
    if (!q) {
      if (els.query) els.query.classList.remove('invalid');
      return null;
    }
    try {
      let src;
      if (opts.regex) {
        src = q;
      } else {
        const needle = opts.escape ? unescapeEscapes(q) : q;
        src = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }
      if (opts.wholeWord) src = `\\b(?:${src})\\b`;
      const flags = (opts.matchCase ? '' : 'i') + (opts.regex ? 'm' : '') + (globalFlag ? 'g' : '');
      const re = new RegExp(src, flags);
      if (els.query) els.query.classList.remove('invalid');
      return re;
    } catch {
      if (els.query) els.query.classList.add('invalid');
      return null;
    }
  }

  function getResolvedReplacement() {
    const raw = els.replace ? els.replace.value : '';
    // Support \n, \t, \r, \\ in BOTH Regex mode (.*) and Escape mode (\n)
    return (opts.regex || opts.escape) ? unescapeEscapes(raw) : raw;
  }

  function isRichMode() {
    return typeof hooks.isRich === 'function' && hooks.isRich();
  }

  function isTrackerMode() {
    return typeof hooks.isTracker === 'function' && hooks.isTracker();
  }

  function clearTrackerHighlights() {
    const trk = hooks.getTrackerEl && hooks.getTrackerEl();
    if (!trk) return;
    trk.querySelectorAll('.trk-find-hit, .trk-find-cur').forEach((el) => {
      el.classList.remove('trk-find-hit', 'trk-find-cur');
    });
  }

  function collectTrackerMatches(re) {
    const trk = hooks.getTrackerEl && hooks.getTrackerEl();
    if (!trk || !re) return [];
    const hits = [];
    const r = new RegExp(re.source, re.flags.replace('g', ''));
    trk.querySelectorAll('.trk-cell-input, .trk-sec-name, .trk-title-input').forEach((el) => {
      const val = el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' ? el.value : (el.textContent || '');
      if (val && r.test(val)) hits.push(el);
    });
    return hits;
  }

  function applyTrackerHighlights(elsList, curIdx) {
    clearTrackerHighlights();
    for (let i = 0; i < elsList.length; i++) {
      elsList[i].classList.add(i === curIdx ? 'trk-find-cur' : 'trk-find-hit');
    }
  }

  function clearCssHighlights() {
    try {
      if (global.CSS && global.CSS.highlights) {
        global.CSS.highlights.delete('glyph-find');
        global.CSS.highlights.delete('glyph-find-current');
      }
    } catch {}
  }

  function applyRichCssHighlights(ranges, curIdx) {
    clearCssHighlights();
    try {
      if (!global.CSS || !global.CSS.highlights || typeof global.Highlight !== 'function') return;
      if (!ranges.length) return;
      const other = [];
      for (let i = 0; i < ranges.length; i++) {
        if (i !== curIdx) other.push(ranges[i]);
      }
      if (other.length) {
        global.CSS.highlights.set('glyph-find', new global.Highlight(...other));
      }
      if (curIdx >= 0 && ranges[curIdx]) {
        global.CSS.highlights.set('glyph-find-current', new global.Highlight(ranges[curIdx]));
      }
    } catch {}
  }

  function collectRichRanges(re) {
    const rt = hooks.getRichEl();
    if (!rt || !re) return [];
    const nodes = [];
    const walker = document.createTreeWalker(rt, NodeFilter.SHOW_TEXT);
    let text = '';
    let n;
    while ((n = walker.nextNode())) {
      nodes.push({ node: n, offset: text.length, len: n.data.length });
      text += n.data;
    }
    if (!nodes.length) return [];

    const locate = (pos) => {
      let lo = 0, hi = nodes.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const item = nodes[mid];
        if (pos < item.offset) hi = mid - 1;
        else if (pos >= item.offset + item.len) lo = mid + 1;
        else return [item.node, pos - item.offset];
      }
      const last = nodes[nodes.length - 1];
      return [last.node, last.len];
    };

    const ranges = [];
    const r = new RegExp(re.source, re.flags);
    let m;
    let safety = 0;
    while ((m = r.exec(text)) !== null && safety++ < 10000) {
      if (m[0].length === 0) { r.lastIndex++; continue; }
      const startLoc = locate(m.index);
      const endLoc = locate(m.index + m[0].length - 1);
      const range = document.createRange();
      range.setStart(startLoc[0], startLoc[1]);
      range.setEnd(endLoc[0], endLoc[1] + 1);
      ranges.push(range);
    }
    return ranges;
  }

  function collectCodeMatches(re) {
    const ed = hooks.getCodeEl();
    matchesTruncated = false;
    if (!ed || !re) return [];
    const val = ed.value;
    const list = [];

    // Ultra-fast indexOf search when Regex & Whole-Word are OFF (10x faster on multi-MB files!)
    if (!opts.regex && !opts.wholeWord) {
      const rawQ = els.query ? els.query.value : '';
      const needle = opts.escape ? unescapeEscapes(rawQ) : rawQ;
      if (!needle) return [];
      const hay = opts.matchCase ? val : val.toLowerCase();
      const target = opts.matchCase ? needle : needle.toLowerCase();
      const nLen = target.length;
      let pos = 0;
      while ((pos = hay.indexOf(target, pos)) !== -1) {
        if (list.length >= MAX_VISUAL_MATCHES) {
          matchesTruncated = true;
          break;
        }
        list.push({ start: pos, end: pos + nLen });
        pos += nLen;
      }
      return list;
    }

    const r = new RegExp(re.source, re.flags);
    let m;
    while ((m = r.exec(val)) !== null) {
      if (m[0].length === 0) { r.lastIndex++; continue; }
      if (list.length >= MAX_VISUAL_MATCHES) {
        matchesTruncated = true;
        break;
      }
      list.push({ start: m.index, end: m.index + m[0].length });
    }
    return list;
  }

  function updateCountUi() {
    if (!els.count) return;
    const q = els.query.value;
    if (!q) {
      els.count.textContent = '';
      els.count.classList.remove('none');
      return;
    }
    if (!matches.length) {
      els.count.textContent = 'No results';
      els.count.classList.add('none');
      return;
    }
    els.count.classList.remove('none');
    const totalLabel = matchesTruncated ? `${matches.length}+` : `${matches.length}`;
    els.count.textContent = activeIdx >= 0 ? `${activeIdx + 1} / ${totalLabel}` : `${totalLabel} found`;
  }

  function recompute(jumpToFirst = false) {
    if (!isOpen) {
      matches = [];
      matchesTruncated = false;
      activeIdx = -1;
      clearCssHighlights();
      clearTrackerHighlights();
      if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1);
      return;
    }
    const re = buildRegex(true);
    if (!re) {
      matches = [];
      matchesTruncated = false;
      activeIdx = -1;
      clearCssHighlights();
      clearTrackerHighlights();
      updateCountUi();
      if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1);
      return;
    }

    if (isTrackerMode()) {
      clearCssHighlights();
      matches = collectTrackerMatches(re);
      matchesTruncated = false;
      if (activeIdx >= matches.length) activeIdx = matches.length ? 0 : -1;
      if (jumpToFirst && matches.length && activeIdx < 0) activeIdx = 0;
      applyTrackerHighlights(matches, activeIdx);
      if (jumpToFirst && activeIdx >= 0 && matches[activeIdx]) {
        matches[activeIdx].scrollIntoView({ block: 'center', behavior: 'instant' });
      }
      if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1);
    } else if (isRichMode()) {
      clearTrackerHighlights();
      matches = collectRichRanges(re);
      matchesTruncated = false;
      if (activeIdx >= matches.length) activeIdx = matches.length ? 0 : -1;
      if (jumpToFirst && matches.length && activeIdx < 0) activeIdx = 0;
      applyRichCssHighlights(matches, activeIdx);
      if (jumpToFirst && activeIdx >= 0) scrollRichMatchIntoView(matches[activeIdx]);
      if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1);
    } else {
      clearCssHighlights();
      clearTrackerHighlights();
      matches = collectCodeMatches(re);
      if (activeIdx >= matches.length) activeIdx = matches.length ? 0 : -1;
      if (jumpToFirst && matches.length && activeIdx < 0) {
        const ed = hooks.getCodeEl();
        const cursor = ed ? ed.selectionStart : 0;
        const nextIdx = matches.findIndex((m) => m.start >= cursor);
        activeIdx = nextIdx >= 0 ? nextIdx : 0;
      }
      // Paint overlay FIRST so .fm-cur exists for exact wrap-aware centering!
      if (hooks.onVisualUpdate) hooks.onVisualUpdate(matches, activeIdx);
      if (jumpToFirst && activeIdx >= 0 && matches[activeIdx]) {
        scrollCodeMatchIntoView(matches[activeIdx], false);
      }
    }
    updateCountUi();
  }

  function scrollRichMatchIntoView(range) {
    if (!range) return;
    try {
      const rt = hooks.getRichEl && hooks.getRichEl();
      const rect = range.getBoundingClientRect();
      if (rt && (rect.height > 0 || rect.width > 0)) {
        const rtRect = rt.getBoundingClientRect();
        const targetTop = rt.scrollTop + (rect.top - rtRect.top) - (rt.clientHeight - rect.height) / 2;
        rt.scrollTop = Math.max(0, targetTop);
        return;
      }
      const el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      if (el) el.scrollIntoView({ block: 'center', behavior: 'instant' });
    } catch {}
  }

  function scrollCodeMatchIntoView(match, selectInTextarea = true) {
    if (!match) return;
    Glyph.CodeEditor.scrollMatchToCenter(match.start, match.end, selectInTextarea);
  }

  function navigate(dir) {
    if (!isOpen) return;
    const re = buildRegex(true);
    if (!re) return;
    if (!matches.length) recompute(false);
    if (!matches.length) return;

    if (activeIdx < 0) {
      activeIdx = dir > 0 ? 0 : matches.length - 1;
    } else {
      activeIdx = (activeIdx + dir + matches.length) % matches.length;
    }

    if (isTrackerMode()) {
      applyTrackerHighlights(matches, activeIdx);
      const target = matches[activeIdx];
      if (target) {
        target.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
    } else if (isRichMode()) {
      applyRichCssHighlights(matches, activeIdx);
      const range = matches[activeIdx];
      const sel = global.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      scrollRichMatchIntoView(range);
    } else {
      // Paint overlay FIRST so .fm-cur is on the NEW match, then center accurately!
      if (hooks.onVisualUpdate) hooks.onVisualUpdate(matches, activeIdx);
      scrollCodeMatchIntoView(matches[activeIdx], true);
    }
    updateCountUi();
  }

  function insertRichReplacementText(range, text) {
    range.deleteContents();
    if (text.includes('\n')) {
      const frag = document.createDocumentFragment();
      const parts = text.split('\n');
      for (let i = 0; i < parts.length; i++) {
        if (i > 0) frag.appendChild(document.createElement('br'));
        if (parts[i]) frag.appendChild(document.createTextNode(parts[i]));
      }
      range.insertNode(frag);
    } else {
      range.insertNode(document.createTextNode(text));
    }
  }

  function replaceOne() {
    if (isTrackerMode()) return;
    const reSingle = buildRegex(false);
    if (!reSingle) return;
    const rep = getResolvedReplacement();

    if (!matches.length) {
      recompute(true);
      if (!matches.length) return;
    }
    if (activeIdx < 0) activeIdx = 0;

    if (isRichMode()) {
      const range = matches[activeIdx];
      if (!range) return;
      const matchedTxt = range.toString();
      const replaced = opts.regex ? matchedTxt.replace(reSingle, rep) : rep;
      insertRichReplacementText(range, replaced);
      hooks.getRichEl().normalize();
      if (hooks.onRichEdited) hooks.onRichEdited();
      recompute(false);
      if (matches.length) {
        activeIdx = activeIdx % matches.length;
        applyRichCssHighlights(matches, activeIdx);
        scrollRichMatchIntoView(matches[activeIdx]);
      }
      updateCountUi();
      return;
    }

    const ed = hooks.getCodeEl();
    const m = matches[activeIdx];
    if (!m) return;
    const matchedTxt = ed.value.slice(m.start, m.end);
    const replaced = opts.regex ? matchedTxt.replace(reSingle, rep) : rep;
    Glyph.CodeEditor.replaceRange(m.start, m.end, replaced, m.start + replaced.length, m.start + replaced.length);
    els.replace.focus();
    recompute(false);
    if (matches.length) {
      activeIdx = activeIdx % matches.length;
      if (hooks.onVisualUpdate) hooks.onVisualUpdate(matches, activeIdx);
      scrollCodeMatchIntoView(matches[activeIdx], false);
    }
    updateCountUi();
  }

  function replaceAll() {
    if (isTrackerMode()) return;
    const reGlobal = buildRegex(true);
    const reSingle = buildRegex(false);
    if (!reGlobal || !reSingle) return;
    const rep = getResolvedReplacement();

    if (isRichMode()) {
      const ranges = collectRichRanges(reGlobal);
      if (!ranges.length) return;
      for (let i = ranges.length - 1; i >= 0; i--) {
        const g = ranges[i];
        const t = g.toString();
        const replaced = opts.regex ? t.replace(reSingle, rep) : rep;
        insertRichReplacementText(g, replaced);
      }
      hooks.getRichEl().normalize();
      if (hooks.onRichEdited) hooks.onRichEdited();
      if (hooks.onToast) hooks.onToast(`Replaced ${ranges.length} occurrence${ranges.length === 1 ? '' : 's'}`, 'success');
      activeIdx = -1;
      recompute(false);
      return;
    }

    // Ultra-fast single-pass Replace All (instant even on multi-MB files!)
    const ed = hooks.getCodeEl();
    const orig = ed.value;
    let count = 0;
    let nextVal;

    if (!opts.regex && !opts.wholeWord && opts.matchCase) {
      const rawQ = els.query ? els.query.value : '';
      const needle = opts.escape ? unescapeEscapes(rawQ) : rawQ;
      if (!needle) return;
      const parts = orig.split(needle);
      count = parts.length - 1;
      if (!count) return;
      nextVal = parts.join(rep);
    } else if (opts.regex) {
      if (!rep.includes('$')) {
        nextVal = orig.replace(reGlobal, () => {
          count++;
          return rep;
        });
      } else {
        const cr = new RegExp(reGlobal.source, reGlobal.flags);
        let cm;
        while ((cm = cr.exec(orig)) !== null) {
          if (cm[0].length === 0) { cr.lastIndex++; continue; }
          count++;
        }
        if (!count) return;
        nextVal = orig.replace(reGlobal, rep);
      }
      if (!count) return;
    } else {
      nextVal = orig.replace(reGlobal, () => {
        count++;
        return rep;
      });
      if (!count) return;
    }

    const prevScroll = Glyph.CodeEditor.getScrollTop ? Glyph.CodeEditor.getScrollTop() : 0;
    Glyph.CodeEditor.replaceRange(0, orig.length, nextVal, 0, 0, { focus: false, preserveScroll: true });
    // Restore scrollTop on next frame to avoid forcing synchronous 60k-line Blink layout right after ed.value mutation!
    if (prevScroll > 0) {
      requestAnimationFrame(() => {
        ed.scrollTop = prevScroll;
        Glyph.CodeEditor.syncScroll(true);
      });
    }
    if (orig.length > 100000) {
      requestAnimationFrame(() => els.replace && els.replace.focus());
    } else {
      els.replace.focus();
    }
    if (hooks.onToast) hooks.onToast(`Replaced ${count} occurrence${count === 1 ? '' : 's'}`, 'success');
    activeIdx = -1;
    recompute(false);
  }

  function open(showReplace = false) {
    isOpen = true;
    els.widget.classList.remove('hide');
    els.replaceRow.classList.toggle('hide', !showReplace || isTrackerMode());
    els.btnToggleReplace.classList.toggle('active', showReplace && !isTrackerMode());

    // Pre-fill query with current single-line selection
    let sel = '';
    if (isRichMode()) {
      sel = (global.getSelection() || '').toString();
    } else if (!isTrackerMode()) {
      const ed = hooks.getCodeEl();
      if (ed) sel = ed.value.slice(ed.selectionStart, ed.selectionEnd);
    }
    if (sel && !sel.includes('\n') && sel.length < 160) {
      els.query.value = sel;
    }

    els.query.focus();
    els.query.select();
    activeIdx = -1;
    recompute(true);
  }

  /**
   * Auto-enable Find & highlight all occurrences of a selected word WITHOUT stealing editor focus or jumping scroll!
   */
  function autoHighlightWord(word, anchorOffset = -1) {
    const clean = String(word || '');
    if (!clean || clean.includes('\n') || clean.length < 2 || clean.length > 100) return;
    if (isTrackerMode()) return;
    isOpen = true;
    els.widget.classList.remove('hide');
    els.query.value = clean;
    activeIdx = -1;
    recompute(false);
    // Mark the occurrence at/overlapping the user's current selection as active without moving scroll or focus
    if (!isRichMode() && matches.length && anchorOffset >= 0) {
      const hitIdx = matches.findIndex((m) => anchorOffset >= m.start && anchorOffset <= m.end);
      if (hitIdx >= 0) {
        activeIdx = hitIdx;
        if (hooks.onVisualUpdate) hooks.onVisualUpdate(matches, activeIdx);
        updateCountUi();
      }
    } else if (isRichMode() && matches.length) {
      const sel = global.getSelection();
      if (sel && sel.rangeCount) {
        const curR = sel.getRangeAt(0);
        const hitIdx = matches.findIndex((r) => {
          try {
            return r.compareBoundaryPoints(Range.START_TO_START, curR) === 0;
          } catch { return false; }
        });
        if (hitIdx >= 0) {
          activeIdx = hitIdx;
          applyRichCssHighlights(matches, activeIdx);
          updateCountUi();
        }
      }
    }
  }

  function close() {
    clearTimeout(queryDebounceTimer);
    isOpen = false;
    matches = [];
    matchesTruncated = false;
    activeIdx = -1;
    clearCssHighlights();
    clearTrackerHighlights();
    els.widget.classList.add('hide');
    if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1);
    if (hooks.onFocusEditor) hooks.onFocusEditor();
  }

  Glyph.Find = {
    init,
    open,
    autoHighlightWord,
    close,
    recompute,
    navigate,
    unescapeEscapes,
    getState() {
      return {
        isOpen,
        matches: (isRichMode() || isTrackerMode()) ? [] : matches,
        activeIdx
      };
    }
  };
})(window);
