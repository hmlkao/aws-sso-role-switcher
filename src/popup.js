"use strict";

const rulesContainer = document.getElementById("rules");
const ruleTemplate = document.getElementById("ruleTemplate");
const status = document.getElementById("status");
const openOptionsButton = document.getElementById("openOptions");

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
}

function renderEmpty(message) {
  rulesContainer.textContent = "";
  const empty = document.createElement("p");
  empty.className = "empty";
  empty.textContent = message;
  rulesContainer.appendChild(empty);
}

function renderRule(rule) {
  const fragment = ruleTemplate.content.cloneNode(true);
  const ruleElement = fragment.querySelector(".rule");
  const title = rule.targetDisplayName || rule.targetRoleName;
  const source = `${rule.sourceAccountId} / ${rule.sourceRoleName}`;
  const targetAccountId = AwsSsoConfig.normalizeAccountId(rule.targetAccountId);
  const target = targetAccountId ? `${targetAccountId} / ${rule.targetRoleName}` : rule.targetRoleName;
  const startButton = ruleElement.querySelector('[data-action="start"]');

  ruleElement.querySelector('[data-field="title"]').textContent = title;
  ruleElement.querySelector('[data-field="detail"]').textContent = `${source} -> ${target}`;
  startButton.disabled = !AwsSsoConfig.isRuleReady(rule);

  startButton.addEventListener("click", async () => {
    showStatus("");
    const response = await browser.runtime.sendMessage({
      type: "start-rule",
      ruleId: rule.id
    });

    if (!response || !response.ok) {
      showStatus((response && response.error) || "Could not start automation.", true);
      return;
    }

    window.close();
  });

  rulesContainer.appendChild(fragment);
}

async function loadRules() {
  const stored = await browser.storage.sync.get(null);
  const config = AwsSsoConfig.migrateConfig(stored);
  const runnableRules = config.rules.filter((rule) => rule.enabled);

  if (!config.enabled) {
    renderEmpty("Switcher is disabled. Open setup to enable it.");
    return;
  }

  if (!runnableRules.length) {
    renderEmpty("No enabled switch mappings. Open setup to add one.");
    return;
  }

  rulesContainer.textContent = "";
  for (const rule of runnableRules) {
    renderRule(rule);
  }
}

openOptionsButton.addEventListener("click", async () => {
  await browser.runtime.openOptionsPage();
  window.close();
});

loadRules();
