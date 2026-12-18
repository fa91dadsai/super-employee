// foh-opening/js/domains/tasks/schedule-roster-builder-ui.js
// Desktop-independent Mobile Cloud Roster Builder (Copy Last Week, Tap-Cell Picker, 409 Recovery & Publish Preview).
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const client = () => FOH.dutyRosterClient;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang !== 'en' : true);
  const pick = (en, ar) => (isAr() ? ar : en);
  const toast = (m) => { if (FOH.edit && FOH.edit.toast) FOH.edit.toast(m); };

  const state = {
    weekStart: null,
    weekData: null,
    loading: false,
    errorMsg: '',
    conflictKeys: new Set(),
    pendingRecoveryChanges: null,
  };

  function defaultWeekStart() {
    const today = (FOH.time && FOH.time.businessDateISO && FOH.time.businessDateISO()) || new Date().toISOString().slice(0, 10);
    const startDay = (FOH.cloudHydrate && FOH.cloudHydrate.getWeekStartDay && FOH.cloudHydrate.getWeekStartDay()) || 'SATURDAY';
    return client().weekStartFor(today, startDay);
  }

  function formatCellChip(assignment, presetById) {
    if (!assignment) return { cls: 'is-empty', txt: '+' };
    const p = assignment.preset_id ? presetById.get(assignment.preset_id) : null;
    const lock = assignment.is_locked ? '🔒 ' : '';
    if (p && p.kind !== 'work') return { cls: 'is-off', txt: lock + (p.name || 'OFF') };
    const hm = (p && p.start_time) || assignment.custom_start || '';
    const shortName = (p && p.name) || (hm ? hm.slice(0, 5) : pick('Shift', 'شفت'));
    return { cls: 'is-work', txt: lock + shortName.slice(0, 10) };
  }

  function ensurePreviewDialog() {
    if (typeof document === 'undefined' || !document.body) return null;
    let dlg = document.getElementById('rosterPublishDialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'rosterPublishDialog';
      dlg.className = 'sheet tip-wizard-sheet';
      dlg.addEventListener('click', (e) => { if (e.target === dlg && dlg.close) dlg.close(); });
      document.body.append(dlg);
    }
    return dlg;
  }

  async function openPublishPreviewModal({ weekStart, onPublished }) {
    const dlg = ensurePreviewDialog();
    const res = await client().fetchPublishPreview(weekStart);
    if (!res.ok || !res.data) {
      toast((res.error && res.error.message) || pick('Failed to load publish preview', 'تعذر تحميل معاينة النشر'));
      return res;
    }
    const pv = res.data;
    const blocking = (pv.issues || []).filter((i) => i.severity === 'blocking');
    const warnings = (pv.issues || []).filter((i) => i.severity === 'warning');
    if (!dlg) return res;

    dlg.replaceChildren();
    const head = el('div', 'tip-wizard-head');
    const closeBtn = el('button', 'btn tiny ghost', '✕');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => dlg.close && dlg.close());
    head.append(el('h3', '', pick(`🚀 Publish Preview (${pv.week_start})`, `🚀 معاينة النشر (${pv.week_start})`)), closeBtn);

    const stats = el('div', 'muted', pick(
      `Revision #${pv.base_revision} · ${pv.cell_count} cells · ${(pv.changes || []).length} changes`,
      `الإصدار #${pv.base_revision} · ${pv.cell_count} خلية · ${(pv.changes || []).length} تعديل`
    ));
    const listBox = el('div', 'roster-issue-list');
    (pv.issues || []).forEach((iss) => {
      const msg = FOH.fmt && FOH.fmt.glossary ? FOH.fmt.glossary('publishIssue', iss.code) : iss.code;
      listBox.append(el('div', 'roster-issue-row ' + iss.severity, `${iss.severity === 'blocking' ? '⛔' : '⚠️'} ${iss.business_date} · ${msg}`));
    });
    if (!(pv.issues || []).length) listBox.append(el('div', 'dayoff-badge approved', pick('✓ Ready to publish cleanly', '✓ الجدول جاهز للنشر دون تعارضات')));

    let confirmWarnings = !warnings.length;
    const warnCheckRow = el('label', 'roster-warn-confirm');
    if (warnings.length && !blocking.length) {
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.addEventListener('change', () => { confirmWarnings = chk.checked; pubBtn.disabled = !confirmWarnings; });
      warnCheckRow.append(chk, el('span', '', pick(`Confirm ${warnings.length} warning(s) and publish`, `تأكيد ${warnings.length} تحذير(ات) والمتابعة للنشر`)));
    }

    const pubBtn = el('button', 'btn primary', pick('🚀 Publish Now', '🚀 نشر الجدول الآن'));
    pubBtn.type = 'button';
    pubBtn.disabled = blocking.length > 0 || (warnings.length > 0 && !confirmWarnings);
    pubBtn.addEventListener('click', async () => {
      pubBtn.disabled = true;
      const pubRes = await client().publishWeek({
        weekStart, baseRevision: pv.base_revision, draftFingerprint: pv.draft_fingerprint, confirmWarnings,
      });
      pubBtn.disabled = false;
      if (pubRes.ok) {
        toast(pick('Roster published ✓', 'تم نشر الجدول بنجاح ✓'));
        if (dlg.close) dlg.close();
        if (onPublished) onPublished(pubRes.data);
      } else {
        toast((pubRes.error && pubRes.error.message) || pick('Publish failed', 'فشل النشر'));
      }
    });

    dlg.append(head, stats, listBox, warnCheckRow, pubBtn);
    if (dlg.showModal) dlg.showModal();
    return res;
  }

  function handleCellTap({ emp, dateStr, existing, presets, onChanged }) {
    if (!FOH.modalPicker || !FOH.modalPicker.open) return;
    const items = presets.filter((p) => !p.archived_at).map((p) => ({
      value: `preset:${p.id}`,
      label: p.name,
      badge: p.kind === 'work' ? `${(p.start_time || '').slice(0, 5)}–${(p.end_time || '').slice(0, 5)}` : p.kind.toUpperCase(),
    }));
    if (existing) {
      items.push({ value: existing.is_locked ? 'unlock' : 'lock', label: existing.is_locked ? pick('🔓 Unlock Cell', '🔓 فك القفل') : pick('🔒 Lock Cell', '🔒 قفل الخلية') });
      if (!existing.is_locked) items.push({ value: 'clear', label: pick('🗑 Clear Cell', '🗑 مسح الخلية') });
    }
    FOH.modalPicker.open({
      title: `${emp.display_name} · ${dateStr}`,
      icon: '📅',
      items,
      onSelect: async (val) => {
        if (val === 'lock' || val === 'unlock') {
          const lr = await client().setLocks({ locked: val === 'lock', targets: [{ business_date: dateStr, employee_id: emp.id, expected_version: existing.version }] });
          toast(lr.ok ? pick('Lock updated', 'تم تحديث القفل') : ((lr.error && lr.error.message) || 'Lock failed'));
          if (lr.ok) onChanged();
          return;
        }
        if (val === 'clear') {
          const cr = await client().saveAssignmentsBatch([{ action: 'clear', business_date: dateStr, employee_id: emp.id, expected_version: existing.version }]);
          toast(cr.ok ? pick('Cell cleared', 'تم مسح الخلية') : ((cr.error && cr.error.message) || 'Clear failed'));
          if (cr.ok) onChanged();
          return;
        }
        const preset = presets.find((p) => `preset:${p.id}` === val);
        if (!preset) return;
        const posId = preset.kind === 'work' ? ((existing && existing.position_id) || emp.position_id || null) : null;
        if (preset.kind === 'work' && !posId) {
          toast(pick('Assign a position to this employee before scheduling a work shift', 'عيّن دوراً وظيفياً للموظف أولاً قبل جدولة شفت عمل'));
          return;
        }
        const sr = await client().saveAssignmentsBatch([{
          action: 'set', business_date: dateStr, employee_id: emp.id,
          expected_version: existing ? existing.version : null, position_id: posId, preset_id: preset.id, presetKind: preset.kind, custom: null,
        }]);
        if (sr.status === 409) state.conflictKeys = new Set(sr.conflictKeys.length ? sr.conflictKeys : [`${emp.id}|${dateStr}`]);
        toast(sr.ok ? pick('Saved ✓', 'تم الحفظ ✓') : ((sr.error && sr.error.message) || 'Save failed'));
        if (sr.ok) state.conflictKeys.clear();
        onChanged();
      },
    });
  }

  async function runCopyLastWeek(onChanged) {
    const prevStart = client().addDaysISO(state.weekStart, -7);
    const [prevRes, curRes] = await Promise.all([client().fetchWeek(prevStart), client().fetchWeek(state.weekStart)]);
    if (!prevRes.ok || !curRes.ok) {
      toast(pick('Online connection needed to copy last week', 'يلزم اتصال بالإنترنت لنسخ الأسبوع الماضي'));
      return;
    }
    const plan = client().buildCopyLastWeekChanges({ prevWeek: prevRes.data, targetWeek: curRes.data });
    if (plan.missingPosition.length) toast(pick(`${plan.missingPosition.length} work cell(s) skipped (missing position)`, `تجاوز ${plan.missingPosition.length} خلية لعدم تعيين الدور الوظيفي`));
    if (!plan.changes.length) { toast(pick('No eligible cells to copy', 'لا توجد خلايا قابلة للنسخ')); return; }

    const res = await client().saveAssignmentsBatch(plan.changes);
    if (res.status === 409) {
      state.conflictKeys = new Set(res.conflictKeys);
      state.pendingRecoveryChanges = plan.changes;
      toast(pick('Conflict detected on edited cells — choose recovery below', 'حدث تعارض مع خلايا محدثة — استخدم خيار المعالجة بالأسفل'));
      onChanged();
      return;
    }
    toast(res.ok ? pick(`Copied ${res.saved.length} cells ✓`, `تم نسخ ${res.saved.length} خلية ✓`) : ((res.error && res.error.message) || 'Copy failed'));
    state.conflictKeys.clear();
    state.pendingRecoveryChanges = null;
    onChanged();
  }

  async function loadAndRender(root) {
    if (!state.weekStart) state.weekStart = defaultWeekStart();
    state.loading = true;
    renderCloudBuilder(root, true);
    const res = await client().fetchWeek(state.weekStart);
    state.loading = false;
    if (res.ok && res.data) { state.weekData = res.data; state.errorMsg = ''; }
    else { state.errorMsg = (res.error && res.error.message) || pick('Offline or unauthorized', 'يتطلب اتصالاً مباشراً وصلاحية الجدول'); }
    renderCloudBuilder(root, true);
  }

  function renderRecoveryBanner(root) {
    if (!state.pendingRecoveryChanges) return el('div', '');
    const bar = el('div', 'dispatch-confirm-banner');
    bar.append(el('span', '', pick('Some cells changed before copy finished.', 'تغيرت بعض الخلايا قبل اكتمال النسخ.')));
    const btn = el('button', 'btn tiny primary', pick('Apply Remaining Empty Cells', 'تطبيق الخلايا الفارغة المتبقية'));
    btn.type = 'button';
    btn.addEventListener('click', async () => {
      const fresh = await client().fetchWeek(state.weekStart);
      if (!fresh.ok) return;
      const filtered = client().filterEmptyOnlyChanges(state.pendingRecoveryChanges, fresh.data);
      state.pendingRecoveryChanges = null;
      state.conflictKeys.clear();
      if (filtered.length) await client().saveAssignmentsBatch(filtered);
      loadAndRender(root);
    });
    bar.append(btn);
    return bar;
  }

  function renderCloudBuilder(root, skipFetch) {
    if (!root) return;
    if (!state.weekStart) state.weekStart = defaultWeekStart();
    if (!skipFetch && !state.weekData && !state.loading) { loadAndRender(root); return; }
    root.replaceChildren();

    const bar = el('div', 'roster-builder-bar');
    const prev = el('button', 'emp-week-nav-btn', '‹');
    prev.type = 'button';
    prev.addEventListener('click', () => { state.weekStart = client().addDaysISO(state.weekStart, -7); state.weekData = null; loadAndRender(root); });
    const next = el('button', 'emp-week-nav-btn', '›');
    next.type = 'button';
    next.addEventListener('click', () => { state.weekStart = client().addDaysISO(state.weekStart, 7); state.weekData = null; loadAndRender(root); });
    const copyBtn = el('button', 'btn tiny', pick('📋 Copy Last Week', '📋 نسخ الأسبوع الماضي'));
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => runCopyLastWeek(() => loadAndRender(root)));
    const pubBtn = el('button', 'btn tiny primary', pick('🚀 Publish Week', '🚀 نشر الجدول'));
    pubBtn.type = 'button';
    pubBtn.addEventListener('click', () => openPublishPreviewModal({ weekStart: state.weekStart, onPublished: () => loadAndRender(root) }));
    bar.append(prev, el('strong', '', state.weekStart), next, copyBtn, pubBtn);
    if (state.weekData && FOH.scheduleRosterExportUi && typeof FOH.scheduleRosterExportUi.openExportSheet === 'function') {
      const waBtn = el('button', 'btn tiny mgr-export-trigger-btn', pick('📤 WhatsApp', '📤 صورة واتساب'));
      waBtn.type = 'button';
      waBtn.addEventListener('click', () => FOH.scheduleRosterExportUi.openExportSheet({ cloudWeek: state.weekData, activeRole: 'ALL', ar: isAr() }));
      bar.append(waBtn);
    }
    root.append(bar, renderRecoveryBanner(root));

    if (state.loading) { root.append(el('div', 'muted', pick('⏳ Loading cloud roster...', '⏳ جاري تحميل الجدول السحابي...'))); return; }
    if (state.errorMsg || !state.weekData) { root.append(el('div', 'card muted', state.errorMsg || pick('No roster data.', 'لا توجد بيانات.'))); return; }

    const week = state.weekData;
    const dates = Array.from({ length: 7 }, (_, i) => client().addDaysISO(week.week_start, i));
    const presetById = new Map((week.presets || []).map((p) => [p.id, p]));
    const cellMap = new Map((week.assignments || []).map((a) => [`${a.employee_id}|${a.business_date}`, a]));

    const grid = el('div', 'roster-cloud-grid');
    (week.employees || []).forEach((emp) => {
      const card = el('div', 'dayoff-item mgr-emp-week-card');
      card.append(el('strong', '', `👤 ${emp.display_name}`));
      const strip = el('div', 'mgr-emp-7strip');
      dates.forEach((dt) => {
        const cellKey = `${emp.id}|${dt}`;
        const existing = cellMap.get(cellKey) || null;
        const chipMeta = formatCellChip(existing, presetById);
        const btn = el('button', `mgr-emp-day-chip ${chipMeta.cls}${state.conflictKeys.has(cellKey) ? ' roster-conflict-cell' : ''}`, '');
        btn.type = 'button';
        btn.append(el('small', '', dt.slice(5)), el('strong', '', chipMeta.txt));
        btn.addEventListener('click', () => handleCellTap({ emp, dateStr: dt, existing, presets: week.presets || [], onChanged: () => loadAndRender(root) }));
        strip.append(btn);
      });
      card.append(strip);
      grid.append(card);
    });
    root.append(grid);
  }

  FOH.scheduleRosterBuilderUi = { renderCloudBuilder, openPublishPreviewModal };
})(window.FOH = window.FOH || {});
