'use strict';

/**
 * GlyphBook Offline Built-in PDF Viewer (`type: 'pdf'`, powered by vendored PDF.js)
 *
 * - 100% offline (`vendor/pdf.min.js` + `vendor/pdf.worker.min.js`)
 * - Crisp HiDPI canvas rendering with lazy IntersectionObserver virtualization
 * - Sections / Outline sidebar (PDF Table of Contents + auto-heading fallback + Page index, like MD Outline!)
 * - Read Mode (distraction-free reading layout with Original / Warm Sepia / Night Dark paper tones)
 * - Dedicated PDF Full Screen mode (PDF viewer alone, Esc or button to exit)
 * - Zoom (−, Fit Width, 100%, +, Ctrl+Wheel), Rotate 90°, Page jump, In-PDF text search
 */
(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const PIC = {
    sections: '<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><line x1="3.5" y1="5.5" x2="16.5" y2="5.5"/><line x1="6.5" y1="10" x2="16.5" y2="10"/><line x1="6.5" y1="14.5" x2="14" y2="14.5"/><circle cx="3.8" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="3.8" cy="14.5" r="1" fill="currentColor" stroke="none"/></svg>',
    read: '<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 5.5c2.2-1 5-1 7.5 1 2.5-2 5.3-2 7.5-1v10c-2.2-1-5-1-7.5 1-2.5-2-5.3-2-7.5-1v-10z"/><line x1="10" y1="6.5" x2="10" y2="16.5"/></svg>',
    fullscreen: '<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5V4.5a1 1 0 0 1 1-1h3M12.5 3.5h3a1 1 0 0 1 1 1v3M16.5 12.5v3a1 1 0 0 1-1 1h-3M7.5 16.5h-3a1 1 0 0 1-1-1v-3"/></svg>',
    fullscreenExit: '<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 3.5v3a1 1 0 0 1-1 1h-3M16.5 7.5h-3a1 1 0 0 1-1-1v-3M12.5 16.5v-3a1 1 0 0 1 1-1h3M3.5 12.5h3a1 1 0 0 1 1 1v3"/></svg>'
  };

  let rootEl = null;
  let shellBuilt = false;
  let dom = {};
  let currentTabId = null;
  let currentPdfDoc = null;
  let currentFilePath = '';
  let currentTitle = '';
  let zoomMode = 'fit'; // 'fit' | 'custom'
  let zoomScale = 1.15;
  let rotation = 0;
  let paperTone = 'normal'; // 'normal' | 'sepia' | 'dark'
  let isReadMode = false;
  let isPdfFullScreen = false;
  let sectionsOpen = false;
  let outlineTab = 'sections'; // 'sections' | 'pages'
  let outlineItems = []; // [{ title, page, depth }]
  let currentPage = 1;
  let pageCards = [];
  let pageBaseDims = new Map(); // pageNum -> { w, h } at scale=1 for current rotation
  let zoomRenderTimer = null;
  let pageObs = null;
  let renderSeq = 0;
  let searchHits = [];
  let searchIdx = -1;
  let textCache = new Map();

  const cacheByTab = new Map(); // tabId -> { bytes, filePath, title }

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ensureWorker() {
    if (global.pdfjsLib && global.pdfjsLib.GlobalWorkerOptions) {
      if (!global.pdfjsLib.GlobalWorkerOptions.workerSrc) {
        global.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
      }
    }
  }

  function base64ToUint8(b64) {
    const bin = atob(String(b64 || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function applyPaperTone() {
    if (!dom.pages) return;
    dom.pages.classList.toggle('pdf-smart-invert', paperTone === 'dark');
    dom.pages.classList.toggle('pdf-sepia', paperTone === 'sepia');
    if (dom.invert) dom.invert.classList.toggle('active', paperTone === 'dark');
    if (rootEl) {
      rootEl.querySelectorAll('[data-pdf-tone]').forEach((b) => {
        b.classList.toggle('active', b.dataset.pdfTone === paperTone);
      });
    }
  }

  function setSectionsOpen(open) {
    sectionsOpen = Boolean(open);
    if (dom.sidebar) dom.sidebar.classList.toggle('hide', !sectionsOpen);
    if (dom.btnSections) dom.btnSections.classList.toggle('active', sectionsOpen);
    if (zoomMode === 'fit' && currentPdfDoc) {
      requestAnimationFrame(() => rebuildPages());
    }
  }

  function setReadMode(enabled) {
    isReadMode = Boolean(enabled);
    if (rootEl) rootEl.classList.toggle('pdf-read-mode', isReadMode);
    if (dom.btnRead) dom.btnRead.classList.toggle('active', isReadMode);
    if (dom.toneGroup) dom.toneGroup.classList.toggle('hide', !isReadMode);
    if (isReadMode && sectionsOpen) {
      sectionsOpen = false;
      if (dom.sidebar) dom.sidebar.classList.add('hide');
      if (dom.btnSections) dom.btnSections.classList.remove('active');
    }
    if (currentPdfDoc && zoomMode === 'fit') {
      requestAnimationFrame(() => rebuildPages());
    }
  }

  function setFullScreen(enabled, skipNative = false) {
    isPdfFullScreen = Boolean(enabled);
    document.body.classList.toggle('pdf-pad-fullscreen', isPdfFullScreen);
    if (dom.btnFs) {
      dom.btnFs.classList.toggle('active', isPdfFullScreen);
      dom.btnFs.innerHTML = isPdfFullScreen ? PIC.fullscreenExit : PIC.fullscreen;
      dom.btnFs.title = isPdfFullScreen ? 'Exit PDF Full Screen (Esc)' : 'PDF Full Screen Mode';
    }
    if (!skipNative) {
      if (global.api && typeof global.api.setFullScreen === 'function') {
        global.api.setFullScreen(isPdfFullScreen).catch(() => {});
      } else if (isPdfFullScreen && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (!isPdfFullScreen && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    }
    if (currentPdfDoc && zoomMode === 'fit') {
      setTimeout(() => rebuildPages(), 120);
    }
  }

  function toggleFullScreen() {
    setFullScreen(!isPdfFullScreen);
  }

  function ensureShell() {
    if (!rootEl || shellBuilt) return;
    shellBuilt = true;
    rootEl.innerHTML = `
      <div class="pdf-toolbar" role="toolbar" aria-label="PDF Viewer tools">
        <div class="pdf-tb-grp">
          <button type="button" class="pdf-btn pdf-btn-wide" id="pdf-btn-sections" title="Toggle PDF Sections &amp; Pages Sidebar">${PIC.sections}<span>Sections</span></button>
        </div>
        <span class="pdf-sep"></span>
        <div class="pdf-tb-grp">
          <button type="button" class="pdf-btn" id="pdf-prev" title="Previous page">‹</button>
          <input type="number" class="pdf-page-inp" id="pdf-page-inp" min="1" value="1" aria-label="Current page">
          <span class="pdf-page-tot" id="pdf-page-tot">/ 0</span>
          <button type="button" class="pdf-btn" id="pdf-next" title="Next page">›</button>
        </div>
        <span class="pdf-sep"></span>
        <div class="pdf-tb-grp">
          <button type="button" class="pdf-btn" id="pdf-zoom-out" title="Zoom out">−</button>
          <button type="button" class="pdf-btn pdf-btn-wide" id="pdf-zoom-lbl" title="Toggle Fit Width / 100%">Fit</button>
          <button type="button" class="pdf-btn" id="pdf-zoom-in" title="Zoom in">+</button>
          <button type="button" class="pdf-btn" id="pdf-rotate" title="Rotate 90°">↻</button>
          <button type="button" class="pdf-btn" id="pdf-invert" title="Night Reading Invert">◐</button>
        </div>
        <span class="pdf-sep"></span>
        <div class="pdf-tb-grp pdf-search-grp">
          <input type="text" class="pdf-search-inp" id="pdf-search-inp" placeholder="Find in PDF…" autocomplete="off">
          <span class="pdf-search-cnt" id="pdf-search-cnt"></span>
          <button type="button" class="pdf-btn" id="pdf-find-prev" title="Previous match">↑</button>
          <button type="button" class="pdf-btn" id="pdf-find-next" title="Next match">↓</button>
        </div>
        <div class="pdf-tb-spacer"></div>
        <div class="pdf-tb-grp pdf-tone-grp hide" id="pdf-tone-grp" role="group" aria-label="Reading Paper Tone">
          <button type="button" class="pdf-btn active" data-pdf-tone="normal" title="Original Paper">Light</button>
          <button type="button" class="pdf-btn" data-pdf-tone="sepia" title="Warm Sepia Reading Paper">Sepia</button>
          <button type="button" class="pdf-btn" data-pdf-tone="dark" title="Night Dark Reading Paper">Dark</button>
        </div>
        <div class="pdf-tb-grp">
          <button type="button" class="pdf-btn pdf-btn-wide" id="pdf-btn-read" title="Distraction-Free PDF Read Mode">${PIC.read}<span>Read Mode</span></button>
          <button type="button" class="pdf-btn" id="pdf-btn-fs" title="PDF Full Screen Mode" aria-label="PDF Full Screen">${PIC.fullscreen}</button>
        </div>
      </div>
      <div class="pdf-body">
        <aside class="pdf-sidebar hide" id="pdf-sidebar" aria-label="PDF Sections">
          <div class="pdf-sb-tabs">
            <button type="button" class="pdf-sb-tab active" data-psb="sections">Sections</button>
            <button type="button" class="pdf-sb-tab" data-psb="pages">Pages</button>
          </div>
          <div class="pdf-sb-list" id="pdf-sb-list"></div>
        </aside>
        <div class="pdf-scroll" id="pdf-scroll" tabindex="0">
          <div class="pdf-pages" id="pdf-pages"></div>
        </div>
      </div>
    `;

    dom = {
      btnSections: rootEl.querySelector('#pdf-btn-sections'),
      sidebar: rootEl.querySelector('#pdf-sidebar'),
      sbList: rootEl.querySelector('#pdf-sb-list'),
      prev: rootEl.querySelector('#pdf-prev'),
      next: rootEl.querySelector('#pdf-next'),
      pageInp: rootEl.querySelector('#pdf-page-inp'),
      pageTot: rootEl.querySelector('#pdf-page-tot'),
      zoomOut: rootEl.querySelector('#pdf-zoom-out'),
      zoomLbl: rootEl.querySelector('#pdf-zoom-lbl'),
      zoomIn: rootEl.querySelector('#pdf-zoom-in'),
      rotate: rootEl.querySelector('#pdf-rotate'),
      invert: rootEl.querySelector('#pdf-invert'),
      searchInp: rootEl.querySelector('#pdf-search-inp'),
      searchCnt: rootEl.querySelector('#pdf-search-cnt'),
      findPrev: rootEl.querySelector('#pdf-find-prev'),
      findNext: rootEl.querySelector('#pdf-find-next'),
      toneGroup: rootEl.querySelector('#pdf-tone-grp'),
      btnRead: rootEl.querySelector('#pdf-btn-read'),
      btnFs: rootEl.querySelector('#pdf-btn-fs'),
      scroll: rootEl.querySelector('#pdf-scroll'),
      pages: rootEl.querySelector('#pdf-pages')
    };

    dom.btnSections.addEventListener('click', () => setSectionsOpen(!sectionsOpen));
    dom.btnRead.addEventListener('click', () => setReadMode(!isReadMode));
    dom.btnFs.addEventListener('click', () => toggleFullScreen());

    rootEl.querySelectorAll('.pdf-sb-tab').forEach((b) => {
      b.addEventListener('click', () => {
        outlineTab = b.dataset.psb === 'pages' ? 'pages' : 'sections';
        rootEl.querySelectorAll('.pdf-sb-tab').forEach((x) => x.classList.toggle('active', x === b));
        renderSidebarList();
      });
    });

    rootEl.querySelectorAll('[data-pdf-tone]').forEach((b) => {
      b.addEventListener('click', () => {
        paperTone = b.dataset.pdfTone || 'normal';
        applyPaperTone();
      });
    });

    dom.prev.addEventListener('click', () => goToPage(currentPage - 1));
    dom.next.addEventListener('click', () => goToPage(currentPage + 1));
    dom.pageInp.addEventListener('change', () => goToPage(parseInt(dom.pageInp.value, 10) || 1));
    dom.pageInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); goToPage(parseInt(dom.pageInp.value, 10) || 1); }
    });
    dom.zoomOut.addEventListener('click', () => setZoom(Math.max(0.4, getEffectiveScale() - 0.15)));
    dom.zoomIn.addEventListener('click', () => setZoom(Math.min(3.5, getEffectiveScale() + 0.15)));
    dom.zoomLbl.addEventListener('click', () => {
      if (zoomMode === 'fit') { zoomMode = 'custom'; setZoom(1.0); }
      else {
        zoomMode = 'fit';
        const d1 = pageBaseDims.get(1);
        if (d1 && dom.scroll) {
          const pad = isReadMode ? 96 : 48;
          const maxW = isReadMode ? Math.min(dom.scroll.clientWidth - pad, 860) : dom.scroll.clientWidth - pad;
          const fitSc = Math.max(0.4, Math.min(2.6, Math.max(320, maxW) / d1.w));
          applySmoothZoom(fitSc, null, true);
        } else {
          rebuildPages();
        }
      }
    });
    dom.rotate.addEventListener('click', () => {
      rotation = (rotation + 90) % 360;
      rebuildPages();
    });
    dom.invert.addEventListener('click', () => {
      paperTone = paperTone === 'dark' ? 'normal' : 'dark';
      applyPaperTone();
    });

    let searchTimer = null;
    dom.searchInp.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => runPdfSearch(dom.searchInp.value), 240);
    });
    dom.searchInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        stepSearch(e.shiftKey ? -1 : 1);
      }
    });
    dom.findPrev.addEventListener('click', () => stepSearch(-1));
    dom.findNext.addEventListener('click', () => stepSearch(1));

    dom.scroll.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        // Smooth proportional zoom factor (zero DOM wipe, zero flicker!)
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        const next = Math.max(0.4, Math.min(3.5, getEffectiveScale() * factor));
        applySmoothZoom(next, e, false);
      }
    }, { passive: false });

    dom.scroll.addEventListener('scroll', syncVisiblePageNum, { passive: true });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isPdfFullScreen) {
        e.preventDefault();
        setFullScreen(false);
      }
    });
  }

  function renderSidebarList() {
    if (!dom.sbList) return;
    if (!currentPdfDoc) {
      dom.sbList.innerHTML = '<div class="pdf-sb-empty">Open a PDF to browse sections</div>';
      return;
    }
    if (outlineTab === 'pages') {
      const total = currentPdfDoc.numPages;
      const items = [];
      for (let i = 1; i <= total; i++) {
        items.push(`<button type="button" class="pdf-sb-item${i === currentPage ? ' active' : ''}" data-pdf-jump="${i}"><span class="pdf-sb-lbl">Page ${i}</span><span class="pdf-sb-pg">${i}</span></button>`);
      }
      dom.sbList.innerHTML = items.join('');
    } else {
      if (!outlineItems.length) {
        dom.sbList.innerHTML = '<div class="pdf-sb-empty">No embedded sections found.<br>Switch to <b>Pages</b> to jump directly.</div>';
      } else {
        dom.sbList.innerHTML = outlineItems
          .map((it) => {
            const pad = 10 + Math.min(3, it.depth || 0) * 12;
            const active = it.page === currentPage ? ' active' : '';
            return `<button type="button" class="pdf-sb-item${active}" style="padding-left:${pad}px" data-pdf-jump="${it.page}" title="${esc(it.title)}"><span class="pdf-sb-lbl">${esc(it.title)}</span><span class="pdf-sb-pg">p.${it.page}</span></button>`;
          })
          .join('');
      }
    }
    dom.sbList.querySelectorAll('[data-pdf-jump]').forEach((b) => {
      b.addEventListener('click', () => goToPage(Number(b.dataset.pdfJump)));
    });
  }

  function syncSidebarActivePage() {
    if (!dom.sbList) return;
    dom.sbList.querySelectorAll('[data-pdf-jump]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.pdfJump) === currentPage);
    });
  }

  async function resolveDestPage(doc, dest) {
    try {
      let arr = dest;
      if (typeof dest === 'string') arr = await doc.getDestination(dest);
      if (Array.isArray(arr) && arr[0]) {
        if (typeof arr[0] === 'number') return arr[0] + 1;
        const idx = await doc.getPageIndex(arr[0]);
        return idx + 1;
      }
    } catch {}
    return 1;
  }

  async function loadPdfSections(doc, seq) {
    outlineItems = [];
    try {
      const rawOutline = await doc.getOutline();
      if (seq !== renderSeq) return;
      if (Array.isArray(rawOutline) && rawOutline.length) {
        const walk = async (nodes, depth) => {
          for (const node of nodes) {
            if (seq !== renderSeq) return;
            const title = String(node.title || '').trim();
            if (title) {
              const page = await resolveDestPage(doc, node.dest);
              outlineItems.push({ title, page, depth });
            }
            if (Array.isArray(node.items) && node.items.length) {
              await walk(node.items, depth + 1);
            }
          }
        };
        await walk(rawOutline, 0);
      } else {
        // Smart fallback: extract first prominent heading / line per page (up to 35 pages) so EVERY PDF has Sections!
        const limit = Math.min(doc.numPages, 35);
        for (let p = 1; p <= limit; p++) {
          if (seq !== renderSeq) return;
          try {
            const page = await doc.getPage(p);
            const tc = await page.getTextContent();
            const firstLine = tc.items
              .map((it) => String(it.str || '').trim())
              .filter(Boolean)
              .slice(0, 6)
              .join(' ')
              .replace(/\s+/g, ' ')
              .slice(0, 56);
            outlineItems.push({ title: firstLine || `Page ${p}`, page: p, depth: 0 });
          } catch {
            outlineItems.push({ title: `Page ${p}`, page: p, depth: 0 });
          }
        }
      }
    } catch {}
    if (seq !== renderSeq) return;
    renderSidebarList();
  }

  function getEffectiveScale() {
    return zoomScale;
  }

  function applySmoothZoom(nextScale, wheelEvent = null, keepFitMode = false) {
    if (!currentPdfDoc || !pageCards.length || !dom.scroll) {
      zoomMode = keepFitMode ? 'fit' : 'custom';
      zoomScale = Math.max(0.4, Math.min(3.5, Number(nextScale) || 1.0));
      rebuildPages();
      return;
    }
    const prevScale = Math.max(0.1, zoomScale);
    const clamped = Math.max(0.4, Math.min(3.5, Math.round(Number(nextScale) * 1000) / 1000));
    zoomMode = keepFitMode ? 'fit' : 'custom';
    zoomScale = clamped;
    const ratio = clamped / prevScale;

    // Anchor scroll position smoothly around pointer (or viewport center) with zero jump!
    const rect = dom.scroll.getBoundingClientRect();
    const anchorY = wheelEvent ? (wheelEvent.clientY - rect.top) : dom.scroll.clientHeight * 0.35;
    const anchorX = wheelEvent ? (wheelEvent.clientX - rect.left) : dom.scroll.clientWidth * 0.5;
    const oldContentY = dom.scroll.scrollTop + anchorY;
    const oldContentX = dom.scroll.scrollLeft + anchorX;

    // Instant CSS scaling on existing rendered canvases — ZERO innerHTML clearing, ZERO white flash!
    const fallbackDim = pageBaseDims.get(1) || { w: 612, h: 792 };
    for (let i = 0; i < pageCards.length; i++) {
      const card = pageCards[i];
      const pNum = i + 1;
      const dim = pageBaseDims.get(pNum) || fallbackDim;
      const w = Math.max(1, Math.floor(dim.w * clamped));
      const h = Math.max(1, Math.floor(dim.h * clamped));
      card.style.minHeight = `${h}px`;
      const canvas = card.querySelector('canvas');
      if (canvas) {
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      card.dataset.staleScale = '1';
    }

    dom.scroll.scrollTop = Math.max(0, oldContentY * ratio - anchorY);
    dom.scroll.scrollLeft = Math.max(0, oldContentX * ratio - anchorX);
    if (dom.zoomLbl) {
      dom.zoomLbl.textContent = zoomMode === 'fit' ? `Fit (${Math.round(clamped * 100)}%)` : `${Math.round(clamped * 100)}%`;
    }

    // Debounce crisp offscreen HiDPI re-render ONLY for visible pages (atomic swap, zero flicker!)
    clearTimeout(zoomRenderTimer);
    const targetSeq = renderSeq;
    zoomRenderTimer = setTimeout(() => {
      if (!currentPdfDoc || targetSeq !== renderSeq || !dom.scroll) return;
      const viewTop = dom.scroll.scrollTop - 450;
      const viewBot = dom.scroll.scrollTop + dom.scroll.clientHeight + 450;
      for (let i = 0; i < pageCards.length; i++) {
        const card = pageCards[i];
        const top = card.offsetTop;
        const bot = top + card.offsetHeight;
        if (bot >= viewTop && top <= viewBot && card.dataset.staleScale === '1') {
          rerenderCardOffscreen(i + 1, card, targetSeq, clamped);
        }
      }
    }, 160);
  }

  function setZoom(nextScale) {
    applySmoothZoom(nextScale, null, false);
  }

  async function rerenderCardOffscreen(pageNum, card, seq, scale) {
    if (!currentPdfDoc || seq !== renderSeq) return;
    const token = String(++renderSeq * 0 + Date.now() + Math.random());
    card.dataset.rtok = token;
    try {
      const page = await currentPdfDoc.getPage(pageNum);
      if (seq !== renderSeq || card.dataset.rtok !== token) return;
      const baseVp = page.getViewport({ scale: 1, rotation });
      pageBaseDims.set(pageNum, { w: baseVp.width, h: baseVp.height });
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      const vp = page.getViewport({ scale, rotation });
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.floor(vp.width * dpr));
      off.height = Math.max(1, Math.floor(vp.height * dpr));
      off.style.width = `${Math.floor(vp.width)}px`;
      off.style.height = `${Math.floor(vp.height)}px`;
      const octx = off.getContext('2d', { alpha: false });
      octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      await page.render({ canvasContext: octx, viewport: vp }).promise;
      if (seq !== renderSeq || card.dataset.rtok !== token) return;
      // Atomic 1-frame swap — old sharp canvas stays visible until the new HiDPI canvas is 100% painted!
      const oldCanvas = card.querySelector('canvas');
      if (oldCanvas) card.replaceChild(off, oldCanvas);
      card.style.minHeight = `${Math.floor(vp.height)}px`;
      card.dataset.rendered = '1';
      delete card.dataset.staleScale;
      card.classList.remove('loading');
    } catch {}
  }

  function syncVisiblePageNum() {
    if (!dom.scroll || !pageCards.length) return;
    const mid = dom.scroll.scrollTop + dom.scroll.clientHeight * 0.35;
    let best = 1;
    for (let i = 0; i < pageCards.length; i++) {
      const card = pageCards[i];
      if (card.offsetTop <= mid) best = i + 1;
      else break;
    }
    if (best !== currentPage) {
      currentPage = best;
      if (dom.pageInp && document.activeElement !== dom.pageInp) dom.pageInp.value = String(currentPage);
      syncSidebarActivePage();
    }
    // If scrolling into a zoomed-stale page, sharpen it cleanly offscreen
    const curCard = pageCards[currentPage - 1];
    if (curCard && curCard.dataset.staleScale === '1') {
      rerenderCardOffscreen(currentPage, curCard, renderSeq, zoomScale);
    }
  }

  function goToPage(num) {
    if (!currentPdfDoc) return;
    const target = Math.max(1, Math.min(currentPdfDoc.numPages, Number(num) || 1));
    currentPage = target;
    if (dom.pageInp) dom.pageInp.value = String(target);
    syncSidebarActivePage();
    const card = pageCards[target - 1];
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      renderPageCard(target, card, renderSeq);
    }
  }

  async function renderPageCard(pageNum, card, seq) {
    if (!currentPdfDoc || seq !== renderSeq || card.dataset.rendered === '1' || card.dataset.rendering === '1') return;
    card.dataset.rendering = '1';
    try {
      const page = await currentPdfDoc.getPage(pageNum);
      if (seq !== renderSeq) return;
      const baseVp = page.getViewport({ scale: 1, rotation });
      pageBaseDims.set(pageNum, { w: baseVp.width, h: baseVp.height });
      let scale = zoomScale;
      if (zoomMode === 'fit' && dom.scroll) {
        const pad = isReadMode ? 96 : 48;
        const maxW = isReadMode ? Math.min(dom.scroll.clientWidth - pad, 860) : dom.scroll.clientWidth - pad;
        const availW = Math.max(320, maxW);
        scale = Math.max(0.4, Math.min(2.6, availW / baseVp.width));
        zoomScale = scale;
      }
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      const vp = page.getViewport({ scale, rotation });
      const canvas = card.querySelector('canvas');
      if (!canvas) return;
      canvas.width = Math.max(1, Math.floor(vp.width * dpr));
      canvas.height = Math.max(1, Math.floor(vp.height * dpr));
      canvas.style.width = `${Math.floor(vp.width)}px`;
      canvas.style.height = `${Math.floor(vp.height)}px`;
      card.style.minHeight = `${Math.floor(vp.height)}px`;
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      if (seq !== renderSeq) return;
      card.dataset.rendered = '1';
      card.classList.remove('loading');
      if (dom.zoomLbl) {
        dom.zoomLbl.textContent = zoomMode === 'fit' ? `Fit (${Math.round(scale * 100)}%)` : `${Math.round(scale * 100)}%`;
      }
    } catch {
      // ignore cancelled render
    } finally {
      delete card.dataset.rendering;
    }
  }

  async function rebuildPages() {
    if (!currentPdfDoc || !dom.pages) return;
    clearTimeout(zoomRenderTimer);
    renderSeq += 1;
    const seq = renderSeq;
    if (pageObs) { pageObs.disconnect(); pageObs = null; }
    dom.pages.innerHTML = '';
    pageCards = [];
    pageBaseDims = new Map();

    const total = currentPdfDoc.numPages;
    if (dom.pageTot) dom.pageTot.textContent = `/ ${total}`;
    if (dom.pageInp) { dom.pageInp.max = String(total); dom.pageInp.value = String(Math.min(currentPage, total)); }

    let estW = 680;
    let estH = 880;
    try {
      const p1 = await currentPdfDoc.getPage(1);
      const baseVp = p1.getViewport({ scale: 1, rotation });
      pageBaseDims.set(1, { w: baseVp.width, h: baseVp.height });
      let scale = zoomScale;
      if (zoomMode === 'fit' && dom.scroll) {
        const pad = isReadMode ? 96 : 48;
        const maxW = isReadMode ? Math.min(dom.scroll.clientWidth - pad, 860) : dom.scroll.clientWidth - pad;
        const availW = Math.max(320, maxW);
        scale = Math.max(0.4, Math.min(2.6, availW / baseVp.width));
        zoomScale = scale;
      }
      estW = Math.floor(baseVp.width * scale);
      estH = Math.floor(baseVp.height * scale);
      if (dom.zoomLbl) {
        dom.zoomLbl.textContent = zoomMode === 'fit' ? `Fit (${Math.round(scale * 100)}%)` : `${Math.round(scale * 100)}%`;
      }
    } catch {}

    if (seq !== renderSeq) return;

    const frag = document.createDocumentFragment();
    for (let i = 1; i <= total; i++) {
      const card = document.createElement('div');
      card.className = 'pdf-page-card loading';
      card.dataset.page = String(i);
      card.style.minHeight = `${estH}px`;
      card.innerHTML = `<canvas width="${estW}" height="${estH}" style="width:${estW}px;height:${estH}px"></canvas><span class="pdf-page-badge">${i}</span>`;
      frag.appendChild(card);
      pageCards.push(card);
    }
    dom.pages.appendChild(frag);
    applyPaperTone();

    pageObs = new IntersectionObserver(
      (entries) => {
        for (const ent of entries) {
          if (ent.isIntersecting) {
            const p = Number(ent.target.dataset.page);
            renderPageCard(p, ent.target, seq);
          }
        }
      },
      { root: dom.scroll, rootMargin: '500px 0px' }
    );
    pageCards.forEach((c) => pageObs.observe(c));
    const targetCard = pageCards[Math.max(0, Math.min(total - 1, currentPage - 1))];
    if (targetCard) renderPageCard(currentPage, targetCard, seq);
  }

  async function runPdfSearch(rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase();
    searchHits = [];
    searchIdx = -1;
    pageCards.forEach((c) => c.classList.remove('pdf-hit'));
    if (!q || !currentPdfDoc) {
      if (dom.searchCnt) dom.searchCnt.textContent = '';
      return;
    }
    if (dom.searchCnt) dom.searchCnt.textContent = '…';
    const seq = renderSeq;
    const total = currentPdfDoc.numPages;
    for (let p = 1; p <= total; p++) {
      if (seq !== renderSeq) return;
      let txt = textCache.get(p);
      if (txt === undefined) {
        try {
          const page = await currentPdfDoc.getPage(p);
          const tc = await page.getTextContent();
          txt = tc.items.map((it) => it.str || '').join(' ').toLowerCase();
          textCache.set(p, txt);
        } catch {
          txt = '';
        }
      }
      if (txt.includes(q)) searchHits.push(p);
    }
    if (!searchHits.length) {
      if (dom.searchCnt) dom.searchCnt.textContent = '0';
      return;
    }
    searchIdx = 0;
    highlightSearchHit();
  }

  function stepSearch(delta) {
    if (!searchHits.length) {
      if (dom.searchInp && dom.searchInp.value.trim()) runPdfSearch(dom.searchInp.value);
      return;
    }
    searchIdx = (searchIdx + delta + searchHits.length) % searchHits.length;
    highlightSearchHit();
  }

  function highlightSearchHit() {
    pageCards.forEach((c) => c.classList.remove('pdf-hit'));
    if (searchIdx < 0 || !searchHits[searchIdx]) return;
    const pageNum = searchHits[searchIdx];
    if (dom.searchCnt) dom.searchCnt.textContent = `${searchIdx + 1}/${searchHits.length} (p.${pageNum})`;
    const card = pageCards[pageNum - 1];
    if (card) card.classList.add('pdf-hit');
    goToPage(pageNum);
  }

  function init(el) {
    rootEl = el;
    ensureShell();
  }

  async function loadTab(tabId, { pdfBase64, bytes, filePath, title } = {}) {
    ensureShell();
    ensureWorker();
    currentTabId = tabId;
    currentFilePath = filePath || '';
    currentTitle = title || 'Document.pdf';
    currentPage = 1;
    rotation = 0;
    zoomMode = 'fit';
    searchHits = [];
    searchIdx = -1;
    outlineItems = [];
    textCache = new Map();
    if (dom.searchInp) dom.searchInp.value = '';
    if (dom.searchCnt) dom.searchCnt.textContent = '';

    let cached = cacheByTab.get(tabId);
    let dataBytes = bytes || (pdfBase64 ? base64ToUint8(pdfBase64) : null) || (cached && cached.bytes);

    if (!dataBytes && filePath && global.api && global.api.readBinaryBase64) {
      dom.pages.innerHTML = '<div class="pdf-status">Loading PDF…</div>';
      const res = await global.api.readBinaryBase64(filePath);
      if (res && res.ok && res.base64) {
        dataBytes = base64ToUint8(res.base64);
      } else {
        dom.pages.innerHTML = `<div class="pdf-status err">Could not open PDF: ${(res && res.error) || 'File unavailable'}</div>`;
        return;
      }
    }

    if (!dataBytes || !dataBytes.length) {
      dom.pages.innerHTML = '<div class="pdf-status">No PDF file loaded. Open a .pdf file via Ctrl+O, drag-and-drop, or Bookmarks.</div>';
      return;
    }

    cacheByTab.set(tabId, { bytes: dataBytes, filePath: currentFilePath, title: currentTitle });

    if (!global.pdfjsLib) {
      dom.pages.innerHTML = '<div class="pdf-status err">PDF engine failed to load.</div>';
      return;
    }

    dom.pages.innerHTML = '<div class="pdf-status">Rendering PDF…</div>';
    try {
      if (currentPdfDoc) {
        try { await currentPdfDoc.destroy(); } catch {}
        currentPdfDoc = null;
      }
      const copy = new Uint8Array(dataBytes.length);
      copy.set(dataBytes);
      const loadingTask = global.pdfjsLib.getDocument({ data: copy });
      currentPdfDoc = await loadingTask.promise;
      await rebuildPages();
      await loadPdfSections(currentPdfDoc, renderSeq);
    } catch (err) {
      dom.pages.innerHTML = `<div class="pdf-status err">Could not render PDF: ${(err && err.message) || 'Corrupt or unsupported PDF'}</div>`;
    }
  }

  function clearTab(tabId) {
    cacheByTab.delete(tabId);
  }

  function getStats() {
    return {
      pages: currentPdfDoc ? currentPdfDoc.numPages : 0,
      page: currentPage,
      sections: outlineItems.length
    };
  }

  Glyph.PdfViewer = {
    init,
    loadTab,
    clearTab,
    getStats,
    goToPage,
    setSectionsOpen,
    setReadMode,
    setFullScreen,
    toggleFullScreen
  };
})(window);
