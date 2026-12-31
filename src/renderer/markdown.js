'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  /* ---------- Safe HTML Sanitizer (preserves intentional formatting styles) ---------- */
  const SAFE_STYLE_PROPS = new Set([
    'color', 'background', 'background-color', 'font-family', 'font-size',
    'font-weight', 'font-style', 'text-decoration', 'text-align'
  ]);

  function sanitizeStyle(styleStr) {
    if (!styleStr) return '';
    const safe = [];
    for (const part of styleStr.split(';')) {
      const idx = part.indexOf(':');
      if (idx < 0) continue;
      const prop = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim();
      if (!SAFE_STYLE_PROPS.has(prop)) continue;
      if (/expression|javascript:|url\s*\(/i.test(val)) continue;
      safe.push(`${prop}: ${val}`);
    }
    return safe.join('; ');
  }

  function sanitizeDom(root) {
    root.querySelectorAll('script, style, iframe, object, embed, form, link, meta, base').forEach((el) => el.remove());
    root.querySelectorAll('*').forEach((el) => {
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        const val = attr.value || '';
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
        } else if (name === 'href' || name === 'src') {
          if (/^\s*(?:javascript|vbscript|data:text\/html)/i.test(val)) {
            el.removeAttribute(attr.name);
          }
        } else if (name === 'style') {
          const clean = sanitizeStyle(val);
          if (clean) el.setAttribute('style', clean);
          else el.removeAttribute('style');
        }
      }
    });
  }

  /* ---------- Configure Marked v12 (GFM + Mermaid + Code Headers + Anchor IDs) ---------- */
  let headingCounts = {};
  let mermaidLoadPromise = null;
  let mermaidRenderSeq = 1;
  let mermaidRenderGen = 0;

  function loadMermaidOnce() {
    if (global.mermaid) return Promise.resolve(global.mermaid);
    if (mermaidLoadPromise) return mermaidLoadPromise;
    mermaidLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/mermaid.min.js';
      s.async = true;
      s.onload = () => {
        if (global.mermaid) resolve(global.mermaid);
        else reject(new Error('Mermaid failed to initialize'));
      };
      s.onerror = () => reject(new Error('Could not load bundled Mermaid library'));
      document.head.appendChild(s);
    });
    return mermaidLoadPromise;
  }

  function parseSvgNaturalSize(svgEl) {
    if (!svgEl) return { w: 560, h: 320 };
    const vb = svgEl.getAttribute('viewBox');
    if (vb) {
      const parts = vb.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3]) && parts[2] > 0 && parts[3] > 0) {
        return { w: Math.ceil(Math.abs(parts[2])), h: Math.ceil(Math.abs(parts[3])) };
      }
    }
    const mw = parseFloat(svgEl.style && svgEl.style.maxWidth);
    const aw = parseFloat(svgEl.getAttribute('width'));
    const ah = parseFloat(svgEl.getAttribute('height'));
    const rect = svgEl.getBoundingClientRect ? svgEl.getBoundingClientRect() : null;
    const w = !Number.isNaN(mw) && mw > 20 ? mw : (!Number.isNaN(aw) && aw > 20 ? aw : (rect && rect.width > 20 ? rect.width : 560));
    const h = !Number.isNaN(ah) && ah > 20 ? ah : (rect && rect.height > 20 ? rect.height : 320);
    return { w: Math.ceil(w), h: Math.ceil(h) };
  }

  function openMermaidZoomModal(sourceSvgEl, rawSvgHtml) {
    const existing = document.getElementById('mermaid-zoom-backdrop');
    if (existing) existing.remove();

    const bd = document.createElement('div');
    bd.id = 'mermaid-zoom-backdrop';
    bd.className = 'modal-backdrop mermaid-zoom-backdrop';
    bd.innerHTML = `
      <div class="modal-card mermaid-zoom-card" role="dialog" aria-modal="true" aria-label="Mermaid Diagram Viewer">
        <div class="modal-header mermaid-zoom-header">
          <h3>Mermaid Diagram</h3>
          <button type="button" class="icon-btn" id="mzm-close" title="Close (Esc)">${(Glyph.Icons && Glyph.Icons.closeLg) || '✕'}</button>
        </div>
        <div class="mermaid-zoom-body" id="mzm-body" title="Scroll to zoom · Drag to pan · Double-click to fit">
          <div class="mermaid-zoom-canvas" id="mzm-canvas"></div>
        </div>
        <div class="mermaid-zoom-footer">
          <div class="mermaid-zoom-controls">
            <button type="button" class="btn-secondary util-mini-btn" id="mzm-out" title="Zoom Out (−)">−</button>
            <span class="mermaid-zoom-pct" id="mzm-pct">100%</span>
            <button type="button" class="btn-secondary util-mini-btn" id="mzm-in" title="Zoom In (+)">+</button>
            <button type="button" class="btn-secondary util-mini-btn" id="mzm-fit" title="Fit to View (F)">Fit</button>
            <button type="button" class="btn-secondary util-mini-btn" id="mzm-reset" title="Reset to 100% Native Scale (0)">100%</button>
            <button type="button" class="btn-secondary util-mini-btn" id="mzm-copy-svg" title="Copy SVG Markup">Copy SVG</button>
          </div>
          <span class="mermaid-zoom-hint">Scroll to zoom · Drag to pan</span>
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
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomAroundCenter(scale * 1.2);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        zoomAroundCenter(scale / 1.2);
      } else if (e.key === '0') {
        e.preventDefault();
        resetTo100();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        fitToViewport();
      }
    };

    bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
    bd.querySelector('#mzm-close').addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(bd);

    const bodyEl = bd.querySelector('#mzm-body');
    const canvasEl = bd.querySelector('#mzm-canvas');
    const pctEl = bd.querySelector('#mzm-pct');

    let svgClone = null;
    if (sourceSvgEl && sourceSvgEl.tagName && sourceSvgEl.tagName.toLowerCase() === 'svg') {
      svgClone = sourceSvgEl.cloneNode(true);
      canvasEl.appendChild(svgClone);
    } else {
      canvasEl.innerHTML = rawSvgHtml || '';
      svgClone = canvasEl.querySelector('svg');
    }

    const nat = parseSvgNaturalSize(sourceSvgEl || svgClone);
    if (svgClone) {
      svgClone.removeAttribute('width');
      svgClone.removeAttribute('height');
      svgClone.style.width = `${Math.max(1, nat.w)}px`;
      svgClone.style.height = `${Math.max(1, nat.h)}px`;
      svgClone.style.maxWidth = 'none';
      svgClone.style.maxHeight = 'none';
      svgClone.style.display = 'block';
      svgClone.style.transformOrigin = 'center center';
      svgClone.dataset.intrinsicWidth = String(Math.max(1, nat.w));
      svgClone.dataset.intrinsicHeight = String(Math.max(1, nat.h));
    }

    let scale = 1;
    let panX = 0;
    let panY = 0;
    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;

    const MIN_SCALE = 0.15;
    const MAX_SCALE = 8;

    const applyTransform = (animate = false) => {
      if (pctEl) pctEl.textContent = `${Math.round(scale * 100)}%`;
      if (!svgClone) return;
      svgClone.style.transition = animate ? 'transform 0.08s ease-out' : 'none';
      svgClone.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
      svgClone.dataset.zoomScale = String(scale);
    };

    const fitToViewport = () => {
      if (!svgClone || !bodyEl) return;
      const availW = Math.max(240, (bodyEl.clientWidth || 880) - 48);
      const availH = Math.max(200, (bodyEl.clientHeight || 520) - 48);
      const best = Math.min(availW / Math.max(1, nat.w), availH / Math.max(1, nat.h), 1.8);
      scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, best));
      panX = 0;
      panY = 0;
      applyTransform(true);
    };

    const resetTo100 = () => {
      scale = 1;
      panX = 0;
      panY = 0;
      applyTransform(true);
    };

    const zoomAroundCenter = (next) => {
      const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
      const ratio = clamped / scale;
      panX *= ratio;
      panY *= ratio;
      scale = clamped;
      applyTransform(true);
    };

    // Fit cleanly on open (sync + rAF so layout dimensions are always exact)
    fitToViewport();
    requestAnimationFrame(fitToViewport);

    // Mouse-wheel scroll zooms in & out directly around the cursor (like markdownviewer.pages.dev)
    bodyEl.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const step = Math.min(0.28, Math.max(0.08, Math.abs(e.deltaY) * 0.0015));
        const factor = e.deltaY < 0 ? 1 + step : 1 / (1 + step);
        const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor));
        if (Math.abs(nextScale - scale) < 1e-4) return;
        const rect = bodyEl.getBoundingClientRect();
        const mx = e.clientX - (rect.left + rect.width / 2);
        const my = e.clientY - (rect.top + rect.height / 2);
        const ratio = nextScale / scale;
        panX = mx - (mx - panX) * ratio;
        panY = my - (my - panY) * ratio;
        scale = nextScale;
        applyTransform(false);
      },
      { passive: false }
    );

    // Pointer-capture drag to pan smoothly (mouse, pen, touch)
    bodyEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !svgClone) return;
      isDragging = true;
      dragStartX = e.clientX - panX;
      dragStartY = e.clientY - panY;
      bodyEl.classList.add('dragging');
      try { bodyEl.setPointerCapture(e.pointerId); } catch {}
    });
    bodyEl.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      panX = e.clientX - dragStartX;
      panY = e.clientY - dragStartY;
      applyTransform(false);
    });
    const finishPan = (e) => {
      if (!isDragging) return;
      isDragging = false;
      bodyEl.classList.remove('dragging');
      try { if (e && e.pointerId != null) bodyEl.releasePointerCapture(e.pointerId); } catch {}
    };
    bodyEl.addEventListener('pointerup', finishPan);
    bodyEl.addEventListener('pointercancel', finishPan);
    bodyEl.addEventListener('dblclick', fitToViewport);

    bd.querySelector('#mzm-out')?.addEventListener('click', () => zoomAroundCenter(scale / 1.25));
    bd.querySelector('#mzm-in')?.addEventListener('click', () => zoomAroundCenter(scale * 1.25));
    bd.querySelector('#mzm-fit')?.addEventListener('click', fitToViewport);
    bd.querySelector('#mzm-reset')?.addEventListener('click', resetTo100);
    bd.querySelector('#mzm-copy-svg')?.addEventListener('click', () => {
      const markup = rawSvgHtml || (svgClone ? new XMLSerializer().serializeToString(svgClone) : '');
      navigator.clipboard?.writeText(markup);
      if (Glyph.UI && Glyph.UI.toast) Glyph.UI.toast('SVG copied to clipboard', 'success');
    });
  }

  function resolveMermaidTheme() {
    const appTheme = document.documentElement.dataset.appTheme || '';
    const isDark = document.documentElement.dataset.theme === 'dark' || appTheme === 'ubuntu-cobalt';
    return isDark ? 'dark' : 'default';
  }

  async function renderMermaidBlocks(container) {
    const stages = [...container.querySelectorAll('.md-mermaid-stage')];
    if (!stages.length) return;
    const renderGen = ++mermaidRenderGen;

    let m;
    try {
      m = await loadMermaidOnce();
    } catch (err) {
      if (renderGen !== mermaidRenderGen) return;
      stages.forEach((st) => {
        st.innerHTML = `<div class="md-mermaid-err">${Glyph.Syntax.escHtml(err.message || 'Mermaid unavailable')}</div>`;
      });
      return;
    }

    if (renderGen !== mermaidRenderGen) return;

    try {
      m.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: resolveMermaidTheme(),
        suppressErrorRendering: true,
        flowchart: { useMaxWidth: true, htmlLabels: true },
        sequence: { useMaxWidth: true },
        gantt: { useMaxWidth: true },
        er: { useMaxWidth: true }
      });
    } catch {}

    for (const stage of stages) {
      if (renderGen !== mermaidRenderGen || !stage.isConnected) continue;
      let src = '';
      try { src = decodeURIComponent(stage.dataset.mermaidSrc || ''); } catch { src = ''; }
      src = src.replace(/\r\n?/g, '\n').trim();
      if (!src) {
        stage.innerHTML = '<div class="md-mermaid-err">Empty Mermaid diagram</div>';
        continue;
      }
      const id = 'glyph-mmd-' + (mermaidRenderSeq++) + '-' + Date.now().toString(36);
      try {
        const out = await m.render(id, src, stage);
        if (renderGen !== mermaidRenderGen || !stage.isConnected) continue;
        const svg = typeof out === 'string' ? out : (out && out.svg) || '';
        stage.innerHTML = svg;
        if (out && typeof out.bindFunctions === 'function') {
          try { out.bindFunctions(stage); } catch {}
        }

        const svgEl = stage.querySelector('svg');
        if (svgEl) {
          const nat = parseSvgNaturalSize(svgEl);
          if (!svgEl.getAttribute('viewBox') && nat.w > 0 && nat.h > 0) {
            svgEl.setAttribute('viewBox', `0 0 ${nat.w} ${nat.h}`);
          }
          svgEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
          svgEl.removeAttribute('height');
          svgEl.style.display = 'block';
          svgEl.style.width = nat.w > 0 ? `min(100%, ${nat.w}px)` : 'auto';
          svgEl.style.maxWidth = '100%';
          svgEl.style.height = 'auto';
          svgEl.style.margin = '0 auto';
        }
        stage.classList.add('rendered');

        const wrap = stage.closest('.md-mermaid-wrap');
        if (wrap) {
          wrap.classList.add('is-ready');
          const zoomBtn = wrap.querySelector('.md-mermaid-zoom');
          if (zoomBtn) {
            zoomBtn.onclick = () => openMermaidZoomModal(svgEl, svg);
          }
        }
      } catch (err) {
        if (renderGen !== mermaidRenderGen || !stage.isConnected) continue;
        const stray = document.getElementById('d' + id);
        if (stray) stray.remove();
        stage.innerHTML =
          `<div class="md-mermaid-err"><strong>Mermaid render error:</strong> ${Glyph.Syntax.escHtml((err && err.message) || 'Invalid Mermaid syntax')}</div>` +
          `<pre class="md-mermaid-fallback"><code>${Glyph.Syntax.escHtml(src)}</code></pre>`;
      }
    }
  }

  function configureMarked() {
    if (!global.marked) return;
    global.marked.use({
      gfm: true,
      breaks: true,
      renderer: {
        code(codeArg, langArg) {
          const code = typeof codeArg === 'object' ? (codeArg.text || '') : String(codeArg || '');
          const lang = typeof codeArg === 'object' ? (codeArg.lang || '') : String(langArg || '');
          const cleanLang = lang.trim().split(/\s+/)[0];
          const encoded = encodeURIComponent(code);
          if (cleanLang.toLowerCase() === 'mermaid') {
            const zoomIcon = (Glyph.Icons && Glyph.Icons.zen) || '';
            return (
              `<div class="md-mermaid-wrap">` +
                `<div class="md-mermaid-toolbar" role="toolbar" aria-label="Mermaid diagram actions">` +
                  `<button type="button" class="md-mermaid-tb-btn md-mermaid-zoom" title="Zoom diagram (scroll to zoom, drag to pan)">${zoomIcon}<span>Zoom</span></button>` +
                  `<button type="button" class="md-mermaid-tb-btn md-copy-btn" data-copy-code="${encoded}" title="Copy Mermaid source">Copy</button>` +
                `</div>` +
                `<div class="md-mermaid-stage" data-mermaid-src="${encoded}"><div class="md-mermaid-loading">Rendering diagram…</div></div>` +
              `</div>`
            );
          }
          const label = cleanLang || 'text';
          const highlighted = Glyph.Syntax.highlightFenceCode(code, cleanLang);
          return (
            `<div class="md-code-block">` +
              `<div class="md-code-header">` +
                `<span>${Glyph.Syntax.escHtml(label)}</span>` +
                `<button type="button" class="md-copy-btn" data-copy-code="${encoded}">Copy</button>` +
              `</div>` +
              `<pre><code>${highlighted}</code></pre>` +
            `</div>`
          );
        },
        heading(textArg, levelArg) {
          const text = typeof textArg === 'object' ? (textArg.text || '') : String(textArg || '');
          const level = typeof textArg === 'object' ? (textArg.depth || 1) : Number(levelArg || 1);
          let slug = Glyph.Syntax.slugify(text);
          if (headingCounts[slug]) {
            headingCounts[slug]++;
            slug += '-' + headingCounts[slug];
          } else {
            headingCounts[slug] = 1;
          }
          return `<h${level} id="md-${slug}">${text}</h${level}>`;
        }
      }
    });
  }

  /* ---------- Post-process GitHub Alerts & Interactive Task Checkboxes ---------- */
  function postProcessPreview(container) {
    // Transform GitHub-style Alerts: > [!NOTE], > [!TIP], > [!IMPORTANT], > [!WARNING], > [!CAUTION]
    container.querySelectorAll('blockquote').forEach((bq) => {
      const firstP = bq.querySelector('p');
      if (!firstP) return;
      const html = firstP.innerHTML.trim();
      const m = html.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:<br\s*\/?>|\s*\n|\s+)?([\s\S]*)$/i);
      if (!m) return;
      const kind = m[1].toLowerCase();
      const rest = m[2] || '';
      const alertDiv = document.createElement('div');
      alertDiv.className = `md-alert ${kind}`;
      const title = document.createElement('div');
      title.className = 'md-alert-title';
      title.textContent = kind.toUpperCase();
      alertDiv.appendChild(title);
      firstP.innerHTML = rest;
      while (bq.firstChild) {
        const child = bq.firstChild;
        if (child === firstP && !rest.trim()) {
          bq.removeChild(child);
        } else {
          alertDiv.appendChild(child);
        }
      }
      bq.replaceWith(alertDiv);
    });

    // Wrap Markdown tables in a horizontally scrollable container so wide tables never crush word wrapping
    container.querySelectorAll('table').forEach((tbl) => {
      if (tbl.parentElement && tbl.parentElement.classList.contains('md-table-wrap')) return;
      const wrap = document.createElement('div');
      wrap.className = 'md-table-wrap';
      tbl.parentNode.insertBefore(wrap, tbl);
      wrap.appendChild(tbl);
    });

    // Make task-list checkboxes interactive & indexed
    let taskIdx = 0;
    container.querySelectorAll('li > input[type="checkbox"]').forEach((cb) => {
      cb.removeAttribute('disabled');
      cb.dataset.taskIdx = String(taskIdx++);
      if (cb.checked) {
        cb.closest('li')?.classList.add('task-done');
      }
    });
  }

  function renderToElement(mdSource, pvEl) {
    if (!pvEl) return;
    if (!mdSource || !mdSource.trim()) {
      pvEl.innerHTML = '<div class="pv-inner"><div class="pv-empty">Markdown preview will appear here as you write.</div></div>';
      if (Glyph.Find && typeof Glyph.Find.refreshPreviewHighlights === 'function') {
        Glyph.Find.refreshPreviewHighlights();
      }
      return;
    }
    try {
      headingCounts = {};
      const parsed = global.marked ? global.marked.parse(mdSource) : `<pre>${Glyph.Syntax.escHtml(mdSource)}</pre>`;
      const wrap = document.createElement('div');
      wrap.className = 'pv-inner';
      wrap.innerHTML = parsed;
      sanitizeDom(wrap);
      postProcessPreview(wrap);
      pvEl.innerHTML = '';
      pvEl.appendChild(wrap);
      renderMermaidBlocks(wrap);
      if (Glyph.Find && typeof Glyph.Find.refreshPreviewHighlights === 'function') {
        Glyph.Find.refreshPreviewHighlights();
      }
    } catch (err) {
      pvEl.innerHTML = `<div class="pv-inner"><div class="md-alert caution"><div class="md-alert-title">Preview Error</div><p>${Glyph.Syntax.escHtml(err.message)}</p></div></div>`;
    }
  }

  /* ---------- Toggle Nth Task List Checkbox in Markdown Source ---------- */
  function toggleTaskInSource(mdSource, targetIdx, checked) {
    const lines = String(mdSource || '').split('\n');
    let inFence = false;
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*(`{3,}|~{3,})/.test(lines[i])) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      const m = lines[i].match(/^(\s*(?:[-*+]|\d+\.)\s+\[)([ xX])(\]\s.*)$/);
      if (m) {
        if (idx === targetIdx) {
          lines[i] = m[1] + (checked ? 'x' : ' ') + m[3];
          return lines.join('\n');
        }
        idx++;
      }
    }
    return mdSource;
  }

  /* ---------- Clean HTML-to-Markdown Converter (for saving Rich Text as .md) ---------- */
  function htmlToMarkdown(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    sanitizeDom(tmp);

    function walk(node, listPrefix = '') {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.nodeValue || '';
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const tag = node.tagName.toLowerCase();
      const inner = () => [...node.childNodes].map((c) => walk(c, listPrefix)).join('');

      switch (tag) {
        case 'br': return '\n';
        case 'hr': return '\n---\n\n';
        case 'h1': return `# ${inner().trim()}\n\n`;
        case 'h2': return `## ${inner().trim()}\n\n`;
        case 'h3': return `### ${inner().trim()}\n\n`;
        case 'strong':
        case 'b': {
          const t = inner();
          return t.trim() ? `**${t}**` : t;
        }
        case 'em':
        case 'i': {
          const t = inner();
          return t.trim() ? `*${t}*` : t;
        }
        case 'u': return `<u>${inner()}</u>`;
        case 's':
        case 'strike':
        case 'del': return `~~${inner()}~~`;
        case 'code': return '`' + inner() + '`';
        case 'blockquote':
          return inner().trim().split('\n').map((l) => `> ${l}`).join('\n') + '\n\n';
        case 'a': {
          const href = node.getAttribute('href') || '';
          return href ? `[${inner()}](${href})` : inner();
        }
        case 'img': {
          const src = node.getAttribute('src') || '';
          const alt = node.getAttribute('alt') || 'image';
          return src ? `![${alt}](${src})\n\n` : '';
        }
        case 'figure': {
          const img = node.querySelector('img');
          if (img) return walk(img);
          return inner() + '\n';
        }
        case 'ul':
          return '\n' + [...node.children].map((li) => `- ${walk(li).trim()}`).join('\n') + '\n\n';
        case 'ol':
          return '\n' + [...node.children].map((li, i) => `${i + 1}. ${walk(li).trim()}`).join('\n') + '\n\n';
        case 'li': return inner();
        case 'div':
          if (node.classList.contains('rt-todo')) {
            const cb = node.querySelector('input[type="checkbox"]');
            const txt = (node.querySelector('.rt-todo-text')?.textContent || '').replace(/\u200B/g, '').trim();
            return `- [${cb && cb.checked ? 'x' : ' '}] ${txt}\n`;
          }
          if (node.classList.contains('rt-poll')) {
            const title = (node.querySelector('.rt-poll-question')?.textContent || 'Poll').replace(/\u200B/g, '').trim();
            const opts = [...node.querySelectorAll('.rt-poll-option')].map((opt) => {
              const cb = opt.querySelector('input[type="checkbox"]');
              const txt = (opt.querySelector('.rt-poll-opt-text')?.textContent || '').replace(/\u200B/g, '').trim();
              return `- [${cb && cb.checked ? 'x' : ' '}] ${txt}`;
            });
            return `\n### ${title}\n${opts.join('\n')}\n\n`;
          }
          if (node.classList.contains('rt-table-wrap')) {
            const tbl = node.querySelector('table');
            return tbl ? walk(tbl) : '';
          }
          return inner() + '\n';
        case 'table': {
          const rows = [...node.querySelectorAll('tr')];
          if (!rows.length) return '';
          const fmtRow = (tr) =>
            '| ' +
            [...tr.children]
              .map((cell) => (cell.textContent || '').replace(/\u200B/g, '').replace(/\r?\n+/g, ' ').replace(/\|/g, '\\|').trim())
              .join(' | ') +
            ' |';
          const headerCols = rows[0].children.length || 1;
          const sep = '| ' + Array.from({ length: headerCols }, () => '---').join(' | ') + ' |';
          const out = [fmtRow(rows[0]), sep, ...rows.slice(1).map(fmtRow)];
          return '\n' + out.join('\n') + '\n\n';
        }
        case 'p': return inner() + '\n\n';
        case 'span': {
          const color = node.style && node.style.color;
          const bg = node.style && node.style.backgroundColor;
          const content = inner();
          if (color || bg) {
            const st = [color ? `color:${color}` : '', bg ? `background:${bg}` : ''].filter(Boolean).join(';');
            return `<span style="${st}">${content}</span>`;
          }
          return content;
        }
        default:
          return inner();
      }
    }

    return walk(tmp).replace(/\n{3,}/g, '\n\n').trim();
  }

  /* ---------- Build Standalone Styled HTML Document (Export HTML / Print PDF) ---------- */
  function buildStandaloneHtml(title, bodyHtml, theme) {
    const isDark = theme === 'dark';
    const bg = isDark ? '#151923' : '#ffffff';
    const fg = isDark ? '#e6eaf4' : '#181c28';
    const mute = isDark ? '#8b95b0' : '#647088';
    const border = isDark ? '#252b3b' : '#e1e4ed';
    const codeBg = isDark ? '#1e2331' : '#f1f3f9';
    const accent = isDark ? '#8b7bff' : '#5b4ee6';

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${Glyph.Syntax.escHtml(title || 'Glyph Document')}</title>
<style>
  body{margin:0;padding:32px 36px;background:${bg};color:${fg};font:15px/1.72 -apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,sans-serif}
  main{max-width:1280px;margin:0 auto}
  h1,h2,h3,h4{line-height:1.28;letter-spacing:-0.02em}
  h1{font-size:2em;border-bottom:1px solid ${border};padding-bottom:.3em}
  h2{font-size:1.5em;border-bottom:1px solid ${border};padding-bottom:.25em}
  a{color:${accent}}
  code{background:${codeBg};padding:2px 6px;border-radius:5px;font-family:'JetBrains Mono',Consolas,monospace;font-size:.88em}
  pre{background:${codeBg};padding:14px 16px;border-radius:10px;border:1px solid ${border};overflow-x:auto;font-family:'JetBrains Mono',Consolas,monospace;font-size:13.5px;line-height:1.6}
  pre code{padding:0;background:none}
  .md-code-header{display:flex;justify-content:space-between;padding:5px 12px;background:${border};font-size:11px;font-weight:700;text-transform:uppercase;color:${mute};border-radius:10px 10px 0 0}
  .md-copy-btn{display:none}
  .md-code-block pre{border-radius:0 0 10px 10px;margin-top:0}
  blockquote{margin:1em 0;padding:8px 16px;border-left:3.5px solid ${accent};background:${codeBg};border-radius:0 8px 8px 0;color:${mute}}
  .md-table-wrap{width:100%;overflow-x:auto;margin:1em 0;border:1px solid ${border};border-radius:8px}
  table{border-collapse:collapse;width:max-content;min-width:100%;margin:0}
  th,td{border:1px solid ${border};padding:9px 14px;text-align:left;vertical-align:top;word-break:normal;overflow-wrap:break-word;max-width:440px}
  th{background:${codeBg}}
  hr{border:0;border-top:1px solid ${border};margin:1.5em 0}
  .tok-kw{color:#c678dd;font-weight:600}.tok-str{color:#2f9e63}.tok-com{color:${mute};font-style:italic}
  .tok-num{color:#d19a66}.tok-type{color:#3b82f6}.tok-fn{color:#0891b2}.tok-ann{color:#d97706}.tok-var{color:#e11d48}.tok-flag{color:#0d9488}
  @media print{body{background:#fff;color:#111;padding:12px}}
</style>
</head>
<body><main>${bodyHtml}</main></body>
</html>`;
  }

  configureMarked();

  Glyph.Markdown = {
    sanitizeDom,
    renderToElement,
    toggleTaskInSource,
    htmlToMarkdown,
    buildStandaloneHtml
  };
})(window);
