import { isNativeHarnessAccountId } from "@hikoo-core/ai-law-contracts";

export type AccountSupplyMode = "native" | "account" | "gateway";

/** True when the saved identity pins the built-in native slot as a fixed account. */
export function isNativeFixedAccount(accountId: string, supplyMode: AccountSupplyMode): boolean {
  return supplyMode === "account" && isNativeHarnessAccountId(accountId.trim());
}

/** Launch route mode: a fixed native-slot account runs on the native directory, like the native route. */
export function launchRouteMode(supplyMode: AccountSupplyMode, accountId: string): AccountSupplyMode {
  return isNativeFixedAccount(accountId, supplyMode) ? "native" : supplyMode;
}
