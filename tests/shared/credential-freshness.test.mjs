import test from "node:test";
import assert from "node:assert/strict";
import { obfuscate } from "../../.test-build/auth/auth.js";
import {
  extractAntigravityCredentialRefreshTimeMs,
  extractCodexCredentialRefreshTimeMs,
  extractCodexOAuthAccountId,
  extractJwtRefreshTimeMs,
  isImportedCredentialOlder,
  parseCredentialTimestampMs,
} from "../../.test-build/common/backup/credential-freshness.js";

const now = 1767225600000;
const jwt = (payload) =>
  `hdr.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;
const codex = (data) => ({ apiKey: obfuscate(JSON.stringify(data)) });

test("credential freshness parses numeric timestamps, ISO dates, and incomplete token fixtures", () => {
  for (const value of [now / 1000, now, ` ${now / 1000} `, String(now), "2026-01-01T00:00:00Z"]) {
    assert.equal(parseCredentialTimestampMs(value), now);
  }
  for (const value of [0, NaN, Infinity, false, "", "0", "unknown", "1960-01-01"]) {
    assert.equal(parseCredentialTimestampMs(value), null);
  }
  assert.equal(extractJwtRefreshTimeMs(" "), null);
  assert.equal(extractJwtRefreshTimeMs(jwt({ auth_time: now / 1000 })), now);
  assert.equal(extractJwtRefreshTimeMs(jwt({ iat: now / 1000, auth_time: 1 })), now);
  assert.equal(extractJwtRefreshTimeMs("bad-token"), null);
});

test("Codex credential freshness accepts nested OAuth data and ignores invalid identities", () => {
  assert.equal(
    extractCodexOAuthAccountId(codex({ tokens: { account_id: " fixture " } })),
    "fixture",
  );
  for (const data of [
    {},
    { accountId: 5 },
    { accountId: "" },
    { accountId: "shared-local-session" },
  ]) {
    assert.equal(extractCodexOAuthAccountId(codex(data)), null);
  }
  assert.equal(extractCodexOAuthAccountId({ apiKey: "" }), null);
  assert.equal(extractCodexOAuthAccountId({ apiKey: obfuscate("{broken") }), null);
  assert.equal(extractCodexCredentialRefreshTimeMs(codex({ tokens: { lastRefresh: now } })), now);
  const tokens = { access_token: jwt({ iat: now / 1000 }), id_token: jwt({ iat: now / 1000 + 1 }) };
  assert.equal(extractCodexCredentialRefreshTimeMs(codex({ tokens })), now + 1000);
  assert.equal(extractCodexCredentialRefreshTimeMs(undefined, now), now);
  assert.equal(extractCodexCredentialRefreshTimeMs({ last_refresh: now }), now);
});

test("Antigravity credential comparison preserves data with unknown chronology", () => {
  assert.equal(extractAntigravityCredentialRefreshTimeMs({ refreshTokenUpdatedAt: now }), now);
  assert.equal(extractAntigravityCredentialRefreshTimeMs(undefined, now), now);
  assert.equal(isImportedCredentialOlder(now - 1, now), true);
  assert.equal(isImportedCredentialOlder(now, now), false);
  assert.equal(isImportedCredentialOlder(now, null), false);
  assert.equal(isImportedCredentialOlder(null, now), false);
});
