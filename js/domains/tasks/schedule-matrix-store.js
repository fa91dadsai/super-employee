// foh-opening/js/domains/tasks/schedule-matrix-store.js
// Role-Cluster Schedule Matrix, Level-Gated Weekly Picks & 3-Way Swap Store
(function (FOH) {
  'use strict';

  const STORAGE_KEY = 'foh-opening.scheduleMatrixState.v1';
  const ROLES = ['CAPTAIN', 'WAITER', 'BARTENDER', 'HOSTESS', 'MANAGEMENT'];
  const SHIFT_PRESETS = [
    { key: 'morning', labelEn: 'Morning', labelAr: 'صباحي', start: '09:00', end: '17:00', icon: '☀️' },
    { key: 'shift_16', labelEn: '4:00 PM', labelAr: 'الساعة 4:00', start: '16:00', end: '00:00', icon: '🕓' },
    { key: 'shift_17', labelEn: '5:00 PM', labelAr: 'الساعة 5:00', start: '17:00', end: '01:00', icon: '🕔' },
  ];
  const LEVEL_RULES = {
    '1': { min_points: 0, max_off_picks: 1, max_shift_picks: 0, monthly_swap_limit: 0, priority_open_hours: 0, tip_merit_eligible: false },
    '2': { min_points: 100, max_off_picks: 1, max_shift_picks: 1, monthly_swap_limit: 1, priority_open_hours: 6, tip_merit_eligible: true },
    '3': { min_points: 250, max_off_picks: 1, max_shift_picks: 2, monthly_swap_limit: 2, priority_open_hours: 12, tip_merit_eligible: true },
    '4': { min_points: 500, max_off_picks: 1, max_shift_picks: 3, monthly_swap_limit: 3, priority_open_hours: 24, tip_merit_eligible: true },
    '5': { min_points: 800, max_off_picks: 1, max_shift_picks: 4, monthly_swap_limit: 4, priority_open_hours: 48, tip_merit_eligible: true },
  };

  const todayISO = () => (FOH.time && FOH.time.todayISO ? FOH.time.todayISO() : new Date().toISOString().slice(0, 10));
  const normalizeRoleCode = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '_') || 'WAITER';
  const defaultLevelRules = () => JSON.parse(JSON.stringify(LEVEL_RULES));
  const newUuid = () => (typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12));

  function utcDate(iso, offset = 0) {
    const [y, m, d] = String(iso || todayISO()).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + offset));
  }

  function nextWeekStartISO(baseDateIso) {
    const dt = utcDate(baseDateIso);
    return utcDate(baseDateIso, 7 - dt.getUTCDay()).toISOString().slice(0, 10);
  }

  function datesInIsoWeek(weekStartIso) {
    return Array.from({ length: 7 }, (_, i) => {
      const dt = utcDate(weekStartIso, i);
      return { date: dt.toISOString().slice(0, 10), dow: String(dt.getUTCDay()) };
    });
  }

  function resolveEmployeeContext(session) {
    const sess = session || (FOH.sessionAuth ? FOH.sessionAuth.getSession() : null) || {};
    const roster = FOH.cloudSync && FOH.cloudSync.getTodayRoster ? FOH.cloudSync.getTodayRoster() : null;
    const uname = String(sess.username || '').toLowerCase();
    const superRole = FOH.roleIdentity && FOH.roleIdentity.getCurrentSuperRoleKey ? FOH.roleIdentity.getCurrentSuperRoleKey() : '';
    let positionCode = normalizeRoleCode(sess.positionCode || sess.position_code || '');
    if (!sess.positionCode && !sess.position_code) {
      if (superRole === 'super_captain' || sess.isCaptain || uname === 'ali') positionCode = 'CAPTAIN';
      else if (superRole === 'super_bartender' || uname === 'maher') positionCode = 'BARTENDER';
      else if (superRole === 'super_manager' || sess.isManager || uname === 'fadi') positionCode = 'MANAGEMENT';
      else positionCode = uname.includes('host') ? 'HOSTESS' : 'WAITER';
    }
    const staffId = String(sess.employeeId || (roster && roster.my_employee_id) || sess.staffId || ('staff_' + (uname || 'me')));
    return {
      employeeId: staffId,
      staffId,
      uname,
      staffName: String(sess.displayName || sess.username || (FOH.state && FOH.state.me && FOH.state.me.name) || 'Staff'),
      positionCode,
      isManager: Boolean(sess.isManager || superRole === 'super_manager'),
      cloudConnected: Boolean(sess.cloudConnected && sess.accessToken),
    };
  }

  function defaultRoleScheduleMatrix(positionCode) {
    const role = normalizeRoleCode(positionCode);
    const stdOff = role === 'CAPTAIN' || role === 'WAITER' ? 2 : 1;
    const s16 = role === 'CAPTAIN' || role === 'WAITER' ? 3 : 2;
    const s17 = role === 'CAPTAIN' || role === 'WAITER' ? 2 : 1;
    const daily_max_off = {};
    const daily_shift_quotas = {};
    for (let i = 0; i < 7; i++) {
      const dow = String(i);
      daily_max_off[dow] = (dow === '4' || dow === '5') ? 0 : (dow === '6' ? 1 : stdOff);
      daily_shift_quotas[dow] = { morning: 1, shift_16: s16, shift_17: s17 };
    }
    return {
      position_code: role, daily_max_off, daily_shift_quotas,
      max_per_employee_per_week: { morning: 1, shift_16: 6, shift_17: 2 }, level_rules: defaultLevelRules(),
    };
  }

  function resolveLevelFromPoints(totalPoints, rules) {
    const r = rules || LEVEL_RULES;
    for (const lvl of [5, 4, 3, 2, 1]) {
      if (r[String(lvl)] && totalPoints >= r[String(lvl)].min_points) return lvl;
    }
    return 1;
  }

  function collectPendingSwapHolds(swapRequests, weekStart, role) {
    const holds = {};
    for (const req of (swapRequests || [])) {
      if (req.week_start !== weekStart || normalizeRoleCode(req.position_code) !== role || req.manager_status !== 'pending_manager') continue;
      if (req.swap_mode === 'move_to_open') holds[req.target_requested_date] = (holds[req.target_requested_date] || 0) + 1;
      else if (req.swap_mode === 'three_way_open' && req.peer_status === 'peer_accepted' && req.target_take_open_date) {
        holds[req.target_take_open_date] = (holds[req.target_take_open_date] || 0) + 1;
      }
    }
    return holds;
  }

  function computeRoleWeekAvailability({ matrix, weekStart, weeklyPicks, swapRequests, employeeId }) {
    const role = normalizeRoleCode(matrix.position_code);
    const active = (weeklyPicks || []).filter((p) => p.week_start === weekStart && normalizeRoleCode(p.position_code) === role && p.status !== 'rejected');
    const holds = collectPendingSwapHolds(swapRequests, weekStart, role);
    return datesInIsoWeek(weekStart).map(({ date, dow }) => {
      const offPickers = active.filter((p) => p.off_date === date);
      const maxOff = (matrix.daily_max_off && matrix.daily_max_off[dow]) != null ? matrix.daily_max_off[dow] : 0;
      const offTaken = offPickers.length + (holds[date] || 0);
      const offRem = Math.max(0, maxOff - offTaken);
      const sq = (matrix.daily_shift_quotas && matrix.daily_shift_quotas[dow]) || { morning: 1, shift_16: 2, shift_17: 1 };
      const shifts = {};
      const keySet = new Set(Object.keys(sq).concat(Array.isArray(matrix.shift_ids) ? matrix.shift_ids : []));
      for (const k of keySet) {
        if (!k || k === 'off') continue;
        const taken = active.filter((p) => (p.shift_picks || []).some((s) => s.business_date === date && s.preset_key === k)).length;
        const maxSlots = sq[k] != null ? sq[k] : 1;
        const rem = Math.max(0, maxSlots - taken);
        const pickedByMe = Boolean(employeeId && active.some((p) => p.employee_id === employeeId && (p.shift_picks || []).some((s) => s.business_date === date && s.preset_key === k)));
        shifts[k] = { max_slots: maxSlots, taken_slots: taken, remaining_slots: rem, available: maxSlots > 0 && (rem > 0 || pickedByMe) };
      }
      return {
        business_date: date, dow, max_off: maxOff, off_taken: offTaken, off_remaining: offRem,
        off_available: maxOff > 0 && offRem > 0,
        taken_by: offPickers.map((p) => ({ employee_id: p.employee_id, staff_name: p.staff_name, status: p.status })),
        shifts,
      };
    });
  }

  function validateWeeklySchedulePick({ matrix, weekStart, weeklyPicks, swapRequests, employeeId, level, offDate, shiftPicks }) {
    const fail = (code, message) => ({ valid: false, code, message });
    const rule = (matrix.level_rules || LEVEL_RULES)[String(level)] || LEVEL_RULES['1'];
    const withoutSelf = (weeklyPicks || []).filter((p) => !(p.week_start === weekStart && p.employee_id === employeeId));
    const byDate = {};
    for (const d of computeRoleWeekAvailability({ matrix, weekStart, weeklyPicks: withoutSelf, swapRequests, employeeId: null })) byDate[d.business_date] = d;
    if (offDate) {
      if (rule.max_off_picks < 1) return fail('LEVEL_OFF_DENIED', 'Current level cannot select OFF');
      const day = byDate[offDate];
      if (!day) return fail('OUTSIDE_WEEK', 'Selected date is outside week');
      if (!day.off_available) return fail('OFF_SLOT_FULL', `OFF quota on ${offDate} is unavailable or full`);
    }
    const list = shiftPicks || [];
    if (list.length > rule.max_shift_picks) return fail('LEVEL_SHIFT_CAP_EXCEEDED', `Level ${level} permits at most ${rule.max_shift_picks} shifts`);
    const seenDates = {};
    const perPreset = {};
    for (const sp of list) {
      if (sp.business_date === offDate) return fail('OFF_CONFLICT', 'Cannot pick a work shift on your OFF date');
      if (seenDates[sp.business_date]) return fail('DUPLICATE_DATE', 'Duplicate shift pick on same date');
      seenDates[sp.business_date] = true;
      const day = byDate[sp.business_date];
      if (!day) return fail('OUTSIDE_WEEK', 'Shift date is outside week');
      const slot = day.shifts[sp.preset_key];
      const importedOk = !slot && typeof FOH.schedulePresetBridge !== 'undefined'
        && FOH.schedulePresetBridge.resolveImportedPresets({ matrix, state: loadMatrixState() }).some((p) => p.key === sp.preset_key);
      if (!importedOk && (!slot || slot.remaining_slots <= 0 || slot.max_slots <= 0)) return fail('SHIFT_SLOT_FULL', 'Shift slot is full');
      const nextCnt = (perPreset[sp.preset_key] || 0) + 1;
      const weeklyMax = (matrix.max_per_employee_per_week && matrix.max_per_employee_per_week[sp.preset_key]) || 7;
      if (nextCnt > weeklyMax) return fail('EMPLOYEE_WEEKLY_SHIFT_CAP', `Weekly limit of ${weeklyMax} for ${sp.preset_key} exceeded`);
      perPreset[sp.preset_key] = nextCnt;
    }
    return { valid: true };
  }

  function loadMatrixState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (parsed && typeof parsed === 'object') return parsed;
    } catch { /* Storage fallback */ }
    const ws = nextWeekStartISO();
    const role_matrices = {};
    for (const r of ROLES) role_matrices[r] = defaultRoleScheduleMatrix(r);
    const seed = {
      role_matrices,
      points_by_employee: { staff_ali: 260, staff_sara: 120, staff_maher: 520, staff_fadi: 900, staff_captain_omar: 300 },
      weekly_picks: [{
        id: newUuid(), week_start: ws, employee_id: 'staff_captain_omar', staff_name: 'Omar Captain',
        position_code: 'CAPTAIN', level: 3, off_date: utcDate(ws, 2).toISOString().slice(0, 10), shift_picks: [], status: 'approved', synced_to_schedule: true,
      }],
      swap_requests: [],
    };
    saveMatrixState(seed);
    return seed;
  }

  function saveMatrixState(next) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* Storage quota fallback */ }
  }

  function notifyCloud(method, url, body) {
    if (FOH.cloudSync && FOH.cloudSync.apiCall) FOH.cloudSync.apiCall(method, url, body);
  }

  function resolveShiftPresetsForView(viewState, stateOpt) {
    const bridge = FOH.schedulePresetBridge;
    const state = stateOpt || loadMatrixState();
    if (bridge && bridge.resolveImportedPresets) {
      const list = bridge.resolveImportedPresets({ matrix: viewState && viewState.matrix, state });
      if (list.length) return list;
    }
    return SHIFT_PRESETS;
  }

  function getEmployeeScheduleViewState(weekStartOpt, positionCodeOpt) {
    const ctx = resolveEmployeeContext();
    const state = loadMatrixState();
    const weekStart = weekStartOpt || nextWeekStartISO();
    const positionCode = normalizeRoleCode(positionCodeOpt || ctx.positionCode);
    const bridge = FOH.schedulePresetBridge;
    let matrix = (state.role_matrices && state.role_matrices[positionCode]) || defaultRoleScheduleMatrix(positionCode);
    if (bridge && bridge.mergeDesktopMatrixIntoCluster) matrix = bridge.mergeDesktopMatrixIntoCluster(matrix, positionCode);

    const ptsMap = state.points_by_employee || {};
    const totalPoints = Number(ptsMap[ctx.employeeId] != null ? ptsMap[ctx.employeeId] : (ptsMap['staff_' + (ctx.uname || '')] || 0));
    const myLevel = resolveLevelFromPoints(totalPoints, matrix.level_rules);
    const rolePicks = (state.weekly_picks || []).filter((p) => p.week_start === weekStart && normalizeRoleCode(p.position_code) === positionCode);
    const swaps = (state.swap_requests || []).filter((r) => r.week_start === weekStart && normalizeRoleCode(r.position_code) === positionCode);
    const usedMonthlySwaps = (state.swap_requests || []).filter(
      (r) => r.requester_employee_id === ctx.employeeId && String(r.created_at || '').startsWith(weekStart.slice(0, 7)) && r.manager_status !== 'rejected' && r.peer_status !== 'peer_declined',
    ).length;
    const weekDates = datesInIsoWeek(weekStart).map((d) => d.date);
    const todayRoster = FOH.cloudSync && FOH.cloudSync.getTodayRoster ? FOH.cloudSync.getTodayRoster() : null;
    const myScheduleByDate = bridge && bridge.resolveMyWeekScheduleMap
      ? bridge.resolveMyWeekScheduleMap({ weekDates, state, employeeId: ctx.employeeId, staffName: ctx.staffName, todayRoster })
      : {};
    const availableShiftPresets = resolveShiftPresetsForView({ matrix }, state);
    return {
      weekStart, positionCode, employeeId: ctx.employeeId, staffName: ctx.staffName, totalPoints, myLevel,
      myBudget: (matrix.level_rules || LEVEL_RULES)[String(myLevel)], matrix, availableShiftPresets, myScheduleByDate,
      availability: computeRoleWeekAvailability({ matrix, weekStart, weeklyPicks: state.weekly_picks, swapRequests: state.swap_requests, employeeId: ctx.employeeId }),
      myPick: rolePicks.find((p) => p.employee_id === ctx.employeeId) || null, rolePicks,
      myIncomingSwaps: swaps.filter((r) => r.target_employee_id === ctx.employeeId && r.peer_status === 'pending_peer'),
      myOutgoingSwaps: swaps.filter((r) => r.requester_employee_id === ctx.employeeId), usedMonthlySwaps,
    };
  }

  async function syncMatrixFromCloud(weekStart, positionCode) {
    const ctx = resolveEmployeeContext();
    if (!ctx.cloudConnected || !FOH.cloudSync || !FOH.cloudSync.apiRequest) return null;
    const ws = weekStart || nextWeekStartISO();
    const role = normalizeRoleCode(positionCode || ctx.positionCode);
    const res = await FOH.cloudSync.apiRequest('GET', `/v1/foh-opening/schedule/matrix-state?week_start=${encodeURIComponent(ws)}&position_code=${encodeURIComponent(role)}`);
    if (!res || !res.ok || !res.data) return null;
    const state = loadMatrixState();
    state.role_matrices = Object.assign({}, state.role_matrices, res.data.matrices || {});
    state.weekly_picks = (state.weekly_picks || []).filter((p) => p.week_start !== ws).concat(res.data.weekly_picks || []);
    state.swap_requests = (state.swap_requests || []).filter((r) => r.week_start !== ws).concat(res.data.swap_requests || []);
    if (Array.isArray(res.data.schedule_shifts) && res.data.schedule_shifts.length) state.schedule_shifts = res.data.schedule_shifts;
    if (Array.isArray(res.data.my_week_assignments)) state.my_week_assignments = res.data.my_week_assignments;
    state.points_by_employee = state.points_by_employee || {};
    for (const sc of (res.data.cluster_scores || [])) state.points_by_employee[sc.employee_id] = sc.total_points;
    saveMatrixState(state);
    return res.data;
  }

  function submitWeeklyPick({ weekStart, offDate, shiftPicks }) {
    const vs = getEmployeeScheduleViewState(weekStart);
    if (vs.myPick && vs.myPick.status === 'approved') return { ok: false, code: 'ALREADY_APPROVED', message: 'Approved pick cannot be overwritten' };
    const state = loadMatrixState();
    const check = validateWeeklySchedulePick({
      matrix: vs.matrix, weekStart: vs.weekStart, weeklyPicks: state.weekly_picks,
      swapRequests: state.swap_requests, employeeId: vs.employeeId, level: vs.myLevel, offDate, shiftPicks,
    });
    if (!check.valid) return { ok: false, code: check.code, message: check.message };
    const pick = {
      id: newUuid(), week_start: vs.weekStart, employee_id: vs.employeeId, staff_id: vs.employeeId, staff_name: vs.staffName,
      position_code: vs.positionCode, level: vs.myLevel, off_date: offDate || null, shift_picks: shiftPicks || [],
      status: 'pending', synced_to_schedule: false, created_at: new Date().toISOString(),
    };
    state.weekly_picks = (state.weekly_picks || []).filter((p) => !(p.week_start === vs.weekStart && p.employee_id === vs.employeeId)).concat([pick]);
    saveMatrixState(state);
    if (offDate && FOH.dayOff && FOH.dayOff.loadDayOffList && FOH.dayOff.saveDayOffList) {
      const legacy = FOH.dayOff.loadDayOffList().filter((r) => !(r.staffId === vs.employeeId && r.date === offDate));
      legacy.unshift({ id: pick.id, staffId: vs.employeeId, staffName: vs.staffName, date: offDate, kind: 'off', preferredDow: null, reason: 'Weekly Matrix Pick', status: 'pending', syncedToSchedule: false, reviewedBy: '' });
      FOH.dayOff.saveDayOffList(legacy);
    }
    notifyCloud('POST', '/v1/foh-opening/schedule/weekly-picks', {
      week_start: pick.week_start, position_code: pick.position_code, off_date: pick.off_date, shift_picks: pick.shift_picks,
    });
    return { ok: true, pick };
  }

  function createSwapOrMoveRequest(payload) {
    const fail = (code, message) => ({ ok: false, code, message });
    const vs = getEmployeeScheduleViewState(payload.weekStart);
    if (!vs.myPick || vs.myPick.off_date !== payload.requesterCurrentDate) return fail('NO_ACTIVE_OFF', 'Active OFF pick on current date required');
    if (payload.swapMode === 'move_to_open') {
      const openDay = vs.availability.find((d) => d.business_date === payload.targetRequestedDate);
      if (!openDay || !openDay.off_available) return fail('SLOT_UNAVAILABLE', 'Requested date has no open OFF slot');
    } else {
      if (vs.myBudget.monthly_swap_limit <= 0 || vs.usedMonthlySwaps >= vs.myBudget.monthly_swap_limit) return fail('SWAP_QUOTA_REACHED', 'Monthly swap limit reached');
      const peer = vs.rolePicks.find((p) => p.employee_id === payload.targetEmployeeId && p.off_date === payload.targetRequestedDate && p.status !== 'rejected');
      if (!peer) return fail('PEER_NOT_FOUND', 'Same-role peer does not hold that OFF date');
    }
    const state = loadMatrixState();
    const now = new Date().toISOString();
    const req = {
      id: newUuid(), week_start: vs.weekStart, position_code: vs.positionCode, swap_mode: payload.swapMode,
      requester_employee_id: vs.employeeId, requester_name: vs.staffName, requester_level: vs.myLevel,
      requester_current_date: payload.requesterCurrentDate, target_requested_date: payload.targetRequestedDate,
      target_employee_id: payload.swapMode === 'move_to_open' ? null : payload.targetEmployeeId,
      target_employee_name: payload.swapMode === 'move_to_open' ? null : payload.targetEmployeeName,
      target_take_open_date: null, peer_status: payload.swapMode === 'move_to_open' ? 'not_required' : 'pending_peer',
      manager_status: 'pending_manager', reason: payload.reason || null, created_at: now, updated_at: now,
    };
    state.swap_requests = (state.swap_requests || []).concat([req]);
    saveMatrixState(state);
    notifyCloud('POST', '/v1/foh-opening/schedule/swaps', {
      week_start: req.week_start, position_code: req.position_code, swap_mode: req.swap_mode,
      requester_current_date: req.requester_current_date, target_requested_date: req.target_requested_date,
      target_employee_id: req.target_employee_id || undefined, target_employee_name: req.target_employee_name || undefined, reason: req.reason || undefined,
    });
    return { ok: true, request: req };
  }

  function respondToSwapRequest({ swapId, decision, swapMode, targetTakeOpenDate, note }) {
    const state = loadMatrixState();
    const req = (state.swap_requests || []).find((r) => r.id === swapId);
    if (!req) return { ok: false, code: 'NOT_FOUND', message: 'Swap request not found' };
    if (req.peer_status !== 'pending_peer') return { ok: false, code: 'INVALID_STATE', message: 'Swap no longer awaits peer response' };
    const mode = decision === 'declined' ? req.swap_mode : (swapMode || (targetTakeOpenDate ? 'three_way_open' : 'direct_1to1'));
    if (decision !== 'declined' && mode === 'three_way_open') {
      const day = getEmployeeScheduleViewState(req.week_start, req.position_code).availability.find((d) => d.business_date === targetTakeOpenDate);
      if (!day || !day.off_available) return { ok: false, code: 'OPEN_DAY_UNAVAILABLE', message: 'Third open day unavailable' };
    }
    const next = decision === 'declined'
      ? Object.assign({}, req, { peer_status: 'peer_declined', manager_status: 'rejected', review_note: note || null, updated_at: new Date().toISOString() })
      : Object.assign({}, req, { swap_mode: mode, target_take_open_date: mode === 'three_way_open' ? targetTakeOpenDate : null, peer_status: 'peer_accepted', updated_at: new Date().toISOString() });
    state.swap_requests = state.swap_requests.map((r) => (r.id === swapId ? next : r));
    saveMatrixState(state);
    notifyCloud('PATCH', `/v1/foh-opening/schedule/swaps/${swapId}/peer-respond`, {
      decision, swap_mode: next.swap_mode, target_take_open_date: next.target_take_open_date || undefined, note: note || undefined,
    });
    return { ok: true, request: next };
  }

  FOH.scheduleMatrixStore = {
    SHIFT_PRESETS, resolveEmployeeContext, nextWeekStartISO, datesInIsoWeek, normalizeRoleCode,
    defaultLevelRules, defaultRoleScheduleMatrix, resolveLevelFromPoints, computeRoleWeekAvailability,
    validateWeeklySchedulePick, loadMatrixState, saveMatrixState, resolveShiftPresetsForView,
    getEmployeeScheduleViewState, syncMatrixFromCloud, submitWeeklyPick, createSwapOrMoveRequest, respondToSwapRequest,
  };
})(window.FOH = window.FOH || {});
