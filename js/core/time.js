// Scheduled tasks: when each one is due, and its state on a given day.
// Pure functions over (task, log, date); dates are "YYYY-MM-DD" strings.
//
// weekly   : due on the chosen weekdays.
// interval : due every N days counted from the last time it was DONE (or from
//            its start date if never done), so a late soy change is never
//            followed by an early one.
// once     : a single date.
// carry    : a missed occurrence stays on the list, marked late, until done.
(function (FOH) {
  'use strict';

  const DAY = 86400000;
  const toDate = (iso) => new Date(iso + 'T00:00:00Z');
  const toIso = (d) => d.toISOString().slice(0, 10);
  const addDays = (iso, n) => toIso(new Date(toDate(iso).getTime() + n * DAY));
  const diffDays = (a, b) => Math.round((toDate(a) - toDate(b)) / DAY);
  const weekday = (iso) => toDate(iso).getUTCDay();
  const minutes = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

  const entries = (log, task) => (Array.isArray(log[task.id]) ? log[task.id] : []);
  const lastDone = (log, task) => entries(log, task).reduce((m, e) => (!m || e.done > m.done ? e : m), null);

  // Latest weekly occurrence on or before `date` (looks back one week).
  function lastWeekly(task, date) {
    for (let i = 0; i < 7; i++) {
      const d = addDays(date, -i);
      if (task.rule.days.includes(weekday(d))) return d;
    }
    return null;
  }

  // Next date the interval task is due (may be in the past = overdue).
  function intervalDue(task, log, today) {
    const last = lastDone(log, task);
    if (last) return addDays(last.done, task.rule.every);
    return task.start || today;
  }

  // State of a task on `date`: null (nothing to show) or
  // { task, occ, late, doneEntry, status } where status is
  // 'done' | 'upcoming' | 'due' | 'late'.
  function stateOn(task, log, opts = {}) {
    const isLegacy = typeof opts === 'string';
    const date = isLegacy ? opts : opts.date;
    const today = isLegacy ? arguments[3] : opts.today;
    const nowHM = isLegacy ? arguments[4] : opts.nowHM;

    if (task.paused) return null;
    if (task.start && date < task.start) return null;
    if (task.endDate && date > task.endDate) return null;
    const doneToday = entries(log, task).find((e) => e.done === date);
    if (doneToday) return { task, occ: doneToday.occ, doneEntry: doneToday, status: 'done' };
    let occ = null;
    if (task.rule.type !== 'interval') {
      occ = task.rule.type === 'once' ? task.rule.date : lastWeekly(task, date);
      if (!occ || occ > date) return null;
      const handled = entries(log, task).some((e) => e.occ === occ);
      if (handled || (occ !== date && !task.carry)) return null;
    } else {
      occ = intervalDue(task, log, today);
      if (occ > date || (occ < date && !task.carry)) return null;
    }
    // Looking ahead: an occurrence that has not happened yet cannot be "late".
    if (occ < date && date > today && occ >= today) return null;
    let status = 'due';
    if (occ < date) status = 'late';
    else if (date === today) {
      const now = minutes(nowHM);
      if (now < minutes(task.time)) status = 'upcoming';
      else if (now > minutes(task.time) + task.lateAfter) status = 'late';
    } else if (date < today) status = 'late';
    return { task, occ, doneEntry: null, status };
  }

  // Projected due dates after `date` (up to `count`, within `days` days).
  function upcoming(task, log, opts = {}) {
    const isLegacy = typeof opts !== 'object' || opts === null || !('date' in opts);
    const date = isLegacy ? arguments[2] : opts.date;
    const today = isLegacy ? arguments[3] : opts.today;
    const days = isLegacy ? arguments[4] : opts.days;
    const count = isLegacy ? arguments[5] : opts.count;
    if (task.paused) return [];
    if (task.endDate && date > task.endDate) return [];
    const out = [];
    const end = addDays(date, days);
    if (task.rule.type === 'once') {
      const d = task.rule.date;
      if (task.endDate && d > task.endDate) return [];
      const handled = entries(log, task).some((e) => e.occ === d);
      return d && d > date && d <= end && !handled ? [d] : [];
    }
    if (task.rule.type === 'weekly') {
      for (let d = addDays(date, 1); d <= end && out.length < count; d = addDays(d, 1)) {
        if (task.rule.days.includes(weekday(d))) out.push(d);
      }
      return out;
    }
    // Interval: if due on/before `date`, assume it gets done on `date`.
    const due = intervalDue(task, log, today);
    let d = due > date ? due : addDays(date, task.rule.every);
    for (; d <= end && out.length < count; d = addDays(d, task.rule.every)) {
      if (task.endDate && d > task.endDate) break;
      out.push(d);
    }
    return out;
  }

  // Week grid: for each of 7 days from `weekStart`, the tasks on that day.
  // Past days show what was done or missed, today shows live state,
  // later days show projected dates.
  function week(tasks, log, opts = {}) {
    const isLegacy = typeof opts === 'string';
    const weekStart = isLegacy ? opts : opts.weekStart;
    const today = isLegacy ? arguments[3] : opts.today;
    const nowHM = isLegacy ? arguments[4] : opts.nowHM;

    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(weekStart, i);
      const cells = [];
      tasks.forEach((task) => {
        if (date === today) {
          const st = stateOn(task, log, { date, today, nowHM });
          if (st) cells.push({ task, status: st.status });
        } else if (date < today) {
          const done = entries(log, task).find((e) => e.done === date);
          if (done) cells.push({ task, status: 'done' });
          else if (!task.paused && scheduledOn(task, date)) {
            const handled = entries(log, task).some((e) => e.occ === date);
            if (!handled) cells.push({ task, status: 'missed' });
          }
        } else if (upcoming(task, log, { date: today, today, days: diffDays(date, today), count: 99 }).includes(date)) {
          cells.push({ task, status: 'planned' });
        }
      });
      return { date, cells };
    });
  }

  // Fixed-date occurrence on `date` (weekly or one-time; not interval).
  const scheduledOn = (task, date) => {
    if (task.start && date < task.start) return false;
    if (task.endDate && date > task.endDate) return false;
    if (task.rule.type === 'once') return task.rule.date === date;
    if (task.rule.type === 'weekly') return task.rule.days.includes(weekday(date));
    if (task.rule.type === 'interval') {
      const diff = diffDays(date, task.start || date);
      return diff >= 0 && (diff % task.rule.every === 0);
    }
    return false;
  };

  // First day of the week containing `iso`; `first` = 0 Sunday … 6 Saturday.
  const weekStart = (iso, first) => addDays(iso, -((weekday(iso) - (first || 0) + 7) % 7));

  // Mark done / undo for `date`.
  function toggle(log, st, opts = {}) {
    const isLegacy = typeof opts === 'string';
    const date = isLegacy ? opts : opts.date;
    const at = isLegacy ? arguments[3] : opts.at;
    const by = (isLegacy ? arguments[4] : opts.by) || '';

    const list = Array.isArray(log[st.task.id]) ? log[st.task.id] : (log[st.task.id] = []);
    if (st.doneEntry) {
      log[st.task.id] = list.filter((e) => e !== st.doneEntry && !(e.done === date && e.occ === st.doneEntry.occ));
    } else {
      list.push({ occ: st.occ, done: date, at, by });
    }
  }

  FOH.schedule = { stateOn, upcoming, week, weekStart, toggle, lastDone, addDays, weekday, diffDays };

  // ---- Asia/Amman business clock (mirrors server helpers_time.ts) ----
  // A service day that crosses midnight belongs to the opening date until the
  // branch cutoff (default 06:00 Amman). The server-sent operational date wins.
  const ZONE = 'Asia/Amman';
  const DEFAULT_CUTOFF = '06:00';
  const HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
  let branchCutoff = DEFAULT_CUTOFF;
  let serverBusinessDate = '';

  function zonedParts(now) {
    const d = now instanceof Date ? now : new Date(now === undefined ? Date.now() : now);
    try {
      const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      });
      const parts = {};
      fmt.formatToParts(d).forEach((p) => { parts[p.type] = p.value; });
      return { date: parts.year + '-' + parts.month + '-' + parts.day, hm: parts.hour + ':' + parts.minute };
    } catch (err) {
      /* Intl timezone data missing: fall back to the device clock */
      return { date: toIso(new Date(d.getTime() - d.getTimezoneOffset() * 60000)), hm: d.toTimeString().slice(0, 5) };
    }
  }

  // businessDateISO(cutoffHM?, now?) — also accepts the legacy businessDateISO(now) form.
  function businessDateISO(cutoffOrNow, maybeNow) {
    const legacyNow = cutoffOrNow instanceof Date || typeof cutoffOrNow === 'number';
    const cutoff = !legacyNow && HM_RE.test(String(cutoffOrNow || '')) ? cutoffOrNow : branchCutoff;
    const now = legacyNow ? cutoffOrNow : maybeNow;
    if (now === undefined && serverBusinessDate) return serverBusinessDate;
    const z = zonedParts(now);
    return minutes(z.hm) < minutes(cutoff) ? addDays(z.date, -1) : z.date;
  }

  function setBusinessContext(ctx = {}) {
    if (HM_RE.test(String(ctx.cutoffHM || ''))) branchCutoff = ctx.cutoffHM;
    serverBusinessDate = ISO_RE.test(String(ctx.operationalDate || '')) ? ctx.operationalDate : '';
  }

  FOH.time = Object.assign(FOH.time || {}, {
    ZONE,
    zonedParts,
    businessDateISO,
    setBusinessContext,
    ammanNowHM: () => zonedParts().hm,
    getBranchCutoff: () => branchCutoff,
  });
})(window.FOH = window.FOH || {});
