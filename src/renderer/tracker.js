'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const SECTION_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899', '#06b6d4', '#ef4444', '#64748b'];
  const FIELD_TYPES = [
    { value: 'text', label: 'Text' },
    { value: 'select', label: 'Select / Status' },
    { value: 'checkbox', label: 'Checkbox' },
    { value: 'date', label: 'Date' },
    { value: 'number', label: 'Number' },
    { value: 'url', label: 'URL / Link' }
  ];

  let rootEl = null;
  let onEditCb = null;
  let onOpenShareCb = null;
  let activeTabId = '__trk__';
  let currentData = null;
  let filterQuery = '';
  let draggingRow = null; // { secId, rowId }

  // Per-tab Undo/Redo JSON snapshot stacks & live sync UI state
  const tabStacks = new Map(); // tabId -> { undo: string[], redo: string[], lastJson: string }
  const tabSyncUi = new Map(); // tabId -> { isShared, status, detail, shareCode }

  const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

  const esc = (s) => Glyph.Syntax.escHtml(s);
  const escAttr = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  function uid(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function createEmptyRow(columns) {
    const now = Date.now();
    const cells = {};
    const cellTimes = {};
    for (const col of columns) {
      if (col.type === 'checkbox') cells[col.id] = false;
      else if (col.type === 'select') cells[col.id] = (col.options && col.options[0]) || '';
      else cells[col.id] = '';
      cellTimes[col.id] = now;
    }
    return { id: uid('row'), cells, cellTimes, updatedAt: now, movedAt: now };
  }

  function createDefaultData(title = 'TODO Tracker') {
    const now = Date.now();
    const columns = [
      { id: 'col_done', name: 'Done', type: 'checkbox', updatedAt: now },
      { id: 'col_task', name: 'Task', type: 'text', updatedAt: now },
      { id: 'col_priority', name: 'Priority', type: 'select', options: ['Medium', 'High', 'Low'], updatedAt: now },
      { id: 'col_due', name: 'Due Date', type: 'date', updatedAt: now },
      { id: 'col_notes', name: 'Notes', type: 'text', updatedAt: now }
    ];
    return {
      version: 1,
      title,
      titleUpdatedAt: now,
      columns,
      sections: [
        {
          id: 'sec_inprogress',
          name: 'In Progress',
          color: '#3b82f6',
          collapsed: false,
          updatedAt: now,
          rows: [createEmptyRow(columns)]
        },
        {
          id: 'sec_queue',
          name: 'Queue',
          color: '#f59e0b',
          collapsed: false,
          updatedAt: now,
          rows: [createEmptyRow(columns)]
        },
        {
          id: 'sec_completed',
          name: 'Completed',
          color: '#10b981',
          collapsed: false,
          updatedAt: now,
          rows: []
        }
      ],
      deletedRows: {},
      deletedSections: {},
      deletedColumns: {}
    };
  }

  function pruneTombstones(map) {
    const out = {};
    if (!map || typeof map !== 'object') return out;
    const cutoff = Date.now() - TOMBSTONE_TTL_MS;
    for (const [k, ts] of Object.entries(map)) {
      const n = Number(ts) || 0;
      if (n > cutoff) out[k] = n;
    }
    return out;
  }

  function normalizeData(raw, fallbackTitle = 'TODO Tracker') {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.columns) || !Array.isArray(raw.sections)) {
      return createDefaultData(fallbackTitle);
    }
    const baseTs = Number(raw.titleUpdatedAt) || 0;
    const columns = raw.columns.length
      ? raw.columns.map((c) => ({
          id: c.id || uid('col'),
          name: String(c.name || 'Field'),
          type: FIELD_TYPES.some((f) => f.value === c.type) ? c.type : 'text',
          options: Array.isArray(c.options) ? c.options.map(String) : undefined,
          updatedAt: Number(c.updatedAt) || baseTs
        }))
      : createDefaultData(fallbackTitle).columns;

    const sections = raw.sections.map((s, idx) => ({
      id: s.id || uid('sec'),
      name: String(s.name || `Section ${idx + 1}`),
      color: s.color || SECTION_COLORS[idx % SECTION_COLORS.length],
      collapsed: Boolean(s.collapsed),
      updatedAt: Number(s.updatedAt) || baseTs,
      rows: Array.isArray(s.rows)
        ? s.rows.map((r) => ({
            id: r.id || uid('row'),
            cells: r.cells && typeof r.cells === 'object' ? { ...r.cells } : {},
            cellTimes: r.cellTimes && typeof r.cellTimes === 'object' ? { ...r.cellTimes } : {},
            updatedAt: Number(r.updatedAt) || baseTs,
            movedAt: Number(r.movedAt) || Number(r.updatedAt) || baseTs
          }))
        : []
    }));

    return {
      version: 1,
      title: String(raw.title || fallbackTitle),
      titleUpdatedAt: Number(raw.titleUpdatedAt) || baseTs,
      columns,
      sections,
      deletedRows: pruneTombstones(raw.deletedRows),
      deletedSections: pruneTombstones(raw.deletedSections),
      deletedColumns: pruneTombstones(raw.deletedColumns)
    };
  }

  /**
   * Smart Row & Cell-Level Last-Write-Wins Merge for Real-Time Shared Trackers.
   * Preserves concurrent edits by different users across different rows AND even different cells of the same row!
   */
  function mergeRemoteData(localRaw, remoteRaw) {
    const local = normalizeData(localRaw);
    const remote = normalizeData(remoteRaw);

    const mergeMapMax = (a, b) => {
      const out = { ...a };
      for (const [k, v] of Object.entries(b || {})) {
        out[k] = Math.max(Number(out[k]) || 0, Number(v) || 0);
      }
      return pruneTombstones(out);
    };

    const deletedRows = mergeMapMax(local.deletedRows, remote.deletedRows);
    const deletedSections = mergeMapMax(local.deletedSections, remote.deletedSections);
    const deletedColumns = mergeMapMax(local.deletedColumns, remote.deletedColumns);

    // 1. Title
    const useRemoteTitle = (remote.titleUpdatedAt || 0) >= (local.titleUpdatedAt || 0);
    const title = useRemoteTitle ? remote.title : local.title;
    const titleUpdatedAt = Math.max(local.titleUpdatedAt || 0, remote.titleUpdatedAt || 0);

    // 2. Columns
    const localColMap = new Map(local.columns.map((c) => [c.id, c]));
    const remoteColMap = new Map(remote.columns.map((c) => [c.id, c]));
    const colOrder = [];
    const seenCols = new Set();
    for (const c of [...remote.columns, ...local.columns]) {
      if (seenCols.has(c.id)) continue;
      seenCols.add(c.id);
      const lc = localColMap.get(c.id);
      const rc = remoteColMap.get(c.id);
      const maxTs = Math.max((lc && lc.updatedAt) || 0, (rc && rc.updatedAt) || 0);
      if ((deletedColumns[c.id] || 0) > maxTs) continue;
      const win = rc && (!lc || (rc.updatedAt || 0) >= (lc.updatedAt || 0)) ? rc : lc;
      colOrder.push({ ...win, options: Array.isArray(win.options) ? [...win.options] : undefined });
    }
    const columns = colOrder.length ? colOrder : remote.columns;

    // 3. Sections (keep local collapsed UX state so peers don't expand/collapse each other's view)
    const localSecMap = new Map(local.sections.map((s) => [s.id, s]));
    const remoteSecMap = new Map(remote.sections.map((s) => [s.id, s]));
    const mergedSections = [];
    const mergedSecById = new Map();
    const seenSecs = new Set();

    for (const s of [...remote.sections, ...local.sections]) {
      if (seenSecs.has(s.id)) continue;
      seenSecs.add(s.id);
      const ls = localSecMap.get(s.id);
      const rs = remoteSecMap.get(s.id);
      const maxTs = Math.max((ls && ls.updatedAt) || 0, (rs && rs.updatedAt) || 0);
      if ((deletedSections[s.id] || 0) > maxTs) continue;
      const win = rs && (!ls || (rs.updatedAt || 0) >= (ls.updatedAt || 0)) ? rs : ls;
      const secObj = {
        id: win.id,
        name: win.name,
        color: win.color,
        collapsed: ls ? Boolean(ls.collapsed) : Boolean(win.collapsed),
        updatedAt: maxTs,
        rows: []
      };
      mergedSections.push(secObj);
      mergedSecById.set(secObj.id, secObj);
    }

    // 4. Rows & per-cell timestamps
    const localRowInfo = new Map(); // rowId -> { row, secId, idx }
    local.sections.forEach((s) => {
      s.rows.forEach((r, idx) => localRowInfo.set(r.id, { row: r, secId: s.id, idx }));
    });
    const remoteRowInfo = new Map();
    remote.sections.forEach((s) => {
      s.rows.forEach((r, idx) => remoteRowInfo.set(r.id, { row: r, secId: s.id, idx }));
    });

    const allRowIds = [];
    const seenRows = new Set();
    // Preserve remote ordering first, then any newly created local rows
    remote.sections.forEach((s) => s.rows.forEach((r) => { if (!seenRows.has(r.id)) { seenRows.add(r.id); allRowIds.push(r.id); } }));
    local.sections.forEach((s) => s.rows.forEach((r) => { if (!seenRows.has(r.id)) { seenRows.add(r.id); allRowIds.push(r.id); } }));

    for (const rowId of allRowIds) {
      const li = localRowInfo.get(rowId);
      const ri = remoteRowInfo.get(rowId);
      const lr = li && li.row;
      const rr = ri && ri.row;
      const rowMaxTs = Math.max((lr && lr.updatedAt) || 0, (rr && rr.updatedAt) || 0);
      if ((deletedRows[rowId] || 0) > rowMaxTs) continue;

      let mergedRow;
      let targetSecId;
      if (lr && rr) {
        const mergedCells = {};
        const mergedCellTimes = {};
        const colIds = new Set([
          ...columns.map((c) => c.id),
          ...Object.keys(lr.cells || {}),
          ...Object.keys(rr.cells || {})
        ]);
        for (const cid of colIds) {
          const lts = (lr.cellTimes && lr.cellTimes[cid]) || lr.updatedAt || 0;
          const rts = (rr.cellTimes && rr.cellTimes[cid]) || rr.updatedAt || 0;
          if (rts >= lts) {
            mergedCells[cid] = rr.cells ? rr.cells[cid] : '';
            mergedCellTimes[cid] = rts;
          } else {
            mergedCells[cid] = lr.cells ? lr.cells[cid] : '';
            mergedCellTimes[cid] = lts;
          }
        }
        const lMove = lr.movedAt || lr.updatedAt || 0;
        const rMove = rr.movedAt || rr.updatedAt || 0;
        targetSecId = rMove >= lMove ? ri.secId : li.secId;
        mergedRow = {
          id: rowId,
          cells: mergedCells,
          cellTimes: mergedCellTimes,
          updatedAt: Math.max(lr.updatedAt || 0, rr.updatedAt || 0),
          movedAt: Math.max(lMove, rMove)
        };
      } else if (rr) {
        targetSecId = ri.secId;
        mergedRow = {
          id: rowId,
          cells: { ...(rr.cells || {}) },
          cellTimes: { ...(rr.cellTimes || {}) },
          updatedAt: rr.updatedAt || 0,
          movedAt: rr.movedAt || rr.updatedAt || 0
        };
      } else {
        targetSecId = li.secId;
        mergedRow = {
          id: rowId,
          cells: { ...(lr.cells || {}) },
          cellTimes: { ...(lr.cellTimes || {}) },
          updatedAt: lr.updatedAt || 0,
          movedAt: lr.movedAt || lr.updatedAt || 0
        };
      }

      const dstSec = mergedSecById.get(targetSecId) || mergedSections[0];
      if (dstSec) dstSec.rows.push(mergedRow);
    }

    return {
      version: 1,
      title,
      titleUpdatedAt,
      columns,
      sections: mergedSections,
      deletedRows,
      deletedSections,
      deletedColumns
    };
  }

  function parseOrCreate(contentStr, fallbackTitle = 'TODO Tracker') {
    if (typeof contentStr === 'string' && contentStr.trim()) {
      try {
        const parsed = JSON.parse(contentStr);
        if (parsed && Array.isArray(parsed.sections) && Array.isArray(parsed.columns)) {
          return normalizeData(parsed, fallbackTitle);
        }
      } catch {}
      // Non-JSON text: import lines/todos into Tracker cleanly
      return fromPlainText(fallbackTitle, contentStr);
    }
    return createDefaultData(fallbackTitle);
  }

  function fromPlainText(title, text) {
    const data = createDefaultData(title || 'TODO Tracker');
    const rawLines = String(text || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (!rawLines.length) return data;

    // Clear initial blank placeholder rows before importing
    data.sections.forEach((s) => (s.rows = []));
    let targetSec = data.sections[1]; // Default imported items to Queue
    const customSections = new Map();
    data.sections.forEach((s) => customSections.set(s.name.toLowerCase(), s));

    for (const line of rawLines) {
      const headingM = line.match(/^#{1,4}\s+(.+)$/);
      if (headingM) {
        const name = headingM[1].trim();
        const key = name.toLowerCase();
        if (customSections.has(key)) {
          targetSec = customSections.get(key);
        } else {
          const newSec = {
            id: uid('sec'),
            name,
            color: SECTION_COLORS[data.sections.length % SECTION_COLORS.length],
            collapsed: false,
            rows: []
          };
          data.sections.push(newSec);
          customSections.set(key, newSec);
          targetSec = newSec;
        }
        continue;
      }
      const taskM = line.match(/^(?:[-*+]\s+\[([ xX])\]\s+|[-*+]\s+|\d+\.\s+)?(.*)$/);
      const done = taskM && taskM[1] ? taskM[1].toLowerCase() === 'x' : false;
      const body = (taskM ? taskM[2] : line).trim();
      if (!body) continue;
      const row = createEmptyRow(data.columns);
      row.cells.col_done = done;
      row.cells.col_task = body;
      const dest = done && targetSec === data.sections[1] ? data.sections[2] : targetSec;
      dest.rows.push(row);
    }
    return data;
  }

  function serialize(data = currentData) {
    return JSON.stringify(data || createDefaultData(), null, 2);
  }

  function getStats(contentOrData) {
    let data = contentOrData;
    if (typeof contentOrData === 'string') {
      try { data = JSON.parse(contentOrData); } catch { data = null; }
    }
    if (!data || !Array.isArray(data.sections)) {
      return { sections: 0, totalRows: 0, doneRows: 0 };
    }
    const doneCol = (data.columns || []).find((c) => c.type === 'checkbox');
    let totalRows = 0;
    let doneRows = 0;
    for (const sec of data.sections) {
      const rows = Array.isArray(sec.rows) ? sec.rows : [];
      totalRows += rows.length;
      if (doneCol) {
        for (const r of rows) {
          if (r.cells && r.cells[doneCol.id]) doneRows++;
        }
      }
    }
    return { sections: data.sections.length, totalRows, doneRows };
  }

  /* ---------- Exporters: Markdown, CSV, Standalone HTML ---------- */
  function toMarkdown(contentOrData) {
    const data = typeof contentOrData === 'string' ? parseOrCreate(contentOrData) : normalizeData(contentOrData);
    const cols = data.columns;
    const lines = [`# ${data.title || 'Tracker'}`, ''];
    for (const sec of data.sections) {
      lines.push(`## ${sec.name}`);
      lines.push('');
      if (!sec.rows.length) {
        lines.push('_No items_');
        lines.push('');
        continue;
      }
      lines.push('| ' + cols.map((c) => c.name.replace(/\|/g, '\\|')).join(' | ') + ' |');
      lines.push('| ' + cols.map(() => '---').join(' | ') + ' |');
      for (const row of sec.rows) {
        const vals = cols.map((c) => {
          const v = row.cells ? row.cells[c.id] : '';
          if (c.type === 'checkbox') return v ? '[x]' : '[ ]';
          return String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
        });
        lines.push('| ' + vals.join(' | ') + ' |');
      }
      lines.push('');
    }
    return lines.join('\n').trim() + '\n';
  }

  function toCsv(contentOrData) {
    const data = typeof contentOrData === 'string' ? parseOrCreate(contentOrData) : normalizeData(contentOrData);
    const csvCell = (val) => {
      const s = String(val ?? '');
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const header = ['Section', ...data.columns.map((c) => c.name)].map(csvCell).join(',');
    const rows = [header];
    for (const sec of data.sections) {
      for (const row of sec.rows) {
        const vals = [
          sec.name,
          ...data.columns.map((c) => {
            const v = row.cells ? row.cells[c.id] : '';
            if (c.type === 'checkbox') return v ? 'Yes' : 'No';
            return v ?? '';
          })
        ];
        rows.push(vals.map(csvCell).join(','));
      }
    }
    return rows.join('\n') + '\n';
  }

  function toExportHtml(contentOrData) {
    const data = typeof contentOrData === 'string' ? parseOrCreate(contentOrData) : normalizeData(contentOrData);
    const cols = data.columns;
    let html = `<h1>${esc(data.title || 'Tracker')}</h1>`;
    for (const sec of data.sections) {
      html += `<h2>${esc(sec.name)} (${sec.rows.length})</h2>`;
      if (!sec.rows.length) {
        html += `<p><em>No items</em></p>`;
        continue;
      }
      html += '<table><thead><tr>' + cols.map((c) => `<th>${esc(c.name)}</th>`).join('') + '</tr></thead><tbody>';
      for (const row of sec.rows) {
        html += '<tr>' + cols.map((c) => {
          const v = row.cells ? row.cells[c.id] : '';
          if (c.type === 'checkbox') return `<td>${v ? '☑' : '☐'}</td>`;
          if (c.type === 'url' && v) return `<td><a href="${escAttr(v)}">${esc(v)}</a></td>`;
          return `<td>${esc(v ?? '')}</td>`;
        }).join('') + '</tr>';
      }
      html += '</tbody></table>';
    }
    return html;
  }

  /* ---------- Per-Tab Undo / Redo ---------- */
  function getStack(tabId = activeTabId) {
    let st = tabStacks.get(tabId);
    if (!st) {
      st = { undo: [], redo: [], lastJson: serialize(currentData) };
      tabStacks.set(tabId, st);
    }
    return st;
  }

  function clearTabHistory(tabId) {
    if (tabId) tabStacks.delete(tabId);
  }

  function commitChange(rerender = false, recordUndo = true) {
    if (!currentData) return;
    const json = serialize(currentData);
    const st = getStack();
    if (recordUndo && st.lastJson !== json) {
      st.undo.push(st.lastJson);
      if (st.undo.length > 100) st.undo.shift();
      st.redo.length = 0;
    }
    st.lastJson = json;
    if (rerender) render();
    else updateSummaryHeader();
    if (typeof onEditCb === 'function') onEditCb(json);
  }

  function undo() {
    const st = getStack();
    if (!st.undo.length) return false;
    const prevJson = st.undo.pop();
    st.redo.push(st.lastJson);
    st.lastJson = prevJson;
    currentData = parseOrCreate(prevJson);
    render();
    if (typeof onEditCb === 'function') onEditCb(prevJson);
    return true;
  }

  function redo() {
    const st = getStack();
    if (!st.redo.length) return false;
    const nextJson = st.redo.pop();
    st.undo.push(st.lastJson);
    st.lastJson = nextJson;
    currentData = parseOrCreate(nextJson);
    render();
    if (typeof onEditCb === 'function') onEditCb(nextJson);
    return true;
  }

  /* ---------- Priority / Select Badge Styling Helper ---------- */
  function selectToneClass(val) {
    const v = String(val || '').toLowerCase();
    if (['high', 'urgent', 'critical', 'p0', 'p1', 'blocked'].includes(v)) return 'tone-danger';
    if (['medium', 'normal', 'p2', 'review', 'in progress', 'queue', 'waiting'].includes(v)) return 'tone-warn';
    if (['low', 'done', 'completed', 'resolved', 'p3', 'ready'].includes(v)) return 'tone-success';
    return 'tone-accent';
  }

  /* ---------- Modals for Custom Columns / Sections ---------- */
  function openColumnModal(existingCol, colIdx) {
    const isEdit = Boolean(existingCol);
    const nameVal = isEdit ? existingCol.name : '';
    const typeVal = isEdit ? existingCol.type : 'text';
    const optsVal = isEdit && Array.isArray(existingCol.options) ? existingCol.options.join(', ') : 'High, Medium, Low';

    Glyph.UI.openModal({
      title: isEdit ? `Edit Field: ${existingCol.name}` : 'Add Custom Field (Column)',
      bodyHtml: `
        <div class="trk-modal-field">
          <label>Field Name</label>
          <input type="text" id="trk-col-name" class="find-input" style="height:34px" placeholder="e.g. Owner, Status, Ticket ID, Estimate…" value="${escAttr(nameVal)}">
        </div>
        <div class="trk-modal-field">
          <label>Field Type</label>
          <select id="trk-col-type" class="tb-select" style="height:34px;width:100%">
            ${FIELD_TYPES.map((t) => `<option value="${t.value}"${t.value === typeVal ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}
          </select>
        </div>
        <div class="trk-modal-field${typeVal === 'select' ? '' : ' hide'}" id="trk-col-opts-wrap">
          <label>Dropdown Options (comma-separated)</label>
          <input type="text" id="trk-col-opts" class="find-input" style="height:34px" placeholder="High, Medium, Low" value="${escAttr(optsVal)}">
        </div>
        ${isEdit ? `
          <div style="display:flex;gap:8px;padding-top:6px;border-top:1px solid var(--border)">
            <button type="button" class="btn-secondary" id="trk-col-left" ${colIdx <= 0 ? 'disabled' : ''}>← Move Left</button>
            <button type="button" class="btn-secondary" id="trk-col-right" ${colIdx >= currentData.columns.length - 1 ? 'disabled' : ''}>Move Right →</button>
            <button type="button" class="btn-danger" id="trk-col-del" style="margin-left:auto" ${currentData.columns.length <= 1 ? 'disabled' : ''}>Delete Field</button>
          </div>
        ` : ''}
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" data-act="cancel">Cancel</button>
        <button type="button" class="btn-primary" data-act="save">${isEdit ? 'Save Field' : 'Add Field'}</button>
      `,
      onBind(el, close) {
        const inpName = el.querySelector('#trk-col-name');
        const selType = el.querySelector('#trk-col-type');
        const optsWrap = el.querySelector('#trk-col-opts-wrap');
        const inpOpts = el.querySelector('#trk-col-opts');

        Glyph.UI.upgradeSelect(selType, {
          btnClass: 'glyph-select-modal-full',
          minWidth: 240,
          preventFocusSteal: false
        });

        selType.addEventListener('change', () => {
          optsWrap.classList.toggle('hide', selType.value !== 'select');
        });

        const save = () => {
          const name = inpName.value.trim();
          if (!name) {
            Glyph.UI.toast('Please enter a field name', 'error');
            inpName.focus();
            return;
          }
          const type = selType.value;
          const options = type === 'select'
            ? inpOpts.value.split(',').map((o) => o.trim()).filter(Boolean)
            : undefined;
          if (type === 'select' && (!options || !options.length)) {
            Glyph.UI.toast('Add at least one option for Select field', 'error');
            inpOpts.focus();
            return;
          }

          if (isEdit) {
            existingCol.name = name;
            existingCol.type = type;
            existingCol.updatedAt = Date.now();
            if (options) existingCol.options = options;
            else delete existingCol.options;
          } else {
            const now = Date.now();
            const newCol = { id: uid('col'), name, type, updatedAt: now };
            if (options) newCol.options = options;
            currentData.columns.push(newCol);
            // Populate default cell value for existing rows
            for (const sec of currentData.sections) {
              for (const row of sec.rows) {
                if (type === 'checkbox') row.cells[newCol.id] = false;
                else if (type === 'select') row.cells[newCol.id] = options[0] || '';
                else row.cells[newCol.id] = '';
                row.cellTimes = row.cellTimes || {};
                row.cellTimes[newCol.id] = now;
                row.updatedAt = now;
              }
            }
          }
          close();
          commitChange(true, true);
        };

        el.querySelector('[data-act="cancel"]').addEventListener('click', close);
        el.querySelector('[data-act="save"]').addEventListener('click', save);
        inpName.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });

        if (isEdit) {
          el.querySelector('#trk-col-left')?.addEventListener('click', () => {
            if (colIdx > 0) {
              const cols = currentData.columns;
              [cols[colIdx - 1], cols[colIdx]] = [cols[colIdx], cols[colIdx - 1]];
              close();
              commitChange(true, true);
            }
          });
          el.querySelector('#trk-col-right')?.addEventListener('click', () => {
            if (colIdx < currentData.columns.length - 1) {
              const cols = currentData.columns;
              [cols[colIdx + 1], cols[colIdx]] = [cols[colIdx], cols[colIdx + 1]];
              close();
              commitChange(true, true);
            }
          });
          el.querySelector('#trk-col-del')?.addEventListener('click', () => {
            if (currentData.columns.length <= 1) return;
            const colId = existingCol.id;
            const now = Date.now();
            currentData.deletedColumns = currentData.deletedColumns || {};
            currentData.deletedColumns[colId] = now;
            currentData.columns.splice(colIdx, 1);
            for (const sec of currentData.sections) {
              for (const row of sec.rows) {
                delete row.cells[colId];
                if (row.cellTimes) delete row.cellTimes[colId];
              }
            }
            close();
            commitChange(true, true);
          });
        }

        inpName.focus();
        inpName.select();
      }
    });
  }

  function openAddSectionModal() {
    let pickedColor = SECTION_COLORS[currentData.sections.length % SECTION_COLORS.length];
    Glyph.UI.openModal({
      title: 'Add Tracker Section',
      bodyHtml: `
        <div class="trk-modal-field">
          <label>Section Name</label>
          <input type="text" id="trk-sec-new-name" class="find-input" style="height:34px" placeholder="e.g. Blocked, Backlog, Code Review, QA…">
        </div>
        <div class="trk-modal-field">
          <label>Section Accent Color</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap" id="trk-sec-colors">
            ${SECTION_COLORS.map((c) => `<button type="button" class="swatch${c === pickedColor ? ' active-swatch' : ''}" data-sc="${c}" style="background:${c}"></button>`).join('')}
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" data-act="cancel">Cancel</button>
        <button type="button" class="btn-primary" data-act="add">Add Section</button>
      `,
      onBind(el, close) {
        const inp = el.querySelector('#trk-sec-new-name');
        el.querySelectorAll('#trk-sec-colors [data-sc]').forEach((btn) => {
          btn.addEventListener('click', () => {
            pickedColor = btn.dataset.sc;
            el.querySelectorAll('#trk-sec-colors [data-sc]').forEach((b) => b.classList.toggle('active-swatch', b === btn));
          });
        });
        const add = () => {
          const name = inp.value.trim();
          if (!name) {
            Glyph.UI.toast('Please enter a section name', 'error');
            inp.focus();
            return;
          }
          currentData.sections.push({
            id: uid('sec'),
            name,
            color: pickedColor,
            collapsed: false,
            updatedAt: Date.now(),
            rows: [createEmptyRow(currentData.columns)]
          });
          close();
          commitChange(true, true);
        };
        el.querySelector('[data-act="cancel"]').addEventListener('click', close);
        el.querySelector('[data-act="add"]').addEventListener('click', add);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
        inp.focus();
      }
    });
  }

  /* ---------- Rendering ---------- */
  function updateSummaryHeader() {
    if (!rootEl || !currentData) return;
    const stats = getStats(currentData);
    const pct = stats.totalRows ? Math.round((stats.doneRows / stats.totalRows) * 100) : 0;
    const pillsEl = rootEl.querySelector('#trk-summary-pills');
    if (pillsEl) {
      pillsEl.innerHTML = `
        <span class="trk-pill">${stats.sections} section${stats.sections === 1 ? '' : 's'}</span>
        <span class="trk-pill">${stats.totalRows} item${stats.totalRows === 1 ? '' : 's'}</span>
        <span class="trk-pill done">${stats.doneRows} done (${pct}%)</span>
      `;
    }
    const barFill = rootEl.querySelector('#trk-progress-fill');
    if (barFill) barFill.style.width = pct + '%';

    // Sync individual section counts
    currentData.sections.forEach((sec) => {
      const cnt = rootEl.querySelector(`.trk-section[data-sec-id="${sec.id}"] .trk-sec-count`);
      if (cnt) cnt.textContent = String(sec.rows.length);
    });
  }

  function rowMatchesFilter(row, q) {
    if (!q) return true;
    const low = q.toLowerCase();
    for (const col of currentData.columns) {
      const v = row.cells && row.cells[col.id];
      if (typeof v === 'string' && v.toLowerCase().includes(low)) return true;
      if (typeof v === 'number' && String(v).includes(low)) return true;
    }
    return false;
  }

  function renderCellHtml(secId, row, col) {
    const val = row.cells ? row.cells[col.id] : '';
    const attrs = `data-sec-id="${secId}" data-row-id="${row.id}" data-col-id="${col.id}"`;

    if (col.type === 'checkbox') {
      return `<td class="trk-td-check"><input type="checkbox" class="trk-cell-cb" ${attrs}${val ? ' checked' : ''}></td>`;
    }
    if (col.type === 'select') {
      const opts = Array.isArray(col.options) && col.options.length ? col.options : ['Medium', 'High', 'Low'];
      const cur = opts.includes(val) ? val : (val || opts[0] || '');
      const tone = selectToneClass(cur);
      return `<td class="trk-td-select">
        <select class="trk-cell-input trk-select-pill ${tone}" ${attrs}>
          ${opts.map((o) => `<option value="${escAttr(o)}"${o === cur ? ' selected' : ''}>${esc(o)}</option>`).join('')}
        </select>
      </td>`;
    }
    if (col.type === 'date') {
      const formatted = val && Glyph.Schedule && Glyph.Schedule.formatCompactDate
        ? Glyph.Schedule.formatCompactDate(val)
        : (val || '');
      const hasVal = Boolean(val);
      return `<td class="trk-td-date">
        <div class="trk-date-wrap${hasVal ? ' has-val' : ''}">
          <button type="button" class="trk-date-btn${hasVal ? '' : ' empty'}" ${attrs} data-val="${escAttr(val || '')}" title="${escAttr(hasVal ? `Date: ${formatted} (click to change)` : 'Pick date')}">
            <span class="trk-date-ico">${Glyph.Icons.calendar}</span>
            <span class="trk-date-lbl">${esc(formatted || 'Pick date')}</span>
          </button>
          ${hasVal ? `<button type="button" class="trk-date-sched" ${attrs} data-val="${escAttr(val || '')}" title="Schedule reminder for ${escAttr(formatted)}" aria-label="Schedule reminder">${Glyph.Icons.bell}</button>` : ''}
          ${hasVal ? `<button type="button" class="trk-date-clear" ${attrs} title="Clear date" aria-label="Clear date">×</button>` : ''}
        </div>
      </td>`;
    }
    if (col.type === 'number') {
      return `<td class="trk-td-num"><input type="number" class="trk-cell-input" ${attrs} value="${escAttr(val ?? '')}" placeholder="0"></td>`;
    }
    if (col.type === 'url') {
      return `<td class="trk-td-url">
        <div class="trk-url-wrap">
          <input type="text" class="trk-cell-input" ${attrs} value="${escAttr(val || '')}" placeholder="https://…">
          ${val && /^https?:\/\//i.test(String(val).trim()) ? `<button type="button" class="trk-url-open" data-open-url="${escAttr(String(val).trim())}" title="Open link">↗</button>` : ''}
        </div>
      </td>`;
    }
    return `<td class="trk-td-text"><input type="text" class="trk-cell-input" ${attrs} value="${escAttr(val || '')}" placeholder="Enter ${escAttr(col.name.toLowerCase())}…"></td>`;
  }

  function render() {
    if (!rootEl || !currentData) return;
    const prevScroll = rootEl.scrollTop;
    const stats = getStats(currentData);
    const pct = stats.totalRows ? Math.round((stats.doneRows / stats.totalRows) * 100) : 0;
    const doneCol = currentData.columns.find((c) => c.type === 'checkbox');
    const allCollapsed = currentData.sections.length > 0 && currentData.sections.every((s) => s.collapsed);

    const sectionsHtml = currentData.sections
      .map((sec, sIdx) => {
        const visibleRows = sec.rows.filter((r) => rowMatchesFilter(r, filterQuery));
        const rowsHtml = visibleRows
          .map((row) => {
            const isDone = Boolean(doneCol && row.cells && row.cells[doneCol.id]);
            return `
              <tr class="trk-row${isDone ? ' trk-row-done' : ''}" data-sec-id="${sec.id}" data-row-id="${row.id}">
                <td class="trk-td-drag"><span class="trk-drag-handle" title="Drag to reorder or move across sections">⋮⋮</span></td>
                ${currentData.columns.map((c) => renderCellHtml(sec.id, row, c)).join('')}
                <td class="trk-td-actions">
                  <button type="button" class="trk-row-btn" data-row-act="move" data-sec-id="${sec.id}" data-row-id="${row.id}" title="Move to another section">⇄</button>
                  <button type="button" class="trk-row-btn" data-row-act="dup" data-sec-id="${sec.id}" data-row-id="${row.id}" title="Duplicate row">⧉</button>
                  <button type="button" class="trk-row-btn danger" data-row-act="del" data-sec-id="${sec.id}" data-row-id="${row.id}" title="Delete row">×</button>
                </td>
              </tr>
            `;
          })
          .join('');

        return `
          <section class="trk-section${sec.collapsed ? ' collapsed' : ''}" data-sec-id="${sec.id}" style="--sec-color:${escAttr(sec.color || '#3b82f6')}">
            <div class="trk-sec-header">
              <button type="button" class="trk-sec-toggle" data-sec-act="toggle" data-sec-id="${sec.id}" title="${sec.collapsed ? 'Expand section' : 'Collapse section'}">${sec.collapsed ? '▸' : '▾'}</button>
              <button type="button" class="trk-sec-dot" data-sec-act="color" data-sec-id="${sec.id}" title="Click to change section color" style="background:${escAttr(sec.color || '#3b82f6')}"></button>
              <input type="text" class="trk-sec-name" data-sec-id="${sec.id}" value="${escAttr(sec.name)}" aria-label="Section name">
              <span class="trk-sec-count">${sec.rows.length}</span>
              <div class="trk-sec-actions">
                <button type="button" class="trk-sec-btn" data-sec-act="addRow" data-sec-id="${sec.id}" title="Add item to ${escAttr(sec.name)}">+ Item</button>
                <button type="button" class="trk-sec-btn" data-sec-act="up" data-sec-id="${sec.id}" title="Move section up" ${sIdx === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="trk-sec-btn" data-sec-act="down" data-sec-id="${sec.id}" title="Move section down" ${sIdx === currentData.sections.length - 1 ? 'disabled' : ''}>↓</button>
                <button type="button" class="trk-sec-btn danger" data-sec-act="del" data-sec-id="${sec.id}" title="Delete section">×</button>
              </div>
            </div>
            <div class="trk-sec-body">
              <div class="trk-table-wrap">
                <table class="trk-table">
                  <thead>
                    <tr>
                      <th class="trk-th-drag"></th>
                      ${currentData.columns
                        .map(
                          (c, ci) => `
                        <th class="trk-th-${c.type}">
                          <button type="button" class="trk-col-hdr-btn" data-col-edit="${ci}" title="Click to edit, reorder, or delete '${escAttr(c.name)}' field">
                            <span>${esc(c.name)}</span>
                            <span class="trk-col-edit-hint">✎</span>
                          </button>
                        </th>`
                        )
                        .join('')}
                      <th class="trk-th-actions">
                        <button type="button" class="trk-col-add-btn" data-trk-act="addCol" title="Add custom field (column)">+</button>
                      </th>
                    </tr>
                  </thead>
                  <tbody data-sec-tbody="${sec.id}">
                    ${rowsHtml || `<tr class="trk-empty-row" data-sec-id="${sec.id}"><td colspan="${currentData.columns.length + 2}">${filterQuery ? 'No matching items in this section' : 'No items yet — click "+ Add item" or drag a row here'}</td></tr>`}
                  </tbody>
                </table>
              </div>
              <button type="button" class="trk-add-row-bar" data-sec-act="addRow" data-sec-id="${sec.id}">+ Add item to ${esc(sec.name)}</button>
            </div>
          </section>
        `;
      })
      .join('');

    const syncInfo = tabSyncUi.get(activeTabId) || { isShared: false, status: '' };
    const syncBtnHtml = syncInfo.isShared
      ? (() => {
          const st = syncInfo.status || 'connecting';
          const lbl =
            st === 'live'
              ? 'Live Sync'
              : st === 'standby'
                ? 'Standby'
                : st === 'syncing'
                  ? 'Syncing…'
                  : st === 'offline-queued'
                    ? 'Offline (queued)'
                    : st === 'offline'
                      ? 'Offline'
                      : st === 'error'
                        ? 'Sync Error'
                        : 'Connecting…';
          return `<button type="button" class="trk-sync-pill status-${escAttr(st)}" id="trk-sync-btn" data-trk-act="share" title="${escAttr(syncInfo.detail || 'Real-time encrypted Shared Tracker — click to view Share Code or disconnect')}">
            <span class="trk-sync-dot"></span><span>${esc(lbl)}</span>
          </button>`;
        })()
      : `<button type="button" class="btn-secondary trk-top-btn trk-share-btn" id="trk-sync-btn" data-trk-act="share" title="Share this tracker for real-time auto-sync or join a friend's shared tracker">
          ${Glyph.Icons.shareSync}<span>Share / Sync</span>
        </button>`;

    rootEl.innerHTML = `
      <div class="trk-inner">
        <div class="trk-topbar">
          <div class="trk-title-group">
            <span class="trk-title-icon">${Glyph.Icons.tracker}</span>
            <input type="text" class="trk-title-input" id="trk-title-input" value="${escAttr(currentData.title || 'TODO Tracker')}" placeholder="Tracker title…">
          </div>
          <div class="trk-topbar-controls">
            <input type="text" class="trk-filter-input" id="trk-filter-input" value="${escAttr(filterQuery)}" placeholder="Filter tasks…">
            ${syncBtnHtml}
            <button type="button" class="btn-secondary trk-top-btn" data-trk-act="addSection">+ Section</button>
            <button type="button" class="btn-secondary trk-top-btn" data-trk-act="addCol">+ Field</button>
            <button type="button" class="btn-secondary trk-top-btn" data-trk-act="toggleAll">${allCollapsed ? 'Expand All' : 'Collapse All'}</button>
          </div>
        </div>
        <div class="trk-summary-bar">
          <div class="trk-summary-pills" id="trk-summary-pills">
            <span class="trk-pill">${stats.sections} section${stats.sections === 1 ? '' : 's'}</span>
            <span class="trk-pill">${stats.totalRows} item${stats.totalRows === 1 ? '' : 's'}</span>
            <span class="trk-pill done">${stats.doneRows} done (${pct}%)</span>
          </div>
          <div class="trk-progress-track"><div class="trk-progress-fill" id="trk-progress-fill" style="width:${pct}%"></div></div>
        </div>
        <div class="trk-sections" id="trk-sections">
          ${sectionsHtml || '<div class="sb-empty">No sections yet. Click "+ Section" to create one.</div>'}
        </div>
      </div>
    `;
    rootEl.scrollTop = prevScroll;
  }

  /* ---------- Event Wiring (Delegated on #trk) ---------- */
  function findSection(secId) {
    return currentData && currentData.sections.find((s) => s.id === secId);
  }

  function findRow(sec, rowId) {
    return sec && sec.rows.find((r) => r.id === rowId);
  }

  function addRowToSection(secId, focusNew = true) {
    const sec = findSection(secId);
    if (!sec) return;
    sec.collapsed = false;
    const row = createEmptyRow(currentData.columns);
    sec.rows.push(row);
    commitChange(true, true);
    if (focusNew) {
      const firstTextCol = currentData.columns.find((c) => c.type === 'text') || currentData.columns[0];
      if (firstTextCol) {
        const inp = rootEl.querySelector(`.trk-cell-input[data-row-id="${row.id}"][data-col-id="${firstTextCol.id}"]`);
        if (inp) inp.focus();
      }
    }
  }

  function init(containerEl, callbacks) {
    rootEl = containerEl;
    onEditCb = callbacks && callbacks.onEdit;
    onOpenShareCb = callbacks && callbacks.onOpenShare;

    // Input & Change delegation
    rootEl.addEventListener('input', (e) => {
      if (!currentData) return;
      if (e.target.id === 'trk-filter-input') {
        filterQuery = e.target.value || '';
        const caret = e.target.selectionStart;
        render();
        const f = rootEl.querySelector('#trk-filter-input');
        if (f) {
          f.focus();
          f.setSelectionRange(caret, caret);
        }
        return;
      }
      if (e.target.id === 'trk-title-input') {
        currentData.title = e.target.value;
        currentData.titleUpdatedAt = Date.now();
        commitChange(false, false);
        return;
      }
      if (e.target.classList.contains('trk-sec-name')) {
        const sec = findSection(e.target.dataset.secId);
        if (sec) {
          sec.name = e.target.value;
          sec.updatedAt = Date.now();
          commitChange(false, false);
        }
        return;
      }
      if (e.target.classList.contains('trk-cell-input')) {
        const sec = findSection(e.target.dataset.secId);
        const row = findRow(sec, e.target.dataset.rowId);
        if (row) {
          const now = Date.now();
          const colId = e.target.dataset.colId;
          row.cells[colId] = e.target.value;
          row.cellTimes = row.cellTimes || {};
          row.cellTimes[colId] = now;
          row.updatedAt = now;
          if (e.target.tagName === 'SELECT') {
            e.target.className = `trk-cell-input trk-select-pill ${selectToneClass(e.target.value)}`;
            commitChange(false, true);
          } else {
            commitChange(false, false);
          }
        }
      }
    });

    // Modern More-menu-style popover when clicking Tracker status/priority select pills
    rootEl.addEventListener('mousedown', (e) => {
      const sel = e.target.closest('select.trk-select-pill');
      if (!sel || e.button !== 0) return;
      e.preventDefault();
      Glyph.UI.openSelectPopover(sel, sel, {
        minWidth: 156,
        onSelect() {
          sel.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    });

    // Record undo snapshot on blur of text inputs
    rootEl.addEventListener('change', (e) => {
      if (!currentData) return;
      if (e.target.classList.contains('trk-cell-cb')) {
        const sec = findSection(e.target.dataset.secId);
        const row = findRow(sec, e.target.dataset.rowId);
        if (row) {
          const now = Date.now();
          const colId = e.target.dataset.colId;
          row.cells[colId] = Boolean(e.target.checked);
          row.cellTimes = row.cellTimes || {};
          row.cellTimes[colId] = now;
          row.updatedAt = now;
          const doneCol = currentData.columns.find((c) => c.type === 'checkbox');
          const tr = e.target.closest('tr.trk-row');
          if (tr && doneCol && doneCol.id === colId) {
            tr.classList.toggle('trk-row-done', Boolean(e.target.checked));
          }
          commitChange(false, true);
        }
        return;
      }
      if (
        e.target.classList.contains('trk-cell-input') ||
        e.target.classList.contains('trk-sec-name') ||
        e.target.id === 'trk-title-input'
      ) {
        // Re-render URL cell if needed so the open link button appears
        const col = e.target.dataset.colId && currentData.columns.find((c) => c.id === e.target.dataset.colId);
        commitChange(Boolean(col && col.type === 'url'), true);
      }
    });

    // Keyboard shortcuts inside Tracker table
    rootEl.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey && e.target.tagName !== 'INPUT') {
          e.preventDefault();
          undo();
          return;
        }
        if ((k === 'y' || (k === 'z' && e.shiftKey)) && e.target.tagName !== 'INPUT') {
          e.preventDefault();
          redo();
          return;
        }
      }
      if (e.target.classList.contains('trk-cell-input')) {
        const secId = e.target.dataset.secId;
        const rowId = e.target.dataset.rowId;
        const sec = findSection(secId);
        if (!sec) return;
        const rIdx = sec.rows.findIndex((r) => r.id === rowId);
        if (e.key === 'Enter' && !e.shiftKey && e.target.tagName === 'INPUT') {
          e.preventDefault();
          if (rIdx === sec.rows.length - 1) {
            addRowToSection(secId, true);
          } else {
            const nextRow = sec.rows[rIdx + 1];
            const nextInp = rootEl.querySelector(`.trk-cell-input[data-row-id="${nextRow.id}"][data-col-id="${e.target.dataset.colId}"]`);
            if (nextInp) nextInp.focus();
          }
          return;
        }
        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          const swapIdx = e.key === 'ArrowUp' ? rIdx - 1 : rIdx + 1;
          if (swapIdx >= 0 && swapIdx < sec.rows.length) {
            [sec.rows[rIdx], sec.rows[swapIdx]] = [sec.rows[swapIdx], sec.rows[rIdx]];
            commitChange(true, true);
            const inp = rootEl.querySelector(`.trk-cell-input[data-row-id="${rowId}"][data-col-id="${e.target.dataset.colId}"]`);
            if (inp) inp.focus();
          }
        }
      }
    });

    // Click delegation for buttons
    rootEl.addEventListener('click', async (e) => {
      if (!currentData) return;

      const dateSchedBtn = e.target.closest('.trk-date-sched');
      if (dateSchedBtn) {
        const sec = findSection(dateSchedBtn.dataset.secId);
        const row = findRow(sec, dateSchedBtn.dataset.rowId);
        const ymd = dateSchedBtn.dataset.val || '';
        const textCol = currentData.columns.find((c) => c.type === 'text');
        const rowTitle = (row && textCol && row.cells && String(row.cells[textCol.id] || '').trim()) || currentData.title || 'Tracker Reminder';
        if (Glyph.Schedule && typeof Glyph.Schedule.openModal === 'function') {
          Glyph.Schedule.openModal({
            date: ymd,
            prefillTitle: rowTitle,
            prefillNotes: `From Tracker: ${currentData.title || 'Tracker'}${sec ? ` (${sec.name})` : ''}`,
            openNewDraft: true
          });
        }
        return;
      }

      const dateClearBtn = e.target.closest('.trk-date-clear');
      if (dateClearBtn) {
        const sec = findSection(dateClearBtn.dataset.secId);
        const row = findRow(sec, dateClearBtn.dataset.rowId);
        if (row) {
          const now = Date.now();
          const colId = dateClearBtn.dataset.colId;
          row.cells[colId] = '';
          row.cellTimes = row.cellTimes || {};
          row.cellTimes[colId] = now;
          row.updatedAt = now;
          commitChange(true, true);
        }
        return;
      }

      const dateBtn = e.target.closest('.trk-date-btn');
      if (dateBtn) {
        const secId = dateBtn.dataset.secId;
        const rowId = dateBtn.dataset.rowId;
        const colId = dateBtn.dataset.colId;
        const curVal = dateBtn.dataset.val || '';
        if (Glyph.Schedule && typeof Glyph.Schedule.openDatePickerPopover === 'function') {
          Glyph.Schedule.openDatePickerPopover(dateBtn, curVal, {
            allowClear: true,
            onPick(pickedYmd) {
              const sec = findSection(secId);
              const row = findRow(sec, rowId);
              if (!row) return;
              const now = Date.now();
              row.cells[colId] = pickedYmd || '';
              row.cellTimes = row.cellTimes || {};
              row.cellTimes[colId] = now;
              row.updatedAt = now;
              commitChange(true, true);
            }
          });
        }
        return;
      }

      const urlBtn = e.target.closest('[data-open-url]');
      if (urlBtn) {
        const url = urlBtn.dataset.openUrl;
        if (global.api && global.api.openExternal) global.api.openExternal(url);
        else global.open(url, '_blank', 'noopener');
        return;
      }

      const colEditBtn = e.target.closest('[data-col-edit]');
      if (colEditBtn) {
        const idx = Number(colEditBtn.dataset.colEdit);
        if (currentData.columns[idx]) openColumnModal(currentData.columns[idx], idx);
        return;
      }

      const topBtn = e.target.closest('[data-trk-act]');
      if (topBtn) {
        const act = topBtn.dataset.trkAct;
        if (act === 'share') {
          if (typeof onOpenShareCb === 'function') onOpenShareCb();
        } else if (act === 'addSection') openAddSectionModal();
        else if (act === 'addCol') openColumnModal(null, -1);
        else if (act === 'toggleAll') {
          const anyExpanded = currentData.sections.some((s) => !s.collapsed);
          currentData.sections.forEach((s) => (s.collapsed = anyExpanded));
          commitChange(true, false);
        }
        return;
      }

      const secBtn = e.target.closest('[data-sec-act]');
      if (secBtn) {
        const act = secBtn.dataset.secAct;
        const secId = secBtn.dataset.secId;
        const sIdx = currentData.sections.findIndex((s) => s.id === secId);
        if (sIdx < 0) return;
        const sec = currentData.sections[sIdx];

        if (act === 'toggle') {
          sec.collapsed = !sec.collapsed;
          commitChange(true, false);
        } else if (act === 'color') {
          const curIdx = SECTION_COLORS.indexOf(sec.color);
          sec.color = SECTION_COLORS[(curIdx + 1) % SECTION_COLORS.length];
          sec.updatedAt = Date.now();
          commitChange(true, true);
        } else if (act === 'addRow') {
          addRowToSection(secId, true);
        } else if (act === 'up' && sIdx > 0) {
          [currentData.sections[sIdx - 1], currentData.sections[sIdx]] = [currentData.sections[sIdx], currentData.sections[sIdx - 1]];
          commitChange(true, true);
        } else if (act === 'down' && sIdx < currentData.sections.length - 1) {
          [currentData.sections[sIdx + 1], currentData.sections[sIdx]] = [currentData.sections[sIdx], currentData.sections[sIdx + 1]];
          commitChange(true, true);
        } else if (act === 'del') {
          if (sec.rows.length > 0) {
            const ok = await Glyph.UI.confirmModal({
              title: `Delete section "${sec.name}"?`,
              message: `This will remove the section and its ${sec.rows.length} item${sec.rows.length === 1 ? '' : 's'}. You can undo with Ctrl+Z.`,
              confirmLabel: 'Delete Section',
              cancelLabel: 'Cancel',
              danger: true
            });
            if (!ok) return;
          }
          const now = Date.now();
          currentData.deletedSections = currentData.deletedSections || {};
          currentData.deletedSections[sec.id] = now;
          currentData.deletedRows = currentData.deletedRows || {};
          for (const r of sec.rows) currentData.deletedRows[r.id] = now;
          currentData.sections.splice(sIdx, 1);
          commitChange(true, true);
        }
        return;
      }

      const rowBtn = e.target.closest('[data-row-act]');
      if (rowBtn) {
        const act = rowBtn.dataset.rowAct;
        const sec = findSection(rowBtn.dataset.secId);
        if (!sec) return;
        const rIdx = sec.rows.findIndex((r) => r.id === rowBtn.dataset.rowId);
        if (rIdx < 0) return;

        if (act === 'del') {
          const [removed] = sec.rows.splice(rIdx, 1);
          if (removed) {
            currentData.deletedRows = currentData.deletedRows || {};
            currentData.deletedRows[removed.id] = Date.now();
          }
          commitChange(true, true);
        } else if (act === 'dup') {
          const orig = sec.rows[rIdx];
          const now = Date.now();
          const cellTimes = {};
          for (const k of Object.keys(orig.cells || {})) cellTimes[k] = now;
          sec.rows.splice(rIdx + 1, 0, { id: uid('row'), cells: { ...orig.cells }, cellTimes, updatedAt: now, movedAt: now });
          commitChange(true, true);
        } else if (act === 'move') {
          const others = currentData.sections.filter((s) => s.id !== sec.id);
          if (!others.length) {
            Glyph.UI.toast('Add another section to move items', 'info');
            return;
          }
          const html =
            '<div class="popover-title">Move to Section</div>' +
            others
              .map(
                (s) => `
              <button type="button" class="popover-menu-item" data-move-to="${s.id}">
                <span style="display:flex;align-items:center;gap:8px">
                  <span style="width:9px;height:9px;border-radius:50%;background:${escAttr(s.color)};flex-shrink:0"></span>
                  <span>${esc(s.name)}</span>
                </span>
                <span class="shortcut">${s.rows.length}</span>
              </button>`
              )
              .join('');
          Glyph.UI.openPopover(rowBtn, html, (pop, close) => {
            pop.addEventListener('click', (ev) => {
              const target = ev.target.closest('[data-move-to]');
              if (!target) return;
              close();
              const dst = findSection(target.dataset.moveTo);
              if (!dst) return;
              const [moved] = sec.rows.splice(rIdx, 1);
              const now = Date.now();
              moved.movedAt = now;
              moved.updatedAt = now;
              dst.collapsed = false;
              dst.rows.push(moved);
              commitChange(true, true);
              Glyph.UI.toast(`Moved to "${dst.name}"`, 'info');
            });
          });
        }
      }
    });

    // Drag & Drop rows (within section OR across sections!)
    rootEl.addEventListener('mousedown', (e) => {
      const handle = e.target.closest('.trk-drag-handle');
      if (handle) {
        const tr = handle.closest('tr.trk-row');
        if (tr) tr.setAttribute('draggable', 'true');
      }
    });

    rootEl.addEventListener('dragstart', (e) => {
      const tr = e.target.closest('tr.trk-row');
      if (!tr) return;
      draggingRow = { secId: tr.dataset.secId, rowId: tr.dataset.rowId };
      tr.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/glyph-trk-row', tr.dataset.rowId);
    });

    rootEl.addEventListener('dragover', (e) => {
      if (!draggingRow) return;
      const tr = e.target.closest('tr.trk-row, tr.trk-empty-row');
      const tbody = e.target.closest('tbody[data-sec-tbody]');
      if (!tr && !tbody) return;
      e.preventDefault();
      rootEl.querySelectorAll('tr.drag-over-top, tr.drag-over-bottom').forEach((el) => {
        el.classList.remove('drag-over-top', 'drag-over-bottom');
      });
      if (tr && tr.classList.contains('trk-row') && tr.dataset.rowId !== draggingRow.rowId) {
        const rect = tr.getBoundingClientRect();
        tr.classList.add(e.clientY < rect.top + rect.height / 2 ? 'drag-over-top' : 'drag-over-bottom');
      }
    });

    rootEl.addEventListener('drop', (e) => {
      if (!draggingRow || !currentData) return;
      const tr = e.target.closest('tr.trk-row, tr.trk-empty-row');
      const tbody = e.target.closest('tbody[data-sec-tbody]');
      if (!tr && !tbody) return;
      e.preventDefault();

      const srcSec = findSection(draggingRow.secId);
      const dstSecId = (tr && tr.dataset.secId) || (tbody && tbody.dataset.secTbody);
      const dstSec = findSection(dstSecId);
      if (!srcSec || !dstSec) return;

      const fromIdx = srcSec.rows.findIndex((r) => r.id === draggingRow.rowId);
      if (fromIdx < 0) return;
      const [moved] = srcSec.rows.splice(fromIdx, 1);
      const now = Date.now();
      moved.movedAt = now;
      moved.updatedAt = now;

      if (tr && tr.classList.contains('trk-row') && tr.dataset.rowId !== draggingRow.rowId) {
        const toIdx = dstSec.rows.findIndex((r) => r.id === tr.dataset.rowId);
        const rect = tr.getBoundingClientRect();
        const after = e.clientY >= rect.top + rect.height / 2;
        if (toIdx >= 0) dstSec.rows.splice(after ? toIdx + 1 : toIdx, 0, moved);
        else dstSec.rows.push(moved);
      } else {
        dstSec.rows.push(moved);
      }
      draggingRow = null;
      commitChange(true, true);
    });

    rootEl.addEventListener('dragend', () => {
      draggingRow = null;
      rootEl.querySelectorAll('tr.dragging, tr.drag-over-top, tr.drag-over-bottom').forEach((el) => {
        el.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom');
        el.removeAttribute('draggable');
      });
    });
  }

  function loadTab(tabId, contentStr, tabName) {
    activeTabId = tabId || '__trk__';
    filterQuery = '';
    currentData = parseOrCreate(contentStr, (tabName || 'TODO Tracker').replace(/\.tracker$/i, ''));
    const json = serialize(currentData);
    const st = tabStacks.get(activeTabId);
    if (!st) {
      tabStacks.set(activeTabId, { undo: [], redo: [], lastJson: json });
    } else if (st.lastJson !== json) {
      st.lastJson = json;
    }
    render();
    return json;
  }

  function scrollToSection(sectionId) {
    if (!rootEl || !sectionId) return;
    const secEl = rootEl.querySelector(`.trk-section[data-sec-id="${sectionId}"]`);
    if (secEl) secEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function setSyncState(tabId, info) {
    if (!tabId) return;
    if (!info || !info.isShared) {
      tabSyncUi.delete(tabId);
    } else {
      const prev = tabSyncUi.get(tabId) || {};
      tabSyncUi.set(tabId, { ...prev, ...info, isShared: true });
    }
    if (tabId === activeTabId && rootEl && currentData) {
      const existingBtn = rootEl.querySelector('#trk-sync-btn');
      if (existingBtn) {
        const syncInfo = tabSyncUi.get(activeTabId) || { isShared: false };
        if (syncInfo.isShared) {
          const st = syncInfo.status || 'connecting';
          const lbl =
            st === 'live'
              ? 'Live Sync'
              : st === 'standby'
                ? 'Standby'
                : st === 'syncing'
                  ? 'Syncing…'
                  : st === 'offline-queued'
                    ? 'Offline (queued)'
                    : st === 'offline'
                      ? 'Offline'
                      : st === 'error'
                        ? 'Sync Error'
                        : 'Connecting…';
          existingBtn.className = `trk-sync-pill status-${st}`;
          existingBtn.innerHTML = `<span class="trk-sync-dot"></span><span>${esc(lbl)}</span>`;
          existingBtn.title = syncInfo.detail || 'Real-time encrypted Shared Tracker — click to manage';
        } else {
          existingBtn.className = 'btn-secondary trk-top-btn trk-share-btn';
          existingBtn.innerHTML = `${Glyph.Icons.shareSync}<span>Share / Sync</span>`;
          existingBtn.title = "Share this tracker for real-time auto-sync or join a friend's shared tracker";
        }
      }
    }
  }

  function applyRemoteUpdateToActive(tabId, mergedObj) {
    if (tabId !== activeTabId || !rootEl) return;
    // Capture currently focused input & caret so typing isn't interrupted during remote peer edits
    const ae = document.activeElement;
    let focusSnap = null;
    if (ae && rootEl.contains(ae)) {
      if (ae.classList.contains('trk-cell-input')) {
        focusSnap = {
          kind: 'cell',
          rowId: ae.dataset.rowId,
          colId: ae.dataset.colId,
          selStart: typeof ae.selectionStart === 'number' ? ae.selectionStart : null,
          selEnd: typeof ae.selectionEnd === 'number' ? ae.selectionEnd : null
        };
      } else if (ae.id === 'trk-title-input') {
        focusSnap = { kind: 'title', selStart: ae.selectionStart, selEnd: ae.selectionEnd };
      } else if (ae.classList.contains('trk-sec-name')) {
        focusSnap = { kind: 'sec', secId: ae.dataset.secId, selStart: ae.selectionStart, selEnd: ae.selectionEnd };
      }
    }

    currentData = normalizeData(mergedObj);
    const json = serialize(currentData);
    const st = tabStacks.get(activeTabId);
    if (st) st.lastJson = json;
    render();

    if (focusSnap) {
      let target = null;
      if (focusSnap.kind === 'cell') {
        target = rootEl.querySelector(`.trk-cell-input[data-row-id="${CSS.escape(focusSnap.rowId || '')}"][data-col-id="${CSS.escape(focusSnap.colId || '')}"]`);
      } else if (focusSnap.kind === 'title') {
        target = rootEl.querySelector('#trk-title-input');
      } else if (focusSnap.kind === 'sec') {
        target = rootEl.querySelector(`.trk-sec-name[data-sec-id="${CSS.escape(focusSnap.secId || '')}"]`);
      }
      if (target) {
        target.focus();
        if (typeof focusSnap.selStart === 'number' && typeof target.setSelectionRange === 'function') {
          try { target.setSelectionRange(focusSnap.selStart, focusSnap.selEnd ?? focusSnap.selStart); } catch {}
        }
      }
    }
  }

  function exportQrPng(shareCode, label = 'GlyphBook-QR') {
    if (!shareCode || typeof global.qrcode !== 'function') return false;
    try {
      const qr = global.qrcode(0, 'M');
      qr.addData(String(shareCode), 'Byte');
      qr.make();
      const n = qr.getModuleCount();
      const scale = Math.max(8, Math.floor(640 / (n + 8)));
      const quiet = 4;
      const qrPx = (n + quiet * 2) * scale;
      const padX = 44;
      const topPad = 48;
      const botPad = 56;
      const canvas = document.createElement('canvas');
      canvas.width = qrPx + padX * 2;
      canvas.height = qrPx + topPad + botPad;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 22px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(label || 'GlyphBook Live Sync').slice(0, 38), canvas.width / 2, 32);
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(padX + (c + quiet) * scale, topPad + (r + quiet) * scale, scale, scale);
          }
        }
      }
      ctx.fillStyle = '#64748b';
      ctx.font = '600 15px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText('Scan or Upload in GlyphBook Live Sync', canvas.width / 2, canvas.height - 22);
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      const safeName = String(label || 'glyphbook').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'glyphbook';
      a.download = `${safeName}-qr.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (Glyph.UI && Glyph.UI.toast) Glyph.UI.toast(`Exported ${safeName}-qr.png`, 'success');
      return true;
    } catch {
      if (Glyph.UI && Glyph.UI.toast) Glyph.UI.toast('Could not export QR image', 'error');
      return false;
    }
  }

  function openShareModal({ tab, modeKind = 'tracker', firebaseDbUrl = '', defaultDbUrl = '', rulesJson = '', initialMode = 'share', onSaveDbUrl, onStartShare, onStopShare, onJoinRoom }) {
    const isSecured = Boolean(tab && tab.security && tab.security.enabled);
    const isMd = Boolean(tab && tab.type === 'md');
    const isDraw = modeKind === 'draw' || Boolean(tab && tab.type === 'draw');
    const isFile = modeKind === 'file' || Boolean(tab && (tab.type === 'plain' || tab.type === 'md' || (isSecured && tab.type !== 'tracker')));
    const itemWord = isSecured ? 'Protected File' : isDraw ? 'Drawing' : isMd ? 'Markdown File' : isFile ? 'Note' : 'Tracker';
    const itemWordLower = isSecured ? 'protected file' : isDraw ? 'drawing' : isMd ? 'Markdown file' : isFile ? 'plain text note' : 'tracker';
    const canShare = Boolean(tab && (tab.type === 'tracker' || tab.type === 'plain' || tab.type === 'md' || tab.type === 'draw' || (isSecured && tab.type !== 'pdf' && tab.type !== 'excel')));
    const isShared = Boolean(canShare && tab.syncShareCode);
    const isRestricted = Boolean(tab && tab.syncRestricted);
    const isViewer = Boolean(tab && tab.syncRole === 'viewer');
    const ownerShareCode = (tab && tab.syncOwnerShareCode) || '';
    const hasCustomUrl = Boolean(firebaseDbUrl && firebaseDbUrl.trim() && firebaseDbUrl.trim() !== defaultDbUrl);
    let activePane = !canShare || initialMode === 'join' ? 'join' : 'share';
    const displayShareCode = isShared ? (tab.syncShareCode || '') : '';
    const qrSvgHtml = isShared && Glyph.UI && typeof Glyph.UI.buildQrSvg === 'function'
      ? Glyph.UI.buildQrSvg(displayShareCode, 148)
      : '';

    const rulesSnippet =
      rulesJson ||
      JSON.stringify(
        {
          rules: {
            '.read': false,
            '.write': false,
            glyph_trackers: {
              '.read': false,
              '.write': false,
              $room: {
                '.read': '$room.length >= 16 && $room.length <= 64',
                '.write': "$room.length >= 16 && $room.length <= 64 && (newData.exists() || $room.beginsWith('_glyph_probe_'))",
                '.validate': "newData.hasChildren(['v', 'iv', 'tag', 'ct', 'sender', 'rev', 'updatedAt'])",
                v: { '.validate': 'newData.val() === 1' },
                iv: { '.validate': 'newData.isString() && newData.val().length <= 32' },
                tag: { '.validate': 'newData.isString() && newData.val().length <= 32' },
                ct: { '.validate': 'newData.isString() && newData.val().length <= 200000' },
                sender: { '.validate': 'newData.isString() && newData.val().length <= 64' },
                rev: { '.validate': 'newData.isNumber()' },
                updatedAt: { '.validate': 'newData.isNumber()' },
                $other: { '.validate': false }
              }
            }
          }
        },
        null,
        2
      );

    Glyph.UI.openModal({
      title: canShare
        ? (isSecured ? 'Live Sync — Protected File' : isDraw ? 'Live Sync — Drawing & Charts' : isMd ? 'Live Sync — Markdown File' : isFile ? 'Live Sync — Plain Text Note' : 'Shared Tracker — Real-Time Auto-Sync')
        : 'Live Sync — Join Shared File or Tracker',
      cardClass: 'sync-modal-card',
      bodyHtml: `
        ${canShare ? `
        <div class="segmented sync-mode-seg" id="sync-mode-seg">
          <button type="button" data-sm="share" class="${activePane === 'share' ? 'active' : ''}">Share This ${itemWord}</button>
          <button type="button" data-sm="join" class="${activePane === 'join' ? 'active' : ''}">Join Shared Note / Tracker</button>
        </div>
        ` : ''}

        <div id="sync-pane-share" class="${activePane === 'share' && canShare ? '' : 'hide'}">
          ${isShared ? `
            <div class="sync-live-banner">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="trk-sync-dot live"></span>
                <strong>Live Sync Active (End-to-End AES-256-GCM Encrypted)</strong>
                ${isRestricted ? `<span class="sync-role-badge">${isViewer ? 'View-Only (Owner edits)' : 'Restricted · View-only for others'}</span>` : ''}
                ${isSecured ? `<span class="sync-role-badge lock">Password-Protected Sync</span>` : ''}
              </div>
              <p>${isSecured
                ? 'This protected file syncs encrypted ciphertext only — recipients must enter your file Password / PIN to view it.'
                : isRestricted
                  ? (isViewer ? 'You joined in View-Only mode. Live edits from the owner appear automatically.' : 'Only you (the creator) can edit this room. Anyone joining with the Share Code below can view updates live in read-only mode.')
                  : 'Changes made on Desktop GlyphBook or GlyphBook Mobile update automatically in real time. The cloud database only ever stores encrypted ciphertext.'}</p>
            </div>
            <div class="sync-qr-row">
              ${qrSvgHtml ? `
              <div class="sync-qr-col">
                <div class="sync-qr-box" id="sync-qr-box" title="Click to view Large QR for easy scanning">${qrSvgHtml}</div>
                <div style="display:flex;gap:5px;justify-content:center;width:100%">
                  <button type="button" class="btn-secondary sync-qr-zoom-btn" id="sync-qr-enlarge-btn" title="Open big scannable QR code">${Glyph.Icons.expand}<span>Large</span></button>
                  <button type="button" class="btn-secondary sync-qr-zoom-btn" id="sync-qr-export-btn" title="Export QR as PNG image"><span>Export QR</span></button>
                </div>
                <div class="sync-qr-caption">Scan or Export QR PNG</div>
              </div>
              ` : ''}
              <div class="sync-code-col">
                <div class="trk-modal-field" style="margin-bottom:8px">
                  <label>${isRestricted && !isViewer ? 'Viewer Share Code (Read-Only for others)' : 'Share Code (paste on Desktop or scan QR on Phone)'}</label>
                  <textarea id="sync-share-code-out" class="find-input sync-code-box" rows="4" readonly>${esc(displayShareCode)}</textarea>
                </div>
                <div class="sync-code-actions">
                  <button type="button" class="btn-primary" id="sync-copy-code">${Glyph.Icons.copy} Copy Share Code</button>
                  <button type="button" class="btn-danger" id="sync-stop-btn">Stop Syncing</button>
                </div>
                ${ownerShareCode && !isViewer ? `
                <details style="margin-top:8px;font-size:11.5px;color:var(--fg-secondary)">
                  <summary style="cursor:pointer">Also edit from your own phone / second PC (Owner Code)</summary>
                  <div style="display:flex;gap:6px;margin-top:6px">
                    <input type="text" class="find-input" id="sync-owner-code-out" readonly value="${escAttr(ownerShareCode)}" style="flex:1;height:28px;font-size:11px">
                    <button type="button" class="btn-secondary" id="sync-copy-owner-code" style="height:28px;font-size:11px;white-space:nowrap">Copy Owner Code</button>
                  </div>
                </details>` : ''}
              </div>
            </div>
          ` : `
            <div class="sync-ready-hero">
              <div class="sync-ready-top">
                <span class="sync-ready-badge"><span class="trk-sync-dot live"></span>Ready · Zero Setup</span>
                <span class="sync-ready-enc">${isSecured ? 'Double-Encrypted · Password Required to View' : 'AES-256-GCM End-to-End Encrypted'}</span>
              </div>
              <p class="sync-ready-desc">
                Share this ${itemWordLower} in <b>1 click</b> between Desktop GlyphBook &amp; GlyphBook Mobile — no account or Firebase setup required.${isSecured ? ' Because this file is password-protected, only encrypted ciphertext is synced and receivers must enter the file password to unlock it.' : ' All content is encrypted locally before upload.'}
              </p>
              <label class="sync-restrict-opt">
                <input type="checkbox" id="sync-restricted-chk">
                <span><b>Restricted sharing</b> — Only you can edit; others can view live in read-only mode</span>
              </label>
              <div class="sync-ready-actions">
                <button type="button" class="btn-primary ai-grad-btn" id="sync-start-btn">${Glyph.Icons.shareSync} Start Live Sync &amp; Generate QR / Code</button>
              </div>
              <div id="sync-url-feedback" class="sync-feedback"></div>
            </div>

            <details class="sync-guide-details" id="sync-adv-details" ${hasCustomUrl ? 'open' : ''}>
              <summary>Advanced: Use Your Own Firebase Database (Optional)</summary>
              <div class="sync-adv-body">
                <div class="sync-adv-note">
                  Leave empty to use Glyph's built-in sync server, or paste your own free Firebase Realtime Database URL for a private team database.
                </div>
                <div class="trk-modal-field" style="margin-top:8px">
                  <label>Custom Firebase Realtime Database URL (optional)</label>
                  <div style="display:flex;gap:6px">
                    <input type="text" id="sync-db-url" class="find-input" style="height:32px;flex:1" placeholder="Default: Glyph Built-in Cloud Sync" value="${escAttr(hasCustomUrl ? firebaseDbUrl : '')}">
                    <button type="button" class="btn-secondary" id="sync-test-url" style="height:32px;white-space:nowrap">Test</button>
                    <button type="button" class="btn-secondary" id="sync-reset-default" style="height:32px;white-space:nowrap" title="Use Glyph's built-in sync server">Default</button>
                  </div>
                </div>
                <ol class="sync-guide-steps">
                  <li>Create a free project at <b>console.firebase.google.com</b> (Spark Plan — $0, no card).</li>
                  <li>Open <b>Build → Realtime Database → Create Database</b>.</li>
                  <li>In the <b>Rules</b> tab, paste these hardened Rules and click <b>Publish</b>:
                    <pre class="sync-rules-pre" id="sync-rules-pre">${esc(rulesSnippet)}</pre>
                    <button type="button" class="btn-secondary" id="sync-copy-rules" style="height:24px;font-size:11px;margin-top:4px">Copy Hardened Rules JSON</button>
                  </li>
                  <li>Paste your database URL above and click <b>Test</b>.</li>
                </ol>
              </div>
            </details>
          `}
        </div>

        <div id="sync-pane-join" class="${activePane === 'join' || !canShare ? '' : 'hide'}">
          <div class="sync-intro-box">
            Paste any <b>GLYPH1:…</b> Share Code or upload a <b>QR code image</b> to open a live synced <b>Plain Text</b>, <b>Markdown</b>, <b>Drawing</b>, <b>Protected Note</b>, or <b>TODO Tracker</b>.
          </div>
          <div class="trk-modal-field">
            <label>Share Code</label>
            <textarea id="sync-join-code" class="find-input sync-code-box" rows="3" placeholder="Paste GLYPH1:… Share Code here"></textarea>
            <div id="sync-join-feedback" class="sync-feedback"></div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px">
            <label class="btn-secondary" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px">
              <span>Upload QR Image</span>
              <input type="file" id="sync-qr-upload-inp" accept="image/*" style="display:none">
            </label>
            <button type="button" class="btn-primary" id="sync-join-btn">Join &amp; Open Live</button>
          </div>
        </div>
      `,
      footerHtml: `<button type="button" class="btn-secondary" data-modal-done>Close</button>`,
      onBind(el, close) {
        el.querySelector('[data-modal-done]').addEventListener('click', close);

        const paneShare = el.querySelector('#sync-pane-share');
        const paneJoin = el.querySelector('#sync-pane-join');
        el.querySelectorAll('#sync-mode-seg button').forEach((btn) => {
          btn.addEventListener('click', () => {
            activePane = btn.dataset.sm;
            el.querySelectorAll('#sync-mode-seg button').forEach((b) => b.classList.toggle('active', b === btn));
            paneShare.classList.toggle('hide', activePane !== 'share');
            paneJoin.classList.toggle('hide', activePane !== 'join');
            if (activePane === 'join') el.querySelector('#sync-join-code')?.focus();
          });
        });

        const openLargeQr = () => {
          if (!tab || !tab.syncShareCode || !Glyph.UI || !Glyph.UI.buildQrSvg) return;
          const existing = document.getElementById('sync-qr-lightbox');
          if (existing) existing.remove();
          const bigSvg = Glyph.UI.buildQrSvg(tab.syncShareCode, 340);
          if (!bigSvg) return;
          const lb = document.createElement('div');
          lb.id = 'sync-qr-lightbox';
          lb.className = 'sync-qr-lightbox';
          lb.innerHTML = `
            <div class="sync-qr-lightbox-inner">
              <div class="sync-qr-lightbox-title">${esc(tab.name || (isFile ? 'Live Shared Note' : 'Live Shared Tracker'))}</div>
              <div class="sync-qr-lightbox-sub">Scan with Glyph Mobile camera</div>
              <div class="sync-qr-lightbox-card">${bigSvg}</div>
              <div style="display:flex;gap:8px;justify-content:center">
                <button type="button" class="btn-secondary" id="sync-qr-lb-export">Export QR (PNG)</button>
                <button type="button" class="btn-primary" id="sync-qr-lb-close">Close Large QR</button>
              </div>
            </div>
          `;
          const cleanup = () => {
            document.removeEventListener('keydown', onEsc, true);
            lb.remove();
          };
          const onEsc = (ev) => {
            if (ev.key === 'Escape') {
              ev.stopPropagation();
              cleanup();
            }
          };
          document.addEventListener('keydown', onEsc, true);
          lb.querySelector('#sync-qr-lb-export')?.addEventListener('click', (ev) => {
            ev.stopPropagation();
            exportQrPng(tab.syncShareCode, tab.name || itemWord);
          });
          lb.addEventListener('click', (ev) => {
            if (ev.target === lb || ev.target.closest('#sync-qr-lb-close')) cleanup();
          });
          document.body.appendChild(lb);
        };
        el.querySelector('#sync-qr-box')?.addEventListener('click', openLargeQr);
        el.querySelector('#sync-qr-enlarge-btn')?.addEventListener('click', openLargeQr);
        el.querySelector('#sync-qr-export-btn')?.addEventListener('click', () => {
          if (tab && tab.syncShareCode) exportQrPng(tab.syncShareCode, tab.name || itemWord);
        });

        el.querySelector('#sync-copy-code')?.addEventListener('click', async () => {
          const code = el.querySelector('#sync-share-code-out')?.value || '';
          if (global.api && global.api.clipboardWrite) await global.api.clipboardWrite(code);
          else await navigator.clipboard?.writeText(code).catch(() => {});
          Glyph.UI.toast('Share Code copied to clipboard!', 'success');
        });
        el.querySelector('#sync-copy-owner-code')?.addEventListener('click', async () => {
          const code = el.querySelector('#sync-owner-code-out')?.value || '';
          if (global.api && global.api.clipboardWrite) await global.api.clipboardWrite(code);
          else await navigator.clipboard?.writeText(code).catch(() => {});
          Glyph.UI.toast('Owner Edit Code copied!', 'success');
        });

        el.querySelector('#sync-stop-btn')?.addEventListener('click', async () => {
          const ok = await Glyph.UI.confirmModal({
            title: `Stop Live Sync for this ${itemWord}?`,
            message: 'Your local copy stays open in Glyph, and future edits will no longer sync with other devices.',
            confirmLabel: 'Stop Syncing',
            cancelLabel: 'Keep Live',
            danger: true
          });
          if (!ok) return;
          close();
          if (typeof onStopShare === 'function') onStopShare();
        });

        el.querySelector('#sync-copy-rules')?.addEventListener('click', async () => {
          if (global.api && global.api.clipboardWrite) await global.api.clipboardWrite(rulesSnippet);
          else await navigator.clipboard?.writeText(rulesSnippet).catch(() => {});
          Glyph.UI.toast('Hardened Firebase Rules JSON copied', 'success');
        });

        const urlInp = el.querySelector('#sync-db-url');
        const urlFb = el.querySelector('#sync-url-feedback');
        const testBtn = el.querySelector('#sync-test-url');
        const resetBtn = el.querySelector('#sync-reset-default');
        const startBtn = el.querySelector('#sync-start-btn');

        resetBtn?.addEventListener('click', () => {
          if (urlInp) urlInp.value = '';
          if (typeof onSaveDbUrl === 'function') onSaveDbUrl('');
          if (urlFb) {
            urlFb.textContent = 'Using Glyph built-in cloud sync server.';
            urlFb.className = 'sync-feedback ok';
          }
        });

        testBtn?.addEventListener('click', async () => {
          const raw = (urlInp && urlInp.value.trim()) || '';
          testBtn.disabled = true;
          urlFb.textContent = raw
            ? 'Testing custom Firebase Realtime Database…'
            : 'Testing Glyph built-in cloud sync server…';
          urlFb.className = 'sync-feedback';
          const res = global.api && global.api.sync ? await global.api.sync.testDbUrl({ dbUrl: raw }) : { ok: false, error: 'Desktop app required' };
          testBtn.disabled = false;
          if (res && res.ok) {
            if (raw && !res.isDefault) {
              urlInp.value = res.dbUrl;
              if (typeof onSaveDbUrl === 'function') onSaveDbUrl(res.dbUrl);
            }
            urlFb.textContent = res.isDefault
              ? '✓ Connected to Glyph built-in cloud sync! Hardened rules verified.'
              : '✓ Connected to custom Firebase! Read/write rules verified.';
            urlFb.className = 'sync-feedback ok';
          } else {
            urlFb.textContent = (res && res.error) || 'Connection test failed.';
            urlFb.className = 'sync-feedback error';
          }
        });

        startBtn?.addEventListener('click', async () => {
          const raw = (urlInp && urlInp.value.trim()) || '';
          const restricted = Boolean(el.querySelector('#sync-restricted-chk')?.checked);
          startBtn.disabled = true;
          urlFb.textContent = `Encrypting ${itemWordLower} & creating live room…`;
          urlFb.className = 'sync-feedback';
          const res = typeof onStartShare === 'function' ? await onStartShare(raw, { restricted }) : { ok: false, error: 'Unavailable' };
          if (res && res.ok) {
            if (typeof onSaveDbUrl === 'function') onSaveDbUrl(raw && !res.isDefault ? (res.dbUrl || raw) : '');
            close();
            // Re-open directly on the Share Code + QR view so user can copy or scan immediately!
            openShareModal({
              tab,
              modeKind: isDraw ? 'draw' : isFile ? 'file' : 'tracker',
              firebaseDbUrl: raw && !res.isDefault ? (res.dbUrl || raw) : '',
              defaultDbUrl,
              rulesJson,
              initialMode: 'share',
              onSaveDbUrl,
              onStartShare,
              onStopShare,
              onJoinRoom
            });
            Glyph.UI.toast(`Live Sync started! Copy the code or scan the QR with Glyph Mobile.`, 'success');
          } else {
            startBtn.disabled = false;
            urlFb.textContent = (res && res.error) || 'Could not start sharing.';
            urlFb.className = 'sync-feedback error';
          }
        });

        const joinInp = el.querySelector('#sync-join-code');
        const joinFb = el.querySelector('#sync-join-feedback');
        const joinBtn = el.querySelector('#sync-join-btn');
        const qrUploadInp = el.querySelector('#sync-qr-upload-inp');

        qrUploadInp?.addEventListener('change', (ev) => {
          const file = ev.target.files && ev.target.files[0];
          ev.target.value = '';
          if (!file) return;
          if (typeof global.jsQR !== 'function') {
            joinFb.textContent = 'QR decoder unavailable — paste the Share Code above.';
            joinFb.className = 'sync-feedback error';
            return;
          }
          joinFb.textContent = 'Scanning QR image…';
          joinFb.className = 'sync-feedback';
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              const tryDecode = (maxDim) => {
                const scale = maxDim ? Math.min(1, maxDim / Math.max(img.width, img.height)) : 1;
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(img.width * scale));
                c.height = Math.max(1, Math.round(img.height * scale));
                const ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0, c.width, c.height);
                const data = ctx.getImageData(0, 0, c.width, c.height);
                return global.jsQR(data.data, data.width, data.height, { inversionAttempts: 'attemptBoth' });
              };
              const hit = tryDecode(1200) || tryDecode(640) || tryDecode(0);
              if (hit && hit.data && hit.data.trim().startsWith('GLYPH1:')) {
                joinInp.value = hit.data.trim();
                joinFb.textContent = '✓ QR code detected! Joining live room…';
                joinFb.className = 'sync-feedback ok';
                joinBtn.click();
              } else {
                joinFb.textContent = 'No GlyphBook Share QR found in that image. Try a clearer crop.';
                joinFb.className = 'sync-feedback error';
              }
            };
            img.onerror = () => {
              joinFb.textContent = 'Could not read that image file.';
              joinFb.className = 'sync-feedback error';
            };
            img.src = String(reader.result || '');
          };
          reader.readAsDataURL(file);
        });

        joinBtn?.addEventListener('click', async () => {
          const code = (joinInp && joinInp.value.trim()) || '';
          if (!code) {
            joinFb.textContent = 'Please paste a Share Code (starts with GLYPH1:).';
            joinFb.className = 'sync-feedback error';
            joinInp?.focus();
            return;
          }
          joinBtn.disabled = true;
          joinFb.textContent = 'Connecting & decrypting live room…';
          joinFb.className = 'sync-feedback';
          const res = typeof onJoinRoom === 'function' ? await onJoinRoom(code) : { ok: false, error: 'Unavailable' };
          if (res && res.ok) {
            close();
            Glyph.UI.toast(
              res.kind === 'file' ? 'Joined Live Shared Note!' : 'Joined Shared Tracker — live sync active!',
              'success'
            );
          } else {
            joinBtn.disabled = false;
            joinFb.textContent = (res && res.error) || 'Could not join shared room.';
            joinFb.className = 'sync-feedback error';
          }
        });
      }
    });
  }

  Glyph.Tracker = {
    init,
    loadTab,
    createDefaultData,
    createEmptyRow,
    parseOrCreate,
    mergeRemoteData,
    applyRemoteUpdateToActive,
    setSyncState,
    openShareModal,
    fromPlainText,
    serialize,
    getStats,
    toMarkdown,
    toCsv,
    toExportHtml,
    undo,
    redo,
    clearTabHistory,
    scrollToSection
  };
})(window);
