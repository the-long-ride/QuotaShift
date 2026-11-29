import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const installer = readFileSync("src-tauri/installer.nsi", "utf8");

test("installer creates desktop shortcut checkbox unchecked by default below autostart", () => {
  assert.match(
    installer,
    /Function FinishShow[\s\S]*?\${NSD_CreateCheckbox} 120u 130u 195u 10u "\$\(createDesktop\)"[\s\S]*?Pop \$DesktopShortcutCheckbox/,
    "Desktop shortcut checkbox must be created at 130u below the MUI showreadme slot",
  );
  assert.doesNotMatch(
    installer,
    /SendMessage \$DesktopShortcutCheckbox \${BM_SETCHECK} \${BST_CHECKED}/,
    "Desktop shortcut checkbox must stay unchecked by default",
  );
  assert.match(
    installer,
    /Function FinishLeave[\s\S]*?\${NSD_GetState} \$DesktopShortcutCheckbox \$DesktopShortcutCheckboxState[\s\S]*?Call CreateOrUpdateDesktopShortcut/,
    "FinishLeave must create desktop shortcut when checked",
  );
});

test("installer creates autostart on device start up checkbox checked by default above desktop shortcut", () => {
  assert.match(
    installer,
    /!define MUI_FINISHPAGE_SHOWREADME\s+!define MUI_FINISHPAGE_SHOWREADME_TEXT "\$\(autoStartAtLogin\)"/,
    "Autostart checkbox must use MUI_FINISHPAGE_SHOWREADME at row 2 above desktop shortcut",
  );
  assert.doesNotMatch(
    installer,
    /!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED/,
    "Autostart checkbox must be checked by default",
  );
  assert.match(
    installer,
    /!define MUI_FINISHPAGE_SHOWREADME_FUNCTION EnableAutoStart/,
    "Autostart function must be hooked to MUI_FINISHPAGE_SHOWREADME_FUNCTION",
  );
  assert.match(
    installer,
    /!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishShow/,
    "Finish page must register FinishShow callback",
  );
  assert.match(
    installer,
    /!define MUI_PAGE_CUSTOMFUNCTION_LEAVE FinishLeave/,
    "Finish page must register FinishLeave callback",
  );
  assert.match(
    installer,
    /Function FinishShow[\s\S]*?SendMessage \$mui\.FinishPage\.ShowReadme \${BM_SETCHECK} \${BST_CHECKED}/,
    "FinishShow must keep autostart checked by default when not previously disabled",
  );
  assert.match(
    installer,
    /Function FinishLeave[\s\S]*?\$0 != \${BST_CHECKED}[\s\S]*?Call DisableAutoStart/,
    "FinishLeave must disable autostart when the checkbox is unchecked",
  );
  assert.doesNotMatch(
    installer.match(/Function FinishLeave[\s\S]*?FunctionEnd/)[0],
    /Call EnableAutoStart/,
    "EnableAutoStart must run once, via MUI_FINISHPAGE_SHOWREADME_FUNCTION only",
  );
  assert.match(
    installer,
    /LangString autoStartAtLogin \${LANG_ENGLISH} "Start \${PRODUCTNAME} when device starts up"/,
    "Autostart label must be a LangString",
  );
});

test("installer implements EnableAutoStart and DisableAutoStart with registry Run key", () => {
  assert.match(
    installer,
    /Function EnableAutoStart[\s\S]*?WriteRegStr SHCTX "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "\${PRODUCTNAME}"/,
    "EnableAutoStart must write app executable to Windows Run key",
  );
  assert.match(
    installer,
    /Function DisableAutoStart[\s\S]*?DeleteRegValue SHCTX "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "\${PRODUCTNAME}"/,
    "DisableAutoStart must remove entry from Windows Run key",
  );
});

test("installer cleans up autostart entry during uninstallation", () => {
  assert.match(
    installer,
    /DeleteRegValue HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "\${PRODUCTNAME}"/,
    "Uninstaller must clean up HKCU autostart Run entry",
  );
  assert.match(
    installer,
    /DeleteRegValue HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "\${PRODUCTNAME}"/,
    "Uninstaller must clean up HKLM autostart Run entry",
  );
});
