// foh-opening/js/domains/navigation/sidebar-nav.js
// Responsive Drawer Navigation, Role-Scoped Views & Contextual Controls (RBAC Enforced)
(function (FOH) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const S = FOH.state;
  const { t } = FOH.i18n;
  const { el } = FOH.view;

  const PERM_LABELS = (FOH.opsLifecycle && FOH.opsLifecycle.PERM_LABELS) || (FOH.PERM_LABELS || []);
  const SUPER_ROLES_META = new Proxy({}, {
    get(target, prop) {
      const meta = (FOH.opsLifecycle && FOH.opsLifecycle.SUPER_ROLES_META) || (FOH.SUPER_ROLES_META || {});
      return meta[prop];
    },
    ownKeys() {
      const meta = (FOH.opsLifecycle && FOH.opsLifecycle.SUPER_ROLES_META) || (FOH.SUPER_ROLES_META || {});
      return Object.keys(meta);
    },
    getOwnPropertyDescriptor(target, prop) {
      return { enumerable: true, configurable: true, value: this.get(target, prop) };
    }
  });
  function isAr() {
    return FOH.i18n.lang === 'ar';
  }

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
  }

  function getCurrentSuperRoleKey() {
    return FOH.roleIdentity ? FOH.roleIdentity.getCurrentSuperRoleKey() : 'staff';
  }

  function getAppRoleIdentity() {
    return FOH.roleIdentity ? FOH.roleIdentity.getAppRoleIdentity() : { allowedViews: ['opening', 'mine'] };
  }

  function canCurrentUserAccessOrders() {
    return FOH.roleIdentity ? FOH.roleIdentity.canCurrentUserAccessOrders() : false;
  }

  function loadGov() {
    return FOH.gov ? FOH.gov.loadGov() : {};
  }

  function saveGov(g) {
    if (FOH.gov) FOH.gov.saveGov(g);
  }

  function canCurrentUserEditChecklist() {
    return FOH.gov ? FOH.gov.canCurrentUserEditChecklist() : false;
  }

  function getActiveSheetType() {
    return FOH.threeShifts ? FOH.threeShifts.getActiveSheetType() : 'opening';
  }

  function calcDaysLeft(d) {
    return FOH.gov ? FOH.gov.calcDaysLeft(d) : 999;
  }

  function renderUnifiedThreeSheetNav() {
    if (FOH.threeShifts) FOH.threeShifts.renderUnifiedThreeSheetNav();
  }

  function collapseOpsLifecycleBarToOneLine() {
    if (FOH.headerSubbars) FOH.headerSubbars.collapseOpsLifecycleBarToOneLine();
  }

  function enforceTimeBasedSheetSchedule() {
    if (FOH.threeShifts) FOH.threeShifts.enforceTimeBasedSheetSchedule();
  }

  function activateClosingSheet() {
    if (FOH.opsLifecycle && FOH.opsLifecycle.activateClosingSheet) FOH.opsLifecycle.activateClosingSheet();
  }

  function injectAssignTaskBtnIntoToolbarAndMine() {
    if (FOH.taskAssignment) FOH.taskAssignment.injectAssignTaskBtnIntoToolbarAndMine();
  }

  function relocateHeaderSubbarsToMain() {
    if (FOH.headerSubbars) FOH.headerSubbars.relocateHeaderSubbarsToMain();
  }

  function isClosingSheetActive() {
    return (FOH.opsLifecycle && FOH.opsLifecycle.isClosingSheetActive)
      ? FOH.opsLifecycle.isClosingSheetActive()
      : ((FOH.threeShifts && FOH.threeShifts.getActiveSheetType) ? FOH.threeShifts.getActiveSheetType() === 'closing' : false);
  }

  function renderUnifiedSingleRowChecklistBar() {
    if (FOH.headerSubbars) FOH.headerSubbars.renderUnifiedSingleRowChecklistBar();
  }

  function injectRoleSwitcherInSidebar() {
    if (FOH.headerSubbars) FOH.headerSubbars.injectRoleSwitcherInSidebar();
  }

  function renderAssignedTaskBadgesAndFilter() {
    if (FOH.taskAssignment) FOH.taskAssignment.renderAssignedTaskBadgesAndFilter();
  }

  function wireAutomaticTaskCreationNotifications() {
    if (FOH.taskInbox) FOH.taskInbox.wireAutomaticTaskCreationNotifications();
  }

  function renderCleanHeaderText() {
    if (FOH.headerSubbars) FOH.headerSubbars.renderCleanHeaderText();
  }

  // ---- Role-Scoped Checklist Filtering (Super Waiter / Super Bartender Scope) ----
  function enhanceChecklistContextAndRoleScope() {
    if (FOH.sidebarEnhancers && FOH.sidebarEnhancers.enhanceChecklistContextAndRoleScope) {
      return FOH.sidebarEnhancers.enhanceChecklistContextAndRoleScope(roleScopeOnly);
    }
  }

  // ---- Enhance Sidebar with Language Toggle, Report Damage Button & Role-Scoped Navigation ----
  function enhanceSidebarAndInventory() {
    if (FOH.sidebarEnhancers && FOH.sidebarEnhancers.enhanceSidebarAndInventory) {
      return FOH.sidebarEnhancers.enhanceSidebarAndInventory();
    }
  }


  // ---- 9. Hamburger ☰ Sidebar Drawer & Header Sync ----
  function openSidebar() {
    if ($('sidebarBackdrop')) $('sidebarBackdrop').hidden = false;
    if ($('appSidebar')) $('appSidebar').hidden = false;
    document.body.classList.add('sidebar-open');
    renderSidebarContent();
  }

  function closeSidebar() {
    if ($('sidebarBackdrop')) $('sidebarBackdrop').hidden = true;
    if ($('appSidebar')) $('appSidebar').hidden = true;
    document.body.classList.remove('sidebar-open');
  }

  function switchView(nextView) {
    const sess = getSession();
    const target = FOH.navCapabilities && FOH.navCapabilities.canonicalizeView
      ? FOH.navCapabilities.canonicalizeView(nextView, sess)
      : nextView;
    if (target === 'orders' && !canCurrentUserAccessOrders()) {
      const ar = isAr();
      if (FOH.edit && FOH.edit.toast) {
        FOH.edit.toast(ar ? '⚠️ ليس لديك صلاحية الوصول إلى قسم الطلبيات والمستودع' : '⚠️ You do not have permission to access Bar & FOH Orders');
      }
      return;
    }
    S.editing = false;
    S.view = target;
    closeSidebar();
    window.scrollTo(0, 0);
    FOH.app.render();
  }

  function getSectionMeta(view) {
    const ar = isAr();
    const map = {
      opening: { ico: '📋', title: ar ? 'شيتات الشفت' : 'Shift Sheets', sub: ar ? 'الافتتاح · المنتصف · الإغلاق' : 'Opening · Mid-Shift · Closing' },
      floor: { ico: '🏛️', title: ar ? 'مركز الصالة والاعتماد' : 'Floor Command Hub', sub: ar ? 'التحضير، القرارات المعلقة وإغلاق الشفت' : 'Readiness, approvals & shift sign-off' },
      mine: { ico: '📋', title: ar ? 'مهامي اليومية' : 'My Tasks', sub: ar ? 'مهامك وجردك الشخصي اليوم' : 'Assigned shift tasks & recounts' },
      schedule: { ico: '📅', title: ar ? 'جدول الدوام والإجازات' : 'Schedule & Leave', sub: ar ? 'الجدول الأسبوعي وطلب العطلة' : 'Weekly shifts & day-off requests' },
      team: { ico: '👥', title: ar ? 'الفريق والخزائن' : 'Team Directory', sub: ar ? 'الموظفون، الشهادات الصحية والخزائن' : 'Staff directory, certs & lockers' },
      orders: { ico: '🛒', title: ar ? 'طلبيات البار والصالة' : 'Bar & FOH Orders', sub: ar ? 'الطلب المباشر للمستودع وسجل المتابعة' : 'Direct dispatch & tracking log' },
      inv: { ico: '📦', title: ar ? 'الجرد وبلاغات التالف' : 'Inventory & Breakage', sub: ar ? 'الجرد الأعمى وإدارة الأصناف' : 'Blind counts & breakage reports' },
      breakage: { ico: '⚠️', title: ar ? 'إبلاغ عن كسر / صيانة' : 'Report Breakage / Repair', sub: ar ? 'تسجيل تلف فوري مرتبط بالجرد' : 'Log broken or repairable equipment' },
      academy: { ico: '🎓', title: ar ? 'أكاديمية المنيو والتدريب' : 'Training & Menu Academy', sub: ar ? 'أطباق ومشروبات واختبارات سريعة' : 'Dishes, drinks & quick quiz' },
      tips: { ico: '💰', title: ar ? 'التبس وأيام العمل' : 'Tips & Worked Days', sub: ar ? 'السلف، الحضور وأسابيع التبس' : 'Attendance, advances & payouts' },
      profile: { ico: '👤', title: ar ? 'ملفي الشخصي والإعدادات' : 'Profile & Account', sub: ar ? 'المعلومات الشخصية وتبديل الفرع' : 'Account info & branch switch' },
      settings: { ico: '⚙️', title: ar ? 'إعدادات المدير والصلاحيات' : 'Settings & Permissions', sub: ar ? 'هوية الفرع، الساعات وواتساب المستودع' : 'Branch config, hours & warehouse phone' },
      diagnostics: { ico: '🩺', title: ar ? 'حالة المزامنة والطابور' : 'Sync Status & Queue', sub: ar ? 'العمليات المعلقة وتشخيص الاتصال' : 'Pending queue & offline diagnostics' },
    };
    return map[view] || map.opening;
  }

  function getSuperRolesMeta() {
    return (
      (FOH.opsConfigStore && FOH.opsConfigStore.SUPER_ROLES_META) ||
      (FOH.opsLifecycle && FOH.opsLifecycle.SUPER_ROLES_META) ||
      FOH.SUPER_ROLES_META ||
      {}
    );
  }

  function renderSidebarProfileCard(profBox, sess, ar) {
    profBox.replaceChildren();
    const dispName = (sess && (ar ? sess.displayNameAr || sess.displayName : sess.displayName)) || S.me.name || 'Staff';
    const srKey = getCurrentSuperRoleKey();
    const metaMap = getSuperRolesMeta();
    const srMeta = metaMap[srKey] || metaMap.staff || { badge: 'Staff', label: 'Staff' };
    const roleLbl = (srMeta && srMeta.badge) || 'Staff';
    const initials = dispName.slice(0, 2).toUpperCase();

    const staffRec = (S.tpl.staff || []).find(
      (p) => (sess && p.id === sess.staffId) || Boolean(sess && sess.username && (p.name || '').toLowerCase().startsWith(sess.username.toLowerCase()))
    );
    const hcDays = staffRec ? calcDaysLeft(staffRec.healthCertExpiry) : null;
    const hcTxt = hcDays === null
      ? '🏥 —'
      : hcDays < 0
        ? (ar ? '🏥 🚨 منتهية' : '🏥 🚨 Expired')
        : hcDays <= 30
          ? (ar ? '🏥 ⚠️ باقي ' + hcDays + 'ي' : '🏥 ⚠️ ' + hcDays + 'd left')
          : (ar ? '🏥 ✓ صالحة' : '🏥 ✓ Valid');

    const top = el('div', 'sb-prof-top');
    const avNode = el('div', 'sb-prof-av', initials);
    if (FOH.accountSecurity && FOH.accountSecurity.applyAvatarToEl) FOH.accountSecurity.applyAvatarToEl(avNode, sess);
    const metaBox = el('div', 'sb-prof-meta');
    metaBox.append(el('b', '', dispName), el('small', '', '🪪 ' + roleLbl + ' · ' + hcTxt));
    top.append(avNode, metaBox);
    profBox.append(top);
    profBox.onclick = () => switchView('profile');
  }

  function createSidebarNavItem(v, badge, ar) {
    const isClosingNav = v === 'closing_sheet';
    const meta = isClosingNav
      ? {
        ico: '🌙',
        title: ar ? 'شيت الإغلاق و Last Order' : 'Closing Sheet & Last Order',
        sub: ar ? 'إغلاق البار والصالة والكاشير مع آخر زبون' : 'Dept closing & last-guest lockup',
      }
      : getSectionMeta(v);
    const isActive = isClosingNav
      ? (!S.editing && S.view === 'opening' && isClosingSheetActive())
      : (v === 'opening' ? (!S.editing && S.view === 'opening' && !isClosingSheetActive()) : (!S.editing && S.view === v));
    const b = el('button', 'sb-nav-btn' + (isActive ? ' on' : ''));
    b.type = 'button';
    const txtSpan = el('span', 'sb-nav-txt');
    txtSpan.append(el('b', '', meta.title), el('small', '', meta.sub));
    b.append(el('span', 'sb-nav-ico', meta.ico), txtSpan);
    if (badge) b.append(el('span', 'sb-nav-badge', badge));
    b.addEventListener('click', () => {
      if (isClosingNav) {
        closeSidebar();
        activateClosingSheet('all');
      } else if (v === 'opening') {
        if (isClosingSheetActive() && FOH.erpPwa && FOH.erpPwa.switchSheetType) {
          FOH.erpPwa.switchSheetType('opening');
        }
        switchView('opening');
      } else {
        switchView(v);
      }
    });
    return b;
  }

  function createActionItem(meta, badge, onClick) {
    const b = el('button', 'sb-nav-btn');
    b.type = 'button';
    const txt = el('span', 'sb-nav-txt');
    txt.append(el('b', '', meta.title), el('small', '', meta.sub));
    b.append(el('span', 'sb-nav-ico', meta.ico), txt);
    if (badge) b.append(el('span', 'sb-nav-badge', badge));
    b.addEventListener('click', onClick);
    return b;
  }

  function renderSidebarNavList(nav, isMgr, ar) {
    nav.replaceChildren();
    const ordCount = $('badgeOrders') ? Number($('badgeOrders').textContent || '0') : 0;
    const pinned = new Set(
      FOH.bottomBar && FOH.bottomBar.getActiveTabs ? FOH.bottomBar.getActiveTabs().map((t) => t.view) : []
    );

    const items = [
      ['opening', ''],
      ['closing_sheet', '🌙'],
      ['orders', ordCount > 0 ? String(ordCount) : ''],
      ['inv', '📦'],
      ['academy', '🎓'],
      ['profile', '👤'],
    ];
    if (isMgr) items.push(['team', '👥'], ['settings', '⚙️']);

    const allowedViews = getAppRoleIdentity().allowedViews || [];
    items.forEach(([v, badge]) => {
      if (pinned.has(v)) return;
      if (v === 'inv' && S.previewEmployee) return;
      if (allowedViews.length && !allowedViews.includes(v)) return;
      nav.append(createSidebarNavItem(v, badge, ar));
    });
    const addAction = (key, badge, openFn) => nav.append(createActionItem(getSectionMeta(key), badge, () => {
      closeSidebar();
      if (openFn) openFn();
    }));
    addAction('breakage', '', FOH.invBreak && FOH.invBreak.open);
    const ob = FOH.cloudOutbox || {};
    const qTotal = (ob.getPendingCount ? ob.getPendingCount() : 0) + (ob.getDeadLetterCount ? ob.getDeadLetterCount() : 0);
    addAction('diagnostics', qTotal ? String(qTotal) : '', FOH.outboxDiagnostics && FOH.outboxDiagnostics.open);
    delete nav.dataset.v10Scoped;
    enhanceSidebarAndInventory();
  }

  function renderSidebarContent() {
    const ar = isAr();
    const gov = loadGov();
    const sess = getSession();
    const isMgr = Boolean(sess && sess.isManager);
    if ($('sbRestaurantName')) $('sbRestaurantName').textContent = '🍽 ' + (ar ? gov.restaurantNameAr : gov.restaurantName);
    if ($('sbNavTitle')) $('sbNavTitle').textContent = ar ? 'أقسام إضافية · اختر للتركيز' : 'MORE SECTIONS · TAP TO FOCUS';
    const profBox = $('sbProfileCard');
    if (profBox) renderSidebarProfileCard(profBox, sess, ar);
    const nav = $('sbNavList');
    if (nav) renderSidebarNavList(nav, isMgr, ar);
  }

  // Security Hardening: Wrap switchView with strict allowedViews check after canonicalizing legacy aliases
  const origSwitchView = switchView;
  function secureSwitchView(nextView) {
    const sess = getSession();
    const target = FOH.navCapabilities && FOH.navCapabilities.canonicalizeView
      ? FOH.navCapabilities.canonicalizeView(nextView, sess)
      : nextView;
    const roleIdent = getAppRoleIdentity();
    const ar = isAr();
    if (roleIdent && roleIdent.allowedViews && !roleIdent.allowedViews.includes(target)) {
      if (FOH.edit && FOH.edit.toast) {
        FOH.edit.toast(ar ? '⚠️ ليس لديك صلاحية الوصول إلى هذه الصفحة' : '⚠️ Access restricted for your role');
      }
      return;
    }
    origSwitchView(target);
  }

  FOH.navigation = {
    enhanceChecklistContextAndRoleScope,
    enhanceSidebarAndInventory,
    openSidebar,
    closeSidebar,
    switchView: secureSwitchView,
    getSectionMeta,
    renderSidebarContent,
  };

  FOH.switchView = secureSwitchView;
  FOH.openSidebar = openSidebar;
  FOH.closeSidebar = closeSidebar;
})(window.FOH = window.FOH || {});
