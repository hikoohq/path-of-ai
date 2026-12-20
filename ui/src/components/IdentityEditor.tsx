import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { isNativeHarnessAccountId } from "@hikoo-core/ai-law-contracts";
import type { Selection } from "@hikoo-core/ai-scroll-spec";
import {
  AccountAuthDialog,
  ActionableErrorNotice,
  AiContextIndicator,
  buildGroupedGatewayOptions,
  formatHarnessAccountDisplayLabel,
  formatHarnessAccountIdDisplay,
  isGatewayCompatibleWithProtocols,
  nativeHarnessAccountBadgeLabel,
  nativeHarnessAccountSubtitle,
  AvatarBadge,
  Button,
  ConfigSectionCard,
  ConfigSubTabPanel,
  ConfigSubTabs,
  CreateGuideBanner,
  DetailBar,
  Field,
  LockedPreviewGrid,
  MarketCategoryList,
  ModelEffortCascader,
  Notice,
  PageSaveBar,
  PaperSegmented,
  PropList,
  QuotaStatusPill,
  SearchInput,
  Select,
  StatusBadge,
  UserTagEditor,
  cmodelTr,
  harnessAccountStateMeta,
  projectQuotaForDisplay,
  resolveDerivedInheritedBaseDefaults,
  resolvePreferredGatewayDefaultModel,
  useHostSurface,
  useModelAndEffortData,
  usePageDraftState,
  useUiLocale,
  type AvatarBadgeStatus,
  type HarnessDetailSubTab,
  type LockedPreviewItem,
  type PageSaveBarDirtySection,
  type PageSaveValidationIssue,
  type PaperSegmentedOption,
  type SelectOptionItem,
} from "@hikoo-core/ai-weaver-ui/react";
import { tr } from "@hikoo-core/ai-weaver-ui";
import { pt } from "../i18n.js";
import {
  createDraftFromIdentity,
  describeIssue,
  domainErrorOverrides,
  evaluateAccountDiagnostic,
  evaluateGatewayDiagnostic,
  formatLoginSource,
  identitySupplyMode,
  isAccountLoginUnsupported,
  isEntranceDirty,
  isNativeFixedAccount,
  launchRouteMode,
  issueTone,
  kindLabel,
  marketSourceLabel,
  readIdentityMarketCategories,
  refKey,
  supportsOpenDesktop,
  type IdentityCatalog,
  type IdentityDraft,
  type IdentityItem,
  type NoticeMessage,
  type SupplyMode,
} from "../identity-model.js";
import type { HarnessAccountsController } from "../useHarnessAccounts.js";
import { AvatarField } from "./AvatarField.js";
import { NativeHarnessSection } from "./NativeHarnessSection.js";

type IdentitySubTab = "basic" | "toolsPrompt" | "access" | "issues";
type AccountInlineNotice =
  | { tone: "info"; kind: "cleared" }
  | { tone: "info"; kind: "created"; label: string }
  | { tone: "ok"; kind: "bound"; label: string };

function renderAccountInlineNotice(notice: AccountInlineNotice): string {
  if (notice.kind === "cleared") return pt("path.field.supplyAccountCleared");
  if (notice.kind === "created") return pt("path.account.createdNotice", { label: notice.label });
  return pt("path.account.boundNotice", { label: notice.label });
}

export interface IdentityEditorProps {
  catalog: IdentityCatalog;
  allTags: string[];
  creating: boolean;
  createExiting?: boolean;
  justCreated?: boolean;
  selected?: IdentityItem;
  draft: IdentityDraft;
  dirty: boolean;
  basicDirty: boolean;
  toolsPromptDirty: boolean;
  tagsDirty: boolean;
  nativeDirty: boolean;
  draftChangeToken: number;
  saving: boolean;
  terminalBusy: boolean;
  desktopBusy: boolean;
  browserBusy: boolean;
  actionNotice: NoticeMessage | null;
  entranceNotice: NoticeMessage | null;
  harnessAccounts: HarnessAccountsController;
  inspectorRef?: RefObject<HTMLDivElement | null>;
  onBack?: () => void;
  onCancelCreate?: () => void;
  onResetDraft: () => void;
  onDraftChange: (updater: (prev: IdentityDraft) => IdentityDraft) => void;
  onSave: () => void;
  onOpenPublish?: () => void;
  onJumpHarnessTab?: () => void;
  onJumpHarnessSlot: (harnessId: string, subTab?: HarnessDetailSubTab) => void;
  onCopy: () => void;
  onRemove: () => void;
  onOpenTerminal: () => void;
  onOpenDesktop: () => void;
  onOpenBrowser: () => void;
}

export const IdentityEditor = memo(function IdentityEditor({
  catalog, allTags, creating, createExiting = false, justCreated = false, selected, draft: draftProp, dirty: dirtyProp,
  basicDirty, toolsPromptDirty, tagsDirty, nativeDirty, draftChangeToken, saving,
  terminalBusy, desktopBusy, browserBusy, actionNotice, entranceNotice, harnessAccounts, inspectorRef, onBack, onCancelCreate,
  onResetDraft, onDraftChange, onSave, onOpenPublish, onJumpHarnessTab,
  onJumpHarnessSlot, onCopy, onRemove, onOpenTerminal, onOpenDesktop, onOpenBrowser,
}: IdentityEditorProps) {
  const locale = useUiLocale();
  const surface = useHostSurface();
  const idPrefix = useId();
  const entityKey = creating ? "__create__" : (selected ? refKey(selected.ref) : "__empty__");
  const serverSnapshot = useMemo(
    () => createDraftFromIdentity(catalog, creating ? undefined : selected),
    [catalog, creating, selected],
  );
  const pageDraft = usePageDraftState(serverSnapshot, { entityKey });
  const selfEditRef = useRef(false);
  useEffect(() => {
    if (selfEditRef.current) {
      selfEditRef.current = false;
      return;
    }
    if (!dirtyProp && !creating) {
      pageDraft.replace(draftProp);
    } else {
      pageDraft.setDraft(draftProp);
    }
  }, [creating, dirtyProp, draftProp, pageDraft]);

  const draft = pageDraft.draft;
  const dirty = dirtyProp || pageDraft.dirty;
  const effectiveChangeToken = draftChangeToken + pageDraft.changeToken;
  const updateDraft = useCallback(
    (updater: (prev: IdentityDraft) => IdentityDraft) => {
      selfEditRef.current = true;
      pageDraft.setDraft(updater);
      onDraftChange(updater);
    },
    [onDraftChange, pageDraft],
  );

  const [subTab, setSubTab] = useState<IdentitySubTab>("basic");
  const [toolQuery, setToolQuery] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [accountInlineNotice, setAccountInlineNotice] = useState<AccountInlineNotice | null>(null);
  const [showFieldErrors, setShowFieldErrors] = useState(false);

  useEffect(() => {
    setShowFieldErrors(false);
  }, [entityKey]);

  useEffect(() => {
    if (!creating || !onCancelCreate) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || saving) return;
      if (event.isComposing || event.keyCode === 229) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], .paper-popover, [role="listbox"]')) return;
      event.preventDefault();
      onCancelCreate();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [creating, onCancelCreate, saving]);

  const locked = selected?.default ?? false;
  const issues = selected?.issues ?? [];
  const matchedHarness = catalog.harnesses.find((h) => h.id === draft.harness);
  const harnessTitle = matchedHarness ? (matchedHarness.label ?? matchedHarness.name) : (draft.harness || pt("path.editor.pendingHarness"));
  const displayName = creating
    ? (draft.name.trim() || pt("path.editor.newTitle"))
    : locked && matchedHarness
      ? `${harnessTitle} · ${pt("path.card.native")}`
      : (selected?.name ?? pt("path.editor.newTitle"));
  const avatarTone = locked ? "ink" : "seal";
  const avatarStatus: AvatarBadgeStatus | "" = creating ? "" : issueTone(issues);
  const subtitleText = creating
    ? `${draft.id.trim() || pt("path.editor.pendingId")} · ${harnessTitle}`
    : locked
      ? `${pt("path.editor.nativeDefault")} · ${selected?.ref.harness ?? draft.harness}`
      : `${selected?.ref.identity ?? draft.id} · ${harnessTitle}`;
  const effectiveMode: SupplyMode = locked ? "native" : draft.supplyMode;
  const savedMode: SupplyMode = selected ? identitySupplyMode(selected) : "native";
  const savedAccountId = selected ? String(selected.document.accountId ?? "") : "";
  // A fixed native-slot account runs on the local native directory, so desktop launch follows native-route rules.
  const savedLaunchMode: SupplyMode = launchRouteMode(savedMode, savedAccountId);
  const entranceDirty = !creating && isEntranceDirty(draft, selected);
  const loginModeLabel = formatLoginSource(
    catalog,
    effectiveMode,
    draft.gateway,
    draft.accountId,
    harnessAccounts.accountsById,
  );
  const gatewayDiag = evaluateGatewayDiagnostic(catalog, draft, creating, selected);
  const accountDiag = evaluateAccountDiagnostic(catalog, draft, locked, harnessAccounts.accountsById);
  const unsupportedAccount = isAccountLoginUnsupported(catalog, draft.harness);
  const accountDisabledReason = !matchedHarness
    ? pt("path.field.accountNeedHarness")
    : unsupportedAccount
      ? pt("path.field.supplyAccountUnsupported")
      : undefined;
  const canOpenDesktop = supportsOpenDesktop(catalog, draft.harness) && savedLaunchMode === "native";
  const targetAccounts = useMemo(
    () =>
      matchedHarness
        ? harnessAccounts.accounts.filter((acc) => acc.targetId === matchedHarness.targetId)
        : [],
    [harnessAccounts.accounts, matchedHarness],
  );
  const selectedAccount = draft.accountId.trim()
    ? harnessAccounts.accountsById.get(draft.accountId.trim())
    : undefined;
  const selectedGateway = draft.gateway.trim()
    ? catalog.gateways.find((gw) => gw.id === draft.gateway.trim())
    : undefined;
  const matchedCapability = matchedHarness
    ? catalog.adapterCapabilities?.[matchedHarness.targetId]
    : undefined;
  const modelEffort = useModelAndEffortData({
    supplyMode: effectiveMode,
    harnessId: draft.harness,
    accountId: draft.accountId,
    gateway: selectedGateway,
    capabilities: matchedCapability,
    readOnly: locked,
  });
  const gatewayDefaultModel =
    effectiveMode === "gateway"
      ? resolvePreferredGatewayDefaultModel(selectedGateway, matchedCapability?.supportedModelProtocols)
      : undefined;
  const harnessDefaults = matchedHarness as
    | (typeof matchedHarness & { defaultModel?: string; defaultReasoningEffort?: string })
    | undefined;
  const { inheritedBaseModel, inheritedBaseEffort } = resolveDerivedInheritedBaseDefaults({
    supplyMode: effectiveMode,
    harnessDefaultModel: harnessDefaults?.defaultModel,
    harnessDefaultEffort: harnessDefaults?.defaultReasoningEffort,
  });
  const effectiveModel = draft.model.trim() || gatewayDefaultModel || inheritedBaseModel || "";
  const activeHarnessId = selected?.ref.harness ?? draft.harness;
  const rawActiveQuota =
    effectiveMode === "account"
      ? (selectedAccount?.quota ?? null)
      : effectiveMode === "native" && activeHarnessId
        ? (harnessAccounts.harnessQuotasById.get(activeHarnessId) ?? null)
        : null;
  const activeQuota = projectQuotaForDisplay(rawActiveQuota);
  const activeQuotaSubTab: HarnessDetailSubTab = effectiveMode === "account" ? "accounts" : "overview";
  const activeQuotaEmphasized = activeQuota?.state === "low" || activeQuota?.state === "exhausted";
  const hasInlineQuotaPill =
    subTab === "basic" ||
    (subTab === "access" && !locked && effectiveMode === "account" && Boolean(selectedAccount));

  const idFieldId = `${idPrefix}-id`;
  const harnessFieldId = `${idPrefix}-harness`;
  const accountFieldId = `${idPrefix}-account`;
  const gatewayFieldId = `${idPrefix}-gateway`;

  const validationIssues = useMemo<PageSaveValidationIssue[]>(() => {
    void locale;
    const list: PageSaveValidationIssue[] = [];
    if (creating && !draft.id.trim()) {
      list.push({
        fieldId: idFieldId,
        label: pt("path.field.id"),
        message: pt("path.validation.idRequired"),
        tabId: "basic",
      });
    }
    if ((creating || !locked) && !draft.harness.trim()) {
      list.push({
        fieldId: harnessFieldId,
        label: pt("path.field.harness"),
        message: pt("path.validation.harnessRequired"),
        tabId: "basic",
      });
    }
    if (!locked && draft.supplyMode === "account" && !draft.accountId.trim()) {
      list.push({
        fieldId: accountFieldId,
        label: pt("path.field.account"),
        message: pt("path.field.accountNeedSelect"),
        tabId: "basic",
      });
    }
    if (!locked && draft.supplyMode === "gateway" && !draft.gateway.trim()) {
      list.push({
        fieldId: gatewayFieldId,
        label: pt("path.field.gateway"),
        message: pt("path.validation.gatewayRequired"),
        tabId: "basic",
      });
    }
    return list;
  }, [accountFieldId, creating, draft.accountId, draft.gateway, draft.harness, draft.id, draft.supplyMode, gatewayFieldId, harnessFieldId, idFieldId, locale, locked]);

  const fieldErrorById = useMemo(() => {
    const map = new Map<string, string>();
    if (!showFieldErrors) return map;
    for (const issue of validationIssues) {
      if (!map.has(issue.fieldId)) map.set(issue.fieldId, issue.message);
    }
    return map;
  }, [showFieldErrors, validationIssues]);

  const basicHasValidationError =
    (showFieldErrors || dirty) && validationIssues.some((issue) => issue.tabId === "basic");

  const supplyModeOptions = useMemo<readonly PaperSegmentedOption<SupplyMode>[]>(() => {
    void locale;
    return [
      { value: "native", label: pt("path.field.supplyNative") },
      {
        value: "account",
        label: pt("path.field.supplyAccount"),
        disabled: !locked && unsupportedAccount,
        title: !locked && unsupportedAccount ? pt("path.field.supplyAccountUnsupported") : undefined,
      },
      { value: "gateway", label: pt("path.field.supplyGateway") },
    ];
  }, [locale, locked, unsupportedAccount]);

  const accountOptions = useMemo<SelectOptionItem[]>(() => {
    void locale;
    const opts: SelectOptionItem[] = targetAccounts.map((acc) => {
      const stateMeta = harnessAccountStateMeta(acc.lastAuthState, Boolean(acc.pendingFlow));
      const usedText = pt("path.account.usedByShort", { count: acc.usedBy.length });
      if (acc.isNative === true) {
        return {
          value: acc.id,
          label: `${formatHarnessAccountDisplayLabel(acc)} · ${nativeHarnessAccountSubtitle(acc)} · ${usedText}`,
          description: pt("path.account.nativeReadonlyNote"),
        };
      }
      const detail = acc.accountLabel || stateMeta.label;
      return {
        value: acc.id,
        label: `${acc.label} · ${detail} · ${usedText}`,
      };
    });
    const currentId = draft.accountId.trim();
    if (currentId && !opts.some((o) => o.value === currentId)) {
      opts.push({
        value: currentId,
        label: pt("path.prop.missingAccount"),
        description: isNativeHarnessAccountId(currentId)
          ? formatHarnessAccountIdDisplay(currentId, harnessAccounts.accountsById)
          : currentId,
      });
    }
    return opts;
  }, [targetAccounts, draft.accountId, locale, harnessAccounts.accountsById]);

  const harnessOptions = useMemo<SelectOptionItem[]>(() => {
    void locale;
    const opts: SelectOptionItem[] = catalog.harnesses.map((h) => ({
      value: h.id,
      label: h.label ?? h.name,
    }));
    if (draft.harness && !opts.some((o) => o.value === draft.harness)) {
      opts.push({
        value: draft.harness,
        label: pt("path.prop.missingHarness"),
        description: draft.harness,
      });
    }
    return opts;
  }, [catalog.harnesses, draft.harness, locale]);

  const gatewayOptions = useMemo<SelectOptionItem[]>(() => {
    void locale;
    const matchedHarness = catalog.harnesses.find((h) => h.id === draft.harness);
    const supported = matchedHarness ? catalog.adapterProtocols?.[matchedHarness.targetId] : undefined;
    const compatible = supported
      ? catalog.gateways.filter((gw) => isGatewayCompatibleWithProtocols(gw, supported))
      : catalog.gateways;
    return buildGroupedGatewayOptions(compatible, {
      supportedProtocols: supported,
      currentGatewayId: draft.gateway,
      missingLabel: () => pt("path.prop.missingGateway"),
    });
  }, [catalog.adapterProtocols, catalog.gateways, catalog.harnesses, draft.gateway, draft.harness, locale]);

  const handleHarnessChange = (nextHarnessId: string) => {
    const nextHarness = catalog.harnesses.find((h) => h.id === nextHarnessId);
    const nextUnsupported = isAccountLoginUnsupported(catalog, nextHarnessId);
    let clearedAccount = false;
    updateDraft((prev) => {
      const prevAccId = prev.accountId.trim();
      const prevAcc = prevAccId ? harnessAccounts.accountsById.get(prevAccId) : undefined;
      const incompatibleAccount =
        Boolean(prevAccId) &&
        (nextUnsupported || !nextHarness || (prevAcc ? prevAcc.targetId !== nextHarness.targetId : true));
      if (incompatibleAccount || (nextUnsupported && prev.supplyMode === "account")) {
        clearedAccount = Boolean(prevAccId) || prev.supplyMode === "account";
        return {
          ...prev,
          harness: nextHarnessId,
          accountId: "",
          supplyMode: nextUnsupported && prev.supplyMode === "account" ? "native" : prev.supplyMode,
        };
      }
      return { ...prev, harness: nextHarnessId };
    });
    setAccountInlineNotice(
      clearedAccount ? { tone: "info", kind: "cleared" } : null,
    );
  };

  const handleSupplyModeChange = (nextMode: SupplyMode) => {
    setAccountInlineNotice(null);
    updateDraft((prev) => ({
      ...prev,
      supplyMode: nextMode,
    }));
  };

  const lockedPreviewItems = useMemo<readonly LockedPreviewItem[]>(() => {
    void locale;
    return [
      { id: "auth", title: pt("path.create.lockAuthTitle"), description: pt("path.create.lockAuthDesc") },
      { id: "entry", title: pt("path.create.lockEntryTitle"), description: pt("path.create.lockEntryDesc") },
      { id: "market", title: pt("path.create.lockMarketTitle"), description: pt("path.create.lockMarketDesc") },
    ];
  }, [locale]);

  const selectedToolKeys = useMemo(
    () => new Set(draft.tools.map((t) => `${t.kind}:${t.id}`)),
    [draft.tools],
  );

  const availableTools = useMemo(() => {
    const q = toolQuery.trim().toLocaleLowerCase();
    return catalog.tools.filter((tool) => !q || `${tool.name} ${tool.id} ${tool.kind}`.toLocaleLowerCase().includes(q));
  }, [catalog.tools, toolQuery]);

  const catalogueToolByKey = useMemo(() => {
    const map = new Map<string, (typeof catalog.tools)[number]>();
    for (const tool of catalog.tools) map.set(`${tool.kind}:${tool.id}`, tool);
    return map;
  }, [catalog.tools]);

  const toggleTool = (kind: Selection["kind"], id: string) => {
    if (locked) return;
    updateDraft((prev) => {
      const exists = prev.tools.some((t) => t.kind === kind && t.id === id);
      const nextTools = exists
        ? prev.tools.filter((t) => !(t.kind === kind && t.id === id))
        : [...prev.tools, { kind, id }];
      return { ...prev, tools: nextTools };
    });
  };

  const entranceNote = locked
    ? canOpenDesktop
      ? pt("path.entrance.noteLockedDesktop")
      : pt("path.entrance.noteLocked")
    : entranceDirty
      ? pt("path.entrance.noteDirty")
      : savedMode === "gateway"
        ? pt("path.entrance.noteGateway")
        : savedMode === "account"
          ? isNativeFixedAccount(savedAccountId, savedMode)
            ? pt("path.entrance.noteAccountNative")
            : pt("path.entrance.noteAccount")
          : canOpenDesktop
            ? pt("path.entrance.noteHarnessDesktop")
            : pt("path.entrance.noteHarness");

  const terminalDisabledTitle = creating
    ? pt("path.entrance.termTipCreate")
    : entranceDirty
      ? pt("path.entrance.termTipDirty")
      : savedMode === "gateway"
        ? pt("path.entrance.termTipGateway")
        : undefined;
  const desktopDisabledTitle = creating
    ? pt("path.entrance.desktopTipCreate")
    : entranceDirty
      ? pt("path.entrance.desktopTipDirty")
      : undefined;

  const dirtySections = useMemo<PageSaveBarDirtySection[]>(() => {
    void locale;
    if (creating) return [];
    const sections: PageSaveBarDirtySection[] = [];
    if (nativeDirty) {
      sections.push({ id: "native", label: pt("path.native.title"), onJump: () => setSubTab("basic") });
    }
    if (basicDirty) {
      sections.push({ id: "basic", label: pt("path.subtab.basic"), onJump: () => setSubTab("basic") });
    }
    if (tagsDirty) {
      sections.push({ id: "tags", label: pt("path.sec.tags.title"), onJump: () => setSubTab("basic") });
    }
    if (toolsPromptDirty) {
      sections.push({ id: "toolsPrompt", label: pt("path.subtab.toolsPrompt"), onJump: () => setSubTab("toolsPrompt") });
    }
    return sections;
  }, [basicDirty, creating, locale, nativeDirty, tagsDirty, toolsPromptDirty]);

  const hasErrorIssue = issues.some((issue) => issue.severity === "error");

  const basicCard = (
    <ConfigSectionCard
      title={pt("path.sec.basic.title")}
      subtitle={pt("path.sec.basic.sub")}
      dirty={!locked && (creating ? dirty : basicDirty)}
      tone={creating ? "highlight" : "default"}
    >
      {creating && <CreateGuideBanner>{pt("path.create.guide")}</CreateGuideBanner>}

      <div className="sp-form">
        <div className="sp-form-row">
          <Field
            label={pt("path.field.id")}
            htmlFor={idFieldId}
            fieldId={idFieldId}
            required={creating}
            hint={creating ? pt("path.field.idHint") : undefined}
            error={fieldErrorById.get(idFieldId)}
          >
            <input
              id={idFieldId}
              className="sp-input sp-input--mono"
              name="id"
              value={locked ? pt("path.field.idNative") : draft.id}
              readOnly={!creating}
              placeholder={pt("path.field.idPlaceholder")}
              onChange={(event) => updateDraft((prev) => ({ ...prev, id: event.target.value }))}
            />
          </Field>
          <Field label={pt("path.field.name")} htmlFor={`${idPrefix}-name`}>
            <input
              id={`${idPrefix}-name`}
              className="sp-input"
              name="name"
              value={draft.name}
              readOnly={locked}
              placeholder={pt("path.field.namePlaceholder")}
              onChange={(event) => updateDraft((prev) => ({ ...prev, name: event.target.value }))}
            />
          </Field>
        </div>

        <AvatarField
          id={`${idPrefix}-avatar`}
          value={draft.avatar}
          displayName={draft.name.trim() || displayName}
          tone={avatarTone}
          readOnly={locked}
          onChange={(avatar) => updateDraft((prev) => ({ ...prev, avatar }))}
          onUploadingChange={setAvatarUploading}
        />

        <Field
          label={pt("path.field.harness")}
          htmlFor={harnessFieldId}
          fieldId={harnessFieldId}
          required
          error={fieldErrorById.get(harnessFieldId)}
          hint={
            !locked && catalog.harnesses.length === 0
              ? surface === "embedded"
                ? pt("path.field.noHarnessEmbedded")
                : pt("path.field.noHarnessStandalone")
              : undefined
          }
        >
          <div className="path-inline-row">
            <Select
              id={harnessFieldId}
              ariaLabel={pt("path.field.harness")}
              options={harnessOptions}
              value={draft.harness}
              placeholder={!draft.harness ? pt("path.field.harnessPlaceholder") : undefined}
              disabled={locked}
              onChange={handleHarnessChange}
            />
            {!locked && surface === "standalone" && onJumpHarnessTab && (
              <Button size="small" variant="quiet" onClick={onJumpHarnessTab}>
                {pt("path.tab.harness")}
              </Button>
            )}
          </div>
        </Field>

        <ModelEffortCascader
          idPrefix={`${idPrefix}-me`}
          modelLabel={pt("path.field.model")}
          effortLabel={pt("path.field.effort")}
          modelValue={draft.model}
          onModelChange={(model) => updateDraft((prev) => ({ ...prev, model }))}
          modelPlaceholder={
            effectiveMode === "gateway"
              ? gatewayDefaultModel
                ? cmodelTr("shared.cmodel.inheritGatewayModel", "留空跟随网关默认（{value}）", {
                    value: gatewayDefaultModel,
                  })
                : cmodelTr("shared.cmodel.inheritGatewayAuto", "留空跟随网关默认模型")
              : inheritedBaseModel
                ? cmodelTr("shared.cmodel.inheritBaseModel", "留空继承基类默认（{value}）", {
                    value: inheritedBaseModel,
                  })
                : pt("path.field.modelPlaceholder")
          }
          effortValue={draft.reasoningEffort}
          onEffortChange={(reasoningEffort) => updateDraft((prev) => ({ ...prev, reasoningEffort }))}
          onPairChange={(model, reasoningEffort) =>
            updateDraft((prev) => ({ ...prev, model, reasoningEffort }))
          }
          effortInheritLabel={
            inheritedBaseEffort
              ? cmodelTr("shared.cmodel.inheritBaseEffort", "留空继承基类默认（{value}）", {
                  value: inheritedBaseEffort,
                })
              : undefined
          }
          grouping={modelEffort.grouping}
          candidates={modelEffort.candidates}
          discovered={modelEffort.discovered}
          capabilities={matchedCapability}
          defaultModelHint={effectiveMode === "gateway" ? gatewayDefaultModel : inheritedBaseModel}
          effectiveModel={effectiveModel}
          loading={modelEffort.loading}
          readOnly={locked}
        />

        <div className="path-supply-box">
          <Field label={pt("path.field.supplyMode")} htmlFor={`${idPrefix}-supply-native`}>
            <PaperSegmented<SupplyMode>
              idPrefix={`${idPrefix}-supply`}
              className="path-supply-segmented"
              fullWidth
              ariaLabel={pt("path.field.supplyModeAria")}
              options={supplyModeOptions}
              value={effectiveMode}
              disabled={locked}
              onChange={handleSupplyModeChange}
            />
          </Field>

          {effectiveMode === "native" && (
            <div className="path-native-supply-row">
              <p className="sp-field-hint">
                {unsupportedAccount && !locked
                  ? `${pt("path.field.supplyNativeHint")} ${pt("path.field.supplyAccountUnsupported")}`
                  : pt("path.field.supplyNativeHint")}
              </p>
              <QuotaStatusPill
                quota={activeQuota}
                onClick={activeHarnessId ? () => onJumpHarnessSlot(activeHarnessId, "overview") : undefined}
              />
            </div>
          )}

          {effectiveMode === "account" && !locked && (
            <>
              <Field
                label={pt("path.field.account")}
                htmlFor={accountFieldId}
                fieldId={accountFieldId}
                error={fieldErrorById.get(accountFieldId)}
                hint={
                  accountDisabledReason ??
                  (targetAccounts.length === 0 && !draft.accountId.trim()
                    ? pt("path.field.accountEmpty")
                    : pt("path.field.accountHint"))
                }
              >
                <div className="path-account-picker-row">
                  <Select
                    id={accountFieldId}
                    ariaLabel={pt("path.field.account")}
                    options={accountOptions}
                    value={draft.accountId}
                    placeholder={pt("path.field.accountPlaceholder")}
                    disabled={!matchedHarness || unsupportedAccount}
                    onChange={(value) => {
                      setAccountInlineNotice(null);
                      updateDraft((prev) => ({ ...prev, supplyMode: "account", accountId: value, gateway: "" }));
                    }}
                  />
                  <Button
                    size="small"
                    variant="primary"
                    data-action="add-account"
                    disabled={!matchedHarness || unsupportedAccount}
                    title={accountDisabledReason}
                    onClick={() => setAddAccountOpen(true)}
                  >
                    {pt("path.account.addBtn")}
                  </Button>
                </div>
              </Field>

              {selectedAccount && (
                <div className="path-account-status-row" data-account-status-row={selectedAccount.id}>
                  <div className="path-account-status-main">
                    {selectedAccount.isNative === true && (
                      <StatusBadge tone="info">{nativeHarnessAccountBadgeLabel()}</StatusBadge>
                    )}
                    {(() => {
                      const meta = harnessAccountStateMeta(
                        selectedAccount.lastAuthState,
                        Boolean(selectedAccount.pendingFlow),
                      );
                      return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
                    })()}
                    <span className="path-account-status-label">
                      {formatHarnessAccountDisplayLabel(selectedAccount)}
                    </span>
                    {selectedAccount.isNative === true ? (
                      <span className="sp-meta">{nativeHarnessAccountSubtitle(selectedAccount)}</span>
                    ) : (
                      selectedAccount.accountLabel && (
                        <span className="sp-mono sp-meta sp-selectable">{selectedAccount.accountLabel}</span>
                      )
                    )}
                    <QuotaStatusPill
                      quota={selectedAccount.quota}
                      onClick={() => onJumpHarnessSlot(draft.harness, "accounts")}
                    />
                  </div>
                  <div className="path-account-status-actions">
                    <Button
                      size="small"
                      data-action="refresh-account-status"
                      busy={harnessAccounts.checkingId === selectedAccount.id}
                      onClick={() => void harnessAccounts.refreshStatus(selectedAccount.id, draft.harness)}
                    >
                      {pt("path.account.refreshBtn")}
                    </Button>
                    <Button
                      size="small"
                      variant="quiet"
                      data-action="manage-harness-accounts"
                      onClick={() => onJumpHarnessSlot(draft.harness, "accounts")}
                    >
                      {pt("path.account.manageBtn")}
                    </Button>
                  </div>
                  {selectedAccount.isNative === true && (
                    <p className="sp-field-hint path-account-native-note">
                      {pt("path.account.nativeReadonlyNote")}
                    </p>
                  )}
                </div>
              )}

              {matchedHarness && !draft.accountId.trim() && !unsupportedAccount && (
                <p className="sp-field-hint">{pt("path.field.accountNeedSelect")}</p>
              )}
            </>
          )}

          {effectiveMode === "gateway" && !locked && (
            <Field
              label={pt("path.field.gateway")}
              htmlFor={gatewayFieldId}
              fieldId={gatewayFieldId}
              error={fieldErrorById.get(gatewayFieldId)}
              hint={pt("path.field.gatewayHint")}
            >
              <Select
                id={gatewayFieldId}
                ariaLabel={pt("path.field.gateway")}
                options={gatewayOptions}
                value={draft.gateway}
                placeholder={pt("path.field.gatewayPlaceholder")}
                disabled={locked}
                onChange={(value) => updateDraft((prev) => ({ ...prev, supplyMode: "gateway", gateway: value, accountId: "" }))}
              />
            </Field>
          )}

          {accountInlineNotice && (
            <div className="path-gateway-diag" aria-live="polite">
              <Notice tone={accountInlineNotice.tone} text={renderAccountInlineNotice(accountInlineNotice)} />
            </div>
          )}

          {gatewayDiag && (
            <div className="path-gateway-diag" aria-live="polite">
              <Notice tone={gatewayDiag.tone} title={gatewayDiag.title} text={gatewayDiag.text} />
            </div>
          )}

          {accountDiag && (
            <div className="path-gateway-diag" aria-live="polite">
              <Notice tone={accountDiag.tone} title={accountDiag.title} text={accountDiag.text} />
            </div>
          )}
        </div>

        {(creating || !selected) && (
          <UserTagEditor
            itemKey="new-identity"
            userTags={draft.draftUserTags}
            suggestions={allTags}
            hint={pt("path.field.tagsCreateHint")}
            onChange={(draftUserTags) => updateDraft((prev) => ({ ...prev, draftUserTags }))}
          />
        )}

        {creating && (
          <Field
            label={
              <>
                {pt("path.field.prompt")}
                <AiContextIndicator tooltip={pt("path.field.promptAiTip")} />
              </>
            }
            htmlFor={`${idPrefix}-prompt-create`}
          >
            <textarea
              id={`${idPrefix}-prompt-create`}
              className="sp-textarea path-textarea"
              name="systemPrompt"
              value={draft.systemPrompt}
              placeholder={pt("path.field.promptPlaceholder")}
              onChange={(event) => updateDraft((prev) => ({ ...prev, systemPrompt: event.target.value }))}
            />
          </Field>
        )}
      </div>
    </ConfigSectionCard>
  );

  const tagsCard = !creating && selected ? (
    <ConfigSectionCard
      title={pt("path.sec.tags.title")}
      subtitle={pt("path.sec.tags.sub")}
      dirty={tagsDirty}
    >
      <div className="sp-form">
        <UserTagEditor
          itemKey={refKey(selected.ref)}
          userTags={draft.draftUserTags}
          suggestions={allTags}
          onChange={(draftUserTags) => updateDraft((prev) => ({ ...prev, draftUserTags }))}
        />
        {selected.fromMarket && (
          <MarketCategoryList
            categories={readIdentityMarketCategories(selected)}
            sourceLabel={marketSourceLabel(selected.marketProvenance)}
            version={selected.marketProvenance?.baseVersion}
            hideWhenEmpty
          />
        )}
      </div>
    </ConfigSectionCard>
  ) : null;

  const toolsPromptCard = (
    <ConfigSectionCard
      title={pt("path.sec.tools.title")}
      count={draft.tools.length}
      subtitle={pt("path.sec.tools.sub")}
      dirty={!locked && (creating ? false : toolsPromptDirty)}
    >
      <div className="sp-field">
        <span className="sp-field-label">{pt("path.tools.label")}</span>
        {!locked && (
          <div className="path-tool-picker" id="tools-picker">
            {catalog.tools.length > 0 && (
              <SearchInput
                value={toolQuery}
                onChange={setToolQuery}
                placeholder={pt("path.tools.search")}
                label={pt("path.tools.filterAria")}
              />
            )}
            {availableTools.length > 0 ? (
              <div className="path-tool-options" role="group" aria-label={pt("path.tools.groupAria")}>
                {availableTools.map((tool) => {
                  const kind = tool.kind as Selection["kind"];
                  const key = `${kind}:${tool.id}`;
                  const picked = selectedToolKeys.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      className="path-tool-option"
                      data-tool-key={key}
                      aria-pressed={picked}
                      onClick={() => toggleTool(kind, tool.id)}
                    >
                      <span>{tool.name}</span>
                      <span className={`path-badge path-badge--${kind}`}>{kindLabel(kind)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="sp-field-hint">
                {catalog.tools.length === 0 ? pt("path.tools.emptyCatalog") : pt("path.tools.noMatch")}
              </span>
            )}
          </div>
        )}
        <span className="sp-field-hint">{pt("path.tools.followCatalog")}</span>
      </div>

      {draft.tools.length > 0 && (
        <div className="path-tool-versions" id="tool-versions">
          {draft.tools.map((tool) => {
            const catalogTool = catalogueToolByKey.get(`${tool.kind}:${tool.id}`);
            const toolDisplayName = catalogTool?.name?.trim() || pt("path.tools.unknownName");
            return (
              <div className="path-tool-version-row" key={`${tool.kind}:${tool.id}`}>
                <span className={`path-badge path-badge--${tool.kind}`}>{kindLabel(tool.kind)}</span>
                <span className="path-tool-version-main" title={tool.id}>
                  <span className="path-tool-version-name sp-selectable">{toolDisplayName}</span>
                  <span className="path-tool-version-id sp-selectable sp-mono" title={tool.id}>{tool.id}</span>
                </span>
                {!locked && (
                  <Button
                    size="small"
                    variant="quiet"
                    aria-label={pt("path.tools.removeAria", { name: toolDisplayName })}
                    onClick={() => toggleTool(tool.kind, tool.id)}
                  >
                    {pt("path.tools.remove")}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!creating && (
        <Field
          label={
            <>
              {pt("path.field.prompt")}
              <AiContextIndicator tooltip={pt("path.field.promptAiTip")} />
            </>
          }
          htmlFor={`${idPrefix}-prompt`}
        >
          <textarea
            id={`${idPrefix}-prompt`}
            className="sp-textarea path-textarea"
            name="systemPrompt"
            value={draft.systemPrompt}
            readOnly={locked}
            placeholder={locked ? pt("path.field.promptLockedPlaceholder") : pt("path.field.promptPlaceholder")}
            onChange={(event) => updateDraft((prev) => ({ ...prev, systemPrompt: event.target.value }))}
          />
        </Field>
      )}
    </ConfigSectionCard>
  );

  const accessCard = !creating ? (
    <ConfigSectionCard
      title={pt("path.sec.access.title")}
      subtitle={pt("path.sec.access.sub")}
    >
      {!locked && effectiveMode === "account" && selectedAccount && (
        <div className="path-account-status-row">
          <div className="path-account-status-main">
            {selectedAccount.isNative === true && (
              <StatusBadge tone="info">{nativeHarnessAccountBadgeLabel()}</StatusBadge>
            )}
            {(() => {
              const meta = harnessAccountStateMeta(
                selectedAccount.lastAuthState,
                Boolean(selectedAccount.pendingFlow),
              );
              return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
            })()}
            <span className="path-account-status-label">
              {formatHarnessAccountDisplayLabel(selectedAccount)}
            </span>
            {selectedAccount.isNative === true ? (
              <span className="sp-meta">{nativeHarnessAccountSubtitle(selectedAccount)}</span>
            ) : (
              selectedAccount.accountLabel && (
                <span className="sp-mono sp-meta sp-selectable">{selectedAccount.accountLabel}</span>
              )
            )}
            <QuotaStatusPill
              quota={selectedAccount.quota}
              onClick={() => onJumpHarnessSlot(draft.harness, "accounts")}
            />
          </div>
          <div className="path-account-status-actions">
            <Button
              size="small"
              busy={harnessAccounts.checkingId === selectedAccount.id}
              onClick={() => void harnessAccounts.refreshStatus(selectedAccount.id, draft.harness)}
            >
              {pt("path.account.refreshBtn")}
            </Button>
            <Button
              size="small"
              variant="quiet"
              onClick={() => onJumpHarnessSlot(draft.harness, "accounts")}
            >
              {pt("path.account.manageBtn")}
            </Button>
          </div>
        </div>
      )}
      {!locked && effectiveMode === "account" && (
        <p className="sp-field-hint">{pt("path.account.noLogoutNote")}</p>
      )}
      <div className="path-entrance-row">
        <Button
          size="small"
          data-action="terminal"
          disabled={creating || entranceDirty || savedMode === "gateway"}
          title={terminalDisabledTitle}
          busy={terminalBusy}
          onClick={onOpenTerminal}
        >
          <svg className="icon" aria-hidden="true"><use href="#i-terminal" /></svg>
          <span>{pt("path.entrance.openTerminal")}</span>
        </Button>
        {canOpenDesktop && (
          <Button
            size="small"
            data-action="desktop"
            disabled={creating || entranceDirty}
            title={desktopDisabledTitle}
            busy={desktopBusy}
            onClick={onOpenDesktop}
          >
            <svg className="icon" aria-hidden="true"><use href="#i-monitor" /></svg>
            <span>{pt("path.entrance.openDesktop")}</span>
          </Button>
        )}
        <Button
          size="small"
          data-action="browser"
          disabled={locked || creating}
          busy={browserBusy}
          onClick={onOpenBrowser}
        >
          <svg className="icon" aria-hidden="true"><use href="#i-globe" /></svg>
          <span>{pt("path.entrance.openBrowser")}</span>
        </Button>
      </div>
      <p className="sp-field-hint path-entrance-note">{entranceNote}</p>
      {entranceNotice && (
        <div className="path-entrance-result" aria-live="polite">
          {entranceNotice.tone === "error" ? (
            <ActionableErrorNotice
              error={entranceNotice.error ?? entranceNotice.text}
              overrides={domainErrorOverrides()}
            />
          ) : (
            <Notice tone={entranceNotice.tone} text={entranceNotice.text} />
          )}
        </div>
      )}
    </ConfigSectionCard>
  ) : null;

  const issuesCard = issues.length > 0 ? (
    <ConfigSectionCard
      title={pt("path.sec.issues.title")}
      count={issues.length}
      subtitle={pt("path.sec.issues.sub")}
      tone="danger"
    >
      <div className="path-issues-stack">
        {issues.map((issue, idx) => {
          const desc = describeIssue(issue);
          return (
            <Notice
              key={`${issue.code}-${idx}`}
              tone={issue.severity === "error" ? "error" : "warn"}
              title={desc.title}
              text={desc.text}
            />
          );
        })}
      </div>
      <details className="sp-tech">
        <summary>{tr("shared.page.techDetails", "技术详情")}</summary>
        <pre>{JSON.stringify(issues, null, 2)}</pre>
      </details>
    </ConfigSectionCard>
  ) : null;

  return (
    <div
      ref={inspectorRef}
      className={`sp-inspector${creating ? " paper-create-shell" : ""}`}
      data-exiting={creating && createExiting ? "true" : undefined}
      id="identity-editor"
    >
      <DetailBar
        leading={
          <AvatarBadge
            src={draft.avatar.trim() || undefined}
            name={draft.name.trim() || displayName}
            size="m"
            tone={avatarTone}
            status={avatarStatus}
          />
        }
        title={displayName}
        subtitle={subtitleText}
        onBack={onBack}
        actions={
          !creating ? (
            <>
              <Button size="small" data-action="copy" onClick={onCopy}>
                <svg className="icon" aria-hidden="true"><use href="#i-copy" /></svg>
                <span>{pt("path.editor.copyBtn")}</span>
              </Button>
              {!locked && onOpenPublish && (
                <Button size="small" data-action="publish-identity" onClick={onOpenPublish}>
                  {pt("path.editor.publishBtn")}
                </Button>
              )}
              {!locked && (
                <Button size="small" variant="danger" data-action="remove" onClick={onRemove}>
                  {pt("path.editor.deleteBtn")}
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      <PropList
        items={[
          {
            label: pt("path.prop.type"),
            value: creating
              ? pt("path.editor.newCustom")
              : locked
                ? pt("path.editor.nativeDefault")
                : pt("path.filter.custom"),
          },
          {
            label: pt("path.prop.harness"),
            value: matchedHarness ? (
              <span className="sp-mono">{matchedHarness.label ?? matchedHarness.name}</span>
            ) : draft.harness ? (
              <span title={draft.harness}>
                <StatusBadge tone="error">{pt("path.prop.missingHarness")}</StatusBadge>
              </span>
            ) : (
              <span className="sp-meta">{pt("path.prop.pendingSelect")}</span>
            ),
          },
          {
            label: pt("path.prop.loginSource"),
            value: !creating && !hasInlineQuotaPill && activeQuotaEmphasized ? (
              <span className="path-prop-supply-val">
                <span>{loginModeLabel}</span>
                <QuotaStatusPill
                  quota={activeQuota}
                  onClick={activeHarnessId ? () => onJumpHarnessSlot(activeHarnessId, activeQuotaSubTab) : undefined}
                />
              </span>
            ) : (
              loginModeLabel
            ),
          },
          {
            label: pt("path.prop.diagStatus"),
            value: creating ? (
              <StatusBadge tone="idle">{pt("path.boundary.pendingSave")}</StatusBadge>
            ) : issues.length ? (
              <StatusBadge tone={issueTone(issues)}>{pt("path.prop.issuesCount", { count: issues.length })}</StatusBadge>
            ) : (
              <StatusBadge tone="ok">{pt("path.prop.configOk")}</StatusBadge>
            ),
          },
          selected?.fromMarket && selected.marketProvenance
            ? {
                label: pt("path.prop.upstreamFork"),
                value: `${marketSourceLabel(selected.marketProvenance)} · ${selected.marketProvenance.upstreamId}@v${selected.marketProvenance.baseVersion}`,
                mono: true,
              }
            : null,
        ]}
      />

      {(locked || actionNotice) && (
        <div className="path-inspector-notices">
          {locked && <Notice tone="info" text={pt("path.notice.nativeReadonly")} />}
          {actionNotice && (
            actionNotice.tone === "error" ? (
              <ActionableErrorNotice
                error={actionNotice.error ?? actionNotice.text}
                overrides={domainErrorOverrides()}
              />
            ) : (
              <Notice tone={actionNotice.tone} text={actionNotice.text} />
            )
          )}
        </div>
      )}

      {creating ? (
        <div className="path-config-stack">
          {basicCard}
          {toolsPromptCard}
          <LockedPreviewGrid
            items={lockedPreviewItems}
            lockedLabel={pt("path.boundary.unlockAfterSave")}
            ariaLabel={pt("path.create.lockedLabel")}
          />
        </div>
      ) : (
        <>
          <ConfigSubTabs<IdentitySubTab>
            idPrefix={`${idPrefix}-sub`}
            ariaLabel={pt("path.subtab.aria")}
            value={subTab}
            onChange={setSubTab}
            items={[
              {
                id: "basic",
                label: pt("path.subtab.basic"),
                dirty: basicDirty || tagsDirty || nativeDirty,
                badge: basicHasValidationError ? "!" : undefined,
                badgeTone: basicHasValidationError ? "error" : undefined,
              },
              { id: "toolsPrompt", label: pt("path.subtab.toolsPrompt"), dirty: toolsPromptDirty },
              { id: "access", label: pt("path.subtab.access") },
              {
                id: "issues",
                label: pt("path.subtab.issues"),
                badge: issues.length > 0 ? issues.length : undefined,
                badgeTone: hasErrorIssue ? "error" : "warn",
                hidden: issues.length === 0,
              },
            ]}
          />
          <div className={`path-config-stack${justCreated ? " spc-unlock-enter" : ""}`}>
            <ConfigSubTabPanel id="basic" activeValue={subTab} idPrefix={`${idPrefix}-sub`}>
              {locked && (selected?.ref.harness ?? draft.harness) && (
                <NativeHarnessSection
                  harnessId={selected?.ref.harness ?? draft.harness}
                  harnessLabel={matchedHarness ? (matchedHarness.label ?? matchedHarness.name) : (selected?.ref.harness ?? draft.harness)}
                  nativeExtensions={draft.nativeExtensions}
                  shareNativeAssets={draft.shareNativeAssets}
                  disabled={saving}
                  onNativeOptionChange={(field, next) =>
                    updateDraft((prev) => ({ ...prev, [field]: next }))
                  }
                  onJumpHarnessTab={onJumpHarnessTab}
                />
              )}
              {basicCard}
              {tagsCard}
            </ConfigSubTabPanel>
            <ConfigSubTabPanel id="toolsPrompt" activeValue={subTab} idPrefix={`${idPrefix}-sub`}>
              {toolsPromptCard}
            </ConfigSubTabPanel>
            <ConfigSubTabPanel id="access" activeValue={subTab} idPrefix={`${idPrefix}-sub`}>
              {accessCard}
            </ConfigSubTabPanel>
            <ConfigSubTabPanel id="issues" activeValue={subTab} idPrefix={`${idPrefix}-sub`}>
              {issuesCard}
            </ConfigSubTabPanel>
          </div>
        </>
      )}

      <PageSaveBar
        mode={creating ? "create" : "edit"}
        dirty={dirty}
        saving={saving}
        canSave={creating || !locked ? !avatarUploading : Boolean(matchedHarness)}
        dirtySections={dirtySections}
        validationIssues={validationIssues}
        onSwitchTab={(tabId) => setSubTab(tabId as IdentitySubTab)}
        changeToken={effectiveChangeToken}
        saveLabel={creating ? pt("path.editor.saveCreate") : pt("path.editor.save")}
        resetLabel={pt("path.editor.reset")}
        cancelLabel={pt("path.editor.cancel")}
        onCancel={creating ? onCancelCreate : undefined}
        onReset={
          !creating
            ? () => {
                if (!avatarUploading) {
                  setAccountInlineNotice(null);
                  setShowFieldErrors(false);
                  pageDraft.reset();
                  onResetDraft();
                }
              }
            : undefined
        }
        onSave={() => {
          if (validationIssues.length > 0) {
            setShowFieldErrors(true);
            return;
          }
          if (!avatarUploading) {
            setShowFieldErrors(false);
            onSave();
          }
        }}
      />

      {matchedHarness && (
        <AccountAuthDialog
          open={addAccountOpen}
          targetId={matchedHarness.targetId}
          targetName={harnessTitle}
          harnessId={matchedHarness.id}
          authMethods={matchedCapability?.authMethods}
          onClose={() => setAddAccountOpen(false)}
          onCreated={(created) => {
            void harnessAccounts.reload();
            setAccountInlineNotice({ tone: "info", kind: "created", label: created.label });
          }}
          onAuthenticated={(authed) => {
            void harnessAccounts.reload();
            updateDraft((prev) => ({
              ...prev,
              supplyMode: "account",
              accountId: authed.id,
              gateway: "",
            }));
            setAccountInlineNotice({ tone: "ok", kind: "bound", label: authed.label });
          }}
        />
      )}
    </div>
  );
});
