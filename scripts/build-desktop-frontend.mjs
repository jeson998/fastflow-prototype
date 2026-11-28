/* global URL, console */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { build as bundle } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const archiveRoot = join(root, "archive", "prototype-v8");
const desktopRoot = join(root, "apps", "desktop");
const output = join(desktopRoot, "dist");
// Phase 0 transitional bridge: keeps the existing Tauri shell buildable from the
// archived v8 prototype until Phase 1 unifies apps/desktop onto @fastflow/web.
const prototype = join(archiveRoot, "snapdo-prototype-v4.html");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ["fastflow-v8.css", "fastflow-todoist-theme.css", "fastflow-v8.js"]) {
  await cp(join(archiveRoot, file), join(output, file));
}
await cp(join(root, "assets"), join(output, "assets"), { recursive: true });
await cp(join(desktopRoot, "favicon.svg"), join(output, "favicon.svg"));
await cp(join(desktopRoot, "desktop.css"), join(output, "desktop.css"));
await cp(join(desktopRoot, "desktop-actions.js"), join(output, "desktop-actions.js"));
await cp(join(archiveRoot, "stitch-taskflow.css"), join(output, "stitch-taskflow.css"));
await bundle({
  entryPoints: [join(root, "packages", "ai", "src", "capture-parser.ts")],
  outfile: join(output, "capture-parser.js"),
  bundle: true,
  format: "iife",
  globalName: "FastFlowCaptureParserModule",
  platform: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
  footer: { js: "window.FastFlowCaptureParser = FastFlowCaptureParserModule;" },
});

const source = await readFile(prototype, "utf8");
const inlineScriptCount = [...source.matchAll(/<script>([\s\S]*?)<\/script>/g)].length;
let inlineIndex = 0;
const documentHtml = source
  .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-fastflow-host="desktop">')
  .replace(/<title>[\s\S]*?<\/title>/, "<title>快流 FastFlow</title>")
  .replace(/<kbd>⌘K<\/kbd>/g, "<kbd>Ctrl+K</kbd>")
  .replace(/<script>[\s\S]*?<\/script>/g, () => `<template data-desktop-script="${inlineIndex++}"></template>`)
  .replace(/<script src="fastflow-v8\.js[^"]*"><\/script>/, "")
  .replace(
    "</body>",
    '<script src="capture-parser.js"></script><script src="desktop-bootstrap.js"></script><script src="desktop-actions.js"></script></body>',
  );
await writeFile(
  join(output, "index.html"),
  documentHtml.replace(
    "</head>",
    '<link rel="stylesheet" href="desktop.css" /><link rel="stylesheet" href="stitch-taskflow.css" /><link rel="icon" href="favicon.svg" type="image/svg+xml" /></head>',
  ),
  "utf8",
);

inlineIndex = 0;
for (const match of source.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
  await writeFile(join(output, `desktop-inline-${inlineIndex++}.js`), match[1], "utf8");
}
await writeFile(
  join(output, "desktop-bootstrap.js"),
  `const FASTFLOW_STATE_KEY = "snapdo-v4-obsidian-atelier-v1";\nconst invoke = window.__TAURI__?.core?.invoke;\nconst nativeSetItem = localStorage.setItem.bind(localStorage);\nasync function bootFastFlow() {\n  document.documentElement.dataset.fastflowHost = "desktop";\n  if (invoke) {\n    try {\n      const saved = await invoke("load_workspace_state");\n      if (saved) nativeSetItem(FASTFLOW_STATE_KEY, saved);\n      localStorage.setItem = (key, value) => {\n        nativeSetItem(key, value);\n        if (key === FASTFLOW_STATE_KEY) void invoke("save_workspace_state", { payload: value });\n      };\n    } catch (error) { console.warn("SQLite state bridge unavailable", error); }\n  }\n  for (const source of ${JSON.stringify([...Array(inlineScriptCount)].map((_, index) => `desktop-inline-${index}.js`).concat("fastflow-v8.js"))}) {\n    await new Promise((resolve, reject) => {\n      const script = document.createElement("script");\n      script.src = source;\n      script.onload = resolve;\n      script.onerror = reject;\n      document.body.append(script);\n    });\n  }\n}\nvoid bootFastFlow();\n`,
  "utf8",
);
console.log(`Desktop frontend prepared in ${output}`);
