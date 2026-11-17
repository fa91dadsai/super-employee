// foh-opening/scripts/make-modular-html.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const skeleton = fs.readFileSync(path.join(rootDir, 'index.skeleton.html'), 'utf8');

const CSS_FILES = [
  'css/base.css',
  'css/themes.css',
  'css/components.css',
  'css/checklist.css',
  'css/super-employee.css',
  'css/orders-ceen.css',
  'css/inventory-pro.css',
  'css/inventory-items.css',
  'css/tips-cloud.css',
  'css/schedule-matrix-ux.css',
];

const JS_FILES = [
  'js/core/security.js',
  'js/core/i18n.js',
  'js/core/seed-data.js',
  'js/core/state.js',
  'js/domains/checklist/model.js',
  'js/core/time.js',
  'js/core/modal-picker.js',
  'js/core/drag-sort.js',
  'js/domains/inventory/store.js',
  'js/domains/inventory/inventory-rotate.js',
  'js/domains/inventory/inventory-photos.js',
  'js/domains/checklist/edit-row.js',
  'js/domains/checklist/view.js',
  'js/domains/checklist/checklist-search.js',
  'js/domains/tasks/task-roles-view.js',
  'js/domains/tasks/tasks-view.js',
  'js/domains/tasks/reminders.js',
  'js/domains/checklist/app.js',
  'js/domains/checklist/edit-sheet.js',
  'js/domains/tasks/task-sheet.js',
  'js/domains/tasks/task-actions.js',
  'js/domains/auth/staff.js',
  'js/domains/inventory/breakage.js',
  'js/domains/inventory/count.js',
  'js/domains/inventory/item-sheet.js',
  'js/domains/inventory/items.js',
  'js/domains/inventory/results.js',
  'js/domains/inventory/stock.js',
  'js/domains/inventory/manage.js',
  'js/domains/checklist/edit-actions.js',
  'js/core/pwa-install.js',
  'js/core/preview-demo.js',
  // Domain: Auth
  'js/domains/auth/auth-i18n.js',
  'js/domains/auth/auth-accounts-data.js',
  'js/domains/auth/pending-approvals.js',
  'js/domains/auth/demo-auth.js',
  'js/domains/auth/session-auth.js',
  'js/domains/auth/profile-dialog-settings.js',
  'js/domains/auth/profile-dialog-tabs.js',
  'js/domains/auth/profile-personal-card.js',
  'js/domains/auth/profile-dialog.js',
  // Domain: Inventory
  'js/domains/inventory/batch-tally.js',
  // Domain: Shifts State & Claims
  'js/domains/shifts/sheet-state.js',
  'js/domains/shifts/section-claims.js',
  'js/domains/checklist/section-modal-fields.js',
  'js/domains/checklist/section-assignment-modal.js',
  'js/domains/checklist/section-assignment.js',
  // Domain: Cloud & Sync
  'js/domains/cloud/cloud-outbox.js',
  'js/domains/cloud/cloud-sync.js',
  'js/domains/cloud/cloud-sync-listeners.js',
  'js/domains/cloud/realtime-handlers.js',
  'js/domains/cloud/realtime-broadcast.js',
  // Domain: Tasks
  'js/domains/tasks/schedule-preset-bridge.js',
  'js/domains/tasks/schedule-matrix-store.js',
  'js/domains/tasks/schedule-proxy-wizard.js',
  'js/domains/tasks/points-merit-engine.js',
  'js/domains/tasks/employee-system-guide.js',
  'js/domains/tasks/schedule-swap-modal.js',
  'js/domains/tasks/schedule-employee-view.js',
  'js/domains/tasks/schedule-manager-roster-view.js',
  'js/domains/tasks/schedule-manager-mobile.js',
  'js/domains/tasks/live-today-attendance.js',
  'js/domains/tasks/live-today-attendance-view.js',
  'js/domains/tasks/day-off.js',
  'js/domains/tasks/task-inbox-notif.js',
  'js/domains/tasks/task-assignment-state.js',
  'js/domains/tasks/task-recurrence-panels.js',
  'js/domains/tasks/task-recurrence-card.js',
  'js/domains/tasks/task-assign-inputs.js',
  'js/domains/tasks/task-assign-modal.js',
  'js/domains/tasks/task-assignment.js',
  // Domain: Orders
  'js/domains/orders/orders-catalog-data.js',
  'js/domains/orders/orders-quick-replenish-store.js',
  'js/domains/orders/orders-store.js',
  'js/domains/orders/orders-catalog-mutations.js',
  'js/domains/orders/orders-lifecycle-store.js',
  'js/domains/orders/orders-dispatch.js',
  'js/domains/orders/orders-add-modals.js',
  'js/domains/orders/orders-settings-modal.js',
  'js/domains/orders/orders-view-home.js',
  'js/domains/orders/orders-view-categories.js',
  'js/domains/orders/orders-view-step.js',
  'js/domains/orders/orders-view-quick.js',
  'js/domains/orders/orders-view-review.js',
  'js/domains/orders/orders-view.js',
  // Domain: Governance & Identity
  'js/domains/governance/restaurant-gov.js',
  'js/domains/governance/checklist-item-notes.js',
  'js/domains/governance/suggestion-modal.js',
  'js/domains/governance/suggestions.js',
  'js/domains/governance/employees-manager-view.js',
  'js/domains/shifts/role-identity.js',
  // Domain: Operations & Lifecycle
  'js/domains/operations/ops-config-store.js',
  'js/domains/operations/ops-close-dialog.js',
  'js/domains/operations/ops-lifecycle.js',
  'js/domains/operations/ops-lifecycle-bar.js',
  'js/domains/operations/delegation-settings.js',
  'js/domains/operations/hours-settings.js',
  // Domain: Tips, Dashboard, Settings, Profile & Academy
  'js/domains/tips/tips-calc.js',
  'js/domains/tips/tips-advance-ui.js',
  'js/domains/tips/tips-store.js',
  'js/domains/tips/tips-cloud-store.js',
  'js/domains/tips/tips-cloud-modals.js',
  'js/domains/tips/tips-wallet-view.js',
  'js/domains/tips/tips-floor-view.js',
  'js/domains/tips/tips-cloud-view.js',
  'js/domains/tips/tips-modal.js',
  'js/domains/tips/tips-view.js',
  'js/domains/dashboard/dashboard-view.js',
  'js/domains/profile/health-profile-view.js',
  'js/domains/settings/settings-view.js',
  'js/domains/academy/academy-catalog-data.js',
  'js/domains/academy/academy-quiz.js',
  'js/domains/academy/academy-add-modal.js',
  'js/domains/academy/academy-view.js',
  // Domain: Notifications & Navigation
  'js/domains/notifications/alert-banners.js',
  'js/domains/notifications/snooze-engine.js',
  'js/domains/notifications/notif-bell-ui.js',
  'js/domains/notifications/notif-center.js',
  'js/domains/navigation/sidebar-enhancers.js',
  'js/domains/navigation/sidebar-nav.js',
  'js/domains/navigation/bottom-bar.js',
  'js/domains/navigation/mode-dept-panels.js',
  // Domain: UI Header, Navigation, Hero & Orchestration
  'js/domains/shifts/header-subbars.js',
  'js/domains/shifts/three-shifts-nav.js',
  'js/domains/shifts/shift-handover.js',
  'js/domains/shifts/shift-sealing.js',
  'js/domains/shifts/landing-hero.js',
  'js/domains/shifts/signoff-gate.js',
  'js/domains/shifts/super-employee-wire.js',
  'js/domains/shifts/super-employee-init.js',
];

const BUILD_HASH = 'v' + Date.now();
const cssLinks = CSS_FILES.map(f => `    <link rel="stylesheet" href="${f}?v=${BUILD_HASH}">`).join('\n');
const jsScripts = JS_FILES.map(f => `    <script src="${f}?v=${BUILD_HASH}"></script>`).join('\n');

const modularHtml = skeleton
  .replace('<!-- CSS_PLACEHOLDER -->', `    <!-- Modular Clean CSS Architecture -->\n${cssLinks}`)
  .replace('<!-- JS_PLACEHOLDER -->', `    <!-- Modular Clean JS Architecture -->\n${jsScripts}`);

fs.writeFileSync(path.join(rootDir, 'index.modular.html'), modularHtml, 'utf8');
fs.writeFileSync(path.join(rootDir, 'index.html'), modularHtml, 'utf8');

const ghPagesModular = path.resolve('C:/Users/fadia/.gemini/antigravity/brain/f6d3cbe1-721a-41a5-86f4-bc87cbabb4d2/scratch/gh-pages-deploy/index.html');
if (fs.existsSync(path.dirname(ghPagesModular))) {
  fs.writeFileSync(ghPagesModular, modularHtml, 'utf8');
  fs.writeFileSync(path.join(path.dirname(ghPagesModular), 'index.modular.html'), modularHtml, 'utf8');
}

const wtModular = path.resolve('wt-foh-opening/apps/foh-opening/index.modular.html');
if (fs.existsSync(path.dirname(wtModular))) {
  fs.writeFileSync(wtModular, modularHtml, 'utf8');
}

console.log(`✓ Successfully generated foh-opening/index.html & index.modular.html with ${JS_FILES.length} clean modules`);
