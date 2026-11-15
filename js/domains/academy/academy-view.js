// foh-opening/js/domains/academy/academy-view.js
// Menu & Beverage Training Academy, Verification Quiz & Tip Point Bonus Sync
(function (FOH) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const { el } = FOH.view;

  const ACADEMY_CATALOG_KEY = 'super-employee.academy.catalog.v2';
  const ACADEMY_PROGRESS_KEY = 'super-employee.academy.progress.v1';

  function isAr() {
    return FOH.i18n ? FOH.i18n.lang === 'ar' : false;
  }

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
  }

  function loadTipsData() {
    if (FOH.tipsStore && FOH.tipsStore.loadTipsData) return FOH.tipsStore.loadTipsData();
    return FOH.tipsView && FOH.tipsView.loadTipsData ? FOH.tipsView.loadTipsData() : null;
  }

  function saveTipsData(d) {
    if (FOH.tipsStore && FOH.tipsStore.saveTipsData) return FOH.tipsStore.saveTipsData(d);
    if (FOH.tipsView && FOH.tipsView.saveTipsData) FOH.tipsView.saveTipsData(d);
  }

  function getDefaultCatalog() {
    return (FOH.academyCatalogData && FOH.academyCatalogData.DEFAULT_ACADEMY_ITEMS) || [];
  }

  function loadAcademyCatalog() {
    try {
      const raw = FOH.safeJsonParse(localStorage.getItem(ACADEMY_CATALOG_KEY), 'null');
      if (Array.isArray(raw) && raw.length) return raw;
    } catch (err) { /* Storage read fallback */ }
    return getDefaultCatalog();
  }

  function saveAcademyCatalog(list) {
    try {
      localStorage.setItem(ACADEMY_CATALOG_KEY, JSON.stringify(list));
    } catch (err) { /* Storage write fallback */ }
  }

  function loadAcadProgress() {
    try {
      const raw = FOH.safeJsonParse(localStorage.getItem(ACADEMY_PROGRESS_KEY), 'null');
      if (raw && typeof raw === 'object') return raw;
    } catch (err) { /* Storage read fallback */ }
    return {
      fadi: { xp: 140, masteredIds: ['dish_wagyu', 'dish_burrata', 'drink_ceen_mule'], studiedIds: ['dish_wagyu', 'dish_burrata', 'drink_ceen_mule'], quizAnswered: 14, quizCorrect: 13 },
      ali: { xp: 100, masteredIds: ['dish_wagyu', 'dish_burrata'], studiedIds: ['dish_wagyu', 'dish_burrata'], quizAnswered: 10, quizCorrect: 9 },
      sara: { xp: 60, masteredIds: ['dish_burrata'], studiedIds: ['dish_wagyu', 'dish_burrata'], quizAnswered: 6, quizCorrect: 5 },
      maher: { xp: 120, masteredIds: ['drink_ceen_mule', 'drink_smoky_negroni'], studiedIds: ['drink_ceen_mule', 'drink_smoky_negroni'], quizAnswered: 12, quizCorrect: 11 },
    };
  }

  function saveAcadProgress(prog) {
    try {
      localStorage.setItem(ACADEMY_PROGRESS_KEY, JSON.stringify(prog));
    } catch (err) { /* Storage write fallback */ }
  }

  function getMyAcadRecord() {
    const sess = getSession();
    const uname = (sess && sess.username ? sess.username.toLowerCase() : 'fadi');
    const all = loadAcadProgress();
    if (!all[uname]) {
      all[uname] = { xp: 0, masteredIds: [], studiedIds: [], quizAnswered: 0, quizCorrect: 0 };
      saveAcadProgress(all);
    }
    return { uname, rec: all[uname], all };
  }

  // Sync Academy Bonus Tip Points into Tips DB (Every 100 XP = +5 Bonus Tip Points, up to +15 max)
  function syncAcademyBonusToTips(uname, xp) {
    const bonusPts = Math.min(15, Math.floor((xp || 0) / 100) * 5);
    const tipsDB = loadTipsData();
    if (tipsDB && tipsDB.staff && tipsDB.staff[uname]) {
      if (typeof tipsDB.staff[uname].basePoints !== 'number') {
        tipsDB.staff[uname].basePoints = tipsDB.staff[uname].points;
      }
      tipsDB.staff[uname].bonusPoints = bonusPts;
      tipsDB.staff[uname].points = tipsDB.staff[uname].basePoints + bonusPts;
      saveTipsData(tipsDB);
    }
    return bonusPts;
  }

  let acadCatFilter = 'all';
  let acadClusterFilter = 'AUTO';

  function resolveActiveCluster(isMgr) {
    if (isMgr && acadClusterFilter !== 'AUTO') return acadClusterFilter;
    if (FOH.scheduleMatrixStore && FOH.scheduleMatrixStore.resolveEmployeeContext) {
      return FOH.scheduleMatrixStore.resolveEmployeeContext().positionCode || 'WAITER';
    }
    const sess = getSession();
    return String((sess && (sess.positionCode || sess.position_code)) || 'WAITER').toUpperCase();
  }

  function getItemsForCluster(clusterCode, catalogOpt) {
    const items = catalogOpt || loadAcademyCatalog();
    const matcher = FOH.academyCatalogData && FOH.academyCatalogData.itemMatchesCluster;
    if (!matcher) return items;
    return items.filter((it) => matcher(it, clusterCode));
  }

  function setClusterFilter(cluster) {
    acadClusterFilter = String(cluster || 'AUTO').toUpperCase();
  }

  function getClusterPointsSnapshot(uname, clusterCode) {
    const engine = FOH.pointsMeritEngine;
    const st = FOH.scheduleMatrixStore;
    const state = st && st.loadMatrixState ? st.loadMatrixState() : { points_by_employee: {} };
    const idn = engine ? engine.resolveStaffIdentity({ staffKey: uname, positionCode: clusterCode }) : { employeeId: 'staff_' + uname, positionCode: clusterCode };
    const pts = Number((state.points_by_employee && state.points_by_employee[idn.employeeId]) || 0);
    return engine ? engine.resolveClusterLevel(pts, idn.positionCode) : { positionCode: clusterCode, level: 1, totalPoints: pts, nextLevel: 2, pointsToNext: 100 };
  }

  function renderAcademyHero(opts) {
    const { uname, rec, masteredCount, catalogLength, masteryPct, bonusPts, activeCluster, lvlInfo, isMgr, ar, onPopQuiz, onAddItem } = opts;
    const hero = el('div', 'acad-hero');
    const top = el('div', '');
    top.style.display = 'flex';
    top.style.justifyContent = 'space-between';
    top.style.alignItems = 'flex-start';
    top.style.flexWrap = 'wrap';
    top.style.gap = '10px';

    const titleBox = el('div', '');
    titleBox.append(
      el('h2', '', '🎓 ' + (ar ? 'أكاديمية الأطباق والمهارات حسب الدور الوظيفي' : 'Role-Cluster Menu & Ops Academy')),
      el('p', '', ar ? 'مسارك المعزول حسب دورك: أتقن الأصناف واجتز الاختبارات لترقية مستواك وزيادة حصتك من نقطة المجتهدين.' : 'Role-isolated curriculum: master items and pass quizzes to raise your Level & Merit Tip share.')
    );
    const badges = el('div', '');
    badges.style.display = 'flex';
    badges.style.gap = '6px';
    badges.style.flexWrap = 'wrap';
    const nextHint = lvlInfo.nextLevel ? ` · +${lvlInfo.pointsToNext} -> Lv ${lvlInfo.nextLevel}` : ' · MAX';
    badges.append(
      el('span', 'dayoff-badge approved', `🎯 ${activeCluster} · Lv ${lvlInfo.level} (${lvlInfo.totalPoints} pts${nextHint})`),
      el('span', 'dayoff-badge approved', `⭐ ${rec.xp} XP`),
      el('span', 'dayoff-badge pending', `💰 +${bonusPts} ` + (ar ? 'نقطة مكافأة' : 'Bonus Pts'))
    );
    top.append(titleBox, badges);

    const progLbl = el('div', '');
    progLbl.style.display = 'flex';
    progLbl.style.justifyContent = 'space-between';
    progLbl.style.fontSize = '0.78rem';
    progLbl.style.marginTop = '10px';
    progLbl.style.fontWeight = '700';
    progLbl.append(
      el('span', '', ar ? 'اكتمال مسار المجموعة:' : 'Cluster Mastery Progress:'),
      el('span', '', `${masteredCount} / ${catalogLength} (${masteryPct}%)`)
    );
    const progBar = el('div', 'acad-progress-bar');
    const progFill = el('div', '');
    progFill.style.width = `${masteryPct}%`;
    progBar.append(progFill);

    const heroBtns = el('div', '');
    heroBtns.style.display = 'flex';
    heroBtns.style.flexWrap = 'wrap';
    heroBtns.style.gap = '8px';
    heroBtns.style.marginTop = '10px';
    const popQuizBtn = el('button', 'snooze-btn done-now', ar ? '⚡ تحدي الأسئلة السريع (+XP)' : '⚡ Quick Quiz (+XP)');
    popQuizBtn.type = 'button';
    popQuizBtn.addEventListener('click', onPopQuiz);
    heroBtns.append(popQuizBtn);

    if (isMgr) {
      const addDishBtn = el('button', 'snooze-btn', ar ? '➕ إضافة صنف للأكاديمية' : '➕ Add Dish / Lesson');
      addDishBtn.type = 'button';
      addDishBtn.addEventListener('click', onAddItem);
      heroBtns.append(addDishBtn);
    }
    hero.append(top, progLbl, progBar, heroBtns);
    return hero;
  }

  function renderAcademyFilterBar(opts) {
    const { catalogLength, masteredCount, isMgr, onFilterChange, ar } = opts;
    const wrap = el('div', '');
    const fBar = el('div', 'ord-view-switch');
    [
      ['all', ar ? 'الكل (' + catalogLength + ')' : 'All (' + catalogLength + ')'],
      ['food', ar ? '🍽 المأكولات والأطباق' : '🍽 Food Dishes'],
      ['drink', ar ? '🍸 المشروبات والبار' : '🍸 Drinks & Bar'],
      ['todo', ar ? '📖 غير مكتمل (' + (catalogLength - masteredCount) + ')' : '📖 To Master (' + (catalogLength - masteredCount) + ')'],
    ].forEach(([k, lbl]) => {
      const b = el('button', acadCatFilter === k ? 'on' : '', lbl);
      b.type = 'button';
      b.addEventListener('click', () => {
        acadCatFilter = k;
        onFilterChange();
      });
      fBar.append(b);
    });
    wrap.append(fBar);

    if (isMgr) {
      const cBar = el('div', 'ord-view-switch');
      cBar.style.marginTop = '6px';
      ['AUTO', 'ALL', 'CAPTAIN', 'WAITER', 'BARTENDER', 'HOSTESS'].forEach((c) => {
        const b = el('button', acadClusterFilter === c ? 'on' : '', c === 'AUTO' ? (ar ? '🎯 دوري' : '🎯 My Cluster') : c);
        b.type = 'button';
        b.addEventListener('click', () => {
          acadClusterFilter = c;
          onFilterChange();
        });
        cBar.append(b);
      });
      wrap.append(cBar);
    }
    return wrap;
  }

  function renderAcademyCard(opts) {
    const { item, rec, all, onVerify, ar } = opts;
    const isMastered = rec.masteredIds.includes(item.id);
    const isStudied = rec.studiedIds.includes(item.id);
    const card = el('article', 'acad-item-card' + (isMastered ? ' mastered' : ''));

    const topRow = el('div', '');
    topRow.style.display = 'flex';
    topRow.style.justifyContent = 'space-between';
    topRow.style.alignItems = 'flex-start';
    topRow.style.gap = '8px';

    const statusBadge = isMastered
      ? '<span class="dayoff-badge approved">🎓 ' + (ar ? 'متقن ومعتمد ✓' : 'Mastered ✓') + '</span>'
      : isStudied
      ? '<span class="dayoff-badge pending">🎯 ' + (ar ? 'بانتظار اجتياز الاختبار' : 'Ready for Quiz') + '</span>'
      : '<span class="dayoff-badge">' + (ar ? '📖 قيد التعلم' : '📖 To Study') + '</span>';

    topRow.innerHTML =
      '<div><small style="color:var(--accent);font-weight:800;">' + (ar ? item.catLabelAr : item.catLabelEn) + '</small>' +
      '<h3 style="margin:2px 0;font-size:1.02rem;">' + (ar ? item.nameAr : item.nameEn) + '</h3></div>' +
      statusBadge;

    const desc = el('p', '');
    desc.style.margin = '2px 0';
    desc.style.fontSize = '0.84rem';
    desc.style.lineHeight = '1.5';
    desc.textContent = ar ? item.descAr : item.descEn;

    const meta = el('div', 'acad-meta-box');
    meta.innerHTML =
      '<div><b>🧾 ' + (ar ? 'المكونات والتحضير:' : 'Ingredients & Prep:') + '</b> ' + item.ingredientsAr + '</div>' +
      '<div style="margin-top:4px;"><b>' + item.allergensAr + '</b></div>' +
      '<div style="margin-top:4px;color:var(--accent);"><b>' + item.pairingAr + '</b></div>';

    const actRow = el('div', 'gov-actions');
    actRow.style.marginTop = 'auto';
    actRow.style.paddingTop = '6px';

    const verifyBtn = el(
      'button',
      'btn ' + (isMastered ? '' : 'primary'),
      isMastered
        ? (ar ? '🔄 إعادة اختبار الصنف (+XP)' : '🔄 Retake Item Quiz (+XP)')
        : (ar ? '✓ أتممت تعلّم هذا الصنف — اختبرني الآن!' : '✓ Mark Studied & Take Verification Quiz!')
    );
    verifyBtn.type = 'button';
    verifyBtn.style.width = '100%';
    verifyBtn.addEventListener('click', () => {
      if (!rec.studiedIds.includes(item.id)) {
        rec.studiedIds.push(item.id);
        saveAcadProgress(all);
      }
      onVerify(item);
    });
    actRow.append(verifyBtn);

    card.append(topRow, desc, meta, actRow);
    return card;
  }

  function renderAcademyView(root) {
    if (!root) return;
    root.replaceChildren();
    const ar = isAr();
    const sess = getSession();
    const isMgr = Boolean(!sess || sess.isManager);
    const activeCluster = resolveActiveCluster(isMgr);
    const catalog = getItemsForCluster(activeCluster, loadAcademyCatalog());
    const { uname, rec, all } = getMyAcadRecord();
    const masteredCount = catalog.filter((it) => rec.masteredIds.includes(it.id)).length;
    const masteryPct = catalog.length ? Math.round((masteredCount * 100) / catalog.length) : 0;
    const bonusPts = syncAcademyBonusToTips(uname, rec.xp);
    const lvlInfo = getClusterPointsSnapshot(uname, activeCluster);

    const onPopQuiz = () => openQuizModal(null);
    const onAddItem = () => openAddAcademyItemModal();
    const onFilterChange = () => renderAcademyView(root);
    const onVerify = (item) => openQuizModal(item);

    root.append(renderAcademyHero({
      uname, rec, masteredCount, catalogLength: catalog.length, masteryPct,
      bonusPts, activeCluster, lvlInfo, isMgr, ar, onPopQuiz, onAddItem,
    }));
    root.append(renderAcademyFilterBar({ catalogLength: catalog.length, masteredCount, isMgr, onFilterChange, ar }));

    const grid = el('div', 'acad-grid');
    catalog.filter((it) => {
      if (acadCatFilter === 'food') return it.cat === 'food';
      if (acadCatFilter === 'drink') return it.cat === 'drink';
      if (acadCatFilter === 'todo') return !rec.masteredIds.includes(it.id);
      return true;
    }).forEach((item) => {
      grid.append(renderAcademyCard({ item, rec, all, onVerify, ar }));
    });
    root.append(grid);
  }

  function openQuizModal(targetItem) {
    if (FOH.academyQuiz && FOH.academyQuiz.openQuizModal) {
      return FOH.academyQuiz.openQuizModal(targetItem);
    }
  }

  function openAddAcademyItemModal() {
    if (FOH.academyAddModal && FOH.academyAddModal.openAddAcademyItemModal) {
      return FOH.academyAddModal.openAddAcademyItemModal();
    }
  }

  FOH.academyView = {
    render: renderAcademyView,
    renderAcademyView,
    loadAcademyCatalog,
    saveAcademyCatalog,
    loadAcadProgress,
    saveAcadProgress,
    getMyAcadRecord,
    syncAcademyBonusToTips,
    setClusterFilter,
    getItemsForCluster,
    resolveActiveCluster,
    openQuizModal,
    openAddAcademyItemModal,
  };
})(window.FOH = window.FOH || {});
