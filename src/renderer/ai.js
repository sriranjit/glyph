'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});
  const esc = (s) => Glyph.Syntax.escHtml(s);

  const AUTO_MODEL_LABEL = 'Auto · Free Tier';

  const REFINE_PRESETS = [
    { id: 'polish', icon: '✨', label: 'Polish & Grammar', prompt: 'Fix grammar, spelling, punctuation, and awkward phrasing while preserving the exact meaning and voice.' },
    { id: 'concise', icon: '🎯', label: 'Make Concise', prompt: 'Tighten and shorten this text to be crisp, direct, and punchy without losing any key information.' },
    { id: 'professional', icon: '💼', label: 'Professional', prompt: 'Rewrite in a clear, polished, professional business tone suitable for stakeholders or documentation.' },
    { id: 'friendly', icon: '💬', label: 'Friendly', prompt: 'Rewrite in a warm, natural, approachable conversational tone while keeping it clear.' },
    { id: 'expand', icon: '📝', label: 'Expand & Clarify', prompt: 'Clarify and gently expand this text with better structure and smoother transitions while staying faithful to the original ideas.' },
    { id: 'bullets', icon: '📋', label: 'Bullet Points', prompt: 'Restructure this text into clean, scannable bullet points with bold lead-ins where helpful.' },
    { id: 'email', icon: '📧', label: 'Email / Message', prompt: 'Polish this into a clear, polite, well-structured message or email ready to send.' }
  ];

  const SUMMARY_STYLES = [
    { id: 'bullets', icon: '📌', label: 'Key Bullets' },
    { id: 'brief', icon: '⚡', label: 'Brief (TL;DR)' },
    { id: 'detailed', icon: '📖', label: 'Detailed' },
    { id: 'actions', icon: '✅', label: 'Action Items' }
  ];

  function countWords(text) {
    const s = String(text || '').trim();
    return s ? s.split(/\s+/).length : 0;
  }

  /* ---------- Fast Word-Level LCS Diff Renderer (for Brilliant Visual Comparison!) ---------- */
  function computeWordDiffHtml(origText, nextText) {
    const tokA = String(origText || '').split(/(\s+)/);
    const tokB = String(nextText || '').split(/(\s+)/);

    // Fallback to paragraph/line diff if extremely long (>1200 tokens) to stay instant
    if (tokA.length * tokB.length > 600000) {
      const linesA = String(origText || '').split('\n');
      const linesB = String(nextText || '').split('\n');
      const setA = new Set(linesA);
      const setB = new Set(linesB);
      let out = '';
      for (const l of linesA) {
        if (!setB.has(l) && l.trim()) out += `<del class="ai-diff-del">${esc(l)}</del>\n`;
      }
      for (const l of linesB) {
        out += setA.has(l) ? esc(l) + '\n' : `<ins class="ai-diff-ins">${esc(l)}</ins>\n`;
      }
      return out.trimEnd();
    }

    const n = tokA.length;
    const m = tokB.length;
    const dp = new Uint16Array((n + 1) * (m + 1));
    const stride = m + 1;
    for (let i = n - 1; i >= 0; i--) {
      const row = i * stride;
      const nextRow = (i + 1) * stride;
      for (let j = m - 1; j >= 0; j--) {
        if (tokA[i] === tokB[j]) dp[row + j] = dp[nextRow + j + 1] + 1;
        else dp[row + j] = dp[nextRow + j] >= dp[row + j + 1] ? dp[nextRow + j] : dp[row + j + 1];
      }
    }

    const chunks = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (tokA[i] === tokB[j]) {
        chunks.push({ type: 'eq', text: tokA[i] });
        i++;
        j++;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
        chunks.push({ type: 'del', text: tokA[i++] });
      } else {
        chunks.push({ type: 'ins', text: tokB[j++] });
      }
    }
    while (i < n) chunks.push({ type: 'del', text: tokA[i++] });
    while (j < m) chunks.push({ type: 'ins', text: tokB[j++] });

    // Coalesce adjacent same-type chunks for ultra-clean highlights
    const merged = [];
    for (const c of chunks) {
      const last = merged[merged.length - 1];
      if (last && last.type === c.type) last.text += c.text;
      else merged.push({ ...c });
    }

    return merged
      .map((c) => {
        if (c.type === 'ins') return `<ins class="ai-diff-ins">${esc(c.text)}</ins>`;
        if (c.type === 'del') return `<del class="ai-diff-del">${esc(c.text)}</del>`;
        return esc(c.text);
      })
      .join('');
  }

  /* ---------- IPC Helpers (with graceful fallback in non-Electron tests) ---------- */
  async function getConfig() {
    if (global.api && global.api.ai && global.api.ai.getConfig) {
      return await global.api.ai.getConfig();
    }
    return {
      hasKey: Boolean(localStorage.getItem('glyph_gemini_key_fallback')),
      maskedKey: localStorage.getItem('glyph_gemini_key_fallback') ? 'AIza••••••••demo' : '',
      autoModel: true,
      model: AUTO_MODEL_LABEL
    };
  }

  async function saveConfig(opts) {
    if (global.api && global.api.ai && global.api.ai.saveConfig) {
      return await global.api.ai.saveConfig(opts);
    }
    if (opts && typeof opts.apiKey === 'string') {
      localStorage.setItem('glyph_gemini_key_fallback', opts.apiKey.trim());
    }
    return getConfig();
  }

  async function clearKey() {
    if (global.api && global.api.ai && global.api.ai.clearKey) {
      return await global.api.ai.clearKey();
    }
    localStorage.removeItem('glyph_gemini_key_fallback');
    return getConfig();
  }

  async function testKey(opts) {
    if (global.api && global.api.ai && global.api.ai.testKey) {
      return await global.api.ai.testKey(opts);
    }
    return { ok: false, error: 'Gemini API calls require the Glyph desktop app.' };
  }

  async function generate(req) {
    if (global.api && global.api.ai && global.api.ai.generate) {
      return await global.api.ai.generate(req);
    }
    return { ok: false, needsKey: true, error: 'Connect your free Google Gemini API key in the Glyph desktop app.' };
  }

  function subscribeChunks(cb) {
    if (global.api && global.api.ai && global.api.ai.onChunk) {
      return global.api.ai.onChunk(cb);
    }
    return () => {};
  }

  function cancelRequest() {
    if (global.api && global.api.ai && global.api.ai.cancel) {
      global.api.ai.cancel().catch(() => {});
    }
  }

  function openUrl(url) {
    if (global.api && global.api.openExternal) global.api.openExternal(url);
    else global.open(url, '_blank', 'noopener');
  }

  /* ---------- Embedded Free Gemini API Key Setup Panel Builder ---------- */
  function buildSetupHtml(cfg) {
    const activeLabel = cfg.model && cfg.model !== AUTO_MODEL_LABEL ? `Auto (${cfg.model})` : 'Auto · Free Tier';
    return `
      <div class="ai-setup-card" id="ai-setup-card">
        <div class="ai-setup-head">
          <div class="ai-setup-badge">${Glyph.Icons.sparkle}<span>Google Gemini · ${esc(activeLabel)}</span></div>
          <button type="button" class="ai-link-btn" id="ai-get-key-btn">Get Free API Key ↗</button>
        </div>
        <p class="ai-setup-desc">
          Connect your personal free Google AI Studio key (no credit card required). Glyph automatically selects and stays updated on the latest available Gemini Free Tier model.
        </p>
        <div class="ai-setup-grid">
          <div class="ai-key-input-wrap">
            <input type="password" id="ai-key-input" class="find-input" style="height:34px;padding-right:58px" placeholder="${cfg.hasKey ? 'Saved: ' + esc(cfg.maskedKey) + ' (enter new key to replace)' : 'Paste your Gemini API key (AIza…)'}" autocomplete="off">
            <button type="button" class="ai-eye-btn" id="ai-key-eye" title="Show / Hide key">Show</button>
          </div>
        </div>
        <div class="ai-setup-actions">
          <button type="button" class="btn-primary ai-grad-btn" id="ai-save-key-btn" style="height:30px">Save & Connect</button>
          <button type="button" class="btn-secondary" id="ai-test-key-btn" style="height:30px">Test Connection</button>
          ${cfg.hasKey ? '<button type="button" class="btn-secondary" id="ai-clear-key-btn" style="height:30px;color:var(--danger)">Remove Key</button>' : ''}
          <span class="ai-setup-status" id="ai-setup-status"></span>
        </div>
      </div>
    `;
  }

  function bindSetupPanel(container, cfg, onConfigUpdated) {
    const getKeyBtn = container.querySelector('#ai-get-key-btn');
    const keyInp = container.querySelector('#ai-key-input');
    const eyeBtn = container.querySelector('#ai-key-eye');
    const saveBtn = container.querySelector('#ai-save-key-btn');
    const testBtn = container.querySelector('#ai-test-key-btn');
    const clearBtn = container.querySelector('#ai-clear-key-btn');
    const statusEl = container.querySelector('#ai-setup-status');

    getKeyBtn?.addEventListener('click', () => openUrl('https://aistudio.google.com/apikey'));
    eyeBtn?.addEventListener('click', () => {
      const isPwd = keyInp.type === 'password';
      keyInp.type = isPwd ? 'text' : 'password';
      eyeBtn.textContent = isPwd ? 'Hide' : 'Show';
    });

    const setStatus = (msg, kind = '') => {
      if (!statusEl) return;
      statusEl.textContent = msg;
      statusEl.className = 'ai-setup-status' + (kind ? ' ' + kind : '');
    };

    keyInp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveBtn?.click();
      }
    });

    saveBtn?.addEventListener('click', async () => {
      const val = (keyInp.value || '').trim();
      if (!val && !cfg.hasKey) {
        setStatus('Please paste your Gemini API key first.', 'err');
        keyInp.focus();
        return;
      }
      saveBtn.disabled = true;
      setStatus('Finding best Free Tier model & connecting…');
      const testRes = await testKey({ apiKey: val || undefined });
      if (!testRes.ok) {
        saveBtn.disabled = false;
        setStatus(testRes.error || 'Key verification failed', 'err');
        return;
      }
      const saved = await saveConfig({ apiKey: val || undefined, activeModel: testRes.model });
      saveBtn.disabled = false;
      keyInp.value = '';
      setStatus(`Connected · ${testRes.model} (${testRes.latencyMs}ms) ✓`, 'ok');
      Glyph.UI.toast(`Google Gemini connected (${testRes.model})!`, 'success');
      if (onConfigUpdated) onConfigUpdated(saved);
    });

    testBtn?.addEventListener('click', async () => {
      const val = (keyInp.value || '').trim();
      testBtn.disabled = true;
      setStatus('Checking live Free Tier models…');
      const res = await testKey({ apiKey: val || undefined });
      testBtn.disabled = false;
      if (res.ok) setStatus(`Connected · ${res.model} (${res.latencyMs}ms) ✓`, 'ok');
      else setStatus(res.error || 'Connection failed', 'err');
    });

    clearBtn?.addEventListener('click', async () => {
      const next = await clearKey();
      setStatus('Key removed', '');
      Glyph.UI.toast('Gemini API key removed', 'info');
      if (onConfigUpdated) onConfigUpdated(next);
    });
  }

  /* ---------- 1. Brilliant AI Refine Studio Modal ---------- */
  async function openRefineModal({ text, isSelection, docType, onReplace, onInsertBelow }) {
    const sourceText = String(text || '');
    if (!sourceText.trim()) {
      Glyph.UI.toast('Type or select some text to refine with Gemini AI', 'info');
      return;
    }

    let cfg = await getConfig();
    let activePresetId = 'polish';
    let refinedText = '';
    let activeView = 'diff'; // diff | split | clean
    let isLoading = false;
    let lastMeta = '';

    const origWords = countWords(sourceText);
    const scopeLabel = isSelection
      ? `Selected text · ${origWords} word${origWords === 1 ? '' : 's'}`
      : `Full document · ${origWords} word${origWords === 1 ? '' : 's'}`;

    const presetsHtml = REFINE_PRESETS.map(
      (p) => `
      <button type="button" class="ai-preset-chip${p.id === activePresetId ? ' active' : ''}" data-preset="${p.id}">
        <span>${p.icon}</span>
        <span>${esc(p.label)}</span>
      </button>`
    ).join('');

    const modal = Glyph.UI.openModal({
      title: '',
      cardClass: 'ai-studio-card',
      bodyHtml: `
        <div class="ai-studio-header">
          <div class="ai-studio-brand">
            <span class="ai-spark-orb">${Glyph.Icons.sparkle}</span>
            <div>
              <div class="ai-studio-title">AI Refine Studio</div>
              <div class="ai-studio-sub">${esc(scopeLabel)} · <span id="ai-model-pill">${esc(cfg.model)}</span></div>
            </div>
          </div>
          <div class="ai-studio-header-right">
            <button type="button" class="icon-btn" id="ai-toggle-setup" title="Gemini API Key Settings">${Glyph.Icons.settings}</button>
            <button type="button" class="icon-btn" data-modal-close title="Close (Esc)">${Glyph.Icons.closeLg}</button>
          </div>
        </div>

        <div id="ai-setup-slot" class="${cfg.hasKey ? 'hide' : ''}">${buildSetupHtml(cfg)}</div>

        <div class="ai-presets-bar" id="ai-presets-bar">${presetsHtml}</div>

        <div class="ai-prompt-row">
          <input type="text" id="ai-custom-prompt" class="ai-prompt-input" placeholder="Or type a custom refinement instruction (e.g. 'Rewrite clearly as a status update')…" autocomplete="off">
          <button type="button" class="btn-primary ai-grad-btn" id="ai-run-btn">${Glyph.Icons.sparkle}<span>Refine</span></button>
        </div>

        <div class="ai-stage-toolbar">
          <div class="segmented" id="ai-view-seg">
            <button type="button" data-aiv="diff" class="active">Highlights Diff</button>
            <button type="button" data-aiv="split">Side by Side</button>
            <button type="button" data-aiv="clean">Refined Only</button>
          </div>
          <span class="ai-meta-pill" id="ai-meta-pill">Pick a preset or click Refine</span>
        </div>

        <div class="ai-stage" id="ai-stage">
          <div class="ai-empty-preview">
            <div class="ai-orig-preview-label">Original Text</div>
            <div class="ai-text-box">${esc(sourceText.slice(0, 4000))}${sourceText.length > 4000 ? '\n…' : ''}</div>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" id="ai-act-regen" disabled>Regenerate</button>
        <button type="button" class="btn-secondary" id="ai-act-copy" disabled>Copy</button>
        <button type="button" class="btn-secondary" id="ai-act-insert" disabled>Insert Below</button>
        <button type="button" class="btn-primary ai-grad-btn" id="ai-act-apply" disabled>Replace Original</button>
      `,
      onBind(el, close) {
        const setupSlot = el.querySelector('#ai-setup-slot');
        const toggleSetupBtn = el.querySelector('#ai-toggle-setup');
        const modelPill = el.querySelector('#ai-model-pill');
        const customInput = el.querySelector('#ai-custom-prompt');
        const runBtn = el.querySelector('#ai-run-btn');
        const stage = el.querySelector('#ai-stage');
        const metaPill = el.querySelector('#ai-meta-pill');
        const btnRegen = el.querySelector('#ai-act-regen');
        const btnCopy = el.querySelector('#ai-act-copy');
        const btnInsert = el.querySelector('#ai-act-insert');
        const btnApply = el.querySelector('#ai-act-apply');

        const setActionsEnabled = (on) => {
          btnRegen.disabled = !on || isLoading;
          btnCopy.disabled = !on || isLoading;
          btnInsert.disabled = !on || isLoading;
          btnApply.disabled = !on || isLoading;
        };

        const wireSetup = () => {
          bindSetupPanel(setupSlot, cfg, (nextCfg) => {
            cfg = nextCfg;
            if (modelPill) modelPill.textContent = cfg.model;
            if (cfg.hasKey) {
              setupSlot.classList.add('hide');
              if (!refinedText && !isLoading) runRefine();
            }
          });
        };
        wireSetup();

        toggleSetupBtn.addEventListener('click', () => {
          setupSlot.innerHTML = buildSetupHtml(cfg);
          wireSetup();
          setupSlot.classList.toggle('hide');
        });

        function renderResult() {
          if (!refinedText) return;
          const nextWords = countWords(refinedText);
          const pct = origWords > 0 ? Math.round(((nextWords - origWords) / origWords) * 100) : 0;
          const deltaStr = pct === 0 ? 'same length' : `${pct > 0 ? '+' : ''}${pct}%`;
          metaPill.textContent = `${origWords} → ${nextWords} words (${deltaStr})${lastMeta ? ' · ' + lastMeta : ''}`;

          if (activeView === 'diff') {
            stage.innerHTML = `
              <div class="ai-diff-legend">
                <span class="ai-legend-del">Removed</span>
                <span class="ai-legend-ins">Added / Refined</span>
              </div>
              <div class="ai-text-box ai-diff-box">${computeWordDiffHtml(sourceText, refinedText)}</div>
            `;
          } else if (activeView === 'split') {
            stage.innerHTML = `
              <div class="ai-split-grid">
                <div class="ai-split-col">
                  <div class="ai-orig-preview-label">Original</div>
                  <div class="ai-text-box muted">${esc(sourceText)}</div>
                </div>
                <div class="ai-split-col">
                  <div class="ai-orig-preview-label accent">Refined by Gemini</div>
                  <div class="ai-text-box">${esc(refinedText)}</div>
                </div>
              </div>
            `;
          } else {
            stage.innerHTML = `<div class="ai-text-box">${esc(refinedText)}</div>`;
          }
          setActionsEnabled(true);
        }

        async function runRefine() {
          if (!cfg.hasKey) {
            setupSlot.classList.remove('hide');
            Glyph.UI.toast('Connect your free Google Gemini API key first', 'info');
            setupSlot.querySelector('#ai-key-input')?.focus();
            return;
          }
          const preset = REFINE_PRESETS.find((p) => p.id === activePresetId) || REFINE_PRESETS[0];
          const custom = customInput.value.trim();
          const instruction = custom || preset.prompt;

          const reqId = 'ref_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
          isLoading = true;
          runBtn.disabled = true;
          setActionsEnabled(false);
          metaPill.textContent = 'Refining with Gemini Free Tier…';
          stage.innerHTML = `
            <div class="ai-loading-box" id="ai-stream-box">
              <div class="ai-loading-top">
                <span class="ai-pulse-dot"></span>
                <span id="ai-stream-status">Gemini is refining your text…</span>
                <button type="button" class="btn-secondary" id="ai-cancel-req" style="height:24px;padding:0 9px;font-size:11px;margin-left:auto">Cancel</button>
              </div>
              <div id="ai-stream-body">
                <div class="ai-shimmer-line w92"></div>
                <div class="ai-shimmer-line w80"></div>
                <div class="ai-shimmer-line w96"></div>
                <div class="ai-shimmer-line w64"></div>
              </div>
            </div>
          `;
          stage.querySelector('#ai-cancel-req')?.addEventListener('click', cancelRequest);

          let streamPre = null;
          const unsubChunk = subscribeChunks((chunk) => {
            if (!chunk || chunk.reqId !== reqId || !isLoading) return;
            if (chunk.model && modelPill) modelPill.textContent = chunk.model;
            const statusLbl = stage.querySelector('#ai-stream-status');
            if (statusLbl) statusLbl.textContent = `Streaming from ${chunk.model || 'Gemini'}…`;
            metaPill.textContent = `${countWords(chunk.text)} words · ${(chunk.elapsedMs / 1000).toFixed(1)}s`;
            if (!streamPre) {
              const bodyEl = stage.querySelector('#ai-stream-body');
              if (bodyEl) {
                bodyEl.innerHTML = '<div class="ai-text-box ai-streaming-text"></div>';
                streamPre = bodyEl.firstElementChild;
              }
            }
            if (streamPre) {
              streamPre.textContent = chunk.text;
              streamPre.scrollTop = streamPre.scrollHeight;
            }
          });

          const res = await generate({
            reqId,
            mode: 'refine',
            text: sourceText,
            instruction,
            docType
          });
          unsubChunk();

          isLoading = false;
          runBtn.disabled = false;

          if (!res || !res.ok) {
            if (res && res.needsKey) setupSlot.classList.remove('hide');
            metaPill.textContent = res && res.aborted ? 'Canceled' : 'Error';
            stage.innerHTML = `<div class="ai-error-box">${esc((res && res.error) || 'Could not refine text.')}</div>`;
            setActionsEnabled(Boolean(refinedText));
            return;
          }

          refinedText = res.text;
          if (res.model) {
            cfg.model = res.model;
            if (modelPill) modelPill.textContent = res.model;
          }
          lastMeta = `${res.model} · ${(res.latencyMs / 1000).toFixed(1)}s`;
          renderResult();
        }

        el.querySelectorAll('#ai-presets-bar .ai-preset-chip').forEach((btn) => {
          btn.addEventListener('click', () => {
            activePresetId = btn.dataset.preset;
            el.querySelectorAll('#ai-presets-bar .ai-preset-chip').forEach((b) => b.classList.toggle('active', b === btn));
            customInput.value = '';
            runRefine();
          });
        });

        el.querySelectorAll('#ai-view-seg button').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeView = btn.dataset.aiv;
            el.querySelectorAll('#ai-view-seg button').forEach((b) => b.classList.toggle('active', b === btn));
            renderResult();
          });
        });

        runBtn.addEventListener('click', runRefine);
        customInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            runRefine();
          }
        });

        btnRegen.addEventListener('click', runRefine);
        btnCopy.addEventListener('click', async () => {
          if (!refinedText) return;
          if (global.api && global.api.clipboardWrite) await global.api.clipboardWrite(refinedText);
          else await navigator.clipboard?.writeText(refinedText).catch(() => {});
          Glyph.UI.toast('Refined text copied', 'success');
        });
        btnInsert.addEventListener('click', () => {
          if (!refinedText) return;
          close();
          if (typeof onInsertBelow === 'function') onInsertBelow(refinedText);
        });
        btnApply.addEventListener('click', () => {
          if (!refinedText) return;
          close();
          if (typeof onReplace === 'function') onReplace(refinedText);
        });

        // Cancel in-flight request if modal closed
        const origRemove = el.remove.bind(el);
        el.remove = () => {
          if (isLoading) cancelRequest();
          origRemove();
        };

        // Auto-run Polish if key is already configured so the studio feels magical on open!
        if (cfg.hasKey) {
          runRefine();
        } else {
          setupSlot.querySelector('#ai-key-input')?.focus();
        }
      }
    });
    return modal;
  }

  /* ---------- 2. Brilliant AI Document Summary Modal ---------- */
  async function openSummaryModal({ title, text, docType, onInsertTop, onOpenNewTab }) {
    const sourceText = String(text || '');
    if (!sourceText.trim()) {
      Glyph.UI.toast('Document is empty — add some content to summarize', 'info');
      return;
    }

    let cfg = await getConfig();
    let activeStyle = 'bullets';
    let summaryMd = '';
    let isLoading = false;
    const origWords = countWords(sourceText);

    const stylesHtml = SUMMARY_STYLES.map(
      (s) => `
      <button type="button" class="ai-preset-chip${s.id === activeStyle ? ' active' : ''}" data-sum-style="${s.id}">
        <span>${s.icon}</span>
        <span>${esc(s.label)}</span>
      </button>`
    ).join('');

    const modal = Glyph.UI.openModal({
      title: '',
      cardClass: 'ai-studio-card',
      bodyHtml: `
        <div class="ai-studio-header">
          <div class="ai-studio-brand">
            <span class="ai-spark-orb">${Glyph.Icons.sparkle}</span>
            <div>
              <div class="ai-studio-title">AI Document Summary</div>
              <div class="ai-studio-sub">${esc(title || 'Document')} · ${origWords.toLocaleString()} words · <span id="ai-sum-model-pill">${esc(cfg.model)}</span></div>
            </div>
          </div>
          <div class="ai-studio-header-right">
            <button type="button" class="icon-btn" id="ai-sum-toggle-setup" title="Gemini API Key Settings">${Glyph.Icons.settings}</button>
            <button type="button" class="icon-btn" data-modal-close title="Close (Esc)">${Glyph.Icons.closeLg}</button>
          </div>
        </div>

        <div id="ai-sum-setup-slot" class="${cfg.hasKey ? 'hide' : ''}">${buildSetupHtml(cfg)}</div>

        <div class="ai-stage-toolbar">
          <div class="ai-presets-bar" id="ai-sum-styles" style="margin:0">${stylesHtml}</div>
          <span class="ai-meta-pill" id="ai-sum-meta">Ready</span>
        </div>

        <div class="ai-stage ai-summary-stage" id="ai-sum-stage">
          <div class="sb-empty">Connect your free Google Gemini API key above to generate an instant summary.</div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn-secondary" id="ai-sum-regen" disabled>Regenerate</button>
        <button type="button" class="btn-secondary" id="ai-sum-copy" disabled>Copy</button>
        <button type="button" class="btn-secondary" id="ai-sum-insert" disabled>Insert at Top</button>
        <button type="button" class="btn-primary ai-grad-btn" id="ai-sum-newtab" disabled>Open in New Tab</button>
      `,
      onBind(el, close) {
        const setupSlot = el.querySelector('#ai-sum-setup-slot');
        const toggleSetupBtn = el.querySelector('#ai-sum-toggle-setup');
        const modelPill = el.querySelector('#ai-sum-model-pill');
        const stage = el.querySelector('#ai-sum-stage');
        const metaPill = el.querySelector('#ai-sum-meta');
        const btnRegen = el.querySelector('#ai-sum-regen');
        const btnCopy = el.querySelector('#ai-sum-copy');
        const btnInsert = el.querySelector('#ai-sum-insert');
        const btnNewTab = el.querySelector('#ai-sum-newtab');

        const setActionsEnabled = (on) => {
          btnRegen.disabled = !on || isLoading;
          btnCopy.disabled = !on || isLoading;
          btnInsert.disabled = !on || isLoading;
          btnNewTab.disabled = !on || isLoading;
        };

        const wireSetup = () => {
          bindSetupPanel(setupSlot, cfg, (nextCfg) => {
            cfg = nextCfg;
            if (modelPill) modelPill.textContent = cfg.model;
            if (cfg.hasKey) {
              setupSlot.classList.add('hide');
              if (!summaryMd) runSummarize();
            }
          });
        };
        wireSetup();

        toggleSetupBtn.addEventListener('click', () => {
          setupSlot.innerHTML = buildSetupHtml(cfg);
          wireSetup();
          setupSlot.classList.toggle('hide');
        });

        async function runSummarize() {
          if (!cfg.hasKey) {
            setupSlot.classList.remove('hide');
            Glyph.UI.toast('Connect your free Google Gemini API key first', 'info');
            return;
          }
          const reqId = 'sum_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
          isLoading = true;
          setActionsEnabled(false);
          metaPill.textContent = 'Summarizing with Gemini Free Tier…';
          stage.innerHTML = `
            <div class="ai-loading-box">
              <div class="ai-loading-top">
                <span class="ai-pulse-dot"></span>
                <span id="ai-sum-stream-status">Gemini is reading and summarizing your document…</span>
                <button type="button" class="btn-secondary" id="ai-sum-cancel" style="height:24px;padding:0 9px;font-size:11px;margin-left:auto">Cancel</button>
              </div>
              <div id="ai-sum-stream-body">
                <div class="ai-shimmer-line w80"></div>
                <div class="ai-shimmer-line w96"></div>
                <div class="ai-shimmer-line w88"></div>
                <div class="ai-shimmer-line w64"></div>
              </div>
            </div>
          `;
          stage.querySelector('#ai-sum-cancel')?.addEventListener('click', cancelRequest);

          let sumStreamEl = null;
          const unsubChunk = subscribeChunks((chunk) => {
            if (!chunk || chunk.reqId !== reqId || !isLoading) return;
            if (chunk.model && modelPill) modelPill.textContent = chunk.model;
            const statusLbl = stage.querySelector('#ai-sum-stream-status');
            if (statusLbl) statusLbl.textContent = `Streaming from ${chunk.model || 'Gemini'}…`;
            metaPill.textContent = `${countWords(chunk.text)} words · ${(chunk.elapsedMs / 1000).toFixed(1)}s`;
            if (!sumStreamEl) {
              const bodyEl = stage.querySelector('#ai-sum-stream-body');
              if (bodyEl) {
                bodyEl.innerHTML = '<div class="ai-text-box ai-streaming-text"></div>';
                sumStreamEl = bodyEl.firstElementChild;
              }
            }
            if (sumStreamEl) {
              sumStreamEl.textContent = chunk.text;
              sumStreamEl.scrollTop = sumStreamEl.scrollHeight;
            }
          });

          const res = await generate({
            reqId,
            mode: 'summarize',
            text: sourceText,
            style: activeStyle,
            docType
          });
          unsubChunk();

          isLoading = false;
          if (!res || !res.ok) {
            if (res && res.needsKey) setupSlot.classList.remove('hide');
            metaPill.textContent = res && res.aborted ? 'Canceled' : 'Error';
            stage.innerHTML = `<div class="ai-error-box">${esc((res && res.error) || 'Could not summarize document.')}</div>`;
            setActionsEnabled(Boolean(summaryMd));
            return;
          }

          summaryMd = res.text;
          if (res.model) {
            cfg.model = res.model;
            if (modelPill) modelPill.textContent = res.model;
          }
          const sumWords = countWords(summaryMd);
          const reduction = origWords > 0 ? Math.max(0, Math.round((1 - sumWords / origWords) * 100)) : 0;
          metaPill.textContent = `${sumWords} words (${reduction}% shorter) · ${res.model} · ${(res.latencyMs / 1000).toFixed(1)}s`;

          const renderWrap = document.createElement('div');
          renderWrap.className = 'ai-summary-rendered';
          Glyph.Markdown.renderToElement(summaryMd, renderWrap);
          stage.innerHTML = '';
          stage.appendChild(renderWrap);
          setActionsEnabled(true);
        }

        el.querySelectorAll('#ai-sum-styles .ai-preset-chip').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeStyle = btn.dataset.sumStyle;
            el.querySelectorAll('#ai-sum-styles .ai-preset-chip').forEach((b) => b.classList.toggle('active', b === btn));
            runSummarize();
          });
        });

        btnRegen.addEventListener('click', runSummarize);
        btnCopy.addEventListener('click', async () => {
          if (!summaryMd) return;
          if (global.api && global.api.clipboardWrite) await global.api.clipboardWrite(summaryMd);
          else await navigator.clipboard?.writeText(summaryMd).catch(() => {});
          Glyph.UI.toast('Summary copied to clipboard', 'success');
        });
        btnInsert.addEventListener('click', () => {
          if (!summaryMd) return;
          close();
          if (typeof onInsertTop === 'function') onInsertTop(summaryMd);
        });
        btnNewTab.addEventListener('click', () => {
          if (!summaryMd) return;
          close();
          if (typeof onOpenNewTab === 'function') onOpenNewTab(summaryMd);
        });

        const origRemove = el.remove.bind(el);
        el.remove = () => {
          if (isLoading) cancelRequest();
          origRemove();
        };

        if (cfg.hasKey) {
          runSummarize();
        } else {
          setupSlot.querySelector('#ai-key-input')?.focus();
        }
      }
    });
    return modal;
  }

  /* ---------- Standalone Gemini API Settings Modal ---------- */
  async function openAiSettingsModal() {
    const cfg = await getConfig();
    Glyph.UI.openModal({
      title: 'Google Gemini AI Settings (Free API)',
      bodyHtml: buildSetupHtml(cfg),
      footerHtml: `<button type="button" class="btn-primary" data-modal-done>Done</button>`,
      onBind(el, close) {
        el.querySelector('[data-modal-done]').addEventListener('click', close);
        bindSetupPanel(el, cfg);
      }
    });
  }

  Glyph.AI = {
    AUTO_MODEL_LABEL,
    REFINE_PRESETS,
    SUMMARY_STYLES,
    computeWordDiffHtml,
    getConfig,
    saveConfig,
    clearKey,
    testKey,
    openRefineModal,
    openSummaryModal,
    openAiSettingsModal
  };
})(window);
