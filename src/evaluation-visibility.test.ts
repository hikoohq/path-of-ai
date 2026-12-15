import * as assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { buildIdentityMoreActions } from "./identity-actions.js";

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));

describe("Path of AI identity more actions evaluation gating", () => {
  it("hides evaluate while preserving publish in coming-soon, and restores evaluate when enabled", () => {
    const evalCalls: string[] = [];
    const publishCalls: string[] = [];
    const base = {
      item: { default: false, ref: { identity: "coder-1" } },
      surface: "embedded",
      hasBridge: true,
      evaluateLabel: "评测",
      publishLabel: "发布到市场",
      onEvaluate: () => evalCalls.push("evaluate"),
      onPublish: () => publishCalls.push("publish"),
    };

    const comingSoonActions = buildIdentityMoreActions(base);
    assert.deepEqual(comingSoonActions.map((a) => a.id), ["publish"]);
    comingSoonActions[0]!.onSelect();
    assert.deepEqual(publishCalls, ["publish"]);
    assert.deepEqual(evalCalls, []);

    assert.deepEqual(
      buildIdentityMoreActions({ ...base, evaluationMode: "coming-soon" }).map((a) => a.id),
      ["publish"],
    );

    const enabledActions = buildIdentityMoreActions({ ...base, evaluationMode: "enabled" });
    assert.deepEqual(enabledActions.map((a) => a.id), ["evaluate", "publish"]);
    enabledActions[0]!.onSelect();
    assert.deepEqual(evalCalls, ["evaluate"]);

    assert.deepEqual(
      buildIdentityMoreActions({
        ...base,
        item: { default: true, ref: { identity: "coder-1" } },
        evaluationMode: "enabled",
      }),
      [],
    );

    const appSrc = readFileSync(join(repoRoot, "ui", "src", "IdentityApp.tsx"), "utf8");
    assert.equal(appSrc.includes("buildIdentityMoreActions"), true);
    assert.equal(appSrc.includes("!isEvaluationFeatureEnabled()"), true);
  });
});
