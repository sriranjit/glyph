'use strict';

/**
 * Pure-Node RFC-5322 / MIME .eml Email Decoder for Glyph
 *
 * Zero external dependencies! Decodes .eml messages directly into Glyph Rich Text HTML
 * using the exact same visual card, inline image embedding (cid: -> data: URI), and
 * clickable document attachment chips (Open / Save) as Glyph's winmail.dat (TNEF) viewer.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif']);
const TEXT_LIKE_EXTS = new Set([
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'sql',
  'js', 'ts', 'java', 'py', 'sh', 'bash', 'yml', 'yaml', 'css', 'log', 'ini',
  'conf', 'env', 'tracker', 'xlsx', 'gdraw', 'eml', 'dat'
]);

const EXT_TO_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  avif: 'image/avif',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  txt: 'text/plain',
  csv: 'text/csv',
  html: 'text/html',
  htm: 'text/html',
  json: 'application/json',
  xml: 'application/xml'
};

const MIME_TO_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/zip': 'zip',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'text/html': 'html'
};

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBytes(n) {
  const bytes = Number(n) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isEmlFile(filePath, buf) {
  if (/\.eml$/i.test(String(filePath || ''))) return true;
  if (!buf || buf.length < 24) return false;
  const head = buf.subarray(0, Math.min(buf.length, 2048)).toString('latin1');
  return /^(?:Delivered-To|Return-Path|Received|MIME-Version|From|Date|Subject):/im.test(head) &&
    /^MIME-Version:\s*1\.0/im.test(head) &&
    /^Content-Type:\s*(?:multipart\/|text\/html)/im.test(head);
}

function decodeCharset(buf, charset) {
  const cs = String(charset || 'utf-8').trim().toLowerCase().replace(/^["']|["']$/g, '');
  if (!buf || !buf.length) return '';
  if (cs === 'utf-8' || cs === 'utf8' || cs === 'us-ascii' || cs === 'ascii') {
    return buf.toString('utf8');
  }
  if (cs === 'utf-16le' || cs === 'utf16le') {
    return buf.toString('utf16le');
  }
  try {
    if (typeof TextDecoder === 'function') {
      return new TextDecoder(cs, { fatal: false }).decode(buf);
    }
  } catch {}
  return buf.toString('latin1');
}

function decodeQuotedPrintableToBuffer(rawStr, isHeaderQ = false) {
  // Remove soft line breaks (=\r\n or =\n)
  const cleaned = isHeaderQ ? rawStr.replace(/_/g, ' ') : rawStr.replace(/=(?:\r\n|\n|\r)/g, '');
  const bytes = [];
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned.charCodeAt(i);
    if (ch === 0x3d /* '=' */ && i + 2 < cleaned.length) {
      const hex = cleaned.slice(i + 1, i + 3);
      if (/^[0-9a-fA-F]{2}$/.test(hex)) {
        bytes.push(parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    if (ch <= 0xff) {
      bytes.push(ch);
    } else {
      const utf8 = Buffer.from(cleaned[i], 'utf8');
      for (const b of utf8) bytes.push(b);
    }
  }
  return Buffer.from(bytes);
}

function decodeRfc2047(raw) {
  if (!raw || !raw.includes('=?')) return String(raw || '');
  // RFC 2047 §6.2: strip whitespace between adjacent encoded-words
  const collapsed = String(raw).replace(/\?=\s+=\?/g, '?==?');
  return collapsed.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_m, charset, enc, text) => {
    try {
      const buf =
        enc.toUpperCase() === 'B'
          ? Buffer.from(text.replace(/\s+/g, ''), 'base64')
          : decodeQuotedPrintableToBuffer(text, true);
      return decodeCharset(buf, charset);
    } catch {
      return text;
    }
  });
}

function parseHeadersAndBody(rawStr) {
  let splitIdx = rawStr.indexOf('\r\n\r\n');
  let sepLen = 4;
  const lfIdx = rawStr.indexOf('\n\n');
  if (lfIdx >= 0 && (splitIdx < 0 || lfIdx < splitIdx)) {
    splitIdx = lfIdx;
    sepLen = 2;
  }
  if (splitIdx < 0) {
    return { headers: {}, rawHeaders: {}, body: rawStr };
  }
  const headerBlock = rawStr.slice(0, splitIdx);
  const body = rawStr.slice(splitIdx + sepLen);

  // Unfold RFC-5322 continuation lines
  const unfolded = headerBlock.replace(/\r?\n[ \t]+/g, ' ');
  const headers = {};
  const rawHeaders = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const name = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (!name) continue;
    if (rawHeaders[name] === undefined) {
      rawHeaders[name] = val;
      headers[name] = decodeRfc2047(val);
    }
  }
  return { headers, rawHeaders, body };
}

function parseHeaderParams(headerVal) {
  const s = String(headerVal || '').trim();
  const parts = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' && s[i - 1] !== '\\') {
      inQuote = !inQuote;
      cur += ch;
    } else if (ch === ';' && !inQuote) {
      parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());

  const value = (parts[0] || '').toLowerCase();
  const params = {};
  for (let i = 1; i < parts.length; i++) {
    const eq = parts[i].indexOf('=');
    if (eq <= 0) continue;
    const k = parts[i].slice(0, eq).trim().toLowerCase();
    let v = parts[i].slice(eq + 1).trim();
    if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
      v = v.slice(1, -1).replace(/\\(.)/g, '$1');
    }
    params[k] = decodeRfc2047(v);
  }
  // Support RFC 2231 filename*=UTF-8''...
  for (const k of Object.keys(params)) {
    if (k.endsWith('*')) {
      const baseKey = k.slice(0, -1);
      const val = params[k];
      const m = val.match(/^([^']*)'[^']*'(.*)$/);
      if (m) {
        try {
          params[baseKey] = decodeURIComponent(m[2]);
        } catch {
          params[baseKey] = m[2];
        }
      }
    }
  }
  return { value, params };
}

function decodePartBodyBuffer(rawBodyStr, transferEncoding) {
  const enc = String(transferEncoding || '7bit').trim().toLowerCase();
  if (enc === 'base64') {
    const clean = rawBodyStr.replace(/[^A-Za-z0-9+/=]/g, '');
    return Buffer.from(clean, 'base64');
  }
  if (enc === 'quoted-printable') {
    return decodeQuotedPrintableToBuffer(rawBodyStr, false);
  }
  return Buffer.from(rawBodyStr, 'latin1');
}

function splitMultipartBody(bodyStr, boundary) {
  if (!boundary) return [];
  const delim = '--' + boundary;
  const lines = bodyStr.split(/\r?\n/);
  const parts = [];
  let curLines = null;
  for (const line of lines) {
    const trimmed = line.trimEnd();
    if (trimmed === delim) {
      if (curLines !== null) parts.push(curLines.join('\r\n'));
      curLines = [];
    } else if (trimmed === delim + '--') {
      if (curLines !== null) parts.push(curLines.join('\r\n'));
      curLines = null;
      break;
    } else if (curLines !== null) {
      curLines.push(line);
    }
  }
  if (curLines !== null && curLines.length) {
    parts.push(curLines.join('\r\n'));
  }
  return parts;
}

function parseEmlBuffer(buf) {
  const rawStr = Buffer.isBuffer(buf) ? buf.toString('latin1') : String(buf || '');
  const root = parseHeadersAndBody(rawStr);
  const htmlBodies = [];
  const textBodies = [];
  const attachments = [];

  const walkPart = (partHeaders, partBody, depth = 0) => {
    if (depth > 12) return;
    const ct = parseHeaderParams(partHeaders['content-type'] || 'text/plain; charset=utf-8');
    const cd = parseHeaderParams(partHeaders['content-disposition'] || '');
    const cte = partHeaders['content-transfer-encoding'] || '7bit';
    const contentId = String(partHeaders['content-id'] || '').trim().replace(/^<|>$/g, '');
    const contentLocation = String(partHeaders['content-location'] || '').trim();
    const mime = ct.value || 'text/plain';
    const charset = ct.params.charset || 'utf-8';

    if (mime.startsWith('multipart/') && ct.params.boundary) {
      const subParts = splitMultipartBody(partBody, ct.params.boundary);
      for (const sp of subParts) {
        const parsed = parseHeadersAndBody(sp);
        walkPart(parsed.headers, parsed.body, depth + 1);
      }
      return;
    }

    if (mime === 'message/rfc822') {
      const nestedBuf = decodePartBodyBuffer(partBody, cte);
      const nested = parseHeadersAndBody(nestedBuf.toString('latin1'));
      walkPart(nested.headers, nested.body, depth + 1);
      return;
    }

    const rawFilename = cd.params.filename || ct.params.name || '';
    const isAttachmentDisp = cd.value === 'attachment';
    const isInlineDisp = cd.value === 'inline';
    const isImageMime = mime.startsWith('image/');
    const isInlineOrAtt =
      isAttachmentDisp ||
      Boolean(rawFilename) ||
      Boolean(contentId && !mime.startsWith('text/')) ||
      (!mime.startsWith('text/') && !mime.startsWith('multipart/'));

    const dataBuf = decodePartBodyBuffer(partBody, cte);

    if (!isInlineOrAtt && mime === 'text/html') {
      htmlBodies.push(decodeCharset(dataBuf, charset));
      return;
    }
    if (!isInlineOrAtt && mime === 'text/plain') {
      textBodies.push(decodeCharset(dataBuf, charset));
      return;
    }

    // Attachment or inline media
    let filename = path.basename(String(rawFilename || '').replace(/[\\/]+/g, '/')).trim();
    if (!filename) {
      const guessedExt = MIME_TO_EXT[mime] || (isImageMime ? mime.split('/')[1] || 'png' : 'bin');
      filename = contentId
        ? `${contentId.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '_')}.${guessedExt}`
        : `attachment_${attachments.length + 1}.${guessedExt}`;
    }
    const ext = (filename.split('.').pop() || '').toLowerCase();
    const effectiveMime = mime && mime !== 'application/octet-stream' ? mime : (EXT_TO_MIME[ext] || 'application/octet-stream');
    const isImage = isImageMime || IMAGE_EXTS.has(ext);
    const isTextLike = !isImage && TEXT_LIKE_EXTS.has(ext);

    if (dataBuf.length > 0) {
      attachments.push({
        index: attachments.length,
        filename,
        ext: ext || 'bin',
        mime: effectiveMime,
        contentId,
        contentLocation,
        isInline: isInlineDisp || Boolean(contentId),
        isImage,
        isTextLike,
        size: dataBuf.length,
        data: dataBuf
      });
    }
  };

  walkPart(root.headers, root.body, 0);

  let sentDate = null;
  if (root.headers.date) {
    const parsedDt = new Date(root.headers.date);
    if (!isNaN(parsedDt.getTime())) sentDate = parsedDt;
  }

  return {
    subject: root.headers.subject || '',
    from: root.headers.from || '',
    to: root.headers.to || '',
    cc: root.headers.cc || '',
    dateRaw: root.headers.date || '',
    sentDate,
    bodyHtml: htmlBodies.sort((a, b) => b.length - a.length)[0] || '',
    bodyText: textBodies.sort((a, b) => b.length - a.length)[0] || '',
    attachments
  };
}

function sanitizeEmailHtml(rawHtml) {
  let html = String(rawHtml || '');
  if (!html.trim()) return '';
  // Extract <body> inner HTML if present
  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) html = bodyMatch[1];

  // Remove dangerous or non-visual blocks
  html = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|applet|form|meta|link|title|head|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(meta|link|base)\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(href|src)\s*=\s*(["'])\s*javascript:[\s\S]*?\2/gi, '$1=$2#$2');

  // Preserve intentional non-default email colors (like #037d0b green, #a40000 red, #0000ff blue)
  // with data-ink-color="custom" while allowing dark/black default ink (#000, #222, rgb(34,34,34))
  // to adapt automatically to Glyph's Light & Dark themes!
  html = html.replace(/<([a-z0-9]+)\b([^>]*\bstyle\s*=\s*(["'])([\s\S]*?)\3[^>]*)>/gi, (full, tag, attrs, quote, styleVal) => {
    const colorM = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(styleVal);
    if (!colorM) return full;
    const rawCol = colorM[1].trim().toLowerCase();
    const isDefaultInk =
      rawCol === '#000' ||
      rawCol === '#000000' ||
      rawCol === 'black' ||
      rawCol === '#222' ||
      rawCol === '#222222' ||
      rawCol === '#111' ||
      rawCol === '#111111' ||
      /^rgb\(\s*(?:0|17|34)\s*,\s*(?:0|17|34)\s*,\s*(?:0|17|34)\s*\)$/.test(rawCol);
    if (isDefaultInk) {
      const cleanedStyle = styleVal.replace(/(?:^|;)\s*color\s*:\s*[^;]+/gi, '').replace(/^;\s*/, '').trim();
      const updatedAttrs = attrs.replace(
        /\bstyle\s*=\s*(["'])[\s\S]*?\1/i,
        cleanedStyle ? `style=${quote}${cleanedStyle}${quote}` : ''
      );
      return `<${tag}${updatedAttrs}>`;
    }
    if (!/\bdata-ink-color\s*=/i.test(attrs)) {
      return `<${tag} data-ink-color="custom"${attrs}>`;
    }
    return full;
  });

  // Also convert legacy <font color="..."> to theme-safe spans
  html = html.replace(/<font\b([^>]*)>/gi, (full, attrs) => {
    const colM = /\bcolor\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(attrs);
    if (!colM) return full;
    const col = (colM[1] || colM[2] || colM[3] || '').trim();
    if (!col || /^#?(?:000|000000|222|222222)$/i.test(col) || col.toLowerCase() === 'black') {
      return '<span>';
    }
    return `<span data-ink-color="custom" style="color: ${escHtml(col)};">`;
  }).replace(/<\/font>/gi, '</span>');

  // Collapse raw MIME/QP 76-col source line-breaks inside normal HTML (outside <pre>) into spaces
  // so email paragraphs flow cleanly even inside pre-wrap editors
  html = html.replace(/(<pre\b[^>]*>[\s\S]*?<\/pre>)|[\r\n]+/gi, (m, preBlock) => (preBlock ? preBlock : ' '));
  html = html.replace(/[ \t]{2,}/g, ' ');

  return html.trim();
}

function plainEmailToHtml(text) {
  const escaped = escHtml(String(text || '').replace(/\r\n?/g, '\n'));
  const linked = escaped.replace(
    /(https?:\/\/[^\s<>"')]+)/gi,
    '<a href="$1" target="_blank" rel="noopener">$1</a>'
  );
  return linked
    .split('\n')
    .map((line) => (line ? `<div>${line}</div>` : '<div><br></div>'))
    .join('');
}

function safeCacheName(filename, idx) {
  const base = path.basename(String(filename || `attachment_${idx + 1}`)).replace(/[^a-zA-Z0-9._ -]/g, '_').trim();
  return `${String(idx + 1).padStart(2, '0')}_${base || 'attachment'}`;
}

function decodeEmlFileToRichHtml(buf, sourceFilePath, cacheRootDir) {
  const parsed = parseEmlBuffer(buf);
  const hash = crypto
    .createHash('sha1')
    .update(String(sourceFilePath || ''))
    .update(buf.subarray(0, Math.min(buf.length, 4096)))
    .digest('hex')
    .slice(0, 14);
  const extractDir = path.join(cacheRootDir, `eml_${hash}`);

  const extractedAttachments = parsed.attachments.map((att) => {
    let savedPath = '';
    if (!att.isImage && cacheRootDir) {
      try {
        fs.mkdirSync(extractDir, { recursive: true });
        savedPath = path.join(extractDir, safeCacheName(att.filename, att.index));
        fs.writeFileSync(savedPath, att.data);
      } catch {}
    }
    return { ...att, savedPath };
  });

  const findAttachmentForSrc = (srcVal) => {
    const raw = String(srcVal || '').trim();
    if (!raw) return null;
    if (/^cid:/i.test(raw)) {
      const cid = raw.slice(4).replace(/^<|>$/g, '').trim().toLowerCase();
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

  let bodyHtml = parsed.bodyHtml ? sanitizeEmailHtml(parsed.bodyHtml) : plainEmailToHtml(parsed.bodyText);
  const embeddedIndices = new Set();

  // Replace every <img src="cid:..."> with direct inline data URI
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

  const extraImages = extractedAttachments.filter((a) => a.isImage && !embeddedIndices.has(a.index));
  const documentAtts = extractedAttachments.filter((a) => !a.isImage);
  const inlineImageCount = embeddedIndices.size + extraImages.length;

  const metaRows = [];
  if (parsed.from) metaRows.push(`<div class="tnef-meta-row"><span class="tnef-meta-k">From</span><span class="tnef-meta-v">${escHtml(parsed.from)}</span></div>`);
  if (parsed.to) metaRows.push(`<div class="tnef-meta-row"><span class="tnef-meta-k">To</span><span class="tnef-meta-v">${escHtml(parsed.to)}</span></div>`);
  if (parsed.cc) metaRows.push(`<div class="tnef-meta-row"><span class="tnef-meta-k">CC</span><span class="tnef-meta-v">${escHtml(parsed.cc)}</span></div>`);
  if (parsed.sentDate) {
    metaRows.push(`<div class="tnef-meta-row"><span class="tnef-meta-k">Date</span><span class="tnef-meta-v">${escHtml(parsed.sentDate.toLocaleString())}</span></div>`);
  } else if (parsed.dateRaw) {
    metaRows.push(`<div class="tnef-meta-row"><span class="tnef-meta-k">Date</span><span class="tnef-meta-v">${escHtml(parsed.dateRaw)}</span></div>`);
  }

  const summaryBits = [];
  if (inlineImageCount > 0) summaryBits.push(`${inlineImageCount} image${inlineImageCount === 1 ? '' : 's'}`);
  if (documentAtts.length > 0) summaryBits.push(`${documentAtts.length} document${documentAtts.length === 1 ? '' : 's'}`);

  const headerHtml = `
    <div class="tnef-card" contenteditable="false">
      <div class="tnef-card-top">
        <span class="tnef-badge">EML</span>
        <span class="tnef-subject">${escHtml(parsed.subject || path.basename(sourceFilePath || 'message.eml'))}</span>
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
        ? '<div class="tnef-body"><p><em>No message body or attachments found in this .eml file.</em></p></div>'
        : '');

  return {
    html: `${headerHtml}${fullBody}${extraImagesHtml}<div><br></div>`,
    subject: parsed.subject,
    summary: summaryBits.join(', ') || 'email decoded',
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
  isEmlFile,
  parseEmlBuffer,
  decodeEmlFileToRichHtml
};
