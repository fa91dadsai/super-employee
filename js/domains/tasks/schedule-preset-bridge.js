// foh-opening/js/domains/tasks/schedule-preset-bridge.js
// Bridges OpsFlow Duty Schedule presets, Role-Matrix quotas, and live weekly assignments into mobile self-scheduling.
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

  function readLocalJson(key) {
    try {
      return typeof localStorage !== 'undefined' ? JSON.parse(localStorage.getItem(key) || 'null') : null;
    } catch {
      /* Storage read fallback */
      return null;
    }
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
    if (!raw || typeof raw !== 'object') return null;
    if (raw.isOff || raw.isVacation || raw.isCompOff || (raw.kind && raw.kind !== 'work')) return null;
    const id = String(raw.id || raw.key || '').trim();
    if (!id) return null;
    const isSplit = Boolean(raw.isSplit || raw.splitTimeRange || raw.split_first_start);
    const start = String(raw.startTime || raw.start_time || (raw.splitTimeRange && raw.splitTimeRange.firstStartTime) || raw.split_first_start || '16:00').slice(0, 5);
    const end = String(raw.endTime || raw.end_time || (raw.splitTimeRange && raw.splitTimeRange.secondEndTime) || raw.split_second_end || '01:00').slice(0, 5);
    const baseName = String(raw.name || DEFAULT_CATALOG[id]?.labelEn || id);
    const labelAr = isSplit ? formatSplitLabel(raw, true) : (DEFAULT_CATALOG[id]?.labelAr || baseName);
    const labelEn = isSplit ? formatSplitLabel(raw, false) : baseName;
    const hour = Number.parseInt(start.split(':')[0], 10);
    const icon = isSplit ? '⚡' : (hour >= 17 ? '🕔' : hour >= 14 ? '🕓' : '☀️');
    return {
      key: id,
      preset_id: UUID_RE.test(id) ? id : null,
      labelEn,
      labelAr,
      start,
      end,
      icon,
      isSplit,
      color: raw.color || null,
    };
  }

  function readDesktopWorkShifts() {
    const raw = readLocalJson('opsflow_shifts_v3');
    if (!Array.isArray(raw)) return [];
    return raw.map(normalizeWorkPreset).filter(Boolean);
  }

  function mergeDesktopMatrixIntoCluster(baseMatrix, roleCode) {
    const desktopAll = readLocalJson('opsflow.roleMatrixState.v1');
    const desk = desktopAll && typeof desktopAll === 'object' ? desktopAll[roleCode] : null;
    if (!desk || typeof desk !== 'object') return baseMatrix;

    const shiftIds = Array.isArray(desk.shiftIds) && desk.shiftIds.length ? desk.shiftIds.map(String) : [];
    const dailyMaxOff = Object.assign({}, baseMatrix.daily_max_off);
    const dailyShiftQuotas = Object.assign({}, baseMatrix.daily_shift_quotas);
    for (let i = 0; i < 7; i++) {
      const dow = String(i);
      const offB = desk.dailyOffBounds && desk.dailyOffBounds[dow];
      if (offB && (offB.max != null || offB.min != null)) dailyMaxOff[dow] = offB.max ?? offB.min ?? 0;
      else if (desk.dailyMaxOff && desk.dailyMaxOff[dow] != null) dailyMaxOff[dow] = desk.dailyMaxOff[dow];

      const quotaRow = {};
      const boundsRow = (desk.dailyShiftBounds && desk.dailyShiftBounds[dow]) || {};
      const legacyRow = (desk.dailyShiftQuotas && desk.dailyShiftQuotas[dow]) || {};
      const keys = shiftIds.length ? shiftIds : Object.keys(Object.assign({}, boundsRow, legacyRow));
      keys.forEach((k) => {
        const b = boundsRow[k];
        quotaRow[k] = (b && (b.max != null || b.min != null)) ? (b.max ?? b.min) : (legacyRow[k] ?? 1);
      });
      if (Object.keys(quotaRow).length) dailyShiftQuotas[dow] = quotaRow;
    }

    const maxWeekly = Object.assign({}, baseMatrix.max_per_employee_per_week);
    if (desk.maxPerEmployeePerWeek && typeof desk.maxPerEmployeePerWeek === 'object') {
      Object.entries(desk.maxPerEmployeePerWeek).forEach(([k, v]) => {
        if (typeof v === 'number') maxWeekly[k] = v;
      });
    }
    return Object.assign({}, baseMatrix, {
      shift_ids: shiftIds,
      daily_max_off: dailyMaxOff,
      daily_shift_quotas: dailyShiftQuotas,
      max_per_employee_per_week: maxWeekly,
    });
  }

  function resolveImportedPresets({ matrix, state }) {
    const catalog = new Map();
    Object.values(DEFAULT_CATALOG).forEach((p) => catalog.set(p.key, Object.assign({}, p, { source: 'default' })));

    const cloudShifts = Array.isArray(state && state.schedule_shifts) ? state.schedule_shifts.map(normalizeWorkPreset).filter(Boolean) : [];
    const desktopShifts = readDesktopWorkShifts();
    const liveScheduleShifts = cloudShifts.length ? cloudShifts : desktopShifts;
    liveScheduleShifts.forEach((p) => catalog.set(p.key, Object.assign({}, p, { source: 'schedule' })));

    const matrixKeys = new Set(Array.isArray(matrix && matrix.shift_ids) ? matrix.shift_ids : []);
    Object.values((matrix && matrix.daily_shift_quotas) || {}).forEach((row) => {
      Object.keys(row || {}).forEach((k) => matrixKeys.add(k));
    });

    const ordered = [];
    const seen = new Set();
    const pushKey = (k, src) => {
      if (!k || k === 'off' || seen.has(k)) return;
      const alias = KEY_ALIASES[k];
      if (alias && seen.has(alias)) return;
      seen.add(k);
      const entry = catalog.get(k) || { key: k, preset_id: UUID_RE.test(k) ? k : null, labelEn: k, labelAr: k, start: '16:00', end: '01:00', icon: '🕓' };
      ordered.push(Object.assign({}, entry, { source: matrixKeys.has(k) && (src === 'schedule' || liveScheduleShifts.some((s) => s.key === k)) ? 'schedule+matrix' : src }));
    };

    liveScheduleShifts.forEach((s) => { if (matrixKeys.has(s.key)) pushKey(s.key, 'matrix'); });
    matrixKeys.forEach((k) => pushKey(k, 'matrix'));
    liveScheduleShifts.forEach((s) => pushKey(s.key, 'schedule'));
    return ordered;
  }

  function resolveMyWeekScheduleMap({ weekDates, state, employeeId, staffName, todayRoster }) {
    const map = {};
    (Array.isArray(state && state.my_week_assignments) ? state.my_week_assignments : []).forEach((row) => {
      if (row && row.business_date) map[row.business_date] = Object.assign({}, row, { source: 'cloud_roster' });
    });

    const desktopSched = readLocalJson('opsflow_schedule_v3');
    const desktopStaff = readLocalJson('opsflow_staff_v3');
    const desktopShifts = readDesktopWorkShifts();
    if (desktopSched && Array.isArray(desktopStaff)) {
      const nameNeedle = String(staffName || '').trim().toLowerCase();
      const matched = desktopStaff.find((s) => s && (s.id === employeeId || (nameNeedle && String(s.name || '').trim().toLowerCase() === nameNeedle)));
      if (matched) {
        const shiftById = new Map(desktopShifts.map((s) => [s.key, s]));
        weekDates.forEach((dt) => {
          const cell = desktopSched[dt] && desktopSched[dt][matched.id];
          if (!cell || map[dt]) return;
          const p = shiftById.get(cell.shiftPresetId);
          map[dt] = {
            business_date: dt,
            preset_id: cell.shiftPresetId || null,
            preset_name: p ? p.labelEn : (cell.shiftPresetId || 'Scheduled'),
            preset_kind: cell.shiftPresetId === 'shift-off' ? 'off' : 'work',
            start_time: p ? p.start : (cell.customTimeRange?.startTime || null),
            end_time: p ? p.end : (cell.customTimeRange?.endTime || null),
            is_locked: Boolean(cell.isLocked),
            source: 'desktop_roster',
          };
        });
      }
    }

    const todayEntry = todayRoster && (todayRoster.my_entry || (FOH.cloudSync && FOH.cloudSync.getMyScheduleEntry && FOH.cloudSync.getMyScheduleEntry()));
    if (todayEntry && todayRoster.business_date && !map[todayRoster.business_date]) {
      map[todayRoster.business_date] = {
        business_date: todayRoster.business_date,
        preset_id: todayEntry.preset_id || null,
        preset_name: todayEntry.preset_name || 'Scheduled',
        preset_kind: todayEntry.preset_kind || 'work',
        start_time: todayEntry.start_time || null,
        end_time: todayEntry.end_time || null,
        is_locked: false,
        source: 'today_roster',
      };
    }
    return map;
  }

  const MONTHS_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const DOW_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const DOW_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  function shiftWeekISO(iso, deltaDays) {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
  }

  function formatDayParts(iso, ar) {
    const [y, m, d] = String(iso).split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const dowLabel = (ar ? DOW_AR : DOW_EN)[dow] || '';
    const dateLabel = ar ? `${d} ${MONTHS_AR[m - 1] || ''}` : `${MONTHS_EN[m - 1] || ''} ${d}`;
    return { dowLabel, dateLabel, fullLabel: `${dowLabel} ${dateLabel}` };
  }

  function resolveDayStatus({ dateStr, draft, viewState, rosterEntry, ar }) {
    const myPick = viewState.myPick;
    const isOffSelected = draft.offDate === dateStr;
    const picked = draft.shiftPicks.find((s) => s.business_date === dateStr);
    const hasPickInSubmitted = myPick && (myPick.off_date === dateStr || (myPick.shift_picks || []).some((s) => s.business_date === dateStr));
    if (!draft.dirty && hasPickInSubmitted) {
      if (myPick.status === 'approved') return { cls: 'is-approved', text: ar ? '✅ موافق' : '✅ Approved', locked: true };
      if (myPick.status === 'pending') return { cls: 'is-pending', text: ar ? '⏳ معلق' : '⏳ Pending', locked: false };
      if (myPick.status === 'rejected') return { cls: 'is-rejected', text: ar ? '❌ مرفوض' : '❌ Rejected', locked: false };
    }
    if (isOffSelected || picked) return { cls: 'is-draft', text: ar ? '📝 مسودة' : '📝 Draft', locked: false };
    if (rosterEntry) return { cls: 'is-roster', text: ar ? '📅 مجدول' : '📅 Roster', locked: Boolean(rosterEntry.is_locked) };
    return { cls: 'is-auto', text: ar ? '• تلقائي' : '• Auto', locked: false };
  }

  function shortShiftLabel(name, start, kind) {
    if (kind === 'off') return 'OFF';
    const n = String(name || '');
    if (/split|مجز/i.test(n)) return 'Split';
    if (start) {
      const hr = Number.parseInt(String(start).split(':')[0], 10);
      if (!Number.isNaN(hr)) return hr === 0 ? '12a' : hr < 12 ? `${hr}a` : hr === 12 ? '12p' : `${hr - 12}p`;
    }
    return n.slice(0, 6) || 'Shift';
  }

  function resolveTeamWeekRoster({ weekStart, matrixState, todayDate, liveRoster, authAccounts }) {
    const store = FOH.scheduleMatrixStore;
    const weekDates = store ? store.datesInIsoWeek(weekStart).map((d) => d.date) : [];
    const picks = (matrixState && Array.isArray(matrixState.weekly_picks) ? matrixState.weekly_picks : [])
      .filter((p) => p.week_start === weekStart && p.status !== 'rejected');
    const desktopSched = readLocalJson('opsflow_schedule_v3') || {};
    const desktopStaff = readLocalJson('opsflow_staff_v3');
    const shiftById = new Map(readDesktopWorkShifts().map((s) => [s.key, s]));
    const norm = (s) => (store ? store.normalizeRoleCode(s) : String(s || 'WAITER').toUpperCase());

    const peopleMap = new Map();
    const ensurePerson = (id, name, role, srcLevel) => {
      if (!id || peopleMap.has(id)) return peopleMap.get(id);
      const entry = { employee_id: id, staff_name: name || id, position_code: norm(role), level: srcLevel || 1, days: {} };
      peopleMap.set(id, entry);
      return entry;
    };

    if (Array.isArray(desktopStaff)) {
      desktopStaff.filter((s) => s && s.rowType !== 'separator' && s.rowType !== 'day_header' && !s.archived)
        .forEach((s) => ensurePerson(String(s.id), s.name, s.positionName || s.role || 'WAITER', 1));
    }
    picks.forEach((p) => ensurePerson(String(p.employee_id), p.staff_name, p.position_code, p.level));
    (Array.isArray(liveRoster) ? liveRoster : []).forEach((r) => ensurePerson(String(r.employee_id), r.staff_name, r.position_code, 1));
    if (peopleMap.size === 0 && Array.isArray(authAccounts)) {
      authAccounts.forEach((a) => ensurePerson('staff_' + a.username, a.displayName, a.isManager ? 'MANAGEMENT' : (a.isCaptain ? 'CAPTAIN' : 'WAITER'), 1));
    }

    const ptsMap = (matrixState && matrixState.points_by_employee) || {};
    const byName = new Map([...peopleMap.values()].map((p) => [String(p.staff_name).trim().toLowerCase(), p]));

    const assignCell = (person, dt, cell) => { person.days[dt] = cell; };
    peopleMap.forEach((person) => {
      const pts = Number(ptsMap[person.employee_id] || 0);
      if (store && pts > 0) person.level = store.resolveLevelFromPoints(pts);
      weekDates.forEach((dt) => {
        const dCell = desktopSched[dt] && desktopSched[dt][person.employee_id];
        if (dCell) {
          const isOff = dCell.shiftPresetId === 'shift-off' || dCell.shiftPresetId === 'off';
          const sp = shiftById.get(dCell.shiftPresetId);
          const lbl = isOff ? 'OFF' : (sp ? sp.labelEn : String(dCell.shiftPresetId || 'Scheduled'));
          const st = sp ? sp.start : (dCell.customTimeRange?.startTime || null);
          const en = sp ? sp.end : (dCell.customTimeRange?.endTime || null);
          assignCell(person, dt, { kind: isOff ? 'off' : 'shift', status: dCell.isLocked ? 'approved' : 'scheduled', label: lbl, shortLabel: shortShiftLabel(lbl, st, isOff ? 'off' : 'work'), start: st, end: en });
        } else {
          assignCell(person, dt, { kind: 'unassigned', status: 'unassigned', label: '', shortLabel: '—', start: null, end: null });
        }
      });
    });

    picks.forEach((p) => {
      const person = peopleMap.get(p.employee_id) || byName.get(String(p.staff_name || '').trim().toLowerCase());
      if (!person) return;
      if (p.off_date && person.days[p.off_date]) {
        assignCell(person, p.off_date, { kind: 'off', status: p.status, label: 'OFF', shortLabel: 'OFF', start: null, end: null, pickId: p.id });
      }
      (p.shift_picks || []).forEach((sp) => {
        if (person.days[sp.business_date]) {
          assignCell(person, sp.business_date, { kind: 'shift', status: p.status, label: sp.preset_name, shortLabel: shortShiftLabel(sp.preset_name, sp.start_time, 'work'), start: sp.start_time, end: sp.end_time, pickId: p.id });
        }
      });
    });

    if (todayDate && weekDates.includes(todayDate) && Array.isArray(liveRoster)) {
      liveRoster.forEach((r) => {
        const person = peopleMap.get(r.employee_id) || byName.get(String(r.staff_name || '').trim().toLowerCase());
        if (person && person.days[todayDate] && person.days[todayDate].status === 'unassigned') {
          const kind = r.is_off ? 'off' : 'shift';
          assignCell(person, todayDate, { kind, status: 'scheduled', label: r.shift_label, shortLabel: shortShiftLabel(r.shift_label, r.start_time, kind), start: r.start_time, end: null });
        }
      });
    }
    return { weekStart, weekDates, staffRows: Array.from(peopleMap.values()) };
  }

  FOH.schedulePresetBridge = {
    shiftWeekISO,
    formatDayParts,
    resolveDayStatus,
    mergeDesktopMatrixIntoCluster,
    resolveImportedPresets,
    resolveMyWeekScheduleMap,
    resolveTeamWeekRoster,
  };
})(window.FOH = window.FOH || {});
