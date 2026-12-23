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
    let tool = 'pen'; // select | pen | text | rect | ellipse | diamond | triangle | line | arrow
    let strokeColor = '#3b82f6';
    let fillColor = 'transparent';
    let strokeWidth = 2.5;
    let fontSize = 18;
    let selectedId = null;
    let isReadOnly = false;
    let undoStack = [];
    let redoStack = [];
    let activeDrag = null; // { mode: 'draw'|'move'|'resize', el, startX, startY, origX, origY, origW, origH, origPoints }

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

    function buildShell() {
      container.innerHTML = `
        <div class="draw-toolbar">
          <div class="draw-tb-grp" role="group" aria-label="Draw Tools">
            <button type="button" class="draw-tool-btn" data-tool="select" title="Select, Move & Resize (V)">Select</button>
            <button type="button" class="draw-tool-btn active" data-tool="pen" title="Freehand Draw (P)">Draw</button>
            <button type="button" class="draw-tool-btn" data-tool="text" title="Type Text (T)">Type</button>
          </div>
          <span class="draw-sep"></span>
          <div class="draw-tb-grp" role="group" aria-label="Shapes">
            <button type="button" class="draw-tool-btn" data-tool="rect" title="Rectangle">▭ Rect</button>
            <button type="button" class="draw-tool-btn" data-tool="ellipse" title="Circle / Ellipse">◯ Oval</button>
            <button type="button" class="draw-tool-btn" data-tool="diamond" title="Diamond">◇</button>
            <button type="button" class="draw-tool-btn" data-tool="triangle" title="Triangle">△</button>
            <button type="button" class="draw-tool-btn" data-tool="line" title="Straight Line">╱ Line</button>
            <button type="button" class="draw-tool-btn" data-tool="arrow" title="Arrow">➔ Arrow</button>
          </div>
          <span class="draw-sep"></span>
          <div class="draw-tb-grp" role="group" aria-label="Charts and Graphs">
            <button type="button" class="draw-tool-btn chart-btn" id="draw-btn-charts" title="Insert Bar Chart, Line Graph, Area, or Pie Chart">${(Glyph.Icons && Glyph.Icons.chartBar) || ''}<span>Charts &amp; Graphs ▾</span></button>
            <button type="button" class="draw-tool-btn hide" id="draw-btn-edit-chart" title="Edit Selected Chart Data">Edit Data…</button>
          </div>
          <span class="draw-sep"></span>
          <div class="draw-tb-grp">
            <label class="draw-color-lbl" title="Stroke / Text Color">
              <span>Color</span>
              <input type="color" id="draw-stroke-pick" value="${strokeColor}">
            </label>
            <div class="draw-mini-swatches" id="draw-stroke-swatches">
              ${STROKE_SWATCHES.slice(0, 6).map((c) => `<button type="button" class="draw-sw" data-sw-stroke="${c}" style="background:${c}" title="${c}"></button>`).join('')}
            </div>
            <label class="draw-color-lbl" title="Shape Fill Color">
              <span>Fill</span>
              <button type="button" class="draw-fill-none active" id="draw-fill-none" title="Transparent Fill">∅</button>
              <input type="color" id="draw-fill-pick" value="#3b82f6">
            </label>
            <select id="draw-sw-select" class="draw-select" title="Stroke Width">
              <option value="1.5">Thin</option>
              <option value="2.5" selected>Medium</option>
              <option value="4">Bold</option>
              <option value="6.5">Heavy</option>
            </select>
          </div>
          <div class="draw-spacer"></div>
          <div class="draw-tb-grp">
            <button type="button" class="draw-tool-btn hide" id="draw-btn-dup" title="Duplicate Selected">Dup</button>
            <button type="button" class="draw-tool-btn danger hide" id="draw-btn-del" title="Delete Selected (Del)">Delete</button>
            <button type="button" class="draw-tool-btn" id="draw-btn-clear" title="Clear Canvas">Clear</button>
            ${!isEmbedded ? '<button type="button" class="draw-tool-btn" id="draw-btn-export" title="Export SVG">SVG</button>' : ''}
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
        Glyph.UI.upgradeSelect(drawSwSel, { btnClass: 'glyph-select-size', minWidth: 106 });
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

    function renderCanvas() {
      const svg = container.querySelector('.draw-svg');
      if (!svg) return;
      svg.setAttribute('viewBox', `0 0 ${scene.width} ${scene.height}`);
      svg.setAttribute('width', String(scene.width));
      svg.setAttribute('height', String(scene.height));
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
      svg.innerHTML = elemsHtml + selBoxHtml;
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
        strokeWidth = parseFloat(e.target.value) || 2.5;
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
      svg.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || isReadOnly) return;
        const pt = svgPoint(e);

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
        if (tool === 'pen') {
          el = {
            id: genElId(),
            type: 'path',
            points: [[pt.x, pt.y]],
            stroke: strokeColor,
            sw: strokeWidth,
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
        if (!activeDrag) return;
        const pt = svgPoint(e);
        const { mode, el } = activeDrag;
        if (mode === 'draw') {
          if (el.type === 'path') {
            const last = el.points[el.points.length - 1];
            const dist = Math.hypot(pt.x - last[0], pt.y - last[1]);
            if (dist >= 2.5) {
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
        const el = activeDrag.el;
        activeDrag = null;
        if (el && el.type !== 'path' && el.type !== 'text' && el.type !== 'chart' && Math.abs(el.w) < 4 && Math.abs(el.h) < 4) {
          el.w = 110;
          el.h = 70;
        }
        syncToolbarState();
        renderCanvas();
        notifyChanged();
      };

      window.addEventListener('mousemove', onWinMove);
      window.addEventListener('mouseup', onWinUp);
      void onOpenShare;

      return {
        destroy() {
          window.removeEventListener('mousemove', onWinMove);
          window.removeEventListener('mouseup', onWinUp);
        }
      };
    }

    buildShell();

    return {
      loadScene(nextScene) {
        scene = parseOrCreate(nextScene);
        selectedId = null;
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
