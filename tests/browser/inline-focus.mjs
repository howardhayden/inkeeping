// Use only the keyboard to move focus. In WebKit on macOS, Option-Tab also
// visits controls omitted by the default keyboard navigation preference.
import assert from "node:assert/strict";
import test from "node:test";
import { engine, start } from "./fixture.mjs";

const tab = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
const focused = (p, target) => target.and(p.locator(":focus"));
const search = p => p.getByRole("combobox", { name: "Find", exact: true });
const caret = field => field.evaluate(el => [el.selectionStart, el.selectionEnd]);

async function reach(p, target) {
  await target.waitFor();
  for (let i = 0; i < 24; i++) {
    if (await focused(p, target).count()) return;
    await p.keyboard.press(tab);
  }
  assert.fail("Could not reach " + target);
}

async function practice(t, query) {
  const p = await start(t);
  await p.keyboard.press(tab);
  await p.keyboard.press("Enter");
  await reach(p, p.getByRole("button", { name: "Explore sample data" }));
  await p.keyboard.press("Space");
  await p.locator(".overview-grid").waitFor();
  await p.keyboard.press("Meta+k");
  await focused(p, search(p)).waitFor();
  await p.keyboard.type(query);
  await p.keyboard.press("Enter");
  return p;
}

test("entering a native date announces the field and full date, then clears on exit", async t => {
  const p = await practice(t, "North Coast journals package");
  const feedback = p.locator("#field-feedback");
  const date = p.getByLabel("Renewal date", { exact: true });
  await reach(p, p.getByLabel("License URI", { exact: true }));
  await p.keyboard.press(tab);
  assert.equal(await date.inputValue(), "2027-06-30");
  const local = await date.evaluate(el => new Date(el.value + "T00:00:00")
    .toLocaleString(undefined, { dateStyle: "medium" }));
  assert.equal(await feedback.textContent(), "Renewal date. " + local);
  for (let i = 0; i < 8 && await feedback.textContent(); i++) await p.keyboard.press(tab);
  assert.equal(await feedback.textContent(), "");
  assert.equal(await date.inputValue(), "2027-06-30");
});

test("Find and a refused jump preserve the line's undo point and caret", async t => {
  const p = await practice(t, "Nightly authority");
  const press = key => p.keyboard.press(key);
  const mapping = p.getByRole("textbox", { name: "Mapping version", exact: true });
  const feedback = p.locator("#field-feedback");
  await reach(p, mapping);
  const original = await mapping.inputValue();
  await press("ArrowRight");
  await p.keyboard.type("x");
  await press("ArrowLeft");
  const before = await caret(mapping);
  await press("Meta+k");
  await focused(p, search(p)).waitFor();
  await press("Escape");
  await focused(p, mapping).waitFor();
  assert.deepEqual(await caret(mapping), before);
  await press("Escape");
  assert.equal(await mapping.inputValue(), original);
  assert.equal(await feedback.textContent(), "Previous value restored.");

  await p.keyboard.type("4");
  assert.equal(await feedback.textContent(), "");
  await press("Enter");
  const kept = await mapping.inputValue();
  assert.equal(await feedback.textContent(), "Value kept in this draft.");
  await p.keyboard.type("5");
  const unfinished = await mapping.inputValue();
  assert.equal(await feedback.textContent(), "");
  await press("Control+k");
  await focused(p, search(p)).waitFor();
  await p.keyboard.type("ACL-01");
  const prompt = p.waitForEvent("dialog").then(d => d.dismiss());
  await press("Enter");
  await prompt;
  await focused(p, search(p)).waitFor();
  await press("Escape");
  await focused(p, mapping).waitFor();
  assert.equal(await mapping.inputValue(), unfinished);
  await press("Escape");
  assert.equal(await mapping.inputValue(), kept);
  assert.equal(await feedback.textContent(), "Previous value restored.");

  // An ordinary Tab still ends the edit, so coming back starts a new line.
  await p.keyboard.type("6");
  const next = await mapping.inputValue();
  await press(tab);
  await press("Shift+" + tab);
  await focused(p, mapping).waitFor();
  await p.keyboard.type("7");
  await press("Escape");
  assert.equal(await mapping.inputValue(), next);
});

test("closing the draft sheet restores a selection without accepting the edit", async t => {
  const p = await practice(t, "North Coast journals");
  const press = key => p.keyboard.press(key);
  const title = p.getByRole("textbox", { name: "Record title", exact: true });
  await reach(p, title);
  const original = await title.inputValue();
  await press("ArrowRight");
  await p.keyboard.type(" review");
  await press("Shift+ArrowLeft");
  await press("Shift+ArrowLeft");
  const selected = await caret(title);
  assert.equal(selected[1] - selected[0], 2);
  await press("Meta+s");
  await p.getByRole("dialog", { name: "Finish your edit" }).waitFor();
  await press("Escape");
  await focused(p, title).waitFor();
  assert.deepEqual(await caret(title), selected);
  await press("Escape");
  assert.equal(await title.inputValue(), original);
  await focused(p, title).waitFor();
});

test("workspace shortcuts do not cover an active picker or lose its anchor", async t => {
  const p = await practice(t, "BIB-004103");
  await p.locator("#record-detail-title:focus").waitFor();
  await reach(p, p.getByRole("button", { name: "Edit record", exact: true }));
  await p.keyboard.press("Enter");
  const picker = p.getByRole("combobox", { name: "Resource type", exact: true });
  await reach(p, picker);
  if (!await picker.evaluate(el => el.ownerDocument.defaultView.getComputedStyle(el).appearance === "base-select")) {
    return t.skip("OS-managed picker");
  }
  const value = await picker.inputValue();
  await p.keyboard.press("Space");
  await p.keyboard.press("ArrowDown");
  for (const key of ["Meta+k", "Control+k", "Meta+s", "Control+s", "Meta+Alt+s"]) {
    await p.keyboard.press(key);
    assert.equal(await p.locator("dialog[open]").count(), 0, key);
    assert.ok(await picker.evaluate(el => el.matches(":open") && el.contains(el.ownerDocument.activeElement)), key);
  }
  await p.keyboard.press("Escape");
  await focused(p, picker).waitFor();
  assert.equal(await picker.inputValue(), value);
  await p.keyboard.press("Meta+k");
  await focused(p, search(p)).waitFor();
  await p.keyboard.press("Escape");
  await focused(p, picker).waitFor();
});

test("reopening a register reveals its list and keeps the selected record's edits", async t => {
  const p = await practice(t, "subscriptions");
  const press = key => p.keyboard.press(key);
  const register = p.locator("#service-register");
  await focused(p, register).waitFor();
  await p.setViewportSize({ width: 430, height: 860 });
  const row = p.getByRole("button", { name: /North Coast journals/ });
  await reach(p, row);
  await press("Enter");
  await p.locator("#service-entry-title:focus").waitFor();
  assert.ok(await register.isHidden());
  const title = p.getByRole("textbox", { name: "Record title", exact: true });
  await reach(p, title);
  await press("ArrowRight");
  await p.keyboard.type(" review");
  const draft = await title.inputValue();
  await press("Meta+k");
  await focused(p, search(p)).waitFor();
  await p.keyboard.type("renewal");
  await p.getByRole("option", { name: "Electronic Resources Register", selected: true }).waitFor();
  await press("Enter");
  await focused(p, register).waitFor();
  assert.equal(await register.inputValue(), "electronic-resources");
  await reach(p, row);
  await press("Enter");
  await p.locator("#service-entry-title:focus").waitFor();
  assert.equal(await title.inputValue(), draft);
});

test("returning to a register asks before discarding an unlisted new record", async t => {
  const p = await practice(t, "cataloguing");
  const press = key => p.keyboard.press(key);
  const register = p.locator("#service-register");
  await focused(p, register).waitFor();
  const add = p.getByRole("button", { name: "New record", exact: true });
  await reach(p, add);
  await press("Enter");
  await p.locator("select[name=kind]:focus").waitFor();
  const title = p.getByRole("textbox", { name: "Record title", exact: true });
  await reach(p, title);
  await p.keyboard.type("Incoming records");
  await press("Meta+k");
  await focused(p, search(p)).waitFor();
  await p.getByRole("option", { name: "Technical Services Register", selected: true }).waitFor();
  const decline = p.waitForEvent("dialog").then(d => d.dismiss());
  await press("Enter");
  await decline;
  await focused(p, search(p)).waitFor();
  await press("Escape");
  await focused(p, title).waitFor();
  assert.equal(await title.inputValue(), "Incoming records");
  await press("Meta+k");
  await focused(p, search(p)).waitFor();
  const accept = p.waitForEvent("dialog").then(d => d.accept());
  await press("Enter");
  await accept;
  await focused(p, register).waitFor();
  assert.equal(await register.inputValue(), "technical-services");
  assert.ok(await add.isEnabled());
});
