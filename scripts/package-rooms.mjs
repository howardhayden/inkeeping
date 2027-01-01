import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyIntegrity, inventory } from "./asset-integrity.mjs";

const base = fileURLToPath(new URL("../", import.meta.url));
const source = join(base, "dist/client");
const site = join(base, "dist/rooms-client");
const config = JSON.parse(await readFile(join(base, "rooms.wrangler.jsonc"), "utf8"));
assert.equal(config.name, "in-keeping-rooms");
assert.deepEqual(config.routes, [{ pattern: "rooms.inkeep.ing", custom_domain: true }]);
assert.equal(config.assets.directory, "./dist/rooms-client");
assert.equal(config.workers_dev, false);
assert.equal(config.preview_urls, false);
assert.equal(config.observability.enabled, false);
assert.equal(config.assets.run_worker_first, true);
const verified = await verifyIntegrity();
const receipt = JSON.parse(await readFile(join(base, "dist/in-keeping-integrity.json"), "utf8"));
const selected = Object.keys(receipt.files).filter(name => name.startsWith("dist/client/"))
  .map(name => name.slice("dist/client/".length)).filter(name => !["_headers", "sitemap.xml"].includes(name));
assert.ok(selected.includes("index.html") && selected.filter(name => name.startsWith("assets/room.worker-")).length === 1);
await mkdir(site, { recursive: true });
// Rebuild in a fresh directory if the set of hashed filenames changed. Never
// ship files left by older builds or remove unrelated files from a checkout.
for (const item of await readdir(site, { recursive: true, withFileTypes: true })) {
  if (item.isDirectory()) continue;
  const file = join(item.parentPath, item.name);
  assert.ok(item.isFile() && selected.some(name => join(site, name) === file), "Use a fresh dist/rooms-client before packaging.");
}
for (const name of selected) {
  const dest = join(site, name);
  await mkdir(dirname(dest), { recursive: true });
  let content = await readFile(join(source, name));
  if (name === "index.html") {
    const html = content.toString();
    assert.ok(html.includes('<html lang="en">') && html.includes('href="https://inkeep.ing/"'));
    content = html.replace('<html lang="en">', '<html lang="en" data-room-bridge="v1">')
      .replaceAll("https://inkeep.ing/", "https://rooms.inkeep.ing/")
      .replace("<title>IN KEEPING — Library systems continuity</title>", "<title>IN KEEPING — Shared rooms</title>");
  }
  if (name === "robots.txt") content = "User-agent: *\nDisallow: /\n";
  await writeFile(dest, content);
}
assert.equal(await verifyIntegrity(), verified);
const built = await inventory(base, ["dist/rooms-client"]);
for (const name of selected) {
  if (name === "index.html" || name === "robots.txt") continue;
  assert.equal(built.files["dist/rooms-client/" + name], receipt.files["dist/client/" + name]);
}
await writeFile(join(base, "dist/rooms-integrity.json"), JSON.stringify({ ...built, source: verified }, null, 2) + "\n");
console.log("Verified room assets " + built.digest);
