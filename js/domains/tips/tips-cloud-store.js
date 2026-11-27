// foh-opening/js/domains/tips/tips-cloud-store.js
// Scoped Cloud Store & v27 Edge API Client for Tip Manager (Zero Demo Fallback)
(function (FOH) {
  'use strict';

  const CACHE_PREFIX = 'super-employee.tipsCloud.v1:';
  const MANAGER_ROLE_CODES = ['org_owner', 'company_admin', 'branch_manager'];

  let state = createEmptyState('');

  function createEmptyState(epochKey) {
    return {
      epochKey,
      managerDeniedByServer: false,
      myWeeksData: null,
      myWeeksSyncedAt: null,
      myWeeksOffline: false,
      bootstrap: null,
      selectedWeekId: null,
      weekDetailsById: {},
      weekSyncedAtById: {},
      weekOfflineById: {},
    };
  }

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
  }

  function isCloudSession(sess) {
    return Boolean(sess && sess.cloudConnected && sess.accessToken && sess.tenantId && sess.branchId);
  }

  function getEpochKey(sess) {
    if (!isCloudSession(sess)) return '';
    return `${sess.tenantId}:${sess.branchId}:${sess.userId || sess.username || 'anon'}`;
  }

  function syncEpoch(sess) {
    const nextEpoch = getEpochKey(sess);
    if (state.epochKey !== nextEpoch) {
      state = createEmptyState(nextEpoch);
    }
    return state;
  }

  function clearCache(sess) {
    try {
      const storage = typeof localStorage !== 'undefined' ? localStorage : null;
      const key = (sess && getEpochKey(sess)) || state.epochKey || getEpochKey(getSession());
      if (storage && key) storage.removeItem(CACHE_PREFIX + key);
      else if (storage && typeof storage.key === 'function') {
        for (let i = storage.length - 1; i >= 0; i -= 1) {
          const k = storage.key(i);
          if (k && k.startsWith(CACHE_PREFIX)) storage.removeItem(k);
        }
      }
    } catch { /* Storage cleanup fallback */ }
    state = createEmptyState('');
  }

  function getCacheKey(sess) {
    const epoch = getEpochKey(sess);
    return epoch ? CACHE_PREFIX + epoch : null;
  }

  function readSnapshot(sess) {
    const key = getCacheKey(sess);
    if (!key) return null;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      /* Storage parse fallback */
      return null;
    }
  }

  function writeSnapshot(sess, patch) {
    const key = getCacheKey(sess);
    if (!key) return;
    const prev = readSnapshot(sess) || {};
    try {
      localStorage.setItem(key, JSON.stringify(Object.assign({}, prev, patch)));
    } catch {
      /* Storage quota fallback */
    }
  }

  function isCloudTipManager(sess) {
    syncEpoch(sess);
    if (!isCloudSession(sess) || state.managerDeniedByServer) return false;
    if (sess.capabilities && typeof sess.capabilities.manage_tips === 'boolean') {
      return sess.capabilities.manage_tips;
    }
    if (sess.roleCode) return MANAGER_ROLE_CODES.includes(sess.roleCode);
    return !!sess.isManager;
  }

  function formatSignedJod(fils) {
    const n = Math.trunc(Number(fils) || 0);
    const sign = n < 0 ? '-' : '';
    const formatted = FOH.tipsCalc && FOH.tipsCalc.formatJod
      ? FOH.tipsCalc.formatJod(Math.abs(n))
      : (Math.abs(n) / 1000).toFixed(3);
    return sign + formatted;
  }

  function formatBpMultiplier(bp) {
    const num = Number(bp);
    const safe = Number.isFinite(num) ? num : 10000;
    return (safe / 10000).toFixed(2) + 'x';
  }

  function sanitizeHexColor(hex) {
    return /^#[0-9A-Fa-f]{6}$/.test(String(hex || '')) ? hex : '#64748b';
  }

  async function apiReq(method, path, body, idempotencyKey) {
    if (!FOH.cloudSync || typeof FOH.cloudSync.apiRequest !== 'function') {
      return { ok: false, status: 0, data: null, error: { code: 'OFFLINE', message: 'Cloud client unavailable' } };
    }
    return FOH.cloudSync.apiRequest(method, path, body, { enqueueIfOffline: false, idempotencyKey });
  }

  async function fetchMyWeeks(limit = 12) {
    const sess = getSession();
    if (!isCloudSession(sess)) {
      return { ok: false, status: 401, data: null, error: { code: 'UNAUTHENTICATED', message: 'Not signed in' }, fromCache: false };
    }
    const epoch = getEpochKey(sess);
    syncEpoch(sess);
    const res = await apiReq('GET', `/v1/tip-manager/me/weeks?limit=${Math.max(1, Math.min(26, Number(limit) || 12))}`);
    if (getEpochKey(getSession()) !== epoch) {
      return { ok: false, status: 499, data: null, error: { code: 'STALE_SESSION', message: 'Session changed' }, fromCache: false };
    }
    if (res.ok && res.data) {
      const nowIso = new Date().toISOString();
      state.myWeeksData = res.data;
      state.myWeeksSyncedAt = nowIso;
      state.myWeeksOffline = false;
      writeSnapshot(sess, { myWeeksData: res.data, myWeeksSyncedAt: nowIso });
      return { ok: true, status: res.status, data: res.data, error: null, syncedAt: nowIso, fromCache: false };
    }
    if (res.status === 0) {
      const snap = readSnapshot(sess);
      if (snap && snap.myWeeksData) {
        state.myWeeksData = snap.myWeeksData;
        state.myWeeksSyncedAt = snap.myWeeksSyncedAt || null;
        state.myWeeksOffline = true;
        return { ok: true, status: 0, data: snap.myWeeksData, error: null, syncedAt: state.myWeeksSyncedAt, fromCache: true };
      }
    }
    return Object.assign({}, res, { fromCache: false });
  }

  function pickDefaultWeekId(weeks) {
    if (!Array.isArray(weeks) || !weeks.length) return null;
    const open = weeks.find((w) => w.status === 'OPEN');
    return (open && open.id) || weeks[0].id || null;
  }

  async function fetchFloorBootstrap() {
    const sess = getSession();
    if (!isCloudSession(sess)) {
      return { ok: false, status: 401, data: null, error: { code: 'UNAUTHENTICATED', message: 'Not signed in' }, fromCache: false };
    }
    const epoch = getEpochKey(sess);
    syncEpoch(sess);
    const res = await apiReq('GET', '/v1/tip-manager/bootstrap');
    if (getEpochKey(getSession()) !== epoch) {
      return { ok: false, status: 499, data: null, error: { code: 'STALE_SESSION', message: 'Session changed' }, fromCache: false };
    }
    if (res.status === 403) {
      state.managerDeniedByServer = true;
    }
    if (res.ok && res.data) {
      state.bootstrap = res.data;
      if (!state.selectedWeekId || !(res.data.weeks || []).some((w) => w.id === state.selectedWeekId)) {
        state.selectedWeekId = pickDefaultWeekId(res.data.weeks);
      }
      writeSnapshot(sess, { bootstrap: res.data, selectedWeekId: state.selectedWeekId });
      return { ok: true, status: res.status, data: res.data, error: null, fromCache: false };
    }
    if (res.status === 0) {
      const snap = readSnapshot(sess);
      if (snap && snap.bootstrap) {
        state.bootstrap = snap.bootstrap;
        state.selectedWeekId = state.selectedWeekId || snap.selectedWeekId || pickDefaultWeekId(snap.bootstrap.weeks);
        return { ok: true, status: 0, data: snap.bootstrap, error: null, fromCache: true };
      }
    }
    return Object.assign({}, res, { fromCache: false });
  }

  async function fetchWeekDetail(weekId) {
    const sess = getSession();
    if (!isCloudSession(sess) || !weekId) {
      return { ok: false, status: 400, data: null, error: { code: 'INVALID_STATE', message: 'Missing week or session' }, fromCache: false };
    }
    const epoch = getEpochKey(sess);
    syncEpoch(sess);
    const res = await apiReq('GET', `/v1/tip-manager/weeks/${encodeURIComponent(weekId)}`);
    if (getEpochKey(getSession()) !== epoch) {
      return { ok: false, status: 499, data: null, error: { code: 'STALE_SESSION', message: 'Session changed' }, fromCache: false };
    }
    if (res.status === 403) state.managerDeniedByServer = true;
    if (res.ok && res.data) {
      const nowIso = new Date().toISOString();
      state.weekDetailsById[weekId] = res.data;
      state.weekSyncedAtById[weekId] = nowIso;
      state.weekOfflineById[weekId] = false;
      writeSnapshot(sess, { weekDetail: res.data, weekDetailId: weekId, weekSyncedAt: nowIso });
      return { ok: true, status: res.status, data: res.data, error: null, syncedAt: nowIso, fromCache: false };
    }
    if (res.status === 0) {
      const snap = readSnapshot(sess);
      if (snap && snap.weekDetail && snap.weekDetailId === weekId) {
        state.weekDetailsById[weekId] = snap.weekDetail;
        state.weekSyncedAtById[weekId] = snap.weekSyncedAt || null;
        state.weekOfflineById[weekId] = true;
        return { ok: true, status: 0, data: snap.weekDetail, error: null, syncedAt: snap.weekSyncedAt || null, fromCache: true };
      }
    }
    return Object.assign({}, res, { fromCache: false });
  }

  function cacheUpdatedWeek(sess, weekId, detail) {
    if (!detail || !detail.week) return;
    const nowIso = new Date().toISOString();
    state.weekDetailsById[weekId] = detail;
    state.weekSyncedAtById[weekId] = nowIso;
    state.weekOfflineById[weekId] = false;
    writeSnapshot(sess, { weekDetail: detail, weekDetailId: weekId, weekSyncedAt: nowIso });
  }

  async function addCloudAdvance(opts) {
    const { weekId, weekEmployeeId, amountFils, businessDate, note, idempotencyKey } = opts || {};
    const body = { week_employee_id: weekEmployeeId, amount_fils: Math.round(Number(amountFils)) };
    if (businessDate) body.business_date = businessDate;
    const cleanNote = String(note || '').trim();
    if (cleanNote) body.note = cleanNote;
    const res = await apiReq('POST', `/v1/tip-manager/weeks/${encodeURIComponent(weekId)}/advances`, body, idempotencyKey);
    if (res.ok && res.data) cacheUpdatedWeek(getSession(), weekId, res.data);
    return res;
  }

  async function voidCloudAdvance(opts) {
    const { weekId, advanceId, reason, idempotencyKey } = opts || {};
    const cleanReason = String(reason || '').trim();
    const body = cleanReason ? { reason: cleanReason } : {};
    const res = await apiReq(
      'POST',
      `/v1/tip-manager/weeks/${encodeURIComponent(weekId)}/advances/${encodeURIComponent(advanceId)}/void`,
      body,
      idempotencyKey
    );
    if (res.ok && res.data) cacheUpdatedWeek(getSession(), weekId, res.data);
    return res;
  }

  async function upsertCloudDailyTip(opts) {
    const { weekId, entryDate, paymentType, amountFils, note, idempotencyKey } = opts || {};
    const body = {
      entry_scope: 'DAILY',
      entry_date: entryDate,
      payment_type: paymentType === 'VISA' ? 'VISA' : 'CASH',
      amount_fils: Math.round(Number(amountFils)),
    };
    const cleanNote = String(note || '').trim();
    if (cleanNote) body.note = cleanNote;
    const res = await apiReq('POST', `/v1/tip-manager/weeks/${encodeURIComponent(weekId)}/tips`, body, idempotencyKey);
    if (res.ok && res.data) cacheUpdatedWeek(getSession(), weekId, res.data);
    return res;
  }

  async function postWeekAction(weekId, suffix, body, idempotencyKey, extractWeek) {
    const url = weekId ? `/v1/tip-manager/weeks/${encodeURIComponent(weekId)}${suffix}` : '/v1/tip-manager/weeks';
    const res = await apiReq('POST', url, body, idempotencyKey);
    const detail = extractWeek ? (res.data && res.data.week) : res.data;
    if (res.ok && detail && detail.week) cacheUpdatedWeek(getSession(), detail.week.id, detail);
    return res;
  }

  const createCloudWeek = ({ weekStart, seedFromBranch = true, idempotencyKey } = {}) => postWeekAction(
    null, '', { week_start: weekStart, seed_from_branch: Boolean(seedFromBranch) }, idempotencyKey, false
  );

  const syncCloudRosterAttendance = ({ weekId, overwriteConflicts = false, upToDate, idempotencyKey } = {}) => postWeekAction(
    weekId,
    '/sync-roster',
    Object.assign({ overwrite_conflicts: Boolean(overwriteConflicts) }, upToDate ? { up_to_date: upToDate } : {}),
    idempotencyKey,
    true
  );

  const saveCloudAttendanceBatch = ({ weekId, entries, idempotencyKey } = {}) => postWeekAction(
    weekId, '/attendance', { entries: entries || [] }, idempotencyKey, false
  );

  const closeCloudWeek = ({ weekId, expectedVersion, publishToStaff = true, idempotencyKey } = {}) => postWeekAction(
    weekId, '/close', { expected_version: Number(expectedVersion), publish_to_staff: Boolean(publishToStaff) }, idempotencyKey, false
  );

  const publishCloudWeek = ({ weekId, published = true, expectedVersion, idempotencyKey } = {}) => {
    const ver = Number(expectedVersion);
    if (!Number.isInteger(ver) || ver < 1) {
      return Promise.resolve({ ok: false, status: 400, data: null, error: { code: 'INVALID_STATE', message: 'expected_version required' }, fromCache: false });
    }
    return postWeekAction(weekId, '/publish', { published: Boolean(published), expected_version: ver }, idempotencyKey, false);
  };

  function getProfileWalletSummary(sess) {
    if (!isCloudSession(sess)) return null;
    syncEpoch(sess);
    const data = state.myWeeksData || (readSnapshot(sess) && readSnapshot(sess).myWeeksData) || null;
    const openWeek = (data && data.open_week) || null;
    if (!data || !Array.isArray(data.weeks) || !data.weeks.length) {
      return { ready: false, linked: data ? !!data.linked_employee_id : true, openWeek };
    }
    const w = data.weeks[0];
    return {
      ready: true,
      linked: true,
      multVal: formatBpMultiplier(w.point_rate_bp),
      pointsNum: Math.round((Number(w.point_rate_bp) || 10000) / 100),
      workedDaysCount: Number(w.eligible_days) || 0,
      withdrawnTotal: formatSignedJod(w.advances_fils),
      netPayout: formatSignedJod(w.net_payout_fils),
      openWeek,
    };
  }

  FOH.tipsCloudStore = {
    isCloudSession, isCloudTipManager, getEpochKey, clearCache,
    getState: () => state,
    setSelectedWeekId: (id) => { state.selectedWeekId = id; },
    formatSignedJod, formatBpMultiplier, sanitizeHexColor,
    fetchMyWeeks, fetchFloorBootstrap, fetchWeekDetail,
    addCloudAdvance, voidCloudAdvance, upsertCloudDailyTip,
    createCloudWeek, syncCloudRosterAttendance, saveCloudAttendanceBatch, closeCloudWeek, publishCloudWeek,
    getProfileWalletSummary,
  };
})(window.FOH = window.FOH || {});

