// foh-opening/js/domains/tasks/schedule-swap-modal.js
// Move-to-Open & 3-Way Flexible Peer Swap Modals and Inbox Banner
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : true);
  const store = () => FOH.scheduleMatrixStore;

  function toast(msg) {
    if (FOH.edit && FOH.edit.toast) FOH.edit.toast(msg);
  }

  function formatDayName(iso, ar) {
    const [y, m, d] = String(iso).split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const namesAr = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const namesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return `${(ar ? namesAr : namesEn)[dow] || ''} ${iso.slice(5)}`;
  }

  function buildThirdOpenPicker(req, viewState, ar, onRefresh) {
    const picker = el('div', 'swap-third-day-picker');
    picker.hidden = true;
    const openDays = (viewState.availability || []).filter(
      (d) => d.off_available && d.business_date !== req.target_requested_date,
    );
    if (!openDays.length) {
      picker.append(el('small', 'setting-note', ar ? 'لا توجد أيام شاغرة ثالثة متاحة حالياً.' : 'No 3rd open OFF day available.'));
      return picker;
    }
    picker.append(el('small', 'setting-note', ar ? 'اختر اليوم الثالث الشاغر لك ليتم قبول التبديل الثلاثي:' : 'Pick a 3rd open day for yourself:'));
    const row = el('div', 'dow-quick-pills');
    openDays.forEach((d) => {
      const btn = el('button', 'date-chip', `${formatDayName(d.business_date, ar)} (${d.off_remaining})`);
      btn.type = 'button';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const res = store().respondToSwapRequest({
          swapId: req.id, decision: 'accepted', swapMode: 'three_way_open', targetTakeOpenDate: d.business_date,
        });
        toast(res.ok ? (ar ? 'تم قبول التبديل الثلاثي وإرساله للمدير' : '3-way swap accepted & sent to manager') : res.message);
        if (onRefresh) onRefresh();
      });
      row.append(btn);
    });
    picker.append(row);
    return picker;
  }

  function buildIncomingSwapCard(req, viewState, ar, onRefresh) {
    const card = el('div', 'dayoff-item swap-inbox-card');
    const title = ar
      ? `🔁 ${req.requester_name} يطلب يومك (${formatDayName(req.target_requested_date, true)})`
      : `🔁 ${req.requester_name} asks to swap for ${formatDayName(req.target_requested_date, false)}`;
    const sub = ar
      ? `ويعرض عليك يومه: ${formatDayName(req.requester_current_date, true)} · أو يمكنك اختيار يوم ثالث متاح`
      : `Offering their day: ${formatDayName(req.requester_current_date, false)} · or pick a 3rd open day`;
    card.append(el('b', '', title), el('p', 'setting-note', sub));

    const thirdPicker = buildThirdOpenPicker(req, viewState, ar, onRefresh);
    const actions = el('div', 'swap-inbox-actions');
    const acceptDirect = el('button', 'mini-btn ok', ar ? '✅ أوافق وآخذ يوم زميلي' : '✅ Accept & Take Colleague Day');
    const accept3Way = el('button', 'mini-btn', ar ? '🔀 أوافق وأختار يوماً ثالثاً متاحاً' : '🔀 Accept & Pick 3rd Open Day');
    const declineBtn = el('button', 'mini-btn no', ar ? '✕ اعتذار' : '✕ Decline');
    [acceptDirect, accept3Way, declineBtn].forEach((b) => { b.type = 'button'; });

    acceptDirect.addEventListener('click', (e) => {
      e.stopPropagation();
      const res = store().respondToSwapRequest({ swapId: req.id, decision: 'accepted', swapMode: 'direct_1to1' });
      toast(res.ok ? (ar ? 'تمت الموافقة بانتظار اعتماد المدير' : 'Accepted; awaiting manager approval') : res.message);
      if (onRefresh) onRefresh();
    });
    accept3Way.addEventListener('click', (e) => {
      e.stopPropagation();
      thirdPicker.hidden = !thirdPicker.hidden;
    });
    declineBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      store().respondToSwapRequest({ swapId: req.id, decision: 'declined' });
      toast(ar ? 'تم الاعتذار عن التبديل' : 'Swap declined');
      if (onRefresh) onRefresh();
    });

    actions.append(acceptDirect, accept3Way, declineBtn);
    card.append(actions, thirdPicker);
    return card;
  }

  function renderIncomingPeerSwapBanner(viewState, onRefresh) {
    const list = (viewState && viewState.myIncomingSwaps) || [];
    if (!list.length) return null;
    const ar = isAr();
    const wrap = el('section', 'card swap-inbox-banner');
    wrap.append(el('h4', '', ar ? `🔔 طلبات تبديل واردة (${list.length})` : `🔔 Incoming Swap Requests (${list.length})`));
    list.forEach((req) => wrap.append(buildIncomingSwapCard(req, viewState, ar, onRefresh)));
    return wrap;
  }

  function buildMoveToOpenSection(viewState, myPick, ar, closeAndRefresh) {
    const sec = el('div', 'prof-section');
    sec.append(
      el('h4', '', ar ? '1️⃣ النقل ليوم شاغر (Move-to-Open)' : '1️⃣ Move to an Open Day'),
      el('p', 'setting-note', ar
        ? 'يبقى يوم الـ OFF الحالي محفوظاً لك حتى يعتمد المدير الطلب.'
        : 'Your current OFF day remains protected until the manager approves.'),
    );
    const openDays = (viewState.availability || []).filter((d) => d.off_available && d.business_date !== myPick.off_date);
    if (!openDays.length) {
      sec.append(el('p', 'setting-note', ar ? 'لا توجد أيام OFF شاغرة أخرى في مصفوفة قسمك.' : 'No other open OFF slots in your role matrix.'));
      return sec;
    }
    const row = el('div', 'dow-quick-pills');
    openDays.forEach((d) => {
      const btn = el('button', 'date-chip on', `${formatDayName(d.business_date, ar)} · (${d.off_remaining})`);
      btn.type = 'button';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const res = store().createSwapOrMoveRequest({
          weekStart: viewState.weekStart, swapMode: 'move_to_open',
          requesterCurrentDate: myPick.off_date, targetRequestedDate: d.business_date,
        });
        toast(res.ok ? (ar ? 'تم إرسال طلب النقل للمدير' : 'Move request sent to manager') : res.message);
        if (res.ok) closeAndRefresh();
      });
      row.append(btn);
    });
    sec.append(row);
    return sec;
  }

  function buildPeerSwapSection(viewState, myPick, ar, closeAndRefresh) {
    const sec = el('div', 'prof-section');
    const limit = Number((viewState.myBudget && viewState.myBudget.monthly_swap_limit) || 0);
    const remaining = Math.max(0, limit - (viewState.usedMonthlySwaps || 0));
    sec.append(
      el('h4', '', ar ? '2️⃣ التبديل مع زميل من نفس القسم' : '2️⃣ Swap with Same-Role Colleague'),
      el('p', 'setting-note', ar
        ? `متبقي: ${remaining} من ${limit} هذا الشهر (تبديل زملاء بدون نقل نقاط).`
        : `Remaining: ${remaining} of ${limit} this month (zero point trading).`),
    );
    if (remaining <= 0) {
      sec.append(el('p', 'setting-note', ar
        ? '⚠️ رصيد التبديل الشهري لـ Level الخاص بك غير متاح أو مكتمل (Level 2 يفتح تبديل شهري).'
        : '⚠️ Monthly swap quota unavailable or exhausted at your current Level.'));
      return sec;
    }
    const peers = [];
    (viewState.availability || []).forEach((d) => {
      if (d.business_date === myPick.off_date) return;
      (d.taken_by || []).forEach((t) => {
        if (t.employee_id !== viewState.employeeId) peers.push({ date: d.business_date, employee_id: t.employee_id, staff_name: t.staff_name });
      });
    });
    if (!peers.length) {
      sec.append(el('p', 'setting-note', ar ? 'لا يوجد زملاء محجوزون في أيام أخرى حالياً.' : 'No colleagues from your role have OFF booked on other days.'));
      return sec;
    }
    peers.forEach((p) => {
      const btn = el('button', 'btn', ar
        ? `🤝 طلب تبديل مع ${p.staff_name} (${formatDayName(p.date, true)})`
        : `🤝 Request swap with ${p.staff_name} (${formatDayName(p.date, false)})`);
      btn.type = 'button';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const res = store().createSwapOrMoveRequest({
          weekStart: viewState.weekStart, swapMode: 'direct_1to1',
          requesterCurrentDate: myPick.off_date, targetRequestedDate: p.date,
          targetEmployeeId: p.employee_id, targetEmployeeName: p.staff_name,
        });
        toast(res.ok ? (ar ? 'تم إرسال طلب التبديل لزميلك' : 'Swap request sent to colleague') : res.message);
        if (res.ok) closeAndRefresh();
      });
      sec.append(btn);
    });
    return sec;
  }

  function openSwapOrMoveModal(viewState, onRefresh, hostEl) {
    const ar = isAr();
    const myPick = viewState && viewState.myPick;
    if (!myPick || !myPick.off_date) {
      toast(ar ? 'اختر يوم OFF أولاً قبل طلب التبديل' : 'Pick an OFF day first');
      return null;
    }
    const useDialog = typeof document !== 'undefined' && typeof document.createElement === 'function' && !hostEl;
    const modal = useDialog ? document.createElement('dialog') : el('div', 'card swap-inline-modal');
    if (useDialog) modal.className = 'sheet swap-modal';
    const closeAndRefresh = () => {
      if (useDialog && typeof modal.close === 'function') modal.close();
      if (modal.parentNode) modal.parentNode.removeChild(modal);
      if (onRefresh) onRefresh();
    };
    const head = el('div', 'prof-sheet-head');
    head.append(el('h3', '', ar ? `🔄 تغيير يوم الـ OFF (${formatDayName(myPick.off_date, true)})` : `🔄 Change OFF (${formatDayName(myPick.off_date, false)})`));
    const closeBtn = el('button', 'ib-close', '✕');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAndRefresh();
    });
    head.append(closeBtn);
    modal.append(head, buildMoveToOpenSection(viewState, myPick, ar, closeAndRefresh), buildPeerSwapSection(viewState, myPick, ar, closeAndRefresh));
    if (hostEl) hostEl.append(modal);
    else if (useDialog && document.body) {
      document.body.append(modal);
      if (typeof modal.showModal === 'function') modal.showModal();
    }
    return modal;
  }

  FOH.scheduleSwapModal = { renderIncomingPeerSwapBanner, openSwapOrMoveModal };
})(window.FOH = window.FOH || {});
