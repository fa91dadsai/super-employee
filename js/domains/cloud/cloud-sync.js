// foh-opening/js/domains/cloud/cloud-sync.js
// Supabase Edge API client (token refresh, request ids, offline queueing) + roster/staff directory merge.
(function (FOH) {
  'use strict';

  const CONFIG = (FOH.sessionAuth && FOH.sessionAuth.CONFIG) || {
    url: 'https://jncnbwwhjmouxptqfjaz.supabase.co',
    anonKey: 'sb_publishable_82pr7lscQZiCiyxUT_TTEA_J9IhKuz1',
  };
  const S = FOH.state;
  const OFF_KINDS = ['off', 'leave', 'comp_off'];
  const RETRYABLE = (status) => status === 0 || status === 401 || status === 429 || status >= 500;
  let cachedTodayRoster = null;
  let syncing = null;
  let resyncTimer = 0;

  const normName = (v) => String(v || '').trim().toLowerCase();
  const entryName = (e) => (e && (e.display_name ?? e.employee_display_name)) || '';

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
  }

  function getSheetType() {
    return FOH.threeShifts ? FOH.threeShifts.getActiveSheetType() : 'opening';
  }

  function getTodayRoster() {
    return cachedTodayRoster;
  }

  function clearSessionCache() {
    cachedTodayRoster = null;
    clearTimeout(resyncTimer);
    if (FOH.cloudHydrate && FOH.cloudHydrate.clear) FOH.cloudHydrate.clear();
  }

  function findEmployeeEntry(identifier) {
    if (!cachedTodayRoster || !Array.isArray(cachedTodayRoster.entries) || !identifier) return null;
    const needle = normName(identifier);
    if (!needle) return null;
    return cachedTodayRoster.entries.find((e) =>
      normName(e.employee_id) === needle || normName(entryName(e)) === needle || normName(entryName(e)).startsWith(needle + ' ')
    ) || null;
  }

  function getMyScheduleEntry() {
    if (!cachedTodayRoster) return null;
    if (cachedTodayRoster.my_entry) return cachedTodayRoster.my_entry;
    const sess = getSession();
    return findEmployeeEntry((sess && (sess.employeeId || sess.displayName || sess.username)) || '');
  }

  function getEmployeeOffKind(identifier, fallbackStaffId) {
    const entry = findEmployeeEntry(identifier);
    if (entry && OFF_KINDS.includes(entry.preset_kind)) return entry.preset_name || String(entry.preset_kind).toUpperCase();
    if (fallbackStaffId && FOH.dayOff && FOH.dayOff.isStaffOffToday && FOH.dayOff.isStaffOffToday(fallbackStaffId)) return 'OFF';
    return null;
  }

  // ---- Cloud staff directory → local S.tpl.staff (cloud fields only; local HR fields stay) ----
  function localStaffList() {
    return S && S.tpl && Array.isArray(S.tpl.staff) ? S.tpl.staff : [];
  }

  function findLocalStaff(list, cloudId, name) {
    const byCloud = cloudId ? list.find((p) => p.cloudEmployeeId === cloudId) : null;
    if (byCloud) return byCloud;
    const needle = normName(name);
    return needle ? list.find((p) => !p.cloudEmployeeId && normName(p.name) === needle) || null : null;
  }

  function isArchivedRosterEntry(entry) {
    if (entry.archived === true) return true;
    const list = localStaffList();
    const cloudId = entry.employee_id ? String(entry.employee_id) : '';
    const person = (cloudId && list.find((p) => p.cloudEmployeeId === cloudId)) ||
      list.find((p) => normName(p.name) === normName(entryName(entry)));
    return Boolean(person && (person.active === false || person.archived === true));
  }

  function shiftTextFromEntry(entry) {
    if (OFF_KINDS.includes(entry.preset_kind)) return entry.preset_name || String(entry.preset_kind).toUpperCase();
    if (entry.start_time && entry.end_time) return String(entry.start_time).slice(0, 5) + '–' + String(entry.end_time).slice(0, 5);
    return entry.preset_name || undefined;
  }

  function upsertCloudStaff(list, patch) {
    const existing = findLocalStaff(list, patch.cloudEmployeeId, patch.name);
    if (!existing) {
      const id = FOH.store && FOH.store.uid ? FOH.store.uid() : 'cloud_' + patch.cloudEmployeeId;
      list.push({ id, role: '', inv: true, active: true, ...patch });
      return true;
    }
    let dirty = false;
    Object.keys(patch).forEach((key) => {
      if (patch[key] !== undefined && existing[key] !== patch[key]) {
        existing[key] = patch[key];
        dirty = true;
      }
    });
    return dirty;
  }

  function directoryRowsOf(payload) {
    if (Array.isArray(payload)) return payload;
    return payload && Array.isArray(payload.items) ? payload.items : [];
  }

  // Syncs cloudEmployeeId / name / phone / active / today's shift; never touches lockerNumber,
  // healthCert*, uniform, inviteCode, canEditChecklist, inv or nickname. Returns the change count.
  function mergeCloudStaffIntoLocal(entries, directoryRows) {
    if (!S || !S.tpl) return 0;
    if (!Array.isArray(S.tpl.staff)) S.tpl.staff = [];
    const list = S.tpl.staff;
    let changed = 0;
    directoryRowsOf(directoryRows).forEach((row) => {
      const name = row && (row.display_name || row.name_en || row.name_ar || row.name);
      if (!row || !row.id || !name) return;
      const patch = { cloudEmployeeId: String(row.id), name };
      // Only an explicit archive flag archives; a plain row never re-activates a locally archived person.
      if (row.archived_at || row.archived === true) patch.active = false;
      if (row.phone) patch.phone = row.phone;
      if (upsertCloudStaff(list, patch)) changed += 1;
    });
    (Array.isArray(entries) ? entries : []).forEach((entry) => {
      if (!entry || !entry.employee_id || !entryName(entry)) return;
      const patch = { cloudEmployeeId: String(entry.employee_id), name: entryName(entry), shift: shiftTextFromEntry(entry) };
      if (upsertCloudStaff(list, patch)) changed += 1;
    });
    return changed;
  }

  // Managers only; 401/403/404/offline are ignored and a GET is never queued to the outbox.
  async function syncCloudStaffDirectory(roster) {
    if (!S || !S.tpl) return;
    const sess = getSession();
    const res = sess && sess.isManager
      ? await apiRequest('GET', '/v1/core/employees/directory', undefined, { enqueueIfOffline: false })
      : null;
    const changed = mergeCloudStaffIntoLocal(roster && roster.entries, res && res.ok ? res.data : []);
    if (changed && FOH.store && FOH.store.saveTemplate) FOH.store.saveTemplate(S.tpl);
  }

  function applyTodayRosterToRun(roster) {
    if (!roster) return;
    cachedTodayRoster = roster;
    const sess = getSession();
    if (sess) {
      if (roster.my_employee_id) sess.employeeId = roster.my_employee_id;
      if (roster.my_entry) sess.todayRosterEntry = roster.my_entry;
    }
    const entries = Array.isArray(roster.entries)
      ? roster.entries.filter((e) => e.preset_kind === 'work' && !isArchivedRosterEntry(e))
      : [];
    if (!entries.length || !S || !S.run) return;
    const findLead = (kw) => entries.find((e) => normName(e.position_name).includes(kw));
    const sup = findLead('super') || findLead('مشرف');
    const cap = findLead('capt') || findLead('كابتن');
    const ast = entries.find((e) => e !== sup && e !== cap);
    let dirty = false;
    if (!S.run.supervisor && sup) { S.run.supervisor = entryName(sup); dirty = true; }
    if (!S.run.captain && cap) { S.run.captain = entryName(cap); dirty = true; }
    if (!S.run.assistant && ast) { S.run.assistant = entryName(ast); dirty = true; }
    if (dirty && FOH.store && FOH.store.saveRun) FOH.store.saveRun(S.date, S.run);
  }

  // ---- Cloud API Client (/v1/*) ----
  function maybeEnqueue(req, shouldEnqueue) {
    if (!shouldEnqueue || req.method === 'GET' || !FOH.cloudOutbox || typeof FOH.cloudOutbox.enqueue !== 'function') return false;
    return Boolean(FOH.cloudOutbox.enqueue({ method: req.method, path: req.path, body: req.body, opId: req.idempotencyKey,
      photoId: req.photoId, photoField: req.photoField }));
  }

  function newKey() {
    return (typeof crypto !== 'undefined' && crypto.randomUUID && crypto.randomUUID()) ||
      'foh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  }

  function buildHeaders(session, req, extra) {
    const headers = Object.assign({}, extra || {}, {
      apikey: CONFIG.anonKey,
      Authorization: 'Bearer ' + session.accessToken,
      'x-tenant-id': session.tenantId,
      'x-branch-id': session.branchId,
    });
    if (req.method !== 'GET') {
      headers['Content-Type'] = 'application/json';
      headers['Idempotency-Key'] = req.idempotencyKey;
    }
    return headers;
  }

  function requestIdOf(res, json) {
    const fromBody = json && json.meta && json.meta.request_id;
    const fromHeader = res && res.headers && typeof res.headers.get === 'function' ? res.headers.get('x-request-id') : null;
    return fromBody || fromHeader || null;
  }

  async function sendOnce(session, req, opts) {
    let res;
    try {
      res = await fetch(CONFIG.url + '/functions/v1/api' + req.path, {
        method: req.method,
        headers: buildHeaders(session, req, opts.headers),
        body: req.body !== undefined && req.body !== null ? JSON.stringify(req.body) : undefined,
      });
    } catch (err) {
      return { ok: false, status: 0, data: null, requestId: null, error: { code: 'OFFLINE', message: 'Network unavailable' } };
    }
    const json = await res.json().catch(() => null);
    const requestId = requestIdOf(res, json);
    if (!res.ok) {
      const message = (json && json.message) || res.statusText || 'Request failed';
      return { ok: false, status: res.status, data: null, requestId, error: (json && json.error) || { code: 'HTTP_' + res.status, message } };
    }
    const data = json && Object.prototype.hasOwnProperty.call(json, 'data') ? json.data : json;
    return { ok: true, status: res.status, data, requestId, error: null };
  }

  async function apiRequest(method, path, body, opts = {}) {
    const req = { method: String(method || 'GET').toUpperCase(), path, body, photoId: opts.photoId, photoField: opts.photoField };
    req.idempotencyKey = opts.idempotencyKey || (req.method !== 'GET' ? newKey() : null);
    const refresh = FOH.sessionRefresh;
    if (refresh && refresh.ensureValidToken) await refresh.ensureValidToken();
    let session = getSession();
    // Writes are forbidden without a token; nothing is queued for anonymous devices.
    if (!session || !session.accessToken || !session.tenantId || !session.branchId) {
      return { ok: false, status: 401, data: null, requestId: null, queued: false,
        error: { code: 'UNAUTHENTICATED', message: 'Missing active cloud session' } };
    }
    let result = await sendOnce(session, req, opts);
    if (result.status === 401 && refresh && refresh.refreshNow) {
      const renewed = await refresh.refreshNow();
      session = getSession();
      if (renewed && renewed.ok && session) result = await sendOnce(session, req, opts);
    }
    result.queued = !result.ok && RETRYABLE(result.status) ? maybeEnqueue(req, Boolean(opts.enqueueIfOffline)) : false;
    return result;
  }

  async function apiCall(method, path, body, enqueueIfOffline = true) {
    const res = await apiRequest(method, path, body, { enqueueIfOffline });
    if (!res.ok && !res.queued && res.status >= 400 && res.status < 500 && res.status !== 401 && FOH.edit && FOH.edit.toast) {
      FOH.edit.toast((res.error && res.error.message) || `Sync error (${res.status})`);
    }
    return res.ok ? res.data : null;
  }

  async function runBootstrap() {
    const bootDate = S.date;
    const sheetType = getSheetType();
    const query = '?date=' + encodeURIComponent(bootDate) + '&sheet_type=' + encodeURIComponent(sheetType);
    const [res] = await Promise.all([
      apiRequest('GET', '/v1/foh-opening/bootstrap' + query),
      syncCloudStaffDirectory(null).catch(() => { /* Directory sync runs best-effort in parallel */ }),
    ]);
    if (!res.ok || !res.data) return res;
    if (S.date !== bootDate || getSheetType() !== sheetType) return res;
    if (res.data.today_roster) await syncCloudStaffDirectory(res.data.today_roster);
    if (FOH.cloudHydrate && FOH.cloudHydrate.applyBootstrap) FOH.cloudHydrate.applyBootstrap(res.data, sheetType);
    else if (res.data.today_roster) applyTodayRosterToRun(res.data.today_roster);
    if (FOH.app && FOH.app.render) FOH.app.render();
    return res;
  }

  // Single-flight bootstrap; hydration lives in cloud-hydrate.js.
  function syncFromCloud() {
    if (!syncing) {
      syncing = runBootstrap().finally(() => {
        syncing = null;
      });
    }
    return syncing;
  }

  // Debounced refetch hint (realtime events never mutate state directly).
  function scheduleResync(delayMs = 1500) {
    clearTimeout(resyncTimer);
    resyncTimer = setTimeout(() => {
      syncFromCloud();
    }, delayMs);
  }

  FOH.cloudSync = {
    apiRequest,
    apiCall,
    clearSessionCache,
    syncFromCloud,
    scheduleResync,
    getTodayRoster,
    getMyScheduleEntry,
    findEmployeeEntry,
    getEmployeeOffKind,
    applyTodayRosterToRun,
    mergeCloudStaffIntoLocal,
    entryName,
  };
})(window.FOH = window.FOH || {});
