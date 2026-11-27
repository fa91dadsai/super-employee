// foh-opening/js/domains/tips/tips-advance-ui.js
// Shared High-Contrast Reason Chips, Recipient Transfer Banner & Fils Impact UI
(function (FOH) {
  'use strict';

  const { el } = FOH.view;

  function toFils(jod) {
    if (FOH.tipsCalc && FOH.tipsCalc.toFils) return FOH.tipsCalc.toFils(jod);
    return Math.round((Number(jod) || 0) * 1000);
  }

  function formatJod(fils) {
    if (FOH.tipsCalc && FOH.tipsCalc.formatJod) return FOH.tipsCalc.formatJod(fils);
    return (Number(fils || 0) / 1000).toFixed(3);
  }

  function renderReasonChips(inputEl, ar) {
    const reasons = ar
      ? ['سلفة نقدية', 'مواصلات', 'طوارئ', 'سحبة من التبس']
      : ['Cash Advance', 'Transport', 'Emergency', 'Tip Draw'];
    const row = el('div', '');
    row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 12px;';

    const syncActive = () => {
      const cur = (inputEl.value || '').trim();
      row.querySelectorAll('.tips-reason-chip').forEach((btn) => {
        btn.classList.toggle('is-on', btn.textContent === cur);
      });
    };

    reasons.forEach((r) => {
      const b = el('button', 'tips-reason-chip', r);
      b.type = 'button';
      b.addEventListener('click', () => { inputEl.value = r; syncActive(); });
      row.append(b);
    });
    inputEl.addEventListener('input', syncActive);
    syncActive();
    return row;
  }

  function createRecipientBox({ ar, onChange }) {
    const box = el('div', 'tips-recipient-box');
    const meta = el('div', 'tips-recipient-meta');
    const lbl = el('div', 'lbl', ar ? '👤 تُحوَّل السلفة إلى حساب الموظف:' : '👤 Transfer Advance To Account:');
    const val = el('div', 'val');
    const changeBtn = el('button', 'btn btn-sm', '🔄 ' + (ar ? 'تغيير الموظف' : 'Change'));
    changeBtn.type = 'button';
    if (onChange) changeBtn.addEventListener('click', onChange);
    meta.append(lbl, val);
    box.append(meta, changeBtn);

    const setRecipient = (name, role) => {
      const assigned = Boolean(name);
      box.classList.toggle('is-unassigned', !assigned);
      val.textContent = assigned
        ? `${name}${role ? ' · ' + role : ''}`
        : (ar ? '⚠️ اختر الموظف المستلم أولاً' : '⚠️ Select recipient employee first');
    };
    return { box, setRecipient, changeBtn };
  }

  function updateBalanceImpact(impactBox, opts = {}) {
    const { availFils = 0, amtFils = 0, recipientName = '', recorderName = '', isAssigned = false, ar = true } = opts;
    impactBox.textContent = '';
    if (!isAssigned) {
      impactBox.className = 'tips-balance-impact is-deficit';
      impactBox.textContent = ar ? '⚠️ يجب تحديد الموظف المستلم أولاً لحساب الرصيد.' : '⚠️ Select a recipient employee first.';
      return;
    }
    const afterFils = availFils - amtFils;
    const isDeficit = afterFils < 0;
    impactBox.className = 'tips-balance-impact' + (isDeficit ? ' is-deficit' : '');

    const line1 = el('div', '');
    line1.style.fontWeight = '700';
    line1.textContent = ar
      ? `الرصيد المتاح: ${formatJod(availFils)} JOD ← المتبقي بعد السلفة: ${formatJod(afterFils)} JOD`
      : `Available: ${formatJod(availFils)} JOD → Remaining After: ${formatJod(afterFils)} JOD`;

    const line2 = el('div', 'setting-note', ar
      ? `✍️ مسجِّل العملية: ${recorderName} · تُخصم من حساب: ${recipientName}`
      : `✍️ Recorded by: ${recorderName} · Debited from: ${recipientName}`);
    impactBox.append(line1, line2);

    if (isDeficit) {
      impactBox.append(el('div', '', ar ? '🚨 تنبيه: السلفة تتجاوز الرصيد المتاح (عجز).' : '🚨 Alert: Advance exceeds available net balance (deficit).'));
    }
  }

  function renderTeamBalanceRow({ key, emp, res, ar, onSelect, onAdvance }) {
    const row = el('div', 'tips-team-row');
    const left = el('div', '');
    left.style.cssText = 'min-width:0;flex:1;cursor:pointer;';
    const title = el('div', '');
    title.style.fontWeight = '700';
    title.textContent = `${emp.name} (${emp.role || 'Staff'})`;
    const sub = el('div', 'setting-note');
    sub.textContent = ar
      ? `إجمالي: ${Number(res.grossJOD || 0).toFixed(2)} · مسحوب: ${Number(res.withdrawnJOD || 0).toFixed(2)} · المتاح: ${Number(res.netJOD || 0).toFixed(2)} JOD`
      : `Gross: ${Number(res.grossJOD || 0).toFixed(2)} · Adv: ${Number(res.withdrawnJOD || 0).toFixed(2)} · Net: ${Number(res.netJOD || 0).toFixed(2)} JOD`;
    left.append(title, sub);
    left.addEventListener('click', () => { if (onSelect) onSelect(key); });

    const advBtn = el('button', 'btn btn-sm primary', '💸 ' + (ar ? 'سلفة' : 'Adv'));
    advBtn.type = 'button';
    advBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onAdvance) onAdvance(key, emp);
    });
    row.append(left, advBtn);
    return row;
  }

  function renderHatTabs({ activeHat, ar, onChange }) {
    const tabs = el('div', 'tips-hat-tabs');
    const defs = [
      { id: 'team', label: ar ? '👑 إدارة التبس والفريق' : '👑 Team Tips & Admin' },
      { id: 'personal', label: ar ? '👤 ملفي الشخصي (كموظف)' : '👤 My Employee File' },
    ];
    defs.forEach((d) => {
      const btn = el('button', 'tips-hat-tab' + (activeHat === d.id ? ' is-active' : ''), d.label);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', activeHat === d.id ? 'true' : 'false');
      btn.addEventListener('click', () => { if (onChange) onChange(d.id); });
      tabs.append(btn);
    });
    return tabs;
  }

  function renderTeamBalancesCard({ entries, results, ar, onSelect, onAdvance }) {
    const card = el('section', 'card');
    card.style.padding = '14px 16px';
    card.append(el('h3', '', ar ? '👥 أرصدة الفريق وسُلف الموظفين' : '👥 Team Balances & Staff Advances'));
    if (!entries.length) {
      card.append(el('p', 'empty', ar ? 'لا يوجد موظفون في كشف الأسبوع.' : 'No employees in this week.'));
      return card;
    }
    entries.forEach(([key, emp]) => {
      const res = results[key] || { grossJOD: 0, withdrawnJOD: 0, netJOD: 0 };
      card.append(renderTeamBalanceRow({ key, emp, res, ar, onSelect, onAdvance }));
    });
    return card;
  }

  FOH.tipsAdvanceUi = {
    toFils,
    formatJod,
    renderReasonChips,
    createRecipientBox,
    updateBalanceImpact,
    renderTeamBalanceRow,
    renderHatTabs,
    renderTeamBalancesCard,
  };
})(window.FOH = window.FOH || {});
