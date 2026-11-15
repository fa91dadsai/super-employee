// foh-opening/js/domains/auth/profile-personal-card.js
// Unified Personal Employee File Card (Locker #, Named Health Cert, Uniform, Shift) for Managers & Staff
(function (FOH) {
  'use strict';

  const { el } = FOH.view;

  function normTxt(v) {
    return String(v || '').trim().toLowerCase();
  }

  function resolvePersonalStaffRecord(sess) {
    const staffList = (FOH.state && FOH.state.tpl && Array.isArray(FOH.state.tpl.staff)) ? FOH.state.tpl.staff : [];
    const s = sess || (FOH.sessionAuth && FOH.sessionAuth.getSession ? FOH.sessionAuth.getSession() : (FOH.auth && FOH.auth.getSession ? FOH.auth.getSession() : null)) || {};
    const targetIds = [s.staffId, s.employeeId, s.linked_employee_id].filter(Boolean).map(String);
    const targetNames = [s.displayName, s.username, s.name].filter(Boolean).map(normTxt);
    const matched = staffList.find((m) =>
      targetIds.includes(String(m.id || '')) ||
      targetNames.includes(normTxt(m.name)) ||
      targetNames.includes(normTxt(m.username))
    );
    return {
      session: s,
      staff: matched || null,
      name: (matched && matched.name) || s.displayName || s.username || 'Staff',
      roleName: (matched && matched.roleName) || s.roleLabel || s.role || 'Staff',
      locker: (matched && (matched.lockerNumber || matched.locker)) || s.locker || '—',
      certName: (matched && (matched.healthCertName || (matched.cert && matched.cert.title))) || 'Health Certificate',
      certExpiry: (matched && (matched.healthCertExpiry || (matched.cert && matched.cert.expiry))) || '',
      certNumber: (matched && matched.healthCertNumber) || '',
      uniform: (matched && matched.uniform) || s.uniform || '—',
      shift: (matched && matched.shift) || s.shift || '—',
    };
  }

  function formatCertStatus(expiryIso, ar) {
    if (!expiryIso) return { text: ar ? 'مسجّلة' : 'On File', cls: 'is-ok' };
    const ms = Date.parse(expiryIso + 'T23:59:59Z') - Date.now();
    const days = Math.ceil(ms / 86400000);
    if (days < 0) return { text: `${expiryIso} (${ar ? 'منتهية!' : 'Expired!'})`, cls: 'is-danger' };
    if (days <= 30) return { text: `${expiryIso} (${ar ? `باقي ${days} يوم` : `${days}d left`})`, cls: 'is-warn' };
    return { text: `${expiryIso} (${ar ? 'صالحة ✓' : 'Valid ✓'})`, cls: 'is-ok' };
  }

  function render({ sess, ar, onOpenProfile, onOpenSchedule } = {}) {
    const rec = resolvePersonalStaffRecord(sess);
    const cert = formatCertStatus(rec.certExpiry, ar);

    const card = el('section', 'card tips-personal-card');
    const head = el('div', 'tips-personal-head');
    const titleWrap = el('div', '');
    titleWrap.append(
      el('h3', '', `🪪 ${ar ? 'ملفي الشخصي كموظف' : 'My Personal Employee File'}`),
      el('div', 'muted tips-personal-sub', `${rec.name} · ${rec.roleName}`)
    );
    const actionWrap = el('div', 'tips-personal-btns');
    if (typeof onOpenSchedule === 'function') {
      const sBtn = el('button', 'btn ghost tiny', ar ? '📅 جدولي' : '📅 My Shift');
      sBtn.type = 'button';
      sBtn.addEventListener('click', onOpenSchedule);
      actionWrap.append(sBtn);
    }
    if (typeof onOpenProfile === 'function') {
      const pBtn = el('button', 'btn ghost tiny', ar ? '⚙️ ملفي' : '⚙️ Profile');
      pBtn.type = 'button';
      pBtn.addEventListener('click', onOpenProfile);
      actionWrap.append(pBtn);
    }
    head.append(titleWrap, actionWrap);

    const grid = el('div', 'tips-personal-grid');
    [
      { lbl: ar ? '🔐 رقم الخزانة' : '🔐 Locker #', val: rec.locker, cls: '' },
      { lbl: `🏥 ${rec.certName}`, val: cert.text, cls: cert.cls },
      { lbl: ar ? '👕 الزي المسلّم' : '👕 Uniform', val: rec.uniform, cls: '' },
      { lbl: ar ? '⏰ دوام الشفت' : '⏰ My Shift', val: rec.shift, cls: '' },
    ].forEach((item) => {
      const cell = el('div', `tips-personal-cell ${item.cls}`.trim());
      cell.append(el('small', '', item.lbl), el('strong', '', String(item.val || '—')));
      grid.append(cell);
    });

    card.append(head, grid);
    return card;
  }

  FOH.personalEmployeeCard = {
    resolvePersonalStaffRecord,
    render,
  };
})(window.FOH = window.FOH || {});
