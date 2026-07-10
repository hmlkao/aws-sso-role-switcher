"use strict";

const AUTOMATION_TIMEOUT_MS = 20000;
const RETRY_MS = 500;

let automationStarted = false;

function normalizeAccountId(value) {
  return String(value || "").replace(/\D/g, "");
}

function hyphenatedAccountId(accountId) {
  const normalized = normalizeAccountId(accountId);
  if (normalized.length !== 12) {
    return normalized;
  }

  return `${normalized.slice(0, 4)}-${normalized.slice(4, 8)}-${normalized.slice(8)}`;
}

function normalizeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function roleMatchesText(text, roleName) {
  const normalizedText = normalizeText(text);
  const normalizedRole = normalizeText(roleName);

  return Boolean(
    normalizedRole &&
      (normalizedText.includes(normalizedRole) || normalizedText.includes(`${normalizedRole}_`) || normalizedText.includes(`${normalizedRole}/`))
  );
}

function accountMatchesText(text, accountId) {
  const normalizedText = normalizeText(text);
  const normalizedAccount = normalizeAccountId(accountId);

  return Boolean(
    normalizedAccount &&
      (normalizeAccountId(normalizedText).includes(normalizedAccount) || normalizedText.includes(hyphenatedAccountId(normalizedAccount)))
  );
}

function visibleElements(selector) {
  return Array.from(document.querySelectorAll(selector)).filter((element) => {
    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  });
}

function candidateSessionElements() {
  const candidates = new Set();

  for (const radio of visibleElements('input[type="radio"], [role="radio"]')) {
    candidates.add(radio);

    let node = radio;
    for (let depth = 0; node && depth < 6; depth += 1) {
      if (node.textContent && node.textContent.trim()) {
        candidates.add(node);
      }
      node = node.parentElement;
    }
  }

  for (const element of visibleElements("label, div, li, section, article")) {
    const text = normalizeText(element.textContent);
    if (text.includes("Logged in") || text.includes("AWSReservedSSO_")) {
      candidates.add(element);
    }
  }

  return Array.from(candidates);
}

function possibleSessionId(value) {
  const text = String(value || "").trim();

  if (!text || text === "on" || text.length < 8) {
    return "";
  }

  const logoutMatch = text.match(/\/sessions\/([^/\s?#]+)\/v1\/logout/);
  if (logoutMatch && logoutMatch[1]) {
    return logoutMatch[1];
  }

  const sessionMatch = text.match(/\bsession(?:Id|ID|[-_ ]id)?["'=:\s]+([A-Za-z0-9._:-]{8,})/);
  if (sessionMatch && sessionMatch[1]) {
    return sessionMatch[1];
  }

  if (/^[A-Za-z0-9._:-]{12,}$/.test(text) && !/@/.test(text) && !/AWSReservedSSO_/.test(text) && !/^\d{12}$/.test(text)) {
    return text;
  }

  return "";
}

function extractSessionId(element) {
  const values = [];

  let node = element;
  for (let depth = 0; node && depth < 6; depth += 1) {
    for (const attribute of node.attributes || []) {
      values.push(attribute.value);
    }
    node = node.parentElement;
  }

  for (const descendant of element.querySelectorAll ? element.querySelectorAll("*") : []) {
    for (const attribute of descendant.attributes || []) {
      values.push(attribute.value);
    }
  }

  for (const value of values) {
    const sessionId = possibleSessionId(value);
    if (sessionId) {
      return sessionId;
    }
  }

  return "";
}

function clickSourceSession(rule) {
  const match = candidateSessionElements()
    .filter((element) => accountMatchesText(element.textContent, rule.sourceAccountId) && roleMatchesText(element.textContent, rule.sourceRoleName))
    .sort((first, second) => normalizeText(first.textContent).length - normalizeText(second.textContent).length)[0];

  if (!match) {
    return {
      selected: false,
      sessionId: ""
    };
  }

  const radio = match.matches('input[type="radio"], [role="radio"]') ? match : match.querySelector('input[type="radio"], [role="radio"]');
  (radio || match).click();
  return {
    selected: true,
    sessionId: extractSessionId(match) || (radio ? extractSessionId(radio) : "")
  };
}

function labelTextFor(input) {
  const labels = [];

  if (input.id) {
    for (const label of document.querySelectorAll(`label[for="${CSS.escape(input.id)}"]`)) {
      labels.push(label.textContent);
    }
  }

  const parentLabel = input.closest("label");
  if (parentLabel) {
    labels.push(parentLabel.textContent);
  }

  let node = input.parentElement;
  for (let depth = 0; node && depth < 4; depth += 1) {
    const text = normalizeText(node.textContent);
    if (text.length < 300) {
      labels.push(text);
    }
    node = node.parentElement;
  }

  return normalizeText(labels.join(" "));
}

function findInputByLabel(labelPattern) {
  const inputs = visibleElements("input").filter((input) => {
    const type = String(input.type || "").toLowerCase();
    return !["hidden", "radio", "checkbox", "submit", "button"].includes(type);
  });

  return inputs.find((input) => {
    const haystack = normalizeText(
      `${input.name || ""} ${input.id || ""} ${input.placeholder || ""} ${input.getAttribute("aria-label") || ""} ${labelTextFor(input)}`
    );
    return labelPattern.test(haystack);
  });
}

function setInputValue(input, value) {
  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  nativeSetter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function fillSwitchRoleForm(rule) {
  const accountId = normalizeAccountId(rule.targetAccountId) || normalizeAccountId(rule.sourceAccountId);

  if (accountId) {
    const accountInput = findInputByLabel(/account id|account number|account/i);
    if (!accountInput) {
      return false;
    }
    setInputValue(accountInput, accountId);
  }

  const roleInput = findInputByLabel(/iam role|role name|role/i);
  if (roleInput && rule.targetRoleName) {
    setInputValue(roleInput, rule.targetRoleName);
  }

  const displayNameInput = findInputByLabel(/display name/i);
  if (displayNameInput && rule.targetDisplayName) {
    setInputValue(displayNameInput, rule.targetDisplayName);
  }

  return true;
}

function findSwitchButton() {
  return visibleElements("button, input[type='submit']").find((element) => {
    const text = normalizeText(element.textContent || element.value);
    return /switch role/i.test(text) && !element.disabled && element.getAttribute("aria-disabled") !== "true";
  });
}

async function automateSwitchRolePage(rule) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < AUTOMATION_TIMEOUT_MS) {
    const selected = clickSourceSession(rule);
    const filled = fillSwitchRoleForm(rule);
    const switchButton = findSwitchButton();

    if (selected.selected && filled && switchButton) {
      if (selected.sessionId) {
        await browser.runtime.sendMessage({
          type: "source-session-selected",
          sessionId: selected.sessionId
        });
      }
      switchButton.click();
      return;
    }

    await new Promise((resolve) => window.setTimeout(resolve, RETRY_MS));
  }
}

async function startAutomation() {
  if (automationStarted || !/\/switchrole\b/.test(window.location.pathname)) {
    return;
  }

  automationStarted = true;
  const response = await browser.runtime.sendMessage({ type: "get-switchrole-rule" });
  if (!response || !response.ok || !response.rule) {
    return;
  }

  await automateSwitchRolePage(response.rule);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startAutomation, { once: true });
} else {
  startAutomation();
}
