// foh-opening/js/domains/tasks/live-today-attendance.js
// Pure Live Today Attendance Domain, Tip/Points Sync & Post-Lock Quick Switch Engine
(function (FOH) {
  'use strict';

  const store = () => FOH.scheduleMatrixStore;
  const DEDUCTION_PCT_OPTIONS = [25, 50, 75, 100];
  const VALID_STATUSES = ['WORKED', 'NO_SHOW', 'VACATION', 'SICK', 'LATE'];
  const FALLBACK_ROSTER = [
    { employee_id: 'staff_ali', staff_name: 'Ali (Captain)', position_code: 'CAPTAIN', shift_label: '4:00 PM', start_time: '16:00' },
    { employee_id: 'staff_captain_omar', staff_name: 'Omar Captain', position_code: 'CAPTAIN', shift_label: '5:00 PM', start_time: '17:00' },
    { employee_id: 'staff_sara', staff_name: 'Sara (Waiter)', position_code: 'WAITER', shift_label: '4:00 PM', start_time: '16:00' },
    { employee_id: 'staff_maher', staff_name: 'Maher (Bartender)', position_code: 'BARTENDER', shift_label: '5:00 PM', start_time: '17:00' },
  ];

  const todayISO = () => (FOH.time && FOH.time.todayISO ? FOH.time.todayISO() : new Date().toISOString().slice(0, 10));
  const notifyCloud = (method, url, body) => { if (FOH.cloudSync && FOH.cloudSync.apiCall) FOH.cloudSync.apiCall(method, url, body); };
  const newUuid = () => (typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12));

  function dayCodeFromISO(iso) {
    const [y, m, d] = String(iso || todayISO()).split('-').map(Number);
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()] || 'Sun';
  }

  function resolveTipsStaffKey(db, employeeId, staffName) {
    if (!db || !db.staff) return null;
    if (db.staff[employeeId]) return employeeId;
    const shortId = String(employeeId || '').replace(/^staff_/, '');
    if (db.staff[shortId]) return shortId;
    const lower = String(staffName || '').toLowerCase();
    return Object.keys(db.staff).find((k) => k === lower || (lower && String((db.staff[k] && db.staff[k].name) || '').toLowerCase().includes(lower.split(' ')[0]))) || null;
  }

  function setTipsWorkedDay(db, empKey, dayCode, worked) {
    if (!empKey || !db.staff || !db.staff[empKey]) return null;
    const emp = db.staff[empKey];
    const days = Array.isArray(emp.workedDays) ? emp.workedDays : [];
    emp.workedDays = worked ? (days.includes(dayCode) ? days : days.concat([dayCode])) : days.filter((d) => d !== dayCode);
    emp.hours = emp.workedDays.length * 8;
    return emp;
  }

  function applyAttendanceToTipsStore(p) {
    if (!FOH.tipsStore || !FOH.tipsStore.loadTipsData || !FOH.tipsStore.saveTipsData) return;
    const db = FOH.tipsStore.loadTipsData();
    const dayCode = dayCodeFromISO(p.businessDate);
    const empKey = resolveTipsStaffKey(db, p.employeeId, p.staffName);
    if (empKey && db.staff[empKey]) {
      const isAbs = p.deductTip && p.effectivePct > 0 && ['NO_SHOW', 'VACATION', 'SICK'].includes(p.attendanceStatus);
      const emp = setTipsWorkedDay(db, empKey, dayCode, p.attendanceStatus === 'WORKED' ? true : !isAbs);
      if (isAbs) emp.tipDeductions = Object.assign({}, emp.tipDeductions, { [p.businessDate]: { status: p.attendanceStatus, pct: p.effectivePct } });
      emp.points = Math.max(0, Number(emp.points || 0) + Number(p.pointsDelta || 0));
    }
    if (p.coverEmployeeId) setTipsWorkedDay(db, resolveTipsStaffKey(db, p.coverEmployeeId, ''), dayCode, true);
    FOH.tipsStore.saveTipsData(db);
  }

  function applySwitchesToMap(map, logs, businessDate) {
    (logs || []).filter((l) => l.business_date === businessDate && !l.applied_to_picks).forEach((sw) => {
      const a = map[sw.employee_a_id];
      const b = map[sw.employee_b_id];
      if (!a || !b) return;
      [a.shift_label, b.shift_label] = [b.shift_label, a.shift_label];
      [a.start_time, b.start_time] = [b.start_time, a.start_time];
      [a.is_off, b.is_off] = [b.is_off, a.is_off];
    });
  }

  function getTodayLiveRoster(businessDateOpt) {
    const businessDate = businessDateOpt || todayISO();
    const s = store();
    const state = s.loadMatrixState();
    const cloud = FOH.cloudSync && FOH.cloudSync.getTodayRoster ? FOH.cloudSync.getTodayRoster() : null;
    const base = (cloud && Array.isArray(cloud.entries) && cloud.entries.length) ? cloud.entries : FALLBACK_ROSTER;
    const map = {};
    base.forEach((r) => {
      const id = String(r.employee_id || r.staff_id);
      map[id] = {
        employee_id: id, staff_name: String(r.staff_name || r.display_name || id),
        position_code: s.normalizeRoleCode(r.position_code || 'WAITER'),
        shift_label: r.is_off ? 'OFF' : String(r.shift_label || r.start_time || '4:00 PM'),
        start_time: r.start_time || '16:00', is_off: Boolean(r.is_off),
      };
    });
    (state.weekly_picks || []).filter((p) => p.status !== 'rejected').forEach((p) => {
      const item = map[p.employee_id] || {
        employee_id: p.employee_id, staff_name: p.staff_name,
        position_code: s.normalizeRoleCode(p.position_code), shift_label: '4:00 PM', start_time: '16:00', is_off: false,
      };
      const sh = (p.shift_picks || []).find((sp) => sp.business_date === businessDate);
      if (p.off_date === businessDate) Object.assign(item, { shift_label: 'OFF', start_time: null, is_off: true });
      else if (sh) Object.assign(item, { shift_label: sh.preset_name, start_time: sh.start_time, is_off: false });
      map[p.employee_id] = item;
    });
    applySwitchesToMap(map, state.live_switch_logs, businessDate);
    const attByEmp = {};
    (state.live_attendance_logs || []).filter((a) => a.business_date === businessDate).forEach((a) => { attByEmp[a.employee_id] = a; });
    return Object.values(map).map((r) => Object.assign({}, r, { latest_attendance: attByEmp[r.employee_id] || null }));
  }

  const getActorRole = (p) => p.actorRole || (FOH.roleIdentity && FOH.roleIdentity.getLeadershipRole ? FOH.roleIdentity.getLeadershipRole() : null) || 'manager';

  function recordLiveAttendance(payload) {
    const p = payload || {};
    if (!p.employeeId) return { ok: false, code: 'MISSING_EMPLOYEE', message: 'Employee is required' };
    if (!VALID_STATUSES.includes(p.attendanceStatus)) return { ok: false, code: 'INVALID_STATUS', message: 'Invalid attendance status' };
    const pct = p.deductionPct !== undefined ? Number(p.deductionPct) : (p.deductTip ? 100 : 0);
    if (![0, 25, 50, 75, 100].includes(pct)) return { ok: false, code: 'INVALID_DEDUCTION_PCT', message: 'Deduction % must be 0, 25, 50, 75, or 100' };
    const effectivePct = p.deductTip ? pct : 0;
    const businessDate = p.businessDate || todayISO();
    const role = store().normalizeRoleCode(p.positionCode || 'WAITER');
    const pointsDelta = p.pointsDelta !== undefined && p.pointsDelta !== null
      ? Number(p.pointsDelta)
      : (p.deductTip && p.attendanceStatus === 'NO_SHOW' ? -Math.round((50 * effectivePct) / 100)
        : (p.deductTip && p.attendanceStatus === 'LATE' ? -Math.round((20 * effectivePct) / 100) : 0));

    const cloudBody = {
      business_date: businessDate, employee_id: p.employeeId, staff_name: p.staffName || p.employeeId,
      position_code: role, attendance_status: p.attendanceStatus, deduct_tip: Boolean(p.deductTip),
      deduction_pct: effectivePct, points_delta: pointsDelta, cover_employee_id: p.coverEmployeeId || null,
      actor_role: getActorRole(p), note: p.note || undefined,
    };
    const entry = Object.assign({ id: newUuid(), recorded_at: new Date().toISOString() }, cloudBody, { note: p.note || null });
    const state = store().loadMatrixState();
    state.live_attendance_logs = (state.live_attendance_logs || []).slice(-199).concat([entry]);
    state.points_by_employee = state.points_by_employee || {};
    state.points_by_employee[p.employeeId] = Math.max(0, Number(state.points_by_employee[p.employeeId] || 0) + pointsDelta);
    store().saveMatrixState(state);
    applyAttendanceToTipsStore({
      businessDate, employeeId: p.employeeId, staffName: entry.staff_name,
      attendanceStatus: p.attendanceStatus, deductTip: entry.deduct_tip, effectivePct, pointsDelta, coverEmployeeId: p.coverEmployeeId,
    });
    notifyCloud('POST', '/v1/foh-opening/schedule/live-attendance', cloudBody);
    return { ok: true, entry };
  }

  function findPickForSwitch(picks, empId, businessDate) {
    const active = picks.filter((p) => p.employee_id === empId && p.status !== 'rejected');
    return active.find((p) => p.off_date === businessDate || (p.shift_picks || []).some((s) => s.business_date === businessDate))
      || active.find((p) => p.week_start && store().datesInIsoWeek(p.week_start).some((d) => d.date === businessDate))
      || active[0] || null;
  }

  function swapWeeklyPickCells(picks, employeeAId, employeeBId, businessDate, switchKind) {
    const pickA = findPickForSwitch(picks, employeeAId, businessDate);
    const pickB = findPickForSwitch(picks, employeeBId, businessDate);
    if (!pickA || !pickB) return { picks, applied: false };
    const shiftA = (pickA.shift_picks || []).find((s) => s.business_date === businessDate) || null;
    const shiftB = (pickB.shift_picks || []).find((s) => s.business_date === businessDate) || null;
    const nextOffA = switchKind === 'work_for_off' ? (pickB.off_date === businessDate ? businessDate : (pickA.off_date === businessDate ? null : pickA.off_date)) : pickA.off_date;
    const nextOffB = switchKind === 'work_for_off' ? (pickA.off_date === businessDate ? businessDate : (pickB.off_date === businessDate ? null : pickB.off_date)) : pickB.off_date;
    const next = picks.map((p) => {
      if (p.id !== pickA.id && p.id !== pickB.id) return p;
      const otherShift = p.id === pickA.id ? shiftB : shiftA;
      const keptShifts = (p.shift_picks || []).filter((s) => s.business_date !== businessDate);
      if (otherShift) keptShifts.push(Object.assign({}, otherShift));
      return Object.assign({}, p, { off_date: p.id === pickA.id ? nextOffA : nextOffB, shift_picks: keptShifts });
    });
    return { picks: next, applied: true };
  }

  function executeLiveQuickSwitch(payload) {
    const p = payload || {};
    if (!p.employeeAId || !p.employeeBId || p.employeeAId === p.employeeBId) return { ok: false, code: 'INVALID_PAIR', message: 'Select two distinct employees' };
    if (p.switchKind !== 'same_day_periods' && p.switchKind !== 'work_for_off') return { ok: false, code: 'INVALID_SWITCH_KIND', message: 'Invalid quick switch kind' };
    const businessDate = p.businessDate || todayISO();
    const state = store().loadMatrixState();
    const swapped = swapWeeklyPickCells(state.weekly_picks || [], p.employeeAId, p.employeeBId, businessDate, p.switchKind);
    state.weekly_picks = swapped.picks;
    const cloudBody = {
      business_date: businessDate, switch_kind: p.switchKind, employee_a_id: p.employeeAId,
      employee_b_id: p.employeeBId, transfer_tip_point_to_b: Boolean(p.transferTipPointToB),
      actor_role: getActorRole(p), reason: p.reason || undefined,
    };
    const switchEntry = Object.assign({ id: newUuid(), applied_to_picks: swapped.applied, created_at: new Date().toISOString() }, cloudBody, { reason: p.reason || null });
    state.live_switch_logs = (state.live_switch_logs || []).slice(-199).concat([switchEntry]);
    store().saveMatrixState(state);
    if (p.transferTipPointToB && FOH.tipsStore && FOH.tipsStore.loadTipsData && FOH.tipsStore.saveTipsData) {
      const db = FOH.tipsStore.loadTipsData();
      const dayCode = dayCodeFromISO(businessDate);
      setTipsWorkedDay(db, resolveTipsStaffKey(db, p.employeeAId, ''), dayCode, false);
      setTipsWorkedDay(db, resolveTipsStaffKey(db, p.employeeBId, ''), dayCode, true);
      FOH.tipsStore.saveTipsData(db);
    }
    notifyCloud('POST', '/v1/foh-opening/schedule/live-switch', cloudBody);
    return { ok: true, switchEntry };
  }

  function renderLiveTodayAttendanceSection(inDialog, onRefreshOpt) {
    if (FOH.liveTodayAttendanceView && FOH.liveTodayAttendanceView.renderLiveTodayAttendanceSection) {
      return FOH.liveTodayAttendanceView.renderLiveTodayAttendanceSection(inDialog, onRefreshOpt);
    }
    return FOH.view.el('div', '', '');
  }

  if (FOH.scheduleMatrixStore) {
    FOH.scheduleMatrixStore.getTodayLiveRoster = getTodayLiveRoster;
    FOH.scheduleMatrixStore.recordLiveAttendance = recordLiveAttendance;
    FOH.scheduleMatrixStore.executeLiveQuickSwitch = executeLiveQuickSwitch;
  }
  FOH.liveTodayAttendance = { DEDUCTION_PCT_OPTIONS, getTodayLiveRoster, recordLiveAttendance, executeLiveQuickSwitch, renderLiveTodayAttendanceSection };
})(window.FOH = window.FOH || {});
