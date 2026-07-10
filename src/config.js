"use strict";

var AwsSsoConfig = (() => {
  const DEFAULT_RULE = {
    id: "default",
    enabled: true,
    sourceAccountId: "",
    sourceRoleName: "AWSReservedSSO_standard-switch-role-1",
    sourceStartUrl: "",
    targetAccountId: "",
    targetRoleName: "admin-role",
    targetDisplayName: "admin-role",
    targetColor: "5599ff"
  };

  const DEFAULT_CONFIG = {
    enabled: true,
    rules: [DEFAULT_RULE],
    cooldownSeconds: 45
  };

  function normalizeRoleName(value) {
    return String(value || "").trim();
  }

  function normalizeAccountId(value) {
    return String(value || "").replace(/\D/g, "").slice(0, 12);
  }

  function normalizeColor(value) {
    return String(value || DEFAULT_RULE.targetColor).replace(/^#/, "").replace(/[^0-9a-f]/gi, "").slice(0, 6);
  }

  function normalizeSourceStartUrl(value) {
    return String(value || "").trim();
  }

  function newRuleId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
      return crypto.randomUUID();
    }

    return `rule-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function normalizeRule(rule) {
    return {
      id: String(rule.id || newRuleId()),
      enabled: rule.enabled !== false,
      sourceAccountId: normalizeAccountId(rule.sourceAccountId),
      sourceRoleName: normalizeRoleName(rule.sourceRoleName),
      sourceStartUrl: normalizeSourceStartUrl(rule.sourceStartUrl || rule.sourcePortalUrl),
      targetAccountId: normalizeAccountId(rule.targetAccountId),
      targetRoleName: normalizeRoleName(rule.targetRoleName),
      targetDisplayName: normalizeRoleName(rule.targetDisplayName || rule.targetRoleName),
      targetColor: normalizeColor(rule.targetColor)
    };
  }

  function migrateConfig(config) {
    const configuredRules = Array.isArray(config.mappings) ? config.mappings : config.rules;

    if (Array.isArray(configuredRules)) {
      return {
        enabled: config.enabled !== false,
        rules: configuredRules.length ? configuredRules.map(normalizeRule) : DEFAULT_CONFIG.rules.map(normalizeRule),
        cooldownSeconds: config.cooldownSeconds || DEFAULT_CONFIG.cooldownSeconds
      };
    }

    return {
      enabled: config.enabled !== false,
      rules: [
        normalizeRule({
          id: "migrated-default",
          enabled: true,
          sourceAccountId: "",
          sourceRoleName: config.sourceRoleName || DEFAULT_RULE.sourceRoleName,
          sourceStartUrl: config.sourceStartUrl || "",
          targetAccountId: config.targetAccountId || "",
          targetRoleName: config.targetRoleName || DEFAULT_RULE.targetRoleName,
          targetDisplayName: config.targetDisplayName || config.targetRoleName || DEFAULT_RULE.targetDisplayName,
          targetColor: config.targetColor || DEFAULT_RULE.targetColor
        })
      ],
      cooldownSeconds: config.cooldownSeconds || DEFAULT_CONFIG.cooldownSeconds
    };
  }

  function roleMatches(actualRoleName, configuredRoleName) {
    const actual = normalizeRoleName(actualRoleName);
    const configured = normalizeRoleName(configuredRoleName);

    if (!actual || !configured) {
      return false;
    }

    return actual === configured || actual.startsWith(`${configured}_`) || actual.startsWith(`${configured}/`);
  }

  function accountMatches(actualAccountId, configuredAccountId) {
    const configured = normalizeAccountId(configuredAccountId);
    return !configured || normalizeAccountId(actualAccountId) === configured;
  }

  function effectiveTargetAccountId(rule) {
    return normalizeAccountId(rule.targetAccountId) || normalizeAccountId(rule.sourceAccountId);
  }

  function buildSwitchRoleUrl(rule) {
    const params = new URLSearchParams({
      roleName: normalizeRoleName(rule.targetRoleName),
      displayName: normalizeRoleName(rule.targetDisplayName || rule.targetRoleName),
      color: normalizeColor(rule.targetColor)
    });
    const targetAccountId = effectiveTargetAccountId(rule);

    if (targetAccountId) {
      params.set("account", targetAccountId);
    }

    return `https://signin.aws.amazon.com/switchrole?${params.toString()}`;
  }

  function sourceConsoleRoleName(rule) {
    return normalizeRoleName(rule.sourceRoleName).replace(/^AWSReservedSSO_/, "");
  }

  function buildSourceConsoleUrl(rule) {
    const sourceStartUrl = normalizeSourceStartUrl(rule.sourceStartUrl).split(/[?#]/)[0].replace(/\/+$/, "");
    const params = new URLSearchParams({
      account_id: normalizeAccountId(rule.sourceAccountId),
      role_name: sourceConsoleRoleName(rule)
    });

    return `${sourceStartUrl}/#/console?${params.toString()}`;
  }

  function isRuleReady(rule) {
    return Boolean(
      rule.enabled &&
        normalizeAccountId(rule.sourceAccountId).length === 12 &&
        normalizeRoleName(rule.sourceRoleName) &&
        normalizeRoleName(rule.targetRoleName)
    );
  }

  function getRuleLabel(rule) {
    const targetAccountId = effectiveTargetAccountId(rule);
    const target = targetAccountId ? `${targetAccountId} / ${rule.targetRoleName}` : rule.targetRoleName || "target role";
    const source = `${rule.sourceAccountId || "source account"} / ${rule.sourceRoleName || "source role"}`;
    return `${source} -> ${target}`;
  }

  function yamlScalar(value) {
    if (typeof value === "boolean") {
      return value ? "true" : "false";
    }

    if (typeof value === "number") {
      return String(value);
    }

    return JSON.stringify(String(value || ""));
  }

  function configToYaml(config) {
    const normalized = migrateConfig(config);
    const lines = [
      `enabled: ${yamlScalar(normalized.enabled)}`,
      `cooldownSeconds: ${yamlScalar(normalized.cooldownSeconds)}`,
      "mappings:"
    ];

    for (const rule of normalized.rules) {
      lines.push(`  - id: ${yamlScalar(rule.id)}`);
      lines.push(`    enabled: ${yamlScalar(rule.enabled)}`);
      lines.push(`    sourceAccountId: ${yamlScalar(rule.sourceAccountId)}`);
      lines.push(`    sourceRoleName: ${yamlScalar(rule.sourceRoleName)}`);
      lines.push(`    sourcePortalUrl: ${yamlScalar(rule.sourceStartUrl)}`);
      lines.push(`    targetAccountId: ${yamlScalar(rule.targetAccountId)}`);
      lines.push(`    targetRoleName: ${yamlScalar(rule.targetRoleName)}`);
      lines.push(`    targetDisplayName: ${yamlScalar(rule.targetDisplayName)}`);
      lines.push(`    targetColor: ${yamlScalar(rule.targetColor)}`);
    }

    return `${lines.join("\n")}\n`;
  }

  function stripComment(line) {
    let quote = "";
    let escaped = false;

    for (let index = 0; index < line.length; index += 1) {
      const character = line[index];

      if (escaped) {
        escaped = false;
        continue;
      }

      if (character === "\\") {
        escaped = true;
        continue;
      }

      if ((character === "\"" || character === "'") && (!quote || quote === character)) {
        quote = quote ? "" : character;
        continue;
      }

      if (character === "#" && !quote) {
        return line.slice(0, index);
      }
    }

    return line;
  }

  function parseScalar(value) {
    const trimmed = stripComment(String(value || "")).trim();

    if (!trimmed) {
      return "";
    }

    if (trimmed === "true") {
      return true;
    }

    if (trimmed === "false") {
      return false;
    }

    if (/^-?\d+$/.test(trimmed)) {
      return Number(trimmed);
    }

    if ((trimmed.startsWith("\"") && trimmed.endsWith("\"")) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
      try {
        return JSON.parse(trimmed);
      } catch (_error) {
        return trimmed.slice(1, -1);
      }
    }

    return trimmed;
  }

  function setYamlKey(target, line) {
    const separatorIndex = line.indexOf(":");
    if (separatorIndex === -1) {
      throw new Error(`Invalid YAML line: ${line}`);
    }

    const key = line.slice(0, separatorIndex).trim();
    const value = line.slice(separatorIndex + 1);

    if (!key) {
      throw new Error(`Invalid YAML key in line: ${line}`);
    }

    target[key] = parseScalar(value);
  }

  function configFromYaml(yaml) {
    const config = { rules: [] };
    let currentRule = null;
    let inRules = false;

    for (const rawLine of String(yaml || "").split(/\r?\n/)) {
      const withoutComment = stripComment(rawLine);
      if (!withoutComment.trim()) {
        continue;
      }

      const indent = withoutComment.match(/^\s*/)[0].length;
      const line = withoutComment.trim();

      if (indent === 0) {
        if (line === "mappings:" || line === "mappings" || line === "rules:" || line === "rules") {
          inRules = true;
          continue;
        }

        inRules = false;
        setYamlKey(config, line);
        continue;
      }

      if (!inRules) {
        throw new Error(`Unexpected indentation before mappings: ${line}`);
      }

      if (line.startsWith("- ")) {
        currentRule = {};
        config.rules.push(currentRule);
        const rest = line.slice(2).trim();
        if (rest) {
          setYamlKey(currentRule, rest);
        }
        continue;
      }

      if (!currentRule) {
        throw new Error(`Mapping property found before a mapping item: ${line}`);
      }

      setYamlKey(currentRule, line);
    }

    return migrateConfig(config);
  }

  return {
    DEFAULT_RULE,
    DEFAULT_CONFIG,
    accountMatches,
    buildSourceConsoleUrl,
    buildSwitchRoleUrl,
    effectiveTargetAccountId,
    getRuleLabel,
    isRuleReady,
    migrateConfig,
    newRuleId,
    configFromYaml,
    configToYaml,
    normalizeAccountId,
    normalizeColor,
    normalizeRule,
    normalizeRoleName,
    roleMatches
  };
})();
