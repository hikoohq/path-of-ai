import * as assert from "node:assert/strict";
import { test } from "node:test";
import { formatHarnessAccountDisplayLabel, nativeHarnessAccountSubtitle } from "@hikoo-core/ai-weaver-ui/react";
import { isNativeFixedAccount, launchRouteMode } from "./native-account.js";

const NATIVE_ID = "native-codex-cli";

test("isNativeFixedAccount / launchRouteMode treat only a fixed native slot as a native launch route", () => {
  assert.equal(isNativeFixedAccount(NATIVE_ID, "account"), true);
  assert.equal(isNativeFixedAccount("acc-office", "account"), false);
  assert.equal(isNativeFixedAccount("", "native"), false);
  assert.equal(isNativeFixedAccount(NATIVE_ID, "gateway"), false);

  assert.equal(launchRouteMode("account", NATIVE_ID), "native");
  assert.equal(launchRouteMode("account", "acc-office"), "account");
  assert.equal(launchRouteMode("native", ""), "native");
  assert.equal(launchRouteMode("gateway", ""), "gateway");
});

test("shared display helpers localize native slots, reject dirty machine-ID labels, and keep legacy managed rows managed", () => {
  assert.equal(formatHarnessAccountDisplayLabel({ id: NATIVE_ID, isNative: true, label: "本机原生" }), "本机原生");
  // A dirty cached accountLabel equal to the machine ID falls back to the localized subtitle.
  assert.equal(nativeHarnessAccountSubtitle({ id: NATIVE_ID, accountLabel: NATIVE_ID }), "本机 CLI 原生登录态");
  assert.equal(nativeHarnessAccountSubtitle({ id: NATIVE_ID, accountLabel: "dev@example.com" }), "dev@example.com");
  // N1 scheme B: a legacy managed row that happens to use a native-* ID is NOT a built-in slot.
  assert.equal(formatHarnessAccountDisplayLabel({ id: "native-backup", label: "旧托管" }), "旧托管");
});
