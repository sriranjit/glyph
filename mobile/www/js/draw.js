'use strict';

/**
 * Glyph Mobile — Touch-Native Vector Draw & Charts Studio (`fileType: 'draw'`, `.gdraw`)
 *
 * 100% scene & Live-Sync wire-compatible with Desktop Glyph (`src/renderer/draw.js`):
 *   - Identical JSON schema: `{ v: 1, kind: 'glyph-draw', title, width, height, elements, deletedIds }`
 *   - Identical element-level CRDT merge (`mergeScenes`) for conflict-free Desktop ↔ Phone Live Sync
 *   - Smooth PointerEvent finger / stylus sketching (`touch-action: none`)
 *   - Shapes (Rect, Ellipse, Diamond, Triangle, Line, Arrow), Text, Colors, Stroke widths,
 *     Interactive Charts (Bar, H-Bar, Line, Area, Pie, Donut) + Mobile Chart Data Editor
 *   - Clean cursor while drawing (zero dashed cursor box during draw; selection box ONLY in Select mode)
 *   - Fit-to-screen & Zoom (`−`, `Fit`, `+`) so Desktop 1120×680 canvases work effortlessly on phones
 */

(function (global) {
  const GM = (global.GlyphMobile = global.GlyphMobile || {});

  const STROKE_SWATCHES = [
    '#3b82f6', '#6366f1', '#10b981', '#f59e0b',
    '#ef4444', '#ec4899', '#06b6d4', '#8b5cf6',
    '#f8fafc', '#1e293b'
  ];

  const CHART_DEFAULT_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6', '#ef4444', '#14b8a6'];

  const DIC = {
    select: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3.5l10 6.5-4.8 1.2-2.2 4.8L5 3.5z"/></svg>',
    pen: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M13.8 3.6a1.8 1.8 0 0 1 2.6 2.6L7.2 15.4 3.5 16.5l1.1-3.7 9.2-9.2z"/></svg>',
    text: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4.5 5h11M10 5v10.5M7.5 15.5h5"/></svg>',
    rect: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3.5" y="5" width="13" height="10" rx="2"/></svg>',
    ellipse: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><ellipse cx="10" cy="10" rx="6.8" ry="5"/></svg>',
    diamond: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><polygon points="10,3.5 16.8,10 10,16.5 3.2,10"/></svg>',
    triangle: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><polygon points="10,4 16.5,15.5 3.5,15.5"/></svg>',
    line: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="4" y1="15.5" x2="16" y2="4.5"/></svg>',
    arrow: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="15.5" x2="15.5" y2="4.5"/><polyline points="9.5 4.5 15.5 4.5 15.5 10.5"/></svg>',
    chart: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 16.5h13"/><rect x="4.5" y="10" width="2.8" height="6.5" rx="0.8"/><rect x="8.6" y="5.5" width="2.8" height="11" rx="0.8"/><rect x="12.7" y="8" width="2.8" height="8.5" rx="0.8"/></svg>',
    undo: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 6.5 3.5 10l4 3.5"/><path d="M4 10h8.5a4 4 0 1 1 0 8H9"/></svg>',
    redo: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 6.5 16.5 10l-4 3.5"/><path d="M16 10H7.5a4 4 0 1 0 0 8H11"/></svg>',
    trash: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="3.5 5.5 16.5 5.5"/><path d="M15 5.5l-.8 10.5a1.5 1.5 0 0 1-1.5 1.4H7.3a1.5 1.5 0 0 1-1.5-1.4L5 5.5"/><path d="M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5"/></svg>'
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

  function isDarkTheme() {
    return document.documentElement.dataset.theme !== 'light';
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

  function normalizeScene(sc) {
    const src = sc && typeof sc === 'object' ? sc : {};
    const elements = Array.isArray(src.elements)
      ? src.elements.filter((e) => e && typeof e === 'object' && e.id && e.type).map((e) => ({ ...e }))
      : [];
    const deletedIds = src.deletedIds && typeof src.deletedIds === 'object' ? { ...src.deletedIds } : {};
    return {
      v: 1,
      kind: 'glyph-draw',
      title: String(src.title || 'Untitled Drawing'),
      width: Math.max(480, Math.min(2400, Number(src.width) || 1120)),
      height: Math.max(320, Math.min(1800, Number(src.height) || 680)),
      elements,
      deletedIds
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

  function serialize(scene) {
    return JSON.stringify(normalizeScene(scene || createDefaultScene()));
  }

  /**
   * Identical element-level CRDT merge as Desktop `Glyph.DrawStudio.mergeScenes`.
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

  /* ---------- Pure Vector SVG Renderer (Identical to Desktop!) ---------- */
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

    const padL = 42;
    const padR = 18;
    const padT = 44;
    const padB = 34;
    const plotW = Math.max(50, w - padL - padR);
    const plotH = Math.max(50, h - padT - padB);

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
        const d = buildSmoothPathD(el.points || []);
        return `<g data-el-id="${esc(el.id)}"><path d="${d}" fill="none" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
      }
      case 'rect':
        return `<g data-el-id="${esc(el.id)}"><rect x="${rx}" y="${ry}" width="${Math.max(2, rw)}" height="${Math.max(2, rh)}" rx="8" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}"/></g>`;
      case 'ellipse':
        return `<g data-el-id="${esc(el.id)}"><ellipse cx="${rx + rw / 2}" cy="${ry + rh / 2}" rx="${Math.max(2, rw / 2)}" ry="${Math.max(2, rh / 2)}" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}"/></g>`;
      case 'diamond': {
        const cx = rx + rw / 2;
        const cy = ry + rh / 2;
        const pts = `${cx},${ry} ${rx + rw},${cy} ${cx},${ry + rh} ${rx},${cy}`;
        return `<g data-el-id="${esc(el.id)}"><polygon points="${pts}" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linejoin="round"/></g>`;
      }
      case 'triangle': {
        const pts = `${rx + rw / 2},${ry} ${rx + rw},${ry + rh} ${rx},${ry + rh}`;
        return `<g data-el-id="${esc(el.id)}"><polygon points="${pts}" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linejoin="round"/></g>`;
      }
      case 'line':
        return `<g data-el-id="${esc(el.id)}"><line x1="${x}" y1="${y}" x2="${x + w}" y2="${y + h}" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linecap="round"/></g>`;
      case 'arrow': {
        const x2 = x + w;
        const y2 = y + h;
        const ang = Math.atan2(y2 - y, x2 - x);
        const head = Math.max(10, sw * 4.2);
        const a1x = x2 - head * Math.cos(ang - Math.PI / 6);
        const a1y = y2 - head * Math.sin(ang - Math.PI / 6);
        const a2x = x2 - head * Math.cos(ang + Math.PI / 6);
        const a2y = y2 - head * Math.sin(ang + Math.PI / 6);
        return `<g data-el-id="${esc(el.id)}"><line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linecap="round"/><polyline points="${a1x.toFixed(1)},${a1y.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${a2x.toFixed(1)},${a2y.toFixed(1)}" fill="none" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
      }
      case 'text': {
        const fs = Math.max(11, Math.min(72, Number(el.fontSize) || 20));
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
      const fs = Math.max(11, Number(el.fontSize) || 20);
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

  function renderThumbnailSvg(rawContent) {
    const sc = parseOrCreate(rawContent);
    if (!sc.elements.length) return '';
    return sceneToStandaloneSvg(sc, { isDark: isDarkTheme(), tightCrop: true });
  }

  function getStats(rawContent) {
    const sc = parseOrCreate(rawContent);
    const charts = sc.elements.filter((e) => e.type === 'chart').length;
    return { elements: sc.elements.length, charts };
  }

  /* ---------- Interactive Touch Draw & Charts Studio Mount ---------- */
  function mountStudio(container, { initialScene, openSheet, onChange, onToast }) {
    let scene = parseOrCreate(initialScene);
    let tool = 'pen'; // Default to Pen on mobile for instant finger drawing!
    let strokeColor = '#3b82f6';
    let fillColor = 'transparent';
    let strokeWidth = 3;
    let selectedId = null;
    let activeDrag = null;
    let zoom = 0; // 0 = auto fit width
    const undoStack = [];
    const redoStack = [];

    function pushUndo() {
      undoStack.push(serialize(scene));
      if (undoStack.length > 40) undoStack.shift();
      redoStack.length = 0;
    }

    function notifyChange() {
      if (typeof onChange === 'function') onChange(serialize(scene), scene);
    }

    function computeFitScale() {
      const wrap = container.querySelector('.mdraw-canvas-wrap');
      if (!wrap) return 0.5;
      const availW = Math.max(240, wrap.clientWidth - 24);
      const availH = Math.max(220, wrap.clientHeight - 24);
      return Math.min(1, Math.min(availW / scene.width, availH / scene.height));
    }

    function effectiveScale() {
      return zoom > 0 ? zoom : computeFitScale();
    }

    function renderCanvas() {
      const svg = container.querySelector('.mdraw-svg');
      const stage = container.querySelector('.mdraw-stage');
      if (!svg || !stage) return;

      const sc = effectiveScale();
      const dispW = Math.round(scene.width * sc);
      const dispH = Math.round(scene.height * sc);
      stage.style.width = `${dispW}px`;
      stage.style.height = `${dispH}px`;
      svg.setAttribute('viewBox', `0 0 ${scene.width} ${scene.height}`);
      svg.setAttribute('width', String(dispW));
      svg.setAttribute('height', String(dispH));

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
              <rect x="${b.x - 5}" y="${b.y - 5}" width="${b.w + 10}" height="${b.h + 10}" rx="5" fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="6 4"/>
              ${el.type !== 'path' && el.type !== 'text'
                ? `<rect class="mdraw-resize-handle" data-resize="se" x="${b.x + b.w - 4}" y="${b.y + b.h - 4}" width="18" height="18" rx="4" fill="var(--accent)" stroke="#ffffff" stroke-width="2"/>`
                : ''}
            </g>`;
        }
      }
      svg.innerHTML = elemsHtml + selBoxHtml;

      const zoomLbl = container.querySelector('#mdraw-zoom-lbl');
      if (zoomLbl) zoomLbl.textContent = `${Math.round(sc * 100)}%`;
      const countLbl = container.querySelector('#mdraw-count-lbl');
      if (countLbl) countLbl.textContent = `${scene.elements.length} item${scene.elements.length === 1 ? '' : 's'}`;
    }

    function syncToolbar() {
      container.querySelectorAll('[data-mtool]').forEach((b) => {
        b.classList.toggle('active', b.dataset.mtool === tool);
      });
      const selEl = selectedId ? scene.elements.find((e) => e.id === selectedId) : null;
      container.querySelector('#mdraw-btn-del')?.classList.toggle('hide', !selEl);
      container.querySelector('#mdraw-btn-edit-el')?.classList.toggle('hide', !(selEl && (selEl.type === 'chart' || selEl.type === 'text')));
      const editBtn = container.querySelector('#mdraw-btn-edit-el');
      if (editBtn && selEl) {
        editBtn.textContent = selEl.type === 'chart' ? 'Edit Chart' : 'Edit Text';
      }
      const undoBtn = container.querySelector('#mdraw-btn-undo');
      const redoBtn = container.querySelector('#mdraw-btn-redo');
      if (undoBtn) undoBtn.disabled = undoStack.length === 0;
      if (redoBtn) redoBtn.disabled = redoStack.length === 0;

      const colDot = container.querySelector('#mdraw-cur-col-dot');
      if (colDot) colDot.style.background = strokeColor;
    }

    function svgPoint(ev) {
      const svg = container.querySelector('.mdraw-svg');
      const rect = svg.getBoundingClientRect();
      const sx = scene.width / Math.max(1, rect.width);
      const sy = scene.height / Math.max(1, rect.height);
      return [
        Math.max(0, Math.min(scene.width, (ev.clientX - rect.left) * sx)),
        Math.max(0, Math.min(scene.height, (ev.clientY - rect.top) * sy))
      ];
    }

    function openTextSheet(x, y, existingEl = null) {
      if (typeof openSheet !== 'function') return;
      openSheet({
        title: existingEl ? 'Edit Text' : 'Add Text',
        bodyHtml: `
          <div class="field-group">
            <label>Text</label>
            <textarea class="text-area" id="mdraw-txt-inp" rows="3" style="font-family:var(--font-ui);font-size:15px" placeholder="Type label or note…">${esc(existingEl ? existingEl.text : '')}</textarea>
          </div>
          <div class="field-group">
            <label>Font Size</label>
            <div class="seg-group" id="mdraw-txt-sz">
              ${[16, 22, 28, 36].map((sz) => `<button type="button" data-tsz="${sz}" class="${(existingEl ? existingEl.fontSize : 22) === sz ? 'active' : ''}">${sz}px</button>`).join('')}
            </div>
          </div>
          <button type="button" class="btn btn-primary" id="mdraw-txt-save" style="width:100%">${existingEl ? 'Update Text' : 'Place Text'}</button>
        `,
        onBind(body, close) {
          let chosenSz = existingEl ? Number(existingEl.fontSize) || 22 : 22;
          body.querySelectorAll('[data-tsz]').forEach((b) => {
            b.addEventListener('click', () => {
              chosenSz = Number(b.dataset.tsz);
              body.querySelectorAll('[data-tsz]').forEach((k) => k.classList.toggle('active', k === b));
            });
          });
          const inp = body.querySelector('#mdraw-txt-inp');
          setTimeout(() => inp?.focus(), 60);
          body.querySelector('#mdraw-txt-save').addEventListener('click', () => {
            const val = (inp.value || '').trim();
            close();
            if (!val) return;
            pushUndo();
            if (existingEl) {
              existingEl.text = val;
              existingEl.fontSize = chosenSz;
              existingEl.stroke = strokeColor;
              existingEl.updatedAt = Date.now();
              selectedId = existingEl.id;
            } else {
              const el = {
                id: genElId(),
                type: 'text',
                x: Math.round(x),
                y: Math.round(y),
                text: val,
                fontSize: chosenSz,
                bold: true,
                stroke: strokeColor,
                updatedAt: Date.now()
              };
              scene.elements.push(el);
              selectedId = el.id;
            }
            renderCanvas();
            syncToolbar();
            notifyChange();
          });
        }
      });
    }

    function openChartSheet(existingChart = null, defaultChartType = 'bar') {
      if (typeof openSheet !== 'function') return;
      const base = existingChart || {
        chartType: defaultChartType,
        chartTitle: defaultChartType === 'pie' || defaultChartType === 'donut' ? 'Breakdown' : 'Metrics Chart',
        labels: ['Q1', 'Q2', 'Q3', 'Q4'],
        values: [28, 52, 41, 68],
        colors: CHART_DEFAULT_COLORS.slice(0, 4)
      };
      const rows = (base.labels || ['Q1', 'Q2', 'Q3', 'Q4']).map((lbl, i) => ({
        label: String(lbl),
        value: Number((base.values || [])[i]) || 0,
        color: (base.colors && base.colors[i]) || CHART_DEFAULT_COLORS[i % CHART_DEFAULT_COLORS.length]
      }));
      let chosenType = base.chartType || 'bar';

      openSheet({
        title: existingChart ? 'Edit Chart' : 'Insert Chart / Graph',
        bodyHtml: `
          <div class="field-group">
            <label>Chart Title</label>
            <input type="text" class="text-input" id="mdc-title" value="${esc(base.chartTitle || 'Chart')}">
          </div>
          <div class="field-group">
            <label>Chart Type</label>
            <div class="mdraw-chart-types" id="mdc-types">
              ${[
                ['bar', 'Bar'],
                ['hbar', 'H-Bar'],
                ['line', 'Line'],
                ['area', 'Area'],
                ['pie', 'Pie'],
                ['donut', 'Donut']
              ].map(([k, lbl]) => `<button type="button" class="pill-btn${chosenType === k ? ' active' : ''}" data-ct="${k}">${lbl}</button>`).join('')}
            </div>
          </div>
          <div class="field-group">
            <label>Data Points</label>
            <div id="mdc-rows" class="mdc-rows"></div>
            <button type="button" class="btn btn-sm" id="mdc-add-row" style="margin-top:6px;align-self:flex-start">+ Add Point</button>
          </div>
          <button type="button" class="btn btn-primary" id="mdc-save" style="width:100%">${existingChart ? 'Update Chart' : 'Insert Chart'}</button>
        `,
        onBind(body, close) {
          body.querySelectorAll('[data-ct]').forEach((b) => {
            b.addEventListener('click', () => {
              chosenType = b.dataset.ct;
              body.querySelectorAll('[data-ct]').forEach((k) => k.classList.toggle('active', k === b));
            });
          });
          const rowsEl = body.querySelector('#mdc-rows');
          const paintRows = () => {
            rowsEl.innerHTML = rows
              .map(
                (r, i) => `
                <div class="mdc-row" data-ri="${i}">
                  <input type="text" class="text-input mdc-lbl" value="${esc(r.label)}" placeholder="Label">
                  <input type="number" step="any" class="text-input mdc-val" value="${r.value}">
                  <input type="color" class="mdc-col" value="${esc(r.color)}">
                  <button type="button" class="mini-del mdc-del">×</button>
                </div>`
              )
              .join('');
          };
          paintRows();
          rowsEl.addEventListener('input', (e) => {
            const row = e.target.closest('[data-ri]');
            if (!row) return;
            const i = Number(row.dataset.ri);
            if (e.target.classList.contains('mdc-lbl')) rows[i].label = e.target.value;
            else if (e.target.classList.contains('mdc-val')) rows[i].value = parseFloat(e.target.value) || 0;
            else if (e.target.classList.contains('mdc-col')) rows[i].color = e.target.value;
          });
          rowsEl.addEventListener('click', (e) => {
            const d = e.target.closest('.mdc-del');
            if (!d || rows.length <= 1) return;
            rows.splice(Number(d.closest('[data-ri]').dataset.ri), 1);
            paintRows();
          });
          body.querySelector('#mdc-add-row').addEventListener('click', () => {
            const idx = rows.length;
            rows.push({ label: `Item ${idx + 1}`, value: 30, color: CHART_DEFAULT_COLORS[idx % CHART_DEFAULT_COLORS.length] });
            paintRows();
          });
          body.querySelector('#mdc-save').addEventListener('click', () => {
            const title = (body.querySelector('#mdc-title').value || '').trim() || 'Chart';
            close();
            pushUndo();
            if (existingChart) {
              existingChart.chartTitle = title;
              existingChart.chartType = chosenType;
              existingChart.labels = rows.map((r) => r.label || 'Item');
              existingChart.values = rows.map((r) => Number(r.value) || 0);
              existingChart.colors = rows.map((r) => r.color);
              existingChart.updatedAt = Date.now();
              selectedId = existingChart.id;
            } else {
              const offset = (scene.elements.filter((e) => e.type === 'chart').length % 4) * 32;
              const chartEl = {
                id: genElId(),
                type: 'chart',
                chartType: chosenType,
                chartTitle: title,
                x: 80 + offset,
                y: 80 + offset,
                w: 420,
                h: 260,
                labels: rows.map((r) => r.label || 'Item'),
                values: rows.map((r) => Number(r.value) || 0),
                colors: rows.map((r) => r.color),
                stroke: rows[0] ? rows[0].color : '#6366f1',
                fill: 'transparent',
                updatedAt: Date.now()
              };
              scene.elements.push(chartEl);
              selectedId = chartEl.id;
              tool = 'select';
            }
            renderCanvas();
            syncToolbar();
            notifyChange();
          });
        }
      });
    }

    function openStyleSheet() {
      if (typeof openSheet !== 'function') return;
      openSheet({
        title: 'Stroke, Fill & Width',
        bodyHtml: `
          <div class="field-group">
            <label>Stroke Color</label>
            <div class="color-dots" id="mds-stroke-dots">
              ${STROKE_SWATCHES.map((c) => `<button type="button" class="color-dot-btn${c === strokeColor ? ' active' : ''}" data-sc="${c}" style="background:${c}"></button>`).join('')}
              <input type="color" id="mds-stroke-pick" value="${esc(strokeColor)}" class="mdc-col">
            </div>
          </div>
          <div class="field-group">
            <label>Shape Fill</label>
            <div class="color-dots" id="mds-fill-dots">
              <button type="button" class="btn btn-sm${fillColor === 'transparent' ? ' btn-primary' : ''}" data-fc="transparent">None</button>
              ${['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#fef08a', '#ffffff'].map((c) => `<button type="button" class="color-dot-btn${fillColor === c ? ' active' : ''}" data-fc="${c}" style="background:${c}"></button>`).join('')}
            </div>
          </div>
          <div class="field-group">
            <label>Stroke Width</label>
            <div class="seg-group" id="mds-sw">
              ${[[2, 'Thin'], [3, 'Medium'], [5, 'Bold'], [8, 'Heavy']].map(([v, lbl]) => `<button type="button" data-sw="${v}" class="${strokeWidth === v ? 'active' : ''}">${lbl}</button>`).join('')}
            </div>
          </div>
          <button type="button" class="btn btn-primary" id="mds-done" style="width:100%">Done</button>
        `,
        onBind(body, close) {
          const applyToSelected = () => {
            if (!selectedId) return;
            const el = scene.elements.find((e) => e.id === selectedId);
            if (!el) return;
            pushUndo();
            el.stroke = strokeColor;
            if (el.type !== 'path' && el.type !== 'line' && el.type !== 'arrow' && el.type !== 'text') {
              el.fill = fillColor;
            }
            el.sw = strokeWidth;
            el.updatedAt = Date.now();
            renderCanvas();
            notifyChange();
          };
          body.querySelectorAll('[data-sc]').forEach((b) => {
            b.addEventListener('click', () => {
              strokeColor = b.dataset.sc;
              body.querySelectorAll('[data-sc]').forEach((k) => k.classList.toggle('active', k === b));
              syncToolbar();
              applyToSelected();
            });
          });
          body.querySelector('#mds-stroke-pick')?.addEventListener('input', (e) => {
            strokeColor = e.target.value;
            syncToolbar();
            applyToSelected();
          });
          body.querySelectorAll('[data-fc]').forEach((b) => {
            b.addEventListener('click', () => {
              fillColor = b.dataset.fc;
              body.querySelectorAll('[data-fc]').forEach((k) => {
                k.classList.toggle('active', k === b && k.classList.contains('color-dot-btn'));
                k.classList.toggle('btn-primary', k === b && !k.classList.contains('color-dot-btn'));
              });
              applyToSelected();
            });
          });
          body.querySelectorAll('[data-sw]').forEach((b) => {
            b.addEventListener('click', () => {
              strokeWidth = Number(b.dataset.sw) || 3;
              body.querySelectorAll('[data-sw]').forEach((k) => k.classList.toggle('active', k === b));
              applyToSelected();
            });
          });
          body.querySelector('#mds-done').addEventListener('click', close);
        }
      });
    }

    container.innerHTML = `
      <div class="mdraw-tools-row">
        <button type="button" class="mdraw-tbtn active" data-mtool="pen" title="Draw">${DIC.pen}</button>
        <button type="button" class="mdraw-tbtn" data-mtool="select" title="Select / Move">${DIC.select}</button>
        <button type="button" class="mdraw-tbtn" data-mtool="text" title="Text">${DIC.text}</button>
        <button type="button" class="mdraw-tbtn" data-mtool="rect" title="Rectangle">${DIC.rect}</button>
        <button type="button" class="mdraw-tbtn" data-mtool="ellipse" title="Circle">${DIC.ellipse}</button>
        <button type="button" class="mdraw-tbtn" data-mtool="diamond" title="Diamond">${DIC.diamond}</button>
        <button type="button" class="mdraw-tbtn" data-mtool="triangle" title="Triangle">${DIC.triangle}</button>
        <button type="button" class="mdraw-tbtn" data-mtool="line" title="Line">${DIC.line}</button>
        <button type="button" class="mdraw-tbtn" data-mtool="arrow" title="Arrow">${DIC.arrow}</button>
        <button type="button" class="mdraw-tbtn mdraw-chart-btn" id="mdraw-btn-chart" title="Add Chart">${DIC.chart}<span>Chart</span></button>
      </div>

      <div class="mdraw-subbar">
        <button type="button" class="mdraw-mini-btn" id="mdraw-btn-style" title="Color &amp; Stroke">
          <span class="mdraw-col-dot" id="mdraw-cur-col-dot" style="background:${strokeColor}"></span>
          <span>Style</span>
        </button>
        <button type="button" class="mdraw-mini-btn" id="mdraw-btn-undo" title="Undo">${DIC.undo}</button>
        <button type="button" class="mdraw-mini-btn" id="mdraw-btn-redo" title="Redo">${DIC.redo}</button>
        <button type="button" class="mdraw-mini-btn hide" id="mdraw-btn-edit-el">Edit</button>
        <button type="button" class="mdraw-mini-btn danger hide" id="mdraw-btn-del" title="Delete Selected">${DIC.trash}</button>
        <div style="flex:1"></div>
        <button type="button" class="mdraw-mini-btn" id="mdraw-zoom-out" title="Zoom Out">−</button>
        <button type="button" class="mdraw-mini-btn" id="mdraw-zoom-fit" title="Fit Canvas"><span id="mdraw-zoom-lbl">Fit</span></button>
        <button type="button" class="mdraw-mini-btn" id="mdraw-zoom-in" title="Zoom In">+</button>
      </div>

      <div class="mdraw-canvas-wrap">
        <div class="mdraw-stage">
          <svg class="mdraw-svg" viewBox="0 0 ${scene.width} ${scene.height}"></svg>
        </div>
      </div>

      <div class="editor-status-bar">
        <span id="mdraw-count-lbl">0 items</span>
        <div style="display:flex;gap:10px;align-items:center">
          <button type="button" class="mdraw-link-btn" id="mdraw-btn-clear">Clear</button>
          <button type="button" class="mdraw-link-btn" id="mdraw-btn-export-svg">Export SVG</button>
        </div>
      </div>
    `;

    // Wire toolbar controls
    container.querySelectorAll('[data-mtool]').forEach((b) => {
      b.addEventListener('click', () => {
        tool = b.dataset.mtool;
        if (tool !== 'select') selectedId = null;
        syncToolbar();
        renderCanvas();
      });
    });

    container.querySelector('#mdraw-btn-chart').addEventListener('click', () => openChartSheet(null, 'bar'));
    container.querySelector('#mdraw-btn-style').addEventListener('click', openStyleSheet);

    container.querySelector('#mdraw-btn-undo').addEventListener('click', () => {
      if (!undoStack.length) return;
      redoStack.push(serialize(scene));
      scene = parseOrCreate(undoStack.pop(), scene.title);
      selectedId = null;
      renderCanvas();
      syncToolbar();
      notifyChange();
    });

    container.querySelector('#mdraw-btn-redo').addEventListener('click', () => {
      if (!redoStack.length) return;
      undoStack.push(serialize(scene));
      scene = parseOrCreate(redoStack.pop(), scene.title);
      selectedId = null;
      renderCanvas();
      syncToolbar();
      notifyChange();
    });

    container.querySelector('#mdraw-btn-edit-el').addEventListener('click', () => {
      const selEl = selectedId ? scene.elements.find((e) => e.id === selectedId) : null;
      if (!selEl) return;
      if (selEl.type === 'chart') openChartSheet(selEl);
      else if (selEl.type === 'text') openTextSheet(selEl.x, selEl.y, selEl);
    });

    container.querySelector('#mdraw-btn-del').addEventListener('click', () => {
      if (!selectedId) return;
      pushUndo();
      scene.elements = scene.elements.filter((e) => e.id !== selectedId);
      scene.deletedIds[selectedId] = Date.now();
      selectedId = null;
      renderCanvas();
      syncToolbar();
      notifyChange();
    });

    container.querySelector('#mdraw-zoom-out').addEventListener('click', () => {
      zoom = Math.max(0.25, Number((effectiveScale() - 0.15).toFixed(2)));
      renderCanvas();
    });
    container.querySelector('#mdraw-zoom-fit').addEventListener('click', () => {
      zoom = 0;
      renderCanvas();
    });
    container.querySelector('#mdraw-zoom-in').addEventListener('click', () => {
      zoom = Math.min(2.0, Number((effectiveScale() + 0.15).toFixed(2)));
      renderCanvas();
    });

    container.querySelector('#mdraw-btn-clear').addEventListener('click', () => {
      if (!scene.elements.length) return;
      pushUndo();
      const now = Date.now();
      scene.elements.forEach((e) => { scene.deletedIds[e.id] = now; });
      scene.elements = [];
      selectedId = null;
      renderCanvas();
      syncToolbar();
      notifyChange();
      if (onToast) onToast('Canvas cleared', 'info');
    });

    container.querySelector('#mdraw-btn-export-svg').addEventListener('click', () => {
      const svgStr = sceneToStandaloneSvg(scene, { isDark: isDarkTheme(), tightCrop: true });
      const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(scene.title || 'drawing').replace(/\.gdraw$/i, '')}.svg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (onToast) onToast('Exported SVG', 'success');
    });

    // Touch & Mouse unified Pointer Events on SVG canvas!
    const svg = container.querySelector('.mdraw-svg');
    let activePointerId = null;

    svg.addEventListener('pointerdown', (e) => {
      if (activePointerId !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      activePointerId = e.pointerId;
      try { svg.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();

      const [px, py] = svgPoint(e);

      const resizeHandle = e.target.closest('[data-resize]');
      if (resizeHandle && selectedId && tool === 'select') {
        const el = scene.elements.find((x) => x.id === selectedId);
        if (el) {
          pushUndo();
          activeDrag = { mode: 'resize', el, startX: px, startY: py, origW: el.w || 100, origH: el.h || 80 };
          return;
        }
      }

      if (tool === 'select') {
        const g = e.target.closest('[data-el-id]');
        if (g) {
          const el = scene.elements.find((x) => x.id === g.dataset.elId);
          if (el) {
            selectedId = el.id;
            syncToolbar();
            renderCanvas();
            pushUndo();
            activeDrag = {
              mode: 'move',
              el,
              startX: px,
              startY: py,
              origX: el.x || 0,
              origY: el.y || 0,
              origPts: el.type === 'path' ? (el.points || []).map((p) => [p[0], p[1]]) : null
            };
            return;
          }
        }
        selectedId = null;
        syncToolbar();
        renderCanvas();
        return;
      }

      if (tool === 'text') {
        activePointerId = null;
        openTextSheet(px, py, null);
        return;
      }

      pushUndo();
      if (tool === 'pen') {
        const el = {
          id: genElId(),
          type: 'path',
          points: [[px, py]],
          stroke: strokeColor,
          sw: strokeWidth,
          updatedAt: Date.now()
        };
        scene.elements.push(el);
        selectedId = null;
        activeDrag = { mode: 'draw', el, startX: px, startY: py };
        renderCanvas();
        return;
      }

      const shapeEl = {
        id: genElId(),
        type: tool,
        x: px,
        y: py,
        w: 2,
        h: 2,
        stroke: strokeColor,
        fill: fillColor,
        sw: strokeWidth,
        updatedAt: Date.now()
      };
      scene.elements.push(shapeEl);
      selectedId = null;
      activeDrag = { mode: 'draw', el: shapeEl, startX: px, startY: py };
      renderCanvas();
    });

    svg.addEventListener('pointermove', (e) => {
      if (!activeDrag || e.pointerId !== activePointerId) return;
      e.preventDefault();
      const [px, py] = svgPoint(e);
      const { mode, el } = activeDrag;

      if (mode === 'draw') {
        if (el.type === 'path') {
          const last = el.points[el.points.length - 1];
          if (!last || Math.hypot(px - last[0], py - last[1]) >= 2.5) {
            el.points.push([px, py]);
            el.updatedAt = Date.now();
            renderCanvas();
          }
        } else {
          el.w = px - activeDrag.startX;
          el.h = py - activeDrag.startY;
          el.updatedAt = Date.now();
          renderCanvas();
        }
      } else if (mode === 'move') {
        const dx = px - activeDrag.startX;
        const dy = py - activeDrag.startY;
        if (el.type === 'path' && activeDrag.origPts) {
          el.points = activeDrag.origPts.map(([ox, oy]) => [ox + dx, oy + dy]);
        } else {
          el.x = activeDrag.origX + dx;
          el.y = activeDrag.origY + dy;
        }
        el.updatedAt = Date.now();
        renderCanvas();
      } else if (mode === 'resize') {
        el.w = Math.max(40, activeDrag.origW + (px - activeDrag.startX));
        el.h = Math.max(30, activeDrag.origH + (py - activeDrag.startY));
        el.updatedAt = Date.now();
        renderCanvas();
      }
    });

    const finishPointer = (e) => {
      if (e.pointerId !== activePointerId) return;
      activePointerId = null;
      if (!activeDrag) return;
      const finished = activeDrag;
      activeDrag = null;

      if (finished.mode === 'draw' && finished.el.type !== 'path') {
        if (Math.abs(finished.el.w) < 6 && Math.abs(finished.el.h) < 6) {
          finished.el.w = 130;
          finished.el.h = finished.el.type === 'line' || finished.el.type === 'arrow' ? 0 : 85;
        }
      }
      renderCanvas();
      syncToolbar();
      notifyChange();
    };

    svg.addEventListener('pointerup', finishPointer);
    svg.addEventListener('pointercancel', finishPointer);

    // Handle orientation / viewport resize smoothly
    const onResize = () => { if (zoom === 0) renderCanvas(); };
    global.addEventListener('resize', onResize);

    syncToolbar();
    requestAnimationFrame(renderCanvas);

    return {
      getScene: () => normalizeScene(scene),
      applyRemoteScene(nextScene) {
        scene = parseOrCreate(nextScene, scene.title);
        if (!activeDrag) {
          renderCanvas();
          syncToolbar();
        }
      },
      destroy() {
        global.removeEventListener('resize', onResize);
      }
    };
  }

  GM.Draw = {
    createDefaultScene,
    parseOrCreate,
    normalizeScene,
    serialize,
    mergeScenes,
    sceneToStandaloneSvg,
    renderThumbnailSvg,
    getStats,
    mountStudio
  };
})(window);
