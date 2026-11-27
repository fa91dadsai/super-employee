// foh-opening/js/domains/shifts/section-claims.js
// Section Claim System & Supervisor Sign-off Gate
(function (FOH) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const S = FOH.state;
  const { t } = FOH.i18n;
  const { el } = FOH.view;
  const CLAIMS_KEY = 'foh-opening.claims.v1';
  const SIGNOFF_KEY = 'foh-opening.signoffs.v1';

  function isAr() {
    return FOH.i18n.lang === 'ar';
  }

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
  }

  function getSheetType() {
    return FOH.sheetState ? FOH.sheetState.getSheetType() : 'opening';
  }

  // Outbox lane: body matches the server's strict ClaimSectionBody exactly.
  function queueClaim(sheetType, sectionId, claimed, userName) {
    if (!FOH.cloudOutbox || !FOH.cloudOutbox.enqueue) return;
    const businessDate = S.date || FOH.time.businessDateISO();
    const body = { business_date: businessDate, sheet_type: sheetType, section_id: sectionId, claimed, user_name: String(userName).slice(0, 120) };
    if (FOH.cloudOutbox.enqueue({ method: 'POST', path: '/v1/foh-opening/runs/claim-section', body, businessDate, sheetType })) {
      FOH.cloudOutbox.flush();
    }
  }

  function loadClaims() {
    try {
      return FOH.safeJsonParse(localStorage.getItem(CLAIMS_KEY), '{}');
    } catch (err) {
      /* Corrupted claims JSON: start empty */
      return {};
    }
  }
  function saveClaims(map) {
    try {
      localStorage.setItem(CLAIMS_KEY, JSON.stringify(map));
    } catch (err) { /* Claims storage fallback */ }
  }

  function injectSectionClaims() {
    const sheetType = getSheetType();
    const session = getSession();
    if (S.editing || S.view !== 'opening') return;
    const claims = loadClaims();
    const runKey = S.date + '|' + sheetType;
    const dayClaims = claims[runKey] || {};
    const myName = (session && session.displayName) || S.me.name || 'Staff';

    document.querySelectorAll('#sections > section.card').forEach((card) => {
      const sid = (card.id || '').replace(/^sec-/, '');
      const head = card.querySelector('.head');
      if (!sid || !head || head.querySelector('.sec-claim-btn')) return;

      const cur = dayClaims[sid];
      const isMine = cur && cur.by === myName;

      // If section is already statically assigned to this user/role, do not show "Claim Section"
      const tplSec = (S.tpl && S.tpl.sections) ? S.tpl.sections.find((s) => s.id === sid) : null;
      const isPreAssigned = tplSec && (
        (tplSec.assignedUsername && session && tplSec.assignedUsername.toLowerCase() === (session.username || '').toLowerCase()) ||
        (tplSec.assignedRoleKey && session && tplSec.assignedRoleKey === session.role)
      );
      if (isPreAssigned && !cur) return;

      const b = el(
        'button',
        'sec-claim-btn' + (cur ? ' claimed' : '') + (isMine ? ' mine' : ''),
        !cur ? t('claimSectionBtn') : isMine ? t('claimedByMe', { name: cur.by }) : t('claimedByOther', { name: cur.by })
      );
      b.type = 'button';
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextClaim = !(cur && isMine);
        if (cur && isMine && !confirm(t('unclaimConfirm'))) return;
        if (!claims[runKey]) claims[runKey] = {};
        if (nextClaim) {
          claims[runKey][sid] = { by: myName, at: FOH.time.nowHM() };
        } else {
          delete claims[runKey][sid];
        }
        saveClaims(claims);
        queueClaim(sheetType, sid, nextClaim, myName);
        FOH.app.render();
      });

      const metaRow = head.querySelector('.head-meta-row');
      if (metaRow) {
        metaRow.append(b);
      } else {
        const ct = head.querySelector('.ct');
        if (ct) head.insertBefore(b, ct);
        else head.append(b);
      }
    });
  }

  // ---- Supervisor Sign-off Card on Opening / Closing View ----
  function loadSignoffs() {
    try {
      return FOH.safeJsonParse(localStorage.getItem(SIGNOFF_KEY), '{}');
    } catch (err) {
      /* Corrupted signoff JSON: start empty */
      return {};
    }
  }
  function saveSignoffs(map) {
    try {
      localStorage.setItem(SIGNOFF_KEY, JSON.stringify(map));
    } catch (err) { /* Claims storage fallback */ }
  }



  FOH.sectionClaims = {
    loadClaims,
    saveClaims,
    injectSectionClaims,
    loadSignoffs,
    saveSignoffs,
  };
})(window.FOH = window.FOH || {});
