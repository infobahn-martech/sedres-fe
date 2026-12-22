import { useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { FiCheckCircle, FiCopy, FiRefreshCw, FiSearch, FiShield, FiUpload, FiUploadCloud, FiUsers, FiX } from "react-icons/fi";
import { notify } from "@/components/Toaster";
import TabEmptyState from "@/components/TabEmptyState";
import DocumentPreview from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/appointment/documentLibrary/DocumentPreview";
import groService from "@/services/groService";
import {
  firstNonEmptyGroDisplay,
  formatGroDateTimeDisplay,
  getDocumentFileTypeIcon,
  groApiErrorMessage,
  groPassCrewRowFields,
  groPassStatusBadgeTone,
} from "./groCardUtils";
import GroBulkPassUploadModal from "./GroBulkPassUploadModal";

/**
 * zawil — one pass per crew: single upload per crew + bulk (AI matches files to crew by call).
 * cg    — one pass covers every crew on the request: a single upload sent with all crew ids.
 */
const VARIANTS = {
  zawil: { passLabel: "Zawil Pass", perCrew: true },
  cg: { passLabel: "CG Pass", perCrew: false },
};

// Document Library preview speaks its own file-type vocabulary.
const LIBRARY_TYPE_BY_KIND = { pdf: "pdf", word: "doc", excel: "xls", image: "image", mail: "msg" };

const crewKey = (crew, index) => String(crew?.crew_pass_id ?? crew?.crew_id ?? index);

const hasCrewPassId = (crew) => crew?.crew_pass_id != null && String(crew.crew_pass_id).trim() !== "";

const passDocumentUrl = (crew) =>
  [crew?.document_url, crew?.document_copy]
    .map((v) => (v != null ? String(v).trim() : ""))
    .find((v) => /^https?:\/\//i.test(v)) || "";

const initials = (name) =>
  String(name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("") || "?";

const toLibraryDocument = (crew, id, fallbackName) => {
  const url = passDocumentUrl(crew);
  const fileName = decodeURIComponent(url.split("/").pop() || fallbackName);
  const type = LIBRARY_TYPE_BY_KIND[getDocumentFileTypeIcon(fileName, url, crew)] ?? "file";
  return {
    id,
    type,
    fileType: type,
    name: fileName,
    date: crew?.completed_date || crew?.issue_date || "",
    previewUrl: url,
  };
};

// Copies a crew detail to the clipboard; nothing to copy for the "-" placeholder.
function CopyButton({ value, label }) {
  if (!value || value === "-") return null;
  const copy = () => {
    if (!navigator?.clipboard?.writeText) return;
    navigator.clipboard
      .writeText(value)
      .then(() => notify(`${label} copied`, "success"))
      .catch(() => notify(`Could not copy ${label.toLowerCase()}`, "error"));
  };
  return (
    <button
      type="button"
      className="btn btn-link p-0 border-0 flex-shrink-0 lh-1 text-muted"
      onClick={copy}
      title={`Copy ${label}`}
      aria-label={`Copy ${label}`}
    >
      <FiCopy size={13} aria-hidden />
    </button>
  );
}

CopyButton.propTypes = { value: PropTypes.string, label: PropTypes.string.isRequired };

const statusBadge = (status) => (
  <span className={`gro-pass-status-badge gro-pass-status-badge--${groPassStatusBadgeTone(status)}`}>{status}</span>
);

/**
 * Crew tab of the Zawil Pass / CG Pass task cards, laid out like the Documents tab: the call's
 * `pass_crew` (from get_call_detail_by_id) on the left, the pass on the right.
 */
export default function PassCrewPanel({ variant, callId, passCrew, loading = false, navigation = null, onUploaded }) {
  const { passLabel, perCrew } = VARIANTS[variant];
  const [search, setSearch] = useState("");
  const [selectedKey, setSelectedKey] = useState(null);
  const [uploadingKey, setUploadingKey] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const fileInputRef = useRef(null);
  const listRef = useRef(null);

  const rows = useMemo(
    () => (Array.isArray(passCrew) ? passCrew : []).map((crew, index) => ({ crew, key: crewKey(crew, index) })),
    [passCrew]
  );
  const total = rows.length;
  const uploadedCount = useMemo(() => rows.filter(({ crew }) => passDocumentUrl(crew)).length, [rows]);

  const term = search.trim().toLowerCase();
  const visibleRows = useMemo(() => {
    if (!term) return rows;
    return rows.filter(({ crew }) =>
      [crew?.crew_name, crew?.passport_no, crew?.nationality, crew?.rank, crew?.pass_no].some((v) =>
        String(v ?? "").toLowerCase().includes(term)
      )
    );
  }, [rows, term]);

  // Per-crew passes: keep a valid selection (the current one if still listed, else the first crew).
  useEffect(() => {
    if (!perCrew) return;
    if (visibleRows.some((row) => row.key === selectedKey)) return;
    setSelectedKey(visibleRows[0]?.key ?? null);
  }, [perCrew, visibleRows, selectedKey]);

  const selected = perCrew ? rows.find((row) => row.key === selectedKey) ?? null : null;
  const selectedCrew = selected?.crew ?? null;
  const selectedFields = selectedCrew ? groPassCrewRowFields(selectedCrew) : null;

  // Shared pass (CG): the crew row that carries the uploaded document, else the first crew.
  const sharedSource = useMemo(
    () => (perCrew ? null : rows.find(({ crew }) => passDocumentUrl(crew)) ?? rows[0] ?? null),
    [perCrew, rows]
  );

  // Pass shown in the right pane: the selected crew's (Zawil) or the shared one (CG).
  const paneSource = perCrew ? selected : sharedSource;
  const paneDocUrl = paneSource ? passDocumentUrl(paneSource.crew) : "";
  const libraryDocument = useMemo(
    () => (paneSource && paneDocUrl ? toLibraryDocument(paneSource.crew, `${variant}-${paneSource.key}`, passLabel) : null),
    [paneSource, paneDocUrl, variant, passLabel]
  );

  const isBusy = uploadingKey != null || bulkSubmitting;
  const canUpload = callId != null && callId !== "";
  const uploadKey = perCrew ? selected?.key ?? null : "all";
  const canUploadPane = !isBusy && canUpload && (perCrew ? Boolean(selectedCrew) && hasCrewPassId(selectedCrew) : total > 0);
  const isUploadingPane = uploadingKey != null && uploadingKey === uploadKey;

  const uploadPane = async (file) => {
    if (!file || !canUploadPane || uploadKey == null) return;
    setUploadingKey(uploadKey);
    try {
      // Both AI endpoints: { <variant>_document[], call_id, crew_pass_id? }. Zawil targets the
      // selected crew's pass; CG is one pass for the whole call, so no crew_pass_id.
      const formData = new FormData();
      formData.append(perCrew ? "zawil_document[]" : "cg_document[]", file);
      formData.append("call_id", String(callId));
      if (perCrew) {
        formData.append("crew_pass_id", String(selectedCrew.crew_pass_id));
        await groService.uploadZawilPassAi(formData);
      } else {
        await groService.uploadCgPassAi(formData);
      }
      notify(`${passLabel} uploaded successfully.`, "success");
      await onUploaded?.();
    } catch (err) {
      notify(groApiErrorMessage(err, "Upload failed."), "error");
    } finally {
      setUploadingKey(null);
    }
  };

  const browse = () => {
    if (!canUploadPane) return;
    if (fileInputRef.current) fileInputRef.current.value = "";
    fileInputRef.current?.click();
  };

  const handleBulkSubmit = async (files) => {
    if (!files?.length || bulkSubmitting) return;
    setBulkSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("call_id", String(callId));
      files.forEach((file) => formData.append("zawil_document[]", file));
      await groService.uploadZawilPassAi(formData);
      notify(`${passLabel} uploaded successfully.`, "success");
      setShowBulkModal(false);
      await onUploaded?.();
    } catch (err) {
      notify(groApiErrorMessage(err, "Upload failed."), "error");
    } finally {
      setBulkSubmitting(false);
    }
  };

  // Up / Down moves through the list like the Documents tab.
  const handleListKeyDown = (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const index = visibleRows.findIndex((row) => row.key === selectedKey);
    const next = visibleRows[Math.min(visibleRows.length - 1, Math.max(0, index + (e.key === "ArrowDown" ? 1 : -1)))];
    if (!next) return;
    setSelectedKey(next.key);
    listRef.current?.querySelector(`[data-row-key="${CSS.escape(next.key)}"]`)?.focus();
  };

  const paneCrew = paneSource?.crew ?? null;
  const facts = !paneCrew
    ? []
    : perCrew
      ? [
          { label: "Date of Birth", value: firstNonEmptyGroDisplay(paneCrew.date_of_birth), copy: true },
          { label: "Passport", value: selectedFields.passport, copy: true },
          { label: "Nationality", value: selectedFields.nationality, copy: true },
          { label: "Iqama / Visa No", value: firstNonEmptyGroDisplay(paneCrew.iqama_no, paneCrew.visa_no), copy: true },
          { label: "Rank", value: selectedFields.rank },
          { label: "Movement", value: selectedFields.movementType },
          { label: "Pass No", value: firstNonEmptyGroDisplay(paneCrew.pass_no) },
          { label: "Issue Date", value: formatGroDateTimeDisplay(paneCrew.issue_date) || "-" },
          { label: "Work Order", value: firstNonEmptyGroDisplay(paneCrew.wo_number) },
          { label: "Requested", value: formatGroDateTimeDisplay(paneCrew.requested_date) || "-" },
        ]
      : [
          { label: "Pass No", value: firstNonEmptyGroDisplay(paneCrew.pass_no) },
          { label: "Issue Date", value: formatGroDateTimeDisplay(paneCrew.issue_date) || "-" },
          { label: "Work Order", value: firstNonEmptyGroDisplay(paneCrew.wo_number) },
          { label: "Requested", value: formatGroDateTimeDisplay(paneCrew.requested_date) || "-" },
        ];

  const paneTitle = perCrew ? selectedFields?.crewName : passLabel;
  const paneStatus = perCrew ? selectedFields?.status : paneCrew ? groPassCrewRowFields(paneCrew).status : "";
  const dropText = isUploadingPane
    ? "Reading the pass details, this may take a moment."
    : perCrew
      ? `Drop the pass for ${selectedFields?.crewName} here, or click to browse.`
      : `One ${passLabel} covers all ${total} crew. Drop it here, or click to browse.`;

  const renderRowContent = (f) => (
    <>
      <span className="gro-zawil-crew-avatar" aria-hidden>
        {initials(f.crewName)}
      </span>
      <span className="gro-docs-lib-row-main">
        <span className="gro-docs-lib-row-name" title={f.crewName}>
          {f.crewName}
        </span>
        <span className="gro-docs-lib-row-meta">
          {statusBadge(f.status)}
          <span className="gro-docs-lib-row-file">
            {[f.rank, f.nationality, f.movementType, f.passport].filter((v) => v && v !== "-").join(" · ")}
          </span>
        </span>
      </span>
    </>
  );

  return (
    <div className="gro-crew-immigration-panel gro-crew-imm-panel gro-crew-imm-panel--docs">
      <div className="gro-crew-immigration-toolbar gro-crew-imm-toolbar">
        <div className="gro-crew-imm-toolbar-group">
          {navigation ? (
            <>
              {navigation}
              <span className="gro-crew-imm-toolbar-divider" aria-hidden />
            </>
          ) : null}
          {loading ? (
            <span className="gro-skeleton gro-skel-on-brand gro-skel-pill" aria-hidden="true" />
          ) : total > 0 ? (
            <span
              className={`gro-crew-imm-band-stat${uploadedCount === total ? " gro-crew-imm-band-stat--done" : ""}`}
              aria-live="polite"
            >
              <FiCheckCircle aria-hidden />
              {perCrew
                ? `${uploadedCount} of ${total} uploaded`
                : uploadedCount > 0
                  ? `${passLabel} uploaded · ${total} crew`
                  : `${total} crew · ${passLabel} pending`}
            </span>
          ) : null}
        </div>

        <div className="gro-crew-imm-toolbar-group gro-crew-imm-toolbar-group--end">
          {total > 0 ? (
            <label className="gro-crew-imm-search">
              <FiSearch aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search crew…"
                aria-label="Search crew"
              />
              {search ? (
                <button
                  type="button"
                  className="gro-crew-imm-search-clear"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                >
                  <FiX />
                </button>
              ) : null}
            </label>
          ) : null}
          {total > 0 && perCrew ? (
            <div className="gro-pass-segments gro-crew-imm-actions">
              <button
                type="button"
                className="gro-pass-segment gro-crew-change-action-btn gro-zawil-crew-bulk-btn"
                disabled={!canUpload || isBusy}
                onClick={() => setShowBulkModal(true)}
              >
                <FiUploadCloud aria-hidden />
                Bulk Upload
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {!loading && total === 0 ? (
        <div className="gro-docs-lib-none">
          <TabEmptyState
            variant="documents"
            title="No crew yet"
            description={`Crew requested for a ${passLabel} on this call will appear here, ready for pass upload.`}
            hints={
              perCrew
                ? [
                    { icon: FiUsers, label: "Crew list" },
                    { icon: FiUpload, label: "Single upload" },
                    { icon: FiUploadCloud, label: "Bulk upload" },
                  ]
                : [
                    { icon: FiUsers, label: "Crew list" },
                    { icon: FiShield, label: `One ${passLabel} for all crew` },
                  ]
            }
          />
        </div>
      ) : (
        <div className="gro-docs-lib">
          <section className="gro-docs-lib-list" aria-label="Crew">
            {loading ? (
              <div className="gro-docs-lib-message" role="status">
                <span className="gro-skel-spinner" aria-hidden="true" />
                Loading crew…
              </div>
            ) : visibleRows.length === 0 ? (
              <div className="gro-docs-lib-message">{`No crew match “${search.trim()}”.`}</div>
            ) : perCrew ? (
              <div ref={listRef} role="listbox" aria-label="Crew" onKeyDown={handleListKeyDown}>
                {visibleRows.map(({ crew, key }) => {
                  const f = groPassCrewRowFields(crew);
                  const isSelected = key === selectedKey;
                  return (
                    <div key={key} className={`gro-docs-lib-row${isSelected ? " is-selected" : ""}`}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        tabIndex={isSelected ? 0 : -1}
                        data-row-key={key}
                        className="gro-docs-lib-row-select"
                        onClick={() => setSelectedKey(key)}
                      >
                        {renderRowContent(f)}
                      </button>
                      <PassFlag uploaded={Boolean(passDocumentUrl(crew))} />
                    </div>
                  );
                })}
              </div>
            ) : (
              <ul className="gro-zawil-crew-static-list" aria-label="Crew">
                {visibleRows.map(({ crew, key }) => (
                  <li key={key} className="gro-docs-lib-row">
                    <div className="gro-docs-lib-row-select gro-zawil-crew-static-row">
                      {renderRowContent(groPassCrewRowFields(crew))}
                    </div>
                    <PassFlag uploaded={Boolean(passDocumentUrl(crew))} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="gro-docs-lib-preview gro-zawil-crew-detail" aria-label={`${passLabel} details`}>
            {loading || !paneCrew ? (
              <div className="gro-docs-lib-empty">
                <FiUsers aria-hidden />
                <p className="gro-docs-lib-empty-text">{loading ? "Loading…" : "Select a crew member."}</p>
              </div>
            ) : (
              <>
                <div className="gro-zawil-crew-detail-head">
                  <span className="gro-zawil-crew-avatar gro-zawil-crew-avatar--lg" aria-hidden>
                    {perCrew ? initials(paneTitle) : <FiShield />}
                  </span>
                  <div className="gro-zawil-crew-detail-title">
                    <p className="gro-zawil-crew-detail-name d-flex align-items-center gap-2" title={paneTitle}>
                      <span className="text-truncate">{paneTitle}</span>
                      {perCrew ? <CopyButton value={paneTitle} label="Crew name" /> : null}
                    </p>
                    <span className="gro-zawil-crew-detail-sub">
                      {statusBadge(paneStatus)}
                      {perCrew ? null : <span>{`Covers ${total} crew`}</span>}
                    </span>
                  </div>
                  {paneDocUrl ? (
                    <button type="button" className="gro-zawil-crew-reupload-btn" disabled={!canUploadPane} onClick={browse}>
                      {isUploadingPane ? (
                        <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true" />
                      ) : (
                        <FiRefreshCw aria-hidden />
                      )}
                      Re-upload
                    </button>
                  ) : null}
                </div>

                <dl className="gro-zawil-crew-facts">
                  {facts.map(({ label, value, copy }) => (
                    <div key={label} className="gro-zawil-crew-fact">
                      <dt>{label}</dt>
                      <dd title={value} className="d-flex align-items-center gap-2">
                        <span className="text-truncate">{value}</span>
                        {copy ? <CopyButton value={value} label={label} /> : null}
                      </dd>
                    </div>
                  ))}
                </dl>

                {paneDocUrl ? (
                  <DocumentPreview document={libraryDocument} />
                ) : (
                  <div className="gro-zawil-crew-drop-wrap">
                    <button
                      type="button"
                      className={`gro-zawil-crew-drop${isDragOver ? " is-dragover" : ""}`}
                      disabled={!canUploadPane}
                      title={perCrew && !hasCrewPassId(selectedCrew) ? "Missing crew pass id." : undefined}
                      onClick={browse}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (canUploadPane) setIsDragOver(true);
                      }}
                      onDragLeave={() => setIsDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragOver(false);
                        uploadPane(e.dataTransfer?.files?.[0]);
                      }}
                    >
                      {isUploadingPane ? (
                        <span className="spinner-border" role="status" aria-hidden="true" />
                      ) : (
                        <FiUploadCloud aria-hidden />
                      )}
                      <span className="gro-zawil-crew-drop-title">
                        {isUploadingPane ? `Uploading ${passLabel}…` : `Upload ${passLabel}`}
                      </span>
                      <span className="gro-zawil-crew-drop-text">{dropText}</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        className="gro-premium-upload-input-hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          uploadPane(file);
        }}
      />

      {showBulkModal ? (
        <GroBulkPassUploadModal
          title={`Bulk Upload ${passLabel}`}
          submitting={bulkSubmitting}
          onSubmit={handleBulkSubmit}
          onClose={() => setShowBulkModal(false)}
        />
      ) : null}
    </div>
  );
}

function PassFlag({ uploaded }) {
  return (
    <span
      className={`gro-zawil-crew-pass-flag${uploaded ? " is-uploaded" : ""}`}
      title={uploaded ? "Pass uploaded" : "Pass not uploaded"}
    >
      {uploaded ? <FiCheckCircle aria-hidden /> : <FiUpload aria-hidden />}
      {uploaded ? "Uploaded" : "Awaiting pass"}
    </span>
  );
}

PassFlag.propTypes = { uploaded: PropTypes.bool.isRequired };

PassCrewPanel.propTypes = {
  variant: PropTypes.oneOf(Object.keys(VARIANTS)).isRequired,
  callId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  passCrew: PropTypes.array,
  loading: PropTypes.bool,
  navigation: PropTypes.node,
  onUploaded: PropTypes.func,
};
