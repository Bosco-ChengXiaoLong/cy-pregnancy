import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkMpPackage } from "../scripts/check-mp-package.mjs";

test("微信发行包检查拒绝 app.json 中缺少 JS 的页面，完整文件可通过", () => {
  const root = mkdtempSync(join(tmpdir(), "cy-mp-package-"));
  try {
    const page = "pages/mine/references";
    mkdirSync(join(root, "pages/mine"), { recursive: true });
    writeFileSync(join(root, "app.json"), JSON.stringify({ pages: [page] }));
    writeFileSync(join(root, "app.js"), "");
    writeFileSync(join(root, page + ".json"), "{}");
    writeFileSync(join(root, page + ".wxml"), "<view />");
    assert.throws(() => checkMpPackage(root), /references\.js/);
    writeFileSync(join(root, page + ".js"), "Page({})");
    assert.equal(checkMpPackage(root).pages, 1);
    writeFileSync(
      join(root, page + ".json"),
      JSON.stringify({
        usingComponents: { missing: "../../components/Missing" },
      }),
    );
    assert.throws(() => checkMpPackage(root), /components[\\/]Missing\.js/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
