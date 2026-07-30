/* global URL, console */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const desktopRoot = join(root, "apps", "desktop");
const output = join(desktopRoot, "dist");
const prototype = join(root, "snapdo-prototype-v4.html");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ["fastflow-v8.css", "fastflow-v8.js"]) await cp(join(root, file), join(output, file));

const source = await readFile(prototype, "utf8");
let inlineIndex = 0;
const documentHtml = source
  .replace(/<script>[\s\S]*?<\/script>/g, () => `<template data-desktop-script="${inlineIndex++}"></template>`)
  .replace(/<script src="fastflow-v8\.js\?v=20260729-ui1"><\/script>/, "")
  .replace("</body>", '<script src="desktop-bootstrap.js"></script></body>');
await writeFile(join(output, "index.html"), documentHtml, "utf8");

inlineIndex = 0;
for (const match of source.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
  await writeFile(join(output, `desktop-inline-${inlineIndex++}.js`), match[1], "utf8");
}
await writeFile(
  join(output, "desktop-bootstrap.js"),
  `const FASTFLOW_STATE_KEY = "snapdo-v4-obsidian-atelier-v1";\nconst invoke = window.__TAURI__?.core?.invoke;\nconst nativeSetItem = localStorage.setItem.bind(localStorage);\nasync function bootFastFlow() {\n  if (invoke) {\n    try {\n      const saved = await invoke("load_workspace_state");\n      if (saved) nativeSetItem(FASTFLOW_STATE_KEY, saved);\n      localStorage.setItem = (key, value) => {\n        nativeSetItem(key, value);\n        if (key === FASTFLOW_STATE_KEY) void invoke("save_workspace_state", { payload: value });\n      };\n    } catch (error) { console.warn("SQLite state bridge unavailable", error); }\n  }\n  for (const source of ["desktop-inline-0.js", "fastflow-v8.js"]) {\n    await new Promise((resolve, reject) => {\n      const script = document.createElement("script");\n      script.src = source;\n      script.onload = resolve;\n      script.onerror = reject;\n      document.body.append(script);\n    });\n  }\n}\nvoid bootFastFlow();\n`,
  "utf8",
);
console.log(`Desktop frontend prepared in ${output}`);
