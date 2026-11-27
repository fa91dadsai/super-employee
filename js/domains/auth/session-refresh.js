// foh-opening/js/domains/auth/session-refresh.js
// Single-flight JWT refresh (cross-tab lock), proactive renewal and branch membership helpers.
(function (FOH) {
  'use strict';

  const LOCK_NAME = 'foh-auth-refresh';
  const LOCK_KEY = 'foh-opening.authRefreshLock';
  const SKEW_MS = 60000;
  let inflight = null;
  let proactiveTimer = 0;

  const auth = () => FOH.sessionAuth || {};
  const cfg = () => (auth().CONFIG || {});
  const current = () => (auth().getSession ? auth().getSession() : null);

  function isExpiring(sess, now = Date.now()) {
    return Boolean(sess && sess.expiresAt && Number(sess.expiresAt) - now <= SKEW_MS);
  }

  // Cross-tab lock: Web Locks API when present, otherwise a short-lived localStorage lease.
  async function withLock(fn) {
    if (typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request) {
      return navigator.locks.request(LOCK_NAME, fn);
    }
    for (let i = 0; i < 12; i++) {
      const lease = Number((typeof localStorage !== 'undefined' && localStorage.getItem(LOCK_KEY)) || 0);
      if (!lease || Date.now() - lease > 5000) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    try { localStorage.setItem(LOCK_KEY, String(Date.now())); } catch (err) { /* Lease unavailable: proceed single-tab */ }
    try {
      return await fn();
    } finally {
      try { localStorage.removeItem(LOCK_KEY); } catch (err) { /* Lease cleanup best effort */ }
    }
  }

  function markSession(patch) {
    const sess = current();
    if (!sess) return null;
    const next = Object.assign({}, sess, patch);
    if (auth().saveSession) auth().saveSession(next, { remember: next.remember !== false });
    return next;
  }

  // Terminal 400/401 only: the queued outbox stays parked for the same actor after re-login.
  function expireSession() {
    markSession({ authExpired: true, refreshPending: false });
    if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('foh:auth-expired'));
    }
    return { ok: false, terminal: true };
  }

  async function doRefresh() {
    const stored = auth().loadSession ? auth().loadSession() : null;
    const sess = current();
    if (!sess || !sess.refreshToken) return expireSession();
    if (stored && stored.accessToken !== sess.accessToken && !isExpiring(stored)) {
      markSession({ accessToken: stored.accessToken, refreshToken: stored.refreshToken, expiresAt: stored.expiresAt, refreshPending: false });
      return { ok: true };
    }
    let res;
    try {
      res = await fetch(cfg().url + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { apikey: cfg().anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: sess.refreshToken }),
      });
    } catch (err) {
      markSession({ refreshPending: true });
      return { ok: false, pending: true };
    }
    if (res.status === 400 || res.status === 401) return expireSession();
    if (!res.ok) {
      markSession({ refreshPending: true });
      return { ok: false, pending: true };
    }
    const data = await res.json().catch(() => ({}));
    markSession(tokenFields(data, sess));
    scheduleProactive();
    return { ok: true };
  }

  function tokenFields(data, prev = {}) {
    const ttl = Number(data.expires_in || 3600) * 1000;
    return {
      accessToken: data.access_token || prev.accessToken,
      refreshToken: data.refresh_token || prev.refreshToken,
      expiresAt: data.expires_at ? Number(data.expires_at) * 1000 : Date.now() + ttl,
      refreshPending: false,
      authExpired: false,
    };
  }

  function refreshNow() {
    if (!inflight) inflight = withLock(doRefresh).finally(() => { inflight = null; });
    return inflight;
  }

  async function ensureValidToken() {
    const sess = current();
    if (!sess || !sess.accessToken) return { ok: false, terminal: false };
    if (sess.authExpired) return { ok: false, terminal: true };
    if (!isExpiring(sess) && !sess.refreshPending) return { ok: true };
    return refreshNow();
  }

  function scheduleProactive() {
    clearTimeout(proactiveTimer);
    const sess = current();
    if (!sess || !sess.expiresAt) return;
    const wait = Math.max(5000, Number(sess.expiresAt) - Date.now() - SKEW_MS - 30000);
    proactiveTimer = setTimeout(() => { refreshNow(); }, Math.min(wait, 2147483000));
  }

  // GET /v1/me/memberships → flat [{ tenantId, tenantName, branchId, branchName, roleCode, companyWide }].
  function flattenMemberships(payload) {
    const list = Array.isArray(payload) ? payload : ((payload && payload.memberships) || []);
    const out = [];
    list.forEach((m) => (Array.isArray(m && m.branches) ? m.branches : []).forEach((b) => {
      if (!m.tenant_id || !b || !b.branch_id) return;
      out.push({ tenantId: m.tenant_id, tenantName: m.tenant_name || '', branchId: b.branch_id,
        branchName: b.branch_name || '', roleCode: b.role_code || null, companyWide: b.company_wide === true });
    }));
    return out;
  }

  async function fetchMemberships(token) {
    const res = await fetch(cfg().url + '/functions/v1/api/v1/me/memberships', {
      headers: { apikey: cfg().anonKey, Authorization: 'Bearer ' + token },
    });
    if (!res.ok) throw new Error('MEMBERSHIPS_' + res.status);
    const json = await res.json().catch(() => null);
    return flattenMemberships(json && Object.prototype.hasOwnProperty.call(json, 'data') ? json.data : json);
  }

  // Never picks blindly: one option or a remembered branch auto-selects, otherwise the user chooses.
  function chooseMembership(options, preferredBranchId) {
    if (!options.length) return Promise.reject(new Error('NO_BRANCH_ACCESS'));
    const preferred = options.find((o) => o.branchId === preferredBranchId);
    if (preferred) return Promise.resolve(preferred);
    if (options.length === 1) return Promise.resolve(options[0]);
    return pickBranchDialog(options);
  }

  function pickBranchDialog(options) {
    return new Promise((resolve, reject) => {
      if (typeof document === 'undefined' || !document.createElement) return reject(new Error('BRANCH_SELECTION_REQUIRED'));
      const dlg = document.createElement('dialog');
      dlg.className = 'branch-picker';
      const title = document.createElement('h3');
      title.textContent = FOH.i18n && FOH.i18n.lang === 'ar' ? 'اختر الفرع' : 'Choose branch';
      dlg.append(title);
      options.forEach((o) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn';
        b.textContent = (o.tenantName ? o.tenantName + ' · ' : '') + (o.branchName || o.branchId);
        b.addEventListener('click', () => { dlg.close(); dlg.remove(); resolve(o); });
        dlg.append(b);
      });
      dlg.addEventListener('cancel', () => { dlg.remove(); reject(new Error('BRANCH_SELECTION_REQUIRED')); });
      document.body.append(dlg);
      if (dlg.showModal) dlg.showModal();
    });
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('online', () => {
      const sess = current();
      if (sess && sess.refreshPending) refreshNow();
    });
  }

  FOH.sessionRefresh = {
    ensureValidToken,
    refreshNow,
    isExpiring,
    tokenFields,
    scheduleProactive,
    cancelProactive: () => clearTimeout(proactiveTimer),
    fetchMemberships,
    flattenMemberships,
    chooseMembership,
  };
})(window.FOH = window.FOH || {});
