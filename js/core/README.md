# FOH Core Services (js/core)

## Overview
Foundational runtime infrastructure for the Front of House (FOH) opening application: bilingual localization (`i18n.js`) and JOD/date formatters (`i18n-format.js`), XSS sanitization (`security.js`), local storage wrappers (`state.js`), `Asia/Amman` hospitality business-date resolution (`time.js`), modal pickers, drag-sort, and PWA install prompts.

## Interface
- `FOH.security.escapeHtml`: HTML control character escaping preventing XSS injection `[security.js:escapeHtml]`
- `FOH.security.safeJsonParse`: Crash-proof JSON parser with strict fallback resolution `[security.js:safeJsonParse]`
- `FOH.security.debounce`: Function call debouncing utility for search inputs `[security.js:debounce]`
- `FOH.i18n.t`: Translation lookup with parameter interpolation and fallback `[i18n.js:t]`
- `FOH.i18n.extend`: Dictionary registration for lazy-loaded module translations `[i18n.js:extend]`
- `FOH.i18n.setLang`: Language switching between Arabic (`ar`) and English (`en`) updating document dir `[i18n.js:setLang]`
- `FOH.fmt`: JOD fils formatting (`filsToJOD`, `formatJOD`), timezone-stable `formatDate`, and bilingual enum glossary helpers (`tipStatus`, `attendance`, `preset_kind`, `breakage`, `dispatchStatus`, `distributionMethod`, `publishIssue`, `closeBlocker`) `[i18n-format.js:glossary]`
- `FOH.store`: LocalStorage wrapper managing schema keys, migrations, and cache busting `[state.js:FOH.store]`
- `FOH.DEFAULT_SECTIONS`: Default checklist sections (Bar, Floor, Back area) `[state.js:DEFAULT_SECTIONS]`
- `FOH.modalPicker.open`: Full-screen/sheet mobile picker dialog `[modal-picker.js:open]`
- `FOH.time.businessDateISO`: Branch-cutoff aware hospitality business-date resolution (`Asia/Amman`) `[time.js:businessDateISO]`
- `FOH.pwa`: Service worker registration and deferred installation prompt hooks `[pwa-install.js:pwa]`
- `FOH.preview`: Interactive preview and role-permission scoping evaluator `[preview-demo.js:preview]`

## Invariants
- All dynamic strings rendered into innerHTML must pass through `FOH.security.escapeHtml` `[security.js:escapeHtml]`
- Safe JSON parse never throws exceptions, always returning structured fallbacks on corrupted storage `[security.js:safeJsonParse]`
- Language toggle must synchronously update `document.documentElement.lang` and `document.documentElement.dir` (`rtl` vs `ltr`) `[i18n.js:setLang]`
- Operational timestamps and hospitality business dates must respect branch cutoff time in `Asia/Amman` timezone (`time.js`) `[time.js:businessDateISO]`

## Side Effects
- Mutates `document.documentElement.dir` and `document.documentElement.lang` on language switch `[i18n.js:setLang]`
- Reads and writes application state in browser `localStorage` and `sessionStorage` `[state.js:store]`
- Registers Service Worker `/sw.js` and listens to `beforeinstallprompt` `[pwa-install.js:init]`

## Verification
- Run: `node --test tests/*.test.mjs`
