// foh-opening/js/domains/orders/orders-manager-log-view.js
// Dual-Surface Branch Warehouse Dispatch Tracking Log (GET /v1/foh-opening/orders/dispatches + Outbox Merge)
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : false);
  const pick = (en, ar) => (isAr() ? ar : en);
  let activeDept = 'all';

  function statusLabel(status) {
    return FOH.fmt && FOH.fmt.glossary ? FOH.fmt.glossary('dispatchStatus', status) : String(status || '');
  }

  function mergeQueuedDispatches(serverList) {
    const queuedOps = (FOH.cloudOutbox && FOH.cloudOutbox.getPendingOps ? FOH.cloudOutbox.getPendingOps() : [])
      .filter((op) => op && op.path === '/v1/foh-opening/orders/dispatches' && op.body);
    const byId = new Map();
    (Array.isArray(serverList) ? serverList : []).forEach((d) => { if (d && d.id) byId.set(d.id, d); });

    queuedOps.forEach((op) => {
      const b = op.body;
      const did = b.dispatch_id || op.opId;
      if (byId.has(did)) return;
      byId.set(did, {
        id: did,
        dispatch_ref: b.dispatch_ref || String(did).slice(0, 6).toUpperCase(),
        department: b.department || 'all',
        channel: b.channel || 'whatsapp',
        status: 'queued_offline',
        order_note: b.order_note || null,
        lines: Array.isArray(b.lines) ? b.lines : [],
        total_lines: Array.isArray(b.lines) ? b.lines.length : 0,
        dispatched_by_name: pick('Queued Locally', 'في الطابور المحلي'),
        dispatched_at: b.dispatched_at || op.createdAt || new Date().toISOString(),
      });
    });

    const rows = Array.from(byId.values()).filter((d) => activeDept === 'all' || d.department === activeDept);
    return rows.sort((a, b) => String(b.dispatched_at || '').localeCompare(String(a.dispatched_at || '')));
  }

  function renderDispatchCard(entry) {
    const ar = isAr();
    const det = el('details', 'dispatch-log-card');
    const summary = el('summary', '');
    const timeTxt = FOH.time && FOH.time.formatTimeAmman ? FOH.time.formatTimeAmman(entry.dispatched_at) : String(entry.dispatched_at || '').slice(0, 16);
    summary.append(
      el('strong', '', `#${entry.dispatch_ref} · ${entry.dispatched_by_name || 'Staff'}`),
      el('span', 'dayoff-badge ' + (entry.status === 'confirmed_sent' ? 'approved' : (entry.status === 'cancelled' ? 'rejected' : 'pending')), statusLabel(entry.status))
    );

    const body = el('div', 'dispatch-log-body');
    body.append(el('div', 'muted', `${entry.department.toUpperCase()} · ${entry.channel.toUpperCase()} · ${timeTxt} · ${entry.total_lines || (entry.lines || []).length} ${pick('lines', 'أصناف')}`));
    if (entry.order_note) body.append(el('div', 'dispatch-log-note', entry.order_note));

    const ul = el('div', 'dispatch-log-lines');
    (entry.lines || []).forEach((ln) => {
      const lbl = ar && ln.item_name_ar ? `${ln.item_name_ar} · ${ln.item_name}` : ln.item_name;
      ul.append(el('div', 'dispatch-log-line', `• ${lbl} — ${ln.qty} ${ln.unit_label}${ln.note ? ' (' + ln.note + ')' : ''}`));
    });
    body.append(ul);
    det.append(summary, body);
    return det;
  }

  function renderFilterRow(root) {
    const row = el('div', 'dow-quick-pills');
    [['all', pick('All', 'الكل')], ['bar', pick('Bar', 'البار')], ['foh', 'FOH']].forEach(([dept, label]) => {
      const btn = el('button', 'date-chip' + (activeDept === dept ? ' on' : ''), label);
      btn.type = 'button';
      btn.addEventListener('click', () => { activeDept = dept; render(root); });
      row.append(btn);
    });
    return row;
  }

  async function render(root, preloadedDispatches) {
    if (!root) return;
    root.replaceChildren();
    const wrap = el('div', 'floor-hub-shell');
    const head = el('div', 'floor-progress-head');
    const backBtn = el('button', 'btn tiny', pick('← Orders', '→ الطلبيات'));
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => FOH.navigation && FOH.navigation.switchView && FOH.navigation.switchView('orders'));
    head.append(el('h3', '', pick('🧾 Warehouse Dispatch Log', '🧾 سجل إرساليات المستودع')), backBtn);
    wrap.append(head, renderFilterRow(root));

    const listBox = el('div', 'dispatch-log-list');
    wrap.append(listBox);
    root.append(wrap);

    let serverRows = Array.isArray(preloadedDispatches) ? preloadedDispatches : null;
    if (!serverRows && FOH.cloudSync && FOH.cloudSync.apiRequest) {
      listBox.append(el('div', 'muted', pick('⏳ Loading dispatch log...', '⏳ جاري تحميل سجل الإرساليات...')));
      const qDept = activeDept !== 'all' ? `&department=${encodeURIComponent(activeDept)}` : '';
      const res = await FOH.cloudSync.apiRequest('GET', `/v1/foh-opening/orders/dispatches?limit=50${qDept}`);
      listBox.replaceChildren();
      if (!res.ok) {
        const mergedLocal = mergeQueuedDispatches([]);
        if (!mergedLocal.length) {
          listBox.append(el('div', 'card muted', (res.error && res.error.message) || pick('Sign in or reconnect to load dispatch log.', 'يلزم تسجيل الدخول لتحميل سجل الإرساليات.')));
          return;
        }
        mergedLocal.forEach((d) => listBox.append(renderDispatchCard(d)));
        return;
      }
      serverRows = (res.data && res.data.dispatches) || [];
    }

    const merged = mergeQueuedDispatches(serverRows || []);
    if (!merged.length) {
      listBox.append(el('div', 'card muted', pick('No warehouse dispatches recorded yet.', 'لا توجد إرساليات مسجلة للمستودع بعد.')));
      return;
    }
    merged.forEach((d) => listBox.append(renderDispatchCard(d)));
  }

  FOH.ordersManagerLogView = { render, mergeQueuedDispatches };
})(window.FOH = window.FOH || {});
