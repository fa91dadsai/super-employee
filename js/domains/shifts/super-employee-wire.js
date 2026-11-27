// Wiring and brand sync helpers for Super Employee UI lifecycle.
(function (FOH) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const S = FOH.state;

  function isAr() {
    return FOH.i18n ? FOH.i18n.lang === 'ar' : false;
  }

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
  }

  function loadGov() {
    return FOH.gov ? FOH.gov.loadGov() : {};
  }

  function saveGov(gov) {
    if (FOH.gov && FOH.gov.saveGov) FOH.gov.saveGov(gov);
  }

  function canCurrentUserAccessOrders() {
    return FOH.roleIdentity ? FOH.roleIdentity.canCurrentUserAccessOrders() : false;
  }

  function syncBrandAndTitles(opts) {
    const { ar, gov, ident, restName, canEdit, isMgr } = opts;
    if ($('loginTitle')) $('loginTitle').textContent = 'Super Employee';
    if ($('loginSubtitle')) $('loginSubtitle').textContent = restName + ' · ' + (ar ? 'منصة العمليات الذكية للمطعم والبار' : 'Smart Restaurant & Bar Operations');
    const brandPill = document.querySelector('.login-brand-pill');
    if (brandPill) brandPill.textContent = '🍽 ' + restName;

    if ($('title')) {
      $('title').textContent = S.editing
        ? (ar ? 'تعديل الشيك ليست' : 'Edit Checklist')
        : (ar ? ident.titleAr : ident.titleEn);
    }
    document.title = (ar ? ident.titleAr : ident.titleEn) + ' · ' + restName;
    if ($('restaurantBadge')) $('restaurantBadge').textContent = '🍽 ' + restName;
    if ($('activeSectionBadge')) $('activeSectionBadge').style.display = 'none';
    if ($('checklistLockPill')) $('checklistLockPill').style.display = 'none';

    if ($('ordersTab')) $('ordersTab').hidden = !canCurrentUserAccessOrders();
    if ($('lockBtn')) {
      $('lockBtn').hidden = !isMgr || S.editing;
      $('lockBtn').textContent = gov.checklistLocked ? '🔒' : '🔓';
      $('lockBtn').title = gov.checklistLocked ? (ar ? 'فتح قفل الشيك ليست' : 'Unlock Checklist') : (ar ? 'قفل الشيك ليست' : 'Lock Checklist');
    }
    if ($('modeBtn')) {
      $('modeBtn').style.display = (canEdit || S.editing) ? '' : 'none';
    }
    document.body.classList.toggle('focused-non-opening', !S.editing && S.view !== 'opening');
  }

  function renderTeamDirectoryHost(root) {
    const ar = isAr();
    const sess = getSession();
    const caps = (sess && sess.capabilities) || {};
    const canManage = Boolean(sess && (sess.isManager || caps.manage_staff));
    root.replaceChildren();
    if (!canManage) {
      const card = document.createElement('section');
      card.className = 'card';
      card.style.padding = '24px 16px';
      card.textContent = ar ? '🔒 إدارة الفريق مخصصة للمدير فقط.' : '🔒 Team management is restricted to managers.';
      root.append(card);
      return;
    }
    if (FOH.staffDirectoryUi && FOH.staffDirectoryUi.renderDirectory) {
      FOH.staffDirectoryUi.renderDirectory(root, {
        staff: (S.tpl && S.tpl.staff) || [],
        ar,
        roleName: (rid) => (FOH.taskSheet && FOH.taskSheet.roleName ? FOH.taskSheet.roleName(rid) : rid || 'Staff'),
      });
    }
  }

  function renderFloorFallbackHub(root) {
    if (FOH.floorPulseView && FOH.floorPulseView.render) {
      FOH.floorPulseView.render(root);
      return;
    }
    const ar = isAr();
    root.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'floor-hub-shell';
    const card = document.createElement('section');
    card.className = 'card';
    card.style.padding = '16px';
    const h = document.createElement('h3');
    h.textContent = ar ? '🏛️ مركز الصالة والشفت' : '🏛️ Floor Command Hub';
    const grid = document.createElement('div');
    grid.className = 'hub-quick-grid';
    [
      ['opening', ar ? '📋 الشيتات' : '📋 Sheets'],
      ['inv', ar ? '📦 الجرد' : '📦 Inventory'],
      ['team', ar ? '👥 الفريق' : '👥 Team'],
      ['settings', ar ? '⚙️ الإعدادات' : '⚙️ Settings'],
    ].forEach(([view, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.textContent = label;
      b.addEventListener('click', () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView(view));
      grid.append(b);
    });
    card.append(h, grid);
    wrap.append(card);
    root.append(wrap);
  }

  function renderActiveNonOpeningViews() {
    if (S.editing) return;
    if (S.view === 'academy' && $('academyView') && FOH.academyView) FOH.academyView.renderAcademyView($('academyView'));
    if (S.view === 'tips' && $('tipsView') && FOH.tipsCloudView) FOH.tipsCloudView.renderCloudTips($('tipsView'));
    if (S.view === 'ordersLog' && $('ordersLogView') && FOH.ordersManagerLogView) {
      FOH.ordersManagerLogView.render($('ordersLogView'));
    }
    if (S.view === 'floor' && $('floorView')) renderFloorFallbackHub($('floorView'));
    if (S.view === 'profile' && $('profilePageView') && FOH.profileDialogSettings && FOH.profileDialogSettings.renderProfilePageView) {
      FOH.profileDialogSettings.renderProfilePageView($('profilePageView'));
    }
    if ((S.view === 'schedule' || S.view === 'dayoff') && $('scheduleView')) {
      $('scheduleView').replaceChildren();
      const sec = FOH.scheduleSimpleView && FOH.scheduleSimpleView.renderScheduleView
        ? FOH.scheduleSimpleView.renderScheduleView(false)
        : (FOH.dayOff && FOH.dayOff.buildDayOffSection ? FOH.dayOff.buildDayOffSection(false) : null);
      if (sec) $('scheduleView').append(sec);
    }
    if ((S.view === 'team' || S.view === 'employees') && $('teamView')) renderTeamDirectoryHost($('teamView'));
    if (S.view === 'settings' && $('settingsView')) {
      if (FOH.settingsView) FOH.settingsView.renderSettingsView($('settingsView'));
      if (FOH.hoursSettings) FOH.hoursSettings.appendHoursAndSuperRolesSettings($('settingsView'));
    }
  }

  function wireSidebarControls() {
    const openSidebar = () => FOH.navigation && FOH.navigation.openSidebar && FOH.navigation.openSidebar();
    const closeSidebar = () => FOH.navigation && FOH.navigation.closeSidebar && FOH.navigation.closeSidebar();

    if ($('sidebarToggleBtn')) $('sidebarToggleBtn').addEventListener('click', openSidebar);
    if ($('sbCloseBtn')) $('sbCloseBtn').addEventListener('click', closeSidebar);
    if ($('sidebarBackdrop')) $('sidebarBackdrop').addEventListener('click', closeSidebar);

    if ($('sbThemeToggle')) {
      $('sbThemeToggle').addEventListener('click', () => {
        if (FOH.erpPwa && FOH.erpPwa.setTheme) {
          FOH.erpPwa.setTheme(document.body.classList.contains('dark') ? 'light' : 'dark');
        }
      });
    }
    if ($('sbLogoutBtn')) {
      $('sbLogoutBtn').addEventListener('click', async () => {
        // clearSession flushes (~3s), may ask to park queued work, and returns false if the user stays.
        const done = FOH.sessionAuth && FOH.sessionAuth.clearSession ? await FOH.sessionAuth.clearSession() : false;
        if (!done) return;
        closeSidebar();
        location.reload();
      });
    }
  }

  function wireChecklistLockGuards() {
    if ($('lockBtn')) {
      $('lockBtn').addEventListener('click', () => {
        const gov = loadGov();
        const sess = getSession();
        gov.checklistLocked = !gov.checklistLocked;
        gov.lockedBy = (sess && sess.displayName) || 'Supervisor';
        if (gov.checklistLocked) S.editing = false;
        saveGov(gov);
        FOH.edit.toast(gov.checklistLocked ? (isAr() ? 'تم قفل الشيك ليست 🔒' : 'Checklist locked 🔒') : (isAr() ? 'تم فتح قفل الشيك ليست 🔓' : 'Checklist unlocked 🔓'));
        FOH.app.render();
      });
    }
  }

  FOH.superEmployeeWire = {
    syncBrandAndTitles,
    renderActiveNonOpeningViews,
    wireSidebarControls,
    wireChecklistLockGuards,
  };
})(window.FOH = window.FOH || {});

