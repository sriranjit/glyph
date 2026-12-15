'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const VALID_REPEATS = new Set(['none', 'daily', 'weekdays', 'weekly']);

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatLocalDate(dt) {
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function parseLocalDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d, 0, 0, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return null;
  return dt;
}

function parseLocalDateTime(dateStr, timeStr) {
  const base = parseLocalDate(dateStr);
  if (!base) return null;
  const tm = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || '').trim());
  if (!tm) return null;
  const hh = Number(tm[1]);
  const mm = Number(tm[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), hh, mm, 0, 0).getTime();
}

function eventOccursOnDate(evt, dateStr) {
  if (!evt || !evt.date || !dateStr) return false;
  if (dateStr < evt.date) return false;
  const rep = VALID_REPEATS.has(evt.repeat) ? evt.repeat : 'none';
  if (rep === 'none') return dateStr === evt.date;
  if (rep === 'daily') return true;
  const cand = parseLocalDate(dateStr);
  const start = parseLocalDate(evt.date);
  if (!cand || !start) return false;
  const dow = cand.getDay();
  if (rep === 'weekdays') return dow >= 1 && dow <= 5;
  if (rep === 'weekly') return dow === start.getDay();
  return false;
}

function normalizeEvent(raw) {
  const now = Date.now();
  const title = String((raw && raw.title) || '').trim().slice(0, 200);
  const todayStr = formatLocalDate(new Date(now));
  const date = parseLocalDate(raw && raw.date) ? String(raw.date).trim() : todayStr;
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(String((raw && raw.time) || '09:00').trim());
  const time = timeMatch ? `${pad2(Number(timeMatch[1]))}:${pad2(Number(timeMatch[2]))}` : '09:00';
  const endMatch = /^(\d{1,2}):(\d{2})$/.exec(String((raw && raw.endTime) || '').trim());
  const endTime = endMatch ? `${pad2(Number(endMatch[1]))}:${pad2(Number(endMatch[2]))}` : '';
  const reminderMin = Math.max(0, Math.min(10080, Number(raw && raw.reminderMin) || 0));
  const repeat = VALID_REPEATS.has(raw && raw.repeat) ? raw.repeat : 'none';
  const color = /^#[0-9a-f]{3,8}$/i.test(String((raw && raw.color) || '').trim())
    ? String(raw.color).trim()
    : '#6366f1';
  const notes = String((raw && raw.notes) || '').slice(0, 2000);
  const id =
    raw && typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().replace(/[^a-zA-Z0-9_-]/g, '')
      : `evt_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    title: title || 'Untitled Event',
    date,
    time,
    endTime,
    reminderMin,
    repeat,
    color,
    notes,
    done: Boolean(raw && raw.done),
    doneDates: Array.isArray(raw && raw.doneDates) ? [...new Set(raw.doneDates.map(String))].slice(-60) : [],
    snoozedUntil: Math.max(0, Number(raw && raw.snoozedUntil) || 0),
    firedKeys: Array.isArray(raw && raw.firedKeys) ? [...new Set(raw.firedKeys.map(String))].slice(-40) : [],
    createdAt: Number(raw && raw.createdAt) || now,
    updatedAt: now
  };
}

function atomicWriteJson(filePath, obj) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const data = JSON.stringify(obj, null, 2);
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, data, 'utf8');
    fs.renameSync(tmp, filePath);
  } catch {
    try {
      fs.writeFileSync(filePath, data, 'utf8');
    } finally {
      try { fs.unlinkSync(tmp); } catch {}
    }
  }
}

function applyAutoStartSetting({ app, enabled, execPath }) {
  const on = Boolean(enabled);
  try {
    if (process.platform === 'win32' || process.platform === 'darwin') {
      if (app && typeof app.setLoginItemSettings === 'function') {
        app.setLoginItemSettings({
          openAtLogin: on,
          args: on ? ['--background'] : []
        });
      }
      return { ok: true };
    }
    if (process.platform === 'linux') {
      const autostartDir = path.join(os.homedir(), '.config', 'autostart');
      const desktopPath = path.join(autostartDir, 'glyph-schedule.desktop');
      if (!on) {
        if (fs.existsSync(desktopPath)) fs.unlinkSync(desktopPath);
        return { ok: true };
      }
      fs.mkdirSync(autostartDir, { recursive: true });
      const bin = process.env.APPIMAGE || execPath || process.execPath;
      const content = [
        '[Desktop Entry]',
        'Type=Application',
        'Name=Glyph (Background Reminders)',
        'Comment=Keep Glyph scheduled event notifications running in the system tray',
        `Exec="${bin}" --background`,
        'Terminal=false',
        'X-GNOME-Autostart-enabled=true'
      ].join('\n') + '\n';
      fs.writeFileSync(desktopPath, content, 'utf8');
      return { ok: true };
    }
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Could not update auto-start setting' };
  }
  return { ok: true };
}

function createScheduleManager({ userDataDir, onFireReminder, onStoreChanged, app }) {
  const storePath = path.join(userDataDir, 'schedule.json');
  const DEFAULT_PREFS = {
    keepInTray: true,
    launchOnLogin: false,
    soundEnabled: true
  };

  let store = {
    prefs: { ...DEFAULT_PREFS },
    events: []
  };
  let timer = null;

  function load() {
    try {
      if (fs.existsSync(storePath)) {
        const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
        if (raw && typeof raw === 'object') {
          store = {
            prefs: {
              ...DEFAULT_PREFS,
              ...(raw.prefs && typeof raw.prefs === 'object' ? raw.prefs : {})
            },
            events: Array.isArray(raw.events) ? raw.events.map(normalizeEvent) : []
          };
        }
      }
    } catch {
      store = { prefs: { ...DEFAULT_PREFS }, events: [] };
    }
    return store;
  }

  function persist() {
    atomicWriteJson(storePath, store);
    if (typeof onStoreChanged === 'function') {
      try { onStoreChanged(getSnapshot()); } catch {}
    }
  }

  function getSnapshot() {
    return {
      prefs: { ...store.prefs },
      events: store.events.map((e) => ({
        ...e,
        doneDates: [...(e.doneDates || [])],
        firedKeys: [...(e.firedKeys || [])]
      }))
    };
  }

  function saveEvent(rawEvt) {
    const existingIdx = rawEvt && rawEvt.id ? store.events.findIndex((e) => e.id === rawEvt.id) : -1;
    const prev = existingIdx >= 0 ? store.events[existingIdx] : null;
    const next = normalizeEvent(rawEvt);
    if (prev) {
      next.createdAt = prev.createdAt || next.createdAt;
      // If date/time/reminder/repeat changed, reset fired keys & snooze so rescheduled event fires again!
      const scheduleChanged =
        prev.date !== next.date ||
        prev.time !== next.time ||
        prev.reminderMin !== next.reminderMin ||
        prev.repeat !== next.repeat;
      if (scheduleChanged) {
        next.firedKeys = [];
        next.snoozedUntil = 0;
      } else {
        next.firedKeys = Array.isArray(rawEvt.firedKeys) ? next.firedKeys : [...(prev.firedKeys || [])];
        next.snoozedUntil = typeof rawEvt.snoozedUntil === 'number' ? rawEvt.snoozedUntil : (prev.snoozedUntil || 0);
      }
      if (!Array.isArray(rawEvt.doneDates)) {
        next.doneDates = [...(prev.doneDates || [])];
      }
      store.events[existingIdx] = next;
    } else {
      store.events.push(next);
    }
    persist();
    checkDueReminders(Date.now());
    return { ok: true, event: next, ...getSnapshot() };
  }

  function deleteEvent(id) {
    const before = store.events.length;
    store.events = store.events.filter((e) => e.id !== id);
    if (store.events.length !== before) persist();
    return { ok: true, ...getSnapshot() };
  }

  function snoozeEvent(id, minutes = 5) {
    const evt = store.events.find((e) => e.id === id);
    if (!evt) return { ok: false, error: 'Event not found' };
    const mins = Math.max(1, Math.min(1440, Number(minutes) || 5));
    evt.snoozedUntil = Date.now() + mins * 60000;
    evt.updatedAt = Date.now();
    persist();
    return { ok: true, event: evt, snoozedUntil: evt.snoozedUntil, ...getSnapshot() };
  }

  function markDone(id, done = true, occurrenceDate = '') {
    const evt = store.events.find((e) => e.id === id);
    if (!evt) return { ok: false, error: 'Event not found' };
    const isDone = Boolean(done);
    if (evt.repeat && evt.repeat !== 'none') {
      const targetDate = parseLocalDate(occurrenceDate) ? occurrenceDate : formatLocalDate(new Date());
      const set = new Set(evt.doneDates || []);
      if (isDone) set.add(targetDate);
      else set.delete(targetDate);
      evt.doneDates = [...set].slice(-60);
    } else {
      evt.done = isDone;
    }
    if (isDone) evt.snoozedUntil = 0;
    evt.updatedAt = Date.now();
    persist();
    return { ok: true, event: evt, ...getSnapshot() };
  }

  function setPrefs(partial) {
    if (partial && typeof partial === 'object') {
      if (typeof partial.keepInTray === 'boolean') store.prefs.keepInTray = partial.keepInTray;
      if (typeof partial.soundEnabled === 'boolean') store.prefs.soundEnabled = partial.soundEnabled;
      if (typeof partial.launchOnLogin === 'boolean') {
        store.prefs.launchOnLogin = partial.launchOnLogin;
        applyAutoStartSetting({ app, enabled: partial.launchOnLogin });
      }
      persist();
    }
    return { ok: true, prefs: { ...store.prefs } };
  }

  function hasActiveUpcomingEvents(nowMs = Date.now()) {
    return Boolean(getNextUpcomingOccurrence(nowMs));
  }

  function getNextUpcomingOccurrence(nowMs = Date.now()) {
    let best = null;
    const baseDate = new Date(nowMs);
    for (let dayOff = 0; dayOff <= 14; dayOff++) {
      const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + dayOff);
      const ds = formatLocalDate(d);
      for (const evt of store.events) {
        if (evt.snoozedUntil > nowMs) {
          if (!best || evt.snoozedUntil < best.atMs) {
            best = { event: evt, date: ds, atMs: evt.snoozedUntil, isSnooze: true };
          }
        }
        if (!eventOccursOnDate(evt, ds)) continue;
        if (evt.repeat === 'none' && evt.done) continue;
        if (evt.repeat !== 'none' && (evt.doneDates || []).includes(ds)) continue;
        const occMs = parseLocalDateTime(ds, evt.time);
        if (occMs === null || occMs < nowMs - 60000) continue;
        if (!best || occMs < best.atMs) {
          best = { event: evt, date: ds, atMs: occMs, isSnooze: false };
        }
      }
    }
    return best;
  }

  function checkDueReminders(nowMs = Date.now()) {
    const firedList = [];
    let dirty = false;

    const base = new Date(nowMs);
    const candidateDates = [-1, 0, 1].map((off) =>
      formatLocalDate(new Date(base.getFullYear(), base.getMonth(), base.getDate() + off))
    );

    for (const evt of store.events) {
      // 1. Check active snooze timer
      if (evt.snoozedUntil > 0 && nowMs >= evt.snoozedUntil) {
        evt.snoozedUntil = 0;
        dirty = true;
        firedList.push({
          event: { ...evt },
          occurrenceDate: formatLocalDate(base),
          isSnooze: true,
          leadMin: 0,
          firedAt: nowMs
        });
        continue;
      }

      // 2. Check scheduled occurrences within candidate date window
      const leadMin = Math.max(0, Number(evt.reminderMin) || 0);
      for (const candDate of candidateDates) {
        if (!eventOccursOnDate(evt, candDate)) continue;
        if (evt.repeat === 'none' && evt.done) continue;
        if (evt.repeat !== 'none' && (evt.doneDates || []).includes(candDate)) continue;

        const occMs = parseLocalDateTime(candDate, evt.time);
        if (occMs === null) continue;
        const triggerMs = occMs - leadMin * 60000;
        const occKey = `${candDate}@${evt.time}#${leadMin}`;

        if (nowMs >= triggerMs && nowMs <= occMs + 15 * 60000 && !(evt.firedKeys || []).includes(occKey)) {
          evt.firedKeys = [...(evt.firedKeys || []), occKey].slice(-40);
          evt.snoozedUntil = 0;
          dirty = true;
          firedList.push({
            event: { ...evt },
            occurrenceDate: candDate,
            isSnooze: false,
            leadMin,
            firedAt: nowMs
          });
          break;
        }
      }
    }

    if (dirty) persist();

    for (const item of firedList) {
      if (typeof onFireReminder === 'function') {
        try { onFireReminder(item); } catch {}
      }
    }
    return firedList;
  }

  function start(intervalMs = 10000) {
    load();
    stop();
    checkDueReminders(Date.now());
    timer = setInterval(() => {
      checkDueReminders(Date.now());
    }, intervalMs);
    if (timer && typeof timer.unref === 'function') {
      // Keep event loop alive when tray is active; don't unref so background tray timer stays reliable
    }
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    load,
    start,
    stop,
    getSnapshot,
    saveEvent,
    deleteEvent,
    snoozeEvent,
    markDone,
    setPrefs,
    checkDueReminders,
    hasActiveUpcomingEvents,
    getNextUpcomingOccurrence,
    storePath
  };
}

module.exports = {
  createScheduleManager,
  formatLocalDate,
  parseLocalDate,
  parseLocalDateTime,
  eventOccursOnDate,
  normalizeEvent
};
