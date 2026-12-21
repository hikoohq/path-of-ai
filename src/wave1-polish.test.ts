import * as assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { HarnessAccountSummary } from "@hikoo-core/ai-law-contracts";
import {
  resolveHarnessProbeStatus,
  resolveRequestedDerivedSubTab,
  SharedRemoveIdentityDrawer,
} from "@hikoo-core/ai-weaver-ui/react";
import { normalizeBaseSubTab, normalizeDerivedSubTab } from "./focus-routing.js";
import { summarizeQuotaBandAccounts } from "./quota-auto-refresh.js";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = dirname(here);

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full));
    else if ((ent.name.endsWith(".ts") || ent.name.endsWith(".tsx")) && !ent.name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("Wave 1 path-of-ai polish regressions (#19, #17, #79)", () => {
  it("#19: summarizeQuotaBandAccounts excludes auth and unsupported errors from validQuotaCount while retaining auth cards for action", () => {
    const now = Date.parse("2026-12-21T07:00:00.000Z");
    const accounts = [
      {
        id: "acc-ok",
        targetId: "codex-cli",
        label: "Healthy",
        enabled: true,
        order: 0,
        lastAuthState: "logged-in",
        usedBy: [],
        quota: {
          scope: "account",
          scopeId: "acc-ok",
          state: "ok",
          remaining: 80,
          source: "online-probe",
          checkedAt: "2026-12-21T06:59:00.000Z",
          windows: [],
        },
      },
      {
        id: "acc-auth",
        targetId: "codex-cli",
        label: "Expired",
        enabled: true,
        order: 1,
        lastAuthState: "logged-out",
        usedBy: [],
        quota: {
          scope: "account",
          scopeId: "acc-auth",
          state: "unknown",
          source: "online-probe",
          checkedAt: "2026-12-21T06:59:00.000Z",
          errorKind: "auth",
          message: "Token expired",
          windows: [],
        },
      },
      {
        id: "acc-unsupported",
        targetId: "other-cli",
        label: "Unsupported",
        enabled: true,
        order: 2,
        lastAuthState: "logged-in",
        usedBy: [],
        quota: {
          scope: "account",
          scopeId: "acc-unsupported",
          state: "unsupported",
          source: "online-probe",
          checkedAt: "2026-12-21T06:59:00.000Z",
          windows: [],
        },
      },
    ] as unknown as HarnessAccountSummary[];

    const summary = summarizeQuotaBandAccounts(accounts, now);
    assert.deepEqual(summary.visible.map((a) => a.id), ["acc-ok", "acc-auth"]);
    assert.equal(summary.validQuotaCount, 1);
    assert.equal(summary.authErrorCount, 1);

    const authOnly = summarizeQuotaBandAccounts([accounts[1]!], now);
    assert.equal(authOnly.validQuotaCount, 0);
    assert.equal(authOnly.authErrorCount, 1);
  });

  it("#17/#79: ui/src i18n, HTML title, and pt() calls have zero legacy brand names, zero Han in EN, and zero missing keys", () => {
    const legacyRe = /(?:万径通|AI之手|AI 之手|友AI之馆|友 AI 之馆|命途|AI的回响|AI 的回响|忆庭|Path of AI|Library of AI|Gate of AI|Hand of AI|Echoes of AI)/;
    const hanRe = /[\u4e00-\u9fff]/;

    const indexHtml = readFileSync(join(repoRoot, "ui", "index.html"), "utf8");
    const title = indexHtml.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "";
    assert.doesNotMatch(title, legacyRe, `ui/index.html <title> must not contain legacy names: ${title}`);

    const contractSrc = readFileSync(join(repoRoot, "src", "contract.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(contractSrc, legacyRe, "src/contract.ts must not contain legacy brand names");

    const manifest = JSON.parse(readFileSync(join(repoRoot, "plugin.json"), "utf8")) as {
      name?: string;
      ui?: { title?: string };
    };
    assert.doesNotMatch(manifest.name ?? "", legacyRe, `plugin.json name must not contain legacy names: ${manifest.name}`);
    assert.doesNotMatch(manifest.ui?.title ?? "", legacyRe, `plugin.json ui.title must not contain legacy names: ${manifest.ui?.title}`);

    const i18nSrc = readFileSync(join(repoRoot, "ui", "src", "i18n.ts"), "utf8");
    const strippedI18n = i18nSrc.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(strippedI18n, legacyRe, "ui/src/i18n.ts must not contain legacy brand names");

    // Extract registered keys and verify EN values contain zero Han characters
    const registeredKeys = new Set<string>();
    for (const m of i18nSrc.matchAll(/["'](path\.[A-Za-z0-9_.-]+)["']\s*:\s*\{/g)) {
      registeredKeys.add(m[1]!);
    }
    for (const m of i18nSrc.matchAll(/\ben\s*:\s*"([^"]*)"/g)) {
      assert.doesNotMatch(m[1]!, hanRe, `EN translation leaked Han characters: ${m[1]}`);
    }

    // Verify all literal pt("path.*") calls exist in PATH_MESSAGES and no ui/src file contains legacy brand names
    const missing: string[] = [];
    for (const file of walkFiles(join(repoRoot, "ui", "src"))) {
      const content = readFileSync(file, "utf8");
      const stripped = content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      assert.doesNotMatch(stripped, legacyRe, `${file.slice(repoRoot.length + 1)} must not contain legacy brand names`);
      for (const m of content.matchAll(/\bpt\(\s*["'](path\.[A-Za-z0-9_.-]+)["']/g)) {
        if (!registeredKeys.has(m[1]!)) missing.push(`${file.slice(repoRoot.length + 1)} -> ${m[1]}`);
      }
    }
    assert.deepEqual(missing, [], `Unregistered pt() keys: ${missing.join(", ")}`);
  });

  it("maps derived sub-tab deep links (tools -> toolsPrompt), updates HTML title, and wires Wave 0 identity base exports", () => {
    assert.equal(normalizeDerivedSubTab("tools"), "toolsPrompt");
    assert.equal(normalizeDerivedSubTab("toolsPrompt"), "toolsPrompt");
    assert.equal(normalizeDerivedSubTab("launch"), "launch");
    assert.equal(normalizeDerivedSubTab("unknown"), undefined);
    assert.equal(normalizeBaseSubTab("overview"), "install");
    assert.equal(normalizeBaseSubTab("accounts"), "accounts");
    assert.equal(resolveRequestedDerivedSubTab({ tab: "tools" }), "toolsPrompt");

    const indexHtml = readFileSync(join(repoRoot, "ui", "index.html"), "utf8");
    assert.match(indexHtml, /<title>身份 · Identities<\/title>/);

    const probeFailed = resolveHarnessProbeStatus({
      harness: { id: "broken-cli", name: "Broken CLI", targetId: "codex-cli", available: false, granted: true },
      effectiveCapabilities: { openTui: false, openDesktop: true },
    });
    assert.equal(probeFailed.probeFailed, true);
    assert.equal(probeFailed.isDesktopEngine, false);
    assert.equal(typeof SharedRemoveIdentityDrawer, "function");
  });
});
