import { useCallback, useEffect, useMemo, useState } from "react";
import type { HarnessAccountSummary } from "@hikoo-core/ai-law-contracts";
import {
  accountQuotaToDisplaySnapshot,
  Button,
  formatHarnessAccountDisplayLabel,
  HelpTip,
  QuotaInlineBadge,
  QuotaMetricGrid,
  quotaToDisplaySnapshot,
  StatusBadge,
  targetLabel,
  UsageDashboard,
  useAccountPoolExpiryClock,
  useHostSurface,
  useUiBridge,
  useUiLocale,
  type UnifiedUsageLedgerResult,
  type UnifiedUsageNativeMeta,
  type UnifiedUsageRow,
  type UnifiedUsageSummary,
  type UsageDashboardDataSource,
  type UsageDimensionGroupBy,
} from "@hikoo-core/ai-weaver-ui/react";
import { summarizeQuotaBandAccounts } from "../../../src/quota-auto-refresh.js";
import { pt } from "../i18n.js";
import type { IdentityCatalog } from "../identity-model.js";
import { useHarnessAccounts } from "../useHarnessAccounts.js";

export interface PathUsageTabProps {
  active: boolean;
  harnesses: readonly { id: string; targetId: string }[];
  adapterCapabilities?: IdentityCatalog["adapterCapabilities"];
  refreshSeq: number;
  onOpenHarnessAccounts: (harnessId: string) => void;
}

export function accountDisplayName(acc: HarnessAccountSummary): string {
  if (acc.isNative === true) return formatHarnessAccountDisplayLabel(acc);
  const label = acc.label?.trim();
  const detail = acc.accountLabel?.trim();
  if (label && detail && detail !== label) return `${label} (${detail})`;
  return label || detail || formatHarnessAccountDisplayLabel(acc);
}

export function PathUsageTab({ active, ...rest }: PathUsageTabProps) {
  const [mounted, setMounted] = useState(active);
  useEffect(() => {
    if (active) setMounted(true);
  }, [active]);
  if (!mounted) return null;
  return <PathUsageTabBody active={active} {...rest} />;
}

function PathUsageTabBody({
  active,
  harnesses,
  adapterCapabilities,
  refreshSeq,
  onOpenHarnessAccounts,
}: PathUsageTabProps) {
  useUiLocale();
  const bridge = useUiBridge();
  const surface = useHostSurface();
  const {
    accounts,
    accountsById,
    harnessQuotasById,
    refreshingQuotaId,
    refreshAccountQuota,
  } = useHarnessAccounts({ active, harnesses, adapterCapabilities });
  const poolNowMs = useAccountPoolExpiryClock(accounts);

  const harnessByTargetId = useMemo(() => {
    const map = new Map<string, { id: string; targetId: string }>();
    for (const item of harnesses) {
      if (item.targetId && !map.has(item.targetId)) {
        map.set(item.targetId, item);
      }
    }
    return map;
  }, [harnesses]);

  const resolveAccountHarnessId = useCallback(
    (acc: HarnessAccountSummary): string | undefined =>
      acc.usedBy[0]?.harnessId ?? harnessByTargetId.get(acc.targetId)?.id,
    [harnessByTargetId],
  );

  const {
    visible: quotaStripAccounts,
    validQuotaCount,
    authErrorCount,
  } = useMemo(
    () => summarizeQuotaBandAccounts(accounts, poolNowMs),
    [accounts, poolNowMs],
  );

  const dataSource = useMemo<UsageDashboardDataSource<UnifiedUsageSummary>>(
    () => ({
      fetchSummary: async (query) => {
        if (!bridge) throw new Error(pt("path.app.noBridgeTitle"));
        return bridge.invoke<UnifiedUsageSummary>("usage.unified.summary", {
          ...query,
        });
      },
      fetchLedger: async (query) => {
        if (!bridge) throw new Error(pt("path.app.noBridgeTitle"));
        return bridge.invoke<UnifiedUsageLedgerResult>("usage.unified.ledger", {
          ...query,
        });
      },
      refreshNative: async () => {
        if (!bridge) return undefined;
        return bridge.invoke<UnifiedUsageNativeMeta>("usage.unified.refresh", {});
      },
    }),
    [bridge],
  );

  const handleOpenGlobalUsage = useCallback(() => {
    if (!bridge || surface === "standalone") return;
    void bridge
      .invoke("shell.navigate", { pageId: "written-usage", section: "usage" })
      .catch(() => undefined);
  }, [bridge, surface]);

  const headerActions =
    surface === "standalone" ? null : (
      <Button
        size="small"
        variant="quiet"
        data-action="open-global-usage"
        disabled={!bridge}
        title={pt("path.usage.openGlobalTitle")}
        onClick={handleOpenGlobalUsage}
      >
        <span>{pt("path.usage.openGlobal")}</span>
      </Button>
    );

  const topSlot =
    quotaStripAccounts.length === 0 ? null : (
      <section
        className="path-usage-quota-band"
        aria-label={pt("path.usage.quotaBandAria")}
        data-testid="path-usage-quota-band"
      >
        <div className="path-usage-quota-head">
          <div className="path-usage-quota-heading">
            <h3 className="path-usage-quota-title">{pt("path.usage.quotaBandTitle")}</h3>
            <span className="sp-meta">{pt("path.usage.quotaBandSub")}</span>
          </div>
          <span className="sp-meta sp-mono">
            {validQuotaCount > 0 && authErrorCount > 0
              ? pt("path.usage.quotaBandCountWithAuth", { count: validQuotaCount, authCount: authErrorCount })
              : validQuotaCount === 0 && authErrorCount > 0
                ? pt("path.usage.quotaBandAuthOnly", { count: authErrorCount })
                : pt("path.usage.quotaBandCount", { count: validQuotaCount })}
          </span>
        </div>

        <div className="path-usage-quota-grid">
          {quotaStripAccounts.map((acc) => {
            const name = accountDisplayName(acc);
            const harnessId = resolveAccountHarnessId(acc);
            const engineName = targetLabel(acc.targetId);
            const refreshing = refreshingQuotaId === acc.id;

            return (
              <div key={acc.id} className="path-usage-quota-card" data-account-id={acc.id}>
                <QuotaMetricGrid
                  variant="compact"
                  title={
                    <span className="path-usage-quota-who">
                      {harnessId ? (
                        <button
                          type="button"
                          className="path-usage-quota-link"
                          title={pt("path.usage.jumpAccountTitle", { name })}
                          onClick={() => onOpenHarnessAccounts(harnessId)}
                        >
                          <span className="path-usage-quota-name" title={name}>
                            {acc.rank ? `#${acc.rank} ` : ""}
                            {name}
                          </span>
                        </button>
                      ) : (
                        <span className="path-usage-quota-name" title={name}>
                          {acc.rank ? `#${acc.rank} ` : ""}
                          {name}
                        </span>
                      )}
                      {acc.isNative === true && (
                        <StatusBadge tone="info">
                          {pt("path.account.nativeBadge")}
                        </StatusBadge>
                      )}
                      <StatusBadge tone="idle" plain>
                        {engineName}
                      </StatusBadge>
                    </span>
                  }
                  snapshot={accountQuotaToDisplaySnapshot(acc, undefined, poolNowMs)}
                  showSourceBadge={false}
                  refreshing={refreshing}
                  refreshDisabled={refreshingQuotaId !== null && !refreshing}
                  onRefresh={() => refreshAccountQuota(acc.id)}
                />
              </div>
            );
          })}
        </div>
      </section>
    );

  const renderRowExtra = useCallback(
    (row: UnifiedUsageRow, ctx: { groupBy: UsageDimensionGroupBy }) => {
      if (ctx.groupBy === "account" && row.accountId) {
        const account = accountsById.get(row.accountId);
        if (!account?.quota) return null;
        const harnessId = resolveAccountHarnessId(account);
        return (
          <QuotaInlineBadge
            mode="single"
            snapshot={accountQuotaToDisplaySnapshot(account, undefined, poolNowMs)}
            hideWhenEmpty
            hoverSummaryTitle={accountDisplayName(account)}
            onClick={harnessId ? () => onOpenHarnessAccounts(harnessId) : undefined}
          />
        );
      }
      if (ctx.groupBy === "target" && row.targetId) {
        const harness = harnessByTargetId.get(row.targetId);
        if (!harness) return null;
        const quota = harnessQuotasById.get(harness.id);
        if (!quota) return null;
        return (
          <QuotaInlineBadge
            mode="single"
            snapshot={quotaToDisplaySnapshot(quota, poolNowMs)}
            hideWhenEmpty
            hoverSummaryTitle={targetLabel(row.targetId)}
            onClick={() => onOpenHarnessAccounts(harness.id)}
          />
        );
      }
      return null;
    },
    [accountsById, harnessByTargetId, harnessQuotasById, onOpenHarnessAccounts, poolNowMs, resolveAccountHarnessId],
  );

  return (
    <div className="paper-scroll-body path-panel-body path-usage-scroll">
      <div className="path-usage-inner" data-testid="path-usage-tab">
        <header className="path-usage-header">
          <div className="path-usage-header-copy path-usage-header-inline">
            <h2 className="path-usage-title">{pt("path.usage.title")}</h2>
            <HelpTip fieldLabel={pt("path.usage.title")} content={pt("path.usage.subtitle")} />
          </div>
        </header>

        <UsageDashboard
          perspective="account-pool"
          dataSource={dataSource}
          refreshSeq={refreshSeq}
          headerActions={headerActions}
          topSlot={topSlot}
          renderRowExtra={renderRowExtra}
        />
      </div>
    </div>
  );
}
