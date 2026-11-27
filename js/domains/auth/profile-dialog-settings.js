// foh-opening/js/domains/auth/profile-dialog-settings.js
// Profile Dialog Settings & Identity Tab Component
(function (FOH) {
  'use strict';

  const SUPABASE_URL = 'https://jncnbwwhjmouxptqfjaz.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_82pr7lscQZiCiyxUT_TTEA_J9IhKuz1';

  const $ = (id) => document.getElementById(id);
  const { el } = FOH.view;
  const t = (k) => (FOH.i18n && FOH.i18n.t ? FOH.i18n.t(k) : k);

  function isAr() {
    return FOH.i18n ? FOH.i18n.lang === 'ar' : false;
  }

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.loadSession() : null;
  }

  function loadPendingNameChanges() {
    try {
      return JSON.parse(localStorage.getItem('foh_pending_name_changes') || '[]');
    } catch {
      /* Storage quota fallback */
      return [];
    }
  }

  function savePendingNameChanges(list) {
    try {
      localStorage.setItem('foh_pending_name_changes', JSON.stringify(list || []));
    } catch {
      /* Storage quota fallback */
    }
  }

  function setTheme(mode) {
    if (FOH.sessionAuth && FOH.sessionAuth.setTheme) {
      FOH.sessionAuth.setTheme(mode);
    } else if (FOH.state && FOH.state.setTheme) {
      FOH.state.setTheme(mode);
    }
  }

  function createActivationCodeBox(curCode, ar) {
    const codeBox = el('div', 'st-invite-box');
    codeBox.style.marginTop = '10px';
    const codeRow = el('div', '');
    codeRow.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;';
    codeRow.innerHTML = '<span>🔑 <b>' + (ar ? 'كود التفعيل الخاص بك:' : 'Your Activation Code:') + '</b></span>';
    const copyWrap = el('div', '');
    copyWrap.style.cssText = 'display:flex;align-items:center;gap:6px;';
    const codePill = el('code', 'st-code-pill', curCode);
    const copyBtn = el('button', 'btn sm', ar ? '📋 نسخ' : '📋 Copy');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(curCode);
        copyBtn.textContent = ar ? '✓ تم النسخ' : '✓ Copied';
        setTimeout(() => { copyBtn.textContent = ar ? '📋 نسخ' : '📋 Copy'; }, 2000);
      }
    });
    copyWrap.append(codePill, copyBtn);
    codeRow.append(copyWrap);
    codeBox.append(codeRow);
    return codeBox;
  }

  function renderIdentityForm(container, opts = {}) {
    const { session, staffRec, isMgr, ar } = opts;
    const secProf = el('section', 'prof-section');
    secProf.append(el('h4', '', '👤 ' + (ar ? 'البيانات الشخصية وهوية الموظف في النظام (ERP Profile)' : 'Personal Identity & ERP Profile')));

    const rowContact = el('div', 'two');
    const emailWrap = el('label', '', ar ? '📧 البريد الإلكتروني (Email)' : '📧 Email Address');
    const emailIn = el('input', 'in');
    emailIn.type = 'email';
    emailIn.value = session.email || staffRec.email || '';
    emailWrap.append(emailIn);

    const phoneWrap = el('label', '', ar ? '📱 رقم الهاتف والواتساب (Phone / WhatsApp)' : '📱 Phone / WhatsApp');
    const phoneIn = el('input', 'in');
    phoneIn.type = 'tel';
    phoneIn.value = session.phone || staffRec.phone || '';
    phoneWrap.append(phoneIn);
    rowContact.append(emailWrap, phoneWrap);

    const nickWrap = el('label', '');
    nickWrap.style.cssText = 'display:block;margin-top:10px;';
    nickWrap.innerHTML = '<b>🏷️ ' + (ar ? 'الاسم المستعار في الصالة (Floor Nickname):' : 'Floor Nickname:') + '</b>';
    const nickIn = el('input', 'in');
    nickIn.value = session.nickname || staffRec.nickname || '';
    nickWrap.append(nickIn);

    const syncPills = el('div', 'erp-sync-pill-row');
    syncPills.innerHTML =
      '<span class="erp-sync-pill">🏷️ Tip Manager</span>' +
      '<span class="erp-sync-pill">🗓️ OpsFlow Schedule</span>' +
      '<span class="erp-sync-pill">👥 HR Directory</span>';
    nickWrap.append(syncPills);

    const rowNames = el('div', 'two');
    rowNames.style.marginTop = '10px';
    const fnWrap = el('label', '', ar ? 'الاسم الأول (Legal First Name)' : 'Legal First Name');
    const fnIn = el('input', 'in');
    fnIn.value = session.firstName || '';
    fnWrap.append(fnIn);
    const lnWrap = el('label', '', ar ? 'اسم العائلة (Legal Last Name)' : 'Legal Last Name');
    const lnIn = el('input', 'in');
    lnIn.value = session.lastName || '';
    lnWrap.append(lnIn);
    rowNames.append(fnWrap, lnWrap);

    const curCode = session.inviteCode || staffRec.inviteCode || 'CEEN-1001';
    const codeBox = createActivationCodeBox(curCode, ar);

    const saveProfBtn = el('button', 'btn primary', ar ? '💾 حفظ التعديلات وإرسال للاعتماد' : '💾 Save Profile & Submit');
    saveProfBtn.type = 'button';
    saveProfBtn.style.cssText = 'margin-top:12px;width:100%;';
    saveProfBtn.addEventListener('click', () => {
      const vals = {
        newEmail: emailIn.value.trim(),
        newPhone: phoneIn.value.trim(),
        newFn: fnIn.value.trim() || session.firstName,
        newLn: lnIn.value.trim(),
        newNick: nickIn.value.trim(),
      };
      const pOpts = { session, staffRec, isMgr, ar };
      if (FOH.profileDialog && FOH.profileDialog.handleProfileSave) {
        FOH.profileDialog.handleProfileSave(vals, pOpts);
      }
    });

    secProf.append(rowContact, nickWrap, rowNames, codeBox, saveProfBtn);
    container.append(secProf);
  }

  function renderPasswordChangeBox(session) {
    const passWrap = el('div', '');
    passWrap.style.marginTop = '10px';
    const passIn = el('input', 'in');
    passIn.type = 'password';
    passIn.placeholder = t('profNewPass');
    const passBtn = el('button', 'btn', t('profUpdatePass'));
    passBtn.type = 'button';
    passBtn.style.cssText = 'margin-top:8px;width:100%;';
    passBtn.addEventListener('click', async () => {
      const np = passIn.value.trim();
      if (np.length < 4) return;
      if (!session || !session.accessToken) {
        FOH.edit.toast(isAr() ? 'يتطلب تحديث كلمة المرور اتصالاً بحساب السحابة.' : 'Cloud session required to update password.');
        return;
      }
      try {
        const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
          method: 'PUT',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${session.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ password: np }),
        });
        if (!res.ok) {
          FOH.edit.toast(isAr() ? 'تعذر تحديث كلمة المرور. حاول لاحقاً.' : 'Failed to update password.');
          return;
        }
        passIn.value = '';
        FOH.edit.toast(t('profPassChanged'));
      } catch (err) {
        /* Network failure updating cloud password */
        FOH.edit.toast(isAr() ? 'تعذر الاتصال بالخادم لتحديث كلمة المرور.' : 'Network error updating password.');
      }
    });
    passWrap.append(passIn, passBtn);
    return passWrap;
  }

  // ---- Sub-Renderer 5B: System Preferences & Security ----
  function renderSystemPreferences(container, opts = {}) {
    const { session } = opts;
    const secSet = el('section', 'prof-section');
    secSet.append(el('h4', '', '⚙️ ' + t('profSettingsHead')));

    const isDark = document.body.classList.contains('dark');
    const themeBtn = el('button', 'btn', (isDark ? '☀️ ' + t('profThemeLight') : '🌙 ' + t('profThemeDark')));
    themeBtn.type = 'button';
    themeBtn.style.cssText = 'width:100%;margin-bottom:10px;';
    themeBtn.addEventListener('click', () => {
      setTheme(document.body.classList.contains('dark') ? 'light' : 'dark');
      if (FOH.profileDialog && FOH.profileDialog.renderProfileBody) {
        FOH.profileDialog.renderProfileBody();
      }
    });
    secSet.append(themeBtn);

    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    const pushBtn = el('button', 'btn', '🔔 ' + (perm === 'granted' ? t('profPushGranted') : perm === 'denied' ? t('profPushDenied') : t('profPushEnable')));
    pushBtn.type = 'button';
    pushBtn.style.cssText = 'width:100%;margin-bottom:10px;';
    pushBtn.addEventListener('click', async () => {
      if (!('Notification' in window)) return;
      let status = Notification.permission;
      if (status === 'default') status = await Notification.requestPermission();
      if (status === 'granted') {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && reg.showNotification) {
            await reg.showNotification('Oasis FOH · ' + session.displayName, {
              body: FOH.i18n.lang === 'ar' ? 'الإشعارات تعمل بنجاح!' : 'Push notifications active!',
              icon: 'icons/icon-192.png',
            });
          }
        }
        FOH.edit.toast(t('profPushSent'));
      }
      if (FOH.profileDialog && FOH.profileDialog.renderProfileBody) {
        FOH.profileDialog.renderProfileBody();
      }
    });
    secSet.append(pushBtn);

    if (FOH.pwa && FOH.pwa.renderInstallSection) {
      FOH.pwa.renderInstallSection(secSet);
    }

    secSet.append(renderPasswordChangeBox(session));

    const outBtn = el('button', 'btn danger', '🚪 ' + t('profLogout'));
    outBtn.type = 'button';
    outBtn.style.cssText = 'width:100%;margin-top:8px;';
    outBtn.addEventListener('click', async () => {
      const cleared = FOH.sessionAuth && FOH.sessionAuth.clearSession
        ? await FOH.sessionAuth.clearSession()
        : true;
      if (cleared === false) return;
      $('profileSheet').close();
      if (FOH.sessionAuth && FOH.sessionAuth.applyAuthUI) {
        FOH.sessionAuth.applyAuthUI();
      }
    });
    secSet.append(outBtn);
    container.append(secSet);
  }

  // ---- Sub-Renderer 5: Tab 3 Coordinator ----
  function renderSettingsTab(container, opts = {}) {
    const { session, staffRec, isMgr, ar } = opts;
    if (staffRec.pendingNameChange && staffRec.pendingNameChange.status === 'pending') {
      const pnc = staffRec.pendingNameChange;
      const banner = el('div', 'pending-approval-banner');
      banner.innerHTML =
        '<div class="pab-head">⏳ ' + (ar ? 'طلب تعديل الاسم قيد المراجعة' : 'Pending Manager Approval') + '</div>' +
        '<div class="pab-body">' +
        '<b>' + (ar ? 'الاسم المطلوب:' : 'Legal Name:') + '</b> ' + (FOH.escapeHtml(pnc.reqFullName || '—')) + '<br>' +
        '<b>' + (ar ? 'اللقب:' : 'Nickname:') + '</b> 🏷️ ' + (FOH.escapeHtml(pnc.reqNickname || '—')) +
        '</div>';
      container.append(banner);
    }
    renderIdentityForm(container, { session, staffRec, isMgr, ar });
    renderSystemPreferences(container, { session, isMgr, ar });
  }

  // ---- Sub-Renderer 6: Unified Standalone #profilePageView (Reuses Personal Card + Settings Tab) ----
  async function handleBranchSwitch(ar) {
    if (!FOH.sessionRefresh || !FOH.sessionAuth) return;
    const sess = getSession();
    if (!sess || !sess.accessToken) return;
    try {
      const options = await FOH.sessionRefresh.fetchMemberships(sess.accessToken);
      if (!options || options.length < 2) {
        FOH.edit.toast(ar ? 'حسابك مرتبط بفرع واحد حالياً.' : 'Your account has a single branch.');
        return;
      }
      const picked = await FOH.sessionRefresh.chooseMembership(options, '');
      if (!picked || picked.branchId === sess.branchId) return;
      const ok = await FOH.sessionAuth.switchBranch(picked.branchId);
      if (ok && FOH.cloudSync && FOH.cloudSync.syncFromCloud) await FOH.cloudSync.syncFromCloud();
      if (ok && FOH.app && FOH.app.render) FOH.app.render();
    } catch (err) {
      /* User cancelled picker or offline */
      if (String(err && err.message) !== 'BRANCH_SELECTION_REQUIRED' && FOH.edit) {
        FOH.edit.toast(ar ? 'تعذر تبديل الفرع أثناء عدم الاتصال.' : 'Unable to switch branch offline.');
      }
    }
  }

  function renderProfilePageView(container) {
    if (!container) return;
    container.replaceChildren();
    const sess = getSession() || {};
    const ar = isAr();
    const wrap = el('div', 'profile-page-shell');

    if (FOH.personalEmployeeCard && FOH.personalEmployeeCard.render) {
      wrap.append(FOH.personalEmployeeCard.render({
        sess, ar, showHrMeta: false,
        onOpenSchedule: () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('schedule'),
      }));
    }

    const quickRow = el('div', 'hub-quick-grid');
    const langBtn = el('button', 'btn', ar ? '🌐 English' : '🌐 العربية');
    langBtn.type = 'button';
    langBtn.addEventListener('click', () => {
      if (FOH.i18n && FOH.i18n.setLang) FOH.i18n.setLang(ar ? 'en' : 'ar');
      if (FOH.app && FOH.app.render) FOH.app.render();
    });
    const acadBtn = el('button', 'btn', ar ? '🎓 التدريب' : '🎓 Training');
    acadBtn.type = 'button';
    acadBtn.addEventListener('click', () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('academy'));
    const branchBtn = el('button', 'btn', ar ? '🏢 تبديل الفرع' : '🏢 Switch Branch');
    branchBtn.type = 'button';
    branchBtn.addEventListener('click', () => handleBranchSwitch(ar));
    quickRow.append(langBtn, acadBtn, branchBtn);
    wrap.append(quickRow);

    renderSystemPreferences(wrap, { session: sess, isMgr: Boolean(sess.isManager), ar });
    container.append(wrap);
  }

  // ---- Main Profile Sheet Coordinator ----

  FOH.profileDialogSettings = {
    renderSettingsTab,
    renderIdentityForm,
    renderSystemPreferences,
    renderPasswordChangeBox,
    renderProfilePageView,
  };
})(window.FOH = window.FOH || {});
