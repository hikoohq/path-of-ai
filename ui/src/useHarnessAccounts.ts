import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CORE_QUOTA_CHANGED_EVENT,
  HARNESS_ACCOUNTS_CHANGED_EVENT,
  type HarnessAccountAuthStatusResult,
  type HarnessAccountsChangedEvent,
  type HarnessAccountsListResult,
  type HarnessAccountSummary,
  type QuotaChangedEvent,
  type QuotaListResult,
  type UnifiedQuotaSnapshot,
} from "@hikoo-core/ai-law-contracts";
import {
  createQuotaOverlayTracker,
  formatAccountError,
  formatAccountStatusRefresh,
  mergeQuotaOverlayList,
  recordQuotaOverlay,
  resolveFreshQuota,
  useUiBridge,
  useUiEvent,
} from "@hikoo-core/ai-weaver-ui/react";

export interface HarnessAccountsController {
  accounts: readonly HarnessAccountSummary[];
  accountsById: ReadonlyMap<string, HarnessAccountSummary>;
  harnessQuotasById: ReadonlyMap<string, UnifiedQuotaSnapshot>;
  loading: boolean;
  checkingId: string | null;
  reload: () => Promise<void>;
  refreshStatus: (accountId: string, harnessId?: string) => Promise<HarnessAccountAuthStatusResult | null>;
}

export function useHarnessAccounts(
  setStatus: (text: string, isError?: boolean) => void,
): HarnessAccountsController {
  const bridge = useUiBridge();
  const [accounts, setAccounts] = useState<HarnessAccountSummary[]>([]);
  const [harnessQuotas, setHarnessQuotas] = useState<UnifiedQuotaSnapshot[]>([]);
  const [loading, setLoading] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const loadSeqRef = useRef(0);
  const quotaOverlayRef = useRef(createQuotaOverlayTracker());
  const checkingRef = useRef<string | null>(null);

  const reload = useCallback(async () => {
    if (!bridge) return;
    const seq = ++loadSeqRef.current;
    const quotaSinceSeq = quotaOverlayRef.current.seq;
    setLoading(true);
    try {
      // Strictly reads cached account registry + cached harness quota store (P-1a: 0 CLI spawns, 0 polling).
      const [accountsRes, quotaRes] = await Promise.allSettled([
        bridge.invoke<HarnessAccountsListResult>("harnessAccounts.list", {}),
        bridge.invoke<QuotaListResult>("quota.list", { scope: "harness" }),
      ]);
      if (seq !== loadSeqRef.current) return;
      if (accountsRes.status === "fulfilled") {
        setAccounts(
          (accountsRes.value?.accounts ?? []).map((acc) => ({
            ...acc,
            quota: resolveFreshQuota(quotaOverlayRef.current, quotaSinceSeq, "account", acc.id, acc.quota ?? null),
          })),
        );
      }
      if (quotaRes.status === "fulfilled") {
        setHarnessQuotas(
          mergeQuotaOverlayList(quotaRes.value?.items ?? [], quotaOverlayRef.current, quotaSinceSeq, "harness"),
        );
      }
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [bridge]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useUiEvent<HarnessAccountsChangedEvent>(HARNESS_ACCOUNTS_CHANGED_EVENT, () => {
    void reload();
  });

  useUiEvent<{ kind?: string }>("opendata.changed", (payload) => {
    if (payload?.kind && payload.kind !== "identity" && payload.kind !== "harness") return;
    void reload();
  });

  useUiEvent("throne.reconnected", () => {
    void reload();
  });

  useUiEvent<QuotaChangedEvent>(CORE_QUOTA_CHANGED_EVENT, (event) => {
    if (!event || !event.scopeId) return;
    const nextQuota = event.snapshot ?? null;
    if (event.scope === "account") {
      recordQuotaOverlay(quotaOverlayRef.current, "account", event.scopeId, nextQuota);
      setAccounts((prev) =>
        prev.some((acc) => acc.id === event.scopeId)
          ? prev.map((acc) => (acc.id === event.scopeId ? { ...acc, quota: nextQuota } : acc))
          : prev,
      );
      return;
    }
    if (event.scope === "harness") {
      recordQuotaOverlay(quotaOverlayRef.current, "harness", event.scopeId, nextQuota);
      setHarnessQuotas((prev) => {
        if (!nextQuota) return prev.filter((item) => item.scopeId !== event.scopeId);
        const exists = prev.some((item) => item.scopeId === event.scopeId);
        return exists
          ? prev.map((item) => (item.scopeId === event.scopeId ? nextQuota : item))
          : [...prev, nextQuota];
      });
    }
  });

  const refreshStatus = useCallback(
    async (accountId: string, harnessId?: string): Promise<HarnessAccountAuthStatusResult | null> => {
      if (!bridge || checkingRef.current) return null;
      checkingRef.current = accountId;
      setCheckingId(accountId);
      try {
        const res = await bridge.invoke<HarnessAccountAuthStatusResult>("harnessAccounts.auth.status", {
          accountId,
          refresh: true,
          ...(harnessId ? { harnessId } : {}),
        });
        await reload();
        const feedback = formatAccountStatusRefresh(res);
        setStatus(feedback.text, feedback.isError);
        return res;
      } catch (error) {
        setStatus(formatAccountError(error), true);
        return null;
      } finally {
        checkingRef.current = null;
        setCheckingId(null);
      }
    },
    [bridge, reload, setStatus],
  );

  const accountsById = useMemo(() => {
    const map = new Map<string, HarnessAccountSummary>();
    for (const acc of accounts) map.set(acc.id, acc);
    return map;
  }, [accounts]);

  const harnessQuotasById = useMemo(() => {
    const map = new Map<string, UnifiedQuotaSnapshot>();
    for (const item of harnessQuotas) {
      if (item.scope === "harness") map.set(item.scopeId, item);
    }
    return map;
  }, [harnessQuotas]);

  return { accounts, accountsById, harnessQuotasById, loading, checkingId, reload, refreshStatus };
}
