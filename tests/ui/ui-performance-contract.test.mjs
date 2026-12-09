import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { readWithCssImports } from "../css-helper.mjs";

const read = (path) => {
  const content = readWithCssImports(path);
  if (path === "src/components/overlay/OverlayApp.tsx") {
    const cardPath = new URL("../../src/components/overlay/OverlayCard.tsx", import.meta.url);
    return content + (fs.existsSync(cardPath) ? fs.readFileSync(cardPath, "utf8") : "");
  }
  return content;
};

test("overlay publication uses the in-memory tracked list instead of repeated storage reads", () => {
  const hook = read("src/hooks/app/tracking/useAppUsageAndOverlay.ts");
  const publish = hook.match(/const publishOverlayUpdate = useCallback\([\s\S]*?^  useEffect\(/m);
  assert.ok(publish);
  assert.match(publish[0], /const primary = trackedListRef\.current\[0\]/);
  assert.match(publish[0], /const savedTrackedProvider = primary\.provider/);
  assert.match(publish[0], /let savedTrackedAccountId = primary\.id/);
  assert.doesNotMatch(
    publish[0],
    /localStorage\.getItem\(OVERLAY_TRACKED_(?:PROVIDER|ACCOUNT_ID)_KEY\)/,
  );
});

test("overlay tracking initializes from migrated storage and synchronizes React tracking state", () => {
  const identity = read("src/hooks/app/tracking/useTrackedIdentitySync.ts");
  const tracked = read("src/utils/common/accounts/tracked-accounts.ts");
  const builder = read("src/utils/common/overlay/overlay-builder.ts");
  assert.match(
    tracked,
    /return Array\.isArray\(parsed\) \? cleanList\(parsed\) : migrateLegacyList\(storage\)/,
  );
  assert.match(identity, /\(\) => loadTrackedList\(\)\[0\]\?\.provider/);
  assert.match(identity, /\(\) => loadTrackedList\(\)\[0\]\?\.id/);
  assert.match(
    builder,
    /savedTrackedProvider === "codex" \|\|\s*\(savedTrackedProvider !== "antigravity" && Boolean\(lastFullStatus\?\.monitoredCodex\)\)/,
  );
  assert.match(
    identity,
    /if \(trackedAccountIdRef\.current !== accountId\) \{\s*trackedAccountIdRef\.current = accountId;\s*setTrackedAccountId\(accountId\)/,
  );
});

test("frequently updated overlay quota bars animate transform rather than layout width", () => {
  const overlayApp = read("src/components/overlay/OverlayApp.tsx");
  const overlayCss = read("src/styles/desktop/overlay.css");
  assert.match(overlayApp, /transform:\s*`scaleX\(/);
  assert.match(overlayCss, /\.overlay-progress-bar\s*\{[\s\S]*?width:\s*100%/);
  assert.match(overlayCss, /\.overlay-progress-bar\s*\{[\s\S]*?transform-origin:\s*left center/);
  assert.doesNotMatch(overlayCss, /\.overlay-progress-bar\s*\{[\s\S]*?transition:\s*width/);
});
