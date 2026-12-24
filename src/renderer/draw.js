'use strict';

/**
 * Glyph Vector Draw & Charts Studio (`type: 'draw'`, `.gdraw` + Rich Text embedded drawings)
 *
 * Pure vector SVG + JSON scene engine (NO image upload/embedding — compact & Live Sync ready!):
 *   - Select / Move / Resize / Duplicate / Delete / Undo / Redo
 *   - Freehand Pen drawing (smoothed SVG paths)
 *   - Type (scalable vector Text annotations)
 *   - Colors (stroke, fill, transparent fill, custom pickers, stroke widths)
 *   - Shapes: Rectangle, Circle/Ellipse, Diamond, Triangle, Line, Arrow
 *   - Charts / Bars / Graphs: Vertical Bar, Horizontal Bar, Line Graph, Area Graph, Pie, Donut
 *     with interactive Chart Data Editor (edit labels, values, title, colors, type live!)
 *   - Element-level merge (`mergeScenes`) for conflict-free Real-Time Live Sync!
 *   - Export standalone SVG / PNG, or embed editable SVG inside Rich Text (`#rt`)
 */

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const STROKE_SWATCHES = [
    '#3b82f6', '#6366f1', '#10b981', '#f59e0b',
    '#ef4444', '#ec4899', '#06b6d4', '#8b5cf6',
    '#f8fafc', '#1e293b'
  ];

  const FILL_SWATCHES = [
    'transparent', 'rgba(59,130,246,0.18)', 'rgba(99,102,241,0.18)', 'rgba(16,185,129,0.18)',
    'rgba(245,158,11,0.20)', 'rgba(239,68,68,0.18)', 'rgba(236,72,153,0.18)',
    '#ffffff', '#1e293b', '#fef08a'
  ];

  const CHART_DEFAULT_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6', '#ef4444', '#14b8a6'];

  const DIC = {
    select: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3.5l10 6.5-4.8 1.2-2.2 4.8L5 3.5z"/></svg>',
    pan: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3v7M7.5 4.5v5.5M12.5 4.5v5.5M15 7v5.5a4.5 4.5 0 0 1-9 0V8.5"/></svg>',
    pen: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M13.8 3.6a1.8 1.8 0 0 1 2.6 2.6L7.2 15.4 3.5 16.5l1.1-3.7 9.2-9.2z"/></svg>',
    pencil: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M14.2 3.2l2.6 2.6L6.8 15.8 3.2 16.8l1-3.6L14.2 3.2z"/><path d="M12.2 5.2l2.6 2.6M4.2 13.2l2.6 2.6"/></svg>',
    brush: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M15.8 3.5a2 2 0 0 1 0 2.8l-6.4 6.4-2.8-2.8 6.4-6.4a2 2 0 0 1 2.8 0z"/><path d="M6.6 10.5c-1.8.6-2.5 2.4-2.8 4.7 2.3-.3 4.1-1 4.7-2.8"/></svg>',
    highlighter: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 3.5l4 4-7.5 7.5-4.5.8.8-4.5L12.5 3.5z"/><path d="M3.5 17h13"/></svg>',
    eraser: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.5l4.5 4.5-6.8 6.8H5.5L3.2 13.5 12 4.5z"/><path d="M8.5 8l4.5 4.5M9.5 15.8h7"/></svg>',
    text: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4.5 5h11M10 5v10.5M7.5 15.5h5"/></svg>',
    rect: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3.5" y="5" width="13" height="10" rx="2"/></svg>',
    ellipse: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><ellipse cx="10" cy="10" rx="6.8" ry="5"/></svg>',
    diamond: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><polygon points="10,3.5 16.8,10 10,16.5 3.2,10"/></svg>',
    triangle: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><polygon points="10,4 16.5,15.5 3.5,15.5"/></svg>',
    line: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="4" y1="15.5" x2="16" y2="4.5"/></svg>',
    arrow: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="15.5" x2="15.5" y2="4.5"/><polyline points="9.5 4.5 15.5 4.5 15.5 10.5"/></svg>',
    chart: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 16.5h13"/><rect x="4.5" y="10" width="2.8" height="6.5" rx="0.8"/><rect x="8.6" y="5.5" width="2.8" height="11" rx="0.8"/><rect x="12.7" y="8" width="2.8" height="8.5" rx="0.8"/></svg>',
    dup: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="9.5" height="9.5" rx="1.8"/><path d="M13 7V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v6.5A1.5 1.5 0 0 0 5 13h2"/></svg>',
    trash: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="3.5 5.5 16.5 5.5"/><path d="M15 5.5l-.8 10.5a1.5 1.5 0 0 1-1.5 1.4H7.3a1.5 1.5 0 0 1-1.5-1.4L5 5.5"/><path d="M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5"/></svg>',
    clear: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 16.5h13"/><path d="M12.5 4.5l3 3-6.5 6.5H6l-.5-3L12.5 4.5z"/></svg>',
    download: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5v9M6.5 9.5L10 13l3.5-3.5M4 16h12"/></svg>',
    fullscreen: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5V4.5a1 1 0 0 1 1-1h3M12.5 3.5h3a1 1 0 0 1 1 1v3M16.5 12.5v3a1 1 0 0 1-1 1h-3M7.5 16.5h-3a1 1 0 0 1-1-1v-3"/></svg>',
    fullscreenExit: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 3.5v3a1 1 0 0 1-1 1h-3M16.5 7.5h-3a1 1 0 0 1-1-1v-3M12.5 16.5v-3a1 1 0 0 1 1-1h3M3.5 12.5h3a1 1 0 0 1 1 1v3"/></svg>'
  };

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function genElId() {
    return 'el_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function createDefaultScene(title = 'Untitled Drawing') {
    return {
      v: 1,
      kind: 'glyph-draw',
      title: String(title || 'Untitled Drawing').replace(/\.gdraw$/i, ''),
      width: 1120,
      height: 680,
      elements: [],
      deletedIds: {}
    };
  }

  function parseOrCreate(rawContent, fallbackTitle = 'Untitled Drawing') {
    if (rawContent && typeof rawContent === 'object' && Array.isArray(rawContent.elements)) {
      return normalizeScene(rawContent);
    }
    if (typeof rawContent === 'string' && rawContent.trim()) {
      try {
        const parsed = JSON.parse(rawContent);
        if (parsed && Array.isArray(parsed.elements)) return normalizeScene(parsed);
      } catch {}
    }
    return createDefaultScene(fallbackTitle);
  }

  function normalizeScene(sc) {
    const elements = Array.isArray(sc.elements)
      ? sc.elements.filter((e) => e && typeof e === 'object' && e.id && e.type).map((e) => ({ ...e }))
      : [];
    const deletedIds = sc.deletedIds && typeof sc.deletedIds === 'object' ? { ...sc.deletedIds } : {};
    return {
      v: 1,
      kind: 'glyph-draw',
      title: String(sc.title || 'Untitled Drawing'),
      width: Math.max(480, Math.min(2400, Number(sc.width) || 1120)),
      height: Math.max(320, Math.min(1800, Number(sc.height) || 680)),
      elements,
      deletedIds
    };
  }

  function serialize(scene) {
    return JSON.stringify(normalizeScene(scene || createDefaultScene()));
  }

  /**
   * Element-level CRDT-like merge for Live Sync so concurrent drawings / chart edits preserve both peers' work!
   */
  function mergeScenes(localScene, remoteScene) {
    const loc = normalizeScene(localScene || createDefaultScene());
    const rem = normalizeScene(remoteScene || createDefaultScene());
    const deletedIds = { ...loc.deletedIds };
    for (const [id, ts] of Object.entries(rem.deletedIds || {})) {
      if (!deletedIds[id] || Number(ts) > Number(deletedIds[id])) {
        deletedIds[id] = Number(ts) || Date.now();
      }
    }

    const byId = new Map();
    const order = [];
    for (const el of rem.elements) {
      byId.set(el.id, el);
      order.push(el.id);
    }
    for (const el of loc.elements) {
      const existing = byId.get(el.id);
      if (!existing) {
        byId.set(el.id, el);
        order.push(el.id);
      } else if ((Number(el.updatedAt) || 0) >= (Number(existing.updatedAt) || 0)) {
        byId.set(el.id, el);
      }
    }

    const mergedElements = [];
    for (const id of order) {
      const el = byId.get(id);
      if (!el) continue;
      const delTs = Number(deletedIds[id]) || 0;
      if (delTs > (Number(el.updatedAt) || 0)) continue;
      mergedElements.push(el);
    }

    return {
      v: 1,
      kind: 'glyph-draw',
      title: rem.title || loc.title,
      width: Math.max(loc.width, rem.width),
      height: Math.max(loc.height, rem.height),
      elements: mergedElements,
      deletedIds
    };
  }

  /* ---------- Pure Vector SVG Chart & Element Renderer ---------- */
  function buildSmoothPathD(points) {
    if (!Array.isArray(points) || !points.length) return '';
    if (points.length === 1) return `M ${points[0][0]} ${points[0][1]} l 0.1 0.1`;
    let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
    for (let i = 1; i < points.length - 1; i++) {
      const mx = ((points[i][0] + points[i + 1][0]) / 2).toFixed(1);
      const my = ((points[i][1] + points[i + 1][1]) / 2).toFixed(1);
      d += ` Q ${points[i][0].toFixed(1)} ${points[i][1].toFixed(1)} ${mx} ${my}`;
    }
    const last = points[points.length - 1];
    d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
    return d;
  }

  /** Pure-vector calligraphic variable-width brush ribbon polygon (tapers with velocity) */
  function buildBrushRibbonD(points, baseWidth) {
    if (!Array.isArray(points) || points.length < 2) return '';
    const left = [];
    const right = [];
    let prevR = baseWidth * 0.7;
    for (let i = 0; i < points.length; i++) {
      const prev = points[Math.max(0, i - 1)];
      const cur = points[i];
      const next = points[Math.min(points.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dy = next[1] - prev[1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const segDist = i > 0 ? Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) : 4;
      const speedFactor = Math.max(0.42, Math.min(1.45, 1.38 - segDist / 28));
      const endTaper = (i === 0 || i === points.length - 1) ? 0.55 : 1;
      const targetR = Math.max(0.9, baseWidth * 0.85 * speedFactor * endTaper);
      const r = prevR * 0.55 + targetR * 0.45;
      prevR = r;
      left.push([cur[0] + nx * r, cur[1] + ny * r]);
      right.push([cur[0] - nx * r, cur[1] - ny * r]);
    }
    let d = `M ${left[0][0].toFixed(1)} ${left[0][1].toFixed(1)}`;
    for (let i = 1; i < left.length; i++) d += ` L ${left[i][0].toFixed(1)} ${left[i][1].toFixed(1)}`;
    for (let i = right.length - 1; i >= 0; i--) d += ` L ${right[i][0].toFixed(1)} ${right[i][1].toFixed(1)}`;
    return d + ' Z';
  }

  function dashAttrFor(dash, sw) {
    if (dash === 'dashed') return ` stroke-dasharray="${Math.max(6, sw * 3.2).toFixed(1)} ${Math.max(4, sw * 2.1).toFixed(1)}"`;
    if (dash === 'dotted') return ` stroke-dasharray="${Math.max(1.2, sw * 0.7).toFixed(1)} ${Math.max(4, sw * 2.2).toFixed(1)}"`;
    return '';
  }

  function pointToSegDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 0.001) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function eraseAtPointInScene(sc, px, py, radius) {
    const next = [];
    let changed = false;
    const now = Date.now();
    for (const el of sc.elements) {
      if (el.type === 'path' && Array.isArray(el.points) && el.points.length) {
        const hitR = radius + (Number(el.sw) || 2.5) * 0.6;
        // Split path into surviving contiguous sub-strokes outside eraser circle
        let anyHit = false;
        const chunks = [];
        let curChunk = [];
        for (let i = 0; i < el.points.length; i++) {
          const [ptx, pty] = el.points[i];
          const prev = i > 0 ? el.points[i - 1] : null;
          const hit = Math.hypot(ptx - px, pty - py) <= hitR ||
            (prev && pointToSegDist(px, py, prev[0], prev[1], ptx, pty) <= hitR);
          if (hit) {
            anyHit = true;
            if (curChunk.length >= 2) chunks.push(curChunk);
            curChunk = [];
          } else {
            curChunk.push([ptx, pty]);
          }
        }
        if (curChunk.length >= 2) chunks.push(curChunk);
        if (!anyHit) {
          next.push(el);
        } else {
          changed = true;
          if (!chunks.length) {
            sc.deletedIds[el.id] = now;
          } else {
            // Keep first chunk on original id, create clean split ids for any remaining fragments
            next.push({ ...el, points: chunks[0], updatedAt: now });
            for (let ci = 1; ci < chunks.length; ci++) {
              next.push({ ...el, id: genElId(), points: chunks[ci], updatedAt: now });
            }
          }
        }
      } else {
        const b = getElementBounds(el);
        const pad = Math.max(4, radius);
        const inside = px >= b.x - pad && px <= b.x + b.w + pad && py >= b.y - pad && py <= b.y + b.h + pad;
        let hit = inside;
        if (inside && (el.type === 'line' || el.type === 'arrow')) {
          hit = pointToSegDist(px, py, el.x, el.y, el.x + el.w, el.y + el.h) <= radius + (Number(el.sw) || 3);
        }
        if (hit) {
          changed = true;
          sc.deletedIds[el.id] = now;
        } else {
          next.push(el);
        }
      }
    }
    if (changed) sc.elements = next;
    return changed;
  }

  function renderChartSvg(el, isDark) {
    const x = Number(el.x) || 0;
    const y = Number(el.y) || 0;
    const w = Math.max(180, Number(el.w) || 380);
    const h = Math.max(140, Number(el.h) || 240);
    const chartType = el.chartType || 'bar';
    const title = String(el.chartTitle || 'Chart');
    const labels = Array.isArray(el.labels) && el.labels.length ? el.labels : ['Q1', 'Q2', 'Q3', 'Q4'];
    const values = Array.isArray(el.values) && el.values.length ? el.values.map((n) => Number(n) || 0) : [28, 45, 36, 62];
    const colors = Array.isArray(el.colors) && el.colors.length ? el.colors : CHART_DEFAULT_COLORS;

    const cardBg = el.fill && el.fill !== 'transparent' ? el.fill : (isDark ? '#1c2233' : '#ffffff');
    const borderCol = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)';
    const textCol = isDark ? '#e6eaf4' : '#1e293b';
    const mutedCol = isDark ? '#94a3b8' : '#64748b';
    const gridCol = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';

    const parts = [
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${esc(cardBg)}" stroke="${esc(borderCol)}" stroke-width="1.2"/>`,
      `<text x="${x + 16}" y="${y + 26}" fill="${esc(textCol)}" font-size="13.5" font-weight="700" font-family="Inter,system-ui,sans-serif">${esc(title)}</text>`
    ];

    const count = Math.max(labels.length, values.length);
    const vals = Array.from({ length: count }, (_, i) => Number(values[i]) || 0);
    const lbls = Array.from({ length: count }, (_, i) => String(labels[i] ?? `Item ${i + 1}`));
    const maxVal = Math.max(1, ...vals.map((v) => Math.abs(v)));

    if (chartType === 'pie' || chartType === 'donut') {
      const total = vals.reduce((a, b) => a + Math.max(0, b), 0) || 1;
      const plotW = w * 0.56;
      const cx = x + 16 + plotW / 2;
      const cy = y + 36 + (h - 48) / 2;
      const r = Math.max(24, Math.min(plotW / 2 - 10, (h - 56) / 2));
      let angle = -Math.PI / 2;

      vals.forEach((v, i) => {
        const frac = Math.max(0, v) / total;
        const sweep = frac * Math.PI * 2;
        const col = colors[i % colors.length];
        if (frac >= 0.9999) {
          parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${esc(col)}"/>`);
        } else if (sweep > 0.001) {
          const x1 = cx + r * Math.cos(angle);
          const y1 = cy + r * Math.sin(angle);
          const x2 = cx + r * Math.cos(angle + sweep);
          const y2 = cy + r * Math.sin(angle + sweep);
          const large = sweep > Math.PI ? 1 : 0;
          parts.push(
            `<path d="M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${esc(col)}" stroke="${esc(cardBg)}" stroke-width="1.5"/>`
          );
        }
        angle += sweep;
      });
      if (chartType === 'donut') {
        parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 0.54).toFixed(1)}" fill="${esc(cardBg)}"/>`);
        parts.push(`<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="${esc(textCol)}" font-size="13" font-weight="700" font-family="Inter,system-ui,sans-serif">${esc(String(Math.round(total * 100) / 100))}</text>`);
      }

      // Legend on right
      const legX = x + plotW + 24;
      let legY = y + 48;
      vals.forEach((v, i) => {
        if (legY > y + h - 14) return;
        const col = colors[i % colors.length];
        const pct = Math.round((Math.max(0, v) / total) * 100);
        parts.push(`<rect x="${legX.toFixed(1)}" y="${(legY - 9).toFixed(1)}" width="10" height="10" rx="2.5" fill="${esc(col)}"/>`);
        parts.push(`<text x="${(legX + 16).toFixed(1)}" y="${legY.toFixed(1)}" fill="${esc(textCol)}" font-size="11" font-family="Inter,system-ui,sans-serif">${esc(lbls[i].slice(0, 14))} (${pct}%)</text>`);
        legY += 20;
      });
      return `<g data-el-id="${esc(el.id)}">${parts.join('')}</g>`;
    }

    if (chartType === 'hbar') {
      const padL = 72;
      const padR = 36;
      const padT = 42;
      const padB = 22;
      const plotW = Math.max(40, w - padL - padR);
      const plotH = Math.max(40, h - padT - padB);
      const rowH = plotH / Math.max(1, count);
      const barH = Math.max(10, Math.min(28, rowH * 0.62));

      for (let g = 0; g <= 4; g++) {
        const gx = x + padL + (plotW * g) / 4;
        parts.push(`<line x1="${gx.toFixed(1)}" y1="${y + padT}" x2="${gx.toFixed(1)}" y2="${y + padT + plotH}" stroke="${esc(gridCol)}" stroke-width="1"/>`);
      }
      vals.forEach((v, i) => {
        const bw = (Math.max(0, v) / maxVal) * plotW;
        const by = y + padT + i * rowH + (rowH - barH) / 2;
        const col = colors[i % colors.length];
        parts.push(`<text x="${x + padL - 8}" y="${(by + barH / 2 + 4).toFixed(1)}" text-anchor="end" fill="${esc(mutedCol)}" font-size="11" font-family="Inter,system-ui,sans-serif">${esc(lbls[i].slice(0, 10))}</text>`);
        parts.push(`<rect x="${x + padL}" y="${by.toFixed(1)}" width="${Math.max(2, bw).toFixed(1)}" height="${barH.toFixed(1)}" rx="4" fill="${esc(col)}"/>`);
        parts.push(`<text x="${(x + padL + bw + 6).toFixed(1)}" y="${(by + barH / 2 + 4).toFixed(1)}" fill="${esc(textCol)}" font-size="10.5" font-weight="600" font-family="Inter,system-ui,sans-serif">${esc(String(v))}</text>`);
      });
      return `<g data-el-id="${esc(el.id)}">${parts.join('')}</g>`;
    }

    // Vertical Bar, Line, or Area Graph
    const padL = 42;
    const padR = 18;
    const padT = 44;
    const padB = 34;
    const plotW = Math.max(50, w - padL - padR);
    const plotH = Math.max(50, h - padT - padB);

    // Horizontal grid lines + Y ticks
    for (let g = 0; g <= 4; g++) {
      const frac = g / 4;
      const gy = y + padT + plotH * (1 - frac);
      const tickVal = Math.round(maxVal * frac * 10) / 10;
      parts.push(`<line x1="${x + padL}" y1="${gy.toFixed(1)}" x2="${x + padL + plotW}" y2="${gy.toFixed(1)}" stroke="${esc(gridCol)}" stroke-width="1"/>`);
      parts.push(`<text x="${x + padL - 6}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" fill="${esc(mutedCol)}" font-size="10" font-family="Inter,system-ui,sans-serif">${esc(String(tickVal))}</text>`);
    }

    if (chartType === 'line' || chartType === 'area') {
      const lineColor = el.stroke || colors[0];
      const stepX = count > 1 ? plotW / (count - 1) : 0;
      const pts = vals.map((v, i) => [
        x + padL + (count > 1 ? i * stepX : plotW / 2),
        y + padT + plotH - (Math.max(0, v) / maxVal) * plotH
      ]);
      const polyStr = pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
      if (chartType === 'area' && pts.length >= 2) {
        const baseY = y + padT + plotH;
        const areaD = `M ${pts[0][0].toFixed(1)} ${baseY.toFixed(1)} ` + pts.map((p) => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') + ` L ${pts[pts.length - 1][0].toFixed(1)} ${baseY.toFixed(1)} Z`;
        parts.push(`<path d="${areaD}" fill="${esc(lineColor)}" fill-opacity="0.18"/>`);
      }
      parts.push(`<polyline points="${polyStr}" fill="none" stroke="${esc(lineColor)}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`);
      pts.forEach((p, i) => {
        parts.push(`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4.2" fill="${esc(lineColor)}" stroke="${esc(cardBg)}" stroke-width="1.8"/>`);
        parts.push(`<text x="${p[0].toFixed(1)}" y="${(p[1] - 8).toFixed(1)}" text-anchor="middle" fill="${esc(textCol)}" font-size="10.5" font-weight="600" font-family="Inter,system-ui,sans-serif">${esc(String(vals[i]))}</text>`);
        parts.push(`<text x="${p[0].toFixed(1)}" y="${(y + padT + plotH + 17).toFixed(1)}" text-anchor="middle" fill="${esc(mutedCol)}" font-size="10.5" font-family="Inter,system-ui,sans-serif">${esc(lbls[i].slice(0, 10))}</text>`);
      });
    } else {
      // Vertical Bar chart
      const slotW = plotW / Math.max(1, count);
      const barW = Math.max(10, Math.min(48, slotW * 0.6));
      vals.forEach((v, i) => {
        const bh = (Math.max(0, v) / maxVal) * plotH;
        const bx = x + padL + i * slotW + (slotW - barW) / 2;
        const by = y + padT + plotH - bh;
        const col = colors[i % colors.length];
        parts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, bh).toFixed(1)}" rx="5" fill="${esc(col)}"/>`);
        parts.push(`<text x="${(bx + barW / 2).toFixed(1)}" y="${(by - 6).toFixed(1)}" text-anchor="middle" fill="${esc(textCol)}" font-size="10.5" font-weight="600" font-family="Inter,system-ui,sans-serif">${esc(String(v))}</text>`);
        parts.push(`<text x="${(bx + barW / 2).toFixed(1)}" y="${(y + padT + plotH + 17).toFixed(1)}" text-anchor="middle" fill="${esc(mutedCol)}" font-size="10.5" font-family="Inter,system-ui,sans-serif">${esc(lbls[i].slice(0, 10))}</text>`);
      });
    }

    return `<g data-el-id="${esc(el.id)}">${parts.join('')}</g>`;
  }

  function renderElementSvg(el, isDark) {
    const stroke = el.stroke || '#3b82f6';
    const fill = el.fill || 'transparent';
    const sw = Number(el.sw) || 2.5;
    const opacity = el.opacity !== undefined ? Math.max(0.1, Math.min(1, Number(el.opacity))) : 1;
    const opAttr = opacity < 0.99 ? ` opacity="${opacity.toFixed(2)}"` : '';
    const dashAttr = dashAttrFor(el.dash, sw);
    const x = Number(el.x) || 0;
    const y = Number(el.y) || 0;
    const w = Number(el.w) || 0;
    const h = Number(el.h) || 0;
    const rx = Math.min(x, x + w);
    const ry = Math.min(y, y + h);
    const rw = Math.abs(w);
    const rh = Math.abs(h);

    switch (el.type) {
      case 'path': {
        const pts = el.points || [];
        const style = el.toolStyle || 'pen';
        if (style === 'brush' && pts.length >= 2 && !el.dash) {
          const ribbonD = buildBrushRibbonD(pts, sw);
          const brushOp = el.opacity !== undefined ? opacity : 0.92;
          return `<g data-el-id="${esc(el.id)}" opacity="${brushOp.toFixed(2)}"><path d="${ribbonD}" fill="${esc(stroke)}" stroke="none"/></g>`;
        }
        const d = buildSmoothPathD(pts);
        if (style === 'highlighter') {
          const hiOp = el.opacity !== undefined ? opacity : 0.36;
          const hiW = Math.max(12, sw * 3.4);
          return `<g data-el-id="${esc(el.id)}" opacity="${hiOp.toFixed(2)}"><path d="${d}" fill="none" stroke="${esc(stroke)}" stroke-width="${hiW.toFixed(1)}" stroke-linecap="square" stroke-linejoin="round"${dashAttr}/></g>`;
        }
        if (style === 'pencil') {
          const pOp = el.opacity !== undefined ? opacity : 0.78;
          const pW = Math.max(1.1, sw * 0.72);
          return `<g data-el-id="${esc(el.id)}" opacity="${pOp.toFixed(2)}"><path d="${d}" fill="none" stroke="${esc(stroke)}" stroke-width="${pW.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${el.dash ? (el.dash === 'dotted' ? '1.5 4' : '6 4') : '1.4 0.7'}"/><path d="${d}" fill="none" stroke="${esc(stroke)}" stroke-width="${(pW * 0.55).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" opacity="0.55" transform="translate(0.6,0.5)"/></g>`;
        }
        return `<g data-el-id="${esc(el.id)}"${opAttr}><path d="${d}" fill="none" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}/></g>`;
      }
      case 'rect':
        return `<g data-el-id="${esc(el.id)}"${opAttr}><rect x="${rx}" y="${ry}" width="${Math.max(2, rw)}" height="${Math.max(2, rh)}" rx="8" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}"${dashAttr}/></g>`;
      case 'ellipse':
        return `<g data-el-id="${esc(el.id)}"${opAttr}><ellipse cx="${rx + rw / 2}" cy="${ry + rh / 2}" rx="${Math.max(2, rw / 2)}" ry="${Math.max(2, rh / 2)}" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}"${dashAttr}/></g>`;
      case 'diamond': {
        const cx = rx + rw / 2;
        const cy = ry + rh / 2;
        const pts = `${cx},${ry} ${rx + rw},${cy} ${cx},${ry + rh} ${rx},${cy}`;
        return `<g data-el-id="${esc(el.id)}"${opAttr}><polygon points="${pts}" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linejoin="round"${dashAttr}/></g>`;
      }
      case 'triangle': {
        const pts = `${rx + rw / 2},${ry} ${rx + rw},${ry + rh} ${rx},${ry + rh}`;
        return `<g data-el-id="${esc(el.id)}"${opAttr}><polygon points="${pts}" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linejoin="round"${dashAttr}/></g>`;
      }
      case 'line':
        return `<g data-el-id="${esc(el.id)}"${opAttr}><line x1="${x}" y1="${y}" x2="${x + w}" y2="${y + h}" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linecap="round"${dashAttr}/></g>`;
      case 'arrow': {
        const x2 = x + w;
        const y2 = y + h;
        const ang = Math.atan2(y2 - y, x2 - x);
        const head = Math.max(10, sw * 4.2);
        const a1x = x2 - head * Math.cos(ang - Math.PI / 6);
        const a1y = y2 - head * Math.sin(ang - Math.PI / 6);
        const a2x = x2 - head * Math.cos(ang + Math.PI / 6);
        const a2y = y2 - head * Math.sin(ang + Math.PI / 6);
        return `<g data-el-id="${esc(el.id)}"${opAttr}><line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linecap="round"${dashAttr}/><polyline points="${a1x.toFixed(1)},${a1y.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${a2x.toFixed(1)},${a2y.toFixed(1)}" fill="none" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
      }
      case 'text': {
        const fs = Math.max(11, Math.min(72, Number(el.fontSize) || 18));
        const lines = String(el.text || 'Text').split('\n');
        const tspans = lines
          .map((ln, idx) => `<tspan x="${x}" dy="${idx === 0 ? 0 : Math.round(fs * 1.32)}">${esc(ln || ' ')}</tspan>`)
          .join('');
        return `<g data-el-id="${esc(el.id)}"><text x="${x}" y="${y + fs}" fill="${esc(stroke)}" font-size="${fs}" font-weight="${el.bold ? '700' : '500'}" font-family="Inter,system-ui,sans-serif">${tspans}</text></g>`;
      }
      case 'chart':
        return renderChartSvg(el, isDark);
      default:
        return '';
    }
  }

  function getElementBounds(el) {
    if (el.type === 'path') {
      const pts = el.points || [];
      if (!pts.length) return { x: 0, y: 0, w: 10, h: 10 };
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [px, py] of pts) {
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
      return { x: minX - 4, y: minY - 4, w: Math.max(12, maxX - minX + 8), h: Math.max(12, maxY - minY + 8) };
    }
    if (el.type === 'text') {
      const fs = Math.max(11, Number(el.fontSize) || 18);
      const lines = String(el.text || 'Text').split('\n');
      const maxChars = Math.max(3, ...lines.map((l) => l.length));
      return { x: el.x - 4, y: el.y, w: Math.max(40, maxChars * fs * 0.62 + 12), h: Math.max(fs * 1.4, lines.length * fs * 1.32 + 8) };
    }
    const rx = Math.min(el.x, el.x + el.w);
    const ry = Math.min(el.y, el.y + el.h);
    return { x: rx, y: ry, w: Math.max(12, Math.abs(el.w)), h: Math.max(12, Math.abs(el.h)) };
  }

  function sceneToStandaloneSvg(scene, { isDark = false, tightCrop = true } = {}) {
    const sc = normalizeScene(scene);
    let vx = 0, vy = 0, vw = sc.width, vh = sc.height;
    if (tightCrop && sc.elements.length) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const el of sc.elements) {
        const b = getElementBounds(el);
        if (b.x < minX) minX = b.x;
        if (b.y < minY) minY = b.y;
        if (b.x + b.w > maxX) maxX = b.x + b.w;
        if (b.y + b.h > maxY) maxY = b.y + b.h;
      }
      const pad = 24;
      vx = Math.max(0, Math.floor(minX - pad));
      vy = Math.max(0, Math.floor(minY - pad));
      vw = Math.max(180, Math.ceil(maxX - minX + pad * 2));
      vh = Math.max(120, Math.ceil(maxY - minY + pad * 2));
    }
    const body = sc.elements.map((el) => renderElementSvg(el, isDark)).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}" style="max-width:100%;height:auto;display:block">${body}</svg>`;
  }

  /* ---------- Interactive Chart Data Editor Modal ---------- */
  function openChartEditorModal(chartEl, onSave) {
    const existing = document.getElementById('draw-chart-modal');
    if (existing) existing.remove();

    const rows = (chartEl.labels || ['Q1', 'Q2', 'Q3', 'Q4']).map((lbl, i) => ({
      label: String(lbl),
      value: Number((chartEl.values || [])[i]) || 0,
      color: (chartEl.colors || CHART_DEFAULT_COLORS)[i % CHART_DEFAULT_COLORS.length]
    }));
    let chartType = chartEl.chartType || 'bar';

    const bd = document.createElement('div');
    bd.id = 'draw-chart-modal';
    bd.className = 'modal-backdrop';
    bd.innerHTML = `
      <div class="modal-card draw-chart-card" role="dialog" aria-modal="true" aria-label="Edit Chart Data">
        <div class="modal-header">
          <h3>Edit Chart / Graph Data</h3>
          <button type="button" class="icon-btn" id="dc-close">${(Glyph.Icons && Glyph.Icons.closeLg) || '✕'}</button>
        </div>
        <div class="dc-body">
          <div class="dc-row">
            <label class="sec-field" style="flex:1">
              <span>Chart Title</span>
              <input type="text" id="dc-title" class="sec-input" value="${esc(chartEl.chartTitle || 'Chart')}">
            </label>
            <label class="sec-field" style="width:170px">
              <span>Chart Type</span>
              <select id="dc-type" class="sec-input">
                <option value="bar"${chartType === 'bar' ? ' selected' : ''}>Bar Chart (Vertical)</option>
                <option value="hbar"${chartType === 'hbar' ? ' selected' : ''}>Bar Chart (Horizontal)</option>
                <option value="line"${chartType === 'line' ? ' selected' : ''}>Line Graph</option>
                <option value="area"${chartType === 'area' ? ' selected' : ''}>Area Graph</option>
                <option value="pie"${chartType === 'pie' ? ' selected' : ''}>Pie Chart</option>
                <option value="donut"${chartType === 'donut' ? ' selected' : ''}>Donut Chart</option>
              </select>
            </label>
          </div>

          <div class="dc-table-head">
            <span>Label</span><span>Value</span><span>Color</span><span></span>
          </div>
          <div id="dc-rows" class="dc-rows"></div>
          <button type="button" class="btn-secondary util-mini-btn" id="dc-add-row" style="margin-top:8px">+ Add Data Point</button>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" id="dc-cancel">Cancel</button>
          <button type="button" class="btn-primary" id="dc-save">Apply Chart</button>
        </div>
      </div>
    `;

    const close = () => bd.remove();
    bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
    document.body.appendChild(bd);

    const dcTypeSel = bd.querySelector('#dc-type');
    if (dcTypeSel && Glyph.UI && typeof Glyph.UI.upgradeSelect === 'function') {
      Glyph.UI.upgradeSelect(dcTypeSel, { btnClass: 'glyph-select-modal-full', minWidth: 185, preventFocusSteal: false });
    }

    const rowsEl = bd.querySelector('#dc-rows');
    const paintRows = () => {
      rowsEl.innerHTML = rows
        .map(
          (r, i) => `
          <div class="dc-data-row" data-di="${i}">
            <input type="text" class="sec-input dc-lbl" value="${esc(r.label)}" placeholder="Label">
            <input type="number" step="any" class="sec-input dc-val" value="${r.value}">
            <input type="color" class="dc-col" value="${esc(r.color)}">
            <button type="button" class="icon-btn dc-del" title="Remove">×</button>
          </div>`
        )
        .join('');
    };
    paintRows();

    rowsEl.addEventListener('input', (e) => {
      const row = e.target.closest('[data-di]');
      if (!row) return;
      const idx = Number(row.dataset.di);
      if (e.target.classList.contains('dc-lbl')) rows[idx].label = e.target.value;
      else if (e.target.classList.contains('dc-val')) rows[idx].value = parseFloat(e.target.value) || 0;
      else if (e.target.classList.contains('dc-col')) rows[idx].color = e.target.value;
    });
    rowsEl.addEventListener('click', (e) => {
      const del = e.target.closest('.dc-del');
      if (!del || rows.length <= 1) return;
      const idx = Number(del.closest('[data-di]').dataset.di);
      rows.splice(idx, 1);
      paintRows();
    });

    bd.querySelector('#dc-add-row').addEventListener('click', () => {
      rows.push({
        label: `Item ${rows.length + 1}`,
        value: Math.round(20 + Math.random() * 50),
        color: CHART_DEFAULT_COLORS[rows.length % CHART_DEFAULT_COLORS.length]
      });
      paintRows();
    });

    bd.querySelector('#dc-close').addEventListener('click', close);
    bd.querySelector('#dc-cancel').addEventListener('click', close);
    bd.querySelector('#dc-save').addEventListener('click', () => {
      const updated = {
        ...chartEl,
        chartTitle: bd.querySelector('#dc-title').value.trim() || 'Chart',
        chartType: bd.querySelector('#dc-type').value,
        labels: rows.map((r) => r.label || 'Item'),
        values: rows.map((r) => Number(r.value) || 0),
        colors: rows.map((r) => r.color || CHART_DEFAULT_COLORS[0]),
        updatedAt: Date.now()
      };
      close();
      onSave(updated);
    });
  }

  /* ---------- Reusable Studio Instance Factory (Powers BOTH Dedicated Tab & Rich Text Modal!) ---------- */
  function createStudioInstance(container, { isEmbedded = false, onSceneChange, onOpenShare, onToast } = {}) {
    let scene = createDefaultScene();
    let tool = 'pen'; // select | pan | pen | pencil | brush | highlighter | eraser | text | rect | ellipse | diamond | triangle | line | arrow
    let strokeColor = '#3b82f6';
    let fillColor = 'transparent';
    let strokeWidth = 3;
    let strokeDash = 'solid'; // solid | dashed | dotted
    let strokeOpacity = 1;
    let zoom = 1;
    let panX = 0;
    let panY = 0;
    let isPadFullScreen = false;
    let eraserCursor = null; // { x, y }
    let spacePanning = false;
    let fontSize = 18;
    let selectedId = null;
    let isReadOnly = false;
    let undoStack = [];
    let redoStack = [];
    let activeDrag = null; // { mode: 'draw'|'move'|'resize'|'erase'|'pan', ... }

    const isDarkTheme = () => document.documentElement.dataset.theme === 'dark';

    function pushUndo() {
      undoStack.push(serialize(scene));
      if (undoStack.length > 50) undoStack.shift();
      redoStack.length = 0;
    }

    function notifyChanged() {
      if (typeof onSceneChange === 'function') {
        onSceneChange(serialize(scene), scene);
      }
    }

    function undo() {
      if (isReadOnly || !undoStack.length) return false;
      redoStack.push(serialize(scene));
      scene = parseOrCreate(undoStack.pop());
      selectedId = null;
      renderCanvas();
      notifyChanged();
      return true;
    }

    function redo() {
      if (isReadOnly || !redoStack.length) return false;
      undoStack.push(serialize(scene));
      scene = parseOrCreate(redoStack.pop());
      selectedId = null;
      renderCanvas();
      notifyChanged();
      return true;
    }

    function insertChart(chartType) {
      if (isReadOnly) return;
      pushUndo();
      const offset = (scene.elements.filter((e) => e.type === 'chart').length % 5) * 28;
      const titles = {
        bar: 'Bar Chart',
        hbar: 'Horizontal Bar',
        line: 'Line Graph',
        area: 'Area Graph',
        pie: 'Pie Chart',
        donut: 'Donut Chart'
      };
      const el = {
        id: genElId(),
        type: 'chart',
        chartType,
        chartTitle: titles[chartType] || 'Chart',
        x: 70 + offset,
        y: 60 + offset,
        w: 400,
        h: 250,
        stroke: strokeColor,
        fill: 'transparent',
        labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May'],
        values: [32, 54, 41, 68, 59],
        colors: CHART_DEFAULT_COLORS.slice(0, 5),
        updatedAt: Date.now()
      };
      scene.elements.push(el);
      selectedId = el.id;
      tool = 'select';
      syncToolbarState();
      renderCanvas();
      notifyChanged();
    }

    function deleteSelected() {
      if (isReadOnly || !selectedId) return;
      const idx = scene.elements.findIndex((e) => e.id === selectedId);
      if (idx < 0) return;
      pushUndo();
      scene.deletedIds[selectedId] = Date.now();
      scene.elements.splice(idx, 1);
      selectedId = null;
      syncToolbarState();
      renderCanvas();
      notifyChanged();
    }

    function duplicateSelected() {
      if (isReadOnly || !selectedId) return;
      const src = scene.elements.find((e) => e.id === selectedId);
      if (!src) return;
      pushUndo();
      const copy = JSON.parse(JSON.stringify(src));
      copy.id = genElId();
      copy.updatedAt = Date.now();
      if (copy.type === 'path' && Array.isArray(copy.points)) {
        copy.points = copy.points.map(([px, py]) => [px + 22, py + 22]);
      } else {
        copy.x = (Number(copy.x) || 0) + 22;
        copy.y = (Number(copy.y) || 0) + 22;
      }
      scene.elements.push(copy);
      selectedId = copy.id;
      renderCanvas();
      notifyChanged();
    }

    function editTextInline(el) {
      if (isReadOnly || !el || el.type !== 'text') return;
      const stage = container.querySelector('.draw-stage');
      const svg = container.querySelector('.draw-svg');
      if (!stage || !svg) return;
      stage.querySelectorAll('.draw-text-overlay').forEach((n) => n.remove());

      const rect = svg.getBoundingClientRect();
      const scaleX = rect.width / scene.width;
      const scaleY = rect.height / scene.height;

      const ta = document.createElement('textarea');
      ta.className = 'draw-text-overlay';
      ta.value = el.text || '';
      ta.style.left = `${Math.max(8, el.x * scaleX)}px`;
      ta.style.top = `${Math.max(8, el.y * scaleY)}px`;
      ta.style.color = el.stroke || strokeColor;
      ta.style.fontSize = `${Math.max(12, Math.round((el.fontSize || 18) * scaleY))}px`;
      stage.appendChild(ta);
      ta.focus();
      ta.select();

      const finish = () => {
        const val = ta.value;
        ta.remove();
        if (!val.trim()) {
          scene.deletedIds[el.id] = Date.now();
          scene.elements = scene.elements.filter((x) => x.id !== el.id);
          selectedId = null;
        } else if (val !== el.text) {
          el.text = val;
          el.updatedAt = Date.now();
        }
        renderCanvas();
        notifyChanged();
      };
      ta.addEventListener('blur', finish);
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
          e.preventDefault();
          ta.blur();
        }
      });
    }

    function setPadFullScreen(enabled, skipNative = false) {
      if (isEmbedded) return;
      isPadFullScreen = Boolean(enabled);
      document.body.classList.toggle('draw-pad-fullscreen', isPadFullScreen);
      const fsBtn = container.querySelector('#draw-btn-fs');
      if (fsBtn) {
        fsBtn.classList.toggle('active', isPadFullScreen);
        fsBtn.innerHTML = isPadFullScreen ? DIC.fullscreenExit : DIC.fullscreen;
        fsBtn.title = isPadFullScreen ? 'Exit Full Screen Pad (Esc)' : 'Full Screen Draw Pad';
      }
      if (!skipNative) {
        if (global.api && typeof global.api.setFullScreen === 'function') {
          global.api.setFullScreen(isPadFullScreen).catch(() => {});
        } else if (isPadFullScreen && document.documentElement.requestFullscreen && !document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else if (!isPadFullScreen && document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      }
    }

    function buildShell() {
      container.innerHTML = `
        <div class="draw-toolbar">
          <div class="draw-tb-grp" role="group" aria-label="Draw Tools">
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="select" title="Select, Move &amp; Resize (V)" aria-label="Select">${DIC.select}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="pan" title="Pan Canvas (H or hold Space + Left Drag)" aria-label="Pan">${DIC.pan}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn active" data-tool="pen" title="Pen — Smooth Solid Ink (P)" aria-label="Pen">${DIC.pen}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="pencil" title="Pencil — Fine Graphite Sketch" aria-label="Pencil">${DIC.pencil}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="brush" title="Brush — Calligraphic Variable Width (B)" aria-label="Brush">${DIC.brush}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="highlighter" title="Highlighter Marker" aria-label="Highlighter">${DIC.highlighter}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="eraser" title="Eraser (E) — Drag over strokes or shapes" aria-label="Eraser">${DIC.eraser}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="text" title="Type Text (T)" aria-label="Text">${DIC.text}</button>
          </div>
          <span class="draw-sep"></span>
          <div class="draw-tb-grp" role="group" aria-label="Shapes">
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="rect" title="Rectangle" aria-label="Rectangle">${DIC.rect}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="ellipse" title="Circle / Ellipse" aria-label="Ellipse">${DIC.ellipse}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="diamond" title="Diamond" aria-label="Diamond">${DIC.diamond}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="triangle" title="Triangle" aria-label="Triangle">${DIC.triangle}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="line" title="Straight Line" aria-label="Line">${DIC.line}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" data-tool="arrow" title="Arrow" aria-label="Arrow">${DIC.arrow}</button>
          </div>
          <span class="draw-sep"></span>
          <div class="draw-tb-grp" role="group" aria-label="Charts and Graphs">
            <button type="button" class="draw-tool-btn draw-icon-btn chart-btn" id="draw-btn-charts" title="Insert Bar, Line, Area, or Pie Chart" aria-label="Charts">${DIC.chart}</button>
            <button type="button" class="draw-tool-btn hide" id="draw-btn-edit-chart" title="Edit Selected Chart Data">Edit Data…</button>
          </div>
          <span class="draw-sep"></span>
          <div class="draw-tb-grp">
            <label class="draw-color-lbl" title="Stroke / Text Color">
              <input type="color" id="draw-stroke-pick" value="${strokeColor}">
            </label>
            <div class="draw-mini-swatches" id="draw-stroke-swatches">
              ${STROKE_SWATCHES.slice(0, 6).map((c) => `<button type="button" class="draw-sw" data-sw-stroke="${c}" style="background:${c}" title="${c}"></button>`).join('')}
            </div>
            <label class="draw-color-lbl" title="Shape Fill Color">
              <button type="button" class="draw-fill-none active" id="draw-fill-none" title="Transparent Fill">∅</button>
              <input type="color" id="draw-fill-pick" value="#3b82f6">
            </label>
            <select id="draw-sw-select" class="draw-select" title="Stroke / Eraser Size">
              <option value="1.5">1.5px</option>
              <option value="3" selected>3px</option>
              <option value="5">5px</option>
              <option value="8">8px</option>
              <option value="14">14px</option>
              <option value="22">22px</option>
            </select>
            <select id="draw-dash-select" class="draw-select" title="Stroke Style">
              <option value="solid" selected>Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
            <label class="draw-color-lbl" title="Opacity">
              <span id="draw-op-lbl">100%</span>
              <input type="range" id="draw-op-range" min="15" max="100" value="100" style="width:52px;accent-color:var(--accent)">
            </label>
          </div>
          <span class="draw-sep"></span>
          <div class="draw-tb-grp" role="group" aria-label="Zoom">
            <button type="button" class="draw-tool-btn" id="draw-zoom-out" title="Zoom Out (Ctrl+Wheel)">−</button>
            <button type="button" class="draw-tool-btn" id="draw-zoom-reset" title="Reset Zoom &amp; Center View">100%</button>
            <button type="button" class="draw-tool-btn" id="draw-zoom-in" title="Zoom In (Ctrl+Wheel)">+</button>
          </div>
          <div class="draw-spacer"></div>
          <div class="draw-tb-grp">
            <button type="button" class="draw-tool-btn draw-icon-btn hide" id="draw-btn-dup" title="Duplicate Selected" aria-label="Duplicate">${DIC.dup}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn danger hide" id="draw-btn-del" title="Delete Selected (Del)" aria-label="Delete">${DIC.trash}</button>
            <button type="button" class="draw-tool-btn draw-icon-btn" id="draw-btn-clear" title="Clear Canvas" aria-label="Clear Canvas">${DIC.clear}</button>
            ${!isEmbedded ? `<button type="button" class="draw-tool-btn draw-icon-btn" id="draw-btn-export" title="Export Vector SVG" aria-label="Export SVG">${DIC.download}</button>` : ''}
            ${!isEmbedded ? `<button type="button" class="draw-tool-btn draw-icon-btn" id="draw-btn-fs" title="Full Screen Draw Pad" aria-label="Full Screen Draw Pad">${DIC.fullscreen}</button>` : ''}
          </div>
        </div>
        <div class="draw-canvas-scroll">
          <div class="draw-stage">
            <svg class="draw-svg" viewBox="0 0 ${scene.width} ${scene.height}" width="${scene.width}" height="${scene.height}"></svg>
          </div>
        </div>
      `;
      const drawSwSel = container.querySelector('#draw-sw-select');
      if (drawSwSel && Glyph.UI && typeof Glyph.UI.upgradeSelect === 'function') {
        Glyph.UI.upgradeSelect(drawSwSel, { btnClass: 'glyph-select-size', minWidth: 82 });
      }
      const drawDashSel = container.querySelector('#draw-dash-select');
      if (drawDashSel && Glyph.UI && typeof Glyph.UI.upgradeSelect === 'function') {
        Glyph.UI.upgradeSelect(drawDashSel, { btnClass: 'glyph-select-size', minWidth: 88 });
      }
      bindEvents();
      syncToolbarState();
      renderCanvas();
    }

    function syncToolbarState() {
      container.querySelectorAll('[data-tool]').forEach((b) => {
        b.classList.toggle('active', b.dataset.tool === tool);
      });
      const selEl = selectedId ? scene.elements.find((e) => e.id === selectedId) : null;
      container.querySelector('#draw-btn-del')?.classList.toggle('hide', !selEl);
      container.querySelector('#draw-btn-dup')?.classList.toggle('hide', !selEl);
      container.querySelector('#draw-btn-edit-chart')?.classList.toggle('hide', !(selEl && selEl.type === 'chart'));
      const svg = container.querySelector('.draw-svg');
      if (svg) svg.dataset.tool = tool;
    }

    function applyPanTransform() {
      const stage = container.querySelector('.draw-stage');
      if (stage) {
        stage.style.transform = panX || panY ? `translate(${Math.round(panX)}px, ${Math.round(panY)}px)` : '';
      }
      const scrollWrap = container.querySelector('.draw-canvas-scroll');
      const isPanActive = Boolean(activeDrag && activeDrag.mode === 'pan');
      const isPanCursor = tool === 'pan' || spacePanning;
      if (scrollWrap) {
        scrollWrap.style.cursor = isPanActive ? 'grabbing' : isPanCursor ? 'grab' : '';
      }
    }

    function renderCanvas() {
      const svg = container.querySelector('.draw-svg');
      if (!svg) return;
      const dispW = Math.round(scene.width * zoom);
      const dispH = Math.round(scene.height * zoom);
      svg.setAttribute('viewBox', `0 0 ${scene.width} ${scene.height}`);
      svg.setAttribute('width', String(dispW));
      svg.setAttribute('height', String(dispH));
      const isPanActive = Boolean(activeDrag && activeDrag.mode === 'pan');
      svg.style.cursor = isPanActive ? 'grabbing' : (tool === 'pan' || spacePanning) ? 'grab' : tool === 'eraser' ? 'none' : tool === 'select' ? 'default' : 'crosshair';
      applyPanTransform();
      const zoomRst = container.querySelector('#draw-zoom-reset');
      if (zoomRst) zoomRst.textContent = `${Math.round(zoom * 100)}%`;

      const dark = isDarkTheme();
      const elemsHtml = scene.elements.map((el) => renderElementSvg(el, dark)).join('');

      let selBoxHtml = '';
      const isActivelyDrawing = Boolean(activeDrag && activeDrag.mode === 'draw');
      if (selectedId && tool === 'select' && !isActivelyDrawing) {
        const el = scene.elements.find((e) => e.id === selectedId);
        if (el) {
          const b = getElementBounds(el);
          selBoxHtml = `
            <g class="draw-sel-box">
              <rect x="${b.x - 4}" y="${b.y - 4}" width="${b.w + 8}" height="${b.h + 8}" rx="4" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="5 3"/>
              ${el.type !== 'path' && el.type !== 'text'
                ? `<rect class="draw-resize-handle" data-resize="se" x="${b.x + b.w - 1}" y="${b.y + b.h - 1}" width="10" height="10" rx="2" fill="var(--accent)" stroke="#ffffff" stroke-width="1.5"/>`
                : ''}
            </g>`;
        }
      }
      let eraserHtml = '';
      if (tool === 'eraser' && eraserCursor) {
        const er = Math.max(8, strokeWidth * 2.4);
        eraserHtml = `<circle cx="${eraserCursor.x}" cy="${eraserCursor.y}" r="${er}" fill="rgba(239,68,68,0.12)" stroke="#ef4444" stroke-width="1.4" pointer-events="none"/>`;
      }
      svg.innerHTML = elemsHtml + selBoxHtml + eraserHtml;
    }

    function svgPoint(e) {
      const svg = container.querySelector('.draw-svg');
      const r = svg.getBoundingClientRect();
      return {
        x: Math.round(((e.clientX - r.left) / Math.max(1, r.width)) * scene.width * 10) / 10,
        y: Math.round(((e.clientY - r.top) / Math.max(1, r.height)) * scene.height * 10) / 10
      };
    }

    function bindEvents() {
      container.querySelectorAll('[data-tool]').forEach((b) => {
        b.addEventListener('click', () => {
          tool = b.dataset.tool;
          if (tool !== 'select') selectedId = null;
          syncToolbarState();
          renderCanvas();
        });
      });

      container.querySelector('#draw-btn-charts')?.addEventListener('click', (e) => {
        const html = `
          <div class="popover-title">Insert Chart / Graph</div>
          <button type="button" class="popover-menu-item" data-ins-chart="bar"><span>Vertical Bar Chart</span><span class="shortcut">BAR</span></button>
          <button type="button" class="popover-menu-item" data-ins-chart="hbar"><span>Horizontal Bar Chart</span><span class="shortcut">HBAR</span></button>
          <button type="button" class="popover-menu-item" data-ins-chart="line"><span>Line Graph</span><span class="shortcut">LINE</span></button>
          <button type="button" class="popover-menu-item" data-ins-chart="area"><span>Area Graph</span><span class="shortcut">AREA</span></button>
          <button type="button" class="popover-menu-item" data-ins-chart="pie"><span>Pie Chart</span><span class="shortcut">PIE</span></button>
          <button type="button" class="popover-menu-item" data-ins-chart="donut"><span>Donut Chart</span><span class="shortcut">DONUT</span></button>
        `;
        Glyph.UI.openPopover(e.currentTarget, html, (pop, close) => {
          pop.addEventListener('click', (ev) => {
            const b = ev.target.closest('[data-ins-chart]');
            if (!b) return;
            close();
            insertChart(b.dataset.insChart);
          });
        });
      });

      container.querySelector('#draw-btn-edit-chart')?.addEventListener('click', () => {
        const el = scene.elements.find((x) => x.id === selectedId && x.type === 'chart');
        if (!el) return;
        openChartEditorModal(el, (updated) => {
          pushUndo();
          Object.assign(el, updated);
          renderCanvas();
          notifyChanged();
        });
      });

      const strokePick = container.querySelector('#draw-stroke-pick');
      const applyStroke = (col) => {
        strokeColor = col;
        if (strokePick) strokePick.value = col;
        if (selectedId && !isReadOnly) {
          const el = scene.elements.find((x) => x.id === selectedId);
          if (el) {
            pushUndo();
            el.stroke = col;
            el.updatedAt = Date.now();
            renderCanvas();
            notifyChanged();
          }
        }
      };
      strokePick?.addEventListener('input', (e) => applyStroke(e.target.value));
      container.querySelectorAll('[data-sw-stroke]').forEach((b) => {
        b.addEventListener('click', () => applyStroke(b.dataset.swStroke));
      });

      const fillNone = container.querySelector('#draw-fill-none');
      const fillPick = container.querySelector('#draw-fill-pick');
      const applyFill = (col) => {
        fillColor = col;
        fillNone?.classList.toggle('active', col === 'transparent');
        if (selectedId && !isReadOnly) {
          const el = scene.elements.find((x) => x.id === selectedId);
          if (el) {
            pushUndo();
            el.fill = col;
            el.updatedAt = Date.now();
            renderCanvas();
            notifyChanged();
          }
        }
      };
      fillNone?.addEventListener('click', () => applyFill('transparent'));
      fillPick?.addEventListener('input', (e) => applyFill(e.target.value));

      container.querySelector('#draw-sw-select')?.addEventListener('change', (e) => {
        strokeWidth = parseFloat(e.target.value) || 3;
        if (selectedId && !isReadOnly) {
          const el = scene.elements.find((x) => x.id === selectedId);
          if (el) {
            pushUndo();
            el.sw = strokeWidth;
            el.updatedAt = Date.now();
            renderCanvas();
            notifyChanged();
          }
        }
      });

      container.querySelector('#draw-dash-select')?.addEventListener('change', (e) => {
        strokeDash = e.target.value || 'solid';
        if (selectedId && !isReadOnly) {
          const el = scene.elements.find((x) => x.id === selectedId);
          if (el) {
            pushUndo();
            el.dash = strokeDash === 'solid' ? '' : strokeDash;
            el.updatedAt = Date.now();
            renderCanvas();
            notifyChanged();
          }
        }
      });

      const opRange = container.querySelector('#draw-op-range');
      const opLbl = container.querySelector('#draw-op-lbl');
      opRange?.addEventListener('input', (e) => {
        const pct = Math.max(15, Math.min(100, Number(e.target.value) || 100));
        strokeOpacity = pct / 100;
        if (opLbl) opLbl.textContent = `${pct}%`;
        if (selectedId && !isReadOnly) {
          const el = scene.elements.find((x) => x.id === selectedId);
          if (el) {
            el.opacity = strokeOpacity;
            el.updatedAt = Date.now();
            renderCanvas();
            notifyChanged();
          }
        }
      });

      const scrollWrap = container.querySelector('.draw-canvas-scroll');
      const setDrawZoom = (nextZ) => {
        zoom = Math.max(0.25, Math.min(4.0, Math.round(nextZ * 100) / 100));
        renderCanvas();
      };
      container.querySelector('#draw-zoom-out')?.addEventListener('click', () => setDrawZoom(zoom - 0.2));
      container.querySelector('#draw-zoom-in')?.addEventListener('click', () => setDrawZoom(zoom + 0.2));
      container.querySelector('#draw-zoom-reset')?.addEventListener('click', () => {
        panX = 0;
        panY = 0;
        if (Math.abs(zoom - 1) > 0.04) setDrawZoom(1);
        else if (scrollWrap) {
          const fit = Math.min((scrollWrap.clientWidth - 36) / scene.width, (scrollWrap.clientHeight - 36) / scene.height);
          setDrawZoom(Math.max(0.35, Math.min(1, fit)));
        } else {
          applyPanTransform();
        }
      });
      container.querySelector('#draw-btn-fs')?.addEventListener('click', () => setPadFullScreen(!isPadFullScreen));
      scrollWrap?.addEventListener('wheel', (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          e.stopPropagation();
          const step = Math.sign(e.deltaY) < 0 ? 0.12 : -0.12;
          setDrawZoom(zoom + step);
        } else {
          e.preventDefault();
          panX -= e.deltaX;
          panY -= e.deltaY;
          applyPanTransform();
        }
      }, { passive: false });

      // Left-drag Pan works anywhere on the Draw pad (canvas OR surrounding backdrop) at ANY zoom level!
      scrollWrap?.addEventListener('mousedown', (e) => {
        if (e.button === 1 || ((tool === 'pan' || spacePanning) && e.button === 0)) {
          e.preventDefault();
          e.stopPropagation();
          activeDrag = { mode: 'pan', startClientX: e.clientX, startClientY: e.clientY, origPanX: panX, origPanY: panY };
          applyPanTransform();
        }
      });

      container.querySelector('#draw-btn-del')?.addEventListener('click', deleteSelected);
      container.querySelector('#draw-btn-dup')?.addEventListener('click', duplicateSelected);
      container.querySelector('#draw-btn-clear')?.addEventListener('click', () => {
        if (isReadOnly || !scene.elements.length) return;
        pushUndo();
        const now = Date.now();
        for (const el of scene.elements) scene.deletedIds[el.id] = now;
        scene.elements = [];
        selectedId = null;
        syncToolbarState();
        renderCanvas();
        notifyChanged();
      });

      container.querySelector('#draw-btn-export')?.addEventListener('click', () => {
        const svgStr = sceneToStandaloneSvg(scene, { isDark: isDarkTheme(), tightCrop: true });
        const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${(scene.title || 'drawing').replace(/[^\w.-]+/g, '_')}.svg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        if (onToast) onToast('Exported vector SVG', 'success');
      });

      const svg = container.querySelector('.draw-svg');
      svg.addEventListener('mouseleave', () => {
        if (eraserCursor) { eraserCursor = null; renderCanvas(); }
      });
      svg.addEventListener('mousedown', (e) => {
        if (e.button === 1 || ((tool === 'pan' || spacePanning) && e.button === 0)) {
          e.preventDefault();
          activeDrag = { mode: 'pan', startClientX: e.clientX, startClientY: e.clientY, origPanX: panX, origPanY: panY };
          applyPanTransform();
          return;
        }
        if (e.button !== 0 || isReadOnly) return;
        const pt = svgPoint(e);

        if (tool === 'eraser') {
          const er = Math.max(8, strokeWidth * 2.4);
          eraserCursor = pt;
          const snapBefore = serialize(scene);
          const erased = eraseAtPointInScene(scene, pt.x, pt.y, er);
          activeDrag = { mode: 'erase', didErase: erased, snapBefore, pushedUndo: false };
          if (erased) {
            undoStack.push(snapBefore);
            if (undoStack.length > 50) undoStack.shift();
            redoStack.length = 0;
            activeDrag.pushedUndo = true;
          }
          renderCanvas();
          return;
        }

        const resizeHandle = e.target.closest('.draw-resize-handle');
        if (resizeHandle && selectedId) {
          const el = scene.elements.find((x) => x.id === selectedId);
          if (el) {
            pushUndo();
            activeDrag = { mode: 'resize', el, startX: pt.x, startY: pt.y, origW: el.w, origH: el.h };
          }
          return;
        }

        if (tool === 'select') {
          const g = e.target.closest('g[data-el-id]');
          if (g) {
            selectedId = g.dataset.elId;
            const el = scene.elements.find((x) => x.id === selectedId);
            syncToolbarState();
            renderCanvas();
            if (el) {
              pushUndo();
              activeDrag = {
                mode: 'move',
                el,
                startX: pt.x,
                startY: pt.y,
                origX: el.x,
                origY: el.y,
                origPoints: el.points ? el.points.map((p) => [p[0], p[1]]) : null
              };
            }
          } else {
            selectedId = null;
            syncToolbarState();
            renderCanvas();
          }
          return;
        }

        if (tool === 'text') {
          pushUndo();
          const el = {
            id: genElId(),
            type: 'text',
            x: pt.x,
            y: pt.y - 12,
            text: 'Text',
            stroke: strokeColor,
            opacity: strokeOpacity,
            fontSize,
            updatedAt: Date.now()
          };
          scene.elements.push(el);
          selectedId = el.id;
          tool = 'select';
          syncToolbarState();
          renderCanvas();
          editTextInline(el);
          return;
        }

        pushUndo();
        let el;
        const isFreehand = tool === 'pen' || tool === 'pencil' || tool === 'brush' || tool === 'highlighter';
        if (isFreehand) {
          const defOp = tool === 'highlighter' ? Math.min(strokeOpacity, 0.42) : tool === 'pencil' ? Math.min(strokeOpacity, 0.82) : strokeOpacity;
          el = {
            id: genElId(),
            type: 'path',
            toolStyle: tool,
            points: [[pt.x, pt.y]],
            stroke: strokeColor,
            sw: strokeWidth,
            dash: strokeDash === 'solid' ? '' : strokeDash,
            opacity: defOp,
            updatedAt: Date.now()
          };
        } else {
          el = {
            id: genElId(),
            type: tool,
            x: pt.x,
            y: pt.y,
            w: 1,
            h: 1,
            stroke: strokeColor,
            fill: fillColor,
            sw: strokeWidth,
            dash: strokeDash === 'solid' ? '' : strokeDash,
            opacity: strokeOpacity,
            updatedAt: Date.now()
          };
        }
        scene.elements.push(el);
        selectedId = null;
        activeDrag = { mode: 'draw', el, startX: pt.x, startY: pt.y };
        renderCanvas();
      });

      svg.addEventListener('dblclick', (e) => {
        if (isReadOnly) return;
        const g = e.target.closest('g[data-el-id]');
        if (!g) return;
        const el = scene.elements.find((x) => x.id === g.dataset.elId);
        if (!el) return;
        selectedId = el.id;
        syncToolbarState();
        if (el.type === 'text') {
          editTextInline(el);
        } else if (el.type === 'chart') {
          openChartEditorModal(el, (updated) => {
            pushUndo();
            Object.assign(el, updated);
            renderCanvas();
            notifyChanged();
          });
        }
      });

      const onWinMove = (e) => {
        if (!activeDrag) {
          if (tool === 'eraser' && e.target && svg.contains(e.target)) {
            eraserCursor = svgPoint(e);
            renderCanvas();
          }
          return;
        }
        if (activeDrag.mode === 'pan') {
          panX = activeDrag.origPanX + (e.clientX - activeDrag.startClientX);
          panY = activeDrag.origPanY + (e.clientY - activeDrag.startClientY);
          applyPanTransform();
          return;
        }
        const pt = svgPoint(e);
        if (activeDrag.mode === 'erase') {
          const er = Math.max(8, strokeWidth * 2.4);
          eraserCursor = pt;
          if (eraseAtPointInScene(scene, pt.x, pt.y, er)) {
            if (!activeDrag.pushedUndo) {
              undoStack.push(activeDrag.snapBefore);
              if (undoStack.length > 50) undoStack.shift();
              redoStack.length = 0;
              activeDrag.pushedUndo = true;
            }
            activeDrag.didErase = true;
          }
          renderCanvas();
          return;
        }
        const { mode, el } = activeDrag;
        if (mode === 'draw') {
          if (el.type === 'path') {
            const last = el.points[el.points.length - 1];
            const dist = Math.hypot(pt.x - last[0], pt.y - last[1]);
            if (dist >= 2.2) {
              el.points.push([pt.x, pt.y]);
              el.updatedAt = Date.now();
              renderCanvas();
            }
          } else {
            el.w = Math.round(pt.x - activeDrag.startX);
            el.h = Math.round(pt.y - activeDrag.startY);
            el.updatedAt = Date.now();
            renderCanvas();
          }
        } else if (mode === 'move') {
          const dx = Math.round(pt.x - activeDrag.startX);
          const dy = Math.round(pt.y - activeDrag.startY);
          if (el.type === 'path' && activeDrag.origPoints) {
            el.points = activeDrag.origPoints.map(([px, py]) => [px + dx, py + dy]);
          } else {
            el.x = activeDrag.origX + dx;
            el.y = activeDrag.origY + dy;
          }
          el.updatedAt = Date.now();
          renderCanvas();
        } else if (mode === 'resize') {
          const dx = Math.round(pt.x - activeDrag.startX);
          const dy = Math.round(pt.y - activeDrag.startY);
          el.w = Math.max(el.type === 'chart' ? 200 : 16, activeDrag.origW + dx);
          el.h = Math.max(el.type === 'chart' ? 150 : 16, activeDrag.origH + dy);
          el.updatedAt = Date.now();
          renderCanvas();
        }
      };

      const onWinUp = () => {
        if (!activeDrag) return;
        const finished = activeDrag;
        activeDrag = null;
        if (finished.mode === 'pan') {
          applyPanTransform();
          renderCanvas();
          return;
        }
        if (finished.mode === 'erase') {
          if (finished.didErase) {
            syncToolbarState();
            renderCanvas();
            notifyChanged();
          }
          return;
        }
        const el = finished.el;
        if (el && el.type !== 'path' && el.type !== 'text' && el.type !== 'chart' && Math.abs(el.w) < 4 && Math.abs(el.h) < 4) {
          el.w = 110;
          el.h = 70;
        }
        syncToolbarState();
        renderCanvas();
        notifyChanged();
      };

      const onKeyDown = (e) => {
        if (!container.offsetParent) return;
        if (e.key === 'Escape' && isPadFullScreen) {
          e.preventDefault();
          setPadFullScreen(false);
          return;
        }
        if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
        if (e.code === 'Space' && !spacePanning) { spacePanning = true; renderCanvas(); }
        else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          const k = e.key.toLowerCase();
          if (k === 'e') { tool = 'eraser'; selectedId = null; syncToolbarState(); renderCanvas(); }
          else if (k === 'p') { tool = 'pen'; selectedId = null; syncToolbarState(); renderCanvas(); }
          else if (k === 'b') { tool = 'brush'; selectedId = null; syncToolbarState(); renderCanvas(); }
          else if (k === 'h') { tool = 'pan'; selectedId = null; syncToolbarState(); renderCanvas(); }
          else if (k === 'v') { tool = 'select'; syncToolbarState(); renderCanvas(); }
          else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) { e.preventDefault(); deleteSelected(); }
        }
      };
      const onKeyUp = (e) => {
        if (e.code === 'Space' && spacePanning) { spacePanning = false; renderCanvas(); }
      };

      window.addEventListener('mousemove', onWinMove);
      window.addEventListener('mouseup', onWinUp);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      void onOpenShare;

      return {
        destroy() {
          window.removeEventListener('mousemove', onWinMove);
          window.removeEventListener('mouseup', onWinUp);
          window.removeEventListener('keydown', onKeyDown);
          window.removeEventListener('keyup', onKeyUp);
        }
      };
    }

    buildShell();

    return {
      loadScene(nextScene) {
        scene = parseOrCreate(nextScene);
        selectedId = null;
        panX = 0;
        panY = 0;
        undoStack = [];
        redoStack = [];
        syncToolbarState();
        renderCanvas();
        return serialize(scene);
      },
      applyRemoteScene(nextScene) {
        scene = normalizeScene(nextScene);
        syncToolbarState();
        renderCanvas();
      },
      getScene: () => normalizeScene(scene),
      getSvg: (opts2) => sceneToStandaloneSvg(scene, opts2),
      setReadOnly(ro) { isReadOnly = Boolean(ro); },
      setFullScreen: setPadFullScreen,
      toggleFullScreen: () => setPadFullScreen(!isPadFullScreen),
      isFullScreen: () => isPadFullScreen,
      undo,
      redo,
      deleteSelected,
      insertChart
    };
  }

  /* ---------- Dedicated Tab Singleton Controller ---------- */
  let mainStudio = null;
  let activeTabId = null;
  let mainCallbacks = {};

  function init(containerEl, callbacks = {}) {
    mainCallbacks = callbacks;
    if (!containerEl) return;
    mainStudio = createStudioInstance(containerEl, {
      isEmbedded: false,
      onSceneChange: (json) => {
        if (typeof mainCallbacks.onEdit === 'function') mainCallbacks.onEdit(json);
      },
      onOpenShare: callbacks.onOpenShare,
      onToast: callbacks.onToast
    });
  }

  function loadTab(tabId, rawContent, tabName) {
    activeTabId = tabId;
    if (!mainStudio) return rawContent || serialize(createDefaultScene(tabName));
    return mainStudio.loadScene(parseOrCreate(rawContent, tabName));
  }

  function applyRemoteUpdateToActive(tabId, mergedScene) {
    if (tabId !== activeTabId || !mainStudio) return;
    mainStudio.applyRemoteScene(mergedScene);
  }

  function setReadOnly(ro) {
    if (mainStudio) mainStudio.setReadOnly(ro);
  }

  function setFullScreen(enabled, skipNative = false) {
    if (mainStudio && mainStudio.setFullScreen) mainStudio.setFullScreen(enabled, skipNative);
  }

  function toggleFullScreen() {
    if (mainStudio && mainStudio.toggleFullScreen) mainStudio.toggleFullScreen();
  }

  function undo() {
    return mainStudio ? mainStudio.undo() : false;
  }

  function redo() {
    return mainStudio ? mainStudio.redo() : false;
  }

  function getStats(rawContent) {
    const sc = parseOrCreate(rawContent);
    const charts = sc.elements.filter((e) => e.type === 'chart').length;
    return { elements: sc.elements.length, charts };
  }

  /* ---------- Rich Text Draw Modal (Insert / Re-Edit Editable Vector SVG inside #rt) ---------- */
  function openRichModal(initialSceneJson, onInsert) {
    const existing = document.getElementById('draw-rich-modal');
    if (existing) existing.remove();

    const bd = document.createElement('div');
    bd.id = 'draw-rich-modal';
    bd.className = 'modal-backdrop';
    bd.innerHTML = `
      <div class="modal-card draw-rich-card" role="dialog" aria-modal="true" aria-label="Draw & Charts">
        <div class="modal-header">
          <div>
            <h3>Draw &amp; Charts</h3>
            <p class="sec-sub">Sketch, add text, shapes, or interactive bar/line/pie charts — inserted as crisp vector art.</p>
          </div>
          <button type="button" class="icon-btn" id="drm-close" title="Close (Esc)">${(Glyph.Icons && Glyph.Icons.closeLg) || '✕'}</button>
        </div>
        <div class="drm-studio-host" id="drm-studio-host"></div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" id="drm-cancel">Cancel</button>
          <button type="button" class="btn-primary" id="drm-insert">${initialSceneJson ? 'Update Drawing' : 'Insert into Document'}</button>
        </div>
      </div>
    `;

    const close = () => {
      document.removeEventListener('keydown', onKey);
      bd.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.getElementById('draw-chart-modal')) {
        e.preventDefault();
        close();
      }
    };
    bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(bd);

    const host = bd.querySelector('#drm-studio-host');
    const studio = createStudioInstance(host, { isEmbedded: true });
    if (initialSceneJson) {
      studio.loadScene(parseOrCreate(initialSceneJson));
    }

    bd.querySelector('#drm-close').addEventListener('click', close);
    bd.querySelector('#drm-cancel').addEventListener('click', close);
    bd.querySelector('#drm-insert').addEventListener('click', () => {
      const sc = studio.getScene();
      if (!sc.elements.length) {
        if (Glyph.UI && Glyph.UI.toast) Glyph.UI.toast('Draw something or add a chart first', 'info');
        return;
      }
      const isDark = document.documentElement.dataset.theme === 'dark';
      const svgHtml = studio.getSvg({ isDark, tightCrop: true });
      const sceneJson = serialize(sc);
      close();
      if (typeof onInsert === 'function') {
        onInsert({ svgHtml, sceneJson });
      }
    });
  }

  Glyph.DrawStudio = {
    init,
    loadTab,
    applyRemoteUpdateToActive,
    setReadOnly,
    setFullScreen,
    toggleFullScreen,
    undo,
    redo,
    openRichModal,
    parseOrCreate,
    createDefaultScene,
    serialize,
    mergeScenes,
    sceneToStandaloneSvg,
    getStats
  };
})(window);
