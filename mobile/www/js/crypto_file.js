'use strict';

/**
 * GlyphBook Mobile File Encryption Engine (WebCrypto AES-256-GCM + PBKDF2-SHA256)
 *
 * 100% wire-compatible with Desktop GlyphBook (`src/crypto_file.js`):
 *  - Identical `-----BEGIN GLYPH ENCRYPTED FILE-----` ASCII armor
 *  - Identical AAD `GLYPH-ENC-V1:<mode>` & AES-256-GCM tag layout
 *  - Supports Live Sync of password-protected files (only ciphertext is synced!)
 */
(function (global) {
  const GM = (global.GlyphMobile = global.GlyphMobile || {});

  const HEADER = '-----BEGIN GLYPH ENCRYPTED FILE-----';
  const FOOTER = '-----END GLYPH ENCRYPTED FILE-----';
  const PBKDF2_ITER = 210000;

  const te = new TextEncoder();
  const td = new TextDecoder();

  function bytesToBase64(bytes) {
    let bin = '';
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i += 8192) {
      bin += String.fromCharCode.apply(null, arr.subarray(i, i + 8192));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(String(b64 || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function randomBytes(n) {
    const arr = new Uint8Array(n);
    global.crypto.getRandomValues(arr);
    return arr;
  }

  function isEncryptedContent(text) {
    if (typeof text !== 'string') return false;
    const trimmed = text.replace(/^\uFEFF/, '').trim();
    return trimmed.startsWith(HEADER) && trimmed.includes(FOOTER);
  }

  function extractEnvelope(armoredText) {
    if (typeof armoredText !== 'string') return null;
    const trimmed = armoredText.replace(/^\uFEFF/, '').trim();
    const hIdx = trimmed.indexOf(HEADER);
    const fIdx = trimmed.lastIndexOf(FOOTER);
    if (hIdx < 0 || fIdx <= hIdx) return null;
    try {
      const parsed = JSON.parse(trimmed.slice(hIdx + HEADER.length, fIdx).trim());
      if (!parsed || !parsed.salt || !parsed.iv || !parsed.tag || typeof parsed.ct !== 'string') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function parseMeta(armoredText) {
    const env = extractEnvelope(armoredText);
    if (!env) return { valid: false };
    return {
      valid: true,
      mode: env.mode === 'pin' ? 'pin' : 'encrypt',
      hint: typeof env.hint === 'string' ? env.hint.slice(0, 120) : '',
      autoLockMinutes: Number.isFinite(Number(env.autoLockMinutes)) ? Math.max(0, Math.round(Number(env.autoLockMinutes))) : 5,
      kdf: env.kdf || 'pbkdf2'
    };
  }

  async function derivePbkdf2Key(secret, saltBytes, iterations = PBKDF2_ITER) {
    const baseKey = await global.crypto.subtle.importKey('raw', te.encode(String(secret)), 'PBKDF2', false, ['deriveKey']);
    return global.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptDocument({ content, type = 'plain', eol = 'LF', secret, mode = 'encrypt', hint = '', autoLockMinutes = 5 }) {
    const cleanSecret = String(secret ?? '');
    const cleanMode = mode === 'pin' ? 'pin' : 'encrypt';
    if (cleanSecret.length < 4) {
      throw new Error('Password / PIN must be at least 4 characters long.');
    }
    const cleanHint = String(hint || '').trim().slice(0, 120);
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const aesKey = await derivePbkdf2Key(cleanSecret, salt, PBKDF2_ITER);

    const innerPayload = JSON.stringify({
      v: 1,
      type: String(type || 'plain'),
      eol: eol === 'CRLF' ? 'CRLF' : 'LF',
      content: typeof content === 'string' ? content : String(content ?? ''),
      savedAt: Date.now()
    });

    const aad = te.encode(`GLYPH-ENC-V1:${cleanMode}`);
    const encBuf = await global.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
      aesKey,
      te.encode(innerPayload)
    );
    const all = new Uint8Array(encBuf);
    const ct = all.subarray(0, all.length - 16);
    const tag = all.subarray(all.length - 16);

    const envelope = {
      v: 1,
      mode: cleanMode,
      autoLockMinutes: Math.max(0, Math.min(1440, Math.round(Number(autoLockMinutes) || 0))),
      alg: 'aes-256-gcm',
      kdf: 'pbkdf2',
      iter: PBKDF2_ITER,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      tag: bytesToBase64(tag),
      hint: cleanHint,
      ct: bytesToBase64(ct)
    };
    return `${HEADER}\n${JSON.stringify(envelope)}\n${FOOTER}\n`;
  }

  async function decryptDocument(armoredText, secret) {
    const env = extractEnvelope(armoredText);
    if (!env) throw new Error('Not a valid GlyphBook encrypted document.');
    const cleanSecret = String(secret ?? '');
    if (!cleanSecret) throw new Error('Enter your password or PIN to unlock.');
    if (env.kdf && env.kdf !== 'pbkdf2') {
      throw new Error('Legacy scrypt file: re-save once in Desktop GlyphBook v1.2.2+ to unlock on Mobile.');
    }
    const mode = env.mode === 'pin' ? 'pin' : 'encrypt';
    const iter = Math.min(600000, Math.max(10000, Number(env.iter) || PBKDF2_ITER));
    const salt = base64ToBytes(env.salt);
    const iv = base64ToBytes(env.iv);
    const ct = base64ToBytes(env.ct);
    const tag = base64ToBytes(env.tag);
    const combined = new Uint8Array(ct.length + tag.length);
    combined.set(ct, 0);
    combined.set(tag, ct.length);

    const aesKey = await derivePbkdf2Key(cleanSecret, salt, iter);
    try {
      const aad = te.encode(`GLYPH-ENC-V1:${mode}`);
      const plainBuf = await global.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
        aesKey,
        combined
      );
      const inner = JSON.parse(td.decode(plainBuf));
      return {
        content: typeof inner.content === 'string' ? inner.content : '',
        type: typeof inner.type === 'string' ? inner.type : 'plain',
        eol: inner.eol === 'CRLF' ? 'CRLF' : 'LF',
        mode,
        hint: typeof env.hint === 'string' ? env.hint : '',
        autoLockMinutes: Number.isFinite(Number(env.autoLockMinutes)) ? Math.max(0, Math.round(Number(env.autoLockMinutes))) : 5
      };
    } catch {
      throw new Error('Incorrect Password / PIN. Please try again.');
    }
  }

  GM.CryptoFile = {
    HEADER,
    FOOTER,
    isEncryptedContent,
    parseMeta,
    encryptDocument,
    decryptDocument
  };
})(window);
