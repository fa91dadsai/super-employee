# Settings Domain (js/domains/settings)

## Overview
Administrative configuration view for system parameters, real cloud session tenant/branch metadata, branding, optional warehouse WhatsApp number, tips visibility policies, and checklist locks under strict Manager RBAC.

## Interface
- `FOH.settingsView.renderSettingsView`: Securely renders restaurant settings and tenant configuration into `#settingsView` `[settings-view.js:secureRenderSettingsView]`

## Invariants
- Access strictly restricted to managers (`sess.isManager === true`); unauthorized requests render an access gate `[settings-view.js:secureRenderSettingsView]`
- Tenant and branch metadata are read from the active authenticated session without demo seed defaults `[settings-view.js:renderBrandAndTenantCard]`
- Optional `warehouse_whatsapp_phone` persists cleanly via `S.tpl.settings` and `/v1/foh-opening/template` (`settings-view.js:renderWarehousePhoneCard`) `[settings-view.js:renderWarehousePhoneCard]`

## Side Effects
- Mutates restaurant governance settings in `super-employee.gov.v1` and syncs template settings to cloud `[settings-view.js:renderWarehousePhoneCard]`
- Directly rewrites children of DOM container `#settingsView` `[settings-view.js:secureRenderSettingsView]`

## Verification
- Run: `node --test tests/*.test.mjs`

