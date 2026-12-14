'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});
  const esc = (s) => Glyph.Syntax.escHtml(s);

  // Crisp, bold SVG arrow icons for Eclipse-style Diff Checker merge & navigation controls
  const SVG_ARROW_RIGHT =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/></svg>';
  const SVG_ARROW_LEFT =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="20" y1="12" x2="5" y2="12"/><polyline points="11 6 5 12 11 18"/></svg>';
  const SVG_ARROWS_ALL_RIGHT =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="5 6 11 12 5 18"/><polyline points="13 6 19 12 13 18"/></svg>';
  const SVG_ARROWS_ALL_LEFT =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="11 6 5 12 11 18"/><polyline points="19 6 13 12 19 18"/></svg>';
  const SVG_ARROW_UP =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="6 11 12 5 18 11"/></svg>';
  const SVG_ARROW_DOWN =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="6 13 12 19 18 13"/></svg>';

  function normalizeForCompare(line, opts) {
    let s = String(line ?? '');
    if (opts && opts.ignoreWhitespace) {
      s = s.trim().replace(/\s+/g, ' ');
    }
    if (opts && opts.ignoreCase) {
      s = s.toLowerCase();
    }
    return s;
  }

  /**
   * Inline word-level diff highlighter for paired modified lines.
   * Returns { leftHtml, rightHtml }.
   */
  function computeInlinePairHtml(leftLine, rightLine, opts) {
    const a = String(leftLine ?? '');
    const b = String(rightLine ?? '');
    if (a === b) return { leftHtml: esc(a), rightHtml: esc(b) };
    const tokA = a.split(/(\s+|[^\w\s]+)/).filter(Boolean);
    const tokB = b.split(/(\s+|[^\w\s]+)/).filter(Boolean);
    const n = tokA.length;
    const m = tokB.length;
    if (n * m > 40000) {
      return { leftHtml: esc(a), rightHtml: esc(b) };
    }

    const eq = (x, y) => {
      if (opts && opts.ignoreCase) return x.toLowerCase() === y.toLowerCase();
      return x === y;
    };

    const stride = m + 1;
    const dp = new Uint16Array((n + 1) * stride);
    for (let i = n - 1; i >= 0; i--) {
      const row = i * stride;
      const next = (i + 1) * stride;
      for (let j = m - 1; j >= 0; j--) {
        if (eq(tokA[i], tokB[j])) dp[row + j] = dp[next + j + 1] + 1;
        else dp[row + j] = dp[next + j] >= dp[row + j + 1] ? dp[next + j] : dp[row + j + 1];
      }
    }

    let leftOut = '';
    let rightOut = '';
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (eq(tokA[i], tokB[j])) {
        leftOut += esc(tokA[i]);
        rightOut += esc(tokB[j]);
        i++;
        j++;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
        leftOut += `<del class="diff-w-del">${esc(tokA[i++])}</del>`;
      } else {
        rightOut += `<ins class="diff-w-ins">${esc(tokB[j++])}</ins>`;
      }
    }
    while (i < n) leftOut += `<del class="diff-w-del">${esc(tokA[i++])}</del>`;
    while (j < m) rightOut += `<ins class="diff-w-ins">${esc(tokB[j++])}</ins>`;
    return { leftHtml: leftOut, rightHtml: rightOut };
  }

  /**
   * Fast line-level diff engine returning aligned side-by-side rows and change hunks.
   * Each row: { type: 'eq' | 'mod' | 'del' | 'add', leftLn, leftText, rightLn, rightText, hunkIdx }
   */
  function computeSideBySideDiff(leftRaw, rightRaw, opts = {}) {
    const leftNormStr = String(leftRaw ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const rightNormStr = String(rightRaw ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const A = leftNormStr === '' ? [] : leftNormStr.split('\n');
    const B = rightNormStr === '' ? [] : rightNormStr.split('\n');

    const kA = A.map((l) => normalizeForCompare(l, opts));
    const kB = B.map((l) => normalizeForCompare(l, opts));

    // Trim identical prefix and suffix in O(N) so large files diff near-instantly
    let pre = 0;
    const minLen = Math.min(A.length, B.length);
    while (pre < minLen && kA[pre] === kB[pre]) pre++;

    let suf = 0;
    while (
      suf < A.length - pre &&
      suf < B.length - pre &&
      kA[A.length - 1 - suf] === kB[B.length - 1 - suf]
    ) {
      suf++;
    }

    const midA = A.length - pre - suf;
    const midB = B.length - pre - suf;
    const ops = [];

    for (let i = 0; i < pre; i++) {
      ops.push({ op: 'eq', ai: i, bi: i });
    }

    if (midA === 0 && midB === 0) {
      // identical middle
    } else if (midA === 0) {
      for (let j = 0; j < midB; j++) ops.push({ op: 'add', bi: pre + j });
    } else if (midB === 0) {
      for (let i = 0; i < midA; i++) ops.push({ op: 'del', ai: pre + i });
    } else if (midA * midB <= 6000000) {
      // Exact LCS DP using compact Int32Array
      const stride = midB + 1;
      const dp = new Int32Array((midA + 1) * stride);
      for (let i = midA - 1; i >= 0; i--) {
        const row = i * stride;
        const next = (i + 1) * stride;
        const ka = kA[pre + i];
        for (let j = midB - 1; j >= 0; j--) {
          if (ka === kB[pre + j]) {
            dp[row + j] = dp[next + j + 1] + 1;
          } else {
            const d1 = dp[next + j];
            const d2 = dp[row + j + 1];
            dp[row + j] = d1 >= d2 ? d1 : d2;
          }
        }
      }
      let i = 0;
      let j = 0;
      while (i < midA && j < midB) {
        if (kA[pre + i] === kB[pre + j]) {
          ops.push({ op: 'eq', ai: pre + i, bi: pre + j });
          i++;
          j++;
        } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
          ops.push({ op: 'del', ai: pre + i });
          i++;
        } else {
          ops.push({ op: 'add', bi: pre + j });
          j++;
        }
      }
      while (i < midA) ops.push({ op: 'del', ai: pre + i++ });
      while (j < midB) ops.push({ op: 'add', bi: pre + j++ });
    } else {
      // Linear-time hash-lookahead fallback for massive (>2500 x 2500) totally-different files
      const bIndex = new Map();
      for (let j = 0; j < midB; j++) {
        const key = kB[pre + j];
        if (!bIndex.has(key)) bIndex.set(key, []);
        bIndex.get(key).push(j);
      }
      let i = 0;
      let j = 0;
      while (i < midA && j < midB) {
        if (kA[pre + i] === kB[pre + j]) {
          ops.push({ op: 'eq', ai: pre + i, bi: pre + j });
          i++;
          j++;
          continue;
        }
        const candidates = bIndex.get(kA[pre + i]);
        let foundJ = -1;
        if (candidates) {
          for (const cj of candidates) {
            if (cj >= j && cj - j <= 120) { foundJ = cj; break; }
          }
        }
        if (foundJ >= 0) {
          while (j < foundJ) ops.push({ op: 'add', bi: pre + j++ });
        } else {
          ops.push({ op: 'del', ai: pre + i++ });
        }
      }
      while (i < midA) ops.push({ op: 'del', ai: pre + i++ });
      while (j < midB) ops.push({ op: 'add', bi: pre + j++ });
    }

    for (let k = 0; k < suf; k++) {
      ops.push({ op: 'eq', ai: A.length - suf + k, bi: B.length - suf + k });
    }

    // Group consecutive del/add runs into aligned side-by-side hunks
    const rows = [];
    const hunks = [];
    let additions = 0;
    let deletions = 0;
    let idx = 0;
    let nextAi = 0;
    let nextBi = 0;

    while (idx < ops.length) {
      if (ops[idx].op === 'eq') {
        const o = ops[idx++];
        nextAi = o.ai + 1;
        nextBi = o.bi + 1;
        rows.push({
          type: 'eq',
          leftLn: o.ai + 1,
          leftText: A[o.ai],
          rightLn: o.bi + 1,
          rightText: B[o.bi],
          hunkIdx: -1
        });
        continue;
      }

      const dels = [];
      const adds = [];
      while (idx < ops.length && ops[idx].op !== 'eq') {
        if (ops[idx].op === 'del') dels.push(ops[idx].ai);
        else adds.push(ops[idx].bi);
        idx++;
      }

      const leftStartIdx = dels.length ? dels[0] : nextAi;
      const leftCount = dels.length;
      const rightStartIdx = adds.length ? adds[0] : nextBi;
      const rightCount = adds.length;
      nextAi = leftStartIdx + leftCount;
      nextBi = rightStartIdx + rightCount;

      deletions += dels.length;
      additions += adds.length;

      const hunkIdx = hunks.length;
      const startRow = rows.length;
      const maxRows = Math.max(dels.length, adds.length);
      for (let r = 0; r < maxRows; r++) {
        const hasL = r < dels.length;
        const hasR = r < adds.length;
        rows.push({
          type: hasL && hasR ? 'mod' : hasL ? 'del' : 'add',
          leftLn: hasL ? dels[r] + 1 : null,
          leftText: hasL ? A[dels[r]] : '',
          rightLn: hasR ? adds[r] + 1 : null,
          rightText: hasR ? B[adds[r]] : '',
          hunkIdx
        });
      }
      hunks.push({
        idx: hunkIdx,
        startRow,
        endRow: rows.length - 1,
        added: adds.length,
        deleted: dels.length,
        leftStartIdx,
        leftCount,
        rightStartIdx,
        rightCount
      });
    }

    return {
      rows,
      hunks,
      additions,
      deletions,
      leftLines: A.length,
      rightLines: B.length
    };
  }

  /**
   * Eclipse-style hunk merge helper:
   * - direction === 'l2r': copy hunk from Left into Right
   * - direction === 'r2l': copy hunk from Right into Left
   * Returns { leftText, rightText }.
   */
  function applyHunkMerge(leftRaw, rightRaw, diffResult, hunkIdx, direction) {
    const leftNorm = String(leftRaw ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const rightNorm = String(rightRaw ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (!diffResult || !Array.isArray(diffResult.hunks) || hunkIdx < 0 || hunkIdx >= diffResult.hunks.length) {
      return { leftText: leftNorm, rightText: rightNorm };
    }
    const h = diffResult.hunks[hunkIdx];
    const A = leftNorm === '' ? [] : leftNorm.split('\n');
    const B = rightNorm === '' ? [] : rightNorm.split('\n');

    if (direction === 'l2r') {
      const chunk = A.slice(h.leftStartIdx, h.leftStartIdx + h.leftCount);
      B.splice(h.rightStartIdx, h.rightCount, ...chunk);
      return { leftText: leftNorm, rightText: B.join('\n') };
    }
    if (direction === 'r2l') {
      const chunk = B.slice(h.rightStartIdx, h.rightStartIdx + h.rightCount);
      A.splice(h.leftStartIdx, h.leftCount, ...chunk);
      return { leftText: A.join('\n'), rightText: rightNorm };
    }
    return { leftText: leftNorm, rightText: rightNorm };
  }

  /** Export clean unified diff patch (--- a / +++ b / @@ ... @@) */
  function buildUnifiedDiff(leftName, rightName, leftText, rightText, opts = {}) {
    const res = computeSideBySideDiff(leftText, rightText, opts);
    if (!res.hunks.length) {
      return `--- ${leftName || 'Original'}\n+++ ${rightName || 'Modified'}\n(Files are identical)\n`;
    }
    const out = [`--- ${leftName || 'Original'}`, `+++ ${rightName || 'Modified'}`];
    const ctx = 3;
    const rows = res.rows;
    let hi = 0;
    while (hi < res.hunks.length) {
      const start = Math.max(0, res.hunks[hi].startRow - ctx);
      let end = Math.min(rows.length - 1, res.hunks[hi].endRow + ctx);
      while (hi + 1 < res.hunks.length && res.hunks[hi + 1].startRow - ctx <= end + 1) {
        hi++;
        end = Math.min(rows.length - 1, res.hunks[hi].endRow + ctx);
      }
      hi++;

      let lStart = 0;
      let rStart = 0;
      let lCount = 0;
      let rCount = 0;
      const lines = [];
      for (let r = start; r <= end; r++) {
        const row = rows[r];
        if (row.type === 'eq') {
          if (!lStart && row.leftLn) lStart = row.leftLn;
          if (!rStart && row.rightLn) rStart = row.rightLn;
          lCount++;
          rCount++;
          lines.push(' ' + row.leftText);
        } else {
          if (row.leftLn !== null) {
            if (!lStart) lStart = row.leftLn;
            lCount++;
            lines.push('-' + row.leftText);
          }
          if (row.rightLn !== null) {
            if (!rStart) rStart = row.rightLn;
            rCount++;
            lines.push('+' + row.rightText);
          }
        }
      }
      out.push(`@@ -${lStart || 1},${lCount} +${rStart || 1},${rCount} @@`);
      out.push(...lines);
    }
    return out.join('\n') + '\n';
  }

  function extractTabPlainText(tab) {
    if (!tab) return '';
    if (tab.type === 'text') {
      const tmp = document.createElement('div');
      tmp.innerHTML = tab.content || '';
      return (tmp.innerText || tmp.textContent || '').replace(/\u200B/g, '');
    }
    if (tab.type === 'tracker' && Glyph.Tracker && Glyph.Tracker.toMarkdown) {
      return Glyph.Tracker.toMarkdown(tab.content || '');
    }
    return String(tab.content || '');
  }

  /* ---------- Brilliant Side-by-Side Diff Checker Modal (with Eclipse-style Merge Arrows) ---------- */
  function openModal({ tabs = [], activeTabId = '', initialLeftTabId = '', initialRightTabId = '', onOpenNewTab, onApplyToTab } = {}) {
    // Left auto-populates with current file; Right ALWAYS starts empty unless explicitly specified!
    const leftInitTab = tabs.find((t) => t.id === (initialLeftTabId || activeTabId)) || tabs[0] || null;
    const rightInitTab = initialRightTabId ? (tabs.find((t) => t.id === initialRightTabId) || null) : null;

    let leftText = leftInitTab ? extractTabPlainText(leftInitTab) : '';
    let rightText = rightInitTab ? extractTabPlainText(rightInitTab) : '';
    let leftTitle = leftInitTab ? leftInitTab.name : 'Original';
    let rightTitle = rightInitTab ? rightInitTab.name : 'Modified';
    let leftTabId = leftInitTab ? leftInitTab.id : '';
    let rightTabId = rightInitTab ? rightInitTab.id : '';
    let leftDirtyFromTab = false;
    let rightDirtyFromTab = false;
    let viewMode = rightInitTab ? 'diff' : 'edit'; // Start in 'edit' when right side is empty so user can paste directly or select a tab
    let onlyChanges = false;
    let ignoreWhitespace = false;
    let ignoreCase = false;
    let activeHunkIdx = -1;
    let lastDiff = null;
    const mergeHistory = [];

    const buildTabOptions = (selectedId, emptyLabel) => {
      const opts = [`<option value=""${!selectedId ? ' selected' : ''}>${esc(emptyLabel)}</option>`];
      for (const t of tabs) {
        opts.push(`<option value="${esc(t.id)}"${t.id === selectedId ? ' selected' : ''}>${esc(t.name)}</option>`);
      }
      return opts.join('');
    };

    const modal = Glyph.UI.openModal({
      title: '',
      cardClass: 'diff-studio-card',
      bodyHtml: `
        <div class="diff-header">
          <div class="diff-brand">
            <span class="diff-brand-orb">${Glyph.Icons.diff}</span>
            <div>
              <div class="diff-title">Diff Checker</div>
              <div class="diff-sub">Side-by-side comparison · merge changes left ↔ right</div>
            </div>
          </div>
          <div class="diff-stats-pills" id="diff-stats-pills">
            <span class="diff-stat-add" id="diff-stat-add">+0 additions</span>
            <span class="diff-stat-del" id="diff-stat-del">-0 deletions</span>
            <span class="diff-stat-hunks" id="diff-stat-hunks">0 changes</span>
          </div>
          <button type="button" class="icon-btn" data-modal-close title="Close (Esc)">${Glyph.Icons.closeLg}</button>
        </div>

        <div class="diff-toolbar">
          <div class="segmented" id="diff-mode-seg">
            <button type="button" data-dmode="diff" class="${viewMode === 'diff' ? 'active' : ''}">Side-by-Side Diff</button>
            <button type="button" data-dmode="edit" class="${viewMode === 'edit' ? 'active' : ''}">Edit Inputs</button>
          </div>

          <div class="diff-nav-group" id="diff-nav-group">
            <button type="button" class="btn-secondary diff-nav-btn" id="diff-prev-btn" title="Previous Change (Shift+F7 / Alt+↑)" disabled>${SVG_ARROW_UP}<span>Prev</span></button>
            <span class="diff-change-pos" id="diff-change-pos">0 / 0</span>
            <button type="button" class="btn-secondary diff-nav-btn" id="diff-next-btn" title="Next Change (F7 / Alt+↓)" disabled>${SVG_ARROW_DOWN}<span>Next</span></button>
            <span class="diff-tb-sep"></span>
            <button type="button" class="btn-secondary diff-nav-btn diff-merge-tb-btn" id="diff-copy-l2r" title="Copy Current Change from Left to Right (Alt+→)" disabled>${SVG_ARROW_RIGHT}</button>
            <button type="button" class="btn-secondary diff-nav-btn diff-merge-tb-btn" id="diff-copy-r2l" title="Copy Current Change from Right to Left (Alt+←)" disabled>${SVG_ARROW_LEFT}</button>
            <button type="button" class="btn-secondary diff-nav-btn diff-merge-tb-btn" id="diff-copy-all-l2r" title="Copy All Changes from Left to Right" disabled>${SVG_ARROWS_ALL_RIGHT}<span>All</span></button>
            <button type="button" class="btn-secondary diff-nav-btn diff-merge-tb-btn" id="diff-copy-all-r2l" title="Copy All Changes from Right to Left" disabled>${SVG_ARROWS_ALL_LEFT}<span>All</span></button>
            <button type="button" class="btn-secondary diff-nav-btn" id="diff-undo-merge" title="Undo Last Merge (Ctrl+Z)" disabled>↩ Undo</button>
          </div>

          <div class="diff-opts-group">
            <button type="button" class="diff-chip-toggle" id="diff-opt-changes" title="Show only changed sections with context">Only Changes</button>
            <button type="button" class="diff-chip-toggle" id="diff-opt-ws" title="Ignore leading/trailing & repeated spaces">Ignore Space</button>
            <button type="button" class="diff-chip-toggle" id="diff-opt-case" title="Case-insensitive comparison">Ignore Case</button>
            <button type="button" class="btn-secondary diff-nav-btn" id="diff-swap-btn" title="Swap Left & Right">⇄ Swap</button>
          </div>
        </div>

        <div class="diff-sources-bar">
          <div class="diff-source-col">
            <span class="diff-side-badge left">Left</span>
            <select id="diff-left-tab" class="tb-select diff-tab-sel">${buildTabOptions(leftTabId, 'Custom / Pasted text')}</select>
            <button type="button" class="diff-mini-btn" id="diff-left-open" title="Open file from disk">Open…</button>
            <button type="button" class="diff-mini-btn" id="diff-left-paste" title="Paste clipboard into Left">Paste</button>
          </div>
          <div class="diff-source-col">
            <span class="diff-side-badge right">Right</span>
            <select id="diff-right-tab" class="tb-select diff-tab-sel">${buildTabOptions(rightTabId, 'Select tab or paste text…')}</select>
            <button type="button" class="diff-mini-btn" id="diff-right-open" title="Open file from disk">Open…</button>
            <button type="button" class="diff-mini-btn" id="diff-right-paste" title="Paste clipboard into Right">Paste</button>
          </div>
        </div>

        <div class="diff-main-area">
          <!-- Mode 1: Editable Side-by-Side Input Panes -->
          <div class="diff-edit-grid ${viewMode === 'edit' ? '' : 'hide'}" id="diff-edit-grid">
            <div class="diff-edit-pane">
              <textarea id="diff-left-input" class="diff-textarea" spellcheck="false" placeholder="Original text (left)…"></textarea>
            </div>
            <div class="diff-edit-pane">
              <textarea id="diff-right-input" class="diff-textarea" spellcheck="false" placeholder="Select a tab above, click Open… / Paste, or paste text directly here (Ctrl+V)…"></textarea>
            </div>
          </div>

          <!-- Mode 2: Synchronized Side-by-Side Diff Viewport + Gerrit-Style Scrollbar Overview Ruler -->
          <div class="diff-viewport-shell ${viewMode === 'diff' ? '' : 'hide'}" id="diff-viewport-shell">
            <div class="diff-viewport" id="diff-viewport"></div>
            <div class="diff-overview-ruler" id="diff-overview-ruler" title="Diff overview map — click or drag to jump directly to changes">
              <canvas class="diff-ruler-canvas" id="diff-ruler-canvas"></canvas>
              <div class="diff-ruler-thumb" id="diff-ruler-thumb"></div>
            </div>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" id="diff-btn-clear">Clear</button>
        <button type="button" class="btn-secondary" id="diff-btn-copy-patch">Copy Unified Diff</button>
        <button type="button" class="btn-secondary" id="diff-btn-open-tab">Open Diff in New Tab</button>
        <button type="button" class="btn-secondary diff-apply-btn hide" id="diff-apply-left"></button>
        <button type="button" class="btn-secondary diff-apply-btn hide" id="diff-apply-right"></button>
        <span style="flex:1"></span>
        <button type="button" class="btn-primary ${viewMode === 'edit' ? '' : 'hide'}" id="diff-btn-compare">Compare Side-by-Side</button>
        <button type="button" class="btn-primary" data-modal-done>Done</button>
      `,
      onBind(el, close) {
        const leftTa = el.querySelector('#diff-left-input');
        const rightTa = el.querySelector('#diff-right-input');
        const leftSel = el.querySelector('#diff-left-tab');
        const rightSel = el.querySelector('#diff-right-tab');

        const diffTabBadge = (tabId) => {
          if (!tabId) return null;
          const tb = tabs.find((t) => t.id === tabId);
          const lang = tb && (Glyph.Syntax.LANGUAGES[tb.type] || Glyph.Syntax.LANGUAGES.plain);
          return lang ? { text: lang.badge, color: lang.badgeColor } : null;
        };
        Glyph.UI.upgradeSelect(leftSel, {
          btnClass: 'glyph-select-diff',
          minWidth: 230,
          preventFocusSteal: false,
          getBadge: diffTabBadge
        });
        Glyph.UI.upgradeSelect(rightSel, {
          btnClass: 'glyph-select-diff',
          minWidth: 230,
          preventFocusSteal: false,
          getBadge: diffTabBadge
        });
        const editGrid = el.querySelector('#diff-edit-grid');
        const viewportShell = el.querySelector('#diff-viewport-shell');
        const viewport = el.querySelector('#diff-viewport');
        const overviewRuler = el.querySelector('#diff-overview-ruler');
        const rulerCanvas = el.querySelector('#diff-ruler-canvas');
        const rulerThumb = el.querySelector('#diff-ruler-thumb');
        const statAdd = el.querySelector('#diff-stat-add');
        const statDel = el.querySelector('#diff-stat-del');
        const statHunks = el.querySelector('#diff-stat-hunks');
        const btnPrev = el.querySelector('#diff-prev-btn');
        const btnNext = el.querySelector('#diff-next-btn');
        const btnCopyL2R = el.querySelector('#diff-copy-l2r');
        const btnCopyR2L = el.querySelector('#diff-copy-r2l');
        const btnCopyAllL2R = el.querySelector('#diff-copy-all-l2r');
        const btnCopyAllR2L = el.querySelector('#diff-copy-all-r2l');
        const btnUndoMerge = el.querySelector('#diff-undo-merge');
        const btnApplyLeft = el.querySelector('#diff-apply-left');
        const btnApplyRight = el.querySelector('#diff-apply-right');
        const changePos = el.querySelector('#diff-change-pos');
        const optChanges = el.querySelector('#diff-opt-changes');
        const optWs = el.querySelector('#diff-opt-ws');
        const optCase = el.querySelector('#diff-opt-case');
        const btnSwap = el.querySelector('#diff-swap-btn');
        const btnCompare = el.querySelector('#diff-btn-compare');

        leftTa.value = leftText;
        rightTa.value = rightText;

        function updateApplyButtons() {
          const lTab = leftTabId ? tabs.find((t) => t.id === leftTabId) : null;
          const rTab = rightTabId ? tabs.find((t) => t.id === rightTabId) : null;
          if (lTab && leftDirtyFromTab && typeof onApplyToTab === 'function') {
            btnApplyLeft.textContent = `Apply Left → ${lTab.name}`;
            btnApplyLeft.classList.remove('hide');
          } else {
            btnApplyLeft.classList.add('hide');
          }
          if (rTab && rightDirtyFromTab && typeof onApplyToTab === 'function') {
            btnApplyRight.textContent = `Apply Right → ${rTab.name}`;
            btnApplyRight.classList.remove('hide');
          } else {
            btnApplyRight.classList.add('hide');
          }
        }

        function updateNavState() {
          const total = lastDiff ? lastDiff.hunks.length : 0;
          const inDiff = viewMode === 'diff';
          btnPrev.disabled = total === 0 || !inDiff;
          btnNext.disabled = total === 0 || !inDiff;
          const canMergeOne = inDiff && total > 0 && activeHunkIdx >= 0 && activeHunkIdx < total;
          btnCopyL2R.disabled = !canMergeOne;
          btnCopyR2L.disabled = !canMergeOne;
          btnCopyAllL2R.disabled = total === 0 || !inDiff;
          btnCopyAllR2L.disabled = total === 0 || !inDiff;
          btnUndoMerge.disabled = mergeHistory.length === 0;
          if (total === 0) {
            changePos.textContent = '0 / 0';
          } else {
            const shown = activeHunkIdx >= 0 ? activeHunkIdx + 1 : 0;
            changePos.textContent = `${shown} / ${total}`;
          }
          updateApplyButtons();
        }

        function updateOverviewThumb() {
          if (!overviewRuler || !rulerThumb || !viewport) return;
          const sh = viewport.scrollHeight || 1;
          const ch = viewport.clientHeight || 1;
          const rH = overviewRuler.clientHeight || 1;
          if (sh <= ch + 2) {
            rulerThumb.style.top = '0px';
            rulerThumb.style.height = rH + 'px';
            return;
          }
          const topPx = (viewport.scrollTop / sh) * rH;
          const heightPx = Math.max(18, (ch / sh) * rH);
          rulerThumb.style.top = Math.min(rH - heightPx, Math.max(0, topPx)) + 'px';
          rulerThumb.style.height = heightPx + 'px';
        }

        function renderOverviewRuler() {
          if (!overviewRuler || !rulerCanvas) return;
          const rect = overviewRuler.getBoundingClientRect();
          const w = Math.max(16, Math.round(rect.width || 18));
          const h = Math.max(40, Math.round(rect.height || 300));
          const dpr = Math.max(1, global.devicePixelRatio || 1);
          if (rulerCanvas.width !== Math.round(w * dpr) || rulerCanvas.height !== Math.round(h * dpr)) {
            rulerCanvas.width = Math.round(w * dpr);
            rulerCanvas.height = Math.round(h * dpr);
          }
          const ctx = rulerCanvas.getContext('2d');
          if (!ctx) return;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          if (!lastDiff || !lastDiff.rows || !lastDiff.rows.length || !lastDiff.hunks.length) {
            updateOverviewThumb();
            return;
          }

          const rows = lastDiff.rows;
          const total = rows.length;
          // Draw Gerrit-style change bands across full scrollbar height
          // Red = deletion (left half / full), Green = addition (right half / full), Split Red+Green = modified!
          for (let r = 0; r < total; r++) {
            const row = rows[r];
            if (row.type === 'eq') continue;
            const y0 = Math.floor((r / total) * h);
            const y1 = Math.max(y0 + 3, Math.ceil(((r + 1) / total) * h));
            const bandH = Math.min(h - y0, y1 - y0);
            const isActive = row.hunkIdx === activeHunkIdx;

            if (row.type === 'del') {
              ctx.fillStyle = isActive ? '#f87171' : 'rgba(239, 68, 68, 0.85)';
              ctx.fillRect(1, y0, w - 2, bandH);
            } else if (row.type === 'add') {
              ctx.fillStyle = isActive ? '#4ade80' : 'rgba(34, 197, 94, 0.85)';
              ctx.fillRect(1, y0, w - 2, bandH);
            } else if (row.type === 'mod') {
              const half = Math.floor((w - 2) / 2);
              ctx.fillStyle = isActive ? '#f87171' : 'rgba(239, 68, 68, 0.85)';
              ctx.fillRect(1, y0, half, bandH);
              ctx.fillStyle = isActive ? '#4ade80' : 'rgba(34, 197, 94, 0.85)';
              ctx.fillRect(1 + half, y0, w - 2 - half, bandH);
            }
          }

          // Highlight active hunk bracket clearly on the overview ruler
          if (activeHunkIdx >= 0 && activeHunkIdx < lastDiff.hunks.length) {
            const ah = lastDiff.hunks[activeHunkIdx];
            const ay0 = Math.floor((ah.startRow / total) * h);
            const ay1 = Math.max(ay0 + 4, Math.ceil(((ah.endRow + 1) / total) * h));
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.25;
            ctx.strokeRect(0.75, Math.max(0.75, ay0), w - 1.5, Math.min(h - 1.5, ay1 - ay0));
          }
          updateOverviewThumb();
        }

        function jumpViewportByRulerClientY(clientY) {
          if (!overviewRuler || !viewport) return;
          const rect = overviewRuler.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
          const sh = viewport.scrollHeight;
          const ch = viewport.clientHeight;
          viewport.scrollTop = Math.max(0, Math.min(sh - ch, ratio * sh - ch / 2));
          updateOverviewThumb();
          if (lastDiff && lastDiff.hunks.length && lastDiff.rows.length) {
            const targetRow = Math.floor(ratio * lastDiff.rows.length);
            const nearest = lastDiff.hunks.find((h) => targetRow >= h.startRow - 2 && targetRow <= h.endRow + 2);
            if (nearest && nearest.idx !== activeHunkIdx) {
              activeHunkIdx = nearest.idx;
              highlightActiveHunk(false);
            }
          }
        }

        let rulerDragging = false;
        overviewRuler?.addEventListener('mousedown', (e) => {
          e.preventDefault();
          rulerDragging = true;
          jumpViewportByRulerClientY(e.clientY);
        });
        const onRulerMove = (e) => {
          if (rulerDragging) jumpViewportByRulerClientY(e.clientY);
        };
        const onRulerUp = () => { rulerDragging = false; };
        document.addEventListener('mousemove', onRulerMove);
        document.addEventListener('mouseup', onRulerUp);
        viewport.addEventListener('scroll', updateOverviewThumb, { passive: true });

        function highlightActiveHunk(scrollIntoCenter = true) {
          viewport.querySelectorAll('.diff-row.diff-hunk-active').forEach((r) => r.classList.remove('diff-hunk-active'));
          if (!lastDiff || activeHunkIdx < 0 || activeHunkIdx >= lastDiff.hunks.length) {
            updateNavState();
            renderOverviewRuler();
            return;
          }
          const matching = viewport.querySelectorAll(`.diff-row[data-hunk="${activeHunkIdx}"]`);
          matching.forEach((r) => r.classList.add('diff-hunk-active'));
          if (scrollIntoCenter && matching.length) {
            matching[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          updateNavState();
          renderOverviewRuler();
        }

        function jumpChange(delta) {
          if (!lastDiff || !lastDiff.hunks.length) return;
          if (viewMode !== 'diff') setMode('diff');
          const total = lastDiff.hunks.length;
          if (activeHunkIdx < 0) {
            activeHunkIdx = delta > 0 ? 0 : total - 1;
          } else {
            activeHunkIdx = (activeHunkIdx + delta + total) % total;
          }
          highlightActiveHunk(true);
        }

        function pushMergeUndoSnapshot() {
          mergeHistory.push({
            leftText: leftTa.value,
            rightText: rightTa.value,
            activeHunkIdx,
            leftDirtyFromTab,
            rightDirtyFromTab
          });
          if (mergeHistory.length > 60) mergeHistory.shift();
        }

        function mergeHunk(hunkIdx, direction) {
          if (!lastDiff || hunkIdx < 0 || hunkIdx >= lastDiff.hunks.length) return;
          const prevScrollTop = viewport.scrollTop;
          pushMergeUndoSnapshot();
          const merged = applyHunkMerge(leftTa.value, rightTa.value, lastDiff, hunkIdx, direction);
          leftTa.value = merged.leftText;
          rightTa.value = merged.rightText;
          if (direction === 'r2l') leftDirtyFromTab = true;
          else if (direction === 'l2r') rightDirtyFromTab = true;
          activeHunkIdx = hunkIdx;
          renderDiff();
          viewport.scrollTop = prevScrollTop;
        }

        function mergeAll(direction) {
          if (!lastDiff || !lastDiff.hunks.length) return;
          pushMergeUndoSnapshot();
          if (direction === 'l2r') {
            rightTa.value = leftTa.value;
            rightDirtyFromTab = true;
          } else {
            leftTa.value = rightTa.value;
            leftDirtyFromTab = true;
          }
          activeHunkIdx = -1;
          renderDiff();
        }

        function undoLastMerge() {
          if (!mergeHistory.length) return;
          const prevScrollTop = viewport.scrollTop;
          const snap = mergeHistory.pop();
          leftTa.value = snap.leftText;
          rightTa.value = snap.rightText;
          activeHunkIdx = snap.activeHunkIdx;
          leftDirtyFromTab = snap.leftDirtyFromTab;
          rightDirtyFromTab = snap.rightDirtyFromTab;
          renderDiff();
          viewport.scrollTop = prevScrollTop;
        }

        function renderDiff() {
          leftText = leftTa.value;
          rightText = rightTa.value;
          const opts = { ignoreWhitespace, ignoreCase };
          lastDiff = computeSideBySideDiff(leftText, rightText, opts);

          statAdd.textContent = `+${lastDiff.additions} addition${lastDiff.additions === 1 ? '' : 's'}`;
          statDel.textContent = `-${lastDiff.deletions} deletion${lastDiff.deletions === 1 ? '' : 's'}`;
          const hc = lastDiff.hunks.length;
          if (hc === 0) {
            statHunks.textContent = !leftText && !rightText ? 'Empty' : 'Identical ✓';
            statHunks.classList.toggle('identical', Boolean(leftText || rightText));
          } else {
            statHunks.textContent = `${hc} change${hc === 1 ? '' : 's'}`;
            statHunks.classList.remove('identical');
          }

          if (hc === 0) activeHunkIdx = -1;
          else if (activeHunkIdx < 0) activeHunkIdx = 0;
          else if (activeHunkIdx >= hc) activeHunkIdx = hc - 1;

          if (viewMode !== 'diff') {
            updateNavState();
            return;
          }

          if (!leftText && !rightText) {
            viewport.innerHTML = `<div class="diff-empty-state">Both sides are empty. Switch to <strong>Edit Inputs</strong> or pick tabs/files above to compare.</div>`;
            updateNavState();
            renderOverviewRuler();
            return;
          }

          if (hc === 0) {
            const eqRowsHtml = lastDiff.rows.slice(0, 1500).map((row) => `
              <div class="diff-row diff-row-eq">
                <div class="diff-cell diff-cell-l"><span class="diff-ln">${row.leftLn}</span><span class="diff-sign"></span><span class="diff-code">${esc(row.leftText)}</span></div>
                <div class="diff-merge-col"></div>
                <div class="diff-cell diff-cell-r"><span class="diff-ln">${row.rightLn}</span><span class="diff-sign"></span><span class="diff-code">${esc(row.rightText)}</span></div>
              </div>
            `).join('');
            viewport.innerHTML = `
              <div class="diff-identical-banner">✓ No differences found — both texts are identical (${lastDiff.leftLines} line${lastDiff.leftLines === 1 ? '' : 's'}).</div>
              <div class="diff-table">${eqRowsHtml}</div>
            `;
            updateNavState();
            renderOverviewRuler();
            return;
          }

          // Determine which rows to render (all or collapsed unchanged context when Only Changes is active)
          const rows = lastDiff.rows;
          let visibleMask = null;
          if (onlyChanges) {
            visibleMask = new Uint8Array(rows.length);
            const ctx = 3;
            for (const h of lastDiff.hunks) {
              const s = Math.max(0, h.startRow - ctx);
              const e = Math.min(rows.length - 1, h.endRow + ctx);
              for (let r = s; r <= e; r++) visibleMask[r] = 1;
            }
          }

          const hunkStartRows = new Set(lastDiff.hunks.map((h) => h.startRow));
          const htmlParts = ['<div class="diff-table">'];
          let skippedRun = 0;
          for (let r = 0; r < rows.length; r++) {
            if (visibleMask && !visibleMask[r]) {
              skippedRun++;
              continue;
            }
            if (skippedRun > 0) {
              htmlParts.push(`<div class="diff-fold-sep">⋯ ${skippedRun} unchanged line${skippedRun === 1 ? '' : 's'} hidden ⋯</div>`);
              skippedRun = 0;
            }

            const row = rows[r];
            let leftCodeHtml = esc(row.leftText);
            let rightCodeHtml = esc(row.rightText);
            if (row.type === 'mod') {
              const pair = computeInlinePairHtml(row.leftText, row.rightText, opts);
              leftCodeHtml = pair.leftHtml;
              rightCodeHtml = pair.rightHtml;
            }

            const lCls = row.type === 'del' || row.type === 'mod' ? 'is-del' : row.leftLn === null ? 'is-empty' : '';
            const rCls = row.type === 'add' || row.type === 'mod' ? 'is-add' : row.rightLn === null ? 'is-empty' : '';
            const lSign = row.type === 'del' || row.type === 'mod' ? '−' : '';
            const rSign = row.type === 'add' || row.type === 'mod' ? '+' : '';
            const hunkAttr = row.hunkIdx >= 0 ? ` data-hunk="${row.hunkIdx}"` : '';
            const rowCls = row.hunkIdx >= 0 ? 'diff-row diff-row-change' : 'diff-row diff-row-eq';

            // Eclipse-style Left→Right & Right←Left arrow controls on the start row of each change hunk
            const mergeHtml =
              row.hunkIdx >= 0 && hunkStartRows.has(r)
                ? `<div class="diff-merge-col is-hunk-head">` +
                    `<button type="button" class="diff-merge-btn diff-merge-l2r" data-merge="l2r" data-hunk="${row.hunkIdx}" title="Copy change from Left to Right (→)">${SVG_ARROW_RIGHT}</button>` +
                    `<button type="button" class="diff-merge-btn diff-merge-r2l" data-merge="r2l" data-hunk="${row.hunkIdx}" title="Copy change from Right to Left (←)">${SVG_ARROW_LEFT}</button>` +
                  `</div>`
                : `<div class="diff-merge-col${row.hunkIdx >= 0 ? ' is-hunk-body' : ''}"></div>`;

            htmlParts.push(
              `<div class="${rowCls}"${hunkAttr}>` +
                `<div class="diff-cell diff-cell-l ${lCls}"><span class="diff-ln">${row.leftLn ?? ''}</span><span class="diff-sign">${lSign}</span><span class="diff-code">${leftCodeHtml}</span></div>` +
                mergeHtml +
                `<div class="diff-cell diff-cell-r ${rCls}"><span class="diff-ln">${row.rightLn ?? ''}</span><span class="diff-sign">${rSign}</span><span class="diff-code">${rightCodeHtml}</span></div>` +
              `</div>`
            );
          }
          if (skippedRun > 0) {
            htmlParts.push(`<div class="diff-fold-sep">⋯ ${skippedRun} unchanged line${skippedRun === 1 ? '' : 's'} hidden ⋯</div>`);
          }
          htmlParts.push('</div>');
          viewport.innerHTML = htmlParts.join('');
          highlightActiveHunk(false);
          requestAnimationFrame(renderOverviewRuler);
        }

        function setMode(nextMode) {
          viewMode = nextMode;
          el.querySelectorAll('#diff-mode-seg button').forEach((b) => b.classList.toggle('active', b.dataset.dmode === viewMode));
          editGrid.classList.toggle('hide', viewMode !== 'edit');
          viewportShell.classList.toggle('hide', viewMode !== 'diff');
          btnCompare.classList.toggle('hide', viewMode !== 'edit');
          renderDiff();
        }

        el.querySelectorAll('#diff-mode-seg button').forEach((btn) => {
          btn.addEventListener('click', () => setMode(btn.dataset.dmode));
        });
        btnCompare.addEventListener('click', () => setMode('diff'));

        btnPrev.addEventListener('click', () => jumpChange(-1));
        btnNext.addEventListener('click', () => jumpChange(1));
        btnCopyL2R.addEventListener('click', () => mergeHunk(activeHunkIdx, 'l2r'));
        btnCopyR2L.addEventListener('click', () => mergeHunk(activeHunkIdx, 'r2l'));
        btnCopyAllL2R.addEventListener('click', () => mergeAll('l2r'));
        btnCopyAllR2L.addEventListener('click', () => mergeAll('r2l'));
        btnUndoMerge.addEventListener('click', () => undoLastMerge());

        viewport.addEventListener('click', (e) => {
          const mergeBtn = e.target.closest('.diff-merge-btn');
          if (mergeBtn) {
            e.stopPropagation();
            const hIdx = Number(mergeBtn.dataset.hunk);
            const dir = mergeBtn.dataset.merge;
            mergeHunk(hIdx, dir);
            return;
          }
          const row = e.target.closest('.diff-row[data-hunk]');
          if (!row) return;
          activeHunkIdx = Number(row.dataset.hunk);
          highlightActiveHunk(false);
        });

        optChanges.addEventListener('click', () => {
          onlyChanges = !onlyChanges;
          optChanges.classList.toggle('active', onlyChanges);
          renderDiff();
        });
        optWs.addEventListener('click', () => {
          ignoreWhitespace = !ignoreWhitespace;
          optWs.classList.toggle('active', ignoreWhitespace);
          renderDiff();
        });
        optCase.addEventListener('click', () => {
          ignoreCase = !ignoreCase;
          optCase.classList.toggle('active', ignoreCase);
          renderDiff();
        });

        btnSwap.addEventListener('click', () => {
          const tmpVal = leftTa.value;
          leftTa.value = rightTa.value;
          rightTa.value = tmpVal;
          const tmpSel = leftSel.value;
          leftSel.value = rightSel.value;
          rightSel.value = tmpSel;
          const tmpTabId = leftTabId;
          leftTabId = rightTabId;
          rightTabId = tmpTabId;
          const tmpDirty = leftDirtyFromTab;
          leftDirtyFromTab = rightDirtyFromTab;
          rightDirtyFromTab = tmpDirty;
          const tmpTitle = leftTitle;
          leftTitle = rightTitle;
          rightTitle = tmpTitle;
          activeHunkIdx = 0;
          renderDiff();
        });

        const loadTabIntoSide = (side, tabId) => {
          if (!tabId) {
            if (side === 'left') {
              leftTabId = '';
              leftDirtyFromTab = false;
              leftTitle = 'Original';
            } else {
              rightTabId = '';
              rightDirtyFromTab = false;
              rightTitle = 'Modified';
            }
            setMode('edit');
            (side === 'left' ? leftTa : rightTa).focus();
            return;
          }
          const found = tabs.find((t) => t.id === tabId);
          if (!found) return;
          const txt = extractTabPlainText(found);
          if (side === 'left') {
            leftTa.value = txt;
            leftTitle = found.name;
            leftTabId = found.id;
            leftDirtyFromTab = false;
          } else {
            rightTa.value = txt;
            rightTitle = found.name;
            rightTabId = found.id;
            rightDirtyFromTab = false;
          }
          activeHunkIdx = 0;
          if (leftTa.value || rightTa.value) {
            setMode('diff');
          } else {
            renderDiff();
          }
        };

        leftSel.addEventListener('change', () => loadTabIntoSide('left', leftSel.value));
        rightSel.addEventListener('change', () => loadTabIntoSide('right', rightSel.value));

        const openDiskIntoSide = async (side) => {
          if (!global.api || !global.api.open) {
            Glyph.UI.toast('Disk file picker requires the Glyph desktop app', 'info');
            return;
          }
          const files = await global.api.open();
          if (!Array.isArray(files) || !files.length) return;
          const f = files[0];
          if (f.error) {
            Glyph.UI.toast(`Could not open ${f.name}: ${f.error}`, 'error');
            return;
          }
          if (side === 'left') {
            leftTa.value = String(f.content || '');
            leftTitle = f.name || 'Original';
            leftSel.value = '';
            leftTabId = '';
            leftDirtyFromTab = false;
          } else {
            rightTa.value = String(f.content || '');
            rightTitle = f.name || 'Modified';
            rightSel.value = '';
            rightTabId = '';
            rightDirtyFromTab = false;
          }
          setMode('diff');
        };

        el.querySelector('#diff-left-open').addEventListener('click', () => openDiskIntoSide('left'));
        el.querySelector('#diff-right-open').addEventListener('click', () => openDiskIntoSide('right'));

        const pasteIntoSide = async (side) => {
          let clip = '';
          if (global.api && global.api.clipboardRead) {
            const c = await global.api.clipboardRead();
            clip = (c && c.text) || '';
          } else {
            clip = await navigator.clipboard?.readText().catch(() => '') || '';
          }
          if (!clip) {
            Glyph.UI.toast('Clipboard is empty', 'info');
            return;
          }
          if (side === 'left') {
            leftTa.value = clip;
            leftTitle = 'Clipboard (Left)';
            leftSel.value = '';
            leftTabId = '';
            leftDirtyFromTab = false;
          } else {
            rightTa.value = clip;
            rightTitle = 'Clipboard (Right)';
            rightSel.value = '';
            rightTabId = '';
            rightDirtyFromTab = false;
          }
          if (leftTa.value && rightTa.value) setMode('diff');
          else renderDiff();
        };

        el.querySelector('#diff-left-paste').addEventListener('click', () => pasteIntoSide('left'));
        el.querySelector('#diff-right-paste').addEventListener('click', () => pasteIntoSide('right'));

        let editTimer = 0;
        const onInputChange = (side) => {
          if (side === 'left') {
            if (leftTabId) leftDirtyFromTab = true;
            else { leftSel.value = ''; leftTitle = 'Original'; }
          } else {
            if (rightTabId) rightDirtyFromTab = true;
            else { rightSel.value = ''; rightTitle = 'Modified'; }
          }
          clearTimeout(editTimer);
          editTimer = setTimeout(renderDiff, 180);
        };
        leftTa.addEventListener('input', () => onInputChange('left'));
        rightTa.addEventListener('input', () => onInputChange('right'));

        btnApplyLeft.addEventListener('click', () => {
          if (!leftTabId || typeof onApplyToTab !== 'function') return;
          if (onApplyToTab(leftTabId, leftTa.value)) {
            leftDirtyFromTab = false;
            updateApplyButtons();
          }
        });
        btnApplyRight.addEventListener('click', () => {
          if (!rightTabId || typeof onApplyToTab !== 'function') return;
          if (onApplyToTab(rightTabId, rightTa.value)) {
            rightDirtyFromTab = false;
            updateApplyButtons();
          }
        });

        el.querySelector('#diff-btn-clear').addEventListener('click', () => {
          leftTa.value = '';
          rightTa.value = '';
          leftSel.value = '';
          rightSel.value = '';
          leftTabId = '';
          rightTabId = '';
          leftDirtyFromTab = false;
          rightDirtyFromTab = false;
          leftTitle = 'Original';
          rightTitle = 'Modified';
          mergeHistory.length = 0;
          activeHunkIdx = -1;
          setMode('edit');
          rightTa.focus();
        });

        el.querySelector('#diff-btn-copy-patch').addEventListener('click', async () => {
          const patch = buildUnifiedDiff(leftTitle, rightTitle, leftTa.value, rightTa.value, { ignoreWhitespace, ignoreCase });
          if (global.api && global.api.clipboardWrite) await global.api.clipboardWrite(patch);
          else await navigator.clipboard?.writeText(patch).catch(() => {});
          Glyph.UI.toast('Unified diff copied to clipboard', 'success');
        });

        el.querySelector('#diff-btn-open-tab').addEventListener('click', () => {
          const patch = buildUnifiedDiff(leftTitle, rightTitle, leftTa.value, rightTa.value, { ignoreWhitespace, ignoreCase });
          close();
          if (typeof onOpenNewTab === 'function') {
            onOpenNewTab(`Diff - ${leftTitle} vs ${rightTitle}.diff`, patch);
          }
        });

        el.querySelector('[data-modal-done]').addEventListener('click', close);

        // Keyboard shortcuts inside Diff Checker:
        // F7 / Alt+Down = Next Change, Shift+F7 / Alt+Up = Prev Change
        // Alt+Right = Copy Left→Right, Alt+Left = Copy Right←Left, Ctrl+Z (in diff mode) = Undo Merge
        const onModalKey = (e) => {
          if (!document.body.contains(el)) {
            document.removeEventListener('keydown', onModalKey);
            return;
          }
          if (viewMode !== 'diff') return;
          if (e.key === 'F7' || (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))) {
            e.preventDefault();
            const isPrev = (e.key === 'F7' && e.shiftKey) || (e.altKey && e.key === 'ArrowUp');
            jumpChange(isPrev ? -1 : 1);
          } else if (e.altKey && e.key === 'ArrowRight' && activeHunkIdx >= 0) {
            e.preventDefault();
            mergeHunk(activeHunkIdx, 'l2r');
          } else if (e.altKey && e.key === 'ArrowLeft' && activeHunkIdx >= 0) {
            e.preventDefault();
            mergeHunk(activeHunkIdx, 'r2l');
          } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && mergeHistory.length) {
            e.preventDefault();
            undoLastMerge();
          }
        };
        document.addEventListener('keydown', onModalKey);
        const origRemove = el.remove.bind(el);
        el.remove = () => {
          document.removeEventListener('keydown', onModalKey);
          document.removeEventListener('mousemove', onRulerMove);
          document.removeEventListener('mouseup', onRulerUp);
          origRemove();
        };

        renderDiff();
        if (viewMode === 'edit') rightTa.focus();
      }
    });

    return modal;
  }

  Glyph.Diff = {
    computeSideBySideDiff,
    computeInlinePairHtml,
    applyHunkMerge,
    buildUnifiedDiff,
    openModal
  };
})(window);
