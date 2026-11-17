// foh-opening/js/domains/tasks/schedule-employee-view.js
// Unified 7-Row Employee Mobile Self-Scheduling Screen (Schedule/Matrix Imported Shifts & Manager Approval Signals)
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : true);
  const store = () => FOH.scheduleMatrixStore;
  const bridge = () => FOH.schedulePresetBridge;
  const DRAFT_KEY = 'foh-opening.scheduleDraft.v1';
  const ROLE_BADGES = {
    CAPTAIN: { ar: '🎖️ Captain · الكباتن', en: '🎖️ Captain Cluster' },
    WAITER: { ar: '⭐ Waiter · الويترز', en: '⭐ Waiter Cluster' },
    BARTENDER: { ar: '🍸 Bartender · البارتندرز', en: '🍸 Bartender Cluster' },
    HOSTESS: { ar: '🎩 Hostess · الاستقبال', en: '🎩 Hostess Cluster' },
    MANAGEMENT: { ar: '👑 Management · الإدارة', en: '👑 Management Cluster' },
  };

  const draftByWeek = {};
  let selectedWeekStart = null;
  let lastCloudSyncKey = '';
  const toast = (msg) => { if (FOH.edit && FOH.edit.toast) FOH.edit.toast(msg); };
  const shiftWeekISO = (iso, d) => {
    if (bridge() && bridge().shiftWeekISO) return bridge().shiftWeekISO(iso, d);
    const [y, m, day] = String(iso).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, day + d)).toISOString().slice(0, 10);
  };
  const formatDayParts = (iso, ar) => {
    if (bridge() && bridge().formatDayParts) return bridge().formatDayParts(iso, ar);
    const lbl = String(iso).slice(5);
    return { dowLabel: lbl, dateLabel: lbl, fullLabel: lbl };
  };
  const resolveStatus = (p) => (bridge() && bridge().resolveDayStatus
    ? bridge().resolveDayStatus(p) : { cls: 'is-auto', text: p.ar ? '• تلقائي' : '• Auto', locked: false });

  function syncDraftStore(key, draftOrNull) {
    if (draftOrNull) draftByWeek[key] = draftOrNull;
    else delete draftByWeek[key];
    try {
      const all = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') || {};
      if (draftOrNull) all[key] = draftOrNull;
      else delete all[key];
      localStorage.setItem(DRAFT_KEY, JSON.stringify(all));
    } catch { /* Storage quota fallback */ }
  }

  function getDraft(vs) {
    const key = `${vs.weekStart}:${vs.employeeId}:${vs.positionCode}`;
    if (!draftByWeek[key]) {
      let stored = null;
      try { stored = (JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') || {})[key]; } catch { /* Storage fallback */ }
      const src = (stored && typeof stored === 'object') ? stored : (vs.myPick || {});
      draftByWeek[key] = {
        offDate: src.offDate ?? src.off_date ?? null,
        shiftPicks: Array.isArray(src.shiftPicks || src.shift_picks) ? (src.shiftPicks || src.shift_picks).map((s) => Object.assign({}, s)) : [],
        dirty: Boolean(stored && typeof stored === 'object'),
      };
    }
    return draftByWeek[key];
  }

  function getActivePresets(vs) {
    const s = store();
    if (vs.availableShiftPresets && vs.availableShiftPresets.length) return vs.availableShiftPresets;
    return s.resolveShiftPresetsForView ? s.resolveShiftPresetsForView(vs) : s.SHIFT_PRESETS;
  }

  function renderClusterLevelBanner(viewState, ar) {
    const det = el('details', 'matrix-level-banner');
    const summary = el('summary', 'matrix-banner-summary');
    const roleMeta = ROLE_BADGES[viewState.positionCode] || { ar: viewState.positionCode, en: viewState.positionCode };
    const b = viewState.myBudget || {};
    const eng = FOH.pointsMeritEngine && FOH.pointsMeritEngine.resolveClusterLevel
      ? FOH.pointsMeritEngine.resolveClusterLevel(viewState.totalPoints, viewState.positionCode) : null;
    const pct = eng && eng.nextLevel ? Math.min(100, Math.round((viewState.totalPoints / (viewState.totalPoints + eng.pointsToNext)) * 100)) : 100;
    const head = el('div', 'matrix-banner-top');
    head.append(
      el('span', 'dayoff-badge approved', `${ar ? roleMeta.ar : roleMeta.en} · Level ${viewState.myLevel}`),
      el('span', 'matrix-pts-pill', ar ? `⚡ ${viewState.totalPoints} نقطة ▾` : `⚡ ${viewState.totalPoints} pts ▾`),
    );
    const track = el('div', 'matrix-lvl-track');
    const fill = el('div', 'matrix-lvl-fill');
    fill.style.width = `${pct}%`;
    track.append(fill);
    const quickAllow = ar
      ? `عطلة أسبوعية: 1 · شفتات مفضلة: ${b.max_shift_picks || 0} · تبديل/شهر: ${b.monthly_swap_limit || 0}`
      : `1 OFF day · ${b.max_shift_picks || 0} shift picks · ${b.monthly_swap_limit || 0} swaps/mo`;
    summary.append(head, track, el('div', 'matrix-banner-quick', quickAllow));
    const body = el('div', 'matrix-banner-body');
    const nextMsg = eng && eng.nextLevel
      ? (ar ? `أسبوع ${viewState.weekStart} · باقي ${eng.pointsToNext} نقطة للوصول إلى Level ${eng.nextLevel}` : `Week ${viewState.weekStart} · +${eng.pointsToNext} pts to Level ${eng.nextLevel}`)
      : (ar ? `أسبوع ${viewState.weekStart} · وصلت لأعلى مستوى (Level 5)` : `Week ${viewState.weekStart} · Max Level Reached`);
    const tiles = el('div', 'matrix-allowance-grid');
    [[1, ar ? '1 يوم OFF' : '1 OFF'], [b.max_shift_picks || 0, ar ? 'شفتات' : 'Shifts'], [b.monthly_swap_limit || 0, ar ? 'تبديل/شهر' : 'Swaps/Mo']].forEach(([v, l]) => {
      const tile = el('div', 'matrix-allow-tile');
      tile.append(el('strong', '', String(v)), el('span', '', l));
      tiles.append(tile);
    });
    body.append(el('p', 'matrix-lvl-meta', nextMsg), tiles);
    det.append(summary, body);
    return det;
  }

  function addOption(parent, value, text, selected, disabled) {
    const opt = el('option', '', text);
    opt.value = value;
    opt.selected = Boolean(selected);
    opt.disabled = Boolean(disabled);
    parent.append(opt);
  }

  function buildDaySelect({ d, draft, countsByPreset, viewState, presets, rosterEntry, isLocked, ar, onApplySelection }) {
    const sel = el('select', 'in matrix-select emp-row-select');
    const picked = draft.shiftPicks.find((s) => s.business_date === d.business_date);
    const alias = { shift_16: 'shift-4pm', shift_17: 'shift-5pm', 'shift-4pm': 'shift_16', 'shift-5pm': 'shift_17' };
    const pickedPreset = picked ? presets.find((p) => p.key === picked.preset_key || p.key === alias[picked.preset_key]) : null;
    const isOff = draft.offDate === d.business_date;
    const maxPicks = (viewState.myBudget && viewState.myBudget.max_shift_picks) || 0;
    sel.disabled = isLocked;

    addOption(sel, '', rosterEntry ? `📅 ${rosterEntry.preset_name}` : (ar ? '— تلقائي (اختر شفت)' : '— Auto (Tap to pick)'), !isOff && !picked, false);
    const offLbl = (isOff || d.off_available)
      ? `🏖️ OFF (${d.off_remaining})`
      : (d.max_off === 0 ? (ar ? '🏖️ OFF (ذروة)' : '🏖️ OFF (Peak)') : (ar ? '🏖️ OFF (مكتمل)' : '🏖️ OFF (Full)'));
    addOption(sel, 'off', offLbl, isOff, !isOff && !d.off_available);

    const groupParent = (maxPicks <= 0 && typeof document !== 'undefined') ? el('optgroup', '', '') : sel;
    if (groupParent !== sel) {
      groupParent.label = ar ? '🔒 اختيار الشفت يفتح عند Level 2' : '🔒 Shift picks unlock at Level 2';
      sel.append(groupParent);
    }

    presets.forEach((preset) => {
      const slot = d.shifts && d.shifts[preset.key];
      const isShift = Boolean(pickedPreset && pickedPreset.key === preset.key);
      const cap = (viewState.matrix.max_per_employee_per_week && viewState.matrix.max_per_employee_per_week[preset.key]) || 7;
      const capHit = !isShift && (countsByPreset[preset.key] || 0) >= cap;
      const maxHit = !isShift && !picked && draft.shiftPicks.length >= maxPicks;
      const reason = maxPicks <= 0 ? '🔒 Lv2+' : (slot && !slot.available && !isShift) ? (ar ? 'مكتمل' : 'Full')
        : capHit ? (ar ? `حد ${cap}` : `Max ${cap}`) : maxHit ? `${maxPicks}/${maxPicks}` : `${slot ? slot.remaining_slots : 1}`;
      addOption(groupParent, preset.key, `${preset.icon} ${ar ? preset.labelAr : preset.labelEn} (${reason})`, isShift,
        !isShift && (maxPicks <= 0 || (slot && !slot.available) || capHit || maxHit));
    });

    sel.value = isOff ? 'off' : (pickedPreset ? pickedPreset.key : '');
    sel.addEventListener('change', (e) => {
      e.stopPropagation();
      onApplySelection(d.business_date, sel.value || (e.target && e.target.value) || '');
    });
    return sel;
  }

  function renderScheduleDayRow({ d, draft, countsByPreset, viewState, presets, weekApproved, ar, onApplySelection }) {
    const rosterEntry = viewState.myScheduleByDate ? viewState.myScheduleByDate[d.business_date] : null;
    const status = resolveStatus({ dateStr: d.business_date, draft, viewState, rosterEntry, ar });
    const isOff = draft.offDate === d.business_date;
    const isShift = draft.shiftPicks.some((s) => s.business_date === d.business_date);
    const stateCls = ['is-approved', 'is-pending', 'is-rejected'].includes(status.cls)
      ? status.cls : (isOff ? 'is-off' : (isShift ? 'is-shift' : 'is-unpicked'));
    const row = el('div', `emp-week-row ${stateCls}`.trim());
    const parts = formatDayParts(d.business_date, ar);

    const head = el('div', 'emp-row-head');
    const dayCol = el('div', 'emp-row-day');
    dayCol.append(el('strong', 'emp-row-dow', parts.dowLabel), el('small', 'emp-row-date', parts.dateLabel));
    if (!isOff && !d.off_available) {
      dayCol.append(el('span', 'emp-row-tag', d.max_off === 0 ? (ar ? '🚫 ذروة' : 'Peak') : (ar ? '⛔ مكتمل' : 'Full')));
    }
    head.append(dayCol, el('span', `emp-row-status ${status.cls}`, status.text));

    const sel = buildDaySelect({ d, draft, countsByPreset, viewState, presets, rosterEntry, isLocked: weekApproved || status.locked, ar, onApplySelection });
    row.append(head, sel);
    return row;
  }

  function applyDraftChoice({ draft, syncKey, presets, dateStr, chosen, ar }) {
    if (chosen === 'off') {
      const hadPrev = draft.offDate && draft.offDate !== dateStr;
      draft.offDate = dateStr;
      draft.shiftPicks = draft.shiftPicks.filter((s) => s.business_date !== dateStr);
      if (hadPrev) toast(ar ? `تم نقل العطلة إلى ${formatDayParts(dateStr, true).fullLabel}` : `OFF moved to ${dateStr}`);
    } else if (!chosen) {
      if (draft.offDate === dateStr) draft.offDate = null;
      draft.shiftPicks = draft.shiftPicks.filter((s) => s.business_date !== dateStr);
    } else {
      const preset = presets.find((p) => p.key === chosen);
      if (!preset) return;
      if (draft.offDate === dateStr) draft.offDate = null;
      draft.shiftPicks = draft.shiftPicks.filter((s) => s.business_date !== dateStr).concat([{
        business_date: dateStr, preset_key: preset.key, preset_id: preset.preset_id || null,
        preset_name: ar ? preset.labelAr : preset.labelEn, start_time: preset.start, end_time: preset.end,
      }]);
    }
    draft.dirty = true;
    syncDraftStore(syncKey, draft);
  }

  function buildSwapTriggerBtn(viewState, ar, mountRoot, onRefresh) {
    const btn = el('button', 'btn matrix-submit-btn', ar ? '🔄 طلب تغيير أو تبديل يوم الـ OFF' : '🔄 Request OFF Move or Peer Swap');
    btn.type = 'button';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const canDialog = typeof document !== 'undefined' && typeof document.createElement === 'function' && document.body;
      FOH.scheduleSwapModal.openSwapOrMoveModal(viewState, onRefresh, canDialog ? null : mountRoot);
    });
    return btn;
  }

  function buildWeekHeaderAndNav({ viewState, days, isApproved, isPending, isRejected, ar, onSwitchWeek }) {
    const frag = el('div', 'emp-week-top');
    const head = el('div', 'emp-week-head');
    const badgeCls = isApproved ? 'approved' : (isRejected ? 'rejected' : (isPending ? 'pending' : 'approved'));
    const badgeTxt = isApproved ? (ar ? '✅ معتمد من المدير' : '✅ Approved')
      : isRejected ? (ar ? '❌ مرفوض — عدّل وأرسل' : '❌ Rejected')
        : isPending ? (ar ? '⏳ بانتظار موافقة المدير' : '⏳ Pending Manager') : (ar ? '📝 مسودة' : '📝 Draft');
    head.append(el('h4', 'emp-week-title', ar ? '📅 جدولي الأسبوعي' : '📅 Weekly Schedule'), el('span', `dayoff-badge ${badgeCls}`, badgeTxt));

    const nav = el('div', 'emp-week-nav');
    const prevBtn = el('button', 'emp-week-nav-btn', '‹');
    prevBtn.type = 'button';
    prevBtn.dataset.dir = 'prev';
    prevBtn.addEventListener('click', (e) => { e.stopPropagation(); onSwitchWeek(-7); });
    const endIso = days.length ? days[days.length - 1].business_date : shiftWeekISO(viewState.weekStart, 6);
    const nextBtn = el('button', 'emp-week-nav-btn', '›');
    nextBtn.type = 'button';
    nextBtn.dataset.dir = 'next';
    nextBtn.addEventListener('click', (e) => { e.stopPropagation(); onSwitchWeek(7); });
    const rangeSpan = el('span', 'emp-week-range', `${viewState.weekStart} — ${endIso}`);
    rangeSpan.dir = 'ltr';
    nav.append(prevBtn, rangeSpan, nextBtn);
    frag.append(head, nav);
    return frag;
  }

  function renderWeeklyScheduleCard({ viewState, ar, mountRoot, onRerender, onSwitchWeek, onRefresh }) {
    const draft = getDraft(viewState);
    const syncKey = `${viewState.weekStart}:${viewState.employeeId}:${viewState.positionCode}`;
    const myPick = viewState.myPick;
    const isApproved = Boolean(myPick && myPick.status === 'approved');
    const isRejected = Boolean(!draft.dirty && myPick && myPick.status === 'rejected');
    const isPending = Boolean(!draft.dirty && myPick && myPick.status === 'pending');
    const days = viewState.availability || [];
    const presets = getActivePresets(viewState);
    const maxPicks = (viewState.myBudget && viewState.myBudget.max_shift_picks) || 0;
    const countsByPreset = {};
    draft.shiftPicks.forEach((sp) => { countsByPreset[sp.preset_key] = (countsByPreset[sp.preset_key] || 0) + 1; });

    const card = el('div', 'emp-week-card');
    card.append(buildWeekHeaderAndNav({ viewState, days, isApproved, isPending, isRejected, ar, onSwitchWeek }));
    if (isRejected && myPick.review_note) {
      card.append(el('div', 'emp-week-reject-note', ar ? `❌ سبب الرفض: ${myPick.review_note}` : `❌ Rejection reason: ${myPick.review_note}`));
    }
    if (isApproved) {
      card.append(el('p', 'emp-week-sub', ar ? '✅ الجدول معتمد ومثبت — للتعديل اطلب تبديلاً.' : '✅ Approved & synced — request a swap to change.'));
    }

    const budgetRow = el('div', 'emp-week-budget');
    budgetRow.append(
      el('span', `dayoff-badge ${draft.offDate ? 'approved' : 'pending'}`, ar ? `🏖️ العطلة: ${draft.offDate ? '1/1' : '0/1'}` : `🏖️ OFF: ${draft.offDate ? '1/1' : '0/1'}`),
      el('span', `dayoff-badge ${draft.shiftPicks.length >= maxPicks && maxPicks > 0 ? 'approved' : 'pending'}`, ar ? `🎯 شفتات: ${draft.shiftPicks.length}/${maxPicks}` : `🎯 Shifts: ${draft.shiftPicks.length}/${maxPicks}`),
    );
    const rowsEl = el('div', 'emp-week-rows');
    days.forEach((d) => rowsEl.append(renderScheduleDayRow({
      d, draft, countsByPreset, viewState, presets, weekApproved: isApproved, ar,
      onApplySelection: (dateStr, chosen) => { applyDraftChoice({ draft, syncKey, presets, dateStr, chosen, ar }); onRerender(); },
    })));

    const actions = el('div', 'emp-week-actions');
    if (isApproved) {
      actions.append(buildSwapTriggerBtn(viewState, ar, mountRoot, onRefresh));
    } else {
      const submitBtn = el('button', 'btn primary matrix-submit-btn', isRejected
        ? (ar ? '📤 إعادة إرسال الطلب المعدّل للمدير' : '📤 Resubmit Picks to Manager')
        : (ar ? '📤 إرسال الاختيارات لموافقة المدير' : '📤 Submit for Manager Approval'));
      submitBtn.type = 'button';
      submitBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const res = store().submitWeeklyPick({ weekStart: viewState.weekStart, offDate: draft.offDate, shiftPicks: draft.shiftPicks });
        toast(res.ok ? (ar ? 'تم إرسال اختياراتك وهو الآن بانتظار موافقة المدير' : 'Submitted — pending manager approval') : res.message);
        if (res.ok) { syncDraftStore(syncKey, null); onRefresh(); }
      });
      actions.append(submitBtn);
      if (myPick && myPick.status === 'pending') actions.append(buildSwapTriggerBtn(viewState, ar, mountRoot, onRefresh));
    }
    card.append(budgetRow, rowsEl, actions);
    return card;
  }

  function renderOutgoingSwapsAccordion(viewState, ar) {
    const reqs = viewState.myOutgoingSwaps || [];
    if (!reqs.length) return null;
    const det = el('details', 'legacy-dayoff-accordion');
    det.append(el('summary', '', ar ? `📤 طلبات التبديل المرسلة (${reqs.length})` : `📤 Sent Swap Requests (${reqs.length})`));
    reqs.forEach((r) => {
      const txt = ar
        ? `${r.swap_mode === 'move_to_open' ? 'نقل' : 'تبديل'}: ${formatDayParts(r.requester_current_date, true).fullLabel} ← ${formatDayParts(r.target_requested_date, true).fullLabel} · زميل: ${r.peer_status} · مدير: ${r.manager_status}`
        : `${r.swap_mode}: ${r.requester_current_date} -> ${r.target_requested_date} · peer: ${r.peer_status} · mgr: ${r.manager_status}`;
      det.append(el('div', 'dayoff-item', txt));
    });
    return det;
  }

  function mountEmployeeSchedule(root, inDialog) {
    const ar = isAr();
    const vs = store().getEmployeeScheduleViewState(selectedWeekStart || store().nextWeekStartISO());
    const syncKey = `${vs.weekStart}:${vs.employeeId}:${vs.positionCode}`;
    if (lastCloudSyncKey !== syncKey) {
      lastCloudSyncKey = syncKey;
      store().syncMatrixFromCloud(vs.weekStart, vs.positionCode).then((data) => {
        if (data && (selectedWeekStart || store().nextWeekStartISO()) === vs.weekStart) mountEmployeeSchedule(root, inDialog);
      });
    }
    const refresh = () => { syncDraftStore(syncKey, null); mountEmployeeSchedule(root, inDialog); };
    if (root.replaceChildren) root.replaceChildren();
    else if (Array.isArray(root.children)) root.children.length = 0;

    const incoming = FOH.scheduleSwapModal && FOH.scheduleSwapModal.renderIncomingPeerSwapBanner(vs, refresh);
    if (incoming) root.append(incoming);
    root.append(renderClusterLevelBanner(vs, ar));

    const weekHost = el('div', 'emp-week-host');
    const drawWeekCard = () => {
      const curVs = store().getEmployeeScheduleViewState(selectedWeekStart || store().nextWeekStartISO());
      if (weekHost.replaceChildren) weekHost.replaceChildren();
      else if (Array.isArray(weekHost.children)) weekHost.children.length = 0;
      weekHost.append(renderWeeklyScheduleCard({
        viewState: curVs, ar, mountRoot: root, onRerender: drawWeekCard,
        onSwitchWeek: (delta) => { selectedWeekStart = shiftWeekISO(curVs.weekStart, delta); mountEmployeeSchedule(root, inDialog); },
        onRefresh: refresh,
      }));
    };
    drawWeekCard();
    root.append(weekHost);

    const sent = renderOutgoingSwapsAccordion(vs, ar);
    if (sent) root.append(sent);
    if (FOH.employeeSystemGuide && FOH.employeeSystemGuide.renderEmployeeGuideCollapsible) {
      root.append(FOH.employeeSystemGuide.renderEmployeeGuideCollapsible({ ar, positionCode: vs.positionCode, currentLevel: vs.myLevel, totalPoints: vs.totalPoints }));
    }
  }

  function renderEmployeeScheduleSection(inDialog) {
    const sec = el('section', inDialog ? 'prof-section' : 'emp-schedule-shell');
    mountEmployeeSchedule(sec, inDialog);
    return sec;
  }

  FOH.scheduleEmployeeView = { renderClusterLevelBanner, renderWeeklyScheduleCard, renderEmployeeScheduleSection };
})(window.FOH = window.FOH || {});
