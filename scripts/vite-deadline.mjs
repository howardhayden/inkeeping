// Local build fallback for systems without GNU timeout. Preserve the same
// TERM deadline, forced stop and nonzero exit for either Vite build.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
function duration(input) {
  const match = /^(\d+(?:\.\d+)?)([smh]?)$/.exec(input);
  const milliseconds = match && Number(match[1]) * ({ m: 60000, h: 3600000 }[match[2]] ?? 1000);
  if (!(milliseconds > 0 && milliseconds <= 2147483647)) throw new Error("Invalid Vite build timeout.");
  return milliseconds;
}
const deadline = duration(process.env.SITES_BUILD_TIMEOUT || "3m");
const grace = duration(process.env.SITES_BUILD_KILL_AFTER || "10s");
const target = process.argv[2];
if (target !== "client" && target !== "sites") throw new Error("Unknown Vite target.");
const args = [fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url)), "build"];
if (target === "sites") args.push("--config", "vite.sites.config.ts");
const child = spawn(process.execPath, args, { stdio: "inherit" });
let force, expired = false;
const stop = () => {
  if (force) return;
  child.kill("SIGTERM");
  force = setTimeout(() => child.kill("SIGKILL"), grace);
};
const timeout = setTimeout(() => { expired = true; stop(); }, deadline);
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.once("close", code => {
  clearTimeout(timeout);
  clearTimeout(force);
  process.exitCode = expired ? 124 : code ?? 1;
  if (expired) console.error("Vite build timed out.");
});
