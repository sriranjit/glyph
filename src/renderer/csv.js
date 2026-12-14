'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});
  const esc = (s) => Glyph.Syntax.escHtml(s);

  const PAGE_SIZE = 250;

  let container = null;
  let allRows = [];
  let headers = [];
  let filteredIndices = [];
  let sortCol = -1;
  let sortDir = 1; // 1 asc, -1 desc
  let filterText = '';
  let page = 0;
  let detectedDelim = ',';
  let onToastCb = null;

  function init(el, callbacks) {
    container = el;
    onToastCb = callbacks && callbacks.onToast;
  }

  function applyFilterAndSort() {
    const q = filterText.trim().toLowerCase();
    const bodyCount = Math.max(0, allRows.length - 1);
    const idxs = [];
    for (let i = 1; i <= bodyCount; i++) {
      if (!q) {
        idxs.push(i);
      } else {
        const row = allRows[i];
        for (let c = 0; c < row.length; c++) {
          if (String(row[c] || '').toLowerCase().includes(q)) {
            idxs.push(i);
            break;
          }
        }
      }
    }
    if (sortCol >= 0) {
      idxs.sort((ai, bi) => {
        const av = String((allRows[ai] && allRows[ai][sortCol]) || '').trim();
        const bv = String((allRows[bi] && allRows[bi][sortCol]) || '').trim();
        const an = Number(av);
        const bn = Number(bv);
        if (av !== '' && bv !== '' && !Number.isNaN(an) && !Number.isNaN(bn)) {
          return (an - bn) * sortDir;
        }
        return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' }) * sortDir;
      });
    }
    filteredIndices = idxs;
    const maxPage = Math.max(0, Math.ceil(filteredIndices.length / PAGE_SIZE) - 1);
    if (page > maxPage) page = maxPage;
  }

  function renderTableBody() {
    if (!container) return;
    const tbody = container.querySelector('#csv-tbody');
    const metaEl = container.querySelector('#csv-meta');
    const pagerEl = container.querySelector('#csv-pager');
    if (!tbody) return;

    const total = filteredIndices.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const start = page * PAGE_SIZE;
    const end = Math.min(total, start + PAGE_SIZE);
    const colCount = headers.length;

    const delimName = detectedDelim === '\t' ? 'TSV (Tab)' : detectedDelim === ';' ? 'CSV (Semicolon)' : 'CSV (Comma)';
    if (metaEl) {
      const sortSuffix = sortCol >= 0 && headers[sortCol] ? ` · sorted by ${headers[sortCol]} ${sortDir > 0 ? '▲' : '▼'}` : '';
      metaEl.textContent = `${delimName} · ${Math.max(0, allRows.length - 1).toLocaleString()} rows · ${colCount} cols${filterText ? ` (${total.toLocaleString()} shown)` : ''}${sortSuffix}`;
    }

    if (!total) {
      tbody.innerHTML = `<tr><td colspan="${colCount + 1}" class="sb-empty">No matching rows</td></tr>`;
    } else {
      let html = '';
      for (let k = start; k < end; k++) {
        const rowIdx = filteredIndices[k];
        const row = allRows[rowIdx] || [];
        let cells = `<td class="csv-rn">${rowIdx}</td>`;
        for (let c = 0; c < colCount; c++) {
          const val = row[c] || '';
          cells += `<td class="csv-td csv-c${c % 8}" data-csv-cell="${esc(val)}" title="Click to copy">${esc(val)}</td>`;
        }
        html += `<tr>${cells}</tr>`;
      }
      tbody.innerHTML = html;
    }

    if (pagerEl) {
      if (totalPages <= 1) {
        pagerEl.innerHTML = '';
      } else {
        pagerEl.innerHTML = `
          <button type="button" class="btn-secondary util-mini-btn" data-csv-pg="prev" ${page <= 0 ? 'disabled' : ''}>‹ Prev</button>
          <span style="font-size:11.5px;color:var(--fg-muted)">Page ${page + 1} / ${totalPages}</span>
          <button type="button" class="btn-secondary util-mini-btn" data-csv-pg="next" ${page >= totalPages - 1 ? 'disabled' : ''}>Next ›</button>
        `;
      }
    }
  }

  function render(src) {
    if (!container) return;
    detectedDelim = Glyph.Syntax.detectCsvDelimiter(src);
    allRows = Glyph.Utils.parseDelimitedRows(src, detectedDelim);
    sortCol = -1;
    sortDir = 1;
    filterText = '';
    page = 0;

    if (!allRows.length) {
      container.innerHTML = '<div class="sb-empty" style="padding:48px">No CSV or TSV rows yet. Switch to Source to add comma- or tab-separated data.</div>';
      return;
    }

    const colCount = Math.max(...allRows.map((r) => r.length));
    headers = [];
    for (let c = 0; c < colCount; c++) {
      headers.push(allRows[0][c] || `Column ${c + 1}`);
    }
    applyFilterAndSort();

    const thHtml = headers
      .map(
        (h, c) =>
          `<th class="csv-th" data-csv-sort="${c}" title="Click to sort by ${esc(h)}"><span class="csv-col-dot csv-bg${c % 8}"></span><span>${esc(h)}</span><span class="csv-sort-ind"></span></th>`
      )
      .join('');

    container.innerHTML = `
      <div class="csv-toolbar">
        <span class="csv-meta" id="csv-meta"></span>
        <input type="text" id="csv-filter" class="find-input" style="width:220px;height:28px" placeholder="Filter rows…">
        <button type="button" class="btn-secondary util-mini-btn csv-reset-btn" id="csv-reset-btn" title="Reset sort &amp; filter back to original row order" disabled>↺ Reset</button>
        <button type="button" class="btn-secondary util-mini-btn" id="csv-copy-md">Copy Markdown Table</button>
        <div class="csv-pager" id="csv-pager"></div>
      </div>
      <div class="csv-table-scroll">
        <table class="csv-table">
          <thead><tr><th class="csv-rn-hdr">#</th>${thHtml}</tr></thead>
          <tbody id="csv-tbody"></tbody>
        </table>
      </div>
    `;

    const filterInp = container.querySelector('#csv-filter');
    const resetBtn = container.querySelector('#csv-reset-btn');

    const syncSortAndResetUi = () => {
      const hasChanges = sortCol >= 0 || Boolean(filterText.trim());
      if (resetBtn) {
        resetBtn.disabled = !hasChanges;
        resetBtn.classList.toggle('active', hasChanges);
      }
      container.querySelectorAll('th[data-csv-sort]').forEach((thEl) => {
        const c = Number(thEl.dataset.csvSort);
        const isCur = c === sortCol;
        thEl.classList.toggle('sorted', isCur);
        const ind = thEl.querySelector('.csv-sort-ind');
        if (ind) ind.textContent = isCur ? (sortDir > 0 ? ' ▲' : ' ▼') : '';
      });
    };

    filterInp.addEventListener('input', () => {
      filterText = filterInp.value;
      page = 0;
      applyFilterAndSort();
      syncSortAndResetUi();
      renderTableBody();
    });

    resetBtn.addEventListener('click', () => {
      sortCol = -1;
      sortDir = 1;
      filterText = '';
      page = 0;
      filterInp.value = '';
      applyFilterAndSort();
      syncSortAndResetUi();
      renderTableBody();
      if (onToastCb) onToastCb('CSV table reset to original order', 'info');
    });

    container.querySelector('#csv-copy-md').addEventListener('click', () => {
      try {
        const md = Glyph.Utils.csvToMarkdownTable(src);
        navigator.clipboard?.writeText(md);
        if (onToastCb) onToastCb('Copied as Markdown table', 'success');
      } catch (err) {
        if (onToastCb) onToastCb(err.message, 'error');
      }
    });

    container.querySelector('thead').addEventListener('click', (e) => {
      const th = e.target.closest('[data-csv-sort]');
      if (!th) return;
      const col = Number(th.dataset.csvSort);
      if (sortCol === col) {
        if (sortDir === 1) {
          sortDir = -1;
        } else {
          // 3rd click returns to original unsorted order
          sortCol = -1;
          sortDir = 1;
        }
      } else {
        sortCol = col;
        sortDir = 1;
      }
      page = 0;
      applyFilterAndSort();
      syncSortAndResetUi();
      renderTableBody();
    });

    container.addEventListener('click', (e) => {
      const pgBtn = e.target.closest('[data-csv-pg]');
      if (pgBtn) {
        if (pgBtn.dataset.csvPg === 'prev' && page > 0) page--;
        else if (pgBtn.dataset.csvPg === 'next') page++;
        renderTableBody();
        return;
      }
      const cell = e.target.closest('[data-csv-cell]');
      if (cell) {
        navigator.clipboard?.writeText(cell.dataset.csvCell || '');
        if (onToastCb) onToastCb(`Copied "${(cell.dataset.csvCell || '').slice(0, 36)}"`, 'info');
      }
    });

    syncSortAndResetUi();
    renderTableBody();
  }

  Glyph.CsvView = {
    init,
    render
  };
})(window);
