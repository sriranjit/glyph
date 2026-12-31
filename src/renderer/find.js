'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const opts = { matchCase: false, wholeWord: false, regex: false, inSelection: false };
  const MAX_VISUAL_MATCHES = 20000;
  let matches = []; // For code: [{start, end}]. For rich/preview-only: [Range]. For tracker: [Element]
  let previewMatches = []; // Mirror DOM Ranges inside Markdown #pv during Split mode
  let matchesTruncated = false;
  let activeIdx = -1;
  let isOpen = false;
  let codeScope = null; // { start, end } when opts.inSelection is active in code/plain/md
  let richScope = null; // Range when opts.inSelection is active in Rich Text or MD Preview
  let lastOpenCodeSelection = null; // saved before Find input steals focus
  let lastOpenRichSelection = null; // saved before Find input steals focus
  let els = {};
  let hooks = {};
  let queryDebounceTimer = 0;

  /**
   * Interpret \n (newline), \r (CR), \t (tab), and \\ (literal backslash) in a single pass.
   * Examples (matching Ubuntu Text Editor):
   *   "\n"   -> actual newline
   *   "\\n"  -> literal "\n"
   *   "\\\n" -> literal "\" followed by actual newline
   *   "\t"   -> tab, "\\t" -> literal "\t"
   */
  function unescapeEscapes(str) {
    return String(str || '').replace(/\\([nrt\\])/g, (_m, ch) => {
      if (ch === 'n') return '\n';
      if (ch === 'r') return '\r';
      if (ch === 't') return '\t';
      if (ch === '\\') return '\\';
      return _m;
    });
  }

  /** Escape raw selected text so pre-filling Find matches it literally (e.g. literal \n becomes \\n) */
  function escapeForQuery(str) {
    return String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/\t/g, '\\t')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n');
  }

  function getActiveCodeScope() {
    if (!opts.inSelection || !codeScope || isRichMode() || isTrackerMode() || isMdPreviewOnlyMode()) return null;
    const ed = hooks.getCodeEl && hooks.getCodeEl();
    if (!ed) return null;
    const maxLen = ed.value.length;
    const start = Math.max(0, Math.min(codeScope.start, maxLen));
    const end = Math.max(start, Math.min(codeScope.end, maxLen));
    return end > start ? { start, end } : null;
  }

  function syncInSelectionButton() {
    if (els.btnInSel) {
      els.btnInSel.classList.toggle('active', Boolean(opts.inSelection));
    }
  }

  function clearSelectionScope() {
    opts.inSelection = false;
    codeScope = null;
    richScope = null;
    syncInSelectionButton();
  }

  function captureCurrentSelectionScope() {
    if (isTrackerMode()) {
      if (hooks.onToast) hooks.onToast('In Selection works in Text, Markdown, Rich Text & Code modes', 'info');
      return false;
    }
    if (isRichMode() || isMdPreviewOnlyMode()) {
      const container = isMdPreviewOnlyMode() ? getMdPreviewEl() : (hooks.getRichEl && hooks.getRichEl());
      if (!container) return false;
      let r = null;
      const sel = global.getSelection();
      if (sel && sel.rangeCount && !sel.isCollapsed && container.contains(sel.anchorNode)) {
        r = sel.getRangeAt(0).cloneRange();
      } else if (lastOpenRichSelection && !lastOpenRichSelection.collapsed && container.contains(lastOpenRichSelection.commonAncestorContainer)) {
        r = lastOpenRichSelection.cloneRange();
      } else if (!isMdPreviewOnlyMode() && Glyph.RichEditor && typeof Glyph.RichEditor.getLastRange === 'function') {
        const lr = Glyph.RichEditor.getLastRange();
        if (lr && !lr.collapsed) r = lr;
      }
      if (!r || r.collapsed) {
        if (hooks.onToast) hooks.onToast('Select text first to scope Find', 'info');
        return false;
      }
      richScope = r;
      codeScope = null;
      opts.inSelection = true;
      syncInSelectionButton();
      return true;
    }
    const ed = hooks.getCodeEl && hooks.getCodeEl();
    if (!ed) return false;
    let s = ed.selectionStart || 0;
    let e = ed.selectionEnd || 0;
    if (e <= s && lastOpenCodeSelection && lastOpenCodeSelection.end > lastOpenCodeSelection.start) {
      s = Math.max(0, Math.min(lastOpenCodeSelection.start, ed.value.length));
      e = Math.max(s, Math.min(lastOpenCodeSelection.end, ed.value.length));
    }
    if (e <= s) {
      if (hooks.onToast) hooks.onToast('Select text in the editor first to scope Find & Replace', 'info');
      return false;
    }
    codeScope = { start: s, end: e };
    richScope = null;
    opts.inSelection = true;
    syncInSelectionButton();
    return true;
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
    if (els.btnInSel) {
      els.btnInSel.addEventListener('click', () => {
        if (opts.inSelection) {
          clearSelectionScope();
          activeIdx = -1;
          recompute(false);
        } else if (captureCurrentSelectionScope()) {
          activeIdx = -1;
          recompute(true);
        }
      });
    }

    els.btnToggleReplace.addEventListener('click', () => {
      if (isTrackerMode() || isMdPreviewOnlyMode()) return;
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
        // Always interpret \n (newline), \t (tab), \r (CR), and \\n (literal \n) like Ubuntu Text Editor!
        const needle = unescapeEscapes(q);
        if (!needle) {
          if (els.query) els.query.classList.remove('invalid');
          return null;
        }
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
    // Always interpret \n, \t, \r, \\ in Replace (both Normal and Regex modes; $1/$& preserved)
    return unescapeEscapes(raw);
  }

  function isRichMode() {
    return typeof hooks.isRich === 'function' && hooks.isRich();
  }

  function isTrackerMode() {
    return typeof hooks.isTracker === 'function' && hooks.isTracker();
  }

  function isMdPreviewOnlyMode() {
    return typeof hooks.isMdPreviewOnly === 'function' && hooks.isMdPreviewOnly();
  }

  function getMdPreviewEl() {
    return typeof hooks.getMdPreviewEl === 'function' ? hooks.getMdPreviewEl() : null;
  }

  function isMdPreviewVisible() {
    const pv = getMdPreviewEl();
    return Boolean(pv && !pv.classList.contains('hide'));
  }

  function isIgnoredPreviewNode(node) {
    let el = node && node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    while (el && el.id !== 'pv') {
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      if (tag === 'svg' || tag === 'style' || tag === 'script') return true;
      if (el.classList && (el.classList.contains('md-mermaid-toolbar') || el.classList.contains('md-copy-btn') || el.classList.contains('md-mermaid-loading'))) {
        return true;
      }
      el = el.parentElement;
    }
    return false;
  }

  function collectPreviewTextMap(pv, useScope) {
    const nodes = [];
    const root = pv.querySelector('.pv-inner') || pv;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const activeScope = useScope && opts.inSelection && richScope && pv.contains(richScope.commonAncestorContainer) ? richScope : null;
    let text = '';
    let n;
    while ((n = walker.nextNode())) {
      if (!n.data || !n.data.length) continue;
      if (isIgnoredPreviewNode(n)) continue;
      let clipStart = 0;
      let clipEnd = n.data.length;
      if (activeScope) {
        try {
          if (!activeScope.intersectsNode(n)) continue;
          const nr = document.createRange();
          nr.selectNodeContents(n);
          if (nr.compareBoundaryPoints(Range.START_TO_START, activeScope) < 0) {
            if (activeScope.startContainer === n) clipStart = activeScope.startOffset;
            else continue;
          }
          if (nr.compareBoundaryPoints(Range.END_TO_END, activeScope) > 0) {
            if (activeScope.endContainer === n) clipEnd = activeScope.endOffset;
            else continue;
          }
        } catch {
          continue;
        }
        if (clipEnd <= clipStart) continue;
      }
      const slice = (clipStart === 0 && clipEnd === n.data.length) ? n.data : n.data.slice(clipStart, clipEnd);
      nodes.push({ node: n, nodeStart: clipStart, offset: text.length, len: slice.length });
      text += slice;
    }
    return { nodes, text };
  }

  function collectPreviewRanges(re, useScope = true) {
    const pv = getMdPreviewEl();
    if (!pv || !re || pv.classList.contains('hide')) return [];
    const { nodes, text } = collectPreviewTextMap(pv, useScope);
    if (!nodes.length) return [];

    const locate = (pos) => {
      let lo = 0, hi = nodes.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const item = nodes[mid];
        if (pos < item.offset) hi = mid - 1;
        else if (pos >= item.offset + item.len) lo = mid + 1;
        else return [item.node, item.nodeStart + (pos - item.offset)];
      }
      const last = nodes[nodes.length - 1];
      return [last.node, last.nodeStart + last.len];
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

  function applyDomCssHighlights(container, ranges, curIdx) {
    clearCssHighlights();
    try {
      if (!global.CSS || !global.CSS.highlights || typeof global.Highlight !== 'function') return;
      if (opts.inSelection && richScope && container && container.contains(richScope.commonAncestorContainer)) {
        global.CSS.highlights.set('glyph-find-scope', new global.Highlight(richScope));
      }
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

  function scrollContainerMatchIntoView(container, range) {
    if (!range) return;
    try {
      const rect = range.getBoundingClientRect();
      if (container && (rect.height > 0 || rect.width > 0)) {
        const cRect = container.getBoundingClientRect();
        const targetTop = container.scrollTop + (rect.top - cRect.top) - (container.clientHeight - rect.height) / 2;
        container.scrollTop = Math.max(0, targetTop);
        // Also bring match into horizontal view if inside a wide scrollable table or code block
        const el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
        const hScroll = el && el.closest && el.closest('.md-table-wrap, pre');
        if (hScroll && hScroll.scrollWidth > hScroll.clientWidth) {
          const hRect = hScroll.getBoundingClientRect();
          if (rect.left < hRect.left || rect.right > hRect.right) {
            hScroll.scrollLeft = Math.max(0, hScroll.scrollLeft + (rect.left - hRect.left) - (hScroll.clientWidth - rect.width) / 2);
          }
        }
        return;
      }
      const el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      if (el) el.scrollIntoView({ block: 'center', behavior: 'instant' });
    } catch {}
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
        global.CSS.highlights.delete('glyph-find-scope');
      }
    } catch {}
  }

  function applyRichCssHighlights(ranges, curIdx) {
    clearCssHighlights();
    try {
      if (!global.CSS || !global.CSS.highlights || typeof global.Highlight !== 'function') return;
      const rt = hooks.getRichEl && hooks.getRichEl();
      if (opts.inSelection && richScope && rt && rt.contains(richScope.commonAncestorContainer)) {
        global.CSS.highlights.set('glyph-find-scope', new global.Highlight(richScope));
      }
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

  /** Map all text nodes inside #rt (or clipped to richScope when opts.inSelection is ON) */
  function collectRichTextMap(rt, useScope) {
    const nodes = [];
    const walker = document.createTreeWalker(rt, NodeFilter.SHOW_TEXT);
    const activeScope = useScope && opts.inSelection && richScope && rt.contains(richScope.commonAncestorContainer) ? richScope : null;
    let text = '';
    let n;
    while ((n = walker.nextNode())) {
      const fullLen = n.data.length;
      if (!fullLen) continue;
      let clipStart = 0;
      let clipEnd = fullLen;
      if (activeScope) {
        try {
          if (!activeScope.intersectsNode(n)) continue;
          const nr = document.createRange();
          nr.selectNodeContents(n);
          if (nr.compareBoundaryPoints(Range.START_TO_START, activeScope) < 0) {
            if (activeScope.startContainer === n) clipStart = activeScope.startOffset;
            else continue;
          }
          if (nr.compareBoundaryPoints(Range.END_TO_END, activeScope) > 0) {
            if (activeScope.endContainer === n) clipEnd = activeScope.endOffset;
            else continue;
          }
        } catch {
          continue;
        }
        if (clipEnd <= clipStart) continue;
      }
      const slice = (clipStart === 0 && clipEnd === fullLen) ? n.data : n.data.slice(clipStart, clipEnd);
      nodes.push({ node: n, nodeStart: clipStart, offset: text.length, len: slice.length });
      text += slice;
    }
    return { nodes, text };
  }

  /** Convert a DOM Range inside #rt to flat character offsets [start, end] relative to #rt text */
  function richRangeToCharOffsets(rt, range) {
    if (!rt || !range || !rt.contains(range.commonAncestorContainer)) return null;
    const { nodes } = collectRichTextMap(rt, false);
    let startOff = -1;
    let endOff = -1;
    for (const item of nodes) {
      const nr = document.createRange();
      nr.selectNodeContents(item.node);
      try {
        if (!range.intersectsNode(item.node)) continue;
        let cs = 0;
        let ce = item.len;
        if (nr.compareBoundaryPoints(Range.START_TO_START, range) < 0) {
          if (range.startContainer === item.node) cs = range.startOffset;
          else continue;
        }
        if (nr.compareBoundaryPoints(Range.END_TO_END, range) > 0) {
          if (range.endContainer === item.node) ce = range.endOffset;
          else continue;
        }
        if (ce > cs) {
          if (startOff < 0) startOff = item.offset + cs;
          endOff = item.offset + ce;
        }
      } catch {}
    }
    return startOff >= 0 && endOff > startOff ? { start: startOff, end: endOff } : null;
  }

  /** Reconstruct a DOM Range inside #rt from flat character offsets [start, end] */
  function charOffsetsToRichRange(rt, startOff, endOff) {
    if (!rt || endOff <= startOff) return null;
    const { nodes, text } = collectRichTextMap(rt, false);
    if (!nodes.length) return null;
    const clampedS = Math.max(0, Math.min(startOff, text.length));
    const clampedE = Math.max(clampedS, Math.min(endOff, text.length));
    if (clampedE <= clampedS) return null;
    const locate = (pos) => {
      let lo = 0, hi = nodes.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const item = nodes[mid];
        if (pos < item.offset) hi = mid - 1;
        else if (pos >= item.offset + item.len) lo = mid + 1;
        else return [item.node, item.nodeStart + (pos - item.offset)];
      }
      const last = nodes[nodes.length - 1];
      return [last.node, last.nodeStart + last.len];
    };
    const sLoc = locate(clampedS);
    const eLoc = locate(clampedE - 1);
    const r = document.createRange();
    r.setStart(sLoc[0], sLoc[1]);
    r.setEnd(eLoc[0], eLoc[1] + 1);
    return r;
  }

  function collectRichRanges(re) {
    const rt = hooks.getRichEl();
    if (!rt || !re) return [];
    const { nodes, text } = collectRichTextMap(rt, true);
    if (!nodes.length) return [];

    const locate = (pos) => {
      let lo = 0, hi = nodes.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const item = nodes[mid];
        if (pos < item.offset) hi = mid - 1;
        else if (pos >= item.offset + item.len) lo = mid + 1;
        else return [item.node, item.nodeStart + (pos - item.offset)];
      }
      const last = nodes[nodes.length - 1];
      return [last.node, last.nodeStart + last.len];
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
    const scope = getActiveCodeScope();
    const rangeStart = scope ? scope.start : 0;
    const rangeEnd = scope ? scope.end : val.length;
    const sub = (rangeStart === 0 && rangeEnd === val.length) ? val : val.slice(rangeStart, rangeEnd);
    const list = [];

    // Ultra-fast indexOf search when Regex & Whole-Word are OFF (10x faster on multi-MB / 25,000+ line files!)
    if (!opts.regex && !opts.wholeWord) {
      const rawQ = els.query ? els.query.value : '';
      const needle = unescapeEscapes(rawQ);
      if (!needle) return [];
      const hay = opts.matchCase ? sub : sub.toLowerCase();
      const target = opts.matchCase ? needle : needle.toLowerCase();
      const nLen = target.length;
      let pos = 0;
      while ((pos = hay.indexOf(target, pos)) !== -1) {
        if (list.length >= MAX_VISUAL_MATCHES) {
          matchesTruncated = true;
          break;
        }
        list.push({ start: rangeStart + pos, end: rangeStart + pos + nLen });
        pos += nLen;
      }
      return list;
    }

    const r = new RegExp(re.source, re.flags);
    let m;
    while ((m = r.exec(sub)) !== null) {
      if (m[0].length === 0) { r.lastIndex++; continue; }
      if (list.length >= MAX_VISUAL_MATCHES) {
        matchesTruncated = true;
        break;
      }
      list.push({ start: rangeStart + m.index, end: rangeStart + m.index + m[0].length });
    }
    return list;
  }

  function updateCountUi() {
    if (!els.count) return;
    const q = els.query.value;
    const scopeTag = opts.inSelection ? ' (sel)' : '';
    if (!q) {
      els.count.textContent = opts.inSelection ? 'In selection' : '';
      els.count.classList.remove('none');
      return;
    }
    if (!matches.length) {
      els.count.textContent = `No results${scopeTag}`;
      els.count.classList.add('none');
      return;
    }
    els.count.classList.remove('none');
    const totalLabel = matchesTruncated ? `${matches.length}+` : `${matches.length}`;
    els.count.textContent = activeIdx >= 0 ? `${activeIdx + 1} / ${totalLabel}${scopeTag}` : `${totalLabel} found${scopeTag}`;
  }

  function recompute(jumpToFirst = false) {
    const scope = getActiveCodeScope();
    if (!isOpen) {
      matches = [];
      previewMatches = [];
      matchesTruncated = false;
      activeIdx = -1;
      clearCssHighlights();
      clearTrackerHighlights();
      if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1, null);
      return;
    }
    const pvOnly = isMdPreviewOnlyMode();
    const pvVisible = isMdPreviewVisible();
    if (pvOnly && els.replaceRow) {
      els.replaceRow.classList.add('hide');
      els.btnToggleReplace?.classList.remove('active');
    }
    const re = buildRegex(true);
    if (!re) {
      matches = [];
      previewMatches = [];
      matchesTruncated = false;
      activeIdx = -1;
      clearTrackerHighlights();
      if (isRichMode()) applyRichCssHighlights([], -1);
      else if (pvOnly) applyDomCssHighlights(getMdPreviewEl(), [], -1);
      else clearCssHighlights();
      updateCountUi();
      if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1, scope);
      return;
    }

    if (isTrackerMode()) {
      clearCssHighlights();
      previewMatches = [];
      matches = collectTrackerMatches(re);
      matchesTruncated = false;
      if (activeIdx >= matches.length) activeIdx = matches.length ? 0 : -1;
      if (jumpToFirst && matches.length && activeIdx < 0) activeIdx = 0;
      applyTrackerHighlights(matches, activeIdx);
      if (jumpToFirst && activeIdx >= 0 && matches[activeIdx]) {
        matches[activeIdx].scrollIntoView({ block: 'center', behavior: 'instant' });
      }
      if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1, null);
    } else if (isRichMode()) {
      clearTrackerHighlights();
      previewMatches = [];
      matches = collectRichRanges(re);
      matchesTruncated = false;
      if (activeIdx >= matches.length) activeIdx = matches.length ? 0 : -1;
      if (jumpToFirst && matches.length && activeIdx < 0) activeIdx = 0;
      applyRichCssHighlights(matches, activeIdx);
      if (jumpToFirst && activeIdx >= 0) scrollRichMatchIntoView(matches[activeIdx]);
      if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1, null);
    } else if (pvOnly) {
      clearTrackerHighlights();
      previewMatches = [];
      const pv = getMdPreviewEl();
      matches = collectPreviewRanges(re, true);
      matchesTruncated = false;
      if (activeIdx >= matches.length) activeIdx = matches.length ? 0 : -1;
      if (jumpToFirst && matches.length && activeIdx < 0) activeIdx = 0;
      applyDomCssHighlights(pv, matches, activeIdx);
      if (jumpToFirst && activeIdx >= 0 && matches[activeIdx]) {
        scrollContainerMatchIntoView(pv, matches[activeIdx]);
      }
      if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1, null);
    } else {
      clearTrackerHighlights();
      matches = collectCodeMatches(re);
      if (activeIdx >= matches.length) activeIdx = matches.length ? 0 : -1;
      if (jumpToFirst && matches.length && activeIdx < 0) {
        const ed = hooks.getCodeEl();
        const cursor = scope ? scope.start : (ed ? ed.selectionStart : 0);
        const nextIdx = matches.findIndex((m) => m.start >= cursor);
        activeIdx = nextIdx >= 0 ? nextIdx : 0;
      }
      // Paint overlay FIRST so .fm-cur exists for exact wrap-aware centering!
      if (hooks.onVisualUpdate) hooks.onVisualUpdate(matches, activeIdx, scope);
      if (jumpToFirst && activeIdx >= 0 && matches[activeIdx]) {
        scrollCodeMatchIntoView(matches[activeIdx], false);
      }
      // In Markdown Split mode, mirror highlights directly inside #pv as well!
      if (pvVisible) {
        const pv = getMdPreviewEl();
        previewMatches = collectPreviewRanges(re, false);
        const pvCur = previewMatches.length && activeIdx >= 0 ? Math.min(activeIdx, previewMatches.length - 1) : -1;
        applyDomCssHighlights(pv, previewMatches, pvCur);
        if (jumpToFirst && pvCur >= 0 && previewMatches[pvCur]) {
          scrollContainerMatchIntoView(pv, previewMatches[pvCur]);
        }
      } else {
        previewMatches = [];
        clearCssHighlights();
      }
    }
    updateCountUi();
  }

  function refreshPreviewHighlights() {
    if (!isOpen) return;
    if (isMdPreviewOnlyMode()) {
      recompute(false);
      return;
    }
    if (isMdPreviewVisible()) {
      const re = buildRegex(true);
      const pv = getMdPreviewEl();
      if (!re) {
        previewMatches = [];
        clearCssHighlights();
        return;
      }
      previewMatches = collectPreviewRanges(re, false);
      const pvCur = previewMatches.length && activeIdx >= 0 ? Math.min(activeIdx, previewMatches.length - 1) : -1;
      applyDomCssHighlights(pv, previewMatches, pvCur);
    }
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
    } else if (isMdPreviewOnlyMode()) {
      const pv = getMdPreviewEl();
      applyDomCssHighlights(pv, matches, activeIdx);
      const range = matches[activeIdx];
      if (range) scrollContainerMatchIntoView(pv, range);
    } else {
      // Paint overlay FIRST so .fm-cur is on the NEW match, then center accurately!
      if (hooks.onVisualUpdate) hooks.onVisualUpdate(matches, activeIdx, getActiveCodeScope());
      scrollCodeMatchIntoView(matches[activeIdx], true);
      if (isMdPreviewVisible() && previewMatches.length) {
        const pv = getMdPreviewEl();
        const pvCur = Math.min(activeIdx, previewMatches.length - 1);
        applyDomCssHighlights(pv, previewMatches, pvCur);
        if (previewMatches[pvCur]) scrollContainerMatchIntoView(pv, previewMatches[pvCur]);
      }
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
    if (isTrackerMode() || isMdPreviewOnlyMode()) return;
    const reSingle = buildRegex(false);
    if (!reSingle) return;
    const rep = getResolvedReplacement();

    if (!matches.length) {
      recompute(true);
      if (!matches.length) return;
    }
    if (activeIdx < 0) activeIdx = 0;

    if (isRichMode()) {
      const rt = hooks.getRichEl();
      const range = matches[activeIdx];
      if (!range) return;
      const scopeOffs = opts.inSelection && richScope ? richRangeToCharOffsets(rt, richScope) : null;
      const matchedTxt = range.toString();
      const replaced = opts.regex ? matchedTxt.replace(reSingle, rep) : rep;
      insertRichReplacementText(range, replaced);
      rt.normalize();
      if (scopeOffs) {
        const plainDelta = replaced.replace(/\n/g, '').length - matchedTxt.length;
        richScope = charOffsetsToRichRange(rt, scopeOffs.start, Math.max(scopeOffs.start, scopeOffs.end + plainDelta));
      }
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
    if (opts.inSelection && codeScope) {
      codeScope.end = Math.max(codeScope.start, codeScope.end + (replaced.length - (m.end - m.start)));
    }
    els.replace.focus();
    recompute(false);
    if (matches.length) {
      activeIdx = activeIdx % matches.length;
      if (hooks.onVisualUpdate) hooks.onVisualUpdate(matches, activeIdx, getActiveCodeScope());
      scrollCodeMatchIntoView(matches[activeIdx], false);
    }
    updateCountUi();
  }

  function replaceAll() {
    if (isTrackerMode() || isMdPreviewOnlyMode()) return;
    const reGlobal = buildRegex(true);
    const reSingle = buildRegex(false);
    if (!reGlobal || !reSingle) return;
    const rep = getResolvedReplacement();

    if (isRichMode()) {
      const rt = hooks.getRichEl();
      const scopeOffs = opts.inSelection && richScope ? richRangeToCharOffsets(rt, richScope) : null;
      const ranges = collectRichRanges(reGlobal);
      if (!ranges.length) return;
      let totalPlainDelta = 0;
      for (let i = ranges.length - 1; i >= 0; i--) {
        const g = ranges[i];
        const t = g.toString();
        const replaced = opts.regex ? t.replace(reSingle, rep) : rep;
        totalPlainDelta += replaced.replace(/\n/g, '').length - t.length;
        insertRichReplacementText(g, replaced);
      }
      rt.normalize();
      if (scopeOffs) {
        richScope = charOffsetsToRichRange(rt, scopeOffs.start, Math.max(scopeOffs.start, scopeOffs.end + totalPlainDelta));
      }
      if (hooks.onRichEdited) hooks.onRichEdited();
      if (hooks.onToast) {
        hooks.onToast(`Replaced ${ranges.length} occurrence${ranges.length === 1 ? '' : 's'}${opts.inSelection ? ' in selection' : ''}`, 'success');
      }
      activeIdx = -1;
      recompute(false);
      return;
    }

    // Ultra-fast single-pass Replace All (works on full file OR strictly inside locked selection scope!)
    const ed = hooks.getCodeEl();
    const orig = ed.value;
    const scope = getActiveCodeScope();
    const sStart = scope ? scope.start : 0;
    const sEnd = scope ? scope.end : orig.length;
    const targetSrc = scope ? orig.slice(sStart, sEnd) : orig;
    let count = 0;
    let nextSub;

    if (!opts.regex && !opts.wholeWord && opts.matchCase) {
      const rawQ = els.query ? els.query.value : '';
      const needle = unescapeEscapes(rawQ);
      if (!needle) return;
      const parts = targetSrc.split(needle);
      count = parts.length - 1;
      if (!count) return;
      nextSub = parts.join(rep);
    } else if (opts.regex) {
      if (!rep.includes('$')) {
        nextSub = targetSrc.replace(reGlobal, () => {
          count++;
          return rep;
        });
      } else {
        const cr = new RegExp(reGlobal.source, reGlobal.flags);
        let cm;
        while ((cm = cr.exec(targetSrc)) !== null) {
          if (cm[0].length === 0) { cr.lastIndex++; continue; }
          count++;
        }
        if (!count) return;
        nextSub = targetSrc.replace(reGlobal, rep);
      }
      if (!count) return;
    } else {
      nextSub = targetSrc.replace(reGlobal, () => {
        count++;
        return rep;
      });
      if (!count) return;
    }

    const prevScroll = Glyph.CodeEditor.getScrollTop ? Glyph.CodeEditor.getScrollTop() : 0;
    if (scope) {
      Glyph.CodeEditor.replaceRange(sStart, sEnd, nextSub, sStart, sStart + nextSub.length, { focus: false, preserveScroll: true });
      codeScope.end = sStart + nextSub.length;
    } else {
      Glyph.CodeEditor.replaceRange(0, orig.length, nextSub, 0, 0, { focus: false, preserveScroll: true });
    }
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
    if (hooks.onToast) {
      hooks.onToast(`Replaced ${count} occurrence${count === 1 ? '' : 's'}${scope ? ' in selection' : ''}`, 'success');
    }
    activeIdx = -1;
    recompute(false);
  }

  function open(showReplace = false) {
    isOpen = true;
    const hideRep = !showReplace || isTrackerMode() || isMdPreviewOnlyMode();
    els.widget.classList.remove('hide');
    els.replaceRow.classList.toggle('hide', hideRep);
    els.btnToggleReplace.classList.toggle('active', !hideRep);

    // Eclipse-style selection detection:
    // - Multi-line or long selection (>= 160 chars) -> auto-enable "In Selection" scope!
    // - Short single-line selection -> pre-fill Find box (escaped so literal \n stays \\n)
    let sel = '';
    lastOpenCodeSelection = null;
    lastOpenRichSelection = null;
    if (isRichMode() || isMdPreviewOnlyMode()) {
      const container = isMdPreviewOnlyMode() ? getMdPreviewEl() : (hooks.getRichEl && hooks.getRichEl());
      const sObj = global.getSelection();
      if (sObj && sObj.rangeCount && !sObj.isCollapsed && container && container.contains(sObj.anchorNode)) {
        lastOpenRichSelection = sObj.getRangeAt(0).cloneRange();
        sel = sObj.toString();
        if (sel.includes('\n') || sel.length >= 160) {
          richScope = lastOpenRichSelection.cloneRange();
          codeScope = null;
          opts.inSelection = true;
        } else {
          clearSelectionScope();
          if (sel) els.query.value = opts.regex ? sel : escapeForQuery(sel);
        }
      } else {
        clearSelectionScope();
      }
    } else if (!isTrackerMode()) {
      const ed = hooks.getCodeEl();
      if (ed) {
        const s = ed.selectionStart || 0;
        const e = ed.selectionEnd || 0;
        if (e > s) lastOpenCodeSelection = { start: s, end: e };
        sel = ed.value.slice(s, e);
        if (e > s && (sel.includes('\n') || sel.length >= 160)) {
          codeScope = { start: s, end: e };
          richScope = null;
          opts.inSelection = true;
        } else {
          clearSelectionScope();
          if (sel) els.query.value = opts.regex ? sel : escapeForQuery(sel);
        }
      }
    } else {
      clearSelectionScope();
    }
    syncInSelectionButton();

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
    clearSelectionScope();
    isOpen = true;
    els.widget.classList.remove('hide');
    els.query.value = opts.regex ? clean : escapeForQuery(clean);
    activeIdx = -1;
    recompute(false);
    // Mark the occurrence at/overlapping the user's current selection as active without moving scroll or focus
    if (!isRichMode() && matches.length && anchorOffset >= 0) {
      const hitIdx = matches.findIndex((m) => anchorOffset >= m.start && anchorOffset <= m.end);
      if (hitIdx >= 0) {
        activeIdx = hitIdx;
        if (hooks.onVisualUpdate) hooks.onVisualUpdate(matches, activeIdx, null);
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
    previewMatches = [];
    matchesTruncated = false;
    activeIdx = -1;
    clearSelectionScope();
    lastOpenCodeSelection = null;
    lastOpenRichSelection = null;
    clearCssHighlights();
    clearTrackerHighlights();
    els.widget.classList.add('hide');
    if (hooks.onVisualUpdate) hooks.onVisualUpdate([], -1, null);
    if (hooks.onFocusEditor) hooks.onFocusEditor();
  }

  Glyph.Find = {
    init,
    open,
    autoHighlightWord,
    close,
    clearSelectionScope,
    recompute,
    refreshPreviewHighlights,
    navigate,
    unescapeEscapes,
    escapeForQuery,
    getState() {
      return {
        isOpen,
        inSelection: opts.inSelection,
        scope: getActiveCodeScope(),
        matches: (isRichMode() || isTrackerMode() || isMdPreviewOnlyMode()) ? [] : matches,
        previewMatchCount: isMdPreviewOnlyMode() ? matches.length : previewMatches.length,
        activeIdx
      };
    }
  };
})(window);
