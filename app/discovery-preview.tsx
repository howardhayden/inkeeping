import { useMemo, useRef, useState } from "react";
import type { CatalogRecord } from "./lab-core";
import { plainKey } from "./keyboard";
import { paginate } from "./list-pagination";
import { useReadingChange } from "./reading-motion";
import { ListSearch, MatchText } from "./search-fields";
import { ReadingSheet } from "./workspace-guide";
import { prepareSearch, type Jump } from "./workspace-search";
import { entersReader } from "./workspace-window";
import "./discovery-preview.css";

const pageSize = 5;

// Project once, before indexing. Staff IDs are used only for selection and
// React keys. Links, local identifiers, notes and source data stay off the page.
function readerCatalog(records: CatalogRecord[]) {
  const entries = records.filter(record => record.publicVisible && !record.suppressed).map(record => {
    const { title, creators, year, edition, format, location, availability, requestable } = record;
    const identifiers = record.identifiers
      .filter(({ scheme, value }) => scheme !== "local" && scheme !== "uri" && value.trim() && !/[?#@]|[/\\]{2}|^[a-z]+:/i.test(value))
      .map(({ scheme, value }) => `${scheme.toUpperCase()} ${value}`);
    const item: Jump = {
      kind: "record", label: title || "Untitled record", hint: "", id: "",
      fields: {
        creator: creators, identifier: identifiers, year: [year], format: [format],
        location: [location], availability: [availability], status: [requestable ? "requestable" : "not requestable"],
      },
    };
    return {
      key: record.id, item, byline: creators.join(", "), year, edition, format, location, availability,
      requestable, identifiers, publisher: record.metadata?.publisher,
    };
  });
  const cards = new Map(entries.map(entry => [entry.item, entry]));
  const search = prepareSearch(Array.from(cards.keys()));
  return { entries, search: (query: string) => search(query).map(hit => cards.get(hit.item)!) };
}

export function DiscoveryPreview({ records, initialId, onClose }: {
  records: CatalogRecord[]; initialId?: string; onClose: () => void;
}) {
  const catalog = useMemo(() => readerCatalog(records), [records]);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(() => Math.max(0, catalog.entries.findIndex(entry => entry.key === initialId)));
  const results = useMemo(() => query.trim() ? catalog.search(query) : catalog.entries, [catalog, query]);
  const current = results[index] ?? results[0];
  const page = paginate(results, results[index] ? Math.floor(index / pageSize) : 0, pageSize);
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useReadingChange(current?.key ?? "", ".discovery-item", true, "h3");

  function turn(next: number) {
    setIndex(next * pageSize);
    requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>(".record-row")?.focus());
  }
  function returnToList() {
    list.current?.querySelector<HTMLButtonElement>(".selected")?.focus();
  }

  return <ReadingSheet title="Public discovery" onClose={onClose} fallback="#discovery-command">
    <p className="sheet-lead">Preview the catalog as a reader. Nothing is published and no requests are sent.</p>
    {!catalog.entries.length ? <p>No records are visible to readers yet.</p> :
      <div className="discovery-browser record-browser">
        <div>
          <ListSearch label="Search public records" placeholder="Title, creator or identifier" value={query}
            onValue={value => { setQuery(value); setIndex(0); }} />
          <div className="discovery-count">
            <span role="status">{!page.total ? "No matches. Try another title, creator or identifier."
              : page.pages > 1 ? `${page.start}–${page.end} of ${page.total} records`
              : page.total === 1 ? "1 record" : `${page.total} records`}</span>
            {page.pages > 1 && <nav aria-label="Public record pages">
              <button className="chain-action" type="button" disabled={!page.page} onClick={() => turn(page.page - 1)}>Previous</button>
              <button className="chain-action" type="button" disabled={page.page === page.pages - 1} onClick={() => turn(page.page + 1)}>Next</button>
            </nav>}
          </div>
          <div className="record-list" ref={list} role="group" aria-label="Public records">
            {page.items.map((entry, offset) => <button type="button" key={entry.key} aria-pressed={entry === current}
              className={entry === current ? "record-row selected" : "record-row"}
              onKeyDown={event => {
                if (!plainKey(event) || event.key !== "ArrowRight") return;
                event.preventDefault();
                event.currentTarget.click();
              }}
              onClick={event => {
                setIndex(page.start - 1 + offset);
                if (entersReader(event) || matchMedia("(max-width: 920px)").matches)
                  requestAnimationFrame(() => title.current?.focus());
              }}>
              <strong><MatchText value={entry.item.label} query={query} /></strong>
              <small><MatchText value={[entry.byline, entry.year, entry.format, entry.location].filter(Boolean).join(" · ")} query={query} /></small>
            </button>)}
          </div>
        </div>
        {current && <article className="discovery-item">
          <h3 tabIndex={-1} ref={title} onKeyDown={event => {
            if (!plainKey(event) || event.key !== "ArrowLeft") return;
            event.preventDefault();
            returnToList();
          }}>{current.item.label}</h3>
          {current.byline && <p className="sheet-lead">{current.byline}</p>}
          <p>{[current.format, current.edition, current.publisher, current.year].filter(Boolean).join(" · ")}</p>
          <dl>
            <div><dt>Availability</dt><dd>{current.availability}</dd></div>
            {current.location && current.location !== current.availability && <div><dt>Location</dt><dd>{current.location}</dd></div>}
            <div><dt>Requests</dt><dd>{current.requestable ? "This item can be requested." : "Requests are unavailable for this item."}</dd></div>
            {!!current.identifiers.length && <div><dt>Identifiers</dt>
              <dd>{current.identifiers.map((text, i) => <div key={i}>{text}</div>)}</dd></div>}
          </dl>
          <button type="button" className="chain-action" onClick={returnToList}>Back to results</button>
        </article>}
      </div>}
  </ReadingSheet>;
}
