// foh-opening/js/domains/tasks/schedule-employee-view.js
// Employee Mobile Self-Scheduling Screen (Cluster-Isolated Matrix, Level Caps & Shift Caps)
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : true);
  const store = () => FOH.scheduleMatrixStore;

  const ROLE_BADGES = {
    CAPTAIN: { ar: '🎖️ Captain · الكباتن', en: '🎖️ Captain Cluster' },
    WAITER: { ar: '⭐ Waiter · الويترز', en: '⭐ Waiter Cluster' },
    BARTENDER: { ar: '🍸 Bartender · البارتندرز', en: '🍸 Bartender Cluster' },
    HOSTESS: { ar: '🎩 Hostess · الاستقبال', en: '🎩 Hostess Cluster' },
    MANAGEMENT: { ar: '👑 Management · الإدارة', en: '👑 Management Cluster' },
  };

  let draftByWeek = {};
  let lastCloudSyncKey = '';

  function toast(msg) {
    if (FOH.edit && FOH.edit.toast) FOH.edit.toast(msg);
  }

  function dayLabel(iso, ar) {
    const [y, m, d] = String(iso).split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const arr = ar ? ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return `${arr[dow] || ''} ${iso.slice(5)}`;
  }

  function getDraft(vs) {
    const key = `${vs.weekStart}:${vs.employeeId}:${vs.positionCode}`;
    if (!draftByWeek[key]) {
      draftByWeek[key] = {
        offDate: (vs.myPick && vs.myPick.off_date) || null,
        shiftPicks: (vs.myPick && Array.isArray(vs.myPick.shift_picks)) ? vs.myPick.shift_picks.map((s) => Object.assign({}, s)) : [],
      };
    }
    return draftByWeek[key];
  }

  function makeAllowTile(val, lbl) {
    const tile = el('div', 'matrix-allow-tile');
    tile.append(el('strong', '', String(val)), el('span', '', lbl));
    return tile;
  }

  function renderClusterLevelBanner(viewState, ar) {
    const card = el('div', 'matrix-level-banner');
    const roleMeta = ROLE_BADGES[viewState.positionCode] || { ar: viewState.positionCode, en: viewState.positionCode };
    const head = el('div', 'matrix-banner-top');
    head.append(
      el('span', 'dayoff-badge approved', ar ? roleMeta.ar : roleMeta.en),
      el('span', 'dayoff-badge pending', `Level ${viewState.myLevel}`),
      el('span', 'matrix-pts-pill', ar ? `⚡ ${viewState.totalPoints} نقطة` : `⚡ ${viewState.totalPoints} pts`),
    );
    const eng = FOH.pointsMeritEngine && FOH.pointsMeritEngine.resolveClusterLevel
      ? FOH.pointsMeritEngine.resolveClusterLevel(viewState.totalPoints, viewState.positionCode)
      : null;
    const pct = eng && eng.nextLevel ? Math.min(100, Math.round((viewState.totalPoints / (viewState.totalPoints + eng.pointsToNext)) * 100)) : 100;
    const track = el('div', 'matrix-lvl-track');
    const fill = el('div', 'matrix-lvl-fill');
    fill.style.width = `${pct}%`;
    track.append(fill);
    const nextMsg = eng && eng.nextLevel
      ? (ar ? `أسبوع ${viewState.weekStart} · باقي ${eng.pointsToNext} نقطة للوصول إلى Level ${eng.nextLevel}` : `Week ${viewState.weekStart} · +${eng.pointsToNext} pts to reach Level ${eng.nextLevel}`)
      : (ar ? `أسبوع ${viewState.weekStart} · وصلت لأعلى مستوى (Level 5)` : `Week ${viewState.weekStart} · Max Level Reached`);
    const b = viewState.myBudget || {};
    const tiles = el('div', 'matrix-allowance-grid');
    tiles.append(
      makeAllowTile(1, ar ? '1 يوم OFF' : '1 OFF Day'),
      makeAllowTile(b.max_shift_picks || 0, ar ? 'شفتات مفضلة' : 'Shift Picks'),
      makeAllowTile(b.monthly_swap_limit || 0, ar ? 'تبديلات/شهر' : 'Swaps/Mo'),
    );
    card.append(head, track, el('p', 'matrix-lvl-meta', nextMsg), tiles);
    return card;
  }

  function renderOffDayStep(viewState, draftState, ar, onRerender) {
    const box = el('div', 'matrix-step-card');
    box.append(el('h5', '', ar ? '1️⃣ اختر يوم الـ OFF المتاح لقسمك:' : '1️⃣ Select an Open OFF Day:'));
    const open = (viewState.availability || []).filter((d) => d.off_available || d.business_date === draftState.offDate);
    const closed = (viewState.availability || []).filter((d) => !d.off_available && d.business_date !== draftState.offDate);
    if (!open.length) {
      box.append(el('p', 'setting-note', ar ? 'اكتملت جميع خانات الـ OFF المتاحة لقسمك هذا الأسبوع.' : 'All OFF slots for your role are full this week.'));
    } else {
      const row = el('div', 'matrix-off-grid');
      open.forEach((d) => {
        const isSel = draftState.offDate === d.business_date;
        const btn = el('button', 'date-chip' + (isSel ? ' on' : ''), `${dayLabel(d.business_date, ar)} (${d.off_remaining})`);
        btn.type = 'button';
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          draftState.offDate = isSel ? null : d.business_date;
          if (draftState.offDate) {
            draftState.shiftPicks = draftState.shiftPicks.filter((sp) => sp.business_date !== draftState.offDate);
          }
          onRerender();
        });
        row.append(btn);
      });
      box.append(row);
    }
    if (closed.length) {
      const names = closed.map((d) => dayLabel(d.business_date, ar)).join('، ');
      box.append(el('small', 'setting-note', ar ? `الأيام المغلقة أو المكتملة لقسمك: ${names}` : `Closed/full OFF days for your role: ${names}`));
    }
    return box;
  }

  function renderShiftDayRow(d, draftState, countsByPreset, viewState, ar, onRerender) {
    const row = el('div', 'dayoff-item matrix-shift-row');
    row.append(el('b', '', dayLabel(d.business_date, ar)));
    const pills = el('div', 'dow-quick-pills');
    const pickedToday = draftState.shiftPicks.find((s) => s.business_date === d.business_date);
    const maxPicks = (viewState.myBudget && viewState.myBudget.max_shift_picks) || 0;

    store().SHIFT_PRESETS.forEach((preset) => {
      const slot = d.shifts && d.shifts[preset.key];
      const isSelected = Boolean(pickedToday && pickedToday.preset_key === preset.key);
      if (!slot || (!slot.available && !isSelected)) return;
      const weeklyCap = (viewState.matrix.max_per_employee_per_week && viewState.matrix.max_per_employee_per_week[preset.key]) || 7;
      const capReached = !isSelected && (countsByPreset[preset.key] || 0) >= weeklyCap;
      const maxReached = !isSelected && !pickedToday && draftState.shiftPicks.length >= maxPicks;
      const label = `${preset.icon} ${ar ? preset.labelAr : preset.labelEn} (${slot.remaining_slots})`;
      const btn = el('button', 'date-chip' + (isSelected ? ' on' : ''), label);
      btn.type = 'button';
      btn.disabled = capReached || maxReached;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isSelected) {
          draftState.shiftPicks = draftState.shiftPicks.filter((s) => s.business_date !== d.business_date);
        } else {
          const rest = draftState.shiftPicks.filter((s) => s.business_date !== d.business_date);
          rest.push({
            business_date: d.business_date, preset_key: preset.key, preset_id: null,
            preset_name: ar ? preset.labelAr : preset.labelEn, start_time: preset.start, end_time: preset.end,
          });
          draftState.shiftPicks = rest;
        }
        onRerender();
      });
      pills.append(btn);
    });
    row.append(pills);
    return row;
  }

  function renderShiftPicksStep(viewState, draftState, ar, onRerender) {
    const box = el('div', 'matrix-step-card');
    const maxPicks = (viewState.myBudget && viewState.myBudget.max_shift_picks) || 0;
    box.append(el('h5', '', ar ? `2️⃣ اختر شفتاتك المفضلة (${draftState.shiftPicks.length}/${maxPicks}):` : `2️⃣ Preferred Shifts (${draftState.shiftPicks.length}/${maxPicks}):`));
    if (maxPicks <= 0) {
      box.append(el('p', 'setting-note', ar
        ? '🔒 اختيار الشفتات المفضلة يفتح عند Level 2 (100 نقطة) — يمكنك الآن تثبيت يوم الـ OFF فقط.'
        : '🔒 Shift selection unlocks at Level 2 (100 pts) — OFF day selection is active.'));
      return box;
    }
    const countsByPreset = {};
    draftState.shiftPicks.forEach((sp) => { countsByPreset[sp.preset_key] = (countsByPreset[sp.preset_key] || 0) + 1; });
    store().SHIFT_PRESETS.forEach((preset) => {
      const cap = (viewState.matrix.max_per_employee_per_week && viewState.matrix.max_per_employee_per_week[preset.key]) || 7;
      if ((countsByPreset[preset.key] || 0) >= cap && cap < 7) {
        const lbl = ar ? preset.labelAr : preset.labelEn;
        box.append(el('p', 'setting-note matrix-cap-alert', ar
          ? `وصلت للحد الأقصى المسموح (${cap}) لشفت ${lbl} هذا الأسبوع`
          : `Reached weekly limit (${cap}) for ${lbl} shift`));
      }
    });
    (viewState.availability || []).forEach((d) => {
      if (d.business_date === draftState.offDate) return;
      box.append(renderShiftDayRow(d, draftState, countsByPreset, viewState, ar, onRerender));
    });
    return box;
  }

  function buildSwapTriggerBtn(viewState, ar, mountRoot, onRefresh) {
    const btn = el('button', 'btn', ar ? '🔄 طلب تغيير أو تبديل يوم الـ OFF' : '🔄 Request OFF Move or Peer Swap');
    btn.type = 'button';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const canUseDialog = typeof document !== 'undefined' && typeof document.createElement === 'function' && document.body;
      FOH.scheduleSwapModal.openSwapOrMoveModal(viewState, onRefresh, canUseDialog ? null : mountRoot);
    });
    return btn;
  }

  function renderOutgoingSwapsAccordion(viewState, ar) {
    const reqs = viewState.myOutgoingSwaps || [];
    if (!reqs.length) return null;
    const det = el('details', 'legacy-dayoff-accordion');
    det.append(el('summary', '', ar ? `📤 طلبات التبديل المرسلة (${reqs.length})` : `📤 Sent Swap Requests (${reqs.length})`));
    reqs.forEach((r) => {
      const txt = ar
        ? `${r.swap_mode === 'move_to_open' ? 'نقل' : 'تبديل'}: ${dayLabel(r.requester_current_date, true)} ← ${dayLabel(r.target_requested_date, true)} · زميل: ${r.peer_status} · مدير: ${r.manager_status}`
        : `${r.swap_mode}: ${r.requester_current_date} -> ${r.target_requested_date} · peer: ${r.peer_status} · mgr: ${r.manager_status}`;
      det.append(el('div', 'dayoff-item', txt));
    });
    return det;
  }

  function mountEmployeeSchedule(root, inDialog) {
    const ar = isAr();
    const vs = store().getEmployeeScheduleViewState();
    const syncKey = `${vs.weekStart}:${vs.employeeId}:${vs.positionCode}`;
    if (lastCloudSyncKey !== syncKey) {
      lastCloudSyncKey = syncKey;
      store().syncMatrixFromCloud(vs.weekStart, vs.positionCode).then((data) => { if (data) mountEmployeeSchedule(root, inDialog); });
    }
    const refresh = () => {
      delete draftByWeek[syncKey];
      mountEmployeeSchedule(root, inDialog);
    };
    if (root.replaceChildren) root.replaceChildren();
    else if (Array.isArray(root.children)) root.children.length = 0;
    const incoming = FOH.scheduleSwapModal && FOH.scheduleSwapModal.renderIncomingPeerSwapBanner(vs, refresh);
    if (incoming) root.append(incoming);
    root.append(renderClusterLevelBanner(vs, ar));

    if (vs.myPick && vs.myPick.status === 'approved') {
      const doneCard = el('div', 'dayoff-item matrix-approved-card');
      const shiftsTxt = (vs.myPick.shift_picks || []).map((s) => `${dayLabel(s.business_date, ar)}: ${s.preset_name}`).join(' · ');
      doneCard.append(
        el('b', '', ar ? `✅ تم اعتماد اختيارك للأسبوع ${vs.weekStart}: OFF ${dayLabel(vs.myPick.off_date, true)}` : `✅ Approved Week ${vs.weekStart}: OFF ${vs.myPick.off_date}`),
        el('p', 'setting-note', shiftsTxt || (ar ? 'لا توجد شفتات إضافية مختارة' : 'No extra shift picks')),
        buildSwapTriggerBtn(vs, ar, root, refresh),
      );
      root.append(doneCard);
    } else {
      const draft = getDraft(vs);
      root.append(renderOffDayStep(vs, draft, ar, () => mountEmployeeSchedule(root, inDialog)));
      root.append(renderShiftPicksStep(vs, draft, ar, () => mountEmployeeSchedule(root, inDialog)));
      const actions = el('div', 'dow-quick-pills');
      const submitBtn = el('button', 'btn primary matrix-submit-btn', ar ? '📤 إرسال اختيارات الأسبوع للمدير' : '📤 Submit Weekly Picks');
      submitBtn.type = 'button';
      submitBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const res = store().submitWeeklyPick({ weekStart: vs.weekStart, offDate: draft.offDate, shiftPicks: draft.shiftPicks });
        toast(res.ok ? (ar ? 'تم حفظ وإرسال اختياراتك للمدير' : 'Weekly picks submitted to manager') : res.message);
        if (res.ok) refresh();
      });
      actions.append(submitBtn);
      if (vs.myPick) actions.append(buildSwapTriggerBtn(vs, ar, root, refresh));
      root.append(actions);
    }
    const sent = renderOutgoingSwapsAccordion(vs, ar);
    if (sent) root.append(sent);
    if (FOH.employeeSystemGuide && FOH.employeeSystemGuide.renderEmployeeGuideCollapsible) {
      root.append(FOH.employeeSystemGuide.renderEmployeeGuideCollapsible({
        ar, positionCode: vs.positionCode, currentLevel: vs.myLevel, totalPoints: vs.totalPoints,
      }));
    }
  }

  function renderEmployeeScheduleSection(inDialog) {
    const sec = el('section', inDialog ? 'prof-section' : 'card matrix-sec-card');
    mountEmployeeSchedule(sec, inDialog);
    return sec;
  }

  FOH.scheduleEmployeeView = {
    renderClusterLevelBanner, renderOffDayStep, renderShiftPicksStep, renderEmployeeScheduleSection,
  };
})(window.FOH = window.FOH || {});
