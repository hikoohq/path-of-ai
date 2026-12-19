import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  AdapterCapabilitySummary,
  HarnessAccountSummary,
  UnifiedQuotaSnapshot,
} from "@hikoo-core/ai-law-contracts";
import { createAutoQuotaScheduler } from "@hikoo-core/ai-weaver-ui/react";
import { accountQuotaRefreshNoticeKey, buildPathAutoQuotaTargets } from "./quota-auto-refresh.js";

function makeAccount(overrides: Partial<HarnessAccountSummary>): HarnessAccountSummary {
  return {
    id: "acc-1",
    targetId: "codex-cli",
    label: "Work",
    rank: 0,
    enabled: true,
    usedBy: [],
    lastAuthState: "logged-in",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Path of AI quota auto-refresh targets & scheduling behavior", () => {
  it("builds tiered account and harness targets while skipping ineligible and skippable entries", async () => {
    const refreshedAccounts: string[] = [];
    const refreshedHarnesses: string[] = [];

    const capabilities: Record<string, AdapterCapabilitySummary> = {
      "codex-cli": { modelOverride: true, supportedModelProtocols: [], quotaMode: "offline", supportsOfflineQuota: true },
      "gemini-cli": { modelOverride: true, supportedModelProtocols: [], quotaMode: "manual-online", supportsOfflineQuota: true },
      "cursor-cli": { modelOverride: false, supportedModelProtocols: [], quotaMode: "offline", supportsOfflineQuota: false },
    };

    const accounts: HarnessAccountSummary[] = [
      makeAccount({
        id: "acc-codex",
        targetId: "codex-cli",
        quota: {
          scope: "account",
          scopeId: "acc-codex",
          state: "ok",
          source: "adapter-query",
          checkedAt: "2026-12-16T00:00:00.000Z",
        },
      }),
      makeAccount({
        id: "acc-gemini",
        targetId: "gemini-cli",
        quota: {
          scope: "account",
          scopeId: "acc-gemini",
          state: "exhausted",
          source: "adapter-query",
          checkedAt: "2026-12-16T00:00:00.000Z",
          resetsAt: "2026-12-16T00:03:00.000Z",
        },
      }),
      makeAccount({ id: "acc-disabled", targetId: "codex-cli", enabled: false }),
      makeAccount({ id: "acc-logged-out", targetId: "codex-cli", lastAuthState: "logged-out" }),
      makeAccount({ id: "acc-no-offline", targetId: "cursor-cli" }),
      makeAccount({
        id: "acc-auth-err",
        targetId: "codex-cli",
        quota: {
          scope: "account",
          scopeId: "acc-auth-err",
          state: "unknown",
          errorKind: "auth",
          source: "adapter-query",
          checkedAt: "2026-12-16T00:00:00.000Z",
        },
      }),
      makeAccount({
        id: "acc-unsupported",
        targetId: "codex-cli",
        quota: {
          scope: "account",
          scopeId: "acc-unsupported",
          state: "unsupported",
          source: "adapter-query",
          checkedAt: "2026-12-16T00:00:00.000Z",
        },
      }),
    ];

    const harnessQuotasById = new Map<string, UnifiedQuotaSnapshot>([
      [
        "h-retired",
        {
          scope: "harness",
          scopeId: "h-retired",
          state: "unknown",
          errorKind: "retired",
          source: "adapter-query",
          checkedAt: "2026-12-16T00:00:00.000Z",
        },
      ],
    ]);

    const targets = buildPathAutoQuotaTargets({
      accounts,
      harnesses: [
        { id: "h-codex", targetId: "codex-cli" },
        { id: "h-gemini", targetId: "gemini-cli" },
        { id: "h-cursor", targetId: "cursor-cli" },
        { id: "h-retired", targetId: "codex-cli" },
      ],
      harnessQuotasById,
      adapterCapabilities: capabilities,
      refreshAccount: async (id) => {
        refreshedAccounts.push(id);
        return "2026-12-16T00:05:00.000Z";
      },
      refreshHarness: async (id) => {
        refreshedHarnesses.push(id);
        return "2026-12-16T00:05:00.000Z";
      },
    });

    assert.deepEqual(
      targets.map((t) => ({ key: t.key, tier: t.tier, resetsAt: t.resetsAt })),
      [
        { key: "account:acc-codex", tier: "offline", resetsAt: null },
        { key: "account:acc-gemini", tier: "online", resetsAt: "2026-12-16T00:03:00.000Z" },
        { key: "harness:h-codex", tier: "offline", resetsAt: null },
        { key: "harness:h-gemini", tier: "online", resetsAt: null },
      ],
    );

    // Verify end-to-end tiered scheduling behavior with deterministic clock
    let nowMs = Date.parse("2026-12-16T00:00:30.000Z");
    let nextId = 1;
    const timers = new Map<number, { at: number; fn: () => void }>();
    const scheduler = createAutoQuotaScheduler({
      now: () => nowMs,
      setTimer: (fn, ms) => {
        const id = nextId++;
        timers.set(id, { at: nowMs + Math.max(0, ms), fn });
        return id as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimer: (id) => { timers.delete(id as unknown as number); },
    });
    const advance = async (ms: number) => {
      const end = nowMs + ms;
      while (true) {
        let pick: { id: number; at: number; fn: () => void } | null = null;
        for (const [id, t] of timers) {
          if (t.at <= end && (!pick || t.at < pick.at)) pick = { id, ...t };
        }
        if (!pick) break;
        timers.delete(pick.id);
        nowMs = Math.max(nowMs, pick.at);
        pick.fn();
        for (let i = 0; i < 6; i += 1) await Promise.resolve();
      }
      nowMs = end;
    };

    scheduler.setTargets(targets);
    scheduler.setActive(true);
    // Uncached harnesses fire asynchronously right away; cached acc-codex (30s old) waits 30s.
    await advance(0);
    assert.deepEqual(refreshedHarnesses, ["h-codex", "h-gemini"]);
    assert.deepEqual(refreshedAccounts, []);

    await advance(30_000);
    assert.deepEqual(refreshedAccounts, ["acc-codex"]);
    scheduler.dispose();
  });

  it("picks the no-cache notice only when the account never had a cached quota snapshot", () => {
    assert.equal(accountQuotaRefreshNoticeKey(false), "path.quota.refreshNoCache");
    assert.equal(accountQuotaRefreshNoticeKey(true), "path.quota.refreshFallback");
  });
});
