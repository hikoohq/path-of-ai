import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CORE_QUOTA_CHANGED_EVENT,
  HARNESS_ACCOUNTS_CHANGED_EVENT,
  type AdapterCapabilitySummary,
  type HarnessAccountAuthStatusResult,
  type HarnessAccountsChangedEvent,
  type HarnessAccountsListResult,
  type HarnessAccountSummary,
  type QuotaChangedEvent,
  type QuotaGetResult,
  type QuotaListResult,
  type UnifiedQuotaSnapshot,
} from "@hikoo-core/ai-law-contracts";
import {
  createQuotaOverlayTracker,
  formatAccountError,
  formatAccountStatusRefresh,
  isFreshValidQuotaSnapshot,
  mergeQuotaOverlayList,
  recordQuotaOverlay,
  resolveFreshQuota,
  useAutoQuotaRefresh,
  usePaperToast,
  useUiBridge,
  useUiEvent,
} from "@hikoo-core/ai-weaver-ui/react";
import { pt } from "./i18n.js";
import { accountQuotaRefreshNoticeKey, buildPathAutoQuotaTargets } from "../../src/quota-auto-refresh.js";

export interface UseHarnessAccountsOptions {
  active?: boolean;
  harnesses?: readonly { id: string; targetId: string }[];
  adapterCapabilities?: Record<string, AdapterCapabilitySummary>;
}

export interface HarnessAccountsController {
  accounts: readonly HarnessAccountSummary[];
  accountsById: ReadonlyMap<string, HarnessAccountSummary>;
  harnessQuotasById: ReadonlyMap<string, UnifiedQuotaSnapshot>;
  loading: boolean;
  checkingId: string | null;
  refreshingQuotaId: string | null;
  reload: () => Promise<void>;
  refreshStatus: (accountId: string, harnessId?: string) => Promise<HarnessAccountAuthStatusResult | null>;
  refreshAccountQuota: (accountId: string) => Promise<UnifiedQuotaSnapshot | null>;
}

export function useHarnessAccounts(
  setStatus: (text: string, isError?: boolean) => void,
  options: UseHarnessAccountsOptions = {},
): HarnessAccountsController {
  const { active = false, harnesses, adapterCapabilities } = options;
  const bridge = useUiBridge();
  const toast = usePaperToast();
  const [accounts, setAccounts] = useState<HarnessAccountSummary[]>([]);
  const [harnessQuotas, setHarnessQuotas] = useState<UnifiedQuotaSnapshot[]>([]);
  const [loading, setLoading] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [refreshingQuotaId, setRefreshingQuotaId] = useState<string | null>(null);
  const loadSeqRef = useRef(0);
  const quotaOverlayRef = useRef(createQuotaOverlayTracker());
  const checkingRef = useRef<string | null>(null);
  const refreshingQuotaRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (!bridge) return;
    const seq = ++loadSeqRef.current;
    const quotaSinceSeq = quotaOverlayRef.current.seq;
    setLoading(true);
    try {
      // First-paint reads cached account registry + cached harness quota store immediately without blocking.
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
        toast.push({ tone: feedback.isError ? "warn" : "ok", text: feedback.text });
        return res;
      } catch (error) {
        const message = formatAccountError(error);
        setStatus(message, true);
        toast.push({ tone: "error", text: message });
        return null;
      } finally {
        checkingRef.current = null;
        setCheckingId(null);
      }
    },
    [bridge, reload, setStatus, toast],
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

  const applyAccountSnapshot = useCallback((accountId: string, snap: UnifiedQuotaSnapshot | null) => {
    if (!mountedRef.current || !snap) return;
    if (!recordQuotaOverlay(quotaOverlayRef.current, "account", accountId, snap)) return;
    setAccounts((prev) => {
      const cur = prev.find((acc) => acc.id === accountId);
      if (!cur || (cur.quota?.checkedAt === snap.checkedAt && cur.quota?.state === snap.state)) return prev;
      return prev.map((acc) => (acc.id === accountId ? { ...acc, quota: snap } : acc));
    });
  }, []);

  const applyHarnessSnapshot = useCallback((harnessId: string, snap: UnifiedQuotaSnapshot | null) => {
    if (!mountedRef.current || !snap) return;
    if (!recordQuotaOverlay(quotaOverlayRef.current, "harness", harnessId, snap)) return;
    setHarnessQuotas((prev) => {
      const cur = prev.find((item) => item.scopeId === harnessId);
      if (cur && cur.checkedAt === snap.checkedAt && cur.state === snap.state) return prev;
      return cur
        ? prev.map((item) => (item.scopeId === harnessId ? snap : item))
        : [...prev, snap];
    });
  }, []);

  const refreshAccountSilent = useCallback(
    async (accountId: string): Promise<string | null> => {
      if (!bridge) return null;
      const res = await bridge.invoke<QuotaGetResult>("quota.refresh", {
        scope: "account",
        scopeId: accountId,
        auto: true,
      });
      const snap = res?.snapshot ?? null;
      applyAccountSnapshot(accountId, snap);
      return snap?.checkedAt ?? null;
    },
    [applyAccountSnapshot, bridge],
  );

  const refreshHarnessSilent = useCallback(
    async (harnessId: string): Promise<string | null> => {
      if (!bridge) return null;
      const res = await bridge.invoke<QuotaGetResult>("quota.refresh", {
        scope: "harness",
        scopeId: harnessId,
        auto: true,
      });
      const snap = res?.snapshot ?? null;
      applyHarnessSnapshot(harnessId, snap);
      return snap?.checkedAt ?? null;
    },
    [applyHarnessSnapshot, bridge],
  );

  const autoQuotaTargets = useMemo(
    () =>
      bridge
        ? buildPathAutoQuotaTargets({
            accounts,
            harnesses,
            harnessQuotasById,
            adapterCapabilities,
            refreshAccount: refreshAccountSilent,
            refreshHarness: refreshHarnessSilent,
          })
        : [],
    [accounts, adapterCapabilities, bridge, harnessQuotasById, harnesses, refreshAccountSilent, refreshHarnessSilent],
  );

  const autoQuota = useAutoQuotaRefresh({
    active,
    targets: autoQuotaTargets,
  });

  const refreshAccountQuota = useCallback(
    async (accountId: string): Promise<UnifiedQuotaSnapshot | null> => {
      if (!bridge || refreshingQuotaRef.current) return null;
      const prevQuota = accountsById.get(accountId)?.quota ?? null;
      const prevCheckedAt = prevQuota?.checkedAt ?? null;
      refreshingQuotaRef.current = accountId;
      setRefreshingQuotaId(accountId);
      try {
        const res = await bridge.invoke<QuotaGetResult>("quota.refresh", {
          scope: "account",
          scopeId: accountId,
        });
        const snap = res?.snapshot ?? null;
        if (mountedRef.current && snap && recordQuotaOverlay(quotaOverlayRef.current, "account", accountId, snap)) {
          setAccounts((prev) => prev.map((acc) => (acc.id === accountId ? { ...acc, quota: snap } : acc)));
        }
        if (isFreshValidQuotaSnapshot(snap, prevCheckedAt)) {
          autoQuota.markRefreshed(`account:${accountId}`);
        } else if (mountedRef.current && (!snap || snap.stale || snap.errorKind)) {
          setStatus(pt(accountQuotaRefreshNoticeKey(Boolean(prevQuota) || Boolean(snap))), true);
        }
        return snap;
      } catch (error) {
        if (mountedRef.current) setStatus(formatAccountError(error), true);
        throw error;
      } finally {
        refreshingQuotaRef.current = null;
        if (mountedRef.current) setRefreshingQuotaId(null);
      }
    },
    [accountsById, autoQuota, bridge, setStatus],
  );

  return {
    accounts,
    accountsById,
    harnessQuotasById,
    loading,
    checkingId,
    refreshingQuotaId,
    reload,
    refreshStatus,
    refreshAccountQuota,
  };
}
