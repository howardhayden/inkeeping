import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, readdir, lstat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const digest = (bytes, encoding = "hex") => createHash("sha384").update(bytes).digest(encoding);
const receipt = "dist/in-keeping-integrity.json";
const entries = [
  "app", "public", "worker", "scripts", "index.html", "security-headers.ts",
  "package.json", "package-lock.json", "vite.config.ts", "vite.sites.config.ts", "wrangler.jsonc", "rooms.wrangler.jsonc",
  ".openai/hosting.json", "dist/.openai/hosting.json", "dist/client", "dist/server",
];

// The receipt stays outside the public assets. It binds the source and both
// build outputs without publishing source code, local paths or visitor data.
export async function inventory(base, inputs = entries) {
  const files = {};
  async function visit(name) {
    const path = join(base, name);
    const info = await lstat(path);
    if (info.isDirectory()) {
      for (const child of (await readdir(path)).sort()) await visit(name + "/" + child);
      return;
    }
    assert.ok(info.isFile(), "Expected a regular file at " + name);
    files[name] = digest(await readFile(path));
  }
  for (const entry of inputs) await visit(entry);
  return { version: 1, algorithm: "SHA-384", digest: digest(JSON.stringify(files)), files };
}

export async function sourceDigest() {
  const source = await inventory(root, entries.filter(path => !path.startsWith("dist/")));
  return source.digest;
}

export function bindAssets(html, files) {
  let scripts = 0, styles = 0;
  const page = html.replace(/<(?:script|link)\b[^>]*>/gi, tag => {
    const script = /^<script\b/i.test(tag);
    if (!script && !/\brel="(?:stylesheet|modulepreload)"/i.test(tag)) return tag;
    const match = tag.match(/\s(?:src|href)="(\/(?:assets\/[\w.-]+\.(?:js|css)|404\.css))"/);
    assert.ok(match, "Expected a local code asset");
    const hash = files["dist/client" + match[1]];
    assert.match(hash ?? "", /^[a-f0-9]{96}$/, "Missing local code asset");
    if (script) scripts++;
    if (match[1].endsWith(".css")) styles++;
    const clean = tag.replace(/\s+integrity="[^"]*"/g, "");
    return clean.replace(/^(<\w+)/, '$1 integrity="sha384-' + Buffer.from(hash, "hex").toString("base64") + '"');
  });
  assert.ok(styles && (scripts || !html.includes('id="root"')), "Missing entry assets");
  return page;
}

export async function writeIntegrity(base = root) {
  const { files } = await inventory(base, ["dist/client"]);
  for (const name of ["index.html", "404.html"]) {
    const path = join(base, "dist/client", name);
    const html = await readFile(path, "utf8");
    await writeFile(path, bindAssets(html, files));
  }
  await writeFile(join(base, receipt), JSON.stringify(await inventory(base), null, 2) + "\n");
}
export async function verifyIntegrity(base = root) {
  const recorded = JSON.parse(await readFile(join(base, receipt), "utf8"));
  const current = await inventory(base);
  if (JSON.stringify(current) !== JSON.stringify(recorded)) {
    const changed = Object.keys(current.files).filter(name => current.files[name] !== recorded?.files?.[name]);
    throw new Error("Source or packaged files changed after the build. Rebuild and recheck. " + changed.slice(0, 8).join(", "));
  }
  for (const name of ["index.html", "404.html"]) {
    const html = await readFile(join(base, "dist/client", name), "utf8");
    assert.equal(bindAssets(html, current.files), html, "Missing or mismatched subresource integrity");
  }
  assert.equal(current.files["public/_headers"], current.files["dist/client/_headers"], "Static headers changed in the build.");
  const scripts = Object.keys(current.files).filter(name => name.startsWith("dist/client/") && name.endsWith(".js"));
  const html = await readFile(join(base, "dist/client/index.html"), "utf8");
  for (const script of scripts) {
    const src = script.slice("dist/client".length);
    assert.ok(html.includes('"' + src + '"') || /^\/assets\/(?:batch|room)\.worker-[\w-]+\.js$/.test(src), "Unexpected executable " + src);
  }
  return current.digest;
}
