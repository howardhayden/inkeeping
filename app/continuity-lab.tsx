import { WorkspaceTools, holdLabel } from "./workspace-tools";
import { BatchWorkbench } from "./batch-workbench";
import { deleteLegacySlot, inspectLegacySlotForDeletion, listLegacySlots, reviewLegacySlot, type LegacySlot } from "./legacy-slots";
import { readLegacyConversion } from "./legacy-conversion";
import { backupEvidence, openBackupSuccessor, openRenewedBackup } from "./backup-successor";
import { DiscoveryPreview } from "./discovery-preview";
import { MARKDOWN_MIME, TECHNICAL_MARKDOWN_FILENAME, PUBLIC_MARKDOWN_FILENAME, makeTechnicalReportMarkdown, makePublicNoticeMarkdown } from "./report-markdown";
import { LegacyJsonChoice, CustomNoteChoice, ConversionForm, ConvertButton, ConverterContext, FileConverter } from "./metadata-converter";
import { archiveFormatNote, conversionFileTypes, catalogFormatNote, conversionError, mayBeArchive, sourceLabel, type FileReview } from "./metadata-conversion";
import { blankIncidentTemplate, containsSampleData, makeWorkingFile, type WorkingFileRequest } from "./working-files";
import { InlineInput, InlineText } from "./inline-value";
import { ReadingSheet } from "./workspace-guide";
import { DialogPresence, useDialogLeaving } from "./dialog-presence";
import { showInspector, useReadingChange, useQueuePosition } from "./reading-motion";
import { useDialogDismiss } from "./dialog-dismiss";
import { apple, draftDestination, plainKey, revealControl } from "./keyboard";
import { entersReader, ListDivider, WorkspaceWindow, useViewTrail, views, viewJumps, type View } from "./workspace-window";
import { QuickOpen, type LastSearch } from "./quick-open";
import { filterKey, ListSearch, MatchText } from "./search-fields";
import { prepareSearch, type Jump, type SearchHit } from "./workspace-search";
import { createContext, useCallback, useContext, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  activeRevision,
  setWorkspaceHold,
  isHoldExpired,
  type HoldTier,
  assessActiveEvidence,
  applyArchiveImport,
  applyImport,
  checkRecords,
  createIncidentFromFinding,
  createBlankWorkspace,
  createFixtureWorkspace,
  DOCUMENT_OPTIONS,
  linkChange,
  unlinkChange,
  makeOperationalDocument,
  MAX_AUDIT_EVENTS,
  prepareLocalWorkspace,
  rollbackTo,
  forkWorkspace,
  recordWorkspaceAction,
  recordEvidenceDisposition,
  removeServiceRecord,
  renameWorkspace,
  removeArchiveSchema,
  removeArchiveUnit,
  updateCatalogRecord,
  updateConfig,
  updateIncident,
  upsertArchiveSchema,
  upsertArchiveUnit,
  upsertServiceRecord,
  validateWorkspaceSnapshot,
  type CatalogLayout,
  type CatalogRecord,
  type CatalogRecordPatch,
  type Finding,
  type Revision,
  type ImportReview,
  type Incident,
  type LabConfig,
  type DocumentKind,
  type EvidenceDispositionInput,
  type RecordElement,
  type Workspace,
} from "./lab-core";
import {
  clearLocalWorkspaces,
  activateAgainstLocalWorkspace,
  corroborateLocalContinuityReceipt,
  createLocalWorkspace,
  deleteLocalWorkspace,
  getLocalStorageStatus,
  inspectLocalWorkspaceRecoveryCandidate,
  initializeLocalContinuityAnchor,
  listLocalWorkspaces,
  LocalWorkspaceQuarantineError,
  openLocalWorkspace,
  makeLocalContinuityReceipt,
  makeLocalContinuityWitness,
  reconstructLocalWorkspaceFromQuarantine,
  requestDurableStorage,
  saveLocalWorkspace,
  subscribeLocalWorkspaceChanges,
  verifyLocalExternalContinuity,
  type LocalStorageStatus,
  type LocalWorkspaceManifest,
  type LocalWorkspaceRecoveryCandidate,
  type LocalWorkspaceStorageInspection,
  type LocalContinuityAcceptanceInput,
  type LocalExternalContinuityInput,
} from "./lab-storage";
import { DATA_FORMAT_RULES, EXCHANGE_FORMATS, RECORD_FORMATS, exchangeFilename, exchangeMime, formatRecords, type ExchangeFormat } from "./record-formats";
import { reviewPublicHttpsUrl } from "./public-url.ts";
import { hasCustomEadValues, ARCHIVE_EXCHANGE_FORMATS, ARCHIVE_FIELD_KINDS, ARCHIVE_LEVELS, ARCHIVE_PROFILES, ARCHIVE_RECORD_TYPES, archiveFilename, archiveMime, formatArchive, makeArchiveSchema, normalizeArchiveEditorValues, parseOneValuePerLine, parseOneValuePerLineDraft, type ArchiveField, type ArchiveImportReview, type ArchiveProfile, type ArchiveRecordType, type ArchiveSchema, type ArchiveUnit, type ArchiveValue, type ArchiveExchangeFormat } from "./archival-schemas";
import { makePublicNoticeHtml, makeTechnicalReportHtml, PUBLIC_NOTICE_FILENAME, REPORT_MIME, TECHNICAL_REPORT_FILENAME } from "./report-documents.ts";
import { SERVICE_AREAS, SERVICE_RECORD_DEFINITIONS, formatServiceRegister, makeServiceRecord, serviceDefinition, serviceFilename, serviceMime, type ServiceArea, type ServiceFieldDefinition, type ServiceRecord, type ServiceValue } from "./service-register";
import { consumeWorkspaceBackupReview, makeWorkspaceBackup, reviewWorkspaceBackup, workspaceBackupFilename, WORKSPACE_BACKUP_MIME, type WorkspaceBackupReview } from "./workspace-backups";
import { pageContaining, paginate, type PageSlice } from "./list-pagination";
import { changedValues, changeSummary, HISTORY_SETS, indexHistory, type HistorySet } from "./revision-history";
import { verifyOutputFreshness, type OutputFreshnessLease, type OutputFreshnessMode } from "./output-freshness.ts";
import { CONTINUITY_ACKNOWLEDGMENT, type ContinuityVerification } from "./continuity-anchor.ts";
import { EVIDENCE_TIME_BASIS } from "./evidence-authority.ts";
import type { ExternalContinuityVerification } from "./external-continuity.ts";
import { activateBrowserFile, type BrowserFileDisposition } from "./browser-file-activation.ts";
import { prepareSourceImport } from "./source-preservation.ts";
import { PreservationDownload, SourcePreservationRecovery } from "./source-preservation-controls.tsx";

import { affectedIds, chainDiagnostics, findingStage, incidentStage, revisionDelta, STAGES, STAGE_NAME, type ChangeLink, type LinkChoice, type Stage } from "./system-chain.ts";
import { formatTime, IncidentTrail, ReportLinks, SystemChain, type TriageNavigation } from "./system-chain-view.tsx";


type OutputGate = { blocked: boolean; reason: string; detail?: string };
type PreparedArtifact = { file: File; disposition: BrowserFileDisposition };
type ArtifactDeliveryBroker = (mode: OutputFreshnessMode, prepare: (lease: OutputFreshnessLease) => Promise<PreparedArtifact> | PreparedArtifact) => Promise<void>;
type SessionContinuity = ContinuityVerification | { status: "unconfirmed"; reason: string };
type ActiveLocalSession = { id: string; token: string; savedAt: string; continuity: SessionContinuity; independentReceipt: string | null; externalContinuity: ExternalContinuityVerification; externalProof: LocalExternalContinuityInput | null };

type DraftGuardValue = {
  register: (id: string, dirty: boolean, reset: () => void) => void;
  confirmDiscard: (message?: string, force?: boolean, excludeId?: string) => boolean;
};

const DraftGuardContext = createContext<DraftGuardValue>({
  register: () => undefined,
  confirmDiscard: () => true,
});

const ArtifactFreshnessContext = createContext<ArtifactDeliveryBroker>(async () => {
  throw new Error("Artifact freshness verification is unavailable.");
});

function useArtifactFreshness(): ArtifactDeliveryBroker {
  return useContext(ArtifactFreshnessContext);
}

const WorkingFileContext = createContext({ reason: "", sample: false });

function WorkingAction({ request, children, disabled = false }: {
  request: WorkingFileRequest; children: string; disabled?: boolean;
}) {
  const { reason, sample } = useContext(WorkingFileContext);
  const deliver = useArtifactFreshness();
  const [error, setError] = useState("");
  const description = useId();
  return <span className="working-action">
    <button type="button" className="chain-action" aria-describedby={description} disabled={disabled || Boolean(reason)}
      onClick={async () => {
        setError("");
        try {
          await deliver("working", lease => makeWorkingFile(lease.artifactWorkspace, request));
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "Could not prepare a working file.");
        }
      }}>{children}</button>
    <small id={description} className={reason ? "field-help" : "sr-only"}>
      {reason || (sample ? "Sample data. For staff review only." : "Unverified working copy of applied changes in this tab.")}
    </small>
    {error && <span role="alert" className="field-error">{error}</span>}
  </span>;
}

function missingExternalContinuity(reason = "No signed witness chain and separately obtained current policy digest have been verified for this saved generation."): ExternalContinuityVerification {
  return { status: "policy-pin-missing", reason, witnessDigest: null, policyId: null, policyRevision: null, policyDigest: null, topology: null };
}

function useDraftRegistration(changed: boolean, reset: () => void): string {
  const leaving = useDialogLeaving();
  const dirty = changed && !leaving;
  const id = useId();
  const { register } = useContext(DraftGuardContext);
  const resetRef = useRef(reset);
  useEffect(() => { resetRef.current = reset; }, [reset]);
  const resetCurrent = useCallback(() => resetRef.current(), []);
  useLayoutEffect(() => {
    register(id, dirty, resetCurrent);
    return () => register(id, false, resetCurrent);
  }, [dirty, id, register, resetCurrent]);
  return id;
}

function useDraftLossGuard(dirty: boolean, reset: () => void): DraftGuardValue["confirmDiscard"] {
  useDraftRegistration(dirty, reset);
  const { confirmDiscard } = useContext(DraftGuardContext);
  return confirmDiscard;
}

async function readLocalWorkspaceListing(): Promise<{ workspaces: LocalWorkspaceManifest[]; inspection: LocalWorkspaceStorageInspection | null }> {
  try {
    return { workspaces: await listLocalWorkspaces(), inspection: null };
  } catch (error) {
    if (error instanceof LocalWorkspaceQuarantineError) {
      return { workspaces: error.inspection.workspaces, inspection: error.inspection };
    }
    throw error;
  }
}

const initialOverview = { expanded: false, stage: null as Stage | null, kind: "initial" as "initial" | "blocking" | "all" | "finding" | "incident", page: 0 };
type OverviewState = typeof initialOverview;

function focusDestination(id: string) {
  const target = document.getElementById(id) ?? document.getElementById("main");
  if (!target) return;
  if (id === "workspace-backup-heading" && target.parentElement instanceof HTMLDetailsElement) target.parentElement.open = true;
  const split = target.closest<HTMLElement>(".inspector")?.closest<HTMLElement>(".split-view");
  if (split) {
    showInspector(split, true);
    const main = document.getElementById("main");
    if (main && matchMedia("(max-width: 920px)").matches) main.scrollTop = 0;
  }
  target.focus({ preventScroll: true });
  if (target.id === "main") target.scrollTop = 0;
  else {
    const detail = target.matches("#local-workspaces-title, #incident-detail-title, #record-detail-title, .finding-item, .revision-list article, #history-title");
    target.scrollIntoView({ block: detail && matchMedia("(max-width: 920px)").matches ? "start" : "nearest", behavior: "instant" });
  }
}

const registerTasks = {
  collections: "collection development selection budget allocations",
  "electronic-resources": "subscriptions e-resources licences journals ERM e-journals",
  discovery: "search index facets reindex",
  preservation: "rehousing repair digitization digitisation",
  "technical-services": "cataloging cataloguing acquisitions copy cataloging MARC metadata crosswalk",
  "special-collections": "finding aids archival processing",
  "data-services": "research data management DMP",
  "rare-materials": "rare materials special copies",
};

const registerJumps: Jump[] = SERVICE_AREAS.map(({ id, label, remit }) => ({
  kind: "register", id, label, hint: "Register",
  keywords: remit + " " + registerTasks[id],
}));

function catalogContext(record: CatalogRecord) {
  return [record.location, record.suppressed && (record.publicVisible ? "Suppressed but public" : "Suppressed")].filter(Boolean).join(" · ");
}

// Only index fields staff can inspect in this copy. No drafts, raw source,
// notes, evidence, credentials or other saved workspaces.
function inSearchOrder<T extends { id: string }>(rows: T[], hits: { item: Jump }[]) {
  const byId = new Map(rows.map(row => [row.id, row]));
  return hits.map(({ item }) => byId.get(item.id)!).filter(Boolean);
}

function explanations(hits: SearchHit[]) {
  return new Map(hits.map(({ item, reason }) => [item.id, reason]));
}

// A result can match a contributor or a check that the compact row normally
// omits. Show the evidence alongside the row, without repeating visible text.
function ResultContext({ text, reason, extra, query }: { text: string; reason?: string; extra: string; query: string }) {
  const present = new Set([text, extra].flatMap(value => value.split(" · ")));
  const more = reason?.split(" · ").filter(value => !present.has(value)).join(" · ");
  return <><MatchText value={text} query={query} />{more &&
    <span className="matched-by"><MatchText value={more} query={query} /></span>}</>;
}

// A partial match can display the entire identifier. Check links even when
// imported as local identifiers, and never index their query or fragment.
function searchableIdentifier(value: string, uri = false): boolean {
  if (!/https?:|[\\/]{2}/i.test(value)) return !uri || !/[?#]/.test(value);
  return !/[?#]/.test(value) && reviewPublicHttpsUrl(value).ok;
}

function archiveReference(unit: ArchiveUnit) {
  const reference = displayArchiveValue(unit.values.reference_code);
  return searchableIdentifier(reference) ? reference : "";
}

function catalogEntries(records: CatalogRecord[], findings: Finding[]): Jump[] {
  const checks = new Map<string, string[]>();
  for (const finding of findings) {
    for (const id of affectedIds(finding)) {
      const labels = checks.get(id) ?? [];
      labels.push(finding.label, finding.code);
      checks.set(id, labels);
    }
  }
  return records.map(record => ({
    kind: "record", label: record.title || "Untitled record", id: record.id, hint: record.id, context: catalogContext(record),
    fields: {
      location: [record.location], format: [record.format], year: [record.year], availability: [record.availability],
      creator: [...record.creators, ...record.contributors ?? []],
      identifier: record.identifiers.filter(({ scheme, value }) => searchableIdentifier(value, scheme === "uri"))
        .map(({ scheme, value }) => `${scheme} ${value}`),
      status: [record.suppressed ? "suppressed" : "unsuppressed", record.publicVisible ? "public" : "hidden",
        record.requestable ? "requestable" : "not requestable"],
      finding: checks.get(record.id) ?? [],
    },
  }));
}

function incidentEntry(incident: Incident, titles?: Map<string, string>): Jump {
  const stage = incidentStage(incident);
  return {
    kind: "incident", label: incident.title, id: incident.id, hint: incident.id,
    context: incident.recordId ? titles?.get(incident.recordId) : undefined,
    fields: { service: [incident.service], priority: [incident.severity], state: [incident.state],
      stage: [stage ? STAGE_NAME[stage] : "Unassigned"], record: incident.recordId ? [incident.recordId] : [] },
  };
}

function workspaceEntries(revision: Revision, records: Jump[], incidents: Jump[], links: ChangeLink[]): Jump[] {
  const schemas = new Map(revision.archiveSchemas?.map(schema => [schema.id, schema]));
  const items: Jump[] = [...viewJumps, {
    kind: "tool", id: "convert", label: "Convert a file", hint: "Metadata",
    keywords: "converter conversion metadata formats library catalog archival crosswalk file without import verify " +
      [...EXCHANGE_FORMATS, ...ARCHIVE_EXCHANGE_FORMATS].map(item => item.label).join(" "),
  }, {
    kind: "tool", id: "discovery-preview", label: "Public discovery", hint: "Reader preview",
    keywords: "reader view patron preview search library catalog request eligibility",
  }, ...registerJumps, ...records, ...incidents];
  for (const link of links) {
    items.push({
      kind: "change", id: link.id, label: link.label,
      context: [STAGE_NAME[link.stage], link.incidentId, link.report && "Technical report"].filter(Boolean).join(" · "),
      hint: formatTime(link.changedAt),
      fields: { stage: [STAGE_NAME[link.stage]], incident: link.incidentId ? [link.incidentId] : [],
        report: link.report ? ["Technical report"] : [] },
    });
  }
  for (const entry of revision.serviceRecords ?? []) items.push({
    kind: "service", label: entry.title, id: entry.id, hint: entry.id, context: serviceDefinition(entry.kind).label,
    fields: { state: [entry.state] },
    keywords: entry.kind === "resource-entitlement" ? "subscriptions renewals licenses licences e-journals ERM" : undefined,
  });
  for (const unit of revision.archiveUnits ?? []) {
    const schema = schemas.get(unit.schemaId);
    if (schema) items.push({
      kind: "archive", label: archiveSearchLabel(unit, schema), id: unit.id, hint: unit.id,
      context: [archiveReference(unit), unit.level].filter(Boolean).join(" · "),
      fields: { reference: [archiveReference(unit)] },
    });
  }
  for (const schema of schemas.values()) items.push({ kind: "schema", label: schema.name, id: schema.id, hint: "v" + schema.version });
  return items;
}

type RevealEntry = (id: string, schemaId?: string) => boolean;

export function ContinuityLab() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [workspaceOpen, setWorkspaceOpen] = useState<"save" | "draft" | "resume" | null>(null);
  const [draftTarget, setDraftTarget] = useState<HTMLElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [registerVisit, setRegisterVisit] = useState(0);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [lastSearch, setLastSearch] = useState<LastSearch | null>(null);
  const importSheet = useRef<HTMLDialogElement>(null);
  const [serviceArea, setServiceArea] = useState<ServiceArea | "all">("all");
  const [serviceId, setServiceId] = useState("");
  const [schemaId, setSchemaId] = useState("");
  const [archiveRecordId, setArchiveRecordId] = useState("");
  const entryReader = useRef<RevealEntry | null>(null);
  const [overview, setOverview] = useState(initialOverview);
  const [flowPaused, setFlowPaused] = useState(false);
  const [incidentFilter, setIncidentFilter] = useState("");
  const [incidentQuery, setIncidentQuery] = useState("");
  const [linkedIncident, setLinkedIncident] = useState("");
  const [historyJump, setHistoryJump] = useState({ id: "", head: "", sequence: 0 });
  const [activeLink, setActiveLink] = useState("");
  const pendingFocus = useRef("");
  const [overviewOrigin, setOverviewOrigin] = useState("");
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("All");
  const [selectedRecordId, setSelectedRecordId] = useState("");
  const [findingVisit, setFindingVisit] = useState(0);
  const [selectedFinding, setSelectedFinding] = useState("");
  const [selectedIncidentId, setSelectedIncidentId] = useState("");
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [converter, setConverter] = useState<{ source?: FileReview } | null>(null);
  const [batchFile, setBatchFile] = useState<File>();
  const [metrics, setMetrics] = useState<{ recordCount: number; lastParseMs: number; format: string }>();
  const [importOpen, setImportOpen] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [fileReview, setReview] = useState<FileReview | null>(null);
  const [conversionOnly, setConversionOnly] = useState(false);
  const review = fileReview && !conversionOnly && "records" in fileReview ? fileReview : null;
  useReadingChange(converter ? "convert" : deciding ? "decision" : "review",
    converter ? "#import-panel .converter" : "#import-panel .import-pages", importOpen, "#continue-review");
  useReadingChange(review?.digest ?? "", "#import-panel .import-review", Boolean(importOpen && review));
  const convertible = fileReview && !conversionError(fileReview) ? fileReview : null;
  const [sourcePackage, setSourcePackage] = useState<File | null>(null);
  const [preservationError, setPreservationError] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; applied?: boolean; completed?: boolean }>({ message: "" });
  const setNotice = useCallback((message: string) => setFeedback({ message }), []);

  const [listingReady, setListingReady] = useState(false);
  const [localWorkspaces, setLocalWorkspaces] = useState<LocalWorkspaceManifest[]>([]);
  const [storageInspection, setStorageInspection] = useState<LocalWorkspaceStorageInspection | null>(null);
  const [activeLocal, setActiveLocal] = useState<ActiveLocalSession | null>(null);
  const [storageStatus, setStorageStatus] = useState<LocalStorageStatus>({ supported: true, persisted: null, usage: null, quota: null });
  const [dirty, setDirty] = useState(false);
  const [auditState, setAuditState] = useState<"idle" | "valid" | "invalid">("idle");
  const fileRef = useRef<HTMLInputElement>(null);
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const operationActive = useRef(false);
  const outputAttemptActive = useRef(false);
  const sessionVersion = useRef(0);
  const storageVersion = useRef(0);
  const storageQuarantined = useRef(false);
  const draftEditors = useRef(new Map<string, () => void>());
  const [hasDraftChanges, setHasDraftChanges] = useState(false);
  // A new edit supersedes a prior success. Keep errors and warnings available.
  const notice = (feedback.applied || feedback.completed) && (hasDraftChanges || saving) ? "" : feedback.message;
  const registerDraft = useCallback((id: string, isDirty: boolean, reset: () => void) => {
    if (isDirty) {
      draftEditors.current.set(id, reset);
      // Undoing new typing should restore the saved state, without replaying
      // a previous confirmation as if another save or open just occurred.
      setFeedback(previous => previous.completed ? { message: "" } : previous);
    } else draftEditors.current.delete(id);
    setHasDraftChanges(draftEditors.current.size > 0);
  }, []);
  const confirmDraftDiscard = useCallback((message = "Discard unsaved form changes?", force = false, excludeId?: string) => {
    const entries = [...draftEditors.current.entries()].filter(([id]) => id !== excludeId);
    if (!force && entries.length === 0) return true;
    if (!confirm(message)) return false;
    for (const [id, reset] of entries) {
      draftEditors.current.delete(id);
      reset();
    }
    setHasDraftChanges(draftEditors.current.size > 0);
    return true;
  }, []);
  const draftGuard = useMemo(() => ({ register: registerDraft, confirmDiscard: confirmDraftDiscard }), [confirmDraftDiscard, registerDraft]);
  const applyLocalWorkspaceListing = useCallback((listing: { workspaces: LocalWorkspaceManifest[]; inspection: LocalWorkspaceStorageInspection | null }) => {
    storageVersion.current += 1;
    storageQuarantined.current = Boolean(listing.inspection?.quarantine.length);
    setLocalWorkspaces(listing.workspaces);
    setListingReady(true);
    setStorageInspection(listing.inspection);
  }, []);

  useEffect(() => {
    let active = true;
    createBlankWorkspace()
      .then((next) => {
        if (!active) return;
        setWorkspace(next);
        setSelectedRecordId(activeRevision(next).records[0]?.id ?? "");
        setSelectedIncidentId(next.incidents[0]?.id ?? "");
      })
      .catch(() => setNotice("Workspace could not be initialized."));
    readLocalWorkspaceListing().then((listing) => {
      if (!active) return;
      applyLocalWorkspaceListing(listing);
      if (listing.inspection) setNotice("Browser-local storage requires inspection before ordinary saves can continue.");
    }).catch((error) => {
      if (!active) return;
      setListingReady(true);
      setNotice(error instanceof Error ? error.message : "Browser workspace storage is unavailable.");
    });
    getLocalStorageStatus().then((status) => { if (active) setStorageStatus(status); }).catch(() => { if (active) setStorageStatus({ supported: false, persisted: null, usage: null, quota: null }); });
    const unsubscribe = subscribeLocalWorkspaceChanges(() => {
      readLocalWorkspaceListing().then((listing) => {
        if (!active) return;
        applyLocalWorkspaceListing(listing);
      }).catch(() => undefined);
    });
    return () => { active = false; unsubscribe(); };
  }, [applyLocalWorkspaceListing, setNotice]);

  useEffect(() => {
    if (!workspace) return;
    let active = true;
    validateWorkspaceSnapshot(workspace)
      .then(() => { if (active) setAuditState("valid"); })
      .catch(() => { if (active) setAuditState("invalid"); });
    return () => { active = false; };
  }, [workspace]);

  useEffect(() => {
    if (!dirty && !hasDraftChanges && !saving) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    addEventListener("beforeunload", guard);
    return () => removeEventListener("beforeunload", guard);
  }, [dirty, hasDraftChanges, saving]);

  const trail = useViewTrail(confirmDraftDiscard, pendingFocus, overviewOrigin);
  const { view, changeView } = trail;
  // Leave #main's filter to CSS so a quick navigation can still frost
  // the outgoing view while a newly opened workspace is becoming clear.
  useReadingChange(String(sessionEpoch), "#main > section", !trail.turning);
  // A second task chosen inside Services remounts the register without
  // moving through browser history. Keep that transition inside its pane.
  useReadingChange(String(registerVisit), ".service-layout", view === "services" && !trail.turning, "#service-register");
  useLayoutEffect(() => {
    const panel = importSheet.current;
    if (!panel || !importOpen) return;
    panel.showModal();
    return () => panel.close();
  }, [importOpen]);
  useLayoutEffect(() => {
    if (!workspace || trail.turning || !pendingFocus.current) return;
    const destination = pendingFocus.current;
    pendingFocus.current = "";
    focusDestination(destination);
    if (destination === "main") trail.restore();
  });

  const revision = workspace ? activeRevision(workspace) : null;
  const records = useMemo(() => revision?.records ?? [], [revision]);
  const findings = useMemo(() => checkRecords(records), [records]);
  const formats = useMemo(() => ["All", ...new Set(records.map((record) => record.format))], [records]);
  const titles = useMemo(() => new Map(records.map(item => [item.id, item.title])), [records]);
  const recordEntries = useMemo(() => catalogEntries(records, findings), [records, findings]);
  const incidentEntries = useMemo(() => (workspace?.incidents ?? []).map(item => incidentEntry(item, titles)), [workspace?.incidents, titles]);
  const destinations = useMemo(() => jumpOpen && revision
    ? workspaceEntries(revision, recordEntries, incidentEntries, workspace?.changeLinks ?? []) : [],
  [jumpOpen, revision, recordEntries, incidentEntries, workspace?.changeLinks]);
  const searchCatalog = useMemo(() => prepareSearch(recordEntries), [recordEntries]);
  const searchIncidents = useMemo(() => prepareSearch(incidentEntries), [incidentEntries]);
  const catalogHits = useMemo(() => query.trim() ? searchCatalog(query) : null, [query, searchCatalog]);
  const incidentHits = useMemo(() => incidentQuery.trim() ? searchIncidents(incidentQuery) : null, [incidentQuery, searchIncidents]);
  const catalogReasons = useMemo(() => explanations(catalogHits ?? []), [catalogHits]);
  const incidentReasons = useMemo(() => explanations(incidentHits ?? []), [incidentHits]);
  const visibleRecords = useMemo(() => {
    const matches = catalogHits ? inSearchOrder(records, catalogHits) : records;
    return format === "All" ? matches : matches.filter(record => record.format === format);
  }, [format, records, catalogHits]);
  const selectedRecord = visibleRecords.find((record) => record.id === selectedRecordId) ?? visibleRecords[0];
  const visibleIncidents = useMemo(() => {
    const incidents = workspace?.incidents ?? [];
    const matches = incidentHits ? inSearchOrder(incidents, incidentHits) : incidents;
    return incidentFilter ? matches.filter(incident => (incidentStage(incident) ?? "unassigned") === incidentFilter) : matches;
  }, [workspace?.incidents, incidentFilter, incidentHits]);
  const selectedIncident = visibleIncidents.find((incident) => incident.id === selectedIncidentId) ?? visibleIncidents[0];
  const activeManifest = activeLocal ? localWorkspaces.find((item) => item.id === activeLocal.id) : undefined;
  const activeLocalStale = Boolean(activeLocal && (!activeManifest || activeManifest.token !== activeLocal.token));
  const blockingFindings = findings.filter((finding) => finding.severity === "error" || finding.severity === "warning");
  const sampleContaminated = Boolean(workspace && containsSampleData(workspace));
  const activeEvidence = workspace ? assessActiveEvidence(workspace) : null;
  const workingIssue = busy ? "Wait for the current task to finish."
    : hasDraftChanges ? "Apply or discard unfinished edits first."
    : storageInspection || activeLocalStale ? "Resolve the saved copy warning in Reports first."
    : auditState === "invalid" ? "This workspace failed its integrity check." : "";
  // Match the first actionable blocker. A signature cannot fix unverified source data.
  const outputGate: OutputGate = sampleContaminated
    ? { blocked: true, reason: "Sample data is for staff review only. Choose Start blank working copy in Reports for real records.", detail: "Verified exports are unavailable for sample data. You can download sample files for practice." }
    : activeEvidence?.blocked
      ? { blocked: true, reason: "Some data lacks a verified source. You can still download working copies and staff drafts.", detail: `Ordinary outward artifacts are blocked by active unverified or unattributed content. ${activeEvidence.reason} A local check cannot verify the source. Use the Technical report to review it.` }
    : busy
      ? { blocked: true, reason: "Wait for the current task to finish before exporting.", detail: "Ordinary outward artifacts wait until the current workspace operation finishes." }
    : hasDraftChanges
      ? { blocked: true, reason: "Finish or discard your edits before exporting. Drafts are left out of files.", detail: "Save or discard every visible form draft before generating ordinary outward artifacts; drafts are not part of the named saved generation." }
    : storageInspection
      ? { blocked: true, reason: "Review the storage warning under Local workspaces in Reports before exporting.", detail: "Ordinary outward artifacts are blocked while browser-local storage is quarantined for inspection." }
    : activeLocalStale
      ? { blocked: true, reason: "Another tab changed this workspace. In Reports, duplicate this session to keep your work or reload the saved copy.", detail: "Outputs are blocked because the named saved workspace changed in another tab. Reload it or deliberately duplicate this session before generating artifacts." }
    : !activeLocal
      ? { blocked: true, reason: "Save this workspace in the browser to begin verification. Working copies are available without verification.", detail: "Ordinary outward artifacts require a named, saved workspace so the exact saved generation can be rechecked when the file is created." }
    : dirty
      ? { blocked: true, reason: "Save the workspace, then verify the new copy in Reports for a verified export.", detail: "Save the current workspace before generating ordinary outward artifacts so the exact saved generation can be rechecked." }
    : auditState !== "valid"
      ? { blocked: true, reason: auditState === "invalid" ? "The workspace failed its checks. Review the Technical report before sharing any data." : "Wait for the workspace check to finish before exporting." }
    : blockingFindings.length > 0
      ? { blocked: true, reason: "Open Findings and resolve catalog errors and warnings. Informational notices can stay.", detail: "Compatibility and operational outputs are blocked while error or warning metadata findings remain. Informational duplicate notices remain visible in the Technical Report but do not permanently disable export." }
    : activeLocal.externalContinuity.status !== "trusted-match" || !activeLocal.externalProof
      ? { blocked: true, reason: "Open Continuity checkpoint in Reports. Your library needs to verify this saved copy for a verified export.", detail: `Ordinary outward artifacts require this exact saved generation to match a signed witness chain under the exact current policy digest obtained through a separate trust channel. ${activeLocal.externalContinuity.reason}` }
    : { blocked: false, reason: "" };

  const deliverOutwardArtifact = useCallback<ArtifactDeliveryBroker>(async (mode, prepare) => {
    if (!workspace) throw new Error("The workspace is unavailable.");
    if (outputAttemptActive.current) throw new Error("Another artifact is already being prepared.");
    outputAttemptActive.current = true;
    const expectedSessionVersion = sessionVersion.current;
    const expectedStorageVersion = storageVersion.current;
    try {
      const lease = await verifyOutputFreshness(workspace, {
        activeLocal,
        dirty,
        expectedSessionVersion,
        getSessionVersion: () => sessionVersion.current,
        getPendingDrafts: () => draftEditors.current.size > 0,
        getOperationInProgress: () => operationActive.current,
        expectedStorageVersion,
        getStorageVersion: () => storageVersion.current,
        getStorageQuarantined: () => storageQuarantined.current,
        openWorkspace: (id) => openLocalWorkspace(id, activeLocal?.independentReceipt ?? null, activeLocal?.externalProof ?? null),
        activateWorkspace: activateAgainstLocalWorkspace,
      }, mode);
      const artifact = await prepare(lease);
      await lease.activate(artifact.file, artifact.disposition);
    } finally {
      outputAttemptActive.current = false;
    }
  }, [activeLocal, dirty, workspace]);

  function visit(next: View, turn = false) {
    if (view === next && !trail.turning) {
      document.getElementById("main")?.focus({ preventScroll: true });
      return true;
    }
    if (!changeView(next, next === "overview" && overviewOrigin ? overviewOrigin : "main", turn)) return false;
    if (next === "changes") {
      setLinkedIncident("");
      setHistoryJump({ id: "", head: "", sequence: 0 });
    }
    if (next === "incidents") setActiveLink("");
    return true;
  }

  function choose(item: Jump, findingLabel: string | undefined, turn: boolean) {
    if (item.kind === "tool") {
      if (item.id === "discovery-preview") setDiscoveryOpen(true);
      else setConverter({});
    } else if (item.kind === "change") {
      const link = workspace?.changeLinks?.find(candidate => candidate.id === item.id);
      if (!link || busy || (view === "changes" && !confirmDraftDiscard())) return false;
      if (!changeView("changes", `revision-${link.revisionId}`, turn)) return false;
      pendingFocus.current = `revision-${link.revisionId}`;
      setHistoryJump(previous => ({ id: link.revisionId, head: revision?.id ?? "", sequence: previous.sequence + 1 }));
      setLinkedIncident(link.incidentId ?? "");
    } else if (item.kind === "service") {
      const entry = revision?.serviceRecords?.find(record => record.id === item.id);
      if (!entry || busy || (view === "services" && !entryReader.current?.(entry.id))) return false;
      if (!changeView("services", "service-entry-title", turn)) return false;
      pendingFocus.current = "service-entry-title";
      if (serviceArea !== "all" && serviceArea !== entry.area) setServiceArea(entry.area);
      setServiceId(entry.id);
    } else if (item.kind === "archive" || item.kind === "schema") {
      const unit = item.kind === "archive" ? revision?.archiveUnits?.find(entry => entry.id === item.id) : null;
      const schema = item.kind === "archive" ? unit?.schemaId : item.id;
      if (!schema || busy || (view === "archives" && !entryReader.current?.(unit?.id ?? "", schema))) return false;
      if (!changeView("archives", "archive-entry-title", turn)) return false;
      pendingFocus.current = "archive-entry-title";
      setSchemaId(schema);
      setArchiveRecordId(unit?.id ?? "");
    } else if (item.kind === "register") {
      const register = SERVICE_AREAS.find(area => area.id === item.id);
      if (!register || busy) return false;
      if (view === "services" && serviceArea === register.id) {
        if (!entryReader.current?.("")) return false;
        pendingFocus.current = "service-register";
        setJumpOpen(false);
        return true;
      }
      if (view === "services" && !confirmDraftDiscard()) return false;
      if (!changeView("services", "service-register", turn)) return false;
      pendingFocus.current = "service-register";
      setServiceArea(register.id);
      setServiceId("");
      setRegisterVisit(value => value + 1);
    } else if (item.kind === "view") {
      const page = views.find(v => v.id === item.id);
      if (!page || !visit(page.id, turn)) return false;
    } else {
      const record = item.kind === "record";
      const next = record ? "records" : "incidents";
      const check = record && findingLabel ? findings.find(finding =>
        finding.label === findingLabel && affectedIds(finding).includes(item.id)) : undefined;
      const focus = check ? `finding-${check.id}` : record ? "record-detail-title" : "incident-detail-title";
      // Opening a finding replaces the inspector, even on the same copy.
      const same = record ? !check && selectedRecord?.id === item.id : selectedIncident?.id === item.id;
      if (next === view && !same && !confirmDraftDiscard()) return false;
      if (!changeView(next, focus, turn)) return false;
      pendingFocus.current = focus;
      if (record) {
        if (!visibleRecords.some(r => r.id === item.id)) { setQuery(""); setFormat("All"); }
        if (check) setFindingVisit(value => value + 1);
        setSelectedFinding(check?.id ?? "");
        setSelectedRecordId(item.id);
      } else {
        if (!visibleIncidents.some(i => i.id === item.id)) { setIncidentFilter(""); setIncidentQuery(""); }
        setActiveLink("");
        setSelectedIncidentId(item.id);
      }
    }
    setJumpOpen(false);
    return true;
  }

  const navigate: TriageNavigation = {
    record(id, turn) {
      if (!changeView("records", "record-detail-title", turn)) return;
      if (!visibleRecords.some(record => record.id === id)) { setQuery(""); setFormat("All"); }
      setSelectedFinding("");
      setSelectedRecordId(id);
    },
    incident(id, linkId, turn) {
      if (!changeView("incidents", "incident-detail-title", turn)) return;
      if (view === "overview") setOverviewOrigin(`open-${id}`);
      const related = workspace?.incidents.find((item) => item.id === id);
      const continuing = view === "changes" && id === linkedIncident
        && related && incidentStage(related) === incidentFilter;
      setIncidentFilter(view === "overview" ? overview.stage ?? "" : continuing ? incidentFilter : "");
      setIncidentQuery("");
      setSelectedIncidentId(id);
      setActiveLink(linkId ?? "");
    },
    revision(id, incidentId, turn) {
      if (!changeView("changes", id ? `revision-${id}` : "history-title", turn)) return;
      setHistoryJump(previous => ({ id: id ?? "", head: revision?.id ?? "", sequence: previous.sequence + 1 }));
      setLinkedIncident(incidentId ?? "");
      if (view === "overview") setOverviewOrigin(`node-${overview.stage}`);
    },
    report(id, turn) {
      if (changeView("reports", `report-${id}`, turn)) setActiveLink(id);
    },
  };

  function openFinding(finding: Finding, turn: boolean) {
    if (!finding.recordId || !changeView("records", `finding-${finding.id}`, turn)) return;
    setOverviewOrigin(`open-${finding.id}`);
    if (!visibleRecords.some((item) => item.id === finding.recordId)) { setQuery(""); setFormat("All"); }
    setSelectedFinding(finding.id);
    setSelectedRecordId(finding.recordId);
  }

  function replaceSession(next: Workspace, local: ActiveLocalSession | null, hasUnsavedChanges: boolean, keepSelection = false) {
    if (!keepSelection && (!local || local.id !== activeLocal?.id)) {
      setMetrics(undefined);
      setLastSearch(null);
      trail.forget();
      setServiceArea("all");
      setServiceId("");
      setSchemaId("");
      setArchiveRecordId("");
      setSessionEpoch((value) => value + 1);
      setOverview(initialOverview);
      setOverviewOrigin("");
      setSelectedFinding("");
      setIncidentFilter("");
      setIncidentQuery("");
      setActiveLink("");
      setLinkedIncident("");
      setQuery("");
      setFormat("All");
      setSelectedRecordId(activeRevision(next).records[0]?.id ?? "");
      setSelectedIncidentId(next.incidents[0]?.id ?? "");
    }
    sessionVersion.current += 1;
    setWorkspace(next);
    setActiveLocal(local);
    setDirty(hasUnsavedChanges);
    setReview(null);
    setDeciding(false);
    setSourcePackage(null);
    setPreservationError("");
    setAuditState("idle");
  }

  function updateSession(next: Workspace, message: string) {
    sessionVersion.current += 1;
    setWorkspace(next);
    setDirty(true);
    setAuditState("idle");
    setFeedback({ message, applied: true });
  }

  async function refreshLocalWorkspaces() {
    const listing = await readLocalWorkspaceListing();
    applyLocalWorkspaceListing(listing);
    setStorageStatus(await getLocalStorageStatus());
  }

  async function runBusy(task: () => Promise<void>, operation?: "save") {
    if (operationActive.current) {
      setNotice("Another operation is still finishing.");
      return false;
    }
    operationActive.current = true;
    setSaving(operation === "save");
    setBusy(true);
    try {
      await task();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "The operation failed safely.";
      if (/changed in another tab/i.test(message)) await refreshLocalWorkspaces().catch(() => undefined);
      setNotice(message);
      return false;
    } finally {
      operationActive.current = false;
      setSaving(false);
      setBusy(false);
    }
  }

  function mayLeaveReview() {
    return !importSheet.current?.querySelector(".evidence-disposition[data-unsaved]") ||
      confirm("Discard your unfinished decision about this file?");
  }

  function closeImport() {
    if (converter) {
      pendingFocus.current = "convert-import";
      setConverter(null);
      return;
    }
    if (busy || !mayLeaveReview()) return;
    pendingFocus.current = "import-command";
    setDeciding(false);
    setImportOpen(false);
    setBatchFile(undefined);
  }
  const importEvents = useDialogDismiss(closeImport, busy);

  function acceptDrop(event: React.DragEvent<HTMLElement>) {
    delete event.currentTarget.dataset.drop;
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    if (busy || jumpOpen) return;
    const files = event.dataTransfer.files;
    pendingFocus.current = "import-title";
    setImportOpen(true);
    if (files.length !== 1) {
      setNotice("Choose a single file to review.");
      return;
    }
    void handleFile(files[0]);
  }

  async function handleFile(file: File | undefined, fromBatch = false) {
    if (!file || busy || !mayLeaveReview()) return;
    setNotice("");
    setDeciding(false);
    pendingFocus.current = "import-title";
    setSourcePackage(null);
    setPreservationError("");
    if (!fromBatch) {
      const large = /\.(?:mrc|kbart)$/i.test(file.name) ||
        (file.size > 5 * 1024 * 1024 && /\.(?:csv|tsv|mrk|mrc\.txt)$/i.test(file.name));
      setBatchFile(large ? file : undefined);
      if (large) { setReview(null); return; }
    }
    setReview(null);
    await runBusy(async () => {
      const started = performance.now();
      // A generic drop may be a finding aid. Keep the archive review for
      // conversion and preservation only. Catalog admission stays separate.
      const catalog = await prepareSourceImport(file, "catalog");
      if (!fromBatch && /\.(?:csv|tsv|mrk|mrc\.txt)$/i.test(file.name) && catalog.review.blocked &&
        catalog.review.findings.some(f => /Delimited record limit exceeded|MARC mnemonic exceeds 1,000/.test(f.detail))) {
        setBatchFile(file);
        return;
      }
      const compatible = await readLegacyConversion(file, catalog.review);
      const archive = mayBeArchive(file, compatible) ? await prepareSourceImport(file, "archive") : null;
      const prepared = archive && !archive.review.blocked ? archive : catalog;
      const legacy = prepared === catalog && compatible !== catalog.review && !conversionError(compatible);
      if (!fromBatch) setMetrics({
        lastParseMs: Math.round(performance.now() - started), format: prepared.review.format,
        recordCount: "records" in prepared.review ? prepared.review.records.length : prepared.review.units.length,
      });
      setConversionOnly(legacy);
      setReview(legacy ? compatible : prepared.review);
      setSourcePackage(prepared.packageFile);
      setPreservationError(prepared.preservationError);
    });
  }

  async function applyReviewedImport(disposition: EvidenceDispositionInput, dispositionId: string) {
    if (!workspace || !review) return;
    if (!confirmDraftDiscard("Discard other unsaved edits and record this decision?", false, dispositionId)) return;
    await runBusy(async () => {
      const next = await applyImport(workspace, review, disposition);
      updateSession(next, next.activeRevisionId === workspace.activeRevisionId
        ? disposition.decision === "withdraw" ? "Withdrawal recorded. No records were imported."
          : disposition.decision === "reject" ? "Rejection recorded. No records were imported."
          : "Decision recorded. No records were imported. Check duplicate identifiers and the workspace record limit."
        : "Added the catalog records as unverified.");
      setReview(null);
      setDeciding(false);
      pendingFocus.current = "import-command";
      setBatchFile(undefined);
      setImportOpen(false);
    });
  }

  async function resetWorkspace(sample: boolean, stayInView = false, turn = false) {
    const sessionHasChanges = dirty || hasWorkspaceContent(workspace);
    if (!confirmDraftDiscard(sample ? "Replace the current working copy with Sample data? Current changes will be lost." : "Start a blank working copy? Current changes will be lost.", sessionHasChanges)) return;
    await runBusy(async () => {
      const next = sample ? await createFixtureWorkspace() : await createBlankWorkspace();
      replaceSession(next, null, sample);
      if (sample) {
        setBatchFile(undefined);
        setImportOpen(false);
        pendingFocus.current = "main";
        if (!stayInView) changeView("overview", "main", turn);
      }
      setNotice("");
    });
  }

  // Writing a generation and reopening it are separate operations. Once the
  // write commits, retire the old token and proof even if the read fails.
  async function reconcileSavedCopy(next: Workspace, manifest: LocalWorkspaceManifest, message: string, keepSelection = false) {
    let continuity: SessionContinuity = {
      status: "unconfirmed",
      reason: "Save committed, but the current generation could not be confirmed. Reopen it before relying on it.",
    };
    let confirmed = false;
    try {
      const reopened = await openLocalWorkspace(manifest.id);
      if (!reopened.recoveredFromPrevious && reopened.token === manifest.token && reopened.manifest.payloadDigest === manifest.payloadDigest) {
        continuity = reopened.continuity;
        confirmed = true;
      }
    } catch { /* Keep the committed token and withhold prior proof. */ }
    replaceSession(next, { id: manifest.id, token: manifest.token, savedAt: manifest.savedAt, continuity, independentReceipt: null, externalContinuity: missingExternalContinuity(), externalProof: null }, false, keepSelection);
    await refreshAfterWrite(confirmed ? message : `“${manifest.name}” · ${continuity.reason}`, confirmed);
  }

  async function refreshAfterWrite(message: string, confirmed = true) {
    // A committed generation can briefly differ from the preceding listing.
    // Finish refreshing before announcing that the next action is available.
    try {
      await refreshLocalWorkspaces();
      setFeedback({ message, completed: confirmed });
    }
    catch { setNotice(`${message} The workspace list could not refresh. Reopen Reports and check storage before repeating the action.`); }
  }

  async function createNamedWorkspace(name: string, keepSelection = false) {
    if (!workspace) return;
    return runBusy(async () => {
      const next = await prepareLocalWorkspace(workspace, name);
      const manifest = await createLocalWorkspace(next);
      replaceSession(next, { id: manifest.id, token: manifest.token, savedAt: manifest.savedAt, continuity: { status: "unanchored", reason: "Explicitly accept a local continuity baseline before ordinary outward use.", anchorDigest: null }, independentReceipt: null, externalContinuity: missingExternalContinuity(), externalProof: null }, false, keepSelection);
      await refreshAfterWrite(`Created and saved “${manifest.name}” in this browser. Reopen it from Saved workspaces.`);
    }, "save");
  }

  async function saveCurrentWorkspace() {
    if (!workspace || !activeLocal) throw new Error("Create a local workspace before saving this session.");
    if (activeLocalStale) { setNotice("This workspace changed in another tab. Reload its saved version or duplicate this session under a new name."); return false; }
    return runBusy(async () => {
      const atCapacity = workspace.audit.length >= MAX_AUDIT_EVENTS;
      const next = atCapacity ? workspace : await recordWorkspaceAction(workspace, "Save local workspace");
      const manifest = await saveLocalWorkspace(activeLocal.id, next, activeLocal.token);
      await reconcileSavedCopy(next, manifest, atCapacity
        ? `Changes saved to “${manifest.name}”. Local receipt comparison and external checkpoint proof were cleared. Its audit ledger is full; create a new successor workspace/lineage and explicitly accept a new baseline.`
        : sampleContaminated
          ? `Changes saved to “${manifest.name}” in this browser. Sample data remains for practice only.`
          : `Changes saved to “${manifest.name}” in this browser. The earlier checks were cleared. Verify this copy in Reports before exporting.`);
    }, "save");
  }

  async function acceptContinuityBaseline(input: LocalContinuityAcceptanceInput) {
    if (!activeLocal || !workspace || dirty || activeLocalStale) throw new Error("Open the exact clean named saved workspace before accepting a continuity baseline.");
    return runBusy(async () => {
      const continuity = await initializeLocalContinuityAnchor(activeLocal.id, activeLocal.token, input);
      setActiveLocal({ ...activeLocal, continuity, independentReceipt: null, externalContinuity: missingExternalContinuity(), externalProof: null });
      setNotice("Local continuity baseline accepted and bound to this saved generation. This does not establish authenticity, identity, custody, completeness, authority, or trusted time. An external custodian must sign the witness chain under a policy whose exact current digest is obtained separately before ordinary output.");
    });
  }

  async function downloadContinuityReceipt() {
    if (!activeLocal) throw new Error("Open a named saved workspace before downloading a continuity receipt.");
    return runBusy(async () => {
      const text = await makeLocalContinuityReceipt(activeLocal.id, activeLocal.token);
      downloadText(`${workspace?.name.replace(/[^A-Za-z0-9._-]+/g, "-") || "workspace"}.in-keeping-continuity-receipt.json`, text, "application/json");
      setNotice("Local comparison receipt download requested. It is unsigned diagnostic material and cannot unlock ordinary output.");
    });
  }

  async function compareContinuityReceipt(file: File) {
    if (!activeLocal || dirty || activeLocalStale) throw new Error("Open the exact clean named saved workspace before comparing a local diagnostic receipt.");
    return runBusy(async () => {
      if (file.size < 1 || file.size > 16 * 1024) throw new Error("Continuity receipt must be nonempty JSON no larger than 16 KiB.");
      const serialized = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      const continuity = await corroborateLocalContinuityReceipt(activeLocal.id, activeLocal.token, serialized);
      setActiveLocal({ ...activeLocal, continuity, independentReceipt: serialized });
      setNotice("The supplied unsigned receipt matches this exact saved checkpoint. It remains diagnostic and cannot unlock ordinary output or establish independent custody, authenticity, evidence truth, identity, authority, completeness, or trusted time.");
    });
  }

  async function downloadContinuityWitness() {
    if (!activeLocal) throw new Error("Open a named saved workspace before creating a continuity witness request.");
    return runBusy(async () => {
      const text = await makeLocalContinuityWitness(activeLocal.id, activeLocal.token, location.origin);
      downloadText(`${workspace?.name.replace(/[^A-Za-z0-9._-]+/g, "-") || "workspace"}.in-keeping-continuity-witness.json`, text, "application/json");
      setNotice("Unsigned continuity witness download requested for external signing and retention. The witness does not authorize itself.");
    });
  }

  async function verifyExternalContinuityProof(input: LocalExternalContinuityInput) {
    if (!activeLocal || dirty || activeLocalStale) throw new Error("Open the exact clean named saved workspace before verifying external continuity material.");
    return runBusy(async () => {
      const externalContinuity = await verifyLocalExternalContinuity(activeLocal.id, activeLocal.token, input);
      if (externalContinuity.status !== "trusted-match") throw new Error(externalContinuity.reason);
      setActiveLocal({ ...activeLocal, externalContinuity, externalProof: input });
      setNotice("The exact saved checkpoint matches the signed witness chain under the separately entered current policy digest. This correspondence does not establish policy custody, evidence truth, completeness, authority, or trusted time.");
    });
  }

  async function openNamedWorkspace(id: string) {
    if (!confirmDraftDiscard("Open another local workspace? Unsaved changes in this session will be lost.", dirty)) return false;
    return runBusy(async () => {
      const opened = await openLocalWorkspace(id);
      if (!opened.recoveredFromPrevious) {
        replaceSession(opened.workspace, { id, token: opened.token, savedAt: opened.manifest.savedAt, continuity: opened.continuity, independentReceipt: null, externalContinuity: opened.externalContinuity, externalProof: null }, false);
        await refreshAfterWrite(workspaceOpen === "resume" && containsSampleData(opened.workspace)
          ? `Opened “${opened.manifest.name}”. Save again after your next edit.`
          : `Opened “${opened.manifest.name}”. External proof is not restored when reopening. Check Reports before exporting.`);
      } else {
        replaceSession(opened.workspace, null, true);
        await refreshAfterWrite(`Opened the previous verified generation of “${opened.manifest.name}” as an unsaved recovery copy. Stored generations were not changed. Download a backup or create a new workspace before continuing.`, false);
      }
      // Keep the chooser modal until Find and the editors can take input.
      // Otherwise a fast Return can silently leave Find on the same result.
      if (workspaceOpen === "resume") {
        setWorkspaceOpen(null);
        pendingFocus.current = "main";
      }
    });
  }

  async function renameNamedWorkspace(id: string, name: string) {
    if (activeLocal?.id === id && activeLocalStale) { setNotice("This workspace changed in another tab. Reload it before renaming."); return false; }
    if (activeLocal?.id === id && dirty && !confirm("Rename this workspace and save its current unsaved changes?")) return false;
    return runBusy(async () => {
      const opened = activeLocal?.id === id ? null : await openLocalWorkspace(id);
      const source = activeLocal?.id === id && workspace ? workspace : opened!.workspace;
      const expectedToken = activeLocal?.id === id ? activeLocal.token : opened!.token;
      const recovered = Boolean(opened?.recoveredFromPrevious);
      if (recovered) throw new Error("This saved workspace requires recovery. Open its verified recovery copy, then create a new workspace with the required name.");
      const next = await renameWorkspace(source, name, "Rename workspace");
      const manifest = await saveLocalWorkspace(id, next, expectedToken);
      const message = `Renamed the local workspace to “${manifest.name}”. External continuity proof was cleared for this generation.`;
      if (activeLocal?.id === id) await reconcileSavedCopy(next, manifest, message);
      else await refreshAfterWrite(message);
    });
  }

  async function duplicateNamedWorkspace(id: string, name: string) {
    if (activeLocal?.id === id && dirty && !confirm("Duplicate this workspace including its current unsaved changes?")) return false;
    return runBusy(async () => {
      const opened = activeLocal?.id === id ? null : await openLocalWorkspace(id);
      if (opened?.recoveredFromPrevious) throw new Error("Open the recovery copy and review its contents before creating a new workspace.");
      const source = activeLocal?.id === id && workspace ? workspace : opened!.workspace;
      const next = await forkWorkspace(source, name);
      const manifest = await createLocalWorkspace(next);
      await refreshAfterWrite(`Created “${manifest.name}” as an independent local workspace.`);
    });
  }

  async function removeNamedWorkspace(id: string) {
    const manifest = localWorkspaces.find((item) => item.id === id);
    if (activeLocal?.id === id && activeLocalStale) { setNotice("This workspace changed in another tab. Reload it before deleting its saved version."); return false; }
    if (!manifest || !confirm(`Delete “${manifest.name}” from this browser? Use “Download selected saved backup” first if this saved version must be retained.`)) return false;
    return runBusy(async () => {
      await deleteLocalWorkspace(id, activeLocal?.id === id ? activeLocal.token : manifest.token);
      if (activeLocal?.id === id && workspace) {
        sessionVersion.current += 1;
        setActiveLocal(null);
        setSessionEpoch(epoch => epoch + 1);
        setDirty(true);
      }
      await refreshAfterWrite(`Deleted “${manifest.name}” from browser-local storage. Exported files, if any, were not affected.`);
    });
  }

  async function forgetAll() {
    if (!confirm("Delete every saved local workspace from this browser, including any earlier A, B and C slots? The current session will remain open but will no longer be saved locally. Exported files will not be affected.")) return;
    await runBusy(async () => {
      await clearLocalWorkspaces();
      sessionVersion.current += 1;
      setActiveLocal(null);
      setSessionEpoch(epoch => epoch + 1);
      setDirty(true);
      await refreshAfterWrite("All saved workspaces were deleted. The open session was left unchanged.");
    });
  }

  async function openBackup(reviewed: WorkspaceBackupReview, disposition: EvidenceDispositionInput, dispositionId: string) {
    if (!workspace) {
      setNotice("The current workspace is unavailable; review the backup again after initialization completes.");
      return false;
    }
    const snapshot = await consumeWorkspaceBackupReview(reviewed);
    if (!snapshot) {
      setNotice("The workspace-backup review binding is missing or changed. Review the source file again before opening it.");
      return false;
    }
    const reviewedWorkspace = snapshot.workspace;
    const evidence = await backupEvidence(snapshot);
    if (disposition.decision !== "admit-unverified") {
      return runBusy(async () => {
        const next = await recordEvidenceDisposition(
          workspace,
          evidence,
          disposition,
          disposition.decision === "withdraw" ? "Withdraw reviewed workspace backup" : "Reject reviewed workspace backup",
          {
            outcome: "not-applied",
            reason: disposition.decision === "withdraw" ? "operator-withdrew" : "operator-rejected",
            detail: disposition.decision === "withdraw" ? "The reviewed backup was withdrawn and did not replace the current session." : "The reviewed backup was rejected and did not replace the current session.",
            resultingRevisionId: null,
            resultingRevisionDigest: null,
          },
        );
        updateSession(next, `Backup ${disposition.decision === "withdraw" ? "withdrawal" : "rejection"} recorded in this tab. Your records are unchanged.`);
      });
    }
    const renew = isHoldExpired(reviewedWorkspace);
    if (renew && !confirm(`This backup’s ${reviewedWorkspace.holdTier} hold expired. Renew it for the same duration starting now? Only continue if your retention policy allows it. The original file stays unchanged.`)) return false;
    const full = reviewedWorkspace.audit.length >= MAX_AUDIT_EVENTS;
    if (full) {
      if (!confirmDraftDiscard("Start an unverified successor from this backup? Its audit log is full. The new log references the original terminal hash. Keep the original file for the complete history. Unsaved changes in this tab will be lost. Saved workspaces stay intact.", true, dispositionId)) return false;
    } else if (!confirmDraftDiscard("Open this backup in place of the current session? Unsaved work in this tab will be lost. Saved workspaces stay intact. The backup opens as an unverified copy. Saving it does not verify its contents.", true, dispositionId)) return false;
    const expectedSessionVersion = sessionVersion.current;
    return runBusy(async () => {
      const next = renew ? await openRenewedBackup(reviewed, disposition)
        : full ? await openBackupSuccessor(reviewed, disposition) : await recordEvidenceDisposition(reviewedWorkspace, evidence, disposition, "Open workspace backup as unverified evidence", {
        outcome: "applied",
        reason: "workspace-backup-opened",
        detail: "The reviewed backup replaced the working session as unverified evidence; it did not become authoritative.",
        resultingRevisionId: reviewedWorkspace.activeRevisionId,
        resultingRevisionDigest: activeRevision(reviewedWorkspace).digest,
      });
      if (sessionVersion.current !== expectedSessionVersion) throw new Error("The current session changed while the backup was opening. Review the backup again before replacing it.");
      replaceSession(next, null, true);
      setNotice(full ? "Opened an unverified successor with a new audit log. Keep the original backup for its full history." : `Opened “${next.name}” as an unverified backup. Save the workspace to keep it in this browser. You can download working copies. Verified exports stay off.`);
    });
  }

  if (!workspace || !revision) {
    return <main className="loading-state"><p role="status">{notice || "Loading workspace…"}</p></main>;
  }

  // Team writes share the named-save fence and retire any previous external proof.
  async function storeTeamUpdate(next: Workspace, expected: Workspace) {
    if (expected !== workspace || dirty || activeLocalStale || draftEditors.current.size || storageQuarantined.current ||
        operationActive.current || isHoldExpired(expected)) throw new Error("The open copy changed. Save local work and review the handoff again.");
    operationActive.current = true;
    setBusy(true);
    try {
      const saved = activeLocal ? await saveLocalWorkspace(activeLocal.id, next, activeLocal.token)
        : await createLocalWorkspace(next);
      await reconcileSavedCopy(next, saved, "Saved an unverified team update in this browser.", true);
      return { id: saved.id, token: saved.token };
    } finally { operationActive.current = false; setBusy(false); }
  }

  async function changeHold(tier: HoldTier) {
    if (!workspace || operationActive.current || activeLocalStale) throw new Error("Reopen the latest saved copy before changing its hold.");
    if (tier === "session" && activeLocal && !confirm("Work in this tab only? The previous named copy stays in this browser under its existing hold.")) throw new Error("No change. The named workspace remains open.");
    operationActive.current = true;
    setBusy(true);
    try {
      const next = await setWorkspaceHold(workspace, tier);
      if (activeLocal && tier !== "session") {
        const manifest = await saveLocalWorkspace(activeLocal.id, next, activeLocal.token);
        await reconcileSavedCopy(next, manifest, "Hold updated in this browser.");
      } else {
        if (activeLocal) { setActiveLocal(null); setSessionEpoch(value => value + 1); }
        updateSession(next, tier === "session" ? "Session only. Export an archive before closing this tab to keep a copy." : "Hold updated in this tab.");
      }
    } finally { operationActive.current = false; setBusy(false); }
  }

  async function closeExpired(remove: boolean) {
    if (!workspace || !isHoldExpired(workspace) || operationActive.current) return;
    if (remove && !confirm("Purge this workspace, including its local history and any waiting team updates? This cannot be undone.")) return;
    if (!confirmDraftDiscard("Discard unfinished work and close this locked copy?", Boolean(!remove && dirty))) return;
    operationActive.current = true;
    setBusy(true);
    try {
      const next = await createBlankWorkspace();
      if (remove && activeLocal) await deleteLocalWorkspace(activeLocal.id, activeLocal.token);
      setImportOpen(false); setBatchFile(undefined); setConverter(null);
      setWorkspaceOpen(null); setDiscoveryOpen(false); setJumpOpen(false);
      replaceSession(next, null, false);
      await refreshAfterWrite(remove ? "Purged the local workspace." : "Closed the locked copy.");
    } finally { operationActive.current = false; setBusy(false); }
  }

  const backToQueue = overview.stage && <button className="chain-action back-to-queue" type="button"
    onClick={event => changeView("overview", overviewOrigin || (overview.expanded ? `node-${overview.stage}` : "attention-title"), event.detail > 0)}>
    Back to {STAGE_NAME[overview.stage]}
  </button>;
  const emptyCopy = !activeLocal && !dirty && !hasWorkspaceContent(workspace);
  const starting = view === "overview" && emptyCopy;
  const canResume = emptyCopy && !hasDraftChanges && localWorkspaces.length > 0;
  const showSaved = () => { if (!busy) setWorkspaceOpen("resume"); };
  function manageWorkspaces(event: React.MouseEvent<HTMLButtonElement>) {
    setWorkspaceOpen(null);
    if (view === "reports") pendingFocus.current = "local-workspaces-title";
    else changeView("reports", "local-workspaces-title", event.detail > 0);
  }
  const issue = activeLocalStale ? "The saved copy changed or was removed. Check Local workspaces before continuing."
    : storageInspection?.quarantine.length ? "Saving is paused. Review the storage problem in Local workspaces."
    : !dirty && activeLocal?.continuity.status === "unconfirmed" ? "The last save could not be confirmed. Reopen the saved copy in Local workspaces to check it."
    : !storageStatus.supported ? "This browser cannot store workspaces. You can still make a backup in Reports."
    : "";
  const stateLabel = saving ? "Saving…" : issue ? (busy ? "Checking" : "Check save")
    : hasDraftChanges ? "Unsaved draft"
    : !activeLocal ? "This tab only"
    : dirty ? "Unsaved changes" : "Saved in this browser";
  const shortLabel = saving || issue ? stateLabel
    : hasDraftChanges ? <><span className="sr-only">Unsaved </span>Draft</>
    : dirty ? <>Save…<span className="sr-only"> Unsaved changes</span></>
    : activeLocal ? <>Saved<span className="sr-only"> in this browser</span></>
    : stateLabel;
  function showWorkspace() {
    if (busy) return;
    if (workspace?.holdTier === "session" && !hasDraftChanges) {
      setNotice("Session only. Use Team → Hold to export an archive or change the hold before saving.");
      return;
    }
    setDraftTarget(hasDraftChanges ? draftDestination() : null);
    setWorkspaceOpen(hasDraftChanges ? "draft" : "save");
  }
  // A modal makes the workspace inert. Announce the result when it is
  // reachable again, with one message for both the edit and its save state.
  const saveHint = apple ? "Command S" : "Control S";
  const announcement = workspaceOpen || importOpen ? ""
    : saving ? stateLabel
    : notice && feedback.applied && dirty && !issue ? `${notice} Press ${saveHint} to save in this browser.`
    : notice || issue || stateLabel;
  const status = <div className="session-identity">
    <span>{sampleContaminated ? activeLocal ? `Sample · ${workspace.name}` : "Sample data" : activeLocal ? workspace.name : "Working copy"}</span>
    <button type="button" className="chain-action save-status" aria-haspopup="dialog" disabled={busy}
      aria-keyshortcuts="Meta+S Control+S" title="Workspace options (⌘S or Ctrl+S)"
      onClick={event => { event.currentTarget.focus(); showWorkspace(); }}>
      <span className="full-state">{stateLabel}</span>
      <span className="compact-state">{sampleContaminated && "Sample · "}{shortLabel}</span>
      {!hasDraftChanges && dirty && !issue && !saving && <span className="save-prompt">Save…</span>}
      <span className="sr-only"> · Workspace options</span>
    </button>
  </div>;
  return (
    <ArtifactFreshnessContext.Provider value={deliverOutwardArtifact}>
    <DraftGuardContext.Provider value={draftGuard}>
    <ConverterContext.Provider value={source => {
      if (importOpen) pendingFocus.current = "import-title";
      setConverter({ source });
    }}>
    <WorkingFileContext.Provider value={{ reason: workingIssue, sample: sampleContaminated }}>
    <WorkspaceWindow starting={starting} trail={trail} allowPreview={!hasDraftChanges && !busy} onVisit={visit}
      onWorkspace={showWorkspace} onJump={() => setJumpOpen(true)}
      importButton={importButtonRef} importOpen={importOpen}
      onImport={() => { pendingFocus.current = "import-title"; setImportOpen(true); }}
      tools={<WorkspaceTools key={sessionEpoch} workspace={workspace} desk={activeLocal} view={view} metrics={metrics}
        paused={busy || dirty || hasDraftChanges || activeLocalStale || Boolean(storageInspection) || auditState !== "valid" || importOpen || Boolean(workspaceOpen)}
        drafting={hasDraftChanges} blank={emptyCopy} busy={busy} save={storeTeamUpdate} onHold={changeHold} onPurge={closeExpired} />}
      status={status} identity={
        <div className="brand-block">
          <BrandMark />
          <strong>IN KEEPING</strong>
          <span className="sr-only">Library systems continuity workbench</span>
        </div>
      }>
      <DialogPresence>{discoveryOpen && <DiscoveryPreview records={records} initialId={view === "records" ? selectedRecord?.id : undefined} onClose={() => setDiscoveryOpen(false)} />}</DialogPresence>
      <DialogPresence>{converter && !importOpen && <FileConverter initial={converter.source} onClose={() => setConverter(null)} />}</DialogPresence>
      <DialogPresence>{workspaceOpen === "resume" ? (
        <ReadingSheet title="Saved workspaces" onClose={() => setWorkspaceOpen(null)} busy={busy}>
          <p className="sheet-foot">Choose a copy saved in this browser.</p>
          <ul className="resume-list" role="list">
            {localWorkspaces.map(item => <li key={item.id}>
              <button type="button" className="chain-action" disabled={busy} onClick={() => openNamedWorkspace(item.id)}>
                <span><span className="sr-only">Open saved workspace </span><bdi>{item.name}</bdi></span>
                <small>Saved <time dateTime={item.savedAt}>{formatTime(item.savedAt)}</time>{item.expiresAt ? " · Hold " + holdLabel(item) : ""}</small>
              </button>
            </li>)}
          </ul>
          {!localWorkspaces.length && <p role="status">No saved workspaces remain in this browser.</p>}
          {busy ? <p role="status">Opening…</p> : notice && <p role="alert">{notice}</p>}
          <button type="button" className="chain-action" disabled={busy} onClick={manageWorkspaces}>Manage workspaces in Reports</button>
        </ReadingSheet>
      ) : workspaceOpen && <SaveSheet savedName={activeLocal ? workspace.name : ""} sample={sampleContaminated}
        issue={issue} unfinished={workspaceOpen === "draft"} busy={busy} dirty={dirty} message={notice}
        draftTarget={draftTarget}
        onSave={name => activeLocal ? saveCurrentWorkspace() : createNamedWorkspace(name, true)}
        onClose={() => { setWorkspaceOpen(null); setDraftTarget(null); }}
        onManage={manageWorkspaces} />}</DialogPresence>
      <DialogPresence>{jumpOpen && <QuickOpen items={destinations} memory={lastSearch} onRemember={setLastSearch} onChoose={choose} onDismiss={() => setJumpOpen(false)} />}</DialogPresence>

      {starting && !importOpen && <input ref={fileRef} type="file" hidden accept={conversionFileTypes + ",.kbart,.mrc"}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          pendingFocus.current = "import-title";
          setImportOpen(true);
          void handleFile(file);
        }} />}
      <DialogPresence>{importOpen && (
        <dialog ref={importSheet} id="import-panel" className="import-panel" aria-labelledby="import-title" aria-busy={busy} {...importEvents}>
          <div className="panel-heading">
            <div>
              <h2 tabIndex={-1} id="import-title">{converter ? "Convert a file" : deciding ? "Record a decision" : "Review import"}</h2>
              {!converter && <p>{deciding ? review?.filename : "Exchange files up to 5 MiB · *.in-keeping.json up to 32 MiB"}</p>}
            </div>
            {converter ? <button type="button" className="chain-action" onClick={closeImport}>Back to import</button>
              : <button className="icon-button" type="button" disabled={busy} onClick={closeImport} aria-label="Close import panel">×</button>}
          </div>
          {converter && <ConversionForm initial={converter.source} />}
          <div className="import-pages" hidden={Boolean(converter)}>
          <ReviewAnnouncements label="Import review" busy={busy} summary={review?.summary ?? ""} blocked={review?.blocked ?? false} />
          {notice && <p role="status" className="field-help">{notice}</p>}
          <div hidden={deciding}>
            <div className="import-source" {...fileDrag} onDrop={acceptDrop}>
              <label className="choose-file">
                <span>{fileReview ? "Choose another file…" : "Choose a file…"}</span>
                <input type="file" aria-label="Choose library data" aria-describedby="import-formats"
                  accept={conversionFileTypes + ",.kbart,.mrc"} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void handleFile(file); }} disabled={busy} />
              </label>
              <span>{busy ? "Working…" : "or drop a file here"}</span>
              <button className="secondary-button" type="button" onClick={event => resetWorkspace(true, false, event.detail > 0)} disabled={busy}>Sample data</button>
            </div>
            {!convertible && <ConvertButton inReview disabled={busy} />}
            <BatchWorkbench file={batchFile} disabled={busy} onReview={selection => void handleFile(selection, true)} onParsed={setMetrics} />
            <details className="import-formats"><summary id="import-formats">Supported formats</summary><p>MARCXML, MARC mnemonic, Dublin Core, MODS, IN KEEPING JSON, CSL-JSON, JSON-LD, RIS, BibTeX, CSV, and TSV. You can also convert an archival file here. To add it to the workspace, use Archives.</p></details>
            {review && <ImportReviewCard key={`${review.digest}:${review.filename}`} review={review} />}
            {fileReview && conversionOnly && <p role="status" className="field-help">
              <bdi>{fileReview.filename}</bdi> · Earlier {sourceLabel(fileReview)} file. Convert to IN KEEPING JSON before importing to preserve the original IDs.
            </p>}
            {fileReview && "units" in fileReview && <p role="status" className="field-help">
              <bdi>{fileReview.filename}</bdi> · {sourceLabel(fileReview)}. Convert it here or use Archives to add it to the workspace.
            </p>}
            <PreservationDownload key={fileReview?.digest ?? sourcePackage?.name} file={sourcePackage} error={preservationError} />
            <SourcePreservationRecovery />
            {convertible && <div className="edit-actions">
              <ConvertButton inReview review={convertible} disabled={busy} />
              {review && !review.blocked && <button type="button" id="continue-review" disabled={busy} onClick={() => {
                pendingFocus.current = "import-title";
                setDeciding(true);
              }}>Continue</button>}
            </div>}
          </div>
          {review && !review.blocked && review.records.length > 0 && <div hidden={!deciding}>
            <EvidenceDispositionForm source="catalog" key={`${review.digest}:${review.filename}`}
              busy={busy} onSubmit={applyReviewedImport} onBack={() => {
                pendingFocus.current = "continue-review";
                setDeciding(false);
              }} />
          </div>}
          </div>
        </dialog>
      )}</DialogPresence>

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" id="workspace-feedback">{announcement}</div>
      {notice && <div className="notice-bar"><span><span aria-hidden="true">{notice}</span>
        {feedback.applied && dirty && !issue && <button type="button" className="chain-action keep-work"
          disabled={busy} aria-haspopup="dialog" onClick={showWorkspace}>{activeLocal ? "Save changes…" : "Save workspace…"}</button>}
      </span><button type="button" className="icon-button" aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
      {!busy && activeLocalStale && <div className="workspace-stale" role="alert"><strong>Saved version changed</strong><span>Another tab changed or removed the named saved workspace. Saving and outward outputs are blocked; open Reports to reload the saved version or deliberately duplicate this session. The current session remains available for a conflict-recovery backup.</span></div>}

      <main id="main" className="main-area" tabIndex={-1} inert={trail.turning} data-turning={trail.turning || undefined} aria-label={views.find(item => item.id === view)?.label} {...(starting && !importOpen ? fileDrag : {})} onDrop={starting && !importOpen ? acceptDrop : undefined}>
        {listingReady && emptyCopy && !hasDraftChanges && !starting && view !== "reports" && !notice &&
          (canResume || ["services", "records", "incidents"].includes(view)) &&
          <div className="notice-bar resume-copy">
            <span>{canResume ? "This tab opened a blank copy." : "This copy is empty."}</span>
            {canResume ? <button className="chain-action" type="button" onClick={showSaved}>Saved workspaces</button>
              : <button className="chain-action" type="button" disabled={busy} onClick={() => resetWorkspace(true, true)}>Explore sample data</button>}
          </div>}
        {view === "overview" && (
          <Overview key={sessionEpoch} paused={flowPaused} onPause={setFlowPaused} workspace={workspace} findings={findings} state={overview} origin={overviewOrigin}
            onState={(next) => { setOverviewOrigin(""); setOverview(next); }} navigate={navigate} onOpenFinding={openFinding}
            canStart={starting} onDiscovery={() => setDiscoveryOpen(true)} onServices={event => visit("services", event.detail > 0)}
            onSample={() => resetWorkspace(true)} onImport={() => fileRef.current?.click()}
            onResume={canResume ? showSaved : undefined} onEarlier={event => changeView("reports", "workspace-backup-heading", event.detail > 0)} />
        )}
        {view === "records" && (
          <RecordsView onDiscovery={() => setDiscoveryOpen(true)} key={findingVisit} backToQueue={backToQueue}
            incidentActions={selectedRecord && <RelatedIncidents recordId={selectedRecord.id} incidents={workspace.incidents} navigate={navigate} />}
            records={visibleRecords} reasons={catalogReasons}
            allCount={records.length}
            findings={findings}
            selected={selectedRecord}
            selectedId={selectedRecord?.id ?? ""}
            query={query}
            format={format}
            formats={formats}
            outputGate={outputGate}
            onQuery={setQuery}
            onFormat={setFormat}
            selectedFinding={selectedFinding}
            onSelect={(id) => { setSelectedFinding(""); setSelectedRecordId(id); }}
            onRelated={(id, findingId) => {
              if (!confirmDraftDiscard()) return;
              pendingFocus.current = `finding-${findingId}`;
              setSelectedFinding(findingId);
              if (!visibleRecords.some((item) => item.id === id)) { setQuery(""); setFormat("All"); }
              setSelectedRecordId(id);
            }}
            busy={busy}
            onUpdate={(recordId, patch) => runBusy(async () => {
              updateSession(await updateCatalogRecord(workspace, recordId, patch), "Updated this copy only. The library catalog is unchanged.");
            })}
            onCreateIncident={async (finding, turn) => {
              await runBusy(async () => {
                const next = await createIncidentFromFinding(workspace, finding);
                const created = next.incidents.at(-1);
                updateSession(next, "Incident created in this tab.");
                if (created) navigate.incident(created.id, undefined, turn);
              });
            }}
          />
        )}
        {view === "services" && (
          <ServicesView key={registerVisit} entryReader={entryReader}
            area={serviceArea} setArea={setServiceArea} selectedId={serviceId} setSelectedId={setServiceId}
            records={revision.serviceRecords ?? []}
            busy={busy}
            outputGate={outputGate}
            onSave={async (record) => runBusy(async () => updateSession(await upsertServiceRecord(workspace, record), "Service record updated in this tab."))}
            onRemove={async (id) => runBusy(async () => updateSession(await removeServiceRecord(workspace, id), "Service register record removed in a reversible revision."))}
          />
        )}
        {view === "incidents" && (
          <IncidentsView backToQueue={backToQueue} titles={titles}
            incidents={visibleIncidents} reasons={incidentReasons}
            allCount={workspace.incidents.length}
            stage={incidentFilter} onStage={setIncidentFilter}
            query={incidentQuery} onQuery={setIncidentQuery}
            links={workspace.changeLinks ?? []} revisions={workspace.revisions} activeLink={activeLink} navigate={navigate}
            records={records}
            selected={selectedIncident}
            busy={busy}
            onSelect={(id) => { setSelectedIncidentId(id); setActiveLink(""); }}
            onUpdate={(id, patch) => runBusy(async () => {
                updateSession(await updateIncident(workspace, id, patch), "Incident updated in this tab.");
              })}
          />
        )}
        {view === "archives" && (
          <ArchivesView entryReader={entryReader} recordId={archiveRecordId} setRecordId={setArchiveRecordId}
            selectedId={schemaId} setSelectedId={setSchemaId}
            workspace={workspace}
            busy={busy}
            outputGate={outputGate}
            onSaveSchema={async (schema) => runBusy(async () => updateSession(await upsertArchiveSchema(workspace, schema), "Archival schema applied to this tab."))}
            onRemoveSchema={async (id) => runBusy(async () => updateSession(await removeArchiveSchema(workspace, id), "Archival schema removed in a reversible revision."))}
            onSaveUnit={async (unit) => runBusy(async () => updateSession(await upsertArchiveUnit(workspace, unit), "Archival record applied to this tab."))}
            onRemoveUnit={async (id) => runBusy(async () => updateSession(await removeArchiveUnit(workspace, id), "Archival record removed in a reversible revision."))}
            onApplyImport={async (source, disposition) => runBusy(async () => {
              const next = await applyArchiveImport(workspace, source, disposition);
              updateSession(next, next.activeRevisionId === workspace.activeRevisionId
                ? disposition.decision === "withdraw" ? "Withdrawal recorded. No records were imported."
                  : disposition.decision === "reject" ? "Rejection recorded. No records were imported."
                  : "Decision recorded. No records were imported. Check for matching schema or record IDs."
                : "Added the archival schema and records as unverified.");
            })}
          />
        )}
        {view === "changes" && (
          <ChangesView
            key={`${revision.id}:${historyJump.sequence}`}
            initialRevision={historyJump.head === revision.id ? historyJump.id : ""}
            workspace={workspace}
            config={revision.config}
            busy={busy}
            navigate={navigate}
            initialIncident={linkedIncident} onExitLinking={() => setLinkedIncident("")}
            onLink={(choice) => runBusy(async () => {
              updateSession(await linkChange(workspace, choice), "Change linked in this tab.");
            })}
            onUnlink={(link) => runBusy(async () => updateSession(await unlinkChange(workspace, link.id), "Link removed from this working copy. The change and incident history are intact."))}
            onSave={async (config) => {
              await runBusy(async () => {
                const updated = await updateConfig(workspace, config);
                if (document.getElementById("config-title")) pendingFocus.current = "config-title";
                updateSession(updated, "Configuration updated in this tab.");
              });
            }}
            onRollback={async (id) => {
              await runBusy(async () => {
                updateSession(await rollbackTo(workspace, id), "Restored in this tab as a new revision.");
              });
            }}
          />
        )}
        {view === "reports" && (
          <ReportsView
            key={sessionEpoch}
            workspace={workspace}
            navigate={navigate}
            auditState={auditState}
            outputGate={outputGate}
            busy={busy}
            localWorkspaces={localWorkspaces}
            activeLocal={activeLocal}
            dirty={dirty}
            storageStatus={storageStatus}
            storageInspection={storageInspection}
            onCreate={createNamedWorkspace}
            onSave={saveCurrentWorkspace}
            onAcceptContinuity={acceptContinuityBaseline}
            onDownloadContinuityReceipt={downloadContinuityReceipt}
            onCompareContinuityReceipt={compareContinuityReceipt}
            onDownloadContinuityWitness={downloadContinuityWitness}
            onVerifyExternalContinuity={verifyExternalContinuityProof}
            onOpen={openNamedWorkspace}
            onRename={renameNamedWorkspace}
            onDuplicate={duplicateNamedWorkspace}
            onDelete={removeNamedWorkspace}
            onForget={forgetAll}
            onOpenBackup={openBackup}
            onRequestDurable={async () => {
              const granted = await requestDurableStorage();
              setStorageStatus(await getLocalStorageStatus());
              setNotice(granted ? "This browser granted durable storage for local workspaces." : "Durable storage was not granted; downloaded workspace backups remain the recovery boundary.");
            }}
            onNotice={setNotice}
            onReset={() => resetWorkspace(false)}
            onVerify={async () => {
              try {
                await validateWorkspaceSnapshot(workspace);
                setAuditState("valid");
                setNotice("Full workspace structure and internal consistency verified. This does not prove authenticity, authorship, custody, completeness, authority, or trusted time.");
              } catch {
                setAuditState("invalid");
                setNotice("Workspace integrity mismatch detected.");
              }
            }}
            onRefreshStorage={refreshLocalWorkspaces}
          />
        )}
      </main>
    </WorkspaceWindow>
    </WorkingFileContext.Provider>
    </ConverterContext.Provider>
    </DraftGuardContext.Provider>
    </ArtifactFreshnessContext.Provider>
  );
}

const fileDrag = {
  onDragOver(event: React.DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    event.currentTarget.dataset.drop = "true";
  },
  onDragLeave(event: React.DragEvent<HTMLElement>) {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    delete event.currentTarget.dataset.drop;
  },
};

function SaveSheet({ savedName, sample, issue, unfinished, busy, dirty, message, draftTarget, onSave, onManage, onClose }: {
  draftTarget: HTMLElement | null;
  savedName: string; sample: boolean; issue: string; unfinished: boolean; busy: boolean; dirty: boolean;
  message: string; onSave: (name: string) => Promise<boolean | undefined>; onClose: () => void; onManage: React.MouseEventHandler<HTMLButtonElement>;
}) {
  const [name, setName] = useState("");
  const [failed, setFailed] = useState(false);
  useDraftRegistration(Boolean(name), () => setName(""));
  const canSave = !issue && !unfinished && (!savedName || dirty);
  const close = () => { if (!name || confirm("Discard the workspace name you entered?")) onClose(); };
  return <ReadingSheet title={unfinished ? "Finish your edit" : issue ? "Check this workspace" : canSave ? "Save workspace" : "Saved in this browser"}
    onClose={close} busy={busy}>
    {savedName && <strong>{savedName}{sample && " · Sample data"}</strong>}
    {issue && <p role="alert">{issue}</p>}
    {unfinished && <>
      <p id="draft-instructions">{draftTarget instanceof HTMLButtonElement
        ? <>Choose <strong>{draftTarget.textContent}</strong> in the editor, then save the workspace.</>
        : draftTarget?.matches(":invalid, [aria-invalid=true]")
          ? "Return to the field that needs attention. Your other edits are still here."
          : "Finish or cancel the open edit first."} A draft is left out of saves and backups.</p>
      <button type="button" className="chain-action" aria-describedby="draft-instructions" onClick={() => {
        onClose();
        if (draftTarget) requestAnimationFrame(() => revealControl(draftTarget));
      }}>Return to edit</button>
    </>}
    {!unfinished && (!savedName ? <p className="sheet-lead">Closing this tab loses this copy.{!issue && <> After saving, return through <strong>Saved workspaces</strong> in this browser profile.</>}</p>
      : dirty ? <p className="sheet-lead">Closing this tab loses your latest changes. Saving updates the browser copy and clears its previous verification.{!sample && " Check it again for a verified export."}</p>
      : !issue && <p className="sheet-lead">Reopen this copy from <strong>Saved workspaces</strong> in the same browser profile. Other devices need a handoff through Team or a backup file.</p>)}
    {canSave && <form onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setFailed(false);
      if (await onSave(name)) {
        onClose();
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) document.querySelector<HTMLButtonElement>(".save-status")?.focus();
        });
      }
      else setFailed(true);
    }}>
      {!savedName && <>
        <label className="inline-entry"><span>Workspace name</span>
          <InlineInput value={name} onValue={setName} placeholder="Enter a name" maxLength={120} disabled={busy} required
            aria-describedby="name-next" />
        </label>
        <span hidden id="name-next">Then choose Save in this browser. Wait for confirmation before closing this tab.</span>
      </>}
      <button type="submit" disabled={busy || (!savedName && !name.trim())}>{busy ? "Saving…" : savedName ? "Save changes" : "Save in this browser"}</button>
      <p className="sheet-foot" role="status">{busy ? "Keep this tab open while the copy is saved." : "Wait for confirmation before closing this tab."}</p>
    </form>}
    {failed && <p role="alert">{message}</p>}
    {!unfinished && <>
      <p className="sheet-foot">Clearing browser data can erase your work.</p>
      <details className="key-guide save-notes" onToggle={event => {
        if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: "nearest" });
      }}>
        <summary>{sample ? "Sample data and backups" : "About backups"}</summary>
        {sample && <p>Working files from sample data have “sample” in their names. Use them for practice only. Verified exports stay off.</p>}
        <p>For a separate copy, choose Workspace backup in Reports. Backup files are unencrypted. Keep them in a secure place.</p>
      </details>
      <button type="button" className="chain-action" disabled={busy || Boolean(name)} onClick={onManage}>Manage workspaces in Reports</button>
    </>}
  </ReadingSheet>;
}

function Overview({ workspace, findings, navigate, onOpenFinding, state, origin, onState, canStart, onDiscovery, onSample, onImport, onServices, onResume, onEarlier, paused, onPause }: {
  paused: boolean; onPause: (value: boolean) => void;
  canStart: boolean; onDiscovery: () => void; onServices: React.MouseEventHandler<HTMLButtonElement>; onSample: () => void; onImport: () => void; onResume?: () => void; onEarlier: React.MouseEventHandler<HTMLButtonElement>;
  workspace: Workspace; findings: Finding[]; navigate: TriageNavigation;
  onOpenFinding: (finding: Finding, turn: boolean) => void; origin: string; state: OverviewState; onState: (next: OverviewState) => void;
}) {
  const { stage, page } = state;
  const [hasEarlierSlots, setHasEarlierSlots] = useState(false);
  useEffect(() => {
    if (!canStart) return;
    let active = true;
    const check = () => listLegacySlots().then(keys => {
      if (active) setHasEarlierSlots(keys.length > 0);
    }).catch(() => { if (active) setHasEarlierSlots(false); });
    void check();
    const unsubscribe = subscribeLocalWorkspaceChanges(check);
    return () => { active = false; unsubscribe(); };
  }, [canStart]);
  const revealStage = useRef(false);
  useLayoutEffect(() => {
    if (!revealStage.current) return;
    revealStage.current = false;
    if (!stage || canStart || !matchMedia("(max-width: 920px)").matches) return;
    const main = document.getElementById("main");
    const node = document.getElementById(`node-${stage}`);
    const first = document.querySelector("#chain-results .plain-row, #chain-results .queue-empty");
    if (!main || !node || !first) return;
    const visible = main.getBoundingClientRect();
    // Bring the first match into view without losing the stage just tapped.
    const delta = Math.min(node.getBoundingClientRect().top - visible.top - 12, first.getBoundingClientRect().bottom - visible.bottom + 12);
    if (delta > 0) main.scrollBy({ top: delta, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [stage, canStart]);
  const revision = activeRevision(workspace);
  const titles = useMemo(() => new Map(revision.records.map(record => [record.id, record.title])), [revision]);
  const data = useMemo(() => chainDiagnostics(workspace, findings), [workspace, findings]);
  const open = workspace.incidents.filter((incident) => incident.state !== "resolved");
  const rank = { error: 0, warning: 1, notice: 2, high: 0, medium: 1, low: 2 };
  const stageRank = (value?: Stage) => value ? STAGES.indexOf(value) : STAGES.length;
  const issues = stage ? data[stage].findings : findings;
  const incidents = stage ? data[stage].incidents : open;
  const blockers = issues.filter(item => item.severity === "error").length + incidents.filter(item => item.severity === "high").length;
  const initialKind = blockers > 0 && blockers < issues.length + incidents.length ? "blocking" : "all";
  const kind = state.kind === "initial" ? initialKind : state.kind;
  const queue = [
    ...issues.map(item => ({ type: "finding" as const, item, stage: findingStage(item) })),
    ...incidents.map(item => ({ type: "incident" as const, item, stage: incidentStage(item) })),
  ].filter(row => kind === "blocking" ? rank[row.item.severity] === 0 : kind === "all" || kind === row.type)
    .sort((a, b) => rank[a.item.severity] - rank[b.item.severity] || stageRank(a.stage) - stageRank(b.stage));
  const results = paginate(queue, page, 12);
  const scopes = [
    ["all", "All", issues.length + incidents.length],
    ["blocking", "Blocking", blockers],
    ["finding", "Findings", issues.length],
    ["incident", "Incidents", incidents.length],
  ] as const;
  useReadingChange(`${stage}:${kind}:${page}`, ".queue-list, .queue-empty");
  const { panel, rememberPosition } = useQueuePosition(state);
  function updateQueue(next: OverviewState) {
    if (!state.expanded) rememberPosition();
    onState(next);
  }
  function selectStage(next: Stage | null, touch?: boolean) {
    revealStage.current = Boolean(next && touch);
    const keepKind = next && (kind === "finding" ? data[next].findings.length : kind === "incident" && data[next].incidents.length);
    updateQueue({ ...state, stage: next, kind: keepKind ? kind : "all", page: 0 });
    if (matchMedia("(min-width: 921px)").matches) document.getElementById("main")?.scrollTo({ top: 0, behavior: "instant" });
  }
  const chain = (
    <details className={canStart ? "chain-disclosure first-route" : "chain-disclosure"} open={state.expanded}
      onToggle={event => {
        const expanded = event.currentTarget.open;
        // The browser can coalesce a quick open and close into one event.
        // Keep focus in view even if the sticky summary has just unstuck.
        const main = document.getElementById("main");
        if (!expanded && main && event.currentTarget.getBoundingClientRect().top < main.getBoundingClientRect().top) {
          main.scrollTop = 0;
        }
        if (state.expanded !== expanded) onState({ ...state, expanded });
      }}>
      <summary>System chain</summary>
      <SystemChain revision={revision} counts={{ findings: findings.length, errors: findings.filter(f => f.severity === "error").length, incidents: open.length }} paused={paused} onPause={onPause} data={data} selected={stage} welcome={canStart}
        onSelect={selectStage} onChange={(item, turn) => navigate.revision(item.id, undefined, turn)} />
    </details>
  );
  if (canStart) return (
    <section className="first-use" aria-labelledby="overview-title">
      <div className="first-reading">
        <h1 id="overview-title">{onResume ? "Open a workspace" : "Review library records"}</h1>
        <p className="first-intro">{onResume ? "Pick up where you left off in this browser." : "Trace access problems and prepare a staff handoff, even when the catalog is down."}</p>
        {(onResume || hasEarlierSlots) && <div className="first-actions">
          {onResume && <button type="button" onClick={onResume}>Saved workspaces</button>}
          {hasEarlierSlots && <button type="button" className="chain-action" onClick={onEarlier}>Review earlier slots</button>}
        </div>}
        <div className="first-actions">
          <button type="button" className={onResume ? "chain-action" : undefined} onClick={onImport}>Import a file</button>
          <ConvertButton />
          <button type="button" className="chain-action" onClick={onSample}>Explore sample data</button>
        </div>
        {!onResume && <p className="first-hint">Or drop a file here. Save in this browser to return.</p>}
        <p className="first-tasks">For subscriptions or preservation, <span>open <button className="chain-action" type="button" onClick={onServices}>Services</button>.</span></p>
        {chain}
      </div>
    </section>
  );
  return (
    <section className="overview" ref={panel}>
      <a className="skip-link" href="#attention-title" onClick={event => {
        event.preventDefault();
        focusDestination("attention-title");
      }}>Skip to {stage ? STAGE_NAME[stage] + " issues" : "open issues"}</a>
      {chain}
      <section className="overview-grid" id="chain-results" aria-labelledby="attention-title">
        <div className="queue-tools">
          <div className="queue-title">
            <h1 id="attention-title" tabIndex={-1}><span id="overview-title">{stage ? STAGE_NAME[stage] : "Open issues"}</span></h1>
            {!stage && revision.records.length > 0 && <button type="button" className="chain-action discovery-link" aria-haspopup="dialog"
              onClick={event => { event.currentTarget.focus(); onDiscovery(); }}>Public discovery</button>}
            {stage && !state.expanded && <button className="chain-action" type="button" onClick={() => {
              selectStage(null);
              focusDestination("attention-title");
            }}>Clear filter</button>}
          </div>
          <div role="group" aria-label="Filter issues" className="queue-switch" data-kind={kind}>
            {scopes.map(([value, name, total]) =>
              <button className="chain-action" type="button" key={value} data-scope={value} aria-pressed={kind === value}
                onClick={() => updateQueue({ ...state, kind: value, page: 0 })}>
                {name}<span> {total}</span>{value === "incident" && <span className="sr-only"> open</span>}
              </button>)}
          </div>
        </div>
        <span role="status" aria-atomic="true" className="sr-only">
          {stage ? STAGE_NAME[stage] : "All stages"} · {kind === "blocking" && "Blocking issues only · "}{issues.length} of {findings.length} findings · {incidents.length} of {open.length} open incidents · Showing {results.total}
        </span>
        {results.items.length ? <div className="queue-list">
          {results.items.map((row) => {
            const entry = row.item;
            const reference = row.type === "incident" ? row.item.id :
              (row.item.recordId ?? "Workspace") + (row.item.recordIds ? ` + ${row.item.recordIds.length - 1}` : "");
            const recordTitle = entry.recordId && titles.get(entry.recordId);
            const subject = recordTitle ||
              (row.type === "incident" ? row.item.service : reference);
            const status = row.type === "incident" ? row.item.state : row.item.severity;
            return <button className="plain-row" type="button" data-blocked={rank[entry.severity] === 0} key={entry.id} id={`open-${entry.id}`}
              data-returned={origin === `open-${entry.id}`} data-at={row.stage}
              onClick={event => row.type === "incident" ? navigate.incident(entry.id, undefined, event.detail > 0)
                : onOpenFinding(row.item, event.detail > 0)}>
              <span className="row-title">
                <strong>{row.type === "incident" ? row.item.title : row.item.label}</strong>
                <span className="row-subject">{stage ? (row.type === "incident" ? row.item.nextAction : row.item.detail) :
                  recordTitle ? <cite>{recordTitle}</cite> : subject}</span>
                {stage && subject !== reference && <span className="sr-only">{subject}</span>}
                <span className="issue-context">{row.type === "finding" ? <code>{row.item.code}</code> : <>
                  {recordTitle || stage ? row.item.service + " · " : ""}{row.item.state} · Opened <time dateTime={row.item.openedAt}>{formatTime(row.item.openedAt)}</time>
                </>}</span>
              </span>
              <span className="row-meta">
                <span className="sr-only">{row.type === "incident" ? `Incident, ${row.item.severity} priority. ` : "Finding. "}
                  {row.stage ? STAGE_NAME[row.stage] : "Unassigned"}. </span>
                {row.type === "finding" && <span className={stage || kind === "blocking" ? "sr-only" : "row-state"}>{status}</span>}
                {(stage || reference !== subject) && <span className="row-id">{reference}</span>}
              </span>
            </button>;
          })}
          <ListPager pagination={results} onPage={(next) => updateQueue({ ...state, page: next })} />
        </div> : <div className="queue-empty">
          <p>{kind === "blocking" ? "No blocking issues" : kind === "incident" ? "No open incidents" : kind === "finding" ? "No findings" : "No open issues"}{stage ? " at this stage." : "."}</p>
          {kind !== "all" && (issues.length + incidents.length > 0) &&
            <button type="button" className="chain-action" onClick={() => updateQueue({ ...state, kind: "all", page: 0 })}>Show all issues</button>}
        </div>}
      </section>
    </section>
  );
}

function ServicesView({ entryReader, area, setArea, selectedId, setSelectedId, records, busy, outputGate, onSave, onRemove }: {
  entryReader: React.RefObject<RevealEntry | null>;
  area: ServiceArea | "all"; setArea: (area: ServiceArea | "all") => void;
  selectedId: string; setSelectedId: (id: string) => void;
  records: ServiceRecord[]; busy: boolean; outputGate: OutputGate; onSave: (record: ServiceRecord) => Promise<boolean>; onRemove: (id: string) => Promise<boolean> }) {
  const [reading, setReading] = useState(Boolean(selectedId));
  const index = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<ServiceRecord | null>(null);
  const [page, setPage] = useState(0);
  const [outputError, setOutputError] = useState("");
  const verifyFreshness = useArtifactFreshness();
  const { confirmDiscard } = useContext(DraftGuardContext);
  const visible = area === "all" ? records : records.filter((record) => record.area === area);
  const selected = draft ?? visible.find((record) => record.id === selectedId) ?? visible[0] ?? null;
  const requestedPagination = paginate(visible, page);
  const effectivePage = !draft && selected && !requestedPagination.items.some((record) => record.id === selected.id)
    ? pageContaining(visible, (record) => record.id === selected.id)
    : requestedPagination.page;
  const pagination = paginate(visible, effectivePage);
  const selectedDefinition = selected ? serviceDefinition(selected.kind) : null;
  const compact = matchMedia("(max-width: 920px)").matches;
  useReadingChange(selected?.id ?? "", ".service-stage", !compact, "#service-entry-title");
  useReadingChange(reading ? selected?.id ?? "" : "list", ".service-layout", compact,
    "#service-entry-title, .service-row.selected");
  useReadingChange(`${area}:${pagination.page}`, ".service-record-list", !compact || !reading);
  const [savedFocus, setSavedFocus] = useState<{ id: string; property: string | null } | null>(null);
  useImperativeHandle(entryReader, () => id => {
    // An empty ID reveals the current register. Its selected record stays
    // mounted with edits intact. A new record would lose its editor.
    if (draft || (id && selected?.id !== id)) {
      if (!confirmDiscard()) return false;
      setDraft(null);
      if (stage.current) stage.current.scrollTop = 0;
    }
    setSavedFocus(null);
    setReading(Boolean(id));
    return true;
  });
  useLayoutEffect(() => {
    if (!savedFocus || busy) return;
    // Wait for the saved record's form to replace the draft before restoring
    // its disclosure. WebKit needs a layout before it can focus that field.
    const form = stage.current?.querySelector("form");
    const control = savedFocus.property && form?.elements.namedItem(savedFocus.property);
    const target = control instanceof HTMLElement ? control : form?.querySelector("h2");
    const details = target?.closest("details");
    if (details && selected?.id === savedFocus.id) details.open = true;
    const frame = requestAnimationFrame(() => {
      if (selected?.id === savedFocus.id && target?.isConnected) {
        index.current?.querySelector(".service-row.selected")?.scrollIntoView({ block: "nearest" });
        target.focus();
      }
      setSavedFocus(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [savedFocus, busy, selected]);

  function openEditor(resetScroll: boolean, focus?: string) {
    setReading(true);
    const opener = document.activeElement;
    requestAnimationFrame(() => {
      const pane = stage.current;
      if (!pane || (document.activeElement !== opener && document.activeElement !== document.body)) return;
      if (resetScroll) pane.scrollTop = 0;
      if (focus || matchMedia("(max-width: 920px)").matches) {
        pane.querySelector<HTMLElement>(focus ?? "h2")?.focus();
      }
    });
  }

  function returnToList() {
    setDraft(null);
    setReading(false);
    requestAnimationFrame(() => {
      const row = index.current?.querySelector<HTMLButtonElement>(".service-row.selected");
      (row ?? index.current?.querySelector<HTMLButtonElement>(".service-tools button"))?.focus();
    });
  }

  function beginRecord(kind?: string) {
    if (!confirmDiscard()) return;
    const workflow = kind ?? SERVICE_RECORD_DEFINITIONS.find(item => item.area === area)?.kind ?? SERVICE_RECORD_DEFINITIONS[0].kind;
    setDraft(makeServiceRecord(workflow, makeLocalId("SRV")));
    openEditor(true, 'select[name="kind"]');
  }

  async function deliverServiceRegister(format: "service-json" | "service-csv") {
    setOutputError("");
    try {
      if (outputGate.blocked) throw new Error(outputGate.reason);
      await verifyFreshness("authoritative", async (lease) => {
        const text = formatServiceRegister(activeRevision(lease.artifactWorkspace).serviceRecords ?? [], format);
        return makeTextArtifact(serviceFilename("in-keeping", format), text, serviceMime(format));
      });
    } catch (error) {
      setOutputError(error instanceof Error ? error.message : "The service register could not be exported safely.");
    }
  }

  return (
    <section className="services-view" aria-labelledby="services-title">
      <h1 className="sr-only" id="services-title">Services</h1>
      <div className="service-layout" data-reading={reading && selected ? true : undefined}>
        <aside className="service-index" ref={index} aria-label="Service register records">
          <select id="service-register" aria-label="Service register" value={area} disabled={busy} onChange={event => {
            if (!confirmDiscard()) return;
            setDraft(null);
            setArea(event.target.value as ServiceArea | "all");
            setSelectedId("");
            setPage(0);
            setReading(false);
            if (stage.current) stage.current.scrollTop = 0;
            index.current?.querySelector(".service-record-list")?.scrollTo(0, 0);
          }}>
            <option value="all">All registers ({records.length})</option>
            {SERVICE_AREAS.map(item =>
              <option key={item.id} value={item.id} title={item.remit}>{item.label} ({records.filter(record => record.area === item.id).length})</option>)}
          </select>
          <div className="service-record-list" id="reader-list">
            {visible.length ? pagination.items.map((record) => {
              const definition = serviceDefinition(record.kind);
              const active = selected?.id === record.id && !draft;
              return (
                <button key={record.id} type="button" className={active ? "service-row selected" : "service-row"}
                  aria-pressed={active} disabled={busy}
                  onClick={event => {
                    if (!active) {
                      if (!confirmDiscard()) return;
                      setDraft(null);
                      setSelectedId(record.id);
                    }
                    openEditor(!active, entersReader(event) ? "h2" : undefined);
                  }}
                  onKeyDown={event => {
                    if (active && event.key === "ArrowRight" && plainKey(event)) {
                      event.preventDefault();
                      openEditor(false, "h2");
                    }
                  }}>
                  <strong>{record.title}</strong>
                  <small>{definition.label} · {record.state} · <span className={`sensitivity ${record.sensitivity}`}>{record.sensitivity}</span></small>
                </button>
              );
            }) : <Empty label="No records in this register." />}
            <ListPager pagination={pagination} onPage={(nextPage) => {
              if (!confirmDiscard()) return;
              const next = paginate(visible, nextPage);
              setPage(next.page);
              setDraft(null);
              setSelectedId(next.items[0]?.id ?? "");
              setReading(false);
              if (stage.current) stage.current.scrollTop = 0;
              index.current?.querySelector(".service-record-list")?.scrollTo(0, 0);
            }} />
          </div>
          <div className="service-tools">
            <button type="button" className="secondary-button" disabled={busy || Boolean(draft)} onClick={() => beginRecord()}>New record</button>
            <details>
              <summary>Export</summary>
              <div className="service-export-actions">
                <span>All registers · Working copies</span>
                <WorkingAction request={{ kind: "services", format: "service-json" }}>Download JSON</WorkingAction>
                <WorkingAction request={{ kind: "services", format: "service-csv" }}>Download CSV</WorkingAction>
              </div>
              <details className="verified-actions"><summary>Verified exports</summary>
              <div className="service-export-actions">
                <button type="button" className="secondary-button" disabled={outputGate.blocked} aria-describedby={outputGate.blocked || outputError ? "service-output-blocked" : undefined} onClick={() => { void deliverServiceRegister("service-json"); }}>Export JSON</button>
                <button type="button" className="secondary-button" disabled={outputGate.blocked} aria-describedby={outputGate.blocked || outputError ? "service-output-blocked" : undefined} onClick={() => { void deliverServiceRegister("service-csv"); }}>Export CSV</button>
              </div>
              {outputError ? <p id="service-output-blocked" className="field-error" role="alert">{outputError}</p>
                : outputGate.blocked && <p id="service-output-blocked">{outputGate.reason}</p>}
              </details>
            </details>
          </div>
        </aside>
        <ListDivider name="Service" />
        <div className="service-stage" ref={stage}>
          {selected && selectedDefinition ? (
            <ServiceRecordEditor
              key={`${selected.id}-${selected.updatedAt}-${draft ? "draft" : "stored"}`}
              record={selected}
              definition={selectedDefinition}
              busy={busy}
              isNew={Boolean(draft)}
              onChangeKind={beginRecord}
              onReturn={returnToList}
              onSave={async (record) => {
                const focus = document.activeElement;
                const property = focus?.closest(".property-row, .inline-title") ? focus.getAttribute("name") : null;
                if (!await onSave(record)) return;
                const nextArea = area === "all" ? area : record.area;
                const nextRecords = [...records.filter((item) => item.id !== record.id), record]
                  .filter((item) => nextArea === "all" || item.area === nextArea);
                setDraft(null);
                setSelectedId(record.id);
                setArea(nextArea);
                setPage(pageContaining(nextRecords, (item) => item.id === record.id));
                setSavedFocus({ id: record.id, property });
              }}
              onRemove={async (id) => {
                if (await onRemove(id)) {
                  setSelectedId("");
                  returnToList();
                }
              }}
            />
          ) : <div className="service-empty"><h2>New service record</h2><p>Choose New record, then select a workflow.</p><small>Changes here stay in this copy. Your library’s systems are unchanged.</small></div>}
        </div>
      </div>
    </section>
  );
}

function ServiceRecordEditor({ record, definition, busy, isNew, onChangeKind, onReturn, onSave, onRemove }: {
  record: ServiceRecord; definition: ReturnType<typeof serviceDefinition>; busy: boolean; isNew: boolean;
  onChangeKind: (kind: string) => void; onReturn: () => void;
  onSave: (record: ServiceRecord) => Promise<void>; onRemove: (id: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<ServiceRecord>(() => structuredClone(record));
  const [error, setError] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(record);
  const confirmDiscard = useDraftLossGuard(JSON.stringify(draft) !== JSON.stringify(record), () => {
    setDraft(structuredClone(record));
    setError("");
  });
  const canSave = !busy && (isNew || dirty);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    try {
      setError("");
      await onSave(normalizeServiceDraft(draft, definition.fields));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The service record could not be validated.");
    }
  }

  return (
    <form className="service-editor" data-commit onInvalidCapture={revealInvalidField} inert={busy} onSubmit={submit} aria-describedby={error ? "service-editor-error" : undefined}>
      {!isNew && <button type="button" className="return-list chain-action" onClick={onReturn}>‹ Registers</button>}
      <header className="service-editor-heading">
        <div>
          {isNew && <label className="record-kind">
            <span className="sr-only">Record type</span>
            <select name="kind" value={record.kind} disabled={busy} onChange={event => onChangeKind(event.target.value)}>
              {SERVICE_AREAS.map(item => <optgroup key={item.id} label={item.label}>
                {SERVICE_RECORD_DEFINITIONS.filter(definition => definition.area === item.id).map(definition => <option key={definition.kind} value={definition.kind}>{definition.label}</option>)}
              </optgroup>)}
            </select>
          </label>}
          <h2 id="service-entry-title" tabIndex={-1} aria-label={draft.title || "New record"}
            aria-describedby={isNew ? undefined : "list-return-help"} onKeyDown={event => {
              if (event.target !== event.currentTarget || event.key !== "ArrowLeft" || !plainKey(event)) return;
              event.preventDefault();
              if (!isNew || confirmDiscard()) onReturn();
            }}>
            <label className="inline-title" data-edited={draft.title !== record.title || undefined}>
              <span className="sr-only">Record title</span>
              <InlineInput name="title" value={draft.title} placeholder="Add a title" maxLength={500} required onValue={next => setDraft({ ...draft, title: next })} />
            </label>
          </h2>
          {!isNew && <p>{definition.label} · {SERVICE_AREAS.find((item) => item.id === definition.area)?.label} · {record.id}</p>}
        </div>
        <div className="service-commands">
          {!isNew && <button className="chain-action" type="button" onClick={event => {
            const title = event.currentTarget.form?.elements.namedItem("title");
            if (title instanceof HTMLInputElement) {
              title.focus();
              title.setSelectionRange(title.value.length, title.value.length);
            }
          }}>Edit title</button>}
          <label className="service-help"><input type="checkbox" checked={showHelp} onChange={event => setShowHelp(event.target.checked)} />Field help</label>
        </div>
      </header>
      {showHelp && <p className="service-purpose">{definition.purpose} Select a value to edit it. Apply changes in this tab, then save the workspace.</p>}
      <div className="property-group" role="group" aria-label={definition.label}>
        {definition.fields.map(field => <ServiceFieldInput key={field.id} field={field} showHelp={showHelp}
          value={draft.values[field.id]} initial={record.values[field.id]}
          onChange={value => {
            const values = { ...draft.values };
            if (value === undefined) delete values[field.id];
            else values[field.id] = value;
            setDraft({ ...draft, values });
          }} />)}
      </div>
      <details className="more-values" open={isNew || record.sensitivity === "restricted" || undefined}>
        <summary>Ownership and access <small>{draft.ownerRole || "Unassigned"} · {draft.sensitivity}</small></summary>
        <div className="property-group">
          <label className="property-row" data-edited={draft.ownerRole !== record.ownerRole || undefined}>
            <span>Owner role <small id="service-owner-help" className={showHelp ? undefined : "sr-only"}>Prefer a role or unit to a person.</small></span>
            <InlineInput name="ownerRole" aria-label="Owner role" aria-describedby="service-owner-help" value={draft.ownerRole} maxLength={160} onValue={next => setDraft({ ...draft, ownerRole: next })} />
          </label>
          <label className="property-row" data-edited={draft.system !== record.system || undefined}>
            <span>System of record</span>
            <InlineInput name="system" value={draft.system} maxLength={256} onValue={next => setDraft({ ...draft, system: next })} />
          </label>
          <label className="property-row" data-edited={draft.state !== record.state || undefined}>
            <span>Workflow state</span>
            <select name="state" value={draft.state} onChange={event => setDraft({ ...draft, state: event.target.value as ServiceRecord["state"] })}>
              <option value="active">Active</option><option value="review">Review</option><option value="due">Due</option><option value="blocked">Blocked</option><option value="retired">Retired</option>
            </select>
          </label>
          <label className="property-row" data-edited={draft.sensitivity !== record.sensitivity || undefined}>
            <span>Sensitivity <small id="service-sensitivity-help" className={showHelp || draft.sensitivity === "restricted" ? undefined : "sr-only"}>Restricted fields remain local but still require institutional handling.</small></span>
            <select name="sensitivity" aria-label="Sensitivity" aria-describedby="service-sensitivity-help" value={draft.sensitivity} onChange={event => setDraft({ ...draft, sensitivity: event.target.value as ServiceRecord["sensitivity"] })}>
              <option value="public">Public</option><option value="internal">Internal</option><option value="restricted">Restricted</option>
            </select>
          </label>
        </div>
      </details>
      <footer className="service-footer">
        {error && <p id="service-editor-error" className="field-error" role="alert">{error}</p>}
        <div className="edit-actions">
          {isNew ? <button type="button" className="secondary-button" disabled={busy} onClick={() => { if (confirmDiscard()) onReturn(); }}>Cancel</button> : <>
            <button type="button" className="danger-button" disabled={busy} onClick={() => {
              const question = dirty ? "Remove this service record and discard your edits?" : "Remove this service record?";
              if (confirm(question + " The saved record remains recoverable through revision history.")) void onRemove(record.id);
            }}>Remove</button>
            <button type="button" className="secondary-button" disabled={!dirty || busy} onClick={() => confirmDiscard("Revert your edits to this record?")}>Revert</button>
          </>}
          <button type="submit" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={!canSave}>Apply changes</button>
        </div>
      </footer>
    </form>
  );
}

function serviceFieldText(value: ServiceValue | undefined, kind: ServiceFieldDefinition["kind"]) {
  // A local picker has no time zone. Format only the display copy of the UTC instant.
  if (kind === "date-time" && typeof value === "string" && value.endsWith("Z")) {
    const instant = new Date(value);
    return new Date(instant.getTime() - instant.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  }
  return Array.isArray(value) ? value.join("\n") : typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function ServiceFieldInput({ field, value, initial, onChange, showHelp }: {
  field: ServiceFieldDefinition; value: ServiceValue | undefined; initial: ServiceValue | undefined;
  onChange: (value: ServiceValue | undefined) => void; showHelp: boolean;
}) {
  const text = serviceFieldText(value, field.kind);
  const helpId = `service-help-${field.id}`;
  const control = { name: "value." + field.id, "aria-label": field.label, "aria-describedby": helpId };
  const label = <span>{field.label}{field.required && (showHelp || !initial) && <span className="service-required" aria-hidden="true"> *</span>}
    <span id={helpId}>
      {field.repeatable && <small className={showHelp ? undefined : "sr-only"}>One value per line. </small>}
      {field.kind === "date-time" && <small>Local time. </small>}
      <small className={showHelp ? undefined : "sr-only"}>{field.definition}</small>
    </span>
  </span>;
  const row = { className: "property-row", "data-edited": JSON.stringify(value) !== JSON.stringify(initial) || undefined };
  const update = (next: string) => onChange(next === serviceFieldText(initial, field.kind) ? initial : next);
  if (field.kind === "boolean") return <label {...row}>{label}<input type="checkbox" {...control} checked={value === true} onChange={event => onChange(event.target.checked)} /></label>;
  if (field.kind === "controlled-term") return <label {...row}>{label}<select {...control} value={text} required={field.required} onChange={event => update(event.target.value)}><option value="">Choose…</option>{field.vocabulary?.map(item => <option key={item} value={item}>{item}</option>)}</select></label>;
  if (field.kind === "long-text" || field.repeatable) return <label {...row}>{label}<InlineText {...control} value={text} rows={field.kind === "long-text" ? 4 : 3} required={field.required} onValue={update} /></label>;
  const type = field.kind === "integer" || field.kind === "decimal" ? "number" : field.kind === "date" ? "date" : field.kind === "date-time" ? "datetime-local" : field.kind === "uri" ? "url" : "text";
  return <label {...row}>{label}<InlineInput type={type} {...control} step={field.kind === "integer" ? "1" : field.kind === "decimal" ? "any" : undefined} value={text} required={field.required} onValue={update} /></label>;
}

function normalizeServiceDraft(record: ServiceRecord, fields: ServiceFieldDefinition[]): ServiceRecord {
  const values: Record<string, ServiceValue> = {};
  for (const field of fields) {
    const raw = record.values[field.id];
    if (field.kind === "boolean") { values[field.id] = raw === true; continue; }
    const text = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : Array.isArray(raw) ? raw.map(String).join("\n") : "";
    if (!text) continue;
    if (field.repeatable) values[field.id] = text.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
    else if (field.kind === "integer") values[field.id] = Number.parseInt(text, 10);
    else if (field.kind === "decimal") values[field.id] = Number(text);
    else if (field.kind === "date-time") values[field.id] = text.endsWith("Z") ? text : new Date(text).toISOString();
    else values[field.id] = text;
  }
  return { ...record, title: record.title.trim(), ownerRole: record.ownerRole.trim(), system: record.system.trim(), values, updatedAt: new Date().toISOString() };
}

function ArchivesView({ entryReader, recordId, setRecordId, selectedId, setSelectedId, workspace, busy, outputGate, onSaveSchema, onRemoveSchema, onSaveUnit, onRemoveUnit, onApplyImport }: {
  selectedId: string; setSelectedId: (id: string) => void;
  entryReader: React.RefObject<RevealEntry | null>;
  recordId: string; setRecordId: (id: string) => void;
  workspace: Workspace; busy: boolean; outputGate: OutputGate; onSaveSchema: (schema: ArchiveSchema) => Promise<boolean>; onRemoveSchema: (id: string) => Promise<boolean>; onSaveUnit: (unit: ArchiveUnit) => Promise<boolean>; onRemoveUnit: (id: string) => Promise<boolean>; onApplyImport: (source: ArchiveImportReview, disposition: EvidenceDispositionInput) => Promise<boolean> }) {
  const revision = activeRevision(workspace);
  const schemas = revision.archiveSchemas ?? [];
  const units = revision.archiveUnits ?? [];
  const [profile, setProfile] = useState<ArchiveProfile>("dacs");
  const [name, setName] = useState("");
  const [schemaError, setSchemaError] = useState("");
  const [archiveReview, setArchiveReview] = useState<ArchiveImportReview | null>(null);
  const [archiveSourcePackage, setArchiveSourcePackage] = useState<File | null>(null);
  const [archivePreservationError, setArchivePreservationError] = useState("");
  const [archiveImportBusy, setArchiveImportBusy] = useState(false);
  const [importError, setImportError] = useState("");
  const newSchemaDraftId = useDraftRegistration(Boolean(name.trim()) || profile !== "dacs", () => { setName(""); setProfile("dacs"); setSchemaError(""); });
  const { confirmDiscard } = useContext(DraftGuardContext);
  const selected = schemas.find((item) => item.id === selectedId) ?? schemas[0];
  const index = useRef<HTMLElement>(null);
  const schemaUnits = units.filter((item) => item.schemaId === selected?.id);
  const record = schemaUnits.find((item) => item.id === recordId);
  const [panel, setPanel] = useState<"schema" | "record" | "new-schema" | "new-record" | "import">(record ? "record" : "schema");
  const [reading, setReading] = useState(Boolean(record || selectedId));
  const current = !selected && panel !== "import" ? "new-schema" : panel;
  const compact = matchMedia("(max-width: 920px)").matches;
  const entryKey = `${current}:${selected?.id}:${record?.id}`;
  useReadingChange(entryKey, ".schema-stage", !compact, "h2[data-archive-focus]");
  useReadingChange(reading ? entryKey : "list", ".archive-layout", compact,
    "h2[data-archive-focus], .schema-index .selected");
  useReadingChange(archiveReview?.digest ?? "", ".archive-review", Boolean(archiveReview));
  useImperativeHandle(entryReader, () => (id, schema) => {
    if (archiveImportBusy) return false;
    const nextPanel = id ? "record" : "schema";
    const same = current === nextPanel && schema === selected?.id && (!id || record?.id === id);
    if (!same && !confirmDiscard()) return false;
    setReading(true);
    setPanel(nextPanel);
    if (!same && stage.current) stage.current.scrollTop = 0;
    return true;
  });
  const stage = useRef<HTMLDivElement>(null);
  const openPanel = (next: typeof panel, preview = false) => {
    setReading(true);
    setPanel(next);
    // A fast typist may already have selected another property by the first
    // frame. Do not redirect their next keystroke to the first field.
    const opener = document.activeElement;
    requestAnimationFrame(() => {
      const pane = stage.current;
      if (!pane || (document.activeElement !== opener && document.activeElement !== document.body)) return;
      pane.scrollTop = 0;
      if (!preview || matchMedia("(max-width: 920px)").matches) {
        pane.querySelector<HTMLElement>("[data-archive-focus]")?.focus();
      }
    });
  };
  const returnToList = () => {
    setReading(false);
    requestAnimationFrame(() => index.current?.querySelector<HTMLButtonElement>(".selected")?.focus());
  };
  const selectSchema = (id: string, preview = false) => {
    setSelectedId(id);
    setRecordId("");
    openPanel("schema", preview);
  };
  const cancel = () => {
    if (confirmDiscard()) openPanel(record ? "record" : "schema");
  };
  const locked = busy || archiveImportBusy;
  return (
    <section className="archives-view" aria-labelledby="archives-title">
      <h1 className="sr-only" id="archives-title">Archives</h1>
      <div className={selected ? "archive-layout" : "archive-layout is-empty"} data-reading={reading || undefined}>
        {selected && (
          <aside className="schema-index" ref={index} id="reader-list" aria-label="Archival schemas" onKeyDown={(event) => {
            if (event.key === "ArrowRight" && plainKey(event) && event.target instanceof HTMLButtonElement && event.target.matches(".selected")) {
              event.preventDefault();
              openPanel(current);
            }
          }}>
            <div className="section-heading"><h2>Schemas</h2><button type="button" className="secondary-button" disabled={locked || current === "new-schema"} onClick={() => { if (confirmDiscard()) openPanel("new-schema"); }}>New schema</button></div>
            <small className="archive-totals">{schemas.length} {schemas.length === 1 ? "schema" : "schemas"} · {units.length} archival {units.length === 1 ? "record" : "records"}</small>
            <div className="schema-list">
              {schemas.map((schema) => {
                const isSelected = selected.id === schema.id && current === "schema";
                return (
                  <button key={schema.id} type="button" className={isSelected ? "schema-row selected" : "schema-row"} aria-pressed={isSelected} data-current={schema.id === selected.id || undefined} disabled={locked} onClick={event => {
                    if (isSelected) openPanel("schema");
                    else if (confirmDiscard()) selectSchema(schema.id, !entersReader(event));
                  }}>
                    <strong>{schema.name}</strong><small>v{schema.version} · {schema.profile}</small>
                  </button>
                );
              })}
            </div>
            <ArchiveRecords key={selected.id} schema={selected} units={schemaUnits} selectedId={current === "record" ? recordId : ""} busy={locked} creating={current === "new-record"}
              onNew={() => { if (confirmDiscard()) openPanel("new-record"); }}
              onSelect={(id, preview = true) => {
                if (current === "record" && recordId === id) openPanel("record");
                else if (confirmDiscard()) { setRecordId(id); openPanel("record", preview); }
              }} />
            <button type="button" className="secondary-button archive-import-action" disabled={locked || current === "import"} onClick={() => { if (confirmDiscard()) openPanel("import"); }}>Import archive…</button>
          </aside>
        )}
        {selected && <ListDivider name="Archive" />}
        <div className="schema-stage" ref={stage} onKeyDown={(event) => {
          if (event.key === "ArrowLeft" && plainKey(event) && event.target instanceof HTMLHeadingElement && (current === "schema" || current === "record")) {
            event.preventDefault();
            returnToList();
          }
        }}>
          {selected && (current === "schema" || current === "record") && <button type="button" className="chain-action return-list" onClick={returnToList}>‹ Archives</button>}
          {current === "new-schema" && (
            <form className="new-schema" data-commit inert={locked} onSubmit={async (event) => {
              event.preventDefault();
              if (!name.trim() || locked) return;
              let schema: ArchiveSchema;
              try {
                schema = makeArchiveSchema(profile, name, makeLocalId("SCHEMA"));
              } catch (error) {
                setSchemaError(error instanceof Error ? error.message : "Check the schema name.");
                return;
              }
              if (!confirmDiscard("Create this schema and discard other unsaved form changes?", false, newSchemaDraftId)) return;
              if (await onSaveSchema(schema)) {
                setName("");
                setProfile("dacs");
                selectSchema(schema.id);
              }
            }}>
              <h2>New archival schema</h2>
              <p id="schema-name-help">Name the set of fields you’ll reuse. You’ll give each record its own title and reference when you add it.</p>
              <div className="property-group">
                <label className="property-row"><span>Name</span><InlineInput data-archive-focus placeholder="Enter a name" value={name} aria-invalid={Boolean(name && !name.trim()) || undefined} aria-describedby={schemaError ? "archive-schema-error" : "schema-name-help"} onValue={next => { setName(next); setSchemaError(""); }} maxLength={120} required /></label>
                <label className="property-row"><span>Starting fields</span><select value={profile} onChange={(event) => setProfile(event.target.value as ArchiveProfile)}>{ARCHIVE_PROFILES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              </div>
              {schemaError && <p className="field-error" role="alert" id="archive-schema-error">{schemaError}</p>}
              <div className="edit-actions">
                {selected && <button className="secondary-button" type="button" disabled={locked} onClick={cancel}>Cancel</button>}
                <button type="submit" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={locked || !name.trim()}>Create</button>
                {!selected && <button type="button" className="secondary-button archive-import-action" disabled={locked} onClick={() => { if (confirmDiscard()) openPanel("import"); }}>Import archive…</button>}
              </div>
            </form>
          )}
          <div className="archive-import" hidden={current !== "import"}>
            <header className="schema-heading">
              <h2 tabIndex={-1} data-archive-focus={current === "import" || undefined}>Import</h2>
              <button type="button" className="secondary-button" disabled={locked} onClick={cancel}>Done</button>
            </header>
            <p>Review an EAD, ArchivesSpace, AtoM, or schema package file before adding it.</p>
            <label className="file-field archive-file-field">
              <span>Choose archival data</span>
              <input
                type="file"
                accept=".xml,.ead,.csv,.json,application/xml,text/xml,text/csv,application/json"
                disabled={locked}
                aria-describedby={importError ? "archive-import-error" : undefined}
                onChange={async (event) => {
                  const input = event.currentTarget;
                  const file = input.files?.[0];
                  if (!file) return;
                  if (input.closest(".archive-import")?.querySelector("[data-unsaved]") &&
                      !confirm("Discard your unfinished decision and review another file?")) {
                    input.value = "";
                    return;
                  }
                  setImportError("");
                  setArchiveReview(null);
                  setArchiveSourcePackage(null);
                  setArchivePreservationError("");
                  setArchiveImportBusy(true);
                  try {
                    const prepared = await prepareSourceImport(file, "archive");
                    setArchiveReview(prepared.review);
                    setArchiveSourcePackage(prepared.packageFile);
                    setArchivePreservationError(prepared.preservationError);
                  } catch (error) {
                    setImportError(error instanceof Error ? error.message : "The archive could not be reviewed safely.");
                  } finally {
                    setArchiveImportBusy(false);
                    input.value = "";
                  }
                }}
              />
            </label>
            {importError && <p id="archive-import-error" className="field-error" role="alert">{importError}</p>}
            {archiveImportBusy && <p role="status">Reviewing and preserving source…</p>}
            <ConvertButton review={archiveReview && !archiveReview.blocked ? archiveReview : undefined} disabled={locked} />
            <PreservationDownload key={archiveReview?.digest ?? archiveSourcePackage?.name} file={archiveSourcePackage} error={archivePreservationError} />
            {archiveReview && <div className={archiveReview.blocked ? "archive-review blocked" : "archive-review ready"} role={archiveReview.blocked ? "alert" : "status"} aria-atomic="true"><strong>{archiveReview.format}</strong><span>{archiveReview.summary}</span>{!archiveReview.blocked && archiveReview.schema && <EvidenceDispositionForm source="archive" busy={busy} onSubmit={async (disposition, dispositionId) => { if (disposition.decision === "admit-unverified" && !confirmDiscard(undefined, false, dispositionId)) return; if (await onApplyImport(archiveReview, disposition)) { if (disposition.decision === "admit-unverified") selectSchema(archiveReview.schema!.id); setArchiveReview(null); } }} />}</div>}
          </div>
          {selected && current === "schema" && <SchemaEditor key={`${selected.id}-${selected.version}`} schema={selected} units={schemaUnits} busy={locked} outputGate={outputGate}
            onFirstRecord={() => { if (confirmDiscard()) openPanel("new-record"); }} onSave={async (schema) => {
            const saved = await onSaveSchema(schema);
            if (saved) openPanel("schema");
            return saved;
          }} onRemove={async (id) => {
            const removed = await onRemoveSchema(id);
            if (removed) selectSchema("");
            return removed;
          }} />}
          {selected && (current === "record" || current === "new-record") && (
            <ArchiveUnitEditor key={current === "record" ? `${recordId}-${record?.updatedAt}` : `new-${selected.id}`} schema={selected} unit={current === "record" ? record : undefined} units={schemaUnits} allUnits={units} busy={locked} onCancel={cancel}
              onSave={async (unit) => {
                const saved = await onSaveUnit(unit);
                if (saved) { setRecordId(unit.id); openPanel("record"); }
                return saved;
              }}
              onRemove={async (id) => {
                const removed = await onRemoveUnit(id);
                if (removed) selectSchema(selected.id);
                return removed;
              }} />
          )}
        </div>
      </div>
    </section>
  );
}

function SchemaEditor({ schema, units, busy, outputGate, onSave, onRemove, onFirstRecord }: { onFirstRecord: () => void; schema: ArchiveSchema; units: ArchiveUnit[]; busy: boolean; outputGate: OutputGate; onSave: (schema: ArchiveSchema) => Promise<boolean>; onRemove: (id: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState(structuredClone(schema));
  const [customNotes, setCustomNotes] = useState(false);
  const [exchange, setExchange] = useState<ArchiveExchangeFormat>("ead4");
  const [exportError, setExportError] = useState("");
  const verifyFreshness = useArtifactFreshness();
  const exportErrorId = useId().replace(/:/g, "");
  const [fieldKeys, setFieldKeys] = useState(() => schema.fields.map((item) => item.id));
  const fieldList = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const focusAddedField = useRef(false);
  const hasRecords = units.length > 0;
  const dirty = JSON.stringify(draft) !== JSON.stringify(schema);
  const confirmDiscard = useDraftLossGuard(dirty, () => {
    setDraft(structuredClone(schema));
    setFieldKeys(schema.fields.map((item) => item.id));
  });
  // Keep disclosure identity independent of the machine key as the operator edits it.
  useLayoutEffect(() => {
    if (!focusAddedField.current) return;
    focusAddedField.current = false;
    const added = fieldList.current?.lastElementChild;
    if (added instanceof HTMLDetailsElement) {
      added.open = true;
      const key = added.querySelector("input");
      key?.focus();
      key?.select();
    }
  }, [fieldKeys]);
  const setField = (index: number, patch: Partial<ArchiveField>) => setDraft({ ...draft, fields: draft.fields.map((item, position) => position === index ? { ...item, ...patch } : item) });
  const addField = () => {
    let number = draft.fields.length + 1;
    while (draft.fields.some((item) => item.id === `field_${number}`)) number++;
    focusAddedField.current = true;
    setFieldKeys([...fieldKeys, makeLocalId("field")]);
    setDraft({ ...draft, fields: [...draft.fields, { id: `field_${number}`, label: "New field", definition: "Define this archival value.", kind: "text", required: false, repeatable: false, vocabulary: [], mappings: { ead: "", archivesSpace: "", atom: "", ric: "" } }] });
  };
  const removeField = (index: number) => {
    if (!confirm(`Remove “${draft.fields[index].label}” from this draft?`)) return;
    setFieldKeys(fieldKeys.filter((_, position) => position !== index));
    setDraft({ ...draft, fields: draft.fields.filter((_, position) => position !== index) });
    addButton.current?.focus();
  };
  return (
    <article className="schema-editor">
      <header className="schema-heading">
        <h2 id="archive-entry-title" tabIndex={-1} data-archive-focus aria-describedby="list-return-help">{schema.name}</h2>
        <small>Version {schema.version}</small>
      </header>
      {!units.length && <button type="button" className="chain-action first-archive-record" disabled={busy || dirty} onClick={onFirstRecord}>Add first record</button>}
      <details className="archive-exchange">
        <summary>Export schema and records</summary>
        <small>{schema.id}</small>
        <div className="archive-export-group">
          <div className="archive-export">
            <label><span>Format</span><select value={exchange} onChange={(event) => { setExchange(event.target.value as ArchiveExchangeFormat); setCustomNotes(false); setExportError(""); }}>{ARCHIVE_EXCHANGE_FORMATS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <WorkingAction key={schema.id + exchange + customNotes} request={{ kind: "archive", format: exchange, id: schema.id, customNotes }}>Download working copy</WorkingAction>
          </div>
          {exchange.startsWith("ead") && hasCustomEadValues(units) && <CustomNoteChoice value={customNotes} onChange={setCustomNotes} />}
          <p className="copy-note">{customNotes ? "Applies to this working copy only. Keep the schema package for typed values." : archiveFormatNote(exchange)}</p>
          <details className="verified-actions"><summary>Verified export</summary>
            <button
              className="secondary-button"
              type="button"
              disabled={busy || outputGate.blocked}
              aria-describedby={exportError ? exportErrorId : outputGate.blocked ? `${exportErrorId}-blocked` : undefined}
              onClick={async () => {
                setExportError("");
                try {
                  if (outputGate.blocked) throw new Error(outputGate.reason);
                  await verifyFreshness("authoritative", async (lease) => {
                    const artifactRevision = activeRevision(lease.artifactWorkspace);
                    const artifactSchema = (artifactRevision.archiveSchemas ?? []).find((item) => item.id === schema.id);
                    if (!artifactSchema) throw new Error("The selected archival schema is not present in the verified saved generation.");
                    const artifactUnits = (artifactRevision.archiveUnits ?? []).filter((item) => item.schemaId === artifactSchema.id);
                    const text = formatArchive(artifactSchema, artifactUnits, exchange);
                    return makeTextArtifact(archiveFilename(artifactSchema, exchange), text, archiveMime(exchange));
                  });
                } catch (error) {
                  setExportError(error instanceof Error ? error.message : "The archive could not be exported safely.");
                }
              }}
            >Export</button>
            {outputGate.blocked && <p id={`${exportErrorId}-blocked`} className="field-error">{outputGate.reason}</p>}
            {exportError && <p id={exportErrorId} className="field-error" role="alert">{exportError}</p>}
          </details>
        </div>
      </details>
      <form className="schema-definition" data-commit inert={busy} onInvalidCapture={revealInvalidField} onSubmit={(event) => {
        event.preventDefault();
        if (!dirty || busy) return;
        void onSave({ ...draft, recordType: draft.recordType ?? "description", fields: draft.fields.map((item) => ({ ...item, vocabulary: parseOneValuePerLine(item.vocabulary.join("\n")) })), version: schema.version + 1, updatedAt: new Date().toISOString() });
      }}>
        <div className="property-group">
          <label className="property-row"><span>Schema name</span><InlineInput value={draft.name} onValue={next => setDraft({ ...draft, name: next })} maxLength={120} required /></label>
          <label className="property-row"><span>Standards basis</span><select disabled={hasRecords} value={draft.profile} onChange={(event) => setDraft({ ...draft, profile: event.target.value as ArchiveProfile })}>{ARCHIVE_PROFILES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label className="property-row"><span>Record type</span><select disabled={hasRecords} value={draft.recordType ?? "description"} onChange={(event) => setDraft({ ...draft, recordType: event.target.value as ArchiveRecordType })}>{ARCHIVE_RECORD_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
          <label className="property-row"><span>Purpose</span><InlineText value={draft.description} onValue={next => setDraft({ ...draft, description: next })} rows={2} maxLength={1000} /></label>
        </div>
        <div className="schema-field-head"><h3>Fields <small>{draft.fields.length}</small></h3><button className="secondary-button" type="button" ref={addButton} disabled={busy || hasRecords} onClick={addField}>Add field</button></div>
        {hasRecords && <p className="field-help">This schema has records. To change its structure, create a new schema and migrate the records.</p>}
        <div className="schema-fields" ref={fieldList}>
          {draft.fields.map((item, index) => (
            <details key={fieldKeys[index]} className="schema-field">
              <summary><span>{item.label || item.id}</span><small>{item.label && item.id !== item.label && <><code>{item.id}</code> · </>}{item.kind}{item.repeatable ? " · many" : ""}{item.required ? " · required" : ""}</small></summary>
              <div className="schema-field-body">
                <div className="property-group">
                  <label className="property-row"><span>Machine key</span><InlineInput readOnly={hasRecords} value={item.id} onValue={next => setField(index, { id: next })} maxLength={128} required /></label>
                  <label className="property-row"><span>Visible label</span><InlineInput value={item.label} onValue={next => setField(index, { label: next })} maxLength={120} required /></label>
                  <label className="property-row"><span>Definition</span><InlineText value={item.definition} onValue={next => setField(index, { definition: next })} rows={2} maxLength={500} required /></label>
                  <label className="property-row"><span>Data type</span><select disabled={hasRecords} value={item.kind} onChange={(event) => setField(index, { kind: event.target.value as ArchiveField["kind"] })}>{ARCHIVE_FIELD_KINDS.map((kind) => <option key={kind}>{kind}</option>)}</select></label>
                  <label className="property-row"><span>Vocabulary · one term per line</span><InlineText value={item.vocabulary.join("\n")} onValue={next => setField(index, { vocabulary: parseOneValuePerLineDraft(next) })} rows={2} /></label>
                </div>
                <fieldset disabled={hasRecords}><legend>Cardinality</legend><label><input type="checkbox" checked={item.required} onChange={(event) => setField(index, { required: event.target.checked })} /> Required</label><label><input type="checkbox" checked={item.repeatable} onChange={(event) => setField(index, { repeatable: event.target.checked })} /> Repeatable</label></fieldset>
                <details className="mapping-fields">
                  <summary>Crosswalk references</summary>
                  <div className="property-group">
                    <label className="property-row"><span>EAD element</span><InlineInput value={item.mappings.ead} onValue={next => setField(index, { mappings: { ...item.mappings, ead: next } })} /></label>
                    <label className="property-row"><span>ArchivesSpace column</span><InlineInput value={item.mappings.archivesSpace} onValue={next => setField(index, { mappings: { ...item.mappings, archivesSpace: next } })} /></label>
                    <label className="property-row"><span>AtoM column</span><InlineInput value={item.mappings.atom} onValue={next => setField(index, { mappings: { ...item.mappings, atom: next } })} /></label>
                    <label className="property-row"><span>RiC property</span><InlineInput value={item.mappings.ric} onValue={next => setField(index, { mappings: { ...item.mappings, ric: next } })} /></label>
                  </div>
                </details>
                <button className="text-button" type="button" disabled={busy || hasRecords || draft.fields.length === 1 || (item.id === "title" && (draft.recordType ?? "description") === "description")} onClick={() => removeField(index)}>Remove field</button>
              </div>
            </details>
          ))}
        </div>
        <div className="edit-actions">
          <button className="text-button" type="button" disabled={busy || units.length > 0 || dirty} title={units.length ? "Remove the records in this schema first." : undefined} onClick={() => { if (confirm(`Remove the schema “${schema.name}”?`)) void onRemove(schema.id); }}>Remove</button>
          <button className="secondary-button" type="button" disabled={!dirty || busy} onClick={() => confirmDiscard("Revert changes to this schema?")}>Revert</button>
          <button type="submit" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={busy || !dirty}>Apply version {schema.version + 1}</button>
        </div>
      </form>
    </article>
  );
}

function revealInvalidField(event: FormEvent<HTMLFormElement>) {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
  if (!field.closest("details:not([open])")) return;

  // WebKit otherwise tries to focus a field before its disclosure has a layout.
  event.preventDefault();
  for (let section = field.closest("details"); section; section = section.parentElement?.closest("details") ?? null) {
    section.open = true;
  }
  if (event.currentTarget.querySelector("input:invalid, textarea:invalid, select:invalid") === field) {
    requestAnimationFrame(() => {
      if (!field.isConnected || field.closest("details:not([open])") || field.validity.valid) return;
      field.focus();
      field.reportValidity();
    });
  }
}

function ArchiveRecords({ schema, units, selectedId, busy, creating, onNew, onSelect }: {
  schema: ArchiveSchema; units: ArchiveUnit[]; selectedId: string; busy: boolean; creating: boolean;
  onNew: () => void; onSelect: (id: string, preview?: boolean) => void;
}) {
  const ordered = useMemo(() => orderArchiveUnits(units), [units]);
  const page = selectedId ? pageContaining(ordered, (item) => item.unit.id === selectedId) : 0;
  const pagination = paginate(ordered, page);
  const descriptive = (schema.recordType ?? "description") === "description";
  const activeRow = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    activeRow.current?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);
  return (
    <section className="archive-records" aria-labelledby="archive-records-title">
      <div className="section-heading"><h3 id="archive-records-title">Records</h3><button className="secondary-button" type="button" disabled={busy || creating} onClick={onNew}>New record</button></div>
      <div className={ordered.length ? "archive-record-layout" : "archive-record-layout is-empty"}>
        <div className="archive-tree" role="group" aria-label={descriptive ? "Archival record hierarchy" : `${schema.recordType} records`}>
          {ordered.length ? pagination.items.map(({ unit, depth }) => {
            const isSelected = selectedId === unit.id;
            return (
              <button type="button" key={unit.id} ref={isSelected ? activeRow : undefined} disabled={busy}
                className={`${isSelected ? "archive-unit selected" : "archive-unit"} archive-depth-${descriptive ? Math.min(depth, 12) : 0}`}
                aria-pressed={isSelected} onClick={event => onSelect(unit.id, !entersReader(event))}>
                <span><strong>{displayArchiveRecordLabel(unit, schema)}</strong><small>{[displayArchiveValue(unit.values.reference_code), unit.id, descriptive ? unit.level : schema.recordType].filter(Boolean).join(" · ")}</small></span>
              </button>
            );
          }) : <p>No archival records.</p>}
          <ListPager pagination={pagination} onPage={(nextPage) => {
            const first = paginate(ordered, nextPage).items[0];
            if (first && !busy) onSelect(first.unit.id);
          }} />
        </div>
      </div>
    </section>
  );
}

function ArchiveUnitEditor({ schema, unit, units, allUnits, busy, onCancel, onSave, onRemove }: { schema: ArchiveSchema; unit?: ArchiveUnit; units: ArchiveUnit[]; allUnits: ArchiveUnit[]; busy: boolean; onCancel: () => void; onSave: (unit: ArchiveUnit) => Promise<boolean>; onRemove: (id: string) => Promise<boolean> }) {
  const descriptive = (schema.recordType ?? "description") === "description";
  const initialLevel = unit?.level ?? (descriptive ? "collection" : "other");
  const [id, setId] = useState(unit?.id ?? "");
  const [parentId, setParentId] = useState(unit?.parentId ?? "");
  const [level, setLevel] = useState<ArchiveUnit["level"]>(initialLevel);
  const [values, setValues] = useState<Record<string, ArchiveValue>>(structuredClone(unit?.values ?? {}));
  const [published, setPublished] = useState(unit?.published === true);
  const [language, setLanguage] = useState(unit?.language ?? "en");
  const [parentQuery, setParentQuery] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const parentResultsId = useId().replace(/:/g, "");
  const focusAssignedId = useRef(false);
  useLayoutEffect(() => {
    if (!focusAssignedId.current) return;
    focusAssignedId.current = false;
    document.getElementById("archive-record-id")?.focus();
  }, [id]);
  const duplicate = !unit && allUnits.some((item) => item.id === id);
  const spacedId = !unit && /\s/.test(id);
  const hasReference = schema.fields.some(field => field.id === "reference_code");
  const idHelp = unit ? undefined : duplicate ? "duplicate-record-id" : "archive-id-help";
  const parentUnits = useMemo(() => {
    return units.filter(item => item.id !== unit?.id);
  }, [unit?.id, units]);
  const searchParents = useMemo(() => prepareSearch(parentUnits.map(item => ({
    kind: "archive", id: item.id, label: archiveSearchLabel(item, schema), hint: item.id,
    fields: { reference: [archiveReference(item)] },
  }))), [schema, parentUnits]);
  const matchingParents = useMemo(() => parentQuery.trim() ? inSearchOrder(parentUnits, searchParents(parentQuery)) : parentUnits,
    [parentUnits, searchParents, parentQuery]);
  const selectedParent = units.find((item) => item.id === parentId && item.id !== unit?.id);
  const shownParents = selectedParent && !matchingParents.slice(0, 100).some((item) => item.id === selectedParent.id)
    ? [selectedParent, ...matchingParents.filter((item) => item.id !== selectedParent.id).slice(0, 99)]
    : matchingParents.slice(0, 100);
  const dirty = id !== (unit?.id ?? "")
    || parentId !== (unit?.parentId ?? "")
    || level !== initialLevel
    || JSON.stringify(values) !== JSON.stringify(unit?.values ?? {})
    || published !== (unit?.published === true)
    || language !== (unit?.language ?? "en");
  const confirmDiscard = useDraftLossGuard(dirty, () => {
    setId(unit?.id ?? "");
    setParentId(unit?.parentId ?? "");
    setLevel(initialLevel);
    setValues(structuredClone(unit?.values ?? {}));
    setPublished(unit?.published === true);
    setLanguage(unit?.language ?? "en");
    setParentQuery("");
  });
  const changeValue = (field: ArchiveField, raw: string | boolean) => {
    let value: ArchiveValue = raw;
    if (field.repeatable && typeof raw === "string") {
      value = parseOneValuePerLineDraft(raw);
    } else if ((field.kind === "integer" || field.kind === "decimal") && typeof raw === "string") value = raw === "" ? "" : Number(raw);
    const next = { ...values };
    if (raw === "" && unit?.values[field.id] === undefined) delete next[field.id];
    else next[field.id] = value;
    setValues(next);
  };
  const primary = (field: ArchiveField) => field.required || field.id === "title" || unit?.values[field.id] !== undefined;
  const more = schema.fields.filter((field) => !primary(field));
  const renderValue = (field: ArchiveField) => <ArchiveValueField key={field.id} field={field} showHelp={showHelp} value={values[field.id]} onChange={(value) => changeValue(field, value)} />;
  return (
    <form className="archive-unit-editor" data-commit inert={busy} onInvalidCapture={revealInvalidField} onSubmit={(event) => {
      event.preventDefault();
      if (busy || duplicate || spacedId || (unit && !dirty)) return;
      const now = new Date().toISOString();
      void onSave({ id, schemaId: schema.id, schemaVersion: schema.version, parentId: descriptive ? parentId || null : null, level: descriptive ? level : "other", values: normalizeArchiveEditorValues(schema, values), published, language, createdAt: unit?.createdAt ?? now, updatedAt: now });
    }}>
      <header className="schema-heading">
        <div>
          <h2 id="archive-entry-title" tabIndex={-1} data-archive-focus={unit ? true : undefined} aria-describedby={unit ? "list-return-help" : undefined}>{unit ? <><span className="sr-only">Edit record </span>{displayArchiveRecordLabel(unit, schema)}</> : "New record"}</h2>
          <small>Schema · {schema.name}</small>
        </div>
        <label className="archive-help"><input type="checkbox" checked={showHelp} onChange={(event) => setShowHelp(event.target.checked)} />Field help</label>
      </header>
      <div className="property-group">
        <div className="property-row archive-identity">
          <span><label htmlFor="archive-record-id">Record ID</label>{!unit && " · required"}</span>
          <div>
            <InlineInput id="archive-record-id" data-archive-focus={unit ? undefined : true} aria-invalid={duplicate || spacedId}
              aria-describedby={idHelp} value={id} onValue={setId} maxLength={128} placeholder="ID without spaces" required disabled={Boolean(unit)} />
            {!unit && !id && <button className="chain-action" type="button" onClick={() => {
              focusAssignedId.current = true;
              setId(makeLocalId("ARC"));
            }}>Assign ID</button>}
          </div>
        </div>
        {!unit && !duplicate && <p key={spacedId ? "error" : "help"} className={spacedId ? "field-error" : showHelp ? "field-help" : "sr-only"} id="archive-id-help" role={spacedId ? "alert" : undefined}>
          Use a unique record ID without spaces.{!id && " Choose Assign ID to generate one."}{hasReference && " Put the collection’s reference in Reference code."}
        </p>}
        {duplicate && <p role="alert" className="field-error" id="duplicate-record-id">This ID is already in use. Choose a different record ID.</p>}
        {descriptive ? <label className="property-row"><span>Level</span><select value={level} onChange={(event) => setLevel(event.target.value as ArchiveUnit["level"])}>{ARCHIVE_LEVELS.map((item) => <option key={item}>{item}</option>)}</select></label>
          : <div className="property-row"><span>Record type</span><strong>{schema.recordType}</strong></div>}
        {schema.fields.filter(primary).map(renderValue)}
      </div>
      {descriptive && units.length > (unit ? 1 : 0) && (
        <details className="archive-parent">
          <summary>Parent record <small>{selectedParent ? displayArchiveRecordLabel(selectedParent, schema) : "None"}</small></summary>
          <div className="property-group">
            <label className="property-row"><span>Find parent</span><input type="search" value={parentQuery} onChange={(event) => setParentQuery(event.target.value)} onKeyDown={event => filterKey(event, () => setParentQuery(""))} aria-controls={parentResultsId} placeholder="ID or title" /></label>
            <label className="property-row"><span>Parent</span><select id={parentResultsId} value={parentId} onChange={(event) => setParentId(event.target.value)}><option value="">None</option>{shownParents.map((item) => <option key={item.id} value={item.id}>{item.id} · {displayArchiveRecordLabel(item, schema)}</option>)}</select></label>
            <small role="status" aria-live="polite">{matchingParents.length > 100 ? `Showing 100 of ${matchingParents.length} matches.` : `${matchingParents.length} ${matchingParents.length === 1 ? "match" : "matches"}.`}</small>
          </div>
        </details>
      )}
      {more.length > 0 && (
        <details>
          <summary>More fields <small>{more.length}</small></summary>
          <div className="property-group">{more.map(renderValue)}</div>
        </details>
      )}
      <details>
        <summary>Language and publication <small>{language} · {published ? "Published" : "Private"}</small></summary>
        <div className="property-group">
          <label className="property-row"><span>Description language <small>· <span id="archive-language-help">BCP 47<span className="sr-only"> language tag, such as en or fr-CA.</span></span></small></span><InlineInput aria-label="Description language" aria-describedby="archive-language-help" value={language} onValue={next => setLanguage(next)} pattern="[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*" maxLength={64} required /></label>
          <label className="property-row"><span>Published<small id="archive-published-help">Off by default. Exported records remain private or draft.</small></span><input aria-label="Published" aria-describedby="archive-published-help" type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} /></label>
        </div>
      </details>
      <div className="edit-actions">
        {unit && <button className="text-button" type="button" disabled={busy || dirty || allUnits.some((item) => item.parentId === unit.id)} onClick={() => { if (confirm(`Remove archival record “${displayArchiveRecordLabel(unit, schema)}”?`)) void onRemove(unit.id); }}>Remove</button>}
        {!unit && <button className="secondary-button" type="button" disabled={busy} onClick={onCancel}>Cancel</button>}
        {unit && <button className="secondary-button" type="button" disabled={!dirty || busy} onClick={() => confirmDiscard("Revert changes to this record?")}>Revert</button>}
        <button type="submit" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={busy || duplicate || spacedId || Boolean(unit && !dirty)}>{unit ? "Apply changes" : "Add record"}</button>
      </div>
    </form>
  );
}

function ArchiveValueField({ field, value, showHelp, onChange }: { field: ArchiveField; showHelp: boolean; value: ArchiveValue | undefined; onChange: (value: string | boolean) => void }) {
  const helpId = `archive-help-${field.id}`;
  const control = { "aria-label": field.label, "aria-describedby": helpId };
  const label = <span>{field.label}{field.required && <span aria-hidden="true"> · required</span>}
    <small id={helpId} className={showHelp ? undefined : "sr-only"}>
      {field.definition}{field.repeatable && (field.kind === "boolean" ? " Enter true or false, one per line." : " One value per line.")}
    </small>
  </span>;
  if (field.kind === "boolean" && !field.repeatable) {
    // A required answer can be false. An unchecked box cannot distinguish
    // that choice from a question the archivist has not answered yet.
    return <label className="property-row archive-value">{label}
      {field.required
        ? <select {...control} required value={value === undefined ? "" : String(value)}
            onChange={event => onChange(event.target.value === "" ? "" : event.target.value === "true")}>
            <option value="">Choose…</option><option value="true">Yes</option><option value="false">No</option>
          </select>
        : <input {...control} type="checkbox" checked={Boolean(value)} onChange={event => onChange(event.target.checked)} />}
    </label>;
  }
  const text = Array.isArray(value) ? value.join("\n") : value === undefined ? "" : String(value);
  const common = { ...control, value: text, required: field.required };
  const numeric = field.kind === "integer" || field.kind === "decimal";
  return <label className="property-row archive-value">{label}
    {field.kind === "controlled-term" && field.vocabulary.length && !field.repeatable
      ? <select {...common} onChange={event => onChange(event.target.value)}>
          <option value="">Select</option>{field.vocabulary.map(item => <option key={item}>{item}</option>)}
        </select>
      : field.kind === "long-text" || field.repeatable
        ? <InlineText {...common} onValue={onChange} rows={field.kind === "long-text" ? 4 : 2}
            placeholder={field.repeatable ? field.kind === "boolean" ? "true or false · one per line" : "One value per line" : undefined} />
        : <InlineInput {...common} onValue={onChange}
            type={numeric ? "number" : field.kind === "uri" ? "url" : field.kind === "date" ? "date" : "text"}
            step={field.kind === "decimal" ? "any" : undefined}
            placeholder={field.kind === "date-time" ? "2026-08-20T12:00:00.000Z" : field.kind === "checksum" ? "sha256:…" : undefined} />}
  </label>;
}

function orderArchiveUnits(units: ArchiveUnit[]): { unit: ArchiveUnit; depth: number }[] {
  const children = new Map<string | null, ArchiveUnit[]>();
  for (const unit of units) {
    const siblings = children.get(unit.parentId);
    if (siblings) siblings.push(unit);
    else children.set(unit.parentId, [unit]);
  }
  const ordered: { unit: ArchiveUnit; depth: number }[] = [];
  const visited = new Set<string>();
  const stack = (children.get(null) ?? []).slice().reverse().map((unit) => ({ unit, depth: 0 }));
  while (stack.length) {
    const entry = stack.pop()!;
    if (visited.has(entry.unit.id)) continue;
    visited.add(entry.unit.id); ordered.push(entry);
    const nested = children.get(entry.unit.id) ?? [];
    for (let index = nested.length - 1; index >= 0; index -= 1) stack.push({ unit: nested[index], depth: Math.min(entry.depth + 1, 32) });
  }
  for (const unit of units) if (!visited.has(unit.id)) ordered.push({ unit, depth: 0 });
  return ordered;
}
function displayArchiveValue(value: ArchiveValue | undefined): string { return Array.isArray(value) ? value.join("; ") : value === undefined ? "" : String(value); }
function archiveLabelField(schema: ArchiveSchema) {
  return schema.fields.find((field) => ["title", "name", "authorized_form", "identifier"].includes(field.id));
}
function archiveSearchLabel(unit: ArchiveUnit, schema: ArchiveSchema): string {
  // The editor's fallback text field may contain notes in a custom schema.
  const field = archiveLabelField(schema);
  const value = field && displayArchiveValue(unit.values[field.id]);
  return value && searchableIdentifier(value, field.kind === "uri") ? value : unit.id;
}
function displayArchiveRecordLabel(unit: ArchiveUnit, schema: ArchiveSchema): string {
  const preferred = archiveLabelField(schema) ?? schema.fields.find((field) => field.kind === "text" || field.kind === "identifier");
  return displayArchiveValue(preferred ? unit.values[preferred.id] : undefined) || unit.id;
}
function makeLocalId(prefix: string): string { return `${prefix}-${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`; }

function enterInspector(event: React.MouseEvent<HTMLButtonElement>, heading: "record-detail-title" | "incident-detail-title") {
  if (!entersReader(event) && !matchMedia("(max-width: 920px)").matches) return;
  const opener = document.activeElement;
  requestAnimationFrame(() => {
    if (document.activeElement === opener || document.activeElement === document.body) focusDestination(heading);
  });
}

function ReaderControls({ name }: { name: "Records" | "Incidents" }) {
  return <>
    <button type="button" className="chain-action return-list" onClick={event => {
      const split = event.currentTarget.closest<HTMLElement>(".split-view");
      if (!split) return;
      showInspector(split, false);
      const main = document.getElementById("main");
      if (main) main.scrollTop = 0;
      const row = split.querySelector<HTMLButtonElement>(".record-row.selected");
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }}>‹ {name}</button>
    <ListDivider name={name} />
  </>;
}

function RecordsView({ onDiscovery, backToQueue, busy, incidentActions, reasons,
  records,
  allCount,
  findings,
  selected,
  selectedId,
  selectedFinding,
  query,
  format,
  formats,
  onRelated,
  outputGate,
  onQuery,
  onFormat,
  onSelect,
  onUpdate,
  onCreateIncident,
}: {
  onDiscovery: () => void;
  backToQueue: React.ReactNode;
  incidentActions: React.ReactNode;
  reasons: ReturnType<typeof explanations>;
  busy: boolean;
  records: CatalogRecord[];
  allCount: number;
  findings: ReturnType<typeof checkRecords>;
  selected?: CatalogRecord;
  selectedId: string;
  selectedFinding: string;
  query: string;
  format: string;
  formats: string[];
  onRelated: (id: string, findingId: string) => void;
  outputGate: OutputGate;
  onQuery: (value: string) => void;
  onFormat: (value: string) => void;
  onSelect: (id: string) => void;
  onUpdate: (recordId: string, patch: CatalogRecordPatch) => Promise<boolean>;
  onCreateIncident: (finding: ReturnType<typeof checkRecords>[number], turn: boolean) => Promise<void>;
}) {
  const [page, setPage] = useState(() => pageContaining(records, (record) => record.id === selectedId));
  const { confirmDiscard } = useContext(DraftGuardContext);
  const requestedPagination = paginate(records, page);
  const effectivePage = selectedId && !requestedPagination.items.some((record) => record.id === selectedId)
    ? pageContaining(records, (record) => record.id === selectedId)
    : requestedPagination.page;
  const pagination = paginate(records, effectivePage);
  const repeatedTitles = useMemo(() => {
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const { title } of records) {
      if (seen.has(title)) repeated.add(title);
      seen.add(title);
    }
    return repeated;
  }, [records]);
  useReadingChange(selected?.id ?? "", ".records-view .inspector");
  useReadingChange(`${format}:${pagination.page}`, ".records-view .record-list");
  const selectedFindings = findings.filter((finding) => selected && affectedIds(finding).includes(selected.id));
  return (
    <section aria-labelledby="records-title" className="case-view records-view">
      <h1 className="sr-only" id="records-title">Records</h1>
      <div className={records.length ? "split-view" : "split-view is-empty"}>
        <div className="record-browser" id="reader-list">
          {backToQueue}
          <div className="filter-bar">
            <ListSearch label="Find a record" placeholder="Find a record" value={query} onValue={next => {
              if (confirmDiscard()) { setPage(0); onQuery(next); }
            }} />
            <label><span>Format</span><select value={format} onChange={(event) => { if (!confirmDiscard()) return; setPage(0); onFormat(event.target.value); }}>{formats.map((item) => <option key={item}>{item}</option>)}</select></label>
          </div>
          <div className="record-list" role="group" aria-label="Record results">
            {records.length === 0 ? <Empty label="No matching records." /> : pagination.items.map((record) => {
              const recordFindings = findings.filter((finding) => affectedIds(finding).includes(record.id));
              return (
                <button className={record.id === selectedId ? "record-row selected" : "record-row"} type="button" key={record.id} onClick={event => {
                  if (record.id !== selectedId) {
                    if (!confirmDiscard()) return;
                    onSelect(record.id);
                  }
                  enterInspector(event, "record-detail-title");
                }} aria-pressed={record.id === selectedId}>
                  <span><strong><MatchText value={record.title || "Untitled record"} query={query} /></strong><small><MatchText value={record.id} query={query} /> · <ResultContext
                    text={[record.creators.join(", ") || "No creator", (repeatedTitles.has(record.title) || record.suppressed || query.trim()) && catalogContext(record)].filter(Boolean).join(" · ")}
                    reason={reasons.get(record.id)} query={query} extra={record.format} /></small></span>
                  <span><small>{record.format}</small>{recordFindings.length > 0 && <b className="finding-count">
                    {recordFindings.length}<span className="sr-only">{recordFindings.length === 1 ? " finding" : " findings"}</span>
                  </b>}</span>
                </button>
              );
            })}
            <ListPager pagination={pagination} onPage={(nextPage) => { if (!confirmDiscard()) return; const next = paginate(records, nextPage); setPage(next.page); if (next.items[0]) onSelect(next.items[0].id); }} />
          </div>
          <div className="count-label catalog-count">
            <span role="status">{records.length} of {allCount}</span>
            <button type="button" className="chain-action discovery-link" id="discovery-command" aria-haspopup="dialog"
              onClick={event => { event.currentTarget.focus(); onDiscovery(); }}>Public discovery</button>
          </div>
        </div>
        <ReaderControls name="Records" />
        {selected ? <RecordInspector incidentActions={incidentActions} busy={busy} selectedFinding={selectedFinding} onRelated={onRelated} key={selected.id} record={selected} findings={selectedFindings} outputGate={outputGate} onCreateIncident={onCreateIncident} onUpdate={onUpdate} /> : <aside className="inspector"><Empty label="Select a record." /></aside>}
      </div>
    </section>
  );
}

function InspectorSections({ label, editLabel, command, editor, sections, recordTitle }: {
  label: string;
  editLabel: string;
  command?: React.ReactNode;
  recordTitle?: string;
  editor: (close: () => void, editing: boolean, open: () => void) => React.ReactNode;
  sections: { id?: string; name: string; content: React.ReactNode | ((openField: (selector: string) => void, editing: boolean) => React.ReactNode) }[];
}) {
  const [active, setActive] = useState("");
  const [field, openField] = useState<string | null>(null);
  const editing = field !== null;
  const current = sections.find(section => (section.id ?? section.name) === active) ?? sections[0];
  useReadingChange(current.id ?? current.name, ".inspector-content");
  const edit = useRef<HTMLButtonElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const restore = useRef<string | null>(null);
  const title = useRef<HTMLButtonElement>(null);
  const fromTitle = useRef(false);
  function open() { openField("input,select,textarea"); }
  useLayoutEffect(() => {
    if (editing) {
      restore.current = field;
      // A click in a timeline value already put its caret in the right place.
      if (container.current?.querySelector("form")?.contains(document.activeElement)) return;
      container.current?.querySelector<HTMLElement>(field)?.focus({ preventScroll: true });
    } else if (restore.current) {
      // The original action is remounted after editing. After a correction
      // it may be gone because the underlying finding was resolved.
      const action = container.current?.querySelector<HTMLButtonElement>(`[data-edit-field="${restore.current}"]`);
      (fromTitle.current ? title.current : action ?? edit.current)?.focus({ preventScroll: true });
      restore.current = null;
      fromTitle.current = false;
    } else return;
    container.current?.closest(".inspector")?.scrollTo({ top: 0, behavior: "instant" });
    document.activeElement?.scrollIntoView({ block: "nearest" });
  }, [editing, field]);

  return <>
    {recordTitle && !editing && <h2 id="record-detail-title" tabIndex={-1} aria-label={recordTitle} aria-describedby="record-context list-return-help">
      <button type="button" className="chain-action editable-text" ref={title} aria-label={`Edit title, ${recordTitle}`}
        onClick={() => { fromTitle.current = true; open(); }}>{recordTitle}</button>
    </h2>}
    <div className="inspector-body" ref={container}>
      {(!recordTitle || !editing) && <div className="inspector-tools">
        {command}
        {!editing && <button type="button" ref={edit} className="secondary-button" onClick={open}>{editLabel}</button>}
      </div>}
      {(!recordTitle || !editing) && <div className="inspector-sections" role="group" aria-label={label}>
        {sections.map(section => <button type="button" className="chain-action" key={section.id ?? section.name}
          aria-pressed={current === section} onClick={() => setActive(section.id ?? section.name)}>{section.name}</button>)}
      </div>}
      {(editing || (!recordTitle && current === sections[0])) && editor(() => openField(null), editing, open)}
      {(!recordTitle || !editing) &&
        <section className="inspector-content" key={current.id ?? current.name} aria-label={current.name}>
          {typeof current.content === "function" ? current.content(openField, editing) : current.content}
        </section>}
    </div>
  </>;
}

function RelatedIncidents({ recordId, incidents, navigate }: { recordId: string; incidents: Incident[]; navigate: TriageNavigation }) {
  const related = incidents.filter(item => item.recordId === recordId);
  if (!related.length) return null;
  const link = (item: Incident) => <button type="button" className="chain-action related-case" key={item.id}
    onClick={event => navigate.incident(item.id, undefined, event.detail > 0)} title={item.title} aria-label={`Incident ${item.id} · ${item.title} · ${item.state}`}>
    {related.length === 1 ? `Incident ${item.id}` : `${item.id} · ${item.title}`}{item.state === "resolved" && " · resolved"}
  </button>;
  return related.length === 1 ? link(related[0])
    : <details className="related-cases"><summary>Incidents ({related.length})</summary>{related.map(link)}</details>;
}

function RecordInspector({ incidentActions, busy, record, findings, outputGate, onCreateIncident, onUpdate, onRelated, selectedFinding }: { incidentActions: React.ReactNode; busy: boolean; selectedFinding: string; onRelated: (id: string, findingId: string) => void; record: CatalogRecord; findings: ReturnType<typeof checkRecords>; outputGate: OutputGate; onCreateIncident: (finding: ReturnType<typeof checkRecords>[number], turn: boolean) => Promise<void>; onUpdate: (recordId: string, patch: CatalogRecordPatch) => Promise<boolean> }) {
  const [exchangeFormat, setExchangeFormat] = useState<ExchangeFormat>("dublin-core");
  const [outputError, setOutputError] = useState("");
  const verifyFreshness = useArtifactFreshness();
  const { confirmDiscard } = useContext(DraftGuardContext);
  const [layout, setLayout] = useState<CatalogLayout>("current");
  const formatted = useMemo(() => {
    try { return { text: formatRecords([record], exchangeFormat, layout) }; }
    catch (cause) { return { error: cause instanceof Error ? cause.message : "Choose a different format." }; }
  }, [record, exchangeFormat, layout]);
  const primary = findings.find(finding => finding.id === selectedFinding);
  const other = findings.filter(finding => finding !== primary);
  function showFinding(finding: Finding, openField: (selector: string) => void) {
    return (
      <div className="finding-item" key={finding.id} id={`finding-${finding.id}`} tabIndex={-1}
        role="group" aria-label={finding.label} aria-describedby={`severity-${finding.id} record-context list-return-help`}>
        <div>
          <div className="finding-label">
            <strong>{finding.label}</strong>
            <code className="finding-code">{finding.code}</code>
            <span id={`severity-${finding.id}`} data-level={finding.severity}>{finding.severity}</span>
          </div>
          {finding.code === "SUPPRESSION_LEAK" ? <>
            <small>To hide this copy, clear “Publicly visible” and keep “Suppressed” selected.</small>
            <button className="chain-action" type="button" data-edit-field="#access-visibility" onClick={() => openField("#access-visibility")}>Edit visibility</button>
          </> : <small>{finding.detail}</small>}
          {finding.recordIds && <RelatedRecords ids={finding.recordIds} issue={finding.label} current={record.id}
            onChoose={(id) => onRelated(id, finding.id)} />}
          <button className="chain-action" type="button" aria-label={`Create incident for ${finding.label} · ${record.id}`}
            onClick={event => { if (confirmDiscard()) void onCreateIncident({ ...finding, recordId: record.id }, event.detail > 0); }}>Create incident</button>
        </div>
      </div>
    );
  }
  async function deliverRecord() {
    setOutputError("");
    try {
      if (outputGate.blocked) throw new Error(outputGate.reason);
      await verifyFreshness("authoritative", async (lease) => {
        const artifactRecord = activeRevision(lease.artifactWorkspace).records.find((item) => item.id === record.id);
        if (!artifactRecord) throw new Error("The selected catalog record is not present in the verified saved generation.");
        const text = formatRecords([artifactRecord], exchangeFormat, layout);
        return makeTextArtifact(exchangeFilename(artifactRecord.id, exchangeFormat, layout), text, exchangeMime(exchangeFormat));
      });
    } catch (error) {
      setOutputError(error instanceof Error ? error.message : "The catalog record could not be exported safely.");
    }
  }
  return (
    <aside className="inspector" aria-label={`Record ${record.id}, ${record.title || "Untitled record"}`}>
      <div className="case-kicker" id="record-context"><span>{record.id}{catalogContext(record) && ` · ${catalogContext(record)}`}</span><span>{record.format}{!findings.length && " · No findings"}</span></div>
      <InspectorSections command={incidentActions} label="Record sections" recordTitle={record.title || "Untitled record"} editLabel="Edit record"
        editor={close => <RecordCorrection record={record} busy={busy} onUpdate={onUpdate} onClose={close} />}
        sections={[
          ...findings.length ? [{ name: "Findings", content: (openField: (selector: string) => void) => <section className="inspector-section">
              <h3>{primary ? "Selected finding" : "Findings for this record"}</h3>
              {primary ? <>
                {showFinding(primary, openField)}
                {other.length > 0 && <details key={primary.id} className="case-disclosure">
                  <summary>Other findings on this record ({other.length})</summary>
                  {other.map(finding => showFinding(finding, openField))}
                </details>}
              </> : findings.map(finding => showFinding(finding, openField))}
          </section> }] : [],
          { name: "Comparison", content: <RecordComparison record={record} /> },
          { name: "Export", content: <>
              <div className="record-tools">
                <label><span>Output format</span>
                  <select value={exchangeFormat} onChange={event => { setExchangeFormat(event.target.value as ExchangeFormat); setLayout("current"); setOutputError(""); }}>
                    {EXCHANGE_FORMATS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                  </select>
                </label>
                <WorkingAction key={record.id + exchangeFormat + layout} disabled={Boolean(formatted.error)}
                  request={{ kind: "record", record, format: exchangeFormat, preview: formatted.text, layout }}>Download working copy</WorkingAction>
              </div>
              {exchangeFormat === "laclab-json" && <LegacyJsonChoice value={layout} onChange={setLayout} />}
              <p className="copy-note">{catalogFormatNote([record], exchangeFormat, layout)}</p>
              {formatted.error ? <p className="field-error" role="alert">{formatted.error}</p> :
                <details className="format-preview"><summary>Formatted record</summary>
                  <pre tabIndex={0} role="region" aria-label={`${exchangeFormat} formatted record`}>{formatted.text}</pre>
                </details>}
              <details className="verified-actions"><summary>Verified export</summary>
                <button className="secondary-button" type="button" disabled={outputGate.blocked} aria-describedby={outputGate.blocked || outputError ? "record-output-blocked" : undefined} aria-label={`Download record ${record.id} as ${EXCHANGE_FORMATS.find((item) => item.value === exchangeFormat)?.label ?? exchangeFormat}`} onClick={() => { void deliverRecord(); }}>Download</button>
                {(outputGate.blocked || outputError) && <p id="record-output-blocked" className="field-error" role={outputError ? "alert" : undefined}>{outputError || outputGate.reason}</p>}
              </details>
          </> },
        ]} />
    </aside>
  );
}

function RelatedRecords({ ids, issue, current, onChoose }: { ids: string[]; issue: string; current: string; onChoose: (id: string) => void }) {
  const index = ids.indexOf(current);
  const next = ids[(index + 1) % ids.length];
  return <div className="related-records">
    <span>{current} · {index + 1} of {ids.length} affected records</span>
    <button type="button" className="chain-action" aria-label={`Inspect ${next} · ${issue}`} onClick={() => onChoose(next)}>Inspect {next}</button>
  </div>;
}

function RecordCorrection({ record, busy, onUpdate, onClose }: { busy: boolean; onClose: () => void; record: CatalogRecord; onUpdate: (recordId: string, patch: CatalogRecordPatch) => Promise<boolean> }) {
  const baseline = { title: record.title, creators: record.creators.join("\n"), contributors: record.contributors?.join("\n") ?? "", format: record.format, availability: record.availability, edition: record.edition, location: record.location, links: record.links.join("\n"), requestable: record.requestable, publicVisible: record.publicVisible, suppressed: record.suppressed };
  const [draft, setDraft] = useState(baseline);
  useDraftLossGuard(JSON.stringify(draft) !== JSON.stringify(baseline), () => setDraft(baseline));
  const list = (value: string) => value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  const changed = JSON.stringify(draft) !== JSON.stringify(baseline);
  const conflict = draft.publicVisible && draft.suppressed;
  return <form className="correction-form" data-commit onInvalidCapture={revealInvalidField} aria-label="Record correction"
    onKeyDown={event => {
      if (event.key === "Escape" && plainKey(event) && !busy && (!changed || confirm("Discard this correction?"))) onClose();
    }}
    onSubmit={async event => {
      event.preventDefault();
      if (!changed || busy || conflict) return;
      if (await onUpdate(record.id, { ...draft, creators: list(draft.creators), contributors: list(draft.contributors), links: list(draft.links) })) onClose();
    }}>
    <h2 id="record-detail-title" tabIndex={-1} aria-label={`Editing ${record.title || "untitled record"}`} aria-describedby="list-return-help">
      <label className="inline-title"><span className="sr-only">Title</span>
        <InlineInput value={draft.title} onValue={next => setDraft({ ...draft, title: next })} disabled={busy} maxLength={1024} required />
      </label>
    </h2>
    <fieldset disabled={busy} className="editor-fields">
      <legend className="sr-only">Description</legend>
      <div className="property-group">
        <label className="property-row"><span>Creators<small>One per line</small></span><InlineText value={draft.creators} onValue={next => setDraft({ ...draft, creators: next })} rows={2} /></label>
        <label className="property-row"><span>Resource type</span><select value={draft.format} onChange={(event) => setDraft({ ...draft, format: event.target.value as CatalogRecord["format"] })}>{RECORD_FORMATS.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="property-row"><span>Availability</span><select value={draft.availability} onChange={(event) => setDraft({ ...draft, availability: event.target.value as CatalogRecord["availability"] })}><option>Available</option><option>Online</option><option>Unavailable</option><option>Check availability</option></select></label>
        <label className="property-row"><span>Location</span><InlineInput value={draft.location} onValue={next => setDraft({ ...draft, location: next })} maxLength={512} /></label>
        <div className="property-row" role="group" aria-labelledby="access-state">
          <span id="access-state">Access</span>
          <div className="access-checks">
            <label><input type="checkbox" checked={draft.requestable} onChange={(event) => setDraft({ ...draft, requestable: event.target.checked })} /> Requestable</label>
            <label><input type="checkbox" id="access-visibility" aria-invalid={conflict || undefined} aria-describedby={conflict ? "access-warning" : undefined} checked={draft.publicVisible} onChange={(event) => setDraft({ ...draft, publicVisible: event.target.checked })} /> Publicly visible</label>
            <label><input type="checkbox" checked={draft.suppressed} onChange={(event) => setDraft({ ...draft, suppressed: event.target.checked })} /> Suppressed</label>
            {conflict && <p id="access-warning" role="status">This record is suppressed. Clear “Publicly visible” to keep it out of discovery.</p>}
          </div>
        </div>
      </div>
      <details className="more-values">
        <summary>Contributors, edition and links</summary>
        <div className="property-group">
          <label className="property-row"><span>Contributors<small>One per line</small></span><InlineText value={draft.contributors} onValue={next => setDraft({ ...draft, contributors: next })} rows={2} /></label>
          <label className="property-row"><span>Edition</span><InlineInput value={draft.edition} onValue={next => setDraft({ ...draft, edition: next })} maxLength={512} /></label>
          <label className="property-row"><span>Access URLs<small>One per line</small></span><InlineText value={draft.links} onValue={next => setDraft({ ...draft, links: next })} rows={2} /></label>
        </div>
      </details>
    </fieldset>
    <div className="edit-actions">
      {conflict ? <button className="chain-action" type="button"
        onClick={() => document.getElementById("access-visibility")?.focus()}>Review access settings</button> :
        <small>Applies to this tab.</small>}
      <button className="secondary-button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
      <button type="submit" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={!changed || busy || conflict} aria-describedby={conflict ? "access-warning" : undefined}>Apply changes</button>
    </div>
  </form>;
}

function IncidentUpdateForm({ incident, busy, onUpdate, onClose, editing, open }: { editing: boolean; open: () => void; onClose: () => void; incident: Incident; busy: boolean; onUpdate: (id: string, patch: Partial<Pick<Incident, "state" | "ownerRole" | "nextAction">> & { note?: string }) => Promise<boolean> }) {
  const baseline = { state: incident.state, ownerRole: incident.ownerRole, nextAction: incident.nextAction, note: "" };
  const [draft, setDraft] = useState(baseline);
  const resolving = incident.state !== "resolved" && draft.state === "resolved";
  useDraftLossGuard(JSON.stringify(draft) !== JSON.stringify(baseline), () => setDraft(baseline));
  function cancel() {
    setDraft(baseline);
    onClose();
  }
  return (
    <form className={editing ? "note-form" : "incident-values"} data-commit aria-label="Incident update"
      onClick={event => { if (!editing && event.target instanceof HTMLElement && event.target.matches("input,textarea")) open(); }}
      onInput={() => { if (!editing) open(); }}
      onKeyDown={event => {
        if (editing && event.key === "Escape" && plainKey(event) && !busy &&
            (JSON.stringify(draft) === JSON.stringify(baseline) || confirm("Discard this incident update?"))) cancel();
      }} onSubmit={async (event) => {
      event.preventDefault();
      const patch = { state: draft.state, ownerRole: draft.ownerRole, nextAction: draft.nextAction, ...(draft.note.trim() ? { note: draft.note } : {}) };
      if (!busy && await onUpdate(incident.id, patch)) onClose();
    }}>
      <div className="property-group">
        <label className="property-row"><span>{draft.state === "resolved" ? "Closure criterion" : "Next action"}</span><InlineText value={draft.nextAction} maxLength={500} rows={2} required disabled={busy} onValue={next => setDraft({ ...draft, nextAction: next })} /></label>
        <label className="property-row">
          <span>Owner role {resolving && <small id="resolution-owner-help">Required for resolution.</small>}</span>
          <InlineInput aria-label="Owner role" aria-describedby={resolving ? "resolution-owner-help" : undefined}
            value={draft.ownerRole} maxLength={100} required disabled={busy} onValue={next => setDraft({ ...draft, ownerRole: next })} />
        </label>
        {editing && <label className="property-row"><span>Status</span>
          <select value={draft.state} disabled={busy} aria-describedby={resolving ? "incident-note-label resolution-note-help" : undefined}
            onChange={event => setDraft({ ...draft, state: event.target.value as Incident["state"] })}>
            <option value="open">Open</option><option value="investigating">Investigating</option><option value="monitoring">Monitoring</option><option value="resolved">Resolved</option>
          </select>
        </label>}
        {editing && <label className="property-row">
          <span><span id="incident-note-label">{resolving ? "Resolution evidence" : "Add note"}</span>
            {resolving && <small id="resolution-note-help">Required in the same update that resolves the incident.</small>}
          </span>
          <InlineText id="handoff-note" aria-labelledby="incident-note-label" aria-describedby={resolving ? "resolution-note-help" : undefined}
            placeholder="Add a note…" value={draft.note} onValue={next => setDraft({ ...draft, note: next })} maxLength={2000} rows={3} required={resolving} disabled={busy} />
        </label>}
      </div>
      {editing && <div className="edit-actions">
        <button className="secondary-button" type="button" disabled={busy} onClick={cancel}>Cancel</button>
        <button type="submit" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={busy || JSON.stringify(draft) === JSON.stringify(baseline)}>Apply update</button>
      </div>}
    </form>
  );
}

function IncidentsView({ backToQueue, titles, incidents, reasons, allCount, records, selected, busy, onSelect, onUpdate, stage, onStage, query, onQuery, links, revisions, activeLink, navigate }: {
  backToQueue: React.ReactNode;
  titles: Map<string, string>;
  reasons: ReturnType<typeof explanations>;
  stage: string; onStage: (value: string) => void; query: string; onQuery: (value: string) => void; allCount: number;
  links: ChangeLink[]; revisions: Revision[]; activeLink: string; navigate: TriageNavigation;
  incidents: Incident[]; records: CatalogRecord[]; selected?: Incident; busy: boolean; onSelect: (id: string) => void; onUpdate: (id: string, patch: Partial<Pick<Incident, "state" | "ownerRole" | "nextAction">> & { note?: string }) => Promise<boolean> }) {
  const catalogItem = selected?.recordId ? records.find(record => record.id === selected.recordId) : undefined;
  const [page, setPage] = useState(() => pageContaining(incidents, (incident) => incident.id === selected?.id));
  const { confirmDiscard } = useContext(DraftGuardContext);
  const requestedPagination = paginate(incidents, page);
  const effectivePage = selected && !requestedPagination.items.some((incident) => incident.id === selected.id)
    ? pageContaining(incidents, (incident) => incident.id === selected.id)
    : requestedPagination.page;
  const pagination = paginate(incidents, effectivePage);
  useReadingChange(selected?.id ?? "", ".incident-view .inspector");
  useReadingChange(`${stage}:${pagination.page}`, ".incident-view .record-list");
  return (
    <section aria-labelledby="incidents-title" className="case-view incident-view">
      <h1 className="sr-only" id="incidents-title">Incidents</h1>
      <div className={incidents.length ? "split-view" : "split-view is-empty"}>
        <div className="record-browser" id="reader-list">
          {backToQueue}
          <div className="filter-bar">
            <ListSearch label="Find an incident" placeholder="Incident, catalog title or ID" value={query} onValue={next => {
              if (confirmDiscard()) { setPage(0); onQuery(next); }
            }} />
            <label><span>System stage</span><select value={stage} onChange={(event) => {
              if (confirmDiscard()) { setPage(0); onStage(event.target.value); }
            }}><option value="">All stages</option>{STAGES.map((item) => <option key={item} value={item}>{STAGE_NAME[item]}</option>)}<option value="unassigned">Unassigned</option></select></label>
          </div>
          <div className="record-list" role="group" aria-label="Incident results">
            {incidents.length === 0 ? <Empty label={allCount ? "No matching incidents." : "No incidents."} /> : pagination.items.map((incident) => <button className={selected?.id === incident.id ? "record-row selected" : "record-row"} type="button" key={incident.id} onClick={event => {
              if (selected?.id !== incident.id && confirmDiscard()) onSelect(incident.id);
              else if (selected?.id !== incident.id) return;
              enterInspector(event, "incident-detail-title");
            }} aria-pressed={selected?.id === incident.id}><span><strong><MatchText value={incident.title} query={query} /></strong>
              <small><MatchText value={incident.id} query={query} /> · <bdi><ResultContext
                text={[incident.service, incident.recordId && titles.get(incident.recordId)].filter(Boolean).join(" · ")}
                reason={reasons.get(incident.id)} query={query} extra={incident.state} /></bdi></small></span><span className={`state-label ${incident.state}`}>{incident.state}</span></button>)}
            <ListPager pagination={pagination} onPage={(nextPage) => { if (!confirmDiscard()) return; const next = paginate(incidents, nextPage); setPage(next.page); if (next.items[0]) onSelect(next.items[0].id); }} />
          </div>
          <span className="count-label" role="status">{incidents.length} of {allCount} · All states</span>
        </div>
        <ReaderControls name="Incidents" />
        {selected ? (
          <aside key={selected.id} className="inspector" aria-labelledby="incident-detail-title">
            <div className="case-kicker" id="incident-context"><p className="eyebrow">{selected.id} · {selected.service}</p>
              <span>{incidentStage(selected) ? STAGE_NAME[incidentStage(selected)!] : "Stage unassigned"}</span></div>
            <span hidden id="incident-time">Last recorded in this copy {formatTime(selected.updatedAt)}. No live check.</span>
            <h2 tabIndex={-1} id="incident-detail-title" aria-describedby="incident-context incident-time list-return-help">{selected.title}</h2>
            {catalogItem && <button className="chain-action case-source" type="button" onClick={event => navigate.record(catalogItem.id, event.detail > 0)}>
              <bdi>{catalogItem.title || catalogItem.id}</bdi><span className="sr-only"> · Open record {catalogItem.id}</span>
            </button>}
            <InspectorSections label="Incident sections" editLabel="Update incident"
              command={<button type="button" className="secondary-button" onClick={event => navigate.revision("", selected.id, event.detail > 0)}>Link a change</button>}
              editor={(close, editing, open) => <IncidentUpdateForm key={`${selected.id}:${selected.updatedAt}`} incident={selected} busy={busy} onUpdate={onUpdate} onClose={close} editing={editing} open={open} />}
              sections={[
                { name: "Timeline", content: <>
                  <IncidentTrail incident={selected} links={links} revisions={revisions} initialLink={activeLink} navigate={navigate} />
                </> },
                { name: "Evidence", content: <>
                  {catalogItem && selected.evidence.length > 0 &&
                    <ul className="intake-evidence">{selected.evidence.map((line, index) => <li key={index}>{line}</li>)}</ul>}
                  {catalogItem
                    ? <RecordComparison record={catalogItem} />
                    : <RecordBlocks input={selected.evidence.map((value, index) => ({ code: `observation_${index + 1}`, name: "Observed condition", value, definition: "A condition recorded when the incident was opened." }))} output={[{ code: "incident_state", name: "Current state", value: selected.state, definition: "The current service-desk state for this incident." }, { code: "next_action", name: selected.state === "resolved" ? "Closure criterion" : "Required output", value: selected.nextAction, definition: selected.state === "resolved" ? "The criterion recorded for resolving this incident; consult the closure note for the evidence checked." : "The verifiable result required before this incident can advance." }]} inputMeta="Incident intake" outputMeta="Operational record" />}
                </> },
                { id: "notes", name: `Notes (${selected.notes.length})`, content: (openField, editing) => <>
                  {!editing && <button type="button" className="chain-action" data-edit-field="#handoff-note" onClick={() => openField("#handoff-note")}>Add note</button>}
                  {selected.notes.length > 0 && <ul className="compact-list">{selected.notes.map((item, index) => <li key={index}>{item}</li>)}</ul>}
                  <WorkingAction request={{ kind: "document", document: "vendor-escalation", incident: selected.id }}>Download escalation note</WorkingAction>
                </> },
              ]} />
          </aside>
        ) : <aside className="inspector"><Empty label="Select an incident." /></aside>}
      </div>
    </section>
  );
}

function RecordComparison({ record }: { record: CatalogRecord }) {
  const input = record.source.elements?.length ? record.source.elements : Object.entries(record.source.trace).map(([code, value]) => ({ code, name: "Source element", value: value || "Not supplied", definition: "A retained source value used during normalization." }));
  const metadata = record.metadata;
  const output: RecordElement[] = [
    { code: "record_id", name: "Record identifier", value: record.id, definition: "The stable identifier exposed by the normalized record." },
    { code: "title", name: "Title", value: record.title || "Not supplied", definition: "The title displayed and indexed in discovery." },
    { code: "creators", name: "Creators", value: record.creators.join("; ") || "Not supplied", definition: "People or organizations indexed as responsible for the resource." },
    { code: "contributors", name: "Contributors", value: record.contributors?.join("; ") || "", definition: "Additional people or organizations associated with the resource." },
    { code: "display_year", name: "Display year", value: record.year, definition: "The conservative display year derived from supplied date evidence." },
    { code: "resource_type", name: "Resource type", value: record.format, definition: "The normalized type used for display and filtering." },
    { code: "identifiers", name: "Identifiers", value: record.identifiers.map((item) => `${item.scheme}: ${item.value}`).join("; ") || "None", definition: "Stable identifiers available for matching and linking." },
    { code: "availability", name: "Availability", value: record.availability, definition: "The user-facing availability statement." },
    { code: "edition", name: "Edition", value: record.edition, definition: "The edition or version statement retained by the canonical record." },
    { code: "location", name: "Location", value: record.location, definition: "The shelving, repository, service, or online location associated with access." },
    { code: "requestable", name: "Requestable", value: record.requestable ? "Yes" : "No", definition: "Whether the current fulfillment rules permit a request." },
    { code: "public_visible", name: "Public visibility", value: record.publicVisible ? "Yes" : "No", definition: "Whether the canonical record is marked as eligible for public discovery." },
    { code: "suppressed", name: "Suppressed", value: record.suppressed ? "Yes" : "No", definition: "Whether an explicit suppression rule withholds the record." },
    { code: "access_links", name: "Access links", value: record.links.join("; ") || "None", definition: "Validated HTTPS locations exposed for access." },
    { code: "issued", name: "Issued date", value: metadata?.issued || "", definition: "An EDTF-compatible publication or release date when supplied." },
    { code: "created", name: "Created date", value: metadata?.created || "", definition: "The resource creation date retained from the source." },
    { code: "modified", name: "Modified date", value: metadata?.modified || "", definition: "The resource or description modification date retained from the source." },
    { code: "publisher", name: "Publisher", value: metadata?.publisher || "", definition: "The entity responsible for making the resource available." },
    { code: "publication_place", name: "Publication place", value: metadata?.place || "", definition: "The place associated with publication or production." },
    { code: "language", name: "Language", value: metadata?.language || "", definition: "A supplied language label or code." },
    { code: "subjects", name: "Subjects", value: metadata?.subjects.join("; ") || "", definition: "Repeated topical, geographic, or named-entity access terms." },
    { code: "genres", name: "Genres", value: metadata?.genres.join("; ") || "", definition: "Repeated genre or form terms retained by the canonical record." },
    { code: "abstract", name: "Abstract", value: metadata?.abstract || "", definition: "A summary or description of the resource." },
    { code: "rights", name: "Rights statement", value: metadata?.rights || "", definition: "Human-readable information about rights or access conditions." },
    { code: "license", name: "License", value: metadata?.license || "", definition: "A machine-actionable license statement or URI." },
    { code: "container", name: "Container title", value: metadata?.containerTitle || "", definition: "The journal, book, series, or host resource containing this item." },
    { code: "series", name: "Series", value: metadata?.series || "", definition: "The series statement associated with the resource." },
    { code: "enumeration", name: "Volume, issue, pages", value: [metadata?.volume, metadata?.issue, metadata?.pages].filter(Boolean).join(" · "), definition: "The resource's enumeration and page span." },
    { code: "extent", name: "Extent", value: metadata?.extent || "", definition: "The physical or digital extent of the resource." },
    { code: "audience", name: "Audience", value: metadata?.audience || "", definition: "The intended or stated audience for the resource." },
    { code: "coverage", name: "Coverage", value: metadata?.coverage || "", definition: "The spatial or temporal scope associated with the resource." },
    { code: "relations", name: "Relations", value: metadata?.relations.join("; ") || "", definition: "Repeatable references to related resources." },
    { code: "notes", name: "Notes", value: metadata?.notes.join("; ") || "", definition: "Repeatable descriptive or processing notes." },
  ].filter((item) => item.value !== "") as RecordElement[];
  return <>
    {Object.keys(record.source.trace).length > 0 && <details className="normalization-trace">
      <summary>Normalization trace</summary>
      <dl>{Object.entries(record.source.trace).map(([field, value]) =>
        <div key={field}><dt>{field}</dt><dd>{value}</dd></div>)}</dl>
    </details>}
    <RecordBlocks input={input} output={output} inputMeta={`${record.source.format} · ${record.source.label}`} outputMeta="Normalized discovery record" />
  </>;
}

function RecordBlocks({ input, output, inputMeta, outputMeta }: { input: RecordElement[]; output: RecordElement[]; inputMeta: string; outputMeta: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <div className="record-comparison" role="group" aria-label="Original input and new output">
      <RecordBlock id={`${id}-input`} title="Original input" meta={inputMeta} elements={input} empty="No source elements were supplied." />
      <RecordBlock id={`${id}-output`} title="New output" meta={outputMeta} elements={output} empty="No output elements were produced." />
    </div>
  );
}

function RecordBlock({ id, title, meta, elements, empty }: { id: string; title: string; meta: string; elements: RecordElement[]; empty: string }) {
  return (
    <section className="record-block" aria-labelledby={id}>
      <header><h3 id={id}>{title}</h3><span>{meta}</span></header>
      {elements.length ? (
        <>
          <div className="sr-only">
            {elements.map((item, index) => <p id={`${id}-definition-${index}`} key={`${item.code}-${index}`}>{item.name}: {item.definition}</p>)}
          </div>
          <dl className="record-elements">
            {elements.map((item, index) => <div key={`${item.code}-${index}`} aria-describedby={`${id}-definition-${index}`}><dt><code>{item.code}</code><strong>{item.name}</strong></dt><dd><span>{item.value}</span></dd></div>)}
          </dl>
          <details className="element-definitions">
            <summary>Element definitions</summary>
            <dl>{elements.map((item, index) => <div key={`${item.code}-${index}`}><dt><code>{item.code}</code> · {item.name}</dt><dd>{item.definition}</dd></div>)}</dl>
          </details>
        </>
      ) : <p className="record-empty">{empty}</p>}
    </section>
  );
}

type LinkHandler = (choice: LinkChoice) => Promise<boolean>;

function ChangeLinkForm({ revision, stages, incidents, initialIncident, busy, onLink, onClose }: {
  revision: Revision; stages: Stage[]; incidents: Incident[]; initialIncident: string;
  busy: boolean; onLink: LinkHandler; onClose: () => void;
}) {
  const initialStage = stages.length === 1 ? stages[0] : "";
  const [stage, setStage] = useState<Stage | "">(initialStage);
  const [incidentId, setIncidentId] = useState(initialIncident);
  const [report, setReport] = useState(false);
  const [search, setSearch] = useState("");
  const searchLinks = useMemo(() => prepareSearch(incidents.map(item => incidentEntry(item))), [incidents]);
  const filtered = search.trim() ? inSearchOrder(incidents, searchLinks(search)) : incidents;
  const incident = incidents.find((item) => item.id === incidentId);
  const afterOpening = incident && Date.parse(revision.createdAt) > Date.parse(incident.openedAt);
  const options = incident ? [incident, ...filtered.filter((item) => item !== incident).slice(0, 99)] : filtered.slice(0, 100);
  useDraftRegistration(stage !== initialStage || incidentId !== initialIncident || report, onClose);
  useLayoutEffect(() => { focusDestination("link-stage"); }, []);
  const eligible = stage && (incidentId ? Boolean(incident) : report);
  return (
    <form className="link-form" data-commit aria-label={`Link change ${revision.id}`} onSubmit={async (event) => {
      event.preventDefault();
      if (!stage || !eligible || busy) return;
      if (await onLink({ revisionId: revision.id, revisionDigest: revision.digest, stage, incidentId: incidentId || null, report })) onClose();
    }} onKeyDown={(event) => { if (event.key === "Escape" && plainKey(event) && !busy) onClose(); }}>
      <div className="property-group">
        <label className="property-row"><span>Change stage</span>
          <select id="link-stage" aria-describedby={afterOpening ? "link-timing" : undefined} value={stage} disabled={busy} required onChange={(event) => setStage(event.target.value as Stage | "")}>
            <option value="">Choose a stage…</option>
            {STAGES.map((item) => <option key={item} value={item}>{STAGE_NAME[item]}</option>)}
          </select>
        </label>
        {incidents.length > 100 && <label className="property-row"><span>Find by title, service or incident ID · first 100 options</span>
          <input type="search" disabled={busy} value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={event => filterKey(event, () => setSearch(""))} /></label>}
        <label className="property-row"><span>Incident</span>
          <select value={incidentId} disabled={busy} required={!report} aria-describedby={!eligible ? "link-help" : afterOpening ? "link-timing" : undefined} onChange={(event) => setIncidentId(event.target.value)}>
            <option value="">No incident selected</option>
            {options.map((item) => <option key={item.id} value={item.id}>{item.id} · {item.title}</option>)}
          </select>
        </label>
        <label className="report-check"><input type="checkbox" aria-describedby="link-scope" checked={report} disabled={busy} onChange={(event) => setReport(event.target.checked)} />
          Include in the Technical report timeline</label>
      </div>
      <p id="link-help">
        {incident && incidentId !== initialIncident && <span className="link-choice">{incident.id} · {incident.title} · {incident.state}</span>}
        {afterOpening && <strong id="link-timing">This change came after the incident opened. It may be a response. </strong>}
        <span id="link-scope">{incident && "The staff ticket and postmortem will include this link. "}
          Links stay out of the Public notice and vendor escalation.</span>
        {!stage ? " Choose the stage that changed." : !eligible ? " Choose an incident or include this change in the report." : ""}
      </p>
      <div className="edit-actions">
        <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={busy || !eligible} aria-describedby="link-help">Add link</button>
      </div>
    </form>
  );
}

function ChangesView({ workspace, config, busy, navigate, initialRevision, initialIncident, onExitLinking, onSave, onRollback, onLink, onUnlink }: {
  workspace: Workspace; config: LabConfig; busy: boolean; navigate: TriageNavigation; initialRevision: string; initialIncident: string; onExitLinking: () => void;
  onSave: (config: LabConfig) => Promise<void>; onRollback: (id: string) => Promise<void>;
  onLink: LinkHandler; onUnlink: (link: ChangeLink) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState("");
  const [scope, setScope] = useState<HistorySet | "">("");
  const [recordId, setRecordId] = useState("");
  const [page, setPage] = useState(() => pageContaining([...workspace.revisions].reverse(), item => item.id === initialRevision, 30));
  useReadingChange(editing, ".change-inspector");
  useReadingChange(`${scope}:${page}`, ".revision-pages");
  const returnFocus = useRef("");
  useLayoutEffect(() => {
    if (busy || !returnFocus.current) return;
    focusDestination(returnFocus.current);
    returnFocus.current = "";
  }, [busy, editing, workspace.changeLinks, initialIncident, page]);
  const links = workspace.changeLinks ?? [];
  const retired = links.filter((link) => link.retired);
  const target = workspace.incidents.find((item) => item.id === initialIncident);
  const associated = target && links.some(link => link.incidentId === target.id);
  const indexed = useMemo(() => scope ? indexHistory(workspace.revisions, scope) : null, [workspace.revisions, scope]);
  const history = useMemo(() => {
    const query = recordId.trim();
    const matches = (id: string) => indexed?.ids.has(query) ? id === query : id.toLowerCase().includes(query.toLowerCase());
    const suggestions = indexed ? [...indexed.ids].filter(matches).slice(0, 100) : [];
    const revisions = workspace.revisions.flatMap((revision, index) => {
      const changes = indexed?.changes.get(revision.id)?.filter(change => matches(change.id));
      if (indexed && !changes?.length) return [];
      return [{ revision, parent: workspace.revisions[index - 1], changes }];
    }).reverse();
    return { revisions, suggestions };
  }, [indexed, recordId, workspace.revisions]);
  const pagination = useMemo(() => paginate(history.revisions, page, 30), [history, page]);
  const shown = useMemo(() => pagination.items.map(({ revision, parent, changes }) => {
    const delta = revisionDelta(revision, parent);
    if (!changes || scope === "config") return { revision, ...delta, summary: "" };
    const fields = changes.length === 1 ? changedValues(changes[0]) : [];
    return { revision, stages: delta.stages, fields, summary: changeSummary(changes) };
  }), [pagination, scope]);
  function renderLink(link: ChangeLink) {
    const incident = workspace.incidents.find((item) => item.id === link.incidentId);
    return <div className="change-link" key={link.id}>
      <strong>{STAGE_NAME[link.stage]}</strong>
      {incident && <button type="button" className="chain-action" onClick={event => navigate.incident(incident.id, link.id, event.detail > 0)}>{incident.id} · {incident.title}</button>}
      {link.report && <button type="button" className="chain-action" onClick={event => navigate.report(link.id, event.detail > 0)}>Technical report</button>}
      <button type="button" className="chain-action" disabled={busy} aria-label={`Unlink ${link.revisionId} from ${link.incidentId ?? "Technical report"} at ${STAGE_NAME[link.stage]}`}
        onClick={async () => {
          if (!confirm(`Remove the ${STAGE_NAME[link.stage]} link for ${link.revisionId}${incident ? " from " + incident.id : ""}${link.report ? " and its Technical report timeline entry" : ""}? The underlying records will stay intact.`)) return;
          if (await onUnlink(link)) returnFocus.current = link.retired ? "history-title" : `link-${link.revisionId}`;
        }}>Unlink</button>
    </div>;
  }
  const entry = shown.find(item => item.revision.id === editing);
  const [draft, setDraft] = useState(config);
  const changed = JSON.stringify(draft) !== JSON.stringify(config);
  const confirmDiscard = useDraftLossGuard(JSON.stringify(draft) !== JSON.stringify(config), () => setDraft(config));
  return (
    <section aria-labelledby="changes-title" className="changes-view">
      <h1 className="sr-only" id="changes-title">Changes</h1>
      <div className="changes-grid" data-linking={entry ? "true" : undefined}>
        <section className="revision-list" aria-labelledby="history-title">
          <div className="section-heading">
            <h2 id="history-title" tabIndex={-1}>Revision history</h2>
            <span aria-live="polite">{pagination.total} {pagination.total === 1 ? "revision" : "revisions"}</span>
          </div>
          <div className="property-group">
            <label className="property-row"><span>History for</span>
              <select disabled={busy || Boolean(editing)} value={scope} onChange={event => {
                setScope(event.target.value as HistorySet | ""); setRecordId(""); setPage(0);
              }}>
                <option value="">All changes</option>
                {Object.entries(HISTORY_SETS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            {scope && scope !== "config" && <label className="property-row"><span>Record ID</span>
              <input type="search" list="history-ids" maxLength={128} value={recordId} disabled={busy || Boolean(editing)}
                placeholder="Search this set" onChange={event => { setRecordId(event.target.value); setPage(0); }} />
              <datalist id="history-ids">{history.suggestions.map(id => <option key={id} value={id} />)}</datalist>
            </label>}
          </div>
          {scope && <p className="field-help">Restore applies to the whole revision, even when you filter by record.</p>}
          <div className="revision-pages">
            {!shown.length && <p className="empty-state">No matching changes.</p>}
            {shown.map(({ revision, stages, fields, summary }) => (
              <article id={`revision-${revision.id}`} data-selected={revision.id === editing} tabIndex={-1} key={revision.id}
                aria-labelledby={`change-name-${revision.id}`} aria-describedby={`change-date-${revision.id}`}>
                <div className="revision-heading">
                  <div><strong id={`change-name-${revision.id}`}>{summary || (fields.length === 1 ? fields[0].label : revision.label)}{revision.id === workspace.activeRevisionId && <span className="current-label">Current</span>}</strong>
                    <small id={`change-date-${revision.id}`}>{formatTime(revision.createdAt)}{stages.length > 0 && ` · ${stages.map((stage) => STAGE_NAME[stage]).join(" · ")}`}</small>
                    <details className="revision-id"><summary>Revision details</summary><small>{revision.label} · {revision.id}</small><small>SHA-256 · {revision.digest}</small></details>
                  </div>
                  <div className="link-actions">
                    <button type="button" className="chain-action" disabled={busy || Boolean(editing)} id={`link-${revision.id}`}
                      aria-label={`Link change ${summary || (fields.length === 1 ? fields[0].label : revision.label)} · ${revision.id}`} onClick={() => setEditing(revision.id)}>Link change</button>
                    {!target && revision.id !== workspace.activeRevisionId && <button className="secondary-button" type="button" aria-label={`Restore ${revision.label} · ${revision.id}`} disabled={busy || Boolean(editing)} onClick={() => { if (confirmDiscard(
                      `Restore “${revision.label}” from ${formatTime(revision.createdAt)}?\n\nThis replaces all catalog records, archival schemas and records, service records and configuration in this tab. Unfinished edits will be discarded. Incident history and earlier revisions stay in place. Save the workspace to keep the new revision.`, true,
                    )) void onRollback(revision.id); }}>Restore</button>}
                  </div>
                </div>
                {fields.length > 0 && <details className="field-changes">
                  <summary>Compare values<span className="sr-only"> {fields.map(field => field.label).join(", ")}</span></summary>
                  <dl>{fields.map((field) => <div key={field.label}>
                    <dt>{field.label}</dt>
                    <dd><span>Before</span>{field.before || "Not set"}</dd>
                    <dd><span>After</span>{field.after || "Not set"}</dd>
                  </div>)}</dl>
                </details>}
                {links.filter((link) => link.revisionId === revision.id).map(renderLink)}
              </article>
            ))}
          </div>
          {!editing && <ListPager pagination={pagination} onPage={next => { returnFocus.current = "history-title"; setPage(next); }} />}
          {!scope && retired.length > 0 && <section aria-label="Retained change references">
            <h3>Retained references</h3><p className="field-help">Earlier versions of the app discarded these revision bodies. Only their references remain.</p>
            {[...new Set(retired.map((link) => link.revisionId))].map((id) => {
              const entries = retired.filter((link) => link.revisionId === id);
              const first = entries[0];
              return <article key={id} id={`revision-${id}`} tabIndex={-1}>
                <strong>{first.label} · {formatTime(first.changedAt)}</strong><small>{id} · {first.revisionDigest}</small>
                {entries.map(renderLink)}
              </article>;
            })}
          </section>}
          {!target && !scope && pagination.total > 1 && <p className="field-help">Restoring a version creates a new revision.</p>}
        </section>
        <div className="change-inspector">
          {target && <aside className="link-target" aria-label="Incident being reviewed">
            <span>{associated ? "Changes for" : "Link a change to"} {target.id}</span>
            <strong>{target.title}</strong>
            <p>{target.state} · Opened {formatTime(target.openedAt)}</p>
            <div>
              <button className="chain-action" type="button" onClick={event => navigate.incident(target.id, undefined, event.detail > 0)}>Return to incident</button>
              <button className="chain-action" type="button" disabled={busy || Boolean(editing)} onClick={() => {
                returnFocus.current = "config-title";
                onExitLinking();
              }}>Edit configuration</button>
            </div>
          </aside>}
          {entry && <section className="link-editor">
            <h2>{entry.summary || (entry.fields.length === 1 ? entry.fields[0].label : entry.revision.label)}</h2>
            <p className="field-help">{formatTime(entry.revision.createdAt)}</p>
            <ChangeLinkForm key={entry.revision.id} revision={entry.revision} stages={entry.stages}
              incidents={workspace.incidents} initialIncident={target?.id ?? ""}
              busy={busy} onLink={onLink} onClose={() => {
                returnFocus.current = `link-${entry.revision.id}`;
                setEditing("");
              }} />
          </section>}
          {!target && !entry && <form className="config-form" data-commit onSubmit={(event) => {
            event.preventDefault();
            if (changed && !busy) void onSave(draft);
          }}>
            <h2 id="config-title" tabIndex={-1}>Configuration</h2>
            <div className="property-group">
              <label className="property-row"><span>Resolver URL</span><InlineInput type="url" spellCheck={false} value={draft.resolverBase} onValue={next => setDraft({ ...draft, resolverBase: next })} placeholder="https://…" /></label>
              <label className="property-row"><span>Proxy prefix</span><InlineInput type="url" spellCheck={false} value={draft.proxyPrefix} onValue={next => setDraft({ ...draft, proxyPrefix: next })} placeholder="https://…" /></label>
              <label className="property-row"><span>Default pickup</span><InlineInput value={draft.defaultPickupLocation} onValue={next => setDraft({ ...draft, defaultPickupLocation: next })} maxLength={160} /></label>
              <label className="property-row"><span>Member code</span><InlineInput value={draft.memberCode} onValue={next => setDraft({ ...draft, memberCode: next })} maxLength={32} /></label>
            </div>
            <div className="edit-actions">
              <button type="button" className="secondary-button" disabled={!changed || busy} onClick={() => {
                setDraft(config);
                focusDestination("config-title");
              }}>Revert</button>
              <button type="submit" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={!changed || busy}>Apply changes</button>
            </div>
          </form>}
        </div>
      </div>
    </section>
  );
}

function ReportsView({ workspace, navigate, auditState, outputGate, busy, localWorkspaces, activeLocal, dirty, storageStatus, storageInspection, onCreate, onSave, onAcceptContinuity, onDownloadContinuityReceipt, onCompareContinuityReceipt, onDownloadContinuityWitness, onVerifyExternalContinuity, onOpen, onRename, onDuplicate, onDelete, onForget, onOpenBackup, onRequestDurable, onNotice, onReset, onVerify, onRefreshStorage }: { workspace: Workspace; navigate: TriageNavigation; auditState: "idle" | "valid" | "invalid"; outputGate: OutputGate; busy: boolean; localWorkspaces: LocalWorkspaceManifest[]; activeLocal: ActiveLocalSession | null; dirty: boolean; storageStatus: LocalStorageStatus; storageInspection: LocalWorkspaceStorageInspection | null; onCreate: (name: string) => Promise<boolean | undefined>; onSave: () => Promise<boolean | undefined>; onAcceptContinuity: (input: LocalContinuityAcceptanceInput) => Promise<boolean | undefined>; onDownloadContinuityReceipt: () => Promise<boolean | undefined>; onCompareContinuityReceipt: (file: File) => Promise<boolean | undefined>; onDownloadContinuityWitness: () => Promise<boolean | undefined>; onVerifyExternalContinuity: (input: LocalExternalContinuityInput) => Promise<boolean | undefined>; onOpen: (id: string) => Promise<boolean | undefined>; onRename: (id: string, name: string) => Promise<boolean | undefined>; onDuplicate: (id: string, name: string) => Promise<boolean | undefined>; onDelete: (id: string) => Promise<boolean | undefined>; onForget: () => Promise<void>; onOpenBackup: (review: WorkspaceBackupReview, disposition: EvidenceDispositionInput, dispositionId: string) => Promise<boolean>; onRequestDurable: () => Promise<void>; onNotice: (message: string) => void; onReset: () => void; onVerify: () => Promise<void>; onRefreshStorage: () => Promise<void> }) {
  const [documentKind, setDocumentKind] = useState<DocumentKind>("system-inventory");
  const [exchangeFormat, setExchangeFormat] = useState<ExchangeFormat>("laclab-json");
  const [incidentId, setIncidentId] = useState("");
  const [packetLayout, setPacketLayout] = useState<CatalogLayout>("current");
  const verifyFreshness = useArtifactFreshness();
  useReadingChange(exchangeFormat, ".document-picker > .copy-note");
  const records = activeRevision(workspace).records;
  const integrityOutputBlocked = auditState !== "valid";
  const sampleContaminated = containsSampleData(workspace);
  const unsupportedClosures = workspace.incidents.some((incident) => incident.state === "resolved" && (!incident.notes.some((note) => note.trim()) || !incident.ownerRole.trim() || /^unassigned$/i.test(incident.ownerRole.trim()) || !incident.nextAction.trim()));
  const activeManifest = activeLocal ? localWorkspaces.find((item) => item.id === activeLocal.id) : undefined;
  const activeStale = Boolean(activeLocal && (!activeManifest || activeManifest.token !== activeLocal.token));
  const publicationStateBlocked = !activeLocal || dirty || activeStale;
  const publicNoticeBlocked = integrityOutputBlocked || outputGate.blocked || unsupportedClosures || publicationStateBlocked;
  const publicNoticeBlockMessage = sampleContaminated
    ? "Public Notice is unavailable because this workspace contains Sample data, including resolved synthetic incidents. Begin a blank workspace for publication work."
    : unsupportedClosures
      ? "In Incidents, reopen the incomplete case or add its owner, closure evidence and a closure criterion or next action."
      : !activeLocal
        ? "Public Notice requires a named, saved workspace so freshness can be rechecked at generation time."
        : dirty
          ? "Save the current workspace before generating a Public Notice so the exact saved version can be rechecked."
          : activeStale
            ? "Public Notice is unavailable because the named saved workspace changed in another tab. Reload it before publication work."
            : outputGate.reason || "Public Notice is unavailable until the full workspace structure and internal consistency check passes.";
  const incidentBoundDocument = documentKind === "incident-ticket" || documentKind === "vendor-escalation" || documentKind === "postmortem";
  const selectedIncidentId = workspace.incidents.some((incident) => incident.id === incidentId) ? incidentId : "";
  const operationalOutputBlocked = outputGate.blocked || (incidentBoundDocument && !selectedIncidentId);
  const catalogOutputBlocked = outputGate.blocked || records.length === 0;

  async function deliverReport(kind: "technical" | "notice", download: boolean, markdown = false) {
    try {
      const technical = kind === "technical";
      if (!technical && publicNoticeBlocked) throw new Error(publicNoticeBlockMessage);
      await verifyFreshness(technical ? "diagnostic" : "authoritative", async (lease) => {
        const generatedAt = new Date().toISOString();
        const context = { savedCopyStatus: lease.savedCopyStatus, continuityStatus: lease.continuityStatus,
          continuityReason: lease.continuityReason, externalContinuity: lease.externalContinuity };
        if (markdown) {
          const text = technical ? await makeTechnicalReportMarkdown(workspace, auditState, generatedAt, context)
            : await makePublicNoticeMarkdown(lease.artifactWorkspace, generatedAt);
          return makeTextArtifact(technical ? TECHNICAL_MARKDOWN_FILENAME : PUBLIC_MARKDOWN_FILENAME, text, MARKDOWN_MIME);
        }
        const filename = technical ? TECHNICAL_REPORT_FILENAME : PUBLIC_NOTICE_FILENAME;
        const html = technical
          ? await makeTechnicalReportHtml(workspace, auditState, generatedAt, context)
          : await makePublicNoticeHtml(lease.artifactWorkspace, generatedAt);
        return makeHtmlArtifact(filename, html, download);
      });
      onNotice((technical ? "Technical report" : "Public notice") + (download ? " download requested." : " open requested as notebook HTML."));
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "The report file could not be prepared safely.");
    }
  }

  async function deliverCatalog() {
    try {
      if (catalogOutputBlocked) throw new Error(outputGate.reason || "Catalog export requires at least one record.");
      await verifyFreshness("authoritative", async (lease) => {
        const text = formatRecords(activeRevision(lease.artifactWorkspace).records, exchangeFormat);
        return makeTextArtifact(exchangeFilename("in-keeping-catalog", exchangeFormat), text, exchangeMime(exchangeFormat));
      });
      onNotice("Catalog compatibility download requested from the fenced named saved generation.");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "The catalog file could not be prepared safely.");
    }
  }

  async function deliverOperationalDocument() {
    try {
      if (operationalOutputBlocked) throw new Error(outputGate.reason || "Select an incident before generating this incident-bound document.");
      await verifyFreshness("authoritative", async (lease) => {
        const text = makeOperationalDocument(lease.artifactWorkspace, documentKind, incidentBoundDocument ? selectedIncidentId : undefined);
        return makeTextArtifact("in-keeping-" + documentKind + ".md", text, "text/markdown");
      });
      onNotice("Operational document download requested for review.");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "The operational document could not be prepared safely.");
    }
  }

  return (
    <section aria-labelledby="reports-title" className="reports-view">
      <h1 className="sr-only" id="reports-title">Reports</h1>
      <div className="reports-grid">
        <section className="action-group report-reader" aria-labelledby="documents-title">
          <h2 id="documents-title">Documents</h2>
          <div className="report-document-list">
            <article className="report-document-row">
              <h3>Technical report</h3>
              <div className="report-document-actions">
                <button type="button" disabled={busy} aria-describedby="technical-scope" onClick={() => { void deliverReport("technical", false); }}>Open<span className="sr-only"> technical report in a new tab</span></button>
                <button type="button" className="secondary-button" disabled={busy} aria-describedby="technical-scope" onClick={() => { void deliverReport("technical", true); }}>Download<span className="sr-only"> technical report</span> HTML</button>
              </div>
              <p id="technical-scope">For staff only. Review catalog issues, service incidents and change history, even when verified exports are paused.</p>
              <ReportLinks incidents={workspace.incidents} revisions={workspace.revisions} links={workspace.changeLinks ?? []} navigate={navigate} />
            </article>
            <article className="report-document-row">
              <h3>Notice draft</h3>
              <div className="report-document-actions">
                <WorkingAction request={{ kind: "notice", open: true }}>Open draft</WorkingAction>
                <WorkingAction request={{ kind: "notice" }}>Download notice draft</WorkingAction>
              </div>
              <p>For staff review only. The draft leaves out names, record IDs and case notes.</p>
            </article>
            <article className="report-document-row">
              <h3>Public notice</h3>
              <div className="report-document-actions">
                <button type="button" disabled={publicNoticeBlocked} aria-describedby={publicNoticeBlocked ? "public-notice-blocked" : undefined} onClick={() => { void deliverReport("notice", false); }}>Open<span className="sr-only"> public notice in a new tab</span></button>
                <button type="button" className="secondary-button" disabled={publicNoticeBlocked} aria-describedby={publicNoticeBlocked ? "public-notice-blocked" : undefined} onClick={() => { void deliverReport("notice", true); }}>Download<span className="sr-only"> public notice</span> HTML</button>
              </div>
              <p>Service updates for readers. Opening or downloading a notice keeps it unpublished.</p>
            </article>
          </div>
          {(publicNoticeBlocked || outputGate.blocked) && <>
            <p className="field-help" id="public-notice-blocked">
              {outputGate.blocked ? <span id="integrity-output-blocked"><strong>Verified exports paused. </strong>{outputGate.reason}</span> : publicNoticeBlockMessage}
            </p>
            {outputGate.detail && <details className="output-reasons">
              <summary>Export requirements</summary>
              <p>{outputGate.detail}</p>
              {unsupportedClosures && !sampleContaminated && <p>{publicNoticeBlockMessage}</p>}
            </details>}
          </>}
          <details className="markdown-downloads">
            <summary>Markdown downloads</summary>
            <div className="edit-actions">
              <button type="button" className="chain-action" disabled={busy} onClick={() => void deliverReport("technical", true, true)}>Technical report.md</button>
              <WorkingAction request={{ kind: "notice", markdown: true }}>Notice draft.md</WorkingAction>
              <button type="button" className="chain-action" disabled={publicNoticeBlocked}
                aria-describedby={publicNoticeBlocked ? "public-notice-blocked" : undefined}
                onClick={() => void deliverReport("notice", true, true)}>Public notice.md</button>
            </div>
          </details>
          <details className="other-exports">
            <summary>Catalog and operational exports</summary>
            <p className="copy-note">Working files include applied changes from this tab. They need no verification. Review them before sharing.</p>
            <div className="property-group">
              <div className="document-picker">
                <label><span>Catalog format</span><select value={exchangeFormat} onChange={(event) => setExchangeFormat(event.target.value as ExchangeFormat)}>{EXCHANGE_FORMATS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                <WorkingAction key={exchangeFormat} disabled={!records.length} request={{ kind: "catalog", format: exchangeFormat }}>Download working copy</WorkingAction>
                {records.length > 0 && <p className="copy-note">{catalogFormatNote(records, exchangeFormat)}</p>}
                <details className="verified-actions"><summary>Verified catalog export</summary>
                <button type="button" className="secondary-button" disabled={catalogOutputBlocked} aria-describedby={catalogOutputBlocked ? (outputGate.blocked ? "integrity-output-blocked" : "catalog-output-blocked") : undefined} aria-label={`Download catalog as ${EXCHANGE_FORMATS.find((option) => option.value === exchangeFormat)?.label ?? exchangeFormat}`} onClick={() => { void deliverCatalog(); }}>Download</button>
                </details>
                {records.length === 0 && <p id="catalog-output-blocked" className="field-error">Add or import at least one record before downloading a catalog.</p>}
              </div>
              <div className="document-picker">
                <label><span>Operational document</span><select value={documentKind} onChange={(event) => setDocumentKind(event.target.value as DocumentKind)}>{DOCUMENT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                {incidentBoundDocument && <label className="workspace-select"><span>Incident for this document</span><select value={selectedIncidentId} onChange={(event) => setIncidentId(event.target.value)}><option value="">Choose an incident…</option>{workspace.incidents.map((incident) => <option key={incident.id} value={incident.id}>{incident.id} · {incident.title} · {incident.state}</option>)}</select></label>}
                <WorkingAction key={documentKind + selectedIncidentId} disabled={incidentBoundDocument && !selectedIncidentId}
                  request={{ kind: "document", document: documentKind, incident: incidentBoundDocument ? selectedIncidentId : undefined }}>Download draft</WorkingAction>
                {incidentBoundDocument && !selectedIncidentId && <button type="button" className="chain-action blank-document" onClick={() => {
                  try { activateBrowserFile(blankIncidentTemplate(documentKind), "download"); }
                  catch { onNotice("Could not download the blank template."); }
                }}>Download blank template</button>}
                <details className="verified-actions"><summary>Verified document export</summary>
                <button type="button" className="secondary-button" disabled={operationalOutputBlocked} aria-describedby={operationalOutputBlocked ? "operational-output-blocked" : undefined} aria-label={`Download ${DOCUMENT_OPTIONS.find((option) => option.value === documentKind)?.label ?? documentKind}`} onClick={() => { void deliverOperationalDocument(); }}>Download</button>
                </details>
                {operationalOutputBlocked && <p id="operational-output-blocked" className={outputGate.blocked ? "sr-only" : "field-help"}>{outputGate.reason || "Choose the incident to include in this document."}</p>}
              </div>
            </div>
            <details className="packet-download">
              <summary>Catalog packet</summary>
              <p className="copy-note">Includes all catalog records, the workspace name and the active revision ID. Keep your backup for the complete history.</p>
              <LegacyJsonChoice value={packetLayout} onChange={setPacketLayout} />
              <WorkingAction key={packetLayout} disabled={!records.length} request={{ kind: "packet", layout: packetLayout }}>Download catalog packet</WorkingAction>
            </details>
            <details className="format-rules"><summary>Formatting rules</summary><dl>{DATA_FORMAT_RULES.map((item) => <div key={item.type}><dt>{item.type}</dt><dd>{item.rule}</dd></div>)}</dl></details>
          </details>
        </section>
        <LocalWorkspaceManager key={activeLocal?.token ?? "working-copy"} workspace={workspace} manifests={localWorkspaces} activeLocal={activeLocal} dirty={dirty} busy={busy} storageStatus={storageStatus} storageInspection={storageInspection} auditState={auditState} onCreate={onCreate} onSave={onSave} onAcceptContinuity={onAcceptContinuity} onDownloadContinuityReceipt={onDownloadContinuityReceipt} onCompareContinuityReceipt={onCompareContinuityReceipt} onDownloadContinuityWitness={onDownloadContinuityWitness} onVerifyExternalContinuity={onVerifyExternalContinuity} onOpen={onOpen} onRename={onRename} onDuplicate={onDuplicate} onDelete={onDelete} onForget={onForget} onOpenBackup={onOpenBackup} onRequestDurable={onRequestDurable} onNotice={onNotice} onReset={onReset} onVerify={onVerify} onRefreshStorage={onRefreshStorage} />
      </div>
    </section>
  );
}

function LocalWorkspaceManager({ workspace, manifests, activeLocal, dirty, busy, storageStatus, storageInspection, auditState, onCreate, onSave, onAcceptContinuity, onDownloadContinuityReceipt, onCompareContinuityReceipt, onDownloadContinuityWitness, onVerifyExternalContinuity, onOpen, onRename, onDuplicate, onDelete, onForget, onOpenBackup, onRequestDurable, onNotice, onReset, onVerify, onRefreshStorage }: { workspace: Workspace; manifests: LocalWorkspaceManifest[]; activeLocal: ActiveLocalSession | null; dirty: boolean; busy: boolean; storageStatus: LocalStorageStatus; storageInspection: LocalWorkspaceStorageInspection | null; auditState: "idle" | "valid" | "invalid"; onCreate: (name: string) => Promise<boolean | undefined>; onSave: () => Promise<boolean | undefined>; onAcceptContinuity: (input: LocalContinuityAcceptanceInput) => Promise<boolean | undefined>; onDownloadContinuityReceipt: () => Promise<boolean | undefined>; onCompareContinuityReceipt: (file: File) => Promise<boolean | undefined>; onDownloadContinuityWitness: () => Promise<boolean | undefined>; onVerifyExternalContinuity: (input: LocalExternalContinuityInput) => Promise<boolean | undefined>; onOpen: (id: string) => Promise<boolean | undefined>; onRename: (id: string, name: string) => Promise<boolean | undefined>; onDuplicate: (id: string, name: string) => Promise<boolean | undefined>; onDelete: (id: string) => Promise<boolean | undefined>; onForget: () => Promise<void>; onOpenBackup: (review: WorkspaceBackupReview, disposition: EvidenceDispositionInput, dispositionId: string) => Promise<boolean>; onRequestDurable: () => Promise<void>; onNotice: (message: string) => void; onReset: () => void; onVerify: () => Promise<void>; onRefreshStorage: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [selectedId, setSelectedId] = useState(activeLocal?.id ?? manifests[0]?.id ?? "");
  const [nextName, setNextName] = useState("");
  const [slots, setSlots] = useState<LegacySlot[]>([]);
  const [slotError, setSlotError] = useState("");
  const [backupReview, setBackupReview] = useState<WorkspaceBackupReview | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [continuityRole, setContinuityRole] = useState("");
  const [continuityReference, setContinuityReference] = useState("");
  const [continuityRationale, setContinuityRationale] = useState("");
  const [continuityAcknowledged, setContinuityAcknowledged] = useState(false);
  const [signedWitnessSet, setSignedWitnessSet] = useState("");
  const [trustPolicy, setTrustPolicy] = useState("");
  const [expectedPolicyDigest, setExpectedPolicyDigest] = useState("");
  const nameDraftId = useDraftRegistration(Boolean(name), () => setName(""));
  const nextNameDraftId = useDraftRegistration(Boolean(nextName), () => setNextName(""));
  const { confirmDiscard } = useContext(DraftGuardContext);
  const backupReviewSequence = useRef(0);
  const selected = manifests.find((item) => item.id === selectedId)
    ?? manifests.find((item) => item.id === activeLocal?.id)
    ?? manifests[0];
  const activeManifest = activeLocal ? manifests.find((item) => item.id === activeLocal.id) : undefined;
  const activeStale = Boolean(activeLocal && (!activeManifest || activeManifest.token !== activeLocal.token));
  useReadingChange(selected?.id ?? "", ".workspace-info");
  const selectedActiveIsStale = Boolean(selected && activeLocal?.id === selected.id && activeStale);
  const storageQuarantined = Boolean(storageInspection?.quarantine.length);
  const unconfirmed = activeLocal?.continuity.status === "unconfirmed";
  const currentSessionState = activeStale ? (busy ? "Checking saved copy" : "Saved copy changed") : activeManifest
    ? (dirty ? "Unsaved changes in this tab" : unconfirmed ? "Check the last save" : "Saved in this browser") : "This tab only";
  const continuityAccepted = activeLocal && ["continuity-verified-local", "continuity-corroborated"].includes(activeLocal.continuity.status);

  async function downloadBackup(target: "session" | "selected") {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      let source = workspace;
      let recovered = false;
      if (target === "selected") {
        if (!selected) throw new Error("Select a saved workspace before downloading its backup.");
        const opened = await openLocalWorkspace(selected.id);
        if (opened.token !== selected.token) throw new Error("The selected workspace changed in another tab. Refresh the list before downloading its backup.");
        source = opened.workspace;
        recovered = opened.recoveredFromPrevious;
      }
      const text = await makeWorkspaceBackup(source);
      downloadText(workspaceBackupFilename(source.name), text, WORKSPACE_BACKUP_MIME);
      onNotice(`${target === "selected" ? `Saved workspace “${source.name}”` : `Current session “${source.name}”`} plaintext JSON backup download requested.${recovered ? " The candidate contains its previous manifest-verified generation; stored generations were not changed." : ""}`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "The workspace backup could not be prepared safely.");
    } finally {
      setBackupBusy(false);
    }
  }

  async function selectBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    await prepareBackupReview(event.currentTarget, () => reviewWorkspaceBackup(file));
  }

  async function refreshSlots() {
    setSlotError("");
    try {
      setSlots(await listLegacySlots());
    } catch {
      setSlots([]);
      setSlotError("Earlier browser slots could not be checked. You can still review a backup file.");
    }
  }

  async function removeSlot(slot: LegacySlot, control: HTMLElement) {
    if (busy || backupBusy) return;
    const summary = control.closest(".workspace-backup")?.querySelector("summary");
    setSlotError("");
    setBackupBusy(true);
    try {
      const inspection = await inspectLegacySlotForDeletion(slot);
      if (!confirm(`Delete earlier slot ${slot} from this browser? This cannot be undone. Your open session and any named copies will stay as they are.`)) return;
      await deleteLegacySlot(inspection);
      setSlots(current => current.filter(key => key !== slot));
      onNotice(`Deleted earlier slot ${slot} from this browser.`);
      summary?.focus();
    } catch (error) {
      setSlotError(error instanceof Error ? error.message : "This slot could not be deleted safely.");
    } finally {
      setBackupBusy(false);
    }
  }

  async function prepareBackupReview(control: HTMLElement, read: () => Promise<WorkspaceBackupReview>) {
    if (busy || backupBusy || (control.closest(".workspace-backup")?.querySelector("[data-unsaved]") &&
        !confirm("Discard your unfinished decision and review another backup?"))) return;
    setBackupReview(null);
    const sequence = backupReviewSequence.current + 1;
    backupReviewSequence.current = sequence;
    setBackupBusy(true);
    try {
      const next = await read();
      if (backupReviewSequence.current === sequence) setBackupReview(next);
    } catch (error) {
      if (backupReviewSequence.current === sequence) onNotice(error instanceof Error ? error.message : "The workspace backup could not be reviewed safely.");
    } finally {
      if (backupReviewSequence.current === sequence) setBackupBusy(false);
    }
  }

  async function openReviewedBackup(disposition: EvidenceDispositionInput, dispositionId: string) {
    if (!backupReview || backupReview.blocked || backupBusy) return;
    setBackupBusy(true);
    try {
      if (await onOpenBackup(backupReview, disposition, dispositionId)) setBackupReview(null);
    } finally {
      setBackupBusy(false);
    }
  }

  async function selectExternalJson(event: ChangeEvent<HTMLInputElement>, apply: (text: string) => void) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (file.size < 1 || file.size > 4 * 1024 * 1024) { onNotice("External continuity JSON must be nonempty and no larger than 4 MiB."); return; }
    try { apply(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer())); }
    catch { onNotice("External continuity material must be valid UTF-8 JSON."); }
  }

  return (
    <section className="action-group local-workspace-manager" aria-labelledby="local-workspaces-title" aria-busy={busy || backupBusy}>
      <h2 id="local-workspaces-title" tabIndex={-1}>Local workspaces</h2>
      {storageInspection?.quarantine.length ? <StorageQuarantine inspection={storageInspection} busy={busy} onNotice={onNotice} onRefresh={onRefreshStorage} /> : null}
      {!busy && activeStale && <div className="workspace-stale" role="alert"><strong>Saved version changed</strong><span>{activeManifest ? "Another tab saved this workspace. Reload it before changing the saved copy, or duplicate this session under a new name." : "The saved workspace was removed in another tab. This session remains open and unsaved."}</span>{activeManifest && <button type="button" className="secondary-button" disabled={busy} onClick={() => onOpen(activeManifest.id)}>Reload saved version</button>}</div>}
      <div className="workspace-current">
        <div><strong>Current session</strong><span>{workspace.name} · {currentSessionState}</span></div>
        {activeLocal && <button type="button" aria-label={`Save current session “${workspace.name}”`} disabled={busy || storageQuarantined || !activeLocal || !dirty || activeStale} onClick={onSave}>Save current session</button>}
      </div>
      <p className="field-help">{activeLocal
        ? "Create a separate copy under a new name, or save changes to the current workspace."
        : "Name this copy to keep it in this browser. Closing the tab without saving loses your work."}</p>
      <div className="workspace-library property-group">
        <form className="workspace-create" onSubmit={async (event) => { event.preventDefault(); const submittedName = name; if (!confirmDiscard("Create this workspace and discard the other unsaved name?", false, nameDraftId)) return; if (await onCreate(submittedName)) setName(""); }}>
          <label className="inline-entry"><span>Workspace name</span><InlineInput data-unsaved={Boolean(name) || undefined} placeholder="Enter a name" value={name} onValue={next => setName(next)} maxLength={120} required /></label>
          <button type="submit" className={manifests.length ? "secondary-button" : undefined} disabled={busy || storageQuarantined}>Create workspace</button>
        </form>
        {manifests.length ? (
          <div className="workspace-saved">
            <div className="workspace-open">
              <label className="workspace-select"><span>Saved workspaces</span><select value={selected?.id ?? ""} onChange={(event) => { if (!confirmDiscard()) return; setSelectedId(event.target.value); setNextName(""); }}>{manifests.map((item) => <option key={item.id} value={item.id}>{item.name}{item.id === activeLocal?.id ? " · current" : ""}</option>)}</select></label>
              <button type="button" className="secondary-button" aria-label={selected ? `Open saved workspace “${selected.name}”` : "Open saved workspace"} disabled={busy || !selected || selected.id === activeLocal?.id} onClick={() => selected && onOpen(selected.id)}>Open</button>
            </div>
            <div className="workspace-info">
              {selected && <div className="workspace-summary"><strong>{selected.name}</strong><span>{selected.recordCount} catalog · {selected.archiveCount} archival · {selected.serviceCount} service</span><span>{formatBytes(selected.bytes)} · saved {formatDate(selected.savedAt)}</span></div>}
              <button type="button" className="danger-button" aria-label={selected ? `Delete saved workspace “${selected.name}”` : "Delete saved workspace"} disabled={busy || storageQuarantined || !selected || selectedActiveIsStale} onClick={() => selected && onDelete(selected.id)}>Delete</button>
            </div>
            <details className="workspace-secondary-actions">
              <summary>Rename or duplicate</summary>
              <label className="property-row"><span>New name</span><InlineInput data-unsaved={Boolean(nextName) || undefined} value={nextName} onValue={next => setNextName(next)} maxLength={120} /></label>
              <div className="edit-actions">
                <button type="button" className="secondary-button" aria-label={selected ? `Rename saved workspace “${selected.name}”` : "Rename saved workspace"} disabled={busy || storageQuarantined || !selected || !nextName.trim() || selectedActiveIsStale} onClick={async () => { if (!selected) return; const submittedName = nextName; if (!confirmDiscard("Rename this workspace and discard the other unsaved name?", false, nextNameDraftId)) return; if (await onRename(selected.id, submittedName)) setNextName(""); }}>Rename</button>
                <button type="button" className="secondary-button" aria-label={selected ? `Duplicate saved workspace “${selected.name}”` : "Duplicate saved workspace"} disabled={busy || storageQuarantined || !selected || !nextName.trim()} onClick={async () => { if (!selected) return; const submittedName = nextName; if (!confirmDiscard("Duplicate this workspace and discard the other unsaved name?", false, nextNameDraftId)) return; if (await onDuplicate(selected.id, submittedName)) setNextName(""); }}>Duplicate</button>
              </div>
            </details>
          </div>
        ) : <small className="empty-saves">{storageQuarantined ? "Check the storage warning for missing copies." : "No local workspaces yet."}</small>}
      </div>
      {activeLocal && (unconfirmed || activeLocal.continuity.status === "continuity-failure" ? (
        <div className="checkpoint-warning">
          <h3>Continuity checkpoint</h3>
          <p className="field-help">{activeLocal.continuity.reason}</p>
          {unconfirmed
            ? <button type="button" className="secondary-button" disabled={busy} onClick={() => onOpen(activeLocal.id)}>Reopen saved copy</button>
            : <p className="field-error" role="alert">Continuity failure: this lineage cannot be re-anchored in place. Preserve it for diagnosis and create a separately accepted new baseline.</p>}
        </div>
      ) : (
        <details className="continuity-checkpoint">
          <summary>
            <span>Continuity checkpoint</span>
            {continuityAccepted && <span className={`audit-result ${activeLocal.externalContinuity.status === "trusted-match" ? "valid" : "idle"}`}>{activeLocal.externalContinuity.status === "trusted-match" ? "External checkpoint match" : "External proof required"}</span>}
          </summary>
          <p className="field-help">{activeLocal.continuity.reason}</p>
          <p className="field-help">An unsigned local receipt is diagnostic only. Use it to compare saved copies. Exports also need your institution’s signed confirmation. Saving, renaming or reloading clears that confirmation. These checks cannot verify the records, staff identity, authority, policy custody or time.</p>
          {continuityAccepted ? (
            <>
              <div className="receipt-actions">
                <span className="audit-result valid">{activeLocal.continuity.status === "continuity-corroborated" ? "Unsigned local receipt matches" : "Continuity verified locally"}</span>
                <button type="button" className="secondary-button" disabled={busy || dirty || activeStale} onClick={() => { void onDownloadContinuityReceipt(); }}>Download local comparison receipt</button>
                <label className="backup-file"><span>Compare local receipt</span><input type="file" accept=".json,application/json" disabled={busy || dirty || activeStale} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void onCompareContinuityReceipt(file); }} /></label>
              </div>
              <form className="checkpoint-form" onSubmit={async (event) => {
                event.preventDefault();
                const verified = await onVerifyExternalContinuity({ signedWitnessSet, trustPolicy, expectedPolicyDigest, originScope: location.origin });
                if (verified) { setSignedWitnessSet(""); setTrustPolicy(""); setExpectedPolicyDigest(""); }
              }}>
                <p className="field-help">Give the unsigned request to your institution’s signing team. Ask for two JSON files, the signed witness set and the trust policy. Confirm the current policy fingerprint (SHA-256) through a separate trusted channel.</p>
                <div className="receipt-actions">
                  <button type="button" className="secondary-button" disabled={busy || dirty || activeStale} onClick={() => { void onDownloadContinuityWitness(); }}>Download unsigned witness request</button>
                  <label className="backup-file"><span>{signedWitnessSet ? "Signed witness set selected" : "Select signed witness set"}</span><input type="file" accept=".json,application/json" disabled={busy || dirty || activeStale} onChange={(event) => { void selectExternalJson(event, setSignedWitnessSet); }} /></label>
                  <label className="backup-file"><span>{trustPolicy ? "Trust policy selected" : "Select trust policy"}</span><input type="file" accept=".json,application/json" disabled={busy || dirty || activeStale} onChange={(event) => { void selectExternalJson(event, setTrustPolicy); }} /></label>
                </div>
                <label className="inline-entry"><span>Expected current policy SHA-256 · separate channel</span><InlineInput value={expectedPolicyDigest} onValue={next => setExpectedPolicyDigest(next.trim().toLowerCase())} pattern="[a-f0-9]{64}" maxLength={64} autoComplete="off" required /></label>
                <div className="edit-actions"><button type="submit" disabled={busy || dirty || activeStale || !signedWitnessSet || !trustPolicy || !/^[a-f0-9]{64}$/.test(expectedPolicyDigest)}>Verify external checkpoint material</button></div>
              </form>
            </>
          ) : (
            <form className="checkpoint-form" onSubmit={async (event) => {
              event.preventDefault();
              const accepted = await onAcceptContinuity({
                operatorRole: continuityRole,
                authorityReference: continuityReference,
                rationale: continuityRationale,
                sourceKind: "local-workspace",
                sourcePayloadDigest: null,
                sourceAnchorDigest: null,
                acknowledgment: CONTINUITY_ACKNOWLEDGMENT,
              });
              if (accepted) { setContinuityRole(""); setContinuityReference(""); setContinuityRationale(""); setContinuityAcknowledged(false); }
            }}>
              <p className="field-help">If authorized, choose this saved copy as your starting point for comparisons. Record your role, the approving ticket or reference and why you trust this copy. These details are self-reported.</p>
              <div className="property-group">
                <label className="property-row"><span>Operator role claim</span><InlineInput value={continuityRole} onValue={next => setContinuityRole(next)} maxLength={120} required /></label>
                <label className="property-row"><span>Authority or ticket reference</span><InlineInput value={continuityReference} onValue={next => setContinuityReference(next)} maxLength={500} required /></label>
                <label className="property-row"><span>Acceptance rationale</span><InlineText value={continuityRationale} onValue={next => setContinuityRationale(next)} maxLength={1000} rows={3} required /></label>
              </div>
              <label className="checkbox-row"><input type="checkbox" checked={continuityAcknowledged} onChange={(event) => setContinuityAcknowledged(event.target.checked)} required /><span>I understand continuity is not authenticity and browser time is untrusted.</span></label>
              <div className="edit-actions"><button type="submit" disabled={busy || dirty || activeStale || !continuityAcknowledged}>Accept local continuity baseline</button></div>
            </form>
          )}
        </details>
      ))}
      <details className="workspace-backup" onToggle={event => {
        if (!event.currentTarget.open || event.target !== event.currentTarget) return;
        void refreshSlots();
      }}>
        <summary id="workspace-backup-heading">Workspace backup</summary>
        <p className="field-help"><span id="backup-scope">Keep backups in secure staff storage. Plaintext JSON files are unencrypted. Backups leave out drafts.</span> The current session {activeStale ? "differs from a changed or removed saved copy" : dirty ? "includes unsaved changes" : activeLocal ? "matches the saved version known in this tab" : "is a working copy"}. A saved backup uses the selected saved copy after checking it. Finish edits first. Review a backup before opening it as unverified evidence.</p>
        <ReviewAnnouncements label="Backup review" busy={backupBusy} summary={backupReview?.summary ?? ""} blocked={backupReview?.blocked ?? false} />
        <div className="receipt-actions">
          <button type="button" className="secondary-button" aria-label={`Download current session “${workspace.name}”`} disabled={busy || backupBusy} aria-describedby="backup-scope" onClick={() => downloadBackup("session")}>Download current session</button>
          <button type="button" className="secondary-button" aria-label={selected ? `Download selected saved backup “${selected.name}”` : "Download selected saved backup"} disabled={busy || backupBusy || !selected} aria-describedby="backup-scope" onClick={() => downloadBackup("selected")}>Download selected saved backup</button>
          <label className="backup-file"><span>Review backup</span><input type="file" accept=".json,application/json" disabled={busy || backupBusy} onChange={selectBackup} /></label>
        </div>
        {slotError && <p role="status" className="field-help">{slotError}</p>}
        {slots.length > 0 && <div className="legacy-slots">
          <p className="field-help">Earlier browser slots have no verified snapshot of the last saved state. Review creates an unverified copy and leaves the original in place.</p>
          <div className="edit-actions">{slots.map(slot => <button type="button" key={slot} className="chain-action" disabled={busy || backupBusy}
            onClick={event => void prepareBackupReview(event.currentTarget, () => reviewLegacySlot(slot))}>Review slot {slot}</button>)}</div>
          <details>
            <summary>Manage earlier slots</summary>
            <div className="edit-actions">{slots.map(slot => <button type="button" key={slot} className="text-button" disabled={busy || backupBusy}
              onClick={event => void removeSlot(slot, event.currentTarget)}>Delete slot {slot}</button>)}</div>
          </details>
        </div>}
        {backupReview && <div className={backupReview.blocked ? "backup-review blocked" : "backup-review ready"}>
          <strong>{backupReview.filename}</strong>
          <span>{backupReview.summary}</span>
          {backupReview.workspace?.audit[0]?.action === "Start unverified slot recovery" && <p className="field-help">The original log has too little room to record recovery. This copy starts a linked log. Keep the original slot for its complete history.</p>}
          {backupReview.envelope?.snapshot.auditCount === MAX_AUDIT_EVENTS && <p className="field-help">The audit log is full. Opening starts a successor with a new log linked to the original. Keep this file for its full history.</p>}
          {!backupReview.blocked && <EvidenceDispositionForm source="backup" busy={busy || backupBusy} onSubmit={openReviewedBackup} />}
        </div>}
      </details>
      <button type="button" className="secondary-button" disabled={busy || backupBusy} onClick={onReset}>Start blank working copy</button>
      <details className="storage-details">
        <summary>Storage and integrity</summary>
        <dl>
          <div><dt>Active revision</dt><dd><code>{workspace.activeRevisionId}</code></dd></div>
          <div><dt>Last saved</dt><dd>{activeLocal ? formatTime(activeLocal.savedAt) : "This tab only"}</dd></div>
          <div><dt>Persistence</dt><dd>{storageStatus.persisted === true ? "Durable storage granted" : storageStatus.persisted === false ? "Browser may evict under storage pressure" : "Not reported"}</dd></div>
          <div><dt>Browser usage</dt><dd>{storageStatus.usage === null || storageStatus.quota === null ? "Not reported" : `${formatBytes(storageStatus.usage)} of ${formatBytes(storageStatus.quota)}`}</dd></div>
        </dl>
        <div className="integrity-row">
          <span className={`audit-result ${auditState}`}>{auditState === "idle" ? "Full check in progress" : auditState === "valid" ? "Internally consistent; not authenticated" : "Mismatch detected"}</span>
          <button type="button" className="secondary-button" disabled={busy} onClick={onVerify}>Verify integrity</button>
        </div>
        <div className="edit-actions">
          {storageStatus.persisted === false && <button type="button" className="secondary-button" onClick={onRequestDurable}>Request durable storage</button>}
        </div>
        <RecentEvents key={workspace.audit.at(-1)?.hash} events={workspace.audit} />
        <details className="safeguards">
          <summary>Safeguards</summary>
          <p className="field-help">Files are read in your browser. Imports have size and structure limits. Unsafe links, external entities and unsupported markup are rejected. Review a file before adding it to a workspace.</p>
          <p className="field-help">Restoring a revision keeps the previous history. Integrity checks can detect changes but cannot establish authorship. Saved data and downloads are unencrypted. Keep private information on a protected device.</p>
          <p className="field-help">The app uses local fonts and has no analytics or tracking cookies. Converting a file leaves this workspace untouched.</p>
        </details>
        <div className="storage-removal">
          <button type="button" className="text-button" disabled={busy || backupBusy || storageQuarantined || (!manifests.length && !slots.length)} onClick={async () => { await onForget(); await refreshSlots(); }}>Delete all local workspaces</button>
        </div>
      </details>
    </section>
  );
}

function RecentEvents({ events }: { events: Workspace["audit"] }) {
  const [page, setPage] = useState(0);
  const recent = paginate([...events].reverse(), page, 12);
  return <details className="recent-events">
    <summary>Recent events ({events.length})</summary>
    <ol reversed start={recent.total - recent.page * 12}>
      {recent.items.map(event => <li key={event.hash}>
        <details>
          <summary>{event.action} · {event.outcome} <code>{event.hash.slice(0, 10)}</code></summary>
          <p>{formatTime(event.at)} · {event.role} · {event.target}</p>
          <code>{event.hash}</code>
        </details>
      </li>)}
    </ol>
    <ListPager pagination={recent} onPage={setPage} />
  </details>;
}

function StorageQuarantine({ inspection, busy, onNotice, onRefresh }: { inspection: LocalWorkspaceStorageInspection; busy: boolean; onNotice: (message: string) => void; onRefresh: () => Promise<void> }) {
  const choices = inspection.quarantine.flatMap((entry) => entry.workspaceId
    ? entry.generations.map((generation) => ({ workspaceId: entry.workspaceId!, generation, key: `${entry.workspaceId}:${generation}` }))
    : []);
  const [choiceKey, setChoiceKey] = useState(choices[0]?.key ?? "");
  const [candidate, setCandidate] = useState<LocalWorkspaceRecoveryCandidate | null>(null);
  const [candidateStatus, setCandidateStatus] = useState("");
  const [newName, setNewName] = useState("");
  const [working, setWorking] = useState(false);
  useDraftLossGuard(Boolean(newName), () => setNewName(""));
  const choice = choices.find((item) => item.key === choiceKey) ?? choices[0];

  async function inspectCandidate() {
    if (!choice || working) return;
    setWorking(true);
    setCandidate(null);
    setCandidateStatus("Inspecting selected generation…");
    try {
      const next = await inspectLocalWorkspaceRecoveryCandidate(choice.workspaceId, choice.generation);
      setCandidate(next);
      setCandidateStatus(next ? "Internally consistent recovery candidate; authenticity and completeness are not established." : "This generation did not verify and cannot be reconstructed.");
    } catch (error) {
      setCandidateStatus(error instanceof Error ? error.message : "The selected generation could not be inspected safely.");
    } finally {
      setWorking(false);
    }
  }

  async function reconstructCandidate() {
    if (!candidate || !newName.trim() || working) return;
    if (!confirm(`Create “${newName.trim()}” from this verified generation? The quarantined source will remain unchanged.`)) return;
    setWorking(true);
    try {
      const reconstructed = await reconstructLocalWorkspaceFromQuarantine(candidate.workspaceId, candidate.generation, candidate.payloadDigest, newName);
      await onRefresh();
      setNewName("");
      onNotice(`Created “${reconstructed.name}” from verified quarantined generation ${candidate.generation}. The original quarantine remains unchanged.`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "The verified generation could not be reconstructed safely.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="storage-quarantine" role="alert" aria-labelledby="storage-quarantine-title" aria-busy={working}>
      <h3 id="storage-quarantine-title">Storage inspection required</h3>
      <ul>
        {inspection.quarantine.map((entry, index) => <li key={`${entry.workspaceId ?? "invalid"}-${index}`}><strong>{entry.workspaceId ?? "Invalid generation index"}</strong><span>{entry.reasons.map(quarantineReasonLabel).join(" · ")}</span><small>Generations: {entry.generations.length ? entry.generations.join(", ") : "none"}</small></li>)}
      </ul>
      {choices.length ? (
        <div className="quarantine-recovery">
          <label className="property-row"><span>Recovery candidate</span><select value={choice?.key ?? ""} disabled={busy || working} onChange={(event) => { setChoiceKey(event.target.value); setCandidate(null); setCandidateStatus(""); setNewName(""); }}>{choices.map((item) => <option key={item.key} value={item.key}>{item.workspaceId} · generation {item.generation}</option>)}</select></label>
          <button type="button" className="secondary-button" disabled={busy || working || !choice} onClick={inspectCandidate}>Inspect candidate</button>
          <div className="quarantine-status" role="status" aria-live="polite" aria-atomic="true">{candidateStatus}</div>
          {candidate && <dl className="quarantine-candidate"><div><dt>Name</dt><dd>{candidate.name}</dd></div><div><dt>Digest</dt><dd><code>{candidate.payloadDigest}</code></dd></div><div><dt>Contents</dt><dd>{candidate.recordCount} catalog · {candidate.archiveCount} archival · {candidate.serviceCount} service · {candidate.incidentCount} incidents</dd></div></dl>}
          {candidate && <div className="quarantine-reconstruct"><label className="inline-entry"><span>New workspace name</span><InlineInput data-unsaved={Boolean(newName) || undefined} value={newName} maxLength={120} onValue={next => setNewName(next)} /></label><button type="button" disabled={busy || working || !newName.trim()} onClick={reconstructCandidate}>Create reconstruction</button></div>}
        </div>
      ) : <p>No generation is available for reconstruction.</p>}
    </section>
  );
}

function quarantineReasonLabel(reason: LocalWorkspaceStorageInspection["quarantine"][number]["reasons"][number]): string {
  return ({
    "invalid-manifest": "Invalid manifest",
    "missing-manifest": "Missing manifest",
    "unreferenced-generation": "Unreferenced generation",
    "missing-active-generation": "Missing active generation",
    "missing-previous-generation": "Missing previous generation",
    "invalid-generation-index": "Invalid generation index",
  } as const)[reason];
}

function ReviewAnnouncements({ label, busy, summary, blocked }: { label: string; busy: boolean; summary: string; blocked: boolean }) {
  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{busy ? `${label} in progress.` : blocked ? "" : summary}</div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">{!busy && blocked ? summary : ""}</div>
    </>
  );
}

function EvidenceDispositionForm({ source, busy, onSubmit, onBack }: { source: "catalog" | "archive" | "backup"; busy: boolean; onBack?: () => void; onSubmit: (disposition: EvidenceDispositionInput, dispositionId: string) => Promise<unknown> }) {
  const [decision, setDecision] = useState<"" | EvidenceDispositionInput["decision"]>("");
  const previewId = useId();
  const admission = {
    catalog: "Add these records to this workspace as unverified. A duplicate identifier or record limit can prevent the whole import.",
    archive: "Add the archival schema and its records as unverified. A matching schema or record ID can prevent the whole import.",
    backup: "Open this unverified backup in place of your current workspace. Unsaved changes will be lost. Saved workspaces stay intact.",
  }[source];
  const preview = decision === "admit-unverified" ? admission
    : decision === "reject" ? "Record why you declined the file. Existing records stay as they are."
    : decision === "withdraw" ? "Record that you ended this review without accepting or rejecting the file. Earlier imports stay in place."
    : "Choose a decision to see what it will do.";
  const action = decision === "admit-unverified" ? (source === "backup" ? "Open backup…" : "Import as unverified")
    : decision === "reject" ? "Record rejection"
    : decision === "withdraw" ? "Record withdrawal"
    : "Record decision";
  const [claimedOrigin, setClaimedOrigin] = useState<"" | EvidenceDispositionInput["claimedOrigin"]>("");
  const [custodyNote, setCustodyNote] = useState("");
  const [actorRoleClaim, setActorRoleClaim] = useState("");
  const [rationale, setRationale] = useState("");
  const [policyReference, setPolicyReference] = useState("");
  const unsaved = Boolean(decision || claimedOrigin || custodyNote || actorRoleClaim || rationale || policyReference);
  const dispositionId = useDraftRegistration(unsaved, () => {
    setDecision(""); setClaimedOrigin(""); setCustodyNote("");
    setActorRoleClaim(""); setRationale(""); setPolicyReference("");
  });
  return (
    <form className="evidence-disposition" data-unsaved={unsaved || undefined} onSubmit={async (event) => {
      event.preventDefault();
      if (!decision || !claimedOrigin) return;
      await onSubmit({ decision, claimedOrigin, custodyNote, actorRoleClaim, rationale, policyReference, atBrowser: new Date().toISOString(), timeBasis: EVIDENCE_TIME_BASIS }, dispositionId);
    }}>
      <p className="field-help">The file passed a format check. Its accuracy, completeness, custody and authority remain unverified. All fields are required.</p>
      <fieldset className="editor-fields property-group" disabled={busy}>
        <legend className="sr-only">Review decision</legend>
        <label className="property-row"><span>Your decision</span><select aria-describedby={previewId} value={decision} onChange={(event) => setDecision(event.target.value as typeof decision)} required><option value="">Choose…</option><option value="admit-unverified">{source === "backup" ? "Open as unverified" : "Import as unverified"}</option><option value="reject">Reject this file</option><option value="withdraw">Withdraw from review</option></select></label>
        <p className="field-help" id={previewId} role="status" aria-atomic="true">{preview}</p>
        <label className="property-row"><span>File source</span><select value={claimedOrigin} onChange={(event) => setClaimedOrigin(event.target.value as typeof claimedOrigin)} required><option value="">Choose…</option><option value="unknown">Unknown</option><option value="direct-export">Direct export</option><option value="transferred-copy">Copy received from someone else</option><option value="other">Other</option></select></label>
        <label className="property-row"><span>Custody note</span><InlineText placeholder="How did the file reach you?" value={custodyNote} onValue={next => setCustodyNote(next)} maxLength={2000} rows={2} required /></label>
        <label className="property-row"><span>Your role</span><InlineInput placeholder="e.g. Cataloging librarian" value={actorRoleClaim} onValue={next => setActorRoleClaim(next)} maxLength={200} required /></label>
        <label className="property-row"><span>Reason</span><InlineText placeholder="What led you to this decision?" value={rationale} onValue={next => setRationale(next)} maxLength={2000} rows={2} required /></label>
        <label className="property-row"><span>Policy or ticket</span><InlineInput placeholder="Policy name or ticket number" value={policyReference} onValue={next => setPolicyReference(next)} maxLength={500} required /></label>
      </fieldset>
      <div className="edit-actions">
        {onBack && <button className="secondary-button" type="button" disabled={busy} onClick={onBack}>Back to review</button>}
        <button type="submit" aria-describedby={previewId} disabled={busy || !decision || !claimedOrigin}>{action}</button>
      </div>
    </form>
  );
}

function ImportReviewCard({ review }: { review: ImportReview }) {
  const [page, setPage] = useState(0);
  const findingPagination = paginate(review.findings, page);
  return (
    <div className="import-review">
      <dl>
        <div><dt>File</dt><dd>{review.filename}</dd></div>
        <div><dt>Format</dt><dd>{review.format}</dd></div>
        <div><dt>Records</dt><dd>{review.records.length}</dd></div>
      </dl>
      <details className="file-digest"><summary>SHA-256</summary><code>{review.digest || "—"}</code></details>
      <div className={review.blocked ? "review-state blocked" : "review-state ready"}>{review.summary}</div>
      {review.findings.length > 0 && <details><summary>Findings ({review.findings.length})</summary><ul className="compact-list">{findingPagination.items.map((finding) => <li key={finding.id}><strong>{finding.code}</strong> · {finding.label}<span>{finding.detail}</span></li>)}</ul><ListPager pagination={findingPagination} onPage={setPage} /></details>}
    </div>
  );
}

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path d="M18 12H9v40h9M46 12h9v40h-9" fill="none" stroke="currentColor" strokeWidth="5" />
      <path d="M24 22h16M24 32h12M24 42h16" fill="none" stroke="var(--ink)" strokeWidth="4" />
      <circle cx="44" cy="32" r="4" fill="var(--red)" />
    </svg>
  );
}

function Empty({ label }: { label: string }) { return <p className="empty-state">{label}</p>; }

function ListPager({ pagination, onPage }: { pagination: PageSlice<unknown>; onPage: (page: number) => void }) {
  if (pagination.pages <= 1) return null;
  return (
    <nav className="list-pager" aria-label="Result pages">
      <button type="button" className="secondary-button" disabled={pagination.page === 0} onClick={() => onPage(pagination.page - 1)}>Previous</button>
      <span aria-live="polite">{pagination.start}–{pagination.end} of {pagination.total}</span>
      <button type="button" className="secondary-button" disabled={pagination.page >= pagination.pages - 1} onClick={() => onPage(pagination.page + 1)}>Next</button>
    </nav>
  );
}

function hasWorkspaceContent(workspace: Workspace | null): boolean {
  if (!workspace) return false;
  const revision = activeRevision(workspace);
  return revision.records.length > 0
    || workspace.incidents.length > 0
    || (revision.archiveSchemas?.length ?? 0) > 0
    || (revision.archiveUnits?.length ?? 0) > 0
    || (revision.serviceRecords?.length ?? 0) > 0
    || Object.values(revision.config).some((value) => value.trim().length > 0);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
}

function makeHtmlArtifact(filename: string, html: string, download: boolean): PreparedArtifact {
  return { file: new File([html], filename, { type: REPORT_MIME }), disposition: download ? "download" : "open" };
}

function makeTextArtifact(filename: string, text: string, type: string): PreparedArtifact {
  return { file: new File([text], filename, { type: type.includes("charset=") ? type : type + ";charset=utf-8" }), disposition: "download" };
}

function downloadText(filename: string, text: string, type: string) {
  activateBrowserFile(new File([text], filename, { type: type + ";charset=utf-8" }), "download");
}
