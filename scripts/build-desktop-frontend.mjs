/* global URL, console, process */
import { execFileSync } from "node:child_process";
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const webDist = join(root, "apps", "web", "dist");
const desktopDist = join(root, "apps", "desktop", "dist");

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
execFileSync(npmCmd, ["run", "build", "--workspace=@fastflow/web"], {
  cwd: root,
  stdio: "inherit",
  shell: process.platform === "win32",
});

await rm(desktopDist, { recursive: true, force: true });
await mkdir(desktopDist, { recursive: true });
await cp(webDist, desktopDist, { recursive: true });

console.log(`Desktop frontend copied from ${webDist} to ${desktopDist}`);
