// Presence is a self-description. A role never grants access, authenticates an
// identity or decides how an incoming update is handled.
export const MAX_GUESTS = 3;
export const MAX_ROLE_LENGTH = 100;
export const MAX_FILE_ROLES = 8;
export type Roster = { self: number; roles: string[] };

const invalid = "Use a role of up to 100 characters, with letters, numbers and common punctuation.";
const protocolError = "Unrecognized room role information. Reconnect with a fresh invitation.";
const guestPrefix = "\u001eR\n";
const rosterPrefix = "\u001eL\n";

export function validRole(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_ROLE_LENGTH
    && value === value.trim() && value === value.normalize("NFC")
    && /\p{L}/u.test(value) && !/\p{Default_Ignorable_Code_Point}/u.test(value)
    && /^[\p{L}\p{M}\p{N}\p{Pd} .,&()/'’#:+]+$/u.test(value);
}

function requireRole(value: unknown) {
  if (!validRole(value)) throw new Error(invalid);
  return value;
}

// The separator cannot appear in a SHA-256 handoff header, role or invitation.
// Each link allows a single guest announcement. Only the host builds a list.
export function isRoleControl(wire: string) { return wire.startsWith("\u001e"); }
export function announceRole(role: string) { return guestPrefix + requireRole(role); }
export function readAnnouncement(wire: string) {
  if (!wire.startsWith(guestPrefix) || wire.length > guestPrefix.length + MAX_ROLE_LENGTH) throw new Error(protocolError);
  return requireRole(wire.slice(guestPrefix.length));
}

function roomRoster(roles: string[], self: number) {
  if (roles.length < 2 || roles.length > 1 + MAX_GUESTS || !Number.isInteger(self) || self < 1 || self >= roles.length)
    throw new Error(protocolError);
  return { self, roles: roles.map(requireRole) };
}

export function shareRoster(roles: string[], self: number) {
  const checked = roomRoster(roles, self);
  return rosterPrefix + self + "\n" + checked.roles.join("\n");
}

export function readRoster(wire: string, ownRole: string): Roster {
  if (wire.length > 5 + (MAX_GUESTS + 1) * (MAX_ROLE_LENGTH + 1) || !wire.startsWith(rosterPrefix))
    throw new Error(protocolError);
  const [index, ...labels] = wire.slice(rosterPrefix.length).split("\n");
  if (!/^[1-3]$/.test(index)) throw new Error(protocolError);
  const roster = roomRoster(labels, Number(index));
  if (roster.roles[roster.self] !== ownRole) throw new Error(protocolError);
  return roster;
}

export function readFileRoles(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > MAX_FILE_ROLES ||
      Object.keys(value).length !== value.length || new Set(value).size !== value.length)
    throw new Error("The shared file has invalid role information.");
  return value.map(requireRole);
}

// No identifiers or presence pings. Keep the latest distinct labels only.
export function recordFileRole(role: string, previous: string[] = []) {
  return [requireRole(role), ...previous.filter(label => label !== role)].slice(0, MAX_FILE_ROLES);
}

export function roomDescription({ self, roles }: Roster) {
  return roles.map((role, i) => (i ? "Guest " + i : "Host") + (i === self ? " (you)" : "") + " · " + role).join(" / ");
}
