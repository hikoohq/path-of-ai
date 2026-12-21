import type {
  AdapterCapabilitySummary,
  HarnessAccountSummary,
  UnifiedQuotaSnapshot,
} from "@hikoo-core/ai-law-contracts";
import {
  hasVisibleQuota,
  isSnapshotAutoRefreshSkippable,
  resolveAutoRefreshResetsAt,
  resolveHarnessAutoRefreshTier,
  type AutoQuotaRefreshTarget,
} from "@hikoo-core/ai-weaver-ui/react";

/**
 * Classifies visible account-pool quota cards while excluding auth/unsupported errors
 * from the "accounts with quota" count (#19).
 */
export function summarizeQuotaBandAccounts(
  accounts: readonly HarnessAccountSummary[],
  nowMs = Date.now(),
): {
  visible: HarnessAccountSummary[];
  validQuotaCount: number;
  authErrorCount: number;
} {
  const visible: HarnessAccountSummary[] = [];
  let validQuotaCount = 0;
  let authErrorCount = 0;
  for (const acc of accounts) {
    if (!hasVisibleQuota(acc.quota, nowMs)) continue;
    if (acc.quota.state === "unsupported") continue;
    visible.push(acc);
    if (acc.quota.errorKind === "auth") {
      authErrorCount += 1;
    } else {
      validQuotaCount += 1;
    }
  }
  return { visible, validQuotaCount, authErrorCount };
}

/**
 * Picks the honest notice for a quota refresh that yielded no fresh snapshot:
 * only mention the retained cache when the account actually had one.
 */
export function accountQuotaRefreshNoticeKey(hadCachedQuota: boolean): "path.quota.refreshFallback" | "path.quota.refreshNoCache" {
  return hadCachedQuota ? "path.quota.refreshFallback" : "path.quota.refreshNoCache";
}

export function buildPathAutoQuotaTargets(input: {
  accounts: readonly HarnessAccountSummary[];
  harnesses?: readonly { id: string; targetId: string; nativeExtensions?: boolean }[];
  harnessQuotasById: ReadonlyMap<string, UnifiedQuotaSnapshot>;
  adapterCapabilities?: Record<string, AdapterCapabilitySummary>;
  refreshAccount: (accountId: string) => Promise<string | null>;
  refreshHarness: (harnessId: string) => Promise<string | null>;
}): AutoQuotaRefreshTarget[] {
  const targets: AutoQuotaRefreshTarget[] = [];

  for (const acc of input.accounts) {
    if (acc.enabled === false || acc.lastAuthState === "logged-out") continue;
    if (isSnapshotAutoRefreshSkippable(acc.quota)) continue;
    const tier = resolveHarnessAutoRefreshTier(input.adapterCapabilities?.[acc.targetId]);
    if (!tier) continue;
    targets.push({
      key: `account:${acc.id}`,
      tier,
      checkedAt: acc.quota?.checkedAt ?? null,
      resetsAt: resolveAutoRefreshResetsAt(acc.quota),
      refresh: () => input.refreshAccount(acc.id),
    });
  }

  for (const harness of input.harnesses ?? []) {
    const quota = input.harnessQuotasById.get(harness.id) ?? null;
    if (isSnapshotAutoRefreshSkippable(quota)) continue;
    const tier = resolveHarnessAutoRefreshTier(input.adapterCapabilities?.[harness.targetId]);
    if (!tier) continue;
    targets.push({
      key: `harness:${harness.id}`,
      tier,
      checkedAt: quota?.checkedAt ?? null,
      resetsAt: resolveAutoRefreshResetsAt(quota),
      refresh: () => input.refreshHarness(harness.id),
    });
  }

  return targets;
}
