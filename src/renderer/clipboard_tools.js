'use strict';

/**
 * GlyphBook Clipboard Ring / Paste Stack + Smart Paste Auto-Clean + Instant Format Converter
 *
 * - Clipboard Ring: Tracks last 20 copied snippets (strictly skips encrypted/locked tabs!).
 *   Supports instant search, pinning, Paste Stack (FIFO sequential paste), and 1-9 quick pick.
 * - Smart Paste Auto-Clean (Ctrl+Alt+V): Strips junk web styles/fonts/invisible chars, normalizes
 *   quotes/whitespace, and auto-formats pasted HTML/TSV tables into clean Markdown tables.
 * - Instant Format Converter: 1-click conversion between CSV, TSV, Markdown Table, JSON Array,
 *   and styled GlyphBook Excel Sheets.
 */
(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const STORAGE_KEY = 'glyph_clip_ring_v1';
  const MAX_ITEMS = 20;

  let items = [];
  let stackCursor = 0;

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadRing() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        const cleaned = arr
          .filter((x) => x && typeof x.text === 'string' && x.text.trim() && x.text.trim() !== '[object Object]')
          .slice(0, MAX_ITEMS);
        const hadCorrupt = cleaned.length !== arr.length;
        items = cleaned;
        if (hadCorrupt) saveRing();
      }
    } catch {}
  }

  function saveRing() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
      }
    } catch {}
  }

  loadRing();

  function record(rawText, { isSensitive = false, html = '' } = {}) {
    if (isSensitive) return false; // NEVER record snippets copied inside encrypted/locked tabs!
    let resolvedText = rawText;
    let resolvedHtml = html;
    if (resolvedText && typeof resolvedText === 'object') {
      if (!resolvedHtml && typeof resolvedText.html === 'string') resolvedHtml = resolvedText.html;
      resolvedText = typeof resolvedText.text === 'string' ? resolvedText.text : '';
    }
    if (typeof resolvedText !== 'string') return false;
    const text = resolvedText;
    if (!text.trim() || text.trim() === '[object Object]' || text.length > 60000) return false;
    const norm = text.replace(/\r\n/g, '\n');
    const existingIdx = items.findIndex((x) => x.text === norm);
    let wasPinned = false;
    if (existingIdx >= 0) {
      wasPinned = Boolean(items[existingIdx].pinned);
      items.splice(existingIdx, 1);
    }
    const entry = {
      id: 'clp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      text: norm,
      html: typeof resolvedHtml === 'string' && resolvedHtml.length <= 80000 ? resolvedHtml : '',
      pinned: wasPinned,
      ts: Date.now()
    };
    items.unshift(entry);
    // Keep pinned items safe when trimming overflow
    if (items.length > MAX_ITEMS) {
      for (let i = items.length - 1; i >= 0 && items.length > MAX_ITEMS; i--) {
        if (!items[i].pinned) items.splice(i, 1);
      }
      if (items.length > MAX_ITEMS) items.length = MAX_ITEMS;
    }
    stackCursor = 0;
    saveRing();
    return true;
  }

  function getItems() {
    return items.slice();
  }

  function togglePin(id) {
    const it = items.find((x) => x.id === id);
    if (!it) return;
    it.pinned = !it.pinned;
    items.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.ts || 0) - (a.ts || 0));
    saveRing();
  }

  function removeItem(id) {
    items = items.filter((x) => x.id !== id);
    saveRing();
  }

  function clearUnpinned() {
    items = items.filter((x) => x.pinned);
    stackCursor = 0;
    saveRing();
  }

  function popStackNext() {
    if (!items.length) return null;
    if (stackCursor >= items.length) stackCursor = 0;
    const picked = items[stackCursor];
    stackCursor = (stackCursor + 1) % items.length;
    return picked;
  }

  /* ---------- Smart Paste Auto-Clean ---------- */
  function cleanPlainText(raw) {
    return String(raw ?? '')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\u2013/g, '-')
      .replace(/\u2014/g, '--')
      .split('\n')
      .map((ln) => ln.replace(/[ \t]+$/g, ''))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function cleanRichHtml(rawHtml) {
    if (!rawHtml) return '';
    try {
      const doc = new DOMParser().parseFromString(String(rawHtml), 'text/html');
      doc.querySelectorAll('script, style, meta, link, iframe, object, embed, noscript').forEach((n) => n.remove());
      const ALLOWED = new Set([
        'P', 'BR', 'DIV', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'MARK',
        'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE',
        'A', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'HR'
      ]);
      const walk = (node) => {
        for (const child of [...node.childNodes]) {
          if (child.nodeType === 1) {
            walk(child);
            if (!ALLOWED.has(child.tagName)) {
              const frag = doc.createDocumentFragment();
              while (child.firstChild) frag.appendChild(child.firstChild);
              child.replaceWith(frag);
              continue;
            }
            const href = child.tagName === 'A' ? child.getAttribute('href') : null;
            for (const attr of [...child.attributes]) child.removeAttribute(attr.name);
            if (href && /^(https?:|mailto:|#)/i.test(href.trim())) {
              child.setAttribute('href', href.trim());
            }
          } else if (child.nodeType === 3) {
            child.nodeValue = child.nodeValue.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00A0/g, ' ');
          }
        }
      };
      walk(doc.body);
      return doc.body.innerHTML.trim();
    } catch {
      return '';
    }
  }

  /* ---------- Universal Tabular Parsers & Converters (HTML Table / CSV / TSV / Markdown / JSON / Excel) ---------- */
  function parseCsvLine(line, delim = ',') {
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === delim) { out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseHtmlTableGrid(rawHtml) {
    if (!rawHtml || !/<table[\s>]/i.test(rawHtml)) return null;
    try {
      const doc = new DOMParser().parseFromString(String(rawHtml), 'text/html');
      const table = doc.querySelector('table');
      if (!table) return null;
      const rows = [];
      table.querySelectorAll('tr').forEach((tr) => {
        const cells = [];
        tr.querySelectorAll('th, td').forEach((c) => {
          cells.push(cleanPlainText(c.textContent || '').replace(/\n+/g, ' '));
        });
        if (cells.some((x) => x !== '')) rows.push(cells);
      });
      return rows.length >= 1 ? normalizeGrid(rows) : null;
    } catch {
      return null;
    }
  }

  function parseMarkdownTableGrid(text) {
    const lines = String(text || '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const pipeLines = lines.filter((l) => l.includes('|'));
    if (pipeLines.length < 2) return null;
    const isSep = (l) => /^\|?[\s:|-]+\|?$/.test(l) && l.includes('-');
    if (!pipeLines.some(isSep)) return null;
    const rows = [];
    for (const l of pipeLines) {
      if (isSep(l)) continue;
      const trimmed = l.replace(/^\|/, '').replace(/\|$/, '');
      rows.push(trimmed.split('|').map((c) => c.trim()));
    }
    return rows.length >= 1 ? normalizeGrid(rows) : null;
  }

  function parseJsonArrayGrid(text) {
    try {
      const parsed = JSON.parse(String(text || '').trim());
      if (!Array.isArray(parsed) || !parsed.length) return null;
      if (typeof parsed[0] === 'object' && parsed[0] !== null && !Array.isArray(parsed[0])) {
        const keys = [];
        const keySet = new Set();
        for (const obj of parsed) {
          if (obj && typeof obj === 'object') {
            for (const k of Object.keys(obj)) {
              if (!keySet.has(k)) { keySet.add(k); keys.push(k); }
            }
          }
        }
        if (!keys.length) return null;
        const rows = [keys];
        for (const obj of parsed) {
          rows.push(keys.map((k) => {
            const v = obj && obj[k];
            if (v === null || v === undefined) return '';
            return typeof v === 'object' ? JSON.stringify(v) : String(v);
          }));
        }
        return normalizeGrid(rows);
      }
      if (Array.isArray(parsed[0])) {
        return normalizeGrid(parsed.map((r) => (Array.isArray(r) ? r.map((v) => String(v ?? '')) : [String(r ?? '')])));
      }
    } catch {}
    return null;
  }

  function parseDelimitedGrid(text) {
    const lines = String(text || '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .filter((l) => l.trim().length > 0);
    if (!lines.length) return null;
    const tabScore = lines.reduce((acc, l) => acc + (l.split('\t').length - 1), 0);
    const commaScore = lines.reduce((acc, l) => acc + (l.split(',').length - 1), 0);
    const semiScore = lines.reduce((acc, l) => acc + (l.split(';').length - 1), 0);
    let delim = '\t';
    if (tabScore >= Math.max(1, Math.floor(lines.length * 0.5))) delim = '\t';
    else if (commaScore >= Math.max(1, Math.floor(lines.length * 0.5))) delim = ',';
    else if (semiScore >= Math.max(1, Math.floor(lines.length * 0.5))) delim = ';';
    else return null;
    const rows = lines.map((l) => parseCsvLine(l, delim));
    const maxCols = Math.max(...rows.map((r) => r.length));
    if (maxCols < 2) return null;
    return normalizeGrid(rows);
  }

  function normalizeGrid(rows) {
    const maxCols = Math.max(1, ...rows.map((r) => r.length));
    return rows.map((r) => {
      const row = r.slice(0, maxCols).map((v) => String(v ?? ''));
      while (row.length < maxCols) row.push('');
      return row;
    });
  }

  function extractExcelGrid(excelJson) {
    try {
      const wb = typeof excelJson === 'string' ? JSON.parse(excelJson) : excelJson;
      const sh = wb && wb.sheets && (wb.sheets[wb.activeSheet || 0] || wb.sheets[0]);
      if (!sh || !Array.isArray(sh.rows)) return null;
      const raw = sh.rows
        .map((r) => (Array.isArray(r) ? r.map((c) => (c && typeof c === 'object' && 'v' in c ? String(c.v ?? '') : String(c ?? ''))) : []))
        .filter((r) => r.some((c) => c.trim() !== ''));
      if (!raw.length) return null;
      // Trim trailing empty columns
      let maxCol = 0;
      for (const r of raw) {
        for (let c = r.length - 1; c >= 0; c--) {
          if (r[c].trim() !== '') { maxCol = Math.max(maxCol, c + 1); break; }
        }
      }
      if (!maxCol) return null;
      return normalizeGrid(raw.map((r) => r.slice(0, maxCol)));
    } catch {
      return null;
    }
  }

  function detectAndParseGrid({ text = '', html = '', excelJson = null } = {}) {
    if (excelJson) {
      const eg = extractExcelGrid(excelJson);
      if (eg) return { format: 'Excel Sheet', grid: eg };
    }
    const hg = parseHtmlTableGrid(html);
    if (hg) return { format: 'HTML Table', grid: hg };
    const mg = parseMarkdownTableGrid(text);
    if (mg) return { format: 'Markdown Table', grid: mg };
    const jg = parseJsonArrayGrid(text);
    if (jg) return { format: 'JSON Array', grid: jg };
    const dg = parseDelimitedGrid(text);
    if (dg) return { format: text.includes('\t') ? 'TSV / Spreadsheet' : 'CSV', grid: dg };
    return null;
  }

  function gridToMarkdownTable(grid) {
    if (!grid || !grid.length) return '';
    const norm = normalizeGrid(grid);
    const escCell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ');
    const head = `| ${norm[0].map(escCell).join(' | ')} |`;
    const sep = `| ${norm[0].map(() => '---').join(' | ')} |`;
    const body = norm.slice(1).map((r) => `| ${r.map(escCell).join(' | ')} |`);
    return [head, sep, ...body].join('\n');
  }

  function gridToCsv(grid) {
    if (!grid || !grid.length) return '';
    const escCsv = (s) => {
      const str = String(s ?? '');
      return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    return normalizeGrid(grid).map((r) => r.map(escCsv).join(',')).join('\n');
  }

  function gridToJsonArray(grid) {
    if (!grid || grid.length < 2) return JSON.stringify(grid || [], null, 2);
    const norm = normalizeGrid(grid);
    const headers = norm[0].map((h, i) => (h.trim() || `col_${i + 1}`));
    const objs = norm.slice(1).map((r) => {
      const o = {};
      headers.forEach((h, i) => { o[h] = r[i] ?? ''; });
      return o;
    });
    return JSON.stringify(objs, null, 2);
  }

  function gridToExcelWorkbookJson(grid, sheetName = 'Converted') {
    const norm = normalizeGrid(grid);
    const colCount = Math.max(4, norm[0].length);
    const colWidths = Array.from({ length: colCount }, (_, c) => {
      const maxLen = Math.max(8, ...norm.slice(0, 60).map((r) => String(r[c] || '').length));
      return Math.min(320, Math.max(96, maxLen * 8 + 24));
    });
    const rows = norm.map((r, rIdx) => {
      const row = r.map((v) =>
        rIdx === 0
          ? { v, b: true, bg: '#1e293b', fg: '#ffffff' }
          : v
      );
      while (row.length < colCount) row.push(null);
      return row;
    });
    return JSON.stringify({
      v: 1,
      activeSheet: 0,
      sheets: [{
        name: String(sheetName || 'Converted').slice(0, 28),
        rows,
        colWidths,
        rowHeights: {},
        hiddenRows: [],
        hiddenCols: [],
        frozenRows: 1,
        frozenCols: 0
      }]
    });
  }

  /* ---------- Clipboard Ring / Paste Stack Modal ---------- */
  function openRingModal({ onPaste, onToast } = {}) {
    if (!Glyph.UI || typeof Glyph.UI.openModal !== 'function') return;
    let query = '';
    let selectedIdx = 0;

    const formatAge = (ts) => {
      const diff = Math.max(0, Date.now() - (Number(ts) || 0));
      if (diff < 60000) return 'just now';
      if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
      return `${Math.floor(diff / 3600000)}h ago`;
    };

    Glyph.UI.openModal({
      title: 'Clipboard Ring & Paste Stack',
      cardClass: 'clip-ring-modal',
      bodyHtml: `
        <div class="clip-ring-head">
          <input type="text" id="clip-ring-search" class="find-input" placeholder="Filter snippets… (Enter to paste, 1-9 quick pick)" autocomplete="off" style="flex:1;height:32px">
          <button type="button" class="btn-secondary" id="clip-ring-stack-btn" title="Paste next snippet in sequence">Pop Next</button>
          <button type="button" class="btn-secondary" id="clip-ring-clear" title="Clear all unpinned snippets">Clear</button>
        </div>
        <div class="clip-ring-note">Snippets copied inside password-protected / encrypted tabs are automatically excluded.</div>
        <div class="clip-ring-list" id="clip-ring-list"></div>
      `,
      footerHtml: `<span style="margin-right:auto;font-size:11.5px;color:var(--fg-muted)">Shortcut: Ctrl+Shift+V · Smart Paste: Ctrl+Alt+V</span><button type="button" class="btn-secondary" data-modal-done>Close</button>`,
      onBind(el, close) {
        const searchInp = el.querySelector('#clip-ring-search');
        const listEl = el.querySelector('#clip-ring-list');

        const filtered = () => {
          const q = query.trim().toLowerCase();
          return items.filter((x) => !q || x.text.toLowerCase().includes(q));
        };

        const pasteEntry = (entry, mode = 'plain') => {
          if (!entry) return;
          close();
          if (typeof onPaste === 'function') onPaste(entry, mode);
        };

        const paint = () => {
          const vis = filtered();
          if (selectedIdx >= vis.length) selectedIdx = Math.max(0, vis.length - 1);
          if (!vis.length) {
            listEl.innerHTML = `<div class="clip-ring-empty">${items.length ? 'No matching snippets.' : 'Clipboard Ring is empty — copy anything (Ctrl+C) in GlyphBook to build your paste stack.'}</div>`;
            return;
          }
          listEl.innerHTML = vis
            .map((it, idx) => {
              const preview = it.text.replace(/\s+/g, ' ').trim().slice(0, 140);
              const lines = it.text.split('\n').length;
              const isNextStack = !query.trim() && items[stackCursor] && items[stackCursor].id === it.id && items.length > 1;
              return `
                <div class="clip-ring-item${idx === selectedIdx ? ' active' : ''}${it.pinned ? ' pinned' : ''}" data-clip-id="${esc(it.id)}" data-clip-idx="${idx}">
                  <span class="clip-ring-num">${idx < 9 ? idx + 1 : '•'}</span>
                  <div class="clip-ring-body">
                    <div class="clip-ring-txt">${esc(preview)}</div>
                    <div class="clip-ring-meta">${lines} ln · ${it.text.length} ch · ${formatAge(it.ts)}${it.pinned ? ' · Pinned' : ''}${isNextStack ? ' · Next in Stack' : ''}</div>
                  </div>
                  <div class="clip-ring-acts">
                    <button type="button" class="clip-act-btn" data-clip-clean="${esc(it.id)}" title="Smart Paste (Clean Text)">Clean</button>
                    <button type="button" class="clip-act-btn${it.pinned ? ' on' : ''}" data-clip-pin="${esc(it.id)}" title="${it.pinned ? 'Unpin' : 'Pin snippet'}">★</button>
                    <button type="button" class="clip-act-btn del" data-clip-del="${esc(it.id)}" title="Remove">×</button>
                  </div>
                </div>`;
            })
            .join('');
          const activeRow = listEl.querySelector('.clip-ring-item.active');
          if (activeRow && activeRow.scrollIntoView) activeRow.scrollIntoView({ block: 'nearest' });
        };

        paint();
        setTimeout(() => searchInp && searchInp.focus(), 30);

        searchInp.addEventListener('input', () => {
          query = searchInp.value;
          selectedIdx = 0;
          paint();
        });

        searchInp.addEventListener('keydown', (e) => {
          const vis = filtered();
          if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v') {
            e.preventDefault();
            const next = popStackNext();
            if (next) pasteEntry(next, 'plain');
            return;
          }
          if (e.key === 'ArrowDown') { e.preventDefault(); if (vis.length) { selectedIdx = (selectedIdx + 1) % vis.length; paint(); } }
          else if (e.key === 'ArrowUp') { e.preventDefault(); if (vis.length) { selectedIdx = (selectedIdx - 1 + vis.length) % vis.length; paint(); } }
          else if (e.key === 'Enter') { e.preventDefault(); if (vis[selectedIdx]) pasteEntry(vis[selectedIdx], e.altKey ? 'clean' : 'plain'); }
          else if (!query && e.key >= '1' && e.key <= '9' && !e.ctrlKey && !e.metaKey) {
            const pick = vis[Number(e.key) - 1];
            if (pick) { e.preventDefault(); pasteEntry(pick, 'plain'); }
          }
        });

        listEl.addEventListener('click', (e) => {
          const pinBtn = e.target.closest('[data-clip-pin]');
          if (pinBtn) { e.stopPropagation(); togglePin(pinBtn.dataset.clipPin); paint(); return; }
          const delBtn = e.target.closest('[data-clip-del]');
          if (delBtn) { e.stopPropagation(); removeItem(delBtn.dataset.clipDel); paint(); return; }
          const cleanBtn = e.target.closest('[data-clip-clean]');
          if (cleanBtn) {
            e.stopPropagation();
            const it = items.find((x) => x.id === cleanBtn.dataset.clipClean);
            pasteEntry(it, 'clean');
            return;
          }
          const row = e.target.closest('.clip-ring-item');
          if (row) {
            const it = items.find((x) => x.id === row.dataset.clipId);
            pasteEntry(it, 'plain');
          }
        });

        el.querySelector('#clip-ring-stack-btn')?.addEventListener('click', () => {
          const next = popStackNext();
          if (!next) { if (onToast) onToast('Clipboard Ring is empty', 'info'); return; }
          pasteEntry(next, 'plain');
        });
        el.querySelector('#clip-ring-clear')?.addEventListener('click', () => {
          clearUnpinned();
          paint();
          if (onToast) onToast('Cleared unpinned clipboard snippets', 'info');
        });
        el.querySelector('[data-modal-done]')?.addEventListener('click', close);
      }
    });
  }

  /* ---------- Instant Format Converter Modal ---------- */
  function openConverterModal({ sourceText = '', sourceHtml = '', excelJson = null, tabName = 'Converted', onOpenTab, onReplace, onToast } = {}) {
    if (!Glyph.UI || typeof Glyph.UI.openModal !== 'function') return;
    const detected = detectAndParseGrid({ text: sourceText, html: sourceHtml, excelJson });
    const hasGrid = Boolean(detected && detected.grid && detected.grid.length);
    const rowCnt = hasGrid ? detected.grid.length : 0;
    const colCnt = hasGrid ? detected.grid[0].length : 0;

    Glyph.UI.openModal({
      title: 'Instant Format Converter & Auto-Clean',
      cardClass: 'clip-ring-modal',
      bodyHtml: `
        <div class="clip-conv-status">
          ${hasGrid
            ? `<strong>Detected: ${esc(detected.format)}</strong> <span>(${rowCnt} rows × ${colCnt} columns)</span>`
            : `<strong>Text Content Detected</strong> <span>(Paste or select a CSV, TSV, Markdown table, or JSON array to convert tables)</span>`}
        </div>
        <div class="clip-conv-grid">
          <button type="button" class="clip-conv-card" data-conv="toExcel" ${hasGrid ? '' : 'disabled'}>
            <div class="clip-conv-title">→ New Excel Sheet</div>
            <div class="clip-conv-sub">Open as styled spreadsheet with headers &amp; filters</div>
          </button>
          <button type="button" class="clip-conv-card" data-conv="toMdTab" ${hasGrid ? '' : 'disabled'}>
            <div class="clip-conv-title">→ Markdown Table (Tab)</div>
            <div class="clip-conv-sub">Clean GitHub-flavored pipe table in new tab</div>
          </button>
          <button type="button" class="clip-conv-card" data-conv="toMdCopy" ${hasGrid ? '' : 'disabled'}>
            <div class="clip-conv-title">→ Copy Markdown Table</div>
            <div class="clip-conv-sub">Copy formatted pipe table straight to clipboard</div>
          </button>
          <button type="button" class="clip-conv-card" data-conv="toCsvTab" ${hasGrid ? '' : 'disabled'}>
            <div class="clip-conv-title">→ Clean CSV (Tab)</div>
            <div class="clip-conv-sub">RFC-4180 escaped CSV ready for export</div>
          </button>
          <button type="button" class="clip-conv-card" data-conv="toJsonTab" ${hasGrid ? '' : 'disabled'}>
            <div class="clip-conv-title">→ Pretty JSON Array</div>
            <div class="clip-conv-sub">Convert header row + values into JSON objects</div>
          </button>
          <button type="button" class="clip-conv-card" data-conv="cleanText">
            <div class="clip-conv-title">✨ Auto-Clean Text</div>
            <div class="clip-conv-sub">Strip invisible chars, NBSP, curly quotes &amp; junk spacing</div>
          </button>
        </div>
      `,
      footerHtml: `<button type="button" class="btn-secondary" data-modal-done>Close</button>`,
      onBind(el, close) {
        el.querySelector('[data-modal-done]')?.addEventListener('click', close);
        const baseName = String(tabName || 'Converted').replace(/\.[^.]+$/, '');
        el.querySelectorAll('[data-conv]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const act = btn.dataset.conv;
            close();
            if (act === 'cleanText') {
              const cleaned = cleanPlainText(sourceText);
              if (typeof onReplace === 'function') onReplace(cleaned, 'Auto-cleaned text');
              return;
            }
            if (!hasGrid) return;
            if (act === 'toExcel') {
              const wbJson = gridToExcelWorkbookJson(detected.grid, baseName);
              if (typeof onOpenTab === 'function') onOpenTab({ name: `${baseName}.xlsx`, type: 'excel', content: wbJson });
              if (onToast) onToast(`Converted ${detected.format} → Excel Sheet`, 'success');
            } else if (act === 'toMdTab') {
              const md = gridToMarkdownTable(detected.grid);
              if (typeof onOpenTab === 'function') onOpenTab({ name: `${baseName}.md`, type: 'md', content: md });
              if (onToast) onToast(`Converted ${detected.format} → Markdown Table`, 'success');
            } else if (act === 'toMdCopy') {
              const md = gridToMarkdownTable(detected.grid);
              if (global.api && global.api.clipboardWrite) await global.api.clipboardWrite(md);
              else await navigator.clipboard?.writeText(md).catch(() => {});
              record(md);
              if (onToast) onToast('Markdown table copied to clipboard!', 'success');
            } else if (act === 'toCsvTab') {
              const csv = gridToCsv(detected.grid);
              if (typeof onOpenTab === 'function') onOpenTab({ name: `${baseName}.csv`, type: 'csv', content: csv });
              if (onToast) onToast(`Converted ${detected.format} → CSV`, 'success');
            } else if (act === 'toJsonTab') {
              const js = gridToJsonArray(detected.grid);
              if (typeof onOpenTab === 'function') onOpenTab({ name: `${baseName}.json`, type: 'json', content: js });
              if (onToast) onToast(`Converted ${detected.format} → JSON Array`, 'success');
            }
          });
        });
      }
    });
  }

  Glyph.ClipTools = {
    record,
    getItems,
    togglePin,
    removeItem,
    clearUnpinned,
    popStackNext,
    cleanPlainText,
    cleanRichHtml,
    detectAndParseGrid,
    gridToMarkdownTable,
    gridToCsv,
    gridToJsonArray,
    gridToExcelWorkbookJson,
    openRingModal,
    openConverterModal
  };
})(window);
