"use strict";

const enabled = document.getElementById("enabled");
const form = document.getElementById("settings");
const rulesContainer = document.getElementById("rules");
const ruleTemplate = document.getElementById("ruleTemplate");
const addRuleButton = document.getElementById("addRule");
const syncYamlButton = document.getElementById("syncYaml");
const applyYamlButton = document.getElementById("applyYaml");
const backupConfigButton = document.getElementById("backupConfig");
const restoreConfigInput = document.getElementById("restoreConfig");
const yamlConfig = document.getElementById("yamlConfig");
const status = document.getElementById("status");
let currentCooldownSeconds = AwsSsoConfig.DEFAULT_CONFIG.cooldownSeconds;

function toColorInputValue(value) {
  const clean = AwsSsoConfig.normalizeColor(value);
  return `#${clean.padEnd(6, "0")}`;
}

function fromColorInputValue(value) {
  return String(value || "").replace(/^#/, "");
}

function getField(ruleElement, fieldName) {
  return ruleElement.querySelector(`[data-field="${fieldName}"]`);
}

function renderRule(rule) {
  const fragment = ruleTemplate.content.cloneNode(true);
  const ruleElement = fragment.querySelector(".rule");
  ruleElement.dataset.id = rule.id || AwsSsoConfig.newRuleId();

  getField(ruleElement, "enabled").checked = rule.enabled !== false;
  getField(ruleElement, "sourceAccountId").value = AwsSsoConfig.normalizeAccountId(rule.sourceAccountId);
  getField(ruleElement, "sourceRoleName").value = rule.sourceRoleName || AwsSsoConfig.DEFAULT_RULE.sourceRoleName;
  getField(ruleElement, "sourceStartUrl").value = rule.sourceStartUrl || "";
  getField(ruleElement, "targetAccountId").value = AwsSsoConfig.normalizeAccountId(rule.targetAccountId);
  getField(ruleElement, "targetRoleName").value = rule.targetRoleName || AwsSsoConfig.DEFAULT_RULE.targetRoleName;
  getField(ruleElement, "targetDisplayName").value = rule.targetDisplayName || rule.targetRoleName || AwsSsoConfig.DEFAULT_RULE.targetDisplayName;
  getField(ruleElement, "targetColor").value = toColorInputValue(rule.targetColor);

  for (const accountInput of ruleElement.querySelectorAll('[data-field$="AccountId"]')) {
    accountInput.addEventListener("input", () => {
      accountInput.value = AwsSsoConfig.normalizeAccountId(accountInput.value);
    });
  }

  getField(ruleElement, "targetRoleName").addEventListener("input", () => {
    const displayName = getField(ruleElement, "targetDisplayName");
    if (!displayName.dataset.touched) {
      displayName.value = getField(ruleElement, "targetRoleName").value;
    }
  });

  getField(ruleElement, "targetDisplayName").addEventListener("input", (event) => {
    event.currentTarget.dataset.touched = "true";
  });

  ruleElement.querySelector('[data-action="remove"]').addEventListener("click", () => {
    if (rulesContainer.children.length === 1) {
      showStatus("At least one mapping is required.", true);
      return;
    }

    ruleElement.remove();
    showStatus("");
  });

  rulesContainer.appendChild(fragment);
}

function readRule(ruleElement) {
  return AwsSsoConfig.normalizeRule({
    id: ruleElement.dataset.id,
    enabled: getField(ruleElement, "enabled").checked,
    sourceAccountId: getField(ruleElement, "sourceAccountId").value,
    sourceRoleName: getField(ruleElement, "sourceRoleName").value,
    sourceStartUrl: getField(ruleElement, "sourceStartUrl").value,
    targetAccountId: getField(ruleElement, "targetAccountId").value,
    targetRoleName: getField(ruleElement, "targetRoleName").value,
    targetDisplayName: getField(ruleElement, "targetDisplayName").value,
    targetColor: fromColorInputValue(getField(ruleElement, "targetColor").value)
  });
}

function validate(config) {
  if (!config.rules.length) {
    return "Add at least one switch mapping.";
  }

  for (const [index, rule] of config.rules.entries()) {
    const label = `Mapping ${index + 1}`;

    if (!rule.sourceRoleName) {
      return `${label}: source SSO role is required.`;
    }

    if (rule.sourceAccountId.length !== 12) {
      return `${label}: source account ID must be 12 digits.`;
    }

    if (rule.sourceStartUrl && !/^https?:\/\//i.test(rule.sourceStartUrl)) {
      return `${label}: AWS access portal URL must start with http:// or https://.`;
    }

    if (rule.targetAccountId && rule.targetAccountId.length !== 12) {
      return `${label}: target account ID must be 12 digits.`;
    }

    if (!rule.targetRoleName) {
      return `${label}: target role is required.`;
    }
  }

  return "";
}

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
}

function readFormConfig() {
  return {
    enabled: enabled.checked,
    rules: Array.from(rulesContainer.querySelectorAll(".rule")).map(readRule),
    cooldownSeconds: currentCooldownSeconds
  };
}

function renderConfig(config) {
  const normalized = AwsSsoConfig.migrateConfig(config);

  enabled.checked = normalized.enabled;
  currentCooldownSeconds = normalized.cooldownSeconds;
  rulesContainer.textContent = "";
  for (const rule of normalized.rules) {
    renderRule(rule);
  }
  yamlConfig.value = AwsSsoConfig.configToYaml(normalized);
}

function validateAndNormalize(config) {
  const normalized = AwsSsoConfig.migrateConfig(config);
  const error = validate(normalized);

  if (error) {
    return { config: normalized, error };
  }

  return { config: normalized, error: "" };
}

async function loadSettings() {
  const stored = await browser.storage.sync.get(null);
  const config = AwsSsoConfig.migrateConfig(stored);
  renderConfig(config);
}

addRuleButton.addEventListener("click", () => {
  renderRule({ ...AwsSsoConfig.DEFAULT_RULE, id: AwsSsoConfig.newRuleId() });
  yamlConfig.value = AwsSsoConfig.configToYaml(readFormConfig());
  showStatus("");
});

syncYamlButton.addEventListener("click", () => {
  const result = validateAndNormalize(readFormConfig());
  yamlConfig.value = AwsSsoConfig.configToYaml(result.config);

  if (result.error) {
    showStatus(result.error, true);
    return;
  }

  showStatus("YAML updated from form.");
});

applyYamlButton.addEventListener("click", () => {
  try {
    const config = AwsSsoConfig.configFromYaml(yamlConfig.value);
    const error = validate(config);

    if (error) {
      showStatus(error, true);
      return;
    }

    renderConfig(config);
    showStatus("YAML applied to form.");
  } catch (error) {
    showStatus(error.message || "Invalid YAML configuration.", true);
  }
});

backupConfigButton.addEventListener("click", () => {
  const result = validateAndNormalize(readFormConfig());
  yamlConfig.value = AwsSsoConfig.configToYaml(result.config);

  if (result.error) {
    showStatus(result.error, true);
    return;
  }

  const blob = new Blob([yamlConfig.value], { type: "text/yaml" });
  const link = document.createElement("a");
  const date = new Date().toISOString().slice(0, 10);
  link.href = URL.createObjectURL(blob);
  link.download = `aws-sso-role-switcher-${date}.yaml`;
  link.click();
  URL.revokeObjectURL(link.href);
  showStatus("Backup file created.");
});

restoreConfigInput.addEventListener("change", async () => {
  const file = restoreConfigInput.files && restoreConfigInput.files[0];
  if (!file) {
    return;
  }

  try {
    const yaml = await file.text();
    const config = AwsSsoConfig.configFromYaml(yaml);
    const error = validate(config);

    if (error) {
      showStatus(error, true);
      return;
    }

    renderConfig(config);
    showStatus("Configuration restored from file. Save All to keep it.");
  } catch (error) {
    showStatus(error.message || "Could not restore configuration file.", true);
  } finally {
    restoreConfigInput.value = "";
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const config = readFormConfig();

  const error = validate(config);
  if (error) {
    showStatus(error, true);
    return;
  }

  const normalized = AwsSsoConfig.migrateConfig(config);
  await browser.storage.sync.set(normalized);
  yamlConfig.value = AwsSsoConfig.configToYaml(normalized);
  showStatus("Saved.");
});

loadSettings();
