import type { HoldTier } from "./workspace-hold.ts";
export const roles = ["Systems", "Cataloging", "E-Resources", "Acquisitions", "Preservation", "Data Services"] as const;
export type Mode = "Local" | "Shared file" | "Live room";
export type ParseMetrics = { recordCount: number; lastParseMs: number; format: string };
export type DiagnosticsInput = {
  appVersion: string; activeTier: Mode; holdTier: HoldTier;
  recordCount: number; lastParse?: ParseMetrics; view: string;
};

// Do not serialize application state, file names, URLs, user agents or
// arbitrary keys supplied by importers. Only controlled format names pass.
export function diagnostics(input: DiagnosticsInput, browser: string) {
  const formats = /^(csv|tsv|kbart|marc(?: 21|xml| mnemonic)?|mrk|mrc|json|jsonld|csl-json|in-keeping-json|modsxml|dcxml|ris|bibtex|ead|atom|dctap)$/i;
  const last = input.lastParse;
  return {
    appVersion: input.appVersion,
    activeTier: input.activeTier,
    view: input.view,
    recordCount: input.recordCount,
    lastParseMs: last?.lastParseMs ?? null,
    lastParseCount: last?.recordCount ?? null,
    lastFormat: last ? (formats.test(last.format) ? last.format : "Other") : null,
    browserEngine: /Firefox\//.test(browser) ? "Gecko" : /Chrom(?:e|ium)\//.test(browser) ? "Blink" :
      /AppleWebKit\//.test(browser) ? "WebKit" : "Unknown",
    holdTier: input.holdTier,
  };
}

export function draftFeedback(role: string, institution: string, name: string, note: string, preview: string) {
  const body = [
    "Role — " + role, institution.trim() && "Institution — " + institution.trim(),
    name.trim() && "Name — " + name.trim(), note.trim(),
    preview && "Diagnostics\n\n```json\n" + preview + "\n```",
  ].filter(Boolean).join("\n\n");
  const title = encodeURIComponent("IN KEEPING feedback · " + role);
  const encoded = encodeURIComponent(body);
  return {
    body,
    issue: "https://github.com/howardhayden/inkeeping/issues/new?title=" + title + "&body=" + encoded,
    email: "mailto:?subject=" + title + "&body=" + encoded,
  };
}
