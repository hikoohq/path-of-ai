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
