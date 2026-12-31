# Interoperability and crosswalk policy

IN KEEPING separates reversible native exchange from useful but intentionally bounded crosswalks. An export button means “produce this documented profile,” not “certify acceptance by every product that uses the format name.” Production release always includes validation in the exact receiving software and version.

## Assurance classes

| Class | Meaning | Formats |
| --- | --- | --- |
| Native, typed exchange | Preserves the application’s canonical fields and scalar types within the documented limits. Import still rebuilds provenance evidence. | IN KEEPING catalog packet; IN KEEPING archive schema package |
| Application-profile round trip | The repository tests the fields emitted by its own serializer through its own strict importer. It does not preserve arbitrary source extensions and does not establish standards or vendor conformance. | Versioned CSV/TSV; supported EAD core; implemented XML/JSON/text profiles |
| Intentional crosswalk | Maps fields that the two profiles share. The target may combine or omit other values, or place them in a documented local column. | OAI DC, MODS, CSL-JSON, Schema.org JSON-LD, RIS, BibTeX, MARC mnemonic, MARCXML, AtoM CSV, ArchivesSpace CSV, DCTAP |
| Recorded interoperability evidence | Strict internal-consistency record for one source-controlled fixture profile and exact named receiver/package/diff/run claims. A derived `RECORDED_PASS` is not proof that the named execution occurred and is not product certification. | `in-keeping/interoperability-*` DTOs |
| External validation | A release gate performed outside the application using official schemas, target templates, APIs, staging imports, and human review. | Every standards- or vendor-facing delivery |

Only the native catalog packet and native archive package are described as lossless for their respective canonical models. “Lossless” for those exchange formats does not include the catalog `source` evidence object, raw uploaded bytes, audit history, incidents, workspace configuration, or receiving-system fields that do not exist in the canonical model.

The separate [source-preservation package](SOURCE_PRESERVATION.md) retains exact uploaded bytes and the complete catalog or archival review snapshot. Its recovery path checks both package and source digests and downloads the original without importing the stored review. This provides original-source recoverability within its documented limits; it does not change crosswalk expressiveness or receiving-system compatibility.

## Interoperability evidence chain

[`app/interoperability-evidence.ts`](../app/interoperability-evidence.ts) validates four strict, acyclic record types against a source-controlled fixture manifest. The current manifest registers only the synthetic versioned catalog-CSV profile and its two exact case/path definitions; another exchange profile cannot mint a recorded pass merely by declaring its own cases.

1. a receiver profile names the claimed product/version/environment and must carry the exact ordered cases derived from the matching source-controlled exchange definition;
2. a compatibility package contains one nonempty payload plus exact JSON loss and warning reports; all three text byte sequences are hashed, both reports bind the payload digest, and package metadata binds the manifest, full commit, build digest, exporter profile, and media type;
3. a semantic diff binds the exact profile and package, requires unique registered case/path observations, and rejects internally contradictory unchanged, loss-like, execution, network, and hazard classifications; and
4. a run binds that profile/package/diff plus the same manifest, build, and full commit claims, while each passing case requires a nonempty retained-evidence reference.

Assessment never trusts a caller-supplied subset of cases or a free-standing “pass.” It distinguishes `INVALID_RECORD`, `VERSION_OBSOLETE`, `FAILED`, `BLOCKED`, `INCOMPLETE`, and `RECORDED_PASS`. A pass requires exact registered observation coverage, a result for every derived case, a re-export descriptor where the manifest requires one, matching loss/warning details and classifications, no declared or unexpected loss or hazard, and current manifest/profile/build/commit pins. Unexpected loss or hazard derives `FAILED`; declared loss remains `INCOMPLETE` because the current fixture manifest has no allowed-loss policy. Raw-text validators apply byte limits and reject duplicate decoded JSON members and lone Unicode surrogates before semantic parsing. Malformed current pins return `INVALID_RECORD` rather than escaping the assessment contract as an exception.

These checks establish internal consistency of caller-supplied, digest-bound claims only. The hashes are not signatures; an evidence reference is not the referenced artifact; a re-export digest does not prove custody of its bytes; and none of these records proves execution, truth, operator identity, trusted time, product compatibility, or institutional acceptance. Retain and govern the actual receiving-product output, observation material, and acceptance record separately.

## Converting between formats

**Convert a file** takes one local file and creates a separate download. It does not change any records in the workspace or require a decision about their source. Verified workspace outputs still require the saved generation, evidence review and signed continuity checks described in [imports](IMPORTS.md#evidence-disposition-boundary).

| Source | Available targets |
| --- | --- |
| Catalog | Each of the 11 catalog formats below can convert to any of the 11 targets. CSV and TSV are separate choices. Choose the whole batch or a single record. |
| Archival descriptions | Read EAD 4.0, EAD3, EAD 2002, AtoM CSV, ArchivesSpace CSV or a native archive schema package. Write any of these six profiles when the hierarchy and field mappings fit, or choose DCTAP CSV for the schema alone. |
| Other archival record types | Read a native archive schema package. Write a native package with the typed records or DCTAP CSV for the field definitions alone. |

Conversion stays within the selected family. EAD requires one root and supported core fields. Keep the native archive package when the receiving format cannot represent a custom field. For catalog data, IN KEEPING JSON and versioned CSV or TSV carry normalized access settings. Other formats can omit availability, suppression, requestability, rights, extra identifiers or links. Check hidden records and the receiving system's access rules before sharing any download. Keep your original file even when converting to the same format. Normalization can change punctuation, field order and source-specific details.

An earlier IN KEEPING file can use the LACL namespace or an older Dublin Core, CSL-JSON or JSON-LD profile. See [conversion of earlier files](IMPORTS.md#convert-a-file-without-importing-it). When a receiving tool needs the earlier catalog packet, choose **Use earlier LACL JSON**. For the earliest two readers, **Basic fields** omits contributors and extended metadata. It supports Article, Book, Online book, Serial, Video and Other, with DOI, ISBN, ISSN, OCLC or local identifiers. An unsupported value stops the export. The 5 MiB input limit applies to `.laclab.json`.

For a working EAD download or standalone conversion, **Include custom fields as labeled EAD notes** explicitly flattens extra values into ordinary notes labeled by the field ID. This loses types, repeatability rules and mappings. Re-import reads notes as text. Review them for private content. Existing notes and the original records remain intact. The same core mapping, structure and hierarchy checks still apply to the projected descriptions.

## Catalog exchange

| Export | Extension / media type | Mapped content | Deliberate limits |
| --- | --- | --- | --- |
| IN KEEPING JSON | `.in-keeping.json` / `application/json` | Complete canonical catalog record, metadata, flags, arrays, and identifiers | Raw duplicate-decoded-member and Unicode-scalar scan precedes exact packet validation. The packet omits internal `source`; re-import creates new provenance/evidence from the packet. |
| OAI Dublin Core batch | `.dc.xml` / `application/xml` | Title, creators/contributors, type, date, publisher, subjects, abstract, language, identifiers, links, rights/license, relations, coverage | Flat 15-element crosswalk; structural distinctions, flags, many metadata fields, and target-specific qualifiers are not preserved. Import accepts at most one case-insensitive private `urn:in-keeping:` identity wrapper, retains other identifiers as repeatable evidence, sends HTTP(S)-shaped values through the shared public-HTTPS link boundary, and rejects Unicode-lookalike private wrappers. Namespace declarations are permitted, but semantic attributes on the root, record, or DCMES leaves reject. |
| MODS XML | `.mods.xml` / `application/xml` | Record ID, title, names/roles, normalized type/genre, origin, language, subjects, identifiers, links/location, abstract, rights/license, extent, series, audience, notes | Supported internal MODS subset only. Import permits at most one `recordInfo`; supplied `recordIdentifier` values must be nonempty and agree, with exact repeats retained separately as source evidence, while general `identifier` elements remain repeatable. A closed set of six semantic attribute locations is validated and retained; every other attribute and arbitrary extension rejects. |
| CSL-JSON | `.csl.json` / `application/json` | Citation ID/type, exact normalized type in `genre`, literal names, date, publisher/place, language, abstract, primary DOI/ISBN/ISSN/URL, volume/issue/pages/container, keywords | Citation-focused. Identity-bearing keys must use exact `id`, `DOI`, `ISBN`, `ISSN`, `PMID`, and `URL` spelling; case and NFKC aliases reject. Bidi controls in property names reject, and JSON-LD `@context`, `@graph`, `@id`, and `identifier` carriers reject recursively rather than competing with CSL identity; CSL `@type` alone remains permitted. `id` is nonempty text or a nonnegative safe integer; the other supplied values are nonempty text. |
| Schema.org JSON-LD | `.jsonld` / `application/ld+json` | Creative-work type, exact normalized type in `additionalType`, local URN, property-value identifiers, names, date, publisher, language, subjects, abstract, license, URLs | Only exact string contexts `https://schema.org` and `https://schema.org/` are accepted. A graph container has exactly `@context` and array-valued `@graph`; nested graphs and context overrides reject. Declaration and identity keys at the root and mapped resource (`@context`, `@graph`, `@id`, `identifier`, and `url`) must use exact case, Unicode form, and bidi-free spelling. `@id` is either a safe private IN KEEPING URN or public HTTPS IRI; the former can become the local ID and the latter remains a link. General identifiers may not carry the private wrapper. Identifier objects are closed to optional exact `@type: "PropertyValue"`, exactly one `value`/`@value`, and at most one nonempty `propertyID`/`type`; URL objects contain only exact `@id`. This is not general JSON-LD processing. |
| RIS | `.ris` / `application/x-research-info-systems` | Normalized type in `M3`, ID, title, names, dates, publication, language, edition, containers, pagination, abstract, rights, notes, subjects, URLs, DOI and ISBN/ISSN | De facto tagged profile with at most one nonempty `ID`; every supplied `DO` and `SN` must also be nonempty, while multiple nonempty values remain repeatable evidence. Values are one line. This is not a claim of compatibility with a particular reference manager. |
| BibTeX | `.bib` / `application/x-bibtex` | Type, safe citation key, title, exact normalized type field, literal display names, year, publication/container data, primary DOI/ISBN/ISSN/URL, subjects, abstract, language, rights, notes | Safe subset with no macros, concatenation, `@string`, `@preamble`, or `@comment` directives, arbitrary entry syntax, full name-part model, multiple URLs, or all identifiers. Bounded `%` comments are accepted and terminate on CR, LF, or CRLF. |
| CSV / TSV | `.csv`, `.tsv` / corresponding text type | Full canonical projection in version-1 columns with JSON list cells and explicit booleans | Versioned own-export round trip; JSON list/object cells receive the raw duplicate-member and Unicode-scalar scan before mapping. Formula-prefix detection sees through Unicode whitespace/format/bidi controls, compatibility sigils, and apostrophe chains while one reversible sentinel preserves legitimate apostrophe text. Unversioned list splitting is intentionally lossy. Exact downstream spreadsheet behavior remains external. |
| MARC mnemonic | `.mrk` / `text/plain` | Leader profile, local ID, title, literal names/roles, identifiers, edition, publication, language, extent, RDA 336/337/338, exact normalized type in local 655, genres, subjects, abstract, notes, location, URLs | MarcEdit-style text, not ISO 2709. Import permits at most one nonempty `001` and `003`; separate `020`, `022`, and `024` fields remain repeatable, while each occurrence permits at most one `$a` and each `024` at most one `$2`. Conservative `720` names and local fields require local-policy review. |
| MARCXML | `.marcxml` / `application/xml` | MARC21 slim collection of bibliographic records, with the normalized mnemonic fields, embedded line breaks and a local `999$s` flag for suppressed records | The receiving library must map the local suppression flag and normalized type. Check restrictions before loading the file. This profile omits unmapped source fields and does not produce binary MARC. |

All operator-supplied catalog JSON and archive-schema packages, complete workspace backups, continuity receipts, signed witness sets/trust policies, recovery-transition records, interoperability records, and JSON arrays/objects embedded in versioned CSV/TSV cells pass the same raw member/scalar quarantine before semantic parsing. Literal and escape-equivalent duplicate member names and lone Unicode surrogates reject before a native parser can discard or normalize them. This local scanner is not a streaming JSON implementation or a general certification of every JSON consumer.

The MARCXML writer creates a 24-character leader and puts the local record ID in `001`. It writes each ISBN in a separate `020`, each ISSN in `022` and other identifiers in `024` with the scheme in `$2`. Literal names use `720` with a creator or contributor role. The reader checks the namespace, field order, indicators and lowercase or numeric subfield codes. It applies the same singular `001` and `003` rules and per-field identifier limits as mnemonic MARC. Check the [XML input limits](IMPORTS.md#xml-resource-boundary) before reloading a large batch.

Repository tests exercise all 20 normalized catalog record types through every own exporter/importer and exercise maximum cardinalities. Stable DOI identity is derived across typed identifiers, local/URI DOI carriers, and `https://doi.org`/`https://dx.doi.org` links in CSL, JSON-LD, RIS, BibTeX, MARC mnemonic/XML, MODS, and Dublin Core. Cross-record and destination collisions fail symmetrically; contradictory DOI carriers inside one record remain durable warnings rather than silent selection. MARC mnemonic/XML share conservative 020 terminal-qualifier and 024 indicator/`$2` rules. This establishes regression behavior inside the application, not arbitrary-source losslessness, external conformance, or real-world entity resolution. These checks cannot establish that an identifier is truthful, that two compatible records are the same entity, or that a source has authority.

For MODS import, the closed attribute set is `titleInfo@type` (`primary` or `alternative`), `roleTerm@type` (`text`), `genre@authority` and `identifier@type` (controlled tokens of 1–64 characters), `accessCondition@type` (`license`), and `relatedItem@type` (`series`, required when that element is present). Namespace declarations are structural and are not retained as evidence. Every accepted semantic attribute and every exact repeated `recordIdentifier` becomes ordered **Original input** evidence; unsupported attributes or contradictory record identifiers reject rather than disappear during mapping.

## Archival native package

`in-keeping/archive-schema`, version 2, is the reversible archival handoff. It carries the complete schema definition, record type, all 16 scalar kinds, vocabularies, four mapping strings, exact hierarchy, typed values, publication state, description language, and timestamps. Its raw JSON is scanned for duplicate decoded member names and unpaired Unicode surrogates before exact package validation. Version 1 packages remain readable and are canonicalized with documented defaults.

Use the native package as the preservation and rollback artifact even when an EAD or vendor CSV is the delivery artifact.

## EAD mapping profile

EAD 4.0, EAD3, and EAD 2002 import and export the implemented descriptive intersection:

| Canonical field | EAD intent |
| --- | --- |
| `reference_code` | Unit identifier |
| `title` | Unit title |
| `dates` | Unit dates, repeatable |
| `creator` | Origination/agent statement, repeatable |
| `extent` | Extent, repeatable |
| `scope_content` | Scope and content |
| `arrangement` | Arrangement |
| `access_conditions` | Access restriction/conditions |
| `use_conditions` | Use or reproduction restriction |
| `language` | Language of material |
| `repository` | Custodial repository |
| `subjects` | Controlled access points |
| `related_material` | Related material, repeatable |
| `digital_object_uri` | Public HTTPS digital representation |
| `note` | General note |
| hierarchy | `archdesc` plus nested components |
| `published` | Public/external versus internal audience where that version supports the mapped expression |
| record `language` | Description language using the version-specific supported expression |

The 15 named fields above are the exact EAD export core. For default and verified EAD4, EAD3, or EAD 2002 serialization, every record is inspected and any nonempty value under another field ID rejects the entire export and identifies the custom field and record. A populated core field must retain its default kind, repeatability, fixed EAD mapping, and scalar/array value shape; the two required identity fields must be nonempty. This closes the editable-core-ID path that could otherwise join a repeated scalar field. Empty custom values do not block export. There is no local-note fallback, scalar joining, or silent omission. Use the lossless schema package to preserve custom fields or altered core semantics.

On import, every description requires an explicit source reference code; generated XML IDs, component IDs, and ArchivesSpace `ref_id` values cannot substitute for it. Reference/identifier values reject line breaks and Unicode format/bidirectional controls. The supported EAD profile permits at most one repository identity carrier in each description. EAD4 requires nonempty text, exactly one digital-object URI carrier when present, and descriptive agents with exactly one label and the supported `creator` role. EAD3 and EAD 2002 require exactly one direct `name` or `corpname`; EAD3 retains one or more nonempty `part` elements as repeatable name evidence, while EAD 2002 requires nonempty name text. Duplicate, empty, or structurally competing carriers reject instead of selecting, role-rewriting, or concatenating silently.

The version-specific document identity is also singular. A supplied EAD4 `control` requires exactly one nonempty safe `recordId`; EAD3 requires `control/recordid`; EAD 2002 requires `eadheader/eadid`. That value becomes the imported schema ID. A document without the optional control/header remains supported and receives a digest-derived local fallback rather than fabricating source identity. EAD4 permits at most one `maintenanceAgency`, with at most one nonempty `agencyCode` and `agencyName` and at least one of them present; EAD3 permits at most one `maintenanceagency` with exactly one nonempty `agencyname`. These are parser-disambiguation rules within the local EAD crosswalk, not repository or agency authority control or proof of custody.

EAD export requires exactly one root description and XML-NCName record IDs. The EAD4 control block uses a generated placeholder agency statement when institutional agency data is unavailable; replace it before deposit. None of the EAD serializers has been executed against the official EAD4, EAD3, or EAD 2002 XSDs in this repository. The test suite proves strict namespace/structure checks and own-output re-import only. Official XSD validation and a staging ingest are external, pending release gates.

## AtoM ISAD CSV crosswalk

The fixed columns, in order, are:

`legacyId`, `parentId`, `identifier`, `title`, `levelOfDescription`, `eventDates`, `eventTypes`, `eventActors`, `extentAndMedium`, `scopeAndContent`, `arrangement`, `accessConditions`, `reproductionConditions`, `language`, `subjectAccessPoints`, `relatedUnitsOfDescription`, `digitalObjectURI`, `generalNote`, `culture`, `publicationStatus`.

Behavior:

- records are topologically ordered, parent before child;
- each exported date receives the event type `Creation`;
- repeatable values use the escaped vertical-bar convention described in [imports](IMPORTS.md);
- description language defaults to `en` when absent;
- `published: true` becomes `Published`; every other state becomes `Draft`;
- additional schema mappings become additional columns;
- import accepts only creation-date events and produces custom nonrepeatable text fields for otherwise unknown columns.

This is an ISAD-oriented crosswalk, not certification against an AtoM release’s CSV template, culture configuration, taxonomy, slug behavior, or required institutional defaults. Compare the header with the target release’s official template and stage the import. The crosswalk does not implement other AtoM columns such as `qubitParentSlug` unless supplied through a reviewed custom mapping, and even then target acceptance is external.

## ArchivesSpace archival-object CSV crosswalk

The fixed columns, in order, are:

`ead`, `res_uri`, `hierarchy`, `parent_ref_id`, `level`, `other_level`, `title`, `unit_id`, `ref_id`, `publish`, `langcode`, `dates`, `creators`, `extents`, `n_scopecontent`, `n_arrangement`, `n_accessrestrict`, `n_userestrict`, `n_relatedmaterial`, `n_odd`, `digital_object_uri`.

The exporter includes the exact human-readable label row recognized by the importer. It emits:

- one schema ID in `ead`;
- a blank `res_uri` by design, because an operator must choose the existing target resource rather than accept an invented URI;
- explicit hierarchy depth and parent reference ID;
- `true` or `false` publication state;
- description language, defaulting to `en`;
- supported core values and any additional schema mappings.

Import permits only one nonblank resource EAD boundary and one nonblank resource URI boundary, requires parent-before-child order, and verifies declared depth against the parent. The optional exact label row may appear only immediately after the header.

This file is an archival-object crosswalk, not the full official ArchivesSpace bulk-import contract and not evidence of compatibility with any particular ArchivesSpace release, plugin, repository, resource URI, controlled vocabulary, or API. Supply the target resource, compare with the release-specific template, and stage the load.

## DCTAP schema CSV

DCTAP is an export-only description of the custom schema. It contains:

`shapeID`, `shapeLabel`, `propertyID`, `propertyLabel`, `mandatory`, `repeatable`, `valueNodeType`, `valueDataType`, `valueShape`, `valueConstraint`, `valueConstraintType`, and `note`.

The shape is `${schema.id}#${recordType}`. URI and reference fields use `IRI`; all others use `Literal`. Datatype tokens include `xsd:*`, `edtf:EDTF`, `dcterms:MediaType`, and `premis:messageDigest`. Controlled vocabularies are joined with ` | ` and declared as a `picklist`; local record and agent references receive local shape tokens.

The CSV does not declare prefix bindings, dereference local identifiers, import records, produce SHACL, produce JSON Schema, or validate data. Its shape/property identifiers may be local tokens rather than globally valid IRIs. Treat it as a reviewable application profile and add project-specific URI policy before using it as a formal external constraint language.

## Service-register exports

Service JSON exports `{ "schema": "in-keeping/service-register", "version": 1, "exportedAt", "records" }` and preserves the validated JSON scalar types. Service CSV is a long-form operational extract with columns:

`record_id`, `area`, `record_type`, `title`, `state`, `owner_role`, `system`, `sensitivity`, `field_id`, `field_type`, `value_index`, `value`, `created_at`, `updated_at`.

Each scalar or repeatable value becomes one row. Strings, booleans, and numbers are rendered as text while `field_type` and `value_index` provide reconstruction context. Cells beginning with a formula sigil receive an apostrophe sentinel. The current application has no service-register import path; neither service JSON nor CSV should be described as an application round trip.

## Receiving-system validation record

For every production handoff, preserve:

1. native source package and SHA-256 digest;
2. export format and application version/commit;
3. receiving product, exact version, plugins, import template, and configuration;
4. official XSD/schema/API/template validator output when applicable;
5. staging import counts, warnings, rejected rows, hierarchy and identifier checks;
6. representative comparisons for titles, names, dates, identifiers, rights/restrictions, publication state, links, hierarchy, Unicode, multiline text, repeated values, and formula-leading text;
7. accepted local transformations and their owner;
8. rollback artifact and approval.

Do not promote a staged crosswalk merely because it parses. Verify discovery display, suppression/restriction behavior, digital-object routes, parentage, and export-back behavior in the target system.
