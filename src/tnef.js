'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TNEF_SIGNATURE = 0x223e9f78;
const LVL_MESSAGE = 1;
const LVL_ATTACHMENT = 2;

const RTF_INIT_DICT =
  '{\\rtf1\\ansi\\mac\\deff0\\deftab720{\\fonttbl;}{\\f0\\fnil \\froman \\fswiss \\fmodern \\fscript \\fdecor MS Sans SerifSymbolArialTimes New RomanCourier{\\colortbl\\red0\\green0\\blue0\r\n\\par \\pard\\plain\\f0\\fs20\\b\\i\\u\\tab\\tx';

// Windows-1252 upper range (0x80..0x9F) -> Unicode codepoints
const CP1252_MAP = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026,
  0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160,
  0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019,
  0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153,
  0x9e: 0x017e, 0x9f: 0x0178
};

const INLINE_IMAGE_MIMES = new Set([
  'image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'image/bmp', 'image/svg+xml', 'image/x-icon'
]);

const TEXT_LIKE_EXTS = new Set([
  'txt', 'md', 'markdown', 'log', 'csv', 'tsv', 'json', 'xml', 'html', 'htm',
  'sql', 'java', 'js', 'ts', 'py', 'sh', 'bash', 'css', 'yml', 'yaml', 'ini', 'conf', 'dat'
]);

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function decodeCp1252Byte(b) {
  if (b >= 0x80 && b <= 0x9f && CP1252_MAP[b]) {
    return String.fromCharCode(CP1252_MAP[b]);
  }
  return String.fromCharCode(b);
}

function decodeCp1252Buffer(buf) {
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 0) continue;
    out += decodeCp1252Byte(b);
  }
  return out;
}

function isTnefBuffer(buf) {
  return Boolean(Buffer.isBuffer(buf) && buf.length >= 6 && buf.readUInt32LE(0) === TNEF_SIGNATURE);
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function filetimeToDate(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return null;
  try {
    const lo = BigInt(buf.readUInt32LE(0));
    const hi = BigInt(buf.readUInt32LE(4));
    const ticks = (hi << 32n) | lo;
    if (ticks <= 116444736000000000n) return null;
    const ms = Number((ticks - 116444736000000000n) / 10000n);
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
}

function tnefDateToDate(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const yr = buf.readUInt16LE(0);
  const mo = buf.readUInt16LE(2);
  const dy = buf.readUInt16LE(4);
  const hr = buf.readUInt16LE(6);
  const mi = buf.readUInt16LE(8);
  const sc = buf.readUInt16LE(10);
  if (yr < 1970 || yr > 2200 || mo < 1 || mo > 12 || dy < 1 || dy > 31) return null;
  const d = new Date(yr, mo - 1, dy, hr, mi, sc);
  return Number.isNaN(d.getTime()) ? null : d;
}

function detectMime(filename, buf) {
  if (Buffer.isBuffer(buf) && buf.length >= 4) {
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif';
    if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
    if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
    if (buf.subarray(0, 4).toString('ascii') === '%PDF') return 'application/pdf';
  }
  const ext = String(filename || '').split('.').pop().toLowerCase();
  const map = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon',
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    txt: 'text/plain', csv: 'text/csv', md: 'text/markdown', html: 'text/html', htm: 'text/html',
    json: 'application/json', xml: 'application/xml', zip: 'application/zip', dat: 'application/ms-tnef'
  };
  return map[ext] || 'application/octet-stream';
}

/* ---------- MS-OXRTFCP Compressed RTF (LZFu / MELA) Decompressor ---------- */
function decompressRtf(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return Buffer.alloc(0);
  const compSize = buf.readUInt32LE(0);
  const rawSize = buf.readUInt32LE(4);
  const magic = buf.readUInt32LE(8);
  // Uncompressed RTF ("MELA")
  if (magic === 0x414c454d) {
    return buf.subarray(16, Math.min(buf.length, 16 + rawSize));
  }
  // LZFu compressed RTF ("LZFu")
  if (magic !== 0x75465a4c) {
    // Fallback: already plain RTF?
    if (buf.subarray(0, 5).toString('ascii') === '{\\rtf') return buf;
    return Buffer.alloc(0);
  }

  const dict = Buffer.alloc(4096);
  dict.write(RTF_INIT_DICT, 0, 'latin1');
  let writePos = RTF_INIT_DICT.length;
  const out = Buffer.allocUnsafe(Math.min(Math.max(rawSize + 64, 4096), 24 * 1024 * 1024));
  let outLen = 0;

  let inPos = 16;
  const inEnd = Math.min(buf.length, compSize + 4);
  let flagCount = 0;
  let flags = 0;

  while (inPos < inEnd && outLen < out.length) {
    if ((flagCount++ & 7) === 0) {
      flags = buf[inPos++];
    } else {
      flags >>= 1;
    }
    if (flags & 1) {
      if (inPos + 1 >= inEnd) break;
      const hi = buf[inPos++];
      const lo = buf[inPos++];
      const offset = (hi << 4) | (lo >> 4);
      const length = (lo & 0x0f) + 2;
      if (offset === (writePos & 4095)) break;
      for (let i = 0; i < length && outLen < out.length; i++) {
        const ch = dict[(offset + i) & 4095];
        out[outLen++] = ch;
        dict[writePos & 4095] = ch;
        writePos++;
      }
    } else {
      if (inPos >= inEnd) break;
      const ch = buf[inPos++];
      out[outLen++] = ch;
      dict[writePos & 4095] = ch;
      writePos++;
    }
  }
  return out.subarray(0, outLen);
}

/* ---------- MS-OXTNEF MAPI Property Block Parser ---------- */
function parseMapiProps(buf, codepage = 1252) {
  const props = new Map();
  if (!Buffer.isBuffer(buf) || buf.length < 4) return props;
  let off = 0;
  const count = buf.readUInt32LE(off);
  off += 4;

  const decodeStr8 = (b) => {
    // Strip trailing NULs
    let end = b.length;
    while (end > 0 && b[end - 1] === 0) end--;
    const slice = b.subarray(0, end);
    if (codepage === 65001) return slice.toString('utf8');
    return decodeCp1252Buffer(slice);
  };

  for (let i = 0; i < count && off + 4 <= buf.length; i++) {
    const propType = buf.readUInt16LE(off);
    off += 2;
    const propId = buf.readUInt16LE(off);
    off += 2;
    const isMulti = (propType & 0x1000) !== 0;
    const baseType = propType & 0x0fff;

    // Named MAPI properties (0x8000..0xFFFF) carry a GUID + kind + lid/name before value
    if (propId >= 0x8000) {
      if (off + 20 > buf.length) break;
      off += 16; // GUID
      const kind = buf.readUInt32LE(off);
      off += 4;
      if (kind === 0) {
        off += 4; // lid
      } else {
        if (off + 4 > buf.length) break;
        const nameLen = buf.readUInt32LE(off);
        off += 4;
        off += (nameLen + 3) & ~3;
      }
    }

    const readSingle = () => {
      switch (baseType) {
        case 0x0002: { // PT_I2 (padded to 4 bytes in TNEF)
          if (off + 4 > buf.length) return null;
          const v = buf.readInt16LE(off);
          off += 4;
          return v;
        }
        case 0x0003: // PT_LONG
        case 0x0004: // PT_R4
        case 0x000a: // PT_ERROR
        case 0x000b: { // PT_BOOLEAN
          if (off + 4 > buf.length) return null;
          const v = buf.readUInt32LE(off);
          off += 4;
          return baseType === 0x000b ? Boolean(v) : v;
        }
        case 0x0005: // PT_DOUBLE
        case 0x0006: // PT_CURRENCY
        case 0x0007: // PT_APPTIME
        case 0x0014: // PT_I8
        case 0x0040: { // PT_SYSTIME
          if (off + 8 > buf.length) return null;
          const v = buf.subarray(off, off + 8);
          off += 8;
          return v;
        }
        case 0x0048: { // PT_CLSID
          if (off + 16 > buf.length) return null;
          const v = buf.subarray(off, off + 16);
          off += 16;
          return v;
        }
        case 0x001e: // PT_STRING8
        case 0x001f: // PT_UNICODE
        case 0x0102: // PT_BINARY
        case 0x000d: { // PT_OBJECT
          if (off + 4 > buf.length) return null;
          const len = buf.readUInt32LE(off);
          off += 4;
          if (off + len > buf.length) {
            off = buf.length;
            return Buffer.alloc(0);
          }
          const raw = buf.subarray(off, off + len);
          off += (len + 3) & ~3;
          if (baseType === 0x001f) return raw.toString('utf16le').replace(/\0+$/, '');
          if (baseType === 0x001e) return decodeStr8(raw);
          return raw;
        }
        default:
          return undefined;
      }
    };

    const hasCountPrefix =
      isMulti || baseType === 0x001e || baseType === 0x001f || baseType === 0x0102 || baseType === 0x000d;

    let value;
    if (hasCountPrefix) {
      if (off + 4 > buf.length) break;
      const valCount = buf.readUInt32LE(off);
      off += 4;
      const arr = [];
      for (let k = 0; k < valCount && off <= buf.length; k++) {
        const item = readSingle();
        if (item === undefined) {
          off = buf.length;
          break;
        }
        arr.push(item);
      }
      value = isMulti ? arr : arr[0];
    } else {
      value = readSingle();
      if (value === undefined) break;
    }

    if (value !== undefined && !props.has(propId)) {
      props.set(propId, value);
    }
  }
  return props;
}

/* ---------- MS-OXRTFEX Encapsulated HTML Extractor (\fromhtml1) ---------- */
function deencapsulateHtmlFromRtf(rtfStr) {
  if (!rtfStr || !/\\fromhtml/i.test(rtfStr)) return null;

  const len = rtfStr.length;
  let i = 0;
  let out = '';

  const stack = [];
  let uc = 1;
  let ignoreDepth = 0; // inside non-HTML destination group (e.g. \fonttbl, \colortbl, \mhtmltag)
  let inHtmlTag = false;
  let htmlRtfIgnore = false; // toggled by \htmlrtf (1) and \htmlrtf0 (0)

  const IGNORED_DESTS = new Set([
    'fonttbl', 'colortbl', 'stylesheet', 'info', 'listtable', 'listoverridetable',
    'revtbl', 'rsidtbl', 'mmathPr', 'generator', 'xmlnstbl', 'mhtmltag', 'themedata',
    'colorschememapping', 'latentstyles', 'datastore', 'pgdsctbl', 'header', 'footer',
    'pict', 'object', 'datafield', 'fldinst', 'bkmkstart', 'bkmkend'
  ]);

  while (i < len) {
    const ch = rtfStr[i];

    if (ch === '{') {
      stack.push({ uc, ignoreDepth, inHtmlTag, htmlRtfIgnore });
      i++;
      continue;
    }

    if (ch === '}') {
      const prev = stack.pop();
      if (prev) {
        uc = prev.uc;
        ignoreDepth = prev.ignoreDepth;
        inHtmlTag = prev.inHtmlTag;
        htmlRtfIgnore = prev.htmlRtfIgnore;
      }
      i++;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    if (ch === '\\') {
      i++;
      if (i >= len) break;
      const next = rtfStr[i];

      // Ignorable destination marker \*
      if (next === '*') {
        i++;
        // Peek following control word to see if it's \htmltag!
        if (rtfStr[i] === '\\') {
          let j = i + 1;
          while (j < len && /[a-zA-Z]/.test(rtfStr[j])) j++;
          const destWord = rtfStr.slice(i + 1, j);
          if (destWord === 'htmltag') {
            // Skip digits & optional single trailing space delimiter
            while (j < len && /[-0-9]/.test(rtfStr[j])) j++;
            if (rtfStr[j] === ' ') j++;
            i = j;
            inHtmlTag = true;
            continue;
          }
        }
        ignoreDepth++;
        continue;
      }

      // Escaped literal characters
      if (next === '\\' || next === '{' || next === '}') {
        if (!ignoreDepth && (inHtmlTag || !htmlRtfIgnore)) out += next;
        i++;
        continue;
      }
      if (next === '~') {
        if (!ignoreDepth && (inHtmlTag || !htmlRtfIgnore)) out += '&nbsp;';
        i++;
        continue;
      }
      if (next === '_' || next === '-') {
        if (!ignoreDepth && (inHtmlTag || !htmlRtfIgnore)) out += '-';
        i++;
        continue;
      }
      if (next === '\r' || next === '\n') {
        if (!ignoreDepth && (inHtmlTag || !htmlRtfIgnore)) out += '\n';
        i++;
        continue;
      }

      // Hex escape \'xx (collect consecutive \'xx bytes for UTF-8/CP1252)
      if (next === "'") {
        const bytes = [];
        while (i + 2 < len && rtfStr[i] === "'" && /^[0-9a-fA-F]{2}$/.test(rtfStr.slice(i + 1, i + 3))) {
          bytes.push(parseInt(rtfStr.slice(i + 1, i + 3), 16));
          i += 3;
          if (rtfStr[i] === '\\' && rtfStr[i + 1] === "'") {
            i++; // consume backslash before next '
          } else {
            break;
          }
        }
        if (!ignoreDepth && (inHtmlTag || !htmlRtfIgnore) && bytes.length) {
          out += decodeCp1252Buffer(Buffer.from(bytes));
        }
        continue;
      }

      // Control word
      let wStart = i;
      while (i < len && /[a-zA-Z]/.test(rtfStr[i])) i++;
      const word = rtfStr.slice(wStart, i);
      let paramStr = '';
      if (i < len && (rtfStr[i] === '-' || /[0-9]/.test(rtfStr[i]))) {
        const pStart = i;
        if (rtfStr[i] === '-') i++;
        while (i < len && /[0-9]/.test(rtfStr[i])) i++;
        paramStr = rtfStr.slice(pStart, i);
      }
      if (i < len && rtfStr[i] === ' ') i++;

      const param = paramStr !== '' ? parseInt(paramStr, 10) : null;

      if (word === 'htmltag') {
        inHtmlTag = true;
        continue;
      }
      if (word === 'htmlrtf') {
        htmlRtfIgnore = param !== 0;
        continue;
      }
      if (word === 'uc' && param !== null) {
        uc = Math.max(0, param);
        continue;
      }
      if (IGNORED_DESTS.has(word)) {
        ignoreDepth++;
        continue;
      }
      if (ignoreDepth) continue;

      if (word === 'u' && param !== null) {
        const cp = param < 0 ? param + 65536 : param;
        if (inHtmlTag || !htmlRtfIgnore) {
          out += String.fromCharCode(cp);
        }
        // Skip `uc` replacement fallback chars (usually '?' or \'xx)
        let skipped = 0;
        while (skipped < uc && i < len) {
          if (rtfStr[i] === '\\' && rtfStr[i + 1] === "'") {
            i += 4;
          } else if (rtfStr[i] === '{' || rtfStr[i] === '}') {
            break;
          } else {
            i++;
          }
          skipped++;
        }
        continue;
      }

      if (inHtmlTag || !htmlRtfIgnore) {
        if (word === 'par' || word === 'line') out += '\n';
        else if (word === 'tab') out += '\t';
        else if (word === 'lquote') out += '\u2018';
        else if (word === 'rquote') out += '\u2019';
        else if (word === 'ldblquote') out += '\u201c';
        else if (word === 'rdblquote') out += '\u201d';
        else if (word === 'endash') out += '\u2013';
        else if (word === 'emdash') out += '\u2014';
        else if (word === 'bullet') out += '\u2022';
        else if (word === 'pntext' || word === 'htmlbase') {
          // skip
        }
      }
      continue;
    }

    // Plain character
    if (!ignoreDepth && (inHtmlTag || !htmlRtfIgnore)) {
      out += ch;
    }
    i++;
  }

  return out.trim() ? out : null;
}

/* ---------- Pure RTF -> Clean Rich Text HTML Converter (when not \fromhtml1) ---------- */
function rtfToHtml(rtfStr) {
  if (!rtfStr) return '';
  // Parse color table first if present
  const colorTable = [null];
  const ctMatch = rtfStr.match(/\{\\colortbl\s*;?([^}]*)\}/);
  if (ctMatch) {
    const entries = ctMatch[1].split(';');
    for (const entry of entries) {
      const rm = entry.match(/\\red(\d+)/);
      const gm = entry.match(/\\green(\d+)/);
      const bm = entry.match(/\\blue(\d+)/);
      if (rm && gm && bm) {
        colorTable.push(`rgb(${rm[1]}, ${gm[1]}, ${bm[1]})`);
      } else {
        colorTable.push(null);
      }
    }
  }

  const IGNORED_DESTS = new Set([
    'fonttbl', 'colortbl', 'stylesheet', 'info', 'listtable', 'listoverridetable',
    'revtbl', 'rsidtbl', 'generator', 'pict', 'object', 'fldinst', 'header', 'footer',
    'themedata', 'colorschememapping', 'latentstyles', 'datastore'
  ]);

  const len = rtfStr.length;
  let i = 0;
  let out = '';
  const stack = [];
  let st = { b: false, it: false, u: false, s: false, cf: 0, uc: 1, ignore: false };

  const emitText = (txt) => {
    if (!txt || st.ignore) return;
    let chunk = escHtml(txt);
    const styles = [];
    if (st.b) styles.push('font-weight:700');
    if (st.it) styles.push('font-style:italic');
    if (st.u && st.s) styles.push('text-decoration:underline line-through');
    else if (st.u) styles.push('text-decoration:underline');
    else if (st.s) styles.push('text-decoration:line-through');
    const col = st.cf > 0 && colorTable[st.cf];
    if (col && col !== 'rgb(0, 0, 0)') styles.push(`color:${col}`);
    out += styles.length ? `<span style="${styles.join(';')}">${chunk}</span>` : chunk;
  };

  while (i < len) {
    const ch = rtfStr[i];
    if (ch === '{') {
      stack.push({ ...st });
      i++;
      continue;
    }
    if (ch === '}') {
      st = stack.pop() || st;
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    if (ch === '\\') {
      i++;
      if (i >= len) break;
      const next = rtfStr[i];
      if (next === '*') {
        st.ignore = true;
        i++;
        continue;
      }
      if (next === '\\' || next === '{' || next === '}') {
        emitText(next);
        i++;
        continue;
      }
      if (next === '~') {
        if (!st.ignore) out += '&nbsp;';
        i++;
        continue;
      }
      if (next === "'") {
        if (i + 2 < len && /^[0-9a-fA-F]{2}$/.test(rtfStr.slice(i + 1, i + 3))) {
          emitText(decodeCp1252Byte(parseInt(rtfStr.slice(i + 1, i + 3), 16)));
          i += 3;
        } else {
          i++;
        }
        continue;
      }
      const wStart = i;
      while (i < len && /[a-zA-Z]/.test(rtfStr[i])) i++;
      const word = rtfStr.slice(wStart, i);
      let paramStr = '';
      if (i < len && (rtfStr[i] === '-' || /[0-9]/.test(rtfStr[i]))) {
        const pStart = i;
        if (rtfStr[i] === '-') i++;
        while (i < len && /[0-9]/.test(rtfStr[i])) i++;
        paramStr = rtfStr.slice(pStart, i);
      }
      if (i < len && rtfStr[i] === ' ') i++;
      const param = paramStr !== '' ? parseInt(paramStr, 10) : null;

      if (IGNORED_DESTS.has(word)) {
        st.ignore = true;
        continue;
      }
      if (st.ignore) continue;

      if (word === 'plain' || word === 'pard') {
        if (word === 'plain') { st.b = false; st.it = false; st.u = false; st.s = false; st.cf = 0; }
      } else if (word === 'b') st.b = param !== 0;
      else if (word === 'i') st.it = param !== 0;
      else if (word === 'ul') st.u = param !== 0;
      else if (word === 'ulnone') st.u = false;
      else if (word === 'strike') st.s = param !== 0;
      else if (word === 'cf' && param !== null) st.cf = param;
      else if (word === 'uc' && param !== null) st.uc = Math.max(0, param);
      else if (word === 'par' || word === 'line') out += '<br>';
      else if (word === 'tab') out += '&emsp;';
      else if (word === 'u' && param !== null) {
        const cp = param < 0 ? param + 65536 : param;
        emitText(String.fromCharCode(cp));
        let skipped = 0;
        while (skipped < st.uc && i < len) {
          if (rtfStr[i] === '\\' && rtfStr[i + 1] === "'") i += 4;
          else if (rtfStr[i] === '{' || rtfStr[i] === '}') break;
          else i++;
          skipped++;
        }
      }
      continue;
    }
    let tStart = i;
    while (i < len && rtfStr[i] !== '{' && rtfStr[i] !== '}' && rtfStr[i] !== '\\' && rtfStr[i] !== '\r' && rtfStr[i] !== '\n') {
      i++;
    }
    emitText(rtfStr.slice(tStart, i));
  }
  return `<div>${out}</div>`;
}

/* ---------- Main TNEF Container Parser ---------- */
function parseTnef(buf) {
  if (!isTnefBuffer(buf)) {
    throw new Error('Not a valid Microsoft TNEF (winmail.dat) file.');
  }

  let off = 6; // skip 4-byte signature + 2-byte legacy key
  let codepage = 1252;
  let messageProps = new Map();
  let attSubject = '';
  let attBody = '';
  let attDateSent = null;
  let attMessageClass = '';

  const attachments = [];
  let curAtt = null;

  while (off + 9 <= buf.length) {
    const level = buf.readUInt8(off);
    const attr = buf.readUInt32LE(off + 1);
    const dataLen = buf.readUInt32LE(off + 5);
    const dataStart = off + 9;
    const dataEnd = dataStart + dataLen;
    if (dataEnd > buf.length) break;
    const data = buf.subarray(dataStart, dataEnd);
    const attrId = attr & 0xffff;

    if (level === LVL_MESSAGE) {
      if (attrId === 0x9007 && data.length >= 4) {
        codepage = data.readUInt32LE(0) || 1252;
      } else if (attrId === 0x8004) {
        attSubject = decodeCp1252Buffer(data).trim();
      } else if (attrId === 0x800c) {
        attBody = decodeCp1252Buffer(data);
      } else if (attrId === 0x8005) {
        attDateSent = tnefDateToDate(data);
      } else if (attrId === 0x8008) {
        attMessageClass = decodeCp1252Buffer(data).trim();
      } else if (attrId === 0x9003) {
        messageProps = parseMapiProps(data, codepage);
      }
    } else if (level === LVL_ATTACHMENT) {
      if (attrId === 0x9002) {
        curAtt = {
          renderPos: data.length >= 6 ? data.readUInt32LE(2) : 0xffffffff,
          data: null,
          title: '',
          props: new Map()
        };
        attachments.push(curAtt);
      } else {
        if (!curAtt) {
          curAtt = { renderPos: 0xffffffff, data: null, title: '', props: new Map() };
          attachments.push(curAtt);
        }
        if (attrId === 0x800f) {
          curAtt.data = Buffer.from(data);
        } else if (attrId === 0x8010) {
          curAtt.title = decodeCp1252Buffer(data).trim();
        } else if (attrId === 0x9005) {
          curAtt.props = parseMapiProps(data, codepage);
        }
      }
    }

    off = dataEnd + 2; // skip 2-byte checksum
  }

  // Extract message metadata
  const subject = String(
    messageProps.get(0x0037) || messageProps.get(0x0e1d) || messageProps.get(0x0070) || attSubject || ''
  ).trim();
  const senderName = String(messageProps.get(0x0c1a) || messageProps.get(0x0042) || '').trim();
  const senderEmail = String(messageProps.get(0x0c1f) || messageProps.get(0x0065) || '').trim();
  const from = senderName && senderEmail && !senderName.includes(senderEmail)
    ? `${senderName} <${senderEmail}>`
    : (senderName || senderEmail || '');
  const to = String(messageProps.get(0x0e04) || '').trim();
  const cc = String(messageProps.get(0x0e03) || '').trim();
  const sentDate =
    filetimeToDate(messageProps.get(0x0039)) ||
    filetimeToDate(messageProps.get(0x0e06)) ||
    attDateSent ||
    null;

  // Normalize attachments
  const normalizedAtts = [];
  attachments.forEach((raw, idx) => {
    const binData = raw.data || (Buffer.isBuffer(raw.props.get(0x3701)) ? raw.props.get(0x3701) : null);
    if (!binData || !binData.length) return;
    const rawName = String(
      raw.props.get(0x3707) || raw.props.get(0x3001) || raw.title || raw.props.get(0x3704) || `attachment_${idx + 1}.bin`
    ).trim();
    const safeName = path.basename(rawName.replace(/\\/g, '/')).replace(/[<>:"|?*\x00-\x1f]/g, '_') || `attachment_${idx + 1}.bin`;
    const propMime = String(raw.props.get(0x370e) || '').trim().toLowerCase();
    const mime = propMime && propMime.includes('/') ? propMime : detectMime(safeName, binData);
    const contentId = String(raw.props.get(0x3712) || '').trim().replace(/^<|>$/g, '');
    const contentLocation = String(raw.props.get(0x3713) || '').trim();
    const ext = safeName.includes('.') ? safeName.split('.').pop().toLowerCase() : '';
    const isImage = INLINE_IMAGE_MIMES.has(mime);
    const isTextLike = TEXT_LIKE_EXTS.has(ext) || mime.startsWith('text/');

    normalizedAtts.push({
      index: idx,
      filename: safeName,
      ext: ext || 'bin',
      mime,
      size: binData.length,
      data: binData,
      contentId,
      contentLocation,
      renderPos: raw.renderPos,
      isImage,
      isTextLike
    });
  });

  // Extract best message body (Direct HTML -> De-encapsulated RTF HTML -> Pure RTF -> Plain text)
  let bodyHtml = '';
  let bodyFormat = 'none';

  const prHtml = messageProps.get(0x1013);
  if (prHtml) {
    bodyHtml = Buffer.isBuffer(prHtml) ? prHtml.toString('utf8') : String(prHtml);
    bodyFormat = 'html';
  }

  if (!bodyHtml) {
    const prRtfComp = messageProps.get(0x1009);
    if (Buffer.isBuffer(prRtfComp) && prRtfComp.length >= 16) {
      const rtfBuf = decompressRtf(prRtfComp);
      const rtfStr = rtfBuf.toString('latin1');
      const extracted = deencapsulateHtmlFromRtf(rtfStr);
      if (extracted) {
        bodyHtml = extracted;
        bodyFormat = 'rtf-html';
      } else if (rtfStr.trim()) {
        bodyHtml = rtfToHtml(rtfStr);
        bodyFormat = 'rtf';
      }
    }
  }

  if (!bodyHtml) {
    const plain = String(messageProps.get(0x1000) || attBody || '').trim();
    if (plain) {
      bodyHtml = `<div>${escHtml(plain).replace(/\r\n/g, '\n').replace(/\n/g, '<br>')}</div>`;
      bodyFormat = 'plain';
    }
  }

  return {
    subject,
    from,
    to,
    cc,
    sentDate,
    messageClass: attMessageClass,
    bodyHtml,
    bodyFormat,
    attachments: normalizedAtts
  };
}

/* ---------- Sanitize Outlook HTML & Embed Inline Images / Document Links ---------- */
function sanitizeOutlookHtml(rawHtml) {
  let html = String(rawHtml || '');
  // Extract <body> inner HTML if full HTML document
  const bodyM = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyM) html = bodyM[1];

  // Remove Outlook/Word conditional comments, scripts, styles, head, xml, meta, link, iframe
  html = html
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|head|xml|iframe|object|embed|form|meta|link|title)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(meta|link|base)\b[^>]*\/?>/gi, '')
    .replace(/<o:p>\s*(?:&nbsp;|\u00a0)?\s*<\/o:p>/gi, '')
    .replace(/<\/?(?:o|v|w|m|st1):[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+class\s*=\s*(?:"Mso[^"]*"|'Mso[^']*'|Mso[^\s>]*)/gi, '');

  // Clean inline styles so Outlook's hardcoded black/white text/page colors don't clash with dark themes!
  html = html.replace(/\s+style\s*=\s*(["'])([\s\S]*?)\1/gi, (_m, q, styleVal) => {
    const kept = [];
    for (const part of styleVal.split(';')) {
      const idx = part.indexOf(':');
      if (idx < 0) continue;
      const prop = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim();
      if (!val || /expression|javascript:|url\s*\(/i.test(val)) continue;
      if (prop.startsWith('mso-')) continue;
      // Drop neutral white/black background fills & neutral black/windowtext colors so Glyph dark/light themes read cleanly
      if (prop === 'background' || prop === 'background-color') {
        const low = val.toLowerCase().replace(/\s+/g, '');
        if (/^(white|#fff|#ffffff|transparent|window|rgb\(255,255,255\)|rgba\(255,255,255,[^)]+\))$/.test(low)) {
          continue;
        }
      }
      if (prop === 'color') {
        const low = val.toLowerCase().replace(/\s+/g, '');
        if (/^(black|windowtext|inherit|initial|#000|#000000|#111|#111111|#222|#222222|#242424|rgb\(0,0,0\)|rgb\(34,34,34\)|rgb\(36,36,36\))$/.test(low)) {
          continue;
        }
      }
      if (
        prop === 'color' || prop === 'background-color' || prop === 'font-weight' ||
        prop === 'font-style' || prop === 'text-decoration' || prop === 'text-align' ||
        prop === 'border-top' || prop === 'border-left' || prop === 'border-bottom' ||
        prop === 'padding-left' || prop === 'margin-left' || prop === 'border-collapse' ||
        prop === 'max-width' || prop === 'width' || prop === 'height'
      ) {
        kept.push(`${prop}: ${val}`);
      }
    }
    return kept.length ? ` style=${q}${kept.join('; ')}${q}` : '';
  });

  // Remove neutral HTML legacy attributes (bgcolor="#ffffff", color="#000000")
  html = html.replace(/\s+bgcolor\s*=\s*(["'])(?:#fff|#ffffff|white)\1/gi, '');
  return html.trim();
}

function decodeTnefFileToRichHtml(buf, sourceFilePath, cacheRootDir) {
  const parsed = parseTnef(buf);

  // Extract attachments to disk cache so document links open natively & Save As works effortlessly
  const hash = crypto.createHash('sha1').update(buf.subarray(0, Math.min(buf.length, 65536))).update(String(buf.length)).digest('hex').slice(0, 12);
  const extractDir = path.join(cacheRootDir, hash);
  fs.mkdirSync(extractDir, { recursive: true });

  const usedFilenames = new Set();
  const extractedAttachments = parsed.attachments.map((att) => {
    let fname = att.filename;
    if (usedFilenames.has(fname.toLowerCase())) {
      const parsedName = path.parse(fname);
      let n = 2;
      while (usedFilenames.has(`${parsedName.name}_${n}${parsedName.ext}`.toLowerCase())) n++;
      fname = `${parsedName.name}_${n}${parsedName.ext}`;
    }
    usedFilenames.add(fname.toLowerCase());
    const savedPath = path.join(extractDir, fname);
    try {
      fs.writeFileSync(savedPath, att.data);
    } catch {}
    return { ...att, savedPath };
  });

  // Build quick CID / filename lookup map for inline images
  const findAttachmentForSrc = (src) => {
    const raw = String(src || '').trim();
    if (!raw) return null;
    if (/^cid:/i.test(raw)) {
      const cid = raw.slice(4).trim().replace(/^<|>$/g, '').toLowerCase();
      const cidPrefix = cid.split('@')[0];
      return (
        extractedAttachments.find((a) => a.contentId && a.contentId.toLowerCase() === cid) ||
        extractedAttachments.find((a) => a.contentId && a.contentId.toLowerCase().split('@')[0] === cidPrefix) ||
        extractedAttachments.find((a) => a.filename.toLowerCase() === cid || a.filename.toLowerCase() === cidPrefix) ||
        null
      );
    }
    const base = path.basename(raw).toLowerCase();
    return (
      extractedAttachments.find((a) => a.contentLocation && a.contentLocation.toLowerCase() === raw.toLowerCase()) ||
      extractedAttachments.find((a) => a.filename.toLowerCase() === base) ||
      null
    );
  };

  let bodyHtml = sanitizeOutlookHtml(parsed.bodyHtml);
  const embeddedIndices = new Set();

  // Replace every <img src="cid:..."> (or matching attachment src) with direct inline data URI!
  bodyHtml = bodyHtml.replace(/<img\b([^>]*)>/gi, (fullTag, attrs) => {
    const srcM = attrs.match(/\bsrc\s*=\s*(["'])([\s\S]*?)\1/i);
    if (!srcM) return fullTag;
    const att = findAttachmentForSrc(srcM[2]);
    if (!att || !att.isImage) return fullTag;
    embeddedIndices.add(att.index);
    const dataUrl = `data:${att.mime};base64,${att.data.toString('base64')}`;
    const altM = attrs.match(/\balt\s*=\s*(["'])([\s\S]*?)\1/i);
    const alt = altM ? altM[2] : att.filename;
    return `<img class="rt-img tnef-inline-img" src="${dataUrl}" alt="${escHtml(alt)}" title="${escHtml(att.filename)} (${formatBytes(att.size)})" style="max-width:100%;height:auto">`;
  });

  // Separate remaining non-inline image attachments and document attachments
  const extraImages = extractedAttachments.filter((a) => a.isImage && !embeddedIndices.has(a.index));
  const documentAtts = extractedAttachments.filter((a) => !a.isImage);
  const inlineImageCount = embeddedIndices.size + extraImages.length;

  // Header summary card (Subject, From, To, CC, Date, summary pills)
  const metaRows = [];
  if (parsed.from) metaRows.push(`<div class="tnef-meta-row"><span class="tnef-meta-k">From</span><span class="tnef-meta-v">${escHtml(parsed.from)}</span></div>`);
  if (parsed.to) metaRows.push(`<div class="tnef-meta-row"><span class="tnef-meta-k">To</span><span class="tnef-meta-v">${escHtml(parsed.to)}</span></div>`);
  if (parsed.cc) metaRows.push(`<div class="tnef-meta-row"><span class="tnef-meta-k">CC</span><span class="tnef-meta-v">${escHtml(parsed.cc)}</span></div>`);
  if (parsed.sentDate) metaRows.push(`<div class="tnef-meta-row"><span class="tnef-meta-k">Date</span><span class="tnef-meta-v">${escHtml(parsed.sentDate.toLocaleString())}</span></div>`);

  const summaryBits = [];
  if (inlineImageCount > 0) summaryBits.push(`${inlineImageCount} image${inlineImageCount === 1 ? '' : 's'}`);
  if (documentAtts.length > 0) summaryBits.push(`${documentAtts.length} document${documentAtts.length === 1 ? '' : 's'}`);

  const headerHtml = `
    <div class="tnef-card" contenteditable="false">
      <div class="tnef-card-top">
        <span class="tnef-badge">WINMAIL.DAT</span>
        <span class="tnef-subject">${escHtml(parsed.subject || path.basename(sourceFilePath || 'winmail.dat'))}</span>
        ${summaryBits.length ? `<span class="tnef-summary-pill">${escHtml(summaryBits.join(' · '))}</span>` : ''}
      </div>
      ${metaRows.length ? `<div class="tnef-meta-grid">${metaRows.join('')}</div>` : ''}
      ${documentAtts.length ? `
        <div class="tnef-att-section">
          <div class="tnef-att-title">Document Attachments — click to view</div>
          <div class="tnef-att-list">
            ${documentAtts.map((a) => `
              <div class="tnef-att-chip">
                <span class="tnef-att-ext">${escHtml(a.ext.toUpperCase().slice(0, 5))}</span>
                <a class="tnef-att-link" href="#" data-tnef-open="${escHtml(a.savedPath)}" data-tnef-name="${escHtml(a.filename)}" data-tnef-textlike="${a.isTextLike ? '1' : '0'}" title="Click to view ${escHtml(a.filename)}">${escHtml(a.filename)}</a>
                <span class="tnef-att-size">${escHtml(formatBytes(a.size))}</span>
                <button type="button" class="tnef-att-save" data-tnef-save="${escHtml(a.savedPath)}" data-tnef-name="${escHtml(a.filename)}" title="Save ${escHtml(a.filename)} to disk">Save</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;

  // Render any extra image attachments that were not referenced via cid: inside the body
  const extraImagesHtml = extraImages.length
    ? `<div class="tnef-extra-images">${extraImages
        .map((img) => {
          const dataUrl = `data:${img.mime};base64,${img.data.toString('base64')}`;
          return `
            <figure class="rt-img-wrap" contenteditable="false">
              <img class="rt-img" src="${dataUrl}" alt="${escHtml(img.filename)}" title="${escHtml(img.filename)} (${formatBytes(img.size)})">
              <button type="button" class="rt-img-del" title="Remove image">×</button>
              <span class="rt-img-resize" title="Drag to resize"></span>
            </figure>
          `;
        })
        .join('')}</div>`
    : '';

  const fullBody = bodyHtml
    ? `<div class="tnef-body">${bodyHtml}</div>`
    : (!extraImages.length && !documentAtts.length
        ? '<div class="tnef-body"><p><em>No message body or attachments found in this .dat file.</em></p></div>'
        : '');

  return {
    html: `${headerHtml}${fullBody}${extraImagesHtml}<div><br></div>`,
    subject: parsed.subject,
    summary: summaryBits.join(', ') || 'message decoded',
    inlineImageCount,
    documentCount: documentAtts.length,
    attachments: extractedAttachments.map((a) => ({
      filename: a.filename,
      mime: a.mime,
      size: a.size,
      isImage: a.isImage,
      isTextLike: a.isTextLike,
      savedPath: a.savedPath
    }))
  };
}

module.exports = {
  isTnefBuffer,
  parseTnef,
  decompressRtf,
  deencapsulateHtmlFromRtf,
  decodeTnefFileToRichHtml
};
