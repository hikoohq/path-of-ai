import * as assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { HarnessAccountSummary } from "@hikoo-core/ai-law-contracts";
import {
  resolveHarnessProbeStatus,
  resolveRequestedDerivedSubTab,
  runIdentityNavigationGuard,
} from "@hikoo-core/ai-weaver-ui/react";
import {
  consumeFocusRequest,
  normalizeBaseSubTab,
  normalizeDerivedSubTab,
  resolveHarnessIdFromManagedAccount,
  resolveIdentityFocusTarget,
} from "./focus-routing.js";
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

  it("V18-33: resolves managed account UUIDs via harnessAccounts.list fallback to the engine accounts sub-tab", () => {
    const uuid = "6f8a3c21-4b92-4e1a-9d07-8a1c3f5b2e10";
    // 1) Matches installed harness by account.targetId
    assert.equal(
      resolveHarnessIdFromManagedAccount({
        targetId: uuid,
        accounts: [{ id: uuid, targetId: "codex-cli" }],
        harnesses: [{ id: "codex-cli-local", targetId: "codex-cli" }],
      }),
      "codex-cli-local",
    );
    // 2) Falls back to account.targetId when harness is not installed in catalog yet
    assert.equal(
      resolveHarnessIdFromManagedAccount({
        targetId: uuid,
        accounts: [{ id: uuid, targetId: "codex-cli" }],
        harnesses: [],
      }),
      "codex-cli",
    );
    // 3) Returns undefined for genuinely missing IDs
    assert.equal(
      resolveHarnessIdFromManagedAccount({
        targetId: "unknown-id",
        accounts: [{ id: uuid, targetId: "codex-cli" }],
        harnesses: [{ id: "codex-cli-local", targetId: "codex-cli" }],
      }),
      undefined,
    );
    // 4) B09: explicit tab="accounts" routes to matching installed engine even when a derived identity shares the same ID
    const sharedIdentities = [
      { default: false, ref: { identity: "codex-cli" }, harnessId: "claude-code-cli" },
      { default: false, ref: { identity: "writer" }, harnessId: "codex-cli" },
    ];
    const sharedHarnesses = [{ id: "codex-cli" }, { id: "claude-code-cli" }];
    assert.deepEqual(
      resolveIdentityFocusTarget({
        targetId: "codex-cli",
        tab: "accounts",
        identities: sharedIdentities,
        harnesses: sharedHarnesses,
      }),
      { kind: "workbench", harnessId: "codex-cli", subTab: "accounts" },
    );
    // Normal derived identity navigation (non-accounts tab) still opens the derived identity
    assert.deepEqual(
      resolveIdentityFocusTarget({
        targetId: "codex-cli",
        tab: "basic",
        identities: sharedIdentities,
        harnesses: sharedHarnesses,
      }),
      { kind: "derived", identityId: "codex-cli", subTab: "basic" },
    );
    // action="login" on a derived identity continues to route to that derived identity's owning harness accounts sub-tab
    assert.deepEqual(
      resolveIdentityFocusTarget({
        targetId: "writer",
        action: "login",
        identities: sharedIdentities,
        harnesses: sharedHarnesses,
      }),
      { kind: "workbench", harnessId: "codex-cli", subTab: "accounts" },
    );
    // Missing target returns null so IdentityApp proceeds to harnessAccounts.list fallback
    assert.equal(
      resolveIdentityFocusTarget({
        targetId: uuid,
        tab: "accounts",
        identities: sharedIdentities,
        harnesses: sharedHarnesses,
      }),
      null,
    );
  });

  it("M-11: guards guide-to-market navigation on unsaved edits and consumes one-shot market requests so Back never replays them", () => {
    let opened = 0;
    let pending: (() => void) | null = null;
    runIdentityNavigationGuard(true, () => { opened += 1; }, (fn) => { pending = fn; });
    assert.equal(opened, 0);
    assert.equal(typeof pending, "function");

    // Cancelling leaves edits intact without opening; clean navigation opens directly.
    pending = null;
    runIdentityNavigationGuard(false, () => { opened += 1; }, () => { throw new Error("unexpected"); });
    assert.equal(opened, 1);

    // One-shot market focus request clears upon consumption (so remount on Back does not re-open Market),
    // while a newer request seq is not cleared by an earlier seq.
    const req1 = { seq: 1, openMarket: true };
    assert.equal(consumeFocusRequest(req1, 1), null);
    const req2 = { seq: 2, openMarket: true };
    assert.equal(consumeFocusRequest(req2, 1), req2);
  });
});
