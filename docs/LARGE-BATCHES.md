# Inspect a large catalog

Open **Import → Inspect a large catalog** and choose a file. A scan can include up to 500,000 records or 512 MiB, whichever comes first. Available browser storage and memory may impose lower limits. The regular picker also routes supported files over 5 MiB, binary MARC and `.kbart` files here. For a small file over the regular record limit, the app also redirects recognized row-limit failures. You can always choose the large catalog picker directly.

1. Watch the record count and progress. **Cancel scan** releases the temporary copy. A malformed table, truncated MARC file or storage error stops the scan. Correct the source or split it into smaller files and choose it again.
2. Search by title or reference. Turn on **Missing fields only** to find rows lacking either one. This is a quick check across the file. The full validation and duplicate checks run on the extract you select.
3. Use the arrow keys, Page Up, Page Down, Home and End in the list. Space or Enter toggles the active row. Clicking a row works too. The current row’s title and reference appear in full below the list. Selection survives filtering and scrolling. **Select all matches** adds all filtered results when the set fits the 1,000-row selection limit.
4. Choose **Review selected records**. The regular import review checks a new extract in source order. Verify the findings and record your decision before adding anything. The workspace still holds up to 1,000 active catalog records, including existing records. Each extract also has a 5 MiB limit.

## Source and evidence

Keep the original export. The review digest and preservation download identify the derived `.selection.` file. They do not authenticate the original vendor file. Source row numbers in the large catalog are one-based record positions, excluding headers. The extract gets new ordinals. No record is transmitted during inspection.

| Input | What the reviewed file contains |
| --- | --- |
| UTF-8 CSV or TSV with a `title` heading | Selected cells with standard quoting. Unsupported columns and unsafe values remain subject to the existing import checks. |
| Tab-separated KBART with `publication_title`, or a CSV with that heading | A versioned CSV with title, local title ID, print and online identifiers, title URL, first author, publisher, format, online coverage dates and notes. Other fields are omitted. Serial identifiers map to ISSN and monograph identifiers to ISBN. Other identifiers stay local. |
| MARC mnemonic (`.mrk`, `.mrc.txt`) | Selected records beginning with `=LDR`, using LF separators. |
| UTF-8 MARC 21 (`.mrc`) | MARC mnemonic. The reader checks byte lengths, sequential directory offsets, indicators and terminators. Convert MARC-8, nonsequential fields or embedded line breaks before inspection. |

The table reader supports quoted newlines and doubled quotes. It requires unique headings, equal column counts, up to 64 columns and up to 8,192 characters per cell. Text records are limited to 256 Ki characters. XML, JSON and other exchange formats continue through their regular readers.

## Local operation

A dedicated same-origin worker reads the file stream in chunks. It writes encrypted IndexedDB pages of up to 512 records, usually under 256 Ki characters. A non-extractable, one-use key lives in the worker. Closing the import panel, clearing the catalog or replacing the file terminates the worker and requests deletion of the temporary database. An abnormal exit may leave unreadable encrypted pages. A later scan requests deletion of such databases older than 24 hours where the browser supports database enumeration. Keep other tabs using a catalog open until their own scans finish.

A compact search index in worker memory covers the first 256 characters of the normalized title and 128 of the reference, case-insensitively. An ordinal index locates the matching pages in IndexedDB. The interface renders up to 32 rows. Only the selected extract goes through the regular evidence workflow and workspace retention rules. The inspection table is temporary and never included in a backup or team handoff.

## Checks

Run `node --experimental-strip-types --test tests/batch.test.mjs` for the streaming parser, local staging and 100,000-row search tests. With the browser setup in [Testing](TESTING.md), run `node --test tests/browser/batch.mjs` after building. Set `BATCH_STRESS=1` to run the same browser exercise with 500,000 rows instead of 100,000. It uses synthetic data to exercise the worker, keyboard navigation, selection across filters, review, cleanup and mobile recovery. These checks measure specific fixtures and do not guarantee a scan time for other hardware or data.
