// foh-opening/js/domains/tips/tips-cloud-modals.js
// Accessible Cloud Modals for Floor Cash Advances & Daily Tip Totals
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : false);
  const newOpKey = () => (
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' && crypto.randomUUID()) ||
    'tm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10)
  );

  function fmtJod(fils) {
    return FOH.tipsCloudStore && FOH.tipsCloudStore.formatSignedJod
      ? FOH.tipsCloudStore.formatSignedJod(fils)
      : (Number(fils || 0) / 1000).toFixed(3);
  }

  function createDialogShell(titleText) {
    const dlg = el('dialog', 'sheet tips-cloud-dialog');
    const card = el('div', 'sheet-card tips-cloud-modal-card');
    const head = el('div', 'sheet-head');
    head.append(el('h3', '', titleText));
    const closeBtn = el('button', 'btn ghost tiny', '✕');
    closeBtn.type = 'button';
    head.append(closeBtn);
    card.append(head);
    dlg.append(card);

    const teardown = () => {
      try { if (dlg.open && typeof dlg.close === 'function') dlg.close(); } catch { /* Dialog close fallback */ }
      dlg.remove();
    };
    closeBtn.addEventListener('click', teardown);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) teardown(); });
    document.body.append(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
    return { dlg, card, teardown };
  }

  function buildErrorBanner() {
    const box = el('div', 'tips-cloud-err', '');
    box.hidden = true;
    return {
      el: box,
      show: (msg) => { box.textContent = msg; box.hidden = false; },
      clear: () => { box.textContent = ''; box.hidden = true; },
    };
  }

  function openCloudAdvanceModal(opts) {
    const { weekId, emp, employees = [], defaultDate, onSuccess } = opts || {};
    if (!weekId || (!emp && !employees.length) || !FOH.tipsCloudStore) return;
    const ar = isAr();
    const ui = FOH.tipsAdvanceUi;
    const { card, teardown } = createDialogShell(ar ? '💵 تسجيل سلفة كاش' : '💵 Record Cash Advance');
    const idempotencyKey = newOpKey();
    let currentEmp = emp || null;
    const sess = (FOH.sessionAuth && FOH.sessionAuth.getSession) ? FOH.sessionAuth.getSession() : ((FOH.auth && FOH.auth.getSession) ? FOH.auth.getSession() : null);
    const recorderName = (sess && sess.displayName) || 'Supervisor';

    const chipsRow = el('div', 'tips-chip-row');
    const amtIn = el('input', 'in tips-amt-input');
    amtIn.type = 'number';
    amtIn.step = '0.5';
    amtIn.min = '0.001';
    amtIn.inputMode = 'decimal';
    amtIn.placeholder = ar ? 'المبلغ بالدينار (مثال 10.000)' : 'Amount in JOD (e.g. 10.000)';

    const noteIn = el('input', 'in');
    noteIn.type = 'text';
    noteIn.maxLength = 500;
    noteIn.placeholder = ar ? 'ملاحظة اختيارية (سبب السلفة)...' : 'Optional note...';
    const reasonChips = ui.renderReasonChips(noteIn, ar);

    const impactBox = el('div', 'tips-balance-impact');
    const errBox = buildErrorBanner();
    const submitBtn = el('button', 'btn ok tips-submit-btn', ar ? '✅ تأكيد السلفة' : '✅ Confirm Advance');
    submitBtn.type = 'button';

    const syncImpact = () => {
      const amtFils = ui.toFils(amtIn.value);
      submitBtn.disabled = !currentEmp || amtFils <= 0;
      ui.updateBalanceImpact(impactBox, {
        availFils: currentEmp ? Number(currentEmp.balance_due_fils || 0) : 0,
        amtFils,
        recipientName: currentEmp ? (currentEmp.employee_name || '') : '',
        recorderName,
        isAssigned: Boolean(currentEmp),
        ar,
      });
    };

    const staffList = employees.length ? employees : (emp ? [emp] : []);
    const recipientCtrl = ui.createRecipientBox({
      ar,
      onChange: () => {
        if (!FOH.modalPicker || !FOH.modalPicker.open || !staffList.length) return;
        FOH.modalPicker.open({
          title: ar ? 'اختر الموظف المستلم للسلفة' : 'Select Advance Recipient',
          subtitle: ar ? 'اختر الموظف الذي ستُحوَّل السلفة إلى حساب تبسه' : 'Choose whose tip account receives this advance',
          icon: '👤',
          current: currentEmp && currentEmp.week_employee_id,
          items: staffList.map((e) => ({
            value: e.week_employee_id,
            label: e.employee_name || '',
            badge: `${ar ? 'المتبقي' : 'Due'}: ${fmtJod(e.balance_due_fils)} JOD`,
          })),
          onSelect: (wid) => {
            currentEmp = staffList.find((e) => e.week_employee_id === wid) || null;
            recipientCtrl.setRecipient(currentEmp && currentEmp.employee_name, currentEmp && (currentEmp.role || currentEmp.position_name || ''));
            syncImpact();
          },
        });
      },
    });
    recipientCtrl.setRecipient(currentEmp && currentEmp.employee_name, currentEmp && (currentEmp.role || currentEmp.position_name || ''));

    [5, 10, 20, 50].forEach((val) => {
      const chip = el('button', 'btn ghost tiny tips-amt-chip', val + ' JOD');
      chip.type = 'button';
      chip.addEventListener('click', () => { amtIn.value = String(val); syncImpact(); });
      chipsRow.append(chip);
    });
    amtIn.addEventListener('input', syncImpact);
    syncImpact();

    let inFlight = false;
    submitBtn.addEventListener('click', async () => {
      if (inFlight || !currentEmp) return;
      errBox.clear();
      const amountFils = ui.toFils(amtIn.value);
      if (amountFils <= 0) {
        errBox.show(ar ? 'أدخل مبلغاً أكبر من صفر.' : 'Enter an amount greater than zero.');
        return;
      }
      inFlight = true;
      submitBtn.disabled = true;
      submitBtn.textContent = ar ? '⏳ جاري الحفظ...' : '⏳ Saving...';
      const res = await FOH.tipsCloudStore.addCloudAdvance({
        weekId,
        weekEmployeeId: currentEmp.week_employee_id,
        amountFils,
        businessDate: defaultDate,
        note: noteIn.value,
        idempotencyKey,
      });
      inFlight = false;
      submitBtn.textContent = ar ? '✅ تأكيد السلفة' : '✅ Confirm Advance';
      syncImpact();
      if (res.ok) {
        teardown();
        if (FOH.edit && FOH.edit.toast) {
          FOH.edit.toast(ar ? `تم تسجيل سلفة ${fmtJod(amountFils)} د.أ` : `Recorded ${fmtJod(amountFils)} JOD advance`);
        }
        if (typeof onSuccess === 'function') onSuccess(res.data, amountFils);
        return;
      }
      const code = res.error && res.error.code;
      errBox.show((res.error && res.error.message) || (code || 'Request failed'));
    });

    card.append(recipientCtrl.box, chipsRow, amtIn, impactBox, noteIn, reasonChips, errBox.el, submitBtn);
  }

  function openCloudDailyTipModal(opts) {
    const { weekId, entryDate, currentCashFils, currentVisaFils, onSuccess } = opts || {};
    if (!weekId || !entryDate || !FOH.tipsCloudStore) return;
    const ar = isAr();
    const { card, teardown } = createDialogShell(ar ? '💰 إدخال تبس اليوم (كاش + فيزا)' : '💰 Daily Tips (Cash + Visa)');

    const hint = el(
      'div',
      'tips-modal-warn',
      ar
        ? `تعديل إجمالي (${entryDate}) يحدّث قيمة الكاش والفيزا المسجلة لليوم مباشرة.`
        : `Updates Cash & Visa daily tip totals for ${entryDate}.`
    );

    const cashLbl = el('label', '', ar ? '💵 كاش اليوم (JOD)' : '💵 Cash (JOD)');
    const cashIn = el('input', 'in tips-amt-input');
    cashIn.type = 'number';
    cashIn.step = '0.001';
    cashIn.min = '0';
    cashIn.inputMode = 'decimal';
    cashIn.value = currentCashFils > 0 ? (currentCashFils / 1000).toFixed(3) : '0.000';
    cashLbl.append(cashIn);

    const visaLbl = el('label', '', ar ? '💳 فيزا اليوم (JOD)' : '💳 Visa (JOD)');
    const visaIn = el('input', 'in tips-amt-input');
    visaIn.type = 'number';
    visaIn.step = '0.001';
    visaIn.min = '0';
    visaIn.inputMode = 'decimal';
    visaIn.value = currentVisaFils > 0 ? (currentVisaFils / 1000).toFixed(3) : '0.000';
    visaLbl.append(visaIn);

    const errBox = buildErrorBanner();
    const submitBtn = el('button', 'btn ok tips-submit-btn', ar ? '💾 حفظ الكاش والفيزا' : '💾 Save Cash & Visa');
    submitBtn.type = 'button';
    let inFlight = false;

    submitBtn.addEventListener('click', async () => {
      if (inFlight) return;
      errBox.clear();
      const cashFils = FOH.tipsCalc.toFils(cashIn.value || '0');
      const visaFils = FOH.tipsCalc.toFils(visaIn.value || '0');
      if (cashFils < 0 || visaFils < 0) {
        errBox.show(ar ? 'المبلغ يجب أن يكون صفراً أو أكبر.' : 'Amounts must be 0 or greater.');
        return;
      }
      inFlight = true;
      submitBtn.disabled = true;
      let lastData = null;
      const resCash = await FOH.tipsCloudStore.upsertCloudDailyTip({
        weekId, entryDate, paymentType: 'CASH', amountFils: cashFils, idempotencyKey: newOpKey(),
      });
      if (!resCash.ok) {
        inFlight = false;
        submitBtn.disabled = false;
        errBox.show((resCash.error && resCash.error.message) || 'Failed to save Cash tip');
        return;
      }
      lastData = resCash.data;
      const resVisa = await FOH.tipsCloudStore.upsertCloudDailyTip({
        weekId, entryDate, paymentType: 'VISA', amountFils: visaFils, idempotencyKey: newOpKey(),
      });
      inFlight = false;
      submitBtn.disabled = false;
      if (resVisa.ok) {
        teardown();
        if (FOH.edit && FOH.edit.toast) FOH.edit.toast(ar ? 'تم حفظ تبس اليوم (كاش + فيزا) ✓' : 'Daily Cash & Visa tips saved ✓');
        if (typeof onSuccess === 'function') onSuccess(resVisa.data || lastData);
        return;
      }
      errBox.show((resVisa.error && resVisa.error.message) || 'Failed to save Visa tip');
    });

    card.append(hint, cashLbl, visaLbl, errBox.el, submitBtn);
  }

  FOH.tipsCloudModals = {
    openCloudAdvanceModal,
    openCloudDailyTipModal,
  };
})(window.FOH = window.FOH || {});

