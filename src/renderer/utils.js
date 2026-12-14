'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});
  const esc = (s) => Glyph.Syntax.escHtml(s);

  /* ---------- 1. URL & HTML Entity Encode / Decode ---------- */
  function urlEncode(str) {
    return encodeURIComponent(String(str ?? ''));
  }

  function urlDecode(str) {
    return decodeURIComponent(String(str ?? '').replace(/\+/g, ' '));
  }

  function htmlEncode(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function htmlDecode(str) {
    const ta = document.createElement('textarea');
    ta.innerHTML = String(str ?? '');
    return ta.value;
  }

  /* ---------- 2. UUID v4 Generator ---------- */
  function generateUuidV4() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  /* ---------- 3. Unix Epoch Timestamp <-> Human Date ---------- */
  function convertEpochOrDate(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) {
      const now = Date.now();
      return {
        input: 'Now',
        seconds: Math.floor(now / 1000),
        millis: now,
        iso: new Date(now).toISOString(),
        local: new Date(now).toLocaleString()
      };
    }
    // Numeric Unix timestamp (10-digit seconds or 13-digit milliseconds)
    if (/^-?\d{9,16}$/.test(trimmed)) {
      const num = Number(trimmed);
      const isMs = Math.abs(num) >= 1e11;
      const ms = isMs ? num : num * 1000;
      const d = new Date(ms);
      if (Number.isNaN(d.getTime())) throw new Error('Invalid Unix timestamp');
      return {
        input: trimmed,
        direction: 'epoch-to-date',
        seconds: Math.floor(ms / 1000),
        millis: ms,
        iso: d.toISOString(),
        local: d.toLocaleString()
      };
    }
    // Human date string -> Unix timestamp
    const parsed = Date.parse(trimmed);
    if (Number.isNaN(parsed)) throw new Error('Could not parse date or Unix epoch');
    const d = new Date(parsed);
    return {
      input: trimmed,
      direction: 'date-to-epoch',
      seconds: Math.floor(parsed / 1000),
      millis: parsed,
      iso: d.toISOString(),
      local: d.toLocaleString()
    };
  }

  function openEpochModal(initialText, onInsert) {
    let info;
    try {
      info = convertEpochOrDate(initialText);
    } catch {
      info = convertEpochOrDate('');
    }
    Glyph.UI.openModal({
      title: 'Unix Epoch ↔ Human Date Converter',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;gap:8px;align-items:center">
            <input type="text" id="util-epoch-in" class="find-input" style="height:34px;flex:1" placeholder="Enter Unix seconds/ms or ISO date…" value="${esc(String(initialText || info.seconds))}">
            <button type="button" class="btn-secondary" id="util-epoch-now" style="height:34px">Now</button>
          </div>
          <div id="util-epoch-out" class="util-kv-box"></div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" data-act="close">Close</button>
      `,
      onBind(el, close) {
        const inp = el.querySelector('#util-epoch-in');
        const out = el.querySelector('#util-epoch-out');

        const render = () => {
          try {
            const res = convertEpochOrDate(inp.value);
            out.innerHTML = [
              ['ISO 8601 (UTC)', res.iso],
              ['Local Time', res.local],
              ['Unix Seconds', String(res.seconds)],
              ['Unix Millis', String(res.millis)]
            ]
              .map(
                ([k, v]) => `
                <div class="util-kv-row">
                  <span class="util-kv-k">${esc(k)}</span>
                  <code class="util-kv-v">${esc(v)}</code>
                  <button type="button" class="btn-secondary util-mini-btn" data-copy-v="${esc(v)}">Copy</button>
                  ${onInsert ? `<button type="button" class="btn-primary util-mini-btn" data-ins-v="${esc(v)}">Insert</button>` : ''}
                </div>`
              )
              .join('');
          } catch (err) {
            out.innerHTML = `<div class="sb-empty" style="padding:10px;color:var(--danger)">${esc(err.message)}</div>`;
          }
        };

        out.addEventListener('click', (e) => {
          const cp = e.target.closest('[data-copy-v]');
          if (cp) {
            navigator.clipboard?.writeText(cp.dataset.copyV);
            Glyph.UI.toast('Copied to clipboard', 'success');
            return;
          }
          const ins = e.target.closest('[data-ins-v]');
          if (ins && onInsert) {
            onInsert(ins.dataset.insV);
            close();
          }
        });
        el.querySelector('#util-epoch-now').addEventListener('click', () => {
          inp.value = String(Math.floor(Date.now() / 1000));
          render();
        });
        inp.addEventListener('input', render);
        el.querySelector('[data-act="close"]').addEventListener('click', close);
        render();
        inp.focus();
        inp.select();
      }
    });
  }

  /* ---------- 4. Local Offline JWT Payload Inspector ---------- */
  function base64UrlDecode(segment) {
    let b64 = String(segment || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function decodeJwt(token) {
    const clean = String(token || '').trim().replace(/^Bearer\s+/i, '');
    const parts = clean.split('.');
    if (parts.length < 2) throw new Error('Not a valid JWT (expected header.payload.signature)');
    const header = JSON.parse(base64UrlDecode(parts[0]));
    const payload = JSON.parse(base64UrlDecode(parts[1]));
    let expStatus = '';
    let isExpired = false;
    if (typeof payload.exp === 'number') {
      const expMs = payload.exp * 1000;
      isExpired = Date.now() > expMs;
      expStatus = `${isExpired ? 'Expired' : 'Valid until'} ${new Date(expMs).toLocaleString()}`;
    }
    return { ok: true, header, payload, signature: parts[2] || '', expStatus, isExpired };
  }

  function openJwtModal(initialToken) {
    Glyph.UI.openModal({
      title: 'JWT Inspector (100% Offline Local Decode)',
      cardClass: 'palette-card',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:10px">
          <textarea id="util-jwt-in" class="find-input" style="height:68px;padding:7px 9px;resize:vertical;font-family:var(--font-mono);font-size:12px" placeholder="Paste JWT token (eyJhbGciOi...)…">${esc(initialToken || '')}</textarea>
          <div id="util-jwt-status" style="font-size:12px;font-weight:600"></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div>
              <div class="setting-label" style="margin-bottom:4px">Header</div>
              <pre id="util-jwt-hdr" class="util-code-box"></pre>
            </div>
            <div>
              <div class="setting-label" style="margin-bottom:4px">Payload</div>
              <pre id="util-jwt-pay" class="util-code-box"></pre>
            </div>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" id="util-jwt-copy">Copy Payload JSON</button>
        <button type="button" class="btn-primary" data-act="close">Done</button>
      `,
      onBind(el, close) {
        const inp = el.querySelector('#util-jwt-in');
        const st = el.querySelector('#util-jwt-status');
        const hdr = el.querySelector('#util-jwt-hdr');
        const pay = el.querySelector('#util-jwt-pay');
        let lastPayloadStr = '';

        const render = () => {
          if (!inp.value.trim()) {
            st.textContent = '';
            hdr.textContent = '{}';
            pay.textContent = '{}';
            lastPayloadStr = '';
            return;
          }
          try {
            const dec = decodeJwt(inp.value);
            hdr.textContent = JSON.stringify(dec.header, null, 2);
            lastPayloadStr = JSON.stringify(dec.payload, null, 2);
            pay.textContent = lastPayloadStr;
            st.style.color = dec.expStatus.startsWith('Expired') ? 'var(--danger)' : 'var(--success)';
            st.textContent = dec.expStatus || 'Decoded cleanly (no exp claim)';
          } catch (err) {
            st.style.color = 'var(--danger)';
            st.textContent = err.message;
            hdr.textContent = '';
            pay.textContent = '';
            lastPayloadStr = '';
          }
        };

        el.querySelector('#util-jwt-copy').addEventListener('click', () => {
          if (!lastPayloadStr) return;
          navigator.clipboard?.writeText(lastPayloadStr);
          Glyph.UI.toast('JWT payload copied', 'success');
        });
        el.querySelector('[data-act="close"]').addEventListener('click', close);
        inp.addEventListener('input', render);
        render();
        inp.focus();
      }
    });
  }

  /* ---------- 5. Local SHA-256 Hash ---------- */
  async function sha256Hex(text) {
    const data = new TextEncoder().encode(String(text ?? ''));
    const digest = await global.crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  /* ---------- 6. Lightweight JSON <-> YAML Converter ---------- */
  function jsonToYaml(src) {
    const obj = typeof src === 'string' ? JSON.parse(src) : src;
    const formatScalar = (v) => {
      if (v === null) return 'null';
      if (typeof v === 'boolean' || typeof v === 'number') return String(v);
      const s = String(v);
      if (s === '') return '""';
      if (/[\n\r:#{}\[\],&*?|>!%@`"']|^\s|\s$|^(?:true|false|null|yes|no|on|off|\d+(?:\.\d+)?)$/i.test(s)) {
        return JSON.stringify(s);
      }
      return s;
    };
    const walk = (val, indent) => {
      const pad = '  '.repeat(indent);
      if (Array.isArray(val)) {
        if (!val.length) return '[]';
        return val
          .map((item) => {
            if (item && typeof item === 'object') {
              const nested = walk(item, indent + 1);
              return `${pad}-\n${nested}`;
            }
            return `${pad}- ${formatScalar(item)}`;
          })
          .join('\n');
      }
      if (val && typeof val === 'object') {
        const entries = Object.entries(val);
        if (!entries.length) return '{}';
        return entries
          .map(([k, v]) => {
            const safeKey = /[:\s#]/.test(k) ? JSON.stringify(k) : k;
            if (v && typeof v === 'object') {
              const empty = Array.isArray(v) ? !v.length : !Object.keys(v).length;
              if (empty) return `${pad}${safeKey}: ${Array.isArray(v) ? '[]' : '{}'}`;
              return `${pad}${safeKey}:\n${walk(v, indent + 1)}`;
            }
            return `${pad}${safeKey}: ${formatScalar(v)}`;
          })
          .join('\n');
      }
      return pad + formatScalar(val);
    };
    return walk(obj, 0);
  }

  function yamlToJson(src) {
    const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
    const parseScalar = (raw) => {
      const s = raw.trim();
      if (s === '' || s === 'null' || s === '~') return null;
      if (s === 'true') return true;
      if (s === 'false') return false;
      if (s === '[]') return [];
      if (s === '{}') return {};
      if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
      if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
        try { return s.startsWith('"') ? JSON.parse(s) : s.slice(1, -1).replace(/''/g, "'"); }
        catch { return s.slice(1, -1); }
      }
      return s;
    };

    const cleaned = [];
    for (const line of lines) {
      if (!line.trim() || /^\s*#/.test(line)) continue;
      const indent = line.match(/^(\s*)/)[1].length;
      cleaned.push({ indent, text: line.trim() });
    }
    if (!cleaned.length) return '{}';

    let idx = 0;
    const parseBlock = (minIndent) => {
      const isArr = cleaned[idx].text.startsWith('- ') || cleaned[idx].text === '-';
      if (isArr) {
        const arr = [];
        while (idx < cleaned.length && cleaned[idx].indent === minIndent && (cleaned[idx].text.startsWith('- ') || cleaned[idx].text === '-')) {
          const rest = cleaned[idx].text.slice(1).trim();
          idx++;
          if (!rest) {
            arr.push(idx < cleaned.length && cleaned[idx].indent > minIndent ? parseBlock(cleaned[idx].indent) : null);
          } else if (rest.includes(': ') || rest.endsWith(':')) {
            // Inline object start inside sequence item
            const subObj = {};
            const ci = rest.indexOf(':');
            const k = rest.slice(0, ci).trim().replace(/^["']|["']$/g, '');
            const v = rest.slice(ci + 1).trim();
            subObj[k] = v ? parseScalar(v) : (idx < cleaned.length && cleaned[idx].indent > minIndent ? parseBlock(cleaned[idx].indent) : null);
            while (idx < cleaned.length && cleaned[idx].indent > minIndent) {
              const curInd = cleaned[idx].indent;
              const t = cleaned[idx].text;
              const col = t.indexOf(':');
              if (col < 0) break;
              const sk = t.slice(0, col).trim().replace(/^["']|["']$/g, '');
              const sv = t.slice(col + 1).trim();
              idx++;
              subObj[sk] = sv ? parseScalar(sv) : (idx < cleaned.length && cleaned[idx].indent > curInd ? parseBlock(cleaned[idx].indent) : null);
            }
            arr.push(subObj);
          } else {
            arr.push(parseScalar(rest));
          }
        }
        return arr;
      }

      const obj = {};
      while (idx < cleaned.length && cleaned[idx].indent === minIndent) {
        const t = cleaned[idx].text;
        const col = t.indexOf(':');
        if (col < 0) { idx++; continue; }
        const k = t.slice(0, col).trim().replace(/^["']|["']$/g, '');
        const v = t.slice(col + 1).trim();
        idx++;
        if (v) {
          obj[k] = parseScalar(v);
        } else if (idx < cleaned.length && cleaned[idx].indent > minIndent) {
          obj[k] = parseBlock(cleaned[idx].indent);
        } else {
          obj[k] = null;
        }
      }
      return obj;
    };

    const result = parseBlock(cleaned[0].indent);
    return JSON.stringify(result, null, 2);
  }

  /* ---------- 7. CSV / TSV -> Markdown Table ---------- */
  function parseDelimitedRows(src, delim) {
    const d = delim || Glyph.Syntax.detectCsvDelimiter(src);
    const rows = [];
    let row = [];
    let cell = '';
    let inQuote = false;
    const text = String(src || '').replace(/\r\n?/g, '\n');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuote) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else inQuote = false;
        } else {
          cell += ch;
        }
      } else if (ch === '"' && !cell.length) {
        inQuote = true;
      } else if (ch === d) {
        row.push(cell);
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
    if (cell.length || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows.filter((r) => r.some((c) => c.trim().length > 0));
  }

  function csvToMarkdownTable(src) {
    const rows = parseDelimitedRows(src);
    if (!rows.length) throw new Error('No CSV / TSV rows found');
    const colCount = Math.max(...rows.map((r) => r.length));
    const escCell = (c) => String(c || '').trim().replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const padRow = (r) => {
      const cells = [];
      for (let c = 0; c < colCount; c++) cells.push(escCell(r[c] || ''));
      return `| ${cells.join(' | ')} |`;
    };
    const header = padRow(rows[0]);
    const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
    const body = rows.slice(1).map(padRow);
    return [header, sep, ...body].join('\n');
  }

  /* ---------- 8. Tier 1 Bulk Line Helpers (Prefix/Suffix, Join, SQL IN List) ---------- */
  function formatLinesAsSqlIn(src, quoteMode = 'auto') {
    const items = String(src || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!items.length) throw new Error('No lines to format');
    const allNumeric = quoteMode === 'numeric' || (quoteMode === 'auto' && items.every((v) => /^-?\d+(?:\.\d+)?$/.test(v)));
    const formatted = items.map((v) => (allNumeric ? v : `'${v.replace(/'/g, "''")}'`));
    return `(${formatted.join(', ')})`;
  }

  function joinLines(src, separator = ', ') {
    return String(src || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .join(separator);
  }

  function openPrefixSuffixModal(sampleText, onApply) {
    const sampleLines = String(sampleText || '').split('\n').slice(0, 3);
    Glyph.UI.openModal({
      title: 'Add Prefix / Suffix to Lines',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:10px">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div>
              <label class="setting-label" style="display:block;margin-bottom:4px">Prefix (before each line)</label>
              <input type="text" id="ps-prefix" class="find-input" style="height:32px" placeholder="e.g. ' or - ">
            </div>
            <div>
              <label class="setting-label" style="display:block;margin-bottom:4px">Suffix (after each line)</label>
              <input type="text" id="ps-suffix" class="find-input" style="height:32px" placeholder="e.g. ', or ;">
            </div>
          </div>
          <label class="setting-row" style="cursor:pointer">
            <span style="font-size:12px;color:var(--fg-secondary)">Skip empty lines</span>
            <span class="toggle-switch"><input type="checkbox" id="ps-skip-empty" checked><span class="toggle-slider"></span></span>
          </label>
          <div>
            <div class="setting-label" style="margin-bottom:4px">Live Preview</div>
            <pre id="ps-preview" class="util-code-box"></pre>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" data-act="cancel">Cancel</button>
        <button type="button" class="btn-primary" data-act="apply">Apply to Lines</button>
      `,
      onBind(el, close) {
        const inpPre = el.querySelector('#ps-prefix');
        const inpSuf = el.querySelector('#ps-suffix');
        const skipCb = el.querySelector('#ps-skip-empty');
        const prev = el.querySelector('#ps-preview');

        const transform = (text) => {
          const pre = inpPre.value;
          const suf = inpSuf.value;
          const skip = skipCb.checked;
          return String(text || '')
            .split('\n')
            .map((l) => (skip && !l.trim() ? l : pre + l + suf))
            .join('\n');
        };
        const updatePrev = () => {
          prev.textContent = transform(sampleLines.join('\n') || 'item_1\nitem_2');
        };
        const commit = () => {
          const pre = inpPre.value;
          const suf = inpSuf.value;
          const skip = skipCb.checked;
          close();
          if (onApply) onApply((txt) => String(txt || '').split('\n').map((l) => (skip && !l.trim() ? l : pre + l + suf)).join('\n'));
        };

        inpPre.addEventListener('input', updatePrev);
        inpSuf.addEventListener('input', updatePrev);
        skipCb.addEventListener('change', updatePrev);
        [inpPre, inpSuf].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }));
        el.querySelector('[data-act="cancel"]').addEventListener('click', close);
        el.querySelector('[data-act="apply"]').addEventListener('click', commit);
        updatePrev();
        inpPre.focus();
      }
    });
  }

  function openFilterLinesModal(onExtract) {
    Glyph.UI.openModal({
      title: 'Filter / Extract Matching Lines to New Tab',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:10px">
          <div>
            <label class="setting-label" style="display:block;margin-bottom:4px">Match text or pattern</label>
            <input type="text" id="flt-query" class="find-input" style="height:34px" placeholder="e.g. ERROR, WARN, timeout, ^SELECT …">
          </div>
          <div style="display:flex;gap:14px;flex-wrap:wrap">
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="flt-case"> Match Case</label>
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="flt-regex"> Regular Expression</label>
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="flt-invert"> Invert (Exclude matching lines)</label>
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="flt-linenum"> Include line numbers</label>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" data-act="cancel">Cancel</button>
        <button type="button" class="btn-primary" data-act="extract">Extract to New Tab</button>
      `,
      onBind(el, close) {
        const q = el.querySelector('#flt-query');
        const go = () => {
          const query = q.value;
          if (!query) return;
          const opts = {
            query,
            matchCase: el.querySelector('#flt-case').checked,
            regex: el.querySelector('#flt-regex').checked,
            invert: el.querySelector('#flt-invert').checked,
            includeLineNumbers: el.querySelector('#flt-linenum').checked
          };
          close();
          if (onExtract) onExtract(opts);
        };
        q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
        el.querySelector('[data-act="cancel"]').addEventListener('click', close);
        el.querySelector('[data-act="extract"]').addEventListener('click', go);
        q.focus();
      }
    });
  }

  function addPrefixSuffix(text, prefix = '', suffix = '', skipEmpty = true) {
    return String(text || '')
      .split('\n')
      .map((l) => (skipEmpty && !l.trim() ? l : prefix + l + suffix))
      .join('\n');
  }

  function filterLines(src, query, opts = {}) {
    const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
    const q = String(query || '');
    if (!q) return { text: '', count: 0 };
    let matcher;
    if (opts.regex) {
      const re = new RegExp(q, opts.matchCase ? '' : 'i');
      matcher = (line) => re.test(line);
    } else if (opts.matchCase) {
      matcher = (line) => line.includes(q);
    } else {
      const low = q.toLowerCase();
      matcher = (line) => line.toLowerCase().includes(low);
    }
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const hit = matcher(lines[i]);
      if (opts.invert ? !hit : hit) {
        out.push(opts.includeLineNumbers ? `${i + 1}: ${lines[i]}` : lines[i]);
      }
    }
    return { text: out.join('\n'), count: out.length };
  }

  Glyph.Utils = {
    urlEncode,
    urlDecode,
    htmlEncode,
    htmlDecode,
    generateUuidV4,
    convertEpochOrDate,
    epochToDetails: convertEpochOrDate,
    openEpochModal,
    decodeJwt,
    openJwtModal,
    sha256Hex,
    jsonToYaml,
    yamlToJson,
    parseDelimitedRows,
    csvToMarkdownTable,
    formatLinesAsSqlIn,
    toSqlInClause: (src, quoted = true) => formatLinesAsSqlIn(src, quoted ? 'quoted' : 'auto'),
    addPrefixSuffix,
    filterLines,
    joinLines,
    openPrefixSuffixModal,
    openFilterLinesModal
  };
})(window);
