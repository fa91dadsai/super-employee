// foh-opening/js/domains/auth/profile-personal-card.js
// Unified Personal Employee File Card (Locker #, Named Health Cert, Uniform, Shift) for Managers & Staff
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const DAY_MS = 86400000;
  const CERT_WARN_DAYS = 30;

  const normTxt = (v) => String(v || '').trim().toLowerCase();

  function resolvePersonalStaffRecord(sess) {
    const staffList = (FOH.state && FOH.state.tpl && Array.isArray(FOH.state.tpl.staff)) ? FOH.state.tpl.staff : [];
    const s = sess || (FOH.sessionAuth && FOH.sessionAuth.getSession ? FOH.sessionAuth.getSession() : (FOH.auth && FOH.auth.getSession ? FOH.auth.getSession() : null)) || {};
    const targetIds = [s.staffId, s.employeeId, s.linked_employee_id].filter(Boolean).map(String);
    const targetNames = [s.displayName, s.username, s.name].filter(Boolean).map(normTxt);
    const matched = staffList.find((m) =>
      targetIds.includes(String(m.id || '')) ||
      targetIds.includes(String(m.cloudEmployeeId || '')) ||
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
      certNumber: (matched && (matched.healthCertNo || matched.healthCertNumber)) || '',
      uniform: (matched && matched.uniform) || s.uniform || '—',
      shift: (matched && matched.shift) || s.shift || '—',
      isArchived: !!matched && (matched.active === false || matched.archived === true),
    };
  }

  // Missing expiry is never shown as valid: it reads "Not Registered" with a neutral/warning style.
  function formatCertStatus(expiryIso, ar) {
    if (!expiryIso) return { text: ar ? 'غير مسجّلة' : 'Not Registered', cls: 'is-missing', status: 'missing' };
    const days = Math.ceil((Date.parse(expiryIso + 'T23:59:59Z') - Date.now()) / DAY_MS);
    const overdue = Math.abs(days);
    if (days < 0) return { text: `${expiryIso} (${ar ? `منتهية منذ ${overdue} يوم` : `Expired ${overdue}d ago`})`, cls: 'is-danger', status: 'expired' };
    if (days <= CERT_WARN_DAYS) return { text: `${expiryIso} (${ar ? `باقي ${days} يوم` : `${days}d left`})`, cls: 'is-warn', status: 'warning' };
    return { text: `${expiryIso} (${ar ? `صالحة · باقي ${days} يوم` : `Valid · ${days}d left`})`, cls: 'is-ok', status: 'valid' };
  }

  function renderStatusPill(rec, ar) {
    const label = rec.isArchived ? (ar ? 'مؤرشف' : 'Archived') : (ar ? 'نشط' : 'Active');
    return el('span', `tips-personal-pill ${rec.isArchived ? 'is-archived' : 'is-active'}`, label);
  }

  function actionButton(label, onClick) {
    const b = el('button', 'btn ghost tiny', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function renderActions({ ar, onOpenProfile, onOpenSchedule }) {
    const actionWrap = el('div', 'tips-personal-btns');
    if (typeof onOpenSchedule === 'function') actionWrap.append(actionButton(ar ? '📅 جدولي' : '📅 My Shift', onOpenSchedule));
    if (typeof onOpenProfile === 'function') actionWrap.append(actionButton(ar ? '⚙️ ملفي' : '⚙️ Profile', onOpenProfile));
    return actionWrap;
  }

  function render({ sess, ar, showHrMeta = true, onOpenProfile, onOpenSchedule } = {}) {
    const rec = resolvePersonalStaffRecord(sess);
    const cert = formatCertStatus(rec.certExpiry, ar);

    const card = el('section', 'card tips-personal-card');
    const head = el('div', 'tips-personal-head');
    const titleWrap = el('div', '');
    titleWrap.append(
      el('h3', '', `🪪 ${ar ? 'ملفي الشخصي كموظف' : 'My Personal Employee File'}`),
      el('div', 'muted tips-personal-sub', `${rec.name} · ${rec.roleName}`),
      renderStatusPill(rec, ar)
    );
    head.append(titleWrap, renderActions({ ar, onOpenProfile, onOpenSchedule }));

    const grid = el('div', 'tips-personal-grid');
    const items = [{ lbl: ar ? '⏰ دوام الشفت' : '⏰ My Shift', val: rec.shift, cls: '' }];
    if (showHrMeta) {
      items.unshift(
        { lbl: ar ? '🔐 رقم الخزانة' : '🔐 Locker #', val: rec.locker, cls: '' },
        { lbl: `🏥 ${rec.certName}` + (rec.certNumber ? ` · #${rec.certNumber}` : ''), val: cert.text, cls: cert.cls },
        { lbl: ar ? '👕 الزي المسلّم' : '👕 Uniform', val: rec.uniform, cls: '' }
      );
    }
    items.forEach((item) => {
      const cell = el('div', `tips-personal-cell ${item.cls}`.trim());
      cell.append(el('small', '', item.lbl), el('strong', '', String(item.val || '—')));
      grid.append(cell);
    });

    card.append(head, grid);
    return card;
  }

  FOH.personalEmployeeCard = {
    resolvePersonalStaffRecord,
    formatCertStatus,
    render,
  };
})(window.FOH = window.FOH || {});
