// foh-opening/js/domains/auth/account-security-ui.js
// UI dialogs and cards for PIN pad, password strength change, logout confirm, and login helpers.
(function (FOH) {
  'use strict';

  const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : true);
  const pick = (en, ar) => (isAr() ? ar : en);
  const t = (k) => (FOH.i18n && FOH.i18n.t ? FOH.i18n.t(k) : k);
  const sec = () => FOH.accountSecurity;
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined && txt !== null) n.textContent = String(txt);
    return n;
  };

  function openPinPadModal({ mode = 'setup', userKey, title, onSuccess, onCancel } = {}) {
    const existing = $('pinPadDialog');
    if (existing) existing.remove();
    const dlg = el('dialog', 'sec-modal pin-pad-dialog');
    dlg.id = 'pinPadDialog';
    dlg.dir = isAr() ? 'rtl' : 'ltr';

    let step = (mode === 'change' || mode === 'remove' || mode === 'unlock') ? 'verify' : 'enter';
    let firstPin = '';
    let value = '';

    const head = el('div', 'sec-modal-head');
    head.append(el('h3', '', title || pick('Security PIN', 'رمز الدخول السريع (PIN)')));
    if (mode !== 'unlock') {
      const closeBtn = el('button', 'ib-close', '✕');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', pick('Close', 'إغلاق'));
      closeBtn.onclick = () => { dlg.close(); dlg.remove(); if (onCancel) onCancel(); };
      head.append(closeBtn);
    }

    const subEl = el('p', 'pin-pad-sub', '');
    const dotsWrap = el('div', 'pin-dots');
    dotsWrap.dir = 'ltr';
    const dots = [0, 1, 2, 3].map(() => el('span', 'pin-dot'));
    dotsWrap.append(...dots);
    const errEl = el('p', 'pin-pad-err', '');

    function refreshPrompt() {
      const prompts = {
        verify: mode === 'unlock'
          ? pick('Enter your 4-digit PIN to unlock', 'أدخل رمز PIN المكوّن من 4 أرقام لفتح التطبيق')
          : pick('Enter your current 4-digit PIN', 'أدخل رمز PIN الحالي أولاً'),
        enter: pick('Choose a new 4-digit PIN', 'اختر رمز PIN جديداً من 4 أرقام'),
        confirm: pick('Confirm your new 4-digit PIN', 'أعد إدخال رمز PIN للتأكيد'),
      };
      subEl.textContent = prompts[step] || '';
      dots.forEach((d, i) => d.classList.toggle('filled', i < value.length));
    }

    function flashError(msg) {
      errEl.textContent = msg;
      dotsWrap.classList.remove('shake');
      void dotsWrap.offsetWidth;
      dotsWrap.classList.add('shake');
      value = '';
      refreshPrompt();
    }

    async function submitCode() {
      if (step === 'verify') {
        const res = await sec().verifyPin(userKey, value);
        if (!res.ok) {
          return flashError(res.reason === 'locked'
            ? pick(`Too many tries. Wait ${res.waitSec}s.`, `محاولات كثيرة. انتظر ${res.waitSec} ثانية.`)
            : pick('Incorrect PIN. Try again.', 'رمز PIN غير صحيح. حاول مجدداً.'));
        }
        if (mode === 'remove') {
          sec().removePin(userKey);
          dlg.close(); dlg.remove();
          if (onSuccess) onSuccess();
          return;
        }
        if (mode === 'unlock') {
          dlg.close(); dlg.remove();
          if (onSuccess) onSuccess();
          return;
        }
        step = 'enter'; value = ''; errEl.textContent = ''; refreshPrompt();
      } else if (step === 'enter') {
        firstPin = value; step = 'confirm'; value = ''; errEl.textContent = ''; refreshPrompt();
      } else if (step === 'confirm') {
        if (value !== firstPin) {
          step = 'enter'; firstPin = '';
          return flashError(pick('PINs did not match. Start again.', 'الرمزان غير متطابقين. أعد المحاولة.'));
        }
        await sec().setPin(userKey, value);
        dlg.close(); dlg.remove();
        if (onSuccess) onSuccess();
      }
    }

    function pushDigit(d) {
      if (value.length >= 4) return;
      errEl.textContent = '';
      value += d;
      refreshPrompt();
      if (value.length === 4) setTimeout(() => { void submitCode(); }, 120);
    }

    const pad = el('div', 'pin-keypad');
    pad.dir = 'ltr';
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].forEach((k) => {
      const b = el('button', 'pin-key' + (k === 'C' || k === '⌫' ? ' fn' : ''), k);
      b.type = 'button';
      b.onclick = () => {
        if (k === 'C') { value = ''; refreshPrompt(); }
        else if (k === '⌫') { value = value.slice(0, -1); refreshPrompt(); }
        else pushDigit(k);
      };
      pad.append(b);
    });

    dlg.addEventListener('keydown', (e) => {
      if (/^\d$/.test(e.key)) { e.preventDefault(); pushDigit(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); value = value.slice(0, -1); refreshPrompt(); }
    });

    dlg.append(head, subEl, dotsWrap, errEl, pad);
    document.body.append(dlg);
    refreshPrompt();
    if (typeof dlg.showModal === 'function') dlg.showModal();
  }

  function openLogoutConfirmModal({ session, onConfirm } = {}) {
    const existing = $('logoutConfirmDialog');
    if (existing) existing.remove();
    const dlg = el('dialog', 'sec-modal logout-confirm-dialog');
    dlg.id = 'logoutConfirmDialog';
    dlg.dir = isAr() ? 'rtl' : 'ltr';

    const pending = FOH.cloudOutbox && FOH.cloudOutbox.getPendingCount ? FOH.cloudOutbox.getPendingCount() : 0;
    const head = el('div', 'sec-modal-head');
    head.append(el('h3', '', pick('Sign Out', 'تسجيل الخروج')));
    const xBtn = el('button', 'ib-close', '✕');
    xBtn.type = 'button';
    xBtn.onclick = () => { dlg.close(); dlg.remove(); };
    head.append(xBtn);

    const card = el('div', 'logout-account-card');
    const av = el('div', 'logout-av');
    if (sec()) sec().applyAvatarToEl(av, session);
    const meta = el('div', 'logout-meta');
    meta.append(
      el('strong', '', (session && (session.displayName || session.firstName || session.username)) || ''),
      el('small', '', (session && session.email) || '')
    );
    card.append(av, meta);

    const msg = el('p', 'logout-desc', pending > 0
      ? pick(`You have ${pending} unsynced action(s). They will stay safely queued on this phone.`, `لديك ${pending} عملية بانتظار المزامنة. ستبقى محفوظة بأمان على هذا الجهاز.`)
      : pick('Are you sure you want to sign out of this device?', 'هل أنت متأكد من تسجيل الخروج من هذا الجهاز؟'));

    const actions = el('div', 'logout-actions');
    const cancelBtn = el('button', 'btn', pick('Stay Signed In', 'البقاء في الحساب'));
    cancelBtn.type = 'button';
    cancelBtn.onclick = () => { dlg.close(); dlg.remove(); };

    const confirmBtn = el('button', 'btn danger', pick('Sign Out', 'تأكيد تسجيل الخروج'));
    confirmBtn.type = 'button';
    confirmBtn.onclick = async () => {
      confirmBtn.disabled = true;
      if (sec()) sec().markLogoutNotice();
      dlg.close(); dlg.remove();
      if (onConfirm) await onConfirm();
    };
    actions.append(cancelBtn, confirmBtn);
    dlg.append(head, card, msg, actions);
    document.body.append(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal();
  }

  function makePwField(id, name, placeholder, autoComplete) {
    const wrap = el('div', 'login-pass-wrap');
    const input = el('input', 'in');
    input.id = id;
    input.name = name;
    input.type = 'password';
    input.autocomplete = autoComplete;
    input.placeholder = placeholder;
    const eye = el('button', 'login-eye', '👁');
    eye.type = 'button';
    eye.setAttribute('aria-label', pick('Toggle password', 'إظهار أو إخفاء كلمة المرور'));
    eye.onclick = () => { input.type = input.type === 'password' ? 'text' : 'password'; };
    wrap.append(input, eye);
    return { wrap, input };
  }

  function renderPasswordChangeBox(session) {
    const ar = isAr();
    const card = el('div', 'sec-subcard');
    card.append(el('h5', '', '🔐 ' + (ar ? 'تغيير كلمة المرور' : 'Change Password')));
    const cur = makePwField('profCurPass', 'currentPassword', ar ? 'كلمة المرور الحالية' : 'Current password', 'current-password');
    const np = makePwField('profNewPass', 'newPassword', ar ? 'كلمة المرور الجديدة (8 أحرف على الأقل)' : 'New password (min 8 chars)', 'new-password');
    const conf = makePwField('profConfPass', 'confirmPassword', ar ? 'تأكيد كلمة المرور الجديدة' : 'Confirm new password', 'new-password');
    const meter = el('div', 'pw-strength-wrap');
    const bar = el('div', 'pw-strength-bar');
    const fill = el('div', 'pw-strength-fill');
    bar.append(fill);
    const lbl = el('small', 'pw-strength-lbl', '');
    meter.append(bar, lbl);
    const errEl = el('p', 'pin-pad-err', '');

    np.input.addEventListener('input', () => {
      errEl.textContent = '';
      if (!sec() || !np.input.value) { fill.style.width = '0%'; lbl.textContent = ''; return; }
      const st = sec().scorePassword(np.input.value);
      fill.style.width = Math.max(20, st.score * 25) + '%';
      fill.className = 'pw-strength-fill ' + st.cls;
      lbl.textContent = ar ? ('القوة: ' + st.ar) : ('Strength: ' + st.en);
    });

    const passBtn = el('button', 'btn primary', ar ? 'تحديث كلمة المرور' : 'Update Password');
    passBtn.type = 'button';
    passBtn.style.cssText = 'margin-top:4px;width:100%;';
    passBtn.addEventListener('click', async () => {
      errEl.textContent = '';
      if (!cur.input.value) { errEl.textContent = ar ? 'أدخل كلمة المرور الحالية.' : 'Enter current password.'; return; }
      if (np.input.value.length < 8) { errEl.textContent = ar ? 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.' : 'Min 8 characters required.'; return; }
      if (np.input.value !== conf.input.value) { errEl.textContent = ar ? 'تأكيد كلمة المرور غير متطابق.' : 'Passwords do not match.'; return; }
      passBtn.disabled = true;
      const res = await sec().changeCloudPassword({ session, currentPassword: cur.input.value, newPassword: np.input.value });
      passBtn.disabled = false;
      if (!res.ok) { errEl.textContent = res.message || (ar ? 'تعذر التحديث.' : 'Update failed.'); return; }
      cur.input.value = ''; np.input.value = ''; conf.input.value = '';
      fill.style.width = '0%'; lbl.textContent = '';
      FOH.edit.toast(t('profPassChanged'));
    });
    card.append(cur.wrap, np.wrap, meter, conf.wrap, errEl, passBtn);
    return card;
  }

  function renderPinSecurityCard(session) {
    const ar = isAr();
    const card = el('div', 'sec-subcard');
    if (!sec()) return card;
    const uKey = sec().userKeyFor(session);
    const active = sec().hasPin(uKey);
    const head = el('div', 'sec-subcard-head');
    head.append(
      el('h5', '', '🔢 ' + (ar ? 'رمز الدخول السريع (PIN)' : 'Quick Access PIN')),
      el('span', 'prof-badge ' + (active ? 'valid' : 'warning'), active ? (ar ? 'مفعّل ✓' : 'Active ✓') : (ar ? 'غير مفعّل' : 'Not Set'))
    );
    const row = el('div', 'sec-pin-actions');
    const setBtn = el('button', 'btn', active ? (ar ? 'تغيير رمز PIN' : 'Change PIN') : (ar ? 'تعيين رمز PIN' : 'Set 4-Digit PIN'));
    setBtn.type = 'button';
    setBtn.onclick = () => openPinPadModal({
      mode: active ? 'change' : 'setup',
      userKey: uKey,
      onSuccess: () => {
        FOH.edit.toast(ar ? '✓ تم حفظ رمز PIN بأمان' : '✓ PIN saved securely');
        if (FOH.profileDialog && FOH.profileDialog.renderProfileBody) FOH.profileDialog.renderProfileBody();
      },
    });
    row.append(setBtn);
    if (active) {
      const lockBtn = el('button', 'btn', ar ? '🔒 قفل الشاشة' : '🔒 Lock Screen');
      lockBtn.type = 'button';
      lockBtn.onclick = () => openPinPadModal({ mode: 'unlock', userKey: uKey, title: ar ? 'الشاشة مقفلة' : 'Screen Locked' });
      const rmBtn = el('button', 'btn danger', ar ? 'إزالة الرمز' : 'Remove PIN');
      rmBtn.type = 'button';
      rmBtn.onclick = () => openPinPadModal({
        mode: 'remove',
        userKey: uKey,
        onSuccess: () => {
          FOH.edit.toast(ar ? 'تمت إزالة رمز PIN' : 'PIN removed');
          if (FOH.profileDialog && FOH.profileDialog.renderProfileBody) FOH.profileDialog.renderProfileBody();
        },
      });
      row.append(lockBtn, rmBtn);
    }
    card.append(head, row);
    return card;
  }

  function syncLoginHelpers(ar) {
    const form = $('loginForm');
    if (form && !$('loginHelpNote')) {
      const note = el('p', 'login-help-note');
      note.id = 'loginHelpNote';
      form.append(note);
    }
    if ($('loginHelpNote')) {
      $('loginHelpNote').textContent = ar
        ? 'نسيت كلمة المرور؟ تواصل مع المدير لإعادة التعيين.'
        : 'Forgot your password? Contact your manager to reset it.';
    }
    const errBox = $('loginError');
    if (sec() && sec().consumeLogoutNotice && sec().consumeLogoutNotice() && errBox) {
      errBox.textContent = ar ? '✓ تم تسجيل الخروج من هذا الجهاز بأمان' : '✓ Signed out of this device safely';
      errBox.classList.add('is-success');
      errBox.hidden = false;
    } else if (errBox) {
      errBox.classList.remove('is-success');
    }
  }

  FOH.accountSecurityUI = {
    openPinPadModal, openLogoutConfirmModal, renderPasswordChangeBox, renderPinSecurityCard, syncLoginHelpers,
  };
})(window.FOH = window.FOH || {});
