import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const UI_DIR = join(TEST_DIR, "..");

async function bundleAndLoad(contents) {
  const tmp = await mkdtemp(join(tmpdir(), "path-install-guide-test-"));
  const outfile = join(tmp, "bundle.cjs");
  const require = createRequire(import.meta.url);
  const reactRoot = dirname(require.resolve("react/package.json"));
  await build({
    bundle: true,
    format: "cjs",
    platform: "node",
    outfile,
    jsx: "automatic",
    logLevel: "silent",
    alias: { react: reactRoot },
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: { resolveDir: TEST_DIR, loader: "tsx", contents },
  });
  return { mod: require(outfile), cleanup: () => rm(tmp, { recursive: true, force: true }) };
}

describe("path-of-ai UI-C3 install-guide CSS & UI-C2 English guide rendering", () => {
  it("UI-C3: imports install-guide.css in source and emits all .sp-install-* rules in built ui/styles.css", async () => {
    const srcCss = await readFile(join(UI_DIR, "src/styles.css"), "utf8");
    assert.match(srcCss, /@import\s+["']@hikoo-core\/ai-weaver-ui\/styles\/install-guide\.css["']\s*;/);

    const builtCss = await readFile(join(UI_DIR, "styles.css"), "utf8");
    for (const selector of [
      ".sp-install-row-top",
      ".sp-install-card-title-row",
      ".sp-install-kind-pill",
      ".sp-install-card-summary",
      ".sp-install-row-actions",
    ]) {
      assert.ok(builtCss.includes(selector), `expected built path-of-ai/ui/styles.css to contain ${selector}`);
    }
  });

  it("UI-C2: renders English summaryEn/stepsEn for uninstalled engines in en locale", async (t) => {
    const { mod, cleanup } = await bundleAndLoad(`
      import { renderToStaticMarkup } from "react-dom/server";
      import { i18n } from "@hikoo-core/ai-weaver-ui";
      import { HarnessUninstalledGuideList } from "@hikoo-core/ai-weaver-ui/react";

      export function renderEnglishGuide() {
        try {
          i18n.set("en");
          return renderToStaticMarkup(
            <HarnessUninstalledGuideList
              focusTargetId="aider"
              items={[
                {
                  targetId: "aider",
                  displayName: "Aider",
                  kind: "cli",
                  installGuide: {
                    summary: "终端编程助手（支持通过网关接入模型）",
                    summaryEn: "Terminal coding assistant with gateway support",
                    downloadUrl: "https://aider.chat",
                    installCommand: "pip install aider-chat",
                    steps: ["运行安装命令", "在网关中配置模型"],
                    stepsEn: ["Run the install command", "Configure a model in Gateway"],
                  },
                },
              ]}
            />,
          );
        } finally {
          i18n.set("zh-CN");
        }
      }
    `);
    t.after(cleanup);

    const html = mod.renderEnglishGuide();
    assert.ok(html.includes("Terminal coding assistant with gateway support"));
    assert.ok(html.includes("Configure a model in Gateway"));
    assert.ok(!html.includes("终端编程助手"));
    assert.ok(!html.includes("在网关中配置模型"));
  });
});
