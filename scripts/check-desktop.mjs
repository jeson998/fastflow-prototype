/* global URL, console, process */
import { execFileSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const desktopRoot = join(root, "apps", "desktop");
const tauriRoot = join(desktopRoot, "src-tauri");

const requiredFiles = [
  join(tauriRoot, "Cargo.toml"),
  join(tauriRoot, "src", "main.rs"),
  join(tauriRoot, "tauri.conf.json"),
  join(tauriRoot, "capabilities", "default.json"),
  join(root, "scripts", "build-desktop-frontend.mjs"),
];

for (const filePath of requiredFiles) {
  await access(filePath);
}

execFileSync(process.execPath, ["--check", join(root, "scripts", "build-desktop-frontend.mjs")], {
  stdio: "inherit",
});

const tauriConfig = JSON.parse(await readFile(join(tauriRoot, "tauri.conf.json"), "utf8"));
if (!tauriConfig.productName || !tauriConfig.identifier) {
  throw new Error("tauri.conf.json must define productName and identifier.");
}
if (tauriConfig.build?.frontendDist !== "../dist") {
  throw new Error(
    `Expected tauri.conf.json build.frontendDist to be "../dist", got ${tauriConfig.build?.frontendDist}`,
  );
}
const windowLabels = Array.isArray(tauriConfig.app?.windows) ? tauriConfig.app.windows.map((win) => win?.label) : [];
for (const label of ["dock", "main", "capture"]) {
  if (!windowLabels.includes(label)) {
    throw new Error(`tauri.conf.json app.windows must define a "${label}" window.`);
  }
}

const capabilities = JSON.parse(await readFile(join(tauriRoot, "capabilities", "default.json"), "utf8"));
if (capabilities.identifier !== "default") {
  throw new Error(`Expected default capability identifier "default", got ${capabilities.identifier}`);
}
for (const label of ["main", "dock", "capture"]) {
  if (!Array.isArray(capabilities.windows) || !capabilities.windows.includes(label)) {
    throw new Error(`capabilities/default.json must include "${label}" in windows.`);
  }
}
if (!Array.isArray(capabilities.permissions) || capabilities.permissions.length === 0) {
  throw new Error("capabilities/default.json must declare at least one permission.");
}

console.log("Desktop dual-window host syntax and Tauri configuration checks passed.");
