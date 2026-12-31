export type Jump = {
  kind: "view" | "tool" | "register" | "record" | "incident" | "service" | "archive" | "schema" | "change";
  id: string;
  label: string;
  hint: string;
  context?: string;
  keywords?: string;
  fields?: Record<string, string[]>;
};
export type SearchHit = { item: Jump; reason?: string; approximate?: boolean; finding?: string };

// Index only named display fields supplied by the open copy. A new property
// on an incident or a service record must not make its contents searchable.
const metadata = [
  "creator", "identifier", "location", "format", "year", "availability", "status", "finding",
  "record", "stage", "priority", "state", "incident", "report", "service", "reference",
] as const;
type Field = typeof metadata[number] | "id" | "title" | "kind" | "hint" | "context" | "keywords";
type Entry = { field: Field; display: string; text: string; words: string[]; code?: string };
type Term = { field?: Field; text: string; code?: string; scheme?: string; exclude?: boolean; phrase?: boolean };
const qualifiers = new Map<string, Field>([
  ...metadata.map(key => [key, key] as const), ["title", "title"], ["id", "id"], ["kind", "kind"],
  ["author", "creator"], ["type", "kind"], ["severity", "priority"], ["branch", "location"], ["ref", "reference"],
]);
const schemes = new Set(["isbn", "issn", "doi", "oclc", "lccn", "ismn", "orcid", "upc", "local", "uri"]);
const kinds = new Map<string, Jump["kind"]>([
  ["record", "record"], ["incident", "incident"], ["case", "incident"], ["ticket", "incident"], ["service", "service"],
  ["register", "register"], ["schema", "schema"], ["view", "view"], ["archive", "archive"], ["change", "change"],
]);
const fold = (value: string) => value.normalize("NFD").toLowerCase().replace(/\p{M}/gu, "");
const words = (value: string) => fold(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const singular = (text: string) => text.replace(/s$/, "");
const isCode = /^(?:acl|bib|srv)[- ]?(?:\d|$)|^srv[- ][a-z]+[- ]/;
const doi = /^(?:doi[: ]*|https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d{4,9}\/\S+$/;

// Keep DOI punctuation significant. Spaces and hyphens are presentation
// variants of ISBNs and local references, never permission to edit a digit.
function code(value: string) {
  const key = value.trim().toLowerCase();
  if (doi.test(key)) return key.replace(/^(?:doi[: ]*|https?:\/\/(?:dx\.)?doi\.org\/)/, "");
  return key.replace(/[\s-]/g, "");
}

function entries(item: Jump) {
  const row: Entry[] = [];
  function add(field: Field, display?: string) {
    if (!display) return;
    const text = words(display);
    if (!text) return;
    const identifier = ["identifier", "id", "record", "incident", "reference", "hint"].includes(field);
    const tokens = text.split(" ");
    const value = field === "identifier" && schemes.has(tokens[0]) ? display.replace(/^\w+[: ]+/, "") : display;
    const previous = row.at(-1);
    // Catalog checks supply each display label immediately before its code.
    if (field === "finding" && /^[A-Z]+(_[A-Z]+)+$/.test(display)) {
      display = previous?.field === "finding" ? previous.display : text;
    }
    if (field === "identifier" && schemes.has(tokens[0])) {
      display = (tokens[0] === "local" ? "Local ID" : tokens[0].toUpperCase()) + " " + value;
    }
    if (field === "priority") {
      display += " priority";
      tokens.push("priority");
    }
    row.push({ field, display, text, words: tokens, code: identifier ? code(value) : undefined });
  }
  add("id", item.id);
  add("title", item.label);
  if (item.hint !== item.id) add("hint", item.hint);
  add("context", item.context);
  add("kind", item.kind);
  const fields = item.fields;
  for (const field of metadata) for (const value of fields?.[field] ?? []) add(field, value);
  add("keywords", item.keywords);
  return { item, row };
}

// Map familiar desk language to the words the interface actually displays.
// An alias never changes a quoted title, identifier, or free-text evidence.
const stages = new Map([
  ["authentication", "auth"], ["off campus access", "auth"], ["remote access", "auth"],
  ["normalisation", "normalize"], ["normalization", "normalize"], ["fulfilment", "fulfillment"],
]);
const framing = new Set("which what where who how are is can could show list find please me i need want give tell there all my with by for from in on at the a an of do to that have has and but".split(" "));
const queries = /^(?:which|what|where|who|how|can|could|show|list|find|please|give|tell|i)\b/;
const scopes = /\b(?:tickets?|incidents?|cases?|records?|changes?|registers?|services?|archives?|schemas?)\b/;
const constraints = /\b(?:available|suppressed|requestable|public|linked|without|open|closed|resolved|unresolved|monitoring|investigating|priority|high|medium|low|proxy|discovery|fulfillment)\b/;

// Translate known library questions into the same terms as field searches.
// Never discard an unknown subject or turn a failed conjunction into an OR.
function question(text: string) {
  return text
    .replace(/\b(?:off[- ]campus|remote) access (?:incidents?|tickets?|cases?)\b/g, "stage:auth kind:incident")
    .replace(/\b(?:authentication|proxy|login) (?:issues?|problems?|failures?)\b/g, "stage:auth kind:incident")
    .replace(/\b(?:invalid|bad) isbns?\b/g, "finding:ISBN_INVALID")
    .replace(/\b(?:invalid|bad) dois?\b/g, "finding:DOI_INVALID")
    .replace(/\bduplicate identifiers?\b/g, "finding:IDENTIFIER_DUPLICATE")
    .replace(/\bduplicate (?:record )?ids\b/g, "finding:RECORD_ID_DUPLICATE")
    .replace(/\b(?:unsafe urls?|unsafe links?)\b/g, "finding:URL_UNSAFE")
    .replace(/\bchanges?\s+(?:linked|related|attached)\s+to\s+(?:incident\s+)?/g, "kind:change incident:")
    .replace(/\bwithout (?:a |an |any )?(?:linked )?record\b/g, "-record:*")
    .replace(/\b(?:not requestable|unrequestable|cannot be requested)\b/g, 'status:"not requestable"')
    .replace(/\bnot suppressed\b/g, "-status:suppressed")
    .replace(/\b(high|medium|low)[ -]priority\b/g, "priority:$1")
    .replace(/\b(books?|articles?|records?) by (.+?)(?=\s+(?:are|is|in|at|from|with|and)\s|$)/, '$1 creator:"$2"');
}

function parse(query: string) {
  const input = fold(query.trim()).replace(/[“”]/g, '"').replace(/\?$/, "");
  const asking = queries.test(input);
  // Nouns in the middle of a title ("Tidal records of…") are literal.
  const scoped = (scopes.test(input) && (asking || constraints.test(input) ||
    /\b(authentication|normalisation|normalization|fulfilment|remote|off[- ]campus)\b/.test(input)))
    || /^(?:incidents?|records?|cases?|changes?|books?|videos?|articles?) (?:by|in|for|from|at|with) /.test(input);
  const simple = !/[":]/.test(input);
  const prepared = (simple ? question(input) : input)
    .replace(/\b(acl|bib)\s+(?=\d)/g, "$1-")
    .replace(/\b(isbn|issn)[: ]+(\d[\d -]*[\dx])\b/g, (_, name, number) => name + ":" + code(number));
  const terms: Term[] = [];
  for (const token of prepared.matchAll(/(-?)(?:([a-z]+):(?!\/\/))?(?:"([^"]*)"?|([^\s"]+))/gu)) {
    const [, minus, key, quoted, bare] = token;
    const value = quoted ?? bare;
    const phrase = quoted !== undefined;
    const scheme = schemes.has(key) ? key : undefined;
    let field: Field | undefined = scheme ? "identifier" : qualifiers.get(key);
    let text = words(value);
    if (key && !field) return [];
    if (value === "*" && field) text = "*";
    if (!text) continue;
    if (!key && !phrase && !minus) {
      if (text === "and" || text === "but" || ((asking || scoped) && framing.has(text))) continue;
      const kind = kinds.get(singular(text));
      if (scoped && kind) { field = "kind"; text = kind; }
      if (/^(books?|videos?|articles?)$/.test(text) && (asking || scoped)) { field = "format"; text = singular(text); }
      if (/^(suppressed|requestable|public)$/.test(text)) field = "status";
      if (text === "available") field = "availability";
      if (/\b(incidents?|cases?|tickets?)\b/.test(input)) {
        if (stages.has(text)) field = "stage";
        if (/^(open|unresolved)$/.test(text)) { field = "state"; text = "unresolved"; }
        if (/^(discovery|normalize|source|auth|proxy|fulfillment)$/.test(text)) field = "stage";
      }
      if (/^(resolved|monitoring|investigating)$/.test(text)) field = "state";
      if (/^(high|medium|low)$/.test(text) && scoped) field = "priority";
    }
    if (field === "stage") text = stages.get(text) ?? text;
    if (field === "kind") text = kinds.get(singular(text)) ?? text;
    const identifier = isCode.test(value) || doi.test(value) || /^\d(?:[\d-]{6,}[\dx])$/.test(value)
      || (field === "identifier" && /\d/.test(value))
      || (field === "id" || field === "record" || field === "incident" || field === "reference") && text !== "*";
    terms.push({ field, text, code: identifier ? code(value) : undefined, scheme, phrase, exclude: !!minus });
    if (terms.length > 32) return [];
  }
  return terms;
}

function matches(entry: Entry, term: Term) {
  if (term.field && entry.field !== term.field) return false;
  if (term.scheme && term.scheme !== entry.words[0]) return false;
  if (term.text === "*") return true;
  if (term.code) {
    if (entry.field === "identifier" || term.phrase || term.field === "record" || term.field === "incident") return entry.code === term.code;
    return entry.code?.startsWith(term.code);
  }
  // Preserve the result as "open high priority …" is being typed, before
  // the final noun scopes the query. state:open remains strictly literal.
  if (entry.field === "state" && ((term.field === "state" && term.text === "unresolved") ||
    (!term.field && !term.phrase && "open".startsWith(term.text)))) {
    return ["investigating", "monitoring", "open"].includes(entry.text);
  }
  if (term.field && ["kind", "priority", "state", "year", "availability", "status"].includes(term.field)) return entry.text === term.text;
  if (term.phrase || term.text.includes(" ")) return (" " + entry.text + " ").includes(" " + term.text + " ");
  return entry.words.some(word => word.startsWith(term.text));
}

// One insertion, removal, substitution or adjacent transposition. Only
// consider ordinary words when the entire exact search has returned nothing.
function nearby(left: string, right: string) {
  if (Math.abs(left.length - right.length) > 1) return false;
  if (left.length > right.length) return nearby(right, left);
  let i = 0;
  while (i < left.length && left[i] === right[i]) i++;
  if (left.length !== right.length) return left.slice(i) === right.slice(i + 1);
  return left.slice(i + 1) === right.slice(i + 1) ||
    left[i] === right[i + 1] && left[i + 1] === right[i] && left.slice(i + 2) === right.slice(i + 2);
}

function evaluate(row: Entry[], terms: Term[], approximate: boolean) {
  let correction: string | undefined;
  const reasons: Entry[] = [];
  let rank = 0;
  for (const term of terms) {
    let hit = row.find(entry => matches(entry, term));
    if (term.exclude) {
      if (hit) return;
      continue;
    }
    if (!hit && approximate && !correction && !term.phrase && !term.code && /^\p{L}{5,36}$/u.test(term.text)) {
      for (const entry of row) {
        if (!["title", "creator", "location", "context", "keywords"].includes(entry.field)) continue;
        if (term.field && entry.field !== term.field) continue;
        correction = entry.words.find(word => /^\p{L}{4,37}$/u.test(word) && nearby(word, term.text));
        if (correction) { hit = entry; break; }
      }
    }
    if (!hit) return;
    if (metadata.some(field => field === hit.field) && !reasons.includes(hit)) reasons.push(hit);
    rank += hit.field === "title" || hit.field === "id" ? 0 : hit.field === "context" ? 1 : 2;
  }
  // Readers see the same order of evidence regardless of query word order.
  const context = " " + (row.find(entry => entry.field === "context")?.text ?? "") + " ";
  const details = new Set<string>();
  for (const entry of row) {
    if (reasons.includes(entry) && !context.includes(" " + entry.text + " ")) details.add(entry.display);
  }
  if (correction) details.add("Close match · " + correction);
  const findings = new Set(reasons.filter(entry => entry.field === "finding").map(entry => entry.display));
  const finding = findings.size === 1 ? [...findings][0] : undefined;
  return { rank, finding, reason: [...details].join(" · ") || undefined, approximate: correction !== undefined };
}

export function prepareSearch(items: Jump[]): (query: string) => SearchHit[] {
  let index: ReturnType<typeof entries>[] | undefined;
  return query => {
    if (!query.trim()) return items.map(item => ({ item }));
    if (query.length > 512) return [];
    const shortcut = /^0[1-7]$/.test(query.trim()) && items.find(item => item.kind === "view" && item.hint === query.trim());
    if (shortcut) return [{ item: shortcut }];
    const terms = parse(query);
    if (!terms.length) return [];
    const raw = words(query);
    const ids = terms.every(term => term.code && !term.exclude && !term.field && isCode.test(term.text));
    const pair = ids && terms.length > 1 && /\s(?:and|\+)\s/i.test(query);
    const literalAllowed = !/[":]/.test(query) && !terms.some(term => term.exclude || term.code);
    const rows = index ??= items.map(entries);
    const lookup = (approximate: boolean) => {
      const results: (SearchHit & { rank: number })[] = [];
      for (const { item, row } of rows) {
        const direct = row[0]?.code && terms.some(term => term.code === row[0].code);
        if (pair && !direct) continue;
        if (ids && item.kind === "change" && !direct) continue;
        // Keep a title prefix visible throughout typing, even when a word
        // such as "available" also names an operational filter.
        const literal = literalAllowed && row.find(entry =>
          (entry.field === "title" || entry.field === "context") && entry.text.startsWith(raw));
        const match = literal || pair ? { rank: 0 } : evaluate(row, terms, approximate);
        if (!match) continue;
        const rank = direct || literal && literal.field === "title" && literal.text === raw ? -4
          : literal && literal.text === raw ? -3 : item.kind === "register" ? -2 : literal ? -1 : match.rank;
        results.push({ item, ...match, rank });
      }
      return results.sort((a, b) => a.rank - b.rank).map(({ item, reason, approximate, finding }) => ({ item, reason, approximate, finding }));
    };
    const exact = lookup(false);
    return exact.length ? exact : lookup(true);
  };
}

// Return text runs for React. Never construct markup or a regexp from input.
export function matchParts(value: string, query: string): { text: string; match: boolean }[] {
  const parts: { text: string; match: boolean }[] = [];
  const needles = query.length > 512 ? [] : parse(query)
    .filter(term => !term.exclude).flatMap(term => term.text.split(" "))
    .filter(word => !framing.has(word) && word !== "*");
  let end = 0;
  for (const token of value.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu)) {
    if (!needles.some(word => fold(token[0]).startsWith(word))) continue;
    const gap = value.slice(end, token.index);
    const previous = parts.at(-1);
    if (previous?.match && !/[\p{L}\p{N}]/u.test(gap)) previous.text += gap + token[0];
    else {
      if (gap) parts.push({ text: gap, match: false });
      parts.push({ text: token[0], match: true });
    }
    end = token.index + token[0].length;
  }
  if (end < value.length) parts.push({ text: value.slice(end), match: false });
  return parts;
}
