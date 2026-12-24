'use strict';

/**
 * GlyphBook Mobile — Local IndexedDB Vault (PDFs & Bookmarked Docs/Photos) + Offline PDF Viewer
 *   - Sections / Outline drawer (PDF TOC + auto-headings + Page jump)
 *   - Distraction-Free Read Mode (Original / Warm Sepia / Night Dark paper tones)
 *   - Dedicated PDF Full Screen mode
 */
(function (global) {
  const GM = (global.GlyphMobile = global.GlyphMobile || {});

  const DB_NAME = 'glyphbook_mobile_vault_v1';
  const STORE = 'blobs';

  const PIC = {
    sections: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="3.5" y1="5.5" x2="16.5" y2="5.5"/><line x1="6.5" y1="10" x2="16.5" y2="10"/><line x1="6.5" y1="14.5" x2="14" y2="14.5"/><circle cx="3.8" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="3.8" cy="14.5" r="1" fill="currentColor" stroke="none"/></svg>',
    read: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 5.5c2.2-1 5-1 7.5 1 2.5-2 5.3-2 7.5-1v10c-2.2-1-5-1-7.5 1-2.5-2-5.3-2-7.5-1v-10z"/><line x1="10" y1="6.5" x2="10" y2="16.5"/></svg>',
    fullscreen: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5V4.5a1 1 0 0 1 1-1h3M12.5 3.5h3a1 1 0 0 1 1 1v3M16.5 12.5v3a1 1 0 0 1-1 1h-3M7.5 16.5h-3a1 1 0 0 1-1-1v-3"/></svg>',
    fullscreenExit: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 3.5v3a1 1 0 0 1-1 1h-3M16.5 7.5h-3a1 1 0 0 1-1-1v-3M12.5 16.5v-3a1 1 0 0 1 1-1h3M3.5 12.5h3a1 1 0 0 1 1 1v3"/></svg>'
  };

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      const req = global.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    });
  }

  async function putBlob(id, arrayBufferOrBlob) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(arrayBufferOrBlob, id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('Vault save failed'));
    });
  }

  async function getBlob(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error('Vault read failed'));
    });
  }

  async function deleteBlob(id) {
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch {
      return false;
    }
  }

  /* ---------- Offline Touch-Friendly PDF Viewer ---------- */
  function ensureWorker() {
    if (global.pdfjsLib && global.pdfjsLib.GlobalWorkerOptions && !global.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      global.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    }
  }

  async function mountPdfViewer(container, { blobId, bytes, title = 'Document.pdf', openSheet, onFullScreenChange }) {
    ensureWorker();
    let pdfDoc = null;
    let zoomMode = 'fit';
    let zoomScale = 1;
    let rotation = 0;
    let paperTone = 'normal'; // normal | sepia | dark
    let isReadMode = false;
    let isPdfFs = false;
    let outlineItems = [];
    let currentPage = 1;
    let renderSeq = 0;
    let pageCards = [];
    let obs = null;

    container.innerHTML = `
      <div class="mpdf-wrap" id="mpdf-wrap">
        <div class="mpdf-bar">
          <button type="button" class="mdraw-mini-btn" id="mpdf-sections" title="PDF Sections &amp; Pages" aria-label="Sections">${PIC.sections}</button>
          <span class="mpdf-page-lbl" id="mpdf-page">1 / …</span>
          <div style="flex:1"></div>
          <button type="button" class="mdraw-mini-btn" id="mpdf-zout" title="Zoom Out">−</button>
          <button type="button" class="mdraw-mini-btn" id="mpdf-zfit" title="Fit Width">Fit</button>
          <button type="button" class="mdraw-mini-btn" id="mpdf-zin" title="Zoom In">+</button>
          <button type="button" class="mdraw-mini-btn" id="mpdf-rot" title="Rotate 90°">↻</button>
          <button type="button" class="mdraw-mini-btn" id="mpdf-read" title="Read Mode" aria-label="Read Mode">${PIC.read}</button>
          <button type="button" class="mdraw-mini-btn" id="mpdf-fs" title="PDF Full Screen" aria-label="Full Screen">${PIC.fullscreen}</button>
        </div>
        <div class="mpdf-tone-bar hide" id="mpdf-tone-bar">
          <span style="font-size:11.5px;color:var(--fg-secondary);font-weight:600">Read Paper:</span>
          <button type="button" class="mdraw-mini-btn active" data-mtone="normal">Light</button>
          <button type="button" class="mdraw-mini-btn" data-mtone="sepia">Sepia</button>
          <button type="button" class="mdraw-mini-btn" data-mtone="dark">Dark</button>
        </div>
        <div class="mpdf-scroll" id="mpdf-scroll">
          <div class="mpdf-pages" id="mpdf-pages"><div class="mpdf-msg">Loading PDF…</div></div>
        </div>
      </div>
    `;

    const wrapEl = container.querySelector('#mpdf-wrap');
    const scrollEl = container.querySelector('#mpdf-scroll');
    const pagesEl = container.querySelector('#mpdf-pages');
    const pageLbl = container.querySelector('#mpdf-page');
    const zfitBtn = container.querySelector('#mpdf-zfit');
    const readBtn = container.querySelector('#mpdf-read');
    const toneBar = container.querySelector('#mpdf-tone-bar');
    const fsBtn = container.querySelector('#mpdf-fs');

    const applyTone = () => {
      pagesEl.classList.toggle('mpdf-invert', paperTone === 'dark');
      pagesEl.classList.toggle('mpdf-sepia', paperTone === 'sepia');
      container.querySelectorAll('[data-mtone]').forEach((b) => {
        b.classList.toggle('active', b.dataset.mtone === paperTone);
      });
    };

    const setPdfFs = (next, isAuto = false) => {
      isPdfFs = Boolean(next);
      document.body.classList.toggle('mob-pdf-fs', isPdfFs);
      fsBtn.classList.toggle('active', isPdfFs);
      fsBtn.innerHTML = isPdfFs ? PIC.fullscreenExit : PIC.fullscreen;
      if (typeof onFullScreenChange === 'function') onFullScreenChange(isPdfFs, Boolean(isAuto));
      if (zoomMode === 'fit' && pdfDoc) requestAnimationFrame(() => rebuild());
    };

    let rawData = bytes;
    if (!rawData && blobId) {
      const stored = await getBlob(blobId);
      if (stored instanceof Blob) rawData = new Uint8Array(await stored.arrayBuffer());
      else if (stored instanceof ArrayBuffer) rawData = new Uint8Array(stored);
      else if (stored instanceof Uint8Array) rawData = stored;
    }

    if (!rawData || !rawData.length) {
      pagesEl.innerHTML = '<div class="mpdf-msg">PDF file data not found on this device.</div>';
      return { destroy() {}, setFullScreen: setPdfFs, isFullScreen: () => isPdfFs };
    }
    if (!global.pdfjsLib) {
      pagesEl.innerHTML = '<div class="mpdf-msg">Offline PDF viewer engine failed to initialize.</div>';
      return { destroy() {}, setFullScreen: setPdfFs, isFullScreen: () => isPdfFs };
    }

    const goToPage = (num) => {
      if (!pdfDoc) return;
      const target = Math.max(1, Math.min(pdfDoc.numPages, Number(num) || 1));
      currentPage = target;
      pageLbl.textContent = `${target} / ${pdfDoc.numPages}`;
      const card = pageCards[target - 1];
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        renderCard(target, card, renderSeq);
      }
    };

    async function loadOutline(doc, seq) {
      outlineItems = [];
      try {
        const raw = await doc.getOutline();
        if (seq !== renderSeq) return;
        if (Array.isArray(raw) && raw.length) {
          const resolvePage = async (dest) => {
            try {
              let arr = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
              if (Array.isArray(arr) && arr[0]) {
                if (typeof arr[0] === 'number') return arr[0] + 1;
                return (await doc.getPageIndex(arr[0])) + 1;
              }
            } catch {}
            return 1;
          };
          const walk = async (nodes, depth) => {
            for (const n of nodes) {
              if (seq !== renderSeq) return;
              const t = String(n.title || '').trim();
              if (t) outlineItems.push({ title: t, page: await resolvePage(n.dest), depth });
              if (Array.isArray(n.items) && n.items.length) await walk(n.items, depth + 1);
            }
          };
          await walk(raw, 0);
        } else {
          const limit = Math.min(doc.numPages, 30);
          for (let p = 1; p <= limit; p++) {
            if (seq !== renderSeq) return;
            try {
              const pg = await doc.getPage(p);
              const tc = await pg.getTextContent();
              const line = tc.items.map((it) => String(it.str || '').trim()).filter(Boolean).slice(0, 5).join(' ').slice(0, 52);
              outlineItems.push({ title: line || `Page ${p}`, page: p, depth: 0 });
            } catch {
              outlineItems.push({ title: `Page ${p}`, page: p, depth: 0 });
            }
          }
        }
      } catch {}
    }

    async function renderCard(pNum, card, seq) {
      if (!pdfDoc || seq !== renderSeq || card.dataset.r === '1' || card.dataset.ing === '1') return;
      card.dataset.ing = '1';
      try {
        const page = await pdfDoc.getPage(pNum);
        if (seq !== renderSeq) return;
        const baseVp = page.getViewport({ scale: 1, rotation });
        let sc = zoomScale;
        if (zoomMode === 'fit') {
          const avail = Math.max(240, scrollEl.clientWidth - (isReadMode ? 28 : 16));
          sc = Math.max(0.35, Math.min(2.5, avail / baseVp.width));
          zoomScale = sc;
        }
        const dpr = Math.min(2, global.devicePixelRatio || 1);
        const vp = page.getViewport({ scale: sc, rotation });
        const canvas = card.querySelector('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width * dpr));
        canvas.height = Math.max(1, Math.floor(vp.height * dpr));
        canvas.style.width = `${Math.floor(vp.width)}px`;
        canvas.style.height = `${Math.floor(vp.height)}px`;
        card.style.minHeight = `${Math.floor(vp.height)}px`;
        const ctx = canvas.getContext('2d', { alpha: false });
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        if (seq !== renderSeq) return;
        card.dataset.r = '1';
        zfitBtn.textContent = zoomMode === 'fit' ? 'Fit' : `${Math.round(sc * 100)}%`;
      } catch {}
      delete card.dataset.ing;
    }

    async function rebuild() {
      if (!pdfDoc) return;
      renderSeq += 1;
      const seq = renderSeq;
      if (obs) { obs.disconnect(); obs = null; }
      pagesEl.innerHTML = '';
      pageCards = [];
      const total = pdfDoc.numPages;
      pageLbl.textContent = `${currentPage} / ${total}`;

      let estW = 320, estH = 440;
      try {
        const p1 = await pdfDoc.getPage(1);
        const bvp = p1.getViewport({ scale: 1, rotation });
        const avail = Math.max(240, scrollEl.clientWidth - (isReadMode ? 28 : 16));
        const sc = zoomMode === 'fit' ? Math.max(0.35, Math.min(2.5, avail / bvp.width)) : zoomScale;
        zoomScale = sc;
        estW = Math.floor(bvp.width * sc);
        estH = Math.floor(bvp.height * sc);
        zfitBtn.textContent = zoomMode === 'fit' ? 'Fit' : `${Math.round(sc * 100)}%`;
      } catch {}
      if (seq !== renderSeq) return;

      const frag = document.createDocumentFragment();
      for (let i = 1; i <= total; i++) {
        const card = document.createElement('div');
        card.className = 'mpdf-card';
        card.dataset.p = String(i);
        card.style.minHeight = `${estH}px`;
        card.innerHTML = `<canvas width="${estW}" height="${estH}" style="width:${estW}px;height:${estH}px"></canvas><span class="mpdf-pbadge">${i}</span>`;
        frag.appendChild(card);
        pageCards.push(card);
      }
      pagesEl.appendChild(frag);
      applyTone();
      obs = new IntersectionObserver(
        (entries) => {
          for (const ent of entries) {
            if (ent.isIntersecting) renderCard(Number(ent.target.dataset.p), ent.target, seq);
          }
        },
        { root: scrollEl, rootMargin: '400px 0px' }
      );
      pageCards.forEach((c) => obs.observe(c));
      if (pageCards[0]) renderCard(1, pageCards[0], seq);
    }

    scrollEl.addEventListener('scroll', () => {
      if (!pdfDoc || !pageCards.length) return;
      const mid = scrollEl.scrollTop + scrollEl.clientHeight * 0.35;
      let cur = 1;
      for (let i = 0; i < pageCards.length; i++) {
        if (pageCards[i].offsetTop <= mid) cur = i + 1;
        else break;
      }
      currentPage = cur;
      pageLbl.textContent = `${cur} / ${pdfDoc.numPages}`;
    }, { passive: true });

    container.querySelector('#mpdf-sections').addEventListener('click', () => {
      if (typeof openSheet !== 'function' || !pdfDoc) return;
      const listHtml = outlineItems.length
        ? outlineItems.map((it) => `
            <button type="button" class="mpdf-sec-row${it.page === currentPage ? ' active' : ''}" style="padding-left:${12 + Math.min(3, it.depth || 0) * 14}px" data-mpdf-jump="${it.page}">
              <span>${esc(it.title)}</span><span class="mpdf-sec-pg">p.${it.page}</span>
            </button>`).join('')
        : Array.from({ length: pdfDoc.numPages }, (_, i) => `
            <button type="button" class="mpdf-sec-row${i + 1 === currentPage ? ' active' : ''}" data-mpdf-jump="${i + 1}">
              <span>Page ${i + 1}</span><span class="mpdf-sec-pg">${i + 1}</span>
            </button>`).join('');
      openSheet({
        title: `Sections — ${title}`,
        bodyHtml: `<div class="msch-list">${listHtml}</div>`,
        onBind(body, close) {
          body.querySelectorAll('[data-mpdf-jump]').forEach((b) => {
            b.addEventListener('click', () => {
              close();
              goToPage(Number(b.dataset.mpdfJump));
            });
          });
        }
      });
    });

    container.querySelector('#mpdf-zout').addEventListener('click', () => { zoomMode = 'custom'; zoomScale = Math.max(0.35, zoomScale - 0.2); rebuild(); });
    container.querySelector('#mpdf-zin').addEventListener('click', () => { zoomMode = 'custom'; zoomScale = Math.min(3.5, zoomScale + 0.2); rebuild(); });
    zfitBtn.addEventListener('click', () => { zoomMode = 'fit'; rebuild(); });
    container.querySelector('#mpdf-rot').addEventListener('click', () => { rotation = (rotation + 90) % 360; rebuild(); });
    readBtn.addEventListener('click', () => {
      isReadMode = !isReadMode;
      readBtn.classList.toggle('active', isReadMode);
      wrapEl.classList.toggle('mpdf-read-mode', isReadMode);
      toneBar.classList.toggle('hide', !isReadMode);
      if (zoomMode === 'fit') rebuild();
    });
    container.querySelectorAll('[data-mtone]').forEach((b) => {
      b.addEventListener('click', () => {
        paperTone = b.dataset.mtone || 'normal';
        applyTone();
      });
    });
    fsBtn.addEventListener('click', () => setPdfFs(!isPdfFs));

    try {
      const copy = new Uint8Array(rawData.length);
      copy.set(rawData);
      pdfDoc = await global.pdfjsLib.getDocument({ data: copy }).promise;
      await rebuild();
      await loadOutline(pdfDoc, renderSeq);
    } catch (err) {
      pagesEl.innerHTML = `<div class="mpdf-msg">Could not open "${esc(title)}": ${(err && err.message) || 'Invalid PDF'}</div>`;
    }

    return {
      setFullScreen: setPdfFs,
      isFullScreen: () => isPdfFs,
      goToPage,
      destroy() {
        renderSeq += 1;
        if (isPdfFs) setPdfFs(false);
        if (obs) obs.disconnect();
        if (pdfDoc) { try { pdfDoc.destroy(); } catch {} }
      }
    };
  }

  GM.Vault = { putBlob, getBlob, deleteBlob };
  GM.PdfViewer = { mount: mountPdfViewer };
})(window);
