'use strict';

/**
 * Pure-Node OOXML (.xlsx) Reader & Writer for Glyph
 *
 * Zero external dependencies — built directly on Node's built-in `zlib` + IEEE 802.3 CRC-32.
 * Supports:
 *   - Multi-sheet workbooks
 *   - Shared strings (plain & rich-text <r><t>), inline strings, booleans, formulas, Excel serial dates
 *   - Cell fill colors (RGB / ARGB), font colors, bold, italic, horizontal alignment, column widths
 *   - Clean canonical JSON workbook model + 100% Excel / LibreOffice / Google Sheets compatible .xlsx export
 */

const zlib = require('zlib');

/* ---------- CRC-32 Table ---------- */
const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/* ---------- Minimal Standards-Compliant ZIP Reader & Writer ---------- */
function readZipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new Error('Not a valid ZIP / XLSX file.');
  }
  // Locate End of Central Directory (0x06054b50) scanning backwards from end
  const minOffset = Math.max(0, buf.length - 65557);
  let eocdPos = -1;
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error('Could not locate ZIP central directory in XLSX file.');
  }
  const totalEntries = buf.readUInt16LE(eocdPos + 10);
  const cdOffset = buf.readUInt32LE(eocdPos + 16);

  const entries = new Map();
  let pos = cdOffset;
  for (let i = 0; i < totalEntries && pos + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOff = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8').replace(/^\/+/, '');
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    if (localHeaderOff + 30 > buf.length || buf.readUInt32LE(localHeaderOff) !== 0x04034b50) continue;
    const lNameLen = buf.readUInt16LE(localHeaderOff + 26);
    const lExtraLen = buf.readUInt16LE(localHeaderOff + 28);
    const dataStart = localHeaderOff + 30 + lNameLen + lExtraLen;
    const compSlice = buf.subarray(dataStart, dataStart + compSize);

    let raw;
    if (method === 0) {
      raw = Buffer.from(compSlice);
    } else if (method === 8) {
      raw = zlib.inflateRawSync(compSlice);
    } else {
      continue;
    }
    entries.set(name, raw);
  }
  return entries;
}

function writeZipEntries(fileList) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const item of fileList) {
    const nameBuf = Buffer.from(String(item.name).replace(/^\/+/, ''), 'utf8');
    const rawBuf = Buffer.isBuffer(item.data) ? item.data : Buffer.from(String(item.data || ''), 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf, { level: 6 });
    const crc = crc32(rawBuf);

    // Local file header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(8, 8); // deflate
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compBuf.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, compBuf);

    // Central directory header (46 bytes + name)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8
    cdh.writeUInt16LE(8, 10); // deflate
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(compBuf.length, 20);
    cdh.writeUInt32LE(rawBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);

    cdParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + compBuf.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(fileList.length, 8);
  eocd.writeUInt16LE(fileList.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

/* ---------- XML Helpers ---------- */
function xmlEsc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const ATTR_RE_CACHE = new Map();

function xmlUnesc(str) {
  const s = String(str || '');
  if (s.indexOf('&') === -1 && s.indexOf('_x') === -1) return s;
  return s
    .replace(/_x([0-9a-fA-F]{4})_/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#x([0-9a-fA-F]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function getAttr(tagAttrs, name) {
  if (!tagAttrs) return '';
  let re = ATTR_RE_CACHE.get(name);
  if (!re) {
    re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
    ATTR_RE_CACHE.set(name, re);
  }
  const m = re.exec(tagAttrs);
  return m ? xmlUnesc(m[1] !== undefined ? m[1] : m[2]) : '';
}

function fastAttr(str, key) {
  // Fast zero-regex extractor for common ` key="val"` attributes in OOXML rows/cells
  const needle = ` ${key}="`;
  const idx = str.indexOf(needle);
  if (idx >= 0) {
    const start = idx + needle.length;
    const end = str.indexOf('"', start);
    if (end >= 0) return str.slice(start, end);
  }
  return getAttr(str, key);
}

function colLettersToIndex(letters) {
  let n = 0;
  const s = String(letters || '').toUpperCase();
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code < 65 || code > 90) break;
    n = n * 26 + (code - 64);
  }
  return Math.max(0, n - 1);
}

function indexToColLetters(idx) {
  let n = Number(idx) + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || 'A';
}

function argbToHex(rawRgb) {
  const s = String(rawRgb || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{8}$/i.test(s)) {
    if (s.slice(0, 2).toUpperCase() === '00') return '';
    return '#' + s.slice(2).toLowerCase();
  }
  if (/^[0-9a-f]{6}$/i.test(s)) {
    return '#' + s.toLowerCase();
  }
  return '';
}

const DEFAULT_OFFICE_THEME = [
  '#ffffff', '#000000', '#e7e6e6', '#44546a', '#4472c4', '#ed7d31',
  '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47', '#0563c1', '#954f72'
];

const OOXML_INDEXED_COLORS = [
  '#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff',
  '#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff',
  '#800000', '#008000', '#000080', '#808000', '#800080', '#008080', '#c0c0c0', '#808080',
  '#9999ff', '#993366', '#ffffcc', '#ccffff', '#660066', '#ff8080', '#0066cc', '#ccccff',
  '#000080', '#ff00ff', '#ffff00', '#00ffff', '#800080', '#800000', '#008080', '#0000ff',
  '#00ccff', '#ccffff', '#ccffcc', '#ffff99', '#99ccff', '#ff99cc', '#cc99ff', '#ffcc99',
  '#3366ff', '#33cccc', '#99cc00', '#ffcc00', '#ff9900', '#ff6600', '#666699', '#969696',
  '#003366', '#339966', '#003300', '#333300', '#993300', '#993366', '#333399', '#333333'
];

function applyColorTint(hex, tint) {
  if (!hex || !Number.isFinite(tint) || Math.abs(tint) < 0.001) return hex;
  const s = hex.replace(/^#/, '');
  if (s.length !== 6) return hex;
  let r = parseInt(s.slice(0, 2), 16) / 255;
  let g = parseInt(s.slice(2, 4), 16) / 255;
  let b = parseInt(s.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, sat = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  l = Math.max(0, Math.min(1, l));
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  if (sat === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = (v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function parseThemeColors(themeXml) {
  const palette = DEFAULT_OFFICE_THEME.slice();
  if (!themeXml) return palette;
  const order = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
  order.forEach((tag, idx) => {
    const m = themeXml.match(new RegExp(`<a:${tag}[^>]*>([\\s\\S]*?)<\\/a:${tag}>`, 'i'));
    if (!m) return;
    const srgb = m[1].match(/<a:srgbClr\b[^>]*val=["']([0-9a-f]{6})["']/i);
    if (srgb) { palette[idx] = '#' + srgb[1].toLowerCase(); return; }
    const sys = m[1].match(/<a:sysClr\b[^>]*lastClr=["']([0-9a-f]{6})["']/i);
    if (sys) palette[idx] = '#' + sys[1].toLowerCase();
  });
  return palette;
}

function resolveXmlColor(colorAttrStr, themeColors) {
  if (!colorAttrStr) return '';
  const rgb = argbToHex(getAttr(colorAttrStr, 'rgb'));
  if (rgb) return rgb;
  const themeAttr = getAttr(colorAttrStr, 'theme');
  if (themeAttr !== '') {
    const tIdx = Number(themeAttr);
    const base = (themeColors && themeColors[tIdx]) || DEFAULT_OFFICE_THEME[tIdx] || '';
    if (base) {
      const tintAttr = getAttr(colorAttrStr, 'tint');
      return tintAttr !== '' ? applyColorTint(base, Number(tintAttr)) : base;
    }
  }
  const idxAttr = getAttr(colorAttrStr, 'indexed');
  if (idxAttr !== '') {
    const ii = Number(idxAttr);
    if (ii >= 0 && ii < OOXML_INDEXED_COLORS.length) return OOXML_INDEXED_COLORS[ii];
  }
  return '';
}

function classifyExcelNumFmt(numFmtId, customFmtMap) {
  const id = Number(numFmtId) || 0;
  if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) return 'date';
  if (id === 9 || id === 10) return 'percent';
  if (id >= 5 && id <= 8) return 'currency';
  if (id === 1 || id === 3 || id === 37 || id === 38) return 'integer';
  if (id === 2 || id === 4 || id === 39 || id === 40) return 'number';
  const code = customFmtMap.get(id);
  if (!code) return '';
  const firstSec = code.split(';')[0] || code;
  const cleaned = firstSec.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').toLowerCase();
  if (/(?:yy|mm|dd)/.test(cleaned) && !/#|0\.0/.test(cleaned)) return 'date';
  if (cleaned.includes('%')) return 'percent';
  if (/[$€£₹¥]/.test(firstSec)) return 'currency';
  if (/#,##0(?:\.0+)?/.test(cleaned)) return cleaned.includes('.') ? 'number' : 'integer';
  if (/0\.0+/.test(cleaned)) return 'number';
  return '';
}

function cleanExcelNumericString(rawStr) {
  const trimmed = String(rawStr ?? '').trim();
  if (!trimmed) return '';
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return trimmed;
  if (Object.is(n, -0)) return '0';
  if (Number.isInteger(n)) return String(n);
  // Strip floating-point representation dust like 0.30000000000000004 or 1.0000000000000002
  const cleaned = Number(n.toPrecision(12));
  return Number.isInteger(cleaned) ? String(cleaned) : String(cleaned);
}

function parseA1RangeRef(refStr) {
  const m = String(refStr || '').trim().match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i);
  if (!m) return null;
  const c1 = colLettersToIndex(m[1]);
  const r1 = Math.max(0, Number(m[2]) - 1);
  const c2 = m[3] ? colLettersToIndex(m[3]) : c1;
  const r2 = m[4] ? Math.max(0, Number(m[4]) - 1) : r1;
  return {
    r1: Math.min(r1, r2),
    c1: Math.min(c1, c2),
    r2: Math.max(r1, r2),
    c2: Math.max(c1, c2)
  };
}

function hexToArgb(hex) {
  const s = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(s)) return 'FF' + s.toUpperCase();
  if (/^[0-9a-f]{3}$/i.test(s)) {
    return 'FF' + (s[0] + s[0] + s[1] + s[1] + s[2] + s[2]).toUpperCase();
  }
  return '';
}

function isExcelDateFormat(numFmtId, customFmtMap) {
  const id = Number(numFmtId);
  if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) return true;
  const code = customFmtMap.get(id);
  if (!code) return false;
  const cleaned = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').toLowerCase();
  return /(?:yy|mm|dd)/.test(cleaned) && !/#|0\.0/.test(cleaned);
}

function excelSerialToDateString(serial) {
  const num = Number(serial);
  if (!Number.isFinite(num) || num < 1 || num > 2958465) return String(serial);
  // Excel epoch: 1899-12-30 (accounts for Lotus 1-2-3 1900 leap year bug)
  const ms = Math.round((num - 25569) * 86400 * 1000);
  const d = new Date(ms);
  if (isNaN(d.getTime())) return String(serial);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${mm}/${dd}/${yyyy}`;
}

function isXlsxFile(filePath, buf) {
  if (/\.xlsx$/i.test(String(filePath || ''))) {
    if (!buf || !buf.length) return true;
    return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  }
  return false;
}

/* ---------- OOXML Parser (High-Speed Linear Scanner) ---------- */
function parseSharedStrings(xml) {
  const list = [];
  if (!xml) return list;
  const len = xml.length;
  let pos = 0;
  while (pos < len) {
    const siStart = xml.indexOf('<si', pos);
    if (siStart < 0) break;
    const chAfter = xml.charCodeAt(siStart + 3);
    if (chAfter !== 62 && chAfter !== 32 && chAfter !== 47 && chAfter !== 9) {
      pos = siStart + 3;
      continue;
    }
    const siOpenEnd = xml.indexOf('>', siStart + 3);
    if (siOpenEnd < 0) break;
    if (xml.charCodeAt(siOpenEnd - 1) === 47) {
      list.push('');
      pos = siOpenEnd + 1;
      continue;
    }
    const siEnd = xml.indexOf('</si>', siOpenEnd + 1);
    if (siEnd < 0) break;

    const siInner = xml.slice(siOpenEnd + 1, siEnd);
    let text = '';
    let tp = 0;
    const siLen = siInner.length;
    while (tp < siLen) {
      const tStart = siInner.indexOf('<t', tp);
      if (tStart < 0) break;
      const tch = siInner.charCodeAt(tStart + 2);
      if (tch !== 62 && tch !== 32 && tch !== 47) {
        tp = tStart + 2;
        continue;
      }
      const tOpenEnd = siInner.indexOf('>', tStart + 2);
      if (tOpenEnd < 0) break;
      if (siInner.charCodeAt(tOpenEnd - 1) === 47) {
        tp = tOpenEnd + 1;
        continue;
      }
      const tEnd = siInner.indexOf('</t>', tOpenEnd + 1);
      if (tEnd < 0) break;
      text += xmlUnesc(siInner.slice(tOpenEnd + 1, tEnd));
      tp = tEnd + 4;
    }
    list.push(text);
    pos = siEnd + 5;
  }
  return list;
}

function parseStyles(xml, themeColors = DEFAULT_OFFICE_THEME) {
  const customNumFmts = new Map();
  const fonts = [];
  const fills = [];
  const xfs = [];
  if (!xml) return { customNumFmts, fonts, fills, xfs };

  // Custom number formats
  const nfRe = /<numFmt\b([^>]*?)\/?>/gi;
  let m;
  while ((m = nfRe.exec(xml)) !== null) {
    const id = Number(getAttr(m[1], 'numFmtId'));
    const code = getAttr(m[1], 'formatCode');
    if (Number.isFinite(id) && code) customNumFmts.set(id, code);
  }

  // Fonts
  const fontsBlock = xml.match(/<fonts\b[^>]*>([\s\S]*?)<\/fonts>/i);
  if (fontsBlock) {
    const fRe = /<font\b[^>]*>([\s\S]*?)<\/font>/gi;
    while ((m = fRe.exec(fontsBlock[1])) !== null) {
      const fBody = m[1];
      const bold = /<b(?:\s+val=["'](?:1|true)["'])?\s*\/?>/i.test(fBody) && !/<b\s+val=["'](?:0|false)["']/i.test(fBody);
      const italic = /<i(?:\s+val=["'](?:1|true)["'])?\s*\/?>/i.test(fBody) && !/<i\s+val=["'](?:0|false)["']/i.test(fBody);
      const underline = /<u(?:\s+val=["'](?!none)[^"']+["'])?\s*\/?>/i.test(fBody);
      const strike = /<strike(?:\s+val=["'](?:1|true)["'])?\s*\/?>/i.test(fBody) && !/<strike\s+val=["'](?:0|false)["']/i.test(fBody);
      const szM = fBody.match(/<sz\b([^>]*?)\/?>/i);
      const sz = szM ? Number(getAttr(szM[1], 'val')) : 0;
      const colM = fBody.match(/<color\b([^>]*?)\/?>/i);
      let fg = colM ? resolveXmlColor(colM[1], themeColors) : '';
      if (fg === '#000000') fg = '';
      fonts.push({ bold, italic, underline, strike, fs: Number.isFinite(sz) && sz >= 8 && sz <= 36 ? Math.round(sz) : 0, fg });
    }
  }

  // Fills
  const fillsBlock = xml.match(/<fills\b[^>]*>([\s\S]*?)<\/fills>/i);
  if (fillsBlock) {
    const fillRe = /<fill\b[^>]*>([\s\S]*?)<\/fill>/gi;
    while ((m = fillRe.exec(fillsBlock[1])) !== null) {
      const fb = m[1];
      const patM = fb.match(/<patternFill\b([^>]*)>([\s\S]*?)<\/patternFill>/i);
      let bg = '';
      if (patM) {
        const patType = getAttr(patM[1], 'patternType').toLowerCase();
        if (patType === 'solid') {
          const fgM = patM[2].match(/<fgColor\b([^>]*?)\/?>/i);
          if (fgM) {
            const hex = resolveXmlColor(fgM[1], themeColors);
            if (hex && hex !== '#ffffff') bg = hex;
          }
        }
      }
      fills.push({ bg });
    }
  }

  // CellXfs
  const xfsBlock = xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/i);
  if (xfsBlock) {
    const xfRe = /<xf\b([^>]*?)(?:\/>|>([\s\S]*?)<\/xf>)/gi;
    while ((m = xfRe.exec(xfsBlock[1])) !== null) {
      const attrs = m[1];
      const inner = m[2] || '';
      const fontId = Number(getAttr(attrs, 'fontId')) || 0;
      const fillId = Number(getAttr(attrs, 'fillId')) || 0;
      const numFmtId = Number(getAttr(attrs, 'numFmtId')) || 0;
      const alignM = inner.match(/<alignment\b([^>]*?)\/?>/i);
      const align = alignM ? getAttr(alignM[1], 'horizontal').toLowerCase() : '';
      const valign = alignM ? getAttr(alignM[1], 'vertical').toLowerCase() : '';
      const wrapText = alignM ? getAttr(alignM[1], 'wrapText') === '1' || getAttr(alignM[1], 'wrapText').toLowerCase() === 'true' : false;
      const f = fonts[fontId] || {};
      const fl = fills[fillId] || {};
      const numFmtKind = classifyExcelNumFmt(numFmtId, customNumFmts);
      xfs.push({
        bg: fl.bg || '',
        fg: f.fg || '',
        b: Boolean(f.bold),
        i: Boolean(f.italic),
        u: Boolean(f.underline),
        s: Boolean(f.strike),
        fs: f.fs || 0,
        align: ['left', 'center', 'right'].includes(align) ? align : '',
        valign: ['top', 'center', 'bottom'].includes(valign) ? valign : '',
        wrap: wrapText ? 'wrap' : '',
        fmt: numFmtKind && numFmtKind !== 'date' ? numFmtKind : '',
        isDate: numFmtKind === 'date' || isExcelDateFormat(numFmtId, customNumFmts)
      });
    }
  }

  return { customNumFmts, fonts, fills, xfs };
}

function parseWorksheetXml(xml, sharedStrings, styles) {
  const rows = [];
  const colWidths = [];
  const rowHeights = {};
  const merges = [];
  const hiddenColsSet = new Set();
  const hiddenRowsSet = new Set();
  let autoFilter = null;
  let maxCol = 0;

  // Column widths & hidden columns
  const colsBlock = xml.match(/<cols\b[^>]*>([\s\S]*?)<\/cols>/i);
  if (colsBlock) {
    const cRe = /<col\b([^>]*?)\/?>/gi;
    let cm;
    while ((cm = cRe.exec(colsBlock[1])) !== null) {
      const min = Math.max(1, Number(getAttr(cm[1], 'min')) || 1);
      const max = Math.min(200, Math.max(min, Number(getAttr(cm[1], 'max')) || min));
      const widthChars = Number(getAttr(cm[1], 'width'));
      const isHiddenCol = getAttr(cm[1], 'hidden') === '1' || getAttr(cm[1], 'hidden').toLowerCase() === 'true';
      if (Number.isFinite(widthChars) && widthChars > 0) {
        const px = Math.max(52, Math.min(540, Math.round(widthChars * 7.8 + 14)));
        for (let ci = min - 1; ci < max; ci++) colWidths[ci] = px;
      }
      if (isHiddenCol) {
        for (let ci = min - 1; ci < max; ci++) hiddenColsSet.add(ci);
      }
    }
  }

  // Merged cells (<mergeCells><mergeCell ref="A1:H1"/></mergeCells>)
  const mcBlock = xml.match(/<mergeCells\b[^>]*>([\s\S]*?)<\/mergeCells>/i);
  if (mcBlock) {
    const mcRe = /<mergeCell\b([^>]*?)\/?>/gi;
    let mm;
    while ((mm = mcRe.exec(mcBlock[1])) !== null) {
      const range = parseA1RangeRef(getAttr(mm[1], 'ref'));
      if (range && (range.r2 > range.r1 || range.c2 > range.c1)) {
        merges.push(range);
      }
    }
  }

  // AutoFilter (<autoFilter ref="A7:H111"/>)
  const afM = xml.match(/<autoFilter\b([^>]*?)(?:\/>|>)/i);
  if (afM) {
    const afRange = parseA1RangeRef(getAttr(afM[1], 'ref'));
    if (afRange) autoFilter = afRange;
  }

  // Frozen rows & columns from <pane xSplit="..." ySplit="..."/>
  let frozenRows = 0;
  let frozenCols = 0;
  const paneM = xml.match(/<pane\b([^>]*?)\/?>/i);
  if (paneM) {
    const ys = Number(getAttr(paneM[1], 'ySplit'));
    const xs = Number(getAttr(paneM[1], 'xSplit'));
    if (Number.isFinite(ys) && ys > 0) frozenRows = Math.round(ys);
    if (Number.isFinite(xs) && xs > 0) frozenCols = Math.round(xs);
  }

  // Rows and cells — fast single-pass linear scanner (zero regex backtracking)
  const sdStartTag = xml.indexOf('<sheetData');
  let sdStart = 0;
  let sdEnd = xml.length;
  if (sdStartTag >= 0) {
    const gt = xml.indexOf('>', sdStartTag);
    if (gt >= 0 && xml.charCodeAt(gt - 1) !== 47) {
      sdStart = gt + 1;
      const closeSd = xml.indexOf('</sheetData>', sdStart);
      if (closeSd >= 0) sdEnd = closeSd;
    } else {
      sdStart = sdEnd;
    }
  }

  let rPos = sdStart;
  let autoRowIdx = 0;
  while (rPos < sdEnd) {
    const rowOpen = xml.indexOf('<row', rPos);
    if (rowOpen < 0 || rowOpen >= sdEnd) break;
    const rCh = xml.charCodeAt(rowOpen + 4);
    if (rCh !== 62 && rCh !== 32 && rCh !== 47 && rCh !== 9) {
      rPos = rowOpen + 4;
      continue;
    }
    const rowTagEnd = xml.indexOf('>', rowOpen + 4);
    if (rowTagEnd < 0 || rowTagEnd >= sdEnd) break;
    const rowSelfClosed = xml.charCodeAt(rowTagEnd - 1) === 47;
    const rowAttrStr = xml.slice(rowOpen + 4, rowSelfClosed ? rowTagEnd - 1 : rowTagEnd);

    const rAttrStr = fastAttr(rowAttrStr, 'r');
    const rAttr = rAttrStr ? Number(rAttrStr) : NaN;
    const rowIdx = Number.isFinite(rAttr) && rAttr >= 1 ? rAttr - 1 : autoRowIdx;
    autoRowIdx = rowIdx + 1;

    if (rowAttrStr.indexOf('ht=') >= 0) {
      const htPt = Number(fastAttr(rowAttrStr, 'ht'));
      if (Number.isFinite(htPt) && htPt > 0) {
        rowHeights[rowIdx] = Math.max(20, Math.min(420, Math.round(htPt * 1.333)));
      }
    }

    if (rowAttrStr.indexOf('hidden') >= 0) {
      const hid = fastAttr(rowAttrStr, 'hidden');
      if (hid === '1' || hid.toLowerCase() === 'true') hiddenRowsSet.add(rowIdx);
    }

    while (rows.length <= rowIdx) rows.push([]);
    if (rowSelfClosed) {
      rPos = rowTagEnd + 1;
      continue;
    }

    const rowClose = xml.indexOf('</row>', rowTagEnd + 1);
    if (rowClose < 0 || rowClose > sdEnd) break;
    const rowArr = rows[rowIdx];

    let cPos = rowTagEnd + 1;
    let autoColIdx = 0;
    while (cPos < rowClose) {
      const cOpen = xml.indexOf('<c', cPos);
      if (cOpen < 0 || cOpen >= rowClose) break;
      const cCh = xml.charCodeAt(cOpen + 2);
      if (cCh !== 62 && cCh !== 32 && cCh !== 47 && cCh !== 9) {
        cPos = cOpen + 2;
        continue;
      }
      const cTagEnd = xml.indexOf('>', cOpen + 2);
      if (cTagEnd < 0 || cTagEnd >= rowClose) break;
      const cSelfClosed = xml.charCodeAt(cTagEnd - 1) === 47;
      const cAttrStr = xml.slice(cOpen + 2, cSelfClosed ? cTagEnd - 1 : cTagEnd);

      let cInnerStart = cTagEnd + 1;
      let cInnerEnd = cInnerStart;
      if (cSelfClosed) {
        cPos = cTagEnd + 1;
      } else {
        const cClose = xml.indexOf('</c>', cInnerStart);
        if (cClose < 0 || cClose > rowClose) break;
        cInnerEnd = cClose;
        cPos = cClose + 4;
      }

      const ref = fastAttr(cAttrStr, 'r');
      let colIdx = autoColIdx;
      if (ref) {
        let n = 0;
        let hasL = false;
        for (let k = 0; k < ref.length; k++) {
          const code = ref.charCodeAt(k);
          if (code >= 65 && code <= 90) {
            n = n * 26 + (code - 64);
            hasL = true;
          } else if (code >= 97 && code <= 122) {
            n = n * 26 + (code - 96);
            hasL = true;
          } else break;
        }
        if (hasL) colIdx = Math.max(0, n - 1);
      }
      autoColIdx = colIdx + 1;

      const t = cAttrStr.indexOf(' t=') >= 0 ? fastAttr(cAttrStr, 't') : '';
      const sStr = cAttrStr.indexOf(' s=') >= 0 ? fastAttr(cAttrStr, 's') : '';
      const xf = sStr ? styles.xfs[Number(sStr)] || null : null;

      let val = '';
      let formula = '';
      if (cInnerEnd > cInnerStart) {
        const cInner = xml.slice(cInnerStart, cInnerEnd);
        // Optional formula <f>
        const fOpen = cInner.indexOf('<f');
        if (fOpen >= 0) {
          const fCh = cInner.charCodeAt(fOpen + 2);
          if (fCh === 62 || fCh === 32) {
            const fGt = cInner.indexOf('>', fOpen + 2);
            if (fGt >= 0 && cInner.charCodeAt(fGt - 1) !== 47) {
              const fEnd = cInner.indexOf('</f>', fGt + 1);
              if (fEnd >= 0) {
                const rawF = cInner.slice(fGt + 1, fEnd).trim();
                if (rawF) formula = '=' + xmlUnesc(rawF);
              }
            }
          }
        }

        if (t === 'inlineStr') {
          let tp = 0;
          const ciLen = cInner.length;
          while (tp < ciLen) {
            const tOpen = cInner.indexOf('<t', tp);
            if (tOpen < 0) break;
            const tGt = cInner.indexOf('>', tOpen + 2);
            if (tGt < 0) break;
            const tEnd = cInner.indexOf('</t>', tGt + 1);
            if (tEnd < 0) break;
            val += xmlUnesc(cInner.slice(tGt + 1, tEnd));
            tp = tEnd + 4;
          }
        } else {
          const vOpen = cInner.indexOf('<v');
          if (vOpen >= 0) {
            const vGt = cInner.indexOf('>', vOpen + 2);
            if (vGt >= 0 && cInner.charCodeAt(vGt - 1) !== 47) {
              const vEnd = cInner.indexOf('</v>', vGt + 1);
              if (vEnd >= 0) {
                const rawV = cInner.slice(vGt + 1, vEnd);
                if (t === 's') {
                  const ssIdx = Number(rawV);
                  val = ssIdx >= 0 && ssIdx < sharedStrings.length ? sharedStrings[ssIdx] : '';
                } else if (t === 'b') {
                  val = rawV.trim() === '1' ? 'TRUE' : 'FALSE';
                } else if (t === 'str' || t === 'e') {
                  val = xmlUnesc(rawV);
                } else {
                  const trimmed = rawV.trim();
                  if (xf && xf.isDate && trimmed && !isNaN(Number(trimmed))) {
                    val = excelSerialToDateString(Number(trimmed));
                  } else {
                    val = cleanExcelNumericString(trimmed);
                  }
                }
              }
            }
          }
        }
      }

      const hasStyle = Boolean(xf && (xf.bg || xf.fg || xf.b || xf.i || xf.u || xf.s || xf.fs || xf.align || xf.valign || xf.wrap || xf.fmt));
      if (!val && !formula && !hasStyle) continue;

      while (rowArr.length <= colIdx) rowArr.push(null);
      if (hasStyle || formula) {
        const cellObj = { v: val };
        if (formula) cellObj.f = formula;
        if (xf && xf.bg) cellObj.bg = xf.bg;
        if (xf && xf.fg) cellObj.fg = xf.fg;
        if (xf && xf.b) cellObj.b = true;
        if (xf && xf.i) cellObj.i = true;
        if (xf && xf.u) cellObj.u = true;
        if (xf && xf.s) cellObj.s = true;
        if (xf && xf.fs && xf.fs !== 11) cellObj.fs = xf.fs;
        if (xf && xf.align) cellObj.align = xf.align;
        if (xf && xf.valign) cellObj.valign = xf.valign;
        if (xf && xf.wrap) cellObj.wrap = xf.wrap;
        if (xf && xf.fmt) cellObj.fmt = xf.fmt;
        rowArr[colIdx] = cellObj;
      } else {
        rowArr[colIdx] = val;
      }
      if (colIdx + 1 > maxCol) maxCol = colIdx + 1;
    }

    rPos = rowClose + 6;
  }

  // Trim trailing completely empty rows (keep at least 1 row)
  while (rows.length > 1 && rows[rows.length - 1].every((c) => c === null || c === '')) {
    rows.pop();
  }

  // Ensure sensible minimum column widths
  const finalColCount = Math.max(maxCol, colWidths.length, 6);
  const widths = [];
  for (let c = 0; c < finalColCount; c++) {
    widths.push(colWidths[c] || 140);
  }

  const out = {
    colWidths: widths,
    frozenRows,
    frozenCols,
    hiddenRows: [...hiddenRowsSet].filter((r) => r < rows.length).sort((a, b) => a - b),
    hiddenCols: [...hiddenColsSet].filter((c) => c < finalColCount).sort((a, b) => a - b),
    merges,
    rowHeights,
    tableTheme: 'default',
    rows
  };
  if (autoFilter) out.autoFilter = autoFilter;
  return out;
}

function parseXlsxBuffer(buf) {
  const entries = readZipEntries(buf);
  const workbookXml = entries.get('xl/workbook.xml')?.toString('utf8') || '';
  const relsXml = entries.get('xl/_rels/workbook.xml.rels')?.toString('utf8') || '';
  const sharedStringsXml = entries.get('xl/sharedStrings.xml')?.toString('utf8') || '';
  const stylesXml = entries.get('xl/styles.xml')?.toString('utf8') || '';
  const themeXml = entries.get('xl/theme/theme1.xml')?.toString('utf8') || '';

  const themeColors = parseThemeColors(themeXml);
  const sharedStrings = parseSharedStrings(sharedStringsXml);
  const styles = parseStyles(stylesXml, themeColors);

  // Build rId -> Target path map
  const relMap = new Map();
  const relRe = /<Relationship\b([^>]*?)\/?>/gi;
  let rm;
  while ((rm = relRe.exec(relsXml)) !== null) {
    const id = getAttr(rm[1], 'Id');
    let target = getAttr(rm[1], 'Target');
    if (id && target) {
      target = target.replace(/^\/+/, '');
      if (!target.startsWith('xl/')) target = 'xl/' + target.replace(/^\.\//, '');
      relMap.set(id, target);
    }
  }

  const sheets = [];
  const sheetRe = /<sheet\b([^>]*?)\/?>/gi;
  let sm;
  while ((sm = sheetRe.exec(workbookXml)) !== null) {
    const name = getAttr(sm[1], 'name') || `Sheet${sheets.length + 1}`;
    const rId = getAttr(sm[1], 'r:id') || getAttr(sm[1], 'id');
    const targetPath = relMap.get(rId) || `xl/worksheets/sheet${sheets.length + 1}.xml`;
    const sheetXml = entries.get(targetPath)?.toString('utf8') || '';
    const parsed = parseWorksheetXml(sheetXml, sharedStrings, styles);
    sheets.push({
      name,
      ...parsed
    });
  }

  if (!sheets.length) {
    sheets.push({
      name: 'Sheet1',
      colWidths: [140, 140, 140, 140, 140, 140],
      frozenRows: 1,
      tableTheme: 'default',
      rows: [['Column A', 'Column B', 'Column C', 'Column D']]
    });
  }

  return {
    v: 1,
    kind: 'glyph-workbook',
    activeSheet: 0,
    sheets
  };
}

/* ---------- OOXML Writer ---------- */
function normalizeCell(cell) {
  if (cell === null || cell === undefined || cell === '') return null;
  if (typeof cell === 'object') {
    const v = cell.v !== undefined && cell.v !== null ? String(cell.v) : '';
    const f = cell.f ? String(cell.f) : '';
    const bg = cell.bg ? String(cell.bg) : '';
    const fg = cell.fg ? String(cell.fg) : '';
    const b = Boolean(cell.b);
    const i = Boolean(cell.i);
    const u = Boolean(cell.u);
    const s = Boolean(cell.s);
    const fs = Number(cell.fs) >= 8 && Number(cell.fs) <= 36 ? Math.round(Number(cell.fs)) : 0;
    const align = ['left', 'center', 'right'].includes(cell.align) ? cell.align : '';
    const valign = ['top', 'center', 'bottom'].includes(cell.valign) ? cell.valign : '';
    const wrap = ['wrap', 'clip', 'overflow'].includes(cell.wrap) ? cell.wrap : '';
    const border = cell.border ? String(cell.border) : '';
    const fmt = cell.fmt ? String(cell.fmt) : '';
    if (!v && !f && !bg && !fg && !b && !i && !u && !s && !fs && !align && !valign && !wrap && !border && !fmt) return null;
    return { v, f, bg, fg, b, i, u, s, fs, align, valign, wrap, border, fmt };
  }
  return { v: String(cell), f: '', bg: '', fg: '', b: false, i: false, u: false, s: false, fs: 0, align: '', valign: '', wrap: '', border: '', fmt: '' };
}

function buildXlsxBuffer(workbookInput) {
  const wb =
    typeof workbookInput === 'string'
      ? JSON.parse(workbookInput)
      : workbookInput && typeof workbookInput === 'object'
        ? workbookInput
        : { sheets: [] };

  const sheets = Array.isArray(wb.sheets) && wb.sheets.length
    ? wb.sheets
    : [{ name: 'Sheet1', colWidths: [140, 140, 140, 140], frozenRows: 1, rows: [[]] }];

  // Deduplicated shared strings & styles registries
  const ssList = [];
  const ssMap = new Map();
  const internString = (str) => {
    const s = String(str);
    if (ssMap.has(s)) return ssMap.get(s);
    const idx = ssList.length;
    ssList.push(s);
    ssMap.set(s, idx);
    return idx;
  };

  // Fonts: index 0 is default
  const fontList = [{ b: false, i: false, u: false, s: false, fs: 11, fg: '' }];
  const fontMap = new Map([['0|0|0|0|11|', 0]]);
  const internFont = (b, i, u, s, fs, fg) => {
    const size = fs >= 8 && fs <= 36 ? fs : 11;
    const key = `${b ? 1 : 0}|${i ? 1 : 0}|${u ? 1 : 0}|${s ? 1 : 0}|${size}|${fg || ''}`;
    if (fontMap.has(key)) return fontMap.get(key);
    const idx = fontList.length;
    fontList.push({ b: Boolean(b), i: Boolean(i), u: Boolean(u), s: Boolean(s), fs: size, fg: fg || '' });
    fontMap.set(key, idx);
    return idx;
  };

  // Fills: index 0 = none, index 1 = gray125 (OOXML required defaults!)
  const fillList = [{ type: 'none' }, { type: 'gray125' }];
  const fillMap = new Map([['', 0]]);
  const internFill = (bg) => {
    const argb = hexToArgb(bg);
    if (!argb) return 0;
    if (fillMap.has(argb)) return fillMap.get(argb);
    const idx = fillList.length;
    fillList.push({ type: 'solid', argb });
    fillMap.set(argb, idx);
    return idx;
  };

  // CellXfs: index 0 is default
  const fmtToNumFmtId = (fmt) => {
    if (fmt === 'percent') return 164;
    if (fmt === 'currency') return 165;
    if (fmt === 'number') return 4;
    if (fmt === 'integer') return 3;
    if (fmt === 'date') return 14;
    return 0;
  };
  const xfList = [{ fontId: 0, fillId: 0, numFmtId: 0, align: '', valign: 'center', wrap: false }];
  const xfMap = new Map([['0|0|0||center|0', 0]]);
  const internXf = (cell) => {
    const fontId = internFont(cell.b, cell.i, cell.u, cell.s, cell.fs, cell.fg);
    const fillId = internFill(cell.bg);
    const numFmtId = fmtToNumFmtId(cell.fmt);
    const align = cell.align || '';
    const valign = cell.valign || 'center';
    const wrap = cell.wrap === 'wrap';
    const key = `${fontId}|${fillId}|${numFmtId}|${align}|${valign}|${wrap ? 1 : 0}`;
    if (xfMap.has(key)) return xfMap.get(key);
    const idx = xfList.length;
    xfList.push({ fontId, fillId, numFmtId, align, valign, wrap });
    xfMap.set(key, idx);
    return idx;
  };

  const zipFiles = [];
  const sheetEntriesXml = [];
  const wbRelsXml = [];
  const contentTypesOverrides = [];

  sheets.forEach((sheet, sIdx) => {
    const sheetNum = sIdx + 1;
    const rawName = String(sheet.name || `Sheet${sheetNum}`).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || `Sheet${sheetNum}`;
    sheetEntriesXml.push(`<sheet name="${xmlEsc(rawName)}" sheetId="${sheetNum}" r:id="rId${sheetNum}"/>`);
    wbRelsXml.push(
      `<Relationship Id="rId${sheetNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNum}.xml"/>`
    );
    contentTypesOverrides.push(
      `<Override PartName="/xl/worksheets/sheet${sheetNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    );

    const colWidths = Array.isArray(sheet.colWidths) ? sheet.colWidths : [];
    const hiddenColsSet = new Set(Array.isArray(sheet.hiddenCols) ? sheet.hiddenCols.map(Number) : []);
    const hiddenRowsSet = new Set(Array.isArray(sheet.hiddenRows) ? sheet.hiddenRows.map(Number) : []);
    const rowHeightsObj = sheet.rowHeights && typeof sheet.rowHeights === 'object' ? sheet.rowHeights : {};
    const colsXml = colWidths.length
      ? `<cols>${colWidths
          .map((px, ci) => {
            const w = Math.max(5, Math.min(80, ((Number(px) || 140) - 14) / 7.8)).toFixed(2);
            const hidAttr = hiddenColsSet.has(ci) ? ' hidden="1"' : '';
            return `<col min="${ci + 1}" max="${ci + 1}" width="${w}" customWidth="1"${hidAttr}/>`;
          })
          .join('')}</cols>`
      : '';

    const frozenR = Math.max(0, Number(sheet.frozenRows) || 0);
    const frozenC = Math.max(0, Number(sheet.frozenCols) || 0);
    let sheetViewXml = '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
    if (frozenR > 0 || frozenC > 0) {
      const attrs = [];
      if (frozenC > 0) attrs.push(`xSplit="${frozenC}"`);
      if (frozenR > 0) attrs.push(`ySplit="${frozenR}"`);
      const topLeft = `${indexToColLetters(frozenC)}${frozenR + 1}`;
      const activePane = frozenR > 0 && frozenC > 0 ? 'bottomRight' : frozenR > 0 ? 'bottomLeft' : 'topRight';
      sheetViewXml = `<sheetViews><sheetView workbookViewId="0"><pane ${attrs.join(' ')} topLeftCell="${topLeft}" activePane="${activePane}" state="frozen"/></sheetView></sheetViews>`;
    }

    const rows = Array.isArray(sheet.rows) ? sheet.rows : [];
    const rowXmlParts = [];
    for (let r = 0; r < rows.length; r++) {
      const row = Array.isArray(rows[r]) ? rows[r] : [];
      const isHiddenRow = hiddenRowsSet.has(r);
      const customPx = Number(rowHeightsObj[r]);
      const htAttr = Number.isFinite(customPx) && customPx >= 20 ? ` ht="${(customPx / 1.333).toFixed(1)}" customHeight="1"` : '';
      const cellXmlParts = [];
      for (let c = 0; c < row.length; c++) {
        const nc = normalizeCell(row[c]);
        if (!nc) continue;
        const ref = `${indexToColLetters(c)}${r + 1}`;
        const xfId = internXf(nc);
        const sAttr = xfId > 0 ? ` s="${xfId}"` : '';

        if (nc.f && nc.f.startsWith('=')) {
          const formulaStr = xmlEsc(nc.f.slice(1));
          const numVal = nc.v !== '' && /^-?\d+(?:\.\d+)?$/.test(nc.v);
          if (numVal) {
            cellXmlParts.push(`<c r="${ref}"${sAttr}><f>${formulaStr}</f><v>${xmlEsc(nc.v)}</v></c>`);
          } else {
            cellXmlParts.push(`<c r="${ref}" t="str"${sAttr}><f>${formulaStr}</f><v>${xmlEsc(nc.v)}</v></c>`);
          }
        } else if (nc.v === '') {
          cellXmlParts.push(`<c r="${ref}"${sAttr}/>`);
        } else if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(nc.v) && nc.v.length <= 15) {
          cellXmlParts.push(`<c r="${ref}"${sAttr}><v>${nc.v}</v></c>`);
        } else {
          const ssIdx = internString(nc.v);
          cellXmlParts.push(`<c r="${ref}" t="s"${sAttr}><v>${ssIdx}</v></c>`);
        }
      }
      if (cellXmlParts.length || isHiddenRow || htAttr) {
        rowXmlParts.push(`<row r="${r + 1}"${htAttr}${isHiddenRow ? ' hidden="1"' : ''}>${cellXmlParts.join('')}</row>`);
      }
    }

    const validMerges = Array.isArray(sheet.merges)
      ? sheet.merges.filter((mg) => mg && Number.isInteger(mg.r1) && Number.isInteger(mg.c1) && Number.isInteger(mg.r2) && Number.isInteger(mg.c2) && (mg.r2 > mg.r1 || mg.c2 > mg.c1))
      : [];
    const mergeXml = validMerges.length
      ? `<mergeCells count="${validMerges.length}">${validMerges
          .map((mg) => `<mergeCell ref="${indexToColLetters(mg.c1)}${mg.r1 + 1}:${indexToColLetters(mg.c2)}${mg.r2 + 1}"/>`)
          .join('')}</mergeCells>`
      : '';

    const af = sheet.autoFilter;
    const autoFilterXml =
      af && Number.isInteger(af.r1) && Number.isInteger(af.c1) && Number.isInteger(af.r2) && Number.isInteger(af.c2)
        ? `<autoFilter ref="${indexToColLetters(af.c1)}${af.r1 + 1}:${indexToColLetters(af.c2)}${af.r2 + 1}"/>`
        : '';

    const wsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      sheetViewXml +
      colsXml +
      `<sheetData>${rowXmlParts.join('')}</sheetData>` +
      autoFilterXml +
      mergeXml +
      '</worksheet>';

    zipFiles.push({ name: `xl/worksheets/sheet${sheetNum}.xml`, data: wsXml });
  });

  // Styles XML
  const fontsXml = fontList
    .map((f) => {
      const argb = hexToArgb(f.fg);
      return `<font>${f.b ? '<b/>' : ''}${f.i ? '<i/>' : ''}${f.u ? '<u/>' : ''}${f.s ? '<strike/>' : ''}<sz val="${f.fs || 11}"/><name val="Calibri"/>${argb ? `<color rgb="${argb}"/>` : ''}</font>`;
    })
    .join('');

  const fillsXml = fillList
    .map((fl) => {
      if (fl.type === 'none') return '<fill><patternFill patternType="none"/></fill>';
      if (fl.type === 'gray125') return '<fill><patternFill patternType="gray125"/></fill>';
      return `<fill><patternFill patternType="solid"><fgColor rgb="${fl.argb}"/><bgColor indexed="64"/></patternFill></fill>`;
    })
    .join('');

  const xfsXml = xfList
    .map((xf) => {
      const alignAttrs = [];
      if (xf.align) alignAttrs.push(`horizontal="${xf.align}"`);
      alignAttrs.push(`vertical="${xf.valign || 'center'}"`);
      if (xf.wrap) alignAttrs.push('wrapText="1"');
      const alignXml = `<alignment ${alignAttrs.join(' ')}/>`;
      return `<xf numFmtId="${xf.numFmtId || 0}" fontId="${xf.fontId}" fillId="${xf.fillId}" borderId="1" xfId="0"${xf.numFmtId ? ' applyNumberFormat="1"' : ''}${xf.fontId ? ' applyFont="1"' : ''}${xf.fillId ? ' applyFill="1"' : ''} applyBorder="1" applyAlignment="1">${alignXml}</xf>`;
    })
    .join('');

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="2">' +
    '<numFmt numFmtId="164" formatCode="0.0%"/>' +
    '<numFmt numFmtId="165" formatCode="$#,##0.00"/>' +
    '</numFmts>' +
    `<fonts count="${fontList.length}">${fontsXml}</fonts>` +
    `<fills count="${fillList.length}">${fillsXml}</fills>` +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FFD9E0EC"/></left><right style="thin"><color rgb="FFD9E0EC"/></right><top style="thin"><color rgb="FFD9E0EC"/></top><bottom style="thin"><color rgb="FFD9E0EC"/></bottom><diagonal/></border>' +
    '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${xfList.length}">${xfsXml}</cellXfs>` +
    '</styleSheet>';

  const sharedStringsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${ssList.length}" uniqueCount="${ssList.length}">` +
    ssList.map((s) => `<si><t xml:space="preserve">${xmlEsc(s)}</t></si>`).join('') +
    '</sst>';

  const stylesRelId = `rId${sheets.length + 1}`;
  const ssRelId = `rId${sheets.length + 2}`;

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${sheetEntriesXml.join('')}</sheets>` +
    '</workbook>';

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    wbRelsXml.join('') +
    `<Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `<Relationship Id="${ssRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>` +
    '</Relationships>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    contentTypesOverrides.join('') +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
    '</Types>';

  zipFiles.unshift(
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/sharedStrings.xml', data: sharedStringsXml }
  );

  return writeZipEntries(zipFiles);
}

module.exports = {
  isXlsxFile,
  parseXlsxBuffer,
  buildXlsxBuffer,
  indexToColLetters,
  colLettersToIndex
};
