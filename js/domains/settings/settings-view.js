// foh-opening/js/domains/settings/settings-view.js
// Manager Branch Settings: Identity, Warehouse WhatsApp Phone, Checklist Lock & Tip Visibility.
(function (FOH) {
  'use strict';

  const S = FOH.state;
  const { el } = FOH.view;
  const isAr = () => FOH.i18n.lang === 'ar';
  const getSession = () => (FOH.sessionAuth ? FOH.sessionAuth.getSession() : null);
  const loadGov = () => (FOH.gov ? FOH.gov.loadGov() : {});
  const saveGov = (g) => { if (FOH.gov) FOH.gov.saveGov(g); };
  const ensureStaffHealthAndPerms = () => { if (FOH.gov) FOH.gov.ensureStaffHealthAndPerms(); };

  function renderBrandAndTenantCard(gov, ar) {
    const sess = getSession() || {};
    const tenantName = sess.tenantName || gov.restaurantName || '—';
    const branchName = sess.branchName || gov.branchName || '—';
    const brandCard = el('section', 'card');
    brandCard.style.padding = '16px';
    brandCard.append(el('h3', '', '🍽 ' + (ar ? 'هوية الفرع والمنشأة' : 'Branch & Tenant Identity')));

    const infoBox = el('div', 'enterprise-tenant-box');
    infoBox.innerHTML =
      '<div class="etb-grid">' +
      '<div><small>' + (ar ? 'المنشأة:' : 'Tenant:') + '</small> <b>' + FOH.escapeHtml(tenantName) + '</b></div>' +
      '<div><small>' + (ar ? 'الفرع النشط:' : 'Active Branch:') + '</small> <b>' + FOH.escapeHtml(branchName) + '</b></div>' +
      '</div>';
    brandCard.append(infoBox);

    const prefToggle = el('label', 'tog');
    prefToggle.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:10px 0;margin-top:10px;border-top:1px solid var(--line);';
    prefToggle.innerHTML = '<span><b>🔤 ' + (ar ? 'اعتماد الاسم المختصر بالواجهة' : 'Prefer Concise Brand Name') + '</b></span>';
    const prefCb = el('input', 'sw');
    prefCb.type = 'checkbox';
    prefCb.checked = gov.preferEnglishBrand !== false;
    prefToggle.append(prefCb);
    brandCard.append(prefToggle);

    const bRow = el('div', 'two');
    const enLbl = el('label', '', ar ? 'اسم العرض (إنجليزي)' : 'Display Name (EN)');
    const enIn = el('input', 'in');
    enIn.value = gov.restaurantName || tenantName;
    enLbl.append(enIn);
    const arLbl = el('label', '', ar ? 'اسم العرض (عربي)' : 'Display Name (AR)');
    const arIn = el('input', 'in');
    arIn.value = gov.restaurantNameAr || tenantName;
    arLbl.append(arIn);
    bRow.append(enLbl, arLbl);

    const saveBtn = el('button', 'btn primary', ar ? '💾 حفظ هوية العرض' : '💾 Save Display Identity');
    saveBtn.type = 'button';
    saveBtn.style.cssText = 'margin-top:10px;width:100%;';
    saveBtn.addEventListener('click', () => {
      gov.restaurantName = enIn.value.trim() || tenantName;
      gov.restaurantNameAr = arIn.value.trim() || gov.restaurantName;
      gov.preferEnglishBrand = prefCb.checked;
      saveGov(gov);
      FOH.edit.toast(ar ? 'تم حفظ الهوية ✓' : 'Identity saved ✓');
      FOH.app.render();
    });
    brandCard.append(bRow, saveBtn);
    return brandCard;
  }

  function renderWarehousePhoneCard(ar) {
    const card = el('section', 'card');
    card.style.padding = '16px';
    card.append(
      el('h3', '', '📦 ' + (ar ? 'رقم واتساب المستودع للطلبيات المباشرة' : 'Warehouse WhatsApp Phone')),
      el('p', 'setting-note', ar
        ? 'أدخل رقم واتساب المستودع المعتمد بالصيغة الدولية (مثال +96279xxxxxxx) لتوجيه الطلبيات مباشرة.'
        : 'Optional international phone (e.g. +96279xxxxxxx) for direct warehouse order dispatches.')
    );
    const settings = (S.tpl && S.tpl.settings) || {};
    const lbl = el('label', '', ar ? 'رقم واتساب المستودع:' : 'Warehouse WhatsApp:');
    const inp = el('input', 'in');
    inp.id = 'warehousePhoneInput';
    inp.type = 'tel';
    inp.dir = 'ltr';
    inp.placeholder = '+962790000000';
    inp.value = settings.warehouse_whatsapp_phone || '';
    lbl.append(inp);

    const saveBtn = el('button', 'btn primary', ar ? '💾 حفظ رقم المستودع' : '💾 Save Warehouse Phone');
    saveBtn.type = 'button';
    saveBtn.style.cssText = 'margin-top:10px;width:100%;';
    saveBtn.addEventListener('click', () => {
      const clean = inp.value.trim();
      if (clean && !/^\+?[0-9]{7,20}$/.test(clean)) {
        FOH.edit.toast(ar ? 'يرجى إدخال رقم دولي صحيح (7–20 رقماً).' : 'Enter a valid phone number (7–20 digits).');
        return;
      }
      S.tpl.settings = Object.assign({}, S.tpl.settings || {}, { warehouse_whatsapp_phone: clean || null });
      if (FOH.store && FOH.store.saveTemplate) FOH.store.saveTemplate(S.tpl);
      if (FOH.cloudSync && FOH.cloudSync.apiCall) {
        FOH.cloudSync.apiCall('POST', '/v1/foh-opening/template', {
          sections: S.tpl.sections || [], tasks: S.tpl.tasks || [], roles: S.tpl.roles || [], settings: S.tpl.settings,
        });
      }
      FOH.edit.toast(ar ? 'تم حفظ رقم واتساب المستودع ✓' : 'Warehouse phone saved ✓');
    });
    card.append(lbl, saveBtn);
    return card;
  }

  function renderChecklistLockCard(gov, ar) {
    const permCard = el('section', 'card');
    permCard.style.padding = '16px';
    permCard.append(
      el('h3', '', '🔐 ' + (ar ? 'قفل الشيك ليست وتحديد صلاحية التعديل' : 'Checklist Lock & Edit Permissions')),
      el('p', 'setting-note', ar ? 'تحكّم بقفل الشيك ليست ومن يستطيع تعديل البنود.' : 'Lock the checklist globally or allow specific staff editors.')
    );
    const lockRow = el('label', 'tog');
    lockRow.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:10px 0;';
    lockRow.innerHTML = '<b>🔒 ' + (ar ? 'قفل الـ Checklist بالكامل' : 'Lock Checklist Globally') + '</b>';
    const lockCb = el('input', 'sw');
    lockCb.type = 'checkbox';
    lockCb.checked = !!gov.checklistLocked;
    lockCb.addEventListener('change', () => {
      gov.checklistLocked = lockCb.checked;
      if (gov.checklistLocked) S.editing = false;
      saveGov(gov);
      FOH.app.render();
    });
    lockRow.append(lockCb);
    permCard.append(lockRow);

    (S.tpl.staff || []).forEach((p) => {
      const r = el('label', 'tog');
      r.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid var(--line);';
      const roleObj = (S.tpl.roles || []).find((x) => x.id === p.role);
      r.innerHTML = '<span>👤 <b>' + FOH.escapeHtml(p.name) + '</b> <small style="color:var(--ink2);">(' + FOH.escapeHtml(roleObj ? roleObj.name : 'Staff') + ')</small></span>';
      const cb = el('input', 'sw');
      cb.type = 'checkbox';
      cb.checked = !!p.canEditChecklist;
      cb.addEventListener('change', () => {
        p.canEditChecklist = cb.checked;
        const uname = (p.name || '').toLowerCase().split(' ')[0];
        if (cb.checked && !gov.editorUsernames.includes(uname)) gov.editorUsernames.push(uname);
        if (!cb.checked) gov.editorUsernames = gov.editorUsernames.filter((u) => u !== uname);
        saveGov(gov);
        FOH.store.saveTemplate(S.tpl);
        FOH.edit.toast(ar ? 'تم تحديث الصلاحية ✓' : 'Edit permission updated ✓');
        FOH.app.render();
      });
      r.append(cb);
      permCard.append(r);
    });
    return permCard;
  }

  function renderTipsVisibilityCard(gov, ar) {
    const tipsCfgCard = el('section', 'card');
    tipsCfgCard.style.padding = '16px';
    tipsCfgCard.append(
      el('h3', '', '💰 ' + (ar ? 'تحكم المدير بظهور تفاصيل التبس للموظفين' : 'Tip Manager Visibility Controls')),
      el('p', 'setting-note', ar ? 'حدد ما يظهر للموظف في محفظة التبس:' : 'Configure employee visibility in Tip Manager:')
    );
    const visOptions = [
      ['enabledForStaff', ar ? 'تفعيل قسم التبس للموظفين' : 'Enable Tips section for staff'],
      ['showPoints', ar ? 'إظهار نقاط التبس' : 'Show employee tip points'],
      ['showWorkedDays', ar ? 'إظهار أيام العمل' : 'Show worked days'],
      ['showGrossShare', ar ? 'إظهار الحصة الإجمالية' : 'Show gross share'],
      ['showWithdrawals', ar ? 'إظهار السلف المسحوبة' : 'Show advances'],
      ['showNetRemaining', ar ? 'إظهار صافي المستحق' : 'Show net payout'],
      ['showTotalPool', ar ? 'إظهار إجمالي صندوق التبس' : 'Show total tip pool'],
    ];
    visOptions.forEach(([key, label]) => {
      const r = el('label', 'tog');
      r.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid var(--line);';
      r.append(el('span', '', label));
      const cb = el('input', 'sw');
      cb.type = 'checkbox';
      cb.checked = !!gov.tipsVisibility[key];
      cb.addEventListener('change', () => {
        gov.tipsVisibility[key] = cb.checked;
        saveGov(gov);
        FOH.edit.toast(ar ? 'تم حفظ إعدادات التبس ✓' : 'Tip visibility saved ✓');
      });
      r.append(cb);
      tipsCfgCard.append(r);
    });
    return tipsCfgCard;
  }

  function secureRenderSettingsView(root) {
    if (!root) return;
    const sess = getSession();
    const ar = isAr();
    if (!sess || !sess.isManager) {
      root.replaceChildren();
      const card = el('section', 'card');
      card.style.cssText = 'padding:32px 16px;text-align:center;';
      card.innerHTML = '<div style="font-size:2.5rem;margin-bottom:12px;">🔒</div><h3>' +
        (ar ? 'إعدادات الفرع مخصصة للمدير فقط' : 'Manager Settings Only') + '</h3>';
      const backBtn = el('button', 'btn primary', ar ? 'الرجوع' : 'Back');
      backBtn.type = 'button';
      backBtn.addEventListener('click', () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('opening'));
      card.append(backBtn);
      root.append(card);
      return;
    }
    root.replaceChildren();
    const gov = loadGov();
    ensureStaffHealthAndPerms();
    root.append(
      renderBrandAndTenantCard(gov, ar),
      renderWarehousePhoneCard(ar),
      renderChecklistLockCard(gov, ar),
      renderTipsVisibilityCard(gov, ar)
    );
  }

  FOH.settingsView = { renderSettingsView: secureRenderSettingsView };
})(window.FOH = window.FOH || {});
