// foh-opening/js/domains/tasks/points-merit-engine.js
// Unified Points Engine (Checklist + Inventory + Cluster-Isolated Academy), Merit Tip Pool & Star of the Week
(function (FOH) {
  'use strict';

  const ROLE_CLUSTERS = ['CAPTAIN', 'WAITER', 'BARTENDER', 'HOSTESS', 'MANAGEMENT'];
  const POINTS_RULES = {
    checklist_approved: 15,
    checklist_rejected: -10,
    inventory_approved: 20,
    inventory_missed: -15,
    academy_quiz: 15,
    no_show_penalty: -50,
    late_penalty: -20,
    attendance_streak: 25,
    manager_adjustment: 0,
  };
  const CLUSTER_LABELS = {
    CAPTAIN: { ar: 'الكباتن (Captains)', en: 'Captains Cluster' },
    WAITER: { ar: 'الويترية (Waiters)', en: 'Waiters Cluster' },
    BARTENDER: { ar: 'البارتندرية (Bartenders)', en: 'Bartenders Cluster' },
    HOSTESS: { ar: 'الاستقبال (Hostesses)', en: 'Hostess Cluster' },
    MANAGEMENT: { ar: 'الإدارة (Management)', en: 'Management Cluster' },
  };

  const store = () => FOH.scheduleMatrixStore;
  const el = (tag, cls, text) => (FOH.view && FOH.view.el ? FOH.view.el(tag, cls, text) : Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' }));
  const todayISO = () => (FOH.time && FOH.time.todayISO ? FOH.time.todayISO() : new Date().toISOString().slice(0, 10));
  const normRole = (c) => (store() ? store().normalizeRoleCode(c) : String(c || 'WAITER').trim().toUpperCase());

  function isMeritEnabled() {
    if (!FOH.cloudHydrate || !FOH.cloudHydrate.getSchedulePolicy) return true;
    const pol = FOH.cloudHydrate.getSchedulePolicy() || { mode: 'simple' };
    return pol.mode === 'matrix_gamified' || pol.enable_levels_points === true;
  }

  function resolveBranchStaffDirectory() {
    const out = [];
    const tplStaff = (FOH.state && FOH.state.tpl && Array.isArray(FOH.state.tpl.staff)) ? FOH.state.tpl.staff : [];
    tplStaff.forEach((p) => {
      if (!p || p.active === false || p.archived === true) return;
      const key = String(p.username || (p.name || '').split(' ')[0] || p.id || '').toLowerCase().trim();
      out.push({ staffKey: key, employeeId: p.cloudEmployeeId || p.id, staffName: p.name || key, positionCode: normRole(p.role || 'WAITER') });
    });
    const roster = FOH.cloudSync && FOH.cloudSync.getTodayRoster ? FOH.cloudSync.getTodayRoster() : null;
    ((roster && roster.entries) || []).forEach((r) => {
      out.push({
        staffKey: String(r.display_name || r.employee_id || '').split(' ')[0].toLowerCase(),
        employeeId: String(r.employee_id),
        staffName: String(r.display_name || r.employee_display_name || r.employee_id),
        positionCode: normRole(r.position_code || 'WAITER'),
      });
    });
    return out;
  }

  function resolveStaffIdentity(opts = {}) {
    const rawId = String(opts.employeeId || opts.staffId || '').trim();
    const rawKey = String(opts.staffKey || '').trim().toLowerCase();
    const dir = resolveBranchStaffDirectory();
    const found = dir.find((d) =>
      (rawId && (d.employeeId === rawId || d.staffKey === rawId.toLowerCase())) ||
      (rawKey && (d.staffKey === rawKey || d.employeeId === rawKey)),
    );
    if (found) {
      return {
        employeeId: opts.employeeId || found.employeeId,
        staffKey: opts.staffKey ? String(opts.staffKey).toLowerCase() : found.staffKey,
        staffName: opts.staffName || found.staffName,
        positionCode: normRole(opts.positionCode || found.positionCode),
      };
    }
    const ctx = store() && store().resolveEmployeeContext ? store().resolveEmployeeContext() : { employeeId: 'staff_me', staffName: 'Staff', positionCode: 'WAITER' };
    const cleanKey = rawKey || rawId.replace(/^staff_/, '').toLowerCase() || ctx.employeeId.replace(/^staff_/, '');
    return {
      employeeId: opts.employeeId || (rawKey ? 'staff_' + cleanKey : ctx.employeeId),
      staffKey: cleanKey,
      staffName: opts.staffName || ctx.staffName || cleanKey,
      positionCode: normRole(opts.positionCode || ctx.positionCode),
    };
  }

  function resolveClusterLevel(totalPoints, positionCode) {
    const role = normRole(positionCode);
    const st = store();
    const state = st ? st.loadMatrixState() : {};
    const matrix = (state.role_matrices && state.role_matrices[role]) || (st ? st.defaultRoleScheduleMatrix(role) : null);
    const rules = (matrix && matrix.level_rules) || (st ? st.defaultLevelRules() : { '1': { min_points: 0 }, '2': { min_points: 100 }, '3': { min_points: 250 }, '4': { min_points: 500 }, '5': { min_points: 800 } });
    const pts = Math.max(0, Number(totalPoints) || 0);
    const level = st ? st.resolveLevelFromPoints(pts, rules) : 1;
    const nextLevel = level < 5 ? level + 1 : null;
    const nextMin = nextLevel && rules[String(nextLevel)] ? rules[String(nextLevel)].min_points : pts;
    const prevMin = rules[String(level)] ? rules[String(level)].min_points : 0;
    const span = Math.max(1, nextMin - prevMin);
    return {
      positionCode: role,
      clusterLabel: CLUSTER_LABELS[role] || { ar: role, en: role },
      level,
      totalPoints: pts,
      nextLevel,
      pointsToNext: nextLevel ? Math.max(0, nextMin - pts) : 0,
      progressPct: nextLevel ? Math.min(100, Math.round(((pts - prevMin) * 100) / span)) : 100,
      privileges: rules[String(level)] || {},
    };
  }

  function recordPointsEvent(opts = {}) {
    if (!isMeritEnabled()) return { ok: false, code: 'FEATURE_DISABLED', message: 'Points disabled in simple schedule mode' };
    const st = store();
    if (!st) return { ok: false, code: 'NO_STORE', message: 'Schedule store not loaded' };
    const idn = resolveStaffIdentity(opts);
    const source = String(opts.source || 'manager_adjustment');
    const delta = opts.pointsDelta !== undefined ? Math.trunc(Number(opts.pointsDelta) || 0) : (POINTS_RULES[source] || 0);
    if (delta === 0 && opts.allowZero !== true) return { ok: false, code: 'ZERO_DELTA', message: 'Point delta is 0' };

    const state = st.loadMatrixState();
    state.points_by_employee = state.points_by_employee || {};
    state.points_ledger = Array.isArray(state.points_ledger) ? state.points_ledger : [];

    const prevPts = Number(state.points_by_employee[idn.employeeId] || 0);
    const prevLvl = resolveClusterLevel(prevPts, idn.positionCode).level;
    const nextPts = Math.max(0, prevPts + delta);
    const evt = {
      id: 'pts_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      employee_id: idn.employeeId,
      staff_key: idn.staffKey,
      staff_name: idn.staffName,
      position_code: idn.positionCode,
      business_date: opts.businessDate || todayISO(),
      source,
      points_delta: delta,
      actor_role: opts.actorRole || 'manager',
      note: opts.note || null,
      created_at: new Date().toISOString(),
    };
    state.points_ledger.push(evt);
    state.points_by_employee[idn.employeeId] = nextPts;
    st.saveMatrixState(state);

    const lvlInfo = resolveClusterLevel(nextPts, idn.positionCode);
    if (FOH.cloudSync && FOH.cloudSync.apiCall) {
      FOH.cloudSync.apiCall('POST', '/v1/foh-opening/points/events', {
        employee_id: idn.employeeId, staff_name: idn.staffName, position_code: idn.positionCode,
        business_date: evt.business_date, source: evt.source, points_delta: evt.points_delta,
        actor_role: evt.actor_role, note: evt.note,
      });
    }
    return {
      ok: true, event: evt, employeeId: idn.employeeId, positionCode: idn.positionCode,
      totalPoints: nextPts, previousLevel: prevLvl, currentLevel: lvlInfo.level, leveledUp: lvlInfo.level > prevLvl,
    };
  }

  function awardChecklistSignoffPoints(opts = {}) {
    const inc = Number(opts.incompleteCount || 0);
    const isClean = inc === 0;
    const source = isClean ? 'checklist_approved' : 'checklist_rejected';
    const delta = isClean ? POINTS_RULES.checklist_approved : POINTS_RULES.checklist_rejected;
    const bDate = opts.date || todayISO();
    const sType = opts.shift || 'opening';
    const targets = [];

    const loadClaimsFn = (FOH.sectionClaims && FOH.sectionClaims.loadClaims) || (FOH.sheetState && FOH.sheetState.loadClaims);
    if (loadClaimsFn) {
      const claims = loadClaimsFn() || {};
      const runClaims = claims[bDate + '|' + sType] || {};
      for (const c of Object.values(runClaims)) {
        if (c && (c.by || c.staffId)) targets.push({ staffId: c.staffId || c.by, staffKey: String(c.by || c.staffId).split(' ')[0].toLowerCase(), staffName: c.by });
      }
    }
    if (!targets.length && opts.fallbackStaff) targets.push(opts.fallbackStaff);
    if (!targets.length) {
      const ctx = store() ? store().resolveEmployeeContext() : { employeeId: 'staff_ali', staffName: 'Staff' };
      targets.push({ employeeId: ctx.employeeId, staffName: ctx.staffName });
    }
    const seen = new Set();
    return targets.filter((t) => {
      const idn = resolveStaffIdentity(t);
      if (seen.has(idn.employeeId)) return false;
      seen.add(idn.employeeId);
      return true;
    }).map((t) => recordPointsEvent({
      ...t, businessDate: bDate, source, pointsDelta: delta,
      actorRole: 'supervisor_1', note: `${sType} checklist (${inc} incomplete)`,
    }));
  }

  function awardInventoryCountPoints(opts = {}) {
    const staffId = opts.staffId || 'staff_ali';
    const deficits = Array.isArray(opts.deficits) ? opts.deficits : [];
    const hasPenalty = Boolean(opts.hasUnexcusedShortage) || deficits.some((d) => d && d.reason === 'writeoff' && Number(d.deficit || 0) >= 3);
    const source = hasPenalty ? 'inventory_missed' : 'inventory_approved';
    const delta = hasPenalty ? POINTS_RULES.inventory_missed : POINTS_RULES.inventory_approved;
    return recordPointsEvent({
      staffId,
      staffKey: String(staffId).replace(/^staff_/, '').toLowerCase(),
      businessDate: todayISO(),
      source,
      pointsDelta: delta,
      actorRole: 'manager',
      note: `Inventory ${opts.categoryId || ''} (${opts.weekKey || ''})`.trim(),
    });
  }

  function collectRosterCandidates(state) {
    const map = new Map();
    const put = (raw) => {
      const idn = resolveStaffIdentity(raw);
      if (!map.has(idn.employeeId)) map.set(idn.employeeId, { ...idn, totalPoints: Number((state.points_by_employee && state.points_by_employee[idn.employeeId]) || 0) });
    };
    resolveBranchStaffDirectory().forEach((d) => put(d));
    Object.keys(state.points_by_employee || {}).forEach((empId) => put({ employeeId: empId }));
    (state.points_ledger || []).forEach((ev) => put({ employeeId: ev.employee_id, staffKey: ev.staff_key, staffName: ev.staff_name, positionCode: ev.position_code }));
    return [...map.values()];
  }

  function computeClusterScoresAndMeritPool(opts = {}) {
    if (!isMeritEnabled()) return { scores: [], starEmployeeId: null, starEmployee: null, meritPoolFils: 0, meritPoolJOD: '0.000', minEligibleLevel: 2 };
    const st = store();
    const state = st ? st.loadMatrixState() : { points_by_employee: {}, points_ledger: [], live_attendance_logs: [] };
    const weekSet = opts.weekStart && st ? new Set(st.datesInIsoWeek(opts.weekStart).map((d) => d.date)) : null;
    const minLvl = Number(opts.minEligibleLevel || 2);
    const poolJod = opts.meritPoolJOD !== undefined ? Number(opts.meritPoolJOD) : 35;
    const ledger = Array.isArray(state.points_ledger) ? state.points_ledger : [];
    const logs = Array.isArray(state.live_attendance_logs) ? state.live_attendance_logs : [];

    const draft = collectRosterCandidates(state).map((emp) => {
      const empEvs = ledger.filter((e) => e.employee_id === emp.employeeId);
      const weekEvs = weekSet ? empEvs.filter((e) => weekSet.has(e.business_date)) : empEvs;
      const weeklyPts = weekEvs.length ? weekEvs.reduce((s, e) => s + Number(e.points_delta || 0), 0) : Math.max(0, emp.totalPoints);
      const noShowEv = weekEvs.some((e) => e.source === 'no_show_penalty');
      const noShowLog = logs.some((l) => l.employee_id === emp.employeeId && l.status === 'NO_SHOW' && (!weekSet || weekSet.has(l.business_date)));
      const lvlInfo = resolveClusterLevel(emp.totalPoints, emp.positionCode);
      const hasNoShow = noShowEv || noShowLog;
      return {
        ...emp, current_level: lvlInfo.level, clusterLabel: lvlInfo.clusterLabel, weekly_points: Math.max(0, weeklyPts),
        has_no_show_this_week: hasNoShow, merit_eligible: lvlInfo.level >= minLvl && weeklyPts > 0,
      };
    });

    const starCandidates = draft.filter((d) => d.weekly_points > 0 && !d.has_no_show_this_week)
      .sort((a, b) => b.weekly_points - a.weekly_points || b.totalPoints - a.totalPoints || a.employeeId.localeCompare(b.employeeId));
    const starEmployeeId = starCandidates[0] ? starCandidates[0].employeeId : null;

    const weights = draft.map((d) => (d.merit_eligible ? d.weekly_points : 0));
    const calc = FOH.tipsCalc;
    const poolFils = calc ? calc.toFils(poolJod) : Math.round(poolJod * 1000);
    const filsShares = calc ? calc.distributeFils(poolFils, weights) : weights.map(() => 0);
    const bpShares = calc ? calc.distributeFils(10000, weights) : weights.map(() => 0);

    const scores = draft.map((d, idx) => ({
      ...d,
      is_star_of_week: d.employeeId === starEmployeeId,
      merit_fils: filsShares[idx] || 0,
      merit_jod: calc ? calc.formatJod(filsShares[idx] || 0) : '0.000',
      merit_share_bp: bpShares[idx] || 0,
      merit_share_pct: Number(((bpShares[idx] || 0) / 100).toFixed(2)),
    }));
    const starEmployee = scores.find((s) => s.is_star_of_week) || null;
    return { scores, starEmployeeId, starEmployee, meritPoolFils: poolFils, meritPoolJOD: calc ? calc.formatJod(poolFils) : '0.000', minEligibleLevel: minLvl };
  }

  function renderMeritStarBanner(opts = {}) {
    const ar = opts.ar !== undefined ? opts.ar : true;
    const res = computeClusterScoresAndMeritPool({ meritPoolJOD: opts.meritPoolJOD !== undefined ? opts.meritPoolJOD : 35, minEligibleLevel: opts.minEligibleLevel || 2 });
    const card = el('section', 'card merit-pool-card');
    const headRow = el('div', 'merit-head-row');
    headRow.append(el('h3', '', ar ? '🏆 نقطة المجتهدين ونجم الأسبوع (Cluster Level 2+)' : '🏆 Merit Tip Pool & Star of the Week'));
    if (FOH.employeeSystemGuide && FOH.employeeSystemGuide.openEmployeeGuideModal) {
      const gBtn = el('button', 'merit-guide-pill', ar ? '📖 قواعد النقاط والتبس' : '📖 Merit Rules');
      gBtn.type = 'button';
      gBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        FOH.employeeSystemGuide.openEmployeeGuideModal('merit_tips');
      });
      headRow.append(gBtn);
    }
    card.append(headRow);

    if (res.starEmployee) {
      const starRow = el('div', 'merit-star-spotlight');
      starRow.append(
        el('b', '', '⭐ ' + (ar ? 'نجم الأسبوع: ' : 'Star of the Week: ') + res.starEmployee.staffName),
        el('span', 'dayoff-badge approved', `${res.starEmployee.positionCode} · Lv ${res.starEmployee.current_level} · ${res.starEmployee.weekly_points} pts`)
      );
      card.append(starRow);
    }

    const list = el('div', '');
    list.style.marginTop = '8px';
    res.scores.filter((s) => s.merit_fils > 0 || s.has_no_show_this_week).forEach((s) => {
      const row = el('div', 'dayoff-item merit-score-row');
      const label = `${s.staffName} (${s.positionCode} · Lv ${s.current_level})`;
      const badge = s.has_no_show_this_week
        ? (ar ? 'مستبعد (No-Show)' : 'Disqualified')
        : `${s.merit_jod} JOD (${s.merit_share_pct}%)`;
      row.append(el('span', '', label), el('b', 'merit-amount', badge));
      list.append(row);
    });
    card.append(list);
    return card;
  }

  if (FOH.scheduleMatrixStore) {
    Object.assign(FOH.scheduleMatrixStore, {
      recordPointsEvent,
      computeClusterScoresAndMeritPool,
      awardChecklistSignoffPoints,
      awardInventoryCountPoints,
    });
  }

  FOH.pointsMeritEngine = {
    POINTS_RULES,
    ROLE_CLUSTERS,
    CLUSTER_LABELS,
    resolveStaffIdentity,
    resolveClusterLevel,
    recordPointsEvent,
    awardChecklistSignoffPoints,
    awardInventoryCountPoints,
    computeClusterScoresAndMeritPool,
    renderMeritStarBanner,
  };
})(window.FOH = window.FOH || {});
