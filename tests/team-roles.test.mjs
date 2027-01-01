import test from "node:test";
import assert from "node:assert/strict";
import {
  validRole, announceRole, readAnnouncement, shareRoster, readRoster,
  isRoleControl, readFileRoles, recordFileRole, roomDescription,
} from "../app/team-roles.ts";
import { createBlankWorkspace } from "../app/lab-core.ts";
import { makeWorkspaceBackup, reviewWorkspaceBackup, consumeWorkspaceBackupReview } from "../app/workspace-backups.ts";

test("role labels accept multilingual job functions and reject hidden, overlong or injected text", () => {
  for (const value of ["Systems", "Archives & E-Resources", "Références", "目録", "أمين المكتبة", "A".repeat(100)])
    assert.equal(validRole(value), true);
  for (const value of [null, [], 2, {}, " ", "123", "\nGuest", "a\nb", "x\u001eL", "E\u2066", "R\u202e", "é\u0000", "A\u200b", "A".repeat(101), "<script>", "role "]) {
    assert.equal(validRole(value), false);
    assert.throws(() => announceRole(value));
  }
});

test("each channel can declare one role and only a host roster can identify a guest position", () => {
  const roles = ["Systems", "Cataloging", "Cataloging", "Preservation"];
  const announcement = announceRole(roles[1]);
  assert.ok(isRoleControl(announcement));
  assert.equal(readAnnouncement(announcement), roles[1]);
  assert.throws(() => readRoster(announcement, roles[1]));
  for (let self = 1; self < 4; self++) {
    const message = shareRoster(roles, self);
    assert.ok(isRoleControl(message));
    assert.throws(() => readAnnouncement(message));
    assert.throws(() => readRoster(message, "A different role"));
    const copy = readRoster(message, roles[self]);
    assert.deepEqual(copy, { self, roles });
    assert.match(roomDescription(copy), new RegExp("Guest " + self + " .*you"));
  }
  for (const i of [0, 4, -1, 1.5]) assert.throws(() => shareRoster(roles, i));
  for (const suffix of ["\nOwner", "\n", "a".repeat(5000)]) {
    assert.throws(() => readRoster(shareRoster(roles, 1) + suffix, roles[1]));
    assert.throws(() => readAnnouncement(announcement + suffix));
  }
});

test("file roles are bounded, independent of workspace history and bound to the reviewed bytes", async () => {
  const source = await createBlankWorkspace();
  let labels = [];
  for (let index = 0; index < 12; index++) labels = recordFileRole("Desk " + index, labels);
  assert.equal(labels.length, 8);
  assert.equal(labels[0], "Desk 11");
  assert.deepEqual(recordFileRole(labels[1], labels).slice(0, 3), ["Desk 10", "Desk 11", "Desk 9"]);
  for (const malformed of [[], true, ["Systems", "Systems"], ["A", {}], [...labels, "Ninth"]])
    assert.throws(() => readFileRoles(malformed));
  const plain = JSON.parse(await makeWorkspaceBackup(source));
  assert.ok(!Object.hasOwn(plain, "sharedFile"));
  const envelope = JSON.parse(await makeWorkspaceBackup(source, undefined, labels));
  assert.deepEqual(envelope.workspace, plain.workspace);
  assert.equal(envelope.payloadDigest, plain.payloadDigest);
  const read = () => reviewWorkspaceBackup(new File([JSON.stringify(envelope)], "team.json"));
  const review = await read();
  assert.deepEqual((await consumeWorkspaceBackupReview(review)).envelope.fileRoles, labels);
  review.envelope.fileRoles[0] = "Someone else";
  assert.equal(await consumeWorkspaceBackupReview(review), null);
  envelope.sharedFile.roles[0] = "Someone else";
  assert.equal((await read()).blocked, true);
  envelope.sharedFile.roles = labels;
  envelope.sharedFile.email = "unexpected";
  assert.equal((await read()).blocked, true);
});
