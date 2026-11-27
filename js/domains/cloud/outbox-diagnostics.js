// foh-opening/js/domains/cloud/outbox-diagnostics.js
// #cloudOutboxBadge counter + dead-letter resolution dialog + allow-listed (non-PII) diagnostics export.
(function (FOH) {
  'use strict';

  const DIALOG_ID = 'diagnosticsDialog';
  const pick = (en, ar) => (FOH.fmt ? FOH.fmt.pick(en, ar) : en);
  const outbox = () => FOH.cloudOutbox || {};
  const count = (fn) => (typeof outbox()[fn] === 'function' ? outbox()[fn]() : 0);

  // DOM text nodes only (no innerHTML), so server codes and paths can never inject markup.
  function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = String(text);
    return n;
  }

  function button(label, onClick) {
    const b = node('button', 'btn', label);
    b.type = 'button';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  }

  function updateBadge() {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const badge = document.getElementById('cloudOutboxBadge');
    if (!badge) return;
    const pending = count('getPendingCount');
    const dead = count('getDeadLetterCount');
    badge.hidden = pending + dead === 0;
    badge.classList.toggle('has-dead', dead > 0);
    badge.textContent = '📤 ' + pending + (dead ? ' · ⚠ ' + dead : '');
    badge.title = pick(pending + ' queued · ' + dead + ' need attention', pending + ' بالانتظار · ' + dead + ' تحتاج مراجعة');
  }

  async function swCacheName() {
    try {
      const keys = typeof caches !== 'undefined' ? await caches.keys() : [];
      return keys.find((k) => k.indexOf('super-employee-') === 0) || null;
    } catch (err) {
      /* CacheStorage unavailable (private mode / tests) */
      return null;
    }
  }

  // Allow-list only: ids, counts and status codes; never request bodies, names or tokens.
  async function buildDiagnostics() {
    const sess = FOH.sessionAuth && FOH.sessionAuth.getSession ? FOH.sessionAuth.getSession() : null;
    const errors = (outbox().getErrorLog ? outbox().getErrorLog() : []).slice(-20).map((e) => ({
      ts: e.ts, method: e.method, path: e.path, status: e.status, code: e.code, requestId: e.requestId, opId: e.opId,
    }));
    return {
      swCache: await swCacheName(),
      tenantId: (sess && sess.tenantId) || null,
      branchId: (sess && sess.branchId) || null,
      jwtExpiresInSec: sess && sess.expiresAt ? Math.round((Number(sess.expiresAt) - Date.now()) / 1000) : null,
      pendingCount: count('getPendingCount'),
      deadLetterCount: count('getDeadLetterCount'),
      parkedOtherCount: count('getParkedOtherCount'),
      errors,
    };
  }

  function copyText(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => window.prompt('Copy', text));
      return;
    }
    window.prompt('Copy', text);
  }

  function deadRow(item, rerender) {
    const row = node('div', 'diag-row');
    row.append(node('div', 'diag-meta', item.method + ' ' + item.path + ' · ' + item.status + ' ' + (item.code || '')));
    const actions = node('div', 'diag-actions');
    actions.append(
      button(pick('Retry', 'إعادة'), () => {
        outbox().retryDeadLetter(item.opId);
        outbox().flush();
        rerender();
      }),
      button(pick('Refresh state', 'تحديث'), () => {
        if (FOH.cloudSync && FOH.cloudSync.syncFromCloud) FOH.cloudSync.syncFromCloud();
      }),
      button(pick('Discard', 'حذف'), () => {
        if (!window.confirm(pick('Discard this action permanently?', 'حذف هذه العملية نهائياً؟'))) return;
        outbox().discardDeadLetter(item.opId);
        rerender();
      }),
      button(pick('Copy request ID', 'نسخ المعرف'), () => copyText(item.requestId || item.opId)),
    );
    row.append(actions);
    return row;
  }

  function summaryText() {
    return pick('Queued: ', 'بالانتظار: ') + count('getPendingCount') + ' · ' +
      pick('Needs attention: ', 'تحتاج مراجعة: ') + count('getDeadLetterCount') + ' · ' +
      pick('Parked by others: ', 'لمستخدمين آخرين: ') + count('getParkedOtherCount');
  }

  function render(dlg) {
    dlg.replaceChildren();
    dlg.append(node('h3', '', pick('Sync status', 'حالة المزامنة')));
    dlg.append(node('p', 'diag-sum', summaryText()));
    (outbox().getDeadLetters ? outbox().getDeadLetters() : []).forEach((item) => dlg.append(deadRow(item, () => render(dlg))));
    const footer = node('div', 'diag-actions');
    footer.append(
      button(pick('Sync now', 'مزامنة الآن'), () => Promise.resolve(outbox().flush && outbox().flush()).then(() => render(dlg))),
      button(pick('Clean >7 days', 'تنظيف القديم'), () => {
        if (outbox().cleanupStale) outbox().cleanupStale();
        render(dlg);
      }),
      button(pick('Copy diagnostics', 'نسخ التشخيص'), async () => copyText(JSON.stringify(await buildDiagnostics(), null, 2))),
      button(pick('Close', 'إغلاق'), () => dlg.close()),
    );
    dlg.append(footer);
    updateBadge();
  }

  function open() {
    let dlg = document.getElementById(DIALOG_ID);
    if (!dlg) {
      dlg = node('dialog', 'sheet diag-sheet');
      dlg.id = DIALOG_ID;
      document.body.append(dlg);
    }
    render(dlg);
    if (dlg.showModal && !dlg.open) dlg.showModal();
  }

  function init() {
    const badge = document.getElementById('cloudOutboxBadge');
    if (badge && !badge.dataset.wired) {
      badge.dataset.wired = '1';
      badge.addEventListener('click', (e) => {
        e.stopPropagation();
        open();
      });
    }
    updateBadge();
  }

  FOH.outboxDiagnostics = { updateBadge, open, init, buildDiagnostics };

  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})(window.FOH = window.FOH || {});
