import test from "node:test";
import assert from "node:assert/strict";

import { completeAccountCapture } from "../../.test-build/account/capture/capture-completion.js";

test("capture confirmation reports plural and singular counts independently", () => {
  const confirmations = [
    [0, 2, "Codex accounts are already present in your account list."],
    [2, 1, "Added 2 Codex accounts to your account list. 1 account was already present."],
    [2, 0, "Added 2 Codex accounts to your account list."],
  ];
  for (const [addedCount, alreadyPresentCount, message] of confirmations) {
    const events = [];
    completeAccountCapture(
      { platformName: "Codex", addedCount, alreadyPresentCount },
      () => events.push("closed"),
      (text) => events.push(text),
    );
    assert.deepEqual(events, ["closed", message]);
  }
});

test("already-present capture closes the modal before showing a success toast", () => {
  const events = [];

  completeAccountCapture(
    { platformName: "Codex", addedCount: 0, alreadyPresentCount: 1 },
    () => events.push({ type: "close" }),
    (message) => events.push({ type: "success-toast", message }),
  );

  assert.deepEqual(events, [
    { type: "close" },
    {
      type: "success-toast",
      message: "Codex account is already present in your account list.",
    },
  ]);
});

test("capture completion reports both new and already-present accounts", () => {
  const messages = [];

  completeAccountCapture(
    { platformName: "Antigravity", addedCount: 1, alreadyPresentCount: 2 },
    () => {},
    (message) => messages.push(message),
  );

  assert.deepEqual(messages, [
    "Added 1 Antigravity account to your account list. 2 accounts were already present.",
  ]);
});
