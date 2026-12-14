'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});
  const esc = (s) => Glyph.Syntax.escHtml(s);

  function stripHtmlToPlain(html) {
    const div = document.createElement('div');
    div.innerHTML = String(html || '');
    return (div.innerText || div.textContent || '').replace(/\r\n?/g, '\n');
  }

  function extractTabText(tab, activeId, edEl, rtEl) {
    if (tab.type === 'text') {
      return tab.id === activeId && rtEl ? (rtEl.innerText || rtEl.textContent || '') : stripHtmlToPlain(tab.content);
    }
    if (tab.type === 'tracker') {
      try {
        return Glyph.Tracker.toMarkdown(tab.content || '');
      } catch {
        return String(tab.content || '');
      }
    }
    if (tab.id === activeId && edEl) {
      return Glyph.CodeEditor.getUnfoldedValue ? Glyph.CodeEditor.getUnfoldedValue() : edEl.value;
    }
    return String(tab.content || '');
  }

  function buildSearchRegex(query, opts) {
    if (!query) return null;
    try {
      let src;
      if (opts.regex) {
        src = query;
      } else {
        const needle = Glyph.Find.unescapeEscapes(query);
        if (!needle) return null;
        src = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }
      if (opts.wholeWord) src = `\\b(?:${src})\\b`;
      const flags = (opts.matchCase ? '' : 'i') + 'gm';
      return new RegExp(src, flags);
    } catch {
      return null;
    }
  }

  function searchTabText(text, re, maxPerTab = 250) {
    const hits = [];
    if (!text || !re) return hits;
    const r = new RegExp(re.source, re.flags);
    // Build fast line offset map lazily
    const lineStarts = [0];
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) lineStarts.push(i + 1);
    }
    const lineOf = (pos) => {
      let lo = 0, hi = lineStarts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (lineStarts[mid] <= pos) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    };

    let m;
    while ((m = r.exec(text)) !== null) {
      if (m[0].length === 0) { r.lastIndex++; continue; }
      const start = m.index;
      const end = start + m[0].length;
      const lineIdx = lineOf(start);
      const lStart = lineStarts[lineIdx];
      const lEnd = lineIdx + 1 < lineStarts.length ? lineStarts[lineIdx + 1] - 1 : text.length;
      const rawLine = text.slice(lStart, lEnd);
      const col = start - lStart;
      // Clip snippet around hit for long lines
      const winStart = Math.max(0, col - 36);
      const winEnd = Math.min(rawLine.length, col + m[0].length + 64);
      const snippetBefore = (winStart > 0 ? '…' : '') + rawLine.slice(winStart, col);
      const snippetMatch = rawLine.slice(col, Math.min(rawLine.length, col + m[0].length));
      const snippetAfter = rawLine.slice(Math.min(rawLine.length, col + m[0].length), winEnd) + (winEnd < rawLine.length ? '…' : '');
      hits.push({
        start,
        end,
        line: lineIdx + 1,
        col: col + 1,
        snippetBefore,
        snippetMatch,
        snippetAfter
      });
      if (hits.length >= maxPerTab) break;
    }
    return hits;
  }

  function openModal(ctx) {
    const { tabs, activeId, edEl, rtEl, initialQuery, onJump, onReplaceTabs } = ctx;
    const opts = { matchCase: false, wholeWord: false, regex: false };

    Glyph.UI.openModal({
      title: 'Search Across All Open Tabs (Ctrl+Shift+F)',
      cardClass: 'global-search-card',
      bodyHtml: `
        <div class="gs-controls">
          <div class="gs-row">
            <input type="text" id="gs-query" class="find-input" style="height:34px;flex:1" placeholder="Search across all ${tabs.length} open tabs (supports \\n, \\t, \\\\n)…" value="${esc(initialQuery || '')}" autocomplete="off">
            <button type="button" class="find-btn" id="gs-case" title="Match Case">Aa</button>
            <button type="button" class="find-btn" id="gs-word" title="Whole Word">ab</button>
            <button type="button" class="find-btn" id="gs-regex" title="Regular Expression">.*</button>
          </div>
          <div class="gs-row">
            <input type="text" id="gs-replace" class="find-input" style="height:32px;flex:1" placeholder="Replace across all editable open tabs…" autocomplete="off">
            <button type="button" class="btn-secondary" id="gs-rep-all" style="height:32px;padding:0 12px;font-size:12px">Replace All Tabs</button>
          </div>
          <div class="gs-summary" id="gs-summary">Type to search across all open tabs…</div>
        </div>
        <div class="gs-results" id="gs-results"></div>
      `,
      footerHtml: `<span style="margin-right:auto;font-size:11.5px;color:var(--fg-muted)">Click any match to jump straight to that tab &amp; line</span><button type="button" class="btn-primary" data-act="close">Close</button>`,
      onBind(el, close) {
        const inpQ = el.querySelector('#gs-query');
        const inpR = el.querySelector('#gs-replace');
        const btnCase = el.querySelector('#gs-case');
        const btnWord = el.querySelector('#gs-word');
        const btnRegex = el.querySelector('#gs-regex');
        const btnRepAll = el.querySelector('#gs-rep-all');
        const summary = el.querySelector('#gs-summary');
        const resultsEl = el.querySelector('#gs-results');

        let lastGroups = [];

        const runSearch = () => {
          const q = inpQ.value;
          if (!q) {
            lastGroups = [];
            inpQ.classList.remove('invalid');
            summary.textContent = `Ready to search across ${tabs.length} open tab${tabs.length === 1 ? '' : 's'}`;
            resultsEl.innerHTML = '<div class="sb-empty">Enter a search term above to find occurrences across every open tab.</div>';
            return;
          }
          const re = buildSearchRegex(q, opts);
          if (!re) {
            inpQ.classList.add('invalid');
            summary.textContent = 'Invalid search pattern';
            resultsEl.innerHTML = '';
            return;
          }
          inpQ.classList.remove('invalid');

          const groups = [];
          let totalHits = 0;
          for (const tab of tabs) {
            const txt = extractTabText(tab, activeId, edEl, rtEl);
            const hits = searchTabText(txt, re, 200);
            if (hits.length) {
              groups.push({ tab, hits });
              totalHits += hits.length;
            }
          }
          lastGroups = groups;

          if (!groups.length) {
            summary.textContent = 'No matches across open tabs';
            resultsEl.innerHTML = '<div class="sb-empty">No matches found in any open tab.</div>';
            return;
          }
          summary.textContent = `${totalHits} match${totalHits === 1 ? '' : 'es'} across ${groups.length} of ${tabs.length} open tabs`;

          resultsEl.innerHTML = groups
            .map((g, gi) => {
              const lang = Glyph.Syntax.LANGUAGES[g.tab.type] || Glyph.Syntax.LANGUAGES.plain;
              const rows = g.hits
                .map(
                  (h, hi) => `
                  <button type="button" class="gs-hit" data-gs-tab="${esc(g.tab.id)}" data-gi="${gi}" data-hi="${hi}">
                    <span class="gs-ln">Ln ${h.line}</span>
                    <span class="gs-snip">${esc(h.snippetBefore)}<mark class="gs-mark">${esc(h.snippetMatch)}</mark>${esc(h.snippetAfter)}</span>
                  </button>`
                )
                .join('');
              return `
                <div class="gs-group">
                  <div class="gs-group-hdr" data-toggle-group="${gi}">
                    <span class="gs-group-chev" aria-hidden="true">▾</span>
                    <span class="tab-badge" style="--badge-color:${lang.badgeColor}">${lang.badge}</span>
                    <span class="gs-tab-name">${esc(g.tab.name)}${g.tab.readOnly ? ' 🔒' : ''}</span>
                    <span class="gs-tab-count">${g.hits.length}</span>
                  </div>
                  <div class="gs-group-collapse"><div class="gs-group-body">${rows}</div></div>
                </div>
              `;
            })
            .join('');
        };

        let timer = 0;
        const totalChars = tabs.reduce((acc, t) => acc + String(t.content || '').length, 0);
        const schedule = () => {
          clearTimeout(timer);
          if (totalChars < 2000000) runSearch();
          else timer = setTimeout(runSearch, 45);
        };

        inpQ.addEventListener('input', schedule);
        btnCase.addEventListener('click', () => { opts.matchCase = !opts.matchCase; btnCase.classList.toggle('active', opts.matchCase); runSearch(); });
        btnWord.addEventListener('click', () => { opts.wholeWord = !opts.wholeWord; btnWord.classList.toggle('active', opts.wholeWord); runSearch(); });
        btnRegex.addEventListener('click', () => { opts.regex = !opts.regex; btnRegex.classList.toggle('active', opts.regex); runSearch(); });

        resultsEl.addEventListener('click', (e) => {
          const hdr = e.target.closest('[data-toggle-group]');
          if (hdr) {
            hdr.closest('.gs-group')?.classList.toggle('collapsed');
            return;
          }
          const hitBtn = e.target.closest('.gs-hit');
          if (!hitBtn) return;
          const g = lastGroups[Number(hitBtn.dataset.gi)];
          const h = g && g.hits[Number(hitBtn.dataset.hi)];
          if (!g || !h) return;
          close();
          if (onJump) onJump(g.tab.id, h);
        });

        btnRepAll.addEventListener('click', () => {
          const q = inpQ.value;
          const re = buildSearchRegex(q, opts);
          if (!re || !lastGroups.length) return;
          const rep = Glyph.Find.unescapeEscapes(inpR.value);
          if (onReplaceTabs) {
            const res = onReplaceTabs({ re, rep, regex: opts.regex, tabs: lastGroups.map((g) => g.tab) });
            if (res) {
              runSearch();
            }
          }
        });

        el.querySelector('[data-act="close"]').addEventListener('click', close);
        runSearch();
        inpQ.focus();
        inpQ.select();
      }
    });
  }

  Glyph.GlobalSearch = {
    openModal,
    buildSearchRegex,
    searchTabText
  };
})(window);
