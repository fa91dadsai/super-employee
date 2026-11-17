// foh-opening/js/domains/tasks/schedule-manager-mobile.js
// Manager & Supervisor Mobile Schedule Approval Inbox (Weekly Picks & Flexible Swaps)
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const store = () => FOH.scheduleMatrixStore;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : true);
  const CLUSTERS = ['ALL', 'CAPTAIN', 'WAITER', 'BARTENDER', 'HOSTESS', 'MANAGEMENT'];

  let activeRoleFilter = 'ALL';
  let activeManagerTab = 'roster';
  let rejectOpenKey = null;

  function toast(msg) {
    if (FOH.edit && FOH.edit.toast) FOH.edit.toast(msg);
  }

  function dayLabel(iso, ar) {
    if (!iso) return ar ? 'بدون' : 'None';
    const [y, m, d] = String(iso).split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const arr = ar ? ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return `${arr[dow] || ''} ${String(iso).slice(5)}`;
  }

  function notifyCloud(method, url, body) {
    if (FOH.cloudSync && FOH.cloudSync.apiCall) FOH.cloudSync.apiCall(method, url, body);
  }

  function syncLegacyDayOffStatus(pick) {
    if (!pick.off_date || !FOH.dayOff || !FOH.dayOff.loadDayOffList || !FOH.dayOff.saveDayOffList) return;
    const list = FOH.dayOff.loadDayOffList();
    let matched = false;
    const next = list.map((r) => {
      if (r.id === pick.id || (r.staffId === pick.employee_id && r.date === pick.off_date)) {
        matched = true;
        return Object.assign({}, r, {
          status: pick.status,
          syncedToSchedule: pick.status === 'approved',
          reviewedBy: pick.reviewed_by_name || '',
        });
      }
      return r;
    });
    if (!matched) {
      next.unshift({
        id: pick.id, staffId: pick.employee_id, staffName: pick.staff_name, date: pick.off_date,
        kind: 'off', preferredDow: null, reason: 'Weekly Matrix Pick',
        status: pick.status, syncedToSchedule: pick.status === 'approved', reviewedBy: pick.reviewed_by_name || '',
      });
    }
    FOH.dayOff.saveDayOffList(next);
  }

  function reviewWeeklyPick({ pickId, status, reviewNote }) {
    if (status !== 'approved' && status !== 'rejected') {
      return { ok: false, code: 'INVALID_STATUS', message: 'Status must be approved or rejected' };
    }
    const s = store();
    const state = s.loadMatrixState();
    const target = (state.weekly_picks || []).find((p) => p.id === pickId);
    if (!target) return { ok: false, code: 'NOT_FOUND', message: 'Weekly pick not found' };
    const ctx = s.resolveEmployeeContext();
    const updated = Object.assign({}, target, {
      status,
      reviewed_by_name: ctx.staffName || 'Manager',
      review_note: reviewNote || null,
      reviewed_at: new Date().toISOString(),
      synced_to_schedule: status === 'approved',
    });
    state.weekly_picks = state.weekly_picks.map((p) => (p.id === pickId ? updated : p));
    s.saveMatrixState(state);
    syncLegacyDayOffStatus(updated);
    notifyCloud('PATCH', `/v1/foh-opening/schedule/weekly-picks/${encodeURIComponent(pickId)}`, {
      status, review_note: reviewNote || undefined,
    });
    return { ok: true, pick: updated };
  }

  function applyApprovedSwapToPicks(picks, req) {
    const reqPick = picks.find((p) => p.week_start === req.week_start && p.employee_id === req.requester_employee_id);
    if (!reqPick) return { ok: false, code: 'NOT_FOUND', message: 'Requester weekly pick not found' };
    if (req.swap_mode === 'move_to_open') {
      return {
        ok: true,
        picks: picks.map((p) => (p.id === reqPick.id ? Object.assign({}, p, { off_date: req.target_requested_date }) : p)),
      };
    }
    const peerPick = picks.find((p) => p.week_start === req.week_start && p.employee_id === req.target_employee_id);
    if (!peerPick) return { ok: false, code: 'NOT_FOUND', message: 'Target colleague weekly pick not found' };
    const peerNewDate = req.swap_mode === 'three_way_open' ? req.target_take_open_date : req.requester_current_date;
    return {
      ok: true,
      picks: picks.map((p) => {
        if (p.id === reqPick.id) return Object.assign({}, p, { off_date: req.target_requested_date });
        if (p.id === peerPick.id) return Object.assign({}, p, { off_date: peerNewDate });
        return p;
      }),
    };
  }

  function reviewSwapOrMoveRequest({ swapId, decision, reviewNote }) {
    if (decision !== 'approved' && decision !== 'rejected') {
      return { ok: false, code: 'INVALID_DECISION', message: 'Decision must be approved or rejected' };
    }
    const s = store();
    const state = s.loadMatrixState();
    const req = (state.swap_requests || []).find((r) => r.id === swapId);
    if (!req) return { ok: false, code: 'NOT_FOUND', message: 'Swap request not found' };
    if (req.manager_status !== 'pending_manager') {
      return { ok: false, code: 'ALREADY_REVIEWED', message: 'Swap request already reviewed' };
    }
    if (decision === 'approved' && req.swap_mode !== 'move_to_open' && req.peer_status !== 'peer_accepted') {
      return { ok: false, code: 'PEER_NOT_ACCEPTED', message: 'Target peer must accept before manager approval' };
    }
    if (decision === 'approved') {
      const applied = applyApprovedSwapToPicks(state.weekly_picks || [], req);
      if (!applied.ok) return applied;
      state.weekly_picks = applied.picks;
    }
    const updated = Object.assign({}, req, {
      manager_status: decision,
      review_note: reviewNote || null,
      updated_at: new Date().toISOString(),
    });
    state.swap_requests = state.swap_requests.map((r) => (r.id === swapId ? updated : r));
    s.saveMatrixState(state);
    notifyCloud('PATCH', `/v1/foh-opening/schedule/swaps/${encodeURIComponent(swapId)}/review`, {
      decision, review_note: reviewNote || undefined,
    });
    return { ok: true, request: updated };
  }

  function renderClusterChips(ar, onChange) {
    const row = el('div', 'dow-quick-pills');
    CLUSTERS.forEach((role) => {
      const label = role === 'ALL' ? (ar ? 'الكل' : 'All') : role;
      const btn = el('button', 'date-chip' + (activeRoleFilter === role ? ' on' : ''), label);
      btn.type = 'button';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        activeRoleFilter = role;
        onChange();
      });
      row.append(btn);
    });
    return row;
  }

  const REJECT_PRESETS_AR = ['ضغط الذروة', 'نقص التغطية', 'تجاوز حد الشفت'];
  const REJECT_PRESETS_EN = ['Peak Demand', 'Short Coverage', 'Cap Exceeded'];

  function makeBtn(cls, label, onClick) {
    const b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(b); });
    return b;
  }

  function runReview(res, okMsg, onRefresh) {
    toast(res.ok ? okMsg : res.message);
    if (res.ok) { rejectOpenKey = null; onRefresh(); }
  }

  function buildReviewActionBar(opts) {
    const { rowKey, approveText, ar, onApprove, onReject } = opts;
    const wrap = el('div', 'mgr-review-wrap');
    const isOpen = rejectOpenKey === rowKey;
    const drawer = el('div', 'mgr-reject-drawer');
    drawer.hidden = !isOpen;
    const rejBtn = makeBtn(isOpen ? 'btn sec' : 'btn danger', ar ? (isOpen ? 'إغلاق الرفض' : '❌ رفض') : (isOpen ? 'Close' : '❌ Reject'), () => {
      rejectOpenKey = drawer.hidden ? rowKey : null;
      drawer.hidden = !rejectOpenKey;
    });
    const appBtn = makeBtn('btn primary', approveText, () => { rejectOpenKey = null; onApprove(); });
    const actions = el('div', 'dow-quick-pills');
    actions.append(appBtn, rejBtn);

    const input = el('input', 'in mgr-reject-input');
    input.type = 'text';
    input.placeholder = ar ? 'سبب الرفض (اختياري للموظف)...' : 'Rejection reason (optional)...';
    const presetsRow = el('div', 'mgr-reject-presets');
    (ar ? REJECT_PRESETS_AR : REJECT_PRESETS_EN).forEach((reason) => {
      const chip = makeBtn('mgr-reject-chip', reason, (b) => {
        input.value = reason;
        presetsRow.children.forEach((c) => { c.className = 'mgr-reject-chip' + (c === b ? ' is-active' : ''); });
      });
      presetsRow.append(chip);
    });
    const confirmRow = el('div', 'dow-quick-pills');
    confirmRow.append(
      makeBtn('btn danger', ar ? '❌ تأكيد الرفض' : '❌ Confirm Reject', () => onReject(String(input.value || '').trim() || null)),
      makeBtn('btn sec', ar ? 'إلغاء' : 'Cancel', () => { rejectOpenKey = null; drawer.hidden = true; }),
    );
    drawer.append(presetsRow, input, confirmRow);
    wrap.append(actions, drawer);
    return wrap;
  }

  function renderPendingPickRow(pick, ar, onRefresh) {
    const row = el('div', 'dayoff-item matrix-mgr-pick-row');
    const info = el('div', '');
    const shiftsTxt = (pick.shift_picks || []).map((s) => `${dayLabel(s.business_date, ar)}: ${s.preset_name}`).join(' · ');
    info.append(
      el('b', '', `👤 ${pick.staff_name} · ${pick.position_code} · Level ${pick.level || 1}`),
      el('div', '', ar
        ? `OFF المطلوب: ${dayLabel(pick.off_date, true)}${shiftsTxt ? ' | شفتات: ' + shiftsTxt : ''}`
        : `Requested OFF: ${dayLabel(pick.off_date, false)}${shiftsTxt ? ' | Shifts: ' + shiftsTxt : ''}`),
    );
    row.append(info, buildReviewActionBar({
      rowKey: `pick:${pick.id}`,
      approveText: ar ? '✅ اعتماد' : '✅ Approve',
      ar,
      onApprove: () => runReview(reviewWeeklyPick({ pickId: pick.id, status: 'approved' }), ar ? `تم اعتماد جدول ${pick.staff_name}` : `Approved ${pick.staff_name}`, onRefresh),
      onReject: (reviewNote) => runReview(reviewWeeklyPick({ pickId: pick.id, status: 'rejected', reviewNote }), ar ? `تم رفض طلب ${pick.staff_name}` : `Rejected ${pick.staff_name}`, onRefresh),
    }));
    return row;
  }

  function swapModeLabel(mode, ar) {
    if (mode === 'move_to_open') return ar ? 'نقل ليوم مفتوح' : 'Move to Open';
    if (mode === 'three_way_open') return ar ? 'تبديل ثلاثي مرن' : '3-Way Flexible Swap';
    return ar ? 'تبديل مباشر' : '1-to-1 Swap';
  }

  function renderPendingSwapRow(req, ar, onRefresh) {
    const row = el('div', 'dayoff-item matrix-mgr-swap-row');
    const info = el('div', '');
    const peerPart = req.target_employee_name ? ` ↔ ${req.target_employee_name}` : '';
    const thirdPart = req.target_take_open_date ? (ar ? ` · يوم ثالث: ${dayLabel(req.target_take_open_date, true)}` : ` · 3rd day: ${req.target_take_open_date}`) : '';
    info.append(
      el('b', '', `🔄 ${swapModeLabel(req.swap_mode, ar)} · ${req.requester_name}${peerPart}`),
      el('div', '', `${req.position_code} · ${dayLabel(req.requester_current_date, ar)} ← ${dayLabel(req.target_requested_date, ar)}${thirdPart}`),
    );
    row.append(info, buildReviewActionBar({
      rowKey: `swap:${req.id}`,
      approveText: ar ? '✅ اعتماد التبديل' : '✅ Approve Swap',
      ar,
      onApprove: () => runReview(reviewSwapOrMoveRequest({ swapId: req.id, decision: 'approved' }), ar ? 'تم اعتماد التبديل وتحديث الجدول' : 'Swap approved and roster updated', onRefresh),
      onReject: (reviewNote) => runReview(reviewSwapOrMoveRequest({ swapId: req.id, decision: 'rejected', reviewNote }), ar ? 'تم رفض التبديل' : 'Swap rejected', onRefresh),
    }));
    return row;
  }

  function renderApprovedAccordion(picks, ar) {
    const det = el('details', 'legacy-dayoff-accordion');
    det.append(el('summary', '', ar ? `📋 الاختيارات المعتمدة والمقفلة (${picks.length})` : `📋 Approved & Locked Picks (${picks.length})`));
    if (!picks.length) {
      det.append(el('p', 'setting-note', ar ? 'لا توجد اختيارات معتمدة بعد.' : 'No approved picks yet.'));
      return det;
    }
    picks.forEach((p) => {
      const txt = `${p.staff_name} (${p.position_code}) · OFF ${dayLabel(p.off_date, ar)} · ${(p.shift_picks || []).length} ${ar ? 'شفتات' : 'shifts'}`;
      det.append(el('div', 'dayoff-item', txt));
    });
    return det;
  }

  function mountManagerSection(root, onExternalRefresh) {
    const ar = isAr();
    const s = store();
    const state = s.loadMatrixState();
    const matchRole = (item) => activeRoleFilter === 'ALL' || s.normalizeRoleCode(item.position_code) === activeRoleFilter;
    const pendingPicks = (state.weekly_picks || []).filter((p) => p.status === 'pending' && matchRole(p));
    const approvedPicks = (state.weekly_picks || []).filter((p) => p.status === 'approved' && matchRole(p));
    const actionableSwaps = (state.swap_requests || []).filter(
      (r) => r.manager_status === 'pending_manager' && (r.swap_mode === 'move_to_open' || r.peer_status === 'peer_accepted') && matchRole(r),
    );
    const refresh = () => {
      mountManagerSection(root, onExternalRefresh);
      if (onExternalRefresh) onExternalRefresh();
    };
    if (root.replaceChildren) root.replaceChildren();
    else if (Array.isArray(root.children)) root.children.length = 0;

    const proxyBtn = makeBtn('btn primary', ar ? '✍️ تسجيل طلب جدول بالنيابة عن موظف (لغير مستخدمي التطبيق)' : '✍️ Record Request on Behalf of Staff', () => {
      if (FOH.scheduleProxyWizard && FOH.scheduleProxyWizard.openProxyRequestWizard) {
        FOH.scheduleProxyWizard.openProxyRequestWizard(ar, refresh);
      }
    });
    proxyBtn.style.width = '100%';
    proxyBtn.style.marginBottom = '10px';

    root.append(
      el('h4', '', ar ? '👑 صندوق اعتماد الجدول والتبديلات (مصفوفة الأقسام)' : '👑 Schedule & Swap Approval Inbox (Role Matrix)'),
      proxyBtn,
      renderClusterChips(ar, () => mountManagerSection(root, onExternalRefresh)),
    );
    if (!pendingPicks.length && !actionableSwaps.length) {
      root.append(el('p', 'setting-note', ar ? 'لا توجد طلبات OFF أو تبديلات بانتظار الاعتماد.' : 'No pending OFF picks or swaps awaiting review.'));
    } else {
      pendingPicks.forEach((p) => root.append(renderPendingPickRow(p, ar, refresh)));
      actionableSwaps.forEach((r) => root.append(renderPendingSwapRow(r, ar, refresh)));
    }
    root.append(renderApprovedAccordion(approvedPicks, ar));
  }

  function renderManagerScheduleSection(inDialog, onRefreshOpt) {
    const sec = el('section', inDialog ? 'prof-section' : 'card matrix-sec-card');
    mountManagerSection(sec, onRefreshOpt);
    return sec;
  }

  function buildManagerCockpitTabs(opts) {
    const { rosterPanel, livePanel, approvalsPanel, minePanel, ar } = opts;
    const state = store().loadMatrixState();
    const pendingN = (state.weekly_picks || []).filter((p) => p.status === 'pending').length
      + (state.swap_requests || []).filter((r) => r.manager_status === 'pending_manager' && (r.swap_mode === 'move_to_open' || r.peer_status === 'peer_accepted')).length;
    const bar = el('div', 'matrix-mgr-tabs');
    const items = [];
    if (rosterPanel) items.push({ id: 'roster', label: ar ? '📅 الجدول' : '📅 Roster', panel: rosterPanel });
    items.push({ id: 'approvals', label: ar ? `📥 الاعتمادات (${pendingN})` : `📥 Approvals (${pendingN})`, panel: approvalsPanel });
    if (livePanel) items.push({ id: 'live', label: ar ? '⚡ الحضور' : '⚡ Check-In', panel: livePanel });
    items.push({ id: 'mine', label: ar ? '🗓️ جدولي' : '🗓️ My Picks', panel: minePanel });
    if (!items.some((it) => it.id === activeManagerTab)) activeManagerTab = items[0] ? items[0].id : 'approvals';
    const apply = () => items.forEach((it) => {
      if (it.btn) it.btn.className = 'matrix-mgr-tab' + (activeManagerTab === it.id ? ' is-active' : '');
      if (it.panel) it.panel.hidden = activeManagerTab !== it.id;
    });
    items.forEach((it) => {
      it.btn = makeBtn('matrix-mgr-tab', it.label, () => { activeManagerTab = it.id; apply(); });
      bar.append(it.btn);
    });
    apply();
    return bar;
  }

  if (FOH.scheduleMatrixStore) {
    FOH.scheduleMatrixStore.reviewWeeklyPick = reviewWeeklyPick;
    FOH.scheduleMatrixStore.reviewSwapOrMoveRequest = reviewSwapOrMoveRequest;
  }

  FOH.scheduleManagerMobile = {
    reviewWeeklyPick,
    reviewSwapOrMoveRequest,
    renderManagerScheduleSection,
    buildManagerCockpitTabs,
  };
})(window.FOH = window.FOH || {});
