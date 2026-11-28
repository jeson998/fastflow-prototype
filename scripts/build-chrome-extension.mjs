/* global URL, console */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const archiveRoot = join(root, "archive", "prototype-v8");
const extensionRoot = join(root, "apps", "chrome-extension");
const output = join(extensionRoot, "dist");
// Frozen platform transitional script: points to the archived v8 prototype.
// Chrome extension is frozen until Windows desktop + @fastflow/web stabilize.
const prototype = join(archiveRoot, "snapdo-prototype-v4.html");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ["manifest.json", "background.js", "content.js"]) {
  await cp(join(extensionRoot, file), join(output, file));
}
await cp(join(archiveRoot, "fastflow-v8.css"), join(output, "fastflow-v8.css"));
await cp(join(archiveRoot, "fastflow-v8.js"), join(output, "fastflow-v8.js"));
await cp(join(extensionRoot, "popup-override.css"), join(output, "popup-override.css"));

const source = await readFile(prototype, "utf8");
let inlineIndex = 0;
const popupWithExternalScripts = source.replace(/<script>[\s\S]*?<\/script>/g, () => {
  const name = `popup-inline-${inlineIndex++}.js`;
  return `<script src="${name}"></script>`;
});
const extensionHostScript = `<script src="chrome-host.js"></script>`;
const popup = popupWithExternalScripts.replace(
  "</head>",
  `<link rel="stylesheet" href="popup-override.css" />${extensionHostScript}</head>`,
);
await writeFile(join(output, "popup.html"), popup, "utf8");
inlineIndex = 0;
for (const match of source.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
  await writeFile(join(output, `popup-inline-${inlineIndex++}.js`), match[1], "utf8");
}
await writeFile(
  join(output, "chrome-host.js"),
  `document.documentElement.dataset.fastflowHost = "chrome";\nwindow.addEventListener("resize", () => {\n  const app = document.querySelector(".popup");\n  if (app) { app.style.removeProperty("width"); app.style.removeProperty("height"); }\n});\n`,
  "utf8",
);
console.log(`Chrome extension package prepared in ${output}`);
