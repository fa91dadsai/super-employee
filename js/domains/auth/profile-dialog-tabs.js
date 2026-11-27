// foh-opening/js/domains/auth/profile-dialog-tabs.js
// Shift & Duty and Tips & Wallet tabs for Profile Dialog (< 350 lines)

(function () {
  'use strict';

  window.FOH = window.FOH || {};

  const $ = (id) => document.getElementById(id);
  const S = FOH.state;
  const { el } = FOH.view || { el: (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt) n.textContent = txt; return n; } };
  const { t } = FOH.i18n || { t: (k) => k };

  const OFF_KINDS = ['off', 'leave', 'comp_off'];

  // Today's shift: the published cloud roster entry first, then the local staff record / session.
  function resolveShiftText(staffRec, session) {
    const entry = FOH.cloudSync && FOH.cloudSync.getMyScheduleEntry ? FOH.cloudSync.getMyScheduleEntry() : null;
    if (entry) {
      if (OFF_KINDS.includes(entry.preset_kind)) return entry.preset_name || String(entry.preset_kind).toUpperCase();
      if (entry.start_time && entry.end_time) {
        const range = String(entry.start_time).slice(0, 5) + '–' + String(entry.end_time).slice(0, 5);
        return entry.preset_name ? range + ' · ' + entry.preset_name : range;
      }
      if (entry.preset_name) return entry.preset_name;
    }
    return staffRec.shift || session.shift || '—';
  }

  // Missing expiry never reads as valid; expired / renew / valid carry the day count.
  function certStatusText(staffRec, hcMeta, ar) {
    const certNo = staffRec.healthCertNo || staffRec.healthCertNumber;
    const suffix = certNo ? ' · #' + certNo : '';
    const days = hcMeta ? hcMeta.hcDays : null;
    if (!staffRec.healthCertExpiry || days === null || days === undefined) return (ar ? 'غير مسجّلة' : 'Not Registered') + suffix;
    let label = ar ? ('صالحة · باقي ' + days + ' يوم') : ('Valid · ' + days + 'd left');
    if (days < 0) label = ar ? ('منتهية منذ ' + Math.abs(days) + ' يوم') : ('Expired ' + Math.abs(days) + 'd ago');
    else if (days <= 30) label = ar ? ('⚠️ تجديد · باقي ' + days + ' يوم') : ('⚠️ Renew · ' + days + 'd left');
    return staffRec.healthCertExpiry + ' (' + label + ')' + suffix;
  }

  function renderShiftBentoCard(opts = {}) {
    const { session, staffRec, hcMeta, ar } = opts;
    const secSched = el('section', 'prof-section');
    secSched.append(el('h4', '', '🗓 ' + t('profScheduleHead')));
    const kv = el('div', 'prof-kv');

    [
      [t('profShiftToday'), resolveShiftText(staffRec, session)],
      [t('profLocker'), staffRec.lockerNumber || staffRec.locker || session.locker || '—'],
      [t('profUniform'), staffRec.uniform || session.uniform || '—'],
      [t('profHealthCert'), certStatusText(staffRec, hcMeta, ar)],
    ].forEach(([k, v]) => {
      const cell = el('div', 'prof-kv-cell');
      cell.append(el('small', '', k), el('b', '', v));
      kv.append(cell);
    });
    secSched.append(kv);
    return secSched;
  }

  function renderShiftShortcuts(ar) {
    const secActs = el('section', 'prof-section');
    secActs.append(el('h4', '', ar ? '⚡ اختصارات سريعة للموظف' : '⚡ Quick Shortcuts'));
    const actsGrid = el('div', 'prof-shortcuts-grid');

    const dayOffBtn = el('button', 'prof-shortcut-btn');
    dayOffBtn.type = 'button';
    dayOffBtn.innerHTML =
      '<div class="psb-icon">🏖️</div>' +
      '<div class="psb-txt"><b>' + (ar ? 'الانتقال إلى قسم طلب إجازة / عطلة (Day-Off)' : 'Request Day-Off & Leave') + '</b><small>' + (ar ? 'تقديم طلب العطلة الأسبوعية للربط مع جدول الشفتات' : 'Submit leave request directly to roster') + '</small></div>' +
      '<div class="psb-arr">' + (ar ? '←' : '→') + '</div>';
    dayOffBtn.addEventListener('click', () => {
      const ps = $('profileSheet');
      if (ps && ps.close) ps.close();
      if (FOH.navigation && FOH.navigation.switchView) FOH.navigation.switchView('dayoff');
      else if (FOH.switchView) FOH.switchView('dayoff');
    });

    const dmgBtn = el('button', 'prof-shortcut-btn');
    dmgBtn.type = 'button';
    dmgBtn.innerHTML =
      '<div class="psb-icon">🔧</div>' +
      '<div class="psb-txt"><b>' + (ar ? 'تسجيل كسر أو عطل بالمعدات (Damage / Repair)' : 'Report Breakage / Repair') + '</b><small>' + (ar ? 'تبليغ فوري عن تلف كأس أو صحن أو طلب صيانة' : 'Log broken glassware or equipment repair') + '</small></div>' +
      '<div class="psb-arr">' + (ar ? '←' : '→') + '</div>';
    dmgBtn.addEventListener('click', () => {
      const ps = $('profileSheet');
      if (ps && ps.close) ps.close();
      if (FOH.invBreak && FOH.invBreak.open) FOH.invBreak.open();
    });

    actsGrid.append(dayOffBtn, dmgBtn);
    secActs.append(actsGrid);
    return secActs;
  }

  function renderShiftTab(container, opts = {}) {
    const { session, staffRec, hcMeta, ar } = opts;
    const myDoneOpening = FOH.tasksView ? FOH.tasksView.myOpeningItems().filter((it) => S.run && S.run.checked && S.run.checked[it.id]).length : 0;
    const myDoneSched = FOH.tasksView ? FOH.tasksView.todayStates().filter((st) => FOH.tasksView.isMine(st.task) && st.status === 'done').length : 0;
    const myCountsTotal = FOH.invCount ? FOH.invCount.myCounts().length : 0;
    const myBreakage = (S.inv && S.inv.breakage) ? S.inv.breakage.filter((b) => (b.by || '').toLowerCase() === (session.displayName || '').toLowerCase()).length : 0;

    const stats = el('div', 'prof-stats');
    [
      [String(myDoneOpening + myDoneSched), t('profTasksDone')],
      [String(myCountsTotal), t('profAssignedCounts')],
      [String(myBreakage), t('profReportedBreak')],
    ].forEach(([num, lbl]) => {
      const box = el('div', 'prof-stat');
      box.append(el('b', '', num), el('small', '', lbl));
      stats.append(box);
    });
    container.append(stats);
    container.append(renderShiftBentoCard({ session, staffRec, hcMeta, ar }));

    if (hcMeta.hcDays !== null && hcMeta.hcDays <= 30) {
      const warnCard = el('div', 'prof-hc-banner ' + (hcMeta.hcDays < 0 ? 'critical' : 'warning'));
      const expiryDateSafe = FOH.escapeHtml ? FOH.escapeHtml(staffRec.healthCertExpiry || '') : (staffRec.healthCertExpiry || '');
      warnCard.innerHTML =
        '<b>' + (hcMeta.hcDays < 0 ? '🚨 ' + (ar ? 'الشهادة الصحية منتهية الصلاحية!' : 'Health Certificate Expired!') : '⚠️ ' + (ar ? 'تنبيه: الشهادة الصحية تقترب من الانتهاء' : 'Health Certificate Expiring Soon')) + '</b>' +
        '<p>' + (ar ? ('شهادتك الصحية تنتهي في تاريخ (' + expiryDateSafe + '). يرجى مراجعة إدارة المطعم لتجديد الشهادة فوراً.') : ('Your certificate expires on ' + expiryDateSafe + '. Please renew with HR immediately.')) + '</p>';
      container.append(warnCard);
    }

    container.append(renderShiftShortcuts(ar));
  }

  function computeTipsMetrics(session) {
    if (session && session.cloudConnected && FOH.tipsCloudStore && FOH.tipsCloudStore.getProfileWalletSummary) {
      const summary = FOH.tipsCloudStore.getProfileWalletSummary(session);
      if (summary && summary.ready) {
        return {
          multVal: summary.multVal,
          pointsVal: summary.pointsNum,
          workedDaysCount: summary.workedDaysCount,
          withdrawnTotal: summary.withdrawnTotal,
          netPayout: summary.netPayout,
        };
      }
    }
    return { multVal: '—', pointsVal: 0, workedDaysCount: '—', withdrawnTotal: '—', netPayout: '—' };
  }

  function renderTipsTab(container, opts = {}) {
    const { session, ar } = opts;
    const m = computeTipsMetrics(session);

    const bento = el('div', 'prof-bento-grid');
    const b1 = el('div', 'prof-bento-card');
    b1.append(el('small', '', ar ? '⭐ نقاط التبس (Points Multiplier)' : '⭐ Tip Multiplier'), el('b', '', m.multVal + ' (' + m.pointsVal + ' pts)'));
    const b2 = el('div', 'prof-bento-card');
    b2.append(el('small', '', ar ? '📅 أيام العمل بالشفت' : '📅 Worked Days'), el('b', '', m.workedDaysCount + ' / 7 ' + (ar ? 'أيام' : 'days')));
    const b3 = el('div', 'prof-bento-card');
    b3.append(el('small', '', ar ? '💵 السلف والمسحوبات' : '💵 Advances'), el('b', '', m.withdrawnTotal + ' JOD'));
    const b4 = el('div', 'prof-bento-card highlight');
    b4.append(el('small', '', ar ? '💰 الصافي المقدر للمغلف' : '💰 Net Estimated'), el('b', '', m.netPayout + ' JOD'));
    bento.append(b1, b2, b3, b4);
    container.append(bento);

    const infoCard = el('div', 'prof-info-banner');
    infoCard.innerHTML =
      '<div class="pib-head">⚖️ <b>' + (ar ? 'شفافية احتساب التبس في CEEN Lounge:' : 'Tip Distribution Governance:') + '</b></div>' +
      '<div class="pib-body">' +
      (ar
        ? 'يتم توزيع التبس وفق خوارزمية <b>Largest-Remainder</b> الرسمية بالأفلاس الدقيقة وبدون أي اقتطاعات إدارية. نقاطك تُحسب تلقائياً حسب المسمى الوظيفي وساعات الدوام الفعلية الموثقة.'
        : 'Tips are split with exact integer fils precision via the Largest-Remainder rule without administrative deductions. Points reflect your logged role & shift hours.') +
      '</div>';
    container.append(infoCard);

    const openTipsBtn = el('button', 'btn primary prof-action-btn');
    openTipsBtn.type = 'button';
    openTipsBtn.innerHTML = '<span>💰 ' + (ar ? 'فتح شاشة التبس والمغلفات الكاملة (Tip Manager)' : 'Open Full Tip Manager Wallet') + '</span> <span>' + (ar ? '←' : '→') + '</span>';
    openTipsBtn.addEventListener('click', () => {
      const ps = $('profileSheet');
      if (ps && ps.close) ps.close();
      if (FOH.navigation && FOH.navigation.switchView) FOH.navigation.switchView('tips');
      else if (FOH.switchView) FOH.switchView('tips');
    });
    container.append(openTipsBtn);
  }

  FOH.profileDialogTabs = {
    renderShiftTab,
    renderTipsTab,
    renderShiftBentoCard,
    computeTipsMetrics,
  };
})();

