// foh-opening/js/domains/tasks/schedule-helpers.js
// Pure cloud-first schedule formatting, imported shift normalization, and team roster projection.
(function (FOH) {
  'use strict';

  const KEY_ALIASES = { shift_16: 'shift-4pm', shift_17: 'shift-5pm', 'shift-4pm': 'shift_16', 'shift-5pm': 'shift_17' };
  const DEFAULT_CATALOG = {
    'shift-2-10': { key: 'shift-2-10', labelEn: '2:00 PM – 10:00 PM', labelAr: '2:00 م – 10:00 م', start: '14:00', end: '22:00', icon: '☀️' },
    'shift-split': { key: 'shift-split', labelEn: 'Split Shift (12:30 & 7:30)', labelAr: 'دوام مجزأ (12:30 و 7:30)', start: '12:30', end: '23:30', icon: '⚡', isSplit: true },
    'shift-4pm': { key: 'shift-4pm', labelEn: '4:00 PM – 1:00 AM', labelAr: '4:00 م – 1:00 ص', start: '16:00', end: '01:00', icon: '🕓' },
    'shift-5pm': { key: 'shift-5pm', labelEn: '5:00 PM – 2:00 AM', labelAr: '5:00 م – 2:00 ص', start: '17:00', end: '02:00', icon: '🕔' },
    morning: { key: 'morning', labelEn: 'Morning (09:00–17:00)', labelAr: 'صباحي (09:00–17:00)', start: '09:00', end: '17:00', icon: '☀️' },
    shift_16: { key: 'shift_16', labelEn: '4:00 PM – 1:00 AM', labelAr: '4:00 م – 1:00 ص', start: '16:00', end: '01:00', icon: '🕓' },
    shift_17: { key: 'shift_17', labelEn: '5:00 PM – 2:00 AM', labelAr: '5:00 م – 2:00 ص', start: '17:00', end: '02:00', icon: '🕔' },
  };
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const MONTHS_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const DOW_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const DOW_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  const shiftWeekISO = (iso, deltaDays) => {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
  };

  function formatDayParts(iso, ar) {
    const [y, m, d] = String(iso).split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const dowLabel = (ar ? DOW_AR : DOW_EN)[dow] || '';
    const dateLabel = ar ? `${d} ${MONTHS_AR[m - 1] || ''}` : `${MONTHS_EN[m - 1] || ''} ${d}`;
    return { dowLabel, dateLabel, fullLabel: `${dowLabel} ${dateLabel}` };
  }

  function formatSplitLabel(p, ar) {
    const sp = p.splitTimeRange || (p.split_first_start ? {
      firstStartTime: p.split_first_start, firstEndTime: p.split_first_end,
      secondStartTime: p.split_second_start, secondEndTime: p.split_second_end,
    } : null);
    if (!sp) return p.name;
    const prefix = ar ? 'دوام مجزأ' : 'Split';
    return `${prefix} (${sp.firstStartTime}–${sp.firstEndTime} & ${sp.secondStartTime}–${sp.secondEndTime})`;
  }

  function normalizeWorkPreset(raw) {
    if (!raw || typeof raw !== 'object' || (raw.kind && raw.kind !== 'work')) return null;
    const id = String(raw.id || raw.key || '').trim();
    if (!id) return null;
    const isSplit = Boolean(raw.isSplit || raw.splitTimeRange || raw.split_first_start);
    const start = String(raw.start_time || raw.split_first_start || '16:00').slice(0, 5);
    const end = String(raw.end_time || raw.split_second_end || '01:00').slice(0, 5);
    const baseName = String(raw.name || (DEFAULT_CATALOG[id] && DEFAULT_CATALOG[id].labelEn) || id);
    const hour = Number.parseInt(start.split(':')[0], 10);
    return {
      key: id,
      preset_id: UUID_RE.test(id) ? id : null,
      labelEn: isSplit ? formatSplitLabel(raw, false) : baseName,
      labelAr: isSplit ? formatSplitLabel(raw, true) : ((DEFAULT_CATALOG[id] && DEFAULT_CATALOG[id].labelAr) || baseName),
      start, end, isSplit, color: raw.color || null,
      icon: isSplit ? '⚡' : (hour >= 17 ? '🕔' : hour >= 14 ? '🕓' : '☀️'),
    };
  }

  function resolveImportedPresets({ matrix, state }) {
    const catalog = new Map();
    Object.values(DEFAULT_CATALOG).forEach((p) => catalog.set(p.key, Object.assign({}, p, { source: 'default' })));
    const cloudShifts = Array.isArray(state && state.schedule_shifts) ? state.schedule_shifts.map(normalizeWorkPreset).filter(Boolean) : [];
    cloudShifts.forEach((p) => catalog.set(p.key, Object.assign({}, p, { source: 'schedule' })));
    const matrixKeys = new Set(Array.isArray(matrix && matrix.shift_ids) ? matrix.shift_ids : []);
    Object.values((matrix && matrix.daily_shift_quotas) || {}).forEach((r) => Object.keys(r || {}).forEach((k) => matrixKeys.add(k)));
    const ordered = [];
    const seen = new Set();
    const pushKey = (k, src) => {
      if (!k || k === 'off' || seen.has(k) || (KEY_ALIASES[k] && seen.has(KEY_ALIASES[k]))) return;
      seen.add(k);
      const entry = catalog.get(k) || { key: k, preset_id: UUID_RE.test(k) ? k : null, labelEn: k, labelAr: k, start: '16:00', end: '01:00', icon: '🕓' };
      const inSched = matrixKeys.has(k) && cloudShifts.some((s) => s.key === k);
      ordered.push(Object.assign({}, entry, { source: inSched ? 'schedule+matrix' : src }));
    };
    cloudShifts.forEach((s) => { if (matrixKeys.has(s.key)) pushKey(s.key, 'matrix'); });
    matrixKeys.forEach((k) => pushKey(k, 'matrix'));
    cloudShifts.forEach((s) => pushKey(s.key, 'schedule'));
    return ordered;
  }

  function resolveMyWeekScheduleMap({ state, todayRoster }) {
    const map = {};
    const bootWeek = (FOH.cloudHydrate && FOH.cloudHydrate.getMyWeekRoster) ? FOH.cloudHydrate.getMyWeekRoster() : null;
    const rows = Array.isArray(bootWeek) && bootWeek.length ? bootWeek : ((state && state.my_week_assignments) || []);
    rows.forEach((row) => {
      if (row && row.business_date) map[row.business_date] = Object.assign({}, row, { source: row.source || 'cloud_roster' });
    });
    const todayEntry = todayRoster && (todayRoster.my_entry || (FOH.cloudSync && FOH.cloudSync.getMyScheduleEntry && FOH.cloudSync.getMyScheduleEntry()));
    if (todayEntry && todayRoster.business_date && !map[todayRoster.business_date]) {
      map[todayRoster.business_date] = {
        business_date: todayRoster.business_date, preset_id: todayEntry.preset_id || null,
        preset_name: todayEntry.preset_name || 'Scheduled', preset_kind: todayEntry.preset_kind || 'work',
        start_time: todayEntry.start_time || null, end_time: todayEntry.end_time || null, is_locked: false, source: 'today_roster',
      };
    }
    return map;
  }

  function resolveDayStatus({ dateStr, draft, viewState, rosterEntry, ar }) {
    const myPick = viewState && viewState.myPick;
    const hasSubmitted = myPick && (myPick.off_date === dateStr || (myPick.shift_picks || []).some((s) => s.business_date === dateStr));
    if (draft && !draft.dirty && hasSubmitted) {
      if (myPick.status === 'approved') return { cls: 'is-approved', text: ar ? '✅ موافق' : '✅ Approved', locked: true };
      if (myPick.status === 'pending') return { cls: 'is-pending', text: ar ? '⏳ معلق' : '⏳ Pending', locked: false };
      if (myPick.status === 'rejected') return { cls: 'is-rejected', text: ar ? '❌ مرفوض' : '❌ Rejected', locked: false };
    }
    if (draft && (draft.offDate === dateStr || draft.shiftPicks.some((s) => s.business_date === dateStr))) {
      return { cls: 'is-draft', text: ar ? '📝 مسودة' : '📝 Draft', locked: false };
    }
    if (rosterEntry) return { cls: 'is-roster', text: ar ? '📅 مجدول' : '📅 Roster', locked: Boolean(rosterEntry.is_locked) };
    return { cls: 'is-auto', text: ar ? '• تلقائي' : '• Auto', locked: false };
  }

  function shortShiftLabel(name, start, kind) {
    if (kind === 'off' || kind === 'leave' || kind === 'comp_off') return 'OFF';
    const n = String(name || '');
    if (/split|مجز/i.test(n)) return 'Split';
    const hr = start ? Number.parseInt(String(start).split(':')[0], 10) : NaN;
    if (!Number.isNaN(hr)) return hr === 0 ? '12a' : hr < 12 ? `${hr}a` : hr === 12 ? '12p' : `${hr - 12}p`;
    return n.slice(0, 6) || 'Shift';
  }

  function resolveTeamWeekRoster({ weekStart, matrixState, todayDate, liveRoster }) {
    const store = FOH.scheduleMatrixStore;
    const weekDates = store ? store.datesInIsoWeek(weekStart).map((d) => d.date) : [];
    const picks = ((matrixState && matrixState.weekly_picks) || []).filter((p) => p.week_start === weekStart && p.status !== 'rejected');
    const people = new Map();
    const ptsMap = (matrixState && matrixState.points_by_employee) || {};
    const ensure = (id, name, role, level) => {
      if (!id || people.has(id)) return people.get(id);
      const entry = { employee_id: id, staff_name: name || id, position_code: store ? store.normalizeRoleCode(role) : String(role || 'WAITER').toUpperCase(), level: level || 1, days: {} };
      weekDates.forEach((dt) => { entry.days[dt] = { kind: 'unassigned', status: 'unassigned', label: '', shortLabel: '—', start: null, end: null }; });
      if (store && Number(ptsMap[id] || 0) > 0) entry.level = store.resolveLevelFromPoints(Number(ptsMap[id]));
      people.set(id, entry);
      return entry;
    };
    picks.forEach((p) => ensure(String(p.employee_id), p.staff_name, p.position_code, p.level));
    (Array.isArray(liveRoster) ? liveRoster : []).forEach((r) => ensure(String(r.employee_id), r.staff_name || r.display_name, r.position_code, 1));
    picks.forEach((p) => {
      const emp = people.get(String(p.employee_id));
      if (!emp) return;
      if (p.off_date && emp.days[p.off_date]) emp.days[p.off_date] = { kind: 'off', status: p.status, label: 'OFF', shortLabel: 'OFF', start: null, end: null, pickId: p.id };
      (p.shift_picks || []).forEach((sp) => {
        if (emp.days[sp.business_date]) emp.days[sp.business_date] = { kind: 'shift', status: p.status, label: sp.preset_name, shortLabel: shortShiftLabel(sp.preset_name, sp.start_time, 'work'), start: sp.start_time, end: sp.end_time, pickId: p.id };
      });
    });
    if (todayDate && weekDates.includes(todayDate) && Array.isArray(liveRoster)) {
      liveRoster.forEach((r) => {
        const emp = people.get(String(r.employee_id));
        if (emp && emp.days[todayDate] && emp.days[todayDate].status === 'unassigned') {
          const kind = r.is_off || ['off', 'leave', 'comp_off'].includes(r.preset_kind) ? 'off' : 'shift';
          emp.days[todayDate] = { kind, status: 'scheduled', label: r.shift_label || r.preset_name, shortLabel: shortShiftLabel(r.shift_label || r.preset_name, r.start_time, kind), start: r.start_time || null, end: null };
        }
      });
    }
    return { weekStart, weekDates, staffRows: Array.from(people.values()) };
  }

  FOH.scheduleHelpers = {
    shiftWeekISO, formatDayParts, resolveDayStatus, resolveImportedPresets, resolveMyWeekScheduleMap, resolveTeamWeekRoster,
  };
})(window.FOH = window.FOH || {});
