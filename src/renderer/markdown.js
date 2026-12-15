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

  function openMermaidZoomModal(svgHtml) {
    const existing = document.getElementById('mermaid-zoom-backdrop');
    if (existing) existing.remove();
    const bd = document.createElement('div');
    bd.id = 'mermaid-zoom-backdrop';
    bd.className = 'modal-backdrop mermaid-zoom-backdrop';
    bd.innerHTML = `
      <div class="modal-card mermaid-zoom-card" role="dialog" aria-modal="true" aria-label="Mermaid Diagram">
        <div class="modal-header mermaid-zoom-header">
          <h3>Mermaid Diagram</h3>
          <div class="mermaid-zoom-controls">
            <button type="button" class="btn-secondary util-mini-btn" id="mzm-out" title="Zoom Out (−)">−</button>
            <span class="mermaid-zoom-pct" id="mzm-pct">100%</span>
            <button type="button" class="btn-secondary util-mini-btn" id="mzm-in" title="Zoom In (+)">+</button>
            <button type="button" class="btn-secondary util-mini-btn" id="mzm-reset" title="Reset Zoom">Reset</button>
            <button type="button" class="icon-btn" id="mzm-close" title="Close (Esc)">${(Glyph.Icons && Glyph.Icons.closeLg) || '✕'}</button>
          </div>
        </div>
        <div class="mermaid-zoom-body" id="mzm-body">
          <div class="mermaid-zoom-canvas" id="mzm-canvas">${svgHtml}</div>
        </div>
      </div>
    `;
    const close = () => {
      document.removeEventListener('keydown', onKey);
      bd.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
    bd.querySelector('#mzm-close').addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(bd);

    // Ensure zoomed SVG has explicit crisp natural size & interactive zoom controls
    const svgEl = bd.querySelector('#mzm-canvas svg');
    const pctEl = bd.querySelector('#mzm-pct');
    const bodyEl = bd.querySelector('#mzm-body');
    let zoomPct = 100;
    let baseW = 640;

    if (svgEl) {
      svgEl.style.maxWidth = 'none';
      svgEl.removeAttribute('height');
      const vb = svgEl.getAttribute('viewBox');
      if (vb) {
        const parts = vb.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0) {
          baseW = Math.max(320, Math.round(parts[2]));
        }
      }
      const fitW = Math.max(360, Math.min(Math.round((bodyEl.clientWidth || 860) - 48), Math.max(baseW, 680)));
      baseW = fitW;
      svgEl.style.width = baseW + 'px';
      svgEl.style.height = 'auto';
    }

    const applyZoom = (next) => {
      zoomPct = Math.max(40, Math.min(350, Math.round(next)));
      if (pctEl) pctEl.textContent = zoomPct + '%';
      if (svgEl) {
        svgEl.style.width = Math.round((baseW * zoomPct) / 100) + 'px';
      }
    };
    bd.querySelector('#mzm-out')?.addEventListener('click', () => applyZoom(zoomPct - 20));
    bd.querySelector('#mzm-in')?.addEventListener('click', () => applyZoom(zoomPct + 20));
    bd.querySelector('#mzm-reset')?.addEventListener('click', () => applyZoom(100));
    bodyEl?.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          applyZoom(zoomPct + (e.deltaY < 0 ? 15 : -15));
        }
      },
      { passive: false }
    );
  }

  function buildMermaidThemeVars() {
    const appTheme = document.documentElement.dataset.appTheme || '';
    const isCobalt = appTheme === 'ubuntu-cobalt';
    const isDark = document.documentElement.dataset.theme === 'dark' || isCobalt;
    if (isDark) {
      return {
        darkMode: true,
        background: 'transparent',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif",
        fontSize: '14px',
        primaryColor: isCobalt ? '#0c3b66' : '#253047',
        primaryTextColor: '#f1f5f9',
        primaryBorderColor: isCobalt ? '#38bdf8' : '#8b7bff',
        secondaryColor: isCobalt ? '#092c4d' : '#1e293b',
        secondaryTextColor: '#e2e8f0',
        secondaryBorderColor: isCobalt ? '#60a5fa' : '#64748b',
        tertiaryColor: isCobalt ? '#072440' : '#1a2234',
        tertiaryTextColor: '#e2e8f0',
        tertiaryBorderColor: isCobalt ? '#1d6aa5' : '#475569',
        lineColor: isCobalt ? '#7dd3fc' : '#a5b4fc',
        textColor: '#f1f5f9',
        mainBkg: isCobalt ? '#0c3b66' : '#253047',
        nodeBorder: isCobalt ? '#38bdf8' : '#8b7bff',
        clusterBkg: isCobalt ? '#05223d' : '#161e2e',
        clusterBorder: isCobalt ? '#1d6aa5' : '#475569',
        edgeLabelBackground: isCobalt ? '#002749' : '#171c29',
        actorBkg: isCobalt ? '#0c3b66' : '#253047',
        actorBorder: isCobalt ? '#38bdf8' : '#8b7bff',
        actorTextColor: '#f1f5f9',
        actorLineColor: isCobalt ? '#7dd3fc' : '#94a3b8',
        signalColor: isCobalt ? '#7dd3fc' : '#c4b5fd',
        signalTextColor: '#f1f5f9',
        labelBoxBkgColor: isCobalt ? '#092c4d' : '#1e293b',
        labelBoxBorderColor: isCobalt ? '#38bdf8' : '#8b7bff',
        labelTextColor: '#f1f5f9',
        noteBkgColor: isCobalt ? '#123e68' : '#2d2a4a',
        noteTextColor: '#f8fafc',
        noteBorderColor: isCobalt ? '#38bdf8' : '#a78bfa'
      };
    }
    return {
      darkMode: false,
      background: 'transparent',
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif",
      fontSize: '14px',
      primaryColor: '#eef2ff',
      primaryTextColor: '#181c28',
      primaryBorderColor: '#5b4ee6',
      secondaryColor: '#f1f5f9',
      secondaryTextColor: '#1e293b',
      secondaryBorderColor: '#64748b',
      tertiaryColor: '#f8fafc',
      tertiaryTextColor: '#1e293b',
      tertiaryBorderColor: '#94a3b8',
      lineColor: '#334155',
      textColor: '#181c28',
      mainBkg: '#eef2ff',
      nodeBorder: '#5b4ee6',
      clusterBkg: '#f8fafc',
      clusterBorder: '#94a3b8',
      edgeLabelBackground: '#ffffff',
      actorBkg: '#eef2ff',
      actorBorder: '#5b4ee6',
      actorTextColor: '#181c28',
      actorLineColor: '#475569',
      signalColor: '#334155',
      signalTextColor: '#181c28',
      labelBoxBkgColor: '#f1f5f9',
      labelBoxBorderColor: '#5b4ee6',
      labelTextColor: '#181c28',
      noteBkgColor: '#fef9c3',
      noteTextColor: '#1e293b',
      noteBorderColor: '#ca8a04'
    };
  }

  async function renderMermaidBlocks(container) {
    const stages = [...container.querySelectorAll('.md-mermaid-stage')];
    if (!stages.length) return;
    let m;
    try {
      m = await loadMermaidOnce();
    } catch (err) {
      stages.forEach((st) => {
        st.innerHTML = `<div class="md-mermaid-err">${Glyph.Syntax.escHtml(err.message || 'Mermaid unavailable')}</div>`;
      });
      return;
    }

    try {
      m.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        themeVariables: buildMermaidThemeVars(),
        flowchart: { htmlLabels: false, useMaxWidth: true, curve: 'basis' },
        sequence: { useMaxWidth: true },
        gantt: { useMaxWidth: true },
        er: { useMaxWidth: true },
        class: { htmlLabels: false },
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif"
      });
    } catch {}

    for (const stage of stages) {
      if (!stage.isConnected) continue;
      let src = '';
      try { src = decodeURIComponent(stage.dataset.mermaidSrc || ''); } catch { src = ''; }
      if (!src.trim()) {
        stage.innerHTML = '<div class="md-mermaid-err">Empty Mermaid diagram</div>';
        continue;
      }
      const id = 'glyph-mmd-' + (mermaidRenderSeq++) + '-' + Date.now().toString(36);
      try {
        const out = await m.render(id, src);
        const svg = typeof out === 'string' ? out : (out && out.svg) || '';
        if (!stage.isConnected) continue;
        stage.innerHTML = svg;
        const svgEl = stage.querySelector('svg');
        if (svgEl) {
          svgEl.style.display = 'block';
          svgEl.style.maxWidth = '100%';
          svgEl.style.height = 'auto';
          const vb = svgEl.getAttribute('viewBox');
          if (vb && (!svgEl.getAttribute('width') || svgEl.getAttribute('width') === '100%')) {
            const parts = vb.trim().split(/[\s,]+/).map(Number);
            if (parts.length === 4 && parts[2] > 0) {
              svgEl.style.minWidth = Math.min(Math.round(parts[2]), 520) + 'px';
            }
          }
        }
        stage.classList.add('rendered');
        const wrap = stage.closest('.md-mermaid-wrap');
        const zoomBtn = wrap && wrap.querySelector('.md-mermaid-zoom');
        if (zoomBtn) {
          zoomBtn.onclick = () => openMermaidZoomModal(svg);
        }
      } catch (err) {
        if (!stage.isConnected) continue;
        // Clean up any error SVG Mermaid may attach to document.body
        const stray = document.getElementById('d' + id);
        if (stray) stray.remove();
        stage.innerHTML =
          `<div class="md-mermaid-err"><strong>Diagram syntax error:</strong> ${Glyph.Syntax.escHtml((err && err.message) || 'Invalid Mermaid syntax')}</div>` +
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
            return (
              `<div class="md-mermaid-wrap">` +
                `<div class="md-code-header">` +
                  `<span>mermaid diagram</span>` +
                  `<div class="md-mermaid-actions">` +
                    `<button type="button" class="md-copy-btn md-mermaid-zoom">Zoom</button>` +
                    `<button type="button" class="md-copy-btn" data-copy-code="${encoded}">Copy</button>` +
                  `</div>` +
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
  body{margin:0;padding:40px 24px;background:${bg};color:${fg};font:15px/1.72 -apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,sans-serif}
  main{max-width:820px;margin:0 auto}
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
  table{border-collapse:collapse;width:100%;margin:1em 0}
  th,td{border:1px solid ${border};padding:8px 12px;text-align:left}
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
