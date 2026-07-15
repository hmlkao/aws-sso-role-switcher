# Changelog

All notable changes to this project are documented here.

Version numbers use `major.minor.patch`. The initial add-on release is `0.1.0`; every later change increments the patch version unless a larger version bump is intentionally chosen.

## 0.1.10 - 2026-07-10

- Added a GitHub Actions release workflow that lints and uploads the extension to Mozilla Add-ons.
- Documented the required `MOZILLA_JWT_ISSUER` repository variable and `MOZILLA_JWT_SECRET` repository secret.

## 0.1.9 - 2026-07-10

- Chose Mozilla Public License 2.0 (`MPL-2.0`) for the add-on.
- Added `LICENSE`.
- Documented the selected license in the README.

## 0.1.8 - 2026-07-10

- Added `browser_specific_settings.gecko.data_collection_permissions` to satisfy Mozilla Add-on Developer Hub validation.
- Declared `required: ["none"]` because the add-on does not transmit collected data to the developer.
- Moved Gecko metadata from the legacy `applications` key to `browser_specific_settings`.

## 0.1.7 - 2026-07-10

- Hid target account ID in the popup when it is not explicitly configured.
- Kept the source-account fallback for switch-role automation.

## 0.1.6 - 2026-07-10

- Added best-effort logout for the source AWS Console session after the target role is detected.
- Captured the selected source session ID from the AWS switch-role page when AWS exposes it in the DOM.
- Added host permission for regional AWS signin endpoints such as `us-east-1.signin.aws.amazon.com`.

## 0.1.5 - 2026-07-10

- Used the source account ID as the target account ID fallback when target account ID is empty.
- Applied the fallback to switch-role URL generation, switch-role form filling, and popup labels.

## 0.1.4 - 2026-07-10

- Switched to the target role immediately after the configured source role is detected.
- Fixed a case where source tabs launched from a mapping could wait forever for a later tab-load event.
- Allowed launched source-role tabs to proceed even when AWS Console does not expose the source account ID in detectable header text.

## 0.1.3 - 2026-07-07

- Added automation for the AWS `signin.aws.amazon.com/switchrole` form.
- Selected the configured source session in the "Switch from" section.
- Filled the configured target account ID, role name, and display name before submitting the switch role form.

## 0.1.2 - 2026-07-07

- Deferred switching to the configured target role until the source AWS Console tab has loaded.
- Kept setup form rendering tied to the saved configuration so stored mappings prefill the visible fields.

## 0.1.1 - 2026-07-07

- Added this changelog.
- Documented versioning policy.
- Bumped Firefox add-on version from `0.1.0` to `0.1.1`.

## 0.1.0 - 2026-07-07

- Initial Firefox WebExtension implementation.
- Added automatic AWS Console role switching from configured AWS SSO source mappings to target roles.
- Added popup launcher with one start button per enabled mapping.
- Added setup page for form-based mapping configuration.
- Added YAML configuration editor.
- Added YAML backup and restore.
