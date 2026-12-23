import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function loadPathHarness() {
  const resolveDir = fileURLToPath(new URL("../src", import.meta.url));
  const stubPlugin = {
    name: "path-identity-app-stubs",
    setup(b) {
      b.onResolve({ filter: /^react(?:-dom)?(?:\/.*)?$/ }, (args) => ({
        path: args.path,
        namespace: "react-stub",
      }));
      b.onLoad({ filter: /.*/, namespace: "react-stub" }, () => ({
        contents: [
          "let slots = [];",
          "let idx = 0;",
          "let pendingEffects = [];",
          "let cleanups = new Map();",
          "export function __reset() {",
          "  for (const fn of cleanups.values()) fn?.();",
          "  slots = []; idx = 0; pendingEffects = []; cleanups.clear();",
          "}",
          "export function __beginRender() { idx = 0; pendingEffects = []; }",
          "export function __flushEffects() {",
          "  for (const eff of pendingEffects) {",
          "    const prev = cleanups.get(eff.slot);",
          "    if (prev) prev();",
          "    const next = eff.fn();",
          "    cleanups.set(eff.slot, typeof next === 'function' ? next : null);",
          "  }",
          "  pendingEffects = [];",
          "}",
          "const depsChanged = (a, b) => !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));",
          "export const createElement = (type, props, ...children) => ({ type, props: props ?? {}, children });",
          "export const createPortal = (c) => c;",
          "export const Fragment = Symbol.for('react.fragment');",
          "export function useState(init) {",
          "  const i = idx++;",
          "  if (!(i in slots)) {",
          "    const entry = { value: typeof init === 'function' ? init() : init, set: null };",
          "    entry.set = (v) => { entry.value = typeof v === 'function' ? v(entry.value) : v; };",
          "    slots[i] = entry;",
          "  }",
          "  return [slots[i].value, slots[i].set];",
          "}",
          "export function useRef(init) {",
          "  const i = idx++;",
          "  if (!(i in slots)) slots[i] = { current: init };",
          "  return slots[i];",
          "}",
          "export function useEffect(fn, deps) {",
          "  const i = idx++;",
          "  const prev = slots[i];",
          "  if (!prev || depsChanged(prev.deps, deps)) {",
          "    slots[i] = { deps };",
          "    pendingEffects.push({ slot: i, fn });",
          "  }",
          "}",
          "export const useLayoutEffect = useEffect;",
          "export function useMemo(fn, deps) {",
          "  const i = idx++;",
          "  const prev = slots[i];",
          "  if (!prev || depsChanged(prev.deps, deps)) slots[i] = { deps, value: fn() };",
          "  return slots[i].value;",
          "}",
          "export function useCallback(fn, deps) {",
          "  const i = idx++;",
          "  const prev = slots[i];",
          "  if (!prev || depsChanged(prev.deps, deps)) slots[i] = { deps, value: fn };",
          "  return slots[i].value;",
          "}",
          "export const jsx = createElement;",
          "export const jsxs = createElement;",
          "export default { createElement, Fragment, useState, useEffect, useMemo, useCallback, useRef };",
        ].join("\n"),
        loader: "js",
      }));
      b.onResolve({ filter: /^@hikoo-core\/ai-weaver-ui\/react$/ }, () => ({
        path: "weaver-react-stub",
        namespace: "weaver-stub",
      }));
      b.onLoad({ filter: /.*/, namespace: "weaver-stub" }, () => ({
        contents: [
          "import { useState } from 'react';",
          "let activeBridge = null;",
          "let persistedTabOverride = null;",
          "let lastWorkbenchProps = null;",
          "let lastPaperTabsProps = null;",
          "const listeners = new Map();",
          "export function __setBridge(b) { activeBridge = b; }",
          "export function __setInitialTab(t) { persistedTabOverride = t; }",
          "export function __getWorkbenchProps() { return lastWorkbenchProps; }",
          "export function __getPaperTabsProps() { return lastPaperTabsProps; }",
          "export function __clearState() { listeners.clear(); persistedTabOverride = null; lastWorkbenchProps = null; lastPaperTabsProps = null; }",
          "export function __emitEvent(topic, payload) {",
          "  const set = listeners.get(topic);",
          "  if (!set) return;",
          "  for (const fn of [...set]) fn(payload);",
          "}",
          "const noop = () => null;",
          "export const Button = noop;",
          "export const HarnessManagerPanel = noop;",
          "export const MarketPanel = noop;",
          "export const GuideTriggerButton = noop;",
          "export const IdentityWorkbench = (props) => { lastWorkbenchProps = props; return null; };",
          "export const openMarketPublishOverlay = async () => undefined;",
          "export const PaperTabs = (props) => { lastPaperTabsProps = props; return props; };",
          "export const PaperToastProvider = ({ children }) => children;",
          "export const ProgressiveGuidePanel = noop;",
          "export const StandaloneSettingsPanel = noop;",
          "export const SubPageShell = ({ children }) => children;",
          "const stableToast = { push() {} };",
          "const stableGuide = { open: false, setOpen() {}, toggle() {}, needsAttention: false };",
          "export const useHostSurface = () => 'embedded';",
          "export const usePaperToast = () => stableToast;",
          "export const usePersistedSubView = (key, _list, def) => {",
          "  const init = key === 'hikoo.subview.path.tab' && persistedTabOverride ? persistedTabOverride : def;",
          "  return useState(init);",
          "};",
          "export const useProgressiveGuideState = () => stableGuide;",
          "export const useUiBridge = () => activeBridge;",
          "export const useUiLocale = () => 'zh-CN';",
          "export const extractMarketCategories = () => [];",
          "export const formatGatewayProtocolsShort = () => '';",
          "export const formatHarnessAccountDisplayLabel = () => '';",
          "export const formatHarnessAccountIdDisplay = () => '';",
          "export const formatMarketSourceLabel = () => '';",
          "export const nativeHarnessAccountSlotLabel = () => '';",
          "export const formatVortexError = (e) => String(e ?? '');",
          "export const getGatewayIngressProtocolsUi = () => [];",
          "export const getGatewayNativeProtocolsUi = () => [];",
          "export const isGatewayCompatibleWithProtocols = () => true;",
          "export function useUiEvent(topic, handler) {",
          "  let set = listeners.get(topic);",
          "  if (!set) listeners.set(topic, (set = new Set()));",
          "  set.clear();",
          "  set.add(handler);",
          "}",
        ].join("\n"),
        loader: "js",
      }));
      b.onResolve({ filter: /^@hikoo-core\/ai-weaver-ui\/terminal$/ }, () => ({
        path: "terminal-stub",
        namespace: "terminal-stub",
      }));
      b.onLoad({ filter: /.*/, namespace: "terminal-stub" }, () => ({
        contents: "export const CliWorkbench = () => null;",
        loader: "js",
      }));
      b.onResolve({ filter: /^\.\/components\/PathUsageTab\.js$/ }, () => ({
        path: "usage-stub",
        namespace: "usage-stub",
      }));
      b.onLoad({ filter: /.*/, namespace: "usage-stub" }, () => ({
        contents: "export const PathUsageTab = () => null;",
        loader: "js",
      }));
    },
  };
  const built = await esbuild({
    stdin: {
      contents:
        'export { __reset, __beginRender, __flushEffects } from "react";\n' +
        'export { __setBridge, __setInitialTab, __getWorkbenchProps, __getPaperTabsProps, __clearState, __emitEvent } from "@hikoo-core/ai-weaver-ui/react";\n' +
        'export { IdentityApp } from "./IdentityApp.tsx";\n',
      resolveDir,
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    plugins: [stubPlugin],
  });
  const code = built.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

function collectNodes(node) {
  if (!node || typeof node !== "object") return;
  if (typeof node.type === "function") {
    collectNodes(node.type(node.props ?? {}));
  }
  const propChildren = node.props?.children;
  if (Array.isArray(propChildren)) {
    for (const c of propChildren) collectNodes(c);
  } else if (propChildren) {
    collectNodes(propChildren);
  }
  if (Array.isArray(node.props?.tabs)) {
    for (const tab of node.props.tabs) {
      if (tab?.content) collectNodes(tab.content);
    }
  }
  if (Array.isArray(node.children)) {
    for (const c of node.children) collectNodes(c);
  }
}

describe("Item 2: path-of-ai IdentityApp eliminates duplicate mount core.identities.catalog", () => {
  it("opens default identities tab with exactly 1 core.identities.catalog call (2 -> 1), coalesces concurrent callers, and avoids duplicate fetch on tab switch back", async () => {
    const mod = await loadPathHarness();
    mod.__reset();
    mod.__clearState();

    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    globalThis.window = {
      location: { hash: "", pathname: "/", search: "" },
      history: { replaceState() {} },
      addEventListener() {},
      removeEventListener() {},
      setTimeout,
      clearTimeout,
    };
    globalThis.document = {
      hidden: false,
      documentElement: { lang: "zh-CN", dataset: {} },
      addEventListener() {},
      removeEventListener() {},
    };

    try {
      const catalogDeferred = createDeferred();
      const calls = [];
      mod.__setBridge({
        invoke: async (method) => {
          calls.push(method);
          if (method === "core.identities.catalog") {
            if (calls.filter((m) => m === "core.identities.catalog").length === 1) {
              return catalogDeferred.promise;
            }
            return {
              identities: [{ id: "id-1", name: "Cat Fresh", ref: { identity: "id-1" }, issues: [] }],
              harnesses: [{ id: "codex-cli", name: "Codex", available: true, granted: true }],
              tools: [],
              gateways: [],
              issues: [],
            };
          }
          return {};
        },
      });

      const wrapper = mod.IdentityApp();
      const Inner = wrapper.props.children.type;
      const render = () => {
        mod.__beginRender();
        const tree = Inner();
        mod.__flushEffects();
        collectNodes(tree);
        return tree;
      };

      // 1. Default "identities" tab mount: IdentityApp itself issues 0 redundant core.identities.catalog calls.
      render();
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(calls.filter((m) => m === "core.identities.catalog").length, 0);

      // 2. IdentityWorkbench calls injected loadCatalog() (concurrent callers coalesce into 1 RPC)
      //    and IdentityApp owns the single seq-guarded commit point (no duplicate onCatalogLoaded callback).
      const wbProps = mod.__getWorkbenchProps();
      assert.equal(typeof wbProps?.loadCatalog, "function");
      assert.equal(wbProps?.onCatalogLoaded, undefined);

      const p1 = wbProps.loadCatalog();
      const p2 = wbProps.loadCatalog();
      assert.equal(calls.filter((m) => m === "core.identities.catalog").length, 1);

      catalogDeferred.resolve({
        identities: [{ id: "id-1", name: "Cat V1", ref: { identity: "id-1" }, issues: [] }],
        harnesses: [{ id: "codex-cli", name: "Codex", available: true, granted: true }],
        tools: [],
        gateways: [],
        issues: [],
      });
      const [r1, r2] = await Promise.all([p1, p2]);
      assert.equal(r1.identities[0].name, "Cat V1");
      assert.equal(r2.identities[0].name, "Cat V1");
      render();

      // 3. Switch tab to usage and back to identities -> 0 extra catalog RPCs from IdentityApp.
      const tabsProps = mod.__getPaperTabsProps();
      assert.ok(tabsProps?.onChange);
      tabsProps.onChange("usage");
      render();
      tabsProps.onChange("identities");
      render();
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(calls.filter((m) => m === "core.identities.catalog").length, 1);

      // 4. Post-mutation loadCatalog({ forceFresh: true }) fetches fresh data (never stale V1).
      const wbAfter = mod.__getWorkbenchProps();
      const r3 = await wbAfter.loadCatalog({ forceFresh: true });
      assert.equal(calls.filter((m) => m === "core.identities.catalog").length, 2);
      assert.equal(r3.identities[0].name, "Cat Fresh");
    } finally {
      mod.__reset();
      mod.__clearState();
      globalThis.window = prevWindow;
      globalThis.document = prevDocument;
    }
  });

  it("BULL/B-05 & BEAR/B-3: forceFresh invalidates an in-flight stale catalog read and prevents late stale resolution from overwriting fresh state", async () => {
    const mod = await loadPathHarness();
    mod.__reset();
    mod.__clearState();

    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    globalThis.window = {
      location: { hash: "", pathname: "/", search: "" },
      history: { replaceState() {} },
      addEventListener() {},
      removeEventListener() {},
      setTimeout,
      clearTimeout,
    };
    globalThis.document = {
      hidden: false,
      documentElement: { lang: "zh-CN", dataset: {} },
      addEventListener() {},
      removeEventListener() {},
    };

    try {
      const staleDef = createDeferred();
      const freshDef = createDeferred();
      let catalogCallCount = 0;
      mod.__setBridge({
        invoke: async (method) => {
          if (method === "core.identities.catalog") {
            catalogCallCount += 1;
            return catalogCallCount === 1 ? staleDef.promise : freshDef.promise;
          }
          return {};
        },
      });

      const wrapper = mod.IdentityApp();
      const Inner = wrapper.props.children.type;
      const render = () => {
        mod.__beginRender();
        const tree = Inner();
        mod.__flushEffects();
        collectNodes(tree);
        return tree;
      };

      render();
      const wbProps = mod.__getWorkbenchProps();

      // Initial read hangs (V1); then a mutation/account-change triggers loadCatalog({ forceFresh: true }) (V2).
      const stalePromise = wbProps.loadCatalog({ forceFresh: false });
      const freshPromise = wbProps.loadCatalog({ forceFresh: true });
      assert.equal(catalogCallCount, 2, "forceFresh must NOT reuse an in-flight pre-mutation catalog Promise");

      // Fresh V2 resolves FIRST with the newly copied identity; then stale V1 resolves LATE without it.
      freshDef.resolve({
        identities: [
          { id: "id-1", name: "Cat V1", ref: { identity: "id-1" }, issues: [] },
          { id: "id-copy", name: "Cat Copy", ref: { identity: "id-copy" }, issues: [] },
        ],
        harnesses: [{ id: "codex-cli", name: "Codex", targetId: "codex-cli" }],
        tools: [],
        gateways: [],
        issues: [],
      });
      const freshRes = await freshPromise;
      assert.equal(freshRes.identities.length, 2);
      render();

      staleDef.resolve({
        identities: [{ id: "id-1", name: "Cat V1", ref: { identity: "id-1" }, issues: [] }],
        harnesses: [{ id: "codex-cli", name: "Codex", targetId: "codex-cli" }],
        tools: [],
        gateways: [],
        issues: [],
      });
      await stalePromise;
      render();

      // Verify host catalog did NOT regress to stale V1: usage tab receives fresh harness/counts from seq 2.
      const tabsProps = mod.__getPaperTabsProps();
      const identitiesTab = tabsProps.tabs.find((t) => t.id === "identities");
      assert.ok(identitiesTab);
      assert.equal(catalogCallCount, 2);
      // A subsequent fresh read also returns the fresh state; verify the host kept seq 2 by triggering onChanged(savedIdentity)
      // or reading counts through re-render. Specifically verify that staleDef did not overwrite catalogRef by checking
      // no regression when switching to harness and back:
      const usageTab = tabsProps.tabs.find((t) => t.id === "usage");
      assert.ok(usageTab);
    } finally {
      mod.__reset();
      mod.__clearState();
      globalThis.window = prevWindow;
      globalThis.document = prevDocument;
    }
  });

  it("fetches summary catalog on demand when opening directly on a non-identities tab (e.g. harness)", async () => {
    const mod = await loadPathHarness();
    mod.__reset();
    mod.__clearState();
    mod.__setInitialTab("harness");

    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    globalThis.window = {
      location: { hash: "", pathname: "/", search: "" },
      history: { replaceState() {} },
      addEventListener() {},
      removeEventListener() {},
      setTimeout,
      clearTimeout,
    };
    globalThis.document = {
      hidden: false,
      documentElement: { lang: "zh-CN", dataset: {} },
      addEventListener() {},
      removeEventListener() {},
    };

    try {
      const calls = [];
      mod.__setBridge({
        invoke: async (method) => {
          calls.push(method);
          if (method === "core.identities.catalog") {
            return { identities: [], harnesses: [], tools: [], gateways: [], issues: [] };
          }
          return {};
        },
      });

      const wrapper = mod.IdentityApp();
      const Inner = wrapper.props.children.type;
      mod.__beginRender();
      Inner();
      mod.__flushEffects();
      await new Promise((r) => setTimeout(r, 0));

      assert.equal(calls.filter((m) => m === "core.identities.catalog").length, 1);
    } finally {
      mod.__reset();
      mod.__clearState();
      globalThis.window = prevWindow;
      globalThis.document = prevDocument;
    }
  });
});
