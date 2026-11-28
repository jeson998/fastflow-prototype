/* global URL, console, process */
import { execFileSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const desktopRoot = join(root, "apps", "desktop");
const tauriRoot = join(desktopRoot, "src-tauri");

const requiredFiles = [
  join(desktopRoot, "desktop-actions.js"),
  join(desktopRoot, "desktop.css"),
  join(desktopRoot, "favicon.svg"),
  join(tauriRoot, "Cargo.toml"),
  join(tauriRoot, "src", "main.rs"),
  join(tauriRoot, "tauri.conf.json"),
  join(tauriRoot, "capabilities", "default.json"),
];

for (const filePath of requiredFiles) {
  await access(filePath);
}

for (const scriptPath of [
  join(desktopRoot, "desktop-actions.js"),
  join(root, "scripts", "build-desktop-frontend.mjs"),
]) {
  execFileSync(process.execPath, ["--check", scriptPath], { stdio: "inherit" });
}

const tauriConfig = JSON.parse(await readFile(join(tauriRoot, "tauri.conf.json"), "utf8"));
if (!tauriConfig.productName || !tauriConfig.identifier) {
  throw new Error("tauri.conf.json must define productName and identifier.");
}
if (tauriConfig.build?.frontendDist !== "../dist") {
  throw new Error(
    `Expected tauri.conf.json build.frontendDist to be "../dist", got ${tauriConfig.build?.frontendDist}`,
  );
}
if (!Array.isArray(tauriConfig.app?.windows) || !tauriConfig.app.windows.some((win) => win?.label === "main")) {
  throw new Error('tauri.conf.json app.windows must define a "main" window.');
}

const capabilities = JSON.parse(await readFile(join(tauriRoot, "capabilities", "default.json"), "utf8"));
if (capabilities.identifier !== "default") {
  throw new Error(`Expected default capability identifier "default", got ${capabilities.identifier}`);
}
if (!Array.isArray(capabilities.windows) || !capabilities.windows.includes("main")) {
  throw new Error('capabilities/default.json must include "main" in windows.');
}
if (!Array.isArray(capabilities.permissions) || capabilities.permissions.length === 0) {
  throw new Error("capabilities/default.json must declare at least one permission.");
}

console.log("Desktop host syntax and Tauri configuration checks passed.");
