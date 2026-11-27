// foh-opening/js/domains/tips/tips-floor-view.js
// Adaptive Mobile Floor Manager Tips Shell (Bootstrap, Week Detail, Quick Advance & Daily Tips)
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : false);
  const todayISO = () => (FOH.time && FOH.time.businessDateISO ? FOH.time.businessDateISO() : new Date().toISOString().slice(0, 10));

  function fmtJod(fils) {
    return FOH.tipsCloudStore
      ? FOH.tipsCloudStore.formatSignedJod(fils)
      : (Number(fils || 0) / 1000).toFixed(3);
  }

  function makeKpiTile(label, valueText, subText, cls) {
    const tile = el('div', 'card tips-kpi-tile ' + (cls || ''));
    tile.append(el('div', 'tips-kpi-lbl', label), el('div', 'tips-kpi-val', valueText));
    if (subText) tile.append(el('div', 'tips-kpi-sub', subText));
    return tile;
  }

  function resolveTodayTipsFils(detail, todayDate) {
    const active = (detail.tips || []).filter((r) => !r.voided_at && r.entry_scope === 'DAILY' && r.entry_date === todayDate);
    const cashRow = active.find((r) => r.payment_type === 'CASH');
    const visaRow = active.find((r) => r.payment_type === 'VISA');
    return {
      cashFils: cashRow ? Number(cashRow.amount_fils || 0) : 0,
      visaFils: visaRow ? Number(visaRow.amount_fils || 0) : 0,
    };
  }

  function shareCloudVoucher(week, emp, amountFils, ar) {
    const msg = ar
      ? `🧾 سند سلفة تبس\nالموظف: ${emp.employee_name}\nالمبلغ: ${fmtJod(amountFils)} د.أ\nالأسبوع: ${week.week_start} → ${week.week_end}`
      : `🧾 Tip Advance Voucher\nStaff: ${emp.employee_name}\nAmount: ${fmtJod(amountFils)} JOD\nWeek: ${week.week_start} → ${week.week_end}`;
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
    }
  }

  function renderWeekSelectorBar(weeks, activeWeekId, fromCache, ar, callbacks) {
    const bar = el('div', 'tips-floor-topbar');
    const select = el('select', 'in tips-week-select');
    weeks.forEach((w) => {
      const opt = el('option', '', `${w.week_start} (${w.status})`);
      opt.value = w.id;
      if (w.id === activeWeekId) opt.selected = true;
      select.append(opt);
    });
    select.addEventListener('change', () => callbacks.onPickWeek(select.value));

    const pill = el('span', 'tips-provenance-pill ' + (fromCache ? 'cached' : 'live'));
    pill.textContent = fromCache ? (ar ? '🟡 مخزن' : '🟡 Cached') : (ar ? '🟢 مباشر' : '🟢 Live');

    const refBtn = el('button', 'btn ghost tiny', '🔄');
    refBtn.type = 'button';
    refBtn.title = ar ? 'تحديث' : 'Refresh';
    refBtn.addEventListener('click', callbacks.onRefresh);

    bar.append(select, pill, refBtn);
    return bar;
  }

  function renderFloorKpis(detail, ar, onOpenDailyTips) {
    const week = detail.week;
    const calc = detail.calculation || {};
    const wrap = el('div', 'tips-floor-summary');
    const isOpen = week.status === 'OPEN';

    const head = el('div', 'card tips-floor-week-banner');
    const left = el('div', '');
    const methodLabel = FOH.fmt && FOH.fmt.glossary
      ? FOH.fmt.glossary('distributionMethod', week.distribution_method || 'WEEKLY_POOL')
      : (week.distribution_method || 'WEEKLY_POOL');
    const statusLabel = FOH.fmt && FOH.fmt.glossary
      ? FOH.fmt.glossary('tipStatus', week.status || 'OPEN')
      : week.status;
    left.append(
      el('div', 'tips-floor-week-title', `${week.week_start} → ${week.week_end}`),
      el('div', 'muted tips-floor-week-sub', `${methodLabel} · ${ar ? 'المطبخ' : 'Kitchen'} ${((week.kitchen_pct_bp || 0) / 100).toFixed(0)}%`)
    );
    const right = el('div', 'tips-floor-actions');
    const badge = el('span', 'tips-status-badge ' + String(week.status || '').toLowerCase(), statusLabel);
    right.append(badge);
    if (isOpen) {
      const tipBtn = el('button', 'btn ok tiny', ar ? '💰 تبس اليوم' : '💰 Today Tips');
      tipBtn.type = 'button';
      tipBtn.addEventListener('click', onOpenDailyTips);
      right.append(tipBtn);
    }
    head.append(left, right);
    wrap.append(head);

    if (Array.isArray(calc.close_blockers) && calc.close_blockers.length) {
      const blk = el('div', 'tips-blocker-banner');
      blk.textContent = (ar ? '⚠️ ملاحظات قبل الإغلاق: ' : '⚠️ Close blockers: ') + calc.close_blockers.join(', ');
      wrap.append(blk);
    }

    const grid = el('div', 'tips-kpi-grid');
    grid.append(
      makeKpiTile(ar ? '💰 إجمالي التبس' : '💰 Total Pool', fmtJod(calc.total_tip_fils) + ' JOD', `💵 ${fmtJod(calc.total_cash_fils)} · 💳 ${fmtJod(calc.total_visa_fils)}`),
      makeKpiTile(ar ? '🍸 صافي الصالة (FOH)' : '🍸 FOH Net Pool', fmtJod(calc.foh_pool_fils) + ' JOD', `${ar ? 'مطبخ' : 'Kit'} ${fmtJod(calc.kitchen_fils)} · ${ar ? 'ستيوارد' : 'Stw'} ${fmtJod(calc.steward_fils)}`),
      makeKpiTile(ar ? '📦 رصيد الصندوق الحي' : '📦 Live Cash Box', fmtJod(calc.cash_box_live_balance_fils) + ' JOD', `${ar ? 'سلف' : 'Adv'} ${fmtJod(calc.total_advances_fils)}`, Number(calc.cash_box_live_balance_fils) < 0 ? 'warn' : ''),
      makeKpiTile(ar ? '🏦 المصروف للموظفين' : '🏦 Paid Out', fmtJod(calc.total_paid_net_fils) + ' JOD', `${(calc.employees || []).length} ${ar ? 'موظف' : 'staff'}`)
    );
    wrap.append(grid);
    return wrap;
  }

  function renderStaffCards(detail, ar, callbacks) {
    const week = detail.week;
    const isOpen = week.status === 'OPEN';
    const metaById = new Map((detail.employees || []).map((e) => [e.id, e]));
    const sec = el('div', 'tips-staff-list');
    sec.append(el('h4', 'tips-section-hdr', ar ? '👥 توزيع الموظفين والسلف الفورية' : '👥 Staff Distribution & Quick Advances'));

    const rows = (detail.calculation && detail.calculation.employees) || [];
    if (!rows.length) {
      sec.append(el('div', 'card muted tips-cloud-empty', ar ? 'لا يوجد موظفون مضافون لهذا الأسبوع.' : 'No staff members assigned to this week.'));
      return sec;
    }

    rows.forEach((emp) => {
      const snap = metaById.get(emp.week_employee_id) || {};
      const card = el('div', 'card tips-emp-card');
      const top = el('div', 'tips-emp-top');
      const identity = el('div', 'tips-emp-ident');
      const dot = el('span', 'tips-pos-dot');
      dot.style.backgroundColor = FOH.tipsCloudStore.sanitizeHexColor(snap.position_color_snapshot);
      identity.append(
        dot,
        el('strong', '', emp.employee_name || ''),
        el('span', 'muted tips-emp-pos', `${snap.position_name_snapshot || ''} · ${FOH.tipsCloudStore.formatBpMultiplier(emp.point_rate_bp)}`)
      );
      top.append(identity, el('span', 'tips-emp-days muted', `${emp.eligible_days}/${emp.worked_days}d`));

      const nums = el('div', 'tips-emp-nums');
      nums.append(
        el('span', '', `${ar ? 'الحصة' : 'Gross'}: ${fmtJod(emp.gross_tip_fils)}`),
        el('span', '', `${ar ? 'سلف' : 'Adv'}: ${fmtJod(emp.advances_fils)}`),
        el('strong', emp.is_deficit ? 'tips-deficit' : '', `${ar ? 'المتبقي' : 'Due'}: ${fmtJod(emp.balance_due_fils)} JOD`)
      );

      const actRow = el('div', 'tips-emp-actions');
      if (isOpen) {
        const advBtn = el('button', 'btn tiny ok', ar ? '+ سلفة كاش' : '+ Advance');
        advBtn.type = 'button';
        advBtn.addEventListener('click', () => callbacks.onOpenAdvance(emp));
        actRow.append(advBtn);
      }
      if (Number(emp.advances_fils) > 0) {
        const waBtn = el('button', 'btn tiny ghost', '💬');
        waBtn.type = 'button';
        waBtn.title = ar ? 'مشاركة عبر واتساب' : 'Share via WhatsApp';
        waBtn.addEventListener('click', () => shareCloudVoucher(week, emp, emp.advances_fils, ar));
        actRow.append(waBtn);
      }
      card.append(top, nums, actRow);
      sec.append(card);
    });
    return sec;
  }

  function renderAdvancesHistory(detail, ar, onVoid) {
    const active = (detail.advances || []).filter((a) => !a.voided_at);
    if (!active.length) return el('div', '');
    const nameById = new Map(((detail.calculation && detail.calculation.employees) || []).map((e) => [e.week_employee_id, e.employee_name]));
    const isOpen = detail.week && detail.week.status === 'OPEN';

    const sec = el('div', 'tips-advances-sec');
    sec.append(el('h4', 'tips-section-hdr', ar ? `💵 السلف المسجلة (${active.length})` : `💵 Recorded Advances (${active.length})`));
    active.slice(0, 12).forEach((adv) => {
      const row = el('div', 'card tips-adv-row');
      const left = el('div', '');
      left.append(
        el('strong', '', `${nameById.get(adv.week_employee_id) || 'Staff'} · ${fmtJod(adv.amount_fils)} JOD`),
        el('div', 'muted tips-adv-sub', `${adv.business_date || ''}${adv.note ? ' — ' + adv.note : ''}`)
      );
      row.append(left);
      if (isOpen) {
        const voidBtn = el('button', 'btn ghost tiny danger', ar ? 'إلغاء' : 'Void');
        voidBtn.type = 'button';
        voidBtn.addEventListener('click', () => onVoid(adv, voidBtn));
        row.append(voidBtn);
      }
      sec.append(row);
    });
    return sec;
  }

  function renderFloorQuickActionsBar(detail, ar, onOpenDailyTips, onOpenAdvance) {
    if (!detail || !detail.week || detail.week.status !== 'OPEN') return el('div', '');
    const bar = el('div', 'tips-mgr-quick-bar');
    const dailyBtn = el('button', 'btn primary tips-mgr-quick-btn', ar ? '💵 إدخال تبس اليوم (كاش + فيزا)' : '💵 Enter Daily Tips (Cash + Visa)');
    dailyBtn.type = 'button';
    dailyBtn.addEventListener('click', onOpenDailyTips);

    const rows = (detail.calculation && detail.calculation.employees) || [];
    const advBtn = el('button', 'btn tips-mgr-quick-btn', ar ? '💸 تسجيل سلفة لموظف' : '💸 Record Staff Advance');
    advBtn.type = 'button';
    advBtn.disabled = !rows.length;
    advBtn.addEventListener('click', () => {
      if (!FOH.modalPicker || !FOH.modalPicker.open || !rows.length) return;
      FOH.modalPicker.open({
        title: ar ? 'اختر الموظف لتسجيل سلفة' : 'Select Staff for Advance',
        icon: '💸',
        items: rows.map((e) => ({
          value: e.week_employee_id,
          label: e.employee_name || '',
          badge: `${ar ? 'المتبقي' : 'Due'}: ${fmtJod(e.balance_due_fils)} JOD`,
        })),
        onSelect: (wid) => {
          const emp = rows.find((e) => e.week_employee_id === wid);
          if (emp) onOpenAdvance(emp);
        },
      });
    });

    bar.append(dailyBtn, advBtn);
    return bar;
  }

  function createVoidHandler(weekId, ar, onWeekUpdated) {
    return async (adv, btn) => {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        const ok = window.confirm(ar ? `تأكيد إلغاء سلفة ${fmtJod(adv.amount_fils)} د.أ؟` : `Void advance of ${fmtJod(adv.amount_fils)} JOD?`);
        if (!ok) return;
      }
      const opKey = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' && crypto.randomUUID()) || ('void_' + adv.id + '_' + Date.now());
      btn.disabled = true;
      const res = await FOH.tipsCloudStore.voidCloudAdvance({
        weekId, advanceId: adv.id, reason: ar ? 'إلغاء من موبايل الصالة' : 'Voided from mobile floor view', idempotencyKey: opKey,
      });
      btn.disabled = false;
      if (res.ok && res.data) {
        if (FOH.edit && FOH.edit.toast) FOH.edit.toast(ar ? 'تم إلغاء السلفة' : 'Advance voided');
        onWeekUpdated(res.data);
      } else if (FOH.edit && FOH.edit.toast) {
        FOH.edit.toast((res.error && res.error.message) || 'Void failed');
      }
    };
  }

  function buildSettlementActionBtn(detail, ar, onWeekUpdated) {
    const wizard = FOH.tipsSettlementWizard;
    if (!wizard || !detail || !detail.week) return el('div', '');
    if (detail.week.status === 'OPEN') {
      const btn = el('button', 'btn primary', ar ? '⚖️ إقفال ونشر الأسبوع' : '⚖️ Close & Publish Week');
      btn.type = 'button';
      btn.addEventListener('click', () => wizard.openCloseWizard({ detail, onWeekUpdated }));
      return btn;
    }
    if (detail.week.status === 'CLOSED' && !detail.week.staff_published_at) {
      const btn = el('button', 'btn primary', ar ? '📢 نشر الأسبوع المغلق للموظفين' : '📢 Publish Closed Week');
      btn.type = 'button';
      btn.addEventListener('click', () => wizard.handlePublishClosedWeek({ detail, onWeekUpdated }));
      return btn;
    }
    return el('div', '');
  }

  function renderFloorPanel(container, opts) {
    const { bootstrap, detail, fromCache, onRefresh, onPickWeek, onWeekUpdated } = opts || {};
    const ar = isAr();
    container.replaceChildren();

    const weeks = (bootstrap && bootstrap.weeks) || [];
    if (!weeks.length) {
      const empty = el('div', 'card tips-cloud-empty');
      empty.append(
        el('h3', '', ar ? '📭 لا توجد أسابيع تبس مفتوحة' : '📭 No Tip Weeks Created Yet'),
        el('p', 'muted', ar ? 'ابدأ بإنشاء أسبوع التبس مباشرة من الموبايل أو سطح المكتب.' : 'Create your first tip week directly from mobile or desktop.')
      );
      if (FOH.tipsSettlementWizard && FOH.tipsSettlementWizard.openCreateWeekModal) {
        const crtBtn = el('button', 'btn primary', ar ? '+ إنشاء أسبوع تبس جديد' : '+ Create Tip Week');
        crtBtn.type = 'button';
        crtBtn.addEventListener('click', () => FOH.tipsSettlementWizard.openCreateWeekModal({ onCreated: (w) => onWeekUpdated(w) }));
        empty.append(crtBtn);
      }
      container.append(empty);
      return;
    }

    const activeId = (detail && detail.week && detail.week.id) || (weeks[0] && weeks[0].id);
    container.append(renderWeekSelectorBar(weeks, activeId, fromCache, ar, { onPickWeek, onRefresh }));
    if (!detail || !detail.week) {
      container.append(el('div', 'card muted tips-cloud-empty', ar ? '⚠️ تعذر تحميل تفاصيل الأسبوع.' : '⚠️ Could not load week details.'));
      return;
    }

    const todayDate = todayISO();
    const inWeek = detail.week.week_start <= todayDate && todayDate <= detail.week.week_end ? todayDate : detail.week.week_start;
    const openDailyModal = () => {
      const totals = resolveTodayTipsFils(detail, todayDate);
      FOH.tipsCloudModals.openCloudDailyTipModal({
        weekId: detail.week.id, entryDate: inWeek, currentCashFils: totals.cashFils, currentVisaFils: totals.visaFils, onSuccess: onWeekUpdated,
      });
    };
    const openAdvance = (emp) => {
      FOH.tipsCloudModals.openCloudAdvanceModal({
        weekId: detail.week.id, emp, employees: (detail.calculation && detail.calculation.employees) || [], defaultDate: inWeek, onSuccess: onWeekUpdated,
      });
    };

    container.append(
      renderFloorKpis(detail, ar, openDailyModal),
      buildSettlementActionBtn(detail, ar, onWeekUpdated),
      renderFloorQuickActionsBar(detail, ar, openDailyModal, openAdvance),
      renderStaffCards(detail, ar, { onOpenAdvance: openAdvance }),
      renderAdvancesHistory(detail, ar, createVoidHandler(detail.week.id, ar, onWeekUpdated)),
      el('div', 'muted tips-desktop-note', ar
        ? 'ℹ️ إعادة الفتح وصرف المغلفات وتعديل النسب تتم من تطبيق سطح المكتب OpsFlow Schedule.'
        : 'ℹ️ Reopening weeks, final payouts, and rate setup remain on OpsFlow Desktop.')
    );
  }

  FOH.tipsFloorView = {
    renderFloorPanel,
  };
})(window.FOH = window.FOH || {});

