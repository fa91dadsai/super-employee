// foh-opening/js/domains/cloud/cloud-sync-listeners.js
// DOM listeners → outbox-lane writes (ticks, task logs, breakage, blind counts), login UI and sync triggers.
(function () {
  'use strict';

  window.FOH = window.FOH || {};

  const $ = (id) => document.getElementById(id);
  const S = FOH.state;
  const t = (k) => (FOH.i18n && FOH.i18n.t ? FOH.i18n.t(k) : k);
  const BASE = '/v1/foh-opening';

  const getSession = () => (FOH.sessionAuth && FOH.sessionAuth.getSession ? FOH.sessionAuth.getSession() : null);
  const myName = () => String((getSession() && getSession().displayName) || (S.me && S.me.name) || 'Staff').slice(0, 120);
  const nowHM = () => (FOH.time.ammanNowHM ? FOH.time.ammanNowHM() : FOH.time.nowHM());

  function getSheetType() {
    if (FOH.threeShifts && FOH.threeShifts.getActiveSheetType) return FOH.threeShifts.getActiveSheetType();
    const closing = FOH.opsLifecycle && FOH.opsLifecycle.isClosingSheetActive && FOH.opsLifecycle.isClosingSheetActive();
    return closing ? 'closing' : 'opening';
  }

  // Outbox lane: persist first (survives reloads/offline), then try to send now.
  function queueWrite(op) {
    if (!FOH.cloudOutbox || !FOH.cloudOutbox.enqueue) return null;
    const item = FOH.cloudOutbox.enqueue(op);
    if (item && FOH.cloudOutbox.flush) FOH.cloudOutbox.flush();
    return item;
  }

  function broadcast(type, payload) {
    if (FOH.cloudRealtime && FOH.cloudRealtime.broadcast) FOH.cloudRealtime.broadcast(type, payload);
  }

  function queueTick(itemIds, checked, withLeads) {
    const sheetType = getSheetType();
    const body = { business_date: S.date, sheet_type: sheetType, item_ids: itemIds, checked, at_hm: nowHM(), by_name: myName() };
    if (withLeads) {
      if (S.run.supervisor) body.supervisor_name = String(S.run.supervisor).slice(0, 300);
      if (S.run.captain) body.captain_name = String(S.run.captain).slice(0, 300);
      if (S.run.assistant) body.assistant_name = String(S.run.assistant).slice(0, 300);
    }
    if (sheetType === 'closing' && FOH.sheetState && FOH.sheetState.saveClosingRun) FOH.sheetState.saveClosingRun(S.date, S.run);
    queueWrite({ method: 'POST', path: BASE + '/runs/tick', body, businessDate: S.date, sheetType });
    return body;
  }

  function taskOccurrence(taskId) {
    const states = FOH.tasksView && FOH.tasksView.todayStates ? FOH.tasksView.todayStates() : [];
    const st = states.find((s) => s.task && s.task.id === taskId);
    return (st && st.occ) || S.date;
  }

  function onChecklistChange(ev) {
    const cb = ev.target;
    if (!cb || cb.type !== 'checkbox') return;
    if (cb.dataset.id) {
      const body = queueTick([cb.dataset.id], Boolean(cb.checked), true);
      broadcast('TASK_TICKED', { itemId: cb.dataset.id, checked: body.checked, byName: body.by_name, sheetType: body.sheet_type, at: body.at_hm });
    } else if (cb.dataset.task) {
      queueWrite({ method: 'POST', path: BASE + '/tasks/toggle', body: {
        task_id: cb.dataset.task, occurrence_date: taskOccurrence(cb.dataset.task), done_date: S.date,
        done: Boolean(cb.checked), at_hm: nowHM(), by_name: myName(),
      } });
    }
  }

  function wireChecklistCloudSync() {
    ['sections', 'today', 'mine', 'sched'].forEach((cid) => {
      if ($(cid)) $(cid).addEventListener('change', onChecklistChange);
    });
    if (!$('sections')) return;
    $('sections').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-act="checkall"]');
      if (!b || !b.dataset.id) return;
      const at = FOH.model.locate({ sections: FOH.preview.sections() }, b.dataset.id);
      if (!at || !at.item.children || !at.item.children.length) return;
      queueTick(at.item.children.map((c) => c.id).slice(0, 200), true, false);
    });
  }

  function breakageLabel(report) {
    if (report.itemLabel) return report.itemLabel;
    const found = FOH.invStore && FOH.invStore.findVariant ? FOH.invStore.findVariant(S.inv, report.variantId) : null;
    if (!found) return String(report.variantId);
    const variant = FOH.invStore.variantLabel ? FOH.invStore.variantLabel(found.item, found.variant) : '';
    return (found.item.name || found.item.nameAr || '') + (variant ? ' · ' + variant : '');
  }

  function queueBreakage(report) {
    if (!report || report.cloudOpId) return;
    const body = {
      variant_id: report.variantId,
      item_label: breakageLabel(report).slice(0, 240),
      condition: report.cond === 'repair' ? 'repair' : 'writeoff',
      qty: report.qty,
      note: String(report.note || '').slice(0, 300),
      by_name: String(report.by || myName()).slice(0, 120),
      count_week_key: report.countKey || null,
      count_category_id: report.countCat || null,
    };
    const item = queueWrite({ method: 'POST', path: BASE + '/breakage', body, photoId: report.photo || null, photoField: 'photo_data' });
    if (!item) return;
    report.cloudOpId = item.opId;
    if (FOH.invStore && FOH.invStore.save) FOH.invStore.save(S.inv);
    broadcast('BREAKAGE_REPORTED', { reportId: report.id, byName: body.by_name, qty: report.qty, cond: body.condition });
  }

  const toCount = (v) => (Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : 0);

  function blindCountBody(w, catId, entry, mode) {
    const lines = {};
    const linePhotoIds = {};
    Object.entries(entry.lines || {}).forEach(([vid, l]) => {
      const line = l || {};
      lines[vid] = { good: toCount(line.good), repair: toCount(line.repair), writeoff: toCount(line.writeoff), photo: '', unsure: Boolean(line.unsure) };
      if (line.photo) linePhotoIds[vid] = line.photo;
    });
    const body = {
      category_id: catId,
      mode,
      by_name: String(entry.by || myName()).slice(0, 120),
      submitted_at: String(entry.submittedAt).slice(0, 40),
      lines,
      damage_report_ids: (entry.damageReportIds || []).slice(0, 200),
    };
    const sess = getSession();
    if (sess && sess.capabilities && Number.isInteger(w.cloudRevision)) body.expected_revision = w.cloudRevision;
    return { body, linePhotoIds };
  }

  function queueEntry(weekKey, w, catId, entry, mode) {
    if (!entry || !entry.submittedAt || entry._cloudSynced || entry._cloudQueued) return;
    const { body, linePhotoIds } = blindCountBody(w, catId, entry, mode);
    const path = BASE + '/inventory/weeks/' + encodeURIComponent(weekKey) + '/submit';
    const item = queueWrite({ method: 'POST', path, body, linePhotoIds });
    if (!item) return;
    entry._cloudQueued = item.opId;
    if (FOH.invStore && FOH.invStore.save) FOH.invStore.save(S.inv);
    broadcast('INVENTORY_COUNT_SUBMITTED', { weekKey, catId, mode, byName: body.by_name });
  }

  function queueBlindCounts() {
    if (!S.inv || !S.inv.weeks) return;
    Object.entries(S.inv.weeks).forEach(([weekKey, w]) => {
      if (!w) return;
      Object.entries(w.counts || {}).forEach(([catId, entry]) => queueEntry(weekKey, w, catId, entry, 'count'));
      Object.entries(w.recounts || {}).forEach(([catId, entry]) => queueEntry(weekKey, w, catId, entry, 'recount'));
    });
  }

  // Post-ACK bookkeeping: blind-count _cloudSynced and breakage cloud ids come from confirmed sends only.
  function onOutboxAck(ev) {
    const detail = (ev && ev.detail) || {};
    if (!S.inv || !detail.opId) return;
    let dirty = false;
    (S.inv.breakage || []).forEach((b) => {
      if (b.cloudOpId !== detail.opId) return;
      b.cloudId = (detail.data && detail.data.id) || b.cloudId;
      b.hasPhoto = Boolean(b.photo) || Boolean(b.hasPhoto);
      dirty = true;
    });
    Object.values(S.inv.weeks || {}).forEach((w) => ['counts', 'recounts'].forEach((bucket) => {
      Object.values((w && w[bucket]) || {}).forEach((entry) => {
        if (!entry || entry._cloudQueued !== detail.opId) return;
        entry._cloudSynced = true;
        delete entry._cloudQueued;
        dirty = true;
      });
    }));
    if (dirty && FOH.invStore && FOH.invStore.save) FOH.invStore.save(S.inv);
  }

  function wireInventoryCloudSync() {
    if ($('breakSheet')) {
      $('breakSheet').addEventListener('close', () => {
        if ($('breakSheet').returnValue !== 'save') return;
        // breakage.js saves on the same close event; read the record after it lands.
        setTimeout(() => queueBreakage(S.inv.breakage[S.inv.breakage.length - 1]), 0);
      });
    }
    if ($('countSheet')) $('countSheet').addEventListener('close', queueBlindCounts);
    window.addEventListener('foh:outbox-ack', onOutboxAck);
    const countBody = $('countBody');
    if (countBody && window.MutationObserver && FOH.batchTally && FOH.batchTally.injectBatchCounter) {
      new MutationObserver(() => FOH.batchTally.injectBatchCounter()).observe(countBody, { childList: true });
    }
  }

  // Online / foreground → flush queue then re-hydrate; badge stays current.
  function wireSyncTriggers() {
    const resume = () => {
      const sess = getSession();
      if (!sess || !sess.accessToken) return;
      Promise.resolve(FOH.cloudOutbox && FOH.cloudOutbox.flush ? FOH.cloudOutbox.flush() : null).then(() => {
        if (FOH.cloudSync && FOH.cloudSync.scheduleResync) FOH.cloudSync.scheduleResync(300);
      });
    };
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') resume();
    });
    if (FOH.outboxDiagnostics && FOH.outboxDiagnostics.init) FOH.outboxDiagnostics.init();
  }

  async function onLoginSubmit(e) {
    e.preventDefault();
    $('loginError').hidden = true;
    try {
      await FOH.sessionAuth.authenticate($('loginUser').value, $('loginPass').value, $('loginRemember').checked);
      $('loginPass').value = '';
      FOH.sessionAuth.applyAuthUI();
      const sess = getSession();
      if (sess && !sess.isManager) S.view = 'mine';
      FOH.app.render();
      if (FOH.cloudRealtime && FOH.cloudRealtime.connect) FOH.cloudRealtime.connect();
      const flushP = FOH.cloudOutbox && FOH.cloudOutbox.flush ? FOH.cloudOutbox.flush() : Promise.resolve();
      Promise.resolve(flushP).finally(() => {
        if (FOH.cloudSync && FOH.cloudSync.syncFromCloud) FOH.cloudSync.syncFromCloud();
      });
    } catch (err) {
      $('loginError').textContent = (err && err.message) || t('loginInvalid');
      $('loginError').hidden = false;
    }
  }

  function wireLoginChrome() {
    if ($('loginEyeBtn')) {
      $('loginEyeBtn').addEventListener('click', () => {
        const p = $('loginPass');
        p.type = p.type === 'password' ? 'text' : 'password';
      });
    }
    if ($('loginThemeBtn')) {
      $('loginThemeBtn').addEventListener('click', () => {
        FOH.sessionAuth.setTheme(document.body.classList.contains('dark') ? 'light' : 'dark');
      });
    }
    if ($('loginLangBtn')) {
      $('loginLangBtn').addEventListener('click', () => {
        FOH.i18n.setLang(FOH.i18n.lang === 'ar' ? 'en' : 'ar');
        FOH.sessionAuth.renderLoginScreen();
        FOH.app.render();
      });
    }
  }

  function wireAuthAndProfileUI() {
    if ($('loginForm')) $('loginForm').addEventListener('submit', onLoginSubmit);
    wireLoginChrome();
    if ($('profileBtn')) $('profileBtn').addEventListener('click', () => FOH.profileDialog && FOH.profileDialog.openProfile());
    if ($('profCloseBtn')) $('profCloseBtn').addEventListener('click', () => $('profileSheet').close());
    if ($('profileSheet')) {
      $('profileSheet').addEventListener('click', (e) => e.target === $('profileSheet') && $('profileSheet').close());
    }
    wireSyncTriggers();
  }

  FOH.cloudSyncListeners = {
    wireChecklistCloudSync,
    wireInventoryCloudSync,
    wireAuthAndProfileUI,
    queueTick,
    queueBreakage,
    queueBlindCounts,
  };
})();
