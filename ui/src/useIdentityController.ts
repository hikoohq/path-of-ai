import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useUiBridge,
  useUiEvent,
  useUiPreferences,
  type ListDetailMode,
} from "@hikoo-core/ai-weaver-ui/react";
import { pt } from "./i18n.js";
import {
  buildIdentityDocument,
  createDraftFromIdentity,
  errorText,
  identitySupplyMode,
  isEntranceDirty,
  isIdentityBasicDirty,
  isIdentityNativeOptionsDirty,
  isIdentityToolsPromptDirty,
  isIdentityUserTagsDirty,
  readHarnessNativeOptions,
  readIdentityUserTags,
  refKey,
  type IdentityCatalog,
  type IdentityDraft,
  type IdentityItem,
  type NoticeMessage,
} from "./identity-model.js";
import { useHarnessAccounts } from "./useHarnessAccounts.js";

export function isReducedMotionActive(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.getAttribute("data-sp-reduced-motion") === "true") return true;
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

const EMPTY_CATALOG: IdentityCatalog = {
  identities: [],
  harnesses: [],
  tools: [],
  gateways: [],
  adapterProtocols: {},
  adapterCapabilities: {},
  issues: [],
};

const SELF_TAG_TTL_MS = 1500;
const REFRESH_COALESCE_MS = 80;
const RELEVANT_OPENDATA_KINDS = new Set(["identity", "harness", "skill", "mcp", "combination", "gateway"]);

type OpenDataChangedPayload = {
  kind?: string;
  resourceKind?: string;
  id?: string;
};

function markSelfToken(map: Map<string, number[]>, key: string): void {
  const now = Date.now();
  const list = (map.get(key) ?? []).filter((exp) => exp > now);
  list.push(now + SELF_TAG_TTL_MS);
  map.set(key, list);
}

function consumeSelfToken(map: Map<string, number[]>, key: string): boolean {
  const now = Date.now();
  const list = (map.get(key) ?? []).filter((exp) => exp > now);
  if (list.length === 0) {
    map.delete(key);
    return false;
  }
  list.shift();
  if (list.length === 0) map.delete(key);
  else map.set(key, list);
  return true;
}

export function useIdentityController() {
  const bridge = useUiBridge();
  const { preferences } = useUiPreferences();

  const [catalog, setCatalog] = useState<IdentityCatalog>(EMPTY_CATALOG);
  const [selected, setSelected] = useState<IdentityItem | undefined>();
  const [creating, setCreating] = useState(false);
  const [createExiting, setCreateExiting] = useState(false);
  const [draft, setDraft] = useState<IdentityDraft>(() => createDraftFromIdentity(EMPTY_CATALOG));
  const [createDirty, setCreateDirty] = useState(false);
  const [draftChangeToken, setDraftChangeToken] = useState(0);
  const [desktopMode, setDesktopMode] = useState<ListDetailMode>("split");
  const [mobileView, setMobileView] = useState<"list" | "detail">("list");

  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const [actionNotice, setActionNotice] = useState<NoticeMessage | null>(null);
  const [entranceNotice, setEntranceNotice] = useState<NoticeMessage | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const basicDirty = !creating && isIdentityBasicDirty(draft, selected);
  const toolsPromptDirty = !creating && isIdentityToolsPromptDirty(draft, selected);
  const tagsDirty = !creating && isIdentityUserTagsDirty(draft, selected);
  const nativeDirty = !creating && isIdentityNativeOptionsDirty(draft, selected, catalog);
  const dirty = creating ? createDirty : (basicDirty || toolsPromptDirty || tagsDirty || nativeDirty);
  const [terminalBusy, setTerminalBusy] = useState(false);
  const [desktopBusy, setDesktopBusy] = useState(false);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [copyTarget, setCopyTarget] = useState<IdentityItem | null>(null);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyError, setCopyError] = useState<unknown>(null);
  const [removeTarget, setRemoveTarget] = useState<IdentityItem | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<unknown>(null);
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);
  const [editorGen, setEditorGen] = useState(0);
  const [saveGen, setSaveGen] = useState(0);

  const editorGenRef = useRef(0);
  const createSeqRef = useRef(0);
  const exitTimerRef = useRef<number | null>(null);
  const baseDraftRef = useRef<IdentityDraft | undefined>(undefined);
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const creatingRef = useRef(creating);
  creatingRef.current = creating;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const preCreateKeyRef = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.lang = preferences.locale || "zh-CN";
    setStatusMessage("");
    setStatusIsError(false);
  }, [preferences.locale]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const setStatus = useCallback((text: string, isError = false) => {
    setStatusMessage(text);
    setStatusIsError(isError);
  }, []);

  const harnessAccounts = useHarnessAccounts(setStatus);

  const openEditor = useCallback((next?: IdentityItem, nextCatalog?: IdentityCatalog, preserveLayout = false) => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    editorGenRef.current += 1;
    createSeqRef.current += 1;
    setEditorGen(editorGenRef.current);
    setCreateExiting(false);
    setTerminalBusy(false);
    setDesktopBusy(false);
    setBrowserBusy(false);
    if (!next) {
      if (!creatingRef.current) {
        preCreateKeyRef.current = selectedRef.current ? refKey(selectedRef.current.ref) : null;
      }
    } else {
      preCreateKeyRef.current = null;
    }
    dirtyRef.current = false;
    const nextDraft = createDraftFromIdentity(nextCatalog ?? catalogRef.current, next);
    baseDraftRef.current = next ? nextDraft : undefined;
    setSelected(next);
    setCreating(!next);
    setDraft(nextDraft);
    setCreateDirty(false);
    setDraftChangeToken((n) => n + 1);
    setActionNotice(null);
    setEntranceNotice(null);
    if (!preserveLayout) {
      setMobileView("detail");
      setDesktopMode((prev) => (prev === "list" ? "split" : prev));
    }
  }, []);

  const clearSelection = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    editorGenRef.current += 1;
    createSeqRef.current += 1;
    preCreateKeyRef.current = null;
    setEditorGen(editorGenRef.current);
    setCreateExiting(false);
    setTerminalBusy(false);
    setDesktopBusy(false);
    setBrowserBusy(false);
    dirtyRef.current = false;
    baseDraftRef.current = undefined;
    setSelected(undefined);
    setCreating(false);
    setDraft(createDraftFromIdentity(catalogRef.current));
    setCreateDirty(false);
    setDraftChangeToken((n) => n + 1);
    setActionNotice(null);
    setEntranceNotice(null);
    setMobileView("list");
  }, []);

  const cancelCreate = useCallback(
    (after?: () => void) => {
      createSeqRef.current += 1;
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      const finish = () => {
        const restoreKey = after ? null : preCreateKeyRef.current;
        preCreateKeyRef.current = null;
        if (restoreKey) {
          const prev = catalogRef.current.identities.find((entry) => refKey(entry.ref) === restoreKey);
          if (prev) {
            openEditor(prev, catalogRef.current, true);
            return;
          }
        }
        clearSelection();
        after?.();
      };
      if (isReducedMotionActive()) {
        finish();
        return;
      }
      setCreateExiting(true);
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        finish();
      }, 150);
    },
    [clearSelection, openEditor],
  );

  const withDiscardGuard = useCallback((next: () => void) => {
    if (!dirtyRef.current) next();
    else setPendingDiscard(() => next);
  }, []);

  const resetDraftToSelected = useCallback(() => {
    const nextDraft = createDraftFromIdentity(catalogRef.current, selectedRef.current);
    baseDraftRef.current = selectedRef.current ? nextDraft : undefined;
    dirtyRef.current = false;
    setCreateDirty(false);
    setDraft(nextDraft);
    setDraftChangeToken((n) => n + 1);
    setActionNotice(null);
  }, []);

  const refreshSeqRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!bridge) return;
    const seq = ++refreshSeqRef.current;
    setRefreshing(true);
    try {
      const next = await bridge.invoke<IdentityCatalog>("identities.list");
      if (seq !== refreshSeqRef.current) return;
      setCatalog(next);
      setLastSync(new Date());

      const prevCatalog = catalogRef.current;
      const current = selectedRef.current;
      if (current && !creatingRef.current) {
        const latest = next.identities.find((entry) => refKey(entry.ref) === refKey(current.ref));
        if (latest) {
          setSelected(latest);
          const harnessId = latest.ref.harness ?? String(latest.document.harness ?? "");
          const prevNative = readHarnessNativeOptions(prevCatalog, harnessId);
          const nextNative = readHarnessNativeOptions(next, harnessId);
          const serverChanged =
            JSON.stringify(latest.document) !== JSON.stringify(current.document) ||
            JSON.stringify(readIdentityUserTags(latest)) !== JSON.stringify(readIdentityUserTags(current)) ||
            prevNative.nativeExtensions !== nextNative.nativeExtensions ||
            prevNative.shareNativeAssets !== nextNative.shareNativeAssets;
          if (serverChanged) {
            const fresh = createDraftFromIdentity(next, latest);
            baseDraftRef.current = fresh;
            setDraft((prev) => {
              const keepBasic = isIdentityBasicDirty(prev, current);
              const keepTools = isIdentityToolsPromptDirty(prev, current);
              const keepTags = isIdentityUserTagsDirty(prev, current);
              const keepNative = isIdentityNativeOptionsDirty(prev, current, prevCatalog);
              if (!keepBasic && !keepTools && !keepTags && !keepNative) return fresh;
              return {
                ...fresh,
                ...(keepBasic
                  ? {
                      name: prev.name,
                      avatar: prev.avatar,
                      harness: prev.harness,
                      model: prev.model,
                      reasoningEffort: prev.reasoningEffort,
                      supplyMode: prev.supplyMode,
                      accountId: prev.accountId,
                      gateway: prev.gateway,
                    }
                  : {}),
                ...(keepTools ? { tools: prev.tools, systemPrompt: prev.systemPrompt } : {}),
                ...(keepTags ? { draftUserTags: prev.draftUserTags } : {}),
                ...(keepNative
                  ? { nativeExtensions: prev.nativeExtensions, shareNativeAssets: prev.shareNativeAssets }
                  : {}),
              };
            });
          }
        } else if (!dirtyRef.current) {
          setSelected(undefined);
          setMobileView("list");
        }
      } else if (creatingRef.current && !dirtyRef.current && next.harnesses[0]) {
        setDraft((prev) => (prev.harness ? prev : { ...prev, harness: next.harnesses[0].id }));
      }

      if (next.issues.length > 0) {
        setStatus(pt("path.status.readIssues", { count: next.issues.length }), true);
      }
    } catch (error) {
      if (seq !== refreshSeqRef.current) return;
      const message = errorText(error);
      setStatus(message, true);
      setActionNotice({ tone: "error", text: message });
    } finally {
      if (seq === refreshSeqRef.current) setRefreshing(false);
    }
  }, [bridge, setStatus]);

  const selfTagEventsRef = useRef<Map<string, number[]>>(new Map());
  const refreshTimerRef = useRef<number | null>(null);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) return;
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      void refreshRef.current();
    }, REFRESH_COALESCE_MS);
  }, []);

  useEffect(
    () => () => {
      createSeqRef.current += 1;
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => { void refresh(); }, [refresh]);

  useUiEvent<OpenDataChangedPayload>("opendata.changed", (payload) => {
    if (payload?.kind === "user-tags") {
      if (payload.resourceKind !== "identity" && payload.resourceKind !== "harness") return;
      if (payload.id && consumeSelfToken(selfTagEventsRef.current, `${payload.kind}:${payload.resourceKind}:${payload.id}`)) {
        return;
      }
      scheduleRefresh();
      return;
    }
    if (
      payload?.kind === "identity" &&
      payload.id &&
      consumeSelfToken(selfTagEventsRef.current, `identity:${payload.id}`)
    ) {
      return;
    }
    if (payload?.kind && !RELEVANT_OPENDATA_KINDS.has(payload.kind)) return;
    scheduleRefresh();
  });

  const handleDraftChange = useCallback((updater: (prev: IdentityDraft) => IdentityDraft) => {
    setDraft(updater);
    if (creatingRef.current) setCreateDirty(true);
    setDraftChangeToken((n) => n + 1);
  }, []);

  const handleSave = useCallback(async (options?: { onCreated?: (saved: IdentityItem) => void }) => {
    if (!bridge || saving) return;
    const gen = editorGenRef.current;
    const wasCreating = creatingRef.current;
    const createSeq = createSeqRef.current;
    const target = selectedRef.current;
    const submittedDraft = draftRef.current;
    const stillActive = () =>
      wasCreating ? createSeq === createSeqRef.current && creatingRef.current : gen === editorGenRef.current;
    setSaving(true);
    setActionNotice(null);
    try {
      if (!wasCreating && target?.default) {
        const harnessId = target.ref.harness ?? submittedDraft.harness;
        const matchedHarness = catalogRef.current.harnesses.find((h) => h.id === harnessId) as
          | ((typeof catalogRef.current.harnesses)[number] & {
              defaultModel?: string;
              defaultReasoningEffort?: string;
            })
          | undefined;
        if (!matchedHarness) return;
        const tokenKey = `user-tags:harness:${matchedHarness.id}`;
        markSelfToken(selfTagEventsRef.current, tokenKey);
        try {
          await bridge.invoke("harnesses.save", {
            id: matchedHarness.id,
            targetId: matchedHarness.targetId,
            entryPath: matchedHarness.entryPath,
            ...(matchedHarness.label ? { label: matchedHarness.label } : {}),
            ...(matchedHarness.defaultModel ? { defaultModel: matchedHarness.defaultModel } : {}),
            ...(matchedHarness.defaultReasoningEffort
              ? { defaultReasoningEffort: matchedHarness.defaultReasoningEffort }
              : {}),
            nativeExtensions: submittedDraft.nativeExtensions,
            shareNativeAssets: submittedDraft.shareNativeAssets,
            userTags: submittedDraft.draftUserTags,
          });
        } catch (err) {
          consumeSelfToken(selfTagEventsRef.current, tokenKey);
          throw err;
        }
        await refresh();
        if (!stillActive()) return;
        const latest = catalogRef.current.identities.find((entry) => refKey(entry.ref) === refKey(target.ref));
        if (latest) {
          selectedRef.current = latest;
          setSelected(latest);
          const fresh = createDraftFromIdentity(catalogRef.current, latest);
          baseDraftRef.current = fresh;
          setDraft((prev) => (prev === submittedDraft ? fresh : prev));
        }
        setSaveGen((n) => n + 1);
        setDraftChangeToken((n) => n + 1);
        setActionNotice({ tone: "ok", text: pt("path.status.savedDoc") });
        setStatus(pt("path.status.saved"));
        return;
      }

      const id = wasCreating ? submittedDraft.id.trim() : (target?.ref.identity ?? submittedDraft.id.trim());
      const includeTags = wasCreating
        ? submittedDraft.draftUserTags.length > 0
        : isIdentityUserTagsDirty(submittedDraft, target);
      const tokenKey = id ? `user-tags:identity:${id}` : "";
      const identityTokenKey = !wasCreating && id ? `identity:${id}` : "";
      if (includeTags && tokenKey) markSelfToken(selfTagEventsRef.current, tokenKey);
      if (identityTokenKey) markSelfToken(selfTagEventsRef.current, identityTokenKey);
      let saved: IdentityItem;
      try {
        saved = await bridge.invoke<IdentityItem>("identities.save", {
          id,
          document: buildIdentityDocument(submittedDraft, target, wasCreating ? undefined : baseDraftRef.current),
          create: wasCreating,
          ...(includeTags ? { userTags: submittedDraft.draftUserTags } : {}),
        });
      } catch (err) {
        if (includeTags && tokenKey) consumeSelfToken(selfTagEventsRef.current, tokenKey);
        if (identityTokenKey) consumeSelfToken(selfTagEventsRef.current, identityTokenKey);
        throw err;
      }
      if (!stillActive()) {
        await refresh();
        if (wasCreating) setStatus(pt("path.status.created", { name: saved.name }));
        return;
      }
      if (wasCreating) {
        await refresh();
        if (!stillActive()) {
          setStatus(pt("path.status.created", { name: saved.name }));
          return;
        }
        options?.onCreated?.(saved);
        openEditor(saved);
      } else {
        const entityKey = refKey(saved.ref);
        selectedRef.current = saved;
        setSelected(saved);
        const fresh = createDraftFromIdentity(catalogRef.current, saved);
        baseDraftRef.current = fresh;
        setDraft((prev) => (prev === submittedDraft ? fresh : prev));
        setCatalog((prev) => ({
          ...prev,
          identities: prev.identities.map((entry) => (refKey(entry.ref) === entityKey ? saved : entry)),
        }));
        setDraftChangeToken((n) => n + 1);
      }
      setSaveGen((n) => n + 1);
      setActionNotice({ tone: "ok", text: pt("path.status.savedDoc") });
      setStatus(pt("path.status.saved"));
    } catch (error) {
      if (!stillActive()) return;
      const message = errorText(error);
      setStatus(message, true);
      setActionNotice({ tone: "error", text: message, error });
    } finally {
      setSaving(false);
    }
  }, [bridge, openEditor, refresh, saving, setStatus]);

  const handleCopySubmit = useCallback(async (newId: string, name: string) => {
    if (!bridge || !copyTarget || copyBusy) return;
    setCopyBusy(true);
    setCopyError(null);
    try {
      const trimmedName = name.trim();
      const copied = await bridge.invoke<IdentityItem>("identities.copy", {
        ...copyTarget.ref,
        newId: newId.trim(),
        ...(trimmedName ? { name: trimmedName } : {}),
      });
      setCopyTarget(null);
      await refresh();
      openEditor(copied);
      setActionNotice({ tone: "ok", text: pt("path.status.copiedName", { name: copied.name }) });
      setStatus(pt("path.status.copied"));
    } catch (error) {
      const message = errorText(error);
      setCopyError(error);
      setStatus(message, true);
    } finally {
      setCopyBusy(false);
    }
  }, [bridge, copyBusy, copyTarget, openEditor, refresh, setStatus]);

  const handleRemoveSubmit = useCallback(async (removeBrowsers: boolean) => {
    if (!bridge || !removeTarget || removeBusy) return;
    setRemoveBusy(true);
    setRemoveError(null);
    try {
      const removedKey = refKey(removeTarget.ref);
      await bridge.invoke("identities.remove", {
        ...removeTarget.ref,
        removeBrowsers,
      });
      setRemoveTarget(null);
      if (selectedRef.current && refKey(selectedRef.current.ref) === removedKey) {
        clearSelection();
      }
      await refresh();
      setStatus(pt("path.status.removed"));
    } catch (error) {
      const message = errorText(error);
      setRemoveError(error);
      setStatus(message, true);
    } finally {
      setRemoveBusy(false);
    }
  }, [bridge, clearSelection, refresh, removeBusy, removeTarget, setStatus]);

  const runOpenTerminal = useCallback(async (target: IdentityItem) => {
    if (!bridge) return;
    const isCurrent = selectedRef.current && refKey(selectedRef.current.ref) === refKey(target.ref);
    if (identitySupplyMode(target) === "gateway") {
      const msg = pt("path.status.termGatewayWarn");
      setStatus(msg, true);
      if (isCurrent) setEntranceNotice({ tone: "warn", text: msg });
      return;
    }
    if (isCurrent && !creatingRef.current && isEntranceDirty(draftRef.current, selectedRef.current)) {
      const msg = pt("path.status.termDirtyWarn");
      setStatus(msg, true);
      setEntranceNotice({ tone: "warn", text: msg });
      return;
    }
    const gen = editorGenRef.current;
    if (isCurrent) setTerminalBusy(true);
    try {
      const result = await bridge.invoke<{ opened: boolean; warnings: { code: string }[] }>(
        "locations.openTerminal",
        target.ref,
      );
      const notice: NoticeMessage = result.opened
        ? { tone: "ok", text: pt("path.status.termOpened", { name: target.name }) }
        : { tone: "warn", text: pt("path.status.termFailed") };
      setStatus(notice.text, !result.opened);
      if (isCurrent && gen === editorGenRef.current) setEntranceNotice(notice);
    } catch (error) {
      const message = errorText(error);
      setStatus(message, true);
      if (isCurrent && gen === editorGenRef.current) setActionNotice({ tone: "error", text: message, error });
    } finally {
      if (isCurrent && gen === editorGenRef.current) setTerminalBusy(false);
    }
  }, [bridge, setStatus]);

  const runOpenDesktop = useCallback(async (target: IdentityItem) => {
    if (!bridge) return;
    const isCurrent = selectedRef.current && refKey(selectedRef.current.ref) === refKey(target.ref);
    const mode = identitySupplyMode(target);
    if (mode !== "native") {
      const msg = mode === "gateway"
        ? pt("path.status.desktopGatewayWarn")
        : pt("path.status.desktopIsolatedWarn");
      setStatus(msg, true);
      if (isCurrent) setEntranceNotice({ tone: "warn", text: msg });
      return;
    }
    if (isCurrent && !creatingRef.current && isEntranceDirty(draftRef.current, selectedRef.current)) {
      const msg = pt("path.status.desktopDirtyWarn");
      setStatus(msg, true);
      setEntranceNotice({ tone: "warn", text: msg });
      return;
    }
    const gen = editorGenRef.current;
    if (isCurrent) setDesktopBusy(true);
    try {
      await bridge.invoke("locations.openDesktop", target.ref);
      const notice: NoticeMessage = { tone: "ok", text: pt("path.status.desktopOpened", { name: target.name }) };
      setStatus(notice.text);
      if (isCurrent && gen === editorGenRef.current) setEntranceNotice(notice);
    } catch (error) {
      const message = errorText(error);
      setStatus(message, true);
      if (isCurrent && gen === editorGenRef.current) setEntranceNotice({ tone: "error", text: message, error });
    } finally {
      if (isCurrent && gen === editorGenRef.current) setDesktopBusy(false);
    }
  }, [bridge, setStatus]);

  const runOpenBrowser = useCallback(async (target: IdentityItem) => {
    if (!bridge || target.default) return;
    const isCurrent = selectedRef.current && refKey(selectedRef.current.ref) === refKey(target.ref);
    const gen = editorGenRef.current;
    if (isCurrent) setBrowserBusy(true);
    try {
      const result = await bridge.invoke<{ isolated: boolean; browser?: string }>(
        "browsers.open",
        target.ref,
      );
      const notice: NoticeMessage = result.isolated
        ? {
            tone: "ok",
            text: pt("path.status.browserOpened", {
              name: target.name,
              browser: result.browser ?? pt("path.status.externalBrowser"),
            }),
          }
        : { tone: "warn", text: pt("path.status.browserFallback") };
      setStatus(notice.text);
      if (isCurrent && gen === editorGenRef.current) setEntranceNotice(notice);
    } catch (error) {
      const message = errorText(error);
      setStatus(message, true);
      if (isCurrent && gen === editorGenRef.current) setActionNotice({ tone: "error", text: message, error });
    } finally {
      if (isCurrent && gen === editorGenRef.current) setBrowserBusy(false);
    }
  }, [bridge, setStatus]);

  const handleOpenTerminal = useCallback(async () => {
    if (!selected || terminalBusy) return;
    await runOpenTerminal(selected);
  }, [runOpenTerminal, selected, terminalBusy]);

  const handleOpenDesktop = useCallback(async () => {
    if (!selected || desktopBusy) return;
    await runOpenDesktop(selected);
  }, [desktopBusy, runOpenDesktop, selected]);

  const handleOpenBrowser = useCallback(async () => {
    if (!selected || browserBusy) return;
    await runOpenBrowser(selected);
  }, [browserBusy, runOpenBrowser, selected]);

  const confirmDiscard = useCallback(() => {
    const action = pendingDiscard;
    setPendingDiscard(null);
    if (dirtyRef.current) {
      dirtyRef.current = false;
      setCreateDirty(false);
      if (creatingRef.current) {
        if (action) action();
        else clearSelection();
        return;
      }
      const current = selectedRef.current;
      const latest = current
        ? catalogRef.current.identities.find((entry) => refKey(entry.ref) === refKey(current.ref))
        : undefined;
      if (latest) {
        openEditor(latest, catalogRef.current, true);
      } else {
        clearSelection();
      }
    }
    action?.();
  }, [clearSelection, openEditor, pendingDiscard]);

  const counts = useMemo(() => {
    let custom = 0;
    let defaults = 0;
    let issues = 0;
    for (const entry of catalog.identities) {
      if (entry.default) defaults += 1;
      else custom += 1;
      if (entry.issues.length > 0) issues += 1;
    }
    return { total: catalog.identities.length, custom, defaults, issues };
  }, [catalog.identities]);

  const allTags = useMemo(
    () => [...new Set(catalog.identities.flatMap((entry) => readIdentityUserTags(entry)))].sort(),
    [catalog.identities],
  );

  return {
    catalog, selected, creating, createExiting, draft, dirty, basicDirty, toolsPromptDirty, tagsDirty, nativeDirty, draftChangeToken,
    desktopMode, setDesktopMode, mobileView, setMobileView,
    allTags, lastSync, statusMessage, statusIsError, setStatus,
    actionNotice, entranceNotice, setActionNotice, refreshing, saving, terminalBusy, desktopBusy, browserBusy,
    copyTarget, setCopyTarget, copyBusy, copyError, setCopyError,
    removeTarget, setRemoveTarget, removeBusy, removeError, setRemoveError,
    pendingDiscard, setPendingDiscard, confirmDiscard, editorGen, saveGen, counts,
    refresh, openEditor, clearSelection, cancelCreate, withDiscardGuard,
    resetDraftToSelected, handleDraftChange, handleSave,
    handleCopySubmit, handleRemoveSubmit, handleOpenTerminal, handleOpenDesktop, handleOpenBrowser,
    runOpenTerminal, runOpenDesktop, runOpenBrowser, harnessAccounts,
  };
}
