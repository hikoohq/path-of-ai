import * as assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { HarnessAccountSummary } from "@hikoo-core/ai-law-contracts";
import {
  resolveHarnessProbeStatus,
  resolveRequestedDerivedSubTab,
} from "@hikoo-core/ai-weaver-ui/react";
import { normalizeBaseSubTab, normalizeDerivedSubTab } from "./focus-routing.js";
import { summarizeQuotaBandAccounts } from "./quota-auto-refresh.js";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

describe("path-of-ai quota display and identity navigation", () => {
  it("#19: summarizeQuotaBandAccounts excludes auth and unsupported errors from validQuotaCount while retaining auth cards for action", () => {
    const now = Date.parse("2026-12-21T07:00:00.000Z");
    const accounts = [
      {
        id: "acc-ok",
        targetId: "codex-cli",
        label: "Healthy",
        enabled: true,
        order: 0,
        lastAuthState: "logged-in",
        usedBy: [],
        quota: {
          scope: "account",
          scopeId: "acc-ok",
          state: "ok",
          remaining: 80,
          source: "online-probe",
          checkedAt: "2026-12-21T06:59:00.000Z",
          windows: [],
        },
      },
      {
        id: "acc-auth",
        targetId: "codex-cli",
        label: "Expired",
        enabled: true,
        order: 1,
        lastAuthState: "logged-out",
        usedBy: [],
        quota: {
          scope: "account",
          scopeId: "acc-auth",
          state: "unknown",
          source: "online-probe",
          checkedAt: "2026-12-21T06:59:00.000Z",
          errorKind: "auth",
          message: "Token expired",
          windows: [],
        },
      },
      {
        id: "acc-unsupported",
        targetId: "other-cli",
        label: "Unsupported",
        enabled: true,
        order: 2,
        lastAuthState: "logged-in",
        usedBy: [],
        quota: {
          scope: "account",
          scopeId: "acc-unsupported",
          state: "unsupported",
          source: "online-probe",
          checkedAt: "2026-12-21T06:59:00.000Z",
          windows: [],
        },
      },
    ] as unknown as HarnessAccountSummary[];

    const summary = summarizeQuotaBandAccounts(accounts, now);
    assert.deepEqual(summary.visible.map((a) => a.id), ["acc-ok", "acc-auth"]);
    assert.equal(summary.validQuotaCount, 1);
    assert.equal(summary.authErrorCount, 1);

    const authOnly = summarizeQuotaBandAccounts([accounts[1]!], now);
    assert.equal(authOnly.validQuotaCount, 0);
    assert.equal(authOnly.authErrorCount, 1);
  });

  it("maps identity sub-tab links and reports failed harness probes", () => {
    assert.equal(normalizeDerivedSubTab("tools"), "toolsPrompt");
    assert.equal(normalizeDerivedSubTab("toolsPrompt"), "toolsPrompt");
    assert.equal(normalizeDerivedSubTab("launch"), "launch");
    assert.equal(normalizeDerivedSubTab("unknown"), undefined);
    assert.equal(normalizeBaseSubTab("overview"), "install");
    assert.equal(normalizeBaseSubTab("accounts"), "accounts");
    assert.equal(resolveRequestedDerivedSubTab({ tab: "tools" }), "toolsPrompt");

    const probeFailed = resolveHarnessProbeStatus({
      harness: { id: "broken-cli", name: "Broken CLI", targetId: "codex-cli", available: false, granted: true },
      effectiveCapabilities: { openTui: false, openDesktop: true },
    });
    assert.equal(probeFailed.probeFailed, true);
    assert.equal(probeFailed.isDesktopEngine, false);
  });

  it("v0.1.6: routes embedded CLI launch to written-chat cli-groups with cwd while keeping standalone cli-workbench tab", () => {
    const src = readFileSync(resolve(REPO_ROOT, "ui/src/IdentityApp.tsx"), "utf8");
    const idx = src.indexOf("const handleIdentityLaunched = useCallback");
    assert.ok(idx >= 0);
    const block = src.slice(idx, idx + 1100);
    assert.match(block, /pageId:\s*"written-chat"/);
    assert.match(block, /tab:\s*"cli-groups"/);
    assert.match(block, /result\.cwd/);
    assert.doesNotMatch(block, /pageId:\s*"cli-workbench"/);
    assert.match(block, /surface === "standalone"/);
    assert.match(block, /setTab\("cli-workbench"\)/);
    assert.match(src, /<CliWorkbench[\s\S]*surface="standalone"/);
  });
});
