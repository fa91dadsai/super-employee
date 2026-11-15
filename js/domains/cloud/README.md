# Cloud & Outbox Domain (js/domains/cloud)

## Overview
Supabase Edge Function API client, persistent offline outbox queue for operational checklists/inventory, realtime cross-client broadcast relays, and today-roster synchronization.

## Interfaces
- `[cloud-sync.js:FOH.cloudSync]`: Authenticated API client (`apiRequest`, `apiCall`), session roster cache reset (`clearSessionCache`), and roster synchronization (`syncFromCloud`, `getTodayRoster`, `getMyScheduleEntry`, `findEmployeeEntry`, `getEmployeeOffKind`, `applyTodayRosterToRun`).
- `[cloud-outbox.js:FOH.cloudOutbox]`: Persistent operational offline queue (`enqueue`, `flushOutbox`, `getPendingCount`, `updateOutboxBadge`, `clearOutbox`) passing persistent `item.opId` as `Idempotency-Key`.
- `[realtime-broadcast.js:FOH.realtime]`: Supabase Realtime operational change broadcast relay (`initRealtime`, `broadcastChange`, `flush`).

## Invariants
- `apiRequest` returns a structured `{ ok, status, data, error }` envelope and preserves explicit `Idempotency-Key` headers across retries; financial mutations pass `{ enqueueIfOffline: false }` so stale `409` or cross-user ops never silently replay.
- `apiCall` maintains backward compatibility for operational callers, delegating to `apiRequest` and queuing only `>= 500` or network errors when `enqueueIfOffline` is enabled.
- `clearSessionCache()` wipes in-memory `cachedTodayRoster` upon sign-out.

## Side Effects
- Performs HTTP requests against `${SUPABASE_URL}/functions/v1/api/*` with `apikey`, `Authorization: Bearer`, `x-tenant-id`, `x-branch-id`, and `Idempotency-Key` headers.
- Persists queued operational offline actions in `localStorage` (`foh-opening.outbox.v1`).
