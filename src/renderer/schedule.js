'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  const EVENT_COLORS = [
    { hex: '#6366f1', name: 'Indigo' },
    { hex: '#3b82f6', name: 'Blue' },
    { hex: '#10b981', name: 'Emerald' },
    { hex: '#f59e0b', name: 'Amber' },
    { hex: '#ef4444', name: 'Coral Red' },
    { hex: '#ec4899', name: 'Pink' },
    { hex: '#8b5cf6', name: 'Violet' },
    { hex: '#06b6d4', name: 'Cyan' }
  ];
  const REPEAT_LABELS = {
    none: 'Does not repeat',
    daily: 'Daily',
    weekdays: 'Weekdays (Mon–Fri)',
    weekly: 'Weekly'
  };
  const REMINDER_OPTIONS = [
    { value: 0, label: 'At time of event' },
    { value: 5, label: '5 minutes before' },
    { value: 10, label: '10 minutes before' },
    { value: 15, label: '15 minutes before' },
    { value: 30, label: '30 minutes before' },
    { value: 60, label: '1 hour before' },
    { value: 1440, label: '1 day before' }
  ];
  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const YEAR_MIN = 1950;
  const YEAR_MAX = 2099;
  const CHEV_LEFT_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
  const CHEV_RIGHT_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
  const CHEV_TINY_DOWN = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';

  const esc = (s) => Glyph.Syntax.escHtml(s);
  const escAttr = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const pad2 = (n) => String(n).padStart(2, '0');

  function formatDateYmd(dt) {
    return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  }

  function parseYmd(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
  }

  function parseHhMm(str) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || '').trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return { h, min };
  }

  function addMinutesToHhMm(hhmm, deltaMin) {
    const p = parseHhMm(hhmm) || { h: 9, min: 0 };
    const total = ((p.h * 60 + p.min + deltaMin) % 1440 + 1440) % 1440;
    return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
  }

  function formatTime12(hhmm) {
    const p = parseHhMm(hhmm);
    if (!p) return '';
    const ampm = p.h >= 12 ? 'PM' : 'AM';
    const h12 = p.h % 12 || 12;
    return `${h12}:${pad2(p.min)} ${ampm}`;
  }

  function formatFriendlyDate(ymd) {
    const dt = parseYmd(ymd);
    if (!dt) return ymd;
    const today = formatDateYmd(new Date());
    const tom = formatDateYmd(new Date(Date.now() + 86400000));
    const prefix = ymd === today ? 'Today · ' : ymd === tom ? 'Tomorrow · ' : '';
    return `${prefix}${WEEKDAYS[dt.getDay()]}, ${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
  }

  function formatPickerDate(ymd) {
    const dt = parseYmd(ymd);
    if (!dt) return 'Pick date';
    return `${WEEKDAYS[dt.getDay()]}, ${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
  }

  function formatCompactDate(ymd) {
    const dt = parseYmd(ymd);
    if (!dt) return '';
    return `${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
  }

  function eventOccursOnDate(evt, ymd) {
    if (!evt || !evt.date || !ymd) return false;
    if (ymd < evt.date) return false;
    const rep = evt.repeat || 'none';
    if (rep === 'none') return ymd === evt.date;
    if (rep === 'daily') return true;
    const d = parseYmd(ymd);
    const start = parseYmd(evt.date);
    if (!d || !start) return false;
    const dow = d.getDay();
    if (rep === 'weekdays') return dow >= 1 && dow <= 5;
    if (rep === 'weekly') return dow === start.getDay();
    return false;
  }

  function isEventDoneOnDate(evt, ymd) {
    if (!evt) return false;
    if (evt.repeat && evt.repeat !== 'none') {
      return Array.isArray(evt.doneDates) && evt.doneDates.includes(ymd);
    }
    return Boolean(evt.done);
  }

  function buildScrollableYearsHtml(selectedYear, todayYear, attrName) {
    const items = [];
    for (let y = YEAR_MIN; y <= YEAR_MAX; y++) {
      const cls = [
        'sched-year-item',
        y === todayYear ? 'today' : '',
        y === selectedYear ? 'selected' : ''
      ].filter(Boolean).join(' ');
      items.push(`<button type="button" class="${cls}" ${attrName}="${y}">${y}</button>`);
    }
    return `
      <div class="sched-year-scroll-wrap">
        <div class="sched-scroll-blur-top" aria-hidden="true"></div>
        <div class="sched-year-scroll" data-year-scroll="1">${items.join('')}</div>
        <div class="sched-scroll-blur-bottom" aria-hidden="true"></div>
      </div>
    `;
  }

  function centerSelectedYear(containerEl) {
    const sc = containerEl && containerEl.querySelector('[data-year-scroll="1"]');
    const sel = sc && sc.querySelector('.sched-year-item.selected');
    if (sc && sel) {
      const top = sel.offsetTop - (sc.clientHeight - sel.offsetHeight) / 2;
      sc.scrollTop = Math.max(0, top);
    }
  }

  /* ---------- Modern Custom Date Picker Popover (Shared by Schedule Events & Tracker!) ---------- */
  function openDatePickerPopover(anchorEl, currentYmd, onPickOrOpts) {
    const opts = typeof onPickOrOpts === 'function' ? { onPick: onPickOrOpts } : (onPickOrOpts || {});
    const onPick = opts.onPick;
    const allowClear = Boolean(opts.allowClear);

    const nowDt = new Date();
    const todayStr = formatDateYmd(nowDt);
    const todayYear = nowDt.getFullYear();
    const tomStr = formatDateYmd(new Date(Date.now() + 86400000));
    const nextWkStr = formatDateYmd(new Date(Date.now() + 7 * 86400000));
    const selected = parseYmd(currentYmd) ? currentYmd : '';
    const baseDt = parseYmd(selected) || nowDt;
    let vYear = baseDt.getFullYear();
    let vMonth = baseDt.getMonth();
    let mode = 'days'; // 'days' | 'months' | 'years'

    const html = `
      <div class="sched-dp-presets">
        <button type="button" class="sched-preset-chip" data-dp-preset="${todayStr}">Today</button>
        <button type="button" class="sched-preset-chip" data-dp-preset="${tomStr}">Tomorrow</button>
        <button type="button" class="sched-preset-chip" data-dp-preset="${nextWkStr}">+7 Days</button>
        ${allowClear ? `<button type="button" class="sched-preset-chip danger" data-dp-clear="1">Clear</button>` : ''}
      </div>
      <div class="sched-dp-nav">
        <button type="button" class="sched-nav-circle" data-dp-nav="-1" title="Previous">${CHEV_LEFT_SVG}</button>
        <div class="sched-dp-selectors">
          <button type="button" class="sched-dp-pill-btn" id="sched-dp-month-btn" data-dp-mode="months" title="Click to choose month"></button>
          <button type="button" class="sched-dp-pill-btn" id="sched-dp-year-btn" data-dp-mode="years" title="Click to scroll & choose year"></button>
        </div>
        <button type="button" class="sched-nav-circle" data-dp-nav="1" title="Next">${CHEV_RIGHT_SVG}</button>
      </div>
      <div class="sched-dp-body" id="sched-dp-body"></div>
    `;

    Glyph.UI.openPopover(
      anchorEl,
      html,
      (pop, close) => {
        const monthBtn = pop.querySelector('#sched-dp-month-btn');
        const yearBtn = pop.querySelector('#sched-dp-year-btn');
        const bodyEl = pop.querySelector('#sched-dp-body');

        function renderView() {
          monthBtn.innerHTML = `<span>${MONTH_NAMES[vMonth]}</span>${CHEV_TINY_DOWN}`;
          yearBtn.innerHTML = `<span>${vYear}</span>${CHEV_TINY_DOWN}`;
          monthBtn.classList.toggle('active', mode === 'months');
          yearBtn.classList.toggle('active', mode === 'years');

          if (mode === 'months') {
            bodyEl.innerHTML = `
              <div class="sched-months-grid">
                ${MONTH_SHORT.map((mName, idx) => `
                  <button type="button" class="sched-month-tile${idx === vMonth ? ' selected' : ''}${idx === nowDt.getMonth() && vYear === todayYear ? ' today' : ''}" data-dp-pick-month="${idx}">${mName}</button>
                `).join('')}
              </div>
            `;
            return;
          }

          if (mode === 'years') {
            bodyEl.innerHTML = buildScrollableYearsHtml(vYear, todayYear, 'data-dp-pick-year');
            requestAnimationFrame(() => centerSelectedYear(bodyEl));
            return;
          }

          // Default: Days grid
          const first = new Date(vYear, vMonth, 1);
          const startDow = first.getDay();
          const daysInMonth = new Date(vYear, vMonth + 1, 0).getDate();
          const prevDays = new Date(vYear, vMonth, 0).getDate();
          const cells = [];
          for (let i = 0; i < 42; i++) {
            let dt;
            let outside = false;
            if (i < startDow) {
              dt = new Date(vYear, vMonth - 1, prevDays - startDow + 1 + i);
              outside = true;
            } else if (i < startDow + daysInMonth) {
              dt = new Date(vYear, vMonth, i - startDow + 1);
            } else {
              dt = new Date(vYear, vMonth + 1, i - (startDow + daysInMonth) + 1);
              outside = true;
            }
            const ymd = formatDateYmd(dt);
            const cls = [
              'sched-dp-cell',
              outside ? 'outside' : '',
              ymd === todayStr ? 'today' : '',
              ymd === selected ? 'selected' : ''
            ].filter(Boolean).join(' ');
            cells.push(`<button type="button" class="${cls}" data-dp-date="${ymd}">${dt.getDate()}</button>`);
          }
          bodyEl.innerHTML = `
            <div class="sched-dp-wk">${WEEKDAYS.map((w) => `<span>${w.slice(0, 2)}</span>`).join('')}</div>
            <div class="sched-dp-grid">${cells.join('')}</div>
          `;
        }

        pop.addEventListener('click', (e) => {
          if (e.target.closest('[data-dp-clear]')) {
            close();
            if (typeof onPick === 'function') onPick('');
            return;
          }
          const pre = e.target.closest('[data-dp-preset]');
          if (pre) {
            close();
            if (typeof onPick === 'function') onPick(pre.dataset.dpPreset);
            return;
          }
          const modeBtn = e.target.closest('[data-dp-mode]');
          if (modeBtn) {
            const target = modeBtn.dataset.dpMode;
            mode = mode === target ? 'days' : target;
            renderView();
            return;
          }
          const pickM = e.target.closest('[data-dp-pick-month]');
          if (pickM) {
            vMonth = Number(pickM.dataset.dpPickMonth);
            mode = 'days';
            renderView();
            return;
          }
          const pickY = e.target.closest('[data-dp-pick-year]');
          if (pickY) {
            vYear = Number(pickY.dataset.dpPickYear);
            mode = 'days';
            renderView();
            return;
          }
          const nav = e.target.closest('[data-dp-nav]');
          if (nav) {
            const dir = Number(nav.dataset.dpNav);
            if (mode === 'months') {
              vYear = Math.max(YEAR_MIN, Math.min(YEAR_MAX, vYear + dir));
            } else if (mode === 'years') {
              vYear = Math.max(YEAR_MIN, Math.min(YEAR_MAX, vYear + dir * 10));
            } else {
              vMonth += dir;
              if (vMonth < 0) { vMonth = 11; vYear = Math.max(YEAR_MIN, vYear - 1); }
              else if (vMonth > 11) { vMonth = 0; vYear = Math.min(YEAR_MAX, vYear + 1); }
            }
            renderView();
            return;
          }
          const cell = e.target.closest('[data-dp-date]');
          if (cell) {
            close();
            if (typeof onPick === 'function') onPick(cell.dataset.dpDate);
          }
        });

        renderView();
      },
      'sched-date-popover'
    );
  }

  /* ---------- Modern Scrollable Drum Time Picker Popover (With Top & Bottom Blur!) ---------- */
  function openTimePickerPopover(anchorEl, opts) {
    const {
      value = '',
      isEnd = false,
      startRef = '09:00',
      onPick
    } = opts || {};

    const ITEM_H = 36;
    const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const MINUTES = Array.from({ length: 60 }, (_, i) => i);
    const PERIODS = ['AM', 'PM'];

    const initialVal = value || '';
    const fallback = isEnd ? addMinutesToHhMm(startRef || '09:00', 30) : '09:00';
    const parsed = parseHhMm(value || fallback) || { h: 9, min: 0 };
    let period = parsed.h >= 12 ? 'PM' : 'AM';
    let hour12 = parsed.h % 12 || 12;
    let minute = parsed.min;

    const to24 = () => {
      let h24 = hour12 % 12;
      if (period === 'PM') h24 += 12;
      return `${pad2(h24)}:${pad2(minute)}`;
    };

    const presetsHtml = isEnd
      ? `
        <button type="button" class="sched-preset-chip" data-tp-dur="15">+15m</button>
        <button type="button" class="sched-preset-chip" data-tp-dur="30">+30m</button>
        <button type="button" class="sched-preset-chip" data-tp-dur="60">+1h</button>
        <button type="button" class="sched-preset-chip" data-tp-dur="120">+2h</button>
        <button type="button" class="sched-preset-chip danger" data-tp-clear="1">Clear</button>
      `
      : `
        <button type="button" class="sched-preset-chip" data-tp-now="0">Now</button>
        <button type="button" class="sched-preset-chip" data-tp-fixed="09:00">9:00 AM</button>
        <button type="button" class="sched-preset-chip" data-tp-fixed="14:00">2:00 PM</button>
        <button type="button" class="sched-preset-chip" data-tp-fixed="18:00">6:00 PM</button>
      `;

    const html = `
      <div class="sched-tp-top">
        <div class="sched-tp-display" id="sched-tp-display">${esc(formatTime12(to24()))}</div>
        <span class="sched-tp-hint">Scroll or click</span>
      </div>
      <div class="sched-tp-presets">${presetsHtml}</div>
      <div class="sched-wheel-headers">
        <span>Hour</span>
        <span>Min</span>
        <span>AM/PM</span>
      </div>
      <div class="sched-wheel-viewport">
        <div class="sched-wheel-band" aria-hidden="true">
          <span class="sched-wheel-colon">:</span>
        </div>
        <div class="sched-wheel-fade-top" aria-hidden="true"></div>
        <div class="sched-wheel-cols">
          <div class="sched-wheel-col" id="sched-whl-h" data-whl="h" role="listbox" aria-label="Hour">
            ${HOURS.map((h, i) => `<button type="button" class="sched-wheel-item${h === hour12 ? ' active' : ''}" data-tp-h="${h}" data-idx="${i}">${pad2(h)}</button>`).join('')}
          </div>
          <div class="sched-wheel-col" id="sched-whl-m" data-whl="m" role="listbox" aria-label="Minute">
            ${MINUTES.map((m, i) => `<button type="button" class="sched-wheel-item${m === minute ? ' active' : ''}" data-tp-m="${m}" data-idx="${i}">${pad2(m)}</button>`).join('')}
          </div>
          <div class="sched-wheel-col sched-wheel-col-p" id="sched-whl-p" data-whl="p" role="listbox" aria-label="AM or PM">
            ${PERIODS.map((p, i) => `<button type="button" class="sched-wheel-item${p === period ? ' active' : ''}" data-tp-p="${p}" data-idx="${i}">${p}</button>`).join('')}
          </div>
        </div>
        <div class="sched-wheel-fade-bottom" aria-hidden="true"></div>
      </div>
      <div class="sched-tp-foot">
        <button type="button" class="btn-secondary sched-tp-cancel" id="sched-tp-cancel">Cancel</button>
        <button type="button" class="btn-primary sched-tp-apply" id="sched-tp-apply">Set Time</button>
      </div>
    `;

    Glyph.UI.openPopover(
      anchorEl,
      html,
      (pop, close) => {
        const disp = pop.querySelector('#sched-tp-display');
        const colH = pop.querySelector('#sched-whl-h');
        const colM = pop.querySelector('#sched-whl-m');
        const colP = pop.querySelector('#sched-whl-p');

        const colLocks = new Map();

        const scrollColToIdx = (col, idx, preferSmooth = false) => {
          if (!col) return;
          const targetTop = Math.max(0, idx * ITEM_H);
          const dist = Math.abs(col.scrollTop - targetTop);
          const useSmooth = preferSmooth && dist > 2 && dist <= ITEM_H * 5 && typeof col.scrollTo === 'function';
          colLocks.set(col, Date.now() + (useSmooth ? 520 : 160));
          if (useSmooth) {
            col.scrollTo({ top: targetTop, behavior: 'smooth' });
          } else {
            col.scrollTop = targetTop;
          }
        };

        const syncUi = (notifyLive = true) => {
          const val24 = to24();
          disp.textContent = formatTime12(val24);
          colH.querySelectorAll('.sched-wheel-item').forEach((b) =>
            b.classList.toggle('active', Number(b.dataset.tpH) === hour12)
          );
          colM.querySelectorAll('.sched-wheel-item').forEach((b) =>
            b.classList.toggle('active', Number(b.dataset.tpM) === minute)
          );
          colP.querySelectorAll('.sched-wheel-item').forEach((b) =>
            b.classList.toggle('active', b.dataset.tpP === period)
          );
          if (notifyLive && typeof onPick === 'function') onPick(val24);
        };

        // Wire scroll-snap selection listener on each scrollable wheel column
        const bindWheelScroll = (col, values, onChangeIdx) => {
          let settleTimer = null;
          const clearLock = () => colLocks.delete(col);
          col.addEventListener('wheel', clearLock, { passive: true });
          col.addEventListener('touchstart', clearLock, { passive: true });

          const readCentered = () => {
            const lockUntil = colLocks.get(col) || 0;
            if (Date.now() < lockUntil) return;
            const idx = Math.max(0, Math.min(values.length - 1, Math.round(col.scrollTop / ITEM_H)));
            onChangeIdx(idx);
          };
          col.addEventListener('scroll', () => {
            readCentered();
            clearTimeout(settleTimer);
            settleTimer = setTimeout(readCentered, 75);
          }, { passive: true });
        };

        bindWheelScroll(colH, HOURS, (idx) => {
          if (HOURS[idx] !== hour12) {
            hour12 = HOURS[idx];
            syncUi(true);
          }
        });
        bindWheelScroll(colM, MINUTES, (idx) => {
          if (MINUTES[idx] !== minute) {
            minute = MINUTES[idx];
            syncUi(true);
          }
        });
        bindWheelScroll(colP, PERIODS, (idx) => {
          if (PERIODS[idx] !== period) {
            period = PERIODS[idx];
            syncUi(true);
          }
        });

        // Position columns immediately on open so active Hour, Minute & AM/PM sit squarely inside center band
        scrollColToIdx(colH, Math.max(0, HOURS.indexOf(hour12)), false);
        scrollColToIdx(colM, Math.max(0, MINUTES.indexOf(minute)), false);
        scrollColToIdx(colP, Math.max(0, PERIODS.indexOf(period)), false);

        pop.addEventListener('click', (e) => {
          if (e.target.closest('[data-tp-clear]')) {
            close();
            if (typeof onPick === 'function') onPick('');
            return;
          }
          const dur = e.target.closest('[data-tp-dur]');
          if (dur) {
            const next24 = addMinutesToHhMm(startRef || '09:00', Number(dur.dataset.tpDur) || 30);
            close();
            if (typeof onPick === 'function') onPick(next24);
            return;
          }
          const nowBtn = e.target.closest('[data-tp-now]');
          if (nowBtn) {
            const d = new Date(Date.now() + (Number(nowBtn.dataset.tpNow) || 0) * 60000);
            const next24 = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
            close();
            if (typeof onPick === 'function') onPick(next24);
            return;
          }
          const fix = e.target.closest('[data-tp-fixed]');
          if (fix) {
            close();
            if (typeof onPick === 'function') onPick(fix.dataset.tpFixed);
            return;
          }
          const hBtn = e.target.closest('[data-tp-h]');
          if (hBtn) {
            hour12 = Number(hBtn.dataset.tpH);
            scrollColToIdx(colH, Number(hBtn.dataset.idx), true);
            syncUi(true);
            return;
          }
          const mBtn = e.target.closest('[data-tp-m]');
          if (mBtn) {
            minute = Number(mBtn.dataset.tpM);
            scrollColToIdx(colM, Number(mBtn.dataset.idx), true);
            syncUi(true);
            return;
          }
          const pBtn = e.target.closest('[data-tp-p]');
          if (pBtn) {
            period = pBtn.dataset.tpP;
            scrollColToIdx(colP, Number(pBtn.dataset.idx), true);
            syncUi(true);
            return;
          }
          if (e.target.closest('#sched-tp-cancel')) {
            if (typeof onPick === 'function') onPick(initialVal);
            close();
            return;
          }
          if (e.target.closest('#sched-tp-apply')) {
            if (typeof onPick === 'function') onPick(to24());
            close();
          }
        });
      },
      'sched-time-popover'
    );
  }

  /* ---------- Cached State & Browser Fallback ---------- */
  let cachedEvents = [];
  let cachedPrefs = { keepInTray: true, launchOnLogin: false, soundEnabled: true };
  let cachedTrayActive = false;
  let activeModalRefresh = null;
  let badgeBtnEl = null;

  const hasApi = () => Boolean(global.api && global.api.schedule);

  async function refreshFromMain() {
    if (hasApi()) {
      try {
        const res = await global.api.schedule.getAll();
        if (res && res.ok) {
          cachedEvents = Array.isArray(res.events) ? res.events : [];
          cachedPrefs = { ...cachedPrefs, ...(res.prefs || {}) };
          cachedTrayActive = Boolean(res.trayActive);
        }
      } catch {}
    } else {
      try {
        const raw = JSON.parse(localStorage.getItem('glyph_schedule_v1') || 'null');
        if (raw && Array.isArray(raw.events)) cachedEvents = raw.events;
        if (raw && raw.prefs) cachedPrefs = { ...cachedPrefs, ...raw.prefs };
      } catch {}
    }
    updateTopbarBadge();
    return { events: cachedEvents, prefs: cachedPrefs, trayActive: cachedTrayActive };
  }

  function persistBrowserFallback() {
    if (hasApi()) return;
    try {
      localStorage.setItem('glyph_schedule_v1', JSON.stringify({ events: cachedEvents, prefs: cachedPrefs }));
    } catch {}
  }

  async function saveEvent(evt) {
    if (hasApi()) {
      const res = await global.api.schedule.saveEvent(evt);
      if (res && res.ok) {
        cachedEvents = res.events || cachedEvents;
        cachedPrefs = res.prefs || cachedPrefs;
        cachedTrayActive = Boolean(res.trayActive);
      }
      updateTopbarBadge();
      return res;
    }
    const id = evt.id || 'evt_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const next = { done: false, doneDates: [], snoozedUntil: 0, ...evt, id };
    const idx = cachedEvents.findIndex((x) => x.id === id);
    if (idx >= 0) cachedEvents[idx] = next;
    else cachedEvents.push(next);
    persistBrowserFallback();
    updateTopbarBadge();
    return { ok: true, event: next, events: cachedEvents, prefs: cachedPrefs };
  }

  async function deleteEvent(id) {
    if (hasApi()) {
      const res = await global.api.schedule.deleteEvent(id);
      if (res && res.ok) {
        cachedEvents = res.events || [];
        cachedTrayActive = Boolean(res.trayActive);
      }
      updateTopbarBadge();
      return res;
    }
    cachedEvents = cachedEvents.filter((e) => e.id !== id);
    persistBrowserFallback();
    updateTopbarBadge();
    return { ok: true, events: cachedEvents };
  }

  async function snoozeEvent(id, minutes) {
    if (hasApi()) {
      const res = await global.api.schedule.snoozeEvent({ id, minutes });
      if (res && res.ok) cachedEvents = res.events || cachedEvents;
      updateTopbarBadge();
      return res;
    }
    const e = cachedEvents.find((x) => x.id === id);
    if (e) e.snoozedUntil = Date.now() + minutes * 60000;
    persistBrowserFallback();
    return { ok: true, events: cachedEvents };
  }

  async function markDone(id, done, occurrenceDate) {
    if (hasApi()) {
      const res = await global.api.schedule.markDone({ id, done, occurrenceDate });
      if (res && res.ok) cachedEvents = res.events || cachedEvents;
      updateTopbarBadge();
      return res;
    }
    const e = cachedEvents.find((x) => x.id === id);
    if (e) {
      if (e.repeat && e.repeat !== 'none') {
        const set = new Set(e.doneDates || []);
        if (done) set.add(occurrenceDate || formatDateYmd(new Date()));
        else set.delete(occurrenceDate || formatDateYmd(new Date()));
        e.doneDates = [...set];
      } else {
        e.done = Boolean(done);
      }
    }
    persistBrowserFallback();
    updateTopbarBadge();
    return { ok: true, events: cachedEvents };
  }

  async function setPrefs(partial) {
    if (hasApi()) {
      const res = await global.api.schedule.setPrefs(partial);
      if (res && res.ok && res.prefs) cachedPrefs = { ...cachedPrefs, ...res.prefs };
      return res;
    }
    cachedPrefs = { ...cachedPrefs, ...partial };
    persistBrowserFallback();
    return { ok: true, prefs: cachedPrefs };
  }

  function updateTopbarBadge() {
    if (!badgeBtnEl) return;
    const today = formatDateYmd(new Date());
    const todayActiveCount = cachedEvents.filter(
      (e) => eventOccursOnDate(e, today) && !isEventDoneOnDate(e, today)
    ).length;
    badgeBtnEl.classList.toggle('has-events-today', todayActiveCount > 0);
    badgeBtnEl.dataset.eventCount = todayActiveCount > 0 ? String(todayActiveCount) : '';
    const existingDot = badgeBtnEl.querySelector('.sched-btn-dot');
    if (todayActiveCount > 0) {
      if (!existingDot) {
        const dot = document.createElement('span');
        dot.className = 'sched-btn-dot';
        badgeBtnEl.appendChild(dot);
      }
      badgeBtnEl.title = `Schedule Events (${todayActiveCount} active today · Ctrl+Alt+E)`;
    } else {
      if (existingDot) existingDot.remove();
      badgeBtnEl.title = 'Schedule Events & Reminders (Ctrl+Alt+E)';
    }
  }

  /* ---------- Gentle WebAudio Reminder Chime ---------- */
  function playChime() {
    if (cachedPrefs.soundEnabled === false) return;
    try {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const notes = [587.33, 880.0];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.001, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.14 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.14 + 0.36);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.38);
      });
      setTimeout(() => { try { ctx.close(); } catch {} }, 1000);
    } catch {}
  }

  /* ---------- In-App Interactive Reminder Alert Stack ---------- */
  function getReminderStack() {
    let stack = document.getElementById('schedule-reminder-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'schedule-reminder-stack';
      stack.className = 'sched-reminder-stack';
      document.body.appendChild(stack);
    }
    return stack;
  }

  function showReminderCard(item) {
    const evt = item && item.event;
    if (!evt) return;
    playChime();
    const stack = getReminderStack();

    const existing = stack.querySelector(`.sched-reminder-card[data-evt-id="${CSS.escape(evt.id)}"]`);
    if (existing) existing.remove();

    const card = document.createElement('div');
    card.className = 'sched-reminder-card';
    card.dataset.evtId = evt.id;
    card.style.setProperty('--evt-color', evt.color || '#6366f1');

    const subtitle = item.isSnooze
      ? 'Snoozed Reminder'
      : item.leadMin > 0
        ? `Starts in ${item.leadMin} min · ${formatTime12(evt.time)}`
        : `Scheduled · ${formatTime12(evt.time)}`;

    card.innerHTML = `
      <div class="sched-rem-head">
        <span class="sched-rem-bell">${Glyph.Icons.bell}</span>
        <div class="sched-rem-meta">
          <div class="sched-rem-title">${esc(evt.title)}</div>
          <div class="sched-rem-sub">${esc(subtitle)}</div>
        </div>
        <button type="button" class="icon-btn sched-rem-close" data-rem-act="dismiss" title="Dismiss">${Glyph.Icons.close}</button>
      </div>
      ${evt.notes ? `<div class="sched-rem-notes">${esc(evt.notes.slice(0, 160))}</div>` : ''}
      <div class="sched-rem-actions">
        ${evt.id !== '__test__' ? `
          <button type="button" class="sched-rem-btn" data-rem-snooze="5">Snooze 5m</button>
          <button type="button" class="sched-rem-btn" data-rem-snooze="15">15m</button>
          <button type="button" class="sched-rem-btn" data-rem-snooze="60">1h</button>
          <button type="button" class="sched-rem-btn primary" data-rem-act="done">Mark Done</button>
        ` : `
          <button type="button" class="sched-rem-btn primary" data-rem-act="dismiss">Got it</button>
        `}
        <button type="button" class="sched-rem-btn" data-rem-act="open">Open</button>
      </div>
    `;

    card.addEventListener('click', async (e) => {
      const snz = e.target.closest('[data-rem-snooze]');
      if (snz) {
        const mins = Number(snz.dataset.remSnooze) || 5;
        await snoozeEvent(evt.id, mins);
        card.remove();
        Glyph.UI.toast(`Snoozed "${evt.title}" for ${mins} min`, 'info');
        if (activeModalRefresh) activeModalRefresh();
        return;
      }
      const actBtn = e.target.closest('[data-rem-act]');
      if (!actBtn) return;
      const act = actBtn.dataset.remAct;
      if (act === 'dismiss') {
        card.remove();
      } else if (act === 'done') {
        await markDone(evt.id, true, item.occurrenceDate || evt.date);
        card.remove();
        Glyph.UI.toast(`Marked "${evt.title}" done`, 'success');
        if (activeModalRefresh) activeModalRefresh();
      } else if (act === 'open') {
        card.remove();
        openModal({ focusEventId: evt.id, date: item.occurrenceDate || evt.date });
      }
    });

    stack.appendChild(card);
  }

  /* ---------- Main Calendar & Time View Modal ---------- */
  async function openModal(opts = {}) {
    await refreshFromMain();

    const nowDt = new Date();
    const todayStr = formatDateYmd(nowDt);
    const todayYear = nowDt.getFullYear();
    let selectedDate = parseYmd(opts.date) ? opts.date : todayStr;
    const initDt = parseYmd(selectedDate) || nowDt;
    let viewYear = initDt.getFullYear();
    let viewMonth = initDt.getMonth();
    let calMode = 'days'; // 'days' | 'months' | 'years'
    let listMode = 'day'; // 'day' | 'upcoming' | 'all'
    let editingEvent = null;
    let highlightEventId = opts.focusEventId || '';

    function defaultStartTime() {
      const d = new Date();
      const nextMin = Math.ceil((d.getMinutes() + 5) / 5) * 5;
      const dt2 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), nextMin, 0, 0);
      return `${pad2(dt2.getHours())}:${pad2(dt2.getMinutes())}`;
    }

    function openNewEventDraft(dateOverride) {
      editingEvent = {
        id: '',
        title: '',
        date: dateOverride || selectedDate,
        time: defaultStartTime(),
        endTime: '',
        reminderMin: 5,
        repeat: 'none',
        color: EVENT_COLORS[cachedEvents.length % EVENT_COLORS.length].hex,
        notes: ''
      };
    }

    function getEventsForDate(ymd) {
      return cachedEvents
        .filter((e) => eventOccursOnDate(e, ymd))
        .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
    }

    function getUpcomingItems(days = 14) {
      const out = [];
      const now = new Date();
      for (let off = 0; off < days; off++) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off);
        const ds = formatDateYmd(d);
        const dayEvts = getEventsForDate(ds);
        for (const evt of dayEvts) {
          out.push({ evt, date: ds, done: isEventDoneOnDate(evt, ds) });
        }
      }
      return out;
    }

    Glyph.UI.openModal({
      title: 'Schedule Events & Reminders',
      cardClass: 'schedule-modal-card',
      bodyHtml: `
        <div class="sched-toolbar">
          <div class="segmented" id="sched-view-seg">
            <button type="button" data-sv="day" class="active">Day View</button>
            <button type="button" data-sv="upcoming">Upcoming (14d)</button>
            <button type="button" data-sv="all">All Events</button>
          </div>
          <div class="sched-toolbar-right">
            <button type="button" class="btn-secondary sched-tb-btn" id="sched-test-notif" title="Send a test notification right now">
              ${Glyph.Icons.bell}<span>Test Notification</span>
            </button>
            <button type="button" class="btn-primary sched-tb-btn" id="sched-new-btn">+ New Event</button>
          </div>
        </div>

        <div class="sched-layout">
          <div class="sched-cal-pane">
            <div class="sched-cal-card">
              <div class="sched-cal-nav">
                <div class="sched-cal-selectors">
                  <button type="button" class="sched-cal-pill-btn" id="sched-cal-month-btn" data-cal-mode="months" title="Click to choose month"></button>
                  <button type="button" class="sched-cal-pill-btn year" id="sched-cal-year-btn" data-cal-mode="years" title="Click to scroll & choose year"></button>
                </div>
                <div class="sched-cal-nav-actions">
                  <button type="button" class="sched-today-pill" id="sched-today-btn">Today</button>
                  <button type="button" class="sched-nav-circle" id="sched-prev-month" title="Previous">${CHEV_LEFT_SVG}</button>
                  <button type="button" class="sched-nav-circle" id="sched-next-month" title="Next">${CHEV_RIGHT_SVG}</button>
                </div>
              </div>
              <div class="sched-cal-body" id="sched-cal-body"></div>
            </div>

            <div class="sched-bg-card">
              <div class="sched-bg-head">
                <span class="sched-bg-dot" id="sched-bg-dot"></span>
                <span class="sched-bg-title">Background Notifications</span>
              </div>
              <label class="sched-bg-row">
                <span>Keep in System Tray on close</span>
                <span class="toggle-switch">
                  <input type="checkbox" id="sched-pref-tray" ${cachedPrefs.keepInTray !== false ? 'checked' : ''}>
                  <span class="toggle-slider"></span>
                </span>
              </label>
              <label class="sched-bg-row">
                <span>Auto-start silently on login</span>
                <span class="toggle-switch">
                  <input type="checkbox" id="sched-pref-login" ${cachedPrefs.launchOnLogin ? 'checked' : ''}>
                  <span class="toggle-slider"></span>
                </span>
              </label>
              <label class="sched-bg-row">
                <span>Notification sound</span>
                <span class="toggle-switch">
                  <input type="checkbox" id="sched-pref-sound" ${cachedPrefs.soundEnabled !== false ? 'checked' : ''}>
                  <span class="toggle-slider"></span>
                </span>
              </label>
            </div>
          </div>

          <div class="sched-detail-pane" id="sched-detail-pane"></div>
        </div>
      `,
      footerHtml: `
        <span style="margin-right:auto;font-size:11.5px;color:var(--fg-muted)" id="sched-footer-status"></span>
        <button type="button" class="btn-primary" data-modal-done>Done</button>
      `,
      onBind(el, close) {
        const calMonthBtn = el.querySelector('#sched-cal-month-btn');
        const calYearBtn = el.querySelector('#sched-cal-year-btn');
        const calBody = el.querySelector('#sched-cal-body');
        const detailPane = el.querySelector('#sched-detail-pane');
        const footerStatus = el.querySelector('#sched-footer-status');
        const bgDot = el.querySelector('#sched-bg-dot');

        function renderCalendar() {
          calMonthBtn.innerHTML = `<span>${MONTH_NAMES[viewMonth]}</span>${CHEV_TINY_DOWN}`;
          calYearBtn.innerHTML = `<span>${viewYear}</span>${CHEV_TINY_DOWN}`;
          calMonthBtn.classList.toggle('active', calMode === 'months');
          calYearBtn.classList.toggle('active', calMode === 'years');

          if (calMode === 'months') {
            calBody.innerHTML = `
              <div class="sched-months-grid sched-months-grid-main">
                ${MONTH_SHORT.map((mName, idx) => `
                  <button type="button" class="sched-month-tile${idx === viewMonth ? ' selected' : ''}${idx === nowDt.getMonth() && viewYear === todayYear ? ' today' : ''}" data-cal-pick-month="${idx}">${mName}</button>
                `).join('')}
              </div>
            `;
          } else if (calMode === 'years') {
            calBody.innerHTML = buildScrollableYearsHtml(viewYear, todayYear, 'data-cal-pick-year');
            requestAnimationFrame(() => centerSelectedYear(calBody));
          } else {
            const firstDay = new Date(viewYear, viewMonth, 1);
            const startDow = firstDay.getDay();
            const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
            const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

            const cells = [];
            for (let i = 0; i < 42; i++) {
              let dt;
              let outside = false;
              if (i < startDow) {
                dt = new Date(viewYear, viewMonth - 1, prevMonthDays - startDow + 1 + i);
                outside = true;
              } else if (i < startDow + daysInMonth) {
                dt = new Date(viewYear, viewMonth, i - startDow + 1);
              } else {
                dt = new Date(viewYear, viewMonth + 1, i - (startDow + daysInMonth) + 1);
                outside = true;
              }
              const ymd = formatDateYmd(dt);
              const evts = getEventsForDate(ymd);
              const isToday = ymd === todayStr;
              const isSel = ymd === selectedDate;
              const isWknd = dt.getDay() === 0 || dt.getDay() === 6;
              const dotsHtml = evts
                .slice(0, 3)
                .map((e) => `<span class="sched-cal-dot${isEventDoneOnDate(e, ymd) ? ' done' : ''}" style="background:${escAttr(e.color || '#6366f1')}"></span>`)
                .join('');
              const moreHtml = evts.length > 3 ? `<span class="sched-cal-more">+</span>` : '';
              cells.push(`
                <button type="button" class="sched-cal-cell${outside ? ' outside' : ''}${isWknd ? ' wknd' : ''}${isToday ? ' today' : ''}${isSel ? ' selected' : ''}${evts.length ? ' has-evts' : ''}" data-cal-date="${ymd}" title="${escAttr(formatFriendlyDate(ymd))}${evts.length ? ` (${evts.length} event${evts.length === 1 ? '' : 's'})` : ''}">
                  <span class="sched-cal-num">${dt.getDate()}</span>
                  <span class="sched-cal-dots">${dotsHtml}${moreHtml}</span>
                </button>
              `);
            }
            calBody.innerHTML = `
              <div class="sched-weekdays">
                ${WEEKDAYS.map((w, idx) => `<div class="${idx === 0 || idx === 6 ? 'wknd' : ''}">${w}</div>`).join('')}
              </div>
              <div class="sched-cal-grid" id="sched-cal-grid">${cells.join('')}</div>
            `;
          }

          const trayOn = cachedPrefs.keepInTray !== false;
          if (bgDot) bgDot.classList.toggle('active', trayOn);
          if (footerStatus) {
            const total = cachedEvents.length;
            footerStatus.textContent = `${total} scheduled event${total === 1 ? '' : 's'} · ${trayOn ? 'Tray background reminders ON (fires even when closed)' : 'Background tray mode OFF'}`;
          }
        }

        function renderEventCard(evt, occDate) {
          const isDone = isEventDoneOnDate(evt, occDate);
          const isHighlighted = highlightEventId && highlightEventId === evt.id;
          const timeRange = evt.endTime
            ? `${formatTime12(evt.time)} – ${formatTime12(evt.endTime)}`
            : formatTime12(evt.time);
          const remObj = REMINDER_OPTIONS.find((r) => r.value === Number(evt.reminderMin || 0));
          const remLabel = remObj ? remObj.label : `${evt.reminderMin}m before`;
          const snoozedActive = evt.snoozedUntil > Date.now();

          return `
            <div class="sched-evt-card${isDone ? ' done' : ''}${isHighlighted ? ' focused' : ''}" data-evt-card="${escAttr(evt.id)}" data-occ-date="${escAttr(occDate)}" style="--evt-color:${escAttr(evt.color || '#6366f1')}">
              <span class="sched-evt-accent-bar"></span>
              <label class="sched-evt-check" title="Mark as completed">
                <input type="checkbox" class="sched-evt-cb" data-evt-done="${escAttr(evt.id)}" data-occ-date="${escAttr(occDate)}" ${isDone ? 'checked' : ''}>
              </label>
              <div class="sched-evt-main">
                <div class="sched-evt-top">
                  <span class="sched-evt-time-pill">${Glyph.Icons.clock}<span>${esc(timeRange)}</span></span>
                  ${listMode !== 'day' ? `<span class="sched-evt-date-pill">${esc(formatFriendlyDate(occDate))}</span>` : ''}
                  ${evt.repeat && evt.repeat !== 'none' ? `<span class="sched-evt-tag">${esc(REPEAT_LABELS[evt.repeat] || evt.repeat)}</span>` : ''}
                  ${snoozedActive ? `<span class="sched-evt-tag snoozed">Snoozed</span>` : ''}
                </div>
                <div class="sched-evt-title">${esc(evt.title)}</div>
                <div class="sched-evt-meta">
                  <span>🔔 ${esc(remLabel)}</span>
                  ${evt.notes ? `<span class="sched-evt-notes-inline">· ${esc(evt.notes)}</span>` : ''}
                </div>
              </div>
              <div class="sched-evt-actions">
                <button type="button" class="sched-act-btn" data-evt-edit="${escAttr(evt.id)}" title="Edit event">Edit</button>
                <button type="button" class="sched-act-btn danger" data-evt-del="${escAttr(evt.id)}" title="Delete event">×</button>
              </div>
            </div>
          `;
        }

        function renderEditorForm() {
          const e = editingEvent;
          const isNew = !e.id;
          let pickedColor = e.color || EVENT_COLORS[0].hex;

          detailPane.innerHTML = `
            <div class="sched-form">
              <div class="sched-detail-head">
                <h4>${isNew ? 'Schedule New Event' : 'Edit Scheduled Event'}</h4>
                <button type="button" class="btn-secondary" id="sched-form-cancel" style="height:26px;font-size:11.5px;padding:0 10px">← Back</button>
              </div>
              <div class="sched-form-body">
                <div class="sched-field">
                  <label>Event Title</label>
                  <input type="text" id="sched-f-title" class="find-input sched-text-input" placeholder="e.g. Sprint Standup, Client Demo, Medicine…" value="${escAttr(e.title)}">
                </div>

                <div class="sched-form-grid-3">
                  <div class="sched-field">
                    <label>Date</label>
                    <input type="hidden" id="sched-f-date" value="${escAttr(e.date)}">
                    <button type="button" class="sched-picker-btn" id="sched-date-trigger" title="Pick event date">
                      <span class="sched-picker-ico">${Glyph.Icons.calendar}</span>
                      <span class="sched-picker-val" id="sched-date-display">${esc(formatPickerDate(e.date))}</span>
                    </button>
                  </div>
                  <div class="sched-field">
                    <label>Start Time</label>
                    <input type="hidden" id="sched-f-time" value="${escAttr(e.time)}">
                    <button type="button" class="sched-picker-btn" id="sched-start-trigger" title="Pick start time">
                      <span class="sched-picker-ico">${Glyph.Icons.clock}</span>
                      <span class="sched-picker-val" id="sched-start-display">${esc(formatTime12(e.time) || '9:00 AM')}</span>
                    </button>
                  </div>
                  <div class="sched-field">
                    <label>End Time</label>
                    <input type="hidden" id="sched-f-end" value="${escAttr(e.endTime || '')}">
                    <div class="sched-end-wrap">
                      <button type="button" class="sched-picker-btn" id="sched-end-trigger" title="Pick optional end time">
                        <span class="sched-picker-ico">${Glyph.Icons.clock}</span>
                        <span class="sched-picker-val${e.endTime ? '' : ' muted'}" id="sched-end-display">${esc(e.endTime ? formatTime12(e.endTime) : 'Optional')}</span>
                      </button>
                      <button type="button" class="sched-end-clear${e.endTime ? '' : ' hide'}" id="sched-end-clear" title="Clear end time">×</button>
                    </div>
                  </div>
                </div>

                <div class="sched-form-grid-2">
                  <div class="sched-field">
                    <label>Notification Reminder</label>
                    <select id="sched-f-rem" class="tb-select" style="height:34px;width:100%">
                      ${REMINDER_OPTIONS.map((o) => `<option value="${o.value}"${Number(e.reminderMin) === o.value ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="sched-field">
                    <label>Repeat</label>
                    <select id="sched-f-rep" class="tb-select" style="height:34px;width:100%">
                      ${Object.entries(REPEAT_LABELS).map(([k, lbl]) => `<option value="${k}"${(e.repeat || 'none') === k ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}
                    </select>
                  </div>
                </div>

                <div class="sched-field sched-color-field">
                  <label>Color Tag</label>
                  <div class="sched-color-row" id="sched-f-colors">
                    ${EVENT_COLORS.map((c) => `
                      <button type="button" class="sched-color-chip${c.hex === pickedColor ? ' active' : ''}" data-ec="${c.hex}" title="${escAttr(c.name)}" style="--chip-color:${c.hex}">
                        <span class="sched-color-check">✓</span>
                      </button>
                    `).join('')}
                  </div>
                </div>

                <div class="sched-field">
                  <label>Notes (optional)</label>
                  <textarea id="sched-f-notes" class="find-input sched-notes-ta" rows="2" placeholder="Meeting link, agenda, or details…">${esc(e.notes || '')}</textarea>
                </div>
              </div>
              <div class="sched-form-foot">
                ${!isNew ? `<button type="button" class="btn-danger" id="sched-form-delete" style="margin-right:auto">Delete</button>` : ''}
                <button type="button" class="btn-secondary" id="sched-form-cancel-2">Cancel</button>
                <button type="button" class="btn-primary" id="sched-form-save">${isNew ? 'Save Event' : 'Update Event'}</button>
              </div>
            </div>
          `;

          const titleInp = detailPane.querySelector('#sched-f-title');
          const dateHid = detailPane.querySelector('#sched-f-date');
          const startHid = detailPane.querySelector('#sched-f-time');
          const endHid = detailPane.querySelector('#sched-f-end');
          const dateDisp = detailPane.querySelector('#sched-date-display');
          const startDisp = detailPane.querySelector('#sched-start-display');
          const endDisp = detailPane.querySelector('#sched-end-display');
          const endClearBtn = detailPane.querySelector('#sched-end-clear');

          const syncDateUi = (ymd) => {
            dateHid.value = ymd;
            dateDisp.textContent = formatPickerDate(ymd);
          };
          const syncStartUi = (hhmm) => {
            startHid.value = hhmm;
            startDisp.textContent = formatTime12(hhmm) || '9:00 AM';
          };
          const syncEndUi = (hhmm) => {
            endHid.value = hhmm || '';
            if (hhmm) {
              endDisp.textContent = formatTime12(hhmm);
              endDisp.classList.remove('muted');
              endClearBtn.classList.remove('hide');
            } else {
              endDisp.textContent = 'Optional';
              endDisp.classList.add('muted');
              endClearBtn.classList.add('hide');
            }
          };

          detailPane.querySelector('#sched-date-trigger').addEventListener('click', (ev) => {
            openDatePickerPopover(ev.currentTarget, dateHid.value, (pickedYmd) => {
              syncDateUi(pickedYmd);
            });
          });
          detailPane.querySelector('#sched-start-trigger').addEventListener('click', (ev) => {
            openTimePickerPopover(ev.currentTarget, {
              value: startHid.value,
              isEnd: false,
              onPick: (picked24) => syncStartUi(picked24)
            });
          });
          detailPane.querySelector('#sched-end-trigger').addEventListener('click', (ev) => {
            openTimePickerPopover(ev.currentTarget, {
              value: endHid.value,
              isEnd: true,
              startRef: startHid.value || '09:00',
              onPick: (picked24) => syncEndUi(picked24)
            });
          });
          endClearBtn.addEventListener('click', () => syncEndUi(''));

          const selRem = detailPane.querySelector('#sched-f-rem');
          const selRep = detailPane.querySelector('#sched-f-rep');
          if (selRem) Glyph.UI.upgradeSelect(selRem, { btnClass: 'glyph-select-modal-full', minWidth: 210, preventFocusSteal: false });
          if (selRep) Glyph.UI.upgradeSelect(selRep, { btnClass: 'glyph-select-modal-full', minWidth: 210, preventFocusSteal: false });

          detailPane.querySelectorAll('#sched-f-colors [data-ec]').forEach((btn) => {
            btn.addEventListener('click', () => {
              pickedColor = btn.dataset.ec;
              detailPane.querySelectorAll('#sched-f-colors [data-ec]').forEach((b) =>
                b.classList.toggle('active', b === btn)
              );
            });
          });

          const cancelForm = () => {
            editingEvent = null;
            renderDetail();
          };
          detailPane.querySelector('#sched-form-cancel')?.addEventListener('click', cancelForm);
          detailPane.querySelector('#sched-form-cancel-2')?.addEventListener('click', cancelForm);

          detailPane.querySelector('#sched-form-delete')?.addEventListener('click', async () => {
            await deleteEvent(e.id);
            editingEvent = null;
            Glyph.UI.toast('Event deleted', 'info');
            renderAll();
          });

          const doSave = async () => {
            const title = titleInp.value.trim();
            if (!title) {
              Glyph.UI.toast('Please enter an event title', 'error');
              titleInp.focus();
              return;
            }
            const dateVal = dateHid.value || selectedDate;
            const timeVal = startHid.value || '09:00';
            const endVal = endHid.value || '';
            const remVal = Number(selRem.value || 0);
            const repVal = selRep.value || 'none';
            const notesVal = detailPane.querySelector('#sched-f-notes').value || '';

            const res = await saveEvent({
              ...e,
              title,
              date: dateVal,
              time: timeVal,
              endTime: endVal,
              reminderMin: remVal,
              repeat: repVal,
              color: pickedColor,
              notes: notesVal
            });
            if (res && res.ok) {
              selectedDate = dateVal;
              const dt = parseYmd(dateVal);
              if (dt) {
                viewYear = dt.getFullYear();
                viewMonth = dt.getMonth();
              }
              calMode = 'days';
              highlightEventId = (res.event && res.event.id) || '';
              editingEvent = null;
              Glyph.UI.toast(`Scheduled "${title}" for ${formatTime12(timeVal)}`, 'success');
              renderAll();
            }
          };

          detailPane.querySelector('#sched-form-save')?.addEventListener('click', doSave);
          titleInp.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') { ev.preventDefault(); doSave(); }
          });
          titleInp.focus();
          titleInp.select();
        }

        function renderDayTimelineBar(dayEvts) {
          const now = new Date();
          const nowMin = now.getHours() * 60 + now.getMinutes();
          const showNowLine = selectedDate === todayStr;
          const markersHtml = dayEvts
            .map((evt) => {
              const p = parseHhMm(evt.time || '09:00') || { h: 9, min: 0 };
              const mins = p.h * 60 + p.min;
              const pct = Math.max(2, Math.min(98, (mins / 1440) * 100));
              return `<span class="sched-tl-pin" style="left:${pct.toFixed(1)}%;background:${escAttr(evt.color || '#6366f1')}" title="${escAttr(`${formatTime12(evt.time)} — ${evt.title}`)}"></span>`;
            })
            .join('');
          const nowPct = (nowMin / 1440) * 100;
          return `
            <div class="sched-day-timeline" title="24-hour day timeline">
              <div class="sched-tl-ticks">
                <span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>12 AM</span>
              </div>
              <div class="sched-tl-track">
                <span class="sched-tl-q" style="left:25%"></span>
                <span class="sched-tl-q" style="left:50%"></span>
                <span class="sched-tl-q" style="left:75%"></span>
                ${showNowLine ? `<span class="sched-tl-now" style="left:${nowPct.toFixed(1)}%" title="Now (${formatTime12(`${pad2(now.getHours())}:${pad2(now.getMinutes())}`)})"></span>` : ''}
                ${markersHtml}
              </div>
            </div>
          `;
        }

        function renderDetail() {
          if (editingEvent) {
            renderEditorForm();
            return;
          }

          let heading = '';
          let subCount = '';
          let listHtml = '';
          let timelineHtml = '';

          if (listMode === 'day') {
            const evts = getEventsForDate(selectedDate);
            heading = formatFriendlyDate(selectedDate);
            subCount = `${evts.length} event${evts.length === 1 ? '' : 's'}`;
            timelineHtml = renderDayTimelineBar(evts);
            listHtml = evts.length
              ? evts.map((e) => renderEventCard(e, selectedDate)).join('')
              : `
                <div class="sched-empty-state">
                  <div class="sched-empty-icon">${Glyph.Icons.calendar}</div>
                  <div>No events scheduled for this day</div>
                  <button type="button" class="btn-secondary" id="sched-empty-add">+ Add Event for ${esc(formatPickerDate(selectedDate))}</button>
                </div>
              `;
          } else if (listMode === 'upcoming') {
            const items = getUpcomingItems(14);
            heading = 'Upcoming 14 Days';
            subCount = `${items.length} occurrence${items.length === 1 ? '' : 's'}`;
            listHtml = items.length
              ? items.map((it) => renderEventCard(it.evt, it.date)).join('')
              : `<div class="sched-empty-state"><div>No upcoming events in the next 14 days</div></div>`;
          } else {
            const sorted = [...cachedEvents].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
            heading = 'All Scheduled Events';
            subCount = `${sorted.length} total`;
            listHtml = sorted.length
              ? sorted.map((e) => renderEventCard(e, e.date)).join('')
              : `<div class="sched-empty-state"><div>No events scheduled yet</div></div>`;
          }

          detailPane.innerHTML = `
            <div class="sched-detail-head">
              <div>
                <h4>${esc(heading)}</h4>
                <span class="sched-detail-sub">${esc(subCount)}</span>
              </div>
              <button type="button" class="btn-secondary" id="sched-day-add-btn" style="height:28px;font-size:12px;padding:0 11px">+ Add</button>
            </div>
            ${timelineHtml}
            <div class="sched-evt-list" id="sched-evt-list">${listHtml}</div>
          `;

          detailPane.querySelector('#sched-day-add-btn')?.addEventListener('click', () => {
            openNewEventDraft(selectedDate);
            renderDetail();
          });
          detailPane.querySelector('#sched-empty-add')?.addEventListener('click', () => {
            openNewEventDraft(selectedDate);
            renderDetail();
          });
        }

        function renderAll() {
          renderCalendar();
          renderDetail();
        }

        activeModalRefresh = renderAll;

        el.querySelector('[data-modal-done]').addEventListener('click', close);
        const origRemove = el.remove.bind(el);
        el.remove = () => {
          if (activeModalRefresh === renderAll) activeModalRefresh = null;
          origRemove();
        };

        el.querySelectorAll('#sched-view-seg button').forEach((btn) => {
          btn.addEventListener('click', () => {
            listMode = btn.dataset.sv;
            editingEvent = null;
            el.querySelectorAll('#sched-view-seg button').forEach((b) => b.classList.toggle('active', b === btn));
            renderDetail();
          });
        });

        el.querySelector('#sched-new-btn').addEventListener('click', () => {
          openNewEventDraft(selectedDate);
          renderDetail();
        });

        el.querySelector('#sched-test-notif').addEventListener('click', async () => {
          if (hasApi() && global.api.schedule.testNotification) {
            await global.api.schedule.testNotification();
            Glyph.UI.toast('Test notification sent!', 'success');
          } else {
            showReminderCard({
              event: {
                id: '__test__',
                title: 'Test Scheduled Reminder',
                date: todayStr,
                time: defaultStartTime(),
                color: '#6366f1',
                notes: 'Reminder preview'
              },
              occurrenceDate: todayStr,
              isSnooze: false,
              leadMin: 0
            });
          }
        });

        calMonthBtn.addEventListener('click', () => {
          calMode = calMode === 'months' ? 'days' : 'months';
          renderCalendar();
        });
        calYearBtn.addEventListener('click', () => {
          calMode = calMode === 'years' ? 'days' : 'years';
          renderCalendar();
        });

        el.querySelector('#sched-prev-month').addEventListener('click', () => {
          if (calMode === 'months') {
            viewYear = Math.max(YEAR_MIN, viewYear - 1);
          } else if (calMode === 'years') {
            viewYear = Math.max(YEAR_MIN, viewYear - 10);
          } else {
            viewMonth -= 1;
            if (viewMonth < 0) { viewMonth = 11; viewYear = Math.max(YEAR_MIN, viewYear - 1); }
          }
          renderCalendar();
        });
        el.querySelector('#sched-next-month').addEventListener('click', () => {
          if (calMode === 'months') {
            viewYear = Math.min(YEAR_MAX, viewYear + 1);
          } else if (calMode === 'years') {
            viewYear = Math.min(YEAR_MAX, viewYear + 10);
          } else {
            viewMonth += 1;
            if (viewMonth > 11) { viewMonth = 0; viewYear = Math.min(YEAR_MAX, viewYear + 1); }
          }
          renderCalendar();
        });
        el.querySelector('#sched-today-btn').addEventListener('click', () => {
          const now = new Date();
          selectedDate = formatDateYmd(now);
          viewYear = now.getFullYear();
          viewMonth = now.getMonth();
          calMode = 'days';
          listMode = 'day';
          editingEvent = null;
          el.querySelectorAll('#sched-view-seg button').forEach((b) => b.classList.toggle('active', b.dataset.sv === 'day'));
          renderAll();
        });

        calBody.addEventListener('click', (e) => {
          const mBtn = e.target.closest('[data-cal-pick-month]');
          if (mBtn) {
            viewMonth = Number(mBtn.dataset.calPickMonth);
            calMode = 'days';
            renderCalendar();
            return;
          }
          const yBtn = e.target.closest('[data-cal-pick-year]');
          if (yBtn) {
            viewYear = Number(yBtn.dataset.calPickYear);
            calMode = 'days';
            renderCalendar();
            return;
          }
          const cell = e.target.closest('[data-cal-date]');
          if (!cell) return;
          selectedDate = cell.dataset.calDate;
          const dt = parseYmd(selectedDate);
          if (dt) {
            viewYear = dt.getFullYear();
            viewMonth = dt.getMonth();
          }
          listMode = 'day';
          editingEvent = null;
          el.querySelectorAll('#sched-view-seg button').forEach((b) => b.classList.toggle('active', b.dataset.sv === 'day'));
          renderAll();
        });

        detailPane.addEventListener('change', async (e) => {
          const cb = e.target.closest('[data-evt-done]');
          if (!cb) return;
          await markDone(cb.dataset.evtDone, cb.checked, cb.dataset.occDate);
          renderAll();
        });

        detailPane.addEventListener('click', async (e) => {
          const editBtn = e.target.closest('[data-evt-edit]');
          if (editBtn) {
            const found = cachedEvents.find((x) => x.id === editBtn.dataset.evtEdit);
            if (found) {
              editingEvent = { ...found };
              renderDetail();
            }
            return;
          }
          const delBtn = e.target.closest('[data-evt-del]');
          if (delBtn) {
            await deleteEvent(delBtn.dataset.evtDel);
            Glyph.UI.toast('Event deleted', 'info');
            renderAll();
          }
        });

        el.querySelector('#sched-pref-tray')?.addEventListener('change', async (e) => {
          await setPrefs({ keepInTray: e.target.checked });
          renderCalendar();
          Glyph.UI.toast(
            e.target.checked
              ? 'Glyph will stay in System Tray for background reminders'
              : 'System Tray background mode disabled',
            'info'
          );
        });
        el.querySelector('#sched-pref-login')?.addEventListener('change', async (e) => {
          await setPrefs({ launchOnLogin: e.target.checked });
          Glyph.UI.toast(
            e.target.checked ? 'Glyph will start silently on login' : 'Auto-start on login disabled',
            'info'
          );
        });
        el.querySelector('#sched-pref-sound')?.addEventListener('change', async (e) => {
          await setPrefs({ soundEnabled: e.target.checked });
        });

        renderAll();
      }
    });
  }

  function init(btnEl) {
    badgeBtnEl = btnEl || null;
    refreshFromMain();
    if (hasApi()) {
      global.api.schedule.onReminder((item) => {
        showReminderCard(item);
        refreshFromMain().then(() => {
          if (activeModalRefresh) activeModalRefresh();
        });
      });
      global.api.schedule.onUpdated((snap) => {
        if (snap && Array.isArray(snap.events)) cachedEvents = snap.events;
        if (snap && snap.prefs) cachedPrefs = { ...cachedPrefs, ...snap.prefs };
        if (snap && typeof snap.trayActive === 'boolean') cachedTrayActive = snap.trayActive;
        updateTopbarBadge();
        if (activeModalRefresh) activeModalRefresh();
      });
      global.api.schedule.onOpenUi((payload) => {
        openModal(payload || {});
      });
    }
  }

  Glyph.Schedule = {
    init,
    openModal,
    openDatePickerPopover,
    openTimePickerPopover,
    formatCompactDate,
    refreshFromMain,
    saveEvent,
    deleteEvent,
    snoozeEvent,
    markDone,
    setPrefs,
    showReminderCard,
    getEvents: () => cachedEvents,
    getPrefs: () => ({ ...cachedPrefs })
  };
})(window);
