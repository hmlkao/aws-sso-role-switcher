"use strict";

const lastSwitchesByTab = new Map();
const pendingSwitchesByTab = new Map();
const switchRoleRulesByTab = new Map();
const loggedOutSourceSessions = new Set();

async function getConfig() {
  const stored = await browser.storage.sync.get(null);
  return AwsSsoConfig.migrateConfig(stored);
}

function findMatchingRule(config, identity) {
  if (!config.enabled) {
    return null;
  }

  return config.rules.find((rule) => {
    return (
      AwsSsoConfig.isRuleReady(rule) &&
      AwsSsoConfig.roleMatches(identity.roleName, rule.sourceRoleName) &&
      AwsSsoConfig.accountMatches(identity.accountId, rule.sourceAccountId)
    );
  });
}

function findRunnableRule(config, ruleId) {
  if (!config.enabled) {
    return null;
  }

  return config.rules.find((rule) => rule.id === ruleId && AwsSsoConfig.isRuleReady(rule));
}

function pendingRuleMatchesIdentity(rule, identity) {
  const roleMatches = AwsSsoConfig.roleMatches(identity.roleName, rule.sourceRoleName);
  const detectedAccountId = AwsSsoConfig.normalizeAccountId(identity.accountId);

  return roleMatches && (!detectedAccountId || AwsSsoConfig.accountMatches(detectedAccountId, rule.sourceAccountId));
}

function targetRuleMatchesIdentity(rule, identity) {
  const roleMatches = AwsSsoConfig.roleMatches(identity.roleName, rule.targetRoleName);
  const detectedAccountId = AwsSsoConfig.normalizeAccountId(identity.accountId);
  const targetAccountId = AwsSsoConfig.effectiveTargetAccountId(rule);

  return roleMatches && (!detectedAccountId || detectedAccountId === targetAccountId);
}

async function logoutSourceSession(sessionId) {
  const normalizedSessionId = String(sessionId || "").trim();

  if (!normalizedSessionId || loggedOutSourceSessions.has(normalizedSessionId)) {
    return;
  }

  loggedOutSourceSessions.add(normalizedSessionId);
  try {
    await fetch(`https://us-east-1.signin.aws.amazon.com/sessions/${encodeURIComponent(normalizedSessionId)}/v1/logout`, {
      credentials: "include"
    });
  } catch (_error) {
    loggedOutSourceSessions.delete(normalizedSessionId);
  }
}

function findRuleForSwitchRolePage(config, url) {
  let params;

  try {
    params = new URL(url || "https://signin.aws.amazon.com/switchrole").searchParams;
  } catch (_error) {
    params = new URLSearchParams();
  }

  const roleName = params.get("roleName") || "";
  const displayName = params.get("displayName") || "";
  const accountId = params.get("account") || "";

  return config.rules.find((rule) => {
    const targetAccountMatches =
      !accountId || AwsSsoConfig.effectiveTargetAccountId(rule) === AwsSsoConfig.normalizeAccountId(accountId);

    return (
      rule.enabled &&
      targetAccountMatches &&
      rule.targetRoleName === roleName &&
      (!displayName || rule.targetDisplayName === displayName || rule.targetRoleName === displayName)
    );
  });
}

async function runRule(rule) {
  const sourceUrl = String(rule.sourceStartUrl || "").trim();
  const url = sourceUrl ? AwsSsoConfig.buildSourceConsoleUrl(rule) : AwsSsoConfig.buildSwitchRoleUrl(rule);
  const tab = await browser.tabs.create({ url });

  if (!tab || typeof tab.id !== "number") {
    return;
  }

  if (sourceUrl) {
    pendingSwitchesByTab.set(String(tab.id), {
      rule,
      createdAt: Date.now()
    });
    return;
  }

  switchRoleRulesByTab.set(String(tab.id), {
    rule,
    createdAt: Date.now()
  });
}

async function switchTabToRule(tabId, rule) {
  switchRoleRulesByTab.set(String(tabId), {
    rule,
    createdAt: Date.now()
  });
  await browser.tabs.update(tabId, { url: AwsSsoConfig.buildSwitchRoleUrl(rule) });
}

function rememberSwitch(tabId, rule, identity) {
  lastSwitchesByTab.set(String(tabId), {
    at: Date.now(),
    ruleId: rule.id,
    roleName: identity.roleName,
    sourceAccountId: identity.accountId,
    targetRoleName: rule.targetRoleName,
    targetAccountId: rule.targetAccountId
  });
}

browser.runtime.onInstalled.addListener(async () => {
  const existing = await browser.storage.sync.get(null);
  await browser.storage.sync.set(AwsSsoConfig.migrateConfig(existing));
});

browser.runtime.onMessage.addListener(async (message, sender) => {
  if (!message) {
    return undefined;
  }

  if (message.type === "start-rule") {
    const config = await getConfig();
    const rule = findRunnableRule(config, message.ruleId);

    if (!rule) {
      return { ok: false, error: "Mapping is disabled or incomplete." };
    }

    await runRule(rule);
    return { ok: true };
  }

  if (message.type === "get-switchrole-rule" && sender.tab) {
    const tabKey = String(sender.tab.id);
    const tabRule = switchRoleRulesByTab.get(tabKey);

    if (tabRule) {
      return { ok: true, rule: tabRule.rule };
    }

    const config = await getConfig();
    const rule = findRuleForSwitchRolePage(config, sender.tab.url);

    if (!rule) {
      return { ok: false, error: "No matching mapping found for this switch-role page." };
    }

    switchRoleRulesByTab.set(tabKey, {
      rule,
      createdAt: Date.now()
    });
    return { ok: true, rule };
  }

  if (message.type === "source-session-selected" && sender.tab) {
    const tabKey = String(sender.tab.id);
    const tabRule = switchRoleRulesByTab.get(tabKey);

    if (!tabRule) {
      return { ok: false, error: "No active switch-role mapping for this tab." };
    }

    switchRoleRulesByTab.set(tabKey, {
      ...tabRule,
      sourceSessionId: message.sessionId || "",
      selectedAt: Date.now()
    });
    return { ok: true };
  }

  if (message.type !== "aws-identity-detected" || !sender.tab) {
    return undefined;
  }

  const tabId = String(sender.tab.id);
  const switchRoleState = switchRoleRulesByTab.get(tabId);
  if (switchRoleState && targetRuleMatchesIdentity(switchRoleState.rule, message)) {
    if (switchRoleState.sourceSessionId) {
      await logoutSourceSession(switchRoleState.sourceSessionId);
    }
    return { ok: true };
  }

  const pending = pendingSwitchesByTab.get(tabId);
  const config = await getConfig();
  const rule = pending && pendingRuleMatchesIdentity(pending.rule, message) ? pending.rule : findMatchingRule(config, message);

  if (!rule) {
    return undefined;
  }

  const now = Date.now();
  const previous = lastSwitchesByTab.get(tabId);
  const cooldownMs = Math.max(10, Number(config.cooldownSeconds) || 45) * 1000;

  if (previous && previous.ruleId === rule.id && previous.roleName === message.roleName && now - previous.at < cooldownMs) {
    return undefined;
  }

  rememberSwitch(sender.tab.id, rule, {
    roleName: message.roleName,
    accountId: message.accountId
  });
  pendingSwitchesByTab.delete(tabId);
  await switchTabToRule(sender.tab.id, rule);
  return { ok: true };
});

browser.tabs.onRemoved.addListener((tabId) => {
  const tabKey = String(tabId);
  lastSwitchesByTab.delete(tabKey);
  pendingSwitchesByTab.delete(tabKey);
  switchRoleRulesByTab.delete(tabKey);
});
