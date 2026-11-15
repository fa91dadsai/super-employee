# Tips Domain (js/domains/tips)

## Overview
Adaptive mobile and floor Tips experience supporting both live Supabase v27 Tip Manager endpoints (staff published self-wallet via `/v1/tip-manager/me/weeks` and manager floor shell via `/bootstrap`, `/weeks/:id`, `/advances`, `/advances/:advance_id/void`, `/tips`) and standalone offline demo mode (`FOH.tipsStore`).

## Interfaces
- `[tips-calc.js:FOH.tipsCalc]`: Integer fils conversion, `formatJod`, and `distributeFils` / `calculateStaffShares` / `calculateMeritPoolShares` Hamilton largest-remainder helpers.
- `[tips-advance-ui.js:FOH.tipsAdvanceUi]`: Shared high-contrast reason chips (`renderReasonChips`), explicit advance recipient transfer box (`createRecipientBox`), live fils balance impact (`updateBalanceImpact`), dual-hat switcher (`renderHatTabs`), team balances list (`renderTeamBalancesCard`), and withdrawals ledger (`renderWithdrawalsCard`).
- `[tips-store.js:FOH.tipsStore]`: Offline demo store (`loadTipsData`, `saveTipsData`, `syncStaffFromRoster`, `recordDailyTips`, `syncAttendanceFromRuns`, `addWithdrawal`, `removeWithdrawal`, `loadStaffPointsMap`).
- `[tips-cloud-store.js:FOH.tipsCloudStore]`: Tenant/branch/user-partitioned cloud store and strict Edge API client (`fetchMyWeeks`, `fetchFloorBootstrap`, `fetchWeekDetail`, `addCloudAdvance`, `voidCloudAdvance`, `upsertCloudDailyTip`, `getProfileWalletSummary`, `clearCache`).
- `[tips-cloud-modals.js:FOH.tipsCloudModals]`: Accessible modals (`openCloudAdvanceModal`, `openCloudDailyTipModal` with separate Cash + Visa JOD fields) with single per-action `Idempotency-Key` and button lock.
- `[tips-wallet-view.js:FOH.tipsWalletView]`: Mobile staff published self-wallet (`renderWalletPayload`, `resetSelection`).
- `[tips-floor-view.js:FOH.tipsFloorView]`: Mobile floor manager week KPIs, top quick-action bar (`💵 Daily Cash + Visa`, `💸 Staff Advance`), staff advances, and daily tip total panel (`renderFloorPanel`).
- `[tips-cloud-view.js:FOH.tipsCloudView]`: Async coordinator & manager tab switcher (`renderCloudTips`, `resetTab`) with request-sequence & session-epoch guards.
- `[tips-modal.js:FOH.tipsModal]`: Offline demo advance modal, dual Cash + Visa daily tip modal, staff picker, quick-action bar, and WhatsApp receipt builder (`buildVoucherText`, `shareVoucherWhatsApp`, `openTipAdvanceModal`, `openDailyTipsModal`, `openQuickAdvanceStaffPicker`, `renderQuickActionsBar`).
- `[tips-view.js:FOH.tipsView]`: Fail-closed entry point (`renderTipsView`) routing cloud sessions to `FOH.tipsCloudView` and offline demo sessions cleanly.

## Invariants
- All monetary math and API payloads (`amount_fils`) use integer **fils** (`1 JOD = 1000 fils`); cloud mode renders server `BigInt`-computed totals directly without client recomputation.
- Unauthenticated sessions fail closed; cloud-authenticated sessions NEVER fall back to demo staff (`defaultTipsData`) and scope offline read snapshots strictly under `super-employee.tipsCloud.v1:${tenantId}:${branchId}:${userId}`.
- Financial tip mutations bypass `cloudOutbox` (`enqueueIfOffline: false`), send a single stable `Idempotency-Key` per modal submit, conform to `contract.ts` `.strict()` schemas, and remain gated to `week.status === 'OPEN'`.
- All dynamic server text is rendered via `textContent` (`el()`), and snapshot colors match `/^#[0-9A-Fa-f]{6}$/`.

## Side Effects
- Reads and writes tenant/branch/user-scoped offline read snapshots in `localStorage` (`super-employee.tipsCloud.v1:*`) and offline demo state in `super-employee.tips.v1`.
- Calls authenticated Tip Manager REST endpoints on `/functions/v1/api/v1/tip-manager/*` via `FOH.cloudSync.apiRequest`.
