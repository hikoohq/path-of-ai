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
  StatusBar,
  useHostSurface,
  usePaperToast,
  useProgressiveGuideState,
  useUiBridge,
  useUiEvent,
  useUiLocale,
  type BaseHarnessSubTab,
  type GuideStep,
  type HarnessManagerFocusRequest,
  type IdentityQuickLaunchResult,
  type IdentityWorkbenchFocusRequest,
  type IdentityWorkbenchItem,
  type PaperTabItem,
} from "@hikoo-core/ai-weaver-ui/react";
import { CliWorkbench } from "@hikoo-core/ai-weaver-ui/terminal";
import { pt } from "./i18n.js";
import { buildIdentityMoreActions } from "../../src/identity-actions.js";
import { refKey, type IdentityCatalog, type IdentityItem } from "./identity-model.js";
import { PathUsageTab } from "./components/PathUsageTab.js";

type PathTabId = "identities" | "harness" | "usage" | "cli-workbench" | "settings";

const EMPTY_CATALOG: IdentityCatalog = {
  identities: [],
  harnesses: [],
  tools: [],
  gateways: [],
  issues: [],
};

function normalizeBaseSubTab(raw: unknown): BaseHarnessSubTab | undefined {
  if (raw === "overview") return "install";
  if (raw === "install" || raw === "accounts" || raw === "native" || raw === "launch") return raw;
  return undefined;
}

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

  const [tab, setTab] = useState<PathTabId>("identities");
  const [catalog, setCatalog] = useState<IdentityCatalog>(EMPTY_CATALOG);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);

  const [workbenchRefreshKey, setWorkbenchRefreshKey] = useState(0);
  const [harnessRefreshKey, setHarnessRefreshKey] = useState(0);
  const [usageRefreshSeq, setUsageRefreshSeq] = useState(0);
  const [workbenchFocus, setWorkbenchFocus] = useState<IdentityWorkbenchFocusRequest | null>(null);
  const [harnessFocus, setHarnessFocus] = useState<HarnessManagerFocusRequest | null>(null);
  const [marketOpen, setMarketOpen] = useState<"identities" | "harness" | null>(null);
  const [cliRunningCount, setCliRunningCount] = useState(0);
  const [cliFocusTerminalId, setCliFocusTerminalId] = useState<string | null>(null);

  const focusSeqRef = useRef(0);
  const catalogSeqRef = useRef(0);
  const catalogRef = useRef<IdentityCatalog>(catalog);
  catalogRef.current = catalog;
  const pendingFocusRef = useRef<{
    seq: number;
    itemId: string;
    baseSubTab?: BaseHarnessSubTab;
  } | null>(null);

  const setStatus = useCallback((text: string, isError = false) => {
    setStatusMessage(text);
    setStatusIsError(isError);
  }, []);

  useEffect(() => {
    setStatusMessage("");
    setStatusIsError(false);
  }, [locale]);

  const refreshSummary = useCallback(async (): Promise<IdentityCatalog | null> => {
    if (!bridge) return null;
    const seq = ++catalogSeqRef.current;
    try {
      const next = await bridge.invoke<IdentityCatalog>("core.identities.catalog", { includeDocument: true });
      if (seq !== catalogSeqRef.current) return null;
      catalogRef.current = next;
      setCatalog(next);
      setLastSync(new Date());
      return next;
    } catch {
      // Workbench displays inline error notices.
      return null;
    }
  }, [bridge]);

  useEffect(() => {
    void refreshSummary();
  }, [refreshSummary]);

  const clearPendingFocus = useCallback(() => {
    pendingFocusRef.current = null;
  }, []);

  const focusWorkbench = useCallback((ref: CoreIdentityRef, baseSubTab?: BaseHarnessSubTab) => {
    pendingFocusRef.current = null;
    setMarketOpen(null);
    setTab("identities");
    setWorkbenchFocus({ seq: ++focusSeqRef.current, ref, ...(baseSubTab ? { baseSubTab } : {}) });
  }, []);

  const openLocalIdentity = useCallback(
    (identityId: string) => {
      setWorkbenchRefreshKey((n) => n + 1);
      focusWorkbench({ identity: identityId });
    },
    [focusWorkbench],
  );

  const focusWorkbenchScan = useCallback((returnPageId?: ShellFocusPayload["returnPageId"]) => {
    pendingFocusRef.current = null;
    setMarketOpen(null);
    setTab("identities");
    setWorkbenchFocus({
      seq: ++focusSeqRef.current,
      scan: true,
      ...(returnPageId ? { returnPageId } : {}),
    });
  }, []);

  useUiEvent<ShellFocusPayload>("shell.focus", (focus) => {
    if (!focus) return;
    if (focus.tab === "harness") {
      clearPendingFocus();
      setTab("harness");
      setMarketOpen(null);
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
      setMarketOpen(null);
      setTab("usage");
      setUsageRefreshSeq((n) => n + 1);
      return;
    }
    if (focus.tab === "identities" && !focus.itemId) {
      clearPendingFocus();
      setTab("identities");
      setMarketOpen(null);
      return;
    }
    if (focus.tab === "cli-workbench" && surface === "standalone") {
      clearPendingFocus();
      setMarketOpen(null);
      setTab("cli-workbench");
      if (focus.itemId) setCliFocusTerminalId(focus.itemId);
      return;
    }
    if (focus.itemId) {
      const targetId = focus.itemId;
      const baseSubTab = normalizeBaseSubTab(focus.tab);
      const current = catalogRef.current;
      const isHarness = current.harnesses.some((h) => h.id === targetId);
      const isDerived = current.identities.some((item) => !item.default && item.ref.identity === targetId);
      if (isDerived) {
        openLocalIdentity(targetId);
        return;
      }
      if (isHarness || baseSubTab) {
        focusWorkbench({ harness: targetId }, baseSubTab);
        return;
      }
      // Target not yet in parent catalog (initial load in progress or newly downloaded identity):
      // switch to identities, refresh once, and replay only the latest focus request.
      const reqSeq = ++focusSeqRef.current;
      pendingFocusRef.current = { seq: reqSeq, itemId: targetId, baseSubTab };
      setTab("identities");
      setWorkbenchRefreshKey((n) => n + 1);
      void refreshSummary().then((fresh) => {
        if (pendingFocusRef.current?.seq !== reqSeq) return;
        pendingFocusRef.current = null;
        const latest = fresh ?? catalogRef.current;
        if (latest.identities.some((item) => !item.default && item.ref.identity === targetId)) {
          openLocalIdentity(targetId);
        } else if (latest.harnesses.some((h) => h.id === targetId)) {
          focusWorkbench({ harness: targetId }, baseSubTab);
        } else {
          const msg = pt("path.focus.notFound", { id: targetId });
          setStatus(msg, true);
          toast.push({ tone: "warn", text: msg });
        }
      });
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
      setMarketOpen(null);
      setTab(next);
      setStatus("");
      if (next === "identities") {
        void refreshSummary();
        setWorkbenchRefreshKey((n) => n + 1);
      } else if (next === "harness") {
        void refreshSummary();
        setHarnessRefreshKey((n) => n + 1);
      } else if (next === "usage") {
        setUsageRefreshSeq((n) => n + 1);
      }
    },
    [clearPendingFocus, refreshSummary, setStatus, tab],
  );

  const handleIdentityLaunched = useCallback(
    (result: IdentityQuickLaunchResult) => {
      if (result.mode === "desktop") {
        const name = result.identityName || result.identityRef.identity || result.identityRef.harness || "Desktop";
        setStatus(
          result.directoryApplied === false
            ? pt("path.status.desktopOpenedMain", { name })
            : pt("path.status.desktopOpened", { name }),
        );
        return;
      }
      if (result.mode !== "embedded") return;
      if (surface === "standalone") {
        if (result.terminalId) setCliFocusTerminalId(result.terminalId);
        setTab("cli-workbench");
      } else {
        void bridge
          ?.invoke("shell.navigate", {
            pageId: "cli-workbench",
            ...(result.terminalId ? { itemId: result.terminalId } : {}),
          })
          .catch(() => undefined);
      }
    },
    [bridge, setStatus, surface],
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
        const msg = pt("path.publish.overlayUnavailable");
        setStatus(msg, true);
        toast.push({ tone: "warn", text: msg });
      },
    });
  }, [bridge, setStatus, surface, toast]);

  const tabs: PaperTabItem[] = [
    {
      id: "identities",
      label: pt("path.tab.identities"),
      icon: <svg className="icon" aria-hidden="true"><use href="#i-id-card" /></svg>,
      content: marketOpen === "identities" ? (
        <div className="path-market-source">
          <MarketPanel
            bookmark="identity"
            active={tab === "identities" && marketOpen === "identities"}
            surface={surface}
            onBack={() => setMarketOpen(null)}
            backLabel={pt("path.identity.backToList")}
            onInstalled={async () => {
              const refreshed = await refreshSummary();
              setWorkbenchRefreshKey((n) => n + 1);
              if (!refreshed) {
                const warn = pt("path.market.refreshWarn");
                setStatus(warn, true);
                toast.push({ tone: "warn", text: warn });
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
                      const warn = pt("path.market.refreshWarn");
                      setStatus(warn, true);
                      toast.push({ tone: "warn", text: warn });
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
        </div>
      ) : (
        <div className="paper-scroll-body path-panel-body path-panel-body--workbench">
          <div className="sp-instrument path-instrument">
            <IdentityWorkbench
              surface={surface}
              active={tab === "identities"}
              focusRequest={workbenchFocus}
              refreshKey={workbenchRefreshKey}
              onOpenMarket={() => setMarketOpen("identities")}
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
                  const saved = change.savedIdentity as unknown as IdentityItem;
                  const savedKey = refKey(saved.ref);
                  catalogSeqRef.current += 1;
                  setCatalog((prev) => {
                    const next: IdentityCatalog = {
                      ...prev,
                      identities: prev.identities.map((entry) => (refKey(entry.ref) === savedKey ? saved : entry)),
                    };
                    catalogRef.current = next;
                    return next;
                  });
                  setLastSync(new Date());
                  return;
                }
                void refreshSummary();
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
      content: marketOpen === "harness" ? (
        <div className="path-market-source">
          <MarketPanel
            bookmark="harness"
            active={tab === "harness" && marketOpen === "harness"}
            surface={surface}
            onBack={() => setMarketOpen(null)}
            backLabel={pt("path.harness.backToList")}
            onInstalled={async (result) => {
              const release = result.target.pluginRelease;
              if (!release) throw new Error(pt("path.harness.missingPluginReceipt"));
              const refreshed = await refreshSummary();
              setHarnessRefreshKey((n) => n + 1);
              setWorkbenchRefreshKey((n) => n + 1);
              if (!refreshed) {
                const warn = pt("path.market.refreshWarn");
                setStatus(warn, true);
                toast.push({ tone: "warn", text: warn });
              }
            }}
            onViewLocal={() => {
              setMarketOpen(null);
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
                      const warn = pt("path.market.refreshWarn");
                      setStatus(warn, true);
                      toast.push({ tone: "warn", text: warn });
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
                    setMarketOpen(null);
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
        </div>
      ) : (
        <div className="paper-scroll-body path-panel-body path-panel-body--workbench">
          <div className="sp-instrument path-instrument">
            <HarnessManagerPanel
              active={tab === "harness"}
              focusRequest={harnessFocus}
              refreshKey={harnessRefreshKey}
              onOpenMarket={() => setMarketOpen("harness")}
              onChanged={() => {
                void refreshSummary();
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
          active={tab === "usage"}
          harnesses={catalog.harnesses}
          adapterCapabilities={catalog.adapterCapabilities}
          refreshSeq={usageRefreshSeq}
          onOpenHarnessAccounts={(harnessId) => focusWorkbench({ harness: harnessId }, "accounts")}
          onStatus={setStatus}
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
            active={tab === "cli-workbench"}
            focusTerminalId={cliFocusTerminalId}
            onRunningCountChange={setCliRunningCount}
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
  const firstHarness = catalog.harnesses[0];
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
          ? pt("path.guide.sScanReady", { count: catalog.harnesses.length })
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
        onAction: () => {
          setTab("identities");
          setMarketOpen("identities");
        },
      },
    ];
  }, [catalog.harnesses.length, counts.custom, firstHarness, focusWorkbenchScan, hasMarketIdentity, locale]);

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

  const effectiveStatusMessage =
    statusMessage || (catalog.issues.length > 0 ? pt("path.status.readIssues", { count: catalog.issues.length }) : "");
  const effectiveStatusIsError = statusMessage ? statusIsError : catalog.issues.length > 0;

  return (
    <>
      <main className="path-root" id="path-page" data-dialog-inert-root="">
        <PaperTabs
          className="path-tabgroup"
          ariaLabel={pt("path.app.nav")}
          tabs={tabsWithGuide}
          activeId={tab}
          onChange={handleTabChange}
          trailing={<GuideTriggerButton open={guide.open} onToggle={guide.toggle} attention={pathEmpty} />}
        />
        {marketOpen !== tab && tab !== "cli-workbench" && (
          <div className="path-statusbar-wrap">
            <StatusBar
              start={
                <>
                  <span>{pt("path.status.summary", { custom: counts.custom, defaults: counts.defaults })}</span>
                  {counts.pendingSetup > 0 && (
                    <span className="path-status-extra">
                      {pt("path.status.pendingSetup", { count: counts.pendingSetup })}
                    </span>
                  )}
                  {counts.issues > 0 && (
                    <span className="path-status-extra sp-statusbar-warn">
                      {pt("path.status.issues", { count: counts.issues })}
                    </span>
                  )}
                  {effectiveStatusMessage && (
                    <span
                      className={effectiveStatusIsError ? "path-status-msg sp-statusbar-warn" : "path-status-msg"}
                      title={effectiveStatusMessage}
                    >
                      {effectiveStatusMessage}
                    </span>
                  )}
                </>
              }
              end={<span className="path-status-end">{pt("path.status.end")}</span>}
              clock={lastSync}
              clockLabel={pt("path.status.syncTime")}
            />
          </div>
        )}
      </main>
    </>
  );
}
