'use strict';

/**
 * Glyph File Security Engine — Zero-Dependency AES-256-GCM + scrypt
 *
 * Supports two user-facing protection modes:
 *   - 'encrypt': Strong passphrase encryption (AES-256-GCM + scrypt)
 *   - 'pin':     Quick Password / PIN protection (same AES-256-GCM + scrypt strength on disk!)
 *
 * On disk, protected files contain ONLY ASCII-armored ciphertext — opening the file in
 * any other text editor or terminal (`cat`, `nano`, `gedit`, VS Code, etc.) exposes ZERO
 * plaintext passwords or content.
 */

const crypto = require('crypto');

const HEADER = '-----BEGIN GLYPH ENCRYPTED FILE-----';
const FOOTER = '-----END GLYPH ENCRYPTED FILE-----';
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const PBKDF2_ITER = 210000;
const KEY_LEN = 32;

function isEncryptedBuffer(buf) {
  if (!buf || !buf.length) return false;
  const head = buf.subarray(0, Math.min(buf.length, 64)).toString('utf8').replace(/^\uFEFF/, '').trimStart();
  return head.startsWith(HEADER);
}

function isEncryptedContent(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  return trimmed.startsWith(HEADER) && trimmed.includes(FOOTER);
}

function extractEnvelopeJson(armoredText) {
  if (typeof armoredText !== 'string') return null;
  const trimmed = armoredText.replace(/^\uFEFF/, '').trim();
  const hIdx = trimmed.indexOf(HEADER);
  const fIdx = trimmed.lastIndexOf(FOOTER);
  if (hIdx < 0 || fIdx <= hIdx) return null;
  const body = trimmed.slice(hIdx + HEADER.length, fIdx).trim();
  if (!body) return null;
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.salt || !parsed.iv || !parsed.tag || typeof parsed.ct !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseEnvelopeMeta(armoredText) {
  const env = extractEnvelopeJson(armoredText);
  if (!env) return { valid: false };
  const autoLockMinutes =
    env.autoLockMinutes !== undefined && Number.isFinite(Number(env.autoLockMinutes))
      ? Math.max(0, Math.min(1440, Math.round(Number(env.autoLockMinutes))))
      : 5;
  return {
    valid: true,
    v: Number(env.v) || 1,
    mode: env.mode === 'pin' ? 'pin' : 'encrypt',
    hint: typeof env.hint === 'string' ? env.hint.slice(0, 120) : '',
    autoLockMinutes,
    alg: env.alg || 'aes-256-gcm',
    kdf: env.kdf || 'scrypt'
  };
}

function deriveKey(secret, saltBuf, opts = {}) {
  const kdf = opts.kdf || 'pbkdf2';
  if (kdf === 'pbkdf2') {
    const iter = Math.min(600000, Math.max(10000, Number(opts.iter) || PBKDF2_ITER));
    return crypto.pbkdf2Sync(Buffer.from(String(secret), 'utf8'), saltBuf, iter, KEY_LEN, 'sha256');
  }
  const n = Math.min(65536, Math.max(1024, Number(opts.n) || SCRYPT_N));
  const r = Math.min(16, Math.max(1, Number(opts.r) || SCRYPT_R));
  const p = Math.min(4, Math.max(1, Number(opts.p) || SCRYPT_P));
  return crypto.scryptSync(Buffer.from(String(secret), 'utf8'), saltBuf, KEY_LEN, {
    N: n,
    r,
    p,
    maxmem: 64 * 1024 * 1024
  });
}

function encryptDocument({ content, type = 'plain', eol = 'LF', secret, mode = 'encrypt', hint = '', autoLockMinutes = 5 }) {
  const cleanSecret = String(secret ?? '');
  const cleanMode = mode === 'pin' ? 'pin' : 'encrypt';
  const cleanAutoLock =
    autoLockMinutes !== undefined && Number.isFinite(Number(autoLockMinutes))
      ? Math.max(0, Math.min(1440, Math.round(Number(autoLockMinutes))))
      : 5;
  if (cleanSecret.length < 4) {
    throw new Error(
      cleanMode === 'pin'
        ? 'PIN / Password must be at least 4 characters long.'
        : 'Encryption passphrase must be at least 4 characters long.'
    );
  }
  const cleanHint = String(hint || '').trim().slice(0, 120);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  // Use PBKDF2-HMAC-SHA256 (210k iterations) so protected files unlock natively on BOTH Desktop & Mobile WebCrypto!
  const key = deriveKey(cleanSecret, salt, { kdf: 'pbkdf2', iter: PBKDF2_ITER });

  const innerPayload = JSON.stringify({
    v: 1,
    type: String(type || 'plain'),
    eol: eol === 'CRLF' ? 'CRLF' : 'LF',
    content: typeof content === 'string' ? content : String(content ?? ''),
    savedAt: Date.now()
  });

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`GLYPH-ENC-V1:${cleanMode}`, 'utf8'));
  const ct = Buffer.concat([cipher.update(Buffer.from(innerPayload, 'utf8')), cipher.final()]);
  const tag = cipher.getAuthTag();

  // Zero derived key buffer after use
  key.fill(0);

  const envelope = {
    v: 1,
    mode: cleanMode,
    autoLockMinutes: cleanAutoLock,
    alg: 'aes-256-gcm',
    kdf: 'pbkdf2',
    iter: PBKDF2_ITER,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    hint: cleanHint,
    ct: ct.toString('base64')
  };

  return `${HEADER}\n${JSON.stringify(envelope)}\n${FOOTER}\n`;
}

function decryptDocument(armoredText, secret) {
  const env = extractEnvelopeJson(armoredText);
  if (!env) {
    throw new Error('File is not a valid Glyph encrypted document.');
  }
  const cleanSecret = String(secret ?? '');
  if (!cleanSecret) {
    throw new Error('Enter your password or PIN to unlock this file.');
  }
  const mode = env.mode === 'pin' ? 'pin' : 'encrypt';
  const kdf = env.kdf === 'pbkdf2' ? 'pbkdf2' : 'scrypt';
  const salt = Buffer.from(String(env.salt), 'base64');
  const iv = Buffer.from(String(env.iv), 'base64');
  const tag = Buffer.from(String(env.tag), 'base64');
  const ct = Buffer.from(String(env.ct), 'base64');

  const key = deriveKey(cleanSecret, salt, { kdf, iter: env.iter, n: env.n, r: env.r, p: env.p });
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(`GLYPH-ENC-V1:${mode}`, 'utf8'));
    decipher.setAuthTag(tag);
    const plainBuf = Buffer.concat([decipher.update(ct), decipher.final()]);
    const inner = JSON.parse(plainBuf.toString('utf8'));
    return {
      content: typeof inner.content === 'string' ? inner.content : '',
      type: typeof inner.type === 'string' ? inner.type : 'plain',
      eol: inner.eol === 'CRLF' ? 'CRLF' : 'LF',
      mode,
      autoLockMinutes:
        env.autoLockMinutes !== undefined && Number.isFinite(Number(env.autoLockMinutes))
          ? Math.max(0, Math.min(1440, Math.round(Number(env.autoLockMinutes))))
          : 5,
      hint: typeof env.hint === 'string' ? env.hint : ''
    };
  } catch {
    throw new Error(
      mode === 'pin'
        ? 'Incorrect Password / PIN. Please try again.'
        : 'Incorrect encryption passphrase. Please try again.'
    );
  } finally {
    key.fill(0);
  }
}

module.exports = {
  HEADER,
  FOOTER,
  isEncryptedBuffer,
  isEncryptedContent,
  parseEnvelopeMeta,
  encryptDocument,
  decryptDocument
};
