'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const DEFAULT_CONFIG = Object.freeze({
    repoColor: '',
    repoBold: true,
    repoItalic: true,
    repoUnderline: true,
    repoColon: true,
    authorColor: '#a855f7',
    authorBold: true,
    authorItalic: false,
    authorUnderline: false,
    authorColon: true,
    itemColor: '',
    includeGreeting: true,
    syncToExcel: true,
    excelPath: '',
    stripLlc: true,
    dedupeMerges: true,
    nameMap: []
  });

  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  function formatGreetingDate(d = new Date()) {
    const dt = d instanceof Date && !isNaN(d.getTime()) ? d : new Date();
    return `${MONTH_NAMES[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
  }

  function formatSheetDate(d = new Date()) {
    const dt = d instanceof Date && !isNaN(d.getTime()) ? d : new Date();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${mm}/${dd}/${dt.getFullYear()}`;
  }

  function buildGreetingHtml(dateObj = new Date()) {
    const dateLabel = escHtml(formatGreetingDate(dateObj));
    return (
      '<div>Hi Team,</div>' +
      '<div><br></div>' +
      `<div>&nbsp;&nbsp;&nbsp;&nbsp;I have verified the <u><b>Beta Update for ${dateLabel}</b></u>, and listed the verification status below. We have also included the list of <b>Cloud US1/US2 Beta accounts</b> and <b>temporarily pointed Cloud US1/US2 Beta accounts</b>, along with the <b>reason for pointing and the reverted date</b>.</div>` +
      '<div><br></div>'
    );
  }

  function shortRepoLabel(rawRepo) {
    const s = String(rawRepo || '').trim();
    if (!s) return 'General';
    if (/legacy/i.test(s)) return 'Legacy';
    if (/(?:^|_)ui(?:_|$)/i.test(s)) return 'UI';
    if (/master|spring/i.test(s)) return 'Spring';
    return s;
  }

  const BETA_SHEET_HEADERS = [
    'Date', 'Repository', 'Developer', 'Change / Description',
    'Accounts Tested', 'Status', 'Verified By', 'Notes / Remarks'
  ];
  const BETA_SHEET_WIDTHS = [112, 112, 138, 390, 195, 138, 128, 225];

  function createFreshBetaSheet() {
    return {
      name: 'Beta Updates',
      colWidths: BETA_SHEET_WIDTHS.slice(),
      frozenRows: 1,
      frozenCols: 0,
      hiddenRows: [],
      hiddenCols: [],
      tableTheme: 'default',
      rows: [
        BETA_SHEET_HEADERS.map((h) => ({ v: h, bg: '#1e293b', fg: '#ffffff', b: true }))
      ]
    };
  }

  /**
   * Detect all chronological date sections inside a BETA sheet (works for both refined
   * `Beta Updates` sheets with `BETA UPDATE` banner rows and legacy `Beta Update.xlsx` sheets
   * with standalone `MM/DD/YYYY` date banner rows).
   * Returns `{ sections: [{ label, startRow, endRow }], hasHeaderRow0 }`.
   */
  function findBetaDateSections(sheet) {
    const rows = sheet && Array.isArray(sheet.rows) ? sheet.rows : [];
    if (rows.length <= 1) return { sections: [], hasHeaderRow0: false };

    const cellText = (r, c) => {
      const raw = rows[r] && rows[r][c];
      return String(typeof raw === 'object' && raw ? (raw.v ?? '') : (raw ?? '')).trim();
    };

    const mergeSameDate = (rawList) => {
      const merged = [];
      for (const item of rawList) {
        const prev = merged[merged.length - 1];
        if (prev && prev.label.toLowerCase() === item.label.toLowerCase()) continue;
        merged.push(item);
      }
      return merged.map((item, idx) => ({
        label: item.label,
        startRow: item.startRow,
        endRow: idx + 1 < merged.length ? merged[idx + 1].startRow - 1 : rows.length - 1
      }));
    };

    // 1. Check refined `BETA UPDATE` banner rows first
    const refinedStarts = [];
    for (let r = 1; r < rows.length; r++) {
      if (cellText(r, 1).toUpperCase() === 'BETA UPDATE') {
        refinedStarts.push({ label: cellText(r, 0) || `Row ${r + 1}`, startRow: r });
      }
    }
    if (refinedStarts.length) {
      return { sections: mergeSameDate(refinedStarts), hasHeaderRow0: true };
    }

    // 2. Fallback for legacy `Beta Update.xlsx` sheets: standalone MM/DD/YYYY or YYYY-MM-DD banner rows
    const dateRe = /^(?:\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})(?:\s*[-—].*)?$/;
    const legacyStarts = [];
    for (let r = 0; r < rows.length; r++) {
      const c0 = cellText(r, 0);
      const c1 = cellText(r, 1);
      const c2 = cellText(r, 2);
      if (dateRe.test(c0) && !c1 && !c2) {
        legacyStarts.push({ label: c0, startRow: r });
      } else if (dateRe.test(c1) && !c0 && !c2) {
        legacyStarts.push({ label: c1, startRow: r });
      }
    }
    if (legacyStarts.length) {
      return { sections: mergeSameDate(legacyStarts), hasHeaderRow0: false };
    }

    return { sections: [], hasHeaderRow0: false };
  }

  /**
   * Locate the latest date section row in a BETA sheet and hide all earlier rows by default
   * (keeping Row 0 header visible when present). Users can unhide previous dates in 1 click!
   */
  function hideAllExceptLatestDate(wb, sheetIndex = 0) {
    if (!wb || !Array.isArray(wb.sheets) || !wb.sheets[sheetIndex]) {
      return { latestStartRow: 0, hiddenCount: 0 };
    }
    const sheet = wb.sheets[sheetIndex];
    const { sections, hasHeaderRow0 } = findBetaDateSections(sheet);
    if (!sections.length) return { latestStartRow: 0, hiddenCount: 0 };

    const latestStartRow = sections[sections.length - 1].startRow;
    const startHide = hasHeaderRow0 ? 1 : 0;
    if (latestStartRow <= startHide) {
      return { latestStartRow: Math.max(0, latestStartRow), hiddenCount: 0 };
    }

    const hidden = [];
    for (let r = startHide; r < latestStartRow; r++) {
      hidden.push(r);
    }
    sheet.hiddenRows = hidden;
    if (hasHeaderRow0) {
      sheet.frozenRows = Math.max(1, Number(sheet.frozenRows) || 1);
    }
    return { latestStartRow, hiddenCount: hidden.length };
  }

  /**
   * Append today's parsed BETA Template items to the common persistent Excel workbook,
   * automatically hiding all previous dates' rows so ONLY Header + New BETA Template rows show by default!
   */
  function appendParsedToWorkbook(existingWb, parsed, dateObj = new Date()) {
    const wb =
      existingWb && typeof existingWb === 'object' && Array.isArray(existingWb.sheets) && existingWb.sheets.length
        ? JSON.parse(JSON.stringify(existingWb))
        : { v: 1, kind: 'glyph-workbook', activeSheet: 0, sheets: [createFreshBetaSheet()] };

    let sheetIndex = wb.sheets.findIndex((s) => /^beta updates?$/i.test(String(s.name || '').trim()));
    if (sheetIndex < 0) {
      wb.sheets.unshift(createFreshBetaSheet());
      sheetIndex = 0;
    }

    const sheet = wb.sheets[sheetIndex];
    if (!Array.isArray(sheet.rows) || !sheet.rows.length) {
      sheet.rows = [BETA_SHEET_HEADERS.map((h) => ({ v: h, bg: '#1e293b', fg: '#ffffff', b: true }))];
    }
    if (!Array.isArray(sheet.colWidths) || sheet.colWidths.length < BETA_SHEET_WIDTHS.length) {
      sheet.colWidths = BETA_SHEET_WIDTHS.slice();
    }
    sheet.frozenRows = Math.max(1, Number(sheet.frozenRows) || 1);
    if (!Array.isArray(sheet.hiddenCols)) sheet.hiddenCols = [];

    // Trim trailing completely empty rows before appending
    while (
      sheet.rows.length > 1 &&
      sheet.rows[sheet.rows.length - 1].every((c) => c === null || c === '' || (typeof c === 'object' && c && !c.v && !c.bg))
    ) {
      sheet.rows.pop();
    }

    // Add a clean blank spacer row if there are already previous entries
    if (sheet.rows.length > 1) {
      sheet.rows.push(Array.from({ length: BETA_SHEET_HEADERS.length }, () => null));
    }

    const dateStr = formatSheetDate(dateObj);
    const totalCommits = (parsed && parsed.stats && parsed.stats.commitCount) || 0;
    const insertedRowIndex = sheet.rows.length;

    // Styled Date Banner row for today's Beta Update batch
    const bannerStyle = { bg: '#e0e7ff', fg: '#312e81', b: true };
    sheet.rows.push([
      { v: dateStr, ...bannerStyle },
      { v: 'BETA UPDATE', ...bannerStyle },
      { v: `${totalCommits} item${totalCommits === 1 ? '' : 's'}`, ...bannerStyle },
      { v: `Beta Update — ${formatGreetingDate(dateObj)}`, ...bannerStyle },
      { v: '', ...bannerStyle },
      { v: '', ...bannerStyle },
      { v: '', ...bannerStyle },
      { v: '', ...bannerStyle }
    ]);

    let addedCount = 0;
    for (const sec of (parsed && parsed.sections) || []) {
      const repoShort = shortRepoLabel(sec.name);
      for (const author of sec.authors || []) {
        for (const msg of author.commits || []) {
          sheet.rows.push([
            dateStr,
            repoShort,
            author.name,
            msg,
            '',
            { v: 'Pending', bg: '#fff2cc', fg: '#78350f' },
            '',
            ''
          ]);
          addedCount++;
        }
      }
    }

    // Hide all previous rows (1 .. insertedRowIndex - 1) so ONLY Header Row + today's new entries show by default!
    const hiddenPrev = [];
    for (let r = 1; r < insertedRowIndex; r++) {
      hiddenPrev.push(r);
    }
    sheet.hiddenRows = hiddenPrev;

    wb.activeSheet = sheetIndex;
    return {
      workbook: wb,
      sheetIndex,
      insertedRowIndex,
      addedCount,
      hiddenCount: hiddenPrev.length
    };
  }

  const COLOR_PRESETS = [
    '#a855f7', '#8b5cf6', '#3b82f6', '#0ea5e9',
    '#14b8a6', '#22c55e', '#f59e0b', '#f97316',
    '#ef4444', '#ec4899'
  ];

  // Matches standard Gerrit/Git log lines like:
  // Tue Dec 15 11:27:20 2026 +0530 (78 minutes ago)  Tirupathi: Fax AI Insurnace handling
  // Also tolerates optional leading commit hash, ISO timestamps, or omitted relative time.
  const GIT_LOG_LINE_RE =
    /^(?:[0-9a-f]{6,40}\s+)?(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+[A-Za-z]{3}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\d{4}(?:\s+[+-]\d{4})?|\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\s*[+-]\d{4}|Z)?)\s*(?:\([^)]+\))?\s+([^:]+?):\s*(.+)$/;

  // Matches Gerrit merge commit subjects: Merge "Some commit message" (greedy so inner quotes are preserved)
  const MERGE_DOUBLE_RE = /^Merge\s+["\u201C](.+)["\u201D](?:\s+into\s+\S+)?$/i;
  const MERGE_SINGLE_RE = /^Merge\s+['\u2018](.+)['\u2019](?:\s+into\s+\S+)?$/i;

  function escHtml(str) {
    if (Glyph.Syntax && typeof Glyph.Syntax.escHtml === 'function') {
      return Glyph.Syntax.escHtml(str);
    }
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sanitizeHexOrColor(val) {
    const s = String(val || '').trim();
    if (!s) return '';
    if (/^#[0-9a-f]{3,8}$/i.test(s)) return s;
    if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(s)) return s;
    return '';
  }

  function normalizeConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawMap = Array.isArray(src.nameMap) ? src.nameMap : [];
    const nameMap = rawMap
      .filter((row) => row && typeof row === 'object')
      .map((row) => ({
        from: String(row.from || '').trim(),
        to: String(row.to || '').trim()
      }))
      .filter((row) => row.from && row.to);

    return {
      repoColor: sanitizeHexOrColor(src.repoColor),
      repoBold: src.repoBold !== undefined ? Boolean(src.repoBold) : DEFAULT_CONFIG.repoBold,
      repoItalic: src.repoItalic !== undefined ? Boolean(src.repoItalic) : DEFAULT_CONFIG.repoItalic,
      repoUnderline: src.repoUnderline !== undefined ? Boolean(src.repoUnderline) : DEFAULT_CONFIG.repoUnderline,
      repoColon: src.repoColon !== undefined ? Boolean(src.repoColon) : DEFAULT_CONFIG.repoColon,
      authorColor: src.authorColor !== undefined ? sanitizeHexOrColor(src.authorColor) : DEFAULT_CONFIG.authorColor,
      authorBold: src.authorBold !== undefined ? Boolean(src.authorBold) : DEFAULT_CONFIG.authorBold,
      authorItalic: src.authorItalic !== undefined ? Boolean(src.authorItalic) : DEFAULT_CONFIG.authorItalic,
      authorUnderline: src.authorUnderline !== undefined ? Boolean(src.authorUnderline) : DEFAULT_CONFIG.authorUnderline,
      authorColon: src.authorColon !== undefined ? Boolean(src.authorColon) : DEFAULT_CONFIG.authorColon,
      itemColor: sanitizeHexOrColor(src.itemColor),
      includeGreeting: src.includeGreeting !== undefined ? Boolean(src.includeGreeting) : DEFAULT_CONFIG.includeGreeting,
      syncToExcel: src.syncToExcel !== undefined ? Boolean(src.syncToExcel) : DEFAULT_CONFIG.syncToExcel,
      excelPath: typeof src.excelPath === 'string' ? src.excelPath.trim() : '',
      stripLlc: src.stripLlc !== undefined ? Boolean(src.stripLlc) : DEFAULT_CONFIG.stripLlc,
      dedupeMerges: src.dedupeMerges !== undefined ? Boolean(src.dedupeMerges) : DEFAULT_CONFIG.dedupeMerges,
      nameMap
    };
  }

  function buildNameLookup(nameMap) {
    const map = new Map();
    for (const row of nameMap || []) {
      const k = String(row.from || '').trim().replace(/\s+/g, ' ').toLowerCase();
      const v = String(row.to || '').trim();
      if (k && v) map.set(k, v);
    }
    return map;
  }

  function resolveAuthorName(rawAuthor, cfg, lookup) {
    const rawClean = String(rawAuthor || '').trim().replace(/\s+/g, ' ');
    if (!rawClean) return 'Unknown';

    // 1. Exact case-insensitive match against raw git username first
    if (lookup && lookup.has(rawClean.toLowerCase())) {
      return lookup.get(rawClean.toLowerCase());
    }

    // 2. Optional corporate suffix strip ("Tirupathi-LLC" -> "Tirupathi")
    let name = rawClean;
    if (cfg.stripLlc !== false) {
      name = name.replace(/[-_\s]+LLC$/i, '').trim() || rawClean;
    }

    // 3. Check lookup again after suffix strip
    if (lookup && lookup.has(name.toLowerCase())) {
      return lookup.get(name.toLowerCase());
    }

    return name;
  }

  function normalizeMsgKey(msg) {
    return String(msg || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  function parseMergeMessage(rawMessage) {
    const trimmed = String(rawMessage || '').trim();
    const m1 = trimmed.match(MERGE_DOUBLE_RE);
    if (m1) return { isMerge: true, subject: m1[1].trim() };
    const m2 = trimmed.match(MERGE_SINGLE_RE);
    if (m2) return { isMerge: true, subject: m2[1].trim() };
    return { isMerge: false, subject: trimmed };
  }

  function findMatchingNonMerge(mergeSubject, nonMergeEntries) {
    const key = normalizeMsgKey(mergeSubject);
    if (!key) return null;
    for (const entry of nonMergeEntries) {
      if (entry.key === key) return entry;
    }
    if (key.endsWith('...') && key.length >= 23) {
      const prefix = key.slice(0, -3).trim();
      if (prefix.length >= 20) {
        for (const entry of nonMergeEntries) {
          if (entry.key.startsWith(prefix)) return entry;
        }
      }
    }
    return null;
  }

  /**
   * Parse pasted git log input into structured repo sections grouped by author,
   * applying user-configured Name Mapper rules and optional merge deduplication.
   */
  function parseBetaInput(rawInput, rawConfig) {
    const cfg = normalizeConfig(rawConfig);
    const lookup = buildNameLookup(cfg.nameMap);
    const text = String(rawInput || '').replace(/\r\n?/g, '\n');
    const rawLines = text.split('\n');

    const rawSections = [];
    let currentSection = null;

    const ensureSection = (name) => {
      const cleanName = String(name || '').trim().replace(/:+$/, '').trim();
      const sec = { name: cleanName, entries: [] };
      rawSections.push(sec);
      currentSection = sec;
      return sec;
    };

    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (/^input\s*:$/i.test(trimmed) && rawSections.length === 0) continue;

      const gm = trimmed.match(GIT_LOG_LINE_RE);
      if (gm) {
        if (!currentSection) ensureSection('');
        const author = resolveAuthorName(gm[1], cfg, lookup);
        const parsedMsg = parseMergeMessage(gm[2]);
        currentSection.entries.push({
          author,
          authorKey: author.toLowerCase(),
          isMerge: parsedMsg.isMerge,
          message: parsedMsg.subject,
          key: normalizeMsgKey(parsedMsg.subject)
        });
        continue;
      }

      const colonIdx = trimmed.indexOf(':');
      if (colonIdx > 0 && colonIdx < trimmed.length - 1) {
        const left = trimmed.slice(0, colonIdx).trim();
        const right = trimmed.slice(colonIdx + 1).trim();
        if (left && right && !/^output$/i.test(left)) {
          if (!currentSection) ensureSection('');
          const author = resolveAuthorName(left, cfg, lookup);
          const parsedMsg = parseMergeMessage(right);
          currentSection.entries.push({
            author,
            authorKey: author.toLowerCase(),
            isMerge: parsedMsg.isMerge,
            message: parsedMsg.subject,
            key: normalizeMsgKey(parsedMsg.subject)
          });
          continue;
        }
      }

      ensureSection(trimmed);
    }

    let totalCommits = 0;
    let dedupedMerges = 0;
    const sections = [];

    for (const sec of rawSections) {
      if (!sec.entries.length && !sec.name) continue;
      if (!sec.entries.length) {
        sections.push({ name: sec.name, authors: [] });
        continue;
      }

      const nonMergeEntries = sec.entries.filter((e) => !e.isMerge);
      const authorOrder = [];
      const authorMap = new Map();

      const addCommit = (authorName, message) => {
        const cleanAuthor = authorName || 'Unknown';
        const aKey = cleanAuthor.toLowerCase();
        const mKey = normalizeMsgKey(message);
        if (!mKey) return;
        let bucket = authorMap.get(aKey);
        if (!bucket) {
          bucket = { name: cleanAuthor, commits: [], commitKeys: new Set() };
          authorMap.set(aKey, bucket);
          authorOrder.push(bucket);
        }
        if (!bucket.commitKeys.has(mKey)) {
          bucket.commitKeys.add(mKey);
          bucket.commits.push(message);
          totalCommits++;
        }
      };

      const consumedNonMerge = new Set();

      for (const entry of sec.entries) {
        if (entry.isMerge && cfg.dedupeMerges) {
          const match = findMatchingNonMerge(entry.message, nonMergeEntries);
          if (match) {
            dedupedMerges++;
            if (!consumedNonMerge.has(match)) {
              consumedNonMerge.add(match);
              addCommit(match.author, match.message);
            }
          } else {
            addCommit(entry.author, entry.message);
          }
        } else {
          if (consumedNonMerge.has(entry)) continue;
          consumedNonMerge.add(entry);
          addCommit(entry.author, entry.message);
        }
      }

      sections.push({
        name: sec.name,
        authors: authorOrder.map((b) => ({ name: b.name, commits: b.commits }))
      });
    }

    return {
      sections,
      stats: {
        repoCount: sections.filter((s) => s.name).length,
        commitCount: totalCommits,
        dedupedMerges
      }
    };
  }

  function buildStyledSpan(text, { color, bold, italic, underline }) {
    const styles = [];
    if (color) styles.push(`color: ${color}`);
    if (bold) styles.push('font-weight: bold');
    if (italic) styles.push('font-style: italic');
    if (underline) styles.push('text-decoration-line: underline');
    const inkAttr = color ? ' data-ink-color="custom"' : '';
    const styleAttr = styles.length ? ` style="${styles.join('; ')};"` : '';
    if (!inkAttr && !styleAttr) return escHtml(text);
    return `<span${inkAttr}${styleAttr}>${escHtml(text)}</span>`;
  }

  /**
   * Generate clean Glyph Rich Text HTML using the user's BETA Template customization config.
   */
  function generateRichHtml(rawInput, rawConfig, dateObj = new Date()) {
    const cfg = normalizeConfig(rawConfig);
    const parsed = parseBetaInput(rawInput, cfg);
    const parts = [];

    if (cfg.includeGreeting !== false && parsed.sections.length > 0) {
      parts.push(buildGreetingHtml(dateObj));
    }

    parsed.sections.forEach((sec, idx) => {
      if (idx > 0) {
        parts.push('<div><br></div>');
      }
      if (sec.name) {
        const label = cfg.repoColon ? `${sec.name}:` : sec.name;
        const repoSpan = buildStyledSpan(label, {
          color: cfg.repoColor,
          bold: cfg.repoBold,
          italic: cfg.repoItalic,
          underline: cfg.repoUnderline
        });
        parts.push(`<div>${repoSpan}</div>`);
      }
      for (const author of sec.authors) {
        const label = cfg.authorColon ? `${author.name}:` : author.name;
        const authorSpan = buildStyledSpan(label, {
          color: cfg.authorColor,
          bold: cfg.authorBold,
          italic: cfg.authorItalic,
          underline: cfg.authorUnderline
        });
        parts.push(`<div>${authorSpan}</div>`);
        const lis = author.commits
          .map((msg) => {
            if (cfg.itemColor) {
              return `<li data-ink-color="custom" style="color: ${cfg.itemColor};">${escHtml(msg)}</li>`;
            }
            return `<li>${escHtml(msg)}</li>`;
          })
          .join('');
        parts.push(`<ul>${lis}</ul>`);
      }
    });

    return {
      html: parts.join(''),
      parsed
    };
  }

  /**
   * Open the BETA Template input modal popup (clean textarea with NO placeholder text).
   */
  function openModal(onGenerate, options = {}) {
    const existing = document.getElementById('beta-tpl-backdrop');
    if (existing) existing.remove();

    const getConfig = typeof options.getConfig === 'function' ? options.getConfig : () => DEFAULT_CONFIG;
    const onOpenSettings = typeof options.onOpenSettings === 'function' ? options.onOpenSettings : null;

    const bd = document.createElement('div');
    bd.id = 'beta-tpl-backdrop';
    bd.className = 'modal-backdrop';
    bd.innerHTML = `
      <div class="modal-card beta-tpl-card" role="dialog" aria-modal="true" aria-label="BETA Template">
        <div class="modal-header">
          <div>
            <h3>BETA Template</h3>
            <p class="beta-tpl-sub">Paste git log input below to generate formatted Rich Text BETA notes.</p>
          </div>
          <div class="beta-tpl-hdr-actions">
            ${onOpenSettings ? `<button type="button" class="icon-btn" id="beta-tpl-open-settings" title="BETA Template Settings">${(Glyph.Icons && Glyph.Icons.settings) || '⚙'}</button>` : ''}
            <button type="button" class="icon-btn" id="beta-tpl-close" title="Close (Esc)">${(Glyph.Icons && Glyph.Icons.closeLg) || '✕'}</button>
          </div>
        </div>
        <div class="beta-tpl-body">
          <div class="beta-tpl-toolbar">
            <span class="beta-tpl-stat" id="beta-tpl-stat">Ready for input</span>
            <div class="beta-tpl-toolbar-btns">
              <button type="button" class="btn-secondary util-mini-btn" id="beta-tpl-paste" title="Paste from Clipboard">Paste</button>
              <button type="button" class="btn-secondary util-mini-btn" id="beta-tpl-clear" title="Clear Input">Clear</button>
            </div>
          </div>
          <textarea id="beta-tpl-input" class="beta-tpl-textarea" spellcheck="false"></textarea>
        </div>
        <div class="modal-footer beta-tpl-footer">
          <span class="beta-tpl-hint">Ctrl+Enter to generate</span>
          <div class="beta-tpl-footer-btns">
            <button type="button" class="btn-secondary" id="beta-tpl-cancel">Cancel</button>
            <button type="button" class="btn-primary" id="beta-tpl-generate" disabled>Generate Output</button>
          </div>
        </div>
      </div>
    `;

    const close = () => {
      document.removeEventListener('keydown', onKey);
      bd.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        // Ignore Escape if BETA Template Settings modal is currently open on top
        if (document.getElementById('beta-cfg-backdrop')) return;
        e.preventDefault();
        close();
      }
    };

    bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(bd);

    const ta = bd.querySelector('#beta-tpl-input');
    const statEl = bd.querySelector('#beta-tpl-stat');
    const genBtn = bd.querySelector('#beta-tpl-generate');

    const updateLiveStats = () => {
      const val = ta.value || '';
      if (!val.trim()) {
        statEl.textContent = 'Ready for input';
        genBtn.disabled = true;
        return;
      }
      const { stats, sections } = parseBetaInput(val, getConfig());
      const hasOutput = sections.length > 0 && (stats.commitCount > 0 || stats.repoCount > 0);
      genBtn.disabled = !hasOutput;
      const bits = [];
      if (stats.repoCount) bits.push(`${stats.repoCount} repo${stats.repoCount === 1 ? '' : 's'}`);
      bits.push(`${stats.commitCount} item${stats.commitCount === 1 ? '' : 's'}`);
      if (stats.dedupedMerges) {
        bits.push(`${stats.dedupedMerges} duplicate merge${stats.dedupedMerges === 1 ? '' : 's'} merged`);
      }
      statEl.textContent = bits.join(' · ');
    };

    const submit = () => {
      const raw = ta.value || '';
      if (!raw.trim()) return;
      const result = generateRichHtml(raw, getConfig());
      if (!result.html) {
        if (Glyph.UI && Glyph.UI.toast) Glyph.UI.toast('No valid BETA log entries found in input', 'warning');
        return;
      }
      close();
      if (typeof onGenerate === 'function') {
        onGenerate({ ...result, rawInput: raw });
      }
    };

    ta.addEventListener('input', updateLiveStats);
    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });

    bd.querySelector('#beta-tpl-open-settings')?.addEventListener('click', () => {
      if (onOpenSettings) {
        onOpenSettings(() => updateLiveStats());
      }
    });
    bd.querySelector('#beta-tpl-close').addEventListener('click', close);
    bd.querySelector('#beta-tpl-cancel').addEventListener('click', close);
    bd.querySelector('#beta-tpl-generate').addEventListener('click', submit);
    bd.querySelector('#beta-tpl-clear').addEventListener('click', () => {
      ta.value = '';
      updateLiveStats();
      ta.focus();
    });
    bd.querySelector('#beta-tpl-paste').addEventListener('click', async () => {
      try {
        let clip = '';
        if (global.api && typeof global.api.clipboardRead === 'function') {
          clip = global.api.clipboardRead() || '';
        } else if (navigator.clipboard && navigator.clipboard.readText) {
          clip = await navigator.clipboard.readText();
        }
        if (clip) {
          ta.value = clip;
          updateLiveStats();
          ta.focus();
        } else if (Glyph.UI && Glyph.UI.toast) {
          Glyph.UI.toast('Clipboard is empty', 'info');
        }
      } catch {
        if (Glyph.UI && Glyph.UI.toast) Glyph.UI.toast('Press Ctrl+V inside the box to paste', 'info');
        ta.focus();
      }
    });

    requestAnimationFrame(() => ta.focus());
  }

  /**
   * Open the BETA Template Settings modal: customize Repo/Author/Commit colors & formatting,
   * parsing options, and custom Author Name Mapper (empty by default).
   */
  function openSettingsModal(currentConfig, onSave) {
    const existing = document.getElementById('beta-cfg-backdrop');
    if (existing) existing.remove();

    let draft = normalizeConfig(currentConfig);
    // Keep working rows separately so empty rows can be edited cleanly before save
    let workingMap = draft.nameMap.map((r) => ({ from: r.from, to: r.to }));

    const bd = document.createElement('div');
    bd.id = 'beta-cfg-backdrop';
    bd.className = 'modal-backdrop beta-cfg-backdrop';

    const presetSwatches = (targetKey) =>
      COLOR_PRESETS.map(
        (hex) => `<button type="button" class="beta-cfg-swatch" data-swatch-for="${targetKey}" data-hex="${hex}" style="background:${hex}" title="${hex}"></button>`
      ).join('');

    bd.innerHTML = `
      <div class="modal-card beta-cfg-card" role="dialog" aria-modal="true" aria-label="BETA Template Settings">
        <div class="modal-header">
          <div>
            <h3>BETA Template Settings</h3>
            <p class="beta-tpl-sub">Customize colors, typography, parsing options, and username-to-name mappings.</p>
          </div>
          <button type="button" class="icon-btn" id="beta-cfg-close" title="Close (Esc)">${(Glyph.Icons && Glyph.Icons.closeLg) || '✕'}</button>
        </div>

        <div class="beta-cfg-body">
          <!-- Live Preview -->
          <div class="beta-cfg-section">
            <div class="beta-cfg-sec-title">Live Output Preview</div>
            <div class="beta-cfg-preview" id="beta-cfg-preview"></div>
          </div>

          <!-- Colors & Formatting -->
          <div class="beta-cfg-section">
            <div class="beta-cfg-sec-title">Colors &amp; Formatting</div>

            <div class="beta-cfg-style-row">
              <div class="beta-cfg-style-meta">
                <div class="setting-label">Repository Header</div>
                <div class="setting-desc">Heading style for each repository section</div>
              </div>
              <div class="beta-cfg-style-controls">
                <div class="beta-cfg-fmt-pills">
                  <button type="button" class="beta-cfg-pill" data-toggle="repoBold" title="Bold"><b>B</b></button>
                  <button type="button" class="beta-cfg-pill" data-toggle="repoItalic" title="Italic"><i>I</i></button>
                  <button type="button" class="beta-cfg-pill" data-toggle="repoUnderline" title="Underline"><u>U</u></button>
                  <button type="button" class="beta-cfg-pill" data-toggle="repoColon" title="Trailing Colon">:</button>
                </div>
                <div class="beta-cfg-color-box">
                  <input type="color" id="beta-cfg-repo-color" class="beta-cfg-color-input" title="Choose Repository Header Color">
                  <button type="button" class="btn-secondary util-mini-btn" id="beta-cfg-repo-auto" title="Use Theme Default Color">Auto</button>
                </div>
              </div>
            </div>

            <div class="beta-cfg-style-row">
              <div class="beta-cfg-style-meta">
                <div class="setting-label">Author Name</div>
                <div class="setting-desc">Color and formatting for author headings</div>
              </div>
              <div class="beta-cfg-style-controls">
                <div class="beta-cfg-fmt-pills">
                  <button type="button" class="beta-cfg-pill" data-toggle="authorBold" title="Bold"><b>B</b></button>
                  <button type="button" class="beta-cfg-pill" data-toggle="authorItalic" title="Italic"><i>I</i></button>
                  <button type="button" class="beta-cfg-pill" data-toggle="authorUnderline" title="Underline"><u>U</u></button>
                  <button type="button" class="beta-cfg-pill" data-toggle="authorColon" title="Trailing Colon">:</button>
                </div>
                <div class="beta-cfg-color-box">
                  <input type="color" id="beta-cfg-author-color" class="beta-cfg-color-input" title="Choose Author Name Color">
                  <button type="button" class="btn-secondary util-mini-btn" id="beta-cfg-author-auto" title="Use Theme Default Color">Auto</button>
                </div>
              </div>
            </div>
            <div class="beta-cfg-swatches-row">
              <span class="beta-cfg-swatches-lbl">Quick author colors:</span>
              <div class="beta-cfg-swatches">${presetSwatches('authorColor')}</div>
            </div>

            <div class="beta-cfg-style-row">
              <div class="beta-cfg-style-meta">
                <div class="setting-label">Commit Bullet Text</div>
                <div class="setting-desc">Color for bulleted commit items (Auto adapts to Light &amp; Dark themes)</div>
              </div>
              <div class="beta-cfg-style-controls">
                <div class="beta-cfg-color-box">
                  <input type="color" id="beta-cfg-item-color" class="beta-cfg-color-input" title="Choose Commit Bullet Color">
                  <button type="button" class="btn-secondary util-mini-btn" id="beta-cfg-item-auto" title="Use Theme Default Color">Auto</button>
                </div>
              </div>
            </div>
          </div>

          <!-- Greeting & Persistent Excel Sync -->
          <div class="beta-cfg-section">
            <div class="beta-cfg-sec-title">Greeting Header &amp; Common Excel Sheet</div>
            <label class="setting-row" style="cursor:pointer">
              <div>
                <div class="setting-label">Include Top Greeting Lines</div>
                <div class="setting-desc">Automatically prepend the formatted <code>Hi Team, … Beta Update for &lt;Date&gt;</code> intro lines</div>
              </div>
              <span class="toggle-switch">
                <input type="checkbox" id="beta-cfg-greeting">
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div>
                <div class="setting-label">Store in Common BETA Excel Workbook</div>
                <div class="setting-desc">Append each BETA template's items with Date to one persistent <code>.xlsx</code> sheet and auto-scroll to today's section</div>
              </div>
              <span class="toggle-switch">
                <input type="checkbox" id="beta-cfg-sync-excel">
                <span class="toggle-slider"></span>
              </span>
            </label>
            <div class="setting-row" style="gap:8px;align-items:center">
              <div style="flex:1;min-width:0">
                <div class="setting-label">Common Excel File Path</div>
                <input type="text" id="beta-cfg-excel-path" class="beta-cfg-map-input" style="width:100%;margin-top:4px" placeholder="Default: Documents/Beta Update.xlsx">
              </div>
              <button type="button" class="btn-secondary util-mini-btn" id="beta-cfg-pick-excel" style="margin-top:18px">Browse…</button>
            </div>
          </div>

          <!-- Parsing Options -->
          <div class="beta-cfg-section">
            <div class="beta-cfg-sec-title">Parsing Rules</div>
            <label class="setting-row" style="cursor:pointer">
              <div>
                <div class="setting-label">Deduplicate Merge Commits</div>
                <div class="setting-desc">Merge <code>Merge &quot;...&quot;</code> entries with matching real commits and unwrap orphan merges</div>
              </div>
              <span class="toggle-switch">
                <input type="checkbox" id="beta-cfg-dedupe">
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div>
                <div class="setting-label">Strip Trailing <code>-LLC</code> Suffix</div>
                <div class="setting-desc">Automatically normalize usernames ending with <code>-LLC</code> before grouping</div>
              </div>
              <span class="toggle-switch">
                <input type="checkbox" id="beta-cfg-strip-llc">
                <span class="toggle-slider"></span>
              </span>
            </label>
          </div>

          <!-- Author Name Mapper -->
          <div class="beta-cfg-section">
            <div class="beta-cfg-sec-head">
              <div>
                <div class="beta-cfg-sec-title" style="margin-bottom:2px">Author Name Mapper</div>
                <div class="setting-desc">Map raw git usernames to preferred display names (case-insensitive, empty by default)</div>
              </div>
              <button type="button" class="btn-secondary util-mini-btn" id="beta-cfg-add-map">+ Add Mapping</button>
            </div>
            <div class="beta-cfg-map-list" id="beta-cfg-map-list"></div>
          </div>
        </div>

        <div class="modal-footer beta-tpl-footer">
          <button type="button" class="btn-secondary" id="beta-cfg-reset">Reset Defaults</button>
          <div class="beta-tpl-footer-btns">
            <button type="button" class="btn-secondary" id="beta-cfg-cancel">Cancel</button>
            <button type="button" class="btn-primary" id="beta-cfg-save">Save Settings</button>
          </div>
        </div>
      </div>
    `;

    const close = () => {
      document.removeEventListener('keydown', onKey);
      bd.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };

    bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(bd);

    const previewEl = bd.querySelector('#beta-cfg-preview');
    const repoColorInput = bd.querySelector('#beta-cfg-repo-color');
    const repoAutoBtn = bd.querySelector('#beta-cfg-repo-auto');
    const authorColorInput = bd.querySelector('#beta-cfg-author-color');
    const authorAutoBtn = bd.querySelector('#beta-cfg-author-auto');
    const itemColorInput = bd.querySelector('#beta-cfg-item-color');
    const itemAutoBtn = bd.querySelector('#beta-cfg-item-auto');
    const dedupeChk = bd.querySelector('#beta-cfg-dedupe');
    const stripLlcChk = bd.querySelector('#beta-cfg-strip-llc');
    const greetingChk = bd.querySelector('#beta-cfg-greeting');
    const syncExcelChk = bd.querySelector('#beta-cfg-sync-excel');
    const excelPathInp = bd.querySelector('#beta-cfg-excel-path');
    const mapListEl = bd.querySelector('#beta-cfg-map-list');

    const renderPreview = () => {
      const sampleAuthor =
        workingMap.find((r) => r.from.trim() && r.to.trim())?.to.trim() || 'Author Name';
      const repoLabel = draft.repoColon ? 'Repo_beta:' : 'Repo_beta';
      const authorLabel = draft.authorColon ? `${sampleAuthor}:` : sampleAuthor;
      const repoHtml = buildStyledSpan(repoLabel, {
        color: draft.repoColor,
        bold: draft.repoBold,
        italic: draft.repoItalic,
        underline: draft.repoUnderline
      });
      const authorHtml = buildStyledSpan(authorLabel, {
        color: draft.authorColor,
        bold: draft.authorBold,
        italic: draft.authorItalic,
        underline: draft.authorUnderline
      });
      const liStyle = draft.itemColor ? ` style="color:${draft.itemColor}"` : '';
      previewEl.innerHTML = `
        <div>${repoHtml}</div>
        <div>${authorHtml}</div>
        <ul><li${liStyle}>Example commit description</li></ul>
      `;
    };

    const syncControlsFromDraft = () => {
      bd.querySelectorAll('.beta-cfg-pill[data-toggle]').forEach((btn) => {
        btn.classList.toggle('active', Boolean(draft[btn.dataset.toggle]));
      });
      repoColorInput.value = draft.repoColor || '#e6eaf4';
      repoAutoBtn.classList.toggle('active', !draft.repoColor);
      authorColorInput.value = draft.authorColor || '#a855f7';
      authorAutoBtn.classList.toggle('active', !draft.authorColor);
      itemColorInput.value = draft.itemColor || '#e6eaf4';
      itemAutoBtn.classList.toggle('active', !draft.itemColor);
      dedupeChk.checked = Boolean(draft.dedupeMerges);
      stripLlcChk.checked = Boolean(draft.stripLlc);
      if (greetingChk) greetingChk.checked = draft.includeGreeting !== false;
      if (syncExcelChk) syncExcelChk.checked = draft.syncToExcel !== false;
      if (excelPathInp) excelPathInp.value = draft.excelPath || '';
      bd.querySelectorAll('.beta-cfg-swatch').forEach((sw) => {
        const key = sw.dataset.swatchFor;
        sw.classList.toggle('active', String(draft[key] || '').toLowerCase() === String(sw.dataset.hex || '').toLowerCase());
      });
      renderPreview();
    };

    const renderNameMapRows = (focusLastIdx = -1) => {
      if (!workingMap.length) {
        mapListEl.innerHTML = '<div class="beta-cfg-map-empty">No custom name mappings yet. Click <strong>+ Add Mapping</strong> to map a username to a display name.</div>';
        return;
      }
      mapListEl.innerHTML = workingMap
        .map(
          (row, idx) => `
            <div class="beta-cfg-map-row" data-map-idx="${idx}">
              <input type="text" class="beta-cfg-map-input" data-field="from" value="${escHtml(row.from)}" placeholder="Git username">
              <span class="beta-cfg-map-arrow" aria-hidden="true">→</span>
              <input type="text" class="beta-cfg-map-input" data-field="to" value="${escHtml(row.to)}" placeholder="Display name">
              <button type="button" class="icon-btn beta-cfg-map-del" data-del-idx="${idx}" title="Remove mapping">${(Glyph.Icons && Glyph.Icons.close) || '✕'}</button>
            </div>
          `
        )
        .join('');

      if (focusLastIdx >= 0) {
        const target = mapListEl.querySelector(`.beta-cfg-map-row[data-map-idx="${focusLastIdx}"] input[data-field="from"]`);
        if (target) target.focus();
      }
    };

    bd.querySelectorAll('.beta-cfg-pill[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.toggle;
        draft[k] = !draft[k];
        syncControlsFromDraft();
      });
    });

    repoColorInput.addEventListener('input', (e) => {
      draft.repoColor = e.target.value;
      syncControlsFromDraft();
    });
    repoAutoBtn.addEventListener('click', () => {
      draft.repoColor = '';
      syncControlsFromDraft();
    });
    authorColorInput.addEventListener('input', (e) => {
      draft.authorColor = e.target.value;
      syncControlsFromDraft();
    });
    authorAutoBtn.addEventListener('click', () => {
      draft.authorColor = '';
      syncControlsFromDraft();
    });
    itemColorInput.addEventListener('input', (e) => {
      draft.itemColor = e.target.value;
      syncControlsFromDraft();
    });
    itemAutoBtn.addEventListener('click', () => {
      draft.itemColor = '';
      syncControlsFromDraft();
    });
    bd.querySelectorAll('.beta-cfg-swatch').forEach((sw) => {
      sw.addEventListener('click', () => {
        draft[sw.dataset.swatchFor] = sw.dataset.hex;
        syncControlsFromDraft();
      });
    });
    dedupeChk.addEventListener('change', (e) => { draft.dedupeMerges = e.target.checked; });
    stripLlcChk.addEventListener('change', (e) => { draft.stripLlc = e.target.checked; });
    greetingChk?.addEventListener('change', (e) => { draft.includeGreeting = e.target.checked; });
    syncExcelChk?.addEventListener('change', (e) => { draft.syncToExcel = e.target.checked; });
    excelPathInp?.addEventListener('input', (e) => { draft.excelPath = e.target.value.trim(); });
    bd.querySelector('#beta-cfg-pick-excel')?.addEventListener('click', async () => {
      if (global.api && global.api.excel && global.api.excel.pickBetaPath) {
        const res = await global.api.excel.pickBetaPath(draft.excelPath || '');
        if (res && res.ok && res.path) {
          draft.excelPath = res.path;
          if (excelPathInp) excelPathInp.value = res.path;
        }
      }
    });

    bd.querySelector('#beta-cfg-add-map').addEventListener('click', () => {
      workingMap.push({ from: '', to: '' });
      renderNameMapRows(workingMap.length - 1);
    });

    mapListEl.addEventListener('input', (e) => {
      const inp = e.target.closest('.beta-cfg-map-input');
      if (!inp) return;
      const rowEl = inp.closest('.beta-cfg-map-row');
      const idx = Number(rowEl && rowEl.dataset.mapIdx);
      if (Number.isInteger(idx) && workingMap[idx]) {
        workingMap[idx][inp.dataset.field] = inp.value;
        renderPreview();
      }
    });

    mapListEl.addEventListener('click', (e) => {
      const delBtn = e.target.closest('.beta-cfg-map-del');
      if (!delBtn) return;
      const idx = Number(delBtn.dataset.delIdx);
      if (Number.isInteger(idx) && idx >= 0 && idx < workingMap.length) {
        workingMap.splice(idx, 1);
        renderNameMapRows();
        renderPreview();
      }
    });

    bd.querySelector('#beta-cfg-reset').addEventListener('click', () => {
      draft = normalizeConfig(DEFAULT_CONFIG);
      workingMap = [];
      syncControlsFromDraft();
      renderNameMapRows();
    });

    bd.querySelector('#beta-cfg-close').addEventListener('click', close);
    bd.querySelector('#beta-cfg-cancel').addEventListener('click', close);
    bd.querySelector('#beta-cfg-save').addEventListener('click', () => {
      const finalCfg = normalizeConfig({
        ...draft,
        nameMap: workingMap
      });
      close();
      if (typeof onSave === 'function') onSave(finalCfg);
    });

    syncControlsFromDraft();
    renderNameMapRows();
  }

  Glyph.BetaTemplate = {
    DEFAULT_CONFIG,
    normalizeConfig,
    parseBetaInput,
    generateRichHtml,
    appendParsedToWorkbook,
    findBetaDateSections,
    hideAllExceptLatestDate,
    formatGreetingDate,
    formatSheetDate,
    openModal,
    openSettingsModal
  };
})(window);
