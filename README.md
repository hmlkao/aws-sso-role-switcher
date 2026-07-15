# AWS SSO Role Switcher

Firefox WebExtension that automatically switches AWS Console sessions from configured AWS SSO reserved roles, such as `AWSReservedSSO_standard-switch-role-1`, into configured target IAM roles, such as `admin-role`.

- [AWS SSO Role Switcher](#aws-sso-role-switcher)
  - [Install for local testing](#install-for-local-testing)
  - [YAML Configuration](#yaml-configuration)
  - [How it works](#how-it-works)
  - [AWS sign-out limitation](#aws-sign-out-limitation)
  - [Package](#package)
  - [Release publishing](#release-publishing)
  - [License](#license)
  - [Versioning](#versioning)

## Install for local testing

1. Open `about:debugging#/runtime/this-firefox` in Firefox.
2. Click **Load Temporary Add-on...**.
3. Select `manifest.json` from this directory.
4. Open the extension popup and click **Setup**.
5. Configure one or more switch mappings on the add-on setup page.

Each mapping has:

- Source account ID: required 12-digit account ID to match before switching
- Source SSO role: for example `AWSReservedSSO_standard-switch-role-1`
- AWS access portal URL: optional AWS access portal start URL used to open the source SSO role directly
- Target account ID: optional 12-digit AWS account ID; when blank, the source account ID is used for the switch-role form
- Target role: for example `admin-role`
- Display name and color for the AWS role switcher menu

Mappings are evaluated from top to bottom in the order shown on the setup page. The first enabled mapping whose source account and source role match the current AWS Console identity is used.

## YAML Configuration

The setup page supports both the form editor and YAML editor. Use **Update YAML** to generate YAML from the form, or **Apply YAML** to load YAML back into the form before saving.

Example:

```yaml
enabled: true
cooldownSeconds: 45
mappings:
  - id: "admin-prod"
    enabled: true
    sourceAccountId: "111111111111"
    sourceRoleName: "AWSReservedSSO_standard-switch-role-1"
    sourcePortalUrl: "https://d-aaaaaaaaaa.awsapps.com/start"
    targetAccountId: "" # uses sourceAccountId when empty
    targetRoleName: "admin-role"
    targetDisplayName: "admin-role"
    targetColor: "5599ff"
```

Use **Backup to File** to download the current form configuration as a `.yaml` file. Use **Restore from File** to load a `.yaml` or `.yml` backup into the form, then click **Save All** to store it in Firefox.

## How it works

The popup shows one **Start** button for each enabled mapping. When a mapping has an AWS access portal URL, the button opens a source-console URL composed from that portal URL, source account ID, and source role:

```text
https://d-aaaaaaaaaa.awsapps.com/start/#/console?account_id=111111111111&role_name=standard-switch-role-1
```

Once AWS Console loads in the configured source SSO role, the content script detects the current assumed-role identity and immediately navigates the tab to AWS's role-switch URL:

```text
https://signin.aws.amazon.com/switchrole?account=111111111111&roleName=admin-role&displayName=admin-role&color=5599ff
```

On the AWS switch-role page, the add-on selects the configured source session from the **Switch from** choices, fills the configured target account ID, role name, and display name, then submits the form.

After the target role is detected in the AWS Console, the add-on calls the source session logout endpoint when the AWS switch-role page exposed a source session ID:

```text
https://us-east-1.signin.aws.amazon.com/sessions/<session-id>/v1/logout
```

If a mapping has no AWS access portal URL, the **Start** button opens the target AWS role-switch URL directly.

A short per-tab cooldown prevents redirect loops while AWS finishes loading. The add-on stores mappings in Firefox sync storage, so the same mappings can follow your Firefox profile.

## AWS sign-out limitation

AWS does not expose a browser-level way to sign out only the temporary source assumed role while keeping the switched target role active. The add-on effectively logs out of the source role by leaving it immediately through AWS's supported role-switch flow. Triggering AWS Console sign-out would end the whole console session, including the target role.

## Package

Create a distributable ZIP from the repository root:

```sh
zip -r aws-sso-role-switcher.zip manifest.json src assets README.md CHANGELOG.md LICENSE
```

## Release publishing

GitHub Releases trigger `.github/workflows/publish-amo.yml`. The workflow stages the extension source, runs `web-ext lint`, and uploads a listed version to Mozilla Add-ons with `web-ext sign`.

Configure these GitHub repository settings before publishing a release:

- Repository variable `MOZILLA_JWT_ISSUER`: the AMO JWT issuer/API key
- Repository secret `MOZILLA_JWT_SECRET`: the AMO JWT secret/API secret

## License

This add-on is licensed under the Mozilla Public License 2.0 (`MPL-2.0`). MPL-2.0 is a good fit for a Firefox add-on because it is maintained by Mozilla, is supported by AMO, and keeps modifications to the add-on source files open while still allowing practical reuse.

## Versioning

The initial version is `0.1.0`. Any later change increments the patch version, for example `0.1.1`, unless a larger version bump is intentionally chosen. Release notes are tracked in `CHANGELOG.md`.
