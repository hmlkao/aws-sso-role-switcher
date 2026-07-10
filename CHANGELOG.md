# Changelog

All notable changes to this project are documented here.

Version numbers use `major.minor.patch`. The initial add-on release is `0.1.0`; every later change increments the patch version unless a larger version bump is intentionally chosen.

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
