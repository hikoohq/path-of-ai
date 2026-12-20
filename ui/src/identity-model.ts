import {
  isNativeHarnessAccountId,
  type CoreIdentityIssue,
  type CoreIdentityItem,
  type HarnessAccountSummary,
  type MarketProvenance,
} from "@hikoo-core/ai-law-contracts";
import type { Document, Gateway, GatewayProtocol, Harness, Resource, Selection } from "@hikoo-core/ai-scroll-spec";
import {
  extractMarketCategories,
  formatGatewayProtocolsShort,
  formatHarnessAccountDisplayLabel,
  formatHarnessAccountIdDisplay,
  formatMarketSourceLabel,
  nativeHarnessAccountSlotLabel,
  formatVortexError,
  getGatewayIngressProtocolsUi,
  getGatewayNativeProtocolsUi,
  isGatewayCompatibleWithProtocols,
  type GatewayCatalogModelSource,
  type NoticeTone,
  type VortexErrorOverrides,
} from "@hikoo-core/ai-weaver-ui/react";
import type {
  AdapterCapabilitySummary,
} from "../../src/contract.js";
import { pt } from "./i18n.js";

export type {
  AdapterCapabilitySummary,
  MarketProvenance,
};

export type SupplyMode = "native" | "account" | "gateway";

export function supportsOpenDesktop(catalog: IdentityCatalog, harnessId: string): boolean {
  if (!harnessId) return false;
  const harness = catalog.harnesses.find((h) => h.id === harnessId);
  return Boolean(harness && catalog.adapterCapabilities?.[harness.targetId]?.openDesktop === true);
}

export interface IdentityItem extends Omit<CoreIdentityItem, "id" | "document"> {
  id?: string;
  document: Document;
}

export type PathCatalogGateway = Gateway & {
  protocols?: GatewayProtocol[];
  nativeProtocols?: GatewayProtocol[];
  aggregatedModels?: GatewayCatalogModelSource[];
  routeCount?: number;
  virtualModelCount?: number;
};

export interface IdentityCatalog {
  identities: IdentityItem[];
  harnesses: Harness[];
  tools: Resource[];
  gateways: PathCatalogGateway[];
  adapterProtocols?: Record<string, GatewayProtocol[]>;
  adapterCapabilities?: Record<string, AdapterCapabilitySummary>;
  issues: unknown[];
}

export interface NoticeMessage {
  tone: NoticeTone;
  title?: string;
  text: string;
  error?: unknown;
}

export interface IdentityDraft {
  id: string;
  name: string;
  avatar: string;
  harness: string;
  model: string;
  reasoningEffort: string;
  supplyMode: SupplyMode;
  accountId: string;
  gateway: string;
  systemPrompt: string;
  draftUserTags: string[];
  tools: Selection[];
  nativeExtensions: boolean;
  shareNativeAssets: boolean;
}

export function readIdentityAvatar(doc?: Document): string {
  return typeof doc?.avatar === "string" ? doc.avatar.trim() : "";
}

export function readIdentityCategories(doc?: Document): string[] {
  if (!Array.isArray(doc?.categories)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of doc.categories) {
    if (typeof raw !== "string") continue;
    const cat = raw.trim();
    if (!cat || seen.has(cat)) continue;
    seen.add(cat);
    out.push(cat);
  }
  return out;
}

export function readIdentityTags(doc: Document): string[] {
  return Array.isArray(doc.tags)
    ? doc.tags.filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)
    : [];
}

export function readIdentityMarketCategories(
  item: Pick<IdentityItem, "fromMarket" | "marketCategories" | "marketProvenance" | "document">,
): string[] {
  return extractMarketCategories(item);
}

export function marketSourceLabel(provenance?: MarketProvenance): string {
  return formatMarketSourceLabel(provenance);
}

export function readIdentityUserTags(item: Pick<IdentityItem, "userTags" | "document">): string[] {
  return Array.isArray(item.userTags) ? item.userTags : readIdentityTags(item.document);
}

export function readIdentityAccountId(doc?: Document): string {
  return typeof doc?.accountId === "string" ? doc.accountId.trim() : "";
}

export function resolveSupplyMode(gatewayId: string, accountId: string): SupplyMode {
  if (gatewayId.trim()) return "gateway";
  if (accountId.trim()) return "account";
  return "native";
}

export function supportsAccountLogin(catalog: IdentityCatalog, harnessId: string): boolean {
  const matched = catalog.harnesses.find((h) => h.id === harnessId);
  if (!matched) return false;
  return catalog.adapterCapabilities?.[matched.targetId]?.identityLogin === true;
}

export function isAccountLoginUnsupported(catalog: IdentityCatalog, harnessId: string): boolean {
  const matched = catalog.harnesses.find((h) => h.id === harnessId);
  if (!matched) return false;
  return !supportsAccountLogin(catalog, harnessId);
}

export const PROTOCOL_LABELS: Record<GatewayProtocol, string> = {
  "openai-chat": "OpenAI Chat",
  "openai-responses": "OpenAI Responses",
  "anthropic-messages": "Anthropic Messages",
};

export function domainErrorOverrides(): VortexErrorOverrides {
  return {
    IDENTITY_LOGIN_UNSUPPORTED: pt("path.err.IDENTITY_LOGIN_UNSUPPORTED"),
    LOGIN_REQUIRED: pt("path.err.LOGIN_REQUIRED"),
    GATEWAY_LOGIN_NOT_APPLICABLE: pt("path.err.GATEWAY_LOGIN_NOT_APPLICABLE"),
    IDENTITY_DESKTOP_UNSUPPORTED: pt("path.err.IDENTITY_DESKTOP_UNSUPPORTED"),
    IDENTITY_TAGS_LIMIT: pt("path.err.IDENTITY_TAGS_LIMIT"),
    ACCOUNT_NOT_FOUND: pt("path.err.ACCOUNT_NOT_FOUND"),
    ACCOUNT_TARGET_MISMATCH: pt("path.err.ACCOUNT_TARGET_MISMATCH"),
    ID_EXISTS: (err) => {
      const id = typeof err?.details?.id === "string" ? err.details.id.trim() : "";
      return id ? pt("path.err.ID_EXISTS", { id }) : pt("path.err.ID_EXISTS_GENERIC");
    },
  };
}

export function refKey(ref: IdentityItem["ref"]): string {
  return ref.identity ? `identity:${ref.identity}` : `harness:${ref.harness}`;
}

export function kindLabel(kind: Selection["kind"]): string {
  if (kind === "skill") return "Skill";
  if (kind === "mcp") return "MCP";
  return pt("path.tools.kindCombo");
}

export function errorText(error: unknown): string {
  return formatVortexError(error, domainErrorOverrides());
}

export function issueTone(issues: CoreIdentityIssue[]): "ok" | "waiting" | "error" {
  if (!issues.length) return "ok";
  return issues.some((i) => i.severity === "error") ? "error" : "waiting";
}

export function describeIssue(issue: CoreIdentityIssue): { title: string; text: string } {
  const d = issue.details ?? {};
  switch (issue.code) {
    case "HARNESS_NOT_FOUND":
      return {
        title: pt("path.issue.HARNESS_NOT_FOUND.title"),
        text: pt("path.issue.HARNESS_NOT_FOUND.text", { id: String(d.id ?? "") }),
      };
    case "TOOL_NOT_FOUND":
      return {
        title: pt("path.issue.TOOL_NOT_FOUND.title"),
        text: pt("path.issue.TOOL_NOT_FOUND.text", { kind: String(d.kind ?? "tool"), id: String(d.id ?? "") }),
      };
    case "TOOL_VERSION_UNSUPPORTED": {
      const source = typeof d.source === "string" ? d.source : "";
      const comboMatch = /^combination:([^/]+)\//.exec(source);
      return {
        title: pt("path.issue.TOOL_VERSION_UNSUPPORTED.title"),
        text: comboMatch
          ? pt("path.issue.TOOL_VERSION_UNSUPPORTED.combo", {
              kind: String(d.kind ?? ""),
              id: String(d.id ?? ""),
              combo: comboMatch[1],
              version: String(d.version ?? ""),
            })
          : pt("path.issue.TOOL_VERSION_UNSUPPORTED.single", {
              kind: String(d.kind ?? ""),
              id: String(d.id ?? ""),
              version: String(d.version ?? ""),
            }),
      };
    }
    case "TOOL_CONFLICT":
      return {
        title: pt("path.issue.TOOL_CONFLICT.title"),
        text: pt("path.issue.TOOL_CONFLICT.text", { key: String(d.targetKey ?? d.id ?? "") }),
      };
    case "GATEWAY_NOT_FOUND":
      return {
        title: pt("path.issue.GATEWAY_NOT_FOUND.title"),
        text: pt("path.issue.GATEWAY_NOT_FOUND.text", { id: String(d.id ?? "") }),
      };
    case "GATEWAY_PROTOCOL_INCOMPATIBLE": {
      const supported = Array.isArray(d.supportedProtocols) ? (d.supportedProtocols as string[]) : [];
      const supportedLabel = supported.length ? supported.join(" / ") : pt("path.issue.GATEWAY_PROTOCOL_NONE");
      return {
        title: pt("path.issue.GATEWAY_PROTOCOL_INCOMPATIBLE.title"),
        text: pt("path.issue.GATEWAY_PROTOCOL_INCOMPATIBLE.text", {
          targetId: String(d.targetId ?? ""),
          supported: supportedLabel,
          protocol: String(d.protocol ?? ""),
        }),
      };
    }
    case "GATEWAY_UNSUPPORTED":
      return {
        title: pt("path.issue.GATEWAY_UNSUPPORTED.title"),
        text: pt("path.issue.GATEWAY_UNSUPPORTED.text"),
      };
    case "IDENTITY_LOGIN_UNSUPPORTED":
      return {
        title: pt("path.issue.IDENTITY_LOGIN_UNSUPPORTED.title"),
        text: pt("path.issue.IDENTITY_LOGIN_UNSUPPORTED.text", { targetId: String(d.targetId ?? "") }),
      };
    case "ACCOUNT_NOT_FOUND": {
      const missingId = String(d.id ?? d.accountId ?? "");
      return {
        title: pt("path.issue.ACCOUNT_NOT_FOUND.title"),
        text: pt("path.issue.ACCOUNT_NOT_FOUND.text", {
          id: isNativeHarnessAccountId(missingId) ? nativeHarnessAccountSlotLabel() : missingId,
        }),
      };
    }
    case "ACCOUNT_TARGET_MISMATCH": {
      const mismatchId = String(d.accountId ?? "");
      return {
        title: pt("path.issue.ACCOUNT_TARGET_MISMATCH.title"),
        text: pt("path.issue.ACCOUNT_TARGET_MISMATCH.text", {
          accountId: isNativeHarnessAccountId(mismatchId) ? nativeHarnessAccountSlotLabel() : mismatchId,
          accountTargetId: String(d.accountTargetId ?? ""),
          harnessTargetId: String(d.harnessTargetId ?? ""),
        }),
      };
    }
    case "FIELD_INVALID":
      return {
        title: pt("path.issue.FIELD_INVALID.title"),
        text: d.field
          ? pt("path.issue.FIELD_INVALID.field", { field: String(d.field) })
          : pt("path.issue.FIELD_INVALID.generic"),
      };
    default:
      return {
        title: issue.code,
        text: pt("path.issue.defaultText"),
      };
  }
}

export function formatLoginSource(
  catalog: IdentityCatalog,
  supplyMode: SupplyMode,
  gatewayId: string,
  accountId: string,
  accountsById?: ReadonlyMap<string, HarnessAccountSummary>,
): string {
  if (supplyMode === "gateway") {
    const gwId = gatewayId.trim();
    if (!gwId) return pt("path.field.supplyGateway");
    const gw = catalog.gateways.find((g) => g.id === gwId);
    return pt("path.loginSource.gateway", { name: gw ? gw.name : gwId });
  }
  if (supplyMode === "account") {
    const accId = accountId.trim();
    if (!accId) return pt("path.loginSource.accountUnset");
    const acc = accountsById?.get(accId);
    return pt("path.loginSource.account", {
      name: formatHarnessAccountIdDisplay(accId, accountsById) || acc?.label || accId,
    });
  }
  return pt("path.loginSource.native");
}

export function readHarnessNativeOptions(
  catalog: IdentityCatalog,
  harnessId: string,
): { nativeExtensions: boolean; shareNativeAssets: boolean } {
  const matched = catalog.harnesses.find((h) => h.id === harnessId) as
    | (Harness & { nativeExtensions?: boolean; shareNativeAssets?: boolean })
    | undefined;
  return {
    nativeExtensions: matched?.nativeExtensions !== false,
    shareNativeAssets: matched?.shareNativeAssets !== false,
  };
}

export function createDraftFromIdentity(
  catalog: IdentityCatalog,
  item?: IdentityItem,
): IdentityDraft {
  const doc = item?.document ?? {
    specVersion: "1",
    harness: catalog.harnesses[0]?.id ?? "",
  };
  const gateway = typeof doc.gateway === "string" ? doc.gateway.trim() : "";
  const accountId = item?.default ? "" : readIdentityAccountId(doc);
  const supplyMode: SupplyMode = item?.default ? "native" : resolveSupplyMode(gateway, accountId);
  const harnessId = String(doc.harness ?? item?.ref.harness ?? "");
  const nativeOpts = readHarnessNativeOptions(catalog, harnessId);
  return {
    id: item?.ref.identity ?? "",
    name: String(doc.name ?? ""),
    avatar: readIdentityAvatar(doc),
    harness: harnessId,
    model: String(doc.model ?? ""),
    reasoningEffort: String(doc.reasoningEffort ?? ""),
    supplyMode,
    accountId: supplyMode === "account" ? accountId : "",
    gateway: supplyMode === "gateway" ? gateway : "",
    systemPrompt: String(doc.systemPrompt ?? ""),
    draftUserTags: item ? readIdentityUserTags(item) : [],
    tools: Array.isArray(doc.tools) ? (structuredClone(doc.tools) as Selection[]) : [],
    nativeExtensions: nativeOpts.nativeExtensions,
    shareNativeAssets: nativeOpts.shareNativeAssets,
  };
}

export { isNativeFixedAccount, launchRouteMode } from "../../src/native-account.js";

export function identitySupplyMode(entry: IdentityItem): SupplyMode {
  if (entry.default) return "native";
  const gw = typeof entry.document.gateway === "string" ? entry.document.gateway : "";
  const accId = readIdentityAccountId(entry.document);
  return resolveSupplyMode(gw, accId);
}

export function isEntranceDirty(draft: IdentityDraft, selected?: IdentityItem): boolean {
  if (!selected || selected.default) return false;
  const savedGateway = typeof selected.document.gateway === "string" ? selected.document.gateway.trim() : "";
  const savedAccountId = readIdentityAccountId(selected.document);
  const savedMode = resolveSupplyMode(savedGateway, savedAccountId);
  const savedHarness = String(selected.document.harness ?? "");
  const draftGateway = draft.supplyMode === "gateway" ? draft.gateway.trim() : "";
  const draftAccountId = draft.supplyMode === "account" ? draft.accountId.trim() : "";
  return (
    draft.harness !== savedHarness ||
    draft.supplyMode !== savedMode ||
    draftGateway !== savedGateway ||
    draftAccountId !== savedAccountId
  );
}

export function isToolsDirty(draft: IdentityDraft, selected?: IdentityItem): boolean {
  if (!selected) return draft.tools.length > 0;
  if (selected.default) return false;
  const saved = Array.isArray(selected.document.tools) ? (selected.document.tools as Selection[]) : [];
  return JSON.stringify(normalizeDraftTools(draft.tools)) !== JSON.stringify(normalizeDraftTools(saved));
}

function normalizeDraftTools(tools: Selection[]): Selection[] {
  return tools.map((tool) => (tool.version ? { ...tool } : { kind: tool.kind, id: tool.id }));
}

function normalizeUserTagList(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function isIdentityBasicDirty(draft: IdentityDraft, selected?: IdentityItem): boolean {
  if (!selected || selected.default) return false;
  const doc = selected.document;
  const savedGateway = typeof doc.gateway === "string" ? doc.gateway.trim() : "";
  const savedAccountId = readIdentityAccountId(doc);
  const savedMode = resolveSupplyMode(savedGateway, savedAccountId);
  const draftGateway = draft.supplyMode === "gateway" ? draft.gateway.trim() : "";
  const draftAccountId = draft.supplyMode === "account" ? draft.accountId.trim() : "";
  return (
    draft.name !== String(doc.name ?? "") ||
    draft.avatar.trim() !== readIdentityAvatar(doc).trim() ||
    draft.harness !== String(doc.harness ?? "") ||
    draft.model !== String(doc.model ?? "") ||
    draft.reasoningEffort !== String(doc.reasoningEffort ?? "") ||
    draft.supplyMode !== savedMode ||
    draftGateway !== savedGateway ||
    draftAccountId !== savedAccountId
  );
}

export function isIdentityToolsPromptDirty(draft: IdentityDraft, selected?: IdentityItem): boolean {
  if (!selected || selected.default) return false;
  return isToolsDirty(draft, selected) || draft.systemPrompt !== String(selected.document.systemPrompt ?? "");
}

export function isIdentityUserTagsDirty(draft: IdentityDraft, selected?: IdentityItem): boolean {
  const draftTags = normalizeUserTagList(draft.draftUserTags);
  if (!selected) return draftTags.length > 0;
  const savedTags = normalizeUserTagList(readIdentityUserTags(selected));
  if (draftTags.length !== savedTags.length) return true;
  return draftTags.some((tag, index) => tag !== savedTags[index]);
}

export function isIdentityNativeOptionsDirty(
  draft: IdentityDraft,
  selected: IdentityItem | undefined,
  catalog: IdentityCatalog,
): boolean {
  if (!selected?.default) return false;
  const harnessId = selected.ref.harness ?? draft.harness;
  if (!harnessId || !catalog.harnesses.some((h) => h.id === harnessId)) return false;
  const saved = readHarnessNativeOptions(catalog, harnessId);
  return draft.nativeExtensions !== saved.nativeExtensions || draft.shareNativeAssets !== saved.shareNativeAssets;
}

function applySupplyToDocument(doc: Document, draft: IdentityDraft): void {
  delete doc.login;
  if (draft.supplyMode === "gateway") {
    const gatewayVal = draft.gateway.trim();
    if (gatewayVal) doc.gateway = gatewayVal;
    else delete doc.gateway;
    delete doc.accountId;
  } else if (draft.supplyMode === "account") {
    const accountVal = draft.accountId.trim();
    if (accountVal) doc.accountId = accountVal;
    else delete doc.accountId;
    delete doc.gateway;
  } else {
    delete doc.gateway;
    delete doc.accountId;
  }
}

export function buildIdentityDocument(
  draft: IdentityDraft,
  selected?: IdentityItem,
  baseDraft?: IdentityDraft,
): Document {
  const doc: Document = { ...(selected?.document ?? { specVersion: "1" }) };
  delete doc.tags;
  delete doc.categories;
  delete doc.localCategories;
  delete doc.userTags;
  delete doc.login;
  if (!baseDraft || draft.harness !== baseDraft.harness) doc.harness = draft.harness;
  const tools = normalizeDraftTools(draft.tools);
  if (!baseDraft || JSON.stringify(tools) !== JSON.stringify(normalizeDraftTools(baseDraft.tools))) {
    doc.tools = tools;
  }
  for (const field of ["name", "model", "reasoningEffort", "systemPrompt"] as const) {
    if (baseDraft && draft[field] === baseDraft[field]) continue;
    const value = draft[field];
    if (value) doc[field] = value;
    else delete doc[field];
  }
  const avatarVal = draft.avatar.trim();
  if (!baseDraft || avatarVal !== baseDraft.avatar.trim()) {
    if (avatarVal) doc.avatar = avatarVal;
    else delete doc.avatar;
  }
  if (
    !baseDraft ||
    draft.supplyMode !== baseDraft.supplyMode ||
    draft.gateway.trim() !== baseDraft.gateway.trim() ||
    draft.accountId.trim() !== baseDraft.accountId.trim()
  ) {
    applySupplyToDocument(doc, draft);
  }
  return doc;
}

export function evaluateGatewayDiagnostic(
  catalog: IdentityCatalog,
  draft: IdentityDraft,
  creating: boolean,
  selected?: IdentityItem,
): NoticeMessage | null {
  const locked = selected?.default ?? false;
  const savedGatewayId = typeof selected?.document.gateway === "string" ? selected.document.gateway.trim() : "";

  if (draft.supplyMode !== "gateway") {
    if (!creating && !locked && savedGatewayId) {
      return {
        tone: "warn",
        text: draft.supplyMode === "account" ? pt("path.diag.gwClearedAccount") : pt("path.diag.gwClearedHarness"),
      };
    }
    return null;
  }

  const selectedGatewayId = draft.gateway.trim();
  if (!selectedGatewayId) {
    return { tone: "info", text: pt("path.field.gatewayNeedSelect") };
  }

  const gw = catalog.gateways.find((g) => g.id === selectedGatewayId);
  if (!gw) {
    return {
      tone: "error",
      title: pt("path.issue.GATEWAY_NOT_FOUND.title"),
      text: pt("path.diag.gwMissingText", { id: selectedGatewayId }),
    };
  }

  const matchedHarness = catalog.harnesses.find((h) => h.id === draft.harness);
  const protocols = catalog.adapterProtocols ?? {};
  const ingressProtocols = getGatewayIngressProtocolsUi(gw);
  const nativeProtocols = getGatewayNativeProtocolsUi(gw);
  if (matchedHarness && Object.hasOwn(protocols, matchedHarness.targetId)) {
    const supported = protocols[matchedHarness.targetId] ?? [];
    if (!isGatewayCompatibleWithProtocols(gw, supported)) {
      const supportedText = supported.length ? supported.join(" / ") : pt("path.issue.GATEWAY_PROTOCOL_NONE");
      return {
        tone: "error",
        title: pt("path.diag.gwProtoTitle"),
        text: pt("path.diag.gwProtoText", {
          targetId: matchedHarness.targetId,
          supported: supportedText,
          name: gw.name,
          protocol: ingressProtocols.join(" / ") || gw.protocol || "",
        }),
      };
    }
  }

  const displayProtos = nativeProtocols.length > 0 ? nativeProtocols : ingressProtocols;
  const protoText =
    gw.entryKind === "group"
      ? displayProtos.length > 0
        ? `${pt("path.diag.gwProtocolAgnostic")} (${formatGatewayProtocolsShort(displayProtos)})`
        : pt("path.diag.gwProtocolAgnostic")
      : displayProtos.length > 1
        ? formatGatewayProtocolsShort(displayProtos)
        : (gw.protocol ? (PROTOCOL_LABELS[gw.protocol] ?? gw.protocol) : pt("path.diag.gwProtocolAgnostic"));

  return {
    tone: "info",
    text: pt("path.diag.gwSelected", {
      name: gw.name,
      protocol: protoText,
      note: pt("path.diag.gwPrecedenceDefault"),
    }),
  };
}

export function evaluateAccountDiagnostic(
  catalog: IdentityCatalog,
  draft: IdentityDraft,
  locked: boolean,
  accountsById: ReadonlyMap<string, HarnessAccountSummary>,
): NoticeMessage | null {
  if (locked || draft.supplyMode !== "account") return null;
  if (isAccountLoginUnsupported(catalog, draft.harness)) {
    const matched = catalog.harnesses.find((h) => h.id === draft.harness);
    return {
      tone: "error",
      title: pt("path.issue.IDENTITY_LOGIN_UNSUPPORTED.title"),
      text: pt("path.issue.IDENTITY_LOGIN_UNSUPPORTED.text", { targetId: matched?.targetId ?? draft.harness }),
    };
  }
  const accId = draft.accountId.trim();
  if (!accId) return null;
  const account = accountsById.get(accId);
  if (!account) {
    return {
      tone: "error",
      title: pt("path.issue.ACCOUNT_NOT_FOUND.title"),
      text: pt("path.account.missing", { id: formatHarnessAccountIdDisplay(accId, accountsById) }),
    };
  }
  const matched = catalog.harnesses.find((h) => h.id === draft.harness);
  if (matched && account.targetId !== matched.targetId) {
    return {
      tone: "error",
      title: pt("path.issue.ACCOUNT_TARGET_MISMATCH.title"),
      text: pt("path.issue.ACCOUNT_TARGET_MISMATCH.text", {
        accountId: formatHarnessAccountDisplayLabel(account),
        accountTargetId: account.targetId,
        harnessTargetId: matched.targetId,
      }),
    };
  }
  return null;
}
