import test from "node:test";
import assert from "node:assert/strict";
import {
  importSelectionError,
  readEncryptedImportFile,
} from "../../.test-build/common/backup/import-file.js";

const file = (name, size = 32) => ({ name, size });

test("selection accepts one nonempty JSON or ENC file and rejects other drops", () => {
  for (const name of ["backup.json", "credentials.enc", "EXPORT.JSON", "backup.ENC"]) {
    assert.equal(importSelectionError([file(name)]), null);
  }
  assert.match(importSelectionError([]), /exactly one/);
  assert.match(importSelectionError([file("a.json"), file("b.enc")]), /exactly one/);
  assert.match(importSelectionError([file("a.txt")]), /\.json or \.enc/);
  assert.match(importSelectionError([file("a.json", 0)]), /empty/);
});

test("encrypted outer envelope is passed unchanged to the existing passphrase flow", async () => {
  const content = '{"salt":"salt","iv":"iv","data":"ciphertext"}';
  assert.equal(await readEncryptedImportFile({ text: async () => content }), content);
});

test("unreadable, malformed, plaintext and incomplete backups are rejected before decryption", async () => {
  for (const content of [
    "",
    "{",
    "null",
    "[]",
    '"plaintext"',
    '{"accounts":[]}',
    '{"salt":"salt","iv":"iv"}',
    '{"salt":"salt","iv":"iv","data":1}',
    '{"salt":"","iv":"iv","data":"ciphertext"}',
  ]) {
    await assert.rejects(
      readEncryptedImportFile({ text: async () => content }),
      /not an encrypted QuotaShift backup/,
    );
  }
  await assert.rejects(
    readEncryptedImportFile({
      text: async () => {
        throw new Error("private source path");
      },
    }),
    /^Error: Could not read the selected file\. Choose it again\.$/,
  );
});
