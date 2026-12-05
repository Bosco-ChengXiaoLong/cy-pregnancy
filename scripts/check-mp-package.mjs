import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** 校验微信实际加载的入口，不能仅以编译完成或 WXSS 校验作为发行成功依据。 */
export function checkMpPackage(directory) {
  const root = resolve(directory);
  const errors = [];
  const load = (path) => JSON.parse(readFileSync(path, "utf8"));
  const app = load(join(root, "app.json"));
  const pages = [
    ...(app.pages || []),
    ...(app.subPackages || app.subpackages || []).flatMap((pkg) =>
      pkg.pages.map((page) => `${pkg.root}/${page}`),
    ),
  ];
  const checkEntry = (path, owner) => {
    for (const ext of [".js", ".json", ".wxml"]) {
      if (!existsSync(path + ext)) errors.push(`${owner} 缺少 ${path + ext}`);
    }
  };
  if (!existsSync(join(root, "app.js"))) errors.push("缺少 app.js");
  for (const page of pages) checkEntry(join(root, page), `页面 ${page}`);
  let components = 0;
  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".json")) {
        const json = load(path);
        for (const component of Object.values(json.usingComponents || {})) {
          if (/^(plugin|dynamicLib):\/\//.test(component)) continue;
          const componentPath = component.startsWith("/")
            ? join(root, component.slice(1))
            : resolve(dirname(path), component);
          checkEntry(componentPath, `组件 ${component}（${path}）`);
          components++;
        }
      }
    }
  }
  walk(root);
  if (errors.length)
    throw new Error(`微信发行包不完整：\n${errors.join("\n")}`);
  return { pages: pages.length, componentReferences: components };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  console.log(
    checkMpPackage(process.argv[2] || "unpackage/dist/build/mp-weixin"),
  );
}
