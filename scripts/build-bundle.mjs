// foh-opening/scripts/build-bundle.mjs
// Compiles all modular CSS and JS files into standalone single-file distribution
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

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
  'css/staff-directory.css',
  'css/schedule-matrix-ux.css',
  'css/phase1-ops.css',
];

const JS_FILES = [
  'js/core/security.js',
  'js/core/i18n.js',
  'js/core/i18n-format.js',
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
  'js/domains/auth/staff-directory-ui.js',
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
  'js/domains/auth/pending-approvals.js',
  'js/domains/auth/session-refresh.js',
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
  'js/domains/cloud/outbox-diagnostics.js',
  'js/domains/cloud/cloud-outbox.js',
  'js/domains/cloud/cloud-hydrate.js',
  'js/domains/cloud/cloud-sync.js',
  'js/domains/cloud/cloud-sync-listeners.js',
  'js/domains/cloud/realtime-handlers.js',
  'js/domains/cloud/realtime-broadcast.js',
  // Domain: Tasks
  'js/domains/tasks/schedule-helpers.js',
  'js/domains/tasks/schedule-matrix-store.js',
  'js/domains/tasks/schedule-proxy-wizard.js',
  'js/domains/tasks/points-merit-engine.js',
  'js/domains/tasks/employee-system-guide.js',
  'js/domains/tasks/schedule-swap-modal.js',
  'js/domains/tasks/schedule-employee-view.js',
  'js/domains/tasks/duty-roster-client.js',
  'js/domains/tasks/schedule-roster-builder-ui.js',
  'js/domains/tasks/schedule-manager-roster-view.js',
  'js/domains/tasks/schedule-manager-mobile.js',
  'js/domains/tasks/live-today-attendance.js',
  'js/domains/tasks/live-today-attendance-view.js',
  'js/domains/tasks/day-off.js',
  'js/domains/tasks/schedule-simple-view.js',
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
  'js/domains/orders/orders-manager-log-view.js',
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
  'js/domains/shifts/role-identity.js',
  // Domain: Operations & Lifecycle
  'js/domains/operations/ops-config-store.js',
  'js/domains/operations/ops-close-dialog.js',
  'js/domains/operations/ops-lifecycle.js',
  'js/domains/operations/ops-lifecycle-bar.js',
  'js/domains/operations/delegation-settings.js',
  'js/domains/operations/hours-settings.js',
  // Domain: Tips, Settings, Profile & Academy
  'js/domains/tips/tips-calc.js',
  'js/domains/tips/tips-advance-ui.js',
  'js/domains/tips/tips-cloud-store.js',
  'js/domains/tips/tips-cloud-modals.js',
  'js/domains/tips/tips-settlement-wizard.js',
  'js/domains/tips/tips-wallet-view.js',
  'js/domains/tips/tips-floor-view.js',
  'js/domains/tips/tips-cloud-view.js',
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
  'js/domains/navigation/nav-capabilities.js',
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
  'js/domains/shifts/floor-pulse-view.js',
  'js/domains/shifts/super-employee-wire.js',
  'js/domains/shifts/super-employee-init.js',
];

const ASSET_VERSION = 'v91-phase1c-manager';

function assertManifestAssets(cssList, jsList) {
  const seen = new Set();
  for (const rel of [...cssList, ...jsList]) {
    if (seen.has(rel)) throw new Error(`Duplicate asset in build-bundle manifest: ${rel}`);
    seen.add(rel);
    if (!fs.existsSync(path.join(rootDir, rel))) {
      throw new Error(`Missing asset in build-bundle manifest: ${rel}`);
    }
  }
}

function syncServiceWorkerPrecache(cssList, jsList) {
  const swPath = path.join(rootDir, 'sw.js');
  const rawSw = fs.readFileSync(swPath, 'utf8');
  const eol = rawSw.includes('\r\n') ? '\r\n' : '\n';
  const urls = [
    './', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png',
    ...cssList.map((f) => `./${f}`),
    ...jsList.map((f) => `./${f}`),
  ];
  const block = `const PRECACHE = [${eol}${urls.map((u) => `  '${u}',`).join(eol)}${eol}];`;
  const nextSw = rawSw.replace(/const PRECACHE = \[[\s\S]*?\];/, block);
  if (nextSw === rawSw && !rawSw.includes(block)) {
    throw new Error('Could not locate PRECACHE block in sw.js');
  }
  fs.writeFileSync(swPath, nextSw, 'utf8');
  console.log(`✓ Synced sw.js PRECACHE (${urls.length} unique assets)`);
}

function syncHtmlEntrypoints(cssList, jsList) {
  for (const fileName of ['index.html', 'index.modular.html']) {
    const htmlPath = path.join(rootDir, fileName);
    const raw = fs.readFileSync(htmlPath, 'utf8');
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    const cssBlock = `<!-- Modular Clean CSS Architecture -->${eol}` +
      cssList.map((f) => `    <link rel="stylesheet" href="${f}?v=${ASSET_VERSION}">`).join(eol);
    const jsBlock = `<!-- Modular Clean JS Architecture -->${eol}` +
      jsList.map((f) => `    <script src="${f}?v=${ASSET_VERSION}"></script>`).join(eol);
    const withCss = raw.replace(/<!-- Modular Clean CSS Architecture -->[\s\S]*?(?=\r?\n\s*<\/head>)/, cssBlock);
    const nextHtml = withCss.replace(/<!-- Modular Clean JS Architecture -->[\s\S]*?(?=\r?\n\s*<\/body>)/, `${jsBlock}${eol}`);
    fs.writeFileSync(htmlPath, nextHtml, 'utf8');
    console.log(`✓ Synced ${fileName} CSS/JS tags`);
  }
}

assertManifestAssets(CSS_FILES, JS_FILES);
syncServiceWorkerPrecache(CSS_FILES, JS_FILES);
syncHtmlEntrypoints(CSS_FILES, JS_FILES);

console.log(`Building standalone single-file distribution from ${JS_FILES.length} clean modules...`);

const skeletonPath = path.join(rootDir, 'index.skeleton.html');
const rawSkeleton = fs.readFileSync(skeletonPath, 'utf8');

// Compile CSS
let compiledCSS = '/* Bundled CSS from foh-opening/css/ */\n';
for (const file of CSS_FILES) {
  const filePath = path.join(rootDir, file);
  if (fs.existsSync(filePath)) {
    compiledCSS += `\n/* --- ${file} --- */\n` + fs.readFileSync(filePath, 'utf8');
  }
}

// Compile JS
let compiledJS = '';
for (const file of JS_FILES) {
  const filePath = path.join(rootDir, file);
  if (fs.existsSync(filePath)) {
    compiledJS += `\n<script>\n// --- ${file} ---\n` + fs.readFileSync(filePath, 'utf8') + `\n</script>\n`;
  }
}

const finalHtml = rawSkeleton
  .replace('<!-- CSS_PLACEHOLDER -->', `<style>\n${compiledCSS}\n</style>`)
  .replace('<!-- JS_PLACEHOLDER -->', compiledJS);

// 1. Write to downloads standalone bundle
const outPath = path.resolve('C:/Users/fadia/Downloads/foh-opening-checklist-6.html');
fs.writeFileSync(outPath, finalHtml, 'utf8');
console.log(`✓ Standalone file: ${outPath} (${(finalHtml.length / 1024).toFixed(1)} KB)`);

// 2. Write to foh-opening/dist/index.html
const distDir = path.join(rootDir, 'dist');
if (!fs.existsSync(distDir)) fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(path.join(distDir, 'index.html'), finalHtml, 'utf8');
console.log(`✓ Dist bundle: ${path.join(distDir, 'index.html')}`);

// 2b. Sync icons to dist/icons
const iconsSrc = path.join(rootDir, 'icons');
const iconsDst = path.join(distDir, 'icons');
if (fs.existsSync(iconsSrc)) {
  if (!fs.existsSync(iconsDst)) fs.mkdirSync(iconsDst, { recursive: true });
  fs.readdirSync(iconsSrc).forEach((f) => {
    fs.copyFileSync(path.join(iconsSrc, f), path.join(iconsDst, f));
  });
  console.log(`✓ Synced icons to: ${iconsDst}`);
}

// 3. Write to gh-pages-deploy/index.html
const ghPagesPath = path.resolve('C:/Users/fadia/.gemini/antigravity/brain/f6d3cbe1-721a-41a5-86f4-bc87cbabb4d2/scratch/gh-pages-deploy/index.html');
if (fs.existsSync(path.dirname(ghPagesPath))) {
  fs.writeFileSync(ghPagesPath, finalHtml, 'utf8');
  console.log(`✓ gh-pages-deploy bundle: ${ghPagesPath}`);
}

// 4. Write to wt-foh-opening/apps/foh-opening/index.html
const wtPath = path.resolve('wt-foh-opening/apps/foh-opening/index.html');
if (fs.existsSync(path.dirname(wtPath))) {
  fs.writeFileSync(wtPath, finalHtml, 'utf8');
  console.log(`✓ wt-foh-opening bundle: ${wtPath}`);
}
