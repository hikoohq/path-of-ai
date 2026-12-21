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
