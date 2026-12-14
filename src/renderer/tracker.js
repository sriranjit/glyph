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
  let activeTabId = '__trk__';
  let currentData = null;
  let filterQuery = '';
  let draggingRow = null; // { secId, rowId }

  // Per-tab Undo/Redo JSON snapshot stacks
  const tabStacks = new Map(); // tabId -> { undo: string[], redo: string[], lastJson: string }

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
    const cells = {};
    for (const col of columns) {
      if (col.type === 'checkbox') cells[col.id] = false;
      else if (col.type === 'select') cells[col.id] = (col.options && col.options[0]) || '';
      else cells[col.id] = '';
    }
    return { id: uid('row'), cells };
  }

  function createDefaultData(title = 'TODO Tracker') {
    const columns = [
      { id: 'col_done', name: 'Done', type: 'checkbox' },
      { id: 'col_task', name: 'Task', type: 'text' },
      { id: 'col_priority', name: 'Priority', type: 'select', options: ['Medium', 'High', 'Low'] },
      { id: 'col_due', name: 'Due Date', type: 'date' },
      { id: 'col_notes', name: 'Notes', type: 'text' }
    ];
    return {
      version: 1,
      title,
      columns,
      sections: [
        {
          id: 'sec_inprogress',
          name: 'In Progress',
          color: '#3b82f6',
          collapsed: false,
          rows: [createEmptyRow(columns)]
        },
        {
          id: 'sec_queue',
          name: 'Queue',
          color: '#f59e0b',
          collapsed: false,
          rows: [createEmptyRow(columns)]
        },
        {
          id: 'sec_completed',
          name: 'Completed',
          color: '#10b981',
          collapsed: false,
          rows: []
        }
      ]
    };
  }

  function normalizeData(raw, fallbackTitle = 'TODO Tracker') {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.columns) || !Array.isArray(raw.sections)) {
      return createDefaultData(fallbackTitle);
    }
    const columns = raw.columns.length
      ? raw.columns.map((c) => ({
          id: c.id || uid('col'),
          name: String(c.name || 'Field'),
          type: FIELD_TYPES.some((f) => f.value === c.type) ? c.type : 'text',
          options: Array.isArray(c.options) ? c.options.map(String) : undefined
        }))
      : createDefaultData(fallbackTitle).columns;

    const sections = raw.sections.map((s, idx) => ({
      id: s.id || uid('sec'),
      name: String(s.name || `Section ${idx + 1}`),
      color: s.color || SECTION_COLORS[idx % SECTION_COLORS.length],
      collapsed: Boolean(s.collapsed),
      rows: Array.isArray(s.rows)
        ? s.rows.map((r) => ({
            id: r.id || uid('row'),
            cells: r.cells && typeof r.cells === 'object' ? { ...r.cells } : {}
          }))
        : []
    }));

    return {
      version: 1,
      title: String(raw.title || fallbackTitle),
      columns,
      sections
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
            if (options) existingCol.options = options;
            else delete existingCol.options;
          } else {
            const newCol = { id: uid('col'), name, type };
            if (options) newCol.options = options;
            currentData.columns.push(newCol);
            // Populate default cell value for existing rows
            for (const sec of currentData.sections) {
              for (const row of sec.rows) {
                if (type === 'checkbox') row.cells[newCol.id] = false;
                else if (type === 'select') row.cells[newCol.id] = options[0] || '';
                else row.cells[newCol.id] = '';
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
            currentData.columns.splice(colIdx, 1);
            for (const sec of currentData.sections) {
              for (const row of sec.rows) delete row.cells[colId];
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
      return `<td class="trk-td-date"><input type="date" class="trk-cell-input" ${attrs} value="${escAttr(val || '')}"></td>`;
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

    rootEl.innerHTML = `
      <div class="trk-inner">
        <div class="trk-topbar">
          <div class="trk-title-group">
            <span class="trk-title-icon">${Glyph.Icons.tracker}</span>
            <input type="text" class="trk-title-input" id="trk-title-input" value="${escAttr(currentData.title || 'TODO Tracker')}" placeholder="Tracker title…">
          </div>
          <div class="trk-topbar-controls">
            <input type="text" class="trk-filter-input" id="trk-filter-input" value="${escAttr(filterQuery)}" placeholder="Filter tasks…">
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
        commitChange(false, false);
        return;
      }
      if (e.target.classList.contains('trk-sec-name')) {
        const sec = findSection(e.target.dataset.secId);
        if (sec) {
          sec.name = e.target.value;
          commitChange(false, false);
        }
        return;
      }
      if (e.target.classList.contains('trk-cell-input')) {
        const sec = findSection(e.target.dataset.secId);
        const row = findRow(sec, e.target.dataset.rowId);
        if (row) {
          row.cells[e.target.dataset.colId] = e.target.value;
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
          row.cells[e.target.dataset.colId] = Boolean(e.target.checked);
          const doneCol = currentData.columns.find((c) => c.type === 'checkbox');
          const tr = e.target.closest('tr.trk-row');
          if (tr && doneCol && doneCol.id === e.target.dataset.colId) {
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
        if (act === 'addSection') openAddSectionModal();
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
          sec.rows.splice(rIdx, 1);
          commitChange(true, true);
        } else if (act === 'dup') {
          const orig = sec.rows[rIdx];
          sec.rows.splice(rIdx + 1, 0, { id: uid('row'), cells: { ...orig.cells } });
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

  Glyph.Tracker = {
    init,
    loadTab,
    createDefaultData,
    parseOrCreate,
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
