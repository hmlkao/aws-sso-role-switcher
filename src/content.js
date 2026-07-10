"use strict";

const IDENTITY_SELECTORS = [
  '[data-testid="awsc-nav-account-menu-button"]',
  '[data-testid="account-menu-button"]',
  '[aria-label*="Account"]',
  '[aria-label*="account"]',
  '#nav-usernameMenu'
];

const ROLE_PATTERNS = [
  /AssumedRole\/([^/\s]+)\//,
  /assumed-role\/([^/\s]+)\//,
  /role\/([^/\s]+)/,
  /\b(AWSReservedSSO_[A-Za-z0-9+=,.@_-]+)\b/
];

const ACCOUNT_PATTERNS = [
  /\bAccount(?:\s+ID)?\D*([0-9]{4}[-\s]?[0-9]{4}[-\s]?[0-9]{4})\b/i,
  /\b([0-9]{4}[-\s]?[0-9]{4}[-\s]?[0-9]{4})\b/
];

function findIdentityText() {
  const chunks = [];

  for (const selector of IDENTITY_SELECTORS) {
    for (const node of document.querySelectorAll(selector)) {
      const text = `${node.textContent || ""} ${node.getAttribute("aria-label") || ""} ${node.title || ""}`.trim();
      if (text) {
        chunks.push(text);
      }
    }
  }

  const nav = document.querySelector("nav, header");
  if (nav) {
    chunks.push(nav.textContent || "");
  }

  return chunks.join("\n");
}

function extractRoleName(identityText) {
  for (const pattern of ROLE_PATTERNS) {
    const match = identityText.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }

  return "";
}

function extractAccountId(identityText) {
  for (const pattern of ACCOUNT_PATTERNS) {
    const match = identityText.match(pattern);
    if (match && match[1]) {
      return match[1].replace(/\D/g, "");
    }
  }

  return "";
}

function reportIdentity() {
  const identityText = findIdentityText();
  const roleName = extractRoleName(identityText);
  if (!roleName) {
    return;
  }

  browser.runtime.sendMessage({
    type: "aws-identity-detected",
    roleName,
    accountId: extractAccountId(identityText)
  });
}

reportIdentity();

const observer = new MutationObserver(() => {
  window.clearTimeout(observer.debounceTimer);
  observer.debounceTimer = window.setTimeout(reportIdentity, 500);
});

observer.observe(document.documentElement, {
  childList: true,
  subtree: true,
  characterData: true
});
