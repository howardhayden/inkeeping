import assert from "node:assert/strict";
import test from "node:test";
import { startRoomServer } from "../../scripts/room-server.mjs";
import { engine, start } from "./fixture.mjs";

// All activation, editing and navigation go through keys. A locator can
// observe the current focus but must not move it on behalf of the user.
const tab = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const focused = (page, target) => target.and(page.locator(":focus"));

async function reach(page, target, reverse = false) {
  await target.waitFor();
  for (let step = 0; step < 30; step++) {
    if (await focused(page, target).count()) return;
    await page.keyboard.press(reverse ? "Shift+" + tab : tab);
  }
  assert.fail("Could not reach " + target + " with the keyboard.");
}

async function activate(page, target, reverse = false) {
  await reach(page, target, reverse);
  await page.keyboard.press("Space");
}

async function setup(t, host) {
  const server = await startRoomServer();
  t.after(() => server.close());
  const page = await start(t, { roomOrigin: server.origin });
  if (host) {
    await activate(page, button(page, "Explore sample data"));
    await page.locator("#open-ACL-01").waitFor();
    await page.keyboard.press("Control+s");
    await reach(page, page.getByLabel("Workspace name", { exact: true }));
    await page.keyboard.type("Sample desk");
    await activate(page, button(page, "Save in this browser"));
    await page.locator(".save-status").filter({ hasText: "Saved in this browser" }).waitFor();
  }
  await activate(page, page.locator(".team-toggle"), host);
  const sheet = page.getByRole("dialog", { name: "Workspace options" });
  for (const [label, value] of [["Your role", "Systems"], ["Policy or ticket", "Practice 1"]]) {
    await reach(page, sheet.getByLabel(label, { exact: true }));
    await page.keyboard.type(value);
  }
  const room = sheet.getByRole("region", { name: "Live room" });
  assert.equal(await room.count(), 0);
  await activate(page, sheet.getByRole("checkbox", { name: /Share saved changes/ }));
  await room.waitFor();
  return { page, room };
}

test("keyboard only · prepare a private invitation, recover from a bad reply and cancel", async t => {
  const { page, room } = await setup(t, true);
  const create = button(room, "Create invitation");
  await activate(page, create);
  // Do not focus a secret automatically or include its value in test output.
  await focused(page, button(room, "Copy invitation")).waitFor();
  const code = room.getByLabel("Private invitation");
  assert.ok(await code.evaluate(field => field.readOnly && field.value.length > 0));
  await reach(page, room.getByLabel("Guest reply"));
  await page.keyboard.type("invalid reply");
  await activate(page, button(room, "Connect guest"));
  const alert = room.getByRole("alert");
  await focused(page, alert).waitFor();
  assert.match(await alert.innerText(), /reply did not match/i);
  await activate(page, button(room, "Cancel pairing"), true);
  await focused(page, create).waitFor();
  assert.equal(await code.count(), 0);
  assert.equal(await alert.count(), 0);
  await page.keyboard.press("Escape");
  await focused(page, page.locator(".team-toggle")).waitFor();
});

test("keyboard only · a rejected invitation keeps the guest's input available for correction", async t => {
  const { page, room } = await setup(t, false);
  await activate(page, room.locator("summary").filter({ hasText: "Join with an invitation" }));
  const field = room.getByLabel("Invitation link");
  await reach(page, field);
  await page.keyboard.type("invalid invitation");
  await activate(page, button(room, "Prepare reply"));
  const alert = room.getByRole("alert");
  await focused(page, alert).waitFor();
  assert.match(await alert.innerText(), /check the invitation/i);
  await reach(page, field, true);
  assert.equal(await field.inputValue(), "invalid invitation");
  await activate(page, button(room, "Discard invitation"));
  assert.equal(await alert.count(), 0);
  assert.equal(await field.inputValue(), "");
  await page.keyboard.press("Escape");
  await focused(page, page.locator(".team-toggle")).waitFor();
});
