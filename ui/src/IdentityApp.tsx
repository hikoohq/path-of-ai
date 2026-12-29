import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  isEvaluationFeatureEnabled,
  type CoreIdentityRef,
  type ShellFocusPayload,
} from "@hikoo-core/ai-law-contracts";
import {
  Button,
  HarnessManagerPanel,
  MarketPanel,
  GuideTriggerButton,
  IdentityWorkbench,
  openMarketPublishOverlay,
  PaperTabs,
  PaperToastProvider,
  ProgressiveGuidePanel,
  StandaloneSettingsPanel,
  SubPageShell,
  useHostSurface,
  usePaperToast,
  usePersistedSubView,
  useProgressiveGuideState,
  useUiBridge,
  useUiEvent,
  useUiLocale,
  type BaseHarnessSubTab,
  type DerivedIdentitySubTab,
  type GuideStep,
  type HarnessManagerFocusRequest,
  type IdentityCatalogResponse,
  type IdentityQuickLaunchResult,
  type IdentityWorkbenchFocusRequest,
  type IdentityWorkbenchItem,
  type PaperTabItem,
} from "@hikoo-core/ai-weaver-ui/react";
import { CliWorkbench, type CliLoginRedirectTarget } from "@hikoo-core/ai-weaver-ui/terminal";
import { pt } from "./i18n.js";
import {
  consumeFocusRequest,
  normalizeBaseSubTab,
  normalizeDerivedSubTab,
  resolveHarnessIdFromManagedAccount,
  resolveIdentityFocusTarget,
} from "../../src/focus-routing.js";
import { buildIdentityMoreActions } from "../../src/identity-actions.js";
import { refKey } from "./identity-model.js";
import { PathUsageTab } from "./components/PathUsageTab.js";

type PathTabId = "identities" | "harness" | "usage" | "cli-workbench" | "settings";
type PathMarketView = "none" | "identities" | "harness";
const PATH_TABS: readonly PathTabId[] = ["identities", "harness", "usage", "cli-workbench", "settings"];
const PATH_MARKET_VIEWS: readonly PathMarketView[] = ["none", "identities", "harness"];

const EMPTY_CATALOG: IdentityCatalogResponse = {
  identities: [],
  harnesses: [],
  tools: [],
  gateways: [],
  issues: [],
};

export function IdentityApp() {
  return (
    <PaperToastProvider>
      <IdentityAppInner />
    </PaperToastProvider>
  );
}

function IdentityAppInner() {
  const locale = useUiLocale();
  const bridge = useUiBridge();
  const surface = useHostSurface();
  const toast = usePaperToast();

  const [tab, setTab] = usePersistedSubView<PathTabId>("hikoo.subview.path.tab", PATH_TABS, "identities");
  const [catalog, setCatalog] = useState<IdentityCatalogResponse>(EMPTY_CATALOG);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const [workbenchRefreshKey, setWorkbenchRefreshKey] = useState(0);
  const [harnessRefreshKey, setHarnessRefreshKey] = useState(0);
  const [usageRefreshSeq, setUsageRefreshSeq] = useState(0);
  const [workbenchFocus, setWorkbenchFocus] = useState<IdentityWorkbenchFocusRequest | null>(null);
  const [harnessFocus, setHarnessFocus] = useState<HarnessManagerFocusRequest | null>(null);
  const [marketOpen, setMarketOpen] = usePersistedSubView<PathMarketView>("hikoo.subview.path.market", PATH_MARKET_VIEWS, "none");
  const [cliRunningCount, setCliRunningCount] = useState(0);
  const [cliFocusTerminalId, setCliFocusTerminalId] = useState<string | null>(null);

  const focusSeqRef = useRef(0);
  const catalogSeqRef = useRef(0);
  const inFlightCatalogRef = useRef<Promise<IdentityCatalogResponse> | null>(null);
  const latestCatalogErrorRef = useRef<unknown>(null);
  const catalogRef = useRef<IdentityCatalogResponse>(catalog);
  catalogRef.current = catalog;
  const lastSyncRef = useRef<Date | null>(lastSync);
  lastSyncRef.current = lastSync;
  const pendingFocusRef = useRef<{
    seq: number;
    itemId: string;
    baseSubTab?: BaseHarnessSubTab;
    derivedSubTab?: DerivedIdentitySubTab;
    action?: string;
  } | null>(null);

  const commitCatalog = useCallback((next: IdentityCatalogResponse) => {
    const now = new Date();
    latestCatalogErrorRef.current = null;
    catalogRef.current = next;
    lastSyncRef.current = now;
    setCatalog(next);
    setLastSync(now);
  }, []);

  const loadCatalogShared = useCallback(
    (opts?: { forceFresh?: boolean }): Promise<IdentityCatalogResponse> => {
      if (!bridge) {
        return Promise.reject(new Error("UI bridge unavailable."));
      }
      if (!opts?.forceFresh) {
        const existing = inFlightCatalogRef.current;
        if (existing) {
          return existing;
        }
      }
      const seq = ++catalogSeqRef.current;
      const req: Promise<IdentityCatalogResponse> = bridge
        .invoke<IdentityCatalogResponse>("core.identities.catalog", { includeDocument: true })
        .then(
          (next) => {
            if (seq === catalogSeqRef.current) {
              commitCatalog(next);
              return next;
            }
            const newer = inFlightCatalogRef.current;
            if (newer && newer !== req) {
              return newer;
            }
            if (latestCatalogErrorRef.current !== null) {
              throw latestCatalogErrorRef.current;
            }
            if (lastSyncRef.current !== null) {
              return catalogRef.current;
            }
            throw new Error("Catalog refresh failed.");
          },
          (err) => {
            if (seq === catalogSeqRef.current) {
              latestCatalogErrorRef.current = err;
              throw err;
            }
            const newer = inFlightCatalogRef.current;
            if (newer && newer !== req) {
              return newer;
            }
            if (latestCatalogErrorRef.current !== null) {
              throw latestCatalogErrorRef.current;
            }
            if (lastSyncRef.current !== null) {
              return catalogRef.current;
            }
            throw err;
          },
        )
        .finally(() => {
          if (inFlightCatalogRef.current === req) {
            inFlightCatalogRef.current = null;
          }
        });
      inFlightCatalogRef.current = req;
      return req;
    },
    [bridge, commitCatalog],
  );

  const refreshSummary = useCallback(
    async (opts?: { forceFresh?: boolean }): Promise<IdentityCatalogResponse | null> => {
      if (!bridge) return null;
      try {
        return await loadCatalogShared(opts);
      } catch {
        // Workbench displays inline error notices.
        return null;
      }
    },
    [bridge, loadCatalogShared],
  );

  const workbenchActive = tab === "identities" && marketOpen === "none";
  useEffect(() => {
    // Default "identities" view fetches catalog once through IdentityWorkbench via loadCatalogShared;
    // non-identities initial sub-views fetch on demand when catalog has not been loaded yet.
    if (!bridge || workbenchActive || lastSyncRef.current !== null) return;
    void refreshSummary();
  }, [bridge, refreshSummary, workbenchActive]);

  const clearPendingFocus = useCallback(() => {
    pendingFocusRef.current = null;
  }, []);

  const focusWorkbench = useCallback(
    (ref: CoreIdentityRef, baseSubTab?: BaseHarnessSubTab, derivedSubTab?: DerivedIdentitySubTab) => {
      pendingFocusRef.current = null;
      setMarketOpen("none");
      setTab("identities");
      setWorkbenchFocus({
        seq: ++focusSeqRef.current,
        ref,
        ...(baseSubTab ? { baseSubTab } : {}),
        ...(derivedSubTab ? { derivedSubTab } : {}),
      });
    },
    [setMarketOpen, setTab],
  );

  const openLocalIdentity = useCallback(
    (identityId: string, derivedSubTab?: DerivedIdentitySubTab) => {
      setWorkbenchRefreshKey((n) => n + 1);
      focusWorkbench({ identity: identityId }, undefined, derivedSubTab);
    },
    [focusWorkbench],
  );

  const focusWorkbenchScan = useCallback((returnPageId?: ShellFocusPayload["returnPageId"]) => {
    pendingFocusRef.current = null;
    setMarketOpen("none");
    setTab("identities");
    setWorkbenchFocus({
      seq: ++focusSeqRef.current,
      scan: true,
      ...(returnPageId ? { returnPageId } : {}),
    });
  }, [setMarketOpen, setTab]);

  const handleOpenIdentityMarket = useCallback(() => {
    setTab("identities");
    setMarketOpen("identities");
  }, [setMarketOpen, setTab]);

  const requestIdentityMarketFromGuide = useCallback(() => {
    pendingFocusRef.current = null;
    setMarketOpen("none");
    setTab("identities");
    setWorkbenchFocus({
      seq: ++focusSeqRef.current,
      openMarket: true,
    });
  }, [setMarketOpen, setTab]);

  useUiEvent<ShellFocusPayload>("shell.focus", (focus) => {
    if (!focus) return;
    if (focus.tab === "harness") {
      clearPendingFocus();
      setTab("harness");
      setMarketOpen("none");
      setHarnessRefreshKey((n) => n + 1);
      if (focus.action === "scan" || focus.itemId || focus.returnPageId) {
        setHarnessFocus({
          seq: ++focusSeqRef.current,
          ...(focus.action === "scan" ? { scan: true } : {}),
          ...(focus.itemId ? { harnessId: focus.itemId } : {}),
          ...(focus.returnPageId ? { returnPageId: focus.returnPageId } : {}),
        });
      }
      return;
    }
    if (focus.action === "scan") {
      focusWorkbenchScan(focus.returnPageId);
      return;
    }
    if (focus.tab === "usage") {
      clearPendingFocus();
      setMarketOpen("none");
      setTab("usage");
      setUsageRefreshSeq((n) => n + 1);
      return;
    }
    if (focus.tab === "identities" && !focus.itemId) {
      clearPendingFocus();
      setTab("identities");
      setMarketOpen("none");
      return;
    }
    if (focus.tab === "cli-workbench" && surface === "standalone") {
      clearPendingFocus();
      setMarketOpen("none");
      setTab("cli-workbench");
      if (focus.itemId) setCliFocusTerminalId(focus.itemId);
      return;
    }
    if (focus.itemId) {
      const targetId = focus.itemId;
      const baseSubTab = normalizeBaseSubTab(focus.tab) ?? (focus.action === "login" ? "accounts" : undefined);
      const derivedSubTab = normalizeDerivedSubTab(focus.tab);
      const resolveAndApplyTarget = (source: IdentityCatalogResponse): boolean => {
        const resolvedTarget = resolveIdentityFocusTarget({
          targetId,
          tab: focus.tab,
          action: focus.action,
          identities: source.identities,
          harnesses: source.harnesses ?? [],
        });
        if (!resolvedTarget) return false;
        if (resolvedTarget.kind === "workbench") {
          focusWorkbench({ harness: resolvedTarget.harnessId }, resolvedTarget.subTab);
          return true;
        }
        openLocalIdentity(resolvedTarget.identityId, resolvedTarget.subTab);
        return true;
      };
      if (resolveAndApplyTarget(catalogRef.current)) return;
      // Target not yet in parent catalog (cold start or newly downloaded identity):
      // wait for catalog refresh before deciding whether targetId is a harness or derived identity,
      // preserving login and sub-tab semantics on replay.
      const reqSeq = ++focusSeqRef.current;
      pendingFocusRef.current = { seq: reqSeq, itemId: targetId, baseSubTab, derivedSubTab, action: focus.action };
      setMarketOpen("none");
      setTab("identities");
      setWorkbenchRefreshKey((n) => n + 1);
      void (async () => {
        let resolved: IdentityCatalogResponse | null = null;
        let loadFailed = false;
        try {
          resolved = await loadCatalogShared();
        } catch {
          loadFailed = true;
        }
        while (inFlightCatalogRef.current) {
          const active = inFlightCatalogRef.current;
          try {
            resolved = await active;
            loadFailed = false;
          } catch {
            resolved = null;
            loadFailed = true;
            break;
          }
          if (inFlightCatalogRef.current === active) break;
        }
        if (pendingFocusRef.current?.seq !== reqSeq) return;
        const applyMissingTarget = async (source: IdentityCatalogResponse) => {
          if (resolveAndApplyTarget(source)) {
            if (pendingFocusRef.current?.seq === reqSeq) pendingFocusRef.current = null;
            return;
          }
          // V18-33: Managed account quota alerts may carry an account UUID as itemId;
          // reverse-lookup harnessAccounts.list before reporting not-found.
          if (bridge) {
            try {
              const acctRes = await bridge.invoke<{ accounts?: Array<{ id: string; targetId?: string }> }>(
                "harnessAccounts.list",
                {},
              );
              if (pendingFocusRef.current?.seq !== reqSeq) return;
              const matchedHarnessId = resolveHarnessIdFromManagedAccount({
                targetId,
                accounts: Array.isArray(acctRes?.accounts) ? acctRes.accounts : [],
                harnesses: source.harnesses ?? [],
              });
              if (matchedHarnessId) {
                pendingFocusRef.current = null;
                focusWorkbench({ harness: matchedHarnessId }, baseSubTab ?? "accounts");
                return;
              }
            } catch {
              if (pendingFocusRef.current?.seq !== reqSeq) return;
            }
          }
          if (pendingFocusRef.current?.seq !== reqSeq) return;
          pendingFocusRef.current = null;
          if (baseSubTab && focus.action !== "login") {
            focusWorkbench({ harness: targetId }, baseSubTab);
          } else {
            toast.push({ tone: "warn", text: pt("path.focus.notFound", { id: targetId }) });
          }
        };
        // #174 B12: Only emit identity notFound when a valid catalog succeeded and target is genuinely absent.
        // If the latest catalog request failed (e.g. cold-start timeout), keep load-error/retry semantics.
        if (resolved) {
          await applyMissingTarget(resolved);
        } else if (!loadFailed && lastSyncRef.current !== null) {
          await applyMissingTarget(catalogRef.current);
        } else {
          pendingFocusRef.current = null;
        }
      })();
    }
  });

  const counts = useMemo(() => {
    let custom = 0;
    let defaults = 0;
    let pendingSetup = 0;
    let issues = catalog.issues.length;
    for (const item of catalog.identities) {
      if (item.default) defaults += 1;
      else custom += 1;
      if (!item.default && (item.pendingSetup || item.issues.some((i) => i.code === "HARNESS_UNCONFIGURED"))) {
        pendingSetup += 1;
      }
      issues += item.issues.filter((i) => i.code !== "HARNESS_UNCONFIGURED").length;
    }
    return { custom, defaults, total: custom + defaults, pendingSetup, issues };
  }, [catalog]);

  const handleTabChange = useCallback(
    (nextId: string) => {
      const next = nextId as PathTabId;
      if (next === tab) return;
      clearPendingFocus();
      setMarketOpen("none");
      setTab(next);
      if (next === "identities") {
        setWorkbenchRefreshKey((n) => n + 1);
      } else if (next === "harness") {
        void refreshSummary();
        setHarnessRefreshKey((n) => n + 1);
      } else if (next === "usage") {
        setUsageRefreshSeq((n) => n + 1);
      }
    },
    [clearPendingFocus, refreshSummary, setMarketOpen, setTab, tab],
  );

  const handleIdentityLaunched = useCallback(
    (result: IdentityQuickLaunchResult) => {
      if (result.mode === "desktop") {
        const name = result.identityName || result.identityRef.identity || result.identityRef.harness || "Desktop";
        toast.push({
          tone: "ok",
          text:
            result.directoryApplied === false
              ? pt("path.status.desktopOpenedMain", { name })
              : pt("path.status.desktopOpened", { name }),
        });
        return;
      }
      if (result.mode !== "embedded") return;
      if (surface === "standalone") {
        if (result.terminalId) setCliFocusTerminalId(result.terminalId);
        setTab("cli-workbench");
      } else {
        void bridge
          ?.invoke("shell.navigate", {
            pageId: "written-chat",
            section: "chat",
            tab: "cli-groups",
            ...(result.terminalId ? { itemId: result.terminalId } : {}),
            ...(result.cwd ? { cwd: result.cwd } : {}),
          })
          .catch(() => undefined);
      }
    },
    [bridge, setTab, surface, toast],
  );

  const handleOpenEvaluate = useCallback((target: IdentityWorkbenchItem) => {
    if (!isEvaluationFeatureEnabled() || target.default || !target.ref.identity || !bridge) return;
    void bridge
      .invoke<{ evaluationOpen?: boolean }>("shell.overlay.setEvaluation", {
        open: true,
        request: {
          action: "identity",
          itemId: target.ref.identity,
          subjectName: target.name,
          returnPageId: "plugin-hikoo-path-of-ai",
        },
      })
      .then((res) => {
        if (!res?.evaluationOpen) {
          void bridge.invoke("shell.navigate", { pageId: "evaluation" }).catch(() => undefined);
        }
      })
      .catch(() => void bridge.invoke("shell.navigate", { pageId: "evaluation" }).catch(() => undefined));
  }, [bridge]);

  const handleOpenPublish = useCallback((target: IdentityWorkbenchItem) => {
    if (target.default || !target.ref.identity || surface !== "embedded") return;
    void openMarketPublishOverlay(bridge, {
      mode: "identity",
      localId: target.ref.identity,
      allowedTypes: ["identity"],
      returnPageId: "plugin-hikoo-path-of-ai",
      onFallback: () => {
        toast.push({ tone: "warn", text: pt("path.publish.overlayUnavailable") });
      },
    });
  }, [bridge, surface, toast]);

  const handleCliOpenLogin = useCallback(
    (target: CliLoginRedirectTarget) => {
      if (target.harnessId) {
        focusWorkbench({ harness: target.harnessId }, "accounts");
        return;
      }
      if (target.identityId) {
        const matched = catalogRef.current.identities.find(
          (item) => !item.default && item.ref.identity === target.identityId,
        );
        if (matched?.harnessId) {
          focusWorkbench({ harness: matched.harnessId }, "accounts");
          return;
        }
        openLocalIdentity(target.identityId);
        return;
      }
      setMarketOpen("none");
      setTab("identities");
    },
    [focusWorkbench, openLocalIdentity, setMarketOpen, setTab],
  );

  const tabs: PaperTabItem[] = [
    {
      id: "identities",
      label: pt("path.tab.identities"),
      icon: <svg className="icon" aria-hidden="true"><use href="#i-id-card" /></svg>,
      content: (
        <div className="paper-scroll-body path-panel-body path-panel-body--workbench">
          <div className="sp-instrument path-instrument">
            <IdentityWorkbench
              surface={surface}
              active={workbenchActive}
              focusRequest={workbenchFocus}
              onConsumeFocusRequest={(seq) => setWorkbenchFocus((prev) => consumeFocusRequest(prev, seq))}
              refreshKey={workbenchRefreshKey}
              loadCatalog={loadCatalogShared}
              onOpenMarket={handleOpenIdentityMarket}
              onOpenPublish={surface === "embedded" ? handleOpenPublish : undefined}
              getIdentityMoreActions={(item) =>
                buildIdentityMoreActions({
                  item,
                  surface,
                  hasBridge: Boolean(bridge),
                  evaluateLabel: pt("path.identity.evaluateBtn"),
                  publishLabel: pt("path.identity.publishBtn"),
                  onEvaluate: () => handleOpenEvaluate(item),
                  onPublish: () => handleOpenPublish(item),
                })
              }
              onLaunched={handleIdentityLaunched}
              onUserSelect={clearPendingFocus}
              onChanged={(change) => {
                if (change?.savedIdentity) {
                  const saved = change.savedIdentity;
                  const savedKey = refKey(saved.ref);
                  catalogSeqRef.current += 1;
                  inFlightCatalogRef.current = null;
                  setCatalog((prev) => {
                    const next: IdentityCatalogResponse = {
                      ...prev,
                      identities: prev.identities.map((entry) => (refKey(entry.ref) === savedKey ? saved : entry)),
                    };
                    catalogRef.current = next;
                    return next;
                  });
                  setLastSync(new Date());
                  return;
                }
                inFlightCatalogRef.current = null;
                setHarnessRefreshKey((n) => n + 1);
              }}
            />
          </div>
        </div>
      ),
    },
    {
      id: "harness",
      label: pt("path.tab.harness"),
      icon: <svg className="icon" aria-hidden="true"><use href="#i-monitor" /></svg>,
      content: (
        <div className="paper-scroll-body path-panel-body path-panel-body--workbench">
          <div className="sp-instrument path-instrument">
            <HarnessManagerPanel
              active={tab === "harness" && marketOpen === "none"}
              focusRequest={harnessFocus}
              refreshKey={harnessRefreshKey}
              onOpenMarket={() => {
                setTab("harness");
                setMarketOpen("harness");
              }}
              onChanged={() => {
                void refreshSummary({ forceFresh: true });
                setWorkbenchRefreshKey((n) => n + 1);
              }}
            />
          </div>
        </div>
      ),
    },
    {
      id: "usage",
      label: pt("path.tab.usage"),
      icon: <svg className="icon" aria-hidden="true"><use href="#i-activity" /></svg>,
      content: (
        <PathUsageTab
          active={tab === "usage" && marketOpen === "none"}
          harnesses={catalog.harnesses ?? []}
          adapterCapabilities={catalog.adapterCapabilities}
          refreshSeq={usageRefreshSeq}
          onOpenHarnessAccounts={(harnessId) => focusWorkbench({ harness: harnessId }, "accounts")}
        />
      ),
    },
    {
      id: "cli-workbench",
      label: pt("path.tab.cliWorkbench"),
      icon: <svg className="icon" aria-hidden="true"><use href="#i-terminal" /></svg>,
      badge: cliRunningCount > 0 ? cliRunningCount : undefined,
      align: "end",
      standaloneOnly: true,
      content: (
        <div className="path-panel-body path-panel-body--cli">
          <CliWorkbench
            surface="standalone"
            active={tab === "cli-workbench" && marketOpen === "none"}
            focusTerminalId={cliFocusTerminalId}
            onRunningCountChange={setCliRunningCount}
            onOpenIdentities={() => {
              setMarketOpen("none");
              setTab("identities");
            }}
            onOpenLogin={handleCliOpenLogin}
          />
        </div>
      ),
    },
    {
      id: "settings",
      label: pt("path.tab.settings"),
      icon: <svg className="icon" aria-hidden="true"><use href="#i-sliders" /></svg>,
      align: "end",
      standaloneOnly: true,
      content: <StandaloneSettingsPanel className="path-panel-body" />,
    },
  ];

  const pathEmpty = lastSync !== null && counts.custom === 0;
  const guide = useProgressiveGuideState("hikoo.guide.path", pathEmpty);
  const catalogHarnesses = catalog.harnesses ?? [];
  const firstHarness = catalogHarnesses[0];
  const hasMarketIdentity = useMemo(
    () => catalog.identities.some((item) => Boolean(item.fromMarket)),
    [catalog.identities],
  );

  const guideSteps = useMemo<GuideStep[]>(() => {
    void locale;
    return [
      {
        id: "scan",
        required: true,
        title: pt("path.guide.sScanTitle"),
        detail: firstHarness
          ? pt("path.guide.sScanReady", { count: catalogHarnesses.length })
          : pt("path.guide.sScanEmpty"),
        status: firstHarness ? "ready" : "pending",
        actionLabel: pt("path.guide.sScanAction"),
        onAction: () => focusWorkbenchScan(),
      },
      {
        id: "custom",
        title: pt("path.guide.sCustomTitle"),
        detail: pt("path.guide.sCustomDetail"),
        status: counts.custom > 0 ? "ready" : "pending",
        actionLabel: pt("path.guide.sCustomAction"),
        onAction: () => setTab("identities"),
      },
      {
        id: "market",
        title: pt("path.guide.sMarketTitle"),
        detail: pt("path.guide.sMarketDetail"),
        status: hasMarketIdentity ? "ready" : "pending",
        actionLabel: pt("path.guide.sMarketAction"),
        onAction: requestIdentityMarketFromGuide,
      },
    ];
  }, [catalogHarnesses.length, counts.custom, firstHarness, focusWorkbenchScan, hasMarketIdentity, locale, requestIdentityMarketFromGuide]);

  const guideBand = guide.open ? (
    <ProgressiveGuidePanel
      storageKey="hikoo.guide.path"
      title={pt("path.guide.title")}
      subtitle={pt("path.guide.subtitle")}
      open={guide.open}
      onOpenChange={guide.setOpen}
      hideCollapsedBar
      compact
      questions={[]}
      steps={guideSteps}
    />
  ) : null;

  const tabsWithGuide = tabs.map((item) => ({
    ...item,
    content: (
      <>
        {tab === item.id ? guideBand : null}
        {item.content}
      </>
    ),
  }));

  return (
    <>
      <main className="path-root" id="path-page" data-dialog-inert-root="">
        <div className="path-tabs-host" hidden={marketOpen !== "none"}>
          <PaperTabs
            className="path-tabgroup"
            ariaLabel={pt("path.app.nav")}
            tabs={tabsWithGuide}
            activeId={tab}
            onChange={handleTabChange}
            trailing={<GuideTriggerButton open={guide.open} onToggle={guide.toggle} attention={pathEmpty} />}
          />
        </div>
        {marketOpen === "identities" ? (
          <SubPageShell
            className="path-market-subpage"
            backLabel={pt("path.identity.backToList")}
            onBack={() => setMarketOpen("none")}
            title={pt("path.market.sourceIdentity")}
          >
            <MarketPanel
              bookmark="identity"
              active={marketOpen === "identities"}
              surface={surface}
              onInstalled={async () => {
                const refreshed = await refreshSummary();
                setWorkbenchRefreshKey((n) => n + 1);
                if (!refreshed) {
                  toast.push({ tone: "warn", text: pt("path.market.refreshWarn") });
                }
              }}
              onViewLocal={(target) => {
                if (target.kind === "identity") openLocalIdentity(target.id);
              }}
              onUninstallLocal={
                bridge
                  ? async (target, uninstallOptions) => {
                      if (target.kind !== "identity") return;
                      await bridge.invoke("market.uninstall", {
                        type: "identity_template",
                        localId: target.id,
                        removeBrowsers: Boolean(uninstallOptions?.removeBrowsers),
                      });
                      const refreshed = await refreshSummary();
                      setWorkbenchRefreshKey((n) => n + 1);
                      if (!refreshed) {
                        toast.push({ tone: "warn", text: pt("path.market.refreshWarn") });
                      }
                    }
                  : undefined
              }
              renderPostInstallActions={(pkg) =>
                pkg.targets
                  .filter((t) => t.kind === "identity")
                  .map((t) => (
                    <Button
                      key={`path-local-${t.id}`}
                      size="small"
                      variant="primary"
                      onClick={() => openLocalIdentity(t.id)}
                    >
                      {pt("path.market.configureLocal")}
                    </Button>
                  ))
              }
            />
          </SubPageShell>
        ) : marketOpen === "harness" ? (
          <SubPageShell
            className="path-market-subpage"
            backLabel={pt("path.harness.backToList")}
            onBack={() => setMarketOpen("none")}
            title={pt("path.market.sourceHarness")}
          >
            <MarketPanel
              bookmark="harness"
              active={marketOpen === "harness"}
              surface={surface}
              onInstalled={async (result) => {
                const release = result.target.pluginRelease;
                if (!release) throw new Error(pt("path.harness.missingPluginReceipt"));
                const refreshed = await refreshSummary();
                setHarnessRefreshKey((n) => n + 1);
                setWorkbenchRefreshKey((n) => n + 1);
                if (!refreshed) {
                  toast.push({ tone: "warn", text: pt("path.market.refreshWarn") });
                }
              }}
              onViewLocal={() => {
                setMarketOpen("none");
                setHarnessRefreshKey((n) => n + 1);
                setWorkbenchRefreshKey((n) => n + 1);
              }}
              onUninstallLocal={
                bridge
                  ? async (target) => {
                      if (target.kind !== "plugin") return;
                      await bridge.invoke("market.plugin.uninstall", {
                        pluginId: target.id,
                        expectedType: "harness_adapter",
                      });
                      const refreshed = await refreshSummary();
                      setHarnessRefreshKey((n) => n + 1);
                      setWorkbenchRefreshKey((n) => n + 1);
                      if (!refreshed) {
                        toast.push({ tone: "warn", text: pt("path.market.refreshWarn") });
                      }
                    }
                  : undefined
              }
              renderPostInstallActions={(pkg) =>
                pkg.type === "harness_adapter" ? (
                  <Button
                    size="small"
                    variant="primary"
                    onClick={() => {
                      setMarketOpen("none");
                      setHarnessRefreshKey((n) => n + 1);
                      setWorkbenchRefreshKey((n) => n + 1);
                      setHarnessFocus({ seq: ++focusSeqRef.current, scan: true });
                    }}
                  >
                    {pt("path.harness.postInstallScan")}
                  </Button>
                ) : null
              }
            />
          </SubPageShell>
        ) : null}
      </main>
    </>
  );
}
