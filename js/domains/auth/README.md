# Auth & Profile Domain (js/domains/auth)

## Overview
Authentication, user sessions, server-backed capabilities, single-flight token refresh, branch switching, role profiles, and staff directory management.

## Interface
- `FOH.sessionAuth.loadSession`: Loads active `v2` session envelope cleanly `[session-auth.js:loadSession]`
- `FOH.sessionAuth.saveSession`: Persists session envelope with remember-me storage split `[session-auth.js:saveSession]`
- `FOH.sessionAuth.clearSession`: Flushes/parks queued offline ops cleanly, tears down realtime, purges cached data `[session-auth.js:clearSession]`
- `FOH.sessionAuth.applyServerCapabilities`: Applies server capability booleans onto active session `[session-auth.js:applyServerCapabilities]`
- `FOH.sessionAuth.switchBranch`: Switches tenant/branch cleanly after outbox safety check `[session-auth.js:switchBranch]`
- `FOH.sessionAuth.setTheme`: Toggles `dark` / `light` UI theme `[session-auth.js:setTheme]`
- `FOH.sessionAuth.authenticate`: Authenticates cloud credentials and resolves membership without hardcoded tenant defaults `[session-auth.js:authenticate]`
- `FOH.sessionRefresh.ensureValidToken`: Proactive single-flight JWT refresh guarded by Web Locks + localStorage fallback `[session-refresh.js:ensureValidToken]`
- `FOH.sessionRefresh.fetchMemberships`: Queries `/v1/me/memberships` and prompts branch picker when multiple branches exist `[session-refresh.js:fetchMemberships]`
- `FOH.staff.list`: Retrieves active staff directory `[staff.js:list]`
- `FOH.staff.open`: Opens staff editor sheet `[staff.js:open]`
- `FOH.staffDirectoryUi.renderDirectory`: Renders 2×2 KPI strip, filters, and directory cards `[staff-directory-ui.js:renderDirectory]`
- `FOH.personalEmployeeCard.render`: Renders unified personal identity card, omitting placeholder HR locker/cert tiles when `showHrMeta === false` `[profile-personal-card.js:render]`
- `FOH.personalEmployeeCard.formatCertStatus`: Formats health certificate status badge `[profile-personal-card.js:formatCertStatus]`
- `FOH.profileDialog.open`: Displays profile modal and tabs `[profile-dialog.js:open]`
- `FOH.profileDialogSettings.renderSettingsTab`: Settings tab; cloud-only password change (zero localStorage passwords) and unified `clearSession()` logout `[profile-dialog-settings.js:renderSettingsTab]`
- `FOH.profileDialogSettings.renderProfilePageView`: Renders unified mobile `#profile` page combining identity card (`showHrMeta: false`), language/training/branch shortcuts, and system preferences `[profile-dialog-settings.js:renderProfilePageView]`
- `FOH.pendingApprovals.save`: Persists pending employee name change requests `[pending-approvals.js:savePendingNameChanges]`

## Invariants
- Never hardcode tenant slugs, plaintext `foh-opening.pass.*` password caches, or silent `branches[0]` picks `[session-refresh.js:chooseMembership]`.
- `clearSession` wipes non-outbox cached tenant/manager data (including blind-count expected quantities and tip caches) and keeps actor-partitioned outbox ops safe `[session-auth.js:clearSession]`.
- Sessions default to `localStorage` if `remember` is true; otherwise isolated to `sessionStorage` `[session-auth.js:saveSession]`.
- Theme switching immediately reflects on `document.documentElement.setAttribute('data-theme', theme)` `[session-auth.js:setTheme]`.
- Missing `healthCertExpiry` reads `غير مسجّلة` / `Not Registered`, never `Valid ✓` `[profile-personal-card.js:formatCertStatus]`.

## Side Effects
- Mutates `foh-opening.erpSession.v2` in `localStorage` / `sessionStorage` `[session-auth.js:saveSession]`.
- Calls Supabase `/auth/v1/token` and `/v1/me/memberships` `[session-refresh.js:refreshNow]`.

## Verification
- Run: `node --test tests/*.test.mjs`
