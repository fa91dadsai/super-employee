# Tasks Domain (js/domains/tasks)

## Overview
Dynamic task scheduling, recurring chore management, personalized "My Tasks" (`#mine`) views, custom task assignments, and employee day-off requests. Filters tasks by active employee username or role, calculates recurrence intervals, and tracks individual task completion.

## Interface
- `FOH.tasksView.mine`: Renders personalized tasks list filtered for the logged-in staff member `[tasks-view.js:mine]`
- `FOH.tasksView.today`: Compiles all operational chores scheduled for the current business date `[tasks-view.js:today]`
- `FOH.tasksView.isMine`: Evaluates whether a task or checklist item belongs to the active user `[tasks-view.js:isMine]`
- `FOH.taskAssignModal.openAssignTaskToStaffOrRoleModal`: Opens the interactive assignment modal to delegate chores to staff `[task-assign-modal.js:openAssignTaskToStaffOrRoleModal]`
- `FOH.taskRecurrenceCard.createRecurrenceCard`: Renders schedule recurrence settings (daily, weekly, specific days) `[task-recurrence-card.js:createRecurrenceCard]`
- `FOH.dayOff.buildDayOffSection`: Delegates `#schedule` rendering to `FOH.scheduleSimpleView.renderScheduleView` `[day-off.js:buildDayOffSection]`
- `FOH.dayOff.buildLegacyDayOffCard`: Renders standalone Day-Off & Leave request submission card inside the `#schedule` view `[day-off.js:buildLegacyDayOffCard]`
- `FOH.scheduleSimpleView.getPolicyMode`: Resolves active schedule mode (`simple` default or `matrix_gamified` opt-in) `[schedule-simple-view.js:getPolicyMode]`
- `FOH.scheduleSimpleView.renderScheduleView`: Renders mode-aware `#schedule` hub: confirmed `my_week_roster` + Leave under `simple`, opt-in Matrix picks under `matrix_gamified`, plus Manager Cockpit controls `[schedule-simple-view.js:renderScheduleView]`
- `FOH.scheduleHelpers.resolveImportedPresets`: Normalizes cloud work shifts (`schedule_shifts`) and Role Matrix `shift_ids` without reading legacy localStorage `[schedule-helpers.js:resolveImportedPresets]`
- `FOH.scheduleHelpers.resolveTeamWeekRoster`: Compiles 7-day per-staff team duty schedule from cloud assignments, approved picks, and today live roster `[schedule-helpers.js:resolveTeamWeekRoster]`
- `FOH.scheduleHelpers.resolveMyWeekScheduleMap`: Resolves the active employee's confirmed weekly schedule rows from `cloudHydrate.getMyWeekRoster` and today roster `[schedule-helpers.js:resolveMyWeekScheduleMap]`
- `FOH.scheduleHelpers.shiftWeekISO`: Shifts ISO business date strings in UTC safely without local timezone drift `[schedule-helpers.js:shiftWeekISO]`
- `FOH.scheduleHelpers.formatDayParts`: Formats localized day-of-week and month labels in Arabic/English `[schedule-helpers.js:formatDayParts]`
- `FOH.scheduleHelpers.resolveDayStatus`: Maps draft, submitted pick (`approved`/`pending`/`rejected`), and roster status badges `[schedule-helpers.js:resolveDayStatus]`
- `FOH.scheduleMatrixStore.resolveShiftPresetsForView`: Resolves combined Schedule + Role Matrix work presets for the employee's cluster and week `[schedule-matrix-store.js:resolveShiftPresetsForView]`
- `FOH.scheduleMatrixStore.getEmployeeScheduleViewState`: Resolves Role Cluster, Level (1..5), imported Schedule/Matrix presets, weekly assignments, and slot availability `[schedule-matrix-store.js:getEmployeeScheduleViewState]`
- `FOH.scheduleMatrixStore.submitWeeklyPick`: Submits weekly OFF/shift picks within Role Matrix & Level caps and syncs cloud picks `[schedule-matrix-store.js:submitWeeklyPick]`
- `FOH.scheduleMatrixStore.createSwapOrMoveRequest`: Creates protected `move_to_open`, `direct_1to1`, or `three_way_open` swap requests `[schedule-matrix-store.js:createSwapOrMoveRequest]`
- `FOH.scheduleMatrixStore.respondToSwapRequest`: Records peer 1-tap `direct_1to1`, 3rd-open-day `three_way_open`, or `declined` responses `[schedule-matrix-store.js:respondToSwapRequest]`
- `FOH.scheduleProxyWizard.recordManagerProxyPick`: Records OFF day or specific Shift picks entered by the manager on behalf of non-app staff (`manager_proxy`) `[schedule-proxy-wizard.js:recordManagerProxyPick]`
- `FOH.scheduleProxyWizard.openProxyRequestWizard`: Multi-step popup wizard enabling managers to record offline staff OFF or shift requests from mobile `[schedule-proxy-wizard.js:openProxyRequestWizard]`
- `FOH.scheduleEmployeeView.renderWeeklyScheduleCard`: Renders unified 7-row mobile weekly selector importing Schedule & Matrix shifts with per-day Manager Status Indicators (`✅ Approved` / `⏳ Pending` / `❌ Rejected` / `📅 Roster`) and submit/swap CTA `[schedule-employee-view.js:renderWeeklyScheduleCard]`
- `FOH.scheduleEmployeeView.renderEmployeeScheduleSection`: Renders Cluster Level banner + unified `renderWeeklyScheduleCard` + swap & employee guide accordions `[schedule-employee-view.js:renderEmployeeScheduleSection]`
- `FOH.scheduleSwapModal.openSwapOrMoveModal`: Opens peer swap / move-to-open request modal with monthly swap quota guard `[schedule-swap-modal.js:openSwapOrMoveModal]`
- `FOH.scheduleManagerRosterView.renderManagerRosterSection`: Renders manager mobile Team Duty Roster (`By Day & Shift`, `By Employee` 7-day strip, and Layer 2 Cloud Roster Builder toggle) `[schedule-manager-roster-view.js:renderManagerRosterSection]`
- `FOH.dutyRosterClient.buildCopyLastWeekChanges`: Online-only `/v1/duty-roster/*` client (`fetchWeek`, `saveAssignmentsBatch` chunked `<= 500` by employee boundary, `setLocks`, `fetchPublishPreview`, `publishWeek`), `weekStartFor`, `filterEmptyOnlyChanges` `409` recovery, and 7-day `Copy Last Week` skipping locked cells `[duty-roster-client.js:buildCopyLastWeekChanges]`
- `FOH.scheduleRosterBuilderUi.renderCloudBuilder`: Interactive mobile Cloud Roster Builder with tap-cell `modalPicker`, `409 VERSION_CONFLICT` recovery banner, and `openPublishPreviewModal` `[schedule-roster-builder-ui.js:renderCloudBuilder]`
- `FOH.scheduleManagerMobile.reviewWeeklyPick`: Manager/supervisor approval or rejection (with optional `reviewNote`) of weekly OFF/shift picks with `FOH.dayOff` & cloud sync `[schedule-manager-mobile.js:reviewWeeklyPick]`
- `FOH.scheduleManagerMobile.reviewSwapOrMoveRequest`: Atomically approves or rejects `move_to_open`, `direct_1to1`, and `three_way_open` swaps `[schedule-manager-mobile.js:reviewSwapOrMoveRequest]`
- `FOH.scheduleManagerMobile.renderManagerScheduleSection`: Renders role-filtered manager mobile approval inbox with inline quick-reject reason drawer `[schedule-manager-mobile.js:renderManagerScheduleSection]`
- `FOH.scheduleManagerMobile.buildManagerCockpitTabs`: Renders responsive segmented cockpit switcher (`Team Roster`, `Approvals`, `Check-In`, `My Picks`), hiding `Check-In` unless authorized via `canManageLiveAttendance` `[schedule-manager-mobile.js:buildManagerCockpitTabs]`
- `FOH.liveTodayAttendance.getTodayLiveRoster`: Compiles today live roster combining cloud/fallback roster, weekly picks, and live switches `[live-today-attendance.js:getTodayLiveRoster]`
- `FOH.liveTodayAttendance.recordLiveAttendance`: Records live attendance (`WORKED`, `NO_SHOW`, `VACATION`, `SICK`, `LATE`) with percentage tip deduction & points delta `[live-today-attendance.js:recordLiveAttendance]`
- `FOH.liveTodayAttendance.executeLiveQuickSwitch`: Executes post-lock emergency shift/OFF swap (`same_day_periods`, `work_for_off`) and optional tip day transfer `[live-today-attendance.js:executeLiveQuickSwitch]`
- `FOH.liveTodayAttendance.renderLiveTodayAttendanceSection`: Delegates to `FOH.liveTodayAttendanceView.renderLiveTodayAttendanceSection` `[live-today-attendance.js:renderLiveTodayAttendanceSection]`
- `FOH.liveTodayAttendanceView.renderLiveTodayAttendanceSection`: Renders permission-gated 1-handed Check-In Cockpit with inline tip-deduction drawer & collapsible Quick Switch accordion `[live-today-attendance-view.js:renderLiveTodayAttendanceSection]`
- `FOH.pointsMeritEngine.resolveClusterLevel`: Resolves isolated Role-Cluster level (`1..5`) and progress thresholds from total points `[points-merit-engine.js:resolveClusterLevel]`
- `FOH.pointsMeritEngine.recordPointsEvent`: Records unified points ledger events under `matrix_gamified` (suppressed with `FEATURE_DISABLED` under default `simple` mode) and syncs Cloud `/points/events` `[points-merit-engine.js:recordPointsEvent]`
- `FOH.pointsMeritEngine.awardChecklistSignoffPoints`: Awards or deducts unified points upon manager checklist sign-off (`+15` clean / `-10` incomplete override) `[points-merit-engine.js:awardChecklistSignoffPoints]`
- `FOH.pointsMeritEngine.awardInventoryCountPoints`: Awards or deducts unified points upon inventory count approval (`+20` verified / `-15` shortage) `[points-merit-engine.js:awardInventoryCountPoints]`
- `FOH.pointsMeritEngine.computeClusterScoresAndMeritPool`: Computes weekly scores, crowns `⭐ Star of the Week` (excluding `NO_SHOW`), and splits Merit Pool (`Level 2+`) by exact fils `[points-merit-engine.js:computeClusterScoresAndMeritPool]`
- `FOH.pointsMeritEngine.renderMeritStarBanner`: Renders Merit Tip Pool ("نقطة المجتهدين") & Star of the Week banner card with Employee Guide trigger `[points-merit-engine.js:renderMeritStarBanner]`
- `FOH.employeeSystemGuide.GUIDE_SECTIONS`: Bilingual guide sections covering Role Clusters, Points Ledger, Levels 1–5, Matrix Caps & Safe Swaps, and Merit Tip Pool `[employee-system-guide.js:GUIDE_SECTIONS]`
- `FOH.employeeSystemGuide.renderEmployeeGuideCollapsible`: Renders collapsible Employee Guide accordion embedded in employee schedule views `[employee-system-guide.js:renderEmployeeGuideCollapsible]`
- `FOH.employeeSystemGuide.openEmployeeGuideModal`: Opens interactive 5-tab modal reference sheet for points, matrix, swaps, and tips rules `[employee-system-guide.js:openEmployeeGuideModal]`

## Invariants
- Task resolution precedence: 1) Direct username match (`assignedUsername`), 2) Display name match (`person`), 3) Role key match (`assignedRoleKey`) `[tasks-view.js:isMine]`
- Day-off requests are validated against maximum allowable concurrent leave per department `[day-off.js:saveDayOffList]`
- Role Cluster & Level rules are isolated per `roleCode` (`CAPTAIN`, `WAITER`, `BARTENDER`, `HOSTESS`, `MANAGEMENT`) and hide peak days where `max_off === 0` `[schedule-matrix-store.js:computeRoleWeekAvailability]`
- Per-employee weekly shift-type cap (`max_per_employee_per_week`) rejects over-selected shifts (`EMPLOYEE_WEEKLY_SHIFT_CAP`) `[schedule-matrix-store.js:validateWeeklySchedulePick]`
- Pending `move_to_open` or peer swap requests never drop the employee's current OFF day until manager approval `[schedule-matrix-store.js:createSwapOrMoveRequest]`
- Peer swaps require `peer_accepted` before manager approval `[schedule-manager-mobile.js:reviewSwapOrMoveRequest]`
- Live attendance deduction percentages are strictly `[0, 25, 50, 75, 100]` and sync cloud attendance logs & points immediately `[live-today-attendance.js:recordLiveAttendance]`
- Post-lock Quick Switch swaps today shift/OFF cells cleanly without unlocking locked picks `[live-today-attendance.js:executeLiveQuickSwitch]`

## Side Effects
- Mutates recurring chore configurations in `foh-opening.tasks.v1` and broadcasts assigned tasks over Realtime `[task-assignment-state.js:broadcastAssignedTask]`
- Mutates day-off rosters in `super-employee.dayOff.v1` `[day-off.js:saveDayOffList]`
- Mutates local schedule matrix state in `foh-opening.scheduleMatrixState.v1` and calls Cloud Matrix API endpoints (`/v1/foh-opening/schedule/matrix-state`, `/weekly-picks`, `/weekly-picks/:id`, `/swaps`, `/swaps/:id/peer-respond`, `/swaps/:id/review`, `/live-attendance`, `/live-switch`) `[schedule-matrix-store.js:saveMatrixState]`
- Triggers 1-tap haptic feedback (`navigator.vibrate(15)`) on completion `[task-actions.js:tick]`

## Verification
- Run: `node --test tests/*.test.mjs`

