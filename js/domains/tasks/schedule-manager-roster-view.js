// foh-opening/js/domains/tasks/schedule-manager-roster-view.js
// Manager Mobile Team Schedule Cockpit: Day-by-Shift Roster View, 7-Day Employee Strip & Instant Approvals Trigger
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : true);
  const store = () => FOH.scheduleMatrixStore;
  const helper = () => FOH.scheduleHelpers;
  const CLUSTERS = ['ALL', 'CAPTAIN', 'WAITER', 'BARTENDER', 'HOSTESS', 'MANAGEMENT'];
  const CLUSTER_AR = {
    ALL: 'الكل', CAPTAIN: 'كابتن', WAITER: 'نادل',
    BARTENDER: 'بارتندر', HOSTESS: 'مضيفة', MANAGEMENT: 'الإدارة',
  };

  let activeWeek = null;
  let activeDate = null;
  let activeRole = 'ALL';
  let viewMode = 'day'; // 'day' | 'employee' | 'cloud'

  const canBuildRoster = () => {
    const sess = FOH.sessionAuth && FOH.sessionAuth.getSession ? FOH.sessionAuth.getSession() : null;
    const caps = (sess && sess.capabilities) || {};
    return Boolean(FOH.scheduleRosterBuilderUi && sess && (sess.isManager || caps.manage_roster));
  };

  const toast = (m) => { if (FOH.edit && FOH.edit.toast) FOH.edit.toast(m); };

  function dayParts(iso, ar) {
    return helper() && helper().formatDayParts ? helper().formatDayParts(iso, ar) : { dowLabel: iso.slice(5), dateLabel: '', fullLabel: iso };
  }

  function shiftWeek(iso, delta) {
    return helper() && helper().shiftWeekISO ? helper().shiftWeekISO(iso, delta) : iso;
  }

  function statusChipMeta(cell, ar) {
    if (cell.kind === 'off') {
      if (cell.status === 'pending') return { cls: 'is-pending', text: ar ? '⏳ طلب إجازة' : '⏳ OFF Req' };
      return { cls: 'is-off', text: ar ? '🏖️ إجازة OFF' : '🏖️ OFF' };
    }
    if (cell.status === 'approved') return { cls: 'is-approved', text: ar ? '✅ معتمد' : '✅ Approved' };
    if (cell.status === 'pending') return { cls: 'is-pending', text: ar ? '⏳ معلق' : '⏳ Pending' };
    if (cell.status === 'scheduled') return { cls: 'is-roster', text: ar ? '📅 مجدول' : '📅 Roster' };
    return { cls: 'is-auto', text: ar ? '— غير معين' : '— Open' };
  }

  function renderHeaderControls({ rosterData, ar, onRerender }) {
    const wrap = el('div', 'mgr-roster-controls roster-compact-head');
    const titleRow = el('div', 'emp-week-head');
    const modeSwitch = el('div', 'mgr-mode-switch');
    const modes = [['day', ar ? '📅 حسب اليوم' : '📅 By Day'], ['employee', ar ? '👥 جدول الموظفين' : '👥 By Employee']];
    if (canBuildRoster()) modes.push(['cloud', ar ? '✏️ منشئ السحابة' : '✏️ Cloud Builder']);
    modes.forEach(([m, lbl]) => {
      const btn = el('button', 'mgr-mode-btn' + (viewMode === m ? ' is-active' : ''), lbl);
      btn.type = 'button';
      btn.addEventListener('click', (e) => { e.stopPropagation(); viewMode = m; onRerender(); });
      modeSwitch.append(btn);
    });
    if (FOH.scheduleRosterExportUi && typeof FOH.scheduleRosterExportUi.openExportSheet === 'function') {
      const waBtn = el('button', 'mgr-mode-btn mgr-export-trigger-btn', ar ? '📤 واتساب' : '📤 Share');
      waBtn.type = 'button';
      waBtn.title = ar ? 'تصدير ومشاركة صورة الجدول على واتساب' : 'Export & Share Roster Image to WhatsApp';
      waBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        FOH.scheduleRosterExportUi.openExportSheet({ rosterData, activeRole, ar });
      });
      modeSwitch.append(waBtn);
    }
    titleRow.append(el('h4', 'emp-week-title', ar ? '📋 جدول دوام الفريق' : '📋 Team Duty Roster'), modeSwitch);

    const nav = el('div', 'emp-week-nav');
    const prevBtn = el('button', 'emp-week-nav-btn', ar ? '›' : '‹');
    prevBtn.type = 'button';
    prevBtn.dataset.dir = 'prev';
    if (prevBtn.setAttribute) prevBtn.setAttribute('aria-label', ar ? 'الأسبوع السابق' : 'Previous week');
    prevBtn.addEventListener('click', (e) => { e.stopPropagation(); activeWeek = shiftWeek(rosterData.weekStart, -7); activeDate = null; onRerender(); });
    const endDate = rosterData.weekDates[rosterData.weekDates.length - 1] || rosterData.weekStart;
    const rangeSpan = el('span', 'emp-week-range', `${rosterData.weekStart} — ${endDate}`);
    rangeSpan.dir = 'ltr';
    const nextBtn = el('button', 'emp-week-nav-btn', ar ? '‹' : '›');
    nextBtn.type = 'button';
    nextBtn.dataset.dir = 'next';
    if (nextBtn.setAttribute) nextBtn.setAttribute('aria-label', ar ? 'الأسبوع التالي' : 'Next week');
    nextBtn.addEventListener('click', (e) => { e.stopPropagation(); activeWeek = shiftWeek(rosterData.weekStart, 7); activeDate = null; onRerender(); });
    nav.append(prevBtn, rangeSpan, nextBtn);

    const roleBar = el('div', 'dow-quick-pills');
    CLUSTERS.forEach((r) => {
      const b = el('button', 'date-chip' + (activeRole === r ? ' on' : ''), ar ? (CLUSTER_AR[r] || r) : (r === 'ALL' ? 'All' : r));
      b.type = 'button';
      b.addEventListener('click', (e) => { e.stopPropagation(); activeRole = r; onRerender(); });
      roleBar.append(b);
    });

    if (viewMode === 'cloud') wrap.append(titleRow);
    else wrap.append(titleRow, nav, roleBar);
    return wrap;
  }

  function renderDaySnapStrip({ weekDates, staffRows, ar, onSelectDay }) {
    const strip = el('div', 'mgr-day-strip');
    weekDates.forEach((dt) => {
      const parts = dayParts(dt, ar);
      const pendingN = staffRows.filter((r) => r.days[dt] && r.days[dt].status === 'pending').length;
      const offN = staffRows.filter((r) => r.days[dt] && r.days[dt].kind === 'off').length;
      const isActive = activeDate === dt;
      const pill = el('button', 'mgr-day-pill' + (isActive ? ' is-active' : ''), '');
      pill.type = 'button';
      const metaTxt = pendingN > 0 ? `⏳${pendingN}` : (offN > 0 ? `🏖️${offN}` : '');
      pill.append(el('strong', '', parts.dowLabel), el('small', '', parts.dateLabel));
      if (metaTxt) pill.append(el('span', 'mgr-day-dot' + (pendingN > 0 ? ' is-pending' : ''), metaTxt));
      pill.addEventListener('click', (e) => { e.stopPropagation(); onSelectDay(dt); });
      strip.append(pill);
    });
    return strip;
  }

  function renderShiftStaffRow(emp, cell, ar, onRefresh) {
    const row = el('div', `dayoff-item mgr-roster-row is-${cell.kind}`);
    const info = el('div', 'mgr-roster-info');
    info.append(
      el('b', '', `${emp.staff_name}`),
      el('div', 'mgr-roster-meta', `${emp.position_code} · Lv ${emp.level}`),
    );
    if (cell.start && cell.kind === 'shift') {
      const tSpan = el('span', 'mgr-shift-time', cell.end ? `${cell.start} – ${cell.end}` : cell.start);
      tSpan.dir = 'ltr';
      info.append(tSpan);
    }

    const endCol = el('div', 'mgr-roster-end');
    const st = statusChipMeta(cell, ar);
    endCol.append(el('span', `emp-row-status ${st.cls}`, st.text));
    if (cell.status === 'pending' && cell.pickId && FOH.scheduleManagerMobile && FOH.scheduleManagerMobile.reviewWeeklyPick) {
      const okBtn = el('button', 'mgr-quick-approve', '✓');
      okBtn.type = 'button';
      okBtn.title = ar ? 'اعتماد فوري' : 'Quick Approve';
      okBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const res = FOH.scheduleManagerMobile.reviewWeeklyPick({ pickId: cell.pickId, status: 'approved' });
        toast(res.ok ? (ar ? `تم اعتماد ${emp.staff_name}` : `Approved ${emp.staff_name}`) : res.message);
        if (res.ok) onRefresh();
      });
      endCol.append(okBtn);
    }
    row.append(info, endCol);
    return row;
  }

  function renderByDayPanel({ weekDates, filteredStaff, ar, onSelectDay, onRefresh }) {
    const box = el('div', 'mgr-roster-panel');
    if (!activeDate || !weekDates.includes(activeDate)) activeDate = weekDates[0];

    const onCount = filteredStaff.filter((s) => s.days[activeDate] && s.days[activeDate].kind === 'shift').length;
    const offCount = filteredStaff.filter((s) => s.days[activeDate] && s.days[activeDate].kind === 'off').length;
    const waitCount = filteredStaff.filter((s) => s.days[activeDate] && s.days[activeDate].status === 'pending').length;

    const kpiRow = el('div', 'lr-kpi-row');
    kpiRow.append(
      el('span', 'lr-kpi is-ok', ar ? `✅ مداومون: ${onCount}` : `✅ Working: ${onCount}`),
      el('span', 'lr-kpi', ar ? `🏖️ OFF: ${offCount}` : `🏖️ OFF: ${offCount}`),
      el('span', `lr-kpi ${waitCount > 0 ? 'is-warn' : ''}`, ar ? `⏳ معلق: ${waitCount}` : `⏳ Pending: ${waitCount}`),
    );
    box.append(kpiRow, renderDaySnapStrip({ weekDates, staffRows: filteredStaff, ar, onSelectDay }));

    const groups = new Map();
    filteredStaff.forEach((emp) => {
      const cell = emp.days[activeDate] || { kind: 'unassigned', status: 'unassigned', label: '' };
      const gKey = cell.kind === 'off' ? '__OFF__' : (cell.kind === 'unassigned' ? '__OPEN__' : (cell.label || 'Shift'));
      if (!groups.has(gKey)) groups.set(gKey, { key: gKey, kind: cell.kind, items: [] });
      groups.get(gKey).items.push({ emp, cell });
    });

    const orderedKeys = [...groups.keys()].sort((a, b) => {
      if (a === '__OFF__') return 1;
      if (b === '__OFF__') return -1;
      if (a === '__OPEN__') return 1;
      if (b === '__OPEN__') return -1;
      return a.localeCompare(b);
    });

    orderedKeys.forEach((k) => {
      const g = groups.get(k);
      const sec = el('div', 'mgr-shift-group');
      const gTitle = k === '__OFF__' ? (ar ? `🏖️ في إجازة (OFF) · ${g.items.length}` : `🏖️ Day Off (OFF) · ${g.items.length}`)
        : k === '__OPEN__' ? (ar ? `⚪ غير معيّنين بعد · ${g.items.length}` : `⚪ Unassigned · ${g.items.length}`)
          : `🕓 ${k} · ${g.items.length}`;
      sec.append(el('div', 'mgr-shift-group-head', gTitle));
      g.items.forEach(({ emp, cell }) => sec.append(renderShiftStaffRow(emp, cell, ar, onRefresh)));
      box.append(sec);
    });
    return box;
  }

  function renderByEmployeePanel({ weekDates, filteredStaff, ar, onInspectDay }) {
    const box = el('div', 'mgr-roster-panel');
    filteredStaff.forEach((emp) => {
      const card = el('div', 'dayoff-item mgr-emp-week-card');
      const top = el('div', 'mgr-emp-top');
      top.append(el('b', '', `👤 ${emp.staff_name}`), el('span', 'dayoff-badge approved', `${emp.position_code} · Lv ${emp.level}`));
      const strip = el('div', 'mgr-emp-7strip');
      weekDates.forEach((dt) => {
        const c = emp.days[dt] || { kind: 'unassigned', status: 'unassigned', shortLabel: '—' };
        const parts = dayParts(dt, ar);
        const chip = el('button', `mgr-emp-day-chip is-${c.kind} st-${c.status}`, '');
        chip.type = 'button';
        chip.append(el('small', '', parts.dowLabel), el('strong', '', c.shortLabel));
        chip.addEventListener('click', (e) => { e.stopPropagation(); activeDate = dt; viewMode = 'day'; onInspectDay(); });
        strip.append(chip);
      });
      card.append(top, strip);
      box.append(card);
    });
    return box;
  }

  function mountManagerRoster(root, onExternalRefresh) {
    const ar = isAr();
    const s = store();
    const state = s.loadMatrixState();
    const todayDate = (FOH.time && FOH.time.todayISO) ? FOH.time.todayISO() : new Date().toISOString().slice(0, 10);
    const liveRoster = FOH.liveTodayAttendance && FOH.liveTodayAttendance.getTodayLiveRoster
      ? FOH.liveTodayAttendance.getTodayLiveRoster(todayDate) : [];
    const ws = activeWeek || s.nextWeekStartISO();
    const rosterData = helper() && helper().resolveTeamWeekRoster
      ? helper().resolveTeamWeekRoster({ weekStart: ws, matrixState: state, todayDate, liveRoster })
      : { weekStart: ws, weekDates: s.datesInIsoWeek(ws).map((d) => d.date), staffRows: [] };

    const filteredStaff = rosterData.staffRows.filter((r) => activeRole === 'ALL' || r.position_code === activeRole);
    const redraw = () => mountManagerRoster(root, onExternalRefresh);
    const refreshAll = () => { redraw(); if (onExternalRefresh) onExternalRefresh(); };
    if (root.replaceChildren) root.replaceChildren();
    else if (Array.isArray(root.children)) root.children.length = 0;

    root.append(renderHeaderControls({ rosterData, ar, onRerender: redraw }));
    if (viewMode === 'cloud' && canBuildRoster()) {
      const builderBox = el('div', 'mgr-roster-panel');
      root.append(builderBox);
      FOH.scheduleRosterBuilderUi.renderCloudBuilder(builderBox);
    } else if (viewMode === 'employee') {
      root.append(renderByEmployeePanel({ weekDates: rosterData.weekDates, filteredStaff, ar, onInspectDay: redraw }));
    } else {
      root.append(renderByDayPanel({ weekDates: rosterData.weekDates, filteredStaff, ar, onSelectDay: (dt) => { activeDate = dt; redraw(); }, onRefresh: refreshAll }));
    }
  }

  function renderManagerRosterSection(inDialog, onRefreshOpt) {
    const sec = el('section', inDialog ? 'prof-section' : 'card matrix-sec-card');
    mountManagerRoster(sec, onRefreshOpt);
    return sec;
  }

  FOH.scheduleManagerRosterView = { renderManagerRosterSection };
})(window.FOH = window.FOH || {});
