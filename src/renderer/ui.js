'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const esc = (s) => Glyph.Syntax.escHtml(s);

  /* ---------- Toasts (capped at 3 concurrent so rapid actions never stack vertically) ---------- */
  function toast(message, kind = 'info', duration = 2400) {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    while (stack.children.length >= 3) {
      stack.firstElementChild.remove();
    }
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      if (!el.isConnected) return;
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'opacity 0.18s, transform 0.18s';
      setTimeout(() => el.remove(), 200);
    }, duration);
  }

  /* ---------- Popover Manager ---------- */
  let activePopover = null;
  let activePopoverAnchor = null;
  let activePopoverOnClose = null;

  function closePopover() {
    if (activePopover) {
      const cb = activePopoverOnClose;
      activePopover.remove();
      activePopover = null;
      activePopoverAnchor = null;
      activePopoverOnClose = null;
      if (typeof cb === 'function') cb();
    }
  }

  function openPopover(anchorOrPoint, html, onBind, extraClass = '', onClose = null) {
    const isToggle = activePopover && anchorOrPoint && anchorOrPoint === activePopoverAnchor;
    closePopover();
    if (isToggle) return null;

    const pop = document.createElement('div');
    pop.className = 'popover' + (extraClass ? ' ' + extraClass : '');
    pop.innerHTML = html;
    pop.addEventListener('mousedown', (e) => {
      // Keep editor text selection alive unless clicking an interactive form control or scrollable picker
      if (!e.target.closest('input, select, textarea, label, .sched-year-scroll, .sched-wheel-col')) {
        e.preventDefault();
      }
      e.stopPropagation();
    });
    document.body.appendChild(pop);

    // Position and clamp to viewport
    let left = 12, top = 50;
    if (anchorOrPoint instanceof Element) {
      const r = anchorOrPoint.getBoundingClientRect();
      left = r.left;
      top = r.bottom + 6;
      activePopoverAnchor = anchorOrPoint;
    } else if (anchorOrPoint && typeof anchorOrPoint.x === 'number') {
      left = anchorOrPoint.x;
      top = anchorOrPoint.y;
    }

    const pr = pop.getBoundingClientRect();
    const maxL = window.innerWidth - pr.width - 10;
    const maxT = window.innerHeight - pr.height - 10;
    if (anchorOrPoint instanceof Element && top > maxT) {
      const r = anchorOrPoint.getBoundingClientRect();
      const aboveTop = r.top - pr.height - 6;
      if (aboveTop >= 8) {
        top = aboveTop;
        pop.classList.add('pop-above');
      }
    }
    pop.style.left = Math.max(8, Math.min(left, maxL)) + 'px';
    pop.style.top = Math.max(8, Math.min(top, maxT)) + 'px';

    activePopover = pop;
    activePopoverOnClose = onClose;
    if (typeof onBind === 'function') onBind(pop, closePopover);
    return pop;
  }

  document.addEventListener('mousedown', (e) => {
    if (activePopover && !activePopover.contains(e.target)) {
      if (activePopoverAnchor && activePopoverAnchor.contains(e.target)) return;
      closePopover();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activePopover) {
      closePopover();
    }
  });

  /* ---------- Modern More-Menu-Style Custom Select Dropdowns ---------- */
  function openSelectPopover(selectEl, anchorEl, opts = {}) {
    if (!selectEl || selectEl.disabled) return null;
    const anchor = anchorEl || selectEl;
    const options = [...selectEl.options].filter((o) => !o.hidden);
    if (!options.length) return null;
    const curVal = selectEl.value;
    const checkSvg = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4l3.1 3.1 6.5-6.6"/></svg>';

    const itemsHtml = options
      .map((opt, idx) => {
        const val = opt.value;
        const label = opt.textContent || '';
        const isSel = val === curVal;
        const badge = typeof opts.getBadge === 'function' ? opts.getBadge(val, label, opt) : null;
        const itemStyle = typeof opts.getOptionStyle === 'function' ? opts.getOptionStyle(val, label, opt) : '';
        const extraCls = typeof opts.getOptionClass === 'function' ? opts.getOptionClass(val, label, opt) : '';
        return `
          <button type="button" class="popover-menu-item glyph-select-opt${isSel ? ' active' : ''}${opt.disabled ? ' disabled' : ''}${extraCls ? ' ' + extraCls : ''}" data-sel-idx="${idx}" data-sel-val="${esc(val)}"${opt.disabled ? ' disabled' : ''}>
            <span class="glyph-sel-opt-main">
              ${badge ? `<span class="tab-badge" style="--badge-color:${badge.color}">${esc(badge.text)}</span>` : ''}
              <span class="glyph-sel-opt-text"${itemStyle ? ` style="${itemStyle}"` : ''}>${esc(label)}</span>
            </span>
            <span class="glyph-sel-check">${isSel ? checkSvg : ''}</span>
          </button>
        `;
      })
      .join('');

    const extraClass = 'glyph-select-popover' + (opts.menuClass ? ' ' + opts.menuClass : '');
    let keyHandler = null;
    const isEl = anchor instanceof Element;
    const onClose = () => {
      if (keyHandler) {
        document.removeEventListener('keydown', keyHandler, true);
        keyHandler = null;
      }
      if (isEl) {
        anchor.classList.remove('open');
        anchor.setAttribute('aria-expanded', 'false');
      }
      if (typeof opts.onClose === 'function') opts.onClose();
    };

    const pop = openPopover(
      anchor,
      `<div class="glyph-select-list" role="listbox">${itemsHtml}</div>`,
      (popEl, close) => {
        if (isEl) {
          anchor.classList.add('open');
          anchor.setAttribute('aria-expanded', 'true');
        }
        const arW = isEl ? Math.round(anchor.getBoundingClientRect().width) : 0;
        const minW = Math.max(opts.minWidth || 160, arW);
        popEl.style.minWidth = minW + 'px';
        // Re-clamp horizontal bounds after applying minWidth
        const pr2 = popEl.getBoundingClientRect();
        if (pr2.right > window.innerWidth - 10) {
          popEl.style.left = Math.max(8, window.innerWidth - pr2.width - 10) + 'px';
        }

        const list = popEl.querySelector('.glyph-select-list');
        const activeBtn = list && list.querySelector('.glyph-select-opt.active');
        if (activeBtn) {
          requestAnimationFrame(() => activeBtn.scrollIntoView({ block: 'nearest' }));
        }

        let focusIdx = options.findIndex((o) => o.value === curVal);
        if (focusIdx < 0) focusIdx = 0;

        const highlightFocus = () => {
          popEl.querySelectorAll('.glyph-select-opt').forEach((b, i) => {
            b.classList.toggle('kb-focus', i === focusIdx);
          });
          const curBtn = popEl.querySelector(`.glyph-select-opt[data-sel-idx="${focusIdx}"]`);
          if (curBtn) curBtn.scrollIntoView({ block: 'nearest' });
        };

        const pickValue = (val) => {
          const changed = selectEl.value !== val;
          close();
          if (changed || opts.alwaysEmit) {
            selectEl.value = val;
            selectEl.dispatchEvent(new Event('change', { bubbles: true }));
          }
          if (typeof opts.onSelect === 'function') opts.onSelect(val);
        };

        popEl.addEventListener('click', (e) => {
          const btn = e.target.closest('.glyph-select-opt');
          if (!btn || btn.disabled) return;
          pickValue(btn.dataset.selVal);
        });

        keyHandler = (e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            focusIdx = (focusIdx + 1) % options.length;
            highlightFocus();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            focusIdx = (focusIdx - 1 + options.length) % options.length;
            highlightFocus();
          } else if (e.key === 'Home') {
            e.preventDefault();
            e.stopPropagation();
            focusIdx = 0;
            highlightFocus();
          } else if (e.key === 'End') {
            e.preventDefault();
            e.stopPropagation();
            focusIdx = options.length - 1;
            highlightFocus();
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            const opt = options[focusIdx];
            if (opt && !opt.disabled) pickValue(opt.value);
          }
        };
        document.addEventListener('keydown', keyHandler, true);
      },
      extraClass,
      onClose
    );
    return pop;
  }

  function upgradeSelect(selectEl, opts = {}) {
    if (!selectEl) return null;
    if (selectEl._glyphSelectApi) {
      selectEl._glyphSelectApi.sync();
      return selectEl._glyphSelectApi;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'glyph-select-btn' + (opts.btnClass ? ' ' + opts.btnClass : '');
    if (selectEl.id) btn.id = selectEl.id + '-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    if (selectEl.title) btn.title = selectEl.title;
    if (opts.style) btn.setAttribute('style', opts.style);

    const chevHtml = '<span class="glyph-sel-chev" aria-hidden="true">' + Glyph.Icons.chevDown + '</span>';

    const sync = () => {
      const selOpt = selectEl.selectedOptions && selectEl.selectedOptions[0]
        ? selectEl.selectedOptions[0]
        : [...selectEl.options].find((o) => o.value === selectEl.value) || selectEl.options[0];
      const val = selOpt ? selOpt.value : '';
      const label = selOpt ? selOpt.textContent : (opts.placeholder || 'Select…');
      const badge = typeof opts.getBadge === 'function' ? opts.getBadge(val, label, selOpt) : null;
      const lblStyle = typeof opts.getTriggerLabelStyle === 'function' ? opts.getTriggerLabelStyle(val, label, selOpt) : '';
      btn.innerHTML = `
        <span class="glyph-sel-content">
          ${badge ? `<span class="tab-badge glyph-sel-badge" style="--badge-color:${badge.color}">${esc(badge.text)}</span>` : ''}
          <span class="glyph-sel-label"${lblStyle ? ` style="${lblStyle}"` : ''}>${esc(label)}</span>
        </span>
        ${chevHtml}
      `;
      btn.classList.toggle('hide', selectEl.classList.contains('hide'));
      btn.disabled = Boolean(selectEl.disabled);
      if (selectEl.title) btn.title = selectEl.title;
    };

    selectEl.classList.add('glyph-native-select');
    selectEl.tabIndex = -1;
    selectEl.setAttribute('aria-hidden', 'true');
    selectEl.insertAdjacentElement('afterend', btn);

    // Keep editor focus intact on toolbar mousedown while still allowing click toggle
    btn.addEventListener('mousedown', (e) => {
      if (opts.preventFocusSteal !== false) e.preventDefault();
    });
    btn.addEventListener('click', () => {
      openSelectPopover(selectEl, btn, opts);
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        openSelectPopover(selectEl, btn, opts);
      }
    });

    // Intercept programmatic selectEl.value = '...' so trigger always stays 100% synced!
    const protoDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    if (protoDesc && protoDesc.get && protoDesc.set) {
      Object.defineProperty(selectEl, 'value', {
        configurable: true,
        get() {
          return protoDesc.get.call(this);
        },
        set(v) {
          protoDesc.set.call(this, v);
          sync();
        }
      });
    }

    selectEl.addEventListener('change', sync);
    const mo = new MutationObserver(sync);
    mo.observe(selectEl, { attributes: true, attributeFilter: ['class', 'disabled', 'title'], childList: true, subtree: true });

    const api = { btn, sync, open: () => openSelectPopover(selectEl, btn, opts), destroy: () => mo.disconnect() };
    selectEl._glyphSelectApi = api;
    sync();
    return api;
  }

  /* ---------- Color Swatch Popover ---------- */
  const TEXT_SWATCHES = [
    '#ef4444', '#f97316', '#f59e0b', '#eab308', '#22c55e', '#10b981', '#06b6d4',
    '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#ec4899', '#64748b', '#94a3b8'
  ];
  const HIGHLIGHT_SWATCHES = [
    '#fef08a', '#fed7aa', '#fecaca', '#fbcfe8', '#e9d5ff', '#bfdbfe', '#a7f3d0',
    '#facc15', '#fb923c', '#f87171', '#f472b6', '#a78bfa', '#38bdf8', '#34d399'
  ];

  function normalizeToHexColor(colorStr, fallback = '#7c6eff') {
    const raw = String(colorStr || '').trim();
    if (!raw) return fallback;
    if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
    const shortM = raw.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
    if (shortM) {
      return `#${shortM[1]}${shortM[1]}${shortM[2]}${shortM[2]}${shortM[3]}${shortM[3]}`.toLowerCase();
    }
    const rgbM = raw.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
    if (rgbM) {
      const hex = [rgbM[1], rgbM[2], rgbM[3]]
        .map((n) => Math.max(0, Math.min(255, Number(n) || 0)).toString(16).padStart(2, '0'))
        .join('');
      return '#' + hex;
    }
    return fallback;
  }

  function openColorPopover(anchorEl, opts) {
    const { title, swatches, currentColor, resetLabel, onPick, onReset } = opts;
    const activeHex = currentColor ? normalizeToHexColor(currentColor, '') : '';
    const pickerHex = activeHex || '#7c6eff';
    const grid = swatches
      .map((c) => {
        const isActive = activeHex && c.toLowerCase() === activeHex;
        return `<button type="button" class="swatch${isActive ? ' active' : ''}" data-color="${c}" style="background:${c}" title="${c}" aria-pressed="${isActive ? 'true' : 'false'}"></button>`;
      })
      .join('');
    const html = `
      <div class="popover-title">${esc(title)}</div>
      <div class="swatch-grid">${grid}</div>
      <div class="popover-row pop-custom-row">
        <label class="pop-custom-label" title="Choose Custom Color">
          <input type="color" id="pop-custom-color" value="${pickerHex}">
          <span>Custom</span>
        </label>
        <input type="text" id="pop-hex-input" class="pop-hex-input" value="${pickerHex}" maxlength="7" spellcheck="false" aria-label="Custom Hex Color">
        <button type="button" class="btn-primary util-mini-btn" id="pop-apply-custom" title="Apply Custom Color">Apply</button>
      </div>
      <div class="popover-row pop-reset-row">
        <button type="button" class="btn-secondary" id="pop-reset-color" style="width:100%;height:26px;padding:0 10px;font-size:11.5px">${esc(resetLabel || 'Reset')}</button>
      </div>
    `;
    openPopover(anchorEl, html, (pop, close) => {
      const swatchesEls = [...pop.querySelectorAll('.swatch')];
      const syncActiveSwatch = (hex) => {
        const norm = String(hex || '').toLowerCase();
        swatchesEls.forEach((b) => {
          const on = norm && b.dataset.color.toLowerCase() === norm;
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      };

      swatchesEls.forEach((btn) => {
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.addEventListener('click', () => {
          onPick(btn.dataset.color);
          close();
        });
      });

      const picker = pop.querySelector('#pop-custom-color');
      const hexInput = pop.querySelector('#pop-hex-input');
      const applyBtn = pop.querySelector('#pop-apply-custom');
      const resetBtn = pop.querySelector('#pop-reset-color');

      // IMPORTANT: Do NOT call onPick() during live `input` on <input type="color">, because onPick()
      // focuses the Rich Text editor which steals focus from and prematurely closes the native color dialog!
      picker.addEventListener('input', (e) => {
        const val = normalizeToHexColor(e.target.value, pickerHex);
        hexInput.value = val;
        syncActiveSwatch(val);
      });
      picker.addEventListener('change', (e) => {
        const val = normalizeToHexColor(e.target.value, pickerHex);
        hexInput.value = val;
        onPick(val);
        close();
      });

      hexInput.addEventListener('input', () => {
        const norm = normalizeToHexColor(hexInput.value, '');
        if (norm) {
          picker.value = norm;
          syncActiveSwatch(norm);
        }
      });
      hexInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const val = normalizeToHexColor(hexInput.value, picker.value);
          onPick(val);
          close();
        }
      });

      applyBtn.addEventListener('mousedown', (e) => e.preventDefault());
      applyBtn.addEventListener('click', () => {
        const val = normalizeToHexColor(hexInput.value, picker.value);
        onPick(val);
        close();
      });

      resetBtn.addEventListener('mousedown', (e) => e.preventDefault());
      resetBtn.addEventListener('click', () => {
        onReset();
        close();
      });
    });
  }

  /* ---------- Modal Manager ---------- */
  let activeModal = null;

  function closeModal() {
    if (activeModal) {
      activeModal.remove();
      activeModal = null;
    }
  }

  function openModal({ title, bodyHtml, footerHtml = '', cardClass = '', onBind }) {
    closeModal();
    closePopover();

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card ${cardClass}" role="dialog" aria-modal="true">
        ${title ? `<div class="modal-header"><h3>${esc(title)}</h3><button type="button" class="icon-btn" data-modal-close title="Close (Esc)">${Glyph.Icons.closeLg}</button></div>` : ''}
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
      </div>
    `;

    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) closeModal();
    });
    const closeBtn = backdrop.querySelector('[data-modal-close]');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    const onKey = (e) => {
      if (e.key === 'Escape' && document.body.dataset.recordingShortcut !== '1') {
        e.preventDefault();
        closeModal();
      }
    };
    document.addEventListener('keydown', onKey);
    const origRemove = backdrop.remove.bind(backdrop);
    backdrop.remove = () => {
      document.removeEventListener('keydown', onKey);
      origRemove();
    };

    document.body.appendChild(backdrop);
    activeModal = backdrop;
    if (typeof onBind === 'function') onBind(backdrop, closeModal);
    return backdrop;
  }

  function confirmModal({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
    return new Promise((resolve) => {
      openModal({
        title,
        bodyHtml: `<p style="margin:0;color:var(--fg-secondary);line-height:1.6">${esc(message)}</p>`,
        footerHtml: `
          <button type="button" class="btn-secondary" data-act="cancel">${esc(cancelLabel)}</button>
          <button type="button" class="${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${esc(confirmLabel)}</button>
        `,
        onBind(el, close) {
          let settled = false;
          const finish = (val) => {
            if (settled) return;
            settled = true;
            close();
            resolve(val);
          };
          el.querySelector('[data-act="cancel"]').addEventListener('click', () => finish(false));
          el.querySelector('[data-act="ok"]').addEventListener('click', () => finish(true));
          el.querySelector('[data-modal-close]')?.addEventListener('click', () => finish(false));
          el.addEventListener('mousedown', (e) => { if (e.target === el) finish(false); });
          el.querySelector('[data-act="ok"]').focus();
        }
      });
    });
  }

  /* ---------- Command Palette ---------- */
  function openCommandPalette(commands) {
    closeModal();
    closePopover();

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card palette-card" role="dialog" aria-modal="true">
        <div class="palette-input-row">
          ${Glyph.Icons.search}
          <input type="text" class="palette-input" id="palette-q" placeholder="Type a command, switch tab, language, or theme…" autocomplete="off">
        </div>
        <div class="palette-list" id="palette-list"></div>
      </div>
    `;

    const input = backdrop.querySelector('#palette-q');
    const listEl = backdrop.querySelector('#palette-list');
    let filtered = commands.slice();
    let selIdx = 0;

    function scoreItem(item, q) {
      if (!q) return 1;
      const hay = `${item.category} ${item.label} ${item.keywords || ''}`.toLowerCase();
      if (hay.includes(q)) return 100 - hay.indexOf(q);
      // Subsequence fuzzy match
      let qi = 0;
      for (let i = 0; i < hay.length && qi < q.length; i++) {
        if (hay[i] === q[qi]) qi++;
      }
      return qi === q.length ? 10 : 0;
    }

    function renderList() {
      const q = input.value.trim().toLowerCase();
      filtered = commands
        .map((c) => ({ c, score: scoreItem(c, q) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.c);

      if (selIdx >= filtered.length) selIdx = Math.max(0, filtered.length - 1);
      if (!filtered.length) {
        listEl.innerHTML = '<div class="sb-empty">No matching commands</div>';
        return;
      }
      listEl.innerHTML = filtered
        .slice(0, 50)
        .map(
          (item, i) => `
          <div class="palette-item${i === selIdx ? ' selected' : ''}" data-pidx="${i}">
            <span class="palette-item-cat">${esc(item.category)}</span>
            <span class="palette-item-label">${esc(item.label)}</span>
            ${item.shortcut ? `<kbd>${esc(item.shortcut)}</kbd>` : ''}
          </div>`
        )
        .join('');
    }

    function runSelected() {
      const item = filtered[selIdx];
      closeModal();
      if (item && typeof item.run === 'function') item.run();
    }

    input.addEventListener('input', () => {
      selIdx = 0;
      renderList();
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selIdx = Math.min(Math.min(filtered.length, 50) - 1, selIdx + 1);
        renderList();
        listEl.querySelector('.palette-item.selected')?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selIdx = Math.max(0, selIdx - 1);
        renderList();
        listEl.querySelector('.palette-item.selected')?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        runSelected();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
    });

    listEl.addEventListener('click', (e) => {
      const itemEl = e.target.closest('.palette-item');
      if (!itemEl) return;
      selIdx = Number(itemEl.dataset.pidx);
      runSelected();
    });

    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) closeModal();
    });

    document.body.appendChild(backdrop);
    activeModal = backdrop;
    renderList();
    input.focus();
  }

  /* ---------- Go to Line Modal ---------- */
  function openGoToLineModal(currentLine, totalLines, onJump) {
    openModal({
      title: 'Go to Line',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:8px">
          <label style="font-size:12.5px;color:var(--fg-secondary)">Enter line number (1 – ${totalLines})</label>
          <input type="number" id="gtl-input" class="find-input" style="height:36px;font-size:14px" min="1" max="${totalLines}" value="${currentLine}">
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" data-act="cancel">Cancel</button>
        <button type="button" class="btn-primary" data-act="go">Jump</button>
      `,
      onBind(el, close) {
        const inp = el.querySelector('#gtl-input');
        const go = () => {
          const n = parseInt(inp.value, 10);
          close();
          if (!Number.isNaN(n)) onJump(n);
        };
        el.querySelector('[data-act="cancel"]').addEventListener('click', close);
        el.querySelector('[data-act="go"]').addEventListener('click', go);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
        inp.focus();
        inp.select();
      }
    });
  }

  /* ---------- Built-In Editor Themes & Custom Theme Color Definitions ---------- */
  const APP_THEMES = [
    { id: 'dark',            name: 'Obsidian Dark',   base: 'dark',  syntax: 'one',       preview: ['#0c0e14', '#171b26', '#ffffff', '#8b7bff'] },
    { id: 'light',           name: 'Warm Paper',      base: 'light', syntax: 'one',       preview: ['#ebedf3', '#ffffff', '#181c28', '#5b4ee6'] },
    { id: 'nord',            name: 'Nord',            base: 'dark',  syntax: 'tokyo',     preview: ['#242933', '#2e3440', '#e5e9f0', '#88c0d0'] },
    { id: 'dracula',         name: 'Dracula',         base: 'dark',  syntax: 'dracula',   preview: ['#1e1f29', '#282a36', '#f8f8f2', '#bd93f9'] },
    { id: 'monokai',         name: 'Monokai Pro',     base: 'dark',  syntax: 'monokai',   preview: ['#1b1c17', '#272822', '#f8f8f2', '#fd971f'] },
    { id: 'tokyo-night',     name: 'Tokyo Night',     base: 'dark',  syntax: 'tokyo',     preview: ['#13141c', '#1a1b26', '#dce3ff', '#7aa2f7'] },
    { id: 'catppuccin',      name: 'Catppuccin',      base: 'dark',  syntax: 'dracula',   preview: ['#11111b', '#1e1e2e', '#e6ecff', '#cba6f7'] },
    { id: 'solarized-dark',  name: 'Solarized Dark',  base: 'dark',  syntax: 'solarized', preview: ['#001f27', '#002b36', '#fdf6e3', '#2aa198'] },
    { id: 'ubuntu-cobalt',   name: 'Ubuntu Cobalt',   base: 'light', syntax: 'cobalt',    preview: ['#ffffff', '#001b33', '#ffffff', '#0088ff'] },
    { id: 'solarized-light', name: 'Solarized Light', base: 'light', syntax: 'solarized', preview: ['#e6dfc8', '#fdf6e3', '#073642', '#268bd2'] },
    { id: 'sepia',           name: 'Sepia Reader',    base: 'light', syntax: 'solarized', preview: ['#e6dac3', '#f8f1e3', '#2b2016', '#b45309'] },
    { id: 'github-light',    name: 'GitHub Light',    base: 'light', syntax: 'github',    preview: ['#f0f3f6', '#ffffff', '#1f2328', '#0969da'] }
  ];

  const CUSTOMIZABLE_THEME_COLORS = [
    { varName: '--bg-editor',   label: 'Editor Background' },
    { varName: '--fg-editor',   label: 'Editor Text' },
    { varName: '--bg-toolbar',  label: 'Toolbar' },
    { varName: '--bg-chrome',   label: 'Tab Bar / Chrome' },
    { varName: '--bg-sidebar',  label: 'Sidebar' },
    { varName: '--accent',      label: 'Accent Color' },
    { varName: '--bg-selection',label: 'Selection Highlight' },
    { varName: '--border',      label: 'Borders' }
  ];

  /* ---------- Settings & Syntax Color Customizer Modal ---------- */
  function openSettingsModal(state, callbacks) {
    const activeAppTheme = state.appTheme || (state.theme === 'light' ? 'light' : 'dark');
    const appThemesHtml = APP_THEMES.map(
      (th) => `
        <button type="button" class="app-theme-card${activeAppTheme === th.id ? ' active' : ''}" data-app-th="${th.id}">
          <span class="app-theme-preview">
            <span class="app-theme-sw-bar" style="background:${th.preview[0]}"></span>
            <span class="app-theme-sw-ed" style="background:${th.preview[1]};color:${th.preview[2]}">Aa</span>
            <span class="app-theme-sw-acc" style="background:${th.preview[3]}"></span>
          </span>
          <span class="app-theme-name">
            <span>${esc(th.name)}</span>
            <span class="app-theme-tag">${th.base}</span>
          </span>
        </button>
      `
    ).join('');

    const palettesHtml = Glyph.Syntax.SYNTAX_PALETTES.map(
      (p) => `
        <button type="button" class="palette-choice${state.syntaxTheme === p.id ? ' active' : ''}" data-pal="${p.id}">
          <span class="palette-choice-name">${esc(p.name)}</span>
          <span class="palette-dots">${p.dots.map((d) => `<span style="background:${d}"></span>`).join('')}</span>
        </button>
      `
    ).join('');

    const cs = getComputedStyle(document.documentElement);
    const themeColorRowsHtml = CUSTOMIZABLE_THEME_COLORS.map((item) => {
      const val = (state.customTheme && state.customTheme[item.varName]) || cs.getPropertyValue(item.varName).trim() || '#171b26';
      const hex = normalizeColorToHex(val);
      return `
        <div class="syntax-token-row">
          <span>${esc(item.label)}</span>
          <input type="color" data-theme-var="${item.varName}" value="${hex}">
        </div>
      `;
    }).join('');

    const tokenRowsHtml = Glyph.Syntax.CUSTOMIZABLE_TOKENS.map((tok) => {
      const val = (state.customSyntax && state.customSyntax[tok.varName]) || cs.getPropertyValue(tok.varName).trim() || '#8b7bff';
      const hex = normalizeColorToHex(val);
      return `
        <div class="syntax-token-row">
          <span>${esc(tok.label)}</span>
          <input type="color" data-syn-var="${tok.varName}" value="${hex}">
        </div>
      `;
    }).join('');

    const chevSvg = '<span class="settings-acc-chev" aria-hidden="true">' + Glyph.Icons.chevDown + '</span>';

    const makeAccordion = (id, title, sub, isOpen, innerHtml) => `
        <div class="settings-accordion" id="${id}" data-open="${isOpen ? 'true' : 'false'}">
          <button type="button" class="settings-acc-head" aria-expanded="${isOpen ? 'true' : 'false'}">
            <div class="settings-acc-title-wrap">
              <span class="settings-acc-title">${title}</span>
              <span class="settings-acc-sub">${sub}</span>
            </div>
            ${chevSvg}
          </button>
          <div class="settings-acc-collapse">
            <div class="settings-acc-collapse-inner">
              <div class="settings-acc-body">${innerHtml}</div>
            </div>
          </div>
        </div>
    `;

    openModal({
      title: 'Appearance, Themes & Editor Settings',
      cardClass: 'settings-modal-card',
      bodyHtml: `
        ${makeAccordion(
          'set-sec-themes',
          'Editor Themes',
          '12 built-in dark &amp; light presets including Ubuntu Cobalt',
          true,
          `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
              <div class="setting-desc">Quick Base Mode</div>
              <div class="segmented" id="set-theme-seg">
                <button type="button" data-th="light" class="${state.theme === 'light' ? 'active' : ''}">Light</button>
                <button type="button" data-th="dark" class="${state.theme !== 'light' ? 'active' : ''}">Dark</button>
              </div>
            </div>
            <div class="app-theme-grid" id="set-app-themes">${appThemesHtml}</div>
          `
        )}

        ${makeAccordion(
          'set-sec-custom-theme',
          'Customize Theme Colors',
          'Fine-tune editor background, text, toolbar, sidebar, selection &amp; accent',
          false,
          `
            <div style="display:flex;align-items:center;justify-content:space-between">
              <span class="setting-desc">Overrides apply live across the workspace</span>
              <button type="button" class="btn-secondary" id="set-reset-theme" style="height:26px;padding:0 10px;font-size:11.5px">Reset Theme Colors</button>
            </div>
            <div class="syntax-token-grid" id="set-theme-colors">${themeColorRowsHtml}</div>
          `
        )}

        ${makeAccordion(
          'set-sec-syntax',
          'Syntax Highlighting Colors',
          'Palettes &amp; per-token colors for SQL, Java, Terminal, Markdown &amp; Code',
          false,
          `
            <div class="palette-cards" id="set-palettes">${palettesHtml}</div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:4px">
              <div class="setting-label">Individual Token Colors</div>
              <button type="button" class="btn-secondary" id="set-reset-syn" style="height:26px;padding:0 10px;font-size:11.5px">Reset to Palette</button>
            </div>
            <div class="syntax-token-grid" id="set-tokens">${tokenRowsHtml}</div>
          `
        )}

        ${makeAccordion(
          'set-sec-editor',
          'Editor, Folding &amp; Display',
          'Word wrap, line numbers, folding, whitespace, spell check &amp; selection',
          true,
          `
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Word Wrap</div><div class="setting-desc">Wrap long lines in code &amp; Markdown editors</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-wrap" ${state.wordWrap ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Line Numbers</div><div class="setting-desc">Display line numbers gutter in code &amp; Markdown modes</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-ln" ${state.lineNumbers ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Code / Block Folding</div><div class="setting-desc">Show gutter fold arrows to collapse JSON, XML, SQL, Java, JS, Python, YAML &amp; Markdown blocks</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-folding" ${state.codeFolding !== false ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Show Whitespace &amp; Invisible Characters</div><div class="setting-desc">Render spaces (·), tabs (→), line endings (¶), and hidden NBSP/zero-width chars (off by default)</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-whitespace" ${state.showWhitespace ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Spell Checker</div><div class="setting-desc">Underline misspelled words &amp; show right-click suggestions in Plain Text, Rich Text, Markdown &amp; Tracker</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-spell" ${state.spellCheck !== false ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">SQL: Match INSERT Columns &amp; Values</div><div class="setting-desc">Clicking a column or value in an SQL INSERT INTO query automatically highlights its paired value or column</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-sql-pair" ${state.sqlInsertPair !== false ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Highlight Occurrences of Selected Word</div><div class="setting-desc">Highlight all matching occurrences in the editor when you select a word without opening Find (off by default)</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-autofind" ${state.autoFindOnSelect ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Multi-Word Non-Contiguous Selection</div><div class="setting-desc">Hold Ctrl+Click or Ctrl+Drag to select multiple separate words for simultaneous Copy &amp; Formatting (off by default)</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-multisel" ${state.multiWordSelect ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">BETA Template</div><div class="setting-desc">Show BETA Template in the Glyph menu (below New TODO Tracker) to generate Rich Text BETA notes from git logs (off by default)</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-beta-template" ${state.betaTemplate ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Auto-close Brackets &amp; Quotes</div><div class="setting-desc">Automatically close (), [], {}, &quot;&quot;, '' and wrap selections</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-ac" ${state.autoClose ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Auto-save Linked Files to Disk</div><div class="setting-desc">Note: Session drafts are ALWAYS auto-saved even on system shutdown</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-disk" ${state.autoDisk ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
          `
        )}

        ${makeAccordion(
          'set-sec-suggest',
          'Auto-Suggest &amp; Completion',
          'Syntax popups (SQL, Terminal, Java) &amp; Plain Text gray ghost text',
          false,
          `
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Syntax Auto-Suggest Popup (SQL, Terminal &amp; Java)</div><div class="setting-desc">Show completion menu while typing (or press Ctrl+Space)</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-autosuggest" ${state.autoSuggest !== false ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
            <div class="setting-sub-group${state.autoSuggest === false ? ' disabled' : ''}" id="set-ac-subs">
              <label class="setting-sub-row">
                <span>SQL Syntax</span>
                <span class="toggle-switch">
                  <input type="checkbox" id="set-ac-sql" ${state.autoSuggestSql !== false ? 'checked' : ''}>
                  <span class="toggle-slider"></span>
                </span>
              </label>
              <label class="setting-sub-row">
                <span>Terminal Syntax</span>
                <span class="toggle-switch">
                  <input type="checkbox" id="set-ac-terminal" ${state.autoSuggestTerminal !== false ? 'checked' : ''}>
                  <span class="toggle-slider"></span>
                </span>
              </label>
              <label class="setting-sub-row">
                <span>Java Syntax</span>
                <span class="toggle-switch">
                  <input type="checkbox" id="set-ac-java" ${state.autoSuggestJava !== false ? 'checked' : ''}>
                  <span class="toggle-slider"></span>
                </span>
              </label>
            </div>
            <label class="setting-row" style="cursor:pointer">
              <div><div class="setting-label">Document Words Ghost-Text Suggestion</div><div class="setting-desc">Show subtle inline gray completion text while typing — press Tab to accept (off by default)</div></div>
              <span class="toggle-switch">
                <input type="checkbox" id="set-ac-words" ${state.autoSuggestWords === true ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </span>
            </label>
          `
        )}

        <div class="settings-static-section" id="set-sec-tools">
          <div class="settings-static-heading">AI, Shortcuts &amp; Software Updates</div>
          <label class="setting-row" style="cursor:pointer">
            <div><div class="setting-label">Check for Updates Automatically</div><div class="setting-desc">Silently check GitHub Releases on launch when repository is configured</div></div>
            <span class="toggle-switch">
              <input type="checkbox" id="set-auto-upd" ${state.autoCheckUpdates !== false ? 'checked' : ''}>
              <span class="toggle-slider"></span>
            </span>
          </label>
          <div class="setting-row">
            <div>
              <div class="setting-label">Google Gemini AI (Free API)</div>
              <div class="setting-desc">Configure your personal free Gemini API key for Refine &amp; Document Summary</div>
            </div>
            <button type="button" class="btn-secondary" id="set-open-ai">Gemini AI Setup…</button>
          </div>
          <div class="setting-row">
            <div>
              <div class="setting-label">Software Updates</div>
              <div class="setting-desc">Check GitHub Releases &amp; install .deb / .AppImage / .exe updates</div>
            </div>
            <button type="button" class="btn-secondary" id="set-open-updates">Check for Updates…</button>
          </div>
          <div class="setting-row">
            <div>
              <div class="setting-label">Keyboard Shortcuts</div>
              <div class="setting-desc">Customize any shortcut key binding</div>
            </div>
            <button type="button" class="btn-secondary" id="set-open-shortcuts">Customize Shortcuts…</button>
          </div>
        </div>
      `,
      footerHtml: `<span style="margin-right:auto;font-size:12px;color:var(--fg-muted)">Created by Sri Ranjit M &copy; 2026</span><button type="button" class="btn-primary" data-modal-done>Done</button>`,
      onBind(el, close) {
        el.querySelector('[data-modal-done]').addEventListener('click', close);
        // Smooth CSS-grid accordion toggle for Settings collapsible panels
        el.querySelectorAll('.settings-accordion > .settings-acc-head').forEach((btn) => {
          btn.addEventListener('click', () => {
            const acc = btn.closest('.settings-accordion');
            if (!acc) return;
            const willOpen = acc.dataset.open !== 'true';
            acc.dataset.open = willOpen ? 'true' : 'false';
            btn.setAttribute('aria-expanded', String(willOpen));
          });
        });
        el.querySelector('#set-open-shortcuts')?.addEventListener('click', () => {
          close();
          openShortcutsModal(callbacks.onShortcutsChanged);
        });
        el.querySelector('#set-open-ai')?.addEventListener('click', () => {
          close();
          if (callbacks.openAiSettings) callbacks.openAiSettings();
        });
        el.querySelector('#set-open-updates')?.addEventListener('click', () => {
          close();
          if (callbacks.openUpdates) callbacks.openUpdates();
        });

        const syncThemeActiveUi = () => {
          const curApp = state.appTheme || (state.theme === 'light' ? 'light' : 'dark');
          el.querySelectorAll('#set-theme-seg button').forEach((b) => b.classList.toggle('active', b.dataset.th === state.theme));
          el.querySelectorAll('#set-app-themes .app-theme-card').forEach((c) => c.classList.toggle('active', c.dataset.appTh === curApp));
          el.querySelectorAll('#set-palettes .palette-choice').forEach((b) => b.classList.toggle('active', b.dataset.pal === state.syntaxTheme));
          refreshThemeAndTokenInputs(el, state);
        };

        el.querySelectorAll('#set-theme-seg button').forEach((btn) => {
          btn.addEventListener('click', () => {
            callbacks.setTheme(btn.dataset.th);
            syncThemeActiveUi();
          });
        });

        el.querySelectorAll('#set-app-themes .app-theme-card').forEach((card) => {
          card.addEventListener('click', () => {
            if (callbacks.setAppTheme) callbacks.setAppTheme(card.dataset.appTh);
            syncThemeActiveUi();
          });
        });

        el.querySelectorAll('#set-theme-colors input[type="color"]').forEach((inp) => {
          inp.addEventListener('input', (e) => {
            if (callbacks.setCustomThemeColor) callbacks.setCustomThemeColor(inp.dataset.themeVar, e.target.value);
          });
        });

        el.querySelector('#set-reset-theme')?.addEventListener('click', () => {
          if (callbacks.resetCustomTheme) callbacks.resetCustomTheme();
          refreshThemeAndTokenInputs(el, state);
          toast('Theme colors reset to preset', 'info');
        });

        el.querySelectorAll('#set-palettes .palette-choice').forEach((btn) => {
          btn.addEventListener('click', () => {
            el.querySelectorAll('#set-palettes .palette-choice').forEach((b) => b.classList.toggle('active', b === btn));
            callbacks.setSyntaxTheme(btn.dataset.pal);
            refreshThemeAndTokenInputs(el, state);
          });
        });

        el.querySelectorAll('#set-tokens input[type="color"]').forEach((inp) => {
          inp.addEventListener('input', (e) => {
            callbacks.setCustomSyntaxToken(inp.dataset.synVar, e.target.value);
          });
        });

        el.querySelector('#set-reset-syn').addEventListener('click', () => {
          callbacks.resetCustomSyntax();
          refreshThemeAndTokenInputs(el, state);
          toast('Syntax colors reset to palette', 'info');
        });

        el.querySelector('#set-wrap').addEventListener('change', (e) => callbacks.setWordWrap(e.target.checked));
        el.querySelector('#set-ln').addEventListener('change', (e) => callbacks.setLineNumbers(e.target.checked));
        el.querySelector('#set-folding')?.addEventListener('change', (e) => callbacks.setCodeFolding && callbacks.setCodeFolding(e.target.checked));
        el.querySelector('#set-sql-pair')?.addEventListener('change', (e) => callbacks.setSqlInsertPair && callbacks.setSqlInsertPair(e.target.checked));
        el.querySelector('#set-whitespace')?.addEventListener('change', (e) => callbacks.setShowWhitespace && callbacks.setShowWhitespace(e.target.checked));
        el.querySelector('#set-beta-template')?.addEventListener('change', (e) => callbacks.setBetaTemplate && callbacks.setBetaTemplate(e.target.checked));
        el.querySelector('#set-spell').addEventListener('change', (e) => callbacks.setSpellCheck && callbacks.setSpellCheck(e.target.checked));
        const acSubWrap = el.querySelector('#set-ac-subs');
        el.querySelector('#set-autosuggest')?.addEventListener('change', (e) => {
          const on = e.target.checked;
          if (acSubWrap) acSubWrap.classList.toggle('disabled', !on);
          if (callbacks.setAutoSuggest) callbacks.setAutoSuggest('enabled', on);
        });
        el.querySelector('#set-ac-words')?.addEventListener('change', (e) => callbacks.setAutoSuggest && callbacks.setAutoSuggest('words', e.target.checked));
        el.querySelector('#set-ac-sql')?.addEventListener('change', (e) => callbacks.setAutoSuggest && callbacks.setAutoSuggest('sql', e.target.checked));
        el.querySelector('#set-ac-terminal')?.addEventListener('change', (e) => callbacks.setAutoSuggest && callbacks.setAutoSuggest('terminal', e.target.checked));
        el.querySelector('#set-ac-java')?.addEventListener('change', (e) => callbacks.setAutoSuggest && callbacks.setAutoSuggest('java', e.target.checked));
        el.querySelector('#set-autofind')?.addEventListener('change', (e) => callbacks.setAutoFindOnSelect && callbacks.setAutoFindOnSelect(e.target.checked));
        el.querySelector('#set-multisel')?.addEventListener('change', (e) => callbacks.setMultiWordSelect && callbacks.setMultiWordSelect(e.target.checked));
        el.querySelector('#set-ac').addEventListener('change', (e) => callbacks.setAutoClose(e.target.checked));
        el.querySelector('#set-disk').addEventListener('change', (e) => callbacks.setAutoDisk(e.target.checked));
        el.querySelector('#set-auto-upd')?.addEventListener('change', (e) => callbacks.setAutoCheckUpdates && callbacks.setAutoCheckUpdates(e.target.checked));
      }
    });
  }

  function refreshThemeAndTokenInputs(modalEl, state) {
    requestAnimationFrame(() => {
      const cs = getComputedStyle(document.documentElement);
      modalEl.querySelectorAll('#set-theme-colors input[type="color"]').forEach((inp) => {
        const v = inp.dataset.themeVar;
        const val = (state.customTheme && state.customTheme[v]) || cs.getPropertyValue(v).trim();
        if (val) inp.value = normalizeColorToHex(val);
      });
      modalEl.querySelectorAll('#set-tokens input[type="color"]').forEach((inp) => {
        const v = inp.dataset.synVar;
        const val = (state.customSyntax && state.customSyntax[v]) || cs.getPropertyValue(v).trim();
        if (val) inp.value = normalizeColorToHex(val);
      });
    });
  }

  function normalizeColorToHex(str) {
    if (!str) return '#8b7bff';
    if (/^#[0-9a-f]{6}$/i.test(str)) return str;
    if (/^#[0-9a-f]{3}$/i.test(str)) {
      return '#' + str[1] + str[1] + str[2] + str[2] + str[3] + str[3];
    }
    const ctx = document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.fillStyle = str;
      if (/^#[0-9a-f]{6}$/i.test(ctx.fillStyle)) return ctx.fillStyle;
    }
    return '#8b7bff';
  }

  /* ---------- Customizable Keyboard Shortcuts Editor Modal ---------- */
  function openShortcutsModal(onChanged) {
    let recordingId = null;

    openModal({
      title: 'Keyboard Shortcuts (Click any key to customize)',
      cardClass: 'palette-card',
      bodyHtml: `
        <div style="display:flex;gap:8px;align-items:center">
          <input type="text" id="sc-filter" class="find-input" style="height:32px;flex:1" placeholder="Filter shortcuts by action or key…">
        </div>
        <div style="font-size:11.5px;color:var(--fg-muted)">
          Click a shortcut button, then press your desired key combination. Press <b>Backspace</b> to unbind or <b>Esc</b> to cancel.
        </div>
        <div class="shortcut-list" id="sc-list"></div>
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" id="sc-reset-all" style="margin-right:auto">Reset All Defaults</button>
        <button type="button" class="btn-primary" data-modal-done>Done</button>
      `,
      onBind(el, close) {
        const filterInput = el.querySelector('#sc-filter');
        const listEl = el.querySelector('#sc-list');

        function stopRecording() {
          recordingId = null;
          delete document.body.dataset.recordingShortcut;
        }

        function renderList() {
          const q = (filterInput.value || '').trim().toLowerCase();
          const defs = Glyph.Shortcuts.DEFINITIONS.filter((d) => {
            if (!q) return true;
            const combo = Glyph.Shortcuts.getCombo(d.id);
            return `${d.category} ${d.label} ${combo}`.toLowerCase().includes(q);
          });
          if (!defs.length) {
            listEl.innerHTML = '<div class="sb-empty">No matching shortcuts</div>';
            return;
          }
          listEl.innerHTML = defs
            .map((d) => {
              const combo = Glyph.Shortcuts.getCombo(d.id);
              const isRec = recordingId === d.id;
              const isCust = Glyph.Shortcuts.isCustomized(d.id);
              return `
                <div class="shortcut-item${isRec ? ' recording' : ''}" data-sc-row="${d.id}">
                  <div class="shortcut-meta">
                    <span class="shortcut-cat">${esc(d.category)}</span>
                    <span>${esc(d.label)}</span>
                  </div>
                  <div class="shortcut-controls">
                    <button type="button" class="shortcut-key-btn${isRec ? ' recording' : ''}${isCust && !isRec ? ' custom' : ''}" data-sc-bind="${d.id}" title="Click to rebind">
                      ${isRec ? 'Press keys…' : esc(combo || 'Unbound')}
                    </button>
                    ${isCust ? `<button type="button" class="shortcut-reset-btn" data-sc-reset="${d.id}" title="Reset to ${esc(d.defaultCombo)}">Reset</button>` : ''}
                  </div>
                </div>
              `;
            })
            .join('');
        }

        const captureKeyDown = (e) => {
          if (!recordingId) return;
          e.preventDefault();
          e.stopPropagation();

          if (e.key === 'Escape') {
            stopRecording();
            renderList();
            return;
          }
          if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.metaKey) {
            const targetId = recordingId;
            Glyph.Shortcuts.setCustom(targetId, '');
            stopRecording();
            renderList();
            if (typeof onChanged === 'function') onChanged();
            toast('Shortcut cleared', 'info');
            return;
          }
          const combo = Glyph.Shortcuts.eventToCombo(e);
          if (!combo) return; // Ignore lone modifier presses (Shift/Ctrl/Alt)
          const targetId = recordingId;
          const res = Glyph.Shortcuts.setCustom(targetId, combo);
          stopRecording();
          renderList();
          if (typeof onChanged === 'function') onChanged();
          if (res.clearedConflict) {
            toast(`Bound to ${combo} (unbound "${res.clearedConflict.label}")`, 'info');
          } else {
            toast(`Shortcut updated to ${combo}`, 'success');
          }
        };

        document.addEventListener('keydown', captureKeyDown, true);
        const origRemove = el.remove.bind(el);
        el.remove = () => {
          stopRecording();
          document.removeEventListener('keydown', captureKeyDown, true);
          origRemove();
        };

        listEl.addEventListener('click', (e) => {
          const resetBtn = e.target.closest('[data-sc-reset]');
          if (resetBtn) {
            stopRecording();
            Glyph.Shortcuts.resetOne(resetBtn.dataset.scReset);
            renderList();
            if (typeof onChanged === 'function') onChanged();
            toast('Shortcut reset to default', 'info');
            return;
          }
          const bindBtn = e.target.closest('[data-sc-bind]');
          if (bindBtn) {
            const id = bindBtn.dataset.scBind;
            if (recordingId === id) {
              stopRecording();
            } else {
              recordingId = id;
              document.body.dataset.recordingShortcut = '1';
            }
            renderList();
          }
        });

        filterInput.addEventListener('input', renderList);
        el.querySelector('#sc-reset-all').addEventListener('click', () => {
          stopRecording();
          Glyph.Shortcuts.resetAll();
          renderList();
          if (typeof onChanged === 'function') onChanged();
          toast('All shortcuts reset to defaults', 'info');
        });
        el.querySelector('[data-modal-done]').addEventListener('click', close);

        renderList();
      }
    });
  }

  function confirmCloseTabsModal({ title, message, tabs = [], confirmLabel = 'Close Tabs', cancelLabel = 'Cancel' }) {
    return new Promise((resolve) => {
      const listHtml = tabs
        .map((t) => {
          const lang = Glyph.Syntax.LANGUAGES[t.type] || Glyph.Syntax.LANGUAGES.plain;
          return `
            <div class="close-tabs-item" title="${esc(t.path || t.name)}">
              <span class="tab-badge" style="--badge-color:${lang.badgeColor}">${lang.badge}</span>
              <span class="close-tabs-item-info">
                <span class="close-tabs-item-name">${esc(t.name)}</span>
                <span class="close-tabs-item-path">${esc(t.path || 'Unsaved draft')}</span>
              </span>
              ${!t.saved ? '<span class="close-tabs-unsaved">Unsaved</span>' : ''}
            </div>
          `;
        })
        .join('');

      openModal({
        title,
        bodyHtml: `
          <p style="margin:0;color:var(--fg-secondary);line-height:1.6">${esc(message)}</p>
          <button type="button" class="close-tabs-toggle" id="btn-toggle-close-list" aria-expanded="false">
            <span id="toggle-close-list-label">View File Names (${tabs.length})</span>
            <span>▾</span>
          </button>
          <div class="close-tabs-list hide" id="close-tabs-list">${listHtml}</div>
        `,
        footerHtml: `
          <button type="button" class="btn-secondary" data-act="cancel">${esc(cancelLabel)}</button>
          <button type="button" class="btn-danger" data-act="ok">${esc(confirmLabel)}</button>
        `,
        onBind(el, close) {
          let settled = false;
          const finish = (val) => {
            if (settled) return;
            settled = true;
            close();
            resolve(val);
          };
          const toggleBtn = el.querySelector('#btn-toggle-close-list');
          const toggleLabel = el.querySelector('#toggle-close-list-label');
          const listEl = el.querySelector('#close-tabs-list');
          toggleBtn.addEventListener('click', () => {
            const willShow = listEl.classList.contains('hide');
            listEl.classList.toggle('hide', !willShow);
            toggleBtn.setAttribute('aria-expanded', String(willShow));
            toggleLabel.textContent = willShow
              ? `Hide File Names (${tabs.length})`
              : `View File Names (${tabs.length})`;
            const arrow = toggleBtn.lastElementChild;
            if (arrow) arrow.textContent = willShow ? '▴' : '▾';
          });
          el.querySelector('[data-act="cancel"]').addEventListener('click', () => finish(false));
          el.querySelector('[data-act="ok"]').addEventListener('click', () => finish(true));
          el.querySelector('[data-modal-close]')?.addEventListener('click', () => finish(false));
          el.addEventListener('mousedown', (e) => { if (e.target === el) finish(false); });
          el.querySelector('[data-act="cancel"]').focus();
        }
      });
    });
  }

  /* ---------- Searchable Categorized Emoji Picker ---------- */
  const EMOJI_CATEGORIES = [
    {
      id: 'smileys',
      icon: '😀',
      label: 'Smileys',
      items: [
        ['😀', 'grin smile happy'], ['😃', 'smile joy'], ['😄', 'laugh happy'], ['😁', 'grin teeth'],
        ['😅', 'sweat nervous laugh'], ['😂', 'joy tears laugh lol'], ['🤣', 'rofl laugh'], ['😊', 'blush smile warm'],
        ['😇', 'angel innocent'], ['🙂', 'slightly smile'], ['😉', 'wink'], ['😍', 'love heart eyes'],
        ['🥰', 'hearts love'], ['😘', 'kiss'], ['😎', 'cool sunglasses'], ['🤩', 'star struck'],
        ['🥳', 'party celebrate'], ['🤔', 'thinking hmm'], ['🤨', 'raised eyebrow'], ['😐', 'neutral'],
        ['😑', 'expressionless'], ['🙄', 'eyeroll'], ['😏', 'smirk'], ['😌', 'relieved'],
        ['😴', 'sleep tired'], ['🤯', 'mind blown'], ['😱', 'shock scream'], ['😢', 'cry sad'],
        ['😭', 'sob cry'], ['😤', 'frustrated triumph'], ['😡', 'angry mad'], ['🤗', 'hug']
      ]
    },
    {
      id: 'gestures',
      icon: '👍',
      label: 'Gestures & Hearts',
      items: [
        ['👍', 'thumbs up yes ok approve'], ['👎', 'thumbs down no'], ['👏', 'clap applause'], ['🙌', 'celebrate hooray'],
        ['🤝', 'handshake deal agree'], ['🙏', 'pray thanks please'], ['✌️', 'peace victory'], ['🤞', 'fingers crossed luck'],
        ['👌', 'ok perfect'], ['👋', 'wave hello bye'], ['💪', 'strong muscle'], ['✍️', 'write pen edit'],
        ['👆', 'point up'], ['👇', 'point down'], ['👉', 'point right'], ['👈', 'point left'],
        ['❤️', 'red heart love'], ['🧡', 'orange heart'], ['💛', 'yellow heart'], ['💚', 'green heart'],
        ['💙', 'blue heart'], ['💜', 'purple heart'], ['🤍', 'white heart'], ['💔', 'broken heart'],
        ['💯', '100 hundred perfect'], ['✨', 'sparkles magic shine'], ['🔥', 'fire hot lit'], ['⚡', 'zap lightning fast'],
        ['💥', 'boom collision'], ['💫', 'dizzy star'], ['⭐', 'star favorite'], ['🌟', 'glowing star']
      ]
    },
    {
      id: 'work',
      icon: '💻',
      label: 'Work & Tech',
      items: [
        ['💻', 'laptop computer code'], ['🖥️', 'desktop monitor'], ['⌨️', 'keyboard'], ['📱', 'phone mobile'],
        ['📧', 'email mail'], ['📝', 'memo note edit write'], ['📄', 'document page file'], ['📑', 'bookmark tabs'],
        ['📊', 'bar chart stats'], ['📈', 'chart up growth'], ['📉', 'chart down'], ['📋', 'clipboard checklist'],
        ['📌', 'pin pushpin'], ['📍', 'location pin'], ['📎', 'paperclip attach'], ['📁', 'folder directory'],
        ['📂', 'open folder'], ['🗑️', 'trash delete bin'], ['📅', 'calendar date'], ['⏰', 'alarm clock time'],
        ['⏳', 'hourglass waiting'], ['🔒', 'lock secure private'], ['🔓', 'unlock open'], ['🔑', 'key password auth'],
        ['🛠️', 'tools build fix'], ['⚙️', 'gear settings config'], ['🔧', 'wrench fix repair'], ['🧪', 'test experiment lab'],
        ['🚀', 'rocket launch deploy ship'], ['💡', 'bulb idea tip'], ['🐛', 'bug issue defect'], ['🔍', 'search find magnify']
      ]
    },
    {
      id: 'symbols',
      icon: '✅',
      label: 'Checks & Symbols',
      items: [
        ['✅', 'check done complete green yes'], ['❌', 'cross x fail no error'], ['☑️', 'checkbox ballot done'], ['✔️', 'checkmark ok'],
        ['⚠️', 'warning alert caution'], ['❗', 'exclamation important'], ['❓', 'question help'], ['🚫', 'prohibited block'],
        ['🛑', 'stop sign'], ['♻️', 'recycle refresh'], ['🟢', 'green circle online'], ['🟡', 'yellow circle warn'],
        ['🟠', 'orange circle'], ['🔴', 'red circle error'], ['🔵', 'blue circle info'], ['🟣', 'purple circle'],
        ['⚫', 'black circle'], ['⚪', 'white circle'], ['➕', 'plus add'], ['➖', 'minus remove'],
        ['⬆️', 'arrow up'], ['⬇️', 'arrow down'], ['⬅️', 'arrow left'], ['➡️', 'arrow right'],
        ['🔄', 'sync refresh reload'], ['▶️', 'play start'], ['⏸️', 'pause'], ['⏹️', 'stop'],
        ['💬', 'speech bubble comment chat'], ['📢', 'announcement megaphone'], ['🔔', 'bell notification'], ['🏷️', 'tag label']
      ]
    },
    {
      id: 'fun',
      icon: '🎉',
      label: 'Celebration & Daily',
      items: [
        ['🎉', 'tada party celebrate'], ['🎊', 'confetti'], ['🎁', 'gift present'], ['🏆', 'trophy win award'],
        ['🥇', 'gold medal first'], ['🎯', 'target goal bullseye'], ['☕', 'coffee break'], ['🍵', 'tea'],
        ['🍕', 'pizza food'], ['🍔', 'burger'], ['🍎', 'apple'], ['🍰', 'cake birthday'],
        ['📚', 'books study docs'], ['📖', 'open book read'], ['🎵', 'music note'], ['🎧', 'headphones'],
        ['🌍', 'earth world globe'], ['☀️', 'sun light'], ['🌙', 'moon dark night'], ['🌈', 'rainbow'],
        ['🏠', 'home house'], ['🏢', 'office building'], ['✈️', 'airplane travel'], ['🚗', 'car']
      ]
    }
  ];

  let recentEmojis = [];

  function openEmojiPicker(anchorOrPoint, onPick) {
    let activeCat = EMOJI_CATEGORIES[0].id;

    const catsHtml = EMOJI_CATEGORIES.map(
      (c) => `<button type="button" class="emoji-cat-btn${c.id === activeCat ? ' active' : ''}" data-ecat="${c.id}" title="${esc(c.label)}">${c.icon}</button>`
    ).join('');

    const html = `
      <input type="text" class="emoji-search" id="emoji-search" placeholder="Search emojis (e.g. check, fire, bug, rocket)…" autocomplete="off">
      <div class="emoji-cats" id="emoji-cats">${catsHtml}</div>
      <div class="emoji-grid" id="emoji-grid"></div>
    `;

    openPopover(
      anchorOrPoint,
      html,
      (pop, close) => {
        const inp = pop.querySelector('#emoji-search');
        const grid = pop.querySelector('#emoji-grid');
        const catBtns = pop.querySelectorAll('.emoji-cat-btn');

        function renderGrid() {
          const q = (inp.value || '').trim().toLowerCase();
          let list = [];
          if (q) {
            for (const cat of EMOJI_CATEGORIES) {
              for (const [glyph, kw] of cat.items) {
                if (kw.includes(q) || glyph === q) list.push([glyph, kw]);
              }
            }
          } else {
            const cat = EMOJI_CATEGORIES.find((c) => c.id === activeCat) || EMOJI_CATEGORIES[0];
            if (activeCat === 'smileys' && recentEmojis.length) {
              list = [...recentEmojis.map((e) => [e, 'recent']), ...cat.items];
            } else {
              list = cat.items;
            }
          }
          if (!list.length) {
            grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:18px;color:var(--fg-muted);font-size:12px">No matching emojis</div>';
            return;
          }
          grid.innerHTML = list
            .map(([glyph, kw]) => `<button type="button" class="emoji-btn" data-emoji="${glyph}" title="${esc(kw)}">${glyph}</button>`)
            .join('');
        }

        catBtns.forEach((btn) => {
          btn.addEventListener('click', () => {
            activeCat = btn.dataset.ecat;
            inp.value = '';
            catBtns.forEach((b) => b.classList.toggle('active', b === btn));
            renderGrid();
          });
        });

        inp.addEventListener('input', renderGrid);
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            close();
          } else if (e.key === 'Enter') {
            const first = grid.querySelector('.emoji-btn');
            if (first) {
              e.preventDefault();
              first.click();
            }
          }
        });

        grid.addEventListener('click', (e) => {
          const btn = e.target.closest('.emoji-btn');
          if (!btn) return;
          const emoji = btn.dataset.emoji;
          recentEmojis = [emoji, ...recentEmojis.filter((x) => x !== emoji)].slice(0, 8);
          close();
          if (typeof onPick === 'function') onPick(emoji);
        });

        renderGrid();
        inp.focus();
      },
      'emoji-popover'
    );
  }

  /* ---------- Editor Right-Click Context Menu ---------- */
  function openContextMenu(point, opts) {
    const {
      isEditable = true,
      hasSelection = false,
      canUndo = true,
      canRedo = true,
      misspelledWord = '',
      suggestions = [],
      onAction
    } = opts || {};

    let spellSection = '';
    if (isEditable && misspelledWord) {
      const sugHtml = suggestions.length
        ? suggestions
            .map(
              (w) =>
                `<button type="button" class="popover-menu-item ctx-spell-item" data-ctx-spell="${esc(w)}"><span>${esc(w)}</span></button>`
            )
            .join('')
        : `<div class="ctx-spell-header">No spelling suggestions</div>`;
      spellSection = `
        <div class="ctx-spell-header">Spelling — "${esc(misspelledWord)}"</div>
        ${sugHtml}
        <button type="button" class="popover-menu-item" data-ctx-add-word="${esc(misspelledWord)}"><span>Add "${esc(misspelledWord)}" to Dictionary</span></button>
        <div class="popover-divider"></div>
      `;
    }

    const html = isEditable
      ? `
        ${spellSection}
        <button type="button" class="popover-menu-item${canUndo ? '' : ' disabled'}" data-ctx="undo"><span>Undo</span><span class="shortcut">Ctrl+Z</span></button>
        <button type="button" class="popover-menu-item${canRedo ? '' : ' disabled'}" data-ctx="redo"><span>Redo</span><span class="shortcut">Ctrl+Y</span></button>
        <div class="popover-divider"></div>
        <button type="button" class="popover-menu-item${hasSelection ? '' : ' disabled'}" data-ctx="cut"><span>Cut</span><span class="shortcut">Ctrl+X</span></button>
        <button type="button" class="popover-menu-item${hasSelection ? '' : ' disabled'}" data-ctx="copy"><span>Copy</span><span class="shortcut">Ctrl+C</span></button>
        <button type="button" class="popover-menu-item" data-ctx="paste"><span>Paste</span><span class="shortcut">Ctrl+V</span></button>
        <button type="button" class="popover-menu-item" data-ctx="delete"><span>Delete</span><span class="shortcut">Del</span></button>
        <div class="popover-divider"></div>
        <button type="button" class="popover-menu-item" data-ctx="selectAll"><span>Select All</span><span class="shortcut">Ctrl+A</span></button>
        <div class="popover-divider"></div>
        <button type="button" class="popover-menu-item" data-ctx="emoji"><span>Insert Emoji…</span><span class="shortcut">Ctrl+.</span></button>
        <div class="ctx-submenu-wrap" id="ctx-case-wrap">
          <button type="button" class="popover-menu-item" data-ctx-sub="case"><span>Change Case</span><span class="shortcut">▸</span></button>
          <div class="ctx-submenu" id="ctx-case-sub">
            <button type="button" class="popover-menu-item" data-ctx-case="upper"><span>UPPERCASE</span></button>
            <button type="button" class="popover-menu-item" data-ctx-case="lower"><span>lowercase</span></button>
            <button type="button" class="popover-menu-item" data-ctx-case="title"><span>Title Case</span></button>
            <button type="button" class="popover-menu-item" data-ctx-case="sentence"><span>Sentence case</span></button>
            <button type="button" class="popover-menu-item" data-ctx-case="toggle"><span>tOGGLE cASE</span></button>
            <div class="popover-divider"></div>
            <button type="button" class="popover-menu-item" data-ctx-case="camel"><span>camelCase</span></button>
            <button type="button" class="popover-menu-item" data-ctx-case="snake"><span>snake_case</span></button>
            <button type="button" class="popover-menu-item" data-ctx-case="kebab"><span>kebab-case</span></button>
          </div>
        </div>
        <div class="popover-divider"></div>
        <button type="button" class="popover-menu-item ctx-spell-item" data-ctx="aiRefine"><span>✨ AI Refine ${hasSelection ? 'Selection' : 'Text'}…</span><span class="shortcut">Ctrl+Shift+R</span></button>
        <button type="button" class="popover-menu-item ctx-spell-item" data-ctx="aiSummarize"><span>✨ AI Summarize Document</span><span class="shortcut">Ctrl+Shift+M</span></button>
      `
      : `
        <button type="button" class="popover-menu-item${hasSelection ? '' : ' disabled'}" data-ctx="copy"><span>Copy</span><span class="shortcut">Ctrl+C</span></button>
        <button type="button" class="popover-menu-item" data-ctx="selectAll"><span>Select All</span><span class="shortcut">Ctrl+A</span></button>
      `;

    openPopover(
      point,
      html,
      (pop, close) => {
        // Flip submenu left/up automatically if near viewport edges
        const sub = pop.querySelector('#ctx-case-sub');
        const subWrap = pop.querySelector('#ctx-case-wrap');
        if (sub && subWrap) {
          const pr = pop.getBoundingClientRect();
          if (pr.right + 190 > window.innerWidth) sub.classList.add('flip-left');
          if (pr.bottom + 210 > window.innerHeight) sub.classList.add('flip-up');
          subWrap.querySelector('[data-ctx-sub="case"]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            subWrap.classList.toggle('open');
          });
        }

        pop.addEventListener('click', (e) => {
          const spellBtn = e.target.closest('[data-ctx-spell]');
          if (spellBtn) {
            close();
            if (typeof onAction === 'function') onAction('spellReplace', spellBtn.dataset.ctxSpell);
            return;
          }
          const addWordBtn = e.target.closest('[data-ctx-add-word]');
          if (addWordBtn) {
            close();
            if (typeof onAction === 'function') onAction('spellAddWord', addWordBtn.dataset.ctxAddWord);
            return;
          }
          const caseBtn = e.target.closest('[data-ctx-case]');
          if (caseBtn) {
            close();
            if (typeof onAction === 'function') onAction('changeCase', caseBtn.dataset.ctxCase);
            return;
          }
          const actBtn = e.target.closest('[data-ctx]');
          if (!actBtn) return;
          const act = actBtn.dataset.ctx;
          close();
          if (typeof onAction === 'function') onAction(act);
        });
      },
      'ctx-menu'
    );
  }

  /* ---------- GitHub Releases Software Update Modal ---------- */
  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }

  async function openUpdateModal({ state, onSaveRepoOverride, onResult }) {
    const appInfo = global.api && global.api.getAppInfo
      ? await global.api.getAppInfo()
      : { version: '1.0.0', platform: 'linux', installType: 'deb', updateRepo: { owner: '', repo: 'glyph' } };

    const activeOverride = (state && state.updateRepoOverride) || null;
    const initOwner = (activeOverride && activeOverride.owner) || (appInfo.updateRepo && appInfo.updateRepo.owner) || '';
    const initRepo = (activeOverride && activeOverride.repo) || (appInfo.updateRepo && appInfo.updateRepo.repo) || 'glyph';

    const installLabels = {
      snap: 'Snap Store (Ubuntu / Linux)',
      deb: 'Debian / Ubuntu (.deb / APT)',
      appimage: 'Linux AppImage',
      'ms-store': 'Microsoft Store (Windows)',
      'win-exe': 'Windows Installer (.exe / WinGet)',
      'win-portable': 'Windows Portable (.exe)',
      dev: 'Development Build'
    };

    let unsubProgress = null;

    const versionBadge = appInfo.patchNumber > 0
      ? `GlyphBook v${esc(appInfo.version)} <span class="upd-patch-tag">Patch ${appInfo.patchNumber}</span>`
      : `GlyphBook v${esc(appInfo.version)}`;
    const pendingDesc = appInfo.pendingPatchNumber > 0
      ? ` · Patch ${appInfo.pendingPatchNumber} installed (restart to apply)`
      : '';

    openModal({
      title: 'Check for Updates (GitHub Releases & Patches)',
      cardClass: 'palette-card',
      bodyHtml: `
        <div class="upd-version-row">
          <div style="flex:1">
            <div class="setting-label" id="upd-cur-version">${versionBadge}</div>
            <div class="setting-desc">Package type: ${esc(installLabels[appInfo.installType] || appInfo.installType)}${esc(pendingDesc)}</div>
          </div>
          ${appInfo.isPatched ? `<button type="button" class="btn-secondary" id="upd-rollback-btn" style="height:28px;font-size:11.5px" title="Remove installed hot patch and restore base v${esc(appInfo.version)}">Reset Patch</button>` : ''}
          <button type="button" class="btn-secondary" id="upd-recheck-btn" style="height:28px;font-size:12px">Check Now</button>
        </div>

        <div id="upd-status-area">
          <div class="sb-empty" style="padding:14px">Checking GitHub Releases &amp; Patches…</div>
        </div>

        <div class="upd-progress-wrap hide" id="upd-progress-wrap">
          <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--fg-secondary)">
            <span id="upd-progress-msg">Downloading…</span>
            <span id="upd-progress-pct">0%</span>
          </div>
          <div class="upd-progress-track"><div class="upd-progress-bar" id="upd-progress-bar"></div></div>
        </div>

        <details style="border-top:1px solid var(--border);padding-top:10px" ${initOwner ? '' : 'open'}>
          <summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--fg-secondary)">GitHub Releases Repository & APT Setup</summary>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:9px">
            <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:7px">
              <input type="text" id="upd-owner" class="find-input" style="height:30px" placeholder="GitHub owner / user" value="${esc(initOwner)}">
              <input type="text" id="upd-repo" class="find-input" style="height:30px" placeholder="Repository (e.g. glyph)" value="${esc(initRepo)}">
              <button type="button" class="btn-secondary" id="upd-save-repo" style="height:30px;padding:0 11px;font-size:12px">Save & Check</button>
            </div>
            <div class="upd-apt-box" id="upd-apt-box"></div>
          </div>
        </details>
      `,
      footerHtml: `<button type="button" class="btn-secondary" data-modal-done>Close</button>`,
      onBind(el, close) {
        const statusArea = el.querySelector('#upd-status-area');
        const recheckBtn = el.querySelector('#upd-recheck-btn');
        const rollbackBtn = el.querySelector('#upd-rollback-btn');
        const progWrap = el.querySelector('#upd-progress-wrap');
        const progMsg = el.querySelector('#upd-progress-msg');
        const progPct = el.querySelector('#upd-progress-pct');
        const progBar = el.querySelector('#upd-progress-bar');
        const inpOwner = el.querySelector('#upd-owner');
        const inpRepo = el.querySelector('#upd-repo');
        const saveRepoBtn = el.querySelector('#upd-save-repo');
        const aptBox = el.querySelector('#upd-apt-box');

        el.querySelector('[data-modal-done]').addEventListener('click', close);

        rollbackBtn?.addEventListener('click', async () => {
          if (!global.api || !global.api.rollbackPatchUpdate) return;
          const ok = await confirmModal({
            title: 'Reset to Base Version?',
            message: `This removes the installed hot patch and restores base GlyphBook v${appInfo.version} on next restart.`,
            confirmLabel: 'Reset & Restart',
            cancelLabel: 'Cancel',
            danger: true
          });
          if (!ok) return;
          await global.api.rollbackPatchUpdate();
          if (global.api.relaunchApp) await global.api.relaunchApp();
        });

        const renderAptSnippet = (owner, repo) => {
          if (!owner || !repo) {
            aptBox.innerHTML = 'Set your GitHub owner & repository name above once published to enable in-app updates and <code>sudo apt upgrade</code>.';
            return;
          }
          const base = `https://${owner}.github.io/${repo}`;
          const winScript = `https://raw.githubusercontent.com/${owner}/${repo}/main/scripts/install-windows.ps1`;
          aptBox.innerHTML = `
            <div><b>Ubuntu / Linux Snap Store</b>:</div>
            <code>sudo snap install glyphbook</code>
            <div style="margin-top:8px"><b>Ubuntu / Debian Signed APT Repo</b> (enables <code>sudo apt upgrade</code>):</div>
            <code>curl -fsSL ${esc(base)}/install.sh | sudo bash</code>
            <div style="margin-top:8px"><b>Windows (WinGet / PowerShell)</b>:</div>
            <code>winget install SriRanjit.GlyphBook</code>
            <div style="margin-top:4px"><code>irm ${esc(winScript)} | iex</code></div>
          `;
        };
        renderAptSnippet(initOwner, initRepo);

        if (global.api && global.api.onUpdateProgress) {
          unsubProgress = global.api.onUpdateProgress((p) => {
            progWrap.classList.remove('hide');
            const pct = Math.max(0, Math.min(100, Number(p.percent) || 0));
            progBar.style.width = pct + '%';
            progPct.textContent = p.totalBytes
              ? `${pct}% (${formatBytes(p.downloadedBytes)} / ${formatBytes(p.totalBytes)})`
              : pct + '%';
            progMsg.textContent = p.message || 'Updating…';
          });
        }

        const origRemove = el.remove.bind(el);
        el.remove = () => {
          if (typeof unsubProgress === 'function') unsubProgress();
          origRemove();
        };

        async function runCheck() {
          const owner = inpOwner.value.trim();
          const repo = inpRepo.value.trim() || 'glyph';
          renderAptSnippet(owner, repo);
          recheckBtn.disabled = true;
          progWrap.classList.add('hide');
          statusArea.innerHTML = '<div class="sb-empty" style="padding:14px">Checking GitHub Releases &amp; Patches…</div>';

          if (!global.api || !global.api.checkForUpdates) {
            recheckBtn.disabled = false;
            statusArea.innerHTML = '<div class="ai-error-box">Update checks require the GlyphBook desktop application.</div>';
            return;
          }

          const res = await global.api.checkForUpdates(owner ? { owner, repo } : undefined);
          recheckBtn.disabled = false;
          if (typeof onResult === 'function') onResult(res);

          if (!res || !res.ok) {
            statusArea.innerHTML = `<div class="ai-error-box">${esc((res && res.error) || 'Could not reach GitHub Releases.')}</div>`;
            return;
          }

          if (!res.configured) {
            statusArea.innerHTML = `<div class="upd-apt-box">No GitHub Releases repository configured yet. Enter your GitHub username & repository name below and click <b>Save &amp; Check</b>.</div>`;
            return;
          }

          if (!res.hasUpdate) {
            const patchSuffix = res.installedPatch > 0 ? ` · Patch ${res.installedPatch}` : '';
            statusArea.innerHTML = `
              <div class="upd-version-row" style="border-color:rgba(22,163,74,0.35);background:var(--success-soft)">
                <div style="flex:1">
                  <div class="setting-label" style="color:var(--success)">You're up to date! (v${esc(res.currentVersion)}${esc(patchSuffix)})</div>
                  <div class="setting-desc">${esc(res.note || `Latest published release is v${res.latestVersion}${patchSuffix}.`)}</div>
                </div>
                ${res.releaseUrl ? `<button type="button" class="btn-secondary" id="upd-open-rel" style="height:28px;font-size:12px">Releases ↗</button>` : ''}
              </div>
            `;
            statusArea.querySelector('#upd-open-rel')?.addEventListener('click', () => {
              if (global.api && global.api.openExternal) global.api.openExternal(res.releaseUrl);
            });
            return;
          }

          // Option A: Same-Version Instant Hot Patch!
          if (res.isHotPatch && res.patchDownloadUrl) {
            const notesElId = 'upd-notes-box';
            const sizeText = res.patchSize ? formatBytes(res.patchSize) : 'Lightweight';
            statusArea.innerHTML = `
              <div style="display:flex;flex-direction:column;gap:10px">
                <div class="upd-version-row" style="border-color:rgba(16,185,129,0.45);background:var(--success-soft)">
                  <div style="flex:1">
                    <div class="setting-label" style="color:var(--success)">
                      Same-Version Patch Available: v${esc(res.currentVersion)} (Patch ${res.patchNumber})
                    </div>
                    <div class="setting-desc">Instant hot patch (${esc(sizeText)}) · SHA-256 verified · No reinstall or admin password needed</div>
                  </div>
                </div>
                ${res.releaseNotes ? `<div class="upd-notes" id="${notesElId}"></div>` : ''}
                <div style="display:flex;gap:8px;justify-content:flex-end">
                  ${res.releaseUrl ? `<button type="button" class="btn-secondary" id="upd-open-rel">Release Page ↗</button>` : ''}
                  <button type="button" class="btn-primary ai-grad-btn" id="upd-patch-btn">Install Patch ${res.patchNumber} (${esc(sizeText)})</button>
                </div>
              </div>
            `;

            if (res.releaseNotes) {
              const notesBox = statusArea.querySelector('#' + notesElId);
              if (notesBox) Glyph.Markdown.renderToElement(res.releaseNotes, notesBox);
            }
            statusArea.querySelector('#upd-open-rel')?.addEventListener('click', () => {
              if (global.api && global.api.openExternal) global.api.openExternal(res.releaseUrl);
            });

            const patchBtn = statusArea.querySelector('#upd-patch-btn');
            patchBtn?.addEventListener('click', async () => {
              patchBtn.disabled = true;
              recheckBtn.disabled = true;
              const instRes = await global.api.installPatchUpdate({
                downloadUrl: res.patchDownloadUrl,
                expectedSha256: res.patchSha256,
                patchNumber: res.patchNumber
              });
              if (!instRes || !instRes.ok) {
                patchBtn.disabled = false;
                recheckBtn.disabled = false;
                toast((instRes && instRes.error) || 'Patch installation failed', 'error');
                return;
              }
              recheckBtn.disabled = false;
              if (typeof onResult === 'function') onResult({ ok: true, hasUpdate: false });
              statusArea.innerHTML = `
                <div class="upd-version-row" style="border-color:rgba(22,163,74,0.45);background:var(--success-soft)">
                  <div style="flex:1">
                    <div class="setting-label" style="color:var(--success)">Patch ${instRes.patchNumber} Installed Successfully!</div>
                    <div class="setting-desc">Restart GlyphBook to activate v${esc(res.currentVersion)} (Patch ${instRes.patchNumber}). All open tabs are preserved.</div>
                  </div>
                  <button type="button" class="btn-primary" id="upd-restart-now-btn" style="height:30px">Restart Now</button>
                </div>
              `;
              statusArea.querySelector('#upd-restart-now-btn')?.addEventListener('click', () => {
                if (global.api && global.api.relaunchApp) global.api.relaunchApp();
              });
              toast(`Patch ${instRes.patchNumber} ready — restart GlyphBook to apply`, 'success');
            });
            return;
          }

          const asset = res.asset;
          const notesElId = 'upd-notes-box';
          const isSnap = res.installType === 'snap';
          const isMsStore = res.installType === 'ms-store';
          const isStoreManaged = isSnap || isMsStore;
          const storeHint = isSnap
            ? ' · Managed by Snap Store — run sudo snap refresh glyphbook'
            : isMsStore
              ? ' · Managed by Microsoft Store — updates install automatically via Microsoft Store → Library'
              : asset
                ? ` · ${esc(asset.name)} (${formatBytes(asset.size)})`
                : '';
          const installBtnLabel =
            res.installType === 'deb'
              ? 'Download & Install .deb'
              : res.installType === 'appimage'
                ? 'Download & Update AppImage'
                : res.installType === 'win-exe' || res.installType === 'win-portable'
                  ? 'Download & Update GlyphBook (.exe)'
                  : 'Download Update';
          const headingText = res.isSameVersionBuild
            ? `Same-Version Update Available: v${esc(res.latestVersion)} (Patch ${res.patchNumber})`
            : `New Version Available: v${esc(res.latestVersion)}`;

          statusArea.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:10px">
              <div class="upd-version-row" style="border-color:rgba(139,123,255,0.4);background:var(--accent-soft)">
                <div style="flex:1">
                  <div class="setting-label" style="color:var(--accent)">${headingText}</div>
                  <div class="setting-desc">${esc(res.releaseName || '')}${storeHint}</div>
                </div>
              </div>
              ${res.releaseNotes ? `<div class="upd-notes" id="${notesElId}"></div>` : ''}
              <div style="display:flex;gap:8px;justify-content:flex-end">
                ${res.releaseUrl ? `<button type="button" class="btn-secondary" id="upd-open-rel">Open Release Page ↗</button>` : ''}
                ${!isStoreManaged && asset ? `<button type="button" class="btn-primary ai-grad-btn" id="upd-install-btn">${esc(installBtnLabel)}</button>` : ''}
              </div>
            </div>
          `;

          if (res.releaseNotes) {
            const notesBox = statusArea.querySelector('#' + notesElId);
            if (notesBox) Glyph.Markdown.renderToElement(res.releaseNotes, notesBox);
          }

          statusArea.querySelector('#upd-open-rel')?.addEventListener('click', () => {
            if (global.api && global.api.openExternal) global.api.openExternal(res.releaseUrl);
          });

          const instBtn = statusArea.querySelector('#upd-install-btn');
          instBtn?.addEventListener('click', async () => {
            instBtn.disabled = true;
            recheckBtn.disabled = true;
            const instRes = await global.api.downloadAndInstallUpdate({
              downloadUrl: asset.downloadUrl,
              fileName: asset.name,
              installType: res.installType
            });
            if (!instRes || !instRes.ok) {
              instBtn.disabled = false;
              recheckBtn.disabled = false;
              if (instRes && instRes.canceled) {
                toast('Update installation canceled', 'info');
              } else {
                toast((instRes && instRes.error) || 'Update installation failed', 'error');
              }
            } else if (!instRes.relaunching) {
              instBtn.disabled = false;
              recheckBtn.disabled = false;
              toast('Update downloaded!', 'success');
            }
          });
        }

        recheckBtn.addEventListener('click', runCheck);
        saveRepoBtn.addEventListener('click', () => {
          const owner = inpOwner.value.trim();
          const repo = inpRepo.value.trim() || 'glyph';
          if (typeof onSaveRepoOverride === 'function') {
            onSaveRepoOverride(owner ? { owner, repo } : null);
          }
          runCheck();
        });

        runCheck();
      }
    });
  }

  /* ---------- Offline QR Code SVG Builder & 3-Way Plain Text Merge ---------- */
  function buildQrSvg(text, sizePx = 152) {
    const raw = String(text || '');
    if (!raw || typeof global.qrcode !== 'function') return '';
    try {
      const qr = global.qrcode(0, 'M');
      qr.addData(raw, 'Byte');
      qr.make();
      const count = qr.getModuleCount();
      const margin = 4;
      const total = count + margin * 2;
      let path = '';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            path += `M${c + margin},${r + margin}h1v1h-1z`;
          }
        }
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="Share Code QR"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${path}" fill="#0f172a"/></svg>`;
    } catch {
      return '';
    }
  }

  /**
   * Compute line-level edit hunks transforming `baseLines` into `targetLines`.
   * Each hunk is { bStart, bEnd, lines } replacing baseLines[bStart..bEnd) with `lines`.
   */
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
    // Fast bounded DP LCS for typical plain-text edits; graceful single-hunk fallback for giant diffs
    if (m * n > 400000) {
      return [{ bStart: pref, bEnd: bLen - suff, lines: tMid }];
    }

    const stride = n + 1;
    const dp = new Int32Array((m + 1) * stride);
    for (let i = m - 1; i >= 0; i--) {
      const row = i * stride;
      const nextRow = (i + 1) * stride;
      for (let j = n - 1; j >= 0; j--) {
        if (bMid[i] === tMid[j]) {
          dp[row + j] = dp[nextRow + j + 1] + 1;
        } else {
          const down = dp[nextRow + j];
          const right = dp[row + j + 1];
          dp[row + j] = down >= right ? down : right;
        }
      }
    }

    // Backtrack matching pairs
    const pairs = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (bMid[i] === tMid[j]) {
        pairs.push([i, j]);
        i++;
        j++;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
        i++;
      } else {
        j++;
      }
    }
    pairs.push([m, n]);

    const hunks = [];
    let bi = 0;
    let ti = 0;
    for (const [mb, mt] of pairs) {
      if (bi < mb || ti < mt) {
        hunks.push({
          bStart: pref + bi,
          bEnd: pref + mb,
          lines: tMid.slice(ti, mt)
        });
      }
      bi = mb + 1;
      ti = mt + 1;
    }
    return hunks;
  }

  /**
   * Smart 3-way line-level merge for live plain text sync.
   * Non-overlapping edits on different lines merge automatically without data loss.
   * Concurrent edits to the same region preserve both sides cleanly so neither device loses work.
   */
  function mergeText3Way(baseText, localText, remoteText) {
    const local = String(localText ?? '').replace(/\r\n/g, '\n');
    const remote = String(remoteText ?? '').replace(/\r\n/g, '\n');
    if (local === remote) return local;
    if (baseText == null) return remote;
    const base = String(baseText).replace(/\r\n/g, '\n');
    if (local === base) return remote;
    if (remote === base) return local;

    const baseLines = base.split('\n');
    const localLines = local.split('\n');
    const remoteLines = remote.split('\n');

    const hunksA = diffLinesToHunks(baseLines, localLines);
    const hunksB = diffLinesToHunks(baseLines, remoteLines);

    const out = [];
    let cursor = 0;
    let ia = 0;
    let ib = 0;

    const applyRange = (hunks, startIdx, endIdx, cStart, cEnd) => {
      const res = [];
      let pos = cStart;
      for (let k = startIdx; k < endIdx; k++) {
        const h = hunks[k];
        while (pos < h.bStart) res.push(baseLines[pos++]);
        for (const l of h.lines) res.push(l);
        pos = h.bEnd;
      }
      while (pos < cEnd) res.push(baseLines[pos++]);
      return res;
    };

    const hunksOverlap = (a, b) => {
      if (a.bStart === a.bEnd && b.bStart === b.bEnd) return a.bStart === b.bStart;
      return a.bStart < b.bEnd && b.bStart < a.bEnd;
    };

    while (ia < hunksA.length || ib < hunksB.length) {
      const a = ia < hunksA.length ? hunksA[ia] : null;
      const b = ib < hunksB.length ? hunksB[ib] : null;

      if (!b || (a && !hunksOverlap(a, b) && (a.bEnd < b.bStart || (a.bEnd === b.bStart && a.bStart < b.bStart)))) {
        while (cursor < a.bStart) out.push(baseLines[cursor++]);
        for (const l of a.lines) out.push(l);
        cursor = a.bEnd;
        ia++;
        continue;
      }
      if (!a || (!hunksOverlap(a, b) && (b.bEnd < a.bStart || (b.bEnd === a.bStart && b.bStart < a.bStart)))) {
        while (cursor < b.bStart) out.push(baseLines[cursor++]);
        for (const l of b.lines) out.push(l);
        cursor = b.bEnd;
        ib++;
        continue;
      }

      // Overlapping cluster: collect all transitively overlapping hunks from A and B
      const startIa = ia;
      const startIb = ib;
      let cStart = Math.min(a.bStart, b.bStart);
      let cEnd = Math.max(a.bEnd, b.bEnd);
      ia++;
      ib++;
      let expanded = true;
      while (expanded) {
        expanded = false;
        while (ia < hunksA.length && (hunksA[ia].bStart < cEnd || (hunksA[ia].bStart === cEnd && hunksA[ia].bEnd === cEnd))) {
          cEnd = Math.max(cEnd, hunksA[ia].bEnd);
          ia++;
          expanded = true;
        }
        while (ib < hunksB.length && (hunksB[ib].bStart < cEnd || (hunksB[ib].bStart === cEnd && hunksB[ib].bEnd === cEnd))) {
          cEnd = Math.max(cEnd, hunksB[ib].bEnd);
          ib++;
          expanded = true;
        }
      }

      while (cursor < cStart) out.push(baseLines[cursor++]);
      const localSlice = applyRange(hunksA, startIa, ia, cStart, cEnd);
      const remoteSlice = applyRange(hunksB, startIb, ib, cStart, cEnd);

      if (localSlice.join('\n') === remoteSlice.join('\n')) {
        for (const l of localSlice) out.push(l);
      } else if (!localSlice.length) {
        for (const l of remoteSlice) out.push(l);
      } else if (!remoteSlice.length) {
        for (const l of localSlice) out.push(l);
      } else {
        // Both sides modified the same spot differently — preserve local lines + any non-duplicate remote lines
        const seen = new Set(localSlice);
        for (const l of localSlice) out.push(l);
        for (const l of remoteSlice) {
          if (!seen.has(l)) out.push(l);
        }
      }
      cursor = cEnd;
    }

    while (cursor < baseLines.length) out.push(baseLines[cursor++]);
    return out.join('\n');
  }

  Glyph.UI = {
    APP_THEMES,
    CUSTOMIZABLE_THEME_COLORS,
    TEXT_SWATCHES,
    HIGHLIGHT_SWATCHES,
    buildQrSvg,
    mergeText3Way,
    toast,
    openPopover,
    closePopover,
    openSelectPopover,
    upgradeSelect,
    openColorPopover,
    openEmojiPicker,
    openContextMenu,
    openModal,
    closeModal,
    confirmModal,
    confirmCloseTabsModal,
    openCommandPalette,
    openGoToLineModal,
    openSettingsModal,
    openShortcutsModal,
    openUpdateModal
  };
})(window);
