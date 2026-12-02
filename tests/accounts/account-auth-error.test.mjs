import test from "node:test";
import assert from "node:assert/strict";
import {
  accountErrorText,
  isAccountReauthenticationError,
} from "../../.test-build/account/capture/account-auth-error.js";

test("account auth errors normalize provider payloads and distinguish connection failures", () => {
  const invalidGrant = { code: " invalid_grant ", error_description: " refresh token expired " };
  assert.equal(accountErrorText(invalidGrant), "invalid_grant: refresh token expired");
  assert.equal(isAccountReauthenticationError(invalidGrant), true);
  assert.equal(isAccountReauthenticationError(new Error("HTTP 503")), false);
  assert.equal(accountErrorText({ status: 429 }), '{"status":429}');
  const circular = { status: 503 };
  circular.self = circular;
  assert.equal(accountErrorText(circular), "[object Object]");
  assert.equal(isAccountReauthenticationError(null), false);
  assert.equal(accountErrorText(17), "17");
});
