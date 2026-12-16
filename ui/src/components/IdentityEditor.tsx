import { memo, useEffect, useId, useMemo, useState, type RefObject } from "react";
import type { Selection } from "@hikoo-core/ai-scroll-spec";
import {
  AccountAuthDialog,
  AiContextIndicator,
  buildGroupedGatewayOptions,
  isGatewayCompatibleWithProtocols,
  AvatarBadge,
  Button,
  CardSaveBar,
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
  PaperSegmented,
  PropList,
  QuotaStatusPill,
  SaveBoundaryPill,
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
  useUiLocale,
  type AvatarBadgeStatus,
  type HarnessDetailSubTab,
  type LockedPreviewItem,
  type PaperSegmentedOption,
  type SelectOptionItem,
} from "@hikoo-core/ai-weaver-ui/react";
import { tr } from "@hikoo-core/ai-weaver-ui";
import { pt } from "../i18n.js";
import {
  describeIssue,
  evaluateAccountDiagnostic,
  evaluateGatewayDiagnostic,
  formatLoginSource,
  identitySupplyMode,
  isAccountLoginUnsupported,
  isEntranceDirty,
  issueTone,
  kindLabel,
  marketSourceLabel,
  readIdentityMarketCategories,
  readIdentityUserTags,
  refKey,
  supportsOpenDesktop,
  type IdentityCatalog,
  type IdentityDraft,
  type IdentityItem,
  type IdentitySection,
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
  draftChangeToken: number;
  saving: boolean;
  savingSection: null | "create" | IdentitySection;
  terminalBusy: boolean;
  desktopBusy: boolean;
  browserBusy: boolean;
  actionNotice: NoticeMessage | null;
  entranceNotice: NoticeMessage | null;
  harnessAccounts: HarnessAccountsController;
  inspectorRef?: RefObject<HTMLDivElement | null>;
  onBack?: () => void;
  onCancelCreate?: () => void;
  onResetSection: (section: IdentitySection) => void;
  onDraftChange: (updater: (prev: IdentityDraft) => IdentityDraft) => void;
  onSave: () => void;
  onSaveSection: (section: IdentitySection) => void;
  onSaveUserTags: (target: IdentityItem, nextTags: string[]) => Promise<void>;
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
  catalog, allTags, creating, createExiting = false, justCreated = false, selected, draft, dirty,
  basicDirty, toolsPromptDirty, draftChangeToken, saving, savingSection,
  terminalBusy, desktopBusy, browserBusy, actionNotice, entranceNotice, harnessAccounts, inspectorRef, onBack, onCancelCreate,
  onResetSection, onDraftChange, onSave, onSaveSection, onSaveUserTags, onOpenPublish, onJumpHarnessTab,
  onJumpHarnessSlot, onCopy, onRemove, onOpenTerminal, onOpenDesktop, onOpenBrowser,
}: IdentityEditorProps) {
  const locale = useUiLocale();
  const surface = useHostSurface();
  const idPrefix = useId();
  const [subTab, setSubTab] = useState<IdentitySubTab>("basic");
  const [toolQuery, setToolQuery] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [accountInlineNotice, setAccountInlineNotice] = useState<AccountInlineNotice | null>(null);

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
  const canOpenDesktop = supportsOpenDesktop(catalog, draft.harness) && savedMode === "native";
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
  const supplyIncomplete =
    !locked &&
    ((draft.supplyMode === "account" && !draft.accountId.trim()) ||
      (draft.supplyMode === "gateway" && !draft.gateway.trim()));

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
      const detail = acc.accountLabel || stateMeta.label;
      const usedText = pt("path.account.usedByShort", { count: acc.usedBy.length });
      return {
        value: acc.id,
        label: `${acc.label} · ${detail} · ${usedText}`,
      };
    });
    const currentId = draft.accountId.trim();
    if (currentId && !opts.some((o) => o.value === currentId)) {
      opts.push({ value: currentId, label: pt("path.prop.notFound", { id: currentId }) });
    }
    return opts;
  }, [targetAccounts, draft.accountId, locale]);

  const harnessOptions = useMemo<SelectOptionItem[]>(() => {
    void locale;
    const opts = catalog.harnesses.map((h) => ({ value: h.id, label: `${h.label ?? h.name} (${h.id})` }));
    if (draft.harness && !opts.some((o) => o.value === draft.harness)) {
      opts.push({ value: draft.harness, label: pt("path.prop.notFound", { id: draft.harness }) });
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
      missingLabel: (id) => pt("path.prop.notFound", { id }),
    });
  }, [catalog.adapterProtocols, catalog.gateways, catalog.harnesses, draft.gateway, draft.harness, locale]);

  const handleHarnessChange = (nextHarnessId: string) => {
    const nextHarness = catalog.harnesses.find((h) => h.id === nextHarnessId);
    const nextUnsupported = isAccountLoginUnsupported(catalog, nextHarnessId);
    let clearedAccount = false;
    onDraftChange((prev) => {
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
    onDraftChange((prev) => ({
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

  const toggleTool = (kind: Selection["kind"], id: string) => {
    if (locked) return;
    onDraftChange((prev) => {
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
          ? pt("path.entrance.noteAccount")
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

  const basicBadge = creating ? (
    <SaveBoundaryPill state="pending" />
  ) : locked ? (
    <SaveBoundaryPill state="locked" label={pt("path.boundary.readonly")} />
  ) : basicDirty ? (
    <SaveBoundaryPill state="dirty" />
  ) : (
    <SaveBoundaryPill state="active" />
  );

  const toolsBadge = creating ? (
    <SaveBoundaryPill state="pending" />
  ) : locked ? (
    <SaveBoundaryPill state="locked" label={pt("path.boundary.followNative")} />
  ) : toolsPromptDirty ? (
    <SaveBoundaryPill state="dirty" />
  ) : (
    <SaveBoundaryPill state="active" />
  );

  const createFootActions = creating ? (
    <CardSaveBar
      mode="create"
      dirty={dirty}
      saving={savingSection === "create"}
      canSave={!avatarUploading && !supplyIncomplete}
      saveLabel={pt("path.editor.saveCreate")}
      cancelLabel={pt("path.editor.cancel")}
      onCancel={onCancelCreate}
      onSave={() => { if (!avatarUploading && !supplyIncomplete) onSave(); }}
    />
  ) : undefined;

  const basicFootActions = !locked
    ? creating
      ? createFootActions
      : (
        <CardSaveBar
          dirty={basicDirty}
          saving={savingSection === "basic"}
          canSave={!avatarUploading && !supplyIncomplete && savingSection === null}
          changeToken={draftChangeToken}
          onSave={() => { if (!avatarUploading && !supplyIncomplete) onSaveSection("basic"); }}
          onReset={() => {
            if (!avatarUploading) {
              setAccountInlineNotice(null);
              onResetSection("basic");
            }
          }}
        />
      )
    : undefined;

  const toolsFootActions = !locked
    ? creating
      ? createFootActions
      : (
        <CardSaveBar
          dirty={toolsPromptDirty}
          saving={savingSection === "toolsPrompt"}
          canSave={savingSection === null}
          changeToken={draftChangeToken}
          onSave={() => onSaveSection("toolsPrompt")}
          onReset={() => onResetSection("toolsPrompt")}
        />
      )
    : undefined;

  const hasErrorIssue = issues.some((issue) => issue.severity === "error");

  const basicCard = (
    <ConfigSectionCard
      title={pt("path.sec.basic.title")}
      subtitle={pt("path.sec.basic.sub")}
      badge={basicBadge}
      dirty={!locked && (creating ? dirty : basicDirty)}
      tone={creating ? "highlight" : "default"}
      footHint={!locked ? (creating ? pt("path.sec.basic.footCreate") : pt("path.sec.basic.footEdit")) : undefined}
      footActions={basicFootActions}
    >
      {creating && <CreateGuideBanner>{pt("path.create.guide")}</CreateGuideBanner>}

      <div className="sp-form">
        <div className="sp-form-row">
          <Field
            label={pt("path.field.id")}
            htmlFor={`${idPrefix}-id`}
            required={creating}
            hint={creating ? pt("path.field.idHint") : undefined}
          >
            <input
              id={`${idPrefix}-id`}
              className="sp-input sp-input--mono"
              name="id"
              value={locked ? pt("path.field.idNative") : draft.id}
              readOnly={!creating}
              placeholder={pt("path.field.idPlaceholder")}
              onChange={(event) => onDraftChange((prev) => ({ ...prev, id: event.target.value }))}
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
              onChange={(event) => onDraftChange((prev) => ({ ...prev, name: event.target.value }))}
            />
          </Field>
        </div>

        <AvatarField
          id={`${idPrefix}-avatar`}
          value={draft.avatar}
          displayName={draft.name.trim() || displayName}
          tone={avatarTone}
          readOnly={locked}
          onChange={(avatar) => onDraftChange((prev) => ({ ...prev, avatar }))}
          onUploadingChange={setAvatarUploading}
        />

        <Field
          label={pt("path.field.harness")}
          htmlFor={`${idPrefix}-harness`}
          required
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
              id={`${idPrefix}-harness`}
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
          onModelChange={(model) => onDraftChange((prev) => ({ ...prev, model }))}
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
          onEffortChange={(reasoningEffort) => onDraftChange((prev) => ({ ...prev, reasoningEffort }))}
          onPairChange={(model, reasoningEffort) =>
            onDraftChange((prev) => ({ ...prev, model, reasoningEffort }))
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
                htmlFor={`${idPrefix}-account`}
                hint={
                  targetAccounts.length === 0 && !draft.accountId.trim()
                    ? pt("path.field.accountEmpty")
                    : pt("path.field.accountHint")
                }
              >
                <div className="path-account-picker-row">
                  <Select
                    id={`${idPrefix}-account`}
                    ariaLabel={pt("path.field.account")}
                    options={accountOptions}
                    value={draft.accountId}
                    placeholder={pt("path.field.accountPlaceholder")}
                    disabled={!matchedHarness || unsupportedAccount}
                    onChange={(value) => {
                      setAccountInlineNotice(null);
                      onDraftChange((prev) => ({ ...prev, supplyMode: "account", accountId: value, gateway: "" }));
                    }}
                  />
                  <Button
                    size="small"
                    variant="primary"
                    data-action="add-account"
                    disabled={!matchedHarness || unsupportedAccount}
                    onClick={() => setAddAccountOpen(true)}
                  >
                    {pt("path.account.addBtn")}
                  </Button>
                </div>
              </Field>

              {selectedAccount && (
                <div className="path-account-status-row" data-account-status-row={selectedAccount.id}>
                  <div className="path-account-status-main">
                    {(() => {
                      const meta = harnessAccountStateMeta(
                        selectedAccount.lastAuthState,
                        Boolean(selectedAccount.pendingFlow),
                      );
                      return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
                    })()}
                    <span className="path-account-status-label">{selectedAccount.label}</span>
                    {selectedAccount.accountLabel && (
                      <span className="sp-mono sp-meta sp-selectable">{selectedAccount.accountLabel}</span>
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
                </div>
              )}

              {!draft.accountId.trim() && !unsupportedAccount && (
                <p className="sp-field-hint">{pt("path.field.accountNeedSelect")}</p>
              )}
            </>
          )}

          {effectiveMode === "gateway" && !locked && (
            <Field label={pt("path.field.gateway")} htmlFor={`${idPrefix}-gateway`} hint={pt("path.field.gatewayHint")}>
              <Select
                id={`${idPrefix}-gateway`}
                ariaLabel={pt("path.field.gateway")}
                options={gatewayOptions}
                value={draft.gateway}
                placeholder={pt("path.field.gatewayPlaceholder")}
                disabled={locked}
                onChange={(value) => onDraftChange((prev) => ({ ...prev, supplyMode: "gateway", gateway: value, accountId: "" }))}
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
            onChange={(draftUserTags) => onDraftChange((prev) => ({ ...prev, draftUserTags }))}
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
              onChange={(event) => onDraftChange((prev) => ({ ...prev, systemPrompt: event.target.value }))}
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
      badge={<SaveBoundaryPill state="instant" />}
    >
      <div className="sp-form">
        <UserTagEditor
          itemKey={refKey(selected.ref)}
          userTags={readIdentityUserTags(selected)}
          suggestions={allTags}
          hint={pt("path.field.tagsInstantHint")}
          onSave={(nextTags) => onSaveUserTags(selected, nextTags)}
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
      badge={toolsBadge}
      dirty={!locked && (creating ? false : toolsPromptDirty)}
      footHint={!locked ? pt("path.sec.tools.foot") : undefined}
      footActions={toolsFootActions}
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
          {draft.tools.map((tool) => (
            <div className="path-tool-version-row" key={`${tool.kind}:${tool.id}`}>
              <span className={`path-badge path-badge--${tool.kind}`}>{kindLabel(tool.kind)}</span>
              <span className="path-tool-version-id sp-selectable" title={tool.id}>{tool.id}</span>
              {!locked && (
                <Button
                  size="small"
                  variant="quiet"
                  aria-label={pt("path.tools.removeAria", { id: tool.id })}
                  onClick={() => toggleTool(tool.kind, tool.id)}
                >
                  {pt("path.tools.remove")}
                </Button>
              )}
            </div>
          ))}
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
            onChange={(event) => onDraftChange((prev) => ({ ...prev, systemPrompt: event.target.value }))}
          />
        </Field>
      )}
    </ConfigSectionCard>
  );

  const accessCard = !creating ? (
    <ConfigSectionCard
      title={pt("path.sec.access.title")}
      subtitle={pt("path.sec.access.sub")}
      badge={
        entranceDirty ? (
          <SaveBoundaryPill state="dirty" label={pt("path.boundary.saveFirst")} />
        ) : (
          <SaveBoundaryPill state="instant" label={pt("path.boundary.liveAction")} />
        )
      }
    >
      {!locked && effectiveMode === "account" && selectedAccount && (
        <div className="path-account-status-row">
          <div className="path-account-status-main">
            {(() => {
              const meta = harnessAccountStateMeta(
                selectedAccount.lastAuthState,
                Boolean(selectedAccount.pendingFlow),
              );
              return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
            })()}
            <span className="path-account-status-label">{selectedAccount.label}</span>
            {selectedAccount.accountLabel && (
              <span className="sp-mono sp-meta sp-selectable">{selectedAccount.accountLabel}</span>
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
          <Notice tone={entranceNotice.tone} text={entranceNotice.text} />
        </div>
      )}
    </ConfigSectionCard>
  ) : null;

  const issuesCard = issues.length > 0 ? (
    <ConfigSectionCard
      title={pt("path.sec.issues.title")}
      count={issues.length}
      subtitle={pt("path.sec.issues.sub")}
      badge={<SaveBoundaryPill state="locked" label={pt("path.boundary.diagnostic")} />}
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
          <>
            {creating ? (
              <SaveBoundaryPill state="pending" />
            ) : (
              dirty && <SaveBoundaryPill state="dirty" />
            )}
            {creating && onCancelCreate && (
              <Button
                size="small"
                variant="quiet"
                data-action="cancel-create"
                disabled={saving}
                onClick={onCancelCreate}
              >
                {pt("path.editor.cancel")}
              </Button>
            )}
            {creating && !locked && (
              <Button
                size="small"
                variant="primary"
                data-action="save"
                busy={saving}
                disabled={avatarUploading || supplyIncomplete}
                onClick={() => {
                  if (!avatarUploading && !supplyIncomplete) onSave();
                }}
              >
                {pt("path.editor.saveCreate")}
              </Button>
            )}
            {!creating && (
              <Button size="small" data-action="copy" onClick={onCopy}>
                <svg className="icon" aria-hidden="true"><use href="#i-copy" /></svg>
                <span>{pt("path.editor.copyBtn")}</span>
              </Button>
            )}
            {!locked && !creating && onOpenPublish && (
              <Button size="small" data-action="publish-identity" onClick={onOpenPublish}>
                {pt("path.editor.publishBtn")}
              </Button>
            )}
            {!locked && !creating && (
              <Button size="small" variant="danger" data-action="remove" onClick={onRemove}>
                {pt("path.editor.deleteBtn")}
              </Button>
            )}
          </>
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
              <StatusBadge tone="error">{pt("path.prop.notFound", { id: draft.harness })}</StatusBadge>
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
          {actionNotice && <Notice tone={actionNotice.tone} text={actionNotice.text} />}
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
              { id: "basic", label: pt("path.subtab.basic"), dirty: basicDirty },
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
                  initialNativeExtensions={(matchedHarness as { nativeExtensions?: boolean } | undefined)?.nativeExtensions}
                  initialShareNativeAssets={(matchedHarness as { shareNativeAssets?: boolean } | undefined)?.shareNativeAssets}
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

      {matchedHarness && (
        <AccountAuthDialog
          open={addAccountOpen}
          targetId={matchedHarness.targetId}
          targetName={harnessTitle}
          harnessId={matchedHarness.id}
          onClose={() => setAddAccountOpen(false)}
          onCreated={(created) => {
            void harnessAccounts.reload();
            setAccountInlineNotice({ tone: "info", kind: "created", label: created.label });
          }}
          onAuthenticated={(authed) => {
            void harnessAccounts.reload();
            onDraftChange((prev) => ({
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
