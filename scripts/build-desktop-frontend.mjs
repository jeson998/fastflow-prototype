/* global URL, console */
import { cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const desktopRoot = join(root, "apps", "desktop");
const concept = join(desktopRoot, "tapnow-concept");
const native = join(desktopRoot, "native");
const output = join(desktopRoot, "dist");

// A preview server rooted in dist keeps the directory locked on Windows;
// fall back to emptying its contents instead of removing the directory itself.
await rm(output, { recursive: true, force: true }).catch(async (error) => {
  if (error?.code !== "EBUSY" && error?.code !== "EPERM") throw error;
  for (const entry of await readdir(output)) await rm(join(output, entry), { recursive: true, force: true });
});
await mkdir(output, { recursive: true });

// TapNow workspace frontend (single source of truth shared with the web concept).
for (const file of ["tokens.css", "styles.css", "app.js", "collections.js", "mark.svg"]) {
  await cp(join(concept, file), join(output, file));
}
await cp(join(concept, "fonts"), join(output, "fonts"), { recursive: true });
for (const file of ["bridge.js", "dock.js"]) await cp(join(native, file), join(output, file));

const workspaceHtml = `<!doctype html>
<html lang="zh-CN" data-fastflow-host="desktop">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#171717" />
    <title>快流 FastFlow</title>
    <link rel="icon" type="image/svg+xml" href="mark.svg" />
    <link rel="stylesheet" href="tokens.css" />
    <link rel="stylesheet" href="styles.css" />
    <script src="bridge.js" defer></script>
    <script src="collections.js" defer></script>
    <script src="app.js" defer></script>
  </head>
  <body class="ff-host ff-workspace">
    <main id="workspace" class="workspace" hidden aria-label="快流工作面板"></main>
    <div id="floating-root"></div>
    <dialog id="dialog" class="dialog"></dialog>
    <div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
  </body>
</html>
`;

const dockHtml = `<!doctype html>
<html lang="zh-CN" data-fastflow-host="desktop">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#171717" />
    <title>快流 FastFlow</title>
    <link rel="icon" type="image/svg+xml" href="mark.svg" />
    <link rel="stylesheet" href="tokens.css" />
    <link rel="stylesheet" href="styles.css" />
    <script src="dock.js" defer></script>
  </head>
  <body class="ff-host ff-dock">
    <div class="ff-stage" data-tauri-drag-region>
      <nav id="dock" class="dock" data-tauri-drag-region aria-label="快流常驻功能条"></nav>
    </div>
  </body>
</html>
`;

await writeFile(join(output, "index.html"), workspaceHtml, "utf8");
await writeFile(join(output, "dock.html"), dockHtml, "utf8");
console.log(`Desktop frontend prepared in ${output}`);
