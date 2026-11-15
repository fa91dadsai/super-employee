// foh-opening/js/domains/tips/tips-modal.js
// Cash Advance Voucher Modal, Manager Step-Up & Receipt Generator
(function (FOH) {
  'use strict';

  const { el } = FOH.view;

  function isAr() {
    return FOH.i18n ? FOH.i18n.lang === 'ar' : true;
  }

  function buildVoucherText(opts = {}) {
    const { emp, amountJOD, note, recordedBy, date, timeHM } = opts;
    const lines = [
      '🧾 *CEEN & OASIS | سند سلفة من التبس*',
      '━━━━━━━━━━━━━━━━━━━━━━━━',
      `👤 المستلم: ${emp.name} (${emp.role || 'Staff'})`,
      `💵 المبلغ: ${Number(amountJOD).toFixed(3)} JOD`,
      `📅 التاريخ: ${date} ${timeHM || ''}`,
      `📝 البيان: ${note || 'سلفة نقدية'}`,
      `✍️ اعتماد: ${recordedBy || 'Manager'}`,
      '━━━━━━━━━━━━━━━━━━━━━━━━',
      'يرجى الاحتفاظ بالسند لتوثيق التسوية الأسبوعية.',
    ];
    return lines.join('\n');
  }

  function shareVoucherWhatsApp(opts = {}) {
    const text = buildVoucherText(opts);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => { /* Clipboard fallback */ });
    }
    const url = 'https://wa.me/?text=' + encodeURIComponent(text);
    window.open(url, '_blank', 'noopener');
  }

  function renderQuickChips(inputEl) {
    const chipRow = el('div', '');
    chipRow.style.display = 'flex';
    chipRow.style.gap = '8px';
    chipRow.style.flexWrap = 'wrap';
    chipRow.style.marginTop = '6px';
    chipRow.style.marginBottom = '12px';

    [5, 10, 15, 20, 50].forEach((amt) => {
      const chip = el('button', 'btn small', amt + ' JOD');
      chip.type = 'button';
      chip.style.padding = '4px 10px';
      chip.style.minHeight = '32px';
      chip.addEventListener('click', () => { inputEl.value = String(amt); });
      chipRow.append(chip);
    });
    return chipRow;
  }

  function computeStaffSharesSnapshot(tipsDB) {
    if (!FOH.tipsCalc || !FOH.tipsCalc.calculateStaffShares) return {};
    return FOH.tipsCalc.calculateStaffShares({
      totalPoolJOD: tipsDB.totalPoolJOD ?? tipsDB.weeklyPoolJOD ?? 0,
      staff: tipsDB.staff || {},
    }).results || {};
  }

  function createAdvanceDialogContent(opts = {}) {
    const { state, overlay, onSaved, ar, recorder } = opts;
    const ui = FOH.tipsAdvanceUi;
    const dialog = el('div', 'modal-box');
    dialog.style.cssText = 'max-width:460px;width:92%;padding:14px 16px;';

    const title = el('h3', '', '💸 ' + (ar ? 'تسجيل سلفة نقدية من التبس' : 'Record Tip Advance'));
    const amtLabel = el('label', '', ar ? 'قيمة السلفة بالدينار (JOD):' : 'Advance Amount in JOD:');
    const amtInput = el('input', 'in');
    amtInput.type = 'number';
    amtInput.step = '0.5';
    amtInput.min = '0.5';
    amtInput.value = '10';

    const quickChips = renderQuickChips(amtInput);
    const noteLabel = el('label', '', ar ? 'البيان / ملاحظة السلفة:' : 'Reason / Note:');
    const noteInput = el('input', 'in');
    noteInput.value = ar ? 'سلفة نقدية' : 'Cash Advance';
    const reasonChips = ui.renderReasonChips(noteInput, ar);

    const impactBox = el('div', 'tips-balance-impact');
    const { btnRow, submitBtn } = createAdvanceActionButtons({ amtInput, noteInput, state, recorder, overlay, onSaved, ar });
    const updateImpact = () => {
      const res = state.staffKey ? state.shares[state.staffKey] : null;
      const availFils = res ? (Number.isFinite(res.netFils) ? res.netFils : ui.toFils(res.netJOD)) : 0;
      const amtFils = ui.toFils(amtInput.value);
      submitBtn.disabled = !state.staffKey || amtFils <= 0;
      ui.updateBalanceImpact(impactBox, {
        availFils,
        amtFils,
        recipientName: state.emp ? state.emp.name : '',
        recorderName: recorder,
        isAssigned: Boolean(state.staffKey && state.emp),
        ar,
      });
    };

    const recipientCtrl = ui.createRecipientBox({
      ar,
      onChange: () => {
        if (!FOH.modalPicker || !FOH.modalPicker.open) return;
        FOH.modalPicker.open({
          title: ar ? 'اختر الموظف المستلم للسلفة' : 'Select Advance Recipient',
          subtitle: ar ? 'اختر الموظف الذي ستُخصم السلفة من حساب تبسه' : 'Choose whose tip account receives this advance',
          icon: '👤',
          current: state.staffKey,
          items: Object.entries(state.tipsDB.staff || {}).map(([k, st]) => {
            const r = state.shares[k];
            const netNum = Number(r ? r.netJOD : 0) || 0;
            return { value: k, label: `${st.name} · ${st.role || 'Staff'}`, badge: `${ar ? 'متاح' : 'Net'}: ${netNum.toFixed(3)} JD` };
          }),
          onSelect: (k) => {
            state.staffKey = k;
            state.emp = state.tipsDB.staff[k] || null;
            recipientCtrl.setRecipient(state.emp && state.emp.name, state.emp && state.emp.role);
            updateImpact();
          },
        });
      },
    });
    recipientCtrl.setRecipient(state.emp && state.emp.name, state.emp && state.emp.role);

    amtInput.addEventListener('input', updateImpact);
    quickChips.querySelectorAll('button').forEach((b) => b.addEventListener('click', updateImpact));
    updateImpact();

    dialog.append(title, recipientCtrl.box, amtLabel, amtInput, quickChips, impactBox, noteLabel, noteInput, reasonChips, btnRow);
    return { dialog, amtInput };
  }

  function createAdvanceActionButtons(opts = {}) {
    const { amtInput, noteInput, state, recorder, overlay, onSaved, ar } = opts;
    const btnRow = el('div', '');
    btnRow.style.cssText = 'display:flex;gap:10px;margin-top:14px;';

    const cancelBtn = el('button', 'btn', ar ? 'إلغاء' : 'Cancel');
    cancelBtn.type = 'button';
    cancelBtn.style.flex = '1';
    cancelBtn.addEventListener('click', () => overlay.remove());

    const submitBtn = el('button', 'btn primary', ar ? '✓ تأكيد وحفظ السند' : '✓ Confirm & Save');
    submitBtn.type = 'button';
    submitBtn.style.flex = '1.5';
    submitBtn.addEventListener('click', () => {
      const amt = Number(amtInput.value);
      if (!state.staffKey || !Number.isFinite(amt) || amt <= 0) return;
      const note = noteInput.value.trim() || (ar ? 'سلفة نقدية' : 'Cash Advance');
      const entry = FOH.tipsStore.addAdvance({ staffKey: state.staffKey, amountJOD: amt, note, recordedBy: recorder });
      overlay.remove();
      if (FOH.edit && FOH.edit.toast) FOH.edit.toast(ar ? 'تم توثيق السلفة وسند القبض ✓' : 'Advance recorded ✓');
      if (onSaved) onSaved(entry);
    });

    btnRow.append(cancelBtn, submitBtn);
    return { btnRow, submitBtn };
  }

  function openTipAdvanceModal(opts = {}) {
    const { emp, staffKey, onSaved } = opts;
    const ar = isAr();
    const tipsDB = FOH.tipsStore.loadTipsData();
    const resolvedKey = staffKey && tipsDB.staff[staffKey] ? staffKey : '';
    const state = {
      staffKey: resolvedKey,
      emp: resolvedKey ? tipsDB.staff[resolvedKey] : emp || null,
      tipsDB,
      shares: computeStaffSharesSnapshot(tipsDB),
    };
    const sess = (FOH.sessionAuth && FOH.sessionAuth.getSession) ? FOH.sessionAuth.getSession() : ((FOH.auth && FOH.auth.getSession) ? FOH.auth.getSession() : null);
    const recorder = (sess && sess.displayName) || 'Supervisor';

    const overlay = el('div', 'modal-overlay');
    overlay.style.display = 'flex';
    overlay.style.zIndex = '10050';

    const { dialog, amtInput } = createAdvanceDialogContent({ state, overlay, onSaved, ar, recorder });
    overlay.append(dialog);
    document.body.append(overlay);
    amtInput.focus();
  }

  function openDailyTipsModal(opts = {}) {
    const { date, onSaved } = opts;
    const ar = isAr();
    const tipsDB = FOH.tipsStore.loadTipsData();
    let selectedDate = date || (FOH.time && FOH.time.businessDateISO ? FOH.time.businessDateISO() : new Date().toISOString().slice(0, 10));
    const sess = (FOH.sessionAuth && FOH.sessionAuth.getSession) ? FOH.sessionAuth.getSession() : null;
    const recorder = (sess && sess.displayName) || 'Manager';

    const overlay = el('div', 'modal-overlay');
    overlay.style.display = 'flex';
    overlay.style.zIndex = '9999';

    const dialog = el('div', 'modal-box');
    dialog.style.maxWidth = '460px';
    dialog.style.width = '92%';
    dialog.style.padding = '20px';

    const dateIn = el('input', 'in');
    dateIn.type = 'date';
    dateIn.value = selectedDate;

    const cashIn = el('input', 'in');
    cashIn.type = 'number';
    cashIn.step = '0.5';
    cashIn.min = '0';
    cashIn.inputMode = 'decimal';

    const visaIn = el('input', 'in');
    visaIn.type = 'number';
    visaIn.step = '0.5';
    visaIn.min = '0';
    visaIn.inputMode = 'decimal';

    const totalLine = el('div', 'setting-note');
    totalLine.style.fontWeight = '800';
    totalLine.style.marginTop = '8px';

    const refreshPreview = () => {
      const sum = (Number(cashIn.value) || 0) + (Number(visaIn.value) || 0);
      totalLine.textContent = (ar ? 'إجمالي تبس اليوم: ' : 'Daily Total: ') + sum.toFixed(3) + ' JOD';
    };
    const syncFieldsForDate = (d) => {
      const existing = (tipsDB.dailyEntries && tipsDB.dailyEntries[d]) || null;
      cashIn.value = existing ? String(existing.cashJOD) : '';
      visaIn.value = existing ? String(existing.visaJOD) : '';
      refreshPreview();
    };
    syncFieldsForDate(selectedDate);
    dateIn.addEventListener('change', () => syncFieldsForDate(dateIn.value || selectedDate));
    cashIn.addEventListener('input', refreshPreview);
    visaIn.addEventListener('input', refreshPreview);

    const grid = el('div', 'two');
    grid.style.marginTop = '10px';
    const cashLbl = el('label', '', ar ? '💵 كاش اليوم (JOD)' : '💵 Cash Tips (JOD)');
    cashLbl.append(cashIn);
    const visaLbl = el('label', '', ar ? '💳 فيزا اليوم (JOD)' : '💳 Visa Tips (JOD)');
    visaLbl.append(visaIn);
    grid.append(cashLbl, visaLbl);

    const btnRow = el('div', '');
    btnRow.style.display = 'flex';
    btnRow.style.gap = '10px';
    btnRow.style.marginTop = '16px';
    const cancelBtn = el('button', 'btn', ar ? 'إلغاء' : 'Cancel');
    cancelBtn.type = 'button';
    cancelBtn.style.flex = '1';
    cancelBtn.addEventListener('click', () => overlay.remove());

    const saveBtn = el('button', 'btn primary', ar ? '✓ حفظ تبس اليوم' : '✓ Save Daily Tips');
    saveBtn.type = 'button';
    saveBtn.style.flex = '1.5';
    saveBtn.addEventListener('click', () => {
      const saved = FOH.tipsStore.recordDailyTips({
        date: dateIn.value || selectedDate,
        cashJOD: Number(cashIn.value) || 0,
        visaJOD: Number(visaIn.value) || 0,
        recordedBy: recorder,
      });
      overlay.remove();
      if (FOH.edit && FOH.edit.toast) {
        FOH.edit.toast(ar ? `تم حفظ تبس اليوم (${saved.totalJOD.toFixed(3)} JOD) ✓` : `Daily tips saved (${saved.totalJOD.toFixed(3)} JOD) ✓`);
      }
      if (onSaved) onSaved(saved);
    });
    btnRow.append(cancelBtn, saveBtn);

    const dateLbl = el('label', '', ar ? '📅 تاريخ اليوم:' : '📅 Business Date:');
    dateLbl.append(dateIn);
    dialog.append(
      el('h3', '', ar ? '💵 إدخال تبس اليوم (كاش + فيزا)' : '💵 Enter Daily Tips (Cash + Visa)'),
      el('p', 'setting-note', ar ? 'أدخل مبالغ الكاش والفيزا لهذا اليوم وسيتم احتساب المجموع في صندوق الأسبوع تلقائياً.' : 'Enter Cash & Visa tips for the day; weekly tip pool recalculates automatically.'),
      dateLbl, grid, totalLine, btnRow
    );
    overlay.append(dialog);
    document.body.append(overlay);
    cashIn.focus();
  }

  function openQuickAdvanceStaffPicker(opts = {}) {
    const { onSaved } = opts;
    const ar = isAr();
    const tipsDB = FOH.tipsStore.loadTipsData();
    const staffEntries = Object.entries(tipsDB.staff || {});
    if (!staffEntries.length || !FOH.modalPicker || !FOH.modalPicker.open) return;
    const shares = computeStaffSharesSnapshot(tipsDB);

    FOH.modalPicker.open({
      title: ar ? 'اختر الموظف لتسجيل سلفة' : 'Select Staff for Advance',
      subtitle: ar ? 'اختر الموظف الذي ستُحوَّل السلفة إلى حساب تبسه' : 'Choose the employee whose tip account receives the advance',
      icon: '💸',
      items: staffEntries.map(([key, st]) => {
        const res = shares[key];
        const net = Number(res ? res.netJOD : 0) || 0;
        const adv = Number(res ? res.withdrawnJOD : 0) || 0;
        return {
          value: key,
          label: `${st.name} · ${st.role || 'Staff'}`,
          subtitle: `${ar ? 'مسحوب سابقاً' : 'Withdrawn'}: ${adv.toFixed(3)} JOD`,
          badge: `${ar ? 'متاح' : 'Net'}: ${net.toFixed(3)} JD`,
        };
      }),
      onSelect: (staffKey) => {
        const chosen = tipsDB.staff[staffKey];
        if (chosen) openTipAdvanceModal({ emp: chosen, staffKey, onSaved });
      },
    });
  }

  function renderQuickActionsBar({ ar, onRefresh }) {
    const bar = el('div', 'tips-mgr-quick-bar');
    const dailyBtn = el('button', 'btn primary tips-mgr-quick-btn', ar ? '💵 إدخال تبس اليوم (كاش + فيزا)' : '💵 Enter Daily Tips (Cash + Visa)');
    dailyBtn.type = 'button';
    dailyBtn.addEventListener('click', () => openDailyTipsModal({ onSaved: onRefresh }));
    const advBtn = el('button', 'btn tips-mgr-quick-btn', ar ? '💸 تسجيل سلفة لموظف' : '💸 Record Staff Advance');
    advBtn.type = 'button';
    advBtn.addEventListener('click', () => openQuickAdvanceStaffPicker({ onSaved: onRefresh }));
    bar.append(dailyBtn, advBtn);
    return bar;
  }

  FOH.tipsModal = {
    buildVoucherText,
    shareVoucherWhatsApp,
    openTipAdvanceModal,
    openDailyTipsModal,
    openQuickAdvanceStaffPicker,
    renderQuickActionsBar,
  };
})(window.FOH = window.FOH || {});
