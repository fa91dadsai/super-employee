// foh-opening/js/domains/cloud/cloud-sync.js
// Supabase Cloud Synchronizer & Operational Event Relay
(function (FOH) {
  'use strict';

  const SUPABASE_URL = 'https://jncnbwwhjmouxptqfjaz.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_82pr7lscQZiCiyxUT_TTEA_J9IhKuz1';
  const S = FOH.state;
  let cachedTodayRoster = null;

  function getTodayRoster() {
    return cachedTodayRoster;
  }

  function clearSessionCache() {
    cachedTodayRoster = null;
  }

  function getMyScheduleEntry() {
    if (!cachedTodayRoster) return null;
    if (cachedTodayRoster.my_entry) return cachedTodayRoster.my_entry;
    const sess = getSession();
    const ident = (sess && (sess.employeeId || sess.displayName || sess.username)) || '';
    return findEmployeeEntry(ident);
  }

  function findEmployeeEntry(identifier) {
    if (!cachedTodayRoster || !Array.isArray(cachedTodayRoster.entries) || !identifier) return null;
    const needle = String(identifier).trim().toLowerCase();
    if (!needle) return null;
    return cachedTodayRoster.entries.find((e) =>
      String(e.employee_id || '').toLowerCase() === needle ||
      String(e.employee_display_name || '').toLowerCase() === needle ||
      String(e.employee_display_name || '').toLowerCase().startsWith(needle + ' ')
    ) || null;
  }

  function getEmployeeOffKind(identifier, fallbackStaffId) {
    const entry = findEmployeeEntry(identifier);
    if (entry && ['off', 'leave', 'comp_off'].includes(entry.preset_kind)) {
      return entry.preset_name || String(entry.preset_kind).toUpperCase();
    }
    if (fallbackStaffId && FOH.dayOff && FOH.dayOff.isStaffOffToday && FOH.dayOff.isStaffOffToday(fallbackStaffId)) {
      return 'OFF';
    }
    return null;
  }

  function applyTodayRosterToRun(roster) {
    if (!roster) return;
    cachedTodayRoster = roster;
    const sess = getSession();
    if (sess) {
      if (roster.my_employee_id) sess.employeeId = roster.my_employee_id;
      if (roster.my_entry) sess.todayRosterEntry = roster.my_entry;
    }
    const entries = Array.isArray(roster.entries) ? roster.entries.filter((e) => e.preset_kind === 'work') : [];
    if (!entries.length || !S || !S.run) return;
    const findLead = (kw) => entries.find((e) => String(e.position_name || '').toLowerCase().includes(kw));
    const sup = findLead('super') || findLead('مشرف');
    const cap = findLead('capt') || findLead('كابتن');
    const ast = entries.find((e) => e !== sup && e !== cap);
    let dirty = false;
    if (!S.run.supervisor && sup) { S.run.supervisor = sup.employee_display_name; dirty = true; }
    if (!S.run.captain && cap) { S.run.captain = cap.employee_display_name; dirty = true; }
    if (!S.run.assistant && ast) { S.run.assistant = ast.employee_display_name; dirty = true; }
    if (dirty && FOH.store && FOH.store.saveRun) FOH.store.saveRun(S.date, S.run);
  }

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
  }

  function getSheetType() {
    return FOH.threeShifts ? FOH.threeShifts.getActiveSheetType() : 'opening';
  }

  function saveClaims(c) {
    if (FOH.sectionClaims && FOH.sectionClaims.saveClaims) FOH.sectionClaims.saveClaims(c);
    else if (FOH.sheetState && FOH.sheetState.saveClaims) FOH.sheetState.saveClaims(c);
  }

  function loadClaims() {
    if (FOH.sectionClaims && FOH.sectionClaims.loadClaims) return FOH.sectionClaims.loadClaims();
    return FOH.sheetState && FOH.sheetState.loadClaims ? FOH.sheetState.loadClaims() : {};
  }

  function saveDayOffList(list) {
    if (FOH.dayOff && FOH.dayOff.saveDayOffList) FOH.dayOff.saveDayOffList(list);
  }

  function saveClosingRun(d, r) {
    if (FOH.sheetState && FOH.sheetState.saveClosingRun) FOH.sheetState.saveClosingRun(d, r);
  }

  function saveMidRun(d, r) {
    if (FOH.sheetState && FOH.sheetState.saveMidRun) FOH.sheetState.saveMidRun(d, r);
  }

  // ---- Cloud API Client (/v1/foh-opening/*) ----
  function maybeEnqueueOffline(method, path, body, idempotencyKey, shouldEnqueue) {
    if (!shouldEnqueue || method === 'GET' || !FOH.cloudOutbox || typeof FOH.cloudOutbox.enqueue !== 'function') return;
    FOH.cloudOutbox.enqueue({ method, path, body, opId: idempotencyKey });
  }

  async function apiRequest(method, path, body, opts = {}) {
    const cleanMethod = String(method || 'GET').toUpperCase();
    const enqueueIfOffline = !!opts.enqueueIfOffline;
    const session = getSession();
    const idempotencyKey = opts.idempotencyKey || (
      cleanMethod !== 'GET'
        ? ((typeof crypto !== 'undefined' && crypto.randomUUID && crypto.randomUUID()) ||
          'foh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10))
        : null
    );
    if (!session || !session.accessToken || !session.tenantId || !session.branchId) {
      maybeEnqueueOffline(cleanMethod, path, body, idempotencyKey, enqueueIfOffline);
      return { ok: false, status: 401, data: null, error: { code: 'UNAUTHENTICATED', message: 'Missing active cloud session' } };
    }
    try {
      const headers = {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${session.accessToken}`,
        'x-tenant-id': session.tenantId,
        'x-branch-id': session.branchId,
      };
      if (cleanMethod !== 'GET') {
        headers['Content-Type'] = 'application/json';
        if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
      }
      const res = await fetch(`${SUPABASE_URL}/functions/v1/api${path}`, {
        method: cleanMethod,
        headers,
        body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status >= 500) maybeEnqueueOffline(cleanMethod, path, body, idempotencyKey, enqueueIfOffline);
        const errObj = (json && json.error) || { code: 'HTTP_' + res.status, message: (json && json.message) || res.statusText || 'Request failed' };
        return { ok: false, status: res.status, data: null, error: errObj };
      }
      const data = json && Object.prototype.hasOwnProperty.call(json, 'data') ? json.data : json;
      return { ok: true, status: res.status, data, error: null };
    } catch {
      maybeEnqueueOffline(cleanMethod, path, body, idempotencyKey, enqueueIfOffline);
      return { ok: false, status: 0, data: null, error: { code: 'OFFLINE', message: 'Network unavailable' } };
    }
  }

  async function apiCall(method, path, body, enqueueIfOffline = true) {
    const res = await apiRequest(method, path, body, { enqueueIfOffline });
    return res.ok ? res.data : null;
  }

  async function syncFromCloud() {
    const sheetType = getSheetType();
    const boot = await apiCall('GET', `/v1/foh-opening/bootstrap?date=${encodeURIComponent(S.date)}&sheet_type=${encodeURIComponent(sheetType)}`);
    if (!boot) return;
    if (boot.today_roster) {
      applyTodayRosterToRun(boot.today_roster);
    }
    if (Array.isArray(boot.day_off_requests)) {
      saveDayOffList(
        boot.day_off_requests.map((r) => ({
          id: r.id,
          employeeId: r.employee_id || null,
          staffId: r.staff_id,
          staffName: r.staff_name,
          date: r.business_date,
          kind: r.request_kind,
          preferredDow: r.preferred_dow,
          reason: r.reason || '',
          status: r.status,
          syncedToSchedule: !!r.synced_to_schedule,
          reviewedBy: r.reviewed_by_name || '',
        }))
      );
    }
    if (!boot.run) {
      FOH.app.render();
      return;
    }
    if (boot.run.checked && typeof boot.run.checked === 'object') {
      Object.entries(boot.run.checked).forEach(([itemId, val]) => {
        S.run.checked[itemId] = typeof val === 'object' && val !== null ? val.at || FOH.time.nowHM() : String(val);
      });
      if (sheetType === 'closing') saveClosingRun(S.date, S.run); else if (sheetType === 'mid') saveMidRun(S.date, S.run);
      else FOH.store.saveRun(S.date, S.run);
    }
    const remoteClaims = boot.run.section_claims || boot.run.claimed_sections;
    if (remoteClaims && typeof remoteClaims === 'object') {
      const claims = loadClaims();
      const runKey = S.date + '|' + sheetType;
      claims[runKey] = claims[runKey] || {};
      Object.entries(remoteClaims).forEach(([sid, val]) => {
        const who = val && (val.user_name || val.by_name);
        const at = val && (val.claimed_at || val.at || '');
        if (who) claims[runKey][sid] = { by: who, at: at.slice(11, 16) };
      });
      saveClaims(claims);
    }
    FOH.app.render();
  }



  FOH.cloudSync = {
    apiRequest,
    apiCall,
    clearSessionCache,
    syncFromCloud,
    getTodayRoster,
    getMyScheduleEntry,
    findEmployeeEntry,
    getEmployeeOffKind,
    applyTodayRosterToRun,
  };
})(window.FOH = window.FOH || {});
