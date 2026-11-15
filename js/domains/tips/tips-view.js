// foh-opening/js/domains/tips/tips-view.js
// Tip Manager UI View, Hamilton Shares Display & Cash Advances Ledger
(function (FOH) {
  'use strict';

  const S = FOH.state;
  const { el } = FOH.view;

  function isAr() {
    return FOH.i18n ? FOH.i18n.lang === 'ar' : true;
  }

  function getSession() {
    return (FOH.auth && FOH.auth.getSession) ? FOH.auth.getSession() : (FOH.sessionAuth ? FOH.sessionAuth.getSession() : null);
  }

  function loadGov() {
    return FOH.gov ? FOH.gov.loadGov() : {};
  }

  let selectedTipsUser = '';
  let managerHat = 'team';

  function createManagerEmployeeSelector(opts) {
    const { entries, activeKey, ar, onSelectUser } = opts;
    const selWrap = el('div', '');
    selWrap.style.display = 'flex';
    selWrap.style.gap = '8px';
    selWrap.style.alignItems = 'center';

    const empSel = el('select', 'in');
    empSel.style.minHeight = '38px';
    empSel.style.width = 'auto';
    empSel.style.background = 'rgba(255,255,255,0.14)';
    empSel.style.color = '#fff';
    empSel.style.borderColor = 'rgba(255,255,255,0.3)';

    entries.forEach(([k, st]) => {
      const o = el('option', '', '👤 ' + st.name);
      o.value = k;
      o.selected = k === activeKey;
      o.style.color = '#1d2733';
      empSel.append(o);
    });
    empSel.addEventListener('change', () => onSelectUser(empSel.value));

    if (FOH.modalPicker && FOH.modalPicker.enhanceSelect) {
      FOH.modalPicker.enhanceSelect(empSel, {
        title: ar ? 'عرض تبس الموظف' : 'Select Staff Tips View',
        subtitle: ar ? 'اختر الموظف لعرض حصته وسجل إكرامياته' : 'Select employee to view tips allocation',
        icon: '💰',
      });
    }

    const cfgBtn = el('button', 'snooze-btn', ar ? '⚙️ الإعدادات' : '⚙️ Settings');
    cfgBtn.type = 'button';
    cfgBtn.addEventListener('click', () => {
      S.view = 'settings';
      FOH.app.render();
    });
    selWrap.append(empSel, cfgBtn);
    return selWrap;
  }

  function renderTipsHero(opts) {
    const { emp, tipsDB, activeKey, entries, isMgr, ar, onSelectUser } = opts;
    const hero = el('div', 'tips-hero');
    const heroTop = el('div', 'tips-hero-top');
    const heroLeft = el('div', '');
    heroLeft.append(
      el('h2', '', '💰 ' + (ar ? 'محفظة التبس والنقاط الميدانية' : 'Tips, Points & Advances Wallet')),
      el('p', '', (ar ? 'الأسبوع المالي: ' : 'Tip Week: ') + tipsDB.weekLabel + ' · ' + emp.name)
    );
    heroTop.append(heroLeft);

    if (isMgr) {
      heroTop.append(createManagerEmployeeSelector({ entries, activeKey, ar, onSelectUser }));
    }
    hero.append(heroTop);
    return hero;
  }

  function createKpiPill(smallText, strongText, extraClass = '') {
    const c = el('div', 'tips-kpi' + (extraClass ? ' ' + extraClass : ''));
    c.append(el('small', '', smallText), el('strong', '', strongText));
    return c;
  }

  function renderTipsKpiCards(opts) {
    const { emp, vis, isMgr, calc, tipsDB, ar } = opts;
    const kpiGrid = el('div', 'tips-kpi-grid');
    if (isMgr || vis.showPoints) {
      kpiGrid.append(createKpiPill(ar ? '⭐ نقاط التبس وحصتي' : '⭐ My Tip Points', emp.points + ' pts (' + (emp.points / 100).toFixed(2) + 'x)'));
    }
    if (isMgr || vis.showWorkedDays) {
      kpiGrid.append(createKpiPill(ar ? '🗓️ أيام وساعات العمل' : '🗓️ Worked Days & Hours', emp.workedDays.length + ' ' + (ar ? 'أيام' : 'days') + ' · ' + emp.hours + 'h'));
    }
    if (isMgr || vis.showGrossShare) {
      kpiGrid.append(createKpiPill(ar ? '💵 إجمالي الحصة (Hamilton)' : '💵 Gross Tip Share', calc.grossJOD + ' JOD'));
    }
    if (isMgr || vis.showWithdrawals) {
      kpiGrid.append(createKpiPill(ar ? '📤 السلف المسحوبة' : '📤 Withdrawn Advances', calc.withdrawnJOD + ' JOD', 'warn'));
    }
    if (isMgr || vis.showNetRemaining) {
      const label = calc.isDeficit ? (ar ? '⚠️ عجز بالسلف' : '⚠️ Advance Deficit') : (ar ? '✅ الصافي للاستلام' : '✅ Net Remaining');
      const val = (calc.isDeficit ? '-' + calc.deficitJOD : calc.netJOD) + ' JOD';
      kpiGrid.append(createKpiPill(label, val, calc.isDeficit ? 'warn' : 'net'));
    }
    if (isMgr || vis.showTotalPool) {
      const hasDaily = (Number(tipsDB.totalCashJOD) || 0) > 0 || (Number(tipsDB.totalVisaJOD) || 0) > 0;
      const poolSub = hasDaily ? `💵 ${Number(tipsDB.totalCashJOD || 0).toFixed(2)} · 💳 ${Number(tipsDB.totalVisaJOD || 0).toFixed(2)}` : '';
      kpiGrid.append(createKpiPill(ar ? '🏦 إجمالي صندوق التبس' : '🏦 Total Weekly Pool', Number(tipsDB.totalPoolJOD).toFixed(3) + ' JOD' + (poolSub ? ` (${poolSub})` : '')));
    }
    return kpiGrid;
  }

  function renderWorkedDaysCard(opts) {
    const { emp, isMgr, activeKey, onRefresh, ar } = opts;
    const daysCard = el('section', 'card');
    daysCard.style.padding = '14px 16px';
    daysCard.append(
      el('h3', '', ar ? '📅 أيام العمل المحتسبة بالتبس (حضور فعلي مؤتمت)' : '📅 Eligible Worked Days (Auto-Synced Attendance)')
    );

    const allDays = [
      ['Sat', ar ? 'السبت' : 'Sat'],
      ['Sun', ar ? 'الأحد' : 'Sun'],
      ['Mon', ar ? 'الإثنين' : 'Mon'],
      ['Tue', ar ? 'الثلاثاء' : 'Tue'],
      ['Wed', ar ? 'الأربعاء' : 'Wed'],
      ['Thu', ar ? 'الخميس' : 'Thu'],
      ['Fri', ar ? 'الجمعة' : 'Fri'],
    ];

    const strip = el('div', 'tips-days-grid');
    allDays.forEach(([code, label]) => {
      const worked = emp.workedDays.includes(code);
      const pill = el('button', 'tips-day-pill' + (worked ? ' worked' : ''));
      pill.type = 'button';
      pill.append(el('b', '', label), el('span', '', worked ? (ar ? '✓ عمل' : '✓ Worked') : (ar ? '— عطلة' : '— Off')));
      if (isMgr) {
        pill.title = ar ? 'اضغط لتبديل حالة يوم العمل' : 'Click to toggle worked day';
        pill.addEventListener('click', () => {
          FOH.tipsStore.toggleWorkedDay({ staffKey: activeKey, dayCode: code });
          onRefresh();
        });
      }
      strip.append(pill);
    });
    daysCard.append(strip);

    if (isMgr) {
      const hint = el('small', '', ar ? '💡 يتم احتساب الحضور تلقائياً عند إنجاز الشيك ليست، أو يمكنك الضغط على أي يوم للتعديل اليدوي.' : '💡 Attendance auto-syncs on checklist activity, or tap any day to adjust manually.');
      hint.style.display = 'block';
      hint.style.marginTop = '8px';
      hint.style.color = 'var(--ink2)';
      daysCard.append(hint);
    }
    return daysCard;
  }

  function renderManagerControlsCard(opts) {
    const { emp, tipsDB, activeKey, onRefresh, ar } = opts;
    const mgrCard = el('section', 'card');
    mgrCard.style.padding = '14px 16px';
    mgrCard.append(el('h3', '', ar ? '🛠️ تحكم المدير بنقاط الموظف وصندوق التبس' : '🛠️ Manager Controls (Points & Pool)'));

    const row = el('div', 'two');
    const ptLbl = el('label', '', ar ? 'نقاط ' + emp.name : emp.name + ' Points');
    const ptIn = el('input', 'in');
    ptIn.type = 'number';
    ptIn.value = String(emp.points);
    ptLbl.append(ptIn);

    const poolLbl = el('label', '', ar ? 'إجمالي صندوق التبس للأسبوع (JOD)' : 'Total Weekly Tip Pool (JOD)');
    const poolIn = el('input', 'in');
    poolIn.type = 'number';
    poolIn.step = '0.5';
    poolIn.value = String(tipsDB.totalPoolJOD);
    poolLbl.append(poolIn);
    row.append(ptLbl, poolLbl);

    const saveB = el('button', 'btn primary', ar ? 'حفظ وتحديث الحسابات (Hamilton Algorithm)' : 'Save & Recalculate (Hamilton)');
    saveB.type = 'button';
    saveB.style.marginTop = '10px';
    saveB.style.width = '100%';
    saveB.addEventListener('click', () => {
      FOH.tipsStore.updateStaffPoints({ staffKey: activeKey, points: ptIn.value });
      FOH.tipsStore.updateTotalPool({ totalPoolJOD: poolIn.value });
      if (FOH.edit && FOH.edit.toast) {
        FOH.edit.toast(ar ? 'تم تحديث صندوق التبس ونقاط الموظف ✓' : 'Tip pool and points updated ✓');
      }
      onRefresh();
    });
    mgrCard.append(row, saveB);
    return mgrCard;
  }

  function openPersonalActions() {
    return {
      onOpenProfile: () => FOH.profileDialog && FOH.profileDialog.open && FOH.profileDialog.open(),
      onOpenSchedule: () => { S.view = 'schedule'; if (FOH.app && FOH.app.render) FOH.app.render(); },
    };
  }

  function renderTipsView(root) {
    if (!root) return;
    root.replaceChildren();
    const ar = isAr();
    const sess = getSession();
    if (!sess) {
      const box = el('div', 'card tips-cloud-empty');
      box.append(el('h3', '', ar ? '🔒 تسجيل الدخول مطلوب' : '🔒 Sign-in Required'), el('p', 'muted', ar ? 'يرجى تسجيل الدخول بحسابك لعرض صفحة التبس.' : 'Please sign in to access tip information.'));
      root.append(box);
      return;
    }
    if (sess.cloudConnected && FOH.tipsCloudView && FOH.tipsCloudView.renderCloudTips) {
      FOH.tipsCloudView.renderCloudTips(root);
      return;
    }
    const isMgr = !!sess.isManager;
    const gov = loadGov();
    const vis = gov.tipsVisibility || {};
    const tipsDB = FOH.tipsStore.loadTipsData();

    if (!isMgr && !vis.enabledForStaff) {
      const lockedCard = el('section', 'card');
      lockedCard.append(el('p', 'empty', ar ? '🔒 عرض تفاصيل التبس غير مفعّل حاليًا من قِبل الإدارة.' : '🔒 Tip details visibility is disabled by Management.'));
      root.append(lockedCard);
      return;
    }

    const myKey = (sess && sess.username ? sess.username.toLowerCase() : 'fadi');
    const myPersonalKey = tipsDB.staff[myKey] ? myKey : 'fadi';
    const isPersonalHat = isMgr && managerHat === 'personal';
    const activeKey = isPersonalHat ? myPersonalKey : (isMgr && selectedTipsUser && tipsDB.staff[selectedTipsUser] ? selectedTipsUser : myPersonalKey);
    const emp = tipsDB.staff[activeKey];
    if (myKey && !isMgr) FOH.tipsStore.syncAttendanceFromRuns(myKey);

    const split = FOH.tipsCalc.calculateStaffShares({ totalPoolJOD: tipsDB.totalPoolJOD, staff: tipsDB.staff });
    const calc = split.results[activeKey] || { grossJOD: '0.000', withdrawnJOD: '0.000', netJOD: '0.000', isDeficit: false };
    const onRefresh = () => renderTipsView(root);
    const onSelectUser = (userKey) => { selectedTipsUser = userKey; renderTipsView(root); };
    const entries = Object.entries(tipsDB.staff);

    if (isMgr && FOH.tipsAdvanceUi && FOH.tipsAdvanceUi.renderHatTabs) {
      root.append(FOH.tipsAdvanceUi.renderHatTabs({ activeHat: managerHat, ar, onChange: (h) => { managerHat = h; renderTipsView(root); } }));
    }
    if ((isPersonalHat || !isMgr) && FOH.personalEmployeeCard && FOH.personalEmployeeCard.render) {
      root.append(FOH.personalEmployeeCard.render({ sess, ar, ...openPersonalActions() }));
    }
    if (!isPersonalHat) {
      root.append(renderTipsHero({ emp, tipsDB, activeKey, entries, isMgr, ar, onSelectUser }));
      if (isMgr && FOH.tipsModal && FOH.tipsModal.renderQuickActionsBar) {
        root.append(FOH.tipsModal.renderQuickActionsBar({ ar, onRefresh }));
      }
      if (isMgr && FOH.tipsAdvanceUi && FOH.tipsAdvanceUi.renderTeamBalancesCard) {
        root.append(FOH.tipsAdvanceUi.renderTeamBalancesCard({
          entries,
          results: split.results,
          ar,
          onSelect: onSelectUser,
          onAdvance: (key, staffEmp) => FOH.tipsModal.openTipAdvanceModal({ emp: staffEmp, staffKey: key, onSaved: onRefresh }),
        }));
      }
    }
    root.append(renderTipsKpiCards({ emp, vis, isMgr, calc, tipsDB, ar }));
    if ((isMgr || vis.showPoints) && FOH.pointsMeritEngine && FOH.pointsMeritEngine.renderMeritStarBanner) {
      root.append(FOH.pointsMeritEngine.renderMeritStarBanner({ tipsDB, activeKey, isMgr, ar }));
    }
    const canEditSelected = isMgr && !isPersonalHat;
    if (isMgr || vis.showWorkedDays) root.append(renderWorkedDaysCard({ emp, isMgr: canEditSelected, activeKey, onRefresh, ar }));
    if ((isMgr || vis.showWithdrawals) && FOH.tipsAdvanceUi && FOH.tipsAdvanceUi.renderWithdrawalsCard) {
      root.append(FOH.tipsAdvanceUi.renderWithdrawalsCard({ emp, isMgr: canEditSelected, activeKey, onRefresh, ar }));
    }
    if (canEditSelected) root.append(renderManagerControlsCard({ emp, tipsDB, activeKey, onRefresh, ar }));
  }

  FOH.tipsView = {
    renderTipsView,
  };
})(window.FOH = window.FOH || {});
