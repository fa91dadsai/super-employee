// foh-opening/js/domains/tasks/live-today-attendance-view.js
// Sleek 1-Handed Live Roster Check-In UI, Inline Deduction Drawer & Collapsible Emergency Switch
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const domain = () => FOH.liveTodayAttendance;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : true);

  let activePrompt = null;
  let activeAttFilter = 'ALL';
  let switchForm = { employeeAId: '', employeeBId: '', switchKind: 'same_day_periods', transferTip: true };

  const todayISO = () => (FOH.time && FOH.time.todayISO ? FOH.time.todayISO() : new Date().toISOString().slice(0, 10));
  const toast = (msg) => { if (FOH.edit && FOH.edit.toast) FOH.edit.toast(msg); };
  const clearNode = (n) => { if (n.replaceChildren) n.replaceChildren(); else if (Array.isArray(n.children)) n.children.length = 0; };

  function makeBtn(cls, text, onClick, attrsOpt) {
    const b = el('button', cls, text);
    b.type = 'button';
    if (attrsOpt) Object.keys(attrsOpt).forEach((k) => { b[k] = attrsOpt[k]; });
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return b;
  }

  function makeSelect(items, curVal, onChange) {
    const sel = el('select', 'in matrix-select');
    items.forEach((item) => {
      const o = el('option', '', item.label);
      o.value = item.value;
      o.selected = curVal === item.value;
      sel.append(o);
    });
    sel.addEventListener('change', (e) => onChange(e.target.value));
    return sel;
  }

  function labeledField(title, ctrl) {
    const lbl = el('label', 'matrix-field-lbl', title);
    lbl.append(ctrl);
    return lbl;
  }

  function initialsForName(name) {
    const parts = String(name || 'ST').replace(/\(.*\)/g, '').trim().split(/\s+/);
    return ((parts[0] ? parts[0][0] : 'S') + (parts[1] ? parts[1][0] : parts[0][1] || '')).toUpperCase();
  }

  function statusMeta(st, ar) {
    if (st === 'WORKED') return { cls: 'is-worked', badge: ar ? '✓ حاضر' : '✓ Present' };
    if (st === 'LATE') return { cls: 'is-late', badge: ar ? '⏰ متأخر' : '⏰ Late' };
    if (st === 'VACATION') return { cls: 'is-vacation', badge: ar ? '🏖️ إجازة' : '🏖️ Off' };
    if (st === 'NO_SHOW' || st === 'SICK') return { cls: 'is-absent', badge: ar ? '✕ غياب' : '✕ No-Show' };
    return { cls: 'is-pending', badge: ar ? '⏳ بانتظار' : '⏳ Pending' };
  }

  function renderHeroAndFilters(roster, date, ar, refresh) {
    const wrap = el('div', 'lr-hero-wrap');
    const presentN = roster.filter((r) => r.latest_attendance && r.latest_attendance.attendance_status === 'WORKED').length;
    const issueN = roster.filter((r) => r.latest_attendance && r.latest_attendance.attendance_status !== 'WORKED').length;
    const pendingN = roster.length - presentN - issueN;
    const pct = roster.length ? Math.round(((roster.length - pendingN) / roster.length) * 100) : 0;

    const top = el('div', 'lr-hero-head');
    const titleBox = el('div', '');
    titleBox.append(el('h4', 'lr-hero-title', ar ? '⚡ تأكيد الحضور اليومي' : '⚡ Shift Check-In'), el('span', 'lr-date-pill', date));
    top.append(titleBox, el('span', 'lr-ratio-pill', `${roster.length - pendingN} / ${roster.length}`));

    const track = el('div', 'lr-progress-track');
    const fill = el('div', 'lr-progress-fill');
    fill.style.width = `${pct}%`;
    track.append(fill);

    const kpis = el('div', 'lr-kpi-row');
    kpis.append(
      el('span', 'lr-kpi is-ok', `${ar ? '✓ حاضر' : '✓ Present'} ${presentN}`),
      el('span', 'lr-kpi is-wait', `${ar ? '⏳ بانتظار' : '⏳ Pending'} ${pendingN}`),
      el('span', 'lr-kpi is-warn', `${ar ? '⚠ ملاحظات' : '⚠ Alerts'} ${issueN}`),
    );
    if (pendingN > 0) {
      kpis.append(makeBtn('lr-batch-btn', ar ? `✓ تحضير المتبقي (${pendingN})` : `✓ Check In Rest (${pendingN})`, () => {
        roster.filter((r) => !r.latest_attendance).forEach((emp) => domain().recordLiveAttendance({
          businessDate: date, employeeId: emp.employee_id, staffName: emp.staff_name,
          positionCode: emp.position_code, attendanceStatus: 'WORKED', deductTip: false, deductionPct: 0,
        }));
        toast(ar ? `تم تأكيد حضور ${pendingN} موظف` : `Checked in ${pendingN} pending staff`);
        refresh();
      }));
    }

    const filterRow = el('div', 'lr-filter-chips');
    [['ALL', ar ? `الكل (${roster.length})` : `All (${roster.length})`], ['PENDING', ar ? `بانتظار (${pendingN})` : `Pending (${pendingN})`], ['WORKED', ar ? `حاضر (${presentN})` : `Present (${presentN})`], ['ISSUES', ar ? `تنبيه (${issueN})` : `Alerts (${issueN})`]].forEach(([k, lbl]) => {
      filterRow.append(makeBtn('lr-filter-chip' + (activeAttFilter === k ? ' is-active' : ''), lbl, () => { activeAttFilter = k; refresh(); }));
    });
    wrap.append(top, track, kpis, filterRow);
    return wrap;
  }

  function renderInlineDeductionDrawer(roster, date, ar, refresh) {
    const box = el('div', 'lr-inline-drawer');
    const title = el('div', 'lr-drawer-title', ar ? `خصم التب والنقاط · ${activePrompt.staffName}` : `Tip & Points Deduction · ${activePrompt.staffName}`);
    const ynRow = el('div', 'lr-drawer-seg');
    ynRow.append(
      makeBtn('lr-mini-chip' + (activePrompt.deductTip ? ' is-on' : ''), ar ? 'نعم، اخصم' : 'Deduct Tip', () => { activePrompt.deductTip = true; if (!activePrompt.deductionPct) activePrompt.deductionPct = 50; refresh(); }),
      makeBtn('lr-mini-chip' + (!activePrompt.deductTip ? ' is-on' : ''), ar ? 'بدون خصم' : 'No Deduction', () => { activePrompt.deductTip = false; activePrompt.deductionPct = 0; refresh(); }),
    );
    box.append(title, ynRow);
    if (activePrompt.deductTip) {
      const pctRow = el('div', 'lr-pct-row');
      domain().DEDUCTION_PCT_OPTIONS.forEach((pct) => pctRow.append(makeBtn('lr-mini-chip' + (activePrompt.deductionPct === pct ? ' is-on' : ''), `${pct}%`, () => { activePrompt.deductionPct = pct; refresh(); })));
      box.append(pctRow);
    }
    const covOpts = [{ value: '', label: ar ? '-- بديل يغطي الشفت (اختياري) --' : '-- Optional Cover Staff --' }]
      .concat(roster.filter((r) => r.employee_id !== activePrompt.employeeId).map((r) => ({ value: r.employee_id, label: `${r.staff_name} (${r.position_code})` })));
    const acts = el('div', 'lr-drawer-actions');
    acts.append(
      makeBtn('btn primary lr-confirm-btn', ar ? '✓ تأكيد وحفظ' : '✓ Confirm', () => {
        const res = domain().recordLiveAttendance(Object.assign({}, activePrompt, { businessDate: date }));
        activePrompt = null;
        toast(res.ok ? (ar ? 'تم تحديث الحضور والتب' : 'Attendance synced') : res.message);
        refresh();
      }),
      makeBtn('btn lr-cancel-btn', ar ? 'إلغاء' : 'Cancel', () => { activePrompt = null; refresh(); }),
    );
    box.append(makeSelect(covOpts, activePrompt.coverEmployeeId, (v) => { activePrompt.coverEmployeeId = v; }), acts);
    return box;
  }

  function renderEmployeeCard(emp, roster, date, ar, refresh) {
    const curSt = emp.latest_attendance && emp.latest_attendance.attendance_status;
    const meta = statusMeta(curSt, ar);
    const card = el('article', `lr-card ${meta.cls}`);
    const top = el('div', 'lr-card-top');
    const avatar = el('span', `lr-avatar role-${String(emp.position_code || 'waiter').toLowerCase()}`, initialsForName(emp.staff_name));
    const info = el('div', 'lr-card-info');
    info.append(el('b', 'lr-card-name', emp.staff_name), el('div', 'lr-card-meta', `${emp.position_code} · 🕒 ${emp.shift_label}`));
    top.append(avatar, info, el('span', `lr-status-pill ${meta.cls}`, meta.badge));

    const seg = el('div', 'lr-seg-track');
    seg.append(makeBtn('lr-seg-btn is-ok' + (curSt === 'WORKED' ? ' is-selected' : ''), ar ? '✓ حاضر' : '✓ Present', () => {
      activePrompt = null;
      domain().recordLiveAttendance({ businessDate: date, employeeId: emp.employee_id, staffName: emp.staff_name, positionCode: emp.position_code, attendanceStatus: 'WORKED', deductTip: false, deductionPct: 0 });
      toast(ar ? `تم تحضير ${emp.staff_name}` : `${emp.staff_name} checked in`);
      refresh();
    }));
    [['LATE', ar ? '⏰ تأخير' : '⏰ Late', 'Late'], ['VACATION', ar ? '🏖️ إجازة' : '🏖️ Off', 'Vacation'], ['NO_SHOW', ar ? '✕ غياب' : '✕ No-Show', 'No-Show']].forEach(([st, lbl, a11y]) => {
      const isEditing = activePrompt && activePrompt.employeeId === emp.employee_id && activePrompt.attendanceStatus === st;
      seg.append(makeBtn('lr-seg-btn is-alert' + (curSt === st || isEditing ? ' is-selected' : ''), lbl, () => {
        activePrompt = { employeeId: emp.employee_id, staffName: emp.staff_name, positionCode: emp.position_code, attendanceStatus: st, deductTip: st !== 'LATE', deductionPct: st === 'NO_SHOW' ? 100 : 50, coverEmployeeId: '' };
        refresh();
      }, { title: a11y }));
    });
    card.append(top, seg);
    if (activePrompt && activePrompt.employeeId === emp.employee_id) card.append(renderInlineDeductionDrawer(roster, date, ar, refresh));
    return card;
  }

  function renderQuickSwitchAccordion(roster, date, ar, refresh) {
    const det = el('details', 'legacy-dayoff-accordion lr-switch-acc');
    det.append(el('summary', '', ar ? '🔀 سويتش فوري للجدول المقفول (Emergency Switch)' : '🔀 Emergency Post-Lock Switch'));
    const body = el('div', 'lr-switch-body');
    if (roster.length < 2) { body.append(el('p', 'setting-note', ar ? 'يلزم موظفان على الأقل.' : 'Need at least two employees.')); det.append(body); return det; }
    if (!switchForm.employeeAId) switchForm.employeeAId = roster[0].employee_id;
    if (!switchForm.employeeBId || switchForm.employeeBId === switchForm.employeeAId) switchForm.employeeBId = roster[1].employee_id;
    const opts = roster.map((r) => ({ value: r.employee_id, label: `${r.staff_name} · ${r.shift_label}` }));
    const kinds = el('div', 'matrix-btn-row-2');
    [['same_day_periods', ar ? 'تبديل فترتين' : 'Swap Periods'], ['work_for_off', ar ? 'دوام مقابل OFF' : 'Work for OFF']].forEach(([k, lbl]) => kinds.append(makeBtn('date-chip' + (switchForm.switchKind === k ? ' on' : ''), lbl, () => { switchForm.switchKind = k; refresh(); })));
    const tipBtn = makeBtn('date-chip matrix-switch-toggle' + (switchForm.transferTip ? ' on' : ''), ar ? '🪙 نقل نقطة التب للبديل تلقائياً' : '🪙 Transfer Tip Point to Cover', () => { switchForm.transferTip = !switchForm.transferTip; refresh(); });
    const execBtn = makeBtn('btn primary matrix-submit-btn', ar ? '🔀 تنفيذ السويتش الفوري' : '🔀 Execute Live Switch', () => {
      const res = domain().executeLiveQuickSwitch({ businessDate: date, switchKind: switchForm.switchKind, employeeAId: switchForm.employeeAId, employeeBId: switchForm.employeeBId, transferTipPointToB: switchForm.transferTip });
      toast(res.ok ? (ar ? 'تم تنفيذ السويتش الفوري' : 'Quick switch completed') : res.message);
      if (res.ok) refresh();
    });
    body.append(labeledField(ar ? 'من الموظف:' : 'From Employee:', makeSelect(opts, switchForm.employeeAId, (v) => { switchForm.employeeAId = v; })), labeledField(ar ? 'إلى البديل:' : 'Swap With:', makeSelect(opts, switchForm.employeeBId, (v) => { switchForm.employeeBId = v; })), kinds, tipBtn, execBtn);
    det.append(body);
    return det;
  }

  function mountLiveSection(root, onExternalRefresh) {
    const ar = isAr();
    clearNode(root);
    const canManage = !FOH.roleIdentity || !FOH.roleIdentity.hasLeadershipPerm || FOH.roleIdentity.hasLeadershipPerm('canManageLiveAttendance');
    if (!canManage) {
      root.append(el('p', 'setting-note', ar ? '🔒 صلاحية تأكيد الحضور متاحة للمدير ومساعد المدير والمشرف فقط.' : '🔒 Live attendance check-in is restricted to Manager, Assistant Manager & Supervisor.'));
      return;
    }
    const date = todayISO();
    const roster = domain().getTodayLiveRoster(date);
    const refresh = () => { mountLiveSection(root, onExternalRefresh); if (onExternalRefresh) onExternalRefresh(); };
    const filtered = roster.filter((emp) => {
      const st = emp.latest_attendance && emp.latest_attendance.attendance_status;
      if (activeAttFilter === 'PENDING') return !st;
      if (activeAttFilter === 'WORKED') return st === 'WORKED';
      if (activeAttFilter === 'ISSUES') return Boolean(st && st !== 'WORKED');
      return true;
    });
    root.append(renderHeroAndFilters(roster, date, ar, refresh));
    if (!filtered.length) root.append(el('p', 'setting-note', ar ? 'لا يوجد موظفون ضمن هذا الفلتر.' : 'No staff matching this filter.'));
    else filtered.forEach((emp) => root.append(renderEmployeeCard(emp, roster, date, ar, refresh)));
    root.append(renderQuickSwitchAccordion(roster, date, ar, refresh));
  }

  function renderLiveTodayAttendanceSection(inDialog, onRefreshOpt) {
    const sec = el('section', inDialog ? 'prof-section' : 'card matrix-sec-card lr-cockpit-card');
    mountLiveSection(sec, onRefreshOpt);
    return sec;
  }

  FOH.liveTodayAttendanceView = { renderLiveTodayAttendanceSection };
  if (FOH.liveTodayAttendance) FOH.liveTodayAttendance.renderLiveTodayAttendanceSection = renderLiveTodayAttendanceSection;
})(window.FOH = window.FOH || {});
