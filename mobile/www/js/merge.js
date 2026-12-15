'use strict';

(function (global) {
  const GM = (global.GlyphMobile = global.GlyphMobile || {});

  const DEFAULT_COLUMNS = [
    { id: 'done', name: 'Done', type: 'checkbox' },
    { id: 'task', name: 'Task', type: 'text' },
    { id: 'priority', name: 'Priority', type: 'select', options: ['High', 'Medium', 'Low'] },
    { id: 'due', name: 'Due Date', type: 'date' },
    { id: 'notes', name: 'Notes', type: 'text' }
  ];

  const SECTION_COLORS = ['#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4'];

  function genId(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function createDefaultTracker(title = 'TODO Tracker') {
    const now = Date.now();
    return {
      version: 1,
      title,
      titleUpdatedAt: now,
      columns: DEFAULT_COLUMNS.map((c) => ({ ...c, ...(c.options ? { options: [...c.options] } : {}) })),
      sections: [
        {
          id: genId('sec'),
          name: 'To Do',
          color: '#3b82f6',
          collapsed: false,
          updatedAt: now,
          rows: [
            {
              id: genId('row'),
              updatedAt: now,
              cellTimes: { done: now, task: now, priority: now },
              cells: { done: false, task: 'Plan next milestone', priority: 'Medium', due: '', notes: '' }
            }
          ]
        },
        {
          id: genId('sec'),
          name: 'In Progress',
          color: '#f59e0b',
          collapsed: false,
          updatedAt: now,
          rows: []
        },
        {
          id: genId('sec'),
          name: 'Done',
          color: '#10b981',
          collapsed: false,
          updatedAt: now,
          rows: []
        }
      ],
      deletedSections: {},
      deletedRows: {}
    };
  }

  function createEmptyRow(columns) {
    const now = Date.now();
    const cells = {};
    const cellTimes = {};
    for (const col of columns) {
      cells[col.id] = col.type === 'checkbox' ? false : col.type === 'select' ? (col.options && col.options[0]) || '' : '';
      cellTimes[col.id] = now;
    }
    return { id: genId('row'), updatedAt: now, cellTimes, cells };
  }

  function normalizeTrackerData(raw, fallbackTitle = 'TODO Tracker') {
    const src = raw && typeof raw === 'object' ? raw : {};
    const columns =
      Array.isArray(src.columns) && src.columns.length
        ? src.columns.map((c, idx) => ({
            id: String((c && c.id) || `col_${idx}`),
            name: String((c && c.name) || 'Field'),
            type: ['checkbox', 'text', 'select', 'date', 'number', 'url'].includes(c && c.type) ? c.type : 'text',
            ...(c && c.type === 'select'
              ? { options: Array.isArray(c.options) && c.options.length ? c.options.map(String) : ['High', 'Medium', 'Low'] }
              : {})
          }))
        : DEFAULT_COLUMNS.map((c) => ({ ...c, ...(c.options ? { options: [...c.options] } : {}) }));

    const sections = Array.isArray(src.sections)
      ? src.sections.map((s, si) => ({
          id: String((s && s.id) || genId('sec')),
          name: String((s && s.name) || `Section ${si + 1}`),
          color: String((s && s.color) || SECTION_COLORS[si % SECTION_COLORS.length]),
          collapsed: Boolean(s && s.collapsed),
          updatedAt: Number(s && s.updatedAt) || 0,
          rows: Array.isArray(s && s.rows)
            ? s.rows.map((r) => {
                const cells = {};
                const rCells = (r && r.cells && typeof r.cells === 'object') ? r.cells : {};
                for (const col of columns) {
                  const v = rCells[col.id];
                  if (col.type === 'checkbox') cells[col.id] = Boolean(v);
                  else cells[col.id] = v == null ? '' : v;
                }
                const cellTimes = r && r.cellTimes && typeof r.cellTimes === 'object' ? { ...r.cellTimes } : {};
                return {
                  id: String((r && r.id) || genId('row')),
                  updatedAt: Number(r && r.updatedAt) || 0,
                  cellTimes,
                  cells
                };
              })
            : []
        }))
      : [];

    const deletedSections = src.deletedSections && typeof src.deletedSections === 'object' ? { ...src.deletedSections } : {};
    const deletedRows = src.deletedRows && typeof src.deletedRows === 'object' ? { ...src.deletedRows } : {};

    return {
      version: 1,
      title: String(src.title || fallbackTitle),
      titleUpdatedAt: Number(src.titleUpdatedAt) || 0,
      columns,
      sections,
      deletedSections,
      deletedRows
    };
  }

  /**
   * 100% compatible with Desktop Glyph's Tracker.mergeRemoteData (row/cell LWW + tombstones).
   */
  function mergeTrackerRemoteData(localRaw, remoteRaw) {
    const local = normalizeTrackerData(localRaw);
    const remote = normalizeTrackerData(remoteRaw, local.title);

    const deletedSections = { ...(local.deletedSections || {}) };
    for (const [sid, ts] of Object.entries(remote.deletedSections || {})) {
      deletedSections[sid] = Math.max(Number(deletedSections[sid]) || 0, Number(ts) || 0);
    }
    const deletedRows = { ...(local.deletedRows || {}) };
    for (const [rid, ts] of Object.entries(remote.deletedRows || {})) {
      deletedRows[rid] = Math.max(Number(deletedRows[rid]) || 0, Number(ts) || 0);
    }

    const colMap = new Map();
    const mergedCols = [];
    for (const c of remote.columns) {
      colMap.set(c.id, { ...c, ...(c.options ? { options: [...c.options] } : {}) });
      mergedCols.push(colMap.get(c.id));
    }
    for (const c of local.columns) {
      if (!colMap.has(c.id)) {
        const copy = { ...c, ...(c.options ? { options: [...c.options] } : {}) };
        colMap.set(c.id, copy);
        mergedCols.push(copy);
      }
    }

    const rowLocationLocal = new Map();
    const rowLocationRemote = new Map();
    local.sections.forEach((sec) => sec.rows.forEach((r) => rowLocationLocal.set(r.id, { secId: sec.id, row: r })));
    remote.sections.forEach((sec) => sec.rows.forEach((r) => rowLocationRemote.set(r.id, { secId: sec.id, row: r })));

    const mergeRow = (lRow, rRow) => {
      if (!lRow) return rRow;
      if (!rRow) return lRow;
      const cells = {};
      const cellTimes = {};
      for (const col of mergedCols) {
        const lt = Number((lRow.cellTimes && lRow.cellTimes[col.id]) || lRow.updatedAt || 0);
        const rt = Number((rRow.cellTimes && rRow.cellTimes[col.id]) || rRow.updatedAt || 0);
        if (rt >= lt) {
          cells[col.id] = rRow.cells[col.id];
          cellTimes[col.id] = rt;
        } else {
          cells[col.id] = lRow.cells[col.id];
          cellTimes[col.id] = lt;
        }
      }
      return {
        id: lRow.id,
        updatedAt: Math.max(Number(lRow.updatedAt) || 0, Number(rRow.updatedAt) || 0),
        cellTimes,
        cells
      };
    };

    const allSecIds = [];
    const seenSec = new Set();
    for (const s of remote.sections) {
      if (!seenSec.has(s.id)) { seenSec.add(s.id); allSecIds.push(s.id); }
    }
    for (const s of local.sections) {
      if (!seenSec.has(s.id)) { seenSec.add(s.id); allSecIds.push(s.id); }
    }

    const localSecMap = new Map(local.sections.map((s) => [s.id, s]));
    const remoteSecMap = new Map(remote.sections.map((s) => [s.id, s]));
    const assignedRowIds = new Set();
    const mergedSections = [];

    for (const sid of allSecIds) {
      const lSec = localSecMap.get(sid);
      const rSec = remoteSecMap.get(sid);
      const delTs = Number(deletedSections[sid]) || 0;
      const latestSecTs = Math.max(Number(lSec && lSec.updatedAt) || 0, Number(rSec && rSec.updatedAt) || 0);
      if (delTs > 0 && delTs >= latestSecTs) continue;

      const useRemoteMeta = !lSec || (rSec && (Number(rSec.updatedAt) || 0) >= (Number(lSec.updatedAt) || 0));
      const baseMeta = useRemoteMeta ? rSec : lSec;

      const rowOrder = [];
      const seenRow = new Set();
      if (rSec) {
        for (const r of rSec.rows) {
          if (!seenRow.has(r.id)) { seenRow.add(r.id); rowOrder.push(r.id); }
        }
      }
      if (lSec) {
        for (const r of lSec.rows) {
          if (!seenRow.has(r.id)) { seenRow.add(r.id); rowOrder.push(r.id); }
        }
      }

      const mergedRows = [];
      for (const rid of rowOrder) {
        if (assignedRowIds.has(rid)) continue;
        const lLoc = rowLocationLocal.get(rid);
        const rLoc = rowLocationRemote.get(rid);
        const lRow = lLoc && lLoc.row;
        const rRow = rLoc && rLoc.row;
        const rowDelTs = Number(deletedRows[rid]) || 0;
        const maxRowTs = Math.max(Number(lRow && lRow.updatedAt) || 0, Number(rRow && rRow.updatedAt) || 0);
        if (rowDelTs > 0 && rowDelTs >= maxRowTs) continue;

        if (lLoc && rLoc && lLoc.secId !== rLoc.secId) {
          const winnerSecId = (Number(rRow.updatedAt) || 0) >= (Number(lRow.updatedAt) || 0) ? rLoc.secId : lLoc.secId;
          if (winnerSecId !== sid) continue;
        }
        assignedRowIds.add(rid);
        mergedRows.push(mergeRow(lRow, rRow));
      }

      mergedSections.push({
        id: sid,
        name: baseMeta.name,
        color: baseMeta.color,
        collapsed: lSec ? Boolean(lSec.collapsed) : Boolean(baseMeta.collapsed),
        updatedAt: latestSecTs,
        rows: mergedRows
      });
    }

    const useRemoteTitle = (Number(remote.titleUpdatedAt) || 0) >= (Number(local.titleUpdatedAt) || 0);
    return normalizeTrackerData({
      version: 1,
      title: useRemoteTitle ? remote.title : local.title,
      titleUpdatedAt: Math.max(Number(local.titleUpdatedAt) || 0, Number(remote.titleUpdatedAt) || 0),
      columns: mergedCols,
      sections: mergedSections,
      deletedSections,
      deletedRows
    });
  }

  /* ---------- 3-Way Plain Text Line Merge (matches Desktop Glyph.UI.mergeText3Way) ---------- */
  function diffLinesToHunks(baseLines, targetLines) {
    const bLen = baseLines.length;
    const tLen = targetLines.length;
    let pref = 0;
    while (pref < bLen && pref < tLen && baseLines[pref] === targetLines[pref]) pref++;
    let suff = 0;
    while (
      suff < bLen - pref &&
      suff < tLen - pref &&
      baseLines[bLen - 1 - suff] === targetLines[tLen - 1 - suff]
    ) {
      suff++;
    }
    const bMid = baseLines.slice(pref, bLen - suff);
    const tMid = targetLines.slice(pref, tLen - suff);
    if (!bMid.length && !tMid.length) return [];

    const m = bMid.length;
    const n = tMid.length;
    if (m * n > 400000) return [{ bStart: pref, bEnd: bLen - suff, lines: tMid }];

    const stride = n + 1;
    const dp = new Int32Array((m + 1) * stride);
    for (let i = m - 1; i >= 0; i--) {
      const row = i * stride;
      const nextRow = (i + 1) * stride;
      for (let j = n - 1; j >= 0; j--) {
        if (bMid[i] === tMid[j]) dp[row + j] = dp[nextRow + j + 1] + 1;
        else dp[row + j] = dp[nextRow + j] >= dp[row + j + 1] ? dp[nextRow + j] : dp[row + j + 1];
      }
    }
    const pairs = [];
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (bMid[i] === tMid[j]) { pairs.push([i, j]); i++; j++; }
      else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) i++;
      else j++;
    }
    pairs.push([m, n]);

    const hunks = [];
    let bi = 0, ti = 0;
    for (const [mb, mt] of pairs) {
      if (bi < mb || ti < mt) {
        hunks.push({ bStart: pref + bi, bEnd: pref + mb, lines: tMid.slice(ti, mt) });
      }
      bi = mb + 1;
      ti = mt + 1;
    }
    return hunks;
  }

  function mergeText3Way(baseText, localText, remoteText) {
    const local = String(localText ?? '').replace(/\r\n/g, '\n');
    const remote = String(remoteText ?? '').replace(/\r\n/g, '\n');
    if (local === remote) return local;
    if (baseText == null) return remote;
    const base = String(baseText).replace(/\r\n/g, '\n');
    if (local === base) return remote;
    if (remote === base) return local;

    const baseLines = base.split('\n');
    const hunksA = diffLinesToHunks(baseLines, local.split('\n'));
    const hunksB = diffLinesToHunks(baseLines, remote.split('\n'));

    const out = [];
    let cursor = 0, ia = 0, ib = 0;
    const applyRange = (hunks, sIdx, eIdx, cStart, cEnd) => {
      const res = [];
      let pos = cStart;
      for (let k = sIdx; k < eIdx; k++) {
        const h = hunks[k];
        while (pos < h.bStart) res.push(baseLines[pos++]);
        for (const l of h.lines) res.push(l);
        pos = h.bEnd;
      }
      while (pos < cEnd) res.push(baseLines[pos++]);
      return res;
    };
    const overlaps = (a, b) => (a.bStart === a.bEnd && b.bStart === b.bEnd ? a.bStart === b.bStart : a.bStart < b.bEnd && b.bStart < a.bEnd);

    while (ia < hunksA.length || ib < hunksB.length) {
      const a = ia < hunksA.length ? hunksA[ia] : null;
      const b = ib < hunksB.length ? hunksB[ib] : null;
      if (!b || (a && !overlaps(a, b) && (a.bEnd < b.bStart || (a.bEnd === b.bStart && a.bStart < b.bStart)))) {
        while (cursor < a.bStart) out.push(baseLines[cursor++]);
        for (const l of a.lines) out.push(l);
        cursor = a.bEnd;
        ia++;
        continue;
      }
      if (!a || (!overlaps(a, b) && (b.bEnd < a.bStart || (b.bEnd === a.bStart && b.bStart < a.bStart)))) {
        while (cursor < b.bStart) out.push(baseLines[cursor++]);
        for (const l of b.lines) out.push(l);
        cursor = b.bEnd;
        ib++;
        continue;
      }
      const sIa = ia, sIb = ib;
      let cStart = Math.min(a.bStart, b.bStart);
      let cEnd = Math.max(a.bEnd, b.bEnd);
      ia++; ib++;
      let expanded = true;
      while (expanded) {
        expanded = false;
        while (ia < hunksA.length && (hunksA[ia].bStart < cEnd || (hunksA[ia].bStart === cEnd && hunksA[ia].bEnd === cEnd))) {
          cEnd = Math.max(cEnd, hunksA[ia].bEnd); ia++; expanded = true;
        }
        while (ib < hunksB.length && (hunksB[ib].bStart < cEnd || (hunksB[ib].bStart === cEnd && hunksB[ib].bEnd === cEnd))) {
          cEnd = Math.max(cEnd, hunksB[ib].bEnd); ib++; expanded = true;
        }
      }
      while (cursor < cStart) out.push(baseLines[cursor++]);
      const localSlice = applyRange(hunksA, sIa, ia, cStart, cEnd);
      const remoteSlice = applyRange(hunksB, sIb, ib, cStart, cEnd);
      if (localSlice.join('\n') === remoteSlice.join('\n')) {
        for (const l of localSlice) out.push(l);
      } else if (!localSlice.length) {
        for (const l of remoteSlice) out.push(l);
      } else if (!remoteSlice.length) {
        for (const l of localSlice) out.push(l);
      } else {
        const seen = new Set(localSlice);
        for (const l of localSlice) out.push(l);
        for (const l of remoteSlice) if (!seen.has(l)) out.push(l);
      }
      cursor = cEnd;
    }
    while (cursor < baseLines.length) out.push(baseLines[cursor++]);
    return out.join('\n');
  }

  GM.Merge = {
    DEFAULT_COLUMNS,
    SECTION_COLORS,
    createDefaultTracker,
    createEmptyRow,
    normalizeTrackerData,
    mergeTrackerRemoteData,
    mergeText3Way
  };
})(window);
