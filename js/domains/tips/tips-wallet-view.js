// foh-opening/js/domains/tips/tips-wallet-view.js
// Adaptive Mobile Self-Service Staff Wallet View (GET /v1/tip-manager/me/weeks)
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : false);
  let selectedWeekId = null;

  function fmtJod(fils) {
    return FOH.tipsCloudStore
      ? FOH.tipsCloudStore.formatSignedJod(fils)
      : (Number(fils || 0) / 1000).toFixed(3);
  }

  function formatSyncStamp(iso) {
    if (!iso) return '';
    return String(iso).slice(11, 16) || '';
  }

  function renderProvenanceBar(ar, fromCache, syncedAt, onRefresh) {
    const bar = el('div', 'tips-provenance-bar');
    const pill = el('span', 'tips-provenance-pill ' + (fromCache ? 'cached' : 'live'));
    const hhmm = formatSyncStamp(syncedAt);
    pill.textContent = fromCache
      ? (ar ? `🟡 مخزن مؤقتاً دون إنترنت${hhmm ? ' · ' + hhmm : ''}` : `🟡 Cached Offline${hhmm ? ' · ' + hhmm : ''}`)
      : (ar ? `🟢 بيانات منشورة من الخادم${hhmm ? ' · ' + hhmm : ''}` : `🟢 Published Live${hhmm ? ' · ' + hhmm : ''}`);
    const refBtn = el('button', 'btn ghost tiny', ar ? '🔄 تحديث' : '🔄 Refresh');
    refBtn.type = 'button';
    refBtn.addEventListener('click', onRefresh);
    bar.append(pill, refBtn);
    return bar;
  }

  function renderEmptyState(ar, title, subtitle, onRefresh) {
    const card = el('div', 'card tips-cloud-empty');
    card.append(el('h3', '', title), el('p', 'muted', subtitle));
    if (onRefresh) {
      const btn = el('button', 'btn ghost small', ar ? '🔄 إعادة التحقق' : '🔄 Retry Sync');
      btn.type = 'button';
      btn.addEventListener('click', onRefresh);
      card.append(btn);
    }
    return card;
  }

  function makeKpiTile(label, valueText, subText, toneClass) {
    const tile = el('div', 'card tips-kpi-tile ' + (toneClass || ''));
    tile.append(
      el('div', 'tips-kpi-lbl', label),
      el('div', 'tips-kpi-val', valueText)
    );
    if (subText) tile.append(el('div', 'tips-kpi-sub', subText));
    return tile;
  }

  function renderWeekCard(week, ar) {
    const wrap = el('div', 'tips-wallet-detail');
    const header = el('div', 'card tips-wallet-hero');
    const topRow = el('div', 'tips-wallet-hero-top');
    const titleBox = el('div', '');
    titleBox.append(
      el('div', 'tips-wallet-emp-name', week.employee_name || ''),
      el('div', 'muted tips-wallet-pos', `${week.position_name || ''} · ${FOH.tipsCloudStore.formatBpMultiplier(week.point_rate_bp)}`)
    );
    const statusText = week.status === 'PAID' ? (ar ? '✅ مصروف' : '✅ PAID') : (ar ? '🔒 معتمد ومنشور' : '🔒 CLOSED');
    const badge = el('span', 'tips-status-badge ' + (week.status === 'PAID' ? 'paid' : 'closed'), statusText);
    topRow.append(titleBox, badge);

    const netBox = el('div', 'tips-wallet-net-box');
    netBox.append(
      el('div', 'tips-wallet-net-lbl', ar ? 'صافي المستحق للمغلف' : 'Net Payout'),
      el('div', 'tips-wallet-net-val', fmtJod(week.net_payout_fils) + ' JOD'),
      el('div', 'tips-wallet-range muted', `${week.week_start} → ${week.week_end}`)
    );
    header.append(topRow, netBox);

    const grid = el('div', 'tips-kpi-grid');
    grid.append(
      makeKpiTile(ar ? '💰 الحصة الإجمالية' : '💰 Gross Share', fmtJod(week.gross_tip_fils) + ' JOD', ''),
      makeKpiTile(ar ? '💵 السلف المخصومة' : '💵 Advances', '-' + fmtJod(week.advances_fils) + ' JOD', ''),
      makeKpiTile(ar ? '🏦 المدفوع فعلياً' : '🏦 Paid Out', fmtJod(week.paid_net_fils) + ' JOD', ''),
      makeKpiTile(
        ar ? '📌 المتبقي لك' : '📌 Balance Due',
        fmtJod(week.balance_due_fils) + ' JOD',
        ar ? `${week.eligible_days} / 7 أيام مستحقة` : `${week.eligible_days} / 7 eligible days`,
        Number(week.balance_due_fils) > 0 ? 'highlight' : ''
      )
    );

    wrap.append(header, grid);
    return wrap;
  }

  function renderWeekTabs(weeks, activeId, onPick) {
    const strip = el('div', 'tips-week-strip');
    weeks.forEach((w) => {
      const btn = el('button', 'btn tiny tips-week-pill ' + (w.week_id === activeId ? 'active' : 'ghost'), w.week_start);
      btn.type = 'button';
      btn.addEventListener('click', () => onPick(w.week_id));
      strip.append(btn);
    });
    return strip;
  }

  function renderWalletPayload(container, result, onRefresh) {
    const ar = isAr();
    container.replaceChildren();
    container.append(renderProvenanceBar(ar, result.fromCache, result.syncedAt, onRefresh));

    if (!result.ok) {
      const msg = (result.error && result.error.message) || (ar ? 'تعذر تحميل محفظة التبس.' : 'Could not load tip wallet.');
      container.append(renderEmptyState(ar, ar ? '⚠️ تعذر المزامنة' : '⚠️ Sync Unavailable', msg, onRefresh));
      return;
    }

    const payload = result.data || {};
    if (!payload.linked_employee_id) {
      container.append(renderEmptyState(
        ar,
        ar ? '🔗 الحساب غير مربوط بملف موظف' : '🔗 Account Not Linked to Employee Profile',
        ar
          ? 'اطلب من مدير الفرع ربط حسابك بملفك الوظيفي في إدارة الموارد البشرية لعرض حصتك من التبس.'
          : 'Ask your branch manager to link your login account to your employee profile to view your published tip wallet.',
        onRefresh
      ));
      return;
    }

    const weeks = Array.isArray(payload.weeks) ? payload.weeks : [];
    if (!weeks.length) {
      container.append(renderEmptyState(
        ar,
        ar ? '📭 لا توجد أسابيع تبس منشورة بعد' : '📭 No Published Tip Weeks Yet',
        ar
          ? 'تظهر أسابيع التبس هنا تلقائياً فور إغلاق الأسبوع ونشره للموظفين من لوحة الإدارة.'
          : 'Published tip statements will appear here as soon as management closes and publishes a week.',
        onRefresh
      ));
      return;
    }

    if (!selectedWeekId || !weeks.some((w) => w.week_id === selectedWeekId)) {
      selectedWeekId = weeks[0].week_id;
    }
    const activeWeek = weeks.find((w) => w.week_id === selectedWeekId) || weeks[0];
    const sess = (FOH.sessionAuth && FOH.sessionAuth.getSession) ? FOH.sessionAuth.getSession() : ((FOH.auth && FOH.auth.getSession) ? FOH.auth.getSession() : null);
    if (sess && FOH.personalEmployeeCard && FOH.personalEmployeeCard.render) {
      container.append(FOH.personalEmployeeCard.render({
        sess,
        ar,
        onOpenProfile: () => FOH.profileDialog && FOH.profileDialog.open && FOH.profileDialog.open(),
        onOpenSchedule: () => {
          if (FOH.state) FOH.state.view = 'schedule';
          if (FOH.app && FOH.app.render) FOH.app.render();
        },
      }));
    }
    if (weeks.length > 1) {
      container.append(renderWeekTabs(weeks, activeWeek.week_id, (nextId) => {
        selectedWeekId = nextId;
        renderWalletPayload(container, result, onRefresh);
      }));
    }
    container.append(renderWeekCard(activeWeek, ar));
  }

  FOH.tipsWalletView = {
    renderWalletPayload,
    resetSelection: () => { selectedWeekId = null; },
  };
})(window.FOH = window.FOH || {});

