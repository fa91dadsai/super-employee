// foh-opening/js/domains/auth/session-auth.js
// Supabase password login, branch-scoped session v2, staff binding and safe logout / branch purge.
(function (FOH) {
  'use strict';

  const CONFIG = {
    url: 'https://jncnbwwhjmouxptqfjaz.supabase.co',
    anonKey: 'sb_publishable_82pr7lscQZiCiyxUT_TTEA_J9IhKuz1',
  };
  const SESSION_KEY = 'foh-opening.erpSession.v2';
  const LEGACY_SESSION_KEY = 'foh-opening.erpSession.v1';
  const LAST_BRANCH_KEY = 'foh-opening.lastBranchId';
  const THEME_KEY = 'foh-opening.theme';
  const KEEP_PREFIXES = ['foh-opening.outbox.', 'foh-opening.pendingDispatch.', 'foh-opening.avatar.', 'foh-opening.pin.'];
  const KEEP_KEYS = [THEME_KEY, 'foh-opening.lang', LAST_BRANCH_KEY];
  const MANAGER_ROLES = ['org_owner', 'company_admin', 'branch_manager', 'assistant_manager', 'manager'];

  const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const S = FOH.state;
  const t = (k) => (FOH.i18n && FOH.i18n.t ? FOH.i18n.t(k) : k);
  const pick = (en, ar) => (FOH.fmt ? FOH.fmt.pick(en, ar) : en);
  const refresher = () => FOH.sessionRefresh || {};
  let session = null;

  function storageGet(key) {
    try {
      return localStorage.getItem(key) || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null);
    } catch (err) {
      /* Storage disabled (private mode): treat as logged out */
      return null;
    }
  }

  function loadSession() {
    const raw = storageGet(SESSION_KEY);
    if (!raw) return null;
    const parsed = FOH.safeJsonParse ? FOH.safeJsonParse(raw, 'null') : JSON.parse(raw);
    return parsed && parsed.accessToken ? parsed : null;
  }

  function saveSession(next, opts = {}) {
    session = next;
    const remember = typeof opts === 'boolean' ? opts : opts.remember !== false;
    try {
      localStorage.removeItem(SESSION_KEY);
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(SESSION_KEY);
      if (next) (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(Object.assign({}, next, { remember })));
    } catch (err) {
      /* Storage quota or private mode: session stays in memory only */
    }
  }

  function loadTheme() {
    return storageGet(THEME_KEY) === 'dark' ? 'dark' : 'light';
  }

  function setTheme(mode) {
    const dark = mode === 'dark';
    document.documentElement.classList.toggle('dark', dark);
    document.body.classList.toggle('dark', dark);
    try {
      localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
    } catch (err) {
      /* Theme preference not persisted in private mode */
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#111822' : '#1d2733');
    if ($('loginThemeBtn')) $('loginThemeBtn').textContent = dark ? '☀️' : '🌙';
  }

  // Links the signed-in user to a local staff row so tasks and blind counts resolve (no demo fallbacks).
  function bindSessionToStaff(sess) {
    if (!sess || !S || !S.tpl) return;
    const roles = S.tpl.roles || (S.tpl.roles = []);
    const staff = S.tpl.staff || (S.tpl.staff = []);
    let roleObj = roles.find((r) => String(r.name || '').toLowerCase() === String(sess.roleName || '').toLowerCase()) || roles[0];
    if (!roleObj) {
      roleObj = { id: FOH.store.uid(), name: sess.roleName || 'Staff' };
      roles.push(roleObj);
    }
    const display = String(sess.displayName || '').toLowerCase();
    let person = staff.find((p) => p.id === sess.staffId || (sess.employeeId && p.cloudEmployeeId === sess.employeeId) ||
      (display && String(p.name || '').toLowerCase() === display));
    if (!person) {
      person = { id: sess.staffId || 'staff_' + (sess.userId || sess.username), name: sess.displayName || sess.username,
        email: sess.email || '', role: roleObj.id, inv: true, active: true };
      staff.push(person);
      FOH.store.saveTemplate(S.tpl);
    }
    sess.staffId = person.id;
    sess.roleId = person.role || roleObj.id;
    S.me = { staffId: person.id, role: sess.roleId, name: person.name };
    FOH.store.saveMe(S.me);
  }

  // Fail-closed: only verified membership roles, company-wide scope or the server checklist capability grant manager.
  function resolveRoleMeta(roleCode, companyWide, caps) {
    const isManager = Boolean(companyWide || MANAGER_ROLES.includes(roleCode) || (caps && caps.manage_checklist === true));
    if (isManager) return { isManager, roleName: 'Manager', roleAr: 'مدير' };
    if (roleCode === 'supervisor') return { isManager, roleName: 'Supervisor', roleAr: 'مشرف' };
    return { isManager, roleName: 'Staff', roleAr: 'موظف' };
  }

  async function fetchProfile(token) {
    try {
      const res = await fetch(CONFIG.url + '/functions/v1/api/v1/me/profile', {
        headers: { apikey: CONFIG.anonKey, Authorization: 'Bearer ' + token },
      });
      const json = res.ok ? await res.json() : null;
      return (json && (json.data || json)) || null;
    } catch (err) {
      /* Profile is cosmetic: login continues with the email name */
      return null;
    }
  }

  function buildSession(authData, member, profile, email, remember) {
    const username = email.split('@')[0];
    const meta = resolveRoleMeta(member.roleCode, member.companyWide, null);
    return Object.assign({
      userId: (authData.user && authData.user.id) || (profile && (profile.id || profile.user_id)) || null,
      username, email, remember, cloudConnected: true,
      tenantId: member.tenantId, tenantName: member.tenantName, branchId: member.branchId, branchName: member.branchName,
      roleCode: member.roleCode, companyWide: member.companyWide, capabilities: null, employeeId: null, positionCode: null,
      firstName: (profile && profile.first_name) || username, lastName: (profile && profile.last_name) || '',
      displayName: (profile && profile.display_name) || username,
      roleName: meta.roleName, roleAr: meta.roleAr, isManager: meta.isManager,
    }, refresher().tokenFields(authData));
  }

  async function authenticate(usernameInput, passwordInput, remember) {
    const cleanUser = String(usernameInput || '').trim().toLowerCase();
    const pass = String(passwordInput || '');
    if (!cleanUser || !pass) throw new Error(t('loginInvalid'));
    const email = cleanUser.includes('@') ? cleanUser : cleanUser + '@oasis.erp.local';
    let res;
    try {
      res = await fetch(CONFIG.url + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { apikey: CONFIG.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: pass }),
      });
    } catch (err) {
      throw new Error(pick('You are offline. Connect to sign in.', 'أنت غير متصل. اتصل بالإنترنت لتسجيل الدخول.'));
    }
    if (!res.ok) throw new Error(t('loginInvalid'));
    const authData = await res.json();
    const options = await refresher().fetchMemberships(authData.access_token);
    const member = await refresher().chooseMembership(options, storageGet(LAST_BRANCH_KEY));
    const prev = session || loadSession();
    const sameActor = prev && prev.userId === (authData.user && authData.user.id) && prev.branchId === member.branchId;
    if (prev && !sameActor) purgeLocalState();
    const next = buildSession(authData, member, await fetchProfile(authData.access_token), email, remember !== false);
    saveSession(next, { remember: next.remember });
    rememberBranch(member.branchId);
    bindSessionToStaff(next);
    if (refresher().scheduleProactive) refresher().scheduleProactive();
    return next;
  }

  function rememberBranch(branchId) {
    try {
      localStorage.setItem(LAST_BRANCH_KEY, branchId);
    } catch (err) {
      /* Branch preference not persisted */
    }
  }

  // Server bootstrap is the only source of capability booleans and actor identity.
  function applyServerCapabilities(boot) {
    if (!session || !boot) return;
    const caps = boot.capabilities && typeof boot.capabilities === 'object' ? boot.capabilities : null;
    const roster = boot.today_roster || {};
    const meta = resolveRoleMeta(session.roleCode, session.companyWide, caps);
    saveSession(Object.assign({}, session, {
      capabilities: caps,
      isManager: meta.isManager,
      roleName: meta.roleName,
      roleAr: meta.roleAr,
      employeeId: roster.my_employee_id || session.employeeId || null,
      positionCode: roster.my_position_code || boot.my_position_code || session.positionCode || null,
    }), { remember: session.remember !== false });
  }

  function hasCapability(key) {
    return Boolean(session && session.capabilities && session.capabilities[key] === true);
  }

  function applyAuthUI() {
    const loggedIn = Boolean(session && !session.authExpired);
    if ($('loginScreen')) $('loginScreen').hidden = loggedIn;
    document.body.classList.toggle('login-open', !loggedIn);
    document.body.classList.toggle('auth-locked', loggedIn && !session.isManager);
    document.body.classList.toggle('auth-staff', loggedIn && !session.isManager);
    if (!loggedIn) {
      if (FOH.bottomBar && FOH.bottomBar.syncBottomBar) FOH.bottomBar.syncBottomBar();
      renderLoginScreen();
      return;
    }
    bindSessionToStaff(session);
    const initials = ((session.firstName || session.displayName || 'U')[0] + ((session.lastName || '')[0] || '')).toUpperCase();
    if ($('headerAvatar')) {
      if (FOH.accountSecurity && FOH.accountSecurity.applyAvatarToEl) {
        FOH.accountSecurity.applyAvatarToEl($('headerAvatar'), session);
      } else {
        $('headerAvatar').textContent = initials;
      }
    }
    if ($('headerUserName')) $('headerUserName').textContent = session.displayName || session.firstName;
  }

  function setText(id, value) {
    if ($(id)) $(id).textContent = value;
  }

  function renderExpiredNotice() {
    if (!session || !session.authExpired || !$('loginError')) return;
    const pending = FOH.cloudOutbox && FOH.cloudOutbox.getPendingCount ? FOH.cloudOutbox.getPendingCount() : 0;
    $('loginError').textContent = pick('Session expired. Sign in again — ' + pending + ' queued actions are kept.',
      'انتهت الجلسة. سجّل الدخول مجدداً — تم حفظ ' + pending + ' عملية بالانتظار.');
    $('loginError').hidden = false;
    if ($('loginUser') && !$('loginUser').value) $('loginUser').value = session.email || '';
  }

  function renderLoginScreen() {
    setText('loginTitle', t('loginTitle'));
    setText('loginSubtitle', t('loginSubtitle'));
    setText('loginUserLbl', t('loginUserLbl'));
    setText('loginPassLbl', t('loginPassLbl'));
    setText('loginRememberLbl', t('loginRememberLbl'));
    setText('loginSubmitBtn', t('loginSubmit'));
    setText('loginLangBtn', FOH.i18n && FOH.i18n.lang === 'ar' ? 'EN' : 'ع');
    const isAr = Boolean(FOH.i18n && FOH.i18n.lang === 'ar');
    if ($('loginUser')) $('loginUser').placeholder = isAr ? 'مثال: fadi أو ali أو sara' : 'e.g. fadi, ali, sara';
    // Phase 1A: demo grid and legacy local invite-code shortcuts are unhooked; hide all dead invite controls.
    document.querySelectorAll('.login-demo-box, .login-invite-divider, #loginWithCodeBtn, #inviteCodeBox').forEach((node) => {
      node.hidden = true;
    });
    if (FOH.accountSecurityUI && FOH.accountSecurityUI.syncLoginHelpers) FOH.accountSecurityUI.syncLoginHelpers(isAr);
    renderExpiredNotice();
  }

  function shouldKeepKey(key) {
    return KEEP_KEYS.includes(key) || KEEP_PREFIXES.some((p) => key.indexOf(p) === 0);
  }

  function isAppKey(key) {
    return Boolean(key) && (key.indexOf('foh-opening.') === 0 || key.indexOf('super-employee.') === 0);
  }

  // Wipes every non-outbox foh-opening.* / super-employee.* key (tips cache, blind-count targets, legacy passwords).
  function purgeLocalState() {
    const stores = [typeof localStorage !== 'undefined' ? localStorage : null, typeof sessionStorage !== 'undefined' ? sessionStorage : null];
    stores.forEach((store) => {
      if (!store || typeof store.length !== 'number') return;
      const doomed = [LEGACY_SESSION_KEY];
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (isAppKey(key) && !shouldKeepKey(key)) doomed.push(key);
      }
      doomed.forEach((key) => store.removeItem(key));
    });
  }

  // Returns false when the user chooses to stay and sync instead of parking queued work.
  async function prepareExit(force) {
    const outbox = FOH.cloudOutbox;
    if (!outbox || !outbox.getPendingCount || !outbox.getPendingCount()) return true;
    if (typeof navigator !== 'undefined' && navigator.onLine && outbox.flush) {
      await Promise.race([outbox.flush(), new Promise((r) => setTimeout(r, 3000))]);
    }
    if (force || !outbox.getPendingCount()) return true;
    const park = typeof confirm === 'function' && confirm(pick(
      'Some actions are not synced yet. OK = keep them parked on this phone and sign out. Cancel = stay and sync now.',
      'توجد عمليات لم تُرسل بعد. موافق = إبقاؤها محفوظة على الهاتف وتسجيل الخروج. إلغاء = البقاء والمزامنة الآن.'));
    if (!park && outbox.flush) outbox.flush();
    return Boolean(park);
  }

  function teardownRuntime() {
    if (FOH.cloudRealtime && FOH.cloudRealtime.disconnect) FOH.cloudRealtime.disconnect();
    if (refresher().cancelProactive) refresher().cancelProactive();
    if (FOH.tipsCloudStore && FOH.tipsCloudStore.clearCache) FOH.tipsCloudStore.clearCache();
    if (FOH.cloudSync && FOH.cloudSync.clearSessionCache) FOH.cloudSync.clearSessionCache();
  }

  async function clearSession({ force = false } = {}) {
    if (!(await prepareExit(force))) return false;
    teardownRuntime();
    saveSession(null);
    purgeLocalState();
    return true;
  }

  async function switchBranch(branchId) {
    if (!session || !(await prepareExit(false))) return false;
    const options = await refresher().fetchMemberships(session.accessToken);
    const member = options.find((o) => o.branchId === branchId);
    if (!member) return false;
    teardownRuntime();
    purgeLocalState();
    const meta = resolveRoleMeta(member.roleCode, member.companyWide, null);
    saveSession(Object.assign({}, session, member, meta, { capabilities: null, employeeId: null, positionCode: null }));
    rememberBranch(member.branchId);
    return true;
  }

  try {
    localStorage.removeItem(LEGACY_SESSION_KEY);
  } catch (err) {
    /* Legacy v1 session cleanup skipped in restricted storage */
  }
  session = loadSession();

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('foh:auth-expired', () => applyAuthUI());
  }

  FOH.sessionAuth = {
    CONFIG,
    loadSession,
    saveSession,
    clearSession,
    switchBranch,
    purgeLocalState,
    loadTheme,
    setTheme,
    bindSessionToStaff,
    authenticate,
    applyServerCapabilities,
    hasCapability,
    applyAuthUI,
    renderLoginScreen,
    getSession: () => session,
  };

  FOH.loadSession = loadSession;
  FOH.saveSession = saveSession;
  FOH.setTheme = setTheme;
  FOH.applyAuthUI = applyAuthUI;
})(window.FOH = window.FOH || {});
