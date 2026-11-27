// foh-opening/js/domains/orders/orders-dispatch.js
// WhatsApp Dispatch (<100ms), Clipboard Fallback (>1800 chars), Coalesced Outbox Confirmation & Auto Checklist Tick
(function (FOH) {
  'use strict';

  const MAX_WA_URI_ENCODED = 1800;
  const PENDING_PREFIX = 'foh-opening.pendingDispatch.v2:';
  const S = () => FOH.state || {};
  const store = () => FOH.ordersStore;
  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : false);
  const pick = (en, ar) => (isAr() ? ar : en);
  const toast = (m) => { if (FOH.edit && FOH.edit.toast) FOH.edit.toast(m); };

  function getSession() {
    return (FOH.auth && FOH.auth.getSession) ? FOH.auth.getSession() : (FOH.sessionAuth ? FOH.sessionAuth.getSession() : null);
  }

  function newUuid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const rnd = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
    return `${rnd()}${rnd()}-${rnd()}-4${rnd().slice(1)}-8${rnd().slice(1)}-${rnd()}${rnd()}${rnd()}`;
  }

  function pendingKey() {
    const sess = getSession();
    const scope = (sess && sess.tenantId && sess.branchId && sess.userId)
      ? `${sess.tenantId}:${sess.branchId}:${sess.userId}`
      : 'local';
    return PENDING_PREFIX + scope;
  }

  function getPendingDispatch() {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = JSON.parse(localStorage.getItem(pendingKey()) || 'null');
      return raw && raw.dispatchId ? raw : null;
    } catch (err) {
      /* Corrupted pending dispatch state: clear cleanly */
      return null;
    }
  }

  function savePendingDispatch(rec) {
    if (typeof localStorage === 'undefined') return;
    try {
      if (rec) localStorage.setItem(pendingKey(), JSON.stringify(rec));
      else localStorage.removeItem(pendingKey());
    } catch (err) {
      /* Ignore quota failures when tracking pending dispatch banner */
    }
  }

  function deriveDepartment(list) {
    if (!list.length) return 'all';
    const hasFoh = list.some((i) => i.group === 'foh');
    const hasBar = list.some((i) => i.group !== 'foh');
    if (hasFoh && !hasBar) return 'foh';
    if (hasBar && !hasFoh) return 'bar';
    return 'all';
  }

  function sanitizePhoneDigits() {
    const raw = (S().tpl && S().tpl.settings && S().tpl.settings.warehouse_whatsapp_phone) || '';
    const digits = String(raw).replace(/[^\d]/g, '');
    return digits.length >= 7 ? digits : '';
  }

  function buildOrdWhatsAppText(includeStock = false, refCode = '') {
    const session = getSession();
    const db = store().getDB();
    const m = db.order.meta;
    const st = S();
    const requester = (session && session.displayName) || (st.me && st.me.name) || m.requester || 'Staff';
    const orderDate = st.date || (FOH.time ? FOH.time.businessDateISO() : '');
    const list = store().ordSelectedItems();
    const refTag = refCode ? ` [Ref: #${refCode}]` : '';

    const lines = [
      `*CEEN & OASIS | WAREHOUSE & BAR ORDER*${refTag}`,
      '',
      `Date: ${orderDate}`,
      `Prepared by: ${requester}`,
      `Destination: Store Warehouse`,
      `Requested items: ${list.length}`,
    ];
    let lastCat = '';
    let idx = 0;
    list.forEach((i) => {
      const l = store().ordLine(i.id);
      if (lastCat !== i.cat) {
        const gName = (db.catalog.groups[i.group] && db.catalog.groups[i.group].name) || i.group;
        const cName = (store().ordCat(i.cat) && store().ordCat(i.cat).name) || i.cat;
        lines.push(`\n*${(gName + ' / ' + cName).toUpperCase()}*`);
        lastCat = i.cat;
      }
      lines.push(`${++idx}. ${i.name}${i.ar ? ' (' + i.ar + ')' : ''} — *${l.qty} ${store().ordUnitText(l.qty, l.unit || i.unit)}*`);
      if (i.packSize) lines.push(`   Size / pack: ${i.packSize}`);
      if (l.note) lines.push(`   Note: ${l.note}`);
      if (includeStock) lines.push(`   Stock: ${store().ordStockLabel(i)}`);
    });
    if (m.orderNote) lines.push('\n*ORDER NOTE*\n' + m.orderNote);
    lines.push('\nPlease confirm availability and any shortages.');
    return lines.join('\n');
  }

  function buildDispatchPayload({ dispatchId, dispatchRef, channel, status }) {
    const db = store().getDB();
    const selected = store().ordSelectedItems().filter((i) => Number(store().ordLine(i.id).qty) > 0);
    if (!selected.length) return null;
    const target = sanitizePhoneDigits();
    const note = db.order && db.order.meta && db.order.meta.orderNote ? String(db.order.meta.orderNote).trim().slice(0, 500) : null;
    const lines = selected.slice(0, 300).map((i) => {
      const l = store().ordLine(i.id);
      const unitLbl = store().ordUnitText(l.qty, l.unit || i.unit) || l.unit || i.unit || 'unit';
      return {
        external_key: String(i.id).slice(0, 120),
        item_name: String(i.name || i.id).slice(0, 200),
        item_name_ar: i.ar ? String(i.ar).slice(0, 200) : null,
        qty: Number(l.qty),
        unit_label: String(unitLbl).trim().slice(0, 32) || 'unit',
        pack_size: i.packSize ? String(i.packSize).slice(0, 40) : null,
        note: l.note ? String(l.note).trim().slice(0, 200) : null,
      };
    });
    return {
      dispatch_id: dispatchId,
      dispatch_ref: dispatchRef,
      department: deriveDepartment(selected),
      channel,
      status,
      warehouse_target: target || null,
      order_note: note || null,
      dispatched_at: new Date().toISOString(),
      lines,
    };
  }

  function copySilent(text) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        Promise.resolve(navigator.clipboard.writeText(text)).catch(() => { /* Ignore clipboard rejection */ });
      }
    } catch (err) {
      /* Clipboard API unavailable in headless env */
    }
  }

  function markWarehouseChecklistItemDone() {
    const st = S();
    if (!st.tpl || !st.tpl.sections) return;
    let targetId = (st.tpl.settings && st.tpl.settings.warehouse_order_item_id) || null;
    if (!targetId) {
      st.tpl.sections.forEach((sec) => {
        (sec.items || []).forEach((it) => { if (/warehouse|المستودع/i.test(it.text + ' ' + (it.textAr || ''))) targetId = it.id; });
      });
    }
    if (!targetId || !st.run || !st.run.checked || st.run.checked[targetId]) return;

    const timeStr = FOH.time ? FOH.time.nowHM() : '';
    st.run.checked[targetId] = timeStr;
    if (FOH.store && FOH.store.saveRun) FOH.store.saveRun(st.date, st.run);
    const session = getSession();
    const tickBody = {
      business_date: st.date,
      sheet_type: 'opening',
      item_ids: [targetId],
      checked: true,
      at_hm: timeStr,
      by_name: (session && session.displayName) || (st.me && st.me.name) || 'Staff',
    };
    if (FOH.cloudSync && typeof FOH.cloudSync.apiRequest === 'function') {
      Promise.resolve(FOH.cloudSync.apiRequest('POST', '/v1/foh-opening/runs/tick', tickBody, { enqueueIfOffline: true }))
        .catch(() => { /* Best-effort tick: ignore signed_off 409 or offline errors */ });
    } else if (FOH.cloudSync && typeof FOH.cloudSync.apiCall === 'function') {
      FOH.cloudSync.apiCall('POST', '/v1/foh-opening/runs/tick', tickBody);
    }
    if (FOH.edit && FOH.edit.toast && FOH.i18n && FOH.i18n.t) FOH.edit.toast(FOH.i18n.t('ordAutoTickNote'));
  }

  function queueDispatchRecord(payload, opId) {
    if (!payload) return;
    if (FOH.cloudOutbox && FOH.cloudOutbox.enqueue) {
      FOH.cloudOutbox.enqueue({ opId: opId || payload.dispatch_id, method: 'POST', path: '/v1/foh-opening/orders/dispatches', body: payload });
      if (FOH.cloudOutbox.flushOutbox) FOH.cloudOutbox.flushOutbox();
    } else if (FOH.cloudSync && FOH.cloudSync.apiCall) {
      FOH.cloudSync.apiCall('POST', '/v1/foh-opening/orders/dispatches', payload);
    }
  }

  function copyOrderText(text) {
    copySilent(text);
    const dispatchId = newUuid();
    const dispatchRef = dispatchId.replace(/-/g, '').slice(0, 6).toUpperCase();
    const payload = buildDispatchPayload({ dispatchId, dispatchRef, channel: 'copy', status: 'confirmed_sent' });
    queueDispatchRecord(payload, dispatchId);
    markWarehouseChecklistItemDone();
    if (store() && store().setOrderStatus) store().setOrderStatus('DISPATCHED');
    if (FOH.edit && FOH.edit.toast && FOH.i18n && FOH.i18n.t) FOH.edit.toast(FOH.i18n.t('ordCopied'));
  }

  function openWhatsApp(text) {
    const dispatchId = newUuid();
    const dispatchRef = dispatchId.replace(/-/g, '').slice(0, 6).toUpperCase();
    const rawText = String(text || '');
    const refTag = `[Ref: #${dispatchRef}]`;
    const fullText = rawText.includes('[Ref: #') ? rawText : `${rawText}\n${refTag}`;

    copySilent(fullText);
    const digits = sanitizePhoneDigits();
    const baseWa = digits ? `https://wa.me/${digits}?text=` : 'https://wa.me/?text=';
    let url = baseWa + encodeURIComponent(fullText);
    if (encodeURIComponent(fullText).length > MAX_WA_URI_ENCODED) {
      const shortNotice = pick(
        `*WAREHOUSE ORDER ${refTag}*\nFull order (${store().ordSelectedItems().length} items) copied to clipboard — please paste here.`,
        `*طلبية المستودع ${refTag}*\nتم نسخ الطلبية كاملة (${store().ordSelectedItems().length} أصناف) للحافظة — يرجى اللصق هنا.`
      );
      url = baseWa + encodeURIComponent(shortNotice);
      toast(pick('Order too long for URL — full text copied to clipboard, paste in WhatsApp', 'الطلبية طويلة جداً — تم نسخها للحافظة، الصقها داخل واتساب'));
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') window.open(url, '_blank', 'noopener');

    const payload = buildDispatchPayload({ dispatchId, dispatchRef, channel: 'whatsapp', status: 'opened_whatsapp' });
    if (payload) {
      savePendingDispatch({ dispatchId, dispatchRef, createdAt: payload.dispatched_at, payload });
      queueDispatchRecord(payload, dispatchId);
    }
    if (store() && store().setOrderStatus) store().setOrderStatus('DISPATCHED');
  }

  function confirmPendingDispatch(nextStatus) {
    const pending = getPendingDispatch();
    if (!pending) return false;
    const status = nextStatus === 'cancelled' ? 'cancelled' : 'confirmed_sent';
    let coalesced = false;
    if (FOH.cloudOutbox && typeof FOH.cloudOutbox.coalesceOp === 'function') {
      coalesced = FOH.cloudOutbox.coalesceOp(
        (op) => op.opId === pending.dispatchId,
        (op) => ({ body: Object.assign({}, op.body, { status }) })
      );
    }
    if (coalesced && FOH.cloudOutbox.flushOutbox) {
      FOH.cloudOutbox.flushOutbox();
    } else if (!coalesced && pending.payload) {
      queueDispatchRecord(Object.assign({}, pending.payload, { status }), `${pending.dispatchId}:${status}`);
    }
    savePendingDispatch(null);
    if (status === 'confirmed_sent') {
      markWarehouseChecklistItemDone();
      if (store() && store().setOrderStatus) store().setOrderStatus('DISPATCHED');
      toast(pick(`Order #${pending.dispatchRef} marked sent ✓`, `تم تأكيد إرسال الطلبية #${pending.dispatchRef} ✓`));
    } else {
      toast(pick(`Order #${pending.dispatchRef} cancelled`, `تم إلغاء الطلبية #${pending.dispatchRef}`));
    }
    return true;
  }

  function renderPendingDispatchBanner(onChange) {
    const pending = getPendingDispatch();
    if (!pending) return null;
    const banner = el('div', 'dispatch-confirm-banner');
    banner.append(el('div', '', pick(
      `WhatsApp opened for Ref #${pending.dispatchRef} — did you send it?`,
      `تم فتح واتساب للطلبية #${pending.dispatchRef} — هل تم الإرسال؟`
    )));
    const acts = el('div', 'tips-chip-row');
    const yesBtn = el('button', 'btn tiny primary', pick('✅ Yes, Mark Sent', '✅ نعم، تم الإرسال'));
    yesBtn.type = 'button';
    yesBtn.addEventListener('click', () => { confirmPendingDispatch('confirmed_sent'); if (onChange) onChange(); });
    const noBtn = el('button', 'btn tiny ghost', pick('✕ Cancel', '✕ إلغاء'));
    noBtn.type = 'button';
    noBtn.addEventListener('click', () => { confirmPendingDispatch('cancelled'); if (onChange) onChange(); });
    acts.append(yesBtn, noBtn);
    banner.append(acts);
    return banner;
  }

  FOH.ordersDispatch = {
    MAX_WA_URI_ENCODED, buildOrdWhatsAppText, buildDispatchPayload, markWarehouseChecklistItemDone,
    copyOrderText, openWhatsApp, confirmPendingDispatch, getPendingDispatch, renderPendingDispatchBanner,
  };
})(window.FOH = window.FOH || {});
