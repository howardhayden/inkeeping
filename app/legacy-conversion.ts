import { assertSafeJsonText } from "./json-safety.ts";
import { MAX_FILE_BYTES, MAX_RECORDS, reviewImport, type ImportReview } from "./lab-core.ts";
import { assertSafeXmlText, escapeXml } from "./xml-safety.ts";

const dc = "http://purl.org/dc/elements/1.1/";
const schemes = new Set(["doi", "isbn", "issn", "oclc", "lccn", "orcid", "ismn", "upc", "uri", "local"]);
const identifierSlots = ["DOI", "ISBN", "ISSN"];
const cslFields = ["id", "type", "title", "author", "editor", "issued", "publisher", "publisher-place", "language",
  "abstract", ...identifierSlots, "URL", "volume", "issue", "page", "container-title", "keyword"];
const graphFields = ["@type", "@id", "identifier", "name", "author", "contributor", "datePublished",
  "publisher", "inLanguage", "about", "description", "license", "url"];

function hasOnly(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key));
}

function localId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value) && !/^urn:(in-keeping|lacl):/i.test(value);
}

function batch(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.length > 0 && value.length <= MAX_RECORDS;
}

function namedEntity(value: unknown, type: string) {
  return hasOnly(value, ["@type", "name"]) && value["@type"] === type && typeof value.name === "string";
}

// The first CSL writer always emitted all three slots, using "" for absent
// identifiers. Only this array profile can omit an explicitly empty slot.
function legacyCsl(data: unknown) {
  if (!batch(data)) return;
  let changed = false;
  for (const item of data) {
    if (!hasOnly(item, cslFields) || !localId(item.id) || typeof item.type !== "string" || typeof item.title !== "string") return;
    if (Object.entries(item).some(([key, value]) => !["author", "editor", "issued"].includes(key) && typeof value !== "string")) return;
    if (item.issued !== undefined && (!hasOnly(item.issued, ["date-parts"]) || !Array.isArray(item.issued["date-parts"]))) return;
    for (const names of [item.author, item.editor]) {
      if (!Array.isArray(names) || !names.every(name => hasOnly(name, ["family", "given"])
        && typeof name.family === "string" && typeof name.given === "string")) return;
    }
    for (const key of identifierSlots) {
      const slot = item[key];
      if (typeof slot !== "string" || slot !== slot.trim()) return;
      if (slot === "") {
        delete item[key];
        changed = true;
      }
    }
  }
  return changed ? JSON.stringify(data) : undefined;
}

// Early Schema.org exports placed the local record ID first, then typed
// identifiers. A link was repeated in @id and url when one was available.
function legacyGraph(data: unknown) {
  if (!hasOnly(data, ["@context", "@graph"]) || data["@context"] !== "https://schema.org" || !batch(data["@graph"])) return;
  for (const item of data["@graph"]) {
    if (!hasOnly(item, graphFields) || typeof item["@type"] !== "string" || typeof item.name !== "string"
      || !Array.isArray(item.identifier) || !Array.isArray(item.author) || !Array.isArray(item.contributor)
      || !Array.isArray(item.about) || !item.about.every(value => typeof value === "string")) return;
    if (Object.entries(item).some(([key, value]) => !["identifier", "author", "contributor", "about", "publisher"].includes(key) && typeof value !== "string")) return;
    if (item.publisher !== undefined && !namedEntity(item.publisher, "Organization")) return;
    if (!item.author.every(value => namedEntity(value, "Person")) || !item.contributor.every(value => namedEntity(value, "Person"))) return;
    const [id, ...identifiers] = item.identifier;
    if (!localId(id) || !identifiers.every(value => hasOnly(value, ["@type", "propertyID", "value"])
      && value["@type"] === "PropertyValue" && typeof value.propertyID === "string" && schemes.has(value.propertyID) && typeof value.value === "string")) return;
    const urn = `urn:in-keeping:${id}`;
    if (item.url === undefined) {
      if (item["@id"] !== `urn:lacl:${id}` && item["@id"] !== urn) return;
    } else if (typeof item.url !== "string" || !/^https:\/\//i.test(item.url) || item["@id"] !== item.url) return;
    item["@id"] = urn;
    item.identifier = identifiers;
  }
  return JSON.stringify(data);
}

function children(parent: Element) {
  const result: Element[] = [];
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === 3 && !node.textContent?.trim()) continue;
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (element.namespaceURI !== dc || element.attributes.length) return;
    result.push(element);
  }
  return result;
}

// The unqualified collection and dc:record wrappers were specific to this
// writer. Rebuild the wrappers only after checking the whole XML tree.
function legacyDc(text: string) {
  assertSafeXmlText(text);
  const document = new DOMParser().parseFromString(text, "application/xml");
  const root = document.documentElement;
  if (document.getElementsByTagName("parsererror").length || root.tagName !== "collection" || root.namespaceURI
    || root.attributes.length !== 1 || root.getAttribute("xmlns:dc") !== dc) return;
  const records = children(root);
  if (!batch(records)) return;
  const output: string[] = [];
  for (const record of records) {
    if (record.localName !== "record") return;
    const fields = children(record);
    if (!fields || fields[0]?.localName !== "identifier" || !localId(fields[0].textContent) || fields[1]?.localName !== "title") return;
    output.push("<oai_dc:dc>");
    for (const [index, field] of fields.entries()) {
      if (Array.from(field.childNodes).some(node => node.nodeType !== 3)) return;
      const value = field.textContent ?? "";
      const tag = field.localName;
      if (index && tag === "identifier" && !/^https:\/\//i.test(value)) {
        const separator = value.indexOf(":");
        if (separator < 1 || !schemes.has(value.slice(0, separator)) || !value.slice(separator + 1).trim()) return;
      }
      output.push(`<dc:${tag}>${index === 0 ? "urn:in-keeping:" : ""}${escapeXml(value)}</dc:${tag}>`);
    }
    output.push("</oai_dc:dc>");
  }
  return `<ik:collection xmlns:ik="https://hah.dev/ns/in-keeping/1" xmlns:oai_dc="http://www.openarchives.org/OAI/2.0/oai_dc/" xmlns:dc="${dc}">${output.join("")}</ik:collection>`;
}

/** Standalone conversion only. Never give transformed bytes workspace admission. */
export async function readLegacyConversion(file: File, current: ImportReview): Promise<ImportReview> {
  if (!current.digest || file.size !== current.bytes || file.size > MAX_FILE_BYTES) return current;
  const rejected = current.findings[0]?.code === "PARSE_REJECTED";
  const xml = rejected && current.format === "unknown" && /\.xml$/i.test(file.name);
  const csl = rejected && current.format === "csl-json";
  const graph = current.format === "jsonld" && (rejected || current.records[0]?.identifiers[0]?.scheme === "local");
  if (!xml && !csl && !graph) return current;
  let normalized: string | undefined;
  try {
    const bytes = await file.arrayBuffer();
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    if (Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("") !== current.digest) return current;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    normalized = xml ? legacyDc(text) : csl ? legacyCsl(assertSafeJsonText(text)) : legacyGraph(assertSafeJsonText(text));
  } catch {
    return current;
  }
  if (!normalized) return current;
  const checked = await reviewImport(new File([normalized], file.name, { type: file.type }));
  // A fresh object drops the import binding and preserves original provenance.
  return {
    ...checked, bytes: current.bytes, digest: current.digest,
    records: checked.records.map(record => ({ ...record, source: { ...record.source, digest: current.digest } })),
  };
}
