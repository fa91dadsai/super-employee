// foh-opening/js/domains/tasks/schedule-simple-view.js
// Confirmed Weekly Schedule (my_week_roster) + Day-Off Requests for default 'simple' mode,
// keeping Manager Cockpit & opt-in 'matrix_gamified' routing cleanly separated.
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang !== 'en' : true);
  const pick = (en, ar) => (isAr() ? ar : en);

  function getPolicyMode() {
    const pol = FOH.cloudHydrate && FOH.cloudHydrate.getSchedulePolicy ? FOH.cloudHydrate.getSchedulePolicy() : null;
    return pol && pol.mode === 'matrix_gamified' ? 'matrix_gamified' : 'simple';
  }

  function shiftStatusPill(row) {
    if (row.preset_kind === 'work') {
      const time = row.start_time && row.end_time ? `${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)}` : '';
      return { cls: 'is-roster', text: `${row.preset_name || pick('Work', 'دوام')}${time ? ' · ' + time : ''}` };
    }
    if (row.preset_kind === 'leave') return { cls: 'is-off', text: row.preset_name || pick('Leave', 'مغادرة') };
    if (row.preset_kind === 'comp_off') return { cls: 'is-approved', text: row.preset_name || pick('Comp Off', 'تعويض') };
    return { cls: 'is-off', text: row.preset_name || pick('Off', 'إجازة') };
  }

  function renderConfirmedDayRow(row) {
    const ar = isAr();
    const parts = FOH.scheduleHelpers && FOH.scheduleHelpers.formatDayParts
      ? FOH.scheduleHelpers.formatDayParts(row.business_date, ar)
      : { fullLabel: row.business_date };
    const pill = shiftStatusPill(row);
    const line = el('div', 'simple-day-row');
    const dateBox = el('div', 'simple-day-date');
    dateBox.append(el('strong', '', parts.fullLabel || row.business_date), el('small', 'muted', row.business_date));
    const badge = el('span', 'dayoff-badge ' + pill.cls, pill.text);
    line.append(dateBox, badge);
    return line;
  }

  function renderConfirmedWeekCard(roster) {
    const card = el('section', 'card simple-week-card');
    const head = el('div', 'simple-week-head');
    head.append(
      el('h3', '', pick('📅 This Week (Confirmed)', '📅 جدولي المؤكد هذا الأسبوع')),
      el('span', 'dayoff-badge approved', pick('Published', 'منشور'))
    );
    card.append(head);

    if (!Array.isArray(roster) || !roster.length) {
      card.append(el('p', 'empty', pick(
        'No published schedule for this week yet. Check back once management publishes the roster.',
        'لم يُنشر جدول هذا الأسبوع بعد. سيظهر دوامك المعتمد فور نشره من الإدارة.'
      )));
      return card;
    }

    const list = el('div', 'simple-week-rows');
    roster.forEach((row) => list.append(renderConfirmedDayRow(row)));
    card.append(list);
    return card;
  }

  function renderSimpleEmployeePanel(inDialog) {
    const sess = FOH.sessionAuth && FOH.sessionAuth.getSession ? FOH.sessionAuth.getSession() : null;
    const ar = isAr();
    const wrap = el('div', 'schedule-simple-shell');
    const roster = FOH.cloudHydrate && FOH.cloudHydrate.getMyWeekRoster ? FOH.cloudHydrate.getMyWeekRoster() : null;
    wrap.append(renderConfirmedWeekCard(roster));

    if (FOH.dayOff && FOH.dayOff.buildLegacyDayOffCard) {
      const det = el('details', 'simple-dayoff-box');
      det.open = true;
      det.append(
        el('summary', '', pick('📝 Request Day-Off / Leave', '📝 طلب عطلة / إجازة')),
        FOH.dayOff.buildLegacyDayOffCard(inDialog, sess, ar)
      );
      wrap.append(det);
    }
    return wrap;
  }

  function renderEmployeeByMode(inDialog) {
    const ar = isAr();
    if (getPolicyMode() === 'matrix_gamified' && FOH.scheduleEmployeeView && FOH.scheduleEmployeeView.renderEmployeeScheduleSection) {
      const wrap = el('div', 'matrix-panel-group');
      wrap.append(FOH.scheduleEmployeeView.renderEmployeeScheduleSection(inDialog));
      if (FOH.dayOff && FOH.dayOff.buildLegacyDayOffCard) {
        const sess = FOH.sessionAuth && FOH.sessionAuth.getSession ? FOH.sessionAuth.getSession() : null;
        const det = el('details', 'legacy-dayoff-accordion');
        det.append(el('summary', '', pick('📝 Manual Leave Request & Log', '📝 طلب إجازة استثنائية / سجل الإجازات')), FOH.dayOff.buildLegacyDayOffCard(inDialog, sess, ar));
        wrap.append(det);
      }
      return wrap;
    }
    return renderSimpleEmployeePanel(inDialog);
  }

  function renderScheduleView(inDialog) {
    const ar = isAr();
    const sess = FOH.sessionAuth && FOH.sessionAuth.getSession ? FOH.sessionAuth.getSession() : null;
    const leadRole = FOH.roleIdentity && FOH.roleIdentity.getLeadershipRole ? FOH.roleIdentity.getLeadershipRole(sess) : null;
    const isPreviewEmp = Boolean(FOH.state && FOH.state.previewEmployee);
    const minePanel = renderEmployeeByMode(inDialog);

    if (!leadRole || isPreviewEmp) return minePanel;

    const wrap = el('div', 'schedule-matrix-wrap');
    const canVerifyLive = Boolean(FOH.roleIdentity && FOH.roleIdentity.hasLeadershipPerm && FOH.roleIdentity.hasLeadershipPerm('canManageLiveAttendance'));
    const rosterPanel = FOH.scheduleManagerRosterView ? el('div', 'matrix-panel-group') : null;
    const livePanel = canVerifyLive ? el('div', 'matrix-panel-group') : null;
    const approvalsPanel = el('div', 'matrix-panel-group');

    const refreshMgr = () => {
      if (rosterPanel && FOH.scheduleManagerRosterView) {
        rosterPanel.replaceChildren(FOH.scheduleManagerRosterView.renderManagerRosterSection(inDialog, refreshMgr));
      }
    };
    if (rosterPanel && FOH.scheduleManagerRosterView) rosterPanel.append(FOH.scheduleManagerRosterView.renderManagerRosterSection(inDialog, refreshMgr));
    if (livePanel && FOH.liveTodayAttendance) livePanel.append(FOH.liveTodayAttendance.renderLiveTodayAttendanceSection(inDialog, refreshMgr));
    if (FOH.scheduleManagerMobile) approvalsPanel.append(FOH.scheduleManagerMobile.renderManagerScheduleSection(inDialog, refreshMgr));
    if (FOH.scheduleManagerMobile && FOH.scheduleManagerMobile.buildManagerCockpitTabs) {
      wrap.append(FOH.scheduleManagerMobile.buildManagerCockpitTabs({ rosterPanel, livePanel, approvalsPanel, minePanel, ar }));
    }
    wrap.append(...[rosterPanel, approvalsPanel, livePanel, minePanel].filter(Boolean));
    return wrap;
  }

  FOH.scheduleSimpleView = {
    getPolicyMode,
    renderConfirmedWeekCard,
    renderSimpleEmployeePanel,
    renderScheduleView,
  };
})(window.FOH = window.FOH || {});
