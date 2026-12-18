// foh-opening/js/domains/cloud/cloud-outbox.js
// Actor-partitioned offline outbox: retry/backoff, dead-letter quarantine, IndexedDB photo hydration.
(function (FOH) {
  'use strict';

  const QUEUE_PREFIX = 'foh-opening.outbox.v2:';
  const DEAD_PREFIX = 'foh-opening.outbox.dead.v2:';
  const LOG_PREFIX = 'foh-opening.outbox.log.v2:';
  const LEGACY_KEY = 'foh-opening.outbox.v1';
  const QUARANTINE_KEY = 'foh-opening.outbox.quarantine.v1';
  const DEAD_MAX = 50;
  const LOG_MAX = 20;
  const STALE_MS = 7 * 86400000;
  const PERMANENT = [400, 403, 404, 409, 422];
  let flushing = null;
  let inFlightOpId = null;
  let retryTimer = null;
  const syncChannel = typeof window !== 'undefined' && typeof document !== 'undefined' && typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('foh-outbox-sync') : null;

  const session = () => (FOH.sessionAuth && FOH.sessionAuth.getSession ? FOH.sessionAuth.getSession() : null);

  function partition(sess = session()) {
    if (!sess || !sess.accessToken || !sess.tenantId || !sess.branchId || !sess.userId) return '';
    return sess.tenantId + ':' + sess.branchId + ':' + sess.userId;
  }

  function readList(key) {
    if (!key) return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      /* Corrupted queue JSON: start from an empty list instead of crashing */
      return [];
    }
  }

  function writeList(key, list) {
    if (!key) return false;
    try {
      localStorage.setItem(key, JSON.stringify(list));
      return true;
    } catch (err) {
      /* Quota exceeded: photos live in IndexedDB, signal caller that persistence failed */
      return false;
    }
  }

  const queueKey = (p = partition()) => (p ? QUEUE_PREFIX + p : '');
  const deadKey = (p = partition()) => (p ? DEAD_PREFIX + p : '');
  const logKey = (p = partition()) => (p ? LOG_PREFIX + p : '');
  const loadQueue = () => readList(queueKey());

  function saveQueue(list) {
    const ok = writeList(queueKey(), list);
    updateOutboxBadge();
    return ok;
  }

  function newOpId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'op_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  }

  // Requires an authenticated actor; the opId doubles as the server Idempotency-Key.
  function enqueue(op = {}) {
    if (!op.path || !op.method || !queueKey()) return null;
    const queue = loadQueue();
    const existing = op.opId ? queue.find((q) => q.opId === op.opId) : null;
    if (existing) return existing;
    const item = {
      opId: op.opId || newOpId(),
      method: String(op.method).toUpperCase(),
      path: op.path,
      body: op.body || null,
      photoId: op.photoId || null,
      photoField: op.photoField || 'photo_data',
      linePhotoIds: op.linePhotoIds && Object.keys(op.linePhotoIds).length ? op.linePhotoIds : null,
      businessDate: op.businessDate || (FOH.time && FOH.time.businessDateISO ? FOH.time.businessDateISO() : ''),
      sheetType: op.sheetType || (FOH.threeShifts ? FOH.threeShifts.getActiveSheetType() : 'opening'),
      createdAt: op.createdAt || new Date().toISOString(),
      attempts: 0,
      nextAttemptAt: 0,
    };
    queue.push(item);
    return saveQueue(queue) ? item : null;
  }

  // In-place coalescing only for unsent, non-in-flight ops; returns true when an item changed.
  function coalesceOp(predicate, updater) {
    const queue = loadQueue();
    for (let i = queue.length - 1; i >= 0; i--) {
      if (!predicate(queue[i])) continue;
      if (queue[i].opId === inFlightOpId || Number(queue[i].attempts || 0) > 0) return false;
      const patch = updater(queue[i]) || {};
      const nextOpId = patch.body && queue[i].attempts > 0 ? newOpId() : queue[i].opId;
      queue[i] = Object.assign({}, queue[i], patch, { opId: nextOpId });
      return saveQueue(queue);
    }
    return false;
  }

  function appendLog(item, res) {
    const log = readList(logKey());
    log.push({ ts: new Date().toISOString(), method: item.method, path: item.path, status: res.status,
      code: (res.error && res.error.code) || null, requestId: res.requestId || null, opId: item.opId });
    writeList(logKey(), log.slice(-LOG_MAX));
  }

  function moveToDeadLetter(item, res) {
    const dead = readList(deadKey());
    dead.push(Object.assign({}, item, { status: res.status, code: (res.error && res.error.code) || 'HTTP_' + res.status,
      requestId: res.requestId || null, failedAt: new Date().toISOString() }));
    writeList(deadKey(), dead.slice(-DEAD_MAX));
  }

  // Photos never sit in localStorage: compact ids are resolved from IndexedDB only at send time.
  async function bodyWithPhoto(item) {
    if (!FOH.photos || !FOH.photos.get || (!item.photoId && !item.linePhotoIds)) return item.body;
    const body = Object.assign({}, item.body);
    if (item.photoId) body[item.photoField] = (await FOH.photos.get(item.photoId)) || null;
    if (item.linePhotoIds && body.lines) {
      body.lines = Object.assign({}, body.lines);
      for (const [vid, photoId] of Object.entries(item.linePhotoIds)) {
        if (body.lines[vid]) body.lines[vid] = Object.assign({}, body.lines[vid], { photo: (await FOH.photos.get(photoId)) || '' });
      }
    }
    return body;
  }

  function emitAck(item, res) {
    if (FOH.photos && FOH.photos.remove && item.photoId) FOH.photos.remove(item.photoId);
    if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('foh:outbox-ack', { detail: { opId: item.opId, path: item.path, data: res.data } }));
    }
  }

  function backoffMs(attempts) {
    const base = Math.min(300000, 2000 * Math.pow(2, Math.max(0, attempts - 1)));
    return Math.round(base + Math.random() * Math.min(1000, base * 0.25));
  }

  function scheduleNextRetry(list) {
    if (typeof clearTimeout === 'function') clearTimeout(retryTimer);
    const soonest = list.reduce((min, it) => {
      const at = Number(it.nextAttemptAt || 0);
      return at > 0 && at < min ? at : min;
    }, Infinity);
    if (soonest < Infinity && typeof setTimeout === 'function') {
      retryTimer = setTimeout(() => { flushOutbox(); }, Math.max(500, soonest - Date.now()));
      if (retryTimer && typeof retryTimer.unref === 'function') retryTimer.unref();
    }
  }

  function isPermanent(status) {
    return PERMANENT.includes(status) || (status > 401 && status < 500 && status !== 429);
  }

  // One item → 'ack' | 'dead' | 'retry' (retry stops the pass to keep order).
  async function sendItem(item) {
    const res = await FOH.cloudSync.apiRequest(item.method, item.path, await bodyWithPhoto(item), {
      enqueueIfOffline: false,
      idempotencyKey: item.opId,
    });
    appendLog(item, res);
    if (res.ok) {
      emitAck(item, res);
      return 'ack';
    }
    if (isPermanent(res.status)) {
      moveToDeadLetter(item, res);
      return 'dead';
    }
    return 'retry';
  }

  async function runFlush() {
    const startPartition = partition();
    const snapshot = loadQueue();
    const startIds = new Set(snapshot.map((q) => q.opId));
    const remaining = [];
    let halted = false;
    for (const item of snapshot) {
      if (halted || Number(item.nextAttemptAt || 0) > Date.now()) {
        remaining.push(item);
        continue;
      }
      let outcome = 'retry';
      inFlightOpId = item.opId;
      try {
        outcome = await sendItem(item);
      } catch (err) {
        /* Unexpected send failure: keep the item and retry later */
        outcome = 'retry';
      } finally {
        inFlightOpId = null;
      }
      if (outcome === 'retry') {
        item.attempts = Number(item.attempts || 0) + 1;
        item.nextAttemptAt = Date.now() + backoffMs(item.attempts);
        remaining.push(item);
        halted = true;
      }
    }
    if (partition() !== startPartition) return;
    // Items enqueued while this pass was sending are kept after the unprocessed ones.
    const late = loadQueue().filter((q) => !startIds.has(q.opId));
    const merged = remaining.concat(late);
    saveQueue(merged);
    scheduleNextRetry(merged);
    if (syncChannel) {
      try { syncChannel.postMessage({ type: 'outbox-updated', pending: merged.length }); } catch { /* Channel closed */ }
    }
  }

  function withOutboxLock(fn) {
    if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
      return navigator.locks.request('foh-outbox-flush', { mode: 'exclusive' }, fn);
    }
    return fn();
  }

  function flushOutbox() {
    if (flushing) return flushing;
    if (!loadQueue().length || !FOH.cloudSync || typeof FOH.cloudSync.apiRequest !== 'function') return Promise.resolve();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve();
    flushing = withOutboxLock(runFlush).finally(() => {
      flushing = null;
      updateOutboxBadge();
    });
    return flushing;
  }

  function getDeadLetters() {
    return readList(deadKey());
  }

  function retryDeadLetter(opId) {
    const dead = getDeadLetters();
    const item = dead.find((d) => d.opId === opId);
    if (!item) return false;
    writeList(deadKey(), dead.filter((d) => d.opId !== opId));
    const queue = loadQueue();
    queue.push({ opId: item.opId, method: item.method, path: item.path, body: item.body, photoId: item.photoId,
      photoField: item.photoField, linePhotoIds: item.linePhotoIds || null, businessDate: item.businessDate, sheetType: item.sheetType,
      createdAt: item.createdAt, attempts: 0, nextAttemptAt: 0 });
    saveQueue(queue);
    return true;
  }

  function discardDeadLetter(opId) {
    const dead = getDeadLetters();
    const item = dead.find((d) => d.opId === opId);
    if (item && item.photoId && FOH.photos && FOH.photos.remove) FOH.photos.remove(item.photoId);
    writeList(deadKey(), dead.filter((d) => d.opId !== opId));
    updateOutboxBadge();
  }

  function otherPartitionKeys() {
    if (typeof localStorage === 'undefined' || typeof localStorage.length !== 'number') return [];
    const own = [queueKey(), deadKey()];
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.indexOf(QUEUE_PREFIX) === 0 || k.indexOf(DEAD_PREFIX) === 0) && !own.includes(k)) keys.push(k);
    }
    return keys;
  }

  // Anonymous count of work parked by other actors on this shared phone (no identities exposed).
  function getParkedOtherCount() {
    return otherPartitionKeys().reduce((n, k) => n + readList(k).length, 0);
  }

  function cleanupStale(now = Date.now()) {
    let removed = 0;
    otherPartitionKeys().forEach((k) => {
      const list = readList(k);
      const fresh = list.filter((it) => now - Date.parse(it.createdAt || it.failedAt || 0) < STALE_MS);
      removed += list.length - fresh.length;
      if (fresh.length) writeList(k, fresh);
      else localStorage.removeItem(k);
    });
    return removed;
  }

  function quarantineLegacy() {
    try {
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (!legacy) return;
      localStorage.setItem(QUARANTINE_KEY, legacy);
      localStorage.removeItem(LEGACY_KEY);
    } catch (err) {
      /* Legacy queue left in place when storage is read-only */
    }
  }

  function updateOutboxBadge() {
    if (FOH.outboxDiagnostics && FOH.outboxDiagnostics.updateBadge) FOH.outboxDiagnostics.updateBadge();
  }

  function init() {
    quarantineLegacy();
    updateOutboxBadge();
  }

  FOH.cloudOutbox = {
    enqueue,
    coalesceOp,
    flush: flushOutbox,
    getPendingCount: () => loadQueue().length,
    getPendingOps: loadQueue,
    getDeadLetters,
    getDeadLetterCount: () => getDeadLetters().length,
    retryDeadLetter,
    discardDeadLetter,
    getParkedOtherCount,
    cleanupStale,
    getErrorLog: () => readList(logKey()),
    clear: () => saveQueue([]),
    partition,
    init,
  };

  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  } else {
    quarantineLegacy();
  }
})(window.FOH = window.FOH || {});
