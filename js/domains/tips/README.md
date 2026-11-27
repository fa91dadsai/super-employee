# Tips Domain (js/domains/tips)

## Overview
Cloud-only adaptive mobile and floor Tips experience powered by live Supabase Tip Manager endpoints (staff published self-wallet + read-only open-week attendance/advances via `/v1/tip-manager/me/weeks` and manager floor shell via `/bootstrap`, `/weeks/:id`, `/advances`, `/advances/:advance_id/void`, `/tips`).

## Interfaces
- `[tips-calc.js:FOH.tipsCalc]`: Integer fils conversion, `formatJod`, and `distributeFils` / `calculateStaffShares` / `calculateMeritPoolShares` Hamilton largest-remainder helpers.
- `[tips-advance-ui.js:FOH.tipsAdvanceUi]`: Shared high-contrast reason chips (`renderReasonChips`), explicit advance recipient transfer box (`createRecipientBox`), live fils balance impact (`updateBalanceImpact`), dual-hat switcher (`renderHatTabs`), and team balances list (`renderTeamBalancesCard`).
- `[tips-cloud-store.js:FOH.tipsCloudStore]`: Tenant/branch/user-partitioned cloud store and strict Edge API client (`fetchMyWeeks`, `fetchFloorBootstrap`, `fetchWeekDetail`, `addCloudAdvance`, `voidCloudAdvance`, `upsertCloudDailyTip`, `createCloudWeek`, `syncCloudRosterAttendance`, `saveCloudAttendanceBatch`, `closeCloudWeek`, `publishCloudWeek`, `getProfileWalletSummary`, `clearCache`).
- `[tips-cloud-modals.js:FOH.tipsCloudModals]`: Accessible modals (`openCloudAdvanceModal`, `openCloudDailyTipModal` with separate Cash + Visa JOD fields) with single per-action `Idempotency-Key` and button lock.
- `[tips-settlement-wizard.js:FOH.tipsSettlementWizard]`: Desktop-independent mobile Tip Week Create, Roster Sync Conflict Resolver, and 2-Step Review & Confirm Close+Publish wizard (`openCloseWizard`, `handlePublishClosedWeek`, `openCreateWeekModal`; zero Step-Up on mobile).
- `[tips-wallet-view.js:FOH.tipsWalletView]`: Mobile staff self-wallet rendering read-only `open_week` binary attendance (`LATE` flags, zero projected pool/share math) and published closed weeks (`renderWalletPanel`, `resetSelection`).
- `[tips-floor-view.js:FOH.tipsFloorView]`: Mobile floor manager week KPIs, top quick-action bar (`💵 Daily Cash + Visa`, `💸 Staff Advance`), confirm-guarded advance voiding, Close+Publish trigger, staff advances, and daily tip panel (`renderFloorPanel`).
- `[tips-cloud-view.js:FOH.tipsCloudView]`: Fail-closed async coordinator & manager tab switcher (`renderCloudTipsView`, `resetTab`) with request-sequence & session-epoch guards.

## Invariants
- All monetary math and API payloads (`amount_fils`) use integer **fils** (`1 JOD = 1000 fils`); cloud mode renders server `BigInt`-computed totals directly without client recomputation.
- Unauthenticated sessions fail closed; cloud-authenticated sessions NEVER fall back to local demo data and scope offline read snapshots strictly under `super-employee.tipsCloud.v1:${tenantId}:${branchId}:${userId}`.
- Open Tip Week mobile view (`open_week`) is strictly read-only (`worked`, `eligible`, `live_flag` + `advances`; zero pool/share math or flag buttons).
- Financial tip mutations bypass `cloudOutbox` (`enqueueIfOffline: false`), send a single stable `Idempotency-Key` per modal submit, conform to `contract.ts` `.strict()` schemas, and remain gated to `week.status === 'OPEN'`.
- All dynamic server text is rendered via `textContent` (`el()`), and snapshot colors match `/^#[0-9A-Fa-f]{6}$/`.

## Side Effects
- Reads and writes tenant/branch/user-scoped offline read snapshots in `localStorage` (`super-employee.tipsCloud.v1:*`).
- Calls authenticated Tip Manager REST endpoints on `/functions/v1/api/v1/tip-manager/*` via `FOH.cloudSync.apiRequest`.
