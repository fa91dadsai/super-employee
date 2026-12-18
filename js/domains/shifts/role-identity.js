// foh-opening/js/domains/shifts/role-identity.js
// Role Identities, Permission Matrix & Quick Account Switcher
(function (FOH) {
  'use strict';

  const POSITION_SUPER_ROLE = { CAPTAIN: 'super_captain', BARTENDER: 'super_bartender', WAITER: 'super_waiter' };
  // A device-local ops config may scope a non-manager's workspace but can never grant leadership.
  const LOCAL_ASSIGNABLE_ROLES = ['super_waiter', 'super_bartender', 'staff'];

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
  }

  function loadOpsConfig() {
    return FOH.opsLifecycle ? FOH.opsLifecycle.loadOpsConfig() : {};
  }

  function isClosingSheetActive() {
    return (FOH.opsLifecycle && FOH.opsLifecycle.isClosingSheetActive)
      ? FOH.opsLifecycle.isClosingSheetActive()
      : ((FOH.threeShifts && FOH.threeShifts.getActiveSheetType) ? FOH.threeShifts.getActiveSheetType() === 'closing' : false);
  }

  const positionOf = (sess) => String((sess && sess.positionCode) || '').toUpperCase();
  const isCaptainSession = (sess) => Boolean(sess && (sess.isCaptain || positionOf(sess) === 'CAPTAIN'));

  function serverCapabilities(sess) {
    return sess && sess.capabilities && typeof sess.capabilities === 'object' ? sess.capabilities : null;
  }

  function getCurrentSuperRoleKey() {
    const sess = getSession();
    if (!sess) return 'staff';
    if (sess.isManager) return 'super_manager';
    if (isCaptainSession(sess)) return 'super_captain';
    const cfg = loadOpsConfig();
    const uname = (sess.username ? sess.username.toLowerCase() : '');
    const local = uname && cfg.staffSuperRoles ? cfg.staffSuperRoles[uname] : '';
    if (LOCAL_ASSIGNABLE_ROLES.includes(local)) return local;
    return POSITION_SUPER_ROLE[positionOf(sess)] || 'staff';
  }

  function hasSuperPerm(permKey) {
    const cfg = loadOpsConfig();
    const roleKey = getCurrentSuperRoleKey();
    const rolePerms = (cfg.rolePermissions && cfg.rolePermissions[roleKey]) || cfg.rolePermissions.staff;
    return !!(rolePerms && rolePerms[permKey]);
  }

  // Server capabilities win when the bootstrap sent them; the delegation config is a legacy fallback only.
  function canCurrentUserAccessOrders() {
    const sess = getSession();
    if (!sess) return false;
    if (sess.isManager) return true;
    const caps = serverCapabilities(sess);
    if (caps) return caps.dispatch_orders === true;
    const cfg = loadOpsConfig();
    const del = cfg.orderingDelegation || { roles: ['super_manager', 'super_bartender'], staffUsernames: [] };
    const rKey = getCurrentSuperRoleKey();
    if (Array.isArray(del.roles) && del.roles.includes(rKey)) return true;
    const uname = (sess.username || '').toLowerCase().trim();
    if (Array.isArray(del.staffUsernames) && del.staffUsernames.map((s) => (s || '').toLowerCase().trim()).includes(uname)) return true;
    return false;
  }

  function canCurrentUserAssignTasks() {
    const sess = getSession();
    if (!sess) return false;
    if (sess.isManager) return true;
    const caps = serverCapabilities(sess);
    if (caps) return caps.manage_checklist === true;
    const cfg = loadOpsConfig();
    const del = cfg.taskAssignmentDelegation || { roles: ['super_manager', 'super_captain'], staffUsernames: [] };
    const rKey = getCurrentSuperRoleKey();
    if (Array.isArray(del.roles) && del.roles.includes(rKey)) return true;
    const uname = (sess.username || '').toLowerCase().trim();
    if (Array.isArray(del.staffUsernames) && del.staffUsernames.map((s) => (s || '').toLowerCase().trim()).includes(uname)) return true;
    return false;
  }

  const LIVE_ATTENDANCE_POLICY_KEY = 'opsflow_live_attendance_roles_v1';
  const LEADERSHIP_ROLES = ['manager', 'assistant_manager', 'supervisor', 'captain', 'supervisor_1', 'supervisor_2'];
  const DEFAULT_LEADERSHIP_PERMS = {
    manager: {
      canApproveSchedule: true, canManageLiveAttendance: true, canExecuteQuickSwitch: true,
      canApproveChecklist: true, canApproveInventory: true,
    },
    assistant_manager: {
      canApproveSchedule: true, canManageLiveAttendance: true, canExecuteQuickSwitch: true,
      canApproveChecklist: true, canApproveInventory: true,
    },
    supervisor: {
      canApproveSchedule: true, canManageLiveAttendance: true, canExecuteQuickSwitch: true,
      canApproveChecklist: true, canApproveInventory: false,
    },
    captain: {
      canApproveSchedule: true, canManageLiveAttendance: false, canExecuteQuickSwitch: false,
      canApproveChecklist: true, canApproveInventory: false,
    },
    supervisor_1: {
      canApproveSchedule: true, canManageLiveAttendance: true, canExecuteQuickSwitch: true,
      canApproveChecklist: true, canApproveInventory: false,
    },
    supervisor_2: {
      canApproveSchedule: true, canManageLiveAttendance: true, canExecuteQuickSwitch: true,
      canApproveChecklist: true, canApproveInventory: false,
    },
  };

  function readLiveAttendanceDashboardPolicy() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(LIVE_ATTENDANCE_POLICY_KEY);
      if (!raw) return null;
      const parsed = FOH.safeJsonParse ? FOH.safeJsonParse(raw, 'null') : JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (err) {
      return null; /* Ignore storage access errors in restricted environments */
    }
  }

  function getLeadershipRole(sessionOpt) {
    const sess = sessionOpt || getSession();
    if (!sess) return null;
    // Verified session facts only (membership role / server position / capabilities).
    if (sess.isManager) return 'manager';
    if (sess.isAssistantManager || sess.roleCode === 'assistant_manager') return 'assistant_manager';
    if (sess.isSupervisor || sess.roleCode === 'supervisor') return 'supervisor';
    const caps = serverCapabilities(sess);
    if (caps) {
      if (caps.manage_roster || caps.manage_checklist) return 'manager';
      if (caps.signoff_shift) return 'supervisor';
      return isCaptainSession(sess) ? 'captain' : null;
    }
    const cfg = loadOpsConfig();
    const uname = String(sess.username || '').toLowerCase().trim();
    const localLead = uname && cfg.staffLeadershipRoles ? cfg.staffLeadershipRoles[uname] : '';
    // Legacy offline fallback only (when server capabilities have not been hydrated).
    if (localLead && LEADERSHIP_ROLES.includes(localLead) && !['manager', 'assistant_manager'].includes(localLead)) {
      return localLead;
    }
    if (isCaptainSession(sess)) return 'captain';
    return null;
  }

  function hasLeadershipPerm(permKey, sessionOpt) {
    const sess = sessionOpt || getSession();
    const role = getLeadershipRole(sess);
    if (!role) return false;
    const caps = serverCapabilities(sess);
    if (caps) {
      if (permKey === 'canApproveInventory') return Boolean(caps.manage_inventory || sess.isManager);
      if (permKey === 'canApproveSchedule') return Boolean(caps.manage_roster || caps.signoff_shift || sess.isManager);
      if (permKey === 'canManageLiveAttendance' || permKey === 'canExecuteQuickSwitch') return Boolean(caps.signoff_shift || caps.manage_roster || sess.isManager);
      if (permKey === 'canApproveChecklist') return Boolean(caps.signoff_shift || caps.manage_checklist || sess.isManager);
    }
    const cfg = loadOpsConfig();
    const custom = cfg.leadershipPermissions && cfg.leadershipPermissions[role];
    if (custom && typeof custom[permKey] === 'boolean') return custom[permKey];
    if (permKey === 'canManageLiveAttendance') {
      const dashPolicy = readLiveAttendanceDashboardPolicy();
      if (dashPolicy) {
        if (typeof dashPolicy[role] === 'boolean') return dashPolicy[role];
        if ((role === 'supervisor_1' || role === 'supervisor_2') && typeof dashPolicy.supervisor === 'boolean') {
          return dashPolicy.supervisor;
        }
      }
    }
    const defaults = DEFAULT_LEADERSHIP_PERMS[role] || {};
    return Boolean(defaults[permKey]);
  }


    // ============================================================================
  // 12. SUPER EMPLOYEE v10 UPGRADE:
  //     - Clean Header (☰ + Dynamic Role App Name + 🔔 Notification Bell + Avatar)
  //     - Contextual Lock/Edit/Date/Progress inside Checklist Section
  //     - Relocated "Report Damage / Repair" to Inventory & Sidebar
  //     - Role-Scoped Workspace (Super Waiter / Super Bartender / Super Captain / Super Manager)
  //     - Precision Disappear-and-Reappear Snooze Engine + Lock-Screen Push
  // ============================================================================
  const SNOOZE_TIMERS_KEY = 'super-employee.snoozeTimers.v2';
  let roleScopeOnly = true; // Automatically scopes checklist & tasks to employee's role

  const ROLE_APP_IDENTITY = {
    super_manager: {
      titleEn: '👑 Super Manager',
      titleAr: '👑 Super Manager · سوبر مانجر',
      subEn: 'Full Restaurant & Bar Management Workspace',
      subAr: 'منصة الإدارة الشاملة للمطعم والبار والتحليلات',
      allowedViews: ['floor', 'opening', 'closing_sheet', 'mine', 'schedule', 'dayoff', 'team', 'employees', 'orders', 'ordersLog', 'inv', 'academy', 'tips', 'profile', 'settings'],
      openingKeywords: null, // all sections
      closingDept: 'all',
    },
    super_captain: {
      titleEn: '🎖️ Super Captain',
      titleAr: '🎖️ Super Captain · سوبر كابتن',
      subEn: 'Floor Leadership, Last Order & Closing Sign-off',
      subAr: 'قيادة الصالة، إعلان الـ Last Order واعتماد الإغلاق',
      allowedViews: ['floor', 'opening', 'closing_sheet', 'mine', 'schedule', 'dayoff', 'orders', 'ordersLog', 'academy', 'tips', 'profile'],
      openingKeywords: null, // all floor & station sections
      closingDept: 'all',
    },
    super_bartender: {
      titleEn: '🍸 Super Bartender',
      titleAr: '🍸 Super Bartender · سوبر بارتندر',
      subEn: 'Bar Prep, Cocktails, Beverage Orders & Bar Closing',
      subAr: 'واجهة ومهام البار المخصصة · المشروبات، الطلبيات وإغلاق البار',
      allowedViews: ['opening', 'closing_sheet', 'mine', 'schedule', 'dayoff', 'orders', 'inv', 'academy', 'tips', 'profile'],
      openingKeywords: ['bar', 'station', 'clean', 'staff', 'music', 'بار', 'محطات', 'نظافة', 'موظف'],
      closingDept: 'bar',
    },
    super_waiter: {
      titleEn: '⭐ Super Waiter',
      titleAr: '⭐ Super Waiter · سوبر ويتر',
      subEn: 'Floor Tables, Terrace, Waiter Stations & Menu Academy',
      subAr: 'واجهة ومهام الويتر المخصصة · تجهيز الطاولات، الصالة والأكاديمية',
      allowedViews: ['opening', 'closing_sheet', 'mine', 'schedule', 'dayoff', 'orders', 'academy', 'tips', 'profile'],
      openingKeywords: ['table', 'floor', 'terrace', 'clean', 'staff', 'music', 'station', 'طاولات', 'صالة', 'تراس', 'نظافة', 'محطات'],
      closingDept: 'floor',
    },
    staff: {
      titleEn: '⭐ Super Waiter',
      titleAr: '⭐ Super Waiter · سوبر ويتر',
      subEn: 'Assigned Shift Tasks, Tables & Menu Academy',
      subAr: 'مهام الشفت الموكلة لك، الصالة والأكاديمية',
      allowedViews: ['opening', 'closing_sheet', 'mine', 'schedule', 'dayoff', 'academy', 'tips', 'profile'],
      openingKeywords: ['table', 'floor', 'terrace', 'clean', 'staff', 'طاولات', 'صالة', 'نظافة'],
      closingDept: 'floor',
    },
  };

  function getAppRoleIdentity() {
    const rKey = getCurrentSuperRoleKey();
    const base = ROLE_APP_IDENTITY[rKey] || ROLE_APP_IDENTITY.super_waiter;
    const copy = { ...base, allowedViews: [...(base.allowedViews || [])] };
    if (!canCurrentUserAccessOrders()) {
      copy.allowedViews = copy.allowedViews.filter((v) => v !== 'orders');
    }
    return copy;
  }

  // Phase 1A: the 1-tap account switcher (session spoofing) is removed; identity comes from login only.

  FOH.roleIdentity = {
    ROLE_APP_IDENTITY,
    LEADERSHIP_ROLES,
    getCurrentSuperRoleKey,
    hasSuperPerm,
    getLeadershipRole,
    hasLeadershipPerm,
    canCurrentUserAccessOrders,
    canCurrentUserAssignTasks,
    getAppRoleIdentity,
    isRoleScopeOnly: () => roleScopeOnly,
    setRoleScopeOnly: (v) => { roleScopeOnly = v; },
  };

  try {
    Object.defineProperty(window, 'roleScopeOnly', {
      get() { return roleScopeOnly; },
      set(v) { roleScopeOnly = v; },
      configurable: true,
    });
  } catch (err) {
    /* Window property already defined or non-configurable in strict mode */
  }

  FOH.getCurrentSuperRoleKey = getCurrentSuperRoleKey;
  FOH.getLeadershipRole = getLeadershipRole;
  FOH.hasLeadershipPerm = hasLeadershipPerm;
  FOH.canCurrentUserAccessOrders = canCurrentUserAccessOrders;
  FOH.canCurrentUserAssignTasks = canCurrentUserAssignTasks;
})(window.FOH = window.FOH || {});
