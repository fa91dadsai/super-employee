// foh-opening/js/domains/navigation/nav-capabilities.js
// Maps server session capabilities to single-word <= 9 char role bottom bars and canonical view routes.
(function (FOH) {
  'use strict';

  const VIEW_ALIASES = { dayoff: 'schedule', employees: 'team', today: 'mine', sheets: 'opening' };
  const MAX_LABEL_LEN = 9;

  const capOf = (sess) => (sess && sess.capabilities && typeof sess.capabilities === 'object' ? sess.capabilities : {});

  function isLeadershipSession(sess) {
    if (!sess) return false;
    if (sess.isManager) return true;
    const caps = capOf(sess);
    return Boolean(caps.manage_roster || caps.signoff_shift || caps.manage_checklist);
  }

  function getRoleHomeView(sess) {
    return isLeadershipSession(sess) ? 'floor' : 'opening';
  }

  function canonicalizeView(view, sess) {
    const raw = String(view || '').trim();
    if (raw === 'dashboard') return getRoleHomeView(sess);
    return VIEW_ALIASES[raw] || raw || 'opening';
  }

  function getEmployeeBarTabs() {
    return [
      { id: 'opening', view: 'opening', ico: '📋', labelAr: 'الشيتات', labelEn: 'Sheets', badgeId: 'botBadgeOpening' },
      { id: 'schedule', view: 'schedule', ico: '📅', labelAr: 'الدوام', labelEn: 'Schedule', badgeId: 'botBadgeSchedule' },
      { id: 'mine', view: 'mine', ico: '✅', labelAr: 'مهامي', labelEn: 'Today', isCenter: true, isHeroBubble: true, badgeId: 'botBadgeMine' },
      { id: 'tips', view: 'tips', ico: '💰', labelAr: 'التبس', labelEn: 'Tips', badgeId: 'botBadgeTips' },
      { id: 'profile', view: 'profile', ico: '👤', labelAr: 'ملفي', labelEn: 'Profile' },
    ];
  }

  function getLeadershipBarTabs(sess, opts = {}) {
    const caps = capOf(sess);
    const hasOrders = Boolean(caps.dispatch_orders || (sess && sess.isManager));
    const hasTips = Boolean(caps.manage_tips || caps.approve_tips || opts.isLinkedTipEmployee);
    const hasTeam = Boolean(caps.manage_staff || (sess && sess.isManager));

    const slot2 = hasOrders
      ? { id: 'orders', view: 'orders', ico: '🛒', labelAr: 'الطلبيات', labelEn: 'Orders', badgeId: 'botBadgeOrders' }
      : { id: 'opening', view: 'opening', ico: '📋', labelAr: 'الشيتات', labelEn: 'Sheets', badgeId: 'botBadgeOpening' };
    const slot4 = hasTips
      ? { id: 'tips', view: 'tips', ico: '💰', labelAr: 'التبس', labelEn: 'Tips', badgeId: 'botBadgeTips' }
      : { id: 'academy', view: 'academy', ico: '🎓', labelAr: 'التدريب', labelEn: 'Training' };
    const slot5 = hasTeam
      ? { id: 'team', view: 'team', ico: '👥', labelAr: 'الفريق', labelEn: 'Team' }
      : { id: 'profile', view: 'profile', ico: '👤', labelAr: 'ملفي', labelEn: 'Profile' };

    return [
      { id: 'schedule', view: 'schedule', ico: '📅', labelAr: 'الجدول', labelEn: 'Schedule', badgeId: 'botBadgeSchedule' },
      slot2,
      { id: 'floor', view: 'floor', ico: '🏛️', labelAr: 'الصالة', labelEn: 'Floor', isCenter: true, isHeroBubble: true, badgeId: 'botBadgeFloor' },
      slot4,
      slot5,
    ];
  }

  function getBottomBarTabs(sess, opts = {}) {
    return isLeadershipSession(sess) ? getLeadershipBarTabs(sess, opts) : getEmployeeBarTabs();
  }

  FOH.navCapabilities = {
    MAX_LABEL_LEN,
    VIEW_ALIASES,
    isLeadershipSession,
    getRoleHomeView,
    canonicalizeView,
    getEmployeeBarTabs,
    getLeadershipBarTabs,
    getBottomBarTabs,
  };
})(window.FOH = window.FOH || {});
