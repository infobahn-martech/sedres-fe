import { useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { FiCheckCircle, FiExternalLink, FiSearch, FiUpload, FiUploadCloud, FiUsers, FiX } from "react-icons/fi";
import { notify } from "@/components/Toaster";
import TabEmptyState from "@/components/TabEmptyState";
import groService from "@/services/groService";
import {
  firstNonEmptyGroDisplay,
  formatGroDateTimeDisplay,
  groApiErrorMessage,
  groPassCrewRowFields,
  groPassStatusBadgeTone,
} from "./groCardUtils";
import GroBulkPassUploadModal from "./GroBulkPassUploadModal";

const PAGE_SIZE = 10;

const rowKey = (crew, index) => String(crew?.crew_pass_id ?? crew?.crew_id ?? index);

const passDocumentUrl = (crew) =>
  [crew?.document_url, crew?.document_copy]
    .map((v) => (v != null ? String(v).trim() : ""))
    .find((v) => /^https?:\/\//i.test(v)) || "";

/**
 * Crew tab of the Zawil Pass task card: the call's `pass_crew` (from get_call_detail_by_id)
 * with per-crew and bulk Zawil Pass upload (AI-read, same endpoint as the Crew Change stage).
 */
export default function ZawilPassCrewPanel({ callId, passCrew, loading = false, navigation = null, onUploaded }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [uploadingCrewKey, setUploadingCrewKey] = useState(null);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const singleFileInputRef = useRef(null);
  const singleUploadCrewRef = useRef(null);

  const rows = useMemo(() => (Array.isArray(passCrew) ? passCrew : []), [passCrew]);
  const total = rows.length;
  const uploadedCount = useMemo(() => rows.filter((crew) => passDocumentUrl(crew)).length, [rows]);

  const term = search.trim().toLowerCase();
  const filteredRows = useMemo(() => {
    if (!term) return rows;
    return rows.filter((crew) =>
      [crew?.crew_name, crew?.passport_no, crew?.nationality, crew?.rank, crew?.pass_no]
        .some((v) => String(v ?? "").toLowerCase().includes(term))
    );
  }, [rows, term]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const pageStart = filteredRows.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const pageEnd = Math.min(currentPage * PAGE_SIZE, filteredRows.length);

  const isBusy = uploadingCrewKey != null || bulkSubmitting;
  const canUpload = callId != null && callId !== "";

  const triggerSingleUpload = (crew, key) => {
    if (isBusy) return;
    singleUploadCrewRef.current = { crew, key };
    if (singleFileInputRef.current) singleFileInputRef.current.value = "";
    singleFileInputRef.current?.click();
  };

  const handleSingleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const target = singleUploadCrewRef.current;
    singleUploadCrewRef.current = null;
    if (!file || !target || isBusy) return;
    setUploadingCrewKey(target.key);
    try {
      const formData = new FormData();
      formData.append("zawil_document[]", file);
      formData.append("crew_id", String(target.crew.crew_id));
      await groService.uploadZawilPassAi(formData);
      notify("Zawil Pass uploaded successfully.", "success");
      await onUploaded?.();
    } catch (err) {
      notify(groApiErrorMessage(err, "Upload failed."), "error");
    } finally {
      setUploadingCrewKey(null);
    }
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

  return (
    <div className="gro-crew-immigration-panel gro-crew-imm-panel">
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
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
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
                className="gro-pass-segment gro-crew-change-action-btn"
                disabled={!canUpload || isBusy}
                onClick={() => setShowBulkModal(true)}
              >
                Bulk Upload Zawil Pass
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
        <>
          <div className="gro-crew-immigration-table-wrap">
            <table className="gro-crew-immigration-table">
              <thead>
                <tr>
                  <th>Crew Name</th>
                  <th>Passport</th>
                  <th>Nationality</th>
                  <th>Rank</th>
                  <th>Movement Type</th>
                  <th>Pass No</th>
                  <th>Issue Date</th>
                  <th>Status</th>
                  <th>Zawil Pass</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={9}>Loading…</td>
                  </tr>
                ) : pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={9}>{`No crew match “${search.trim()}”.`}</td>
                  </tr>
                ) : (
                  pageRows.map((crew, index) => {
                    const key = rowKey(crew, (currentPage - 1) * PAGE_SIZE + index);
                    const f = groPassCrewRowFields(crew);
                    const docUrl = passDocumentUrl(crew);
                    const isUploading = uploadingCrewKey === key;
                    const hasCrewId = crew?.crew_id != null && String(crew.crew_id).trim() !== "";
                    return (
                      <tr key={key}>
                        <td>{f.crewName}</td>
                        <td>{f.passport}</td>
                        <td>{f.nationality}</td>
                        <td>{f.rank}</td>
                        <td>{f.movementType}</td>
                        <td>{firstNonEmptyGroDisplay(crew?.pass_no)}</td>
                        <td>{formatGroDateTimeDisplay(crew?.issue_date) || "-"}</td>
                        <td>
                          <span className={`gro-pass-status-badge gro-pass-status-badge--${groPassStatusBadgeTone(f.status)}`}>
                            {f.status}
                          </span>
                        </td>
                        <td>
                          <span className="gro-zawil-crew-doc-actions">
                            {docUrl ? (
                              <a
                                href={docUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="gro-crew-change-row-upload-btn"
                                title={`View Zawil Pass for ${f.crewName}`}
                                aria-label={`View Zawil Pass for ${f.crewName}`}
                              >
                                <FiExternalLink />
                              </a>
                            ) : null}
                            <button
                              type="button"
                              className="gro-crew-change-row-upload-btn"
                              title={
                                hasCrewId
                                  ? `${docUrl ? "Re-upload" : "Upload"} Zawil Pass for ${f.crewName}`
                                  : "Missing crew id."
                              }
                              aria-label={`Upload Zawil Pass for ${f.crewName}`}
                              disabled={!hasCrewId || isBusy}
                              onClick={() => triggerSingleUpload(crew, key)}
                            >
                              {isUploading ? (
                                <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true" />
                              ) : (
                                <FiUpload />
                              )}
                            </button>
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="gro-crew-immigration-pagination">
            <p className="gro-crew-immigration-pagination-text">
              {`Showing ${pageStart}-${pageEnd} of ${filteredRows.length}`}
            </p>
            <div className="gro-crew-immigration-pagination-controls">
              <button
                type="button"
                className="gro-crew-immigration-page-btn"
                onClick={() => setPage(currentPage - 1)}
                disabled={currentPage === 1}
              >
                Previous
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNo) => (
                <button
                  key={pageNo}
                  type="button"
                  className={`gro-crew-immigration-page-btn${pageNo === currentPage ? " gro-crew-immigration-page-btn--active" : ""}`}
                  onClick={() => setPage(pageNo)}
                >
                  {pageNo}
                </button>
              ))}
              <button
                type="button"
                className="gro-crew-immigration-page-btn"
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage === totalPages}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      <input
        ref={singleFileInputRef}
        type="file"
        className="gro-premium-upload-input-hidden"
        onChange={handleSingleFileChange}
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
