# Cloud & Outbox Domain (js/domains/cloud)

## Overview
Supabase Edge Function API client, server-truth bootstrap hydration, actor-partitioned persistent offline outbox with IndexedDB photo hydration and dead-letter diagnostics, and tenant+branch JWT-authenticated realtime sync.

## Interfaces
- `[cloud-sync.js:FOH.cloudSync]`: Authenticated API client (`apiRequest`, `apiCall`) with single-flight token refresh and `meta.request_id` propagation, directory sync (`/v1/core/employees/directory`), session roster cache reset (`clearSessionCache`), and roster synchronization (`syncFromCloud`, `getTodayRoster`, `getMyScheduleEntry`, `findEmployeeEntry`, `getEmployeeOffKind`, `applyTodayRosterToRun`, `mergeCloudStaffIntoLocal`).
- `[cloud-hydrate.js:FOH.cloudHydrate]`: Server-truth bootstrap mapper (`applyBootstrap`, `showPhoto`, `getMyWeekRoster`, `getSchedulePolicy`, `getWeekStartDay`, `getMyWeekStart`) with lazy remote photo retrieval (`GET /v1/foh-opening/photos/:kind/:id`) and cross-device breakage/inventory count hydration.
- `[cloud-outbox.js:FOH.cloudOutbox]`: Actor-partitioned offline queue (`enqueue`, `coalesceOp`, `flush`, `getPendingCount`, `getPendingOps`, `getDeadLetters`, `getDeadLetterCount`, `retryDeadLetter`, `discardDeadLetter`, `getParkedOtherCount`, `cleanupStale`, `clear`) hydrating `FOH.photos` IndexedDB binaries at send time.
- `[outbox-diagnostics.js:FOH.outboxDiagnostics]`: `#cloudOutboxBadge` status updater (`updateBadge`), dead-letter resolution modal (`open`), and strictly allow-listed non-PII export (`buildDiagnostics`).
- `[realtime-broadcast.js:FOH.cloudRealtime]`: Authenticated tenant+branch Realtime socket (`connect`, `disconnect`, `broadcast`, `getRealtimeTopic`).

## Invariants
- `apiRequest` refuses writes without a valid active session, refreshes once on HTTP `401`, propagates `meta.request_id`, and only queues retryable `0/401/429/5xx` when `enqueueIfOffline` is enabled `[cloud-sync.js:apiRequest]`.
- Offline queues partition strictly under `foh-opening.outbox.v2:${tenantId}:${branchId}:${userId}` and dead-letters under `.dead.v2:*` (quarantining legacy `.v1`); compressed photos live only in IndexedDB and hydrate onto requests at flush time `[cloud-outbox.js:enqueue]`.
- `mergeCloudStaffIntoLocal` uses `display_name ?? employee_display_name` and preserves local HR metadata (`lockerNumber`, `healthCert*`, `uniform`) `[cloud-sync.js:mergeCloudStaffIntoLocal]`.
- `applyBootstrap` replaces checklist ticks/claims/signoff state cleanly even when `run === null`, preserving only still-queued outbox ops `[cloud-hydrate.js:applyBootstrap]`.
- Realtime connects only after sign-in on strict tenant+branch topics and disconnects cleanly in `clearSession` `[realtime-broadcast.js:connect]`.

## Side Effects
- Executes HTTP calls against `${SUPABASE_URL}/functions/v1/api/*` with `apikey`, `Authorization: Bearer`, `x-tenant-id`, `x-branch-id`, and `Idempotency-Key`.
- Stores actor-partitioned outbox/dead-letter queues in `localStorage` and reads photo blobs from IndexedDB (`FOH.photos`) during flush.
