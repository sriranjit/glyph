'use strict';

/**
 * Glyph Interactive Excel Sheet Viewer & Editor (`type: 'excel'`, `.xlsx`)
 *
 * Authentic Google Sheets / Excel experience engineered for speed & fidelity:
 *   - Full OOXML fidelity: merged cells (colspan/rowspan), explicit row heights, frozen panes (xSplit/ySplit),
 *     AutoFilter column dropdowns, clean number formatting (integer/decimal/currency/percent/date),
 *     and cross-sheet formula evaluation (SUM, AVG, COUNT, COUNTA, COUNTIF, COUNTIFS, SUMIF, MIN, MAX, IF).
 *   - Crisp Google Sheets visual design (Light & Dark themes): hairline gridlines, editable Name Box (A1),
 *     Formula Bar (fx), 2px blue selection perimeter frame, active col/row header tinting,
 *     floating in-sheet Find bar (Ctrl+F), and bottom Sheet Bar with All-Sheets menu & live Selection Aggregates
 *     (Sum · Avg · Count · Min · Max).
 *   - Google Sheets Fill Handle (Drag-to-Duplicate / Increment): grab bottom-right blue square and drag
 *     down/up/right/left to duplicate text & styles, increment single numbers (+1/-1, Ctrl to duplicate),
 *     extrapolate multi-cell numeric/date/prefix-number series, cycle weekdays/months/quarters, shift relative
 *     formula references, or double-click handle to auto-fill down — all with single-step Undo.
 *   - Locked 60fps scrolling: direct mount up to 360 rows (zero scroll DOM thrashing) + binary-search
 *     variable-height prefix-sum virtualizer for huge 2,000+ row sheets, O(sel) selection updates,
 *     and zero-layout-thrash sticky panes.
 */

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  /* ---------- Authentic Google Sheets / Excel 16×16 SVG Icons ---------- */
  const XIC = {
    undo: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 6.5 3.5 10l4 3.5"/><path d="M4 10h8.5a4 4 0 1 1 0 8H9"/></svg>',
    redo: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 6.5 16.5 10l-4 3.5"/><path d="M16 10H7.5a4 4 0 1 0 0 8H11"/></svg>',
    caret: '<svg class="xls-caret" viewBox="0 0 12 12" fill="currentColor"><path d="M3 4.5 6 8l3-3.5H3z"/></svg>',
    bold: '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M5.5 4h5.2a3.3 3.3 0 0 1 2.2 5.75A3.6 3.6 0 0 1 11.4 16H5.5V4zm2.4 5h2.4a1.4 1.4 0 1 0 0-2.8H7.9V9zm0 4.8h2.9a1.55 1.55 0 1 0 0-3.1H7.9v3.1z"/></svg>',
    italic: '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M8.5 4h6v1.9h-2l-2.3 8.2h2.1V16h-6v-1.9h2l2.3-8.2H8.5V4z"/></svg>',
    strike: '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M3 10.2h14v1.5H3v-1.5zm4.5-3.4c0-1.6 1.3-2.8 3.6-2.8 1.7 0 2.9.6 3.5 1.5l-1.5 1.1c-.4-.6-1.1-1-2-1-1.1 0-1.7.5-1.7 1.1 0 .6.4.9 1.3 1.2H6.9c-.2-.4-.4-.7-.4-1.1zm5.7 6.1c0 1.9-1.5 3.1-3.9 3.1-1.9 0-3.3-.7-4-1.8l1.6-1.1c.5.7 1.3 1.2 2.4 1.2 1.2 0 1.9-.5 1.9-1.3 0-.2 0-.4-.1-.6h2.1v.5z"/></svg>',
    underline: '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M6 3.8h2.2v5.9c0 1.4.8 2.2 2 2.2s2-.8 2-2.2V3.8h2.2v6c0 2.6-1.7 4.2-4.2 4.2S6 12.4 6 9.8v-6zM4.5 15.6h11v1.7h-11v-1.7z"/></svg>',
    textColor: '<svg viewBox="0 0 20 16" fill="currentColor"><path d="M8.8 1.5h2.4l4.5 12h-2.3l-.95-2.7H7.55l-.95 2.7H4.3l4.5-12zm1.2 2.6L8.2 9.1h3.6L10 4.1z"/></svg>',
    fillBucket: '<svg viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M8.4 2.2 14.5 8.3a1.2 1.2 0 0 1 0 1.7l-3.7 3.7a1.2 1.2 0 0 1-1.7 0L3.3 7.9a1.2 1.2 0 0 1 0-1.7L7.3 2.2"/><path d="M6.8 1.4 9.5 4.1"/><path d="M3.2 7.2h11.1" stroke-width="1.3"/><path d="M16.4 10.6c0 0 1.6 1.8 1.6 2.8a1.6 1.6 0 1 1-3.2 0c0-1 1.6-2.8 1.6-2.8z" fill="currentColor" stroke="none"/></svg>',
    bordersAll: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3.5" y="3.5" width="13" height="13" rx="1"/><path d="M10 3.5v13M3.5 10h13"/></svg>',
    bordersOuter: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="3.5" width="13" height="13" rx="1"/><path d="M10 4.5v11M4.5 10h11" stroke-dasharray="1.6 2" stroke-width="1.1" opacity="0.5"/></svg>',
    bordersBottom: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.1"><rect x="3.5" y="3.5" width="13" height="13" rx="1" stroke-dasharray="1.6 2" opacity="0.45"/><path d="M3 16.5h14" stroke-width="2"/></svg>',
    bordersThickBottom: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.1"><rect x="3.5" y="3.5" width="13" height="13" rx="1" stroke-dasharray="1.6 2" opacity="0.45"/><path d="M3 16.2h14" stroke-width="3.2"/></svg>',
    bordersTop: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.1"><rect x="3.5" y="3.5" width="13" height="13" rx="1" stroke-dasharray="1.6 2" opacity="0.45"/><path d="M3 3.5h14" stroke-width="2"/></svg>',
    bordersNone: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="1.8 2"><rect x="3.5" y="3.5" width="13" height="13" rx="1" opacity="0.55"/><path d="M10 3.5v13M3.5 10h13" opacity="0.45"/></svg>',
    merge: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="14" height="12" rx="1.5"/><path d="M3 8.5h4.5M12.5 8.5H17M7.5 8.5l2.5 1.5-2.5 1.5M12.5 8.5 10 10l2.5 1.5"/></svg>',
    alignLeft: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3.5 5h13M3.5 8.5h8.5M3.5 12h13M3.5 15.5h8.5"/></svg>',
    alignCenter: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3.5 5h13M5.75 8.5h8.5M3.5 12h13M5.75 15.5h8.5"/></svg>',
    alignRight: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3.5 5h13M8 8.5h8.5M3.5 12h13M8 15.5h8.5"/></svg>',
    valignTop: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h12"/><path d="M10 16V7.5M7 10.5l3-3 3 3"/></svg>',
    valignMid: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h12"/><path d="M10 3v4M7.5 5l2.5 2.5L12.5 5M10 17v-4M7.5 15l2.5-2.5L12.5 15"/></svg>',
    valignBot: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16h12"/><path d="M10 4v8.5M7 9.5l3 3 3-3"/></svg>',
    wrapWrap: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 5h13"/><path d="M3.5 10h9.5a2.5 2.5 0 0 1 0 5h-2.5"/><path d="M12.2 13l-2 2 2 2"/><path d="M3.5 15h4"/></svg>',
    wrapOverflow: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 4v12M11 4v3.5M11 12.5V16"/><path d="M6.5 10h10.5M14.2 7.5 17 10l-2.8 2.5"/></svg>',
    wrapClip: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 4v12M16.5 4v12"/><path d="M6.5 10h7M11.2 7.5 13.8 10l-2.6 2.5"/></svg>',
    clearFmt: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4.5h10M11 4.5l-1.5 5.2M8.3 13.8 7.5 16"/><path d="M3.5 3.5l13 13"/></svg>',
    freeze: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><rect x="3" y="3.5" width="14" height="13" rx="1.5"/><path d="M3 8h14M8 3.5v13"/><rect x="3" y="3.5" width="14" height="4.5" fill="currentColor" opacity="0.22" stroke="none"/><rect x="3" y="3.5" width="5" height="13" fill="currentColor" opacity="0.22" stroke="none"/></svg>',
    eyeOff: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l14 14"/><path d="M8.5 8.6a2.3 2.3 0 0 0 3 2.9"/><path d="M6.1 6.2C4.2 7.3 2.9 9 2.3 10c1.3 2.5 4.2 5 7.7 5 1.3 0 2.5-.3 3.6-.9"/><path d="M9.8 5c3.6 0 6.5 2.5 7.9 5-.4.8-1 1.7-1.9 2.5"/></svg>',
    gridOps: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3.5" width="10" height="10" rx="1.5"/><path d="M3 7.5h10M8 3.5v10"/><path d="M15.5 11.5v5.5M12.75 14.25h5.5"/></svg>',
    palette: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3.5" width="14" height="13" rx="1.5"/><path d="M3 7.5h14" fill="currentColor"/><rect x="3" y="3.5" width="14" height="4" fill="currentColor" opacity="0.32" stroke="none"/><rect x="3" y="11.5" width="14" height="2.6" fill="currentColor" opacity="0.14" stroke="none"/></svg>',
    filter: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 4.5h13L11.8 10v5.2l-3.6 1.3V10L3.5 4.5z"/></svg>',
    filterTiny: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3.2h10L8.2 7.5v3.6l-2.4.9V7.5L2 3.2z"/></svg>',
    search: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="8.8" cy="8.8" r="5"/><path d="m12.8 12.8 3.7 3.7"/></svg>',
    menu: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13"/></svg>',
    reset: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10a5.5 5.5 0 1 1 1.6 3.9"/><path d="M4.5 6.5V10H8"/></svg>',
    calendar: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="14" height="12.5" rx="2"/><path d="M3 8.5h14M6.5 2.8v3M13.5 2.8v3"/></svg>'
  };

  const FILL_SWATCHES = [
    '', '#ffffff', '#f8fafc', '#f1f5f9', '#e2e8f0', '#cbd5e1',
    '#1b365d', '#b6d7a8', '#dcfce7', '#bbf7d0', '#fff2cc', '#fef08a',
    '#fde68a', '#f6b26b', '#fed7aa', '#fecaca', '#fee2e2', '#a4c2f4',
    '#dbeafe', '#bfdbfe', '#e0e7ff', '#e9d5ff', '#fbcfe8', '#99f6e4'
  ];

  const TEXT_SWATCHES = [
    '', '#000000', '#1a202c', '#475569', '#ffffff', '#15803d',
    '#166534', '#0f766e', '#b45309', '#9a3412', '#9b1c1c', '#dc2626',
    '#1e40af', '#2563eb', '#4338ca', '#7c3aed', '#be185d', '#9333ea'
  ];

  const FONT_SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36];

  const NUMBER_FORMATS = [
    { id: 'auto', label: 'Automatic', sample: '1234.5' },
    { id: 'text', label: 'Plain text', sample: 'abc' },
    { id: 'integer', label: 'Integer', sample: '1,235' },
    { id: 'number', label: 'Number', sample: '1,234.56' },
    { id: 'percent', label: 'Percent', sample: '45.0%' },
    { id: 'currency', label: 'Currency', sample: '$1,234.56' },
    { id: 'date', label: 'Date', sample: '12/23/2026' }
  ];

  const TABLE_THEMES = [
    { id: 'default', label: 'Clean', headerBg: '#1b365d', headerFg: '#ffffff', stripe: '' },
    { id: 'ocean', label: 'Ocean', headerBg: '#1d4ed8', headerFg: '#ffffff', stripe: '#eff6ff' },
    { id: 'emerald', label: 'Emerald', headerBg: '#047857', headerFg: '#ffffff', stripe: '#ecfdf5' },
    { id: 'violet', label: 'Violet', headerBg: '#6d28d9', headerFg: '#ffffff', stripe: '#f5f3ff' },
    { id: 'amber', label: 'Amber', headerBg: '#b45309', headerFg: '#ffffff', stripe: '#fffbeb' },
    { id: 'rose', label: 'Rose', headerBg: '#be123c', headerFg: '#ffffff', stripe: '#fff1f2' }
  ];

  const STATUS_ROW_PRESETS = [
    { label: 'Working Fine', bg: '#b6d7a8', fg: '#14532d' },
    { label: 'No Need', bg: '#fff2cc', fg: '#78350f' },
    { label: 'Already Went', bg: '#a4c2f4', fg: '#1e3a8a' },
    { label: 'Issue / Revert', bg: '#f6b26b', fg: '#7c2d12' },
    { label: 'Not Working', bg: '#fecaca', fg: '#7f1d1d' },
    { label: 'Clear Fill', bg: '', fg: '' }
  ];

  const STATUS_DROPDOWN_OPTIONS = [
    { value: 'Working Fine', bg: '#b6d7a8', fg: '#14532d' },
    { value: 'Pending', bg: '#fff2cc', fg: '#78350f' },
    { value: 'Not Working', bg: '#fecaca', fg: '#7f1d1d' },
    { value: 'Already Went', bg: '#a4c2f4', fg: '#1e3a8a' },
    { value: 'SQL Fix', bg: '#e0e7ff', fg: '#3730a3' },
    { value: 'Verified by Dev', bg: '#dcfce7', fg: '#166534' },
    { value: 'No Need', bg: '#e2e8f0', fg: '#334155' },
    { value: 'Issue / Revert', bg: '#f6b26b', fg: '#7c2d12' }
  ];

  const KNOWN_STATUS_KEYS = new Set([
    'working fine', 'not working', 'already went', 'pending', 'no need',
    'sql fix', 'verified by dev', 'issue / revert', 'already verified',
    'working fine(issue)', 'working fine (issue)', 'done', 'in progress', 'blocked'
  ]);

  const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const DEFAULT_ROW_H = 26;
  const ROW_HDR_W = 46;
  const VIRT_THRESHOLD = 360;
  const VIRT_OVERSCAN = 32;

  let rootEl = null;
  let shellBuilt = false;
  let opts = {};
  let activeTabId = null;
  let workbook = null;
  let isReadOnly = false;

  // UI view state
  let filterOpen = false;
  let filterQuery = '';
  let columnFilters = new Map(); // colIdx -> Set<string> (allowed display values)
  let sortCol = -1;
  let sortDir = 0; // 0 = natural, 1 = asc, -1 = desc
  let selAnchor = { r: 0, c: 0 };
  let selFocus = { r: 0, c: 0 };
  let selMode = 'cell'; // 'cell' | 'row' | 'col' | 'all'
  let dragKind = null; // null | 'cell' | 'row' | 'col' | 'fill'
  let fillDragSrc = null; // { r1, r2, c1, c2 }
  let fillDragTarget = null; // { r1, r2, c1, c2, dir: 'down'|'up'|'right'|'left' }
  let fillDragCtrl = false;
  let autoScrollTimer = 0;
  let lastPointerEvent = null;
  let editingCell = null; // { r, c }
  let highlightRowIdx = -1;
  let highlightTimer = null;

  // In-sheet Find state (Google Sheets Ctrl+F!)
  let sheetFindOpen = false;
  let sheetFindQuery = '';
  let sheetFindHits = []; // [{ r, c }]
  let sheetFindIdx = -1;

  // Virtual window & layout caches
  let cachedFrozenRows = [];
  let cachedBodyRows = [];
  let cachedBodyOffsets = []; // prefix sums (length = cachedBodyRows.length + 1)
  let cachedVisCols = [];
  let cachedStatusCols = new Set();
  let cachedDateCols = new Set();
  let cachedBetaDates = null;
  let cachedMergeMaster = new Map(); // "r,c" -> { r1, c1, r2, c2, rowSpan, colSpan, crossesFreezeCol }
  let cachedMergeSlave = new Set(); // "r,c"
  let cachedMergeLookup = new Map(); // "r,c" -> master { r1, c1, r2, c2 }
  let paintedSelEls = [];
  let paintedFillPreviewEls = [];
  let fillHandleEl = null;
  let internalClipboard = null; // { tsv: string, rows: CellObj[][] }
  let lastPasteTs = 0;
  let virtStart = 0;
  let virtEnd = 0;
  let scrollRaf = 0;
  let toolbarSyncRaf = 0;

  // Per-tab caches (eliminates redundant multi-MB JSON.parse / JSON.stringify!)
  const tabWorkbooks = new Map();
  const tabHistories = new Map();

  // Cached shell DOM references
  let dom = {};

  function esc(s) {
    const str = String(s ?? '');
    if (!str) return '';
    if (str.indexOf('&') < 0 && str.indexOf('<') < 0 && str.indexOf('>') < 0 && str.indexOf('"') < 0) return str;
    return str.replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  }

  function colLabel(idx) {
    let n = idx + 1;
    let out = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out || 'A';
  }

  function colToIndex(letters) {
    let n = 0;
    const s = String(letters || '').toUpperCase();
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      if (code < 65 || code > 90) break;
      n = n * 26 + (code - 64);
    }
    return Math.max(0, n - 1);
  }

  function createDefaultWorkbook(title = 'Sheet1') {
    return {
      v: 1,
      kind: 'glyph-workbook',
      activeSheet: 0,
      sheets: [
        {
          name: String(title || 'Sheet1').replace(/\.xlsx$/i, '').slice(0, 31) || 'Sheet1',
          colWidths: [140, 180, 180, 160, 160, 160],
          frozenRows: 1,
          frozenCols: 0,
          hiddenRows: [],
          hiddenCols: [],
          merges: [],
          rowHeights: {},
          autoFilter: null,
          tableTheme: 'default',
          rows: [
            [
              { v: 'Column A', bg: '#1b365d', fg: '#ffffff', b: true },
              { v: 'Column B', bg: '#1b365d', fg: '#ffffff', b: true },
              { v: 'Column C', bg: '#1b365d', fg: '#ffffff', b: true },
              { v: 'Column D', bg: '#1b365d', fg: '#ffffff', b: true },
              { v: 'Column E', bg: '#1b365d', fg: '#ffffff', b: true },
              { v: 'Column F', bg: '#1b365d', fg: '#ffffff', b: true }
            ],
            ['', '', '', '', '', ''],
            ['', '', '', '', '', ''],
            ['', '', '', '', '', ''],
            ['', '', '', '', '', '']
          ]
        }
      ]
    };
  }

  function normalizeWorkbook(wb) {
    const rawSheets = Array.isArray(wb.sheets) && wb.sheets.length ? wb.sheets : createDefaultWorkbook().sheets;
    const sheets = rawSheets.map((s, idx) => {
      const rows = Array.isArray(s.rows) && s.rows.length ? s.rows : [[]];
      let maxCols = Math.max(6, Array.isArray(s.colWidths) ? s.colWidths.length : 0);
      const scanLim = Math.min(rows.length, 300);
      for (let i = 0; i < scanLim; i++) {
        const r = rows[i];
        if (r && r.length > maxCols) maxCols = r.length;
      }
      const colWidths = Array.from({ length: maxCols }, (_, ci) => {
        const w = Array.isArray(s.colWidths) ? Number(s.colWidths[ci]) : 0;
        return Number.isFinite(w) && w >= 48 ? Math.min(560, Math.round(w)) : 140;
      });
      const hiddenRows = Array.isArray(s.hiddenRows) && s.hiddenRows.length
        ? [...new Set(s.hiddenRows.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < rows.length))].sort((a, b) => a - b)
        : [];
      const hiddenCols = Array.isArray(s.hiddenCols) && s.hiddenCols.length
        ? [...new Set(s.hiddenCols.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < maxCols))].sort((a, b) => a - b)
        : [];
      const merges = Array.isArray(s.merges)
        ? s.merges
            .filter((mg) => mg && Number.isInteger(mg.r1) && Number.isInteger(mg.c1) && Number.isInteger(mg.r2) && Number.isInteger(mg.c2))
            .map((mg) => ({
              r1: Math.max(0, Math.min(mg.r1, mg.r2)),
              c1: Math.max(0, Math.min(mg.c1, mg.c2)),
              r2: Math.min(rows.length - 1, Math.max(mg.r1, mg.r2)),
              c2: Math.min(maxCols - 1, Math.max(mg.c1, mg.c2))
            }))
            .filter((mg) => mg.r2 > mg.r1 || mg.c2 > mg.c1)
        : [];
      const rowHeights = {};
      if (s.rowHeights && typeof s.rowHeights === 'object') {
        for (const [k, v] of Object.entries(s.rowHeights)) {
          const ri = Number(k);
          const px = Number(v);
          if (Number.isInteger(ri) && ri >= 0 && ri < rows.length && Number.isFinite(px) && px >= 18) {
            rowHeights[ri] = Math.min(440, Math.round(px));
          }
        }
      }
      const af = s.autoFilter && Number.isInteger(s.autoFilter.r1) && Number.isInteger(s.autoFilter.c1)
        ? {
            r1: Math.max(0, Math.min(rows.length - 1, s.autoFilter.r1)),
            c1: Math.max(0, Math.min(maxCols - 1, s.autoFilter.c1)),
            r2: Math.max(0, Math.min(rows.length - 1, Number.isInteger(s.autoFilter.r2) ? s.autoFilter.r2 : rows.length - 1)),
            c2: Math.max(0, Math.min(maxCols - 1, Number.isInteger(s.autoFilter.c2) ? s.autoFilter.c2 : maxCols - 1))
          }
        : null;

      return {
        name: String(s.name || `Sheet${idx + 1}`).slice(0, 31),
        colWidths,
        frozenRows: Math.max(0, Math.min(rows.length, Number(s.frozenRows) || 0)),
        frozenCols: Math.max(0, Math.min(maxCols, Number(s.frozenCols) || 0)),
        hiddenRows,
        hiddenCols,
        merges,
        rowHeights,
        autoFilter: af,
        statusCols: Array.isArray(s.statusCols) ? [...new Set(s.statusCols.map(Number).filter((n) => Number.isInteger(n) && n >= 0))] : [],
        disabledStatusCols: Array.isArray(s.disabledStatusCols) ? [...new Set(s.disabledStatusCols.map(Number).filter((n) => Number.isInteger(n) && n >= 0))] : [],
        dateCols: Array.isArray(s.dateCols) ? [...new Set(s.dateCols.map(Number).filter((n) => Number.isInteger(n) && n >= 0))] : [],
        disabledDateCols: Array.isArray(s.disabledDateCols) ? [...new Set(s.disabledDateCols.map(Number).filter((n) => Number.isInteger(n) && n >= 0))] : [],
        tableTheme: String(s.tableTheme || 'default'),
        rows
      };
    });
    const activeSheet = Math.max(0, Math.min(Number(wb.activeSheet) || 0, sheets.length - 1));
    return { v: 1, kind: 'glyph-workbook', activeSheet, sheets };
  }

  function parseOrCreate(rawContent, fallbackTitle = 'Sheet1') {
    if (rawContent && typeof rawContent === 'object' && Array.isArray(rawContent.sheets)) {
      return normalizeWorkbook(rawContent);
    }
    if (typeof rawContent === 'string' && rawContent.trim()) {
      try {
        const parsed = JSON.parse(rawContent);
        if (parsed && Array.isArray(parsed.sheets) && parsed.sheets.length) {
          return normalizeWorkbook(parsed);
        }
      } catch {
        const lines = rawContent.replace(/\r\n?/g, '\n').split('\n');
        const delim = rawContent.includes('\t') ? '\t' : ',';
        const rows = lines.map((line) => line.split(delim));
        const colCount = Math.max(4, ...rows.slice(0, 200).map((r) => r.length));
        return normalizeWorkbook({
          v: 1,
          kind: 'glyph-workbook',
          activeSheet: 0,
          sheets: [{
            name: String(fallbackTitle || 'Sheet1').replace(/\.\w+$/, '').slice(0, 31) || 'Sheet1',
            colWidths: Array.from({ length: colCount }, () => 145),
            frozenRows: 1,
            frozenCols: 0,
            hiddenRows: [],
            hiddenCols: [],
            merges: [],
            rowHeights: {},
            tableTheme: 'default',
            rows
          }]
        });
      }
    }
    return createDefaultWorkbook(fallbackTitle);
  }

  function serialize(wb = workbook) {
    return JSON.stringify(wb || createDefaultWorkbook());
  }

  function currentSheet() {
    if (!workbook || !workbook.sheets.length) workbook = createDefaultWorkbook();
    const idx = Math.max(0, Math.min(workbook.activeSheet || 0, workbook.sheets.length - 1));
    workbook.activeSheet = idx;
    return workbook.sheets[idx];
  }

  function cloneSheetState(sh) {
    return {
      name: sh.name,
      colWidths: sh.colWidths.slice(),
      frozenRows: sh.frozenRows || 0,
      frozenCols: sh.frozenCols || 0,
      hiddenRows: (sh.hiddenRows || []).slice(),
      hiddenCols: (sh.hiddenCols || []).slice(),
      merges: (sh.merges || []).map((mg) => ({ ...mg })),
      rowHeights: { ...(sh.rowHeights || {}) },
      autoFilter: sh.autoFilter ? { ...sh.autoFilter } : null,
      statusCols: (sh.statusCols || []).slice(),
      disabledStatusCols: (sh.disabledStatusCols || []).slice(),
      dateCols: (sh.dateCols || []).slice(),
      disabledDateCols: (sh.disabledDateCols || []).slice(),
      tableTheme: sh.tableTheme || 'default',
      rows: sh.rows.map((r) => (Array.isArray(r) ? r.map((c) => (c && typeof c === 'object' ? { ...c } : c)) : []))
    };
  }

  function getCellObj(sheet, r, c) {
    const empty = { v: '', f: '', bg: '', fg: '', b: false, i: false, u: false, s: false, fs: 0, align: '', valign: '', wrap: '', border: '', fmt: '' };
    if (!sheet || r < 0 || c < 0 || r >= sheet.rows.length) return empty;
    const raw = sheet.rows[r] && sheet.rows[r][c];
    if (raw === null || raw === undefined || raw === '') return empty;
    if (typeof raw === 'object') {
      return {
        v: raw.v !== undefined && raw.v !== null ? String(raw.v) : '',
        f: raw.f ? String(raw.f) : '',
        bg: raw.bg ? String(raw.bg) : '',
        fg: raw.fg ? String(raw.fg) : '',
        b: Boolean(raw.b),
        i: Boolean(raw.i),
        u: Boolean(raw.u),
        s: Boolean(raw.s),
        fs: Number(raw.fs) >= 8 && Number(raw.fs) <= 36 ? Math.round(Number(raw.fs)) : 0,
        align: raw.align || '',
        valign: raw.valign || '',
        wrap: raw.wrap || '',
        border: raw.border || '',
        fmt: raw.fmt || ''
      };
    }
    return { ...empty, v: String(raw) };
  }

  function writeCellObj(sheet, r, c, obj) {
    while (sheet.rows.length <= r) sheet.rows.push([]);
    const row = sheet.rows[r];
    while (row.length <= c) row.push(null);
    while (sheet.colWidths.length <= c) sheet.colWidths.push(140);

    const v = obj.v !== undefined && obj.v !== null ? String(obj.v) : '';
    const f = obj.f ? String(obj.f) : '';
    const bg = obj.bg ? String(obj.bg) : '';
    const fg = obj.fg ? String(obj.fg) : '';
    const b = Boolean(obj.b);
    const i = Boolean(obj.i);
    const u = Boolean(obj.u);
    const s = Boolean(obj.s);
    const fs = Number(obj.fs) >= 8 && Number(obj.fs) <= 36 ? Math.round(Number(obj.fs)) : 0;
    const align = ['left', 'center', 'right'].includes(obj.align) ? obj.align : '';
    const valign = ['top', 'center', 'bottom'].includes(obj.valign) ? obj.valign : '';
    const wrap = ['wrap', 'clip', 'overflow'].includes(obj.wrap) ? obj.wrap : '';
    const border = obj.border ? String(obj.border) : '';
    const fmt = obj.fmt && obj.fmt !== 'auto' ? String(obj.fmt) : '';

    if (!v && !f && !bg && !fg && !b && !i && !u && !s && !fs && !align && !valign && !wrap && !border && !fmt) {
      row[c] = null;
      return;
    }
    if (!f && !bg && !fg && !b && !i && !u && !s && !fs && !align && !valign && !wrap && !border && !fmt) {
      row[c] = v;
      return;
    }
    const stored = { v };
    if (f) stored.f = f;
    if (bg) stored.bg = bg;
    if (fg) stored.fg = fg;
    if (b) stored.b = true;
    if (i) stored.i = true;
    if (u) stored.u = true;
    if (s) stored.s = true;
    if (fs) stored.fs = fs;
    if (align) stored.align = align;
    if (valign) stored.valign = valign;
    if (wrap) stored.wrap = wrap;
    if (border) stored.border = border;
    if (fmt) stored.fmt = fmt;
    row[c] = stored;
  }

  function isPureNumberText(val) {
    const s = String(val ?? '').trim();
    if (!s) return false;
    return /^-?(?:[$€£₹]\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?$/.test(s);
  }

  function formatDisplayValue(raw, fmt) {
    const s = String(raw ?? '');
    if (!s) return '';
    if (!fmt || fmt === 'auto' || fmt === 'text') return s;
    const cleanedNum = parseFloat(s.replace(/[$,€£₹%\s,]/g, ''));
    if (fmt === 'integer' && Number.isFinite(cleanedNum)) {
      return Math.round(cleanedNum).toLocaleString();
    }
    if (fmt === 'number' && Number.isFinite(cleanedNum)) {
      return cleanedNum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (fmt === 'currency' && Number.isFinite(cleanedNum)) {
      return '$' + cleanedNum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (fmt === 'percent' && Number.isFinite(cleanedNum)) {
      const pct = s.includes('%') ? cleanedNum : Math.abs(cleanedNum) <= 1.5 ? cleanedNum * 100 : cleanedNum;
      return `${pct.toFixed(1)}%`;
    }
    if (fmt === 'date') {
      const ymd = parseExcelDateToYmd(s);
      if (ymd) {
        const [yy, mm, dd] = ymd.split('-');
        return `${mm}/${dd}/${yy}`;
      }
    }
    return s;
  }

  /* ---------- Date Parsing, Detection & Modern Date Picker ---------- */
  const MONTH_MAP = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
    may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
    sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
  };

  function isValidYmdParts(y, m, d) {
    if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
    if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function toYmdStr(y, m, d) {
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function parseExcelDateToYmd(raw) {
    const s = String(raw ?? '').trim();
    if (!s || s.length < 6 || s.length > 36) return '';
    let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (m) {
      const y = +m[1], mo = +m[2], d = +m[3];
      if (isValidYmdParts(y, mo, d)) return toYmdStr(y, mo, d);
    }
    m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
    if (m) {
      let a = +m[1], b = +m[2], y = +m[3];
      if (y < 100) y += 2000;
      if (a <= 12 && b <= 31 && isValidYmdParts(y, a, b)) return toYmdStr(y, a, b);
      if (b <= 12 && a <= 31 && isValidYmdParts(y, b, a)) return toYmdStr(y, b, a);
    }
    m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
    if (m) {
      const mo = MONTH_MAP[m[1].toLowerCase()];
      const d = +m[2], y = +m[3];
      if (mo && isValidYmdParts(y, mo, d)) return toYmdStr(y, mo, d);
    }
    m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?[\s-,]+(\d{2,4})$/);
    if (m) {
      const d = +m[1], mo = MONTH_MAP[m[2].toLowerCase()];
      let y = +m[3];
      if (y < 100) y += 2000;
      if (mo && isValidYmdParts(y, mo, d)) return toYmdStr(y, mo, d);
    }
    return '';
  }

  function detectDateColumns(sh) {
    const out = new Set();
    if (!sh) return out;
    if (Array.isArray(sh.dateCols)) sh.dateCols.forEach((c) => out.add(Number(c)));
    const disabled = new Set(Array.isArray(sh.disabledDateCols) ? sh.disabledDateCols : []);
    const row0 = (sh.rows && sh.rows[0]) || [];
    for (let c = 0; c < sh.colWidths.length; c++) {
      if (disabled.has(c) || cachedStatusCols.has(c)) continue;
      const raw = row0[c];
      const txt = String(typeof raw === 'object' && raw ? (raw.v ?? '') : (raw ?? '')).trim();
      if (txt.length <= 24 && /(?:^|[\s_-])(date|dob)(?:$|[\s_-])/i.test(txt)) out.add(c);
    }
    disabled.forEach((c) => out.delete(c));
    cachedStatusCols.forEach((c) => out.delete(c));
    return out;
  }

  function toggleDateColumn(colIdx) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    pushUndo();
    const isCurrently = cachedDateCols.has(colIdx);
    sh.dateCols = Array.isArray(sh.dateCols) ? sh.dateCols.filter((c) => c !== colIdx) : [];
    sh.disabledDateCols = Array.isArray(sh.disabledDateCols) ? sh.disabledDateCols.filter((c) => c !== colIdx) : [];
    if (isCurrently) sh.disabledDateCols.push(colIdx);
    else sh.dateCols.push(colIdx);
    emitChange();
    renderGrid(true);
    if (opts.onToast) {
      opts.onToast(isCurrently ? `Disabled Date picker on column ${colLabel(colIdx)}` : `Enabled Date picker on column ${colLabel(colIdx)}`, 'info');
    }
  }

  function detectColumnDateStyle(sh, colIdx, curVal) {
    const check = (s) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return 'ymd';
      if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) return 'mdy';
      if (/^[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}$/.test(s)) return 'mon';
      if (/^\d{1,2}-[A-Za-z]{3}-\d{4}$/.test(s)) return 'dmy-mon';
      return '';
    };
    const curHit = check(String(curVal || '').trim());
    if (curHit) return curHit;
    if (sh) {
      const lim = Math.min(sh.rows.length, 60);
      for (let r = 1; r < lim; r++) {
        const raw = sh.rows[r] && sh.rows[r][colIdx];
        const v = String(typeof raw === 'object' && raw ? (raw.v ?? '') : (raw ?? '')).trim();
        if (!v) continue;
        const hit = check(v);
        if (hit) return hit;
      }
    }
    return 'ymd';
  }

  function formatYmdWithStyle(ymd, style) {
    if (!ymd) return '';
    const [yy, mm, dd] = ymd.split('-');
    if (style === 'mdy') return `${mm}/${dd}/${yy}`;
    if (style === 'mon') {
      const monName = MONTHS_SHORT[Math.max(0, Math.min(11, Number(mm) - 1))] || mm;
      return `${monName} ${Number(dd)}, ${yy}`;
    }
    if (style === 'dmy-mon') {
      const monName = MONTHS_SHORT[Math.max(0, Math.min(11, Number(mm) - 1))] || mm;
      return `${dd}-${monName}-${yy}`;
    }
    return ymd;
  }

  function formatPickedDateForSheet(sh, colIdx, ymd, existingVal) {
    return formatYmdWithStyle(ymd, detectColumnDateStyle(sh, colIdx, existingVal));
  }

  function isDateCell(sh, r, c, cell, isFrozenHeader) {
    if (isFrozenHeader) return false;
    if (r === 0 && cachedDateCols.has(c)) {
      const row0 = sh.rows[0] || [];
      const raw = row0[c];
      const txt = String(typeof raw === 'object' && raw ? (raw.v ?? '') : (raw ?? '')).trim();
      if (/(?:^|[\s_-])(date|dob)(?:$|[\s_-])/i.test(txt)) return false;
    }
    if (cell.fmt === 'date') return true;
    if (cachedDateCols.has(c)) return true;
    return Boolean(parseExcelDateToYmd(cell.v));
  }

  function openCellDatePicker(anchorEl, r, c) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    if (!Glyph.Schedule || typeof Glyph.Schedule.openDatePickerPopover !== 'function') {
      startEditCell(r, c);
      return;
    }
    const sh = currentSheet();
    const cell = getCellObj(sh, r, c);
    const curYmd = parseExcelDateToYmd(cell.v);
    const anchor = anchorEl || (dom.tbody && dom.tbody.querySelector(`td[data-r="${r}"][data-c="${c}"]`)) || dom.gridWrap;
    Glyph.Schedule.openDatePickerPopover(anchor, curYmd, {
      allowClear: true,
      onPick(pickedYmd) {
        pushUndo();
        const fresh = getCellObj(sh, r, c);
        fresh.f = '';
        fresh.v = pickedYmd ? formatPickedDateForSheet(sh, c, pickedYmd, fresh.v) : '';
        writeCellObj(sh, r, c, fresh);
        selAnchor = { r, c };
        selFocus = { r, c };
        selMode = 'cell';
        emitChange();
        renderBodyRowsOnly(true);
        syncToolbarState();
        dom.gridWrap?.focus({ preventScroll: true });
      }
    });
  }

  function openDatePickerForSelection() {
    openCellDatePicker(null, selAnchor.r, selAnchor.c);
  }

  /* ---------- Cross-Sheet Formula Evaluator (Never clobbers cached Excel values!) ---------- */
  function findSheetByName(rawName) {
    if (!workbook || !rawName) return null;
    const clean = String(rawName).trim().replace(/^'|'$/g, '').replace(/''/g, "'").toLowerCase();
    return workbook.sheets.find((s) => String(s.name || '').trim().toLowerCase() === clean) || null;
  }

  function splitFormulaArgs(argStr) {
    const out = [];
    let cur = '';
    let depth = 0;
    let inQ = false;
    for (let i = 0; i < argStr.length; i++) {
      const ch = argStr[i];
      if (ch === '"' && argStr[i - 1] !== '\\') inQ = !inQ;
      else if (!inQ && ch === '(') depth++;
      else if (!inQ && ch === ')') depth = Math.max(0, depth - 1);
      else if (!inQ && depth === 0 && ch === ',') {
        out.push(cur.trim());
        cur = '';
        continue;
      }
      cur += ch;
    }
    if (cur.trim() || out.length) out.push(cur.trim());
    return out;
  }

  function evalCellFormula(sheet, formulaStr, depth = 0) {
    if (depth > 8 || !formulaStr || !formulaStr.startsWith('=')) return null;
    const expr = formulaStr.slice(1).trim();
    if (!expr) return '';

    const resolveTargetSheet = (refStr) => {
      const bang = refStr.lastIndexOf('!');
      if (bang < 0) return { targetSheet: sheet, ref: refStr.trim() };
      const shName = refStr.slice(0, bang).trim();
      const target = findSheetByName(shName);
      return { targetSheet: target || sheet, ref: refStr.slice(bang + 1).trim() };
    };

    const rawAt = (shObj, r, c) => {
      const cell = getCellObj(shObj, r, c);
      if (cell.f) {
        const computed = evalCellFormula(shObj, cell.f, depth + 1);
        return computed !== null ? computed : cell.v;
      }
      return cell.v;
    };

    const numAt = (shObj, r, c) => {
      const raw = rawAt(shObj, r, c);
      if (raw === '' || raw === null || raw === undefined) return null;
      const n = parseFloat(String(raw).replace(/[,$€£₹\s]/g, ''));
      return Number.isFinite(n) && /^\s*-?[$€£₹]?[\d,.]+\s*%?\s*$/.test(String(raw)) ? n : null;
    };

    const parseRangeCoords = (shObj, part) => {
      const { targetSheet, ref } = resolveTargetSheet(part);
      const rm = ref.match(/^\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/i);
      if (rm) {
        const c1 = colToIndex(rm[1]), r1 = Math.max(0, Number(rm[2]) - 1);
        const c2 = colToIndex(rm[3]), r2 = Math.max(0, Number(rm[4]) - 1);
        return { targetSheet, r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) };
      }
      const sm = ref.match(/^\$?([A-Z]+)\$?(\d+)$/i);
      if (sm) {
        const c = colToIndex(sm[1]), r = Math.max(0, Number(sm[2]) - 1);
        return { targetSheet, r1: r, r2: r, c1: c, c2: c };
      }
      return null;
    };

    const resolveCriteria = (critRaw) => {
      const s = String(critRaw || '').trim();
      if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) return s.slice(1, -1);
      const coord = parseRangeCoords(sheet, s);
      if (coord && coord.r1 === coord.r2 && coord.c1 === coord.c2) {
        return String(rawAt(coord.targetSheet, coord.r1, coord.c1));
      }
      return s;
    };

    const matchCriteria = (val, crit) => {
      const vStr = String(val ?? '').trim();
      const cStr = String(crit ?? '').trim();
      const cmpM = cStr.match(/^(>=|<=|<>|>|<|=)(.*)$/);
      if (cmpM) {
        const op = cmpM[1];
        const rhs = cmpM[2].trim();
        const vn = parseFloat(vStr.replace(/[,$]/g, ''));
        const rn = parseFloat(rhs.replace(/[,$]/g, ''));
        if (Number.isFinite(vn) && Number.isFinite(rn)) {
          if (op === '>=') return vn >= rn;
          if (op === '<=') return vn <= rn;
          if (op === '<>') return vn !== rn;
          if (op === '>') return vn > rn;
          if (op === '<') return vn < rn;
          return vn === rn;
        }
        return op === '<>' ? vStr.toLowerCase() !== rhs.toLowerCase() : vStr.toLowerCase() === rhs.toLowerCase();
      }
      return vStr.toLowerCase() === cStr.toLowerCase();
    };

    // Direct single cell reference (including cross-sheet: ='Legacy Folder Footprint'!B209)
    const directCoord = parseRangeCoords(sheet, expr);
    if (directCoord && directCoord.r1 === directCoord.r2 && directCoord.c1 === directCoord.c2) {
      return String(rawAt(directCoord.targetSheet, directCoord.r1, directCoord.c1));
    }

    // Function call: FN(args)
    const fnM = expr.match(/^([A-Z0-9_]+)\s*\(([\s\S]*)\)$/i);
    if (fnM) {
      const fn = fnM[1].toUpperCase();
      const args = splitFormulaArgs(fnM[2]);

      if (fn === 'COUNTA') {
        let cnt = 0;
        for (const a of args) {
          const rc = parseRangeCoords(sheet, a);
          if (rc) {
            for (let r = rc.r1; r <= rc.r2; r++) {
              for (let c = rc.c1; c <= rc.c2; c++) {
                if (String(rawAt(rc.targetSheet, r, c)).trim() !== '') cnt++;
              }
            }
          } else if (a) cnt++;
        }
        return String(cnt);
      }

      if (fn === 'COUNTIF' && args.length >= 2) {
        const rc = parseRangeCoords(sheet, args[0]);
        if (!rc) return null;
        const crit = resolveCriteria(args[1]);
        let cnt = 0;
        for (let r = rc.r1; r <= rc.r2; r++) {
          for (let c = rc.c1; c <= rc.c2; c++) {
            if (matchCriteria(rawAt(rc.targetSheet, r, c), crit)) cnt++;
          }
        }
        return String(cnt);
      }

      if (fn === 'COUNTIFS' && args.length >= 2 && args.length % 2 === 0) {
        const pairs = [];
        for (let i = 0; i < args.length; i += 2) {
          const rc = parseRangeCoords(sheet, args[i]);
          if (!rc) return null;
          pairs.push({ rc, crit: resolveCriteria(args[i + 1]) });
        }
        const first = pairs[0].rc;
        const h = first.r2 - first.r1 + 1;
        const w = first.c2 - first.c1 + 1;
        let cnt = 0;
        for (let dr = 0; dr < h; dr++) {
          for (let dc = 0; dc < w; dc++) {
            let ok = true;
            for (let p = 0; p < pairs.length; p++) {
              const pr = pairs[p].rc;
              if (!matchCriteria(rawAt(pr.targetSheet, pr.r1 + dr, pr.c1 + dc), pairs[p].crit)) {
                ok = false;
                break;
              }
            }
            if (ok) cnt++;
          }
        }
        return String(cnt);
      }

      if (fn === 'SUMIF' && args.length >= 2) {
        const rc = parseRangeCoords(sheet, args[0]);
        const sumRc = args[2] ? parseRangeCoords(sheet, args[2]) : rc;
        if (!rc || !sumRc) return null;
        const crit = resolveCriteria(args[1]);
        let total = 0;
        for (let dr = 0; dr <= rc.r2 - rc.r1; dr++) {
          for (let dc = 0; dc <= rc.c2 - rc.c1; dc++) {
            if (matchCriteria(rawAt(rc.targetSheet, rc.r1 + dr, rc.c1 + dc), crit)) {
              const nv = numAt(sumRc.targetSheet, sumRc.r1 + dr, sumRc.c1 + dc);
              if (nv !== null) total += nv;
            }
          }
        }
        return String(Number(total.toFixed(6)));
      }

      if (fn === 'SUM' || fn === 'AVG' || fn === 'AVERAGE' || fn === 'COUNT' || fn === 'MIN' || fn === 'MAX') {
        const nums = [];
        for (const a of args) {
          const rc = parseRangeCoords(sheet, a);
          if (rc) {
            for (let r = rc.r1; r <= rc.r2; r++) {
              for (let c = rc.c1; c <= rc.c2; c++) {
                const n = numAt(rc.targetSheet, r, c);
                if (n !== null) nums.push(n);
              }
            }
          } else {
            const lit = parseFloat(a);
            if (Number.isFinite(lit)) nums.push(lit);
          }
        }
        if (fn === 'COUNT') return String(nums.length);
        if (!nums.length) return '0';
        if (fn === 'SUM') return String(Number(nums.reduce((a, b) => a + b, 0).toFixed(6)));
        if (fn === 'AVG' || fn === 'AVERAGE') return String(Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4)));
        if (fn === 'MIN') return String(Math.min(...nums));
        if (fn === 'MAX') return String(Math.max(...nums));
      }

      if (fn === 'ROUND' && args.length >= 2) {
        const val = evalCellFormula(sheet, '=' + args[0], depth + 1);
        const n = parseFloat(val ?? args[0]);
        const d = Math.max(0, Math.min(8, parseInt(args[1], 10) || 0));
        if (Number.isFinite(n)) return String(Number(n.toFixed(d)));
      }

      if (fn === 'ABS' && args.length >= 1) {
        const val = evalCellFormula(sheet, '=' + args[0], depth + 1);
        const n = parseFloat(val ?? args[0]);
        if (Number.isFinite(n)) return String(Math.abs(n));
      }

      return null; // Unrecognized function -> preserve cached Excel value!
    }

    // Arithmetic expression with optional $A$1 and 'Sheet'!A1 cell references
    const replaced = expr.replace(/(?:'([^']+)'!|([A-Za-z0-9_]+)!)?\$?([A-Z]+)\$?(\d+)\b/gi, (_m, qSh, pSh, colL, rowN) => {
      const target = (qSh || pSh) ? (findSheetByName(qSh || pSh) || sheet) : sheet;
      const n = numAt(target, Math.max(0, Number(rowN) - 1), colToIndex(colL));
      return n !== null ? String(n) : '0';
    });
    if (/^[\d.+\-*/()\s]+$/.test(replaced)) {
      try {
        const res = Function(`"use strict"; return (${replaced});`)();
        if (typeof res === 'number' && Number.isFinite(res)) {
          return Number.isInteger(res) ? String(res) : String(Number(res.toPrecision(10)));
        }
      } catch {}
    }
    return null;
  }

  function recalcFormulas(sheet) {
    if (!sheet) return;
    for (let r = 0; r < sheet.rows.length; r++) {
      const row = sheet.rows[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        const raw = row[c];
        if (raw && typeof raw === 'object' && raw.f && raw.f.startsWith('=')) {
          const computed = evalCellFormula(sheet, raw.f, 0);
          if (computed !== null) raw.v = computed;
        }
      }
    }
  }

  /* ---------- Lightweight Sheet-Level Undo/Redo ---------- */
  function getHistory(tabId = activeTabId) {
    if (!tabHistories.has(tabId)) {
      tabHistories.set(tabId, { undo: [], redo: [] });
    }
    return tabHistories.get(tabId);
  }

  function pushUndo(fullWorkbook = false) {
    if (!activeTabId || !workbook) return;
    const h = getHistory();
    const sel = { a: { ...selAnchor }, f: { ...selFocus }, m: selMode };
    if (fullWorkbook) {
      h.undo.push({ kind: 'wb', data: serialize(workbook), sel });
    } else {
      h.undo.push({ kind: 'sheet', idx: workbook.activeSheet, data: cloneSheetState(currentSheet()), sel });
    }
    if (h.undo.length > 40) h.undo.shift();
    h.redo.length = 0;
  }

  function emitChange() {
    const sh = currentSheet();
    recalcFormulas(sh);
    const json = serialize(workbook);
    if (activeTabId) {
      tabWorkbooks.set(activeTabId, { wb: workbook, _sourceLen: json.length, _sourceHead: json.slice(0, 128) });
    }
    if (typeof opts.onEdit === 'function') {
      opts.onEdit(json);
    }
    syncUndoRedoBtns();
  }

  function applyHistorySnap(snap, pushTarget) {
    const curSel = { a: { ...selAnchor }, f: { ...selFocus }, m: selMode };
    if (snap.kind === 'wb') {
      pushTarget.push({ kind: 'wb', data: serialize(workbook), sel: curSel });
      workbook = parseOrCreate(snap.data);
    } else {
      const idx = Math.max(0, Math.min(snap.idx, workbook.sheets.length - 1));
      pushTarget.push({ kind: 'sheet', idx, data: cloneSheetState(workbook.sheets[idx]), sel: curSel });
      workbook.sheets[idx] = snap.data;
      workbook.activeSheet = idx;
    }
    if (snap.sel) {
      selAnchor = { ...snap.sel.a };
      selFocus = { ...snap.sel.f };
      selMode = snap.sel.m || 'cell';
    }
  }

  function undo() {
    if (isReadOnly || !activeTabId) return false;
    const h = getHistory();
    if (!h.undo.length) return false;
    applyHistorySnap(h.undo.pop(), h.redo);
    renderGrid(true);
    emitChange();
    return true;
  }

  function redo() {
    if (isReadOnly || !activeTabId) return false;
    const h = getHistory();
    if (!h.redo.length) return false;
    applyHistorySnap(h.redo.pop(), h.undo);
    renderGrid(true);
    emitChange();
    return true;
  }

  function getSelectionRect() {
    return {
      r1: Math.min(selAnchor.r, selFocus.r),
      r2: Math.max(selAnchor.r, selFocus.r),
      c1: Math.min(selAnchor.c, selFocus.c),
      c2: Math.max(selAnchor.c, selFocus.c)
    };
  }

  function getVisibleColIndices(sheet) {
    const hiddenSet = sheet.hiddenCols && sheet.hiddenCols.length ? new Set(sheet.hiddenCols) : null;
    const out = [];
    for (let c = 0; c < sheet.colWidths.length; c++) {
      if (!hiddenSet || !hiddenSet.has(c)) out.push(c);
    }
    if (!out.length && sheet.colWidths.length) out.push(0);
    return out;
  }

  function getRowHeightPx(sh, r) {
    if (sh && sh.rowHeights && sh.rowHeights[r] >= 18) return sh.rowHeights[r];
    return DEFAULT_ROW_H;
  }

  function getFilterHeaderRow(sh) {
    if (sh && sh.autoFilter && Number.isInteger(sh.autoFilter.r1)) return sh.autoFilter.r1;
    if (filterOpen) return sh && sh.frozenRows > 0 ? sh.frozenRows - 1 : 0;
    return -1;
  }

  function computeVisibleRowsSplit(sheet) {
    const total = sheet.rows.length;
    const frozen = Math.min(sheet.frozenRows || 0, total);
    const hiddenSet = sheet.hiddenRows && sheet.hiddenRows.length ? new Set(sheet.hiddenRows) : null;
    const q = filterQuery.trim().toLowerCase();
    const hasColFilters = columnFilters.size > 0;

    const frozenList = [];
    for (let r = 0; r < frozen; r++) {
      if (!hiddenSet || !hiddenSet.has(r)) frozenList.push(r);
    }

    const bodyList = [];
    for (let r = frozen; r < total; r++) {
      if (hiddenSet && hiddenSet.has(r)) continue;
      if (hasColFilters) {
        let pass = true;
        for (const [fc, allowedSet] of columnFilters.entries()) {
          const cell = getCellObj(sheet, r, fc);
          const disp = formatDisplayValue(cell.v, cell.fmt).trim();
          if (!allowedSet.has(disp)) {
            pass = false;
            break;
          }
        }
        if (!pass) continue;
      }
      if (q) {
        const row = sheet.rows[r];
        if (!row) continue;
        let matched = false;
        for (let c = 0; c < row.length; c++) {
          const cell = row[c];
          if (cell === null || cell === undefined || cell === '') continue;
          const txt = typeof cell === 'object' ? String(cell.v || '') : String(cell);
          if (txt.toLowerCase().indexOf(q) >= 0) {
            matched = true;
            break;
          }
        }
        if (!matched) continue;
      }
      bodyList.push(r);
    }

    if (sortCol >= 0 && sortDir !== 0) {
      const sc = sortCol;
      const sd = sortDir;
      bodyList.sort((ra, rb) => {
        const a = getCellObj(sheet, ra, sc).v;
        const b = getCellObj(sheet, rb, sc).v;
        const na = parseFloat(String(a).replace(/[,$%\s]/g, ''));
        const nb = parseFloat(String(b).replace(/[,$%\s]/g, ''));
        if (Number.isFinite(na) && Number.isFinite(nb) && isPureNumberText(a) && isPureNumberText(b)) {
          return (na - nb) * sd;
        }
        return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }) * sd;
      });
    }

    return { frozenList, bodyList };
  }

  function getVisibleRowIndices(sheet) {
    const { frozenList, bodyList } = computeVisibleRowsSplit(sheet);
    return frozenList.concat(bodyList);
  }

  /* ---------- Merged Cells Map Builder ---------- */
  function buildMergeMaps(sh, visCols) {
    cachedMergeMaster = new Map();
    cachedMergeSlave = new Set();
    cachedMergeLookup = new Map();
    if (!sh || !Array.isArray(sh.merges) || !sh.merges.length) return;

    const visColSet = new Set(visCols);
    const frozenR = sh.frozenRows || 0;
    const frozenC = sh.frozenCols || 0;
    const isReordered = Boolean(filterQuery.trim() || columnFilters.size > 0 || sortCol >= 0);
    const hiddenRSet = sh.hiddenRows && sh.hiddenRows.length ? new Set(sh.hiddenRows) : null;

    for (const mg of sh.merges) {
      const inFrozen = mg.r2 < frozenR;
      if (isReordered && !inFrozen && mg.r2 > mg.r1) continue; // Multi-row body merge skipped during sort/filter view
      // Compute visible columns spanned
      const spannedCols = [];
      for (let c = mg.c1; c <= mg.c2; c++) {
        if (visColSet.has(c)) spannedCols.push(c);
      }
      if (!spannedCols.length) continue;

      const spannedRows = [];
      for (let r = mg.r1; r <= mg.r2; r++) {
        if (!hiddenRSet || !hiddenRSet.has(r)) spannedRows.push(r);
      }
      if (!spannedRows.length) continue;
      if (spannedCols.length === 1 && spannedRows.length === 1) continue;

      const mr = spannedRows[0];
      const mc = spannedCols[0];
      const lastC = spannedCols[spannedCols.length - 1];
      const crossesFreezeCol = frozenC > 0 && mc < frozenC && lastC >= frozenC;
      const entry = {
        r1: mg.r1, c1: mg.c1, r2: mg.r2, c2: mg.c2,
        rowSpan: spannedRows.length,
        colSpan: spannedCols.length,
        crossesFreezeCol
      };
      cachedMergeMaster.set(`${mr},${mc}`, entry);
      for (const r of spannedRows) {
        for (const c of spannedCols) {
          const key = `${r},${c}`;
          cachedMergeLookup.set(key, entry);
          if (r !== mr || c !== mc) cachedMergeSlave.add(key);
        }
      }
    }
  }

  function toggleMergeSelection() {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    const { r1, r2, c1, c2 } = getSelectionRect();
    sh.merges = Array.isArray(sh.merges) ? sh.merges : [];
    // Check if selection overlaps any existing merge -> unmerge those
    const overlapping = sh.merges.filter((mg) => !(mg.r2 < r1 || mg.r1 > r2 || mg.c2 < c1 || mg.c1 > c2));
    if (overlapping.length) {
      pushUndo();
      sh.merges = sh.merges.filter((mg) => mg.r2 < r1 || mg.r1 > r2 || mg.c2 < c1 || mg.c1 > c2);
      emitChange();
      renderGrid(true);
      if (opts.onToast) opts.onToast('Unmerged cells', 'info');
      return;
    }
    if (r1 === r2 && c1 === c2) {
      if (opts.onToast) opts.onToast('Select 2 or more cells to merge', 'info');
      return;
    }
    pushUndo();
    sh.merges.push({ r1, c1, r2, c2 });
    emitChange();
    renderGrid(true);
    if (opts.onToast) opts.onToast(`Merged ${colLabel(c1)}${r1 + 1}:${colLabel(c2)}${r2 + 1}`, 'info');
  }

  /* ---------- Theme-Adaptive Cell Colors ---------- */
  function parseHexRgb(hex) {
    const s = String(hex || '').trim();
    let m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(s);
    if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
    m = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
    if (m) return [parseInt(m[1] + m[1], 16), parseInt(m[2] + m[2], 16), parseInt(m[3] + m[3], 16)];
    return null;
  }

  function relLuminance(rgb) {
    const ch = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }

  function contrastRatioRgb(rgb1, rgb2) {
    const l1 = relLuminance(rgb1);
    const l2 = relLuminance(rgb2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function autoContrastFg(bgHex) {
    const rgb = parseHexRgb(bgHex);
    if (!rgb) return '';
    const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    return lum > 0.58 ? '#111827' : '#ffffff';
  }

  function adaptFgForDarkSurface(fgHex) {
    const rgb = parseHexRgb(fgHex);
    if (!rgb) return fgHex || '';
    const lum = relLuminance(rgb);
    if (lum >= 0.26) return fgHex;
    const [h, s] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    if (s < 0.24) return '';
    return `hsl(${Math.round(h)}, ${Math.min(90, Math.round(s * 100))}%, 76%)`;
  }

  function adaptFgForLightSurface(fgHex) {
    const rgb = parseHexRgb(fgHex);
    if (!rgb) return fgHex || '';
    const lum = relLuminance(rgb);
    if (lum <= 0.72) return fgHex;
    const [h, s] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    if (s < 0.24) return '';
    return `hsl(${Math.round(h)}, ${Math.min(90, Math.round(s * 100))}%, 34%)`;
  }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    let r, g, b;
    if (s === 0) {
      r = g = b = l;
    } else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      const hue2rgb = (t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };
      r = hue2rgb(h + 1 / 3);
      g = hue2rgb(h);
      b = hue2rgb(h - 1 / 3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }

  function blendOpaqueHex(baseRgb, overlayRgb, alpha) {
    const a = Math.max(0, Math.min(1, alpha));
    const mix = (b, o) => Math.max(0, Math.min(255, Math.round(b * (1 - a) + o * a))).toString(16).padStart(2, '0');
    return `#${mix(baseRgb[0], overlayRgb[0])}${mix(baseRgb[1], overlayRgb[1])}${mix(baseRgb[2], overlayRgb[2])}`;
  }

  function resolveThemeCellColors(rawBg, rawFg, isDark) {
    const bgRgb = parseHexRgb(rawBg);
    let bg = rawBg || '';
    let fg = rawFg || '';

    if (bgRgb) {
      const bgLum = relLuminance(bgRgb);
      const chroma = (Math.max(bgRgb[0], bgRgb[1], bgRgb[2]) - Math.min(bgRgb[0], bgRgb[1], bgRgb[2])) / 255;

      // In Dark Mode, pre-blend near-white neutral fills AND bright pastel fills onto opaque #141821
      // so sticky frozen rows/columns ALWAYS stay 100% opaque (zero bleed-through while scrolling!).
      if (isDark && bgLum > 0.70) {
        const darkCanvas = [20, 24, 33]; // #141821
        if (chroma < 0.10) {
          bg = bgLum > 0.985 ? '' : bgLum > 0.88 ? '#1e2430' : '#27303f';
          fg = fg ? adaptFgForDarkSurface(fg) : '';
          return { bg, fg };
        }
        // Chromatic pastel (e.g. #dbeafe blue, #fee2e2 red, #fef3c7 yellow, #dcfce7 green, #ffedd5 orange)
        const [bh, bs] = rgbToHsl(bgRgb[0], bgRgb[1], bgRgb[2]);
        const sat = Math.min(0.82, Math.max(0.48, bs));
        const tintRgb = hslToRgb(bh, sat, 0.54);
        bg = blendOpaqueHex(darkCanvas, tintRgb, 0.24);
        if (fg) {
          const fgRgb = parseHexRgb(fg);
          if (fgRgb) {
            const [fh, fs] = rgbToHsl(fgRgb[0], fgRgb[1], fgRgb[2]);
            fg = fs < 0.20 ? '#e6ebf5' : `hsl(${Math.round(fh)}, ${Math.min(92, Math.max(60, Math.round(fs * 100)))}%, 78%)`;
          }
        } else {
          fg = `hsl(${Math.round(bh)}, 82%, 82%)`;
        }
        return { bg, fg };
      }

      const fgRgb = parseHexRgb(fg);
      if (!fgRgb || contrastRatioRgb(bgRgb, fgRgb) < 4.2) {
        fg = autoContrastFg(bg);
      }
      return { bg, fg };
    }

    if (fg) {
      fg = isDark ? adaptFgForDarkSurface(fg) : adaptFgForLightSurface(fg);
    }
    return { bg, fg };
  }

  /* ---------- Status Column Detection (Strict so wide prose notes columns never get truncated!) ---------- */
  function detectStatusColumns(sh) {
    const out = new Set(Array.isArray(sh.statusCols) ? sh.statusCols : []);
    const disabled = new Set(Array.isArray(sh.disabledStatusCols) ? sh.disabledStatusCols : []);
    const row0 = (sh.rows && sh.rows[0]) || [];
    let foundHeaderMatch = false;
    for (let c = 0; c < sh.colWidths.length; c++) {
      if (disabled.has(c)) continue;
      const raw = row0[c];
      const txt = String(typeof raw === 'object' && raw ? (raw.v ?? '') : (raw ?? '')).trim();
      if (txt.length <= 20 && /^(?:[\w\s/-]{0,12}\s)?status$/i.test(txt)) {
        // Verify sampled values are short status tokens, NOT long multi-word sentences!
        const lens = [];
        const lim = Math.min(sh.rows.length, 40);
        for (let r = 1; r < lim; r++) {
          const v = getCellObj(sh, r, c).v.trim();
          if (v) lens.push(v.length);
        }
        lens.sort((a, b) => a - b);
        const medianLen = lens.length ? lens[Math.floor(lens.length / 2)] : 0;
        if (medianLen <= 24) {
          out.add(c);
          foundHeaderMatch = true;
        }
      }
    }

    if (!foundHeaderMatch && sh.rows.length > 2) {
      const hits = new Map();
      const totals = new Map();
      const maxC = Math.min(sh.colWidths.length, 12);
      const step = sh.rows.length > 3000 ? Math.floor(sh.rows.length / 2000) : 1;
      for (let r = 0; r < sh.rows.length; r += step) {
        const row = sh.rows[r];
        if (!row) continue;
        for (let c = 0; c < maxC; c++) {
          if (disabled.has(c)) continue;
          const raw = row[c];
          if (!raw) continue;
          const v = String(typeof raw === 'object' ? (raw.v ?? '') : raw).trim().toLowerCase();
          if (!v) continue;
          totals.set(c, (totals.get(c) || 0) + 1);
          if (KNOWN_STATUS_KEYS.has(v)) hits.set(c, (hits.get(c) || 0) + 1);
        }
      }
      hits.forEach((cnt, colIdx) => {
        const tot = totals.get(colIdx) || 1;
        if (cnt >= 3 && cnt / tot >= 0.35) out.add(colIdx);
      });
    }

    disabled.forEach((c) => out.delete(c));
    return out;
  }

  function isStatusEligibleRow(sh, r) {
    if (r === 0) {
      const row0 = sh.rows[0] || [];
      for (let c = 0; c < row0.length; c++) {
        const raw = row0[c];
        const txt = String(typeof raw === 'object' && raw ? (raw.v ?? '') : (raw ?? '')).trim();
        if (/\bstatus\b/i.test(txt)) return false;
      }
    }
    const row = sh.rows[r] || [];
    const c0 = String(typeof row[0] === 'object' && row[0] ? (row[0].v ?? '') : (row[0] ?? '')).trim();
    const c1 = String(typeof row[1] === 'object' && row[1] ? (row[1].v ?? '') : (row[1] ?? '')).trim();
    const c2 = String(typeof row[2] === 'object' && row[2] ? (row[2].v ?? '') : (row[2] ?? '')).trim();
    if (c1.toUpperCase() === 'BETA UPDATE') return false;
    const dateRe = /^(?:\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})(?:\s*[-—].*)?$/;
    if ((dateRe.test(c0) && !c1 && !c2) || (dateRe.test(c1) && !c0 && !c2)) return false;
    if (!c0 && !c2 && /^(?:beta|legacy|ui|master|spring):?$/i.test(c1)) return false;
    return true;
  }

  function rowHasAnyText(sh, r, skipCol) {
    const row = sh.rows[r];
    if (!row) return false;
    const lim = Math.min(row.length, 10);
    for (let c = 0; c < lim; c++) {
      if (c === skipCol) continue;
      const raw = row[c];
      if (!raw) continue;
      const v = String(typeof raw === 'object' ? (raw.v ?? '') : raw).trim();
      if (v) return true;
    }
    return false;
  }

  function resolveStatusColors(val, cellBg, cellFg) {
    const low = String(val || '').trim().toLowerCase();
    const match = STATUS_DROPDOWN_OPTIONS.find((o) => o.value.toLowerCase() === low);
    if (match) return { bg: match.bg, fg: match.fg };
    if (low.startsWith('working')) return { bg: '#b6d7a8', fg: '#14532d' };
    if (low.includes('not working') || low.includes('fail')) return { bg: '#fecaca', fg: '#7f1d1d' };
    if (low.includes('already')) return { bg: '#a4c2f4', fg: '#1e3a8a' };
    if (low.includes('sql')) return { bg: '#e0e7ff', fg: '#3730a3' };
    if (low.includes('pending')) return { bg: '#fff2cc', fg: '#78350f' };
    if (cellBg) return { bg: cellBg, fg: cellFg || autoContrastFg(cellBg) };
    return { bg: 'var(--bg-subtle)', fg: 'var(--fg-primary)' };
  }

  function toggleStatusColumn(colIdx) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    pushUndo();
    const isCurrently = cachedStatusCols.has(colIdx);
    sh.statusCols = Array.isArray(sh.statusCols) ? sh.statusCols.filter((c) => c !== colIdx) : [];
    sh.disabledStatusCols = Array.isArray(sh.disabledStatusCols) ? sh.disabledStatusCols.filter((c) => c !== colIdx) : [];
    if (isCurrently) sh.disabledStatusCols.push(colIdx);
    else sh.statusCols.push(colIdx);
    emitChange();
    renderGrid(true);
    if (opts.onToast) {
      opts.onToast(isCurrently ? `Disabled Status dropdown on column ${colLabel(colIdx)}` : `Enabled Status dropdown on column ${colLabel(colIdx)}`, 'info');
    }
  }

  function openStatusDropdown(anchorEl, r, c) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    const curCell = getCellObj(sh, r, c);
    const curVal = curCell.v.trim();
    const options = STATUS_DROPDOWN_OPTIONS.map((o) => ({ ...o }));
    const seen = new Set(options.map((o) => o.value.toLowerCase()));
    const scanStart = Math.max(0, sh.rows.length - 500);
    for (let ri = scanStart; ri < sh.rows.length; ri++) {
      if (ri === 0) continue;
      const v = getCellObj(sh, ri, c).v.trim();
      if (!v || v.length > 36) continue;
      const low = v.toLowerCase();
      if (!seen.has(low) && options.length < 16) {
        seen.add(low);
        const col = resolveStatusColors(v, getCellObj(sh, ri, c).bg, getCellObj(sh, ri, c).fg);
        options.push({ value: v, bg: col.bg, fg: col.fg });
      }
    }

    const html = `
      <div class="popover-title">Status</div>
      <div class="xls-status-pop-list">
        ${options
          .map((opt) => {
            const active = curVal.toLowerCase() === opt.value.toLowerCase();
            return `<button type="button" class="popover-menu-item xls-status-opt${active ? ' active' : ''}" data-st-val="${esc(opt.value)}" data-st-bg="${esc(opt.bg)}" data-st-fg="${esc(opt.fg)}">
              <span class="xls-status-chip" style="background:${esc(opt.bg)};color:${esc(opt.fg)}">${esc(opt.value)}</span>
              ${active ? '<span class="shortcut">✓</span>' : ''}
            </button>`;
          })
          .join('')}
      </div>
      <div class="popover-divider"></div>
      <button type="button" class="popover-menu-item" data-st-act="custom"><span>Type custom value…</span></button>
      ${curVal ? '<button type="button" class="popover-menu-item" data-st-act="clear"><span>Clear status</span></button>' : ''}
    `;

    Glyph.UI.openPopover(anchorEl, html, (pop, close) => {
      pop.addEventListener('click', (ev) => {
        const optBtn = ev.target.closest('[data-st-val]');
        if (optBtn) {
          const nextVal = optBtn.dataset.stVal;
          const nextBg = optBtn.dataset.stBg || '';
          const nextFg = optBtn.dataset.stFg || '';
          close();
          pushUndo();
          const cell = getCellObj(sh, r, c);
          cell.f = '';
          cell.v = nextVal;
          if (nextBg && nextBg.startsWith('#')) {
            cell.bg = nextBg;
            cell.fg = nextFg;
          }
          writeCellObj(sh, r, c, cell);
          selAnchor = { r, c };
          selFocus = { r, c };
          selMode = 'cell';
          emitChange();
          renderBodyRowsOnly(true);
          syncToolbarState();
          return;
        }
        const actBtn = ev.target.closest('[data-st-act]');
        if (!actBtn) return;
        const act = actBtn.dataset.stAct;
        close();
        if (act === 'custom') startEditCell(r, c);
        else if (act === 'clear') {
          pushUndo();
          const cell = getCellObj(sh, r, c);
          cell.v = '';
          cell.f = '';
          writeCellObj(sh, r, c, cell);
          emitChange();
          renderBodyRowsOnly(true);
          syncToolbarState();
        }
      });
    });
  }

  /* ---------- Google Sheets Per-Column AutoFilter Dropdown ---------- */
  function openColumnFilterPopover(anchorEl, colIdx) {
    const sh = currentSheet();
    const headerRow = Math.max(0, getFilterHeaderRow(sh));
    const startRow = Math.max(headerRow + 1, sh.frozenRows || 0);
    const hiddenR = sh.hiddenRows && sh.hiddenRows.length ? new Set(sh.hiddenRows) : null;

    // Gather unique values + counts in this column (respecting OTHER active column filters, just like Google Sheets!)
    const valueCounts = new Map();
    for (let r = startRow; r < sh.rows.length; r++) {
      if (hiddenR && hiddenR.has(r)) continue;
      let passOthers = true;
      for (const [fc, allowedSet] of columnFilters.entries()) {
        if (fc === colIdx) continue;
        const otherVal = formatDisplayValue(getCellObj(sh, r, fc).v, getCellObj(sh, r, fc).fmt).trim();
        if (!allowedSet.has(otherVal)) { passOthers = false; break; }
      }
      if (!passOthers) continue;
      const cell = getCellObj(sh, r, colIdx);
      const val = formatDisplayValue(cell.v, cell.fmt).trim();
      valueCounts.set(val, (valueCounts.get(val) || 0) + 1);
    }

    const entries = [...valueCounts.entries()].sort((a, b) => {
      if (a[0] === '') return 1;
      if (b[0] === '') return -1;
      return a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' });
    });

    const curAllowed = columnFilters.has(colIdx) ? new Set(columnFilters.get(colIdx)) : new Set(entries.map((e) => e[0]));
    const hdrTitle = getCellObj(sh, headerRow, colIdx).v.trim() || `Column ${colLabel(colIdx)}`;

    const html = `
      <div class="xls-cf-pop">
        <div class="popover-title" title="${esc(hdrTitle)}">Filter: ${esc(hdrTitle.slice(0, 28))}</div>
        <button type="button" class="popover-menu-item" data-cf-sort="1"><span>Sort A → Z${sortCol === colIdx && sortDir === 1 ? ' ✓' : ''}</span></button>
        <button type="button" class="popover-menu-item" data-cf-sort="-1"><span>Sort Z → A${sortCol === colIdx && sortDir === -1 ? ' ✓' : ''}</span></button>
        <div class="popover-divider"></div>
        <div class="xls-cf-tools">
          <input type="text" class="xls-cf-search" id="xls-cf-search" placeholder="Search values…">
          <div class="xls-cf-quick">
            <button type="button" class="xls-cf-link" data-cf-all="1">Select all (${entries.length})</button>
            <span>·</span>
            <button type="button" class="xls-cf-link" data-cf-clear="1">Clear</button>
          </div>
        </div>
        <div class="xls-cf-list" id="xls-cf-list">
          ${entries
            .map(([val, cnt], idx) => {
              const checked = curAllowed.has(val);
              const label = val === '' ? '(Blanks)' : val;
              return `<label class="xls-cf-item" data-cf-lbl="${esc(label.toLowerCase())}">
                <input type="checkbox" data-cf-idx="${idx}" ${checked ? 'checked' : ''}>
                <span class="xls-cf-txt" title="${esc(label)}">${esc(label)}</span>
                <span class="xls-cf-cnt">${cnt}</span>
              </label>`;
            })
            .join('')}
        </div>
        <div class="xls-cf-footer">
          <button type="button" class="btn-secondary util-mini-btn" data-cf-cancel="1">Cancel</button>
          <button type="button" class="btn-primary util-mini-btn" data-cf-apply="1">OK</button>
        </div>
      </div>
    `;

    Glyph.UI.openPopover(anchorEl, html, (pop, close) => {
      const searchEl = pop.querySelector('#xls-cf-search');
      const listEl = pop.querySelector('#xls-cf-list');
      const getVisibleCbs = () => [...listEl.querySelectorAll('.xls-cf-item:not(.hide) input[type="checkbox"]')];

      searchEl?.addEventListener('input', () => {
        const q = searchEl.value.trim().toLowerCase();
        listEl.querySelectorAll('.xls-cf-item').forEach((item) => {
          item.classList.toggle('hide', Boolean(q && !item.dataset.cfLbl.includes(q)));
        });
      });

      pop.addEventListener('click', (ev) => {
        const sortBtn = ev.target.closest('[data-cf-sort]');
        if (sortBtn) {
          sortCol = colIdx;
          sortDir = Number(sortBtn.dataset.cfSort);
          close();
          renderGrid(false);
          return;
        }
        if (ev.target.closest('[data-cf-all]')) {
          getVisibleCbs().forEach((cb) => { cb.checked = true; });
          return;
        }
        if (ev.target.closest('[data-cf-clear]')) {
          getVisibleCbs().forEach((cb) => { cb.checked = false; });
          return;
        }
        if (ev.target.closest('[data-cf-cancel]')) {
          close();
          return;
        }
        if (ev.target.closest('[data-cf-apply]')) {
          const selected = new Set();
          listEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
            if (cb.checked) {
              const entry = entries[Number(cb.dataset.cfIdx)];
              if (entry) selected.add(entry[0]);
            }
          });
          if (selected.size === entries.length) columnFilters.delete(colIdx);
          else columnFilters.set(colIdx, selected);
          close();
          renderGrid(false);
        }
      });
    });
  }

  /* ---------- BETA Sheet Previous Date Toggle Controls ---------- */
  function computeBetaDateToggleState(sh) {
    if (!sh || !Glyph.BetaTemplate || typeof Glyph.BetaTemplate.findBetaDateSections !== 'function') {
      return null;
    }
    const { sections, hasHeaderRow0 } = Glyph.BetaTemplate.findBetaDateSections(sh);
    if (!sections || sections.length < 2) return null;
    const latestSec = sections[sections.length - 1];
    const prevSec = sections[sections.length - 2];
    const startData = hasHeaderRow0 ? 1 : 0;
    const hiddenSet = new Set(sh.hiddenRows || []);
    let prevHiddenCount = 0;
    const prevLen = Math.max(1, prevSec.endRow - prevSec.startRow + 1);
    for (let r = prevSec.startRow; r <= prevSec.endRow; r++) {
      if (hiddenSet.has(r)) prevHiddenCount++;
    }
    const prevDateVisible = prevHiddenCount < Math.ceil(prevLen / 2);
    let olderHiddenCount = 0;
    for (let r = startData; r < latestSec.startRow; r++) {
      if (hiddenSet.has(r)) olderHiddenCount++;
    }
    return {
      sections, hasHeaderRow0, startData, latestSec, prevSec,
      prevDateVisible, allPrevVisible: olderHiddenCount === 0, olderHiddenCount
    };
  }

  function shortDateTag(lbl) {
    const s = String(lbl || '').trim();
    const m = s.match(/^(\d{1,2}\/\d{1,2})\/\d{2,4}/);
    if (m) return m[1];
    return s.length > 10 ? s.slice(0, 10) : s;
  }

  function toggleBetaPrevDateAlone() {
    const sh = currentSheet();
    const info = computeBetaDateToggleState(sh);
    if (!info || !info.prevSec) return;
    pushUndo();
    const hiddenSet = new Set(sh.hiddenRows || []);
    const { startRow, endRow, label } = info.prevSec;
    if (info.prevDateVisible) {
      for (let r = startRow; r <= endRow; r++) hiddenSet.add(r);
    } else {
      for (let r = startRow; r <= endRow; r++) hiddenSet.delete(r);
    }
    sh.hiddenRows = [...hiddenSet].sort((a, b) => a - b);
    emitChange();
    renderGrid(true);
    if (!info.prevDateVisible) scrollToRow(workbook.activeSheet, startRow, true);
    if (opts.onToast) {
      opts.onToast(info.prevDateVisible ? `Hidden previous date (${label})` : `Showing previous date (${label})`, 'info');
    }
  }

  function toggleBetaAllPrevDates() {
    const sh = currentSheet();
    const info = computeBetaDateToggleState(sh);
    if (!info) return;
    pushUndo();
    const hiddenSet = new Set(sh.hiddenRows || []);
    const { startData, latestSec, allPrevVisible } = info;
    if (allPrevVisible) {
      for (let r = startData; r < latestSec.startRow; r++) hiddenSet.add(r);
    } else {
      for (let r = startData; r < latestSec.startRow; r++) hiddenSet.delete(r);
    }
    sh.hiddenRows = [...hiddenSet].sort((a, b) => a - b);
    emitChange();
    renderGrid(true);
    if (opts.onToast) {
      opts.onToast(allPrevVisible ? `Hidden all previous dates (showing ${latestSec.label} only)` : 'Showing all previous dates', 'info');
    }
  }

  /* ---------- Styling, Freeze & Hide/Unhide Mutations ---------- */
  function applyStyleToSelection(mutator) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    const { r1, r2, c1, c2 } = getSelectionRect();
    pushUndo();
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const cell = getCellObj(sh, r, c);
        mutator(cell, r, c, { r1, r2, c1, c2 });
        writeCellObj(sh, r, c, cell);
      }
    }
    emitChange();
    renderBodyRowsOnly(true);
    syncToolbarState();
    requestAnimationFrame(applyFrozenRowTops);
  }

  function clearSelectionFormatting() {
    applyStyleToSelection((cell) => {
      cell.bg = ''; cell.fg = ''; cell.b = false; cell.i = false; cell.u = false; cell.s = false;
      cell.fs = 0; cell.align = ''; cell.valign = ''; cell.wrap = ''; cell.border = ''; cell.fmt = '';
    });
  }

  function applyRowPreset(bg, fg) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    const { r1, r2 } = getSelectionRect();
    const cols = sh.colWidths.length;
    pushUndo();
    for (let r = r1; r <= r2; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = getCellObj(sh, r, c);
        cell.bg = bg;
        cell.fg = fg;
        writeCellObj(sh, r, c, cell);
      }
    }
    emitChange();
    renderBodyRowsOnly(true);
    syncToolbarState();
  }

  function applyTableTheme(themeId) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const theme = TABLE_THEMES.find((t) => t.id === themeId) || TABLE_THEMES[0];
    const sh = currentSheet();
    pushUndo();
    sh.tableTheme = theme.id;
    const cols = sh.colWidths.length;
    if (sh.rows.length > 0) {
      for (let c = 0; c < cols; c++) {
        const cell = getCellObj(sh, 0, c);
        cell.bg = theme.headerBg;
        cell.fg = theme.headerFg;
        cell.b = true;
        writeCellObj(sh, 0, c, cell);
      }
    }
    emitChange();
    renderBodyRowsOnly(true);
    syncToolbarState();
    if (opts.onToast) opts.onToast(`Applied "${theme.label}" table theme`, 'success');
  }

  function setFreezeRows(count) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    pushUndo();
    sh.frozenRows = Math.max(0, Math.min(Math.max(0, sh.rows.length - 1), Number(count) || 0));
    emitChange();
    renderGrid(true);
    const visFrozen = cachedFrozenRows.length;
    if (opts.onToast) {
      opts.onToast(sh.frozenRows ? `Frozen top ${visFrozen} row${visFrozen === 1 ? '' : 's'} (up to Row ${sh.frozenRows})` : 'Unfroze rows', 'info');
    }
  }

  function setFreezeCols(count) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    pushUndo();
    sh.frozenCols = Math.max(0, Math.min(Math.max(0, sh.colWidths.length - 1), Number(count) || 0));
    emitChange();
    renderGrid(true);
    const visFrozenC = cachedVisCols.filter((c) => c < sh.frozenCols).length;
    if (opts.onToast) {
      opts.onToast(sh.frozenCols ? `Frozen left ${visFrozenC} col${visFrozenC === 1 ? '' : 's'} (up to Col ${colLabel(sh.frozenCols - 1)})` : 'Unfroze columns', 'info');
    }
  }

  function hideSelectedRows() {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    const { r1, r2 } = getSelectionRect();
    const set = new Set(sh.hiddenRows || []);
    let added = 0;
    for (let r = r1; r <= r2; r++) {
      if (set.size + 1 < sh.rows.length && !set.has(r)) { set.add(r); added++; }
    }
    if (!added) { if (opts.onToast) opts.onToast('Cannot hide all rows in a sheet', 'warning'); return; }
    pushUndo();
    sh.hiddenRows = [...set].sort((a, b) => a - b);
    const vis = getVisibleRowIndices(sh);
    if (vis.length) { selAnchor = { r: vis[0], c: selAnchor.c }; selFocus = { r: vis[0], c: selAnchor.c }; selMode = 'cell'; }
    emitChange();
    renderGrid(true);
    if (opts.onToast) opts.onToast(`Hidden ${added} row${added === 1 ? '' : 's'}`, 'info');
  }

  function unhideRows(specificIndices = null) {
    const sh = currentSheet();
    if (!sh.hiddenRows || !sh.hiddenRows.length) return;
    pushUndo();
    if (Array.isArray(specificIndices)) {
      const rem = new Set(specificIndices);
      sh.hiddenRows = sh.hiddenRows.filter((r) => !rem.has(r));
    } else {
      sh.hiddenRows = [];
    }
    emitChange();
    renderGrid(true);
    if (opts.onToast) opts.onToast('Unhidden rows', 'info');
  }

  function hideSelectedCols() {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    const { c1, c2 } = getSelectionRect();
    const set = new Set(sh.hiddenCols || []);
    let added = 0;
    for (let c = c1; c <= c2; c++) {
      if (set.size + 1 < sh.colWidths.length && !set.has(c)) { set.add(c); added++; }
    }
    if (!added) { if (opts.onToast) opts.onToast('Cannot hide all columns in a sheet', 'warning'); return; }
    pushUndo();
    sh.hiddenCols = [...set].sort((a, b) => a - b);
    const visC = getVisibleColIndices(sh);
    if (visC.length) { selAnchor = { r: selAnchor.r, c: visC[0] }; selFocus = { r: selAnchor.r, c: visC[0] }; selMode = 'cell'; }
    emitChange();
    renderGrid(true);
    if (opts.onToast) opts.onToast(`Hidden ${added} column${added === 1 ? '' : 's'}`, 'info');
  }

  function unhideCols(specificIndices = null) {
    const sh = currentSheet();
    if (!sh.hiddenCols || !sh.hiddenCols.length) return;
    pushUndo();
    if (Array.isArray(specificIndices)) {
      const rem = new Set(specificIndices);
      sh.hiddenCols = sh.hiddenCols.filter((c) => !rem.has(c));
    } else {
      sh.hiddenCols = [];
    }
    emitChange();
    renderGrid(true);
    if (opts.onToast) opts.onToast('Unhidden columns', 'info');
  }

  function autoFitColumn(colIdx) {
    if (isReadOnly) return;
    const sh = currentSheet();
    let maxChars = 6;
    const sampleMax = Math.min(sh.rows.length, 400);
    for (let r = 0; r < sampleMax; r++) {
      const mg = cachedMergeLookup.get(`${r},${colIdx}`);
      if (mg && mg.c2 > mg.c1) continue; // Don't auto-fit col to a full-width merged title banner!
      const cell = getCellObj(sh, r, colIdx);
      const disp = String(formatDisplayValue(cell.v, cell.fmt));
      const longestLine = Math.max(...disp.split('\n').map((l) => l.length));
      if (longestLine > maxChars) maxChars = longestLine;
    }
    pushUndo();
    sh.colWidths[colIdx] = Math.max(64, Math.min(460, Math.round(maxChars * 7.6 + 26)));
    emitChange();
    renderGrid(true);
  }

  /* ---------- Google Sheets Fill Handle Series Engine (Drag-to-Duplicate / Increment!) ---------- */
  function parseNumericToken(rawStr) {
    const s = String(rawStr ?? '').trim();
    if (!s) return null;
    const m = s.match(/^([$€£₹])?(-?\d+(?:\.\d+)?)(%)?$/);
    if (!m) return null;
    const num = Number(m[2]);
    if (!Number.isFinite(num)) return null;
    const dot = m[2].indexOf('.');
    const decimals = dot >= 0 ? m[2].length - dot - 1 : 0;
    return { prefix: m[1] || '', num, suffix: m[3] || '', decimals };
  }

  function formatNumericToken(tok, val) {
    const rounded = tok.decimals > 0 ? val.toFixed(tok.decimals) : String(Math.round(val * 1e9) / 1e9);
    return `${tok.prefix}${rounded}${tok.suffix}`;
  }

  function parsePrefixNumberToken(rawStr) {
    const s = String(rawStr ?? '').trim();
    if (!s) return null;
    // Match trailing integer like "TC-001", "Wave 1", "Phase 2", "Item #05"
    const m = s.match(/^(.*?)(\d+)$/);
    if (!m || !m[1]) return null;
    return { prefix: m[1], num: Number(m[2]), pad: m[2].length };
  }

  function matchCycleList(rawStr, list) {
    const low = String(rawStr || '').trim().toLowerCase();
    const idx = list.findIndex((item) => item.toLowerCase() === low);
    if (idx < 0) return null;
    const isUpper = rawStr === rawStr.toUpperCase();
    const isLower = rawStr === rawStr.toLowerCase();
    return { idx, isUpper, isLower };
  }

  function formatCycleItem(item, meta) {
    if (meta.isUpper) return item.toUpperCase();
    if (meta.isLower) return item.toLowerCase();
    return item;
  }

  /**
   * Generate `targetCount` filled cells from `srcCells` (in progression order).
   * - Single number -> +1 down/right, -1 up/left (or pure duplicate when `forceCopy` / Ctrl held!)
   * - Multi-cell numbers -> linear arithmetic step extrapolation
   * - Prefix+number ("TC-001") -> increments preserving zero-padding
   * - Dates -> +1 day (or multi-cell day interval), preserving original date format
   * - Day/Month/Quarter names -> cycles matching case
   * - Formulas -> relative ref shifting via shiftFormulaRef
   * - Plain text -> cycles/duplicates value & styling
   */
  function generateFillSeries(srcCells, targetCount, reverseDir = false, forceCopy = false, dRowSign = 0, dColSign = 0, sh = null) {
    const n = srcCells.length;
    if (!n || targetCount <= 0) return [];
    const out = [];
    const dirSign = reverseDir ? -1 : 1;

    // 1. Pure copy (Ctrl held) or Formulas (handle per-slot cyclic shifting)
    const hasAnyFormula = srcCells.some((c) => c.f && c.f.startsWith('='));
    if (forceCopy || hasAnyFormula) {
      for (let i = 0; i < targetCount; i++) {
        const srcIdx = reverseDir ? (n - 1 - (i % n)) : (i % n);
        const base = { ...srcCells[srcIdx] };
        const stepDist = reverseDir ? -(i + 1 + (n - 1 - srcIdx)) : (i + n - srcIdx);
        if (base.f && base.f.startsWith('=') && !forceCopy) {
          base.f = shiftFormulaRef(base.f, dRowSign * stepDist, dColSign * stepDist);
          if (sh) {
            const ev = evalCellFormula(sh, base.f, 0);
            if (ev !== null) base.v = ev;
          }
        }
        out.push(base);
      }
      return out;
    }

    // 2. Pure Numeric Sequence (Single number increments by +1/-1; multi-cell extrapolates linear step!)
    const numToks = srcCells.map((c) => parseNumericToken(c.v));
    if (numToks.every(Boolean)) {
      const sameDecor = numToks.every((t) => t.prefix === numToks[0].prefix && t.suffix === numToks[0].suffix);
      if (sameDecor) {
        let step = dirSign;
        if (n >= 2) {
          // Least-squares linear slope (exact for constant steps like 10, 20 -> +10; 5, 5 -> 0!)
          let sumX = 0, sumY = 0, sumXX = 0, sumXY = 0;
          for (let i = 0; i < n; i++) {
            sumX += i; sumY += numToks[i].num; sumXX += i * i; sumXY += i * numToks[i].num;
          }
          const denom = n * sumXX - sumX * sumX;
          const slope = denom ? (n * sumXY - sumX * sumY) / denom : 0;
          step = reverseDir ? -slope : slope;
        }
        const maxDec = Math.max(...numToks.map((t) => t.decimals));
        const anchorTok = { ...numToks[reverseDir ? 0 : n - 1], decimals: maxDec };
        for (let i = 0; i < targetCount; i++) {
          const styleSrc = srcCells[reverseDir ? (n - 1 - (i % n)) : (i % n)];
          const nextVal = anchorTok.num + step * (i + 1);
          out.push({ ...styleSrc, f: '', v: formatNumericToken(anchorTok, nextVal) });
        }
        return out;
      }
    }

    // 3. Date Sequence (Single date -> +1 day / -1 day; multi-cell -> detected day step!)
    const ymds = srcCells.map((c) => parseExcelDateToYmd(c.v));
    if (ymds.every(Boolean)) {
      const toUtcMs = (ymd) => {
        const [y, m, d] = ymd.split('-').map(Number);
        return Date.UTC(y, m - 1, d);
      };
      const msList = ymds.map(toUtcMs);
      let dayStep = dirSign;
      if (n >= 2) {
        const diffDays = Math.round((msList[n - 1] - msList[0]) / (86400000 * (n - 1)));
        dayStep = reverseDir ? -diffDays : diffDays;
      }
      const styleFormat = detectColumnDateStyle(null, 0, srcCells[0].v);
      const anchorMs = msList[reverseDir ? 0 : n - 1];
      for (let i = 0; i < targetCount; i++) {
        const styleSrc = srcCells[reverseDir ? (n - 1 - (i % n)) : (i % n)];
        const dt = new Date(anchorMs + dayStep * (i + 1) * 86400000);
        const ymd = toYmdStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
        out.push({ ...styleSrc, f: '', v: formatYmdWithStyle(ymd, styleFormat) });
      }
      return out;
    }

    // 4. Quarter Cycle (Q1 -> Q2 -> Q3 -> Q4 -> Q1)
    const qMatches = srcCells.map((c) => String(c.v || '').trim().match(/^(Q)([1-4])$/i));
    if (qMatches.every(Boolean)) {
      const step = n >= 2 ? ((Number(qMatches[1][2]) - Number(qMatches[0][2]) + 4) % 4 || 1) : 1;
      const effStep = reverseDir ? -step : step;
      const anchorQ = Number(qMatches[reverseDir ? 0 : n - 1][2]) - 1;
      const qPrefix = qMatches[0][1];
      for (let i = 0; i < targetCount; i++) {
        const styleSrc = srcCells[reverseDir ? (n - 1 - (i % n)) : (i % n)];
        const nextQ = (((anchorQ + effStep * (i + 1)) % 4) + 4) % 4 + 1;
        out.push({ ...styleSrc, f: '', v: `${qPrefix}${nextQ}` });
      }
      return out;
    }

    // 5. Prefix + Trailing Number ("TC-001" -> "TC-002", "Phase 1" -> "Phase 2")
    const prefToks = srcCells.map((c) => parsePrefixNumberToken(c.v));
    if (prefToks.every(Boolean) && prefToks.every((t) => t.prefix === prefToks[0].prefix)) {
      let step = dirSign;
      if (n >= 2) {
        const diff = prefToks[n - 1].num - prefToks[0].num;
        step = Math.round(diff / (n - 1)) * (reverseDir ? -1 : 1);
      }
      const anchor = prefToks[reverseDir ? 0 : n - 1];
      const pad = Math.max(...prefToks.map((t) => t.pad));
      for (let i = 0; i < targetCount; i++) {
        const styleSrc = srcCells[reverseDir ? (n - 1 - (i % n)) : (i % n)];
        const nextN = Math.max(0, anchor.num + step * (i + 1));
        const numStr = pad > 1 ? String(nextN).padStart(pad, '0') : String(nextN);
        out.push({ ...styleSrc, f: '', v: `${anchor.prefix}${numStr}` });
      }
      return out;
    }

    // 6. Days & Months Cycles (Mon -> Tue, Monday -> Tuesday, Jan -> Feb, January -> February)
    for (const cycleList of [DAYS_SHORT, DAYS_FULL, MONTHS_SHORT, MONTHS_FULL]) {
      const matched = srcCells.map((c) => matchCycleList(c.v, cycleList));
      if (matched.every(Boolean)) {
        const len = cycleList.length;
        const step = n >= 2 ? ((matched[1].idx - matched[0].idx + len) % len || 1) : 1;
        const effStep = reverseDir ? -step : step;
        const anchorIdx = matched[reverseDir ? 0 : n - 1].idx;
        for (let i = 0; i < targetCount; i++) {
          const styleSrc = srcCells[reverseDir ? (n - 1 - (i % n)) : (i % n)];
          const nextIdx = (((anchorIdx + effStep * (i + 1)) % len) + len) % len;
          out.push({ ...styleSrc, f: '', v: formatCycleItem(cycleList[nextIdx], matched[0]) });
        }
        return out;
      }
    }

    // 7. Plain text / status / mixed values -> duplicate / cycle values + exact styles!
    for (let i = 0; i < targetCount; i++) {
      const srcIdx = reverseDir ? (n - 1 - (i % n)) : (i % n);
      out.push({ ...srcCells[srcIdx] });
    }
    return out;
  }

  function applyFillDrag(srcRect, targetRect, dir, forceCopy = false) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return false; }
    if (!srcRect || !targetRect || !dir) return false;
    const sh = currentSheet();
    const hiddenR = sh.hiddenRows && sh.hiddenRows.length ? new Set(sh.hiddenRows) : null;
    const hiddenC = sh.hiddenCols && sh.hiddenCols.length ? new Set(sh.hiddenCols) : null;

    let filledCount = 0;
    pushUndo();

    if (dir === 'down' || dir === 'up') {
      const srcRows = [];
      for (let r = srcRect.r1; r <= srcRect.r2; r++) {
        if (!hiddenR || !hiddenR.has(r)) srcRows.push(r);
      }
      const dstRows = [];
      if (dir === 'down') {
        for (let r = srcRect.r2 + 1; r <= targetRect.r2; r++) {
          if (!hiddenR || !hiddenR.has(r)) dstRows.push(r);
        }
      } else {
        for (let r = srcRect.r1 - 1; r >= targetRect.r1; r--) {
          if (!hiddenR || !hiddenR.has(r)) dstRows.push(r);
        }
      }
      if (!srcRows.length || !dstRows.length) return false;

      for (let c = srcRect.c1; c <= srcRect.c2; c++) {
        if (hiddenC && hiddenC.has(c)) continue;
        const srcCells = srcRows.map((r) => getCellObj(sh, r, c));
        const generated = generateFillSeries(srcCells, dstRows.length, dir === 'up', forceCopy, 1, 0, sh);
        for (let i = 0; i < dstRows.length; i++) {
          writeCellObj(sh, dstRows[i], c, generated[i]);
          filledCount++;
        }
      }
    } else {
      const srcCols = [];
      for (let c = srcRect.c1; c <= srcRect.c2; c++) {
        if (!hiddenC || !hiddenC.has(c)) srcCols.push(c);
      }
      const dstCols = [];
      if (dir === 'right') {
        for (let c = srcRect.c2 + 1; c <= targetRect.c2; c++) {
          if (!hiddenC || !hiddenC.has(c)) dstCols.push(c);
        }
      } else {
        for (let c = srcRect.c1 - 1; c >= targetRect.c1; c--) {
          if (!hiddenC || !hiddenC.has(c)) dstCols.push(c);
        }
      }
      if (!srcCols.length || !dstCols.length) return false;

      for (let r = srcRect.r1; r <= srcRect.r2; r++) {
        if (hiddenR && hiddenR.has(r)) continue;
        const srcCells = srcCols.map((c) => getCellObj(sh, r, c));
        const generated = generateFillSeries(srcCells, dstCols.length, dir === 'left', forceCopy, 0, 1, sh);
        for (let i = 0; i < dstCols.length; i++) {
          writeCellObj(sh, r, dstCols[i], generated[i]);
          filledCount++;
        }
      }
    }

    if (!filledCount) return false;
    selAnchor = { r: targetRect.r1, c: targetRect.c1 };
    selFocus = { r: targetRect.r2, c: targetRect.c2 };
    selMode = 'cell';
    emitChange();
    renderBodyRowsOnly(true);
    syncToolbarState();
    return true;
  }

  function autoFillDownFromHandle() {
    if (isReadOnly) return;
    const sh = currentSheet();
    const src = getSelectionRect();
    // Look at immediately left column (or right column if col 0) for contiguous populated rows
    const refCol = src.c1 > 0 ? src.c1 - 1 : (src.c2 + 1 < sh.colWidths.length ? src.c2 + 1 : -1);
    if (refCol < 0) return;
    let endR = src.r2;
    for (let r = src.r2 + 1; r < sh.rows.length; r++) {
      if (getCellObj(sh, r, refCol).v.trim() !== '') endR = r;
      else break;
    }
    if (endR <= src.r2) return;
    applyFillDrag(src, { r1: src.r1, r2: endR, c1: src.c1, c2: src.c2 }, 'down', false);
  }

  /* ---------- Copy / Cut / Paste Multi-Cell TSV + Rich Styles & Ctrl+D Fill Down ---------- */
  function escapeTsvCell(val) {
    const s = String(val ?? '');
    if (/["\t\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function shiftFormulaRef(formula, dRow, dCol) {
    if (!formula || !formula.startsWith('=') || (!dRow && !dCol)) return formula;
    return formula.replace(/(\$?)([A-Z]+)(\$?)(\d+)\b(?!\s*\()/gi, (_m, cAbs, colL, rAbs, rowN) => {
      const nc = cAbs ? colToIndex(colL) : Math.max(0, colToIndex(colL) + dCol);
      const nr = rAbs ? Number(rowN) : Math.max(1, Number(rowN) + dRow);
      return `${cAbs}${colLabel(nc)}${rAbs}${nr}`;
    });
  }

  function parseTsvGrid(rawText) {
    const text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const trimmed = text.endsWith('\n') ? text.slice(0, -1) : text;
    if (!trimmed) return [];
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (inQuotes) {
        if (ch === '"') {
          if (trimmed[i + 1] === '"') { cell += '"'; i++; }
          else inQuotes = false;
        } else cell += ch;
      } else if (ch === '"' && cell.length === 0) {
        inQuotes = true;
      } else if (ch === '\t') {
        row.push(cell); cell = '';
      } else if (ch === '\n') {
        row.push(cell); rows.push(row); row = []; cell = '';
      } else {
        cell += ch;
      }
    }
    row.push(cell);
    rows.push(row);
    return rows;
  }

  function copySelectionTsv(cut = false) {
    const sh = currentSheet();
    const { r1, r2, c1, c2 } = getSelectionRect();
    const hiddenR = sh.hiddenRows && sh.hiddenRows.length ? new Set(sh.hiddenRows) : null;
    const hiddenC = sh.hiddenCols && sh.hiddenCols.length ? new Set(sh.hiddenCols) : null;
    const lines = [];
    const richRows = [];
    let cellCount = 0;
    for (let r = r1; r <= r2; r++) {
      if (hiddenR && hiddenR.has(r)) continue;
      const vals = [];
      const richRow = [];
      for (let c = c1; c <= c2; c++) {
        if (hiddenC && hiddenC.has(c)) continue;
        const cell = getCellObj(sh, r, c);
        vals.push(escapeTsvCell(cell.f || cell.v));
        richRow.push({ ...cell });
        cellCount++;
      }
      if (vals.length) { lines.push(vals.join('\t')); richRows.push(richRow); }
    }
    if (!lines.length) return;
    const tsv = lines.join('\n');
    internalClipboard = { tsv, rows: richRows };
    if (global.api && global.api.clipboardWrite) {
      Promise.resolve(global.api.clipboardWrite(tsv)).catch(() => {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(tsv).catch(() => {});
    }
    if (typeof opts.onClipboardWrite === 'function') opts.onClipboardWrite(tsv);
    if (cut) clearSelectionValues();
    if (opts.onToast) opts.onToast(`${cut ? 'Cut' : 'Copied'} ${cellCount} cell${cellCount === 1 ? '' : 's'}`, 'info');
  }

  function pasteTsvText(rawText) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const normalizedRaw = String(rawText ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const trimmedNorm = normalizedRaw.endsWith('\n') ? normalizedRaw.slice(0, -1) : normalizedRaw;

    const useRich = Boolean(
      internalClipboard &&
      (internalClipboard.tsv === normalizedRaw || internalClipboard.tsv === trimmedNorm) &&
      Array.isArray(internalClipboard.rows) &&
      internalClipboard.rows.length
    );
    if (!trimmedNorm && !useRich) return;
    const pasteRows = useRich ? internalClipboard.rows : parseTsvGrid(trimmedNorm);
    if (!pasteRows.length) return;

    const sh = currentSheet();
    const { r1, r2, c1, c2 } = getSelectionRect();
    const hiddenR = sh.hiddenRows && sh.hiddenRows.length ? new Set(sh.hiddenRows) : null;
    const hiddenC = sh.hiddenCols && sh.hiddenCols.length ? new Set(sh.hiddenCols) : null;

    const srcH = pasteRows.length;
    const srcW = Math.max(1, ...pasteRows.map((pr) => pr.length));

    const selVisRows = [];
    for (let r = r1; r <= r2; r++) { if (!hiddenR || !hiddenR.has(r)) selVisRows.push(r); }
    const selVisCols = [];
    for (let c = c1; c <= c2; c++) { if (!hiddenC || !hiddenC.has(c)) selVisCols.push(c); }

    const fillSelectionFromSingle = srcH === 1 && srcW === 1 && (selVisRows.length > 1 || selVisCols.length > 1);

    let targetRows;
    let targetCols;
    if (fillSelectionFromSingle) {
      targetRows = selVisRows;
      targetCols = selVisCols;
    } else {
      targetRows = [];
      let curR = r1;
      while (targetRows.length < srcH) {
        if (!hiddenR || !hiddenR.has(curR)) targetRows.push(curR);
        curR++;
      }
      targetCols = [];
      let curC = c1;
      while (targetCols.length < srcW) {
        if (!hiddenC || !hiddenC.has(curC)) targetCols.push(curC);
        curC++;
      }
    }

    pushUndo();
    let pastedCount = 0;
    for (let dr = 0; dr < targetRows.length; dr++) {
      const tr = targetRows[dr];
      const srcRow = pasteRows[fillSelectionFromSingle ? 0 : dr] || [];
      for (let dc = 0; dc < targetCols.length; dc++) {
        const tc = targetCols[dc];
        const srcEntry = srcRow[fillSelectionFromSingle ? 0 : dc];
        if (srcEntry === undefined && !fillSelectionFromSingle) continue;
        if (useRich && srcEntry && typeof srcEntry === 'object') {
          const cloned = { ...srcEntry };
          if (cloned.f && cloned.f.startsWith('=')) {
            const ev = evalCellFormula(sh, cloned.f, 0);
            if (ev !== null) cloned.v = ev;
          }
          writeCellObj(sh, tr, tc, cloned);
        } else {
          const cell = getCellObj(sh, tr, tc);
          const raw = String(srcEntry ?? '');
          if (raw.startsWith('=')) {
            cell.f = raw;
            const ev = evalCellFormula(sh, raw, 0);
            cell.v = ev !== null ? ev : raw;
          } else {
            cell.f = '';
            cell.v = raw;
          }
          writeCellObj(sh, tr, tc, cell);
        }
        pastedCount++;
      }
    }

    selAnchor = { r: targetRows[0], c: targetCols[0] };
    selFocus = { r: targetRows[targetRows.length - 1], c: targetCols[targetCols.length - 1] };
    selMode = 'cell';
    emitChange();
    renderGrid(true);
    if (opts.onToast && pastedCount > 0) opts.onToast(`Pasted ${pastedCount} cell${pastedCount === 1 ? '' : 's'}`, 'info');
  }

  async function pasteFromClipboard(overrideText = null) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const now = Date.now();
    if (now - lastPasteTs < 120) return;
    lastPasteTs = now;

    let txt = typeof overrideText === 'string' && overrideText ? overrideText : '';
    if (!txt && global.api && typeof global.api.clipboardRead === 'function') {
      try {
        const c = await global.api.clipboardRead();
        txt = typeof c === 'string' ? c : (c && c.text) || '';
      } catch {}
    }
    if (!txt && navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      try { txt = await navigator.clipboard.readText(); } catch {}
    }
    if (!txt && internalClipboard && internalClipboard.tsv) txt = internalClipboard.tsv;
    if (txt || (internalClipboard && internalClipboard.rows && internalClipboard.rows.length)) {
      pasteTsvText(txt);
    }
  }

  /* ---------- Google Sheets Ctrl+D (Fill Down) ---------- */
  function fillDownSelection() {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return false; }
    const sh = currentSheet();
    const { r1, r2, c1, c2 } = getSelectionRect();
    const hiddenR = sh.hiddenRows && sh.hiddenRows.length ? new Set(sh.hiddenRows) : null;
    const hiddenC = sh.hiddenCols && sh.hiddenCols.length ? new Set(sh.hiddenCols) : null;

    const selVisRows = [];
    for (let r = r1; r <= r2; r++) { if (!hiddenR || !hiddenR.has(r)) selVisRows.push(r); }
    const selVisCols = [];
    for (let c = c1; c <= c2; c++) { if (!hiddenC || !hiddenC.has(c)) selVisCols.push(c); }
    if (!selVisRows.length || !selVisCols.length) return false;

    let srcRowIdx = -1;
    let targetRows = [];
    if (selVisRows.length >= 2) {
      srcRowIdx = selVisRows[0];
      targetRows = selVisRows.slice(1);
    } else {
      const allVisRows = cachedFrozenRows.concat(cachedBodyRows);
      const pos = allVisRows.indexOf(selVisRows[0]);
      if (pos <= 0) return false;
      srcRowIdx = allVisRows[pos - 1];
      targetRows = [selVisRows[0]];
    }

    pushUndo();
    for (const c of selVisCols) {
      const srcCell = getCellObj(sh, srcRowIdx, c);
      for (const tr of targetRows) {
        const cloned = { ...srcCell };
        if (cloned.f && cloned.f.startsWith('=')) {
          cloned.f = shiftFormulaRef(cloned.f, tr - srcRowIdx, 0);
          const ev = evalCellFormula(sh, cloned.f, 0);
          if (ev !== null) cloned.v = ev;
        }
        writeCellObj(sh, tr, c, cloned);
      }
    }
    emitChange();
    renderBodyRowsOnly(true);
    syncToolbarState();
    if (opts.onToast) opts.onToast(`Filled down ${targetRows.length} row${targetRows.length === 1 ? '' : 's'}`, 'info');
    return true;
  }

  function clearSelectionValues() {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    const { r1, r2, c1, c2 } = getSelectionRect();
    pushUndo();
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const cell = getCellObj(sh, r, c);
        cell.v = '';
        cell.f = '';
        writeCellObj(sh, r, c, cell);
      }
    }
    emitChange();
    renderBodyRowsOnly(true);
    syncToolbarState();
  }

  /* ---------- Row & Column Operations (Merge + RowHeight Aware!) ---------- */
  function shiftRowHeights(rowHeights, at, delta) {
    const next = {};
    if (!rowHeights) return next;
    for (const [k, v] of Object.entries(rowHeights)) {
      const r = Number(k);
      if (delta > 0) next[r >= at ? r + delta : r] = v;
      else if (r < at) next[r] = v;
      else if (r >= at - delta) next[r + delta] = v;
    }
    return next;
  }

  function addRow(atIdx = null, count = 1) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const n = Math.max(1, Math.min(5000, Math.round(Number(count) || 1)));
    const sh = currentSheet();
    pushUndo();
    const cols = sh.colWidths.length;
    const target = atIdx === null ? sh.rows.length : Math.max(0, Math.min(atIdx, sh.rows.length));
    const newRows = Array.from({ length: n }, () => Array.from({ length: cols }, () => null));
    if (target >= sh.rows.length) {
      for (let i = 0; i < newRows.length; i++) sh.rows.push(newRows[i]);
    } else {
      for (let off = 0; off < newRows.length; off += 500) {
        sh.rows.splice(target + off, 0, ...newRows.slice(off, off + 500));
      }
    }
    sh.hiddenRows = (sh.hiddenRows || []).map((hr) => (hr >= target ? hr + n : hr));
    sh.rowHeights = shiftRowHeights(sh.rowHeights, target, n);
    sh.merges = (sh.merges || []).map((mg) => ({
      ...mg,
      r1: mg.r1 >= target ? mg.r1 + n : mg.r1,
      r2: mg.r2 >= target ? mg.r2 + n : mg.r2
    }));
    if (sh.autoFilter) {
      if (sh.autoFilter.r1 >= target) sh.autoFilter.r1 += n;
      if (sh.autoFilter.r2 >= target) sh.autoFilter.r2 += n;
    }
    selAnchor = { r: target, c: selAnchor.c };
    selFocus = { r: target, c: selAnchor.c };
    selMode = 'cell';
    emitChange();
    renderGrid(true);
    scrollToRow(workbook.activeSheet, target, false);
    if (opts.onToast && n > 1) opts.onToast(`Inserted ${n} rows`, 'info');
  }

  function deleteSelectedRows() {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    if (sh.rows.length <= 1) { clearSelectionValues(); return; }
    const { r1, r2 } = getSelectionRect();
    const count = Math.min(r2 - r1 + 1, sh.rows.length - 1);
    if (count <= 0) return;
    pushUndo();
    sh.rows.splice(r1, count);
    sh.hiddenRows = (sh.hiddenRows || [])
      .filter((hr) => hr < r1 || hr >= r1 + count)
      .map((hr) => (hr >= r1 + count ? hr - count : hr));
    sh.rowHeights = shiftRowHeights(sh.rowHeights, r1, -count);
    sh.merges = (sh.merges || [])
      .filter((mg) => mg.r2 < r1 || mg.r1 >= r1 + count)
      .map((mg) => (mg.r1 >= r1 + count ? { ...mg, r1: mg.r1 - count, r2: mg.r2 - count } : mg));
    const vis = getVisibleRowIndices(sh);
    const nextR = vis.find((vr) => vr >= r1) ?? vis[vis.length - 1] ?? 0;
    selAnchor = { r: nextR, c: selAnchor.c };
    selFocus = { r: nextR, c: selAnchor.c };
    selMode = 'cell';
    emitChange();
    renderGrid(true);
    if (opts.onToast) opts.onToast(`Deleted ${count} row${count === 1 ? '' : 's'}`, 'info');
  }

  function addColumn(atIdx = null) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    pushUndo();
    const target = atIdx === null ? sh.colWidths.length : Math.max(0, Math.min(atIdx, sh.colWidths.length));
    sh.colWidths.splice(target, 0, 145);
    sh.hiddenCols = (sh.hiddenCols || []).map((hc) => (hc >= target ? hc + 1 : hc));
    const shiftColAdd = (arr) => (arr || []).map((idx) => (idx >= target ? idx + 1 : idx));
    sh.statusCols = shiftColAdd(sh.statusCols);
    sh.disabledStatusCols = shiftColAdd(sh.disabledStatusCols);
    sh.dateCols = shiftColAdd(sh.dateCols);
    sh.disabledDateCols = shiftColAdd(sh.disabledDateCols);
    sh.merges = (sh.merges || []).map((mg) => ({
      ...mg,
      c1: mg.c1 >= target ? mg.c1 + 1 : mg.c1,
      c2: mg.c2 >= target ? mg.c2 + 1 : mg.c2
    }));
    for (const row of sh.rows) {
      while (row.length < target) row.push(null);
      row.splice(target, 0, null);
    }
    emitChange();
    renderGrid(true);
  }

  function deleteSelectedColumns() {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    const sh = currentSheet();
    if (sh.colWidths.length <= 1) return;
    const { c1, c2 } = getSelectionRect();
    const count = Math.min(c2 - c1 + 1, sh.colWidths.length - 1);
    if (count <= 0) return;
    pushUndo();
    sh.colWidths.splice(c1, count);
    sh.hiddenCols = (sh.hiddenCols || [])
      .filter((hc) => hc < c1 || hc >= c1 + count)
      .map((hc) => (hc >= c1 + count ? hc - count : hc));
    const shiftColDel = (arr) => (arr || [])
      .filter((idx) => idx < c1 || idx >= c1 + count)
      .map((idx) => (idx >= c1 + count ? idx - count : idx));
    sh.statusCols = shiftColDel(sh.statusCols);
    sh.disabledStatusCols = shiftColDel(sh.disabledStatusCols);
    sh.dateCols = shiftColDel(sh.dateCols);
    sh.disabledDateCols = shiftColDel(sh.disabledDateCols);
    sh.merges = (sh.merges || [])
      .filter((mg) => mg.c2 < c1 || mg.c1 >= c1 + count)
      .map((mg) => (mg.c1 >= c1 + count ? { ...mg, c1: mg.c1 - count, c2: mg.c2 - count } : mg));
    for (const row of sh.rows) {
      if (c1 < row.length) row.splice(c1, count);
    }
    const visC = getVisibleColIndices(sh);
    const nextC = visC.find((vc) => vc >= c1) ?? visC[visC.length - 1] ?? 0;
    selAnchor = { r: selAnchor.r, c: nextC };
    selFocus = { r: selAnchor.r, c: nextC };
    selMode = 'cell';
    emitChange();
    renderGrid(true);
    if (opts.onToast) opts.onToast(`Deleted ${count} column${count === 1 ? '' : 's'}`, 'info');
  }

  /* ---------- Sheet Tabs ---------- */
  function addSheet() {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    pushUndo(true);
    const name = `Sheet${workbook.sheets.length + 1}`;
    workbook.sheets.push({
      name,
      colWidths: [140, 160, 160, 160, 160, 160],
      frozenRows: 1,
      frozenCols: 0,
      hiddenRows: [],
      hiddenCols: [],
      merges: [],
      rowHeights: {},
      autoFilter: null,
      tableTheme: 'default',
      rows: [
        [
          { v: 'Column A', bg: '#1b365d', fg: '#ffffff', b: true },
          { v: 'Column B', bg: '#1b365d', fg: '#ffffff', b: true },
          { v: 'Column C', bg: '#1b365d', fg: '#ffffff', b: true },
          { v: 'Column D', bg: '#1b365d', fg: '#ffffff', b: true }
        ],
        ['', '', '', ''],
        ['', '', '', '']
      ]
    });
    switchToSheet(workbook.sheets.length - 1);
    emitChange();
  }

  function switchToSheet(idx) {
    if (!workbook || idx < 0 || idx >= workbook.sheets.length) return;
    workbook.activeSheet = idx;
    filterQuery = '';
    columnFilters.clear();
    sortCol = -1;
    sortDir = 0;
    editingCell = null;
    const sh = currentSheet();
    const visR = getVisibleRowIndices(sh);
    const visC = getVisibleColIndices(sh);
    selAnchor = { r: visR[0] || 0, c: visC[0] || 0 };
    selFocus = { r: visR[0] || 0, c: visC[0] || 0 };
    selMode = 'cell';
    renderGrid(false);
    if (sheetFindOpen && sheetFindQuery) recomputeSheetFind(false);
  }

  function deleteSheet(idx) {
    if (isReadOnly || workbook.sheets.length <= 1) return;
    pushUndo(true);
    workbook.sheets.splice(idx, 1);
    switchToSheet(Math.max(0, Math.min(workbook.activeSheet, workbook.sheets.length - 1)));
    emitChange();
  }

  function renameSheet(idx) {
    if (isReadOnly || !workbook.sheets[idx]) return;
    const curName = workbook.sheets[idx].name;
    const tabBtn = dom.sheetTabs && dom.sheetTabs.querySelector(`.xls-sheet-tab[data-sheet-idx="${idx}"] .xls-sheet-name`);
    if (!tabBtn) return;
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'xls-sheet-rename';
    inp.value = curName;
    tabBtn.replaceWith(inp);
    inp.focus();
    inp.select();
    const finish = () => {
      const val = inp.value.trim().replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
      if (val && val !== curName) {
        pushUndo(true);
        workbook.sheets[idx].name = val;
        emitChange();
      }
      renderSheetTabs();
    };
    inp.addEventListener('blur', finish);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
      else if (e.key === 'Escape') { inp.value = curName; inp.blur(); }
    });
  }

  function toCsv(wb = workbook) {
    const sh = (wb && wb.sheets && wb.sheets[wb.activeSheet || 0]) || currentSheet();
    const csvEsc = (v) => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return (sh.rows || [])
      .map((row) => (row || []).map((c) => csvEsc(typeof c === 'object' && c ? c.v : c)).join(','))
      .join('\n');
  }

  /* ---------- Google Sheets Floating Find-in-Sheet (Ctrl+F) ---------- */
  function openFind() {
    ensureShell();
    sheetFindOpen = true;
    dom.findBar?.classList.remove('hide');
    if (dom.findInput) {
      dom.findInput.focus();
      dom.findInput.select();
    }
    if (sheetFindQuery) recomputeSheetFind(true);
  }

  function closeFind() {
    sheetFindOpen = false;
    sheetFindHits = [];
    sheetFindIdx = -1;
    dom.findBar?.classList.add('hide');
    dom.tbody?.querySelectorAll('.xls-find-hit, .xls-find-cur').forEach((el) => {
      el.classList.remove('xls-find-hit', 'xls-find-cur');
    });
    dom.gridWrap?.focus({ preventScroll: true });
  }

  function paintSheetFindHits() {
    if (!dom.tbody) return;
    dom.tbody.querySelectorAll('.xls-find-hit, .xls-find-cur').forEach((el) => {
      el.classList.remove('xls-find-hit', 'xls-find-cur');
    });
    if (!sheetFindOpen || !sheetFindHits.length) return;
    const hitSet = new Set(sheetFindHits.map((h) => `${h.r},${h.c}`));
    const cur = sheetFindIdx >= 0 ? sheetFindHits[sheetFindIdx] : null;
    const curKey = cur ? `${cur.r},${cur.c}` : '';
    dom.tbody.querySelectorAll('td.xls-td').forEach((td) => {
      const k = `${td.dataset.r},${td.dataset.c}`;
      if (k === curKey) td.classList.add('xls-find-cur');
      else if (hitSet.has(k)) td.classList.add('xls-find-hit');
    });
  }

  function jumpToSheetFindHit(idx) {
    if (!sheetFindHits.length) return;
    sheetFindIdx = ((idx % sheetFindHits.length) + sheetFindHits.length) % sheetFindHits.length;
    const hit = sheetFindHits[sheetFindIdx];
    selAnchor = { r: hit.r, c: hit.c };
    selFocus = { r: hit.r, c: hit.c };
    selMode = 'cell';
    if (dom.findCount) dom.findCount.textContent = `${sheetFindIdx + 1} / ${sheetFindHits.length}`;
    const td = dom.tbody?.querySelector(`td[data-r="${hit.r}"][data-c="${hit.c}"]`);
    if (td) {
      paintSelectionClasses();
      paintSheetFindHits();
      td.scrollIntoView({ block: 'center', inline: 'center' });
    } else {
      const bPos = cachedBodyRows.indexOf(hit.r);
      if (bPos >= 0 && dom.gridWrap) {
        const targetY = cachedBodyOffsets[bPos] || bPos * DEFAULT_ROW_H;
        dom.gridWrap.scrollTop = Math.max(0, targetY - Math.floor(dom.gridWrap.clientHeight / 3));
      }
      renderBodyRowsOnly(true);
      paintSheetFindHits();
      const td2 = dom.tbody?.querySelector(`td[data-r="${hit.r}"][data-c="${hit.c}"]`);
      if (td2) td2.scrollIntoView({ block: 'center', inline: 'center' });
    }
    syncToolbarState();
  }

  function recomputeSheetFind(jump = true) {
    const sh = currentSheet();
    const q = sheetFindQuery.trim().toLowerCase();
    sheetFindHits = [];
    sheetFindIdx = -1;
    if (!q) {
      if (dom.findCount) dom.findCount.textContent = '';
      paintSheetFindHits();
      return;
    }
    const visRows = cachedFrozenRows.concat(cachedBodyRows);
    for (let ri = 0; ri < visRows.length; ri++) {
      const r = visRows[ri];
      for (let ci = 0; ci < cachedVisCols.length; ci++) {
        const c = cachedVisCols[ci];
        if (cachedMergeSlave.has(`${r},${c}`)) continue;
        const cell = getCellObj(sh, r, c);
        const disp = formatDisplayValue(cell.v, cell.fmt);
        if (disp && disp.toLowerCase().includes(q)) {
          sheetFindHits.push({ r, c });
          if (sheetFindHits.length >= 2000) break;
        }
      }
      if (sheetFindHits.length >= 2000) break;
    }
    if (!sheetFindHits.length) {
      if (dom.findCount) dom.findCount.textContent = '0 / 0';
      paintSheetFindHits();
      return;
    }
    if (jump) jumpToSheetFindHit(0);
    else {
      if (dom.findCount) dom.findCount.textContent = `${sheetFindHits.length} found`;
      paintSheetFindHits();
    }
  }

  /* ---------- Live Selection Aggregates (Google Sheets Bottom-Right Calculation Pill!) ---------- */
  function getSelectionStats() {
    const sh = currentSheet();
    const { r1, r2, c1, c2 } = getSelectionRect();
    const hiddenR = sh.hiddenRows && sh.hiddenRows.length ? new Set(sh.hiddenRows) : null;
    const hiddenC = sh.hiddenCols && sh.hiddenCols.length ? new Set(sh.hiddenCols) : null;
    const cellSpan = (r2 - r1 + 1) * (c2 - c1 + 1);
    if (cellSpan <= 1) return null;

    let count = 0;
    let numCount = 0;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    const maxScanR = Math.min(r2, r1 + 4000);
    const maxScanC = Math.min(c2, c1 + 200);
    for (let r = r1; r <= maxScanR; r++) {
      if (hiddenR && hiddenR.has(r)) continue;
      for (let c = c1; c <= maxScanC; c++) {
        if (hiddenC && hiddenC.has(c)) continue;
        if (cachedMergeSlave.has(`${r},${c}`)) continue;
        const cell = getCellObj(sh, r, c);
        const s = cell.v.trim();
        if (!s) continue;
        count++;
        if (isPureNumberText(s)) {
          const n = parseFloat(s.replace(/[$,€£₹%\s,]/g, ''));
          if (Number.isFinite(n)) {
            numCount++;
            sum += n;
            if (n < min) min = n;
            if (n > max) max = n;
          }
        }
      }
    }
    if (!count) return null;
    return {
      count,
      numCount,
      sum,
      avg: numCount ? sum / numCount : 0,
      min: numCount ? min : 0,
      max: numCount ? max : 0
    };
  }

  function fmtAggNum(n) {
    if (!Number.isFinite(n)) return '0';
    return Number.isInteger(n)
      ? n.toLocaleString()
      : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  /* ---------- Inline Cell Editor ---------- */
  function startEditCell(r, c, initialKey = null) {
    if (isReadOnly) { if (opts.onReadOnlyBlocked) opts.onReadOnlyBlocked(); return; }
    // If clicking a slave cell of a merge, edit its master cell
    const mg = cachedMergeLookup.get(`${r},${c}`);
    if (mg) { r = mg.r1; c = mg.c1; }

    const sh = currentSheet();
    const td = dom.tbody && dom.tbody.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
    if (!td) return;
    unmountFillHandle();
    editingCell = { r, c };
    const cell = getCellObj(sh, r, c);
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'xls-cell-editor';
    inp.value = initialKey !== null ? initialKey : (cell.f || cell.v);
    td.innerHTML = '';
    td.classList.add('editing');
    td.appendChild(inp);
    inp.focus();
    if (initialKey === null) inp.select();

    const commit = (moveDir = null) => {
      if (!editingCell) return;
      const val = inp.value;
      editingCell = null;
      const prevRaw = cell.f || cell.v;
      if (val !== prevRaw) {
        pushUndo();
        if (val.startsWith('=')) {
          cell.f = val;
          const ev = evalCellFormula(sh, val, 0);
          cell.v = ev !== null ? ev : val;
        } else {
          cell.f = '';
          cell.v = val;
        }
        writeCellObj(sh, r, c, cell);
        emitChange();
      }
      const visRows = cachedFrozenRows.concat(cachedBodyRows);
      const visCols = cachedVisCols;
      const rIdx = visRows.indexOf(r);
      const cIdx = visCols.indexOf(c);
      selMode = 'cell';
      if (moveDir === 'down') {
        if (rIdx >= 0 && rIdx + 1 < visRows.length) {
          selAnchor = { r: visRows[rIdx + 1], c };
          selFocus = { r: visRows[rIdx + 1], c };
        } else {
          sh.rows.push(Array.from({ length: sh.colWidths.length }, () => null));
          selAnchor = { r: sh.rows.length - 1, c };
          selFocus = { r: sh.rows.length - 1, c };
          renderGrid(true);
          dom.gridWrap?.focus({ preventScroll: true });
          return;
        }
      } else if (moveDir === 'right' && cIdx >= 0 && cIdx + 1 < visCols.length) {
        selAnchor = { r, c: visCols[cIdx + 1] };
        selFocus = { r, c: visCols[cIdx + 1] };
      } else if (moveDir === 'left' && cIdx > 0) {
        selAnchor = { r, c: visCols[cIdx - 1] };
        selFocus = { r, c: visCols[cIdx - 1] };
      }
      renderBodyRowsOnly(true);
      syncToolbarState();
      dom.gridWrap?.focus({ preventScroll: true });
    };

    inp.addEventListener('blur', () => commit(null));
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commit('down'); }
      else if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); commit(e.shiftKey ? 'left' : 'right'); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); editingCell = null; renderBodyRowsOnly(true); }
    });
  }

  /* ---------- Scroll Directly to Specific Row ---------- */
  function scrollToRow(sheetIdx, rowIdx, pulse = true) {
    if (!workbook || !rootEl) return;
    if (typeof sheetIdx === 'number' && sheetIdx >= 0 && sheetIdx < workbook.sheets.length && sheetIdx !== workbook.activeSheet) {
      workbook.activeSheet = sheetIdx;
      filterQuery = '';
      columnFilters.clear();
      sortCol = -1;
      sortDir = 0;
    }
    const sh = currentSheet();
    const clampedRow = Math.max(0, Math.min(Number(rowIdx) || 0, Math.max(0, sh.rows.length - 1)));
    if (sh.hiddenRows && sh.hiddenRows.includes(clampedRow)) {
      sh.hiddenRows = sh.hiddenRows.filter((hr) => hr !== clampedRow);
    }
    const visCols = getVisibleColIndices(sh);
    selAnchor = { r: clampedRow, c: visCols[0] || 0 };
    selFocus = { r: clampedRow, c: visCols[visCols.length - 1] || 0 };
    selMode = 'row';
    if (pulse) {
      highlightRowIdx = clampedRow;
      clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => {
        highlightRowIdx = -1;
        dom.tbody?.querySelectorAll('.xls-row-highlight').forEach((el) => el.classList.remove('xls-row-highlight'));
      }, 3600);
    }
    renderGrid(true);
    requestAnimationFrame(() => {
      const bodyPos = cachedBodyRows.indexOf(clampedRow);
      if (dom.gridWrap && bodyPos >= 0 && cachedBodyRows.length > VIRT_THRESHOLD) {
        const targetTop = Math.max(0, (cachedBodyOffsets[bodyPos] || bodyPos * DEFAULT_ROW_H) - Math.floor(dom.gridWrap.clientHeight / 3));
        dom.gridWrap.scrollTop = targetTop;
        renderBodyRowsOnly(true);
      }
      const tr = dom.tbody && dom.tbody.querySelector(`tr[data-row-idx="${clampedRow}"]`);
      if (tr) tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  /* ---------- Column / Row / Grid Context Menus ---------- */
  function openColumnMenu(anchorOrPos, colIdx) {
    if (isReadOnly) return;
    const sh = currentSheet();
    const colName = colLabel(colIdx);
    const hiddenCCount = (sh.hiddenCols || []).length;
    const html = `
      <div class="popover-title">Column ${colName}</div>
      <button type="button" class="popover-menu-item" data-xcm="sortAsc"><span>Sort sheet A → Z${sortCol === colIdx && sortDir === 1 ? ' ✓' : ''}</span></button>
      <button type="button" class="popover-menu-item" data-xcm="sortDesc"><span>Sort sheet Z → A${sortCol === colIdx && sortDir === -1 ? ' ✓' : ''}</span></button>
      <button type="button" class="popover-menu-item" data-xcm="filterCol"><span>Filter column ${colName}…</span></button>
      ${sortCol >= 0 || columnFilters.size > 0 ? '<button type="button" class="popover-menu-item" data-xcm="sortReset"><span>Reset sort &amp; filters</span></button>' : ''}
      <div class="popover-divider"></div>
      <button type="button" class="popover-menu-item" data-xcm="insLeft"><span>Insert 1 column left</span></button>
      <button type="button" class="popover-menu-item" data-xcm="insRight"><span>Insert 1 column right</span></button>
      <button type="button" class="popover-menu-item" data-xcm="delCol"><span>Delete column ${colName}</span></button>
      <button type="button" class="popover-menu-item" data-xcm="hideCol"><span>Hide column ${colName}</span></button>
      ${hiddenCCount ? `<button type="button" class="popover-menu-item" data-xcm="unhideCols"><span>Unhide all columns (${hiddenCCount})</span></button>` : ''}
      <div class="popover-divider"></div>
      <button type="button" class="popover-menu-item" data-xcm="toggleStatus"><span>${cachedStatusCols.has(colIdx) ? 'Disable' : 'Enable'} Status dropdown</span></button>
      <button type="button" class="popover-menu-item" data-xcm="toggleDate"><span>${cachedDateCols.has(colIdx) ? 'Disable' : 'Enable'} Date picker</span></button>
      <button type="button" class="popover-menu-item" data-xcm="freezeCol"><span>Freeze up to column ${colName}</span></button>
      ${sh.frozenCols > 0 ? '<button type="button" class="popover-menu-item" data-xcm="unfreezeCols"><span>Unfreeze columns</span></button>' : ''}
      <button type="button" class="popover-menu-item" data-xcm="autofit"><span>Auto-fit column width</span></button>
    `;
    Glyph.UI.openPopover(anchorOrPos, html, (pop, close) => {
      pop.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-xcm]');
        if (!b) return;
        const act = b.dataset.xcm;
        close();
        if (act === 'sortAsc') { sortCol = colIdx; sortDir = 1; renderGrid(true); }
        else if (act === 'sortDesc') { sortCol = colIdx; sortDir = -1; renderGrid(true); }
        else if (act === 'filterCol') { openColumnFilterPopover(anchorOrPos, colIdx); }
        else if (act === 'sortReset') { sortCol = -1; sortDir = 0; columnFilters.clear(); filterQuery = ''; renderGrid(true); }
        else if (act === 'insLeft') addColumn(colIdx);
        else if (act === 'insRight') addColumn(colIdx + 1);
        else if (act === 'delCol') { selAnchor = { r: 0, c: colIdx }; selFocus = { r: sh.rows.length - 1, c: colIdx }; deleteSelectedColumns(); }
        else if (act === 'hideCol') { selAnchor = { r: 0, c: colIdx }; selFocus = { r: sh.rows.length - 1, c: colIdx }; hideSelectedCols(); }
        else if (act === 'unhideCols') unhideCols();
        else if (act === 'toggleStatus') toggleStatusColumn(colIdx);
        else if (act === 'toggleDate') toggleDateColumn(colIdx);
        else if (act === 'freezeCol') setFreezeCols(colIdx + 1);
        else if (act === 'unfreezeCols') setFreezeCols(0);
        else if (act === 'autofit') autoFitColumn(colIdx);
      });
    });
  }

  function openGridContextMenu(x, y, targetKind = 'cell') {
    if (isReadOnly) return;
    const sh = currentSheet();
    const { r1, r2, c1, c2 } = getSelectionRect();
    const rowCount = r2 - r1 + 1;
    const colCount = c2 - c1 + 1;
    const hiddenRCount = (sh.hiddenRows || []).length;
    const hiddenCCount = (sh.hiddenCols || []).length;

    if (targetKind === 'col') { openColumnMenu({ x, y }, c1); return; }

    const html = `
      <button type="button" class="popover-menu-item" data-xctx="copy"><span>Copy</span><span class="shortcut">Ctrl+C</span></button>
      <button type="button" class="popover-menu-item" data-xctx="cut"><span>Cut</span><span class="shortcut">Ctrl+X</span></button>
      <button type="button" class="popover-menu-item" data-xctx="paste"><span>Paste</span><span class="shortcut">Ctrl+V</span></button>
      <button type="button" class="popover-menu-item" data-xctx="fillDown"><span>Fill down</span><span class="shortcut">Ctrl+D</span></button>
      ${targetKind !== 'row' ? '<button type="button" class="popover-menu-item" data-xctx="merge"><span>Merge / Unmerge cells</span></button>' : ''}
      ${targetKind !== 'row' ? '<button type="button" class="popover-menu-item" data-xctx="pickDate"><span>Pick date…</span></button>' : ''}
      <div class="popover-divider"></div>
      <button type="button" class="popover-menu-item" data-xctx="insRowAbove"><span>Insert row above</span></button>
      <button type="button" class="popover-menu-item" data-xctx="insRowBelow"><span>Insert row below</span></button>
      <button type="button" class="popover-menu-item" data-xctx="ins100RowsBelow"><span>Insert 100 rows below</span></button>
      <button type="button" class="popover-menu-item" data-xctx="delRow"><span>Delete ${rowCount > 1 ? `${rowCount} rows` : `row ${r1 + 1}`}</span></button>
      <button type="button" class="popover-menu-item" data-xctx="hideRow"><span>Hide ${rowCount > 1 ? `${rowCount} rows` : `row ${r1 + 1}`}</span></button>
      ${hiddenRCount ? `<button type="button" class="popover-menu-item" data-xctx="unhideRows"><span>Unhide all rows (${hiddenRCount})</span></button>` : ''}
      <div class="popover-divider"></div>
      ${targetKind !== 'row' ? `
        <button type="button" class="popover-menu-item" data-xctx="insColLeft"><span>Insert column left</span></button>
        <button type="button" class="popover-menu-item" data-xctx="insColRight"><span>Insert column right</span></button>
        <button type="button" class="popover-menu-item" data-xctx="delCol"><span>Delete ${colCount > 1 ? `${colCount} columns` : `column ${colLabel(c1)}`}</span></button>
        <button type="button" class="popover-menu-item" data-xctx="hideCol"><span>Hide ${colCount > 1 ? `${colCount} columns` : `column ${colLabel(c1)}`}</span></button>
        ${hiddenCCount ? `<button type="button" class="popover-menu-item" data-xctx="unhideCols"><span>Unhide all columns (${hiddenCCount})</span></button>` : ''}
        <div class="popover-divider"></div>
      ` : ''}
      <button type="button" class="popover-menu-item" data-xctx="freezeRow"><span>Freeze up to row ${r2 + 1}</span></button>
      ${sh.frozenRows > 0 ? '<button type="button" class="popover-menu-item" data-xctx="unfreezeRows"><span>Unfreeze rows</span></button>' : ''}
      ${targetKind !== 'row' ? `
        <button type="button" class="popover-menu-item" data-xctx="freezeCol"><span>Freeze up to column ${colLabel(c2)}</span></button>
        ${sh.frozenCols > 0 ? '<button type="button" class="popover-menu-item" data-xctx="unfreezeCols"><span>Unfreeze columns</span></button>' : ''}
      ` : ''}
      <div class="popover-divider"></div>
      <button type="button" class="popover-menu-item" data-xctx="clearVal"><span>Clear values</span><span class="shortcut">Del</span></button>
      <button type="button" class="popover-menu-item" data-xctx="clearFmt"><span>Clear formatting</span></button>
    `;

    Glyph.UI.openPopover({ x, y }, html, (pop, close) => {
      pop.addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-xctx]');
        if (!b) return;
        const act = b.dataset.xctx;
        close();
        if (act === 'copy') copySelectionTsv(false);
        else if (act === 'cut') copySelectionTsv(true);
        else if (act === 'paste') await pasteFromClipboard();
        else if (act === 'fillDown') fillDownSelection();
        else if (act === 'merge') toggleMergeSelection();
        else if (act === 'pickDate') openCellDatePicker(null, r1, c1);
        else if (act === 'insRowAbove') addRow(r1, 1);
        else if (act === 'insRowBelow') addRow(r2 + 1, 1);
        else if (act === 'ins100RowsBelow') addRow(r2 + 1, 100);
        else if (act === 'delRow') deleteSelectedRows();
        else if (act === 'hideRow') hideSelectedRows();
        else if (act === 'unhideRows') unhideRows();
        else if (act === 'insColLeft') addColumn(c1);
        else if (act === 'insColRight') addColumn(c2 + 1);
        else if (act === 'delCol') deleteSelectedColumns();
        else if (act === 'hideCol') hideSelectedCols();
        else if (act === 'unhideCols') unhideCols();
        else if (act === 'freezeRow') setFreezeRows(r2 + 1);
        else if (act === 'unfreezeRows') setFreezeRows(0);
        else if (act === 'freezeCol') setFreezeCols(c2 + 1);
        else if (act === 'unfreezeCols') setFreezeCols(0);
        else if (act === 'clearVal') clearSelectionValues();
        else if (act === 'clearFmt') clearSelectionFormatting();
      });
    });
  }

  /* ---------- Build Static Google Sheets Shell ONCE ---------- */
  function ensureShell() {
    if (!rootEl || shellBuilt) return;
    shellBuilt = true;

    rootEl.innerHTML = `
      <div class="xls-toolbar-shell">
        <div class="xls-toolbar xls-sheets-bar" role="toolbar" aria-label="Spreadsheet tools">
          <div class="xls-tb-grp">
            <button type="button" class="xls-gs-btn" id="xls-btn-undo" title="Undo (Ctrl+Z)">${XIC.undo}</button>
            <button type="button" class="xls-gs-btn" id="xls-btn-redo" title="Redo (Ctrl+Y)">${XIC.redo}</button>
          </div>

          <span class="xls-sep"></span>

          <div class="xls-tb-grp">
            <button type="button" class="xls-gs-btn xls-gs-txt" id="xls-btn-curr" title="Format as currency">$</button>
            <button type="button" class="xls-gs-btn xls-gs-txt" id="xls-btn-pct" title="Format as percent">%</button>
            <button type="button" class="xls-gs-btn xls-gs-dd xls-gs-123" id="xls-btn-fmt" title="More formats"><span>123</span>${XIC.caret}</button>
          </div>

          <span class="xls-sep"></span>

          <div class="xls-tb-grp xls-fs-stepper" title="Font size">
            <button type="button" class="xls-fs-step" id="xls-fs-dec" title="Decrease font size">−</button>
            <button type="button" class="xls-fs-val" id="xls-fs-val" title="Font size">11</button>
            <button type="button" class="xls-fs-step" id="xls-fs-inc" title="Increase font size">+</button>
          </div>

          <span class="xls-sep"></span>

          <div class="xls-tb-grp">
            <button type="button" class="xls-gs-btn" id="xls-btn-bold" title="Bold (Ctrl+B)">${XIC.bold}</button>
            <button type="button" class="xls-gs-btn" id="xls-btn-italic" title="Italic (Ctrl+I)">${XIC.italic}</button>
            <button type="button" class="xls-gs-btn" id="xls-btn-strike" title="Strikethrough">${XIC.strike}</button>
            <button type="button" class="xls-gs-btn" id="xls-btn-under" title="Underline (Ctrl+U)">${XIC.underline}</button>
            <button type="button" class="xls-gs-btn xls-gs-color" id="xls-btn-fg" title="Text color">
              <span class="xls-gs-col-ic">${XIC.textColor}</span>
              <span class="xls-gs-col-bar" id="xls-fg-bar"></span>
            </button>
            <button type="button" class="xls-gs-btn xls-gs-color" id="xls-btn-fill" title="Fill color">
              <span class="xls-gs-col-ic">${XIC.fillBucket}</span>
              <span class="xls-gs-col-bar" id="xls-bg-bar"></span>
            </button>
          </div>

          <span class="xls-sep"></span>

          <div class="xls-tb-grp">
            <button type="button" class="xls-gs-btn xls-gs-dd" id="xls-btn-border" title="Borders">${XIC.bordersAll}${XIC.caret}</button>
            <button type="button" class="xls-gs-btn" id="xls-btn-merge" title="Merge or unmerge cells">${XIC.merge}</button>
            <button type="button" class="xls-gs-btn xls-gs-dd" id="xls-btn-halign" title="Horizontal align"><span id="xls-halign-ic">${XIC.alignLeft}</span>${XIC.caret}</button>
            <button type="button" class="xls-gs-btn xls-gs-dd" id="xls-btn-valign" title="Vertical align"><span id="xls-valign-ic">${XIC.valignMid}</span>${XIC.caret}</button>
            <button type="button" class="xls-gs-btn xls-gs-dd" id="xls-btn-wrap" title="Text wrapping"><span id="xls-wrap-ic">${XIC.wrapOverflow}</span>${XIC.caret}</button>
            <button type="button" class="xls-gs-btn" id="xls-btn-clearfmt" title="Clear formatting">${XIC.clearFmt}</button>
          </div>

          <span class="xls-sep"></span>

          <div class="xls-tb-grp">
            <button type="button" class="xls-gs-btn xls-gs-dd" id="xls-btn-freeze" title="Freeze rows &amp; columns">${XIC.freeze}${XIC.caret}</button>
            <button type="button" class="xls-gs-btn xls-gs-dd" id="xls-btn-hide" title="Hide or show rows &amp; columns">${XIC.eyeOff}${XIC.caret}</button>
            <button type="button" class="xls-gs-btn xls-gs-dd" id="xls-btn-gridops" title="Insert or delete rows &amp; columns">${XIC.gridOps}${XIC.caret}</button>
            <button type="button" class="xls-gs-btn xls-gs-dd" id="xls-btn-palette" title="Row colors &amp; table themes">${XIC.palette}${XIC.caret}</button>
            <button type="button" class="xls-gs-btn" id="xls-btn-filter" title="Filter rows &amp; columns">${XIC.filter}</button>
            <button type="button" class="xls-gs-btn" id="xls-btn-find" title="Find in sheet (Ctrl+F)">${XIC.search}</button>
          </div>

          <div class="xls-filter-wrap hide" id="xls-filter-wrap">
            <input type="text" id="xls-filter-input" class="xls-filter-input" placeholder="Quick filter rows…">
            <button type="button" class="xls-gs-btn hide" id="xls-reset-view" title="Reset filters &amp; sort">${XIC.reset}</button>
          </div>

          <div class="xls-tb-spacer"></div>

          <div class="xls-tb-grp">
            <button type="button" class="xls-beta-toggle-pill hide" id="xls-btn-beta-prev-one" title="Show or hide the immediately previous date alone"></button>
            <button type="button" class="xls-beta-toggle-pill hide" id="xls-btn-beta-prev-all" title="Show or hide all previous dates"></button>
            <button type="button" class="xls-unhide-pill hide" id="xls-btn-unhide-all" title="Show all hidden rows &amp; columns"></button>
          </div>
        </div>
      </div>

      <div class="xls-formula-bar">
        <input type="text" class="xls-cell-ref" id="xls-cell-ref" value="A1" spellcheck="false" title="Name Box — type A1 or B2:D10 and press Enter to jump">
        <span class="xls-fb-sep"></span>
        <span class="xls-fx-tag">fx</span>
        <input type="text" id="xls-fx-input" class="xls-fx-input" placeholder="Enter value or formula (=SUM(B2:B10), =COUNTA(...), =COUNTIF(...))…" spellcheck="false">
      </div>

      <div class="xls-stage">
        <div class="xls-find-bar hide" id="xls-find-bar" role="search">
          <input type="text" class="xls-find-inp" id="xls-find-input" placeholder="Find in sheet…" autocomplete="off">
          <span class="xls-find-cnt" id="xls-find-count"></span>
          <button type="button" class="xls-find-btn" id="xls-find-prev" title="Previous match (Shift+Enter)">▲</button>
          <button type="button" class="xls-find-btn" id="xls-find-next" title="Next match (Enter)">▼</button>
          <button type="button" class="xls-find-btn" id="xls-find-close" title="Close (Esc)">✕</button>
        </div>

        <div class="xls-grid-wrap" id="xls-grid-wrap" tabindex="0">
          <table class="xls-table" id="xls-table">
            <colgroup id="xls-colgroup"></colgroup>
            <thead id="xls-thead"></thead>
            <tbody id="xls-tbody"></tbody>
          </table>
          <div class="xls-add-rows-bar" id="xls-add-rows-bar">
            <button type="button" class="xls-add-rows-btn" id="xls-add-rows-btn">Add</button>
            <input type="number" class="xls-add-rows-inp" id="xls-add-rows-count" min="1" max="5000" value="100" aria-label="Number of rows to add">
            <span class="xls-add-rows-lbl">more rows at bottom</span>
          </div>
        </div>
      </div>

      <div class="xls-sheet-bar">
        <button type="button" class="xls-sheet-add" id="xls-sheet-add" title="Add sheet">+</button>
        <button type="button" class="xls-sheet-menu-btn" id="xls-sheet-menu-btn" title="All sheets">${XIC.menu}</button>
        <div class="xls-sheet-tabs" id="xls-sheet-tabs"></div>
        <div class="xls-sheet-right">
          <button type="button" class="xls-agg-pill hide" id="xls-agg-pill" title="Click to view Sum, Avg, Min, Max, Count"></button>
          <span class="xls-meta-count" id="xls-meta-count"></span>
        </div>
      </div>
    `;

    dom = {
      btnUndo: rootEl.querySelector('#xls-btn-undo'),
      btnRedo: rootEl.querySelector('#xls-btn-redo'),
      btnCurr: rootEl.querySelector('#xls-btn-curr'),
      btnPct: rootEl.querySelector('#xls-btn-pct'),
      btnFmt: rootEl.querySelector('#xls-btn-fmt'),
      fsDec: rootEl.querySelector('#xls-fs-dec'),
      fsVal: rootEl.querySelector('#xls-fs-val'),
      fsInc: rootEl.querySelector('#xls-fs-inc'),
      btnBold: rootEl.querySelector('#xls-btn-bold'),
      btnItalic: rootEl.querySelector('#xls-btn-italic'),
      btnStrike: rootEl.querySelector('#xls-btn-strike'),
      btnUnder: rootEl.querySelector('#xls-btn-under'),
      btnFg: rootEl.querySelector('#xls-btn-fg'),
      fgBar: rootEl.querySelector('#xls-fg-bar'),
      btnFill: rootEl.querySelector('#xls-btn-fill'),
      bgBar: rootEl.querySelector('#xls-bg-bar'),
      btnBorder: rootEl.querySelector('#xls-btn-border'),
      btnMerge: rootEl.querySelector('#xls-btn-merge'),
      btnHalign: rootEl.querySelector('#xls-btn-halign'),
      halignIc: rootEl.querySelector('#xls-halign-ic'),
      btnValign: rootEl.querySelector('#xls-btn-valign'),
      valignIc: rootEl.querySelector('#xls-valign-ic'),
      btnWrap: rootEl.querySelector('#xls-btn-wrap'),
      wrapIc: rootEl.querySelector('#xls-wrap-ic'),
      btnClearFmt: rootEl.querySelector('#xls-btn-clearfmt'),
      btnFreeze: rootEl.querySelector('#xls-btn-freeze'),
      btnHide: rootEl.querySelector('#xls-btn-hide'),
      btnGridOps: rootEl.querySelector('#xls-btn-gridops'),
      btnPalette: rootEl.querySelector('#xls-btn-palette'),
      btnFilter: rootEl.querySelector('#xls-btn-filter'),
      btnFind: rootEl.querySelector('#xls-btn-find'),
      filterWrap: rootEl.querySelector('#xls-filter-wrap'),
      filterInput: rootEl.querySelector('#xls-filter-input'),
      resetView: rootEl.querySelector('#xls-reset-view'),
      btnBetaPrevOne: rootEl.querySelector('#xls-btn-beta-prev-one'),
      btnBetaPrevAll: rootEl.querySelector('#xls-btn-beta-prev-all'),
      btnUnhideAll: rootEl.querySelector('#xls-btn-unhide-all'),
      metaCount: rootEl.querySelector('#xls-meta-count'),
      aggPill: rootEl.querySelector('#xls-agg-pill'),
      cellRef: rootEl.querySelector('#xls-cell-ref'),
      fxInput: rootEl.querySelector('#xls-fx-input'),
      findBar: rootEl.querySelector('#xls-find-bar'),
      findInput: rootEl.querySelector('#xls-find-input'),
      findCount: rootEl.querySelector('#xls-find-count'),
      findPrev: rootEl.querySelector('#xls-find-prev'),
      findNext: rootEl.querySelector('#xls-find-next'),
      findClose: rootEl.querySelector('#xls-find-close'),
      gridWrap: rootEl.querySelector('#xls-grid-wrap'),
      table: rootEl.querySelector('#xls-table'),
      colgroup: rootEl.querySelector('#xls-colgroup'),
      thead: rootEl.querySelector('#xls-thead'),
      tbody: rootEl.querySelector('#xls-tbody'),
      addRowsBar: rootEl.querySelector('#xls-add-rows-bar'),
      addRowsBtn: rootEl.querySelector('#xls-add-rows-btn'),
      addRowsCount: rootEl.querySelector('#xls-add-rows-count'),
      sheetAdd: rootEl.querySelector('#xls-sheet-add'),
      sheetMenuBtn: rootEl.querySelector('#xls-sheet-menu-btn'),
      sheetTabs: rootEl.querySelector('#xls-sheet-tabs')
    };

    bindShellEvents();
    if (typeof ResizeObserver === 'function' && dom.gridWrap) {
      const ro = new ResizeObserver(() => {
        if (cachedFrozenRows.length) requestAnimationFrame(applyFrozenRowTops);
      });
      ro.observe(dom.gridWrap);
    }
  }

  /* ---------- Sticky Frozen Row Top Offsets (Subpixel-accurate at any zoom level!) ---------- */
  function applyFrozenRowTops() {
    if (!dom.table || !dom.tbody) return;
    const sh = currentSheet();
    const frozenR = Math.max(0, Number(sh.frozenRows) || 0);
    if (frozenR <= 0) return;

    const theadRect = dom.thead ? dom.thead.getBoundingClientRect() : null;
    let topPx = theadRect && theadRect.height > 0 ? theadRect.height : 25;
    const frozenTrs = dom.tbody.querySelectorAll('tr.xls-frozen-row');
    frozenTrs.forEach((tr, idx) => {
      tr.classList.toggle('xls-freeze-row-edge', idx === frozenTrs.length - 1);
      const topVal = `${Math.max(0, Math.floor(topPx * 100) / 100)}px`;
      const cells = tr.children;
      for (let i = 0; i < cells.length; i++) {
        cells[i].style.top = topVal;
      }
      const trRect = tr.getBoundingClientRect();
      topPx += trRect && trRect.height > 0 ? trRect.height : (tr.offsetHeight || DEFAULT_ROW_H);
    });
  }

  /* ---------- Compute Sticky Left Offsets for Frozen Columns ---------- */
  function buildFrozenColMap(sh, visCols) {
    const frozenC = Math.max(0, Number(sh.frozenCols) || 0);
    const leftMap = new Map();
    let lastFrozenCol = -1;
    if (frozenC > 0) {
      let leftPx = ROW_HDR_W;
      for (let i = 0; i < visCols.length; i++) {
        const c = visCols[i];
        if (c < frozenC) {
          leftMap.set(c, leftPx);
          lastFrozenCol = c;
          leftPx += Number(sh.colWidths[c]) || 140;
        }
      }
    }
    return { leftMap, lastFrozenCol };
  }

  function buildBodyOffsets(sh, bodyList) {
    const offs = new Array(bodyList.length + 1);
    offs[0] = 0;
    for (let i = 0; i < bodyList.length; i++) {
      offs[i + 1] = offs[i] + getRowHeightPx(sh, bodyList[i]);
    }
    return offs;
  }

  function findBodyIndexAtY(offs, y) {
    let lo = 0;
    let hi = Math.max(0, offs.length - 2);
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (offs[mid + 1] <= y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /* ---------- Build Row HTML Helper (Merge, AutoFilter, RowHeight & Overflow Aware!) ---------- */
  function buildRowHtml(sh, r, vi, prevR, isFrozenHeader, frozenTopPx, themeDef, visCols, frozenColInfo, selRect, filterHdrRow) {
    const hiddenBefore = !filterQuery.trim() && !columnFilters.size && sortCol < 0 && prevR >= -1 ? r - prevR - 1 : 0;
    const isHl = r === highlightRowIdx;
    const { r1, r2, c1, c2 } = selRect;
    const { leftMap, lastFrozenCol } = frozenColInfo;
    const isDark = document.documentElement.dataset.theme !== 'light';
    const rowPx = getRowHeightPx(sh, r);
    const hasCustomH = Boolean(sh.rowHeights && sh.rowHeights[r]);
    const isAfRow = r === filterHdrRow;
    const afMinC = sh.autoFilter ? sh.autoFilter.c1 : 0;
    const afMaxC = sh.autoFilter ? sh.autoFilter.c2 : sh.colWidths.length - 1;

    const cellsParts = [];
    for (let ci = 0; ci < visCols.length; ci++) {
      const c = visCols[ci];
      const cellKey = `${r},${c}`;
      if (cachedMergeSlave.has(cellKey)) continue;

      const mg = cachedMergeMaster.get(cellKey) || null;
      const cell = getCellObj(sh, r, c);
      const effR2 = mg ? mg.r2 : r;
      const effC2 = mg ? mg.c2 : c;
      const inSel = !(effR2 < r1 || r > r2 || effC2 < c1 || c > c2);
      const isActive = r === selAnchor.r && c === selAnchor.c;
      const isFCol = !mg?.crossesFreezeCol && leftMap.has(c);

      const styleBits = [];
      let effectiveBg = cell.bg;
      if (!effectiveBg && !isFrozenHeader && themeDef.stripe && vi % 2 === 1) {
        effectiveBg = themeDef.stripe;
      }
      const adapted = resolveThemeCellColors(effectiveBg, cell.fg, isDark);
      if (adapted.bg) styleBits.push(`background-color:${adapted.bg}`);
      if (adapted.fg) styleBits.push(`color:${adapted.fg}`);
      if (cell.b) styleBits.push('font-weight:700');
      if (cell.i) styleBits.push('font-style:italic');
      if (cell.u && cell.s) styleBits.push('text-decoration:underline line-through');
      else if (cell.u) styleBits.push('text-decoration:underline');
      else if (cell.s) styleBits.push('text-decoration:line-through');
      if (cell.fs) styleBits.push(`font-size:${cell.fs}px`);

      const displayVal = formatDisplayValue(cell.v, cell.fmt);
      const autoRight = !cell.align && displayVal && isPureNumberText(displayVal);
      if (cell.align) styleBits.push(`text-align:${cell.align}`);
      else if (autoRight) styleBits.push('text-align:right');

      if (cell.valign) styleBits.push(`vertical-align:${cell.valign === 'center' ? 'middle' : cell.valign}`);
      if (cell.border === 'all') styleBits.push('box-shadow:inset 0 0 0 1px var(--fg-secondary)');
      else if (cell.border === 'bottom') styleBits.push('border-bottom:1.5px solid var(--fg-primary)');
      else if (cell.border === 'thick-bottom') styleBits.push('border-bottom:2.5px solid var(--fg-primary)');
      else if (cell.border === 'top') styleBits.push('border-top:1.5px solid var(--fg-primary)');

      if (isFCol) styleBits.push(`left:${leftMap.get(c)}px`);
      if (isFrozenHeader && frozenTopPx >= 0) styleBits.push(`top:${frozenTopPx}px`);

      // Google Sheets default text overflow when next cell to right is empty
      let overflowAuto = false;
      if (!cell.wrap && displayVal && !mg && !isAfRow && ci + 1 < visCols.length && !autoRight && cell.align !== 'center' && cell.align !== 'right') {
        const nextCell = getCellObj(sh, r, visCols[ci + 1]);
        if (!nextCell.v && !nextCell.bg) overflowAuto = true;
      }

      const wrapCls = cell.wrap === 'wrap'
        ? ' xls-wrap'
        : cell.wrap === 'overflow' || overflowAuto
          ? ' xls-overflow'
          : '';
      const fColCls = isFCol ? (c === lastFrozenCol ? ' xls-frozen-col xls-freeze-col-edge' : ' xls-frozen-col') : '';
      const stAttr = styleBits.length ? ` style="${styleBits.join(';')}"` : '';
      const spanAttr =
        (mg && mg.colSpan > 1 ? ` colspan="${mg.colSpan}"` : '') +
        (mg && mg.rowSpan > 1 ? ` rowspan="${mg.rowSpan}"` : '');

      const isStatusCell = !isFrozenHeader && !mg && cachedStatusCols.has(c) && isStatusEligibleRow(sh, r);
      const isDtCell = !isStatusCell && !mg && isDateCell(sh, r, c, cell, isFrozenHeader);

      let innerHtml;
      let extraStatusCls = '';
      if (isAfRow && c >= afMinC && c <= afMaxC && !mg) {
        const activeFilter = columnFilters.has(c);
        const sortIcon = sortCol === c ? (sortDir === 1 ? ' ↑' : sortDir === -1 ? ' ↓' : '') : '';
        innerHtml = `<div class="xls-af-cell"><span class="xls-af-txt">${esc(displayVal)}${sortIcon}</span><button type="button" class="xls-af-btn${activeFilter ? ' active' : ''}" data-af-col="${c}" title="Filter &amp; sort column ${colLabel(c)}">${XIC.filterTiny}</button></div>`;
      } else if (isStatusCell && (displayVal || rowHasAnyText(sh, r, c))) {
        extraStatusCls = ' xls-td-status';
        if (displayVal) {
          const pillCol = resolveStatusColors(displayVal, cell.bg, cell.fg);
          innerHtml = `<div class="xls-status-cell" data-status-r="${r}" data-status-c="${c}" title="Click to change status"><span class="xls-status-chip" style="background:${esc(pillCol.bg)};color:${esc(pillCol.fg)}">${esc(displayVal)}</span>${!isReadOnly ? '<span class="xls-status-chev">▾</span>' : ''}</div>`;
        } else {
          innerHtml = `<div class="xls-status-cell is-empty" data-status-r="${r}" data-status-c="${c}" title="Select status">${!isReadOnly ? '<span class="xls-status-ph">Status ▾</span>' : ''}</div>`;
        }
      } else if (isDtCell) {
        extraStatusCls = ' xls-td-date';
        innerHtml = `<div class="xls-date-cell"><span class="xls-date-val">${esc(displayVal)}</span>${!isReadOnly ? `<button type="button" class="xls-date-btn" data-date-r="${r}" data-date-c="${c}" title="Pick date">${XIC.calendar}</button>` : ''}</div>`;
      } else if (mg && mg.crossesFreezeCol) {
        innerHtml = `<span class="xls-merge-sticky-txt">${esc(displayVal)}</span>`;
      } else {
        innerHtml = `<div class="xls-c">${esc(displayVal)}</div>`;
      }

      // Perimeter selection edge classes for crisp single Google Sheets outer frame!
      let selCls = '';
      if (inSel) {
        selCls = isActive ? ' xls-active' : ' xls-sel';
        if (r === r1) selCls += ' xls-sel-t';
        if (effR2 === r2) selCls += ' xls-sel-b';
        if (c === c1) selCls += ' xls-sel-l';
        if (effC2 === c2) selCls += ' xls-sel-r';
      }

      const cls = `xls-td${extraStatusCls}${wrapCls}${fColCls}${mg ? ' xls-merged' : ''}${selCls}${isFrozenHeader ? ' xls-frozen-td' : ''}`;
      cellsParts.push(`<td class="${cls}" data-r="${r}" data-c="${c}"${spanAttr}${stAttr}>${innerHtml}</td>`);
    }

    const rowUnhideChip =
      hiddenBefore > 0
        ? `<button type="button" class="xls-unhide-gap-row" data-unhide-rows="${prevR + 1}:${r - 1}" title="Show ${hiddenBefore} hidden row${hiddenBefore === 1 ? '' : 's'}">⇅</button>`
        : '';

    const rowInSel = r >= r1 && r <= r2;
    const rowFullSel = rowInSel && (selMode === 'row' || selMode === 'all');
    const hdrCls = `xls-row-hdr${rowFullSel ? ' hdr-full-sel' : rowInSel ? ' hdr-in-sel' : ''}`;
    const hdrStyle = isFrozenHeader && frozenTopPx >= 0 ? ` style="top:${frozenTopPx}px"` : '';
    const trStyle = hasCustomH ? ` style="height:${rowPx}px"` : '';

    return `<tr data-row-idx="${r}" class="${isFrozenHeader ? 'xls-frozen-row' : ''}${isHl ? ' xls-row-highlight' : ''}"${trStyle}><th class="${hdrCls}" data-sel-row="${r}"${hdrStyle} title="Select row ${r + 1}">${rowUnhideChip}${r + 1}<span class="xls-row-resizer" data-resize-row="${r}" title="Drag to resize row height"></span></th>${cellsParts.join('')}</tr>`;
  }

  /* ---------- Fill Handle Mounting (Single Node on Selection Bottom-Right!) ---------- */
  function unmountFillHandle() {
    if (fillHandleEl && fillHandleEl.parentElement) {
      fillHandleEl.parentElement.classList.remove('xls-fill-host');
      fillHandleEl.remove();
    }
  }

  function mountFillHandle() {
    unmountFillHandle();
    if (isReadOnly || editingCell || !dom.tbody) return;
    const { r2, c2 } = getSelectionRect();
    let hostR = r2;
    let hostC = c2;
    const mg = cachedMergeLookup.get(`${hostR},${hostC}`);
    if (mg) { hostR = mg.r1; hostC = mg.c1; }
    const td = dom.tbody.querySelector(`td[data-r="${hostR}"][data-c="${hostC}"]`);
    if (!td) return;
    if (!fillHandleEl) {
      fillHandleEl = document.createElement('span');
      fillHandleEl.className = 'xls-fill-handle';
      fillHandleEl.dataset.fillHandle = '1';
      fillHandleEl.title = 'Drag to duplicate or increment series · Double-click to auto-fill down · Hold Ctrl to copy';
    }
    td.classList.add('xls-fill-host');
    td.appendChild(fillHandleEl);
  }

  function clearFillPreviewClasses() {
    for (let i = 0; i < paintedFillPreviewEls.length; i++) {
      paintedFillPreviewEls[i].classList.remove('xls-fp-t', 'xls-fp-b', 'xls-fp-l', 'xls-fp-r', 'xls-fp-in');
    }
    paintedFillPreviewEls.length = 0;
  }

  function paintFillPreviewClasses(targetRect) {
    clearFillPreviewClasses();
    if (!targetRect || !dom.tbody) return;
    const { r1, r2, c1, c2 } = targetRect;
    for (let r = r1; r <= r2; r++) {
      const tr = dom.tbody.querySelector(`tr[data-row-idx="${r}"]`);
      if (!tr) continue;
      for (let c = c1; c <= c2; c++) {
        const td = tr.querySelector(`td[data-c="${c}"]`);
        if (!td) continue;
        td.classList.add('xls-fp-in');
        if (r === r1) td.classList.add('xls-fp-t');
        if (r === r2) td.classList.add('xls-fp-b');
        if (c === c1) td.classList.add('xls-fp-l');
        if (c === c2) td.classList.add('xls-fp-r');
        paintedFillPreviewEls.push(td);
      }
    }
  }

  /* ---------- Fast Variable-Height Virtualized Body Renderer ---------- */
  function renderBodyRowsOnly(force = false) {
    if (!dom.tbody || !workbook) return;
    const sh = currentSheet();
    const visCols = cachedVisCols;
    const frozenList = cachedFrozenRows;
    const bodyList = cachedBodyRows;
    const themeDef = TABLE_THEMES.find((t) => t.id === sh.tableTheme) || TABLE_THEMES[0];
    const frozenColInfo = buildFrozenColMap(sh, visCols);
    const selRect = getSelectionRect();
    const filterHdrRow = getFilterHeaderRow(sh);

    const useVirt = bodyList.length > VIRT_THRESHOLD;
    let start = 0;
    let end = bodyList.length;

    if (useVirt && dom.gridWrap) {
      const scrollTop = dom.gridWrap.scrollTop || 0;
      const viewH = dom.gridWrap.clientHeight || 680;
      const visStart = findBodyIndexAtY(cachedBodyOffsets, scrollTop);
      const visEnd = findBodyIndexAtY(cachedBodyOffsets, scrollTop + viewH) + 4;
      const nextStart = Math.max(0, visStart - VIRT_OVERSCAN);
      const nextEnd = Math.min(bodyList.length, visEnd + VIRT_OVERSCAN);
      if (!force && nextStart >= virtStart && nextEnd <= virtEnd && virtEnd > 0) {
        return; // Inside rendered buffer — zero DOM work!
      }
      start = nextStart;
      end = nextEnd;
    }

    virtStart = start;
    virtEnd = end;

    const parts = [];
    // 1. Frozen rows always mounted at top with pre-estimated sticky `top` offsets
    let estTop = 26;
    for (let i = 0; i < frozenList.length; i++) {
      const r = frozenList[i];
      const prevR = i === 0 ? -1 : frozenList[i - 1];
      parts.push(buildRowHtml(sh, r, i, prevR, true, estTop, themeDef, visCols, frozenColInfo, selRect, filterHdrRow));
      estTop += getRowHeightPx(sh, r);
    }

    // 2. Top variable-height virtual spacer
    if (useVirt && start > 0) {
      const topPad = cachedBodyOffsets[start] || start * DEFAULT_ROW_H;
      parts.push(`<tr class="xls-vpad"><td colspan="${visCols.length + 1}" style="height:${topPad}px"></td></tr>`);
    }

    // 3. Visible scrollable rows
    for (let bi = start; bi < end; bi++) {
      const r = bodyList[bi];
      const prevR = bi === 0 ? (frozenList.length ? frozenList[frozenList.length - 1] : -1) : bodyList[bi - 1];
      parts.push(buildRowHtml(sh, r, frozenList.length + bi, prevR, false, -1, themeDef, visCols, frozenColInfo, selRect, filterHdrRow));
    }

    // 4. Bottom variable-height virtual spacer
    if (useVirt && end < bodyList.length) {
      const totalH = cachedBodyOffsets[bodyList.length] || bodyList.length * DEFAULT_ROW_H;
      const botPad = Math.max(0, totalH - (cachedBodyOffsets[end] || end * DEFAULT_ROW_H));
      parts.push(`<tr class="xls-vpad"><td colspan="${visCols.length + 1}" style="height:${botPad}px"></td></tr>`);
    }

    paintedSelEls = [];
    dom.tbody.innerHTML = parts.join('');
    // Seed paintedSelEls for O(sel) updates on next click/drag!
    dom.tbody.querySelectorAll('td.xls-sel, td.xls-active').forEach((td) => paintedSelEls.push(td));
    mountFillHandle();
    if (frozenList.length) applyFrozenRowTops();
    if (sheetFindOpen && sheetFindHits.length) paintSheetFindHits();
  }

  /* ---------- Render Grid Header + Body + Sheet Tabs ---------- */
  function renderGrid(preserveScroll = true) {
    ensureShell();
    if (!dom.table || !workbook) return;
    const sh = currentSheet();

    const prevScrollTop = preserveScroll && dom.gridWrap ? dom.gridWrap.scrollTop : 0;
    const prevScrollLeft = preserveScroll && dom.gridWrap ? dom.gridWrap.scrollLeft : 0;

    cachedVisCols = getVisibleColIndices(sh);
    cachedStatusCols = detectStatusColumns(sh);
    cachedDateCols = detectDateColumns(sh);
    cachedBetaDates = computeBetaDateToggleState(sh);
    if (dom.addRowsBar) dom.addRowsBar.classList.toggle('hide', isReadOnly);
    const split = computeVisibleRowsSplit(sh);
    cachedFrozenRows = split.frozenList;
    cachedBodyRows = split.bodyList;
    cachedBodyOffsets = buildBodyOffsets(sh, cachedBodyRows);
    buildMergeMaps(sh, cachedVisCols);

    const visCols = cachedVisCols;
    const frozenColInfo = buildFrozenColMap(sh, visCols);
    const { leftMap, lastFrozenCol } = frozenColInfo;
    const { c1, c2 } = getSelectionRect();
    const totalTableWidth = ROW_HDR_W + visCols.reduce((sum, ci) => sum + (Number(sh.colWidths[ci]) || 140), 0);

    dom.table.style.width = `${totalTableWidth}px`;
    dom.colgroup.innerHTML =
      `<col style="width:${ROW_HDR_W}px">` +
      visCols.map((ci) => `<col style="width:${sh.colWidths[ci] || 140}px">`).join('');

    const colHeadersHtml =
      '<th class="xls-corner" title="Select all" data-xls-selall="1"></th>' +
      visCols
        .map((c, idx) => {
          const prevC = idx === 0 ? -1 : visCols[idx - 1];
          const hiddenBefore = c - prevC - 1;
          const isFCol = leftMap.has(c);
          const fCls = isFCol ? (c === lastFrozenCol ? ' xls-frozen-col xls-freeze-col-edge' : ' xls-frozen-col') : '';
          const fStyle = isFCol ? ` style="left:${leftMap.get(c)}px"` : '';
          const inSel = c >= c1 && c <= c2;
          const fullSel = inSel && (selMode === 'col' || selMode === 'all');
          const selCls = fullSel ? ' hdr-full-sel' : inSel ? ' hdr-in-sel' : '';
          const sortTag = sortCol === c ? (sortDir === 1 ? ' ▲' : sortDir === -1 ? ' ▼' : '') : '';
          const unhideChip =
            hiddenBefore > 0
              ? `<button type="button" class="xls-unhide-gap-col" data-unhide-cols="${prevC + 1}:${c - 1}" title="Show ${hiddenBefore} hidden column${hiddenBefore === 1 ? '' : 's'}">⇄</button>`
              : '';
          return `<th class="xls-col-hdr${fCls}${selCls}${sortCol === c ? ' sorted' : ''}" data-sel-col="${c}"${fStyle} title="Click to select column ${colLabel(c)} · Right-click for options">
            ${unhideChip}
            <span class="xls-col-lbl">${colLabel(c)}${sortTag}</span>
            ${!isReadOnly ? `<button type="button" class="xls-col-menu-btn" data-col-menu="${c}" title="Column ${colLabel(c)} options">${XIC.caret}</button>` : ''}
            <span class="xls-col-resizer" data-resize-col="${c}" title="Drag to resize · Double-click to auto-fit"></span>
          </th>`;
        })
        .join('');

    dom.thead.innerHTML = `<tr>${colHeadersHtml}</tr>`;

    virtStart = 0;
    virtEnd = 0;
    renderBodyRowsOnly(true);

    if (dom.gridWrap) {
      dom.gridWrap.scrollTop = prevScrollTop;
      dom.gridWrap.scrollLeft = prevScrollLeft;
    }

    renderSheetTabs();
    syncToolbarState();
    requestAnimationFrame(applyFrozenRowTops);
  }

  function renderSheetTabs() {
    if (!dom.sheetTabs || !workbook) return;
    if (dom.sheetAdd) dom.sheetAdd.classList.toggle('hide', isReadOnly);
    dom.sheetTabs.innerHTML = workbook.sheets
      .map(
        (s, idx) => `
        <div class="xls-sheet-tab${idx === workbook.activeSheet ? ' active' : ''}" data-sheet-idx="${idx}" title="Click to switch · Double-click to rename">
          <span class="xls-sheet-name">${esc(s.name)}</span>
          ${workbook.sheets.length > 1 && !isReadOnly ? `<button type="button" class="xls-sheet-del" data-del-sheet="${idx}" title="Delete sheet">×</button>` : ''}
        </div>`
      )
      .join('');
    const activeTabEl = dom.sheetTabs.querySelector('.xls-sheet-tab.active');
    if (activeTabEl) activeTabEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function syncUndoRedoBtns() {
    if (!dom.btnUndo || !dom.btnRedo) return;
    const h = activeTabId ? getHistory(activeTabId) : { undo: [], redo: [] };
    dom.btnUndo.disabled = isReadOnly || !h.undo.length;
    dom.btnRedo.disabled = isReadOnly || !h.redo.length;
  }

  function syncToolbarState() {
    if (!dom.cellRef || !workbook) return;
    const sh = currentSheet();
    const { r1, r2, c1, c2 } = getSelectionRect();
    let refText;
    if (selMode === 'col') {
      refText = c1 === c2 ? `${colLabel(c1)}:${colLabel(c1)}` : `${colLabel(c1)}:${colLabel(c2)}`;
    } else if (selMode === 'row') {
      refText = r1 === r2 ? `${r1 + 1}:${r1 + 1}` : `${r1 + 1}:${r2 + 1}`;
    } else if (r1 === r2 && c1 === c2) {
      refText = `${colLabel(c1)}${r1 + 1}`;
    } else {
      refText = `${colLabel(c1)}${r1 + 1}:${colLabel(c2)}${r2 + 1}`;
    }
    if (document.activeElement !== dom.cellRef) dom.cellRef.value = refText;

    const cell = getCellObj(sh, selAnchor.r, selAnchor.c);
    if (dom.fxInput) {
      dom.fxInput.readOnly = isReadOnly;
      if (document.activeElement !== dom.fxInput) dom.fxInput.value = cell.f || cell.v;
    }

    dom.btnCurr?.classList.toggle('active', cell.fmt === 'currency');
    dom.btnPct?.classList.toggle('active', cell.fmt === 'percent');
    if (dom.fsVal) dom.fsVal.textContent = String(cell.fs || 11);
    dom.btnBold?.classList.toggle('active', cell.b);
    dom.btnItalic?.classList.toggle('active', cell.i);
    dom.btnStrike?.classList.toggle('active', cell.s);
    dom.btnUnder?.classList.toggle('active', cell.u);
    dom.btnMerge?.classList.toggle('active', cachedMergeLookup.has(`${selAnchor.r},${selAnchor.c}`));

    if (dom.fgBar) dom.fgBar.style.background = cell.fg || 'currentColor';
    if (dom.bgBar) dom.bgBar.style.background = cell.bg || 'transparent';

    if (dom.halignIc) {
      dom.halignIc.innerHTML = cell.align === 'center' ? XIC.alignCenter : cell.align === 'right' ? XIC.alignRight : XIC.alignLeft;
    }
    if (dom.valignIc) {
      dom.valignIc.innerHTML = cell.valign === 'top' ? XIC.valignTop : cell.valign === 'bottom' ? XIC.valignBot : XIC.valignMid;
    }
    if (dom.wrapIc) {
      dom.wrapIc.innerHTML = cell.wrap === 'wrap' ? XIC.wrapWrap : cell.wrap === 'clip' ? XIC.wrapClip : XIC.wrapOverflow;
    }
    dom.btnWrap?.classList.toggle('active', cell.wrap === 'wrap');

    const hasFreeze = Boolean(sh.frozenRows || sh.frozenCols);
    if (dom.btnFreeze) {
      dom.btnFreeze.classList.toggle('active', hasFreeze);
      dom.btnFreeze.title = hasFreeze
        ? `Frozen: ${sh.frozenRows} row${sh.frozenRows === 1 ? '' : 's'}, ${sh.frozenCols} col${sh.frozenCols === 1 ? '' : 's'}`
        : 'Freeze rows & columns';
    }

    const hr = (sh.hiddenRows || []).length;
    const hc = (sh.hiddenCols || []).length;
    const betaInfo = cachedBetaDates;

    if (dom.btnBetaPrevOne && dom.btnBetaPrevAll) {
      if (betaInfo) {
        const prevTag = shortDateTag(betaInfo.prevSec.label);
        dom.btnBetaPrevOne.classList.remove('hide');
        dom.btnBetaPrevOne.classList.toggle('active', betaInfo.prevDateVisible);
        dom.btnBetaPrevOne.textContent = betaInfo.prevDateVisible ? `Hide Prev (${prevTag})` : `Show Prev (${prevTag})`;
        dom.btnBetaPrevAll.classList.remove('hide');
        dom.btnBetaPrevAll.classList.toggle('active', betaInfo.allPrevVisible);
        dom.btnBetaPrevAll.textContent = betaInfo.allPrevVisible ? 'Hide Prev Dates' : 'Show Prev Dates';
      } else {
        dom.btnBetaPrevOne.classList.add('hide');
        dom.btnBetaPrevAll.classList.add('hide');
      }
    }

    const hidBits = [];
    if (hr && !betaInfo) hidBits.push(`${hr} row${hr === 1 ? '' : 's'}`);
    if (hc) hidBits.push(`${hc} col${hc === 1 ? '' : 's'}`);
    if (dom.btnUnhideAll) {
      dom.btnUnhideAll.classList.toggle('hide', !hidBits.length);
      if (hidBits.length) dom.btnUnhideAll.textContent = `Show ${hidBits.join(' & ')} hidden`;
    }
    dom.btnHide?.classList.toggle('active', hr > 0 || hc > 0);

    const isFilteredOrSorted = Boolean(filterQuery.trim() || columnFilters.size > 0 || sortCol >= 0);
    dom.btnFilter?.classList.toggle('active', filterOpen || isFilteredOrSorted);
    dom.filterWrap?.classList.toggle('hide', !filterOpen && !isFilteredOrSorted);
    dom.resetView?.classList.toggle('hide', !isFilteredOrSorted);
    if (dom.filterInput && document.activeElement !== dom.filterInput && dom.filterInput.value !== filterQuery) {
      dom.filterInput.value = filterQuery;
    }

    // Live Google Sheets Selection Aggregates in bottom bar!
    if (dom.aggPill) {
      const agg = getSelectionStats();
      if (agg) {
        dom.aggPill.classList.remove('hide');
        dom.aggPill.textContent = agg.numCount > 0
          ? `Sum: ${fmtAggNum(agg.sum)}  ·  Avg: ${fmtAggNum(agg.avg)}  ·  Count: ${agg.count}`
          : `Count: ${agg.count}`;
      } else {
        dom.aggPill.classList.add('hide');
      }
    }

    if (dom.metaCount) {
      const visTotal = cachedFrozenRows.length + cachedBodyRows.length;
      const filterTag = columnFilters.size > 0 ? ` (${columnFilters.size} filter${columnFilters.size === 1 ? '' : 's'})` : '';
      dom.metaCount.textContent = `${visTotal}/${sh.rows.length} rows · ${cachedVisCols.length} cols${filterTag}`;
    }
    syncUndoRedoBtns();
  }

  /* ---------- Ultra-Fast O(selected) Selection Frame Updater (Zero Full-DOM Scan!) ---------- */
  function paintSelectionClasses() {
    if (!dom.table || !dom.tbody) return;
    const { r1, r2, c1, c2 } = getSelectionRect();

    // 1. Clear ONLY previously painted selection cells — O(oldSel) instead of O(allCells)!
    for (let i = 0; i < paintedSelEls.length; i++) {
      paintedSelEls[i].classList.remove('xls-sel', 'xls-active', 'xls-sel-t', 'xls-sel-b', 'xls-sel-l', 'xls-sel-r');
    }
    paintedSelEls.length = 0;

    // 2. Paint ONLY rows inside [r1..r2] currently mounted in DOM
    const mountedRows = dom.tbody.children;
    for (let i = 0; i < mountedRows.length; i++) {
      const tr = mountedRows[i];
      if (tr.classList.contains('xls-vpad')) continue;
      const r = Number(tr.dataset.rowIdx);
      const cells = tr.children;
      // Update row header highlight
      const rh = cells[0];
      if (rh && rh.classList.contains('xls-row-hdr')) {
        const rowInSel = r >= r1 && r <= r2;
        const rowFullSel = rowInSel && (selMode === 'row' || selMode === 'all');
        rh.classList.toggle('hdr-full-sel', rowFullSel);
        rh.classList.toggle('hdr-in-sel', rowInSel && !rowFullSel);
      }
      if (r < r1 || r > r2) continue;
      for (let ci = 1; ci < cells.length; ci++) {
        const td = cells[ci];
        const c = Number(td.dataset.c);
        const mg = cachedMergeMaster.get(`${r},${c}`);
        const effR2 = mg ? mg.r2 : r;
        const effC2 = mg ? mg.c2 : c;
        if (effR2 < r1 || r > r2 || effC2 < c1 || c > c2) continue;
        const isActive = r === selAnchor.r && c === selAnchor.c;
        td.classList.add(isActive ? 'xls-active' : 'xls-sel');
        if (r === r1) td.classList.add('xls-sel-t');
        if (effR2 === r2) td.classList.add('xls-sel-b');
        if (c === c1) td.classList.add('xls-sel-l');
        if (effC2 === c2) td.classList.add('xls-sel-r');
        paintedSelEls.push(td);
      }
    }

    // 3. Highlight column headers
    dom.thead.querySelectorAll('th.xls-col-hdr').forEach((th) => {
      const c = Number(th.dataset.selCol);
      const inSel = c >= c1 && c <= c2;
      const fullSel = inSel && (selMode === 'col' || selMode === 'all');
      th.classList.toggle('hdr-full-sel', fullSel);
      th.classList.toggle('hdr-in-sel', inSel && !fullSel);
    });

    mountFillHandle();

    // Coalesce toolbar updates during rapid mouse drag to 1 rAF
    if (dragKind) {
      if (!toolbarSyncRaf) {
        toolbarSyncRaf = requestAnimationFrame(() => {
          toolbarSyncRaf = 0;
          syncToolbarState();
        });
      }
    } else {
      syncToolbarState();
    }
  }

  /* ---------- Fill Drag Axis Locking & Edge Auto-Scroll ---------- */
  function updateFillDragFromCell(r, c) {
    if (!fillDragSrc) return;
    const { r1, r2, c1, c2 } = fillDragSrc;
    const dDown = r > r2 ? r - r2 : 0;
    const dUp = r < r1 ? r1 - r : 0;
    const dRight = c > c2 ? c - c2 : 0;
    const dLeft = c < c1 ? c1 - c : 0;

    const maxV = Math.max(dDown, dUp);
    const maxH = Math.max(dRight, dLeft);
    if (maxV === 0 && maxH === 0) {
      fillDragTarget = null;
      clearFillPreviewClasses();
      return;
    }

    let dir;
    let target;
    if (maxV >= maxH) {
      if (dDown >= dUp) {
        dir = 'down';
        target = { r1, r2: r, c1, c2 };
      } else {
        dir = 'up';
        target = { r1: r, r2, c1, c2 };
      }
    } else {
      if (dRight >= dLeft) {
        dir = 'right';
        target = { r1, r2, c1, c2: c };
      } else {
        dir = 'left';
        target = { r1, r2, c1: c, c2 };
      }
    }
    fillDragTarget = { ...target, dir };
    paintFillPreviewClasses(target);
  }

  function startAutoScrollLoop() {
    if (autoScrollTimer) return;
    const tick = () => {
      if (!dragKind || !lastPointerEvent || !dom.gridWrap) {
        autoScrollTimer = 0;
        return;
      }
      const rect = dom.gridWrap.getBoundingClientRect();
      const pad = 34;
      let dx = 0, dy = 0;
      if (lastPointerEvent.clientY > rect.bottom - pad) dy = Math.min(26, (lastPointerEvent.clientY - (rect.bottom - pad)) * 0.45);
      else if (lastPointerEvent.clientY < rect.top + 52) dy = -Math.min(26, ((rect.top + 52) - lastPointerEvent.clientY) * 0.45);
      if (lastPointerEvent.clientX > rect.right - pad) dx = Math.min(28, (lastPointerEvent.clientX - (rect.right - pad)) * 0.5);
      else if (lastPointerEvent.clientX < rect.left + ROW_HDR_W + 14) dx = -Math.min(28, ((rect.left + ROW_HDR_W + 14) - lastPointerEvent.clientX) * 0.5);

      if (dx || dy) {
        dom.gridWrap.scrollTop += dy;
        dom.gridWrap.scrollLeft += dx;
        const under = document.elementFromPoint(
          Math.max(rect.left + ROW_HDR_W + 4, Math.min(rect.right - 8, lastPointerEvent.clientX)),
          Math.max(rect.top + 32, Math.min(rect.bottom - 8, lastPointerEvent.clientY))
        );
        const td = under && under.closest ? under.closest('td.xls-td') : null;
        if (td) {
          const nr = Number(td.dataset.r);
          const nc = Number(td.dataset.c);
          if (dragKind === 'fill') updateFillDragFromCell(nr, nc);
          else if (dragKind === 'cell' && (selFocus.r !== nr || selFocus.c !== nc)) {
            selFocus = { r: nr, c: nc };
            paintSelectionClasses();
          }
        }
      }
      autoScrollTimer = requestAnimationFrame(tick);
    };
    autoScrollTimer = requestAnimationFrame(tick);
  }

  /* ---------- Event Wiring (Bound Once on Shell!) ---------- */
  function bindShellEvents() {
    dom.btnUndo.addEventListener('click', () => undo());
    dom.btnRedo.addEventListener('click', () => redo());

    dom.btnCurr.addEventListener('click', () => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).fmt;
      applyStyleToSelection((cell) => { cell.fmt = cur === 'currency' ? '' : 'currency'; });
    });
    dom.btnPct.addEventListener('click', () => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).fmt;
      applyStyleToSelection((cell) => { cell.fmt = cur === 'percent' ? '' : 'percent'; });
    });
    dom.btnFmt.addEventListener('click', (e) => {
      const curFmt = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).fmt || 'auto';
      const html = `
        <div class="popover-title">Number format</div>
        ${NUMBER_FORMATS.map(
          (nf) => `<button type="button" class="popover-menu-item" data-nf="${nf.id}">
            <span>${esc(nf.label)}${curFmt === nf.id ? ' ✓' : ''}</span>
            <span class="shortcut">${esc(nf.sample)}</span>
          </button>`
        ).join('')}
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-nf]');
          if (!b) return;
          close();
          applyStyleToSelection((cell) => { cell.fmt = b.dataset.nf; });
        });
      });
    });

    const stepFontSize = (delta) => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).fs || 11;
      const next = Math.max(8, Math.min(36, cur + delta));
      applyStyleToSelection((cell) => { cell.fs = next === 11 ? 0 : next; });
    };
    dom.fsDec.addEventListener('click', () => stepFontSize(-1));
    dom.fsInc.addEventListener('click', () => stepFontSize(1));
    dom.fsVal.addEventListener('click', (e) => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).fs || 11;
      const html = `
        <div class="xls-fs-list">
          ${FONT_SIZES.map((n) => `<button type="button" class="popover-menu-item${n === cur ? ' active' : ''}" data-fs="${n}"><span>${n}</span>${n === cur ? '<span class="shortcut">✓</span>' : ''}</button>`).join('')}
        </div>
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-fs]');
          if (!b) return;
          const n = parseInt(b.dataset.fs, 10) || 11;
          close();
          applyStyleToSelection((cell) => { cell.fs = n === 11 ? 0 : n; });
        });
      });
    });

    dom.btnBold.addEventListener('click', () => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).b;
      applyStyleToSelection((cell) => { cell.b = !cur; });
    });
    dom.btnItalic.addEventListener('click', () => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).i;
      applyStyleToSelection((cell) => { cell.i = !cur; });
    });
    dom.btnStrike.addEventListener('click', () => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).s;
      applyStyleToSelection((cell) => { cell.s = !cur; });
    });
    dom.btnUnder.addEventListener('click', () => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).u;
      applyStyleToSelection((cell) => { cell.u = !cur; });
    });
    dom.btnMerge.addEventListener('click', toggleMergeSelection);
    dom.btnClearFmt.addEventListener('click', clearSelectionFormatting);

    dom.btnFg.addEventListener('click', (e) => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).fg || '';
      const html = `
        <div class="popover-title">Text color</div>
        <div class="xls-swatch-grid">
          ${TEXT_SWATCHES.map((hex) => `<button type="button" class="xls-swatch${hex === '' ? ' clear' : ''}${hex && hex.toLowerCase() === cur.toLowerCase() ? ' active' : ''}" data-fg="${hex}" style="${hex ? `background:${hex}` : ''}" title="${hex || 'Reset color'}">${hex === '' ? '↺' : ''}</button>`).join('')}
        </div>
        <div class="xls-custom-color-row">
          <span>Custom:</span>
          <input type="color" id="xls-custom-fg" value="${cur || '#1e40af'}">
          <button type="button" class="btn-primary util-mini-btn" id="xls-custom-fg-go">Apply</button>
        </div>
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const sw = ev.target.closest('[data-fg]');
          if (sw) { const hex = sw.dataset.fg; close(); applyStyleToSelection((cell) => { cell.fg = hex; }); return; }
          if (ev.target.closest('#xls-custom-fg-go')) {
            const hex = pop.querySelector('#xls-custom-fg').value;
            close();
            applyStyleToSelection((cell) => { cell.fg = hex; });
          }
        });
      });
    });

    dom.btnFill.addEventListener('click', (e) => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).bg || '';
      const html = `
        <div class="popover-title">Fill color</div>
        <div class="xls-swatch-grid">
          ${FILL_SWATCHES.map((hex) => `<button type="button" class="xls-swatch${hex === '' ? ' clear' : ''}${hex && hex.toLowerCase() === cur.toLowerCase() ? ' active' : ''}" data-fill="${hex}" style="${hex ? `background:${hex}` : ''}" title="${hex || 'Reset fill'}">${hex === '' ? '↺' : ''}</button>`).join('')}
        </div>
        <div class="xls-custom-color-row">
          <span>Custom:</span>
          <input type="color" id="xls-custom-fill" value="${cur || '#dbeafe'}">
          <button type="button" class="btn-primary util-mini-btn" id="xls-custom-fill-go">Apply</button>
        </div>
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const sw = ev.target.closest('[data-fill]');
          if (sw) { const hex = sw.dataset.fill; close(); applyStyleToSelection((cell) => { cell.bg = hex; }); return; }
          if (ev.target.closest('#xls-custom-fill-go')) {
            const hex = pop.querySelector('#xls-custom-fill').value;
            close();
            applyStyleToSelection((cell) => { cell.bg = hex; });
          }
        });
      });
    });

    dom.btnBorder.addEventListener('click', (e) => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).border || '';
      const html = `
        <div class="xls-icon-picker-grid">
          <button type="button" class="xls-ip-btn${cur === 'all' ? ' active' : ''}" data-bd="all" title="All borders">${XIC.bordersAll}</button>
          <button type="button" class="xls-ip-btn${cur === 'outer' ? ' active' : ''}" data-bd="outer" title="Outer borders">${XIC.bordersOuter}</button>
          <button type="button" class="xls-ip-btn${cur === 'top' ? ' active' : ''}" data-bd="top" title="Top border">${XIC.bordersTop}</button>
          <button type="button" class="xls-ip-btn${cur === 'bottom' ? ' active' : ''}" data-bd="bottom" title="Bottom border">${XIC.bordersBottom}</button>
          <button type="button" class="xls-ip-btn${cur === 'thick-bottom' ? ' active' : ''}" data-bd="thick-bottom" title="Thick bottom border">${XIC.bordersThickBottom}</button>
          <button type="button" class="xls-ip-btn${cur === '' ? ' active' : ''}" data-bd="" title="Clear borders">${XIC.bordersNone}</button>
        </div>
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-bd]');
          if (!b) return;
          close();
          applyStyleToSelection((cell) => { cell.border = b.dataset.bd; });
        });
      });
    });

    dom.btnHalign.addEventListener('click', (e) => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).align || 'left';
      const html = `
        <div class="xls-icon-picker-row">
          <button type="button" class="xls-ip-btn${cur === 'left' ? ' active' : ''}" data-ha="left" title="Left">${XIC.alignLeft}</button>
          <button type="button" class="xls-ip-btn${cur === 'center' ? ' active' : ''}" data-ha="center" title="Center">${XIC.alignCenter}</button>
          <button type="button" class="xls-ip-btn${cur === 'right' ? ' active' : ''}" data-ha="right" title="Right">${XIC.alignRight}</button>
        </div>
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-ha]');
          if (!b) return;
          close();
          applyStyleToSelection((cell) => { cell.align = b.dataset.ha; });
        });
      });
    });

    dom.btnValign.addEventListener('click', (e) => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).valign || 'center';
      const html = `
        <div class="xls-icon-picker-row">
          <button type="button" class="xls-ip-btn${cur === 'top' ? ' active' : ''}" data-va="top" title="Top">${XIC.valignTop}</button>
          <button type="button" class="xls-ip-btn${cur === 'center' ? ' active' : ''}" data-va="center" title="Middle">${XIC.valignMid}</button>
          <button type="button" class="xls-ip-btn${cur === 'bottom' ? ' active' : ''}" data-va="bottom" title="Bottom">${XIC.valignBot}</button>
        </div>
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-va]');
          if (!b) return;
          close();
          applyStyleToSelection((cell) => { cell.valign = b.dataset.va; });
        });
      });
    });

    dom.btnWrap.addEventListener('click', (e) => {
      const cur = getCellObj(currentSheet(), selAnchor.r, selAnchor.c).wrap || 'overflow';
      const html = `
        <div class="xls-icon-picker-row">
          <button type="button" class="xls-ip-btn${cur === 'overflow' ? ' active' : ''}" data-wr="overflow" title="Overflow">${XIC.wrapOverflow}</button>
          <button type="button" class="xls-ip-btn${cur === 'wrap' ? ' active' : ''}" data-wr="wrap" title="Wrap">${XIC.wrapWrap}</button>
          <button type="button" class="xls-ip-btn${cur === 'clip' ? ' active' : ''}" data-wr="clip" title="Clip">${XIC.wrapClip}</button>
        </div>
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-wr]');
          if (!b) return;
          close();
          applyStyleToSelection((cell) => { cell.wrap = b.dataset.wr === 'overflow' ? '' : b.dataset.wr; });
        });
      });
    });

    dom.btnFreeze.addEventListener('click', (e) => {
      const sh = currentSheet();
      const { r2, c2 } = getSelectionRect();
      const allVisR = cachedFrozenRows.concat(cachedBodyRows);
      const vis1Row = allVisR.length ? allVisR[0] + 1 : 1;
      const vis2Row = allVisR.length > 1 ? allVisR[1] + 1 : vis1Row;
      const vis1Col = cachedVisCols.length ? cachedVisCols[0] + 1 : 1;
      const vis2Col = cachedVisCols.length > 1 ? cachedVisCols[1] + 1 : vis1Col;
      const targetRow = selMode === 'col' ? (sh.frozenRows || vis1Row) : r2 + 1;
      const targetCol = selMode === 'row' ? (sh.frozenCols || vis1Col) : c2 + 1;
      const visFR = cachedFrozenRows.length;
      const visFC = cachedVisCols.filter((c) => c < (sh.frozenCols || 0)).length;
      const html = `
        <div class="popover-title">Freeze rows</div>
        <button type="button" class="popover-menu-item" data-fr="0"><span>No rows${!sh.frozenRows ? ' ✓' : ''}</span></button>
        <button type="button" class="popover-menu-item" data-fr="${vis1Row}"><span>1 row${visFR === 1 ? ' ✓' : ''}</span></button>
        <button type="button" class="popover-menu-item" data-fr="${vis2Row}"><span>2 rows${visFR === 2 ? ' ✓' : ''}</span></button>
        <button type="button" class="popover-menu-item" data-fr="${targetRow}"><span>Up to row ${targetRow}${sh.frozenRows === targetRow && visFR > 2 ? ' ✓' : ''}</span></button>
        <div class="popover-divider"></div>
        <div class="popover-title">Freeze columns</div>
        <button type="button" class="popover-menu-item" data-fc="0"><span>No columns${!sh.frozenCols ? ' ✓' : ''}</span></button>
        <button type="button" class="popover-menu-item" data-fc="${vis1Col}"><span>1 column (${colLabel(vis1Col - 1)})${visFC === 1 ? ' ✓' : ''}</span></button>
        <button type="button" class="popover-menu-item" data-fc="${vis2Col}"><span>2 columns (${colLabel(vis1Col - 1)}–${colLabel(vis2Col - 1)})${visFC === 2 ? ' ✓' : ''}</span></button>
        <button type="button" class="popover-menu-item" data-fc="${targetCol}"><span>Up to column ${colLabel(targetCol - 1)}${sh.frozenCols === targetCol && visFC > 2 ? ' ✓' : ''}</span></button>
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const fr = ev.target.closest('[data-fr]');
          if (fr) { close(); setFreezeRows(Number(fr.dataset.fr)); return; }
          const fc = ev.target.closest('[data-fc]');
          if (fc) { close(); setFreezeCols(Number(fc.dataset.fc)); }
        });
      });
    });

    dom.btnHide.addEventListener('click', (e) => {
      const sh = currentSheet();
      const hr = (sh.hiddenRows || []).length;
      const hc = (sh.hiddenCols || []).length;
      const betaInfo = cachedBetaDates;
      const betaHtml = betaInfo
        ? `
        <div class="popover-title">BETA Previous Dates</div>
        <button type="button" class="popover-menu-item" data-hs="betaPrevOne">
          <span>${betaInfo.prevDateVisible ? 'Hide' : 'Show'} previous date alone (${esc(betaInfo.prevSec.label)})</span>
        </button>
        <button type="button" class="popover-menu-item" data-hs="betaPrevAll">
          <span>${betaInfo.allPrevVisible ? 'Hide all previous dates' : `Show all previous dates (${betaInfo.olderHiddenCount} hidden)`}</span>
        </button>
        <div class="popover-divider"></div>`
        : '';
      const html = `
        ${betaHtml}
        <div class="popover-title">Hide / Show</div>
        <button type="button" class="popover-menu-item" data-hs="hideRows"><span>Hide selected row(s)</span></button>
        <button type="button" class="popover-menu-item" data-hs="hideCols"><span>Hide selected column(s)</span></button>
        <div class="popover-divider"></div>
        <button type="button" class="popover-menu-item" data-hs="unhideRows"><span>Show all rows${hr ? ` (${hr} hidden)` : ''}</span></button>
        <button type="button" class="popover-menu-item" data-hs="unhideCols"><span>Show all columns${hc ? ` (${hc} hidden)` : ''}</span></button>
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-hs]');
          if (!b) return;
          close();
          if (b.dataset.hs === 'betaPrevOne') toggleBetaPrevDateAlone();
          else if (b.dataset.hs === 'betaPrevAll') toggleBetaAllPrevDates();
          else if (b.dataset.hs === 'hideRows') hideSelectedRows();
          else if (b.dataset.hs === 'hideCols') hideSelectedCols();
          else if (b.dataset.hs === 'unhideRows') unhideRows();
          else if (b.dataset.hs === 'unhideCols') unhideCols();
        });
      });
    });

    dom.btnBetaPrevOne?.addEventListener('click', toggleBetaPrevDateAlone);
    dom.btnBetaPrevAll?.addEventListener('click', toggleBetaAllPrevDates);

    dom.btnGridOps.addEventListener('click', (e) => {
      const { r1, r2, c1, c2 } = getSelectionRect();
      const html = `
        <div class="popover-title">Rows</div>
        <button type="button" class="popover-menu-item" data-go="insRowAbove"><span>Insert row above (${r1 + 1})</span></button>
        <button type="button" class="popover-menu-item" data-go="insRowBelow"><span>Insert row below (${r2 + 1})</span></button>
        <button type="button" class="popover-menu-item" data-go="ins100RowsBelow"><span>Insert 100 rows below (${r2 + 1})</span></button>
        <button type="button" class="popover-menu-item" data-go="addRowEnd"><span>Add row at bottom</span></button>
        <button type="button" class="popover-menu-item" data-go="add100RowsEnd"><span>Add 100 rows at bottom</span></button>
        <button type="button" class="popover-menu-item" data-go="delRow"><span>Delete selected row(s)</span></button>
        <div class="popover-divider"></div>
        <div class="popover-title">Columns</div>
        <button type="button" class="popover-menu-item" data-go="insColLeft"><span>Insert column left (${colLabel(c1)})</span></button>
        <button type="button" class="popover-menu-item" data-go="insColRight"><span>Insert column right (${colLabel(c2)})</span></button>
        <button type="button" class="popover-menu-item" data-go="addColEnd"><span>Add column at end</span></button>
        <button type="button" class="popover-menu-item" data-go="delCol"><span>Delete selected column(s)</span></button>
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-go]');
          if (!b) return;
          const act = b.dataset.go;
          close();
          if (act === 'insRowAbove') addRow(r1, 1);
          else if (act === 'insRowBelow') addRow(r2 + 1, 1);
          else if (act === 'ins100RowsBelow') addRow(r2 + 1, 100);
          else if (act === 'addRowEnd') addRow(null, 1);
          else if (act === 'add100RowsEnd') addRow(null, 100);
          else if (act === 'delRow') deleteSelectedRows();
          else if (act === 'insColLeft') addColumn(c1);
          else if (act === 'insColRight') addColumn(c2 + 1);
          else if (act === 'addColEnd') addColumn(null);
          else if (act === 'delCol') deleteSelectedColumns();
        });
      });
    });

    dom.btnPalette.addEventListener('click', (e) => {
      const sh = currentSheet();
      const html = `
        <div class="popover-title">Row status color</div>
        ${STATUS_ROW_PRESETS.map(
          (p, i) => `
          <button type="button" class="popover-menu-item" data-rp="${i}">
            <span style="display:flex;align-items:center;gap:8px">
              <span class="xls-rp-dot" style="background:${p.bg || 'transparent'};border:1px solid var(--border-strong)"></span>
              <span>${esc(p.label)}</span>
            </span>
          </button>`
        ).join('')}
        <div class="popover-divider"></div>
        <div class="popover-title">Table theme</div>
        ${TABLE_THEMES.map(
          (t) => `
          <button type="button" class="popover-menu-item" data-tt="${t.id}">
            <span style="display:flex;align-items:center;gap:8px">
              <span class="xls-rp-dot" style="background:${t.headerBg}"></span>
              <span>${esc(t.label)}</span>
            </span>
            ${sh.tableTheme === t.id ? '<span class="shortcut">✓</span>' : ''}
          </button>`
        ).join('')}
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const rp = ev.target.closest('[data-rp]');
          if (rp) { const preset = STATUS_ROW_PRESETS[Number(rp.dataset.rp)]; close(); if (preset) applyRowPreset(preset.bg, preset.fg); return; }
          const tt = ev.target.closest('[data-tt]');
          if (tt) { close(); applyTableTheme(tt.dataset.tt); }
        });
      });
    });

    dom.btnFilter.addEventListener('click', () => {
      filterOpen = !filterOpen;
      if (!filterOpen && (filterQuery || columnFilters.size > 0)) {
        filterQuery = '';
        columnFilters.clear();
        renderGrid(false);
      } else {
        renderGrid(true);
        if (filterOpen && dom.filterInput) dom.filterInput.focus();
      }
    });

    dom.btnFind.addEventListener('click', () => {
      if (sheetFindOpen) closeFind();
      else openFind();
    });

    let filterTimer = null;
    dom.filterInput.addEventListener('input', (e) => {
      filterQuery = e.target.value;
      clearTimeout(filterTimer);
      filterTimer = setTimeout(() => renderGrid(false), 90);
    });

    dom.resetView.addEventListener('click', () => {
      filterQuery = '';
      columnFilters.clear();
      sortCol = -1;
      sortDir = 0;
      filterOpen = false;
      renderGrid(false);
    });

    dom.btnUnhideAll.addEventListener('click', () => {
      const sh = currentSheet();
      pushUndo();
      sh.hiddenRows = [];
      sh.hiddenCols = [];
      emitChange();
      renderGrid(true);
      if (opts.onToast) opts.onToast('Showing all hidden rows & columns', 'info');
    });

    // Editable Name Box (type A1, D45, or B2:F10 + Enter to jump!)
    dom.cellRef.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const raw = dom.cellRef.value.trim().toUpperCase();
        const m = raw.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
        if (m) {
          const sh = currentSheet();
          const c1 = Math.max(0, Math.min(sh.colWidths.length - 1, colToIndex(m[1])));
          const r1 = Math.max(0, Math.min(sh.rows.length - 1, Number(m[2]) - 1));
          const c2 = m[3] ? Math.max(0, Math.min(sh.colWidths.length - 1, colToIndex(m[3]))) : c1;
          const r2 = m[4] ? Math.max(0, Math.min(sh.rows.length - 1, Number(m[4]) - 1)) : r1;
          selAnchor = { r: r1, c: c1 };
          selFocus = { r: r2, c: c2 };
          selMode = 'cell';
          const td = dom.tbody?.querySelector(`td[data-r="${r1}"][data-c="${c1}"]`);
          if (td) {
            paintSelectionClasses();
            td.scrollIntoView({ block: 'center', inline: 'center' });
          } else {
            const bPos = cachedBodyRows.indexOf(r1);
            if (bPos >= 0 && dom.gridWrap) dom.gridWrap.scrollTop = Math.max(0, (cachedBodyOffsets[bPos] || bPos * DEFAULT_ROW_H) - 100);
            renderBodyRowsOnly(true);
            syncToolbarState();
          }
          dom.gridWrap.focus({ preventScroll: true });
        } else {
          syncToolbarState();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        syncToolbarState();
        dom.gridWrap.focus({ preventScroll: true });
      }
    });

    // Formula bar commit
    dom.fxInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (isReadOnly) return;
        const sh = currentSheet();
        const cell = getCellObj(sh, selAnchor.r, selAnchor.c);
        pushUndo();
        if (dom.fxInput.value.startsWith('=')) {
          cell.f = dom.fxInput.value;
          const ev = evalCellFormula(sh, dom.fxInput.value, 0);
          cell.v = ev !== null ? ev : dom.fxInput.value;
        } else {
          cell.f = '';
          cell.v = dom.fxInput.value;
        }
        writeCellObj(sh, selAnchor.r, selAnchor.c, cell);
        emitChange();
        renderBodyRowsOnly(true);
        syncToolbarState();
        dom.gridWrap.focus({ preventScroll: true });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        syncToolbarState();
        dom.gridWrap.focus({ preventScroll: true });
      }
    });

    // In-sheet Find Bar events
    let findDebounce = 0;
    dom.findInput.addEventListener('input', (e) => {
      sheetFindQuery = e.target.value;
      clearTimeout(findDebounce);
      findDebounce = setTimeout(() => recomputeSheetFind(true), 80);
    });
    dom.findInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!sheetFindHits.length && sheetFindQuery) recomputeSheetFind(true);
        else jumpToSheetFindHit(sheetFindIdx + (e.shiftKey ? -1 : 1));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeFind();
      }
    });
    dom.findPrev.addEventListener('click', () => jumpToSheetFindHit(sheetFindIdx - 1));
    dom.findNext.addEventListener('click', () => jumpToSheetFindHit(sheetFindIdx + 1));
    dom.findClose.addEventListener('click', closeFind);

    // Selection Aggregate Detail Popover
    dom.aggPill?.addEventListener('click', (e) => {
      const agg = getSelectionStats();
      if (!agg) return;
      const html = `
        <div class="popover-title">Selection summary</div>
        <div class="xls-agg-pop-row"><span>Count</span><strong>${agg.count.toLocaleString()}</strong></div>
        ${agg.numCount > 0 ? `
          <div class="xls-agg-pop-row"><span>Numeric count</span><strong>${agg.numCount.toLocaleString()}</strong></div>
          <div class="xls-agg-pop-row"><span>Sum</span><strong>${fmtAggNum(agg.sum)}</strong></div>
          <div class="xls-agg-pop-row"><span>Average</span><strong>${fmtAggNum(agg.avg)}</strong></div>
          <div class="xls-agg-pop-row"><span>Min</span><strong>${fmtAggNum(agg.min)}</strong></div>
          <div class="xls-agg-pop-row"><span>Max</span><strong>${fmtAggNum(agg.max)}</strong></div>
        ` : ''}
      `;
      Glyph.UI.openPopover(e.currentTarget, html, () => {});
    });

    // All Sheets Menu Button (Google Sheets ☰ button!)
    dom.sheetMenuBtn?.addEventListener('click', (e) => {
      if (!workbook) return;
      const html = `
        <div class="popover-title">Sheets (${workbook.sheets.length})</div>
        ${workbook.sheets
          .map(
            (s, idx) => `<button type="button" class="popover-menu-item${idx === workbook.activeSheet ? ' active' : ''}" data-jump-sh="${idx}">
              <span>${esc(s.name)}</span>
              <span class="shortcut">${s.rows.length}r</span>
            </button>`
          )
          .join('')}
      `;
      Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
        pop.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-jump-sh]');
          if (!b) return;
          close();
          switchToSheet(Number(b.dataset.jumpSh));
        });
      });
    });

    // Virtual scroll handler (ZERO work when sheet <= 360 rows -> pure GPU scroll!)
    dom.gridWrap.addEventListener('scroll', () => {
      if (cachedBodyRows.length <= VIRT_THRESHOLD) return;
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        renderBodyRowsOnly(false);
      });
    }, { passive: true });

    // Table contextmenu
    dom.table.addEventListener('contextmenu', (e) => {
      const td = e.target.closest('td.xls-td');
      const rowHdr = e.target.closest('[data-sel-row]');
      const colHdr = e.target.closest('[data-sel-col]');
      if (!td && !rowHdr && !colHdr) return;
      e.preventDefault();
      e.stopPropagation();
      const sh = currentSheet();
      if (td) {
        const r = Number(td.dataset.r);
        const c = Number(td.dataset.c);
        const { r1, r2, c1, c2 } = getSelectionRect();
        if (r < r1 || r > r2 || c < c1 || c > c2) {
          selAnchor = { r, c };
          selFocus = { r, c };
          selMode = 'cell';
          paintSelectionClasses();
        }
        openGridContextMenu(e.clientX, e.clientY, 'cell');
      } else if (rowHdr) {
        const r = Number(rowHdr.dataset.selRow);
        const { r1, r2 } = getSelectionRect();
        if (selMode !== 'row' || r < r1 || r > r2) {
          selAnchor = { r, c: 0 };
          selFocus = { r, c: Math.max(0, sh.colWidths.length - 1) };
          selMode = 'row';
          paintSelectionClasses();
        }
        openGridContextMenu(e.clientX, e.clientY, 'row');
      } else if (colHdr) {
        const c = Number(colHdr.dataset.selCol);
        const { c1, c2 } = getSelectionRect();
        if (selMode !== 'col' || c < c1 || c > c2) {
          selAnchor = { r: 0, c };
          selFocus = { r: Math.max(0, sh.rows.length - 1), c };
          selMode = 'col';
          paintSelectionClasses();
        }
        openGridContextMenu(e.clientX, e.clientY, 'col');
      }
    });

    // Table mousedown (Fill Handle, AutoFilter funnel, Row/Col Resize, Headers, Cell Drag!)
    dom.table.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const sh = currentSheet();

      // 1. Google Sheets Fill Handle drag start!
      if (e.target.closest('[data-fill-handle]')) {
        if (isReadOnly) return;
        e.preventDefault();
        e.stopPropagation();
        dragKind = 'fill';
        fillDragSrc = getSelectionRect();
        fillDragTarget = null;
        fillDragCtrl = e.ctrlKey || e.metaKey || e.altKey;
        lastPointerEvent = e;
        rootEl.classList.add('xls-fill-dragging');
        startAutoScrollLoop();
        return;
      }

      // 2. AutoFilter header funnel button (open handled on click so mouse, keyboard & programmatic click all work!)
      if (e.target.closest('[data-af-col]')) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // 3. Inline unhide chevrons
      const unhideRowsBtn = e.target.closest('[data-unhide-rows]');
      if (unhideRowsBtn) {
        e.preventDefault();
        e.stopPropagation();
        const [a, b] = unhideRowsBtn.dataset.unhideRows.split(':').map(Number);
        const list = [];
        for (let i = a; i <= b; i++) list.push(i);
        unhideRows(list);
        return;
      }
      const unhideColsBtn = e.target.closest('[data-unhide-cols]');
      if (unhideColsBtn) {
        e.preventDefault();
        e.stopPropagation();
        const [a, b] = unhideColsBtn.dataset.unhideCols.split(':').map(Number);
        const list = [];
        for (let i = a; i <= b; i++) list.push(i);
        unhideCols(list);
        return;
      }

      // 4. Column header hover dropdown menu ▾
      const colMenuBtn = e.target.closest('[data-col-menu]');
      if (colMenuBtn) {
        e.preventDefault();
        e.stopPropagation();
        const ci = Number(colMenuBtn.dataset.colMenu);
        selAnchor = { r: 0, c: ci };
        selFocus = { r: Math.max(0, sh.rows.length - 1), c: ci };
        selMode = 'col';
        paintSelectionClasses();
        openColumnMenu(colMenuBtn, ci);
        return;
      }

      // 5. Row height resize handle!
      const rowResizer = e.target.closest('[data-resize-row]');
      if (rowResizer) {
        e.preventDefault();
        e.stopPropagation();
        const ri = Number(rowResizer.dataset.resizeRow);
        const tr = dom.tbody.querySelector(`tr[data-row-idx="${ri}"]`);
        const startY = e.clientY;
        const startH = tr ? tr.offsetHeight : getRowHeightPx(sh, ri);
        sh.rowHeights = sh.rowHeights || {};
        const onMove = (mv) => {
          const nextH = Math.max(20, Math.min(440, Math.round(startH + (mv.clientY - startY))));
          sh.rowHeights[ri] = nextH;
          if (tr) tr.style.height = `${nextH}px`;
          if (ri < (sh.frozenRows || 0)) applyFrozenRowTops();
        };
        const onUp = () => {
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
          cachedBodyOffsets = buildBodyOffsets(sh, cachedBodyRows);
          emitChange();
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        return;
      }

      // 6. Column resize handle
      const resizer = e.target.closest('[data-resize-col]');
      if (resizer) {
        e.preventDefault();
        e.stopPropagation();
        const ci = Number(resizer.dataset.resizeCol);
        const visPos = cachedVisCols.indexOf(ci);
        const startX = e.clientX;
        const startW = sh.colWidths[ci] || 140;
        const onMove = (mv) => {
          const nextW = Math.max(52, Math.min(560, startW + (mv.clientX - startX)));
          sh.colWidths[ci] = Math.round(nextW);
          const colEl = dom.colgroup.children[visPos + 1];
          if (colEl) colEl.style.width = `${sh.colWidths[ci]}px`;
          const nextTotal = ROW_HDR_W + cachedVisCols.reduce((sum, idx) => sum + (Number(sh.colWidths[idx]) || 140), 0);
          dom.table.style.width = `${nextTotal}px`;
          if (sh.frozenCols > 0 && ci < sh.frozenCols) {
            const { leftMap } = buildFrozenColMap(sh, cachedVisCols);
            leftMap.forEach((px, fc) => {
              dom.table.querySelectorAll(`th[data-sel-col="${fc}"], td.xls-frozen-col[data-c="${fc}"]`).forEach((el) => {
                el.style.left = `${px}px`;
              });
            });
          }
        };
        const onUp = () => {
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
          emitChange();
          requestAnimationFrame(applyFrozenRowTops);
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        return;
      }

      // 7. Top-left corner: Select All
      if (e.target.closest('[data-xls-selall]')) {
        e.preventDefault();
        selAnchor = { r: 0, c: 0 };
        selFocus = { r: Math.max(0, sh.rows.length - 1), c: Math.max(0, sh.colWidths.length - 1) };
        selMode = 'all';
        paintSelectionClasses();
        dom.gridWrap.focus({ preventScroll: true });
        return;
      }

      // 8. Column Header (A, B, C...)
      const colHdr = e.target.closest('[data-sel-col]');
      if (colHdr) {
        e.preventDefault();
        const ci = Number(colHdr.dataset.selCol);
        const lastRow = Math.max(0, sh.rows.length - 1);
        if (e.shiftKey && selMode === 'col') selFocus = { r: lastRow, c: ci };
        else { selAnchor = { r: 0, c: ci }; selFocus = { r: lastRow, c: ci }; dragKind = 'col'; }
        selMode = 'col';
        paintSelectionClasses();
        dom.gridWrap.focus({ preventScroll: true });
        return;
      }

      // 9. Row Header (1, 2, 3...)
      const rowHdr = e.target.closest('[data-sel-row]');
      if (rowHdr) {
        e.preventDefault();
        const ri = Number(rowHdr.dataset.selRow);
        const lastCol = Math.max(0, sh.colWidths.length - 1);
        if (e.shiftKey && selMode === 'row') selFocus = { r: ri, c: lastCol };
        else { selAnchor = { r: ri, c: 0 }; selFocus = { r: ri, c: lastCol }; dragKind = 'row'; }
        selMode = 'row';
        paintSelectionClasses();
        dom.gridWrap.focus({ preventScroll: true });
        return;
      }

      // 10. Date cell calendar icon button click
      const dateBtn = e.target.closest('[data-date-r]');
      if (dateBtn && !isReadOnly && !e.shiftKey) {
        const dr = Number(dateBtn.dataset.dateR);
        const dc = Number(dateBtn.dataset.dateC);
        selAnchor = { r: dr, c: dc };
        selFocus = { r: dr, c: dc };
        selMode = 'cell';
        paintSelectionClasses();
        e.preventDefault();
        e.stopPropagation();
        openCellDatePicker(dateBtn, dr, dc);
        return;
      }

      // 11. Status column interactive dropdown pill click
      const statusCellBtn = e.target.closest('[data-status-r]');
      if (statusCellBtn && !isReadOnly && !e.shiftKey) {
        const sr = Number(statusCellBtn.dataset.statusR);
        const sc = Number(statusCellBtn.dataset.statusC);
        selAnchor = { r: sr, c: sc };
        selFocus = { r: sr, c: sc };
        selMode = 'cell';
        paintSelectionClasses();
        e.preventDefault();
        e.stopPropagation();
        openStatusDropdown(statusCellBtn, sr, sc);
        return;
      }

      // 12. Cell selection
      const td = e.target.closest('td.xls-td');
      if (!td || td.classList.contains('editing')) return;
      e.preventDefault();
      if (window.getSelection) {
        try { window.getSelection().removeAllRanges(); } catch {}
      }
      const r = Number(td.dataset.r);
      const c = Number(td.dataset.c);
      const mg = cachedMergeMaster.get(`${r},${c}`);
      if (e.shiftKey) {
        selFocus = { r: mg ? mg.r2 : r, c: mg ? mg.c2 : c };
      } else {
        selAnchor = { r, c };
        selFocus = { r: mg ? mg.r2 : r, c: mg ? mg.c2 : c };
        dragKind = 'cell';
        lastPointerEvent = e;
        startAutoScrollLoop();
      }
      selMode = 'cell';
      paintSelectionClasses();
      dom.gridWrap.focus({ preventScroll: true });
    });

    dom.table.addEventListener('mouseover', (e) => {
      if (!dragKind) return;
      lastPointerEvent = e;
      const sh = currentSheet();
      if (dragKind === 'fill') {
        fillDragCtrl = e.ctrlKey || e.metaKey || e.altKey;
        const td = e.target.closest('td.xls-td');
        if (td) updateFillDragFromCell(Number(td.dataset.r), Number(td.dataset.c));
        return;
      }
      if (dragKind === 'col') {
        const colHdr = e.target.closest('[data-sel-col]');
        if (colHdr) {
          const ci = Number(colHdr.dataset.selCol);
          if (selFocus.c !== ci) {
            selFocus = { r: Math.max(0, sh.rows.length - 1), c: ci };
            paintSelectionClasses();
          }
        }
        return;
      }
      if (dragKind === 'row') {
        const rowHdr = e.target.closest('[data-sel-row]');
        if (rowHdr) {
          const ri = Number(rowHdr.dataset.selRow);
          if (selFocus.r !== ri) {
            selFocus = { r: ri, c: Math.max(0, sh.colWidths.length - 1) };
            paintSelectionClasses();
          }
        }
        return;
      }
      const td = e.target.closest('td.xls-td');
      if (!td) return;
      const r = Number(td.dataset.r);
      const c = Number(td.dataset.c);
      if (selFocus.r !== r || selFocus.c !== c) {
        selFocus = { r, c };
        paintSelectionClasses();
      }
    });

    dom.table.addEventListener('click', (e) => {
      const afBtn = e.target.closest('[data-af-col]');
      if (afBtn) {
        e.preventDefault();
        e.stopPropagation();
        openColumnFilterPopover(afBtn, Number(afBtn.dataset.afCol));
      }
    });

    dom.table.addEventListener('dblclick', (e) => {
      if (e.target.closest('[data-fill-handle]')) {
        e.preventDefault();
        e.stopPropagation();
        autoFillDownFromHandle();
        return;
      }
      const resizer = e.target.closest('[data-resize-col]');
      if (resizer) {
        e.preventDefault();
        e.stopPropagation();
        autoFitColumn(Number(resizer.dataset.resizeCol));
        return;
      }
      const rowResizer = e.target.closest('[data-resize-row]');
      if (rowResizer) {
        e.preventDefault();
        e.stopPropagation();
        const ri = Number(rowResizer.dataset.resizeRow);
        const sh = currentSheet();
        if (sh.rowHeights && sh.rowHeights[ri]) {
          pushUndo();
          delete sh.rowHeights[ri];
          emitChange();
          renderGrid(true);
        }
        return;
      }
      if (e.target.closest('[data-af-col]')) return;
      const td = e.target.closest('td.xls-td');
      if (!td) return;
      const r = Number(td.dataset.r);
      const c = Number(td.dataset.c);
      if (!isReadOnly && td.classList.contains('xls-td-date') && Glyph.Schedule && typeof Glyph.Schedule.openDatePickerPopover === 'function') {
        openCellDatePicker(td, r, c);
        return;
      }
      startEditCell(r, c);
    });

    // Bottom Google-Sheets-style "Add 100 more rows" bar
    dom.addRowsBtn?.addEventListener('click', () => {
      const n = Math.max(1, Math.min(5000, parseInt(dom.addRowsCount?.value, 10) || 100));
      addRow(null, n);
    });
    dom.addRowsCount?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const n = Math.max(1, Math.min(5000, parseInt(dom.addRowsCount.value, 10) || 100));
        addRow(null, n);
      }
    });

    // Keyboard navigation & shortcuts
    dom.gridWrap.addEventListener('keydown', (e) => {
      if (editingCell) return;
      if (e.target && e.target.closest && e.target.closest('.xls-add-rows-bar')) return;
      const sh = currentSheet();
      const ctrl = e.ctrlKey || e.metaKey;
      const lk = e.key.toLowerCase();
      if (ctrl && !e.shiftKey && !e.altKey && lk === 'f') { e.preventDefault(); e.stopPropagation(); openFind(); return; }
      if (ctrl && lk === 'a') {
        e.preventDefault();
        selAnchor = { r: 0, c: 0 };
        selFocus = { r: Math.max(0, sh.rows.length - 1), c: Math.max(0, sh.colWidths.length - 1) };
        selMode = 'all';
        paintSelectionClasses();
        return;
      }
      if (ctrl && !e.shiftKey && !e.altKey && lk === 'c') { e.preventDefault(); e.stopPropagation(); copySelectionTsv(false); return; }
      if (ctrl && !e.shiftKey && !e.altKey && lk === 'x') { e.preventDefault(); e.stopPropagation(); copySelectionTsv(true); return; }
      if (ctrl && !e.shiftKey && !e.altKey && lk === 'v') { e.preventDefault(); e.stopPropagation(); pasteFromClipboard(); return; }
      if (ctrl && !e.shiftKey && !e.altKey && lk === 'd') { e.preventDefault(); e.stopPropagation(); fillDownSelection(); return; }
      if (ctrl && !e.shiftKey && !e.altKey && lk === 'b') { e.preventDefault(); const cur = getCellObj(sh, selAnchor.r, selAnchor.c).b; applyStyleToSelection((cell) => { cell.b = !cur; }); return; }
      if (ctrl && !e.shiftKey && !e.altKey && lk === 'i') { e.preventDefault(); const cur = getCellObj(sh, selAnchor.r, selAnchor.c).i; applyStyleToSelection((cell) => { cell.i = !cur; }); return; }
      if (ctrl && !e.shiftKey && !e.altKey && lk === 'u') { e.preventDefault(); const cur = getCellObj(sh, selAnchor.r, selAnchor.c).u; applyStyleToSelection((cell) => { cell.u = !cur; }); return; }
      if (ctrl && lk === 'z' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); undo(); return; }
      if (ctrl && (lk === 'y' || (lk === 'z' && e.shiftKey))) { e.preventDefault(); e.stopPropagation(); redo(); return; }
      if (e.key === 'Escape' && sheetFindOpen) { e.preventDefault(); closeFind(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); clearSelectionValues(); return; }
      if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEditCell(selAnchor.r, selAnchor.c); return; }

      const visRows = cachedFrozenRows.concat(cachedBodyRows);
      const visCols = cachedVisCols;
      const move = (dr, dc) => {
        e.preventDefault();
        const curR = e.shiftKey ? selFocus.r : selAnchor.r;
        const curC = e.shiftKey ? selFocus.c : selAnchor.c;
        const rPos = Math.max(0, visRows.indexOf(curR));
        const cPos = Math.max(0, visCols.indexOf(curC));
        const nr = visRows[Math.max(0, Math.min(visRows.length - 1, rPos + dr))] ?? curR;
        const nc = visCols[Math.max(0, Math.min(visCols.length - 1, cPos + dc))] ?? curC;
        selMode = 'cell';
        if (e.shiftKey) selFocus = { r: nr, c: nc };
        else { selAnchor = { r: nr, c: nc }; selFocus = { r: nr, c: nc }; }
        const td = dom.tbody.querySelector(`td[data-r="${nr}"][data-c="${nc}"]`);
        if (td) {
          paintSelectionClasses();
          td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        } else {
          const bPos = cachedBodyRows.indexOf(nr);
          if (bPos >= 0) dom.gridWrap.scrollTop = Math.max(0, (cachedBodyOffsets[bPos] || bPos * DEFAULT_ROW_H) - 120);
          renderBodyRowsOnly(true);
          syncToolbarState();
        }
      };
      if (e.key === 'ArrowDown') return move(1, 0);
      if (e.key === 'ArrowUp') return move(-1, 0);
      if (e.key === 'ArrowRight' || (!ctrl && !e.altKey && e.key === 'Tab' && !e.shiftKey)) return move(0, 1);
      if (e.key === 'ArrowLeft' || (!ctrl && !e.altKey && e.key === 'Tab' && e.shiftKey)) return move(0, -1);

      if (!ctrl && !e.altKey && e.key.length === 1) {
        e.preventDefault();
        startEditCell(selAnchor.r, selAnchor.c, e.key);
      }
    });

    dom.gridWrap.addEventListener('paste', (e) => {
      if (editingCell) return;
      if (e.target && e.target.closest && e.target.closest('.xls-add-rows-bar')) return;
      const txt = e.clipboardData && e.clipboardData.getData('text/plain');
      if (txt) {
        e.preventDefault();
        pasteFromClipboard(txt);
      }
    });

    // Bottom sheet tabs (delegated!)
    dom.sheetAdd.addEventListener('click', addSheet);
    dom.sheetTabs.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-sheet]');
      if (del) { e.stopPropagation(); deleteSheet(Number(del.dataset.delSheet)); return; }
      const tabEl = e.target.closest('.xls-sheet-tab');
      if (!tabEl) return;
      const idx = Number(tabEl.dataset.sheetIdx);
      if (idx !== workbook.activeSheet) switchToSheet(idx);
    });
    dom.sheetTabs.addEventListener('dblclick', (e) => {
      const tabEl = e.target.closest('.xls-sheet-tab');
      if (tabEl) renameSheet(Number(tabEl.dataset.sheetIdx));
    });
  }

  let globalMouseBound = false;
  function init(containerEl, callbacks = {}) {
    rootEl = containerEl;
    opts = callbacks;
    shellBuilt = false;
    if (!globalMouseBound) {
      globalMouseBound = true;
      document.addEventListener('mousemove', (e) => {
        if (!dragKind) return;
        lastPointerEvent = e;
        if (dragKind === 'fill') {
          fillDragCtrl = e.ctrlKey || e.metaKey || e.altKey;
        }
      });
      document.addEventListener('mouseup', () => {
        if (dragKind === 'fill') {
          rootEl?.classList.remove('xls-fill-dragging');
          const src = fillDragSrc;
          const target = fillDragTarget;
          const ctrlHeld = fillDragCtrl;
          dragKind = null;
          fillDragSrc = null;
          fillDragTarget = null;
          clearFillPreviewClasses();
          if (src && target) {
            applyFillDrag(src, target, target.dir, ctrlHeld);
          }
        } else {
          dragKind = null;
        }
        if (autoScrollTimer) { cancelAnimationFrame(autoScrollTimer); autoScrollTimer = 0; }
      });
    }
  }

  function loadTab(tabId, rawContent, tabName = 'Sheet1') {
    activeTabId = tabId;
    if (typeof rawContent === 'string' && rawContent && tabWorkbooks.has(tabId) && rawContent.length > 50000) {
      const cached = tabWorkbooks.get(tabId);
      if (cached && cached._sourceLen === rawContent.length && cached._sourceHead === rawContent.slice(0, 128)) {
        workbook = cached.wb;
      } else {
        workbook = parseOrCreate(rawContent, tabName);
        tabWorkbooks.set(tabId, { wb: workbook, _sourceLen: rawContent.length, _sourceHead: rawContent.slice(0, 128) });
      }
    } else {
      workbook = parseOrCreate(rawContent, tabName);
      if (typeof rawContent === 'string') {
        tabWorkbooks.set(tabId, { wb: workbook, _sourceLen: rawContent.length, _sourceHead: rawContent.slice(0, 128) });
      }
    }

    filterQuery = '';
    filterOpen = false;
    columnFilters.clear();
    sortCol = -1;
    sortDir = 0;
    sheetFindOpen = false;
    sheetFindHits = [];
    sheetFindIdx = -1;
    dom.findBar?.classList.add('hide');
    const sh = currentSheet();
    const visR = getVisibleRowIndices(sh);
    const visC = getVisibleColIndices(sh);
    selAnchor = { r: visR[0] || 0, c: visC[0] || 0 };
    selFocus = { r: visR[0] || 0, c: visC[0] || 0 };
    selMode = 'cell';
    editingCell = null;
    renderGrid(false);

    if (typeof rawContent === 'string' && rawContent.startsWith('{"v":1,"kind":"glyph-workbook"')) {
      return rawContent;
    }
    return serialize(workbook);
  }

  function setReadOnly(ro) {
    isReadOnly = Boolean(ro);
    if (rootEl && !rootEl.classList.contains('hide') && workbook) renderGrid(true);
  }

  function getStats(rawContent, tabId = null) {
    if (workbook && (!tabId || tabId === activeTabId)) {
      const sh = workbook.sheets[workbook.activeSheet || 0] || workbook.sheets[0];
      return {
        sheets: workbook.sheets.length,
        rows: sh ? sh.rows.length : 0,
        cols: sh ? sh.colWidths.length : 0,
        hiddenRows: sh && sh.hiddenRows ? sh.hiddenRows.length : 0
      };
    }
    if (tabId && tabWorkbooks.has(tabId)) {
      const wb = tabWorkbooks.get(tabId).wb || tabWorkbooks.get(tabId);
      const sh = wb && wb.sheets && (wb.sheets[wb.activeSheet || 0] || wb.sheets[0]);
      if (sh) {
        return {
          sheets: wb.sheets.length,
          rows: sh.rows.length,
          cols: sh.colWidths.length,
          hiddenRows: sh.hiddenRows ? sh.hiddenRows.length : 0
        };
      }
    }
    try {
      const wb = parseOrCreate(rawContent);
      const sh = wb.sheets[wb.activeSheet || 0] || wb.sheets[0];
      return {
        sheets: wb.sheets.length,
        rows: sh ? sh.rows.length : 0,
        cols: sh ? sh.colWidths.length : 0,
        hiddenRows: sh && sh.hiddenRows ? sh.hiddenRows.length : 0
      };
    } catch {
      return { sheets: 1, rows: 0, cols: 0, hiddenRows: 0 };
    }
  }

  function clearTabHistory(tabId) {
    tabHistories.delete(tabId);
    tabWorkbooks.delete(tabId);
  }

  Glyph.ExcelView = {
    init,
    loadTab,
    render: () => renderGrid(true),
    setReadOnly,
    undo,
    redo,
    copy: () => copySelectionTsv(false),
    cut: () => copySelectionTsv(true),
    paste: (txt) => pasteFromClipboard(txt || null),
    isEditing: () => Boolean(editingCell),
    fillDown: fillDownSelection,
    applyFillDrag,
    generateFillSeries,
    toggleMergeSelection,
    openFind,
    closeFind,
    getSelectionStats,
    addRows: addRow,
    openDatePickerForSelection,
    scrollToRow,
    setFreezeRows,
    setFreezeCols,
    hideSelectedRows,
    unhideRows,
    hideSelectedCols,
    unhideCols,
    toggleBetaPrevDateAlone,
    toggleBetaAllPrevDates,
    toggleStatusColumn,
    toggleDateColumn,
    parseExcelDateToYmd,
    parseTsvGrid,
    parseOrCreate,
    createDefaultWorkbook,
    serialize,
    toCsv,
    getStats,
    clearTabHistory
  };
})(window);
