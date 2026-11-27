// Staff (people by name) and "I am …" on this device. Until accounts exist,
// choosing your name stands in for logging in; your position sets what you can see.
(function (FOH) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const S = FOH.state;
  const { t } = FOH.i18n;
  const { el, btn } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : false);
  let editing = null; // staff id being edited, or '' for a new person

  const roleName = (id) => (S.tpl.roles.find((r) => r.id === id) || {}).name || '';
  const byId = (id) => S.tpl.staff.find((p) => p.id === id);

  // Keep the device profile in step with the staff list (renames, new position).
  function syncMe() {
    const p = byId(S.me.staffId);
    if (p) Object.assign(S.me, { role: p.role, name: p.name });
  }

  function label() {
    const p = byId(S.me.staffId);
    return p ? p.name + (p.role ? ' · ' + roleName(p.role) : '') : t('chooseName');
  }

  async function chooseMe() {
    const list = [['', t('chooseName')], ...S.tpl.staff.filter((p) => p.active).map((p) => [p.id, p.name + (p.role ? ' · ' + roleName(p.role) : '')])];
    const res = await FOH.taskSheet.pick({ title: t('whoAreYou'), list, value: S.me.staffId });
    if (!res) return;
    const p = byId(res.value);
    S.me = p ? { staffId: p.id, role: p.role, name: p.name } : { staffId: '', role: '', name: '' };
    FOH.store.saveMe(S.me);
    FOH.app.render();
  }

  // Staff directory card under the positions list (edit mode → Positions / Staff).
  // Rendering, KPI strip, search and filter chips live in staff-directory-ui.js.
  function card(root) {
    if (!FOH.staffDirectoryUi || !FOH.staffDirectoryUi.renderDirectory) {
      const c = el('section', 'card');
      c.append(btn('link', t('addStaff'), 'staff-add', {}));
      root.append(c);
      return;
    }
    FOH.staffDirectoryUi.renderDirectory(root, { staff: S.tpl.staff || [], roleName, ar: isAr() });
  }

  // Inline locker collision message inside the open #staffSheet (not only a toast).
  function showLockerError(message) {
    const box = $('stLockerError');
    if (!box) return;
    box.textContent = message || '';
    box.hidden = !message;
  }

  function lockerConflictMessage(lockerCode, conflict) {
    return isAr()
      ? `⚠️ الخزانة ${lockerCode} مخصصة مسبقاً لـ ${conflict.name}`
      : `⚠️ Locker ${lockerCode} is already assigned to ${conflict.name}`;
  }

  // True when an active person is about to be archived while on today's cloud roster.
  function isArchivingRosteredStaff() {
    const existing = byId(editing);
    if (!existing || existing.active === false || $('stActive').checked) return false;
    if (!FOH.cloudSync || !FOH.cloudSync.findEmployeeEntry) return false;
    const entry = FOH.cloudSync.findEmployeeEntry(existing.cloudEmployeeId) || FOH.cloudSync.findEmployeeEntry(existing.name);
    return !!(entry && entry.preset_kind === 'work');
  }

  function confirmArchiveIfRostered() {
    if (!isArchivingRosteredStaff()) return true;
    const name = (byId(editing) || {}).name || '';
    return confirm(isAr()
      ? `${name} مدرج في جدول اليوم. هل تريد أرشفته (مؤرشف) رغم ذلك؟`
      : `${name} is on today's roster. Archive this employee anyway?`);
  }

  function open(id) {
    const p = id ? byId(id) : null;
    editing = p ? p.id : '';
    showLockerError('');
    $('staffTitle').textContent = t('editStaff');
    $('stName').value = p ? p.name : '';
    if ($('stNickname')) $('stNickname').value = (p && p.nickname) || '';
    if ($('stPhone')) $('stPhone').value = (p && p.phone) || '';
    if ($('stEmail')) $('stEmail').value = (p && p.email) || '';
    const code = (p && p.inviteCode) ? p.inviteCode : ('CEEN-' + Math.floor(1000 + Math.random() * 9000));
    if ($('stInviteCodeDisplay')) $('stInviteCodeDisplay').textContent = code;
    const sel = $('stRole');
    sel.replaceChildren();
    FOH.taskSheet.roleOptions().forEach(([v, name]) => {
      const o = el('option', '', name);
      o.value = v;
      o.selected = v === (p ? p.role : '');
      sel.append(o);
    });
    const sess = FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
    const isMgr = !!(sess && sess.isManager);
    if ($('stHealthName')) {
      $('stHealthName').value = (p && p.healthCertName) || (p && p.healthCertNo ? 'شهادة صحية / Health Certificate' : '');
      $('stHealthName').disabled = !isMgr;
    }
    if ($('stLocker')) {
      $('stLocker').value = (p && p.lockerNumber) || '';
      $('stLocker').disabled = !isMgr;
    }
    if ($('stPickLockerBtn')) $('stPickLockerBtn').disabled = !isMgr;
    if ($('stHealthNo')) {
      $('stHealthNo').value = (p && (p.healthCertNo || p.healthCertNumber)) || '';
      $('stHealthNo').disabled = !isMgr;
    }
    if ($('stHealthExp')) {
      $('stHealthExp').value = (p && p.healthCertExpiry) || '';
      $('stHealthExp').disabled = !isMgr;
    }
    if ($('stCanEdit')) $('stCanEdit').checked = !!(p && p.canEditChecklist);
    $('stInv').checked = p ? p.inv : true;
    $('stActive').checked = p ? p.active : true;
    $('stDelete').hidden = !p;
    $('staffSheet').returnValue = '';
    $('staffSheet').showModal();
  }

  function normalizeLocker(val) {
    return String(val || '').trim().toUpperCase();
  }

  function findLockerConflict(lockerCode, excludeId) {
    const clean = normalizeLocker(lockerCode);
    if (!clean) return null;
    return (S.tpl.staff || []).find((m) => m.id !== excludeId && normalizeLocker(m.lockerNumber) === clean) || null;
  }

  function pickLockerModal() {
    if (!FOH.modalPicker || !FOH.modalPicker.open || !$('stLocker')) return;
    const ar = isAr();
    const currentLocker = normalizeLocker($('stLocker').value);
    const items = [{ value: '', label: ar ? '— بدون لوكر —' : '— No Locker —' }];
    for (let i = 0; i < 24; i++) {
      const code = `L-${101 + i}`;
      const owner = findLockerConflict(code, editing);
      items.push({
        value: code,
        label: owner ? `${code} (${ar ? 'مشغولة: ' : 'Taken: '}${owner.name})` : `${code} (${ar ? 'متاحة' : 'Free'})`,
      });
    }
    FOH.modalPicker.open({
      title: ar ? 'اختر رقم الخزانة (Locker)' : 'Select Staff Locker #',
      subtitle: ar ? 'خزائن الموظفين (L-101 إلى L-124)' : 'Available staff cabinet lockers',
      icon: '🔐',
      current: currentLocker,
      items,
      onSelect: (val) => {
        if ($('stLocker')) $('stLocker').value = val;
      },
    });
  }

  function save() {
    const sess = FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
    const isMgr = !!(sess && sess.isManager);
    const name = $('stName').value.trim().slice(0, 60);
    if (!name) return;
    const existing = byId(editing);
    const lockerNumber = isMgr ? normalizeLocker($('stLocker') ? $('stLocker').value : (existing && existing.lockerNumber)) : ((existing && existing.lockerNumber) || '');
    const conflict = findLockerConflict(lockerNumber, editing);
    if (conflict) {
      if (FOH.edit && FOH.edit.toast) {
        FOH.edit.toast(isAr() ? `⚠️ اللوكر ${lockerNumber} مخصص للموظف ${conflict.name}` : `⚠️ Locker ${lockerNumber} is already assigned to ${conflict.name}`);
      }
      return;
    }
    const nickname = $('stNickname') ? $('stNickname').value.trim().slice(0, 30) : '';
    const phone = $('stPhone') ? $('stPhone').value.trim().slice(0, 30) : '';
    const email = $('stEmail') ? $('stEmail').value.trim().slice(0, 80) : '';
    const inviteCode = $('stInviteCodeDisplay') ? $('stInviteCodeDisplay').textContent.trim() : ('CEEN-' + Math.floor(1000 + Math.random() * 9000));
    FOH.edit.checkpoint();
    const data = {
      name,
      nickname: nickname || name.split(' ')[0],
      phone,
      email,
      inviteCode,
      role: $('stRole').value,
      inv: $('stInv').checked,
      active: $('stActive').checked,
      canEditChecklist: $('stCanEdit') ? $('stCanEdit').checked : false,
      healthCertName: isMgr ? ($('stHealthName') ? $('stHealthName').value.trim().slice(0, 80) : '') : ((existing && existing.healthCertName) || ''),
      lockerNumber,
      healthCertNo: isMgr ? ($('stHealthNo') ? $('stHealthNo').value.trim().slice(0, 60) : '') : ((existing && existing.healthCertNo) || ''),
      healthCertExpiry: isMgr ? ($('stHealthExp') ? $('stHealthExp').value : '') : ((existing && existing.healthCertExpiry) || ''),
    };
    if (existing) Object.assign(existing, data);
    else S.tpl.staff.push({ id: FOH.store.uid(), ...data });
    FOH.edit.commit(t('saved'));
  }

  function remove() {
    const p = byId(editing);
    if (!p || !confirm(t('confirmDelStaff', { name: p.name }))) return;
    FOH.edit.checkpoint();
    S.tpl.staff = S.tpl.staff.filter((x) => x !== p);
    $('staffSheet').close('deleted');
    FOH.edit.commit(t('saved'));
  }

  // Keeps #staffSheet open on a locker collision or a declined archive confirmation.
  function onStaffSubmit(e) {
    if (e.submitter && e.submitter.value === 'cancel') return;
    const lockerCode = normalizeLocker($('stLocker') ? $('stLocker').value : '');
    const conflict = findLockerConflict(lockerCode, editing);
    if (conflict) {
      e.preventDefault();
      const message = lockerConflictMessage(lockerCode, conflict);
      showLockerError(message);
      if (FOH.edit && FOH.edit.toast) FOH.edit.toast(message);
      if ($('stLocker')) $('stLocker').focus();
      return;
    }
    if (!confirmArchiveIfRostered()) e.preventDefault();
  }

  function init() {
    const sheet = $('staffSheet');
    $('stDelete').addEventListener('click', remove);
    if ($('stCopyInviteBtn')) {
      $('stCopyInviteBtn').addEventListener('click', () => {
        const code = $('stInviteCodeDisplay') ? $('stInviteCodeDisplay').textContent.trim() : '';
        if (code) {
          if (navigator.clipboard) {
            navigator.clipboard.writeText(code).then(() => {
              FOH.toast ? FOH.toast('✓ تم نسخ كود التفعيل: ' + code) : alert('Copied: ' + code);
            }).catch(() => {
              prompt('كود التفعيل:', code);
            });
          } else {
            prompt('كود التفعيل:', code);
          }
        }
      });
    }
    if ($('stPickLockerBtn')) {
      $('stPickLockerBtn').addEventListener('click', pickLockerModal);
    }
    if ($('stLocker')) $('stLocker').addEventListener('input', () => showLockerError(''));
    $('staffForm').addEventListener('submit', onStaffSubmit);
    $('staffForm').addEventListener('keydown', (e) => e.key === 'Enter' && e.target.tagName === 'INPUT' && e.preventDefault());
    sheet.addEventListener('click', (e) => e.target === sheet && sheet.close('cancel'));
    sheet.addEventListener('close', () => sheet.returnValue === 'save' && save());
    $('rolesView').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (b && b.dataset.act === 'staff-add') open(null);
      if (b && b.dataset.act === 'staff-open') open(b.dataset.id);
    });
  }

  FOH.staff = { init, card, open, chooseMe, syncMe, label, byId, roleName };
})(window.FOH = window.FOH || {});
