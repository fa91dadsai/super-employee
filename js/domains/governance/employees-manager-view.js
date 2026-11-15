// foh-opening/js/domains/governance/employees-manager-view.js
// Clean Manager-Only Mobile Employees, Named Health Certificates & Lockers Hub
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const S = FOH.state;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : true);

  let activeFilter = 'all';
  let searchQuery = '';

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
  }

  function roleName(id) {
    return ((S.tpl.roles || []).find((r) => r.id === id) || {}).name || (id || '—');
  }

  function calcCertState(member) {
    const exp = member.healthCertExpiry || '';
    const certName = (member.healthCertName || '').trim() || (isAr() ? 'شهادة صحية' : 'Health Certificate');
    if (!exp) return { status: 'missing', daysLeft: -999, certName };
    const today = FOH.time && FOH.time.todayISO ? FOH.time.todayISO() : new Date().toISOString().slice(0, 10);
    const diff = Math.ceil((new Date(exp + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
    const status = diff < 0 ? 'expired' : diff <= 30 ? 'warning' : 'ok';
    return { status, daysLeft: diff, certName, exp };
  }

  function certBadgeText(info, ar) {
    if (info.status === 'expired') return ar ? `🚨 منتهية (${Math.abs(info.daysLeft)} ي)` : `🚨 Expired (${Math.abs(info.daysLeft)}d)`;
    if (info.status === 'warning') return ar ? `⚠️ تنتهي خلال ${info.daysLeft} ي` : `⚠️ ${info.daysLeft}d left`;
    if (info.status === 'missing') return ar ? 'غير مسجلة' : 'Missing';
    return ar ? `✓ سارية (${info.exp})` : `✓ Valid (${info.exp})`;
  }

  function renderHeaderAndKpis(staffList, ar) {
    let alerts = 0;
    let lockers = 0;
    staffList.forEach((m) => {
      if (calcCertState(m).status !== 'ok') alerts += 1;
      if ((m.lockerNumber || '').trim()) lockers += 1;
    });

    const hero = el('section', 'tips-hero');
    const top = el('div', 'tips-hero-top');
    const titleBox = el('div', '');
    titleBox.append(
      el('h2', '', '🪪 ' + (ar ? 'إدارة الموظفين، الشهادات واللوكرز' : 'Employees, Health Certs & Lockers')),
      el('p', '', ar ? 'تحكم مبسط وسريع ببيانات الفريق وأسماء الشهادات وأرقام الخزائن' : 'Simple directory for staff, named health certs & lockers')
    );

    const addBtn = el('button', 'btn primary small', ar ? '+ موظف جديد' : '+ Add Staff');
    addBtn.type = 'button';
    addBtn.addEventListener('click', () => FOH.staff && FOH.staff.open && FOH.staff.open(null));
    top.append(titleBox, addBtn);
    hero.append(top);

    const kpis = el('div', 'tips-kpi-grid');
    kpis.append(
      el('div', 'tips-kpi', ''),
      el('div', 'tips-kpi' + (alerts > 0 ? ' warn' : ''), ''),
      el('div', 'tips-kpi net', '')
    );
    kpis.children[0].append(el('small', '', ar ? '👥 الفريق النشط' : '👥 Staff'), el('strong', '', String(staffList.length)));
    kpis.children[1].append(el('small', '', ar ? '🩺 تنبيهات الشهادات' : '🩺 Cert Alerts'), el('strong', '', String(alerts)));
    kpis.children[2].append(el('small', '', ar ? '🔐 اللوكرز المخصصة' : '🔐 Lockers'), el('strong', '', `${lockers} / 24`));
    return { hero, kpis, alerts };
  }

  function renderControls(staffList, alerts, ar, onRefresh) {
    const wrap = el('section', 'card');
    wrap.style.padding = '12px';

    const searchIn = el('input', 'in');
    searchIn.type = 'search';
    searchIn.value = searchQuery;
    searchIn.placeholder = ar ? '🔍 بحث بالاسم، اللوكر، أو الشهادة...' : '🔍 Search name, locker or certificate...';
    searchIn.style.marginBottom = '10px';
    searchIn.addEventListener('input', (e) => {
      searchQuery = e.target.value || '';
      onRefresh(true);
    });

    const filters = el('div', 'dow-quick-pills');
    const defs = [
      ['all', ar ? `الكل (${staffList.length})` : `All (${staffList.length})`],
      ['cert_alert', ar ? `تنبيه شهادة (${alerts})` : `Cert Alerts (${alerts})`],
      ['no_locker', ar ? 'بدون لوكر' : 'No Locker'],
    ];
    defs.forEach(([key, label]) => {
      const b = el('button', 'date-chip' + (activeFilter === key ? ' on' : ''), label);
      b.type = 'button';
      b.addEventListener('click', () => {
        activeFilter = key;
        onRefresh(false);
      });
      filters.append(b);
    });

    wrap.append(searchIn, filters);
    return wrap;
  }

  function renderStaffCard(member, ar) {
    const info = calcCertState(member);
    const locker = (member.lockerNumber || '').trim().toUpperCase();
    const card = el('div', 'lr-card ' + (info.status === 'expired' ? 'is-absent' : info.status === 'ok' ? 'is-worked' : 'is-late'));

    const top = el('div', 'lr-card-top');
    const avatar = el('div', 'lr-avatar', (member.name || 'ST').slice(0, 2).toUpperCase());
    const ident = el('div', 'lr-card-info');
    ident.append(
      el('span', 'lr-card-name', member.name || ''),
      el('div', 'lr-card-meta', roleName(member.role) + (member.phone ? ' · ' + member.phone : ''))
    );

    const editBtn = el('button', 'btn small', ar ? '✏️ تعديل' : '✏️ Edit');
    editBtn.type = 'button';
    editBtn.addEventListener('click', () => FOH.staff && FOH.staff.open && FOH.staff.open(member.id));
    top.append(avatar, ident, editBtn);

    const metaRow = el('div', 'lr-kpi-row');
    const certChip = el('span', 'lr-kpi ' + (info.status === 'ok' ? 'is-ok' : 'is-warn'));
    certChip.textContent = `🪪 ${info.certName}${member.healthCertNo ? ' #' + member.healthCertNo : ''} · ${certBadgeText(info, ar)}`;

    const lockerChip = el('span', 'lr-kpi ' + (locker ? 'is-ok' : ''));
    lockerChip.textContent = locker ? `🔐 ${ar ? 'لوكر' : 'Locker'} #${locker}` : (ar ? '🔐 بدون لوكر' : '🔐 No Locker');

    metaRow.append(certChip, lockerChip);
    if (!member.active) {
      metaRow.append(el('span', 'lr-kpi is-warn', ar ? 'غير نشط' : 'Inactive'));
    }
    card.append(top, metaRow);
    return card;
  }

  function renderEmployeesView(root) {
    if (!root) return;
    const ar = isAr();
    const sess = getSession();
    const isMgr = !!(sess && sess.isManager);
    root.replaceChildren();

    if (!isMgr) {
      root.append(el('section', 'card', el('p', 'empty', ar ? '⚠️ هذه الصفحة مخصصة للمدير فقط.' : '⚠️ Manager access required.')));
      return;
    }

    const staffList = S.tpl.staff || [];
    const { hero, kpis, alerts } = renderHeaderAndKpis(staffList, ar);
    const listWrap = el('div', '');
    listWrap.style.display = 'flex';
    listWrap.style.flexDirection = 'column';
    listWrap.style.gap = '10px';

    const drawList = () => {
      listWrap.replaceChildren();
      const q = searchQuery.trim().toLowerCase();
      const filtered = staffList.filter((m) => {
        const matchQ = !q
          || (m.name || '').toLowerCase().includes(q)
          || roleName(m.role).toLowerCase().includes(q)
          || (m.lockerNumber || '').toLowerCase().includes(q)
          || (m.healthCertName || '').toLowerCase().includes(q)
          || (m.healthCertNo || '').toLowerCase().includes(q);
        if (!matchQ) return false;
        if (activeFilter === 'cert_alert') return calcCertState(m).status !== 'ok';
        if (activeFilter === 'no_locker') return !(m.lockerNumber || '').trim();
        return true;
      });
      if (!filtered.length) {
        listWrap.append(el('div', 'card', el('p', 'empty', ar ? 'لا توجد نتائج مطابقة.' : 'No matching employees.')));
        return;
      }
      filtered.forEach((m) => listWrap.append(renderStaffCard(m, ar)));
    };

    const controls = renderControls(staffList, alerts, ar, (searchOnly) => {
      if (searchOnly) drawList();
      else renderEmployeesView(root);
    });
    drawList();
    root.append(hero, kpis, controls, listWrap);
  }

  FOH.employeesManagerView = { renderEmployeesView };
})(window.FOH = window.FOH || {});
