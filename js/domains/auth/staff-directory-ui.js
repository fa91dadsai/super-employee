// foh-opening/js/domains/auth/staff-directory-ui.js
// Staff directory card (Edit mode → Positions / Staff): KPI strip, search, filter chips,
// cert-urgency sort and per-row locker / health-cert badges. Rendering only; FOH.staff owns editing.
(function (FOH) {
  'use strict';

  const { el, btn } = FOH.view;
  const DAY_MS = 86400000;
  const CERT_WARN_DAYS = 30;
  const LOCKER_CAPACITY = 24;
  const ARCHIVED_RANK_OFFSET = 10;
  const URGENCY_RANK = { expired: 0, warning: 1, missing: 2, ok: 3 };
  const CERT_LABELS = {
    expired: ['منتهية', 'Expired'],
    warning: ['قريبة الانتهاء', 'Expiring Soon'],
    missing: ['غير مسجّلة', 'Not Registered'],
    ok: ['صالحة', 'Valid'],
  };
  const CHIPS = [
    { id: 'all', ar: 'الكل', en: 'All' },
    { id: 'alerts', ar: 'تنبيهات الشهادة', en: 'Cert Alerts' },
    { id: 'noLocker', ar: 'بدون خزانة', en: 'Missing Locker' },
    { id: 'archived', ar: 'مؤرشفون', en: 'Archived' },
  ];
  const dirState = { query: '', filter: 'all' };

  const pick = (ar, pair) => (ar ? pair[0] : pair[1]);
  const norm = (v) => String(v || '').trim().toLowerCase();
  const tr = (key, fallback) => (FOH.i18n && FOH.i18n.t ? FOH.i18n.t(key) : fallback);

  function todayIso() {
    return FOH.time && FOH.time.todayISO ? FOH.time.todayISO() : new Date().toISOString().slice(0, 10);
  }

  function isArchived(person) {
    return !!person && (person.active === false || person.archived === true);
  }

  // Health cert urgency for one person: missing | expired | warning | ok, plus days left.
  function certStatus(person, today) {
    const expiry = person && person.healthCertExpiry;
    if (!expiry) return { status: 'missing', days: null };
    const days = Math.round((Date.parse(expiry + 'T00:00:00Z') - Date.parse((today || todayIso()) + 'T00:00:00Z')) / DAY_MS);
    if (Number.isNaN(days)) return { status: 'missing', days: null };
    if (days < 0) return { status: 'expired', days };
    return { status: days <= CERT_WARN_DAYS ? 'warning' : 'ok', days };
  }

  function certLabel(status, ar) {
    return pick(ar, CERT_LABELS[status] || CERT_LABELS.missing);
  }

  function hasCertAlert(person, today) {
    return !isArchived(person) && certStatus(person, today).status !== 'ok';
  }

  function lacksLocker(person) {
    return !isArchived(person) && !String(person.lockerNumber || person.locker || '').trim();
  }

  // Active first, then expired → warning (<=30d) → missing → ok, then by name.
  function sortByCertUrgency(list, today) {
    const rank = (p) => (isArchived(p) ? ARCHIVED_RANK_OFFSET : 0) + URGENCY_RANK[certStatus(p, today).status];
    return [...list].sort((a, b) => rank(a) - rank(b) || String(a.name || '').localeCompare(String(b.name || '')));
  }

  function matchesQuery(person, query, roleName) {
    const needle = norm(query);
    if (!needle) return true;
    const hay = [person.name, person.nickname, person.phone, person.lockerNumber, roleName ? roleName(person.role) : ''];
    return hay.some((v) => norm(v).includes(needle));
  }

  function matchesFilter(person, filter, today) {
    if (filter === 'active') return !isArchived(person);
    if (filter === 'alerts') return hasCertAlert(person, today);
    if (filter === 'noLocker') return lacksLocker(person);
    if (filter === 'archived') return isArchived(person);
    return true;
  }

  // Options: the filter chip id, a search query, the roleName resolver and today's ISO date.
  function filterStaff(list, opts = {}) {
    const today = opts.today || todayIso();
    const filtered = (list || []).filter((p) => matchesFilter(p, opts.filter || 'all', today) && matchesQuery(p, opts.query, opts.roleName));
    return sortByCertUrgency(filtered, today);
  }

  function computeKpis(list, today) {
    const staff = list || [];
    const active = staff.filter((p) => !isArchived(p));
    return {
      active: active.length,
      certAlerts: active.filter((p) => hasCertAlert(p, today)).length,
      lockersAssigned: active.filter((p) => !lacksLocker(p)).length,
      lockerCapacity: LOCKER_CAPACITY,
      archived: staff.length - active.length,
    };
  }

  function renderKpiStrip(kpis, ar, onPick) {
    const grid = el('div', 'staff-dir-kpis');
    [
      { id: 'active', ico: '🧑‍🍳', lbl: ['موظفون نشطون', 'Active Staff'], val: String(kpis.active) },
      { id: 'alerts', ico: '🏥', lbl: ['تنبيهات الشهادة', 'Health Cert Alerts'], val: String(kpis.certAlerts), warn: kpis.certAlerts > 0 },
      { id: 'noLocker', ico: '🔐', lbl: ['خزائن مخصصة', 'Assigned Lockers'], val: `${kpis.lockersAssigned} / ${kpis.lockerCapacity}` },
      { id: 'archived', ico: '🗄️', lbl: ['مؤرشفون', 'Archived'], val: String(kpis.archived) },
    ].forEach((tile) => {
      const b = el('button', 'staff-dir-kpi' + (tile.warn ? ' is-warn' : '') + (dirState.filter === tile.id ? ' is-on' : ''));
      b.type = 'button';
      b.append(el('small', '', `${tile.ico} ${pick(ar, tile.lbl)}`), el('strong', '', tile.val));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        onPick(tile.id);
      });
      grid.append(b);
    });
    return grid;
  }

  function renderChips(ar, onPick) {
    const row = el('div', 'staff-dir-chips');
    CHIPS.forEach((chip) => {
      const isOn = dirState.filter === chip.id;
      const b = el('button', 'staff-dir-chip' + (isOn ? ' is-on' : ''), ar ? chip.ar : chip.en);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(isOn));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        onPick(chip.id);
      });
      row.append(b);
    });
    return row;
  }

  function certTag(person, ar, today) {
    const info = certStatus(person, today);
    const suffix = info.status === 'warning' ? ` (${info.days}${ar ? ' يوم' : 'd'})` : '';
    return el('span', `tag staff-cert is-${info.status}`, `🏥 ${certLabel(info.status, ar)}${suffix}`);
  }

  function renderRowTags(person, opts) {
    const { ar, roleName, today } = opts;
    const tags = el('span', 'tags');
    if (person.role && roleName) tags.append(el('span', 'tag role', roleName(person.role)));
    const locker = String(person.lockerNumber || '').trim();
    tags.append(el('span', 'tag staff-locker' + (locker ? '' : ' is-missing'), `🔐 ${locker || '—'}`));
    tags.append(certTag(person, ar, today));
    if (person.canEditChecklist) tags.append(el('span', 'tag mine', ar ? '✎ مسموح بالتعديل' : '✎ Can edit'));
    if (person.inv) tags.append(el('span', 'tag mine', '📦 ' + tr('inCounts', 'Counts')));
    if (person.inviteCode) tags.append(el('span', 'tag', '🔑 ' + person.inviteCode));
    if (person.pendingNameChange && person.pendingNameChange.status === 'pending') {
      tags.append(el('span', 'tag late', ar ? '⏳ طلب تعديل معلق' : '⏳ Pending change'));
    }
    if (isArchived(person)) tags.append(el('span', 'tag staff-archived', ar ? 'مؤرشف' : 'Archived'));
    return tags;
  }

  function renderRows(list, opts) {
    const ul = el('ol', 'items staff-dir-list');
    if (!list.length) {
      ul.append(el('li', 'empty', opts.ar ? 'لا يوجد موظفون مطابقون' : 'No matching staff'));
      return ul;
    }
    list.forEach((person) => {
      const li = el('li', 'item rl' + (isArchived(person) ? ' is-archived' : ''));
      const b = btn('task-row', '', 'staff-open', { id: person.id });
      const title = person.nickname && person.nickname !== person.name ? `${person.name} (${person.nickname})` : person.name;
      b.append(el('span', 't', title), renderRowTags(person, opts));
      li.append(b);
      ul.append(li);
    });
    return ul;
  }

  function renderHead(ar) {
    const head = el('div', 'head');
    const nm = el('span', 'nm');
    nm.append(el('span', 'ico', '🧑‍🍳'), el('span', 'nm-t', tr('staffTitle', 'Staff')));
    head.append(nm, btn('link', tr('addStaff', 'Add'), 'staff-add', {}));
    const sub = el('p', 'muted staff-dir-sub', ar
      ? 'إدارة ملفات الموظفين والخزائن والشهادات الصحية وتوفرهم للجدول والتبس.'
      : 'Controls profiles, lockers, health certs and schedule / tip availability.');
    return [head, sub];
  }

  function renderSearch(ar, onInput) {
    const input = el('input', 'in staff-dir-search');
    input.type = 'search';
    input.value = dirState.query;
    input.placeholder = ar ? 'ابحث بالاسم أو الدور أو الخزانة...' : 'Search name, role, locker...';
    input.setAttribute('aria-label', input.placeholder);
    input.addEventListener('input', () => onInput(input.value));
    return input;
  }

  // Options: the staff list, the roleName resolver and the Arabic flag.
  // Search re-fills only the list so the input keeps focus.
  function renderDirectory(root, opts = {}) {
    const staff = opts.staff || [];
    const today = todayIso();
    const rowOpts = { ar: !!opts.ar, roleName: opts.roleName, today };
    const card = el('section', 'card staff-dir');
    const listSlot = el('div', 'staff-dir-slot');
    const fillList = () => {
      listSlot.replaceChildren(renderRows(filterStaff(staff, { ...dirState, roleName: opts.roleName, today }), rowOpts));
    };
    const build = () => {
      card.replaceChildren(...renderHead(rowOpts.ar));
      card.append(renderKpiStrip(computeKpis(staff, today), rowOpts.ar, setFilter));
      card.append(renderSearch(rowOpts.ar, (q) => { dirState.query = q; fillList(); }));
      card.append(renderChips(rowOpts.ar, setFilter));
      fillList();
      card.append(listSlot);
    };
    function setFilter(id) {
      dirState.filter = dirState.filter === id && id !== 'all' ? 'all' : id;
      build();
    }
    build();
    root.append(card);
    return card;
  }

  FOH.staffDirectoryUi = {
    certStatus,
    certLabel,
    isArchived,
    sortByCertUrgency,
    filterStaff,
    computeKpis,
    renderDirectory,
    state: dirState,
  };
})(window.FOH = window.FOH || {});
