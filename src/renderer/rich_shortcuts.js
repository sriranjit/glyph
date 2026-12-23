'use strict';

/**
 * Glyph Rich Text Custom Shortcuts & BETA Default Snippets
 *
 * - Empty by default for normal users (users can add any custom formatted shortcut + keybinding).
 * - When BETA Template configuration (`S.betaTemplate`) is enabled, provides the 6 exact
 *   pre-formatted BETA verification shortcuts matching "Re_ Reg__Beta update (Nov 18).eml":
 *     1. Alt+1 ->  -- Working fine - Verified in ACCOUNT_1 (US1) & ACCOUNT_2 (US2) Account
 *     2. Alt+2 ->  - Verified by DEV_NAME
 *     3. Alt+3 ->  -- Not Working
 *     4. Alt+4 ->  - SQL Fix
 *     5. Alt+5 -> Note: TYPE_SOMETHING
 *     6. Alt+6 ->  - Already Went
 */

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const BETA_DEFAULT_SHORTCUTS = Object.freeze([
    {
      id: 'beta_sc_1',
      isBetaDefault: true,
      label: 'Working Fine (US1 & US2)',
      combo: 'Alt+1',
      plainPreview: ' -- Working fine - Verified in ACCOUNT_1 (US1) & ACCOUNT_2 (US2) Account',
      html: ' <span data-ink-color="custom" style="color: #037d0b; font-weight: bold;">-- Working fine</span><b> - Verified in ACCOUNT_1 (US1) &amp; ACCOUNT_2 (US2) Account</b>',
      selectPlaceholder: 'ACCOUNT_1'
    },
    {
      id: 'beta_sc_2',
      isBetaDefault: true,
      label: 'Verified by Dev',
      combo: 'Alt+2',
      plainPreview: ' - Verified by DEV_NAME',
      html: '<b> - Verified by DEV_NAME</b>',
      selectPlaceholder: 'DEV_NAME'
    },
    {
      id: 'beta_sc_3',
      isBetaDefault: true,
      label: 'Not Working',
      combo: 'Alt+3',
      plainPreview: ' -- Not Working',
      html: ' <span data-ink-color="custom" style="color: #a40000; font-weight: bold;">-- Not Working</span>',
      selectPlaceholder: ''
    },
    {
      id: 'beta_sc_4',
      isBetaDefault: true,
      label: 'SQL Fix',
      combo: 'Alt+4',
      plainPreview: ' - SQL Fix',
      html: '<b> - SQL Fix</b>',
      selectPlaceholder: ''
    },
    {
      id: 'beta_sc_5',
      isBetaDefault: true,
      label: 'Note (Red)',
      combo: 'Alt+5',
      plainPreview: 'Note: TYPE_SOMETHING',
      html: '<span data-ink-color="custom" style="color: #a40000;"><b>Note:</b> TYPE_SOMETHING</span>',
      selectPlaceholder: 'TYPE_SOMETHING'
    },
    {
      id: 'beta_sc_6',
      isBetaDefault: true,
      label: 'Already Went',
      combo: 'Alt+6',
      plainPreview: ' - Already Went',
      html: '<b> - Already Went</b>',
      selectPlaceholder: ''
    }
  ]);

  function esc(s) {
    return Glyph.Syntax ? Glyph.Syntax.escHtml(s) : String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  }

  function normalizeComboFromEvent(e) {
    if (Glyph.Shortcuts && typeof Glyph.Shortcuts.eventToCombo === 'function') {
      return Glyph.Shortcuts.eventToCombo(e);
    }
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    let k = e.key || '';
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(k)) return '';
    if (/^Digit(\d)$/.test(e.code || '')) k = e.code.slice(5);
    else if (k.length === 1) k = k.toUpperCase();
    parts.push(k);
    return parts.join('+');
  }

  function normalizeComboString(combo) {
    return String(combo || '')
      .trim()
      .split('+')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => (p.length === 1 ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()))
      .join('+');
  }

  function buildCustomHtml({ text, color, bold, italic, underline }) {
    const cleanText = String(text || '');
    const styles = [];
    if (color) styles.push(`color: ${color}`);
    if (bold) styles.push('font-weight: bold');
    if (italic) styles.push('font-style: italic');
    if (underline) styles.push('text-decoration-line: underline');
    const inkAttr = color ? ' data-ink-color="custom"' : '';
    const styleAttr = styles.length ? ` style="${styles.join('; ')};"` : '';
    if (!inkAttr && !styleAttr) return esc(cleanText);
    return `<span${inkAttr}${styleAttr}>${esc(cleanText)}</span>`;
  }

  /**
   * Merge BETA defaults (only when betaEnabled === true!) with user's custom richShortcuts.
   */
  function getEffectiveShortcuts(customList, betaEnabled) {
    const customs = Array.isArray(customList) ? customList : [];
    const customById = new Map(customs.map((c) => [c.id, c]));
    const out = [];

    if (betaEnabled) {
      for (const def of BETA_DEFAULT_SHORTCUTS) {
        const override = customById.get(def.id);
        if (override && override.deleted) continue;
        if (override) {
          out.push({ ...def, ...override, isBetaDefault: true });
        } else {
          out.push({ ...def });
        }
      }
    }

    for (const c of customs) {
      if (!c || c.deleted) continue;
      if (BETA_DEFAULT_SHORTCUTS.some((d) => d.id === c.id)) continue;
      out.push({ ...c, isBetaDefault: false });
    }
    return out;
  }

  function matchShortcutEvent(e, customList, betaEnabled) {
    if (!e || (!e.ctrlKey && !e.altKey && !e.metaKey)) return null;
    const pressed = normalizeComboFromEvent(e);
    if (!pressed) return null;
    const normPressed = normalizeComboString(pressed);
    const list = getEffectiveShortcuts(customList, betaEnabled);
    for (const item of list) {
      if (item.combo && normalizeComboString(item.combo) === normPressed) {
        return item;
      }
    }
    return null;
  }

  /**
   * Insert a formatted Rich Text shortcut at caret and auto-select any placeholder token
   * (like ACCOUNT_1, DEV_NAME, TYPE_SOMETHING) so user can immediately type over it!
   */
  function insertIntoRichEditor(rtEl, item, onEdit) {
    if (!rtEl || !item || !item.html) return false;
    rtEl.focus();
    const sel = global.getSelection();
    let range;
    if (sel && sel.rangeCount && rtEl.contains(sel.anchorNode)) {
      range = sel.getRangeAt(0);
    } else {
      range = document.createRange();
      range.selectNodeContents(rtEl);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    if (Glyph.RichEditor && typeof Glyph.RichEditor.commitHistorySnapshot === 'function') {
      Glyph.RichEditor.commitHistorySnapshot(true, 'snippet');
    }

    // Wrap snippet inside a temporary marker span so we can locate placeholders accurately
    const holder = document.createElement('span');
    holder.innerHTML = item.html;
    const frag = document.createDocumentFragment();
    const insertedNodes = [];
    while (holder.firstChild) {
      insertedNodes.push(holder.firstChild);
      frag.appendChild(holder.firstChild);
    }

    range.deleteContents();
    const lastInserted = insertedNodes[insertedNodes.length - 1];
    range.insertNode(frag);

    // Try to select placeholder word (ACCOUNT_1, DEV_NAME, TYPE_SOMETHING) inside inserted nodes
    let selectedPlaceholder = false;
    const ph = String(item.selectPlaceholder || '').trim();
    if (ph) {
      for (const rootNode of insertedNodes) {
        const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, null);
        let tn = rootNode.nodeType === Node.TEXT_NODE ? rootNode : walker.nextNode();
        while (tn) {
          const idx = (tn.nodeValue || '').indexOf(ph);
          if (idx >= 0) {
            const phRange = document.createRange();
            phRange.setStart(tn, idx);
            phRange.setEnd(tn, idx + ph.length);
            sel.removeAllRanges();
            sel.addRange(phRange);
            selectedPlaceholder = true;
            break;
          }
          tn = rootNode.nodeType === Node.TEXT_NODE ? null : walker.nextNode();
        }
        if (selectedPlaceholder) break;
      }
    }

    if (!selectedPlaceholder && lastInserted) {
      const endRange = document.createRange();
      endRange.setStartAfter(lastInserted);
      endRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(endRange);
    }

    if (typeof onEdit === 'function') onEdit();
    return true;
  }

  /**
   * Quick-Insert Popover anchored to the Rich Text toolbar button.
   */
  function openQuickPopover(anchorEl, { customList, betaEnabled, onInsert, onManage }) {
    const items = getEffectiveShortcuts(customList, betaEnabled);
    const itemsHtml = items.length
      ? items
          .map(
            (it) => `
            <button type="button" class="popover-menu-item rt-sc-pop-item" data-rt-sc-id="${esc(it.id)}">
              <span class="rt-sc-pop-preview">${it.html}</span>
              ${it.combo ? `<span class="shortcut">${esc(it.combo)}</span>` : ''}
            </button>`
          )
          .join('')
      : '<div class="sb-empty" style="padding:14px 10px">No Rich Text shortcuts yet.<br>Click "Manage Shortcuts…" below to add custom formatted snippets.</div>';

    const html = `
      <div class="popover-title" style="display:flex;align-items:center;justify-content:space-between">
        <span>Rich Text Shortcuts${betaEnabled ? ' · BETA' : ''}</span>
      </div>
      <div class="rt-sc-pop-list">${itemsHtml}</div>
      <div class="popover-divider"></div>
      <button type="button" class="popover-menu-item" data-rt-sc-manage="1">
        <span>Manage / Add Custom Shortcuts…</span>
        <span class="shortcut">⚙</span>
      </button>
    `;

    Glyph.UI.openPopover(
      anchorEl,
      html,
      (pop, close) => {
        pop.addEventListener('click', (e) => {
          const manageBtn = e.target.closest('[data-rt-sc-manage]');
          if (manageBtn) {
            close();
            if (onManage) onManage();
            return;
          }
          const btn = e.target.closest('[data-rt-sc-id]');
          if (!btn) return;
          const found = items.find((x) => x.id === btn.dataset.rtScId);
          close();
          if (found && onInsert) onInsert(found);
        });
      },
      'rt-sc-popover'
    );
  }

  /**
   * Full Custom Rich Text Shortcuts Manager Modal (Add / Edit / Delete / Record Key Combo).
   */
  function openManagerModal({ customList, betaEnabled, onSave }) {
    const existing = document.getElementById('rt-sc-modal');
    if (existing) existing.remove();

    let workingCustom = Array.isArray(customList) ? customList.map((x) => ({ ...x })) : [];

    const bd = document.createElement('div');
    bd.id = 'rt-sc-modal';
    bd.className = 'modal-backdrop';

    const close = () => {
      document.body.dataset.recordingShortcut = '';
      document.removeEventListener('keydown', onKey);
      bd.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && document.body.dataset.recordingShortcut !== '1') {
        e.preventDefault();
        close();
      }
    };

    bd.innerHTML = `
      <div class="modal-card rt-sc-card" role="dialog" aria-modal="true" aria-label="Rich Text Shortcuts">
        <div class="modal-header">
          <div>
            <h3>Rich Text Shortcuts</h3>
            <p class="sec-sub">Insert formatted snippets &amp; status tags with a single shortcut key inside Rich Text.</p>
          </div>
          <button type="button" class="icon-btn" id="rtsc-close">${(Glyph.Icons && Glyph.Icons.closeLg) || '✕'}</button>
        </div>

        <div class="rt-sc-body">
          <div id="rtsc-list" class="rt-sc-list"></div>

          <div class="rt-sc-editor-box" id="rtsc-editor-box">
            <div class="beta-cfg-sec-title" id="rtsc-form-title">Add Custom Shortcut</div>
            <div class="rt-sc-form-row">
              <label class="sec-field" style="flex:1">
                <span>Shortcut Name</span>
                <input type="text" id="rtsc-label" class="sec-input" placeholder="e.g. Approved / Signature / Status Tag">
              </label>
              <label class="sec-field" style="width:160px">
                <span>Key Combo</span>
                <input type="text" id="rtsc-combo" class="sec-input" readonly placeholder="Click & press keys…">
              </label>
            </div>
            <label class="sec-field">
              <span>Formatted Text</span>
              <input type="text" id="rtsc-text" class="sec-input" placeholder="Text to insert (e.g. -- Verified in PROD)">
            </label>
            <div class="rt-sc-fmt-bar">
              <div class="beta-cfg-fmt-pills">
                <button type="button" class="beta-cfg-pill" id="rtsc-b"><b>B</b></button>
                <button type="button" class="beta-cfg-pill" id="rtsc-i"><i>I</i></button>
                <button type="button" class="beta-cfg-pill" id="rtsc-u"><u>U</u></button>
              </div>
              <div class="beta-cfg-color-box">
                <span style="font-size:11.5px;color:var(--fg-muted)">Color:</span>
                <input type="color" id="rtsc-color" class="beta-cfg-color-input" value="#037d0b">
                <button type="button" class="btn-secondary util-mini-btn" id="rtsc-color-auto">Auto</button>
              </div>
              <label style="display:flex;align-items:center;gap:5px;font-size:11.5px;color:var(--fg-muted);margin-left:auto">
                <span>Auto-select word:</span>
                <input type="text" id="rtsc-ph" class="sec-input" style="width:120px;height:26px;font-size:11.5px" placeholder="Optional">
              </label>
            </div>
            <div class="rt-sc-live-preview" id="rtsc-live-preview">Preview appears here…</div>
            <div class="rt-sc-form-actions">
              <button type="button" class="btn-secondary util-mini-btn hide" id="rtsc-cancel-edit">Cancel Edit</button>
              <button type="button" class="btn-primary util-mini-btn" id="rtsc-add-btn">Add Shortcut</button>
            </div>
          </div>
        </div>

        <div class="modal-footer">
          ${betaEnabled ? '<button type="button" class="btn-secondary" id="rtsc-reset-beta">Reset BETA Defaults</button>' : '<span></span>'}
          <div style="display:flex;gap:8px">
            <button type="button" class="btn-secondary" id="rtsc-cancel">Cancel</button>
            <button type="button" class="btn-primary" id="rtsc-save">Save Shortcuts</button>
          </div>
        </div>
      </div>
    `;

    bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(bd);

    let editingId = null;
    let formBold = true;
    let formItalic = false;
    let formUnderline = false;
    let formColor = '';

    const listEl = bd.querySelector('#rtsc-list');
    const lblInp = bd.querySelector('#rtsc-label');
    const comboInp = bd.querySelector('#rtsc-combo');
    const textInp = bd.querySelector('#rtsc-text');
    const phInp = bd.querySelector('#rtsc-ph');
    const colorInp = bd.querySelector('#rtsc-color');
    const previewEl = bd.querySelector('#rtsc-live-preview');
    const addBtn = bd.querySelector('#rtsc-add-btn');
    const cancelEditBtn = bd.querySelector('#rtsc-cancel-edit');
    const formTitle = bd.querySelector('#rtsc-form-title');

    const syncFormPills = () => {
      bd.querySelector('#rtsc-b').classList.toggle('active', formBold);
      bd.querySelector('#rtsc-i').classList.toggle('active', formItalic);
      bd.querySelector('#rtsc-u').classList.toggle('active', formUnderline);
      bd.querySelector('#rtsc-color-auto').classList.toggle('active', !formColor);
      const txt = textInp.value || 'Sample Shortcut Text';
      previewEl.innerHTML = buildCustomHtml({ text: txt, color: formColor, bold: formBold, italic: formItalic, underline: formUnderline });
    };

    const resetForm = () => {
      editingId = null;
      formTitle.textContent = 'Add Custom Shortcut';
      addBtn.textContent = 'Add Shortcut';
      cancelEditBtn.classList.add('hide');
      lblInp.value = '';
      comboInp.value = '';
      textInp.value = '';
      phInp.value = '';
      formBold = true;
      formItalic = false;
      formUnderline = false;
      formColor = '';
      syncFormPills();
    };

    const renderList = () => {
      const effective = getEffectiveShortcuts(workingCustom, betaEnabled);
      if (!effective.length) {
        listEl.innerHTML = '<div class="sb-empty" style="padding:14px">No Rich Text shortcuts configured yet. Add one below!</div>';
        return;
      }
      listEl.innerHTML = effective
        .map(
          (it) => `
          <div class="rt-sc-row" data-sc-id="${esc(it.id)}">
            <div class="rt-sc-row-info">
              <div class="rt-sc-row-top">
                <span class="rt-sc-row-name">${esc(it.label || 'Shortcut')}</span>
                ${it.isBetaDefault ? '<span class="rt-sc-beta-tag">BETA</span>' : ''}
                ${it.combo ? `<kbd class="rt-sc-kbd">${esc(it.combo)}</kbd>` : ''}
              </div>
              <div class="rt-sc-row-preview">${it.html}</div>
            </div>
            <div class="rt-sc-row-acts">
              <button type="button" class="btn-secondary util-mini-btn" data-sc-edit="${esc(it.id)}">Edit</button>
              <button type="button" class="icon-btn" data-sc-del="${esc(it.id)}" title="Delete">×</button>
            </div>
          </div>`
        )
        .join('');
    };

    // Key combo recorder
    comboInp.addEventListener('focus', () => {
      document.body.dataset.recordingShortcut = '1';
      comboInp.placeholder = 'Press Ctrl/Alt + Key…';
    });
    comboInp.addEventListener('blur', () => {
      document.body.dataset.recordingShortcut = '';
      comboInp.placeholder = 'Click & press keys…';
    });
    comboInp.addEventListener('keydown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Backspace' || e.key === 'Delete') {
        comboInp.value = '';
        return;
      }
      if (e.key === 'Escape') {
        comboInp.blur();
        return;
      }
      const combo = normalizeComboFromEvent(e);
      if (combo && (e.ctrlKey || e.altKey || e.metaKey)) {
        comboInp.value = combo;
        comboInp.blur();
      }
    });

    bd.querySelector('#rtsc-b').addEventListener('click', () => { formBold = !formBold; syncFormPills(); });
    bd.querySelector('#rtsc-i').addEventListener('click', () => { formItalic = !formItalic; syncFormPills(); });
    bd.querySelector('#rtsc-u').addEventListener('click', () => { formUnderline = !formUnderline; syncFormPills(); });
    colorInp.addEventListener('input', () => { formColor = colorInp.value; syncFormPills(); });
    bd.querySelector('#rtsc-color-auto').addEventListener('click', () => { formColor = ''; syncFormPills(); });
    textInp.addEventListener('input', syncFormPills);

    cancelEditBtn.addEventListener('click', resetForm);

    addBtn.addEventListener('click', () => {
      const txt = textInp.value;
      if (!txt.trim()) {
        if (Glyph.UI && Glyph.UI.toast) Glyph.UI.toast('Enter shortcut text first', 'warning');
        textInp.focus();
        return;
      }
      const id = editingId || ('rtsc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5));
      const item = {
        id,
        label: lblInp.value.trim() || txt.trim().slice(0, 28),
        combo: normalizeComboString(comboInp.value),
        plainPreview: txt,
        html: buildCustomHtml({ text: txt, color: formColor, bold: formBold, italic: formItalic, underline: formUnderline }),
        selectPlaceholder: phInp.value.trim(),
        color: formColor,
        bold: formBold,
        italic: formItalic,
        underline: formUnderline
      };
      const idx = workingCustom.findIndex((x) => x.id === id);
      if (idx >= 0) workingCustom[idx] = item;
      else workingCustom.push(item);
      resetForm();
      renderList();
    });

    listEl.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-sc-del]');
      if (delBtn) {
        const id = delBtn.dataset.scDel;
        const isBetaDef = BETA_DEFAULT_SHORTCUTS.some((d) => d.id === id);
        if (isBetaDef) {
          const idx = workingCustom.findIndex((x) => x.id === id);
          if (idx >= 0) workingCustom[idx] = { id, deleted: true };
          else workingCustom.push({ id, deleted: true });
        } else {
          workingCustom = workingCustom.filter((x) => x.id !== id);
        }
        renderList();
        return;
      }
      const editBtn = e.target.closest('[data-sc-edit]');
      if (editBtn) {
        const id = editBtn.dataset.scEdit;
        const effective = getEffectiveShortcuts(workingCustom, betaEnabled);
        const found = effective.find((x) => x.id === id);
        if (!found) return;
        editingId = found.id;
        formTitle.textContent = `Edit Shortcut: ${found.label}`;
        addBtn.textContent = 'Update Shortcut';
        cancelEditBtn.classList.remove('hide');
        lblInp.value = found.label || '';
        comboInp.value = found.combo || '';
        textInp.value = found.plainPreview || '';
        phInp.value = found.selectPlaceholder || '';
        formBold = found.bold !== undefined ? Boolean(found.bold) : true;
        formItalic = Boolean(found.italic);
        formUnderline = Boolean(found.underline);
        formColor = found.color || '';
        if (formColor) colorInp.value = formColor;
        syncFormPills();
        textInp.focus();
      }
    });

    bd.querySelector('#rtsc-reset-beta')?.addEventListener('click', () => {
      workingCustom = workingCustom.filter((x) => !BETA_DEFAULT_SHORTCUTS.some((d) => d.id === x.id));
      resetForm();
      renderList();
    });

    bd.querySelector('#rtsc-close').addEventListener('click', close);
    bd.querySelector('#rtsc-cancel').addEventListener('click', close);
    bd.querySelector('#rtsc-save').addEventListener('click', () => {
      close();
      if (typeof onSave === 'function') onSave(workingCustom);
    });

    syncFormPills();
    renderList();
  }

  Glyph.RichShortcuts = {
    BETA_DEFAULT_SHORTCUTS,
    getEffectiveShortcuts,
    matchShortcutEvent,
    insertIntoRichEditor,
    openQuickPopover,
    openManagerModal
  };
})(window);
