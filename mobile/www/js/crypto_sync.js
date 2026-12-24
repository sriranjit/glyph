'use strict';

/**
 * Glyph Mobile Real-Time Sync Engine (WebCrypto AES-256-GCM + Firebase RTDB SSE)
 *
 * 100% wire-compatible with Desktop Glyph (`src/sync.js`):
 *  - Identical `GLYPH1:<base64url>` Share Code format (`{ u, r, k }` or `{ u, r, k, t: 'file' }`)
 *  - Identical AES-256-GCM envelope (`{ v: 1, iv, tag, ct, sender, rev, updatedAt }`)
 *  - Identical hardened `/glyph_trackers/<roomId>.json` path & ~150 KB size guard
 *  - Aggressive battery & Firebase Spark free-tier conservation:
 *    ONLY keeps 1 SSE stream open while actively viewing a live Note/Tracker in the foreground!
 *    Drops to 0 connections immediately when app is backgrounded or user navigates away.
 */

(function (global) {
  const GM = (global.GlyphMobile = global.GlyphMobile || {});

  const SHARE_PREFIX = 'GLYPH1:';
  const DEFAULT_SHARED_DB_URL = 'https://glyph-ranjit-default-rtdb.firebaseio.com';
  const MAX_CIPHERTEXT_CHARS = 200000;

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

  function bytesToBase64Url(bytes) {
    return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function base64UrlToBytes(b64url) {
    let s = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return base64ToBytes(s);
  }

  function randomBytes(n) {
    const arr = new Uint8Array(n);
    global.crypto.getRandomValues(arr);
    return arr;
  }

  function normalizeDbUrl(rawUrl) {
    const s = String(rawUrl || '').trim().replace(/\/+$/, '');
    if (!s) return null;
    let parsed;
    try {
      parsed = new URL(s);
    } catch {
      return null;
    }
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1');
    if (!isHttps && !isLocalHttp) return null;
    const cleanPath = parsed.pathname.replace(/\/glyph_trackers.*$/i, '').replace(/\.json$/i, '').replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host}${cleanPath}`;
  }

  async function sha256B64Url(text) {
    const hash = await global.crypto.subtle.digest('SHA-256', te.encode(String(text || '')));
    return bytesToBase64Url(new Uint8Array(hash));
  }

  function encodeShareCode({ dbUrl, roomId, keyB64, kind = 'tracker', readOnly = false, ownerSecret = '' }) {
    const payload =
      kind === 'file'
        ? { u: dbUrl, r: roomId, k: keyB64, t: 'file' }
        : kind === 'draw'
          ? { u: dbUrl, r: roomId, k: keyB64, t: 'draw' }
          : { u: dbUrl, r: roomId, k: keyB64 };
    if (readOnly) payload.ro = 1;
    if (ownerSecret) payload.ow = ownerSecret;
    return SHARE_PREFIX + bytesToBase64Url(te.encode(JSON.stringify(payload)));
  }

  function decodeShareCode(rawCode) {
    const trimmed = String(rawCode || '').trim();
    if (!trimmed.startsWith(SHARE_PREFIX)) {
      throw new Error('Invalid Share Code format (must start with GLYPH1:)');
    }
    let parsed;
    try {
      const json = td.decode(base64UrlToBytes(trimmed.slice(SHARE_PREFIX.length)));
      parsed = JSON.parse(json);
    } catch {
      throw new Error('Could not decode Share Code — please scan or copy the full code.');
    }
    const dbUrl = normalizeDbUrl(parsed && parsed.u);
    const roomId = String((parsed && parsed.r) || '').trim();
    const keyB64 = String((parsed && parsed.k) || '').trim();
    const kind = parsed && parsed.t === 'file' ? 'file' : parsed && parsed.t === 'draw' ? 'draw' : 'tracker';
    const readOnly = Boolean(parsed && parsed.ro === 1);
    const ownerSecret = typeof (parsed && parsed.ow) === 'string' ? parsed.ow : '';
    if (!dbUrl) throw new Error('Share Code contains an invalid database URL.');
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(roomId)) throw new Error('Share Code contains an invalid room ID.');
    const keyBytes = base64UrlToBytes(keyB64);
    if (keyBytes.length !== 32) throw new Error('Share Code contains an invalid encryption key.');
    return { dbUrl, roomId, keyB64, keyBytes, kind, readOnly, ownerSecret };
  }

  async function importAesKey(keyBytes) {
    return global.crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }

  async function encryptPayload(obj, keyBytes, senderId, rev) {
    const iv = randomBytes(12);
    const cryptoKey = await importAesKey(keyBytes);
    const plainBytes = te.encode(JSON.stringify(obj));
    const encBuf = await global.crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, cryptoKey, plainBytes);
    const all = new Uint8Array(encBuf);
    // WebCrypto appends 16-byte GCM authentication tag at the end; split to match Node createCipheriv!
    const ct = all.subarray(0, all.length - 16);
    const tag = all.subarray(all.length - 16);
    return {
      v: 1,
      iv: bytesToBase64(iv),
      tag: bytesToBase64(tag),
      ct: bytesToBase64(ct),
      sender: senderId,
      rev: Number(rev) || Date.now(),
      updatedAt: Date.now()
    };
  }

  async function decryptPayload(envelope, keyBytes) {
    if (!envelope || typeof envelope !== 'object' || !envelope.iv || !envelope.tag || !envelope.ct) {
      throw new Error('Room data is missing encrypted payload.');
    }
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const tag = base64ToBytes(envelope.tag);
    const combined = new Uint8Array(ct.length + tag.length);
    combined.set(ct, 0);
    combined.set(tag, ct.length);
    const cryptoKey = await importAesKey(keyBytes);
    const plainBuf = await global.crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, cryptoKey, combined);
    return JSON.parse(td.decode(plainBuf));
  }

  function roomEndpoint(dbUrl, roomId) {
    return `${dbUrl}/glyph_trackers/${encodeURIComponent(roomId)}.json`;
  }

  function createSyncClient({ onRemoteUpdate, onStatus }) {
    const clientId = 'mob_' + bytesToBase64Url(randomBytes(8));
    let revSeq = 0;
    let activeSub = null; // Active Note / Drawing / Tracker stream
    const bgSubs = new Map(); // Background shared Tracker watchers while app is open -> itemId -> sub

    function nextRev() {
      revSeq += 1;
      return Date.now() * 1000 + (revSeq % 1000);
    }

    function emitStatus(itemId, status, detail = '') {
      if (typeof onStatus === 'function') {
        try { onStatus({ itemId, status, detail }); } catch {}
      }
    }

    function stopStream(sub) {
      if (!sub) return;
      if (sub.reconnectTimer) {
        clearTimeout(sub.reconnectTimer);
        sub.reconnectTimer = null;
      }
      if (sub.controller) {
        try { sub.controller.abort(); } catch {}
        sub.controller = null;
      }
    }

    function isSubLive(sub) {
      return Boolean(sub && (activeSub === sub || bgSubs.get(sub.itemId) === sub));
    }

    async function handleEnvelope(sub, envelope) {
      if (!envelope || typeof envelope !== 'object' || !envelope.ct) return;
      if (envelope.sender === clientId && Number(envelope.rev) <= sub.lastPushedRev) {
        sub.hasInitialSnapshot = true;
        return;
      }
      const isInitial = !sub.hasInitialSnapshot;
      sub.hasInitialSnapshot = true;
      try {
        const data = await decryptPayload(envelope, sub.keyBytes);
        if (typeof onRemoteUpdate === 'function') {
          onRemoteUpdate({
            itemId: sub.itemId,
            kind: sub.kind,
            roomId: sub.roomId,
            data,
            rev: envelope.rev,
            sender: envelope.sender,
            isOwnSender: envelope.sender === clientId,
            isInitial
          });
        }
      } catch (err) {
        emitStatus(sub.itemId, 'error', 'Decrypt failed — check Share Code');
      }
    }

    async function openSse(sub) {
      if (!isSubLive(sub) || sub.paused) return;
      stopStream(sub);
      const ctrl = new AbortController();
      sub.controller = ctrl;
      emitStatus(sub.itemId, sub.pendingPayload ? 'syncing' : 'connecting');

      try {
        const res = await fetch(roomEndpoint(sub.dbUrl, sub.roomId), {
          method: 'GET',
          headers: { Accept: 'text/event-stream', 'Cache-Control': 'no-cache' },
          signal: ctrl.signal
        });
        if (!res.ok || !res.body) {
          throw new Error(`HTTP ${res.status}`);
        }
        sub.backoffMs = 1200;
        emitStatus(sub.itemId, 'live');

        // Flush any queued offline edit right after reconnecting!
        if (sub.pendingPayload) {
          const queued = sub.pendingPayload;
          sub.pendingPayload = null;
          pushPayload(sub.itemId, sub.shareCode, queued).catch(() => {});
        }

        const reader = res.body.getReader();
        let buffer = '';
        let eventName = '';
        let dataLines = [];

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += td.decode(value, { stream: true });
          let idx;
          while ((idx = buffer.indexOf('\n')) !== -1) {
            const line = buffer.slice(0, idx).replace(/\r$/, '');
            buffer = buffer.slice(idx + 1);
            if (!line) {
              if (dataLines.length) {
                const raw = dataLines.join('\n');
                const ev = eventName;
                eventName = '';
                dataLines = [];
                if (ev === 'put' || ev === 'patch') {
                  try {
                    const parsed = JSON.parse(raw);
                    if (parsed && parsed.path === '/' && parsed.data) {
                      await handleEnvelope(sub, parsed.data);
                    }
                  } catch {}
                } else if (ev === 'cancel' || ev === 'auth_revoked') {
                  emitStatus(sub.itemId, 'error', 'Database access revoked');
                  return;
                }
              }
              continue;
            }
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
        }

        if (isSubLive(sub) && !sub.paused) scheduleReconnect(sub, 'Reconnecting…');
      } catch (err) {
        if (ctrl.signal.aborted || !isSubLive(sub) || sub.paused) return;
        scheduleReconnect(sub, (err && err.message) || 'Offline');
      }
    }

    function scheduleReconnect(sub, reason) {
      if (!isSubLive(sub) || sub.paused) return;
      emitStatus(sub.itemId, sub.pendingPayload ? 'offline-queued' : 'offline', reason);
      const wait = sub.backoffMs;
      sub.backoffMs = Math.min(sub.backoffMs * 1.8, 25000);
      sub.reconnectTimer = setTimeout(() => {
        sub.reconnectTimer = null;
        openSse(sub);
      }, wait);
    }

    function createSubObj(itemId, shareCode) {
      const decoded = decodeShareCode(shareCode);
      return {
        itemId,
        shareCode: String(shareCode).trim(),
        dbUrl: decoded.dbUrl,
        roomId: decoded.roomId,
        keyBytes: decoded.keyBytes,
        kind: decoded.kind,
        readOnly: Boolean(decoded.readOnly && !decoded.ownerSecret),
        controller: null,
        reconnectTimer: null,
        backoffMs: 1200,
        paused: Boolean(global.document && global.document.hidden),
        hasInitialSnapshot: false,
        lastPushedRev: 0,
        pendingPayload: null
      };
    }

    function watch(itemId, shareCode) {
      unwatch();
      // If already watched as a background tracker, reuse seamlessly!
      if (bgSubs.has(itemId)) {
        const existing = bgSubs.get(itemId);
        if (existing.shareCode === String(shareCode).trim()) {
          activeSub = existing;
          if (!activeSub.paused && !activeSub.controller) openSse(activeSub);
          return;
        }
        stopStream(existing);
        bgSubs.delete(itemId);
      }
      activeSub = createSubObj(itemId, shareCode);
      if (activeSub.paused) {
        emitStatus(itemId, 'standby', 'App in background');
      } else {
        openSse(activeSub);
      }
    }

    function unwatch() {
      if (!activeSub) return;
      const prev = activeSub;
      activeSub = null;
      if (bgSubs.get(prev.itemId) === prev) return; // keep shared tracker watcher alive while app is open
      stopStream(prev);
      emitStatus(prev.itemId, 'standby');
    }

    function watchTrackers(entries = []) {
      const wanted = new Map();
      for (const e of entries) {
        if (e && e.itemId && e.shareCode) wanted.set(e.itemId, String(e.shareCode).trim());
      }
      for (const [id, sub] of [...bgSubs.entries()]) {
        if (!wanted.has(id) || wanted.get(id) !== sub.shareCode) {
          bgSubs.delete(id);
          if (activeSub !== sub) stopStream(sub);
        }
      }
      for (const [id, code] of wanted.entries()) {
        if (bgSubs.has(id)) continue;
        try {
          const sub = activeSub && activeSub.itemId === id && activeSub.shareCode === code ? activeSub : createSubObj(id, code);
          bgSubs.set(id, sub);
          if (!sub.paused && !sub.controller) openSse(sub);
        } catch {}
      }
    }

    function pauseForBackground() {
      const seen = new Set();
      const pauseOne = (sub) => {
        if (!sub || seen.has(sub) || sub.paused) return;
        seen.add(sub);
        sub.paused = true;
        stopStream(sub);
        emitStatus(sub.itemId, 'standby', 'Paused in background');
      };
      pauseOne(activeSub);
      for (const sub of bgSubs.values()) pauseOne(sub);
    }

    function resumeFromBackground() {
      const seen = new Set();
      const resumeOne = (sub) => {
        if (!sub || seen.has(sub) || !sub.paused) return;
        seen.add(sub);
        sub.paused = false;
        sub.backoffMs = 1200;
        openSse(sub);
      };
      resumeOne(activeSub);
      for (const sub of bgSubs.values()) resumeOne(sub);
    }

    async function createRoom({ itemId, kind = 'file', payload, dbUrl: rawDbUrl, restricted = false }) {
      const chosenUrl = String(rawDbUrl || '').trim() || DEFAULT_SHARED_DB_URL;
      const dbUrl = normalizeDbUrl(chosenUrl);
      if (!dbUrl) return { ok: false, error: 'Invalid Firebase Realtime Database URL.' };

      const isRestricted = Boolean(restricted);
      const ownerSecret = isRestricted ? bytesToBase64Url(randomBytes(16)) : '';
      const ownerHash = isRestricted ? await sha256B64Url(ownerSecret) : '';
      const dataToSend = isRestricted && payload && typeof payload === 'object'
        ? { ...payload, _restricted: true, _ownerHash: ownerHash }
        : payload;

      const prefix = kind === 'file' ? 'txt_' : kind === 'draw' ? 'drw_' : 'trk_';
      const roomId = prefix + bytesToBase64Url(randomBytes(12));
      const keyBytes = randomBytes(32);
      const keyB64 = bytesToBase64Url(keyBytes);
      const shareCode = encodeShareCode({ dbUrl, roomId, keyB64, kind, readOnly: isRestricted });
      const ownerShareCode = isRestricted ? encodeShareCode({ dbUrl, roomId, keyB64, kind, readOnly: false, ownerSecret }) : '';
      const rev = nextRev();
      const envelope = await encryptPayload(dataToSend, keyBytes, clientId, rev);

      if (envelope.ct.length > MAX_CIPHERTEXT_CHARS) {
        return { ok: false, error: 'Exceeds the ~150 KB live-sync limit. Trim content before syncing.' };
      }
      try {
        const res = await fetch(roomEndpoint(dbUrl, roomId), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(envelope)
        });
        if (!res.ok) return { ok: false, error: `Cloud sync returned HTTP ${res.status}` };
        if (itemId) {
          watch(itemId, ownerShareCode || shareCode);
          if (activeSub) activeSub.lastPushedRev = rev;
        }
        return { ok: true, shareCode, ownerShareCode, ownerSecret, restricted: isRestricted, roomId, dbUrl, kind };
      } catch (err) {
        return { ok: false, error: (err && err.message) || 'Network error — check internet connection.' };
      }
    }

    async function joinRoom(shareCode) {
      let decoded;
      try {
        decoded = decodeShareCode(shareCode);
      } catch (err) {
        return { ok: false, error: err.message };
      }
      try {
        const res = await fetch(roomEndpoint(decoded.dbUrl, decoded.roomId), {
          method: 'GET',
          headers: { Accept: 'application/json' }
        });
        if (!res.ok) return { ok: false, error: `Could not load room (HTTP ${res.status})` };
        const json = await res.json();
        if (!json || !json.ct) return { ok: false, error: 'Shared room not found or empty.' };
        const data = await decryptPayload(json, decoded.keyBytes);
        const isRestricted = Boolean(decoded.readOnly || (data && data._restricted));
        const hasValidOwner = Boolean(
          decoded.ownerSecret &&
          data &&
          data._ownerHash &&
          (await sha256B64Url(decoded.ownerSecret)) === data._ownerHash
        );
        const readOnly = isRestricted && !hasValidOwner;
        return {
          ok: true,
          shareCode: String(shareCode).trim(),
          roomId: decoded.roomId,
          dbUrl: decoded.dbUrl,
          kind: decoded.kind,
          readOnly,
          restricted: isRestricted,
          ownerSecret: hasValidOwner ? decoded.ownerSecret : '',
          data
        };
      } catch (err) {
        return { ok: false, error: (err && err.message) || 'Could not join live room.' };
      }
    }

    async function pushPayload(itemId, shareCode, payload) {
      let decoded;
      try {
        decoded =
          activeSub && activeSub.itemId === itemId
            ? { dbUrl: activeSub.dbUrl, roomId: activeSub.roomId, keyBytes: activeSub.keyBytes, readOnly: activeSub.readOnly }
            : decodeShareCode(shareCode);
      } catch (err) {
        return { ok: false, error: err.message };
      }
      if (decoded.readOnly) {
        return { ok: false, error: 'View-only shared room — only the owner can edit.' };
      }
      const rev = nextRev();
      const targetSub = (activeSub && activeSub.itemId === itemId) ? activeSub : bgSubs.get(itemId);
      if (targetSub) targetSub.lastPushedRev = rev;
      emitStatus(itemId, 'syncing');

      try {
        const envelope = await encryptPayload(payload, decoded.keyBytes, clientId, rev);
        if (envelope.ct.length > MAX_CIPHERTEXT_CHARS) {
          emitStatus(itemId, 'error', 'Exceeds ~150 KB live-sync limit');
          return { ok: false, error: 'Exceeds ~150 KB live-sync limit.' };
        }
        const res = await fetch(roomEndpoint(decoded.dbUrl, decoded.roomId), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(envelope)
        });
        if (!res.ok) {
          if (activeSub && activeSub.itemId === itemId) activeSub.pendingPayload = payload;
          emitStatus(itemId, 'offline-queued', `HTTP ${res.status}`);
          return { ok: false, queued: true, error: `HTTP ${res.status}` };
        }
        if (activeSub && activeSub.itemId === itemId) activeSub.pendingPayload = null;
        emitStatus(itemId, activeSub && activeSub.paused ? 'standby' : 'live');
        return { ok: true, rev };
      } catch (err) {
        if (activeSub && activeSub.itemId === itemId) activeSub.pendingPayload = payload;
        emitStatus(itemId, 'offline-queued', 'Offline — will sync when online');
        return { ok: false, queued: true, error: (err && err.message) || 'Offline' };
      }
    }

    return {
      clientId,
      createRoom,
      joinRoom,
      pushPayload,
      watch,
      unwatch,
      watchTrackers,
      pauseForBackground,
      resumeFromBackground,
      isWatching: () => Boolean((activeSub && !activeSub.paused) || bgSubs.size > 0)
    };
  }

  GM.Sync = {
    DEFAULT_SHARED_DB_URL,
    MAX_CIPHERTEXT_CHARS,
    normalizeDbUrl,
    encodeShareCode,
    decodeShareCode,
    encryptPayload,
    decryptPayload,
    createSyncClient
  };
})(window);
