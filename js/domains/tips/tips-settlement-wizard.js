// foh-opening/js/domains/tips/tips-settlement-wizard.js
// Desktop-Independent Mobile Tip Week Create, Sync, Conflict Resolution & 2-Step Close+Publish Wizard (zero Step-Up on mobile).
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const store = () => FOH.tipsCloudStore;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : false);
  const pick = (en, ar) => (isAr() ? ar : en);
  const toast = (m) => { if (FOH.edit && FOH.edit.toast) FOH.edit.toast(m); };
  const fmtJod = (fils) => (store() ? store().formatSignedJod(fils) : (Number(fils || 0) / 1000).toFixed(3));
  const newUuid = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const rnd = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
    return `${rnd()}${rnd()}-${rnd()}-4${rnd().slice(1)}-8${rnd().slice(1)}-${rnd()}${rnd()}${rnd()}`;
  };

  function ensureWizardDialog() {
    if (typeof document === 'undefined' || !document.body) return null;
    let dlg = document.getElementById('tipWizardSheet');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'tipWizardSheet';
      dlg.className = 'sheet tip-wizard-sheet';
      dlg.addEventListener('click', (e) => { if (e.target === dlg && dlg.close) dlg.close(); });
      document.body.append(dlg);
    }
    return dlg;
  }

  function renderWizardHeader(dlg, titleText) {
    const head = el('div', 'tip-wizard-head');
    const closeBtn = el('button', 'btn tiny ghost', '✕');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => dlg && dlg.close && dlg.close());
    head.append(el('h3', '', titleText), closeBtn);
    return head;
  }

  function renderConflictCard({ row, empName, curDetail, redraw }) {
    const card = el('div', 'tip-conflict-card');
    card.append(el('strong', '', `${empName} · ${row.business_date} (${row.status})`));
    const btnRow = el('div', 'tips-chip-row');
    ['WORKED', 'OFF', 'ABSENT', 'SICK', 'VACATION'].forEach((status) => {
      const b = el('button', 'btn tiny', FOH.fmt && FOH.fmt.glossary ? FOH.fmt.glossary('attendance', status.toLowerCase()) || status : status);
      b.type = 'button';
      b.addEventListener('click', async () => {
        btnRow.querySelectorAll('button').forEach((x) => { x.disabled = true; });
        const res = await store().saveCloudAttendanceBatch({
          weekId: curDetail.week.id,
          entries: [{ week_employee_id: row.week_employee_id, business_date: row.business_date, status, resolve_conflict: true }],
          idempotencyKey: newUuid(),
        });
        if (res.ok && res.data) {
          toast(pick('Conflict resolved ✓', 'تمت معالجة التعارض ✓'));
          redraw(res.data, null);
        } else {
          toast((res.error && res.error.message) || 'Resolution failed');
          redraw(curDetail, null);
        }
      });
      btnRow.append(b);
    });
    card.append(btnRow);
    return card;
  }

  function renderStep1({ dlg, curDetail, syncReport, onUpdate, redraw, goStep2 }) {
    dlg.replaceChildren(renderWizardHeader(dlg, pick('⚖️ Close Tip Week — Step 1/2', '⚖️ إقفال أسبوع التبس — خطوة ١/٢')));
    const calc = curDetail.calculation || {};
    const empById = new Map((curDetail.employees || []).map((e) => [e.id, e.employee_name_snapshot || 'Staff']));
    const conflicts = (curDetail.attendance || []).filter((a) => a.sync_conflict);
    const blockers = calc.close_blockers || [];

    const syncBtn = el('button', 'btn', pick('🔄 Sync Attendance from Published Roster', '🔄 مزامنة الحضور من الجدول المنشور'));
    syncBtn.type = 'button';
    syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      const res = await store().syncCloudRosterAttendance({ weekId: curDetail.week.id, overwriteConflicts: false, idempotencyKey: newUuid() });
      syncBtn.disabled = false;
      if (res.ok && res.data && res.data.week) {
        onUpdate(res.data.week);
        redraw(res.data.week, res.data.report || null);
      } else {
        toast((res.error && res.error.message) || 'Sync failed');
      }
    });
    dlg.append(syncBtn);

    if (syncReport) {
      dlg.append(el('div', 'muted', pick(
        `Synced: ${syncReport.updated_count} updated, ${syncReport.created_count} created, ${syncReport.conflict_count} conflicts`,
        `تمت المزامنة: ${syncReport.updated_count} محدث، ${syncReport.created_count} جديد، ${syncReport.conflict_count} تعارض`
      )));
    }
    if (conflicts.length) {
      const cSec = el('div', 'tip-wizard-section');
      cSec.append(el('h4', '', pick(`⚠️ Sync Conflicts (${conflicts.length})`, `⚠️ تعارضات المزامنة (${conflicts.length})`)));
      conflicts.forEach((row) => cSec.append(renderConflictCard({
        row, empName: empById.get(row.week_employee_id) || 'Staff', curDetail,
        redraw: (nextD, rep) => { onUpdate(nextD); redraw(nextD, rep); },
      })));
      dlg.append(cSec);
    }
    if (blockers.length) {
      const bSec = el('div', 'tips-blocker-banner');
      blockers.forEach((code) => {
        const msg = FOH.fmt && FOH.fmt.glossary ? FOH.fmt.glossary('closeBlocker', code) : code;
        bSec.append(el('div', '', `⛔ ${msg}`));
      });
      dlg.append(bSec);
    }
    const nextBtn = el('button', 'btn primary', pick('Continue to Review →', 'متابعة للمراجعة ←'));
    nextBtn.type = 'button';
    nextBtn.disabled = blockers.length > 0 || conflicts.length > 0 || Number(calc.unresolved_conflicts_count || 0) > 0;
    nextBtn.addEventListener('click', () => goStep2(curDetail));
    dlg.append(nextBtn);
  }

  function makeSummaryLine(label, ltrVal, tail = '') {
    const row = el('div', '', '');
    const val = el('bdi', '', ltrVal);
    val.dir = 'ltr';
    row.append(el('span', '', `${label}: `), val);
    if (tail) row.append(el('span', '', tail));
    return row;
  }

  function renderStep2({ dlg, curDetail, onUpdate, backToStep1 }) {
    const calc = curDetail.calculation || {};
    const empCount = (calc.employees || []).length;
    dlg.replaceChildren(renderWizardHeader(dlg, pick('⚖️ Confirm Weekly Close — Step 2/2', '⚖️ مراجعة وتأكيد الإقفال — خطوة ٢/٢')));

    const summary = el('div', 'card tip-wizard-summary');
    summary.append(
      makeSummaryLine(pick('Week', 'الأسبوع'), `${curDetail.week.week_start} → ${curDetail.week.week_end}`),
      makeSummaryLine(pick('Total Tip Pool', 'إجمالي التبس'), `${fmtJod(calc.total_tip_fils)} JOD`),
      makeSummaryLine(pick('Kitchen + Steward', 'المطبخ + الستيوارد'), `${fmtJod(Number(calc.kitchen_fils || 0) + Number(calc.steward_fils || 0))} JOD`),
      makeSummaryLine(pick('FOH Net Pool', 'صافي الصالة'), `${fmtJod(calc.foh_pool_fils)} JOD`, ` · ${empCount} ${pick('staff', 'موظفين')}`),
      makeSummaryLine(pick('Advances Deducted', 'السلف المخصومة'), `${fmtJod(calc.total_advances_fils)} JOD`)
    );

    let publishToStaff = true;
    const pubLabel = el('label', 'roster-warn-confirm');
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = true;
    chk.addEventListener('change', () => { publishToStaff = chk.checked; });
    pubLabel.append(chk, el('span', '', pick('Publish statement to staff wallets immediately', 'نشر كشف التبس لمحافظ الموظفين فوراً')));

    const actRow = el('div', 'hub-quick-grid');
    const backBtn = el('button', 'btn', pick('← Back', '→ رجوع'));
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => backToStep1(curDetail));
    const confirmBtn = el('button', 'btn primary', pick('✅ Confirm Close Week', '✅ تأكيد إقفال الأسبوع'));
    confirmBtn.type = 'button';
    confirmBtn.addEventListener('click', async () => {
      confirmBtn.disabled = true;
      const res = await store().closeCloudWeek({
        weekId: curDetail.week.id, expectedVersion: curDetail.week.version, publishToStaff, idempotencyKey: newUuid(),
      });
      confirmBtn.disabled = false;
      if (res.ok && res.data) {
        toast(pick('Tip week closed & locked ✓', 'تم إقفال أسبوع التبس بنجاح ✓'));
        if (dlg.close) dlg.close();
        onUpdate(res.data);
      } else {
        toast((res.error && res.error.message) || pick('Version conflict — refresh and retry', 'تعارض إصدار — حدّث الصفحة وأعد المحاولة'));
      }
    });
    actRow.append(backBtn, confirmBtn);
    dlg.append(summary, pubLabel, actRow);
  }

  function openCloseWizard({ detail, onWeekUpdated, targetContainer }) {
    const dlg = targetContainer || ensureWizardDialog();
    if (!dlg || !detail || !detail.week) return null;
    const onUpdate = (next) => { if (onWeekUpdated) onWeekUpdated(next); };
    const show1 = (cur, rep) => renderStep1({
      dlg, curDetail: cur, syncReport: rep, onUpdate, redraw: show1,
      goStep2: (d2) => renderStep2({ dlg, curDetail: d2, onUpdate, backToStep1: (d1) => show1(d1, rep) }),
    });
    show1(detail, null);
    if (dlg.showModal) dlg.showModal();
    return dlg;
  }

  async function handlePublishClosedWeek({ detail, onWeekUpdated }) {
    if (!detail || !detail.week) return { ok: false };
    const res = await store().publishCloudWeek({
      weekId: detail.week.id, published: true, expectedVersion: detail.week.version, idempotencyKey: newUuid(),
    });
    if (res.ok && res.data) {
      toast(pick('Closed week published to staff ✓', 'تم نشر الأسبوع المقفل للموظفين ✓'));
      if (onWeekUpdated) onWeekUpdated(res.data);
    } else {
      toast((res.error && res.error.message) || 'Publish failed');
    }
    return res;
  }

  async function openCreateWeekModal({ onCreated }) {
    const today = (FOH.time && FOH.time.businessDateISO && FOH.time.businessDateISO()) || new Date().toISOString().slice(0, 10);
    const startDay = (FOH.cloudHydrate && FOH.cloudHydrate.getWeekStartDay && FOH.cloudHydrate.getWeekStartDay()) || 'SATURDAY';
    const weekStart = FOH.dutyRosterClient ? FOH.dutyRosterClient.weekStartFor(today, startDay) : today;
    const res = await store().createCloudWeek({ weekStart, seedFromBranch: true, idempotencyKey: newUuid() });
    if (res.ok && res.data) {
      toast(pick(`Tip week ${weekStart} created ✓`, `تم إنشاء أسبوع التبس ${weekStart} ✓`));
      if (onCreated) onCreated(res.data);
    } else {
      toast((res.error && res.error.message) || 'Create week failed');
    }
    return res;
  }

  FOH.tipsSettlementWizard = { openCloseWizard, handlePublishClosedWeek, openCreateWeekModal };
})(window.FOH = window.FOH || {});
