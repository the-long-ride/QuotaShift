import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";

import { extractAntigravitySessionAccount } from "../../.test-build/antigravity/current-local-session.js";

const PYTHON_COMMAND = process.platform === "win32" ? "python" : "python3";
const readCredSource = readFileSync(
  new URL("../../src-tauri/src/python/read_cred_mgr.py", import.meta.url),
  "utf8",
);
const writeCredSource = readFileSync(
  new URL("../../src-tauri/src/python/write_cred_mgr.py", import.meta.url),
  "utf8",
);
const deleteCredSource = readFileSync(
  new URL("../../src-tauri/src/python/delete_cred.py", import.meta.url),
  "utf8",
);

function runReadHelper(expr, payload) {
  const harness = `import json, sys
ns = {"__name__": "reader_under_test"}
exec(compile(sys.argv[1], "read_cred_mgr.py", "exec"), ns)
args = json.loads(sys.stdin.read())
print(json.dumps(${expr}))`;
  const result = spawnSync(PYTHON_COMMAND, ["-c", harness, readCredSource], {
    input: JSON.stringify(payload),
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function mergeCred(existing, input) {
  const harness = `import datetime, json, sys
ns = {"__name__": "writer_under_test"}
exec(compile(sys.argv[1], "write_cred_mgr.py", "exec"), ns)
args = json.loads(sys.stdin.read())
now = datetime.datetime(2026, 12, 13, tzinfo=datetime.timezone.utc)
print(json.dumps(ns["merge_credential"](
    args["existing"],
    args["token"],
    args.get("refresh"),
    args.get("id_token"),
    args.get("email"),
    now,
    auth_method=args.get("auth_method"),
    unified=args.get("unified", False),
)))`;
  const result = spawnSync(PYTHON_COMMAND, ["-c", harness, writeCredSource], {
    input: JSON.stringify({ existing, ...input }),
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test("read_cred_mgr selects unified target when unified session flag is active", () => {
  assert.deepEqual(
    runReadHelper('ns["select_targets"](args["active"], args["all"])', { active: true, all: false }),
    ["gemini:antigravity-unified"],
  );
  assert.deepEqual(
    runReadHelper('ns["select_targets"](args["active"], args["all"])', { active: false, all: false }),
    ["gemini:antigravity"],
  );
  assert.deepEqual(
    runReadHelper('ns["select_targets"](args["active"], args["all"])', { active: true, all: true }),
    ["gemini:antigravity-unified", "gemini:antigravity"],
  );
});

test("read_cred_mgr extracts id_token_email fallback and unified flag without id_token", () => {
  const blob = JSON.stringify({
    auth_method: "consumer",
    unified: true,
    id_token_email: "unified-user@example.test",
    token: {
      access_token: "access-123",
      refresh_token: "refresh-123",
    },
  });
  const parsed = runReadHelper(
    'ns["parse_cred_blob"](args["blob"].encode("utf-8"), 0, args["unified"])',
    { blob, unified: true },
  );
  assert.equal(parsed["antigravityUnifiedStateSync.oauthToken"], "access-123");
  assert.equal(parsed["antigravity.refreshToken"], "refresh-123");
  assert.equal(parsed["antigravity.authMethod"], "consumer");
  assert.equal(parsed["antigravity.unified"], true);
  assert.deepEqual(
    JSON.parse(parsed["antigravityUnifiedStateSync.userStatus"]),
    { userInfo: { email: "unified-user@example.test" } },
  );
});

test("write_cred_mgr sets and clears unified flag while cleaning the opposite target", () => {
  const unified = mergeCred(
    { auth_method: "consumer", token: {}, writer_id: "writer-keep" },
    {
      token: "new-access",
      refresh: "new-refresh",
      email: "unified@example.test",
      auth_method: "consumer",
      unified: true,
    },
  );
  assert.equal(unified.unified, true);
  assert.equal(unified.writer_id, "writer-keep");
  assert.equal(unified.id_token_email, "unified@example.test");

  const downgraded = mergeCred(unified, {
    token: "legacy-access",
    email: "legacy@example.test",
    unified: false,
  });
  assert.equal(downgraded.unified, undefined);
  assert.equal(downgraded.id_token_email, "legacy@example.test");

  assert.match(writeCredSource, /UNIFIED_TARGET\s*=\s*"gemini:antigravity-unified"/);
  assert.match(writeCredSource, /for target in \(active_target, stale_target\):/);
  assert.match(deleteCredSource, /gemini:antigravity-unified/);
});

test("extractAntigravitySessionAccount preserves unified flag only when provided", () => {
  const unifiedAccount = extractAntigravitySessionAccount({
    "antigravityUnifiedStateSync.oauthToken": "acc-u",
    "antigravity.unified": true,
    "antigravityUnifiedStateSync.userStatus": JSON.stringify({
      userInfo: { email: "unified@example.test" },
    }),
  });
  assert.equal(unifiedAccount?.unified, true);

  const legacyAccount = extractAntigravitySessionAccount({
    "antigravityUnifiedStateSync.oauthToken": "acc-l",
  });
  assert.equal("unified" in (legacyAccount ?? {}), false);
});
