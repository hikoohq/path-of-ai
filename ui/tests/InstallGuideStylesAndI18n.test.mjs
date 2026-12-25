import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const UI_DIR = join(TEST_DIR, "..");

describe("path-of-ai UI-C3 install-guide CSS bundle", () => {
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
});
