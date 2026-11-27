// foh-opening/js/domains/tasks/duty-roster-client.js
// Online-only Duty Roster client + deterministic Copy-Last-Week planner (zero offline fake publish state).
(function (FOH) {
  'use strict';

  const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  const MAX_BATCH_CELLS = 500;
  const nonWorkKind = (kind) => Boolean(kind && kind !== 'work');

  const newUuid = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const rnd = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
    return `${rnd()}${rnd()}-${rnd()}-4${rnd().slice(1)}-8${rnd().slice(1)}-${rnd()}${rnd()}${rnd()}`;
  };

  function addDaysISO(isoDate, deltaDays) {
    const [y, m, d] = String(isoDate || '').split('-').map(Number);
    if (!y || !m || !d) return '';
    return new Date(Date.UTC(y, m - 1, d + Number(deltaDays || 0))).toISOString().slice(0, 10);
  }

  // Exact parity with backend operational weekStartFor() in modules/foh-opening/helpers_time.ts.
  function weekStartFor(isoDate, weekStartDay = 'SATURDAY') {
    const target = WEEKDAYS.indexOf(String(weekStartDay || 'SATURDAY').toUpperCase());
    const [y, m, d] = String(isoDate || '').split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const offset = ((dow - (target < 0 ? 6 : target)) + 7) % 7;
    return addDaysISO(isoDate, -offset);
  }

  async function requestOnline(method, path, body, idempotencyKey) {
    if (!FOH.cloudSync || typeof FOH.cloudSync.apiRequest !== 'function') {
      return { ok: false, status: 0, data: null, error: { code: 'OFFLINE', message: 'Cloud client unavailable' } };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, status: 0, data: null, error: { code: 'OFFLINE', message: 'Online connection required' } };
    }
    const opts = { enqueueIfOffline: false };
    if (idempotencyKey) opts.idempotencyKey = idempotencyKey;
    return FOH.cloudSync.apiRequest(method, path, body, opts);
  }

  const fetchWeek = (weekStart) => requestOnline('GET', `/v1/duty-roster/week?start=${encodeURIComponent(weekStart)}`);
  const fetchPublishPreview = (weekStart) => requestOnline('GET', `/v1/duty-roster/weeks/${encodeURIComponent(weekStart)}/publish-preview`);

  function normalizeStrictChange(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.action === 'clear') {
      return {
        action: 'clear',
        business_date: raw.business_date,
        employee_id: raw.employee_id,
        expected_version: Number(raw.expected_version),
      };
    }
    const presetKind = raw.presetKind || null;
    const isOffLike = nonWorkKind(presetKind);
    const out = {
      action: 'set',
      business_date: raw.business_date,
      employee_id: raw.employee_id,
      expected_version: raw.expected_version == null ? null : Number(raw.expected_version),
      position_id: isOffLike ? null : (raw.position_id || null),
      preset_id: raw.preset_id || null,
      custom: raw.preset_id ? null : (raw.custom || null),
    };
    if (raw.note && String(raw.note).trim()) out.note = String(raw.note).trim().slice(0, 500);
    return out;
  }

  // Group <= 500 cells along employee_id boundaries so one employee's changes stay atomic when possible.
  function chunkByEmployee(changes, maxPerBatch = MAX_BATCH_CELLS) {
    const byEmp = new Map();
    (Array.isArray(changes) ? changes : []).forEach((c) => {
      const item = normalizeStrictChange(c);
      if (!item) return;
      const list = byEmp.get(item.employee_id) || [];
      list.push(item);
      byEmp.set(item.employee_id, list);
    });
    const batches = [];
    let current = [];
    for (const empChanges of byEmp.values()) {
      if (empChanges.length > maxPerBatch) {
        if (current.length) { batches.push(current); current = []; }
        for (let i = 0; i < empChanges.length; i += maxPerBatch) batches.push(empChanges.slice(i, i + maxPerBatch));
        continue;
      }
      if (current.length + empChanges.length > maxPerBatch) {
        batches.push(current);
        current = [];
      }
      current.push(...empChanges);
    }
    if (current.length) batches.push(current);
    return batches;
  }

  function extractConflictKeys(err) {
    const keys = [];
    const details = err && err.details;
    const items = Array.isArray(details) ? details : (details && Array.isArray(details.conflicts) ? details.conflicts : []);
    items.forEach((it) => {
      if (it && it.employee_id && it.business_date) keys.push(`${it.employee_id}|${it.business_date}`);
    });
    return keys;
  }

  async function saveAssignmentsBatch(rawChanges) {
    const chunks = chunkByEmployee(rawChanges || []);
    const saved = [];
    const cleared = [];
    for (const chunk of chunks) {
      const res = await requestOnline('POST', '/v1/duty-roster/assignments/batch', { changes: chunk }, newUuid());
      if (!res.ok) {
        return {
          ok: false, status: res.status, saved, cleared,
          error: res.error, conflictKeys: extractConflictKeys(res.error),
        };
      }
      saved.push(...((res.data && res.data.saved) || []));
      cleared.push(...((res.data && res.data.cleared) || []));
    }
    return { ok: true, status: 200, saved, cleared, error: null, conflictKeys: [] };
  }

  const setLocks = ({ locked, targets }) => requestOnline(
    'POST', '/v1/duty-roster/assignments/locks', { locked: Boolean(locked), targets: targets || [] }, newUuid()
  );

  function publishWeek({ weekStart, baseRevision, draftFingerprint, confirmWarnings = false, note }) {
    const body = { base_revision: Number(baseRevision), draft_fingerprint: draftFingerprint, confirm_warnings: Boolean(confirmWarnings) };
    if (note && String(note).trim()) body.note = String(note).trim().slice(0, 500);
    return requestOnline('POST', `/v1/duty-roster/weeks/${encodeURIComponent(weekStart)}/publish`, body, newUuid());
  }

  function buildCopyLastWeekChanges({ prevWeek, targetWeek }) {
    const pStart = prevWeek && prevWeek.week_start;
    const pEnd = addDaysISO(pStart, 6);
    const activeById = new Map(((targetWeek && targetWeek.employees) || []).map((e) => [e.id, e]));
    const presetById = new Map([...((prevWeek && prevWeek.presets) || []), ...((targetWeek && targetWeek.presets) || [])].map((p) => [p.id, p]));
    const existingByKey = new Map(((targetWeek && targetWeek.assignments) || []).map((a) => [`${a.employee_id}|${a.business_date}`, a]));

    const changes = [];
    const skippedLocked = [];
    const missingPosition = [];

    ((prevWeek && prevWeek.assignments) || []).forEach((src) => {
      if (!src || src.business_date < pStart || src.business_date > pEnd) return;
      const emp = activeById.get(src.employee_id);
      if (!emp) return;
      const targetDate = addDaysISO(src.business_date, 7);
      const existing = existingByKey.get(`${emp.id}|${targetDate}`);
      if (existing && existing.is_locked) { skippedLocked.push(`${emp.id}|${targetDate}`); return; }

      const preset = src.preset_id ? presetById.get(src.preset_id) : null;
      const isOff = nonWorkKind(preset && preset.kind);
      const posId = isOff ? null : (src.position_id || emp.position_id || null);
      if (!isOff && !posId) { missingPosition.push({ employee_id: emp.id, display_name: emp.display_name, business_date: targetDate }); return; }

      const custom = src.preset_id ? null : (src.custom_start && src.custom_end ? {
        start: src.custom_start, end: src.custom_end, start_2: src.custom_start_2 || null, end_2: src.custom_end_2 || null,
      } : null);
      if (!src.preset_id && !custom) return;

      changes.push(normalizeStrictChange({
        action: 'set', business_date: targetDate, employee_id: emp.id,
        expected_version: existing ? existing.version : null, position_id: posId, preset_id: src.preset_id || null, custom, note: src.note,
      }));
    });
    return { changes, skippedLocked, missingPosition };
  }

  function filterEmptyOnlyChanges(changes, freshTargetWeek) {
    const occupied = new Set(((freshTargetWeek && freshTargetWeek.assignments) || []).map((a) => `${a.employee_id}|${a.business_date}`));
    return (changes || [])
      .filter((c) => c && c.action === 'set' && !occupied.has(`${c.employee_id}|${c.business_date}`))
      .map((c) => Object.assign({}, c, { expected_version: null }));
  }

  FOH.dutyRosterClient = {
    MAX_BATCH_CELLS, addDaysISO, weekStartFor, fetchWeek, saveAssignmentsBatch,
    setLocks, fetchPublishPreview, publishWeek, buildCopyLastWeekChanges, filterEmptyOnlyChanges, extractConflictKeys, chunkByEmployee,
  };
})(window.FOH = window.FOH || {});
