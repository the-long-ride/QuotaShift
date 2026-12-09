import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const header = fs.readFileSync("src/components/common/header/Header.tsx", "utf8");
const modal = fs.readFileSync("src/components/common/dialogs/ImportFileModal.tsx", "utf8");
const settings = fs.readFileSync("src/components/common/settings/SettingsModal.tsx", "utf8");
const config = JSON.parse(fs.readFileSync("src-tauri/tauri.conf.json", "utf8"));

test("both Settings import actions open the same modal before calling the existing import handler", () => {
  assert.match(header, /onImportBackup=\{\(\) => setImportKind\("backup"\)\}/);
  assert.match(header, /setImportKind\("credentials"\)/);
  assert.match(header, /<ImportFileModal/);
  assert.ok(header.includes('importKind === "credentials" ? onImportCredentials : onImportBackup'));
  assert.doesNotMatch(header, /FileReader|fileInputRef/);
  assert.ok(settings.includes('dialog.import-file-modal[open]'));
});

test("native picker and file drops share validation, and only Continue reads the file", () => {
  assert.ok(modal.includes('accept=".json,.enc"'));
  assert.ok(modal.includes("input.current?.click()"));
  assert.ok(modal.includes("selectFiles(event.dataTransfer.files)"));
  assert.ok(modal.includes("selectFiles(files)"));
  assert.ok(modal.includes("importSelectionError(selected)"));
  assert.ok(modal.includes("await readEncryptedImportFile(file)"));
  assert.ok(modal.includes("disabled={!file || reading}"));
  assert.ok(modal.includes("if (!active.current) return"));
  assert.ok(modal.includes("node.showModal()"));
  assert.ok(modal.includes("<Tooltip scope={dialog} />"));
});

test("only the main webview enables HTML file drops and outside file drops cannot navigate", () => {
  assert.equal(config.app.windows.find((window) => window.label === "main").dragDropEnabled, false);
  assert.ok(
    config.app.windows.filter((window) => window.label !== "main").every(
      (window) => window.dragDropEnabled !== false,
    ),
  );
  assert.ok(header.includes('window.addEventListener("drop", preventFileNavigation, true)'));
  assert.ok(header.includes('window.removeEventListener("drop", preventFileNavigation, true)'));
});
