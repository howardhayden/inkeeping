/* global document, getComputedStyle */
// Optional browser acceptance test. Use the build on disk in an isolated
// browser context. No web server, live origin, account or user profile needed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { extname } from "node:path";

const playwright = createRequire(import.meta.url)("playwright-core");
export const engine = process.env.ENGINE || "chromium";
export const origin = "http://localhost:4303";
const build = new URL("../../dist/client/", import.meta.url);
const csp = (await readFile(new URL("_headers", build), "utf8")).match(/Content-Security-Policy: (.+)/)[1];
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };

// Desktop keeps the sidebar open across visits. The compact drawer closes
// after every choice. Open either through its own control when needed.
export async function openNavigation(page) {
  const trigger = page.getByRole("button", { name: /^(Show sidebar|Hide sidebar|Workspace menu)$/ });
  if (await trigger.getAttribute("aria-expanded") === "false") await trigger.click();
  await page.getByRole("navigation", { name: "Workspace" }).waitFor();
}

export async function start(t, { doubleText = false, roomOrigin, ...options } = {}) {
  const browser = await playwright[engine].launch({ headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1320, height: 940 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  context.on("weberror", (error) => errors.push(error.error().message));
  context.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  const enlarged = "\nhtml:root { font-size: 200%; }";
  async function enlargedIndex(html) {
    // Only this fixture rewrites CSS, so its matching test document needs
    // the digest of the deliberately enlarged stylesheet.
    const href = html.match(/href="(\/assets\/[^"]+\.css)"/)?.[1];
    if (!href) throw new Error("Missing stylesheet");
    const css = await readFile(new URL(href.slice(1), build), "utf8");
    const integrity = text => createHash("sha384").update(text).digest("base64");
    return html.replace(integrity(css), integrity(css + enlarged));
  }
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (roomOrigin && url.origin === roomOrigin) return route.continue();
    const asset = new URL(url.pathname.slice(1) || "index.html", build);
    if (roomOrigin || url.origin !== origin || !asset.href.startsWith(build.href) || !types[extname(asset.pathname)]) {
      errors.push(url.href);
      return route.abort();
    }
    const type = types[extname(asset.pathname)];
    // Model a reader's enlarged default text independently of window width.
    // Only the disposable page gets this extra rule. Keep the built CSP.
    const body = doubleText && type === "text/css"
      ? (await readFile(asset, "utf8")) + enlarged
      : doubleText && type === "text/html" ? await enlargedIndex(await readFile(asset, "utf8"))
      : await readFile(asset);
    await route.fulfill({ body, contentType: type, headers: { "Content-Security-Policy": csp } });
  });
  await page.goto(roomOrigin ?? origin);
  await page.locator("#overview-title").waitFor();
  await page.evaluate(() => document.fonts.ready);
  const colors = await page.evaluate(() => [
    document.querySelector('meta[name="theme-color"]').content,
    getComputedStyle(document.body).getPropertyValue("--canvas").trim(),
    getComputedStyle(document.body).backgroundColor,
  ]);
  assert.equal(colors[0], colors[1]);
  assert.equal(colors[2], "rgb(252, 251, 247)");
  t.diagnostic(`${engine} ${browser.version()}`);
  t.after(() => assert.deepEqual(errors, []));
  return page;
}
