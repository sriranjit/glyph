'use strict';

/**
 * Shared Tracker Real-Time Sync Engine (Firebase Realtime Database Spark Plan — $0)
 *
 * - Zero external dependencies (pure Node http/https + crypto)
 * - Zero-knowledge End-to-End AES-256-GCM encryption (Firebase only ever stores ciphertext!)
 * - Real-time Server-Sent Events (Accept: text/event-stream) with automatic reconnect
 * - Offline edit queue that flushes automatically when reconnected
 * - Single self-contained Share Code (`GLYPH1:<base64url>`) so friends need ZERO Firebase setup
 */

const http = require('http');
const https = require('https');
const crypto = require('crypto');

const SHARE_PREFIX = 'GLYPH1:';
const DEFAULT_SHARED_DB_URL = 'https://glyph-ranjit-default-rtdb.firebaseio.com';
const MAX_CIPHERTEXT_CHARS = 200000; // ~150 KB plaintext max per tracker (matches hardened Firebase Rules)

const HARDENED_RULES_JSON = JSON.stringify(
  {
    rules: {
      '.read': false,
      '.write': false,
      glyph_trackers: {
        '.read': false,
        '.write': false,
        $room: {
          '.read': '$room.length >= 16 && $room.length <= 64',
          '.write': "$room.length >= 16 && $room.length <= 64 && (newData.exists() || $room.beginsWith('_glyph_probe_'))",
          '.validate': "newData.hasChildren(['v', 'iv', 'tag', 'ct', 'sender', 'rev', 'updatedAt'])",
          v: { '.validate': 'newData.val() === 1' },
          iv: { '.validate': 'newData.isString() && newData.val().length <= 32' },
          tag: { '.validate': 'newData.isString() && newData.val().length <= 32' },
          ct: { '.validate': `newData.isString() && newData.val().length <= ${MAX_CIPHERTEXT_CHARS}` },
          sender: { '.validate': 'newData.isString() && newData.val().length <= 64' },
          rev: { '.validate': 'newData.isNumber()' },
          updatedAt: { '.validate': 'newData.isNumber()' },
          $other: { '.validate': false }
        }
      }
    }
  },
  null,
  2
);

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
  if (!parsed.hostname) return null;
  // Strip any trailing .json or /glyph_trackers path if user pasted a deeper Firebase URL
  const cleanPath = parsed.pathname.replace(/\/glyph_trackers.*$/i, '').replace(/\.json$/i, '').replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host}${cleanPath}`;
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
  return SHARE_PREFIX + Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodeShareCode(rawCode) {
  const trimmed = String(rawCode || '').trim();
  if (!trimmed.startsWith(SHARE_PREFIX)) {
    throw new Error('Invalid Share Code format (expected GLYPH1:…)');
  }
  let parsed;
  try {
    const json = Buffer.from(trimmed.slice(SHARE_PREFIX.length), 'base64url').toString('utf8');
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Could not decode Share Code — please copy the complete code.');
  }
  const dbUrl = normalizeDbUrl(parsed && parsed.u);
  const roomId = String((parsed && parsed.r) || '').trim();
  const keyB64 = String((parsed && parsed.k) || '').trim();
  const kind = parsed && parsed.t === 'file' ? 'file' : parsed && parsed.t === 'draw' ? 'draw' : 'tracker';
  const readOnly = Boolean(parsed && parsed.ro === 1);
  const ownerSecret = typeof (parsed && parsed.ow) === 'string' ? parsed.ow : '';
  if (!dbUrl) throw new Error('Share Code contains an invalid database URL.');
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(roomId)) throw new Error('Share Code contains an invalid room ID.');
  const keyBuf = Buffer.from(keyB64, 'base64url');
  if (keyBuf.length !== 32) throw new Error('Share Code contains an invalid encryption key.');
  return { dbUrl, roomId, keyB64, keyBuf, kind, readOnly, ownerSecret };
}

function encryptTrackerPayload(trackerObj, keyBuf, senderId, rev) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv);
  const plaintext = Buffer.from(JSON.stringify(trackerObj), 'utf8');
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: ct.toString('base64'),
    sender: senderId,
    rev: Number(rev) || Date.now(),
    updatedAt: Date.now()
  };
}

function decryptTrackerPayload(envelope, keyBuf) {
  if (!envelope || typeof envelope !== 'object' || !envelope.iv || !envelope.tag || !envelope.ct) {
    throw new Error('Room data is missing encrypted payload.');
  }
  const iv = Buffer.from(String(envelope.iv), 'base64');
  const tag = Buffer.from(String(envelope.tag), 'base64');
  const ct = Buffer.from(String(envelope.ct), 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

function requestJson(targetUrl, opts = {}, redirectsLeft = 4) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch (err) {
      reject(err);
      return;
    }
    const mod = parsed.protocol === 'http:' ? http : https;
    const method = opts.method || 'GET';
    const bodyBuf = opts.body !== undefined ? Buffer.from(JSON.stringify(opts.body), 'utf8') : null;
    const headers = {
      Accept: 'application/json',
      ...(bodyBuf ? { 'Content-Type': 'application/json', 'Content-Length': bodyBuf.length } : {}),
      ...(opts.headers || {})
    };

    const req = mod.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'http:' ? 80 : 443),
        path: parsed.pathname + parsed.search,
        method,
        headers,
        timeout: opts.timeoutMs || 12000
      },
      (res) => {
        const status = res.statusCode || 0;
        if ([301, 302, 307, 308].includes(status) && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          requestJson(nextUrl, opts, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const rawText = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = rawText ? JSON.parse(rawText) : null; } catch {}
          resolve({ status, ok: status >= 200 && status < 300, json, text: rawText });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', reject);
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

function createSyncManager({ onRemoteUpdate, onStatus }) {
  const clientId = 'cli_' + crypto.randomBytes(8).toString('hex');
  const subs = new Map(); // tabId -> { shareCode, dbUrl, roomId, keyBuf, req, res, reconnectTimer, backoffMs, closed, lastPushedRev, pendingData, status }
  let revSeq = 0;

  function nextRev() {
    revSeq += 1;
    return Date.now() * 1000 + (revSeq % 1000);
  }

  function emitStatus(tabId, status, detail = '') {
    const sub = subs.get(tabId);
    if (sub) sub.status = status;
    if (typeof onStatus === 'function') {
      try {
        onStatus({ tabId, status, detail, roomId: sub ? sub.roomId : '' });
      } catch {}
    }
  }

  function roomEndpoint(dbUrl, roomId) {
    return `${dbUrl}/glyph_trackers/${encodeURIComponent(roomId)}.json`;
  }

  async function testDbUrl(rawUrl) {
    const targetRaw = String(rawUrl || '').trim() || DEFAULT_SHARED_DB_URL;
    const dbUrl = normalizeDbUrl(targetRaw);
    if (!dbUrl) {
      return {
        ok: false,
        error: 'Enter a valid Firebase Realtime Database URL (e.g. https://your-project-default-rtdb.firebaseio.com).'
      };
    }
    const probeId = '_glyph_probe_' + crypto.randomBytes(6).toString('hex');
    const url = roomEndpoint(dbUrl, probeId);
    const probeEnvelope = encryptTrackerPayload({ probe: true }, crypto.randomBytes(32), clientId, Date.now());
    try {
      const putRes = await requestJson(url, { method: 'PUT', body: probeEnvelope, timeoutMs: 10000 });
      if (!putRes.ok) {
        if (putRes.status === 401 || putRes.status === 403) {
          return {
            ok: false,
            error: 'Permission denied by Firebase Security Rules. Please paste the hardened Rules JSON into Firebase Console → Realtime Database → Rules and click Publish.'
          };
        }
        return { ok: false, error: `Firebase returned HTTP ${putRes.status}: ${(putRes.json && putRes.json.error) || putRes.text || 'Error'}` };
      }
      // Clean up probe node best-effort
      await requestJson(url, { method: 'DELETE', timeoutMs: 6000 }).catch(() => {});
      return { ok: true, dbUrl, isDefault: dbUrl === DEFAULT_SHARED_DB_URL };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Could not connect to Firebase Realtime Database.' };
    }
  }

  function openSseConnection(tabId, sub, targetUrl, redirectsLeft = 4) {
    if (sub.closed || sub.paused) return;
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch {
      emitStatus(tabId, 'error', 'Invalid sync URL');
      return;
    }

    const mod = parsed.protocol === 'http:' ? http : https;
    emitStatus(tabId, sub.pendingData ? 'syncing' : 'connecting');

    const req = mod.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'http:' ? 80 : 443),
        path: parsed.pathname + parsed.search,
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        }
      },
      (res) => {
        if (sub.closed || sub.paused) {
          res.destroy();
          return;
        }
        const status = res.statusCode || 0;
        if ([301, 302, 307, 308].includes(status) && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          openSseConnection(tabId, sub, nextUrl, redirectsLeft - 1);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          if (status === 401 || status === 403) {
            emitStatus(tabId, 'error', 'Firebase rules denied access to this room');
            return;
          }
          scheduleReconnect(tabId, sub, `HTTP ${status}`);
          return;
        }

        sub.res = res;
        sub.backoffMs = 1000;
        emitStatus(tabId, 'live');

        // Flush any queued offline edits immediately once reconnected!
        if (sub.pendingData) {
          const queued = sub.pendingData;
          sub.pendingData = null;
          pushTrackerData(tabId, sub.shareCode, queued).catch(() => {});
        }

        let buf = '';
        let eventType = 'message';
        let dataLines = [];

        const dispatchEvent = () => {
          if (!dataLines.length) {
            eventType = 'message';
            return;
          }
          const rawData = dataLines.join('\n');
          const ev = eventType;
          eventType = 'message';
          dataLines = [];

          if (ev === 'keep-alive') return;
          if (ev === 'cancel' || ev === 'auth_revoked') {
            emitStatus(tabId, 'error', 'Sync stream closed by Firebase rules');
            return;
          }
          if (ev === 'put' || ev === 'patch') {
            try {
              const payload = JSON.parse(rawData);
              const node = payload && payload.path === '/' ? payload.data : null;
              if (!node || typeof node !== 'object' || !node.ct) return;
              if (node.sender === clientId && Number(node.rev) <= Number(sub.lastPushedRev)) {
                sub.hasInitialSnapshot = true;
                return; // Own echo — ignore cleanly
              }
              const isInitial = !sub.hasInitialSnapshot;
              sub.hasInitialSnapshot = true;
              const decrypted = decryptTrackerPayload(node, sub.keyBuf);
              if (typeof onRemoteUpdate === 'function') {
                onRemoteUpdate({
                  tabId,
                  roomId: sub.roomId,
                  kind: sub.kind || 'tracker',
                  data: decrypted,
                  rev: node.rev,
                  updatedAt: node.updatedAt || Date.now(),
                  sender: node.sender || '',
                  isOwnSender: node.sender === clientId,
                  isInitial
                });
              }
            } catch {
              // Ignore malformed or undecryptable SSE frames
            }
          }
        };

        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          buf += chunk;
          let idx;
          while ((idx = buf.indexOf('\n')) !== -1) {
            const line = buf.slice(0, idx).replace(/\r$/, '');
            buf = buf.slice(idx + 1);
            if (line === '') {
              dispatchEvent();
            } else if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trimStart());
            }
          }
        });

        res.on('end', () => {
          if (!sub.closed && !sub.paused) scheduleReconnect(tabId, sub, 'Stream ended');
        });
        res.on('error', (err) => {
          if (!sub.closed && !sub.paused) scheduleReconnect(tabId, sub, (err && err.message) || 'Stream error');
        });
      }
    );

    sub.req = req;
    req.on('error', (err) => {
      if (!sub.closed && !sub.paused) scheduleReconnect(tabId, sub, (err && err.message) || 'Offline');
    });
    req.end();
  }

  function scheduleReconnect(tabId, sub, reason) {
    if (sub.closed || sub.paused) return;
    if (sub.reconnectTimer) return;
    emitStatus(tabId, sub.pendingData ? 'offline-queued' : 'offline', reason || '');
    const wait = Math.min(15000, sub.backoffMs || 1000);
    sub.backoffMs = Math.min(15000, wait * 2);
    sub.reconnectTimer = setTimeout(() => {
      sub.reconnectTimer = null;
      if (!sub.closed && !sub.paused && subs.get(tabId) === sub) {
        openSseConnection(tabId, sub, roomEndpoint(sub.dbUrl, sub.roomId));
      }
    }, wait);
  }

  function closeSocketOnly(sub) {
    if (!sub) return;
    if (sub.reconnectTimer) {
      clearTimeout(sub.reconnectTimer);
      sub.reconnectTimer = null;
    }
    try { if (sub.res) sub.res.destroy(); } catch {}
    try { if (sub.req) sub.req.destroy(); } catch {}
    sub.res = null;
    sub.req = null;
  }

  function pauseTab(tabId) {
    const sub = subs.get(tabId);
    if (!sub || sub.closed || sub.paused) return { ok: true };
    if (sub.idleTimer) {
      clearTimeout(sub.idleTimer);
      sub.idleTimer = null;
    }
    sub.paused = true;
    closeSocketOnly(sub);
    emitStatus(tabId, 'standby', 'Paused while in background — resumes Live Sync automatically when viewed');
    return { ok: true };
  }

  function resumeTab(tabId) {
    const sub = subs.get(tabId);
    if (!sub || sub.closed) return { ok: false };
    if (sub.idleTimer) {
      clearTimeout(sub.idleTimer);
      sub.idleTimer = null;
    }
    if (!sub.paused && (sub.res || sub.req)) return { ok: true };
    sub.paused = false;
    sub.backoffMs = 1000;
    openSseConnection(tabId, sub, roomEndpoint(sub.dbUrl, sub.roomId));
    return { ok: true };
  }

  function setActiveTab(activeTabId, opts = {}) {
    const graceMs = typeof opts.graceMs === 'number' ? Math.max(0, opts.graceMs) : 45000;
    for (const [id, sub] of subs.entries()) {
      if (sub.closed) continue;
      // Keep shared Trackers live while app is open so peers receive instant change notifications!
      if (id === activeTabId || sub.kind === 'tracker') {
        resumeTab(id);
      } else if (!sub.paused) {
        if (graceMs === 0) {
          pauseTab(id);
        } else if (!sub.idleTimer) {
          sub.idleTimer = setTimeout(() => {
            sub.idleTimer = null;
            pauseTab(id);
          }, graceMs);
        }
      }
    }
    return { ok: true, activeConnections: [...subs.values()].filter((s) => !s.closed && !s.paused).length };
  }

  function unsubscribe(tabId) {
    const sub = subs.get(tabId);
    if (!sub) return { ok: true };
    sub.closed = true;
    if (sub.idleTimer) {
      clearTimeout(sub.idleTimer);
      sub.idleTimer = null;
    }
    closeSocketOnly(sub);
    subs.delete(tabId);
    return { ok: true };
  }

  function subscribe(tabId, shareCode, opts = {}) {
    let decoded;
    try {
      decoded = decodeShareCode(shareCode);
    } catch (err) {
      return { ok: false, error: err.message };
    }
    unsubscribe(tabId);
    const startPaused = decoded.kind === 'tracker' ? false : Boolean(opts && opts.startPaused);
    const sub = {
      shareCode: String(shareCode).trim(),
      dbUrl: decoded.dbUrl,
      roomId: decoded.roomId,
      keyBuf: decoded.keyBuf,
      kind: decoded.kind || 'tracker',
      readOnly: Boolean(decoded.readOnly && !decoded.ownerSecret),
      req: null,
      res: null,
      reconnectTimer: null,
      idleTimer: null,
      backoffMs: 1000,
      closed: false,
      paused: startPaused,
      hasInitialSnapshot: false,
      lastPushedRev: 0,
      pendingData: null,
      status: startPaused ? 'standby' : 'connecting'
    };
    subs.set(tabId, sub);
    if (startPaused) {
      emitStatus(tabId, 'standby', 'Paused while in background — resumes Live Sync automatically when viewed');
    } else {
      openSseConnection(tabId, sub, roomEndpoint(decoded.dbUrl, decoded.roomId));
    }
    return { ok: true, roomId: decoded.roomId, dbUrl: decoded.dbUrl, kind: sub.kind };
  }

  async function createRoom({ tabId, dbUrl: rawDbUrl, kind: rawKind, trackerData, fileData, drawData, payload, restricted = false }) {
    const kind = rawKind === 'file' ? 'file' : rawKind === 'draw' ? 'draw' : 'tracker';
    const baseData =
      payload !== undefined
        ? payload
        : kind === 'file'
          ? fileData
          : kind === 'draw'
            ? drawData
            : trackerData;
    const isRestricted = Boolean(restricted);
    const ownerSecret = isRestricted ? crypto.randomBytes(16).toString('base64url') : '';
    const ownerHash = isRestricted ? crypto.createHash('sha256').update(ownerSecret).digest('base64url') : '';
    const dataToEncrypt = isRestricted && baseData && typeof baseData === 'object'
      ? { ...baseData, _restricted: true, _ownerHash: ownerHash }
      : baseData;
    const chosenUrl = String(rawDbUrl || '').trim() || DEFAULT_SHARED_DB_URL;
    const dbUrl = normalizeDbUrl(chosenUrl);
    if (!dbUrl) {
      return { ok: false, error: 'Please enter a valid Firebase Realtime Database URL.' };
    }
    const prefix = kind === 'file' ? 'txt_' : kind === 'draw' ? 'drw_' : 'trk_';
    const roomId = prefix + crypto.randomBytes(12).toString('base64url');
    const keyBuf = crypto.randomBytes(32);
    const keyB64 = keyBuf.toString('base64url');
    const shareCode = encodeShareCode({ dbUrl, roomId, keyB64, kind, readOnly: isRestricted });
    const ownerShareCode = isRestricted ? encodeShareCode({ dbUrl, roomId, keyB64, kind, readOnly: false, ownerSecret }) : '';
    const rev = nextRev();
    const envelope = encryptTrackerPayload(dataToEncrypt, keyBuf, clientId, rev);
    if (envelope.ct.length > MAX_CIPHERTEXT_CHARS) {
      return {
        ok: false,
        error:
          kind === 'file'
            ? 'This file exceeds the ~150 KB live-sync limit. Trim or split large files before live syncing.'
            : kind === 'draw'
              ? 'This drawing exceeds the ~150 KB live-sync limit. Simplify complex freehand strokes before live syncing.'
              : 'This tracker exceeds the ~150 KB shared tracker limit. Trim long notes or split into two trackers.'
      };
    }

    try {
      const res = await requestJson(roomEndpoint(dbUrl, roomId), { method: 'PUT', body: envelope });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            error: 'Firebase rejected write (HTTP 401/403). Update Firebase Realtime Database Rules to allow /glyph_trackers/$room.'
          };
        }
        return { ok: false, error: `Firebase returned HTTP ${res.status}` };
      }
      subscribe(tabId, ownerShareCode || shareCode);
      const sub = subs.get(tabId);
      if (sub) sub.lastPushedRev = rev;
      return {
        ok: true,
        shareCode,
        ownerShareCode,
        ownerSecret,
        restricted: isRestricted,
        roomId,
        dbUrl,
        kind,
        isDefault: dbUrl === DEFAULT_SHARED_DB_URL
      };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Could not create live shared room.' };
    }
  }

  async function joinRoom({ tabId, shareCode }) {
    let decoded;
    try {
      decoded = decodeShareCode(shareCode);
    } catch (err) {
      return { ok: false, error: err.message };
    }
    try {
      const res = await requestJson(roomEndpoint(decoded.dbUrl, decoded.roomId), { method: 'GET' });
      if (!res.ok) {
        return { ok: false, error: `Could not fetch shared room (HTTP ${res.status}).` };
      }
      if (!res.json || !res.json.ct) {
        return { ok: false, error: 'Shared room not found or empty. Double-check the Share Code.' };
      }
      const data = decryptTrackerPayload(res.json, decoded.keyBuf);
      const isRestrictedRoom = Boolean(decoded.readOnly || (data && data._restricted));
      const hasValidOwner = Boolean(
        decoded.ownerSecret &&
        data &&
        data._ownerHash &&
        crypto.createHash('sha256').update(decoded.ownerSecret).digest('base64url') === data._ownerHash
      );
      const readOnly = isRestrictedRoom && !hasValidOwner;
      if (tabId) {
        subscribe(tabId, shareCode);
      }
      return {
        ok: true,
        shareCode: String(shareCode).trim(),
        roomId: decoded.roomId,
        dbUrl: decoded.dbUrl,
        kind: decoded.kind,
        readOnly,
        restricted: isRestrictedRoom,
        ownerSecret: hasValidOwner ? decoded.ownerSecret : '',
        data
      };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Could not join shared room.' };
    }
  }

  async function pushTrackerData(tabId, shareCode, trackerData) {
    let sub = subs.get(tabId);
    let decoded;
    try {
      decoded = sub
        ? { dbUrl: sub.dbUrl, roomId: sub.roomId, keyBuf: sub.keyBuf, readOnly: sub.readOnly }
        : decodeShareCode(shareCode);
    } catch (err) {
      return { ok: false, error: err.message };
    }
    if (decoded.readOnly) {
      return { ok: false, error: 'This shared item is view-only (only the owner can edit).' };
    }

    const rev = nextRev();
    if (sub) sub.lastPushedRev = rev;
    emitStatus(tabId, 'syncing');

    try {
      const envelope = encryptTrackerPayload(trackerData, decoded.keyBuf, clientId, rev);
      if (envelope.ct.length > MAX_CIPHERTEXT_CHARS) {
        emitStatus(tabId, 'error', 'Exceeds ~150 KB live-sync limit');
        return { ok: false, error: 'This item exceeds the ~150 KB live-sync size limit.' };
      }
      const res = await requestJson(roomEndpoint(decoded.dbUrl, decoded.roomId), {
        method: 'PUT',
        body: envelope,
        timeoutMs: 10000
      });
      if (!res.ok) {
        if (sub) sub.pendingData = trackerData;
        emitStatus(tabId, 'offline-queued', `HTTP ${res.status}`);
        return { ok: false, queued: true, error: `Sync failed (HTTP ${res.status})` };
      }
      if (sub) sub.pendingData = null;
      emitStatus(tabId, sub && sub.paused ? 'standby' : 'live');
      return { ok: true, rev };
    } catch (err) {
      if (sub) sub.pendingData = trackerData;
      emitStatus(tabId, 'offline-queued', (err && err.message) || 'Offline');
      return { ok: false, queued: true, error: (err && err.message) || 'Offline — queued for sync' };
    }
  }

  function getActiveConnectionCount() {
    let n = 0;
    for (const sub of subs.values()) {
      if (!sub.closed && !sub.paused) n++;
    }
    return n;
  }

  function disposeAll() {
    for (const tabId of [...subs.keys()]) {
      unsubscribe(tabId);
    }
  }

  return {
    clientId,
    testDbUrl,
    createRoom,
    joinRoom,
    subscribe,
    unsubscribe,
    pauseTab,
    resumeTab,
    setActiveTab,
    getActiveConnectionCount,
    pushTrackerData,
    disposeAll
  };
}

module.exports = {
  DEFAULT_SHARED_DB_URL,
  MAX_CIPHERTEXT_CHARS,
  HARDENED_RULES_JSON,
  createSyncManager,
  normalizeDbUrl,
  encodeShareCode,
  decodeShareCode,
  encryptTrackerPayload,
  decryptTrackerPayload
};
