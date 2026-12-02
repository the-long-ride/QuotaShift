import test from "node:test";
import assert from "node:assert/strict";
import {
  createTauriSecureStorageBackend,
  isSensitiveStorageKey,
  readString,
  toError,
} from "../../.test-build/auth/secure-storage-types.js";

test("secure storage backend delegates fixture operations to native IPC", async (t) => {
  const prior = globalThis.window;
  t.after(() => {
    if (prior === undefined) delete globalThis.window;
    else globalThis.window = prior;
  });
  const calls = [];
  globalThis.window = {
    __TAURI_INTERNALS__: {
      invoke: async (command, args) => {
        calls.push([command, args]);
        if (command === "secure_storage_load") return { fixture: "placeholder" };
      },
    },
  };
  const storage = createTauriSecureStorageBackend();
  assert.deepEqual(await storage.load(), { fixture: "placeholder" });
  await storage.set("fixture", "value");
  await storage.delete("fixture");
  assert.deepEqual(calls, [
    ["secure_storage_load", {}],
    ["secure_storage_set", { key: "fixture", value: "value" }],
    ["secure_storage_delete", { key: "fixture" }],
  ]);
});

test("secure storage helpers recognize protected keys and normalize errors", () => {
  assert.equal(isSensitiveStorageKey("antigravity-accounts-list"), true);
  assert.equal(isSensitiveStorageKey("antigravity-fixture-accounts"), true);
  assert.equal(isSensitiveStorageKey("antigravity-theme"), false);
  assert.equal(isSensitiveStorageKey("other-fixture-accounts"), false);
  const error = new Error("fixture");
  assert.equal(toError(error), error);
  assert.equal(toError("blocked").message, "blocked");
  assert.equal(readString(""), "");
  assert.equal(readString(null), undefined);
});
