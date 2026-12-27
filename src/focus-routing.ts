import type { BaseHarnessSubTab, DerivedIdentitySubTab } from "@hikoo-core/ai-weaver-ui/react";

export function normalizeBaseSubTab(raw: unknown): BaseHarnessSubTab | undefined {
  if (raw === "overview") return "install";
  if (raw === "install" || raw === "accounts" || raw === "native" || raw === "launch") return raw;
  return undefined;
}

export function normalizeDerivedSubTab(raw: unknown): DerivedIdentitySubTab | undefined {
  if (raw === "tools" || raw === "toolsPrompt") return "toolsPrompt";
  if (raw === "basic" || raw === "launch" || raw === "issues") return raw;
  return undefined;
}

export interface ManagedAccountFocusMatchInput {
  targetId: string;
  accounts: readonly { id: string; targetId?: string }[];
  harnesses: readonly { id: string; targetId?: string }[];
}

/**
 * Resolves a managed account ID (e.g. from a quota notification's fallback itemId)
 * to its owning installed harness ID (or raw targetId if not yet installed) so
 * `IdentityApp` can focus the engine's `accounts` sub-tab instead of reporting not-found.
 */
export function resolveHarnessIdFromManagedAccount({
  targetId,
  accounts,
  harnesses,
}: ManagedAccountFocusMatchInput): string | undefined {
  const account = accounts.find((item) => item.id === targetId);
  const accountTargetId = account?.targetId?.trim();
  if (!accountTargetId) return undefined;
  const matchedHarness = harnesses.find(
    (item) => item.targetId === accountTargetId || item.id === accountTargetId,
  );
  return matchedHarness?.id ?? accountTargetId;
}

export interface IdentityFocusTargetInput {
  targetId: string;
  tab?: unknown;
  action?: unknown;
  identities: readonly { default?: boolean; ref: { identity?: string }; harnessId?: string; gateway?: unknown }[];
  harnesses: readonly { id: string }[];
}

export type ResolvedIdentityFocusTarget =
  | { kind: "workbench"; harnessId: string; subTab?: BaseHarnessSubTab }
  | { kind: "derived"; identityId: string; subTab?: DerivedIdentitySubTab };

/**
 * Resolves a shell.focus target against the loaded identity & harness catalog.
 * B09: Explicit `tab: "accounts"` navigation (e.g., quota notifications) prioritizes
 * matching an installed engine before a same-ID derived identity.
 */
export function resolveIdentityFocusTarget({
  targetId,
  tab,
  action,
  identities,
  harnesses,
}: IdentityFocusTargetInput): ResolvedIdentityFocusTarget | null {
  const baseSubTab = normalizeBaseSubTab(tab) ?? (action === "login" ? "accounts" : undefined);
  const derivedSubTab = normalizeDerivedSubTab(tab);
  const hasHarness = harnesses.some((h) => h.id === targetId);
  if (baseSubTab === "accounts" && action !== "login" && hasHarness) {
    return { kind: "workbench", harnessId: targetId, subTab: "accounts" };
  }
  const derivedItem = identities.find((item) => !item.default && item.ref.identity === targetId);
  if (derivedItem) {
    if (action === "login" && derivedItem.harnessId && !derivedItem.gateway) {
      return { kind: "workbench", harnessId: derivedItem.harnessId, subTab: "accounts" };
    }
    return { kind: "derived", identityId: targetId, subTab: derivedSubTab };
  }
  if (hasHarness) {
    return { kind: "workbench", harnessId: targetId, subTab: baseSubTab };
  }
  return null;
}

/** Clears a one-shot workbench focus request once consumed so returning from a subpage never replays it (M-11). */
export function consumeFocusRequest<T extends { seq: number }>(
  current: T | null,
  consumedSeq: number,
): T | null {
  return current && current.seq === consumedSeq ? null : current;
}
