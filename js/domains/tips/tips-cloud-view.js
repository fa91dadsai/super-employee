// foh-opening/js/domains/tips/tips-cloud-view.js
// Async Coordinator & Role Switcher for Cloud Tip Manager (Floor + Self Wallet)
(function (FOH) {
  'use strict';

  const { el } = FOH.view;
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : false);
  let activeTab = 'floor';
  let renderSeq = 0;

  function renderTabs(ar, onPick) {
    const bar = el('div', 'tips-cloud-tabs');
    const floorBtn = el('button', 'btn small ' + (activeTab === 'floor' ? 'active' : 'ghost'), ar ? '🛠️ تبس الصالة' : '🛠️ Floor Tips');
    const walletBtn = el('button', 'btn small ' + (activeTab === 'wallet' ? 'active' : 'ghost'), ar ? '💼 محفظتي' : '💼 My Wallet');
    floorBtn.type = 'button';
    walletBtn.type = 'button';
    floorBtn.addEventListener('click', () => { activeTab = 'floor'; onPick(); });
    walletBtn.addEventListener('click', () => { activeTab = 'wallet'; onPick(); });
    bar.append(floorBtn, walletBtn);
    return bar;
  }

  async function loadWalletInto(body, ar, seq, epoch, onRefresh) {
    body.replaceChildren(el('div', 'card muted tips-cloud-loading', ar ? '⏳ جاري تحميل محفظة التبس...' : '⏳ Loading tip wallet...'));
    const res = await FOH.tipsCloudStore.fetchMyWeeks(12);
    const currentSess = FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
    if (seq !== renderSeq || FOH.tipsCloudStore.getEpochKey(currentSess) !== epoch) return;
    FOH.tipsWalletView.renderWalletPayload(body, res, onRefresh);
  }

  async function loadFloorInto(root, body, ar, seq, epoch, onRefresh) {
    body.replaceChildren(el('div', 'card muted tips-cloud-loading', ar ? '⏳ جاري تحميل أسبوع التبس...' : '⏳ Loading tip week...'));
    const bootRes = await FOH.tipsCloudStore.fetchFloorBootstrap();
    const sessNow = FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
    if (seq !== renderSeq || FOH.tipsCloudStore.getEpochKey(sessNow) !== epoch) return;

    if (bootRes.status === 403) {
      activeTab = 'wallet';
      renderCloudTips(root);
      return;
    }

    const st = FOH.tipsCloudStore.getState();
    const weekId = st.selectedWeekId;
    let detailRes = { ok: false, data: null, fromCache: false };
    if (bootRes.ok && weekId) {
      detailRes = await FOH.tipsCloudStore.fetchWeekDetail(weekId);
      const sessAfter = FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
      if (seq !== renderSeq || FOH.tipsCloudStore.getEpochKey(sessAfter) !== epoch) return;
      if (detailRes.status === 403) {
        activeTab = 'wallet';
        renderCloudTips(root);
        return;
      }
    }

    const drawFloor = (detailObj, isCached) => {
      FOH.tipsFloorView.renderFloorPanel(body, {
        bootstrap: bootRes.data,
        detail: detailObj,
        fromCache: !!(bootRes.fromCache || isCached),
        onRefresh,
        onPickWeek: async (nextId) => {
          FOH.tipsCloudStore.setSelectedWeekId(nextId);
          onRefresh();
        },
        onWeekUpdated: (updatedDetail) => {
          drawFloor(updatedDetail, false);
        },
      });
    };

    if (!bootRes.ok) {
      body.replaceChildren(el(
        'div',
        'card tips-cloud-empty',
        (bootRes.error && bootRes.error.message) || (ar ? 'تعذر تحميل بيانات التبس.' : 'Could not load tip manager data.')
      ));
      return;
    }
    drawFloor(detailRes.data, detailRes.fromCache);
  }

  function renderCloudTips(root) {
    if (!root || !FOH.tipsCloudStore) return;
    const ar = isAr();
    const sess = FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
    const epoch = FOH.tipsCloudStore.getEpochKey(sess);

    root.replaceChildren();
    if (!epoch) {
      root.append(el('div', 'card tips-cloud-empty', ar ? '🔒 يرجى تسجيل الدخول لعرض التبس.' : '🔒 Sign in to view tips.'));
      return;
    }

    const canManage = FOH.tipsCloudStore.isCloudTipManager(sess);
    if (!canManage) activeTab = 'wallet';

    const wrap = el('div', 'tips-cloud-shell');
    const body = el('div', 'tips-cloud-body');
    const rerender = () => renderCloudTips(root);

    if (canManage) {
      wrap.append(renderTabs(ar, rerender));
    }
    wrap.append(body);
    root.append(wrap);

    const mySeq = ++renderSeq;
    if (canManage && activeTab === 'floor') {
      loadFloorInto(root, body, ar, mySeq, epoch, rerender);
    } else {
      loadWalletInto(body, ar, mySeq, epoch, rerender);
    }
  }

  FOH.tipsCloudView = {
    renderCloudTips,
    resetTab: () => { activeTab = 'floor'; },
  };
})(window.FOH = window.FOH || {});

