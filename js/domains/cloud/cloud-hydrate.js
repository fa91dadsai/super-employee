// foh-opening/js/domains/cloud/cloud-hydrate.js
// Server bootstrap → local state. Server truth replaces stale client flags; queued outbox work is overlaid.
(function (FOH) {
  'use strict';

  const S = FOH.state;
  let myWeekRoster = null;
  let schedulePolicy = { mode: 'simple' };
  let weekStartDay = 'SATURDAY';
  let myWeekStart = null;

  const pendingOps = () => (FOH.cloudOutbox && FOH.cloudOutbox.getPendingOps ? FOH.cloudOutbox.getPendingOps() : []);
  const sameRun = (body, sheetType) => body && body.business_date === S.date && (body.sheet_type || 'opening') === sheetType;

  function saveRunFor(sheetType) {
    if (sheetType === 'closing' && FOH.sheetState && FOH.sheetState.saveClosingRun) FOH.sheetState.saveClosingRun(S.date, S.run);
    else if (sheetType === 'mid' && FOH.sheetState && FOH.sheetState.saveMidRun) FOH.sheetState.saveMidRun(S.date, S.run);
    else if (FOH.store && FOH.store.saveRun) FOH.store.saveRun(S.date, S.run);
  }

  // Full replace of ticks (even when run is null), then re-apply ticks still waiting in the outbox.
  function hydrateChecked(run, sheetType) {
    const checked = {};
    Object.entries((run && run.checked) || {}).forEach(([itemId, val]) => {
      checked[itemId] = val && typeof val === 'object' ? val.at || '' : String(val);
    });
    pendingOps().filter((op) => /\/runs\/tick$/.test(op.path) && sameRun(op.body, sheetType)).forEach((op) => {
      (op.body.item_ids || []).forEach((id) => {
        if (op.body.checked) checked[id] = op.body.at_hm || '';
        else delete checked[id];
      });
    });
    S.run.checked = checked;
  }

  function hydrateClaims(run, sheetType) {
    if (!FOH.sectionClaims || !FOH.sectionClaims.loadClaims) return;
    const claims = FOH.sectionClaims.loadClaims();
    const next = {};
    Object.entries((run && (run.section_claims || run.claimed_sections)) || {}).forEach(([sid, val]) => {
      const who = val && (val.user_name || val.by_name);
      if (who) next[sid] = { by: who, at: String(val.claimed_at || val.at || '').slice(11, 16) };
    });
    pendingOps().filter((op) => /\/runs\/claim-section$/.test(op.path) && sameRun(op.body, sheetType)).forEach((op) => {
      if (op.body.claimed) next[op.body.section_id] = { by: op.body.user_name, at: '' };
      else delete next[op.body.section_id];
    });
    claims[S.date + '|' + sheetType] = next;
    FOH.sectionClaims.saveClaims(claims);
  }

  function hydrateSignoff(run, sheetType) {
    S.run.signedOff = Boolean(run && run.status === 'signed_off');
    if (!FOH.sectionClaims || !FOH.sectionClaims.loadSignoffs) return;
    const map = FOH.sectionClaims.loadSignoffs();
    const key = S.date + '::' + sheetType;
    if (S.run.signedOff) {
      map[key] = { by: run.signed_off_by_name || '', at: String(run.signed_off_at || '').slice(11, 16), reason: run.override_reason || '' };
    } else {
      delete map[key];
    }
    FOH.sectionClaims.saveSignoffs(map);
  }

  function hydrateRun(run, sheetType) {
    if (!S || !S.run) return;
    hydrateChecked(run, sheetType);
    hydrateClaims(run, sheetType);
    hydrateSignoff(run, sheetType);
    if (run && run.supervisor_name) S.run.supervisor = run.supervisor_name;
    if (run && run.captain_name) S.run.captain = run.captain_name;
    if (run && run.assistant_name) S.run.assistant = run.assistant_name;
    saveRunFor(sheetType);
  }

  function hydrateTemplate(tpl) {
    if (!tpl || !Array.isArray(tpl.sections) || !tpl.sections.length || !S.tpl) return;
    if (Number(S.tpl.cloudRevision || 0) >= Number(tpl.revision || 0)) return;
    S.tpl.sections = tpl.sections;
    if (Array.isArray(tpl.tasks)) S.tpl.tasks = tpl.tasks;
    if (Array.isArray(tpl.roles) && tpl.roles.length) S.tpl.roles = tpl.roles;
    S.tpl.cloudRevision = tpl.revision;
    if (FOH.store && FOH.store.saveTemplate) FOH.store.saveTemplate(S.tpl);
  }

  function hydrateTaskLogs(logs) {
    if (!Array.isArray(logs) || !S.log) return;
    logs.forEach((row) => {
      if (!row || !row.task_id) return;
      const list = Array.isArray(S.log[row.task_id]) ? S.log[row.task_id] : (S.log[row.task_id] = []);
      if (list.some((e) => e.occ === row.occurrence_date && e.done === row.done_date)) return;
      list.push({ occ: row.occurrence_date, done: row.done_date, at: row.done_at_hm || '', by: row.done_by_name || '' });
    });
    if (FOH.store && FOH.store.saveLog) FOH.store.saveLog(S.log);
  }

  function isSubmitPending(weekKey, catId, mode) {
    return pendingOps().some((op) => op.path === '/v1/foh-opening/inventory/weeks/' + weekKey + '/submit' &&
      op.body && op.body.category_id === catId && (op.body.mode || 'count') === mode);
  }

  function normalizeRemoteLines(lines) {
    const out = {};
    Object.entries(lines || {}).forEach(([vid, l]) => {
      const src = l || {};
      out[vid] = Object.assign({}, src, { hasPhoto: Boolean(src.hasPhoto || src.has_photo || src.photo) });
    });
    return out;
  }

  // _cloudSynced derives from server state + absence of a queued submit; never from a stale local flag.
  function hydrateWeekBucket(local, remote, weekKey, mode) {
    Object.entries(remote || {}).forEach(([catId, remoteEntry]) => {
      if (local[catId] || !remoteEntry || typeof remoteEntry !== 'object') return;
      local[catId] = Object.assign({}, remoteEntry, {
        lines: normalizeRemoteLines(remoteEntry.lines),
        _cloudSynced: true,
      });
    });
    Object.keys(local).forEach((catId) => {
      const entry = local[catId];
      if (entry && entry.submittedAt) entry._cloudSynced = Boolean(remote[catId]) && !isSubmitPending(weekKey, catId, mode);
    });
  }

  function hydrateWeeks(weeks) {
    (Array.isArray(weeks) ? weeks : []).forEach((w) => {
      if (!w || !w.week_key) return;
      const blank = { published: false, assign: {}, counts: {}, recounts: {}, approved: {} };
      const local = S.inv.weeks[w.week_key] || (S.inv.weeks[w.week_key] = blank);
      local.cloudId = w.id;
      local.cloudRevision = w.revision;
      local.published = Boolean(w.published);
      if (w.assignments && Object.keys(w.assignments).length) local.assign = w.assignments;
      if (w.approved) local.approved = w.approved;
      hydrateWeekBucket(local.counts || {}, w.counts || {}, w.week_key, 'count');
      hydrateWeekBucket(local.recounts || {}, w.recounts || {}, w.week_key, 'recount');
    });
  }

  function remoteBreakageToLocal(r) {
    return {
      id: r.id,
      cloudId: r.id,
      cloudOpId: 'synced',
      variantId: r.variant_id || '',
      itemLabel: r.item_label || '',
      cond: r.condition === 'repair' ? 'repair' : 'writeoff',
      qty: Number(r.qty) || 1,
      note: r.note || '',
      photo: '',
      hasPhoto: Boolean(r.has_photo || r.photo_data),
      by: r.by_name || '',
      at: String(r.created_at || '').slice(0, 16).replace('T', ' '),
      approved: r.status === 'approved',
      status: r.status || 'pending',
      countKey: r.count_week_key || '',
      countCat: r.count_category_id || '',
    };
  }

  function hydrateBreakage(rows) {
    const list = S.inv.breakage || (S.inv.breakage = []);
    const byId = new Map((Array.isArray(rows) ? rows : []).map((b) => [b.id, b]));
    const seen = new Set();
    list.forEach((b) => {
      const remote = byId.get(b.cloudId || b.id);
      if (!remote) return;
      seen.add(remote.id);
      b.cloudId = remote.id;
      b.hasPhoto = Boolean(remote.has_photo || remote.photo_data || b.photo);
      b.approved = remote.status === 'approved';
      b.status = remote.status;
    });
    byId.forEach((remote, id) => {
      if (!seen.has(id)) list.push(remoteBreakageToLocal(remote));
    });
  }

  function hydrateInventory(weeks, breakage) {
    if (!S.inv) return;
    S.inv.weeks = S.inv.weeks || {};
    hydrateWeeks(weeks);
    hydrateBreakage(breakage);
    if (FOH.invStore && FOH.invStore.save) FOH.invStore.save(S.inv);
  }

  function hydrateDayOffs(rows) {
    if (!Array.isArray(rows) || !FOH.dayOff || !FOH.dayOff.saveDayOffList) return;
    FOH.dayOff.saveDayOffList(rows.map((r) => ({
      id: r.id, employeeId: r.employee_id || null, staffId: r.staff_id, staffName: r.staff_name, date: r.business_date,
      kind: r.request_kind, preferredDow: r.preferred_dow, reason: r.reason || '', status: r.status,
      syncedToSchedule: Boolean(r.synced_to_schedule), reviewedBy: r.reviewed_by_name || '',
    })));
  }

  function applyBootstrap(boot, sheetType = 'opening') {
    if (!boot || typeof boot !== 'object') return;
    if (FOH.sessionAuth && FOH.sessionAuth.applyServerCapabilities) FOH.sessionAuth.applyServerCapabilities(boot);
    if (FOH.time && FOH.time.setBusinessContext) {
      FOH.time.setBusinessContext({ operationalDate: boot.operational_business_date, cutoffHM: boot.business_day_cutoff });
    }
    if (boot.today_roster && FOH.cloudSync) FOH.cloudSync.applyTodayRosterToRun(boot.today_roster);
    myWeekRoster = Array.isArray(boot.my_week_roster) ? boot.my_week_roster : null;
    weekStartDay = boot.week_start_day || weekStartDay || 'SATURDAY';
    myWeekStart = boot.my_week_start || null;
    const settings = (boot.template && boot.template.settings) || {};
    schedulePolicy = boot.schedule_policy || settings.schedule_policy || { mode: 'simple' };
    hydrateTemplate(boot.template);
    hydrateRun(boot.run || null, sheetType);
    hydrateTaskLogs(boot.task_logs);
    hydrateInventory(boot.inventory_weeks, boot.breakage_reports);
    hydrateDayOffs(boot.day_off_requests);
  }

  // Local IndexedDB photo first; otherwise lazy GET /v1/foh-opening/photos/:kind/:id (data:image/* only).
  async function showPhoto(img, localId, remote) {
    const local = localId && FOH.photos ? await FOH.photos.get(localId) : null;
    let src = local;
    if (!src && remote && remote.id && FOH.cloudSync) {
      const path = '/v1/foh-opening/photos/' + encodeURIComponent(remote.kind) + '/' + encodeURIComponent(remote.id) + (remote.query || '');
      const res = await FOH.cloudSync.apiRequest('GET', path);
      src = res.ok && res.data ? res.data.photo_data || '' : '';
    }
    if (src && /^data:image\//.test(src)) img.src = src;
    else img.hidden = true;
  }

  FOH.cloudHydrate = {
    applyBootstrap,
    showPhoto,
    getMyWeekRoster: () => myWeekRoster,
    getSchedulePolicy: () => schedulePolicy,
    getWeekStartDay: () => weekStartDay,
    getMyWeekStart: () => myWeekStart,
    clear: () => {
      myWeekRoster = null;
      myWeekStart = null;
      weekStartDay = 'SATURDAY';
      schedulePolicy = { mode: 'simple' };
    },
  };
})(window.FOH = window.FOH || {});
