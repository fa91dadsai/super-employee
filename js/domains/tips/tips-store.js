// foh-opening/js/domains/tips/tips-store.js
// State Store, Attendance Auto-Sync & Advances Ledger Persistence
(function (FOH) {
  'use strict';

  const TIPS_KEY = 'super-employee.tips.v1';

  function defaultTipsData() {
    return {
      weekLabel: '2026-W44 (26 Oct – 01 Nov)',
      totalPoolJOD: 420.0,
      basePoolJOD: 420.0,
      totalCashJOD: 0,
      totalVisaJOD: 0,
      dailyEntries: {},
      staff: {
        fadi: {
          name: 'Fadi (Supervisor)',
          role: 'Supervisor',
          points: 150,
          workedDays: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Fri'],
          hours: 48,
          withdrawals: [
            { id: 'w1', date: '2026-10-28', amountJOD: 25.0, note: 'سلفة نقدية منتصف الأسبوع', recordedBy: 'Supervisor' },
          ],
        },
        ali: {
          name: 'Ali (Captain)',
          role: 'Captain',
          points: 120,
          workedDays: ['Sat', 'Sun', 'Mon', 'Tue', 'Thu', 'Fri'],
          hours: 46,
          withdrawals: [
            { id: 'w2', date: '2026-10-29', amountJOD: 15.0, note: 'سلفة نقدية', recordedBy: 'Supervisor' },
          ],
        },
        sara: {
          name: 'Sara (Waiter)',
          role: 'Waiter',
          points: 100,
          workedDays: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed'],
          hours: 40,
          withdrawals: [
            { id: 'w3', date: '2026-10-27', amountJOD: 10.0, note: 'سلفة مواصلات', recordedBy: 'Supervisor' },
            { id: 'w4', date: '2026-10-30', amountJOD: 10.0, note: 'سحبة من التبس', recordedBy: 'Supervisor' },
          ],
        },
        maher: {
          name: 'Maher (Bartender)',
          role: 'Bartender',
          points: 110,
          workedDays: ['Sat', 'Sun', 'Tue', 'Wed', 'Thu', 'Fri'],
          hours: 45,
          withdrawals: [],
        },
      },
    };
  }

  function syncStaffFromRoster(db) {
    const target = db || loadTipsData();
    const roster = (FOH.state && FOH.state.tpl && FOH.state.tpl.staff) || [];
    const roles = (FOH.state && FOH.state.tpl && FOH.state.tpl.roles) || [];
    const roleMap = new Map(roles.map((r) => [r.id, r.name]));
    let changed = false;

    roster.filter((m) => m.active !== false).forEach((m) => {
      const existingKey = Object.keys(target.staff || {}).find(
        (k) => k === m.id || (target.staff[k] && (target.staff[k].staffId === m.id || target.staff[k].name === m.name))
      );
      if (existingKey) return;
      const cleanKey = (m.id || m.name || ('emp_' + Math.random().toString(36).slice(2, 6))).toLowerCase().replace(/[^a-z0-9_]/g, '_');
      target.staff[cleanKey] = {
        staffId: m.id,
        name: m.name,
        role: roleMap.get(m.role) || m.role || 'Staff',
        points: 100,
        workedDays: [],
        hours: 0,
        withdrawals: [],
      };
      changed = true;
    });
    if (changed && !db) saveTipsData(target);
    return target;
  }

  function loadTipsData() {
    try {
      const raw = FOH.safeJsonParse(localStorage.getItem(TIPS_KEY), 'null');
      if (raw && raw.staff) {
        if (!raw.dailyEntries) raw.dailyEntries = {};
        if (typeof raw.basePoolJOD !== 'number') {
          raw.basePoolJOD = Object.keys(raw.dailyEntries).length ? 0 : (Number(raw.totalPoolJOD) || 0);
        }
        return syncStaffFromRoster(raw);
      }
    } catch (err) { /* Tips storage read fallback */ }
    return syncStaffFromRoster(defaultTipsData());
  }

  function recomputePoolTotals(db) {
    const entries = Object.values(db.dailyEntries || {});
    let cash = 0;
    let visa = 0;
    entries.forEach((e) => {
      cash += Number(e.cashJOD) || 0;
      visa += Number(e.visaJOD) || 0;
    });
    db.totalCashJOD = Math.round(cash * 1000) / 1000;
    db.totalVisaJOD = Math.round(visa * 1000) / 1000;
    const base = Number(db.basePoolJOD) || 0;
    db.totalPoolJOD = Math.round((base + db.totalCashJOD + db.totalVisaJOD) * 1000) / 1000;
  }

  function recordDailyTips(opts = {}) {
    const { date, cashJOD, visaJOD, recordedBy } = opts;
    const dStr = date || (FOH.time ? FOH.time.todayISO() : new Date().toISOString().slice(0, 10));
    const cash = Math.max(0, Math.round((Number(cashJOD) || 0) * 1000) / 1000);
    const visa = Math.max(0, Math.round((Number(visaJOD) || 0) * 1000) / 1000);
    const db = loadTipsData();
    db.dailyEntries = db.dailyEntries || {};
    db.dailyEntries[dStr] = {
      cashJOD: cash,
      visaJOD: visa,
      totalJOD: Math.round((cash + visa) * 1000) / 1000,
      updatedBy: recordedBy || 'Manager',
      updatedAt: new Date().toISOString(),
    };
    recomputePoolTotals(db);
    saveTipsData(db);
    return db.dailyEntries[dStr];
  }

  function saveTipsData(data) {
    try {
      localStorage.setItem(TIPS_KEY, JSON.stringify(data));
    } catch (err) { /* Tips storage write fallback */ }
  }

  function getTodayDayCode() {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const bDate = (FOH.time && FOH.time.businessDateISO) ? FOH.time.businessDateISO() : ((FOH.state && FOH.state.date) ? FOH.state.date : null);
    if (bDate) {
      const d = new Date(bDate + 'T12:00:00');
      if (!isNaN(d.getTime())) return days[d.getDay()];
    }
    return days[new Date().getDay()];
  }

  function addAdvance(opts = {}, maybeAmount, maybeNote, maybeRecorder) {
    const isObj = typeof opts === 'object' && opts !== null && !Array.isArray(opts);
    const staffKey = isObj ? opts.staffKey : String(opts || '');
    const amountJOD = isObj ? opts.amountJOD : maybeAmount;
    const note = isObj ? opts.note : maybeNote;
    const recordedBy = isObj ? opts.recordedBy : maybeRecorder;
    const db = loadTipsData();
    if (!db.staff || !db.staff[staffKey]) return null;
    const emp = db.staff[staffKey];
    emp.withdrawals = emp.withdrawals || [];
    const entry = {
      id: 'w_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      date: FOH.time ? FOH.time.todayISO() : new Date().toISOString().slice(0, 10),
      timeHM: FOH.time ? FOH.time.nowHM() : '',
      amountJOD: Number(amountJOD),
      note: note || '',
      recordedBy: recordedBy || 'Manager',
    };
    emp.withdrawals.push(entry);
    saveTipsData(db);
    return entry;
  }

  function deleteAdvance(opts = {}) {
    const { staffKey, advanceId } = opts;
    const db = loadTipsData();
    if (!db.staff || !db.staff[staffKey]) return false;
    const emp = db.staff[staffKey];
    const prevLen = (emp.withdrawals || []).length;
    emp.withdrawals = (emp.withdrawals || []).filter((w) => w.id !== advanceId);
    saveTipsData(db);
    return emp.withdrawals.length < prevLen;
  }

  function toggleWorkedDay(opts = {}) {
    const { staffKey, dayCode } = opts;
    const db = loadTipsData();
    if (!db.staff || !db.staff[staffKey]) return false;
    const emp = db.staff[staffKey];
    emp.workedDays = Array.isArray(emp.workedDays) ? emp.workedDays : [];
    if (emp.workedDays.includes(dayCode)) {
      emp.workedDays = emp.workedDays.filter((d) => d !== dayCode);
    } else {
      emp.workedDays.push(dayCode);
    }
    emp.hours = emp.workedDays.length * 8;
    saveTipsData(db);
    return true;
  }

  function syncAttendanceFromRuns(staffKey) {
    const st = FOH.state;
    if (!st || !st.run || !st.run.checked || !staffKey) return false;

    // Check if staff actually holds an active section claim or sealed a shift today
    let workedToday = false;
    const loadClaimsFn = (FOH.sectionClaims && FOH.sectionClaims.loadClaims) || (FOH.sheetState && FOH.sheetState.loadClaims);
    if (loadClaimsFn) {
      const claims = loadClaimsFn() || {};
      const sType = (FOH.sheetState.getSheetType || FOH.sheetState.getActiveSheetType) ? (FOH.sheetState.getSheetType ? FOH.sheetState.getSheetType() : FOH.sheetState.getActiveSheetType()) : 'opening';
      const runKey = (st.date || '') + '|' + sType;
      const activeClaims = claims[runKey] || {};
      workedToday = Object.values(activeClaims).some((c) => {
        const by = (c.by || '').toLowerCase();
        return by === staffKey.toLowerCase() || by.includes(staffKey.toLowerCase());
      });
    }
    if (!workedToday && FOH.shiftSealing && FOH.shiftSealing.getSeals) {
      const seals = Object.values(FOH.shiftSealing.getSeals() || {});
      workedToday = seals.some((s) => (s.outgoingUser || '').toLowerCase().includes(staffKey.toLowerCase()) || (s.incomingUser || '').toLowerCase().includes(staffKey.toLowerCase()));
    }
    if (!workedToday) return false;

    const todayCode = getTodayDayCode();
    const db = loadTipsData();
    if (!db.staff || !db.staff[staffKey]) return false;
    const emp = db.staff[staffKey];
    emp.workedDays = Array.isArray(emp.workedDays) ? emp.workedDays : [];
    if (!emp.workedDays.includes(todayCode)) {
      emp.workedDays.push(todayCode);
      emp.hours = emp.workedDays.length * 8;
      saveTipsData(db);
      return true;
    }
    return false;
  }

  function updateStaffPoints(opts = {}) {
    const { staffKey, points } = opts;
    const db = loadTipsData();
    if (!db.staff || !db.staff[staffKey]) return false;
    db.staff[staffKey].points = Math.max(0, Number(points) || 100);
    saveTipsData(db);
    return true;
  }

  function updateTotalPool(opts = {}) {
    const { totalPoolJOD } = opts;
    const db = loadTipsData();
    const target = Math.max(0, Number(totalPoolJOD) || 0);
    db.dailyEntries = db.dailyEntries || {};
    const dailySum = (Number(db.totalCashJOD) || 0) + (Number(db.totalVisaJOD) || 0);
    db.basePoolJOD = Math.round((target - dailySum) * 1000) / 1000;
    db.totalPoolJOD = Math.round(target * 1000) / 1000;
    saveTipsData(db);
    return true;
  }

  FOH.tipsStore = {
    defaultTipsData,
    loadTipsData,
    saveTipsData,
    recordDailyTips,
    syncStaffFromRoster,
    addAdvance,
    deleteAdvance,
    toggleWorkedDay,
    syncAttendanceFromRuns,
    updateStaffPoints,
    updateTotalPool,
  };
})(window.FOH = window.FOH || {});

