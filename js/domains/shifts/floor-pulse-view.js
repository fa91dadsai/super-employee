// foh-opening/js/domains/shifts/floor-pulse-view.js
// Manager Center Hub ("Floor / الصالة"): Live Shift Progress, Quick Tools & Collapsible Cloud Pending Decisions.
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : false);
  const pick = (en, ar) => (isAr() ? ar : en);
  const isMatrixMode = () => Boolean(FOH.cloudHydrate && FOH.cloudHydrate.getSchedulePolicy && FOH.cloudHydrate.getSchedulePolicy().mode === 'matrix_gamified');

  function getPendingDayOffs() {
    const list = FOH.dayOff && FOH.dayOff.loadDayOffList ? FOH.dayOff.loadDayOffList() : [];
    return list.filter((r) => r && r.status === 'pending');
  }

  function getActionableSwaps() {
    if (!isMatrixMode() || !FOH.scheduleMatrixStore) return [];
    const st = FOH.scheduleMatrixStore.loadMatrixState();
    return (st.swap_requests || []).filter(
      (r) => r && r.manager_status === 'pending_manager' && (r.swap_mode === 'move_to_open' || r.peer_status === 'peer_accepted')
    );
  }

  function getPendingBreakages() {
    const rows = (FOH.state && FOH.state.inv && FOH.state.inv.breakage) || [];
    return rows.filter((b) => b && !b.approved && b.status !== 'rejected');
  }

  function buildPendingDecisionsCount() {
    return getPendingDayOffs().length + getActionableSwaps().length + getPendingBreakages().length;
  }

  function activeSheetType() {
    return (FOH.threeShifts && FOH.threeShifts.getActiveSheetType && FOH.threeShifts.getActiveSheetType())
      || (FOH.sheetState && FOH.sheetState.getSheetType && FOH.sheetState.getSheetType())
      || 'opening';
  }

  function sheetLabel(type) {
    if (type === 'closing') return pick('🌙 Closing Sheet', '🌙 شيت الإغلاق');
    if (type === 'mid') return pick('☀️ Mid-Shift Sheet', '☀️ شيت منتصف اليوم');
    return pick('🌅 Opening Sheet', '🌅 شيت الافتتاح');
  }

  function computeShiftProgress() {
    if (!FOH.model || !FOH.model.progress) return { done: 0, total: 0 };
    const sections = (FOH.preview && FOH.preview.sections && FOH.preview.sections())
      || (FOH.state && FOH.state.tpl && FOH.state.tpl.sections) || [];
    const leaves = FOH.model.allLeaves ? FOH.model.allLeaves({ sections }) : [];
    const checked = (FOH.state && FOH.state.run && FOH.state.run.checked) || {};
    return FOH.model.progress(leaves, checked);
  }

  function buildShiftProgressCard() {
    const card = el('section', 'card floor-progress-card');
    const prog = computeShiftProgress();
    const pct = prog.total ? Math.round((100 * prog.done) / prog.total) : 0;
    const curSheet = activeSheetType();

    const head = el('div', 'floor-progress-head');
    const titleBox = el('div', '');
    titleBox.append(el('h3', '', pick('🏛️ Floor & Shift Pulse', '🏛️ نبض الصالة والشفت')), el('div', 'muted', `${sheetLabel(curSheet)} · ${prog.done}/${prog.total} (${pct}%)`));
    head.append(titleBox, el('span', 'dayoff-badge ' + (pct >= 100 ? 'approved' : 'pending'), `${pct}%`));

    const shiftRow = el('div', 'dow-quick-pills');
    ['opening', 'mid', 'closing'].forEach((type) => {
      const btn = el('button', 'date-chip' + (curSheet === type ? ' on' : ''), sheetLabel(type));
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (FOH.sheetState && FOH.sheetState.switchSheetType) FOH.sheetState.switchSheetType(type);
        else if (FOH.erpPwa && FOH.erpPwa.switchSheetType) FOH.erpPwa.switchSheetType(type);
      });
      shiftRow.append(btn);
    });

    const actRow = el('div', 'hub-quick-grid');
    const openSheetBtn = el('button', 'btn primary', pick('📋 Open Sheet', '📋 فتح الشيت'));
    openSheetBtn.type = 'button';
    openSheetBtn.addEventListener('click', () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('opening'));

    const signBtn = el('button', 'btn', pick('✍️ Sign-Off & Close', '✍️ اعتماد وإغلاق'));
    signBtn.type = 'button';
    signBtn.addEventListener('click', () => {
      if (FOH.opsLifecycle && FOH.opsLifecycle.isClosingSheetActive && FOH.opsLifecycle.isClosingSheetActive()
        && FOH.opsCloseDialog && FOH.opsCloseDialog.openCloseRestaurantDialog && FOH.opsLifecycle.getEffectiveNowHM) {
        const hm = FOH.opsLifecycle.getEffectiveNowHM();
        FOH.opsCloseDialog.openCloseRestaurantDialog(hm, FOH.opsLifecycle.toBizMinutes(hm), 0);
        return;
      }
      if (FOH.navigation && FOH.navigation.switchView) FOH.navigation.switchView('opening');
    });
    actRow.append(openSheetBtn, signBtn);
    card.append(head, shiftRow, actRow);
    return card;
  }

  function buildQuickToolsCard() {
    const card = el('section', 'card');
    card.append(el('h4', '', pick('🧰 Quick Operations Tools', '🧰 أدوات الصالة السريعة')));
    const grid = el('div', 'hub-quick-grid');
    const tools = [
      { label: pick('📋 Sheets', '📋 الشيتات'), onClick: () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('opening') },
      { label: pick('📦 Inventory Count', '📦 جرد المخزون'), onClick: () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('inv') },
      { label: pick('🥃 Report Breakage', '🥃 تسجيل كسر'), onClick: () => FOH.invBreak && FOH.invBreak.open && FOH.invBreak.open() },
      { label: pick('🧾 Orders Log', '🧾 سجل الطلبيات'), onClick: () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('ordersLog') },
      { label: pick('👥 Team Directory', '👥 دليل الفريق'), onClick: () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('team') },
      { label: pick('⚙️ Branch Settings', '⚙️ إعدادات الفرع'), onClick: () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('settings') },
    ];
    tools.forEach((tool) => {
      const b = el('button', 'btn', tool.label);
      b.type = 'button';
      b.addEventListener('click', tool.onClick);
      grid.append(b);
    });
    card.append(grid);
    return card;
  }

  function renderBreakageCard(item) {
    const det = el('details', 'pending-breakage-card');
    const cond = FOH.fmt && FOH.fmt.glossary ? FOH.fmt.glossary('breakage', item.cond) : (item.cond || 'writeoff');
    const summary = el('summary', '', `🥃 ${item.itemLabel || item.variantId || pick('Item', 'صنف')} × ${item.qty || 1} (${cond})`);
    const body = el('div', 'pending-breakage-body');
    body.append(el('div', 'muted', `${pick('By', 'بواسطة')}: ${item.by || 'Staff'} · ${item.at || ''}`));
    if (item.note) body.append(el('div', '', item.note));
    let img = null;
    if (item.hasPhoto || item.photo) {
      img = el('img', 'pending-breakage-photo');
      img.alt = item.itemLabel || 'Breakage photo';
      img.hidden = true;
      body.append(img);
    }
    det.addEventListener('toggle', () => {
      if (!det.open || !img || img.dataset.loaded === '1') return;
      img.dataset.loaded = '1';
      img.hidden = false;
      if (FOH.cloudHydrate && FOH.cloudHydrate.showPhoto) {
        FOH.cloudHydrate.showPhoto(img, item.photo || '', { kind: 'breakage', id: item.cloudId || item.id });
      }
    });
    det.append(summary, body);
    return det;
  }

  function buildPendingDecisionsDrawer() {
    const dayOffs = getPendingDayOffs();
    const swaps = getActionableSwaps();
    const breakages = getPendingBreakages();
    const total = dayOffs.length + swaps.length + breakages.length;
    const allList = FOH.dayOff && FOH.dayOff.loadDayOffList ? FOH.dayOff.loadDayOffList() : [];

    const det = el('details', 'pending-decisions-drawer');
    det.open = total > 0;
    const sum = el('summary', '', pick(`📥 Pending Decisions (${total})`, `📥 قرارات معلقة (${total})`));
    det.append(sum);

    if (!total) {
      det.append(el('p', 'muted', pick('All cloud approvals are clear.', 'لا توجد قرارات معلقة حالياً.')));
      return det;
    }

    dayOffs.forEach((req) => {
      const sameDayCount = allList.filter((r) => r.date === req.date && r.status !== 'rejected').length;
      const row = el('div', 'pending-decision-row');
      const info = el('div', '');
      info.append(
        el('strong', '', `📅 ${req.staffName || 'Staff'} · ${req.date || ''}`),
        el('div', 'muted', pick(`Coverage impact: ${sameDayCount} off/pending on this day`, `أثر التغطية: ${sameDayCount} طلب/إجازة في نفس اليوم`))
      );
      const revBtn = el('button', 'btn tiny', pick('Review', 'مراجعة'));
      revBtn.type = 'button';
      revBtn.addEventListener('click', () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('schedule'));
      row.append(info, revBtn);
      det.append(row);
    });

    swaps.forEach((sw) => {
      const row = el('div', 'pending-decision-row');
      row.append(
        el('div', '', `🔄 ${sw.requester_staff_name || 'Staff'} (${sw.requester_current_date} → ${sw.target_requested_date})`),
        (() => {
          const b = el('button', 'btn tiny', pick('Review', 'مراجعة'));
          b.type = 'button';
          b.addEventListener('click', () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('schedule'));
          return b;
        })()
      );
      det.append(row);
    });

    breakages.forEach((b) => det.append(renderBreakageCard(b)));
    return det;
  }

  function render(root) {
    if (!root) return;
    root.replaceChildren();
    const wrap = el('div', 'floor-hub-shell');
    wrap.append(buildShiftProgressCard(), buildPendingDecisionsDrawer(), buildQuickToolsCard());
    root.append(wrap);
  }

  FOH.floorPulseView = { render, buildPendingDecisionsCount };
})(window.FOH = window.FOH || {});
