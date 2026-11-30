import { useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { FiCheckCircle, FiRefreshCw, FiSearch, FiUpload, FiUploadCloud, FiUsers, FiX } from "react-icons/fi";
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

// Document Library preview speaks its own file-type vocabulary.
const LIBRARY_TYPE_BY_KIND = { pdf: "pdf", word: "doc", excel: "xls", image: "image", mail: "msg" };

const crewKey = (crew, index) => String(crew?.crew_pass_id ?? crew?.crew_id ?? index);

const hasCrewId = (crew) => crew?.crew_id != null && String(crew.crew_id).trim() !== "";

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

const toLibraryDocument = (crew, key) => {
  const url = passDocumentUrl(crew);
  const fileName = decodeURIComponent(url.split("/").pop() || "Zawil Pass");
  const type = LIBRARY_TYPE_BY_KIND[getDocumentFileTypeIcon(fileName, url, crew)] ?? "file";
  return {
    id: `zawil-${key}`,
    type,
    fileType: type,
    name: fileName,
    date: crew?.completed_date || crew?.issue_date || "",
    previewUrl: url,
  };
};

/**
 * Crew tab of the Zawil Pass task card, laid out like the Documents tab: the call's
 * `pass_crew` (from get_call_detail_by_id) on the left, the selected crew's details and
 * Zawil Pass on the right. Single upload from the detail pane, bulk upload from the band
 * (AI-read, same endpoint as the Crew Change stage).
 */
export default function ZawilPassCrewPanel({ callId, passCrew, loading = false, navigation = null, onUploaded }) {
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

  // Keep a valid selection: the current one if still listed, else the first crew.
  useEffect(() => {
    if (visibleRows.some((row) => row.key === selectedKey)) return;
    setSelectedKey(visibleRows[0]?.key ?? null);
  }, [visibleRows, selectedKey]);

  const selected = useMemo(() => rows.find((row) => row.key === selectedKey) ?? null, [rows, selectedKey]);
  const selectedCrew = selected?.crew ?? null;
  const selectedFields = selectedCrew ? groPassCrewRowFields(selectedCrew) : null;
  const selectedDocUrl = selectedCrew ? passDocumentUrl(selectedCrew) : "";
  const libraryDocument = useMemo(
    () => (selected && selectedDocUrl ? toLibraryDocument(selected.crew, selected.key) : null),
    [selected, selectedDocUrl]
  );

  const isBusy = uploadingKey != null || bulkSubmitting;
  const canUpload = callId != null && callId !== "";
  const canUploadSelected = Boolean(selectedCrew) && hasCrewId(selectedCrew) && !isBusy;
  const isUploadingSelected = uploadingKey != null && uploadingKey === selectedKey;

  const uploadForSelected = async (file) => {
    if (!file || !selected || !canUploadSelected) return;
    setUploadingKey(selected.key);
    try {
      const formData = new FormData();
      formData.append("zawil_document[]", file);
      formData.append("crew_id", String(selected.crew.crew_id));
      await groService.uploadZawilPassAi(formData);
      notify("Zawil Pass uploaded successfully.", "success");
      await onUploaded?.();
    } catch (err) {
      notify(groApiErrorMessage(err, "Upload failed."), "error");
    } finally {
      setUploadingKey(null);
    }
  };

  const browseForSelected = () => {
    if (!canUploadSelected) return;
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
      notify("Zawil Pass uploaded successfully.", "success");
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

  const facts = selectedCrew
    ? [
        { label: "Passport", value: selectedFields.passport },
        { label: "Nationality", value: selectedFields.nationality },
        { label: "Rank", value: selectedFields.rank },
        { label: "Movement", value: selectedFields.movementType },
        { label: "Pass No", value: firstNonEmptyGroDisplay(selectedCrew.pass_no) },
        { label: "Issue Date", value: formatGroDateTimeDisplay(selectedCrew.issue_date) || "-" },
        { label: "Work Order", value: firstNonEmptyGroDisplay(selectedCrew.wo_number) },
        { label: "Requested", value: formatGroDateTimeDisplay(selectedCrew.requested_date) || "-" },
      ]
    : [];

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
              {`${uploadedCount} of ${total} uploaded`}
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
          {total > 0 ? (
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
            description="Crew requested for a Zawil Pass on this call will appear here, ready for pass upload."
            hints={[
              { icon: FiUsers, label: "Crew list" },
              { icon: FiUpload, label: "Single upload" },
              { icon: FiUploadCloud, label: "Bulk upload" },
            ]}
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
            ) : (
              <div ref={listRef} role="listbox" aria-label="Crew" onKeyDown={handleListKeyDown}>
                {visibleRows.map(({ crew, key }) => {
                  const f = groPassCrewRowFields(crew);
                  const isSelected = key === selectedKey;
                  const uploaded = Boolean(passDocumentUrl(crew));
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
                        <span className="gro-zawil-crew-avatar" aria-hidden>
                          {initials(f.crewName)}
                        </span>
                        <span className="gro-docs-lib-row-main">
                          <span className="gro-docs-lib-row-name" title={f.crewName}>
                            {f.crewName}
                          </span>
                          <span className="gro-docs-lib-row-meta">
                            <span className={`gro-pass-status-badge gro-pass-status-badge--${groPassStatusBadgeTone(f.status)}`}>
                              {f.status}
                            </span>
                            <span className="gro-docs-lib-row-file">
                              {[f.rank, f.nationality, f.movementType, f.passport].filter((v) => v && v !== "-").join(" · ")}
                            </span>
                          </span>
                        </span>
                      </button>
                      <span
                        className={`gro-zawil-crew-pass-flag${uploaded ? " is-uploaded" : ""}`}
                        title={uploaded ? "Zawil Pass uploaded" : "Zawil Pass not uploaded"}
                      >
                        {uploaded ? <FiCheckCircle aria-hidden /> : <FiUpload aria-hidden />}
                        {uploaded ? "Uploaded" : "Awaiting pass"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="gro-docs-lib-preview gro-zawil-crew-detail" aria-label="Crew details">
            {loading || !selectedCrew ? (
              <div className="gro-docs-lib-empty">
                <FiUsers aria-hidden />
                <p className="gro-docs-lib-empty-text">{loading ? "Loading…" : "Select a crew member."}</p>
              </div>
            ) : (
              <>
                <div className="gro-zawil-crew-detail-head">
                  <span className="gro-zawil-crew-avatar gro-zawil-crew-avatar--lg" aria-hidden>
                    {initials(selectedFields.crewName)}
                  </span>
                  <div className="gro-zawil-crew-detail-title">
                    <p className="gro-zawil-crew-detail-name" title={selectedFields.crewName}>
                      {selectedFields.crewName}
                    </p>
                    <span
                      className={`gro-pass-status-badge gro-pass-status-badge--${groPassStatusBadgeTone(selectedFields.status)}`}
                    >
                      {selectedFields.status}
                    </span>
                  </div>
                  {selectedDocUrl ? (
                    <button
                      type="button"
                      className="gro-zawil-crew-reupload-btn"
                      disabled={!canUploadSelected}
                      onClick={browseForSelected}
                    >
                      {isUploadingSelected ? (
                        <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true" />
                      ) : (
                        <FiRefreshCw aria-hidden />
                      )}
                      Re-upload
                    </button>
                  ) : null}
                </div>

                <dl className="gro-zawil-crew-facts">
                  {facts.map(({ label, value }) => (
                    <div key={label} className="gro-zawil-crew-fact">
                      <dt>{label}</dt>
                      <dd title={value}>{value}</dd>
                    </div>
                  ))}
                </dl>

                {selectedDocUrl ? (
                  <DocumentPreview document={libraryDocument} />
                ) : (
                  <div className="gro-zawil-crew-drop-wrap">
                    <button
                      type="button"
                      className={`gro-zawil-crew-drop${isDragOver ? " is-dragover" : ""}`}
                      disabled={!canUploadSelected}
                      title={hasCrewId(selectedCrew) ? undefined : "Missing crew id."}
                      onClick={browseForSelected}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (canUploadSelected) setIsDragOver(true);
                      }}
                      onDragLeave={() => setIsDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragOver(false);
                        uploadForSelected(e.dataTransfer?.files?.[0]);
                      }}
                    >
                      {isUploadingSelected ? (
                        <span className="spinner-border" role="status" aria-hidden="true" />
                      ) : (
                        <FiUploadCloud aria-hidden />
                      )}
                      <span className="gro-zawil-crew-drop-title">
                        {isUploadingSelected ? "Uploading Zawil Pass…" : "Upload Zawil Pass"}
                      </span>
                      <span className="gro-zawil-crew-drop-text">
                        {isUploadingSelected
                          ? "Reading the pass details, this may take a moment."
                          : `Drop the pass for ${selectedFields.crewName} here, or click to browse.`}
                      </span>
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
          uploadForSelected(file);
        }}
      />

      {showBulkModal ? (
        <GroBulkPassUploadModal
          title="Bulk Upload Zawil Pass"
          submitting={bulkSubmitting}
          onSubmit={handleBulkSubmit}
          onClose={() => setShowBulkModal(false)}
        />
      ) : null}
    </div>
  );
}

ZawilPassCrewPanel.propTypes = {
  callId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  passCrew: PropTypes.array,
  loading: PropTypes.bool,
  navigation: PropTypes.node,
  onUploaded: PropTypes.func,
};
