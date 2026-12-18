// foh-opening/js/domains/tasks/schedule-roster-export-ui.js
// Mobile Bottom-Sheet Schedule Image Preview & Direct WhatsApp Share UI (iOS Safari + Android Chrome PWA).
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const exp = () => FOH.scheduleRosterExport;
  const toast = (m) => { if (FOH.edit && FOH.edit.toast) FOH.edit.toast(m); };

  let activeObjectUrl = null;

  function revokePreviewUrl() {
    if (activeObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(activeObjectUrl);
    }
    activeObjectUrl = null;
  }

  function ensureExportDialog() {
    if (typeof document === 'undefined' || !document.body) return null;
    let dlg = document.getElementById('rosterExportSheet');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'rosterExportSheet';
      dlg.className = 'sheet roster-export-sheet';
      dlg.addEventListener('click', (e) => { if (e.target === dlg && dlg.close) dlg.close(); });
      dlg.addEventListener('close', revokePreviewUrl);
      document.body.append(dlg);
    }
    return dlg;
  }

  function resolveBranchName() {
    const sess = FOH.sessionAuth && FOH.sessionAuth.getSession ? FOH.sessionAuth.getSession() : null;
    return (sess && (sess.branchName || sess.tenantName)) || 'OpsFlow · CEEN';
  }

  async function tryFetchLiveCloudWeek(weekStart) {
    if (!FOH.dutyRosterClient || typeof FOH.dutyRosterClient.fetchWeek !== 'function') return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    try {
      const res = await FOH.dutyRosterClient.fetchWeek(weekStart);
      if (res && res.ok && res.data && Array.isArray(res.data.employees) && res.data.employees.length) {
        return res.data;
      }
    } catch {
      /* Offline or demo mode — fall back cleanly to local rosterData */
    }
    return null;
  }

  function buildScopeBar({ activeRole, useAllTeam, ar, onToggle }) {
    if (!activeRole || activeRole === 'ALL') return null;
    const bar = el('div', 'roster-export-scope-bar');
    const allBtn = el('button', 'date-chip' + (useAllTeam ? ' on' : ''), ar ? '👥 كل الفريق' : '👥 All Team');
    allBtn.type = 'button';
    allBtn.addEventListener('click', () => onToggle(true));
    const roleBtn = el('button', 'date-chip' + (!useAllTeam ? ' on' : ''), ar ? `🎯 قسم ${activeRole} فقط` : `🎯 ${activeRole} Only`);
    roleBtn.type = 'button';
    roleBtn.addEventListener('click', () => onToggle(false));
    bar.append(allBtn, roleBtn);
    return bar;
  }

  function openExportSheet({ rosterData, cloudWeek = null, activeRole = 'ALL', ar = true }) {
    const dlg = ensureExportDialog();
    if (!dlg || !exp()) return null;

    const sheetState = {
      cloudWeek,
      useAllTeam: true,
      jpgFile: null,
      pngBlob: null,
      model: null,
      busy: false,
    };

    const weekStart = (cloudWeek && cloudWeek.week_start) || (rosterData && rosterData.weekStart) || new Date().toISOString().slice(0, 10);

    async function renderBody(statusText) {
      revokePreviewUrl();
      const roleFilter = sheetState.useAllTeam ? 'ALL' : activeRole;
      const model = exp().normalizeRosterForExport({
        rosterData,
        cloudWeek: sheetState.cloudWeek,
        activeRole: roleFilter,
        branchName: resolveBranchName(),
        ar,
      });
      sheetState.model = model;

      dlg.replaceChildren();
      dlg.dir = ar ? 'rtl' : 'ltr';

      const head = el('div', 'roster-export-head');
      const titleWrap = el('div', 'roster-export-title-wrap');
      titleWrap.append(
        el('h3', 'roster-export-heading', ar ? '📤 تصدير ومشاركة الجدول للواتساب' : '📤 Export & Share Roster'),
        el('div', 'roster-export-sub', `${model.weekStart} — ${model.weekEnd} · ${model.rows.length} ${ar ? 'موظف' : 'staff'}`),
      );
      const closeBtn = el('button', 'btn tiny ghost', '✕');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', ar ? 'إغلاق' : 'Close');
      closeBtn.addEventListener('click', () => dlg.close && dlg.close());
      head.append(titleWrap, closeBtn);

      const metaRow = el('div', 'roster-export-meta-row');
      const srcBadge = el('span', 'dayoff-badge ' + (model.source === 'cloud' ? 'approved' : ''),
        model.source === 'cloud'
          ? (ar ? '☁️ نسخة السحابة الحية' : '☁️ Live Cloud Roster')
          : (ar ? '📱 جدول الفريق المحلي' : '📱 Local Team Roster'));
      const syncBtn = el('button', 'btn tiny ghost', ar ? '🔄 سحب آخر نسخة من السحابة' : '🔄 Pull Latest from Cloud');
      syncBtn.type = 'button';
      syncBtn.addEventListener('click', async () => {
        syncBtn.disabled = true;
        const fresh = await tryFetchLiveCloudWeek(weekStart);
        if (fresh) {
          sheetState.cloudWeek = fresh;
          toast(ar ? 'تم تحديث الجدول من السحابة ✓' : 'Pulled latest cloud roster ✓');
          await renderBody();
        } else {
          syncBtn.disabled = false;
          toast(ar ? 'لا يوجد اتصال سحابي حالياً — يتم عرض النسخة المحلية' : 'Cloud unavailable — showing local roster');
        }
      });
      metaRow.append(srcBadge, syncBtn);

      const scopeBar = buildScopeBar({
        activeRole,
        useAllTeam: sheetState.useAllTeam,
        ar,
        onToggle: (all) => { sheetState.useAllTeam = all; void renderBody(); },
      });

      const previewWrap = el('div', 'roster-export-preview-wrap');
      const statusEl = el('div', 'roster-export-status', statusText || (ar ? '⏳ جاري تجهيز صورة الجدول...' : '⏳ Rendering schedule image...'));
      previewWrap.append(statusEl);

      const actionsCol = el('div', 'roster-export-actions-col');
      const shareBtn = el('button', 'btn btn-whatsapp-primary', ar ? '📤 شير الصورة مباشرة على واتساب' : '📤 Share Image to WhatsApp');
      shareBtn.type = 'button';
      shareBtn.disabled = true;

      const secondaryRow = el('div', 'roster-export-secondary-row');
      const saveBtn = el('button', 'btn roster-export-sec-btn', ar ? '💾 حفظ الصورة (JPG)' : '💾 Save Image (JPG)');
      saveBtn.type = 'button';
      saveBtn.disabled = true;

      const textBtn = el('button', 'btn roster-export-sec-btn', ar ? '💬 إرسال ملخص نصي' : '💬 WhatsApp Text');
      textBtn.type = 'button';
      textBtn.addEventListener('click', async () => {
        const txt = exp().buildWhatsAppRosterText(model, ar);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          try { await navigator.clipboard.writeText(txt); } catch { /* Ignore clipboard permission block */ }
        }
        window.open(exp().buildWhatsAppShareUrl(txt), '_blank', 'noopener,noreferrer');
        toast(ar ? 'تم فتح واتساب مع ملخص الجدول ✓' : 'Opened WhatsApp with schedule summary ✓');
      });

      secondaryRow.append(saveBtn, textBtn);
      actionsCol.append(shareBtn, secondaryRow);

      dlg.append(head, metaRow);
      if (scopeBar) dlg.append(scopeBar);
      dlg.append(previewWrap, actionsCol);

      try {
        const jpgRes = await exp().renderRosterBlob(model, 'image/jpeg', 0.94);
        const pngRes = await exp().renderRosterBlob(model, 'image/png', 1.0);
        sheetState.jpgFile = jpgRes.file;
        sheetState.pngBlob = pngRes.blob;
        activeObjectUrl = URL.createObjectURL(jpgRes.blob);

        const img = document.createElement('img');
        img.className = 'roster-export-img';
        img.src = activeObjectUrl;
        img.alt = ar ? 'معاينة صورة جدول الدوام' : 'Weekly roster preview image';
        previewWrap.replaceChildren(img);

        shareBtn.disabled = false;
        saveBtn.disabled = false;
        shareBtn.addEventListener('click', async () => {
          if (sheetState.busy) return;
          sheetState.busy = true;
          shareBtn.disabled = true;
          const res = await exp().shareRosterImage({
            file: sheetState.jpgFile,
            pngBlob: sheetState.pngBlob,
            title: ar ? `جدول دوام الفريق (${model.weekStart})` : `Weekly Roster (${model.weekStart})`,
            text: ar ? `جدول دوام الأسبوع ${model.weekStart} — ${model.weekEnd}` : `Weekly schedule ${model.weekStart} — ${model.weekEnd}`,
            ar,
          });
          sheetState.busy = false;
          shareBtn.disabled = false;
          toast(res.message);
        });
        saveBtn.addEventListener('click', () => {
          exp().downloadRosterFile(sheetState.jpgFile, jpgRes.fileName);
          toast(ar ? 'تم حفظ صورة الجدول JPG ✓' : 'Saved JPG roster image ✓');
        });
      } catch {
        statusEl.textContent = ar ? 'تعذر إنشاء الصورة على هذا الجهاز — يمكنك استخدام الملخص النصي.' : 'Could not render image — use WhatsApp Text summary.';
      }
    }

    if (dlg.showModal) dlg.showModal();
    void renderBody().then(async () => {
      if (!sheetState.cloudWeek) {
        const fresh = await tryFetchLiveCloudWeek(weekStart);
        if (fresh && dlg.open) {
          sheetState.cloudWeek = fresh;
          await renderBody();
        }
      }
    });
    return dlg;
  }

  FOH.scheduleRosterExportUi = { openExportSheet };
})(window.FOH = window.FOH || {});
