'use strict';

/**
 * Glyph File Security UI — Single Clean AES-256-GCM Encryption Modal
 *
 * - Unified protection dialog: choose Password or Numeric PIN (same strong AES-256-GCM + scrypt on disk!)
 * - Customizable Auto-Lock / Session Expiry (Default: 5 minutes; options from 1 min to Custom or Never while open)
 * - Manage Protection modal (Lock Now, Change Auto-Lock Expiry, Change Password/PIN, Remove Protection)
 * - Inline Workspace Lock Screen Overlay
 */

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const EXPIRY_PRESETS = [
    { value: '1', label: '1 minute' },
    { value: '5', label: '5 minutes (Default)' },
    { value: '15', label: '15 minutes' },
    { value: '30', label: '30 minutes' },
    { value: '60', label: '1 hour' },
    { value: '0', label: 'No expiry (stay unlocked while open)' },
    { value: 'custom', label: 'Custom minutes…' }
  ];

  function esc(s) {
    return Glyph.Syntax
      ? Glyph.Syntax.escHtml(s)
      : String(s || '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  }

  function formatExpiryLabel(mins) {
    const n = Number(mins);
    if (!Number.isFinite(n) || n <= 0) return 'No expiry while open';
    if (n === 1) return '1 minute of inactivity';
    if (n === 60) return '1 hour of inactivity';
    return `${n} minutes of inactivity`;
  }

  function scorePassphrase(pw) {
    const s = String(pw || '');
    if (!s) return { pct: 0, label: '', cls: '' };
    let score = 0;
    if (s.length >= 4) score += 1;
    if (s.length >= 8) score += 1;
    if (s.length >= 12) score += 1;
    if (/[a-z]/.test(s) && /[A-Z]/.test(s)) score += 1;
    if (/\d/.test(s)) score += 1;
    if (/[^A-Za-z0-9]/.test(s)) score += 1;
    if (score <= 2) return { pct: 28, label: 'Weak', cls: 'weak' };
    if (score <= 4) return { pct: 64, label: 'Good', cls: 'good' };
    return { pct: 100, label: 'Strong', cls: 'strong' };
  }

  function buildExpiryControlHtml(currentMins = 5, idPrefix = 'sec-exp') {
    const clean = Number.isFinite(Number(currentMins)) ? Math.max(0, Math.round(Number(currentMins))) : 5;
    const presetMatch = EXPIRY_PRESETS.some((p) => p.value !== 'custom' && Number(p.value) === clean);
    const selectedVal = presetMatch ? String(clean) : 'custom';
    return `
      <div class="sec-field">
        <span>Auto-Lock Session Expiry</span>
        <div class="sec-exp-row">
          <div class="sec-exp-sel-wrap">
            <select id="${idPrefix}-sel" class="sec-exp-sel" title="Auto-Lock Session Expiry">
              ${EXPIRY_PRESETS.map((p) => `<option value="${p.value}"${p.value === selectedVal ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}
            </select>
          </div>
          <div class="sec-exp-custom-wrap${selectedVal === 'custom' ? '' : ' hide'}" id="${idPrefix}-custom-wrap">
            <input type="number" id="${idPrefix}-custom" class="sec-input sec-exp-num" min="1" max="1440" value="${presetMatch ? 10 : Math.max(1, clean)}">
            <span class="sec-exp-unit">min</span>
          </div>
        </div>
      </div>
    `;
  }

  function wireExpiryControl(rootEl, idPrefix = 'sec-exp', onAutoChange = null) {
    const sel = rootEl.querySelector(`#${idPrefix}-sel`);
    const customWrap = rootEl.querySelector(`#${idPrefix}-custom-wrap`);
    const customInp = rootEl.querySelector(`#${idPrefix}-custom`);

    const readMinutes = () => {
      if (!sel) return 5;
      if (sel.value === 'custom') {
        const v = parseInt((customInp && customInp.value) || '5', 10);
        return Number.isFinite(v) ? Math.max(1, Math.min(1440, v)) : 5;
      }
      const v = parseInt(sel.value, 10);
      return Number.isFinite(v) ? Math.max(0, Math.min(1440, v)) : 5;
    };

    if (sel && Glyph.UI && typeof Glyph.UI.upgradeSelect === 'function') {
      Glyph.UI.upgradeSelect(sel, {
        btnClass: 'glyph-select-modal-full sec-exp-dd-btn',
        minWidth: 250,
        preventFocusSteal: false
      });
    }

    let customTimer = null;
    if (sel && customWrap) {
      sel.addEventListener('change', () => {
        const isCustom = sel.value === 'custom';
        customWrap.classList.toggle('hide', !isCustom);
        if (isCustom && customInp) {
          customInp.focus();
          customInp.select();
        }
        if (typeof onAutoChange === 'function') {
          onAutoChange(readMinutes());
        }
      });
    }
    if (customInp && typeof onAutoChange === 'function') {
      const triggerCustom = () => {
        clearTimeout(customTimer);
        if (sel && sel.value === 'custom') onAutoChange(readMinutes());
      };
      customInp.addEventListener('input', () => {
        clearTimeout(customTimer);
        customTimer = setTimeout(triggerCustom, 420);
      });
      customInp.addEventListener('change', triggerCustom);
      customInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          triggerCustom();
        }
      });
    }
    return readMinutes;
  }

  /**
   * Single clean File Security Modal:
   *  - When unsecured: Password / PIN toggle + Auto-Lock Expiry (default 5 min) + Hint
   *  - When secured: Lock Now + Update Auto-Lock Expiry + Change Password/PIN + Remove Protection
   */
  function openSecurityModal({
    tab,
    isSecured,
    currentMode,
    currentHint,
    currentAutoLockMinutes = 5,
    isLiveSynced,
    onEnable,
    onLockNow,
    onUpdateExpiry,
    onChangeSecret,
    onRemove
  }) {
    const existing = document.getElementById('sec-modal-backdrop');
    if (existing) existing.remove();

    const bd = document.createElement('div');
    bd.id = 'sec-modal-backdrop';
    bd.className = 'modal-backdrop';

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

    if (isSecured) {
      const modeLabel = currentMode === 'pin' ? 'PIN Protected · AES-256-GCM' : 'Password Protected · AES-256-GCM';
      bd.innerHTML = `
        <div class="modal-card sec-modal-card" role="dialog" aria-modal="true" aria-label="File Security">
          <div class="modal-header">
            <div class="sec-hdr-title">
              <span class="sec-hdr-icon active">${(Glyph.Icons && Glyph.Icons.shieldCheck) || '🛡'}</span>
              <div>
                <h3>File Encrypted &amp; Protected</h3>
                <p class="sec-sub">${esc(tab ? tab.name : 'Document')} · ${esc(modeLabel)}</p>
              </div>
            </div>
            <button type="button" class="icon-btn" id="sec-close" title="Close (Esc)">${(Glyph.Icons && Glyph.Icons.closeLg) || '✕'}</button>
          </div>
          <div class="sec-body">
            <div class="sec-status-box">
              <div class="sec-status-line"><strong>Disk Encryption:</strong> AES-256-GCM + scrypt ciphertext — unreadable in any other editor or terminal.</div>
              <div class="sec-status-line"><strong>Auto-Lock Expiry:</strong> <span id="sec-cur-exp-lbl">${esc(formatExpiryLabel(currentAutoLockMinutes))}</span></div>
              <div class="sec-status-line"><strong>Live Sync:</strong> Supported — syncs encrypted ciphertext only (password required to view).</div>
              ${currentHint ? `<div class="sec-status-line"><strong>Hint:</strong> ${esc(currentHint)}</div>` : ''}
            </div>

            <div class="sec-exp-inline-card">
              ${buildExpiryControlHtml(currentAutoLockMinutes, 'sec-mexp')}
              <span class="sec-exp-saved hide" id="sec-mexp-saved">Saved</span>
            </div>

            <div class="sec-action-grid">
              <button type="button" class="sec-act-card" id="sec-act-lock">
                <span class="sec-act-ic">${(Glyph.Icons && Glyph.Icons.lock) || '🔒'}</span>
                <div>
                  <div class="sec-act-title">Lock Tab Now</div>
                  <div class="sec-act-desc">Hide contents immediately and require your ${currentMode === 'pin' ? 'PIN' : 'Password'} to reopen</div>
                </div>
              </button>
              <button type="button" class="sec-act-card" id="sec-act-change">
                <span class="sec-act-ic">${(Glyph.Icons && Glyph.Icons.shieldLock) || '🛡'}</span>
                <div>
                  <div class="sec-act-title">Change Password / PIN</div>
                  <div class="sec-act-desc">Update credentials or switch between Password and Numeric PIN</div>
                </div>
              </button>
              <button type="button" class="sec-act-card danger" id="sec-act-remove">
                <span class="sec-act-ic">${(Glyph.Icons && Glyph.Icons.unlock) || '🔓'}</span>
                <div>
                  <div class="sec-act-title">Remove Encryption</div>
                  <div class="sec-act-desc">Decrypt permanently back into a normal file (requires current credentials)</div>
                </div>
              </button>
            </div>

            <div class="sec-subpanel hide" id="sec-subpanel"></div>
            <div class="sec-err hide" id="sec-err"></div>
          </div>
        </div>
      `;

      bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(bd);

      const errEl = bd.querySelector('#sec-err');
      const subPanel = bd.querySelector('#sec-subpanel');
      const savedPill = bd.querySelector('#sec-mexp-saved');
      let savedTimer = null;
      const showErr = (msg) => {
        errEl.textContent = msg || '';
        errEl.classList.toggle('hide', !msg);
      };

      const applyManagedExpiry = async (mins) => {
        if (typeof onUpdateExpiry !== 'function') return;
        const res = await onUpdateExpiry(mins);
        if (res && !res.ok) return showErr(res.error || 'Could not update auto-lock.');
        const lbl = bd.querySelector('#sec-cur-exp-lbl');
        if (lbl) lbl.textContent = formatExpiryLabel(mins);
        showErr('');
        if (savedPill) {
          savedPill.classList.remove('hide');
          clearTimeout(savedTimer);
          savedTimer = setTimeout(() => savedPill.classList.add('hide'), 1800);
        }
      };

      const getManagedExpiry = wireExpiryControl(bd, 'sec-mexp', applyManagedExpiry);

      bd.querySelector('#sec-close').addEventListener('click', close);

      bd.querySelector('#sec-act-lock').addEventListener('click', () => {
        close();
        if (onLockNow) onLockNow();
      });

      bd.querySelector('#sec-act-change').addEventListener('click', () => {
        showErr('');
        let nextMode = currentMode === 'pin' ? 'pin' : 'encrypt';
        subPanel.classList.remove('hide');
        subPanel.innerHTML = `
          <div class="sec-sub-title">Change Password / PIN</div>
          <div class="sec-mode-pills">
            <button type="button" class="sec-mode-pill${nextMode === 'encrypt' ? ' active' : ''}" data-sm="encrypt">Password</button>
            <button type="button" class="sec-mode-pill${nextMode === 'pin' ? ' active' : ''}" data-sm="pin">Numeric PIN</button>
          </div>
          <label class="sec-field">
            <span>Current Password / PIN</span>
            <input type="password" id="sec-cur-pw" class="sec-input" autocomplete="off" placeholder="Verify current password or PIN">
          </label>
          <label class="sec-field">
            <span id="sec-new-lbl">${nextMode === 'pin' ? 'New Numeric PIN (4+ digits)' : 'New Password (4+ chars)'}</span>
            <input type="password" id="sec-new-pw" class="sec-input" autocomplete="off" placeholder="${nextMode === 'pin' ? 'Enter 4+ digit PIN' : 'Enter new password'}">
          </label>
          <label class="sec-field">
            <span>Confirm New Password / PIN</span>
            <input type="password" id="sec-new-pw2" class="sec-input" autocomplete="off" placeholder="Re-enter to confirm">
          </label>
          <label class="sec-field">
            <span>Hint (optional — visible on lock screen)</span>
            <input type="text" id="sec-new-hint" class="sec-input" value="${esc(currentHint || '')}" placeholder="e.g. Vault PIN">
          </label>
          <div class="sec-sub-actions">
            <button type="button" class="btn-secondary" id="sec-sub-cancel">Cancel</button>
            <button type="button" class="btn-primary" id="sec-sub-apply">Update Protection</button>
          </div>
        `;
        subPanel.querySelectorAll('[data-sm]').forEach((b) => {
          b.addEventListener('click', () => {
            nextMode = b.dataset.sm;
            subPanel.querySelectorAll('[data-sm]').forEach((x) => x.classList.toggle('active', x.dataset.sm === nextMode));
            subPanel.querySelector('#sec-new-lbl').textContent = nextMode === 'pin' ? 'New Numeric PIN (4+ digits)' : 'New Password (4+ chars)';
            const np = subPanel.querySelector('#sec-new-pw');
            if (np) {
              np.placeholder = nextMode === 'pin' ? 'Enter 4+ digit PIN' : 'Enter new password';
              np.inputMode = nextMode === 'pin' ? 'numeric' : 'text';
            }
          });
        });
        subPanel.querySelector('#sec-sub-cancel').addEventListener('click', () => { subPanel.classList.add('hide'); showErr(''); });
        subPanel.querySelector('#sec-sub-apply').addEventListener('click', async () => {
          const curPw = subPanel.querySelector('#sec-cur-pw').value;
          const newPw = subPanel.querySelector('#sec-new-pw').value;
          const newPw2 = subPanel.querySelector('#sec-new-pw2').value;
          const newHint = subPanel.querySelector('#sec-new-hint').value.trim();
          const mins = getManagedExpiry();
          if (!curPw) return showErr('Enter your current password or PIN.');
          if (nextMode === 'pin' && !/^\d{4,20}$/.test(newPw)) return showErr('Numeric PIN must be 4 to 20 digits.');
          if (newPw.length < 4) return showErr('New password / PIN must be at least 4 characters.');
          if (newPw !== newPw2) return showErr('New values do not match.');
          const res = await onChangeSecret({ currentSecret: curPw, newSecret: newPw, mode: nextMode, hint: newHint, autoLockMinutes: mins });
          if (res && !res.ok) return showErr(res.error || 'Could not update protection.');
          close();
        });
        subPanel.querySelector('#sec-cur-pw').focus();
      });

      bd.querySelector('#sec-act-remove').addEventListener('click', () => {
        showErr('');
        subPanel.classList.remove('hide');
        subPanel.innerHTML = `
          <div class="sec-sub-title">Remove File Encryption</div>
          <p class="sec-sub-desc">Enter your current password / PIN to confirm. Linked disk files will be rewritten as normal readable text.</p>
          <label class="sec-field">
            <span>Current Password / PIN</span>
            <input type="password" id="sec-rem-pw" class="sec-input" autocomplete="off" placeholder="Enter current password or PIN">
          </label>
          <div class="sec-sub-actions">
            <button type="button" class="btn-secondary" id="sec-rem-cancel">Cancel</button>
            <button type="button" class="btn-primary danger" id="sec-rem-go">Remove Encryption</button>
          </div>
        `;
        subPanel.querySelector('#sec-rem-cancel').addEventListener('click', () => { subPanel.classList.add('hide'); showErr(''); });
        const doRemove = async () => {
          const curPw = subPanel.querySelector('#sec-rem-pw').value;
          if (!curPw) return showErr('Enter your current password or PIN.');
          const res = await onRemove({ currentSecret: curPw });
          if (res && !res.ok) return showErr(res.error || 'Incorrect password / PIN.');
          close();
        };
        subPanel.querySelector('#sec-rem-go').addEventListener('click', doRemove);
        subPanel.querySelector('#sec-rem-pw').addEventListener('keydown', (e) => { if (e.key === 'Enter') doRemove(); });
        subPanel.querySelector('#sec-rem-pw').focus();
      });
      return;
    }

    /* ---------- Single Clean Setup Modal (Password vs PIN Toggle + Auto-Lock Expiry) ---------- */
    let activeMode = 'encrypt'; // 'encrypt' (Password) | 'pin' (Numeric PIN)

    bd.innerHTML = `
      <div class="modal-card sec-modal-card" role="dialog" aria-modal="true" aria-label="Encrypt &amp; Protect File">
        <div class="modal-header">
          <div class="sec-hdr-title">
            <span class="sec-hdr-icon">${(Glyph.Icons && Glyph.Icons.shieldLock) || '🛡'}</span>
            <div>
              <h3>Encrypt &amp; Protect File</h3>
              <p class="sec-sub">${esc(tab ? tab.name : 'Document')} · AES-256-GCM encrypted on disk</p>
            </div>
          </div>
          <button type="button" class="icon-btn" id="sec-close" title="Close (Esc)">${(Glyph.Icons && Glyph.Icons.closeLg) || '✕'}</button>
        </div>

        <div class="sec-body">
          <div class="sec-mode-pills" role="tablist" aria-label="Unlock method">
            <button type="button" class="sec-mode-pill active" data-sec-mode="encrypt">Password</button>
            <button type="button" class="sec-mode-pill" data-sec-mode="pin">Numeric PIN</button>
          </div>

          <label class="sec-field">
            <span id="sec-pw-label">Password</span>
            <div class="sec-pw-wrap">
              <input type="password" id="sec-pw-1" class="sec-input" autocomplete="new-password" placeholder="Enter a strong password (4+ characters)">
              <button type="button" class="sec-eye-btn" id="sec-eye-1" title="Show / Hide">${(Glyph.Icons && Glyph.Icons.eye) || '👁'}</button>
            </div>
          </label>

          <div class="sec-strength-wrap" id="sec-strength-wrap">
            <div class="sec-strength-bar"><div class="sec-strength-fill" id="sec-strength-fill"></div></div>
            <span class="sec-strength-lbl" id="sec-strength-lbl"></span>
          </div>

          <label class="sec-field">
            <span id="sec-pw2-label">Confirm Password</span>
            <input type="password" id="sec-pw-2" class="sec-input" autocomplete="new-password" placeholder="Re-enter password">
          </label>

          ${buildExpiryControlHtml(5, 'sec-exp')}

          <label class="sec-field">
            <span>Hint (optional — visible on lock screen)</span>
            <input type="text" id="sec-hint" class="sec-input" maxlength="120" placeholder="Optional reminder (never put your actual password/PIN here)">
          </label>

          <div class="sec-info-note">
            <strong>Zero plaintext outside Glyph:</strong> Saved as AES-256-GCM + scrypt ciphertext — unreadable in other editors or terminal.
            ${isLiveSynced ? '<br><strong>Note:</strong> Live Sync stays active — only encrypted ciphertext is synced (password required on every device).' : '<br><strong>Note:</strong> Live Sync is supported — only encrypted ciphertext is uploaded; receivers need the password to unlock.'}
          </div>

          <div class="sec-err hide" id="sec-err"></div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn-secondary" id="sec-cancel">Cancel</button>
          <button type="button" class="btn-primary" id="sec-submit">Encrypt &amp; Protect</button>
        </div>
      </div>
    `;

    bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(bd);

    const pw1 = bd.querySelector('#sec-pw-1');
    const pw2 = bd.querySelector('#sec-pw-2');
    const hintInp = bd.querySelector('#sec-hint');
    const errEl = bd.querySelector('#sec-err');
    const strengthWrap = bd.querySelector('#sec-strength-wrap');
    const strengthFill = bd.querySelector('#sec-strength-fill');
    const strengthLbl = bd.querySelector('#sec-strength-lbl');
    const submitBtn = bd.querySelector('#sec-submit');
    const lbl1 = bd.querySelector('#sec-pw-label');
    const lbl2 = bd.querySelector('#sec-pw2-label');
    const getExpiryMinutes = wireExpiryControl(bd, 'sec-exp');

    const showErr = (msg) => {
      errEl.textContent = msg || '';
      errEl.classList.toggle('hide', !msg);
    };

    const syncModeUi = () => {
      bd.querySelectorAll('[data-sec-mode]').forEach((c) => c.classList.toggle('active', c.dataset.secMode === activeMode));
      const isPin = activeMode === 'pin';
      strengthWrap.classList.toggle('hide', isPin);
      if (isPin) {
        lbl1.textContent = 'Numeric PIN (4+ digits)';
        lbl2.textContent = 'Confirm PIN';
        pw1.placeholder = 'Enter 4+ digit PIN';
        pw2.placeholder = 'Re-enter PIN';
        pw1.inputMode = 'numeric';
        pw2.inputMode = 'numeric';
      } else {
        lbl1.textContent = 'Password';
        lbl2.textContent = 'Confirm Password';
        pw1.placeholder = 'Enter a strong password (4+ characters)';
        pw2.placeholder = 'Re-enter password';
        pw1.inputMode = 'text';
        pw2.inputMode = 'text';
      }
      showErr('');
    };

    bd.querySelectorAll('[data-sec-mode]').forEach((c) => {
      c.addEventListener('click', () => {
        activeMode = c.dataset.secMode;
        syncModeUi();
        pw1.focus();
      });
    });

    bd.querySelector('#sec-eye-1').addEventListener('click', () => {
      const show = pw1.type === 'password';
      pw1.type = show ? 'text' : 'password';
      pw2.type = show ? 'text' : 'password';
    });

    pw1.addEventListener('input', () => {
      const sc = scorePassphrase(pw1.value);
      strengthFill.style.width = `${sc.pct}%`;
      strengthFill.className = `sec-strength-fill ${sc.cls}`;
      strengthLbl.textContent = sc.label;
      showErr('');
    });

    const submit = async () => {
      const v1 = pw1.value;
      const v2 = pw2.value;
      const hint = hintInp.value.trim();
      const autoLockMinutes = getExpiryMinutes();
      if (activeMode === 'pin' && !/^\d{4,20}$/.test(v1)) {
        return showErr('PIN must be 4 to 20 digits (or switch to Password above).');
      }
      if (v1.length < 4) {
        return showErr(activeMode === 'pin' ? 'PIN must be at least 4 digits.' : 'Password must be at least 4 characters.');
      }
      if (v1 !== v2) {
        return showErr('Values do not match. Please re-enter.');
      }
      submitBtn.disabled = true;
      submitBtn.textContent = 'Encrypting…';
      try {
        const res = await onEnable({ mode: activeMode, secret: v1, hint, autoLockMinutes });
        if (res && !res.ok) {
          showErr(res.error || 'Encryption failed.');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Encrypt & Protect';
          return;
        }
        close();
      } catch (err) {
        showErr((err && err.message) || 'Encryption failed.');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Encrypt & Protect';
      }
    };

    bd.querySelector('#sec-close').addEventListener('click', close);
    bd.querySelector('#sec-cancel').addEventListener('click', close);
    submitBtn.addEventListener('click', submit);
    [pw1, pw2, hintInp].forEach((inp) => {
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
      });
    });

    syncModeUi();
    requestAnimationFrame(() => pw1.focus());
  }

  /**
   * Render / hide the inline Lock Screen Overlay inside #workspace for locked tabs.
   */
  function renderLockOverlay(overlayEl, tab, onUnlock) {
    if (!overlayEl) return;
    if (!tab || !tab.isLocked) {
      overlayEl.classList.add('hide');
      overlayEl.innerHTML = '';
      return;
    }

    const mode = (tab.encMeta && tab.encMeta.mode) || (tab.security && tab.security.mode) || 'encrypt';
    const hint = (tab.encMeta && tab.encMeta.hint) || (tab.security && tab.security.hint) || '';
    const autoLockMinutes =
      tab.security && tab.security.autoLockMinutes !== undefined
        ? tab.security.autoLockMinutes
        : tab.encMeta && tab.encMeta.autoLockMinutes !== undefined
          ? tab.encMeta.autoLockMinutes
          : 5;
    const isPin = mode === 'pin';

    overlayEl.classList.remove('hide');
    overlayEl.innerHTML = `
      <div class="lock-card" data-lock-tab="${esc(tab.id)}">
        <div class="lock-shield">${(Glyph.Icons && Glyph.Icons.shieldLock) || '🔒'}</div>
        <div class="lock-mode-pill">${isPin ? 'PIN Protected · AES-256-GCM' : 'Encrypted File · AES-256-GCM'}</div>
        <h3 class="lock-title">${esc(tab.name)}</h3>
        <p class="lock-desc">This file is encrypted on disk. Enter your ${isPin ? 'PIN' : 'password'} to decrypt and open it.${tab.autoLockedReason ? `<br><strong>${esc(tab.autoLockedReason)}</strong>` : ''}</p>
        <div class="lock-exp-badge">Auto-lock: ${esc(formatExpiryLabel(autoLockMinutes))}</div>
        ${hint ? `<div class="lock-hint">Hint: ${esc(hint)}</div>` : ''}
        <div class="lock-form">
          <div class="sec-pw-wrap">
            <input type="password" id="lock-secret-input" class="sec-input lock-input" inputmode="${isPin ? 'numeric' : 'text'}" autocomplete="off" placeholder="${isPin ? 'Enter PIN…' : 'Enter password…'}">
            <button type="button" class="sec-eye-btn" id="lock-eye-btn" title="Show / Hide">${(Glyph.Icons && Glyph.Icons.eye) || '👁'}</button>
          </div>
          <button type="button" class="btn-primary lock-unlock-btn" id="lock-unlock-btn">Unlock File</button>
        </div>
        <div class="sec-err hide" id="lock-err"></div>
      </div>
    `;

    const inp = overlayEl.querySelector('#lock-secret-input');
    const btn = overlayEl.querySelector('#lock-unlock-btn');
    const errEl = overlayEl.querySelector('#lock-err');
    const eye = overlayEl.querySelector('#lock-eye-btn');

    eye.addEventListener('click', () => {
      inp.type = inp.type === 'password' ? 'text' : 'password';
      inp.focus();
    });

    const attempt = async () => {
      const secret = inp.value;
      if (!secret) {
        errEl.textContent = isPin ? 'Enter your PIN.' : 'Enter your password.';
        errEl.classList.remove('hide');
        inp.focus();
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Unlocking…';
      errEl.classList.add('hide');
      try {
        const res = await onUnlock(tab, secret);
        if (!res || !res.ok) {
          errEl.textContent = (res && res.error) || 'Incorrect password or PIN.';
          errEl.classList.remove('hide');
          btn.disabled = false;
          btn.textContent = 'Unlock File';
          inp.select();
          inp.focus();
          const card = overlayEl.querySelector('.lock-card');
          if (card) {
            card.classList.remove('shake');
            void card.offsetWidth;
            card.classList.add('shake');
          }
        }
      } catch (err) {
        errEl.textContent = (err && err.message) || 'Could not unlock file.';
        errEl.classList.remove('hide');
        btn.disabled = false;
        btn.textContent = 'Unlock File';
      }
    };

    btn.addEventListener('click', attempt);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        attempt();
      }
    });
    requestAnimationFrame(() => inp.focus());
  }

  Glyph.Security = {
    openSecurityModal,
    renderLockOverlay,
    formatExpiryLabel
  };
})(window);
