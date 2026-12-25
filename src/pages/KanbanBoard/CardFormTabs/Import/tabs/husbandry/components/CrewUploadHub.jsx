import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  FiAlertCircle,
  FiArrowDownLeft,
  FiArrowUpRight,
  FiCheckCircle,
  FiChevronLeft,
  FiClipboard,
  FiClock,
  FiFileText,
  FiLock,
  FiRefreshCw,
  FiUpload,
} from "react-icons/fi";
import CrewUploadDropzones from "./CrewUploadDropzones";
import DatePickerField from "@/pages/KanbanBoard/CardFormTabs/shared/components/DatePickerField";

const MOVEMENT_TONES = {
  "Sign On": { tone: "on", Icon: FiArrowDownLeft, verb: "joining" },
  "Sign Off": { tone: "off", Icon: FiArrowUpRight, verb: "leaving" },
};

const getTone = (value) => MOVEMENT_TONES[value] || MOVEMENT_TONES["Sign On"];

const formatTime = (value, { short = false } = {}) => {
  if (!value) return "";
  const date = new Date(String(value).replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return String(value);
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (short) return time;
  const isToday = date.toDateString() === new Date().toDateString();
  return isToday ? `Today, ${time}` : `${date.toLocaleDateString(undefined, { day: "2-digit", month: "short" })}, ${time}`;
};

// One movement type's tile — big crew count, latest file, explicit Upload
// button, and the whole tile doubles as a drag & drop target.
const MovementTile = ({ option, upload, canUpload, locked, onUpload }) => {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);
  const { tone, Icon, verb } = getTone(option.value);

  const status = upload?.status || "pending";
  const isUploading = status === "uploading";
  const isFailed = status === "failed";
  const hasList = Boolean(upload) && status === "completed";
  const crewCount = upload?.crewCount ?? 0;
  const disabled = !canUpload || locked || isUploading;

  const stop = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const openPicker = () => {
    if (!disabled) inputRef.current?.click();
  };

  const handleDrop = (e) => {
    stop(e);
    setDragging(false);
    if (disabled) return;
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) onUpload(files, option.value);
  };

  let fileLine;
  if (isUploading) {
    fileLine = <span className="crew-hub-tile__file-text">Extracting crew from {upload?.name || "file"}…</span>;
  } else if (isFailed) {
    fileLine = (
      <span className="crew-hub-tile__file-text is-failed">
        <FiAlertCircle size={12} aria-hidden="true" /> Upload failed — try again
      </span>
    );
  } else if (upload?.name) {
    fileLine = (
      <>
        <FiFileText size={12} className="crew-hub-tile__file-icon" aria-hidden="true" />
        <span className="crew-hub-tile__file-name" title={upload.name}>{upload.name}</span>
        <span className="crew-hub-tile__file-time">
          <FiCheckCircle size={11} aria-hidden="true" />
          {upload.uploadedAt ? formatTime(upload.uploadedAt) : "Uploaded"}
        </span>
      </>
    );
  } else {
    fileLine = <span className="crew-hub-tile__file-text">Drop an Excel or CSV file here</span>;
  }

  let uploadTitle = `${hasList ? "Add" : "Upload"} ${option.label} crew list (Excel / CSV)`;
  if (isUploading) uploadTitle = "Uploading…";
  else if (locked) uploadTitle = "Another upload is in progress";
  else if (isFailed) uploadTitle = "Retry upload";

  return (
    <div
      className={`crew-hub-tile crew-hub-tile--${tone}${dragging ? " is-dragging" : ""}${isUploading ? " is-uploading" : ""}${isFailed ? " is-failed" : ""}`}
      onDragEnter={(e) => {
        stop(e);
        if (!disabled) setDragging(true);
      }}
      onDragOver={stop}
      onDragLeave={(e) => {
        stop(e);
        if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".xlsx,.xls,.csv"
        className="crew-dropzone__input"
        disabled={disabled}
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = "";
          if (files.length > 0) onUpload(files, option.value);
        }}
      />

      <span className="crew-hub-tile__badge" aria-hidden="true">
        <Icon size={18} />
      </span>

      <div className="crew-hub-tile__body">
        <span className="crew-hub-tile__label">{option.label} Crew</span>
        <span className="crew-hub-tile__stat">
          <strong>{hasList ? crewCount : "—"}</strong>
          <span>{hasList ? `crew ${verb} the vessel` : "no list uploaded"}</span>
        </span>
        <span className="crew-hub-tile__file">{fileLine}</span>
      </div>

      <div className="crew-hub-tile__actions">
        {canUpload ? (
          <button
            type="button"
            className={`crew-hub-tile__upload${isFailed ? " is-failed" : ""}${isUploading ? " is-uploading" : ""}`}
            onClick={openPicker}
            disabled={disabled}
            title={uploadTitle}
            aria-label={uploadTitle}
          >
            {isUploading && <span className="crew-dropzone__spinner" aria-hidden="true" />}
            {!isUploading && isFailed && <FiRefreshCw size={17} aria-hidden="true" />}
            {!isUploading && !isFailed && <FiUpload size={17} aria-hidden="true" />}
          </button>
        ) : (
          <span className="crew-hub-tile__locked" title="You don't have permission to upload crew lists">
            <FiLock size={12} aria-hidden="true" /> View only
          </span>
        )}
      </div>

      {dragging && (
        <div className="crew-hub-tile__overlay" aria-hidden="true">
          <FiUpload size={18} />
          <span>Drop to add {option.label} crew</span>
        </div>
      )}
      {isUploading && <span className="crew-hub-tile__progress" aria-hidden="true" />}
    </div>
  );
};

MovementTile.propTypes = {
  option: PropTypes.shape({ value: PropTypes.string, label: PropTypes.string, hint: PropTypes.string }).isRequired,
  upload: PropTypes.shape({
    name: PropTypes.string,
    status: PropTypes.string,
    crewCount: PropTypes.number,
    uploadedAt: PropTypes.string,
  }),
  canUpload: PropTypes.bool,
  locked: PropTypes.bool,
  onUpload: PropTypes.func.isRequired,
};

// Header popover listing this session's crew list uploads for today.
const ActivityPopover = ({ entries }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointer = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    const handleKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div className="crew-hub-activity" ref={wrapRef}>
      <button
        type="button"
        className={`crew-hub-activity__trigger${open ? " is-open" : ""}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <FiClock size={13} aria-hidden="true" />
        Today&apos;s activity
        {entries.length > 0 && <span className="crew-hub-activity__count">{entries.length}</span>}
      </button>
      {open && (
        <div className="crew-hub-activity__panel" role="dialog" aria-label="Today's uploads">
          <div className="crew-hub-activity__head">Today&apos;s uploads</div>
          {entries.length === 0 ? (
            <div className="crew-hub-activity__empty">
              <FiClock size={18} aria-hidden="true" />
              <span>No uploads yet today</span>
              <small>Crew lists you upload today will appear here.</small>
            </div>
          ) : (
            <ul className="crew-hub-activity__list">
              {entries.map((entry) => (
                <li key={entry.id} className="crew-hub-activity__item">
                  <span className={`crew-hub-activity__dot crew-hub-activity__dot--${getTone(entry.movementTypeLabel).tone}`} aria-hidden="true" />
                  <span className="crew-hub-activity__body">
                    <span className="crew-hub-activity__name" title={entry.name}>{entry.name}</span>
                    <span className="crew-hub-activity__meta">
                      {entry.movementTypeLabel} · {entry.crewCount} crew
                    </span>
                  </span>
                  <span className="crew-hub-activity__time">{formatTime(entry.uploadedAt, { short: true })}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

ActivityPopover.propTypes = {
  entries: PropTypes.arrayOf(PropTypes.object).isRequired,
};

// Crew Management hero — a two-step flow: (1) Sign On / Sign Off crew list
// uploads (both use the same import handler), then (2) supporting documents.
const CrewUploadHub = ({
  movementOptions,
  crewUploads,
  totalCrew,
  canUploadCrewList,
  onUploadCrewList,
  onPasteCrew,
  importDate,
  onImportDateChange,
  docSteps,
  docVisibleKeys,
  onSelectPassportFiles,
  onSelectIqamaFiles,
  onSelectVisaFiles,
  historyEntries,
  onBack,
  cardColor,
}) => {
  const anyUploading = movementOptions.some((option) => crewUploads[option.value]?.status === "uploading");
  // Documents can be uploaded at any time — not gated on a crew list
  // upload in this session — so the shared dropzones get an unlocked step.
  const unlockedDocSteps = { ...docSteps, crewList: { ...docSteps.crewList, status: "completed" } };
  const hasDocs = docVisibleKeys.length > 0;

  return (
    <section className="crew-hub" style={{ "--card-color": cardColor }}>
      <header className="crew-hub__header">
        <div className="crew-hub__titles">
          <div className="crew-hub__title-row">
            {onBack && (
              <button
                type="button"
                className="crew-hub__back-icon"
                onClick={onBack}
                aria-label="Back to What services do you need?"
                title="What services do you need?"
              >
                <FiChevronLeft size={18} aria-hidden="true" />
              </button>
            )}
            <h2 className="husbandry-service-selection-title crew-hub__title">Crew Management</h2>
            <span className="crew-hub__total">
              <strong>{totalCrew}</strong> crew on this call
            </span>
          </div>
        </div>
        <ActivityPopover entries={historyEntries} />
      </header>

      <div className={`crew-hub__flow${hasDocs ? "" : " crew-hub__flow--no-docs"}`}>
        <div className="crew-hub__step">
          <div className="crew-hub__step-head">
            <span className="crew-hub__step-num">1</span>
            <span className="crew-hub__step-title">Crew lists</span>
            <span className="crew-hub__step-hint">Excel or CSV · multiple files supported</span>
            {canUploadCrewList && (
              <div className="crew-import-date">
                <span>Import date</span>
                <DatePickerField
                  dateValue={importDate}
                  onDateChange={(e) => e.target.value && onImportDateChange(e.target.value)}
                  disabled={anyUploading}
                />
              </div>
            )}
            {onPasteCrew && (
              <button
                type="button"
                className="crew-hub__paste-btn"
                onClick={onPasteCrew}
                disabled={!canUploadCrewList}
                title="Copy crew rows from Excel and paste them here"
                aria-label="Paste from Excel"
              >
                <FiClipboard size={13} aria-hidden="true" />
                Paste from Excel
              </button>
            )}
          </div>
          <div className="crew-hub__tiles">
            {movementOptions.map((option) => (
              <MovementTile
                key={option.value}
                option={option}
                upload={crewUploads[option.value]}
                canUpload={canUploadCrewList}
                locked={anyUploading && crewUploads[option.value]?.status !== "uploading"}
                onUpload={onUploadCrewList}
              />
            ))}
          </div>
        </div>

        {hasDocs && (
          <div className="crew-hub__step crew-hub__step--docs">
            <div className="crew-hub__step-head">
              <span className="crew-hub__step-num">2</span>
              <span className="crew-hub__step-title">Documents</span>
              <span className="crew-hub__step-hint">PDF, JPG or PNG</span>
            </div>
            <CrewUploadDropzones
              steps={unlockedDocSteps}
              onSelectPassportFiles={onSelectPassportFiles}
              onSelectIqamaFiles={onSelectIqamaFiles}
              onSelectVisaFiles={onSelectVisaFiles}
              visibleKeys={docVisibleKeys}
            />
          </div>
        )}
      </div>
    </section>
  );
};

const stepPropType = PropTypes.shape({ status: PropTypes.string });

CrewUploadHub.propTypes = {
  movementOptions: PropTypes.arrayOf(
    PropTypes.shape({ value: PropTypes.string, label: PropTypes.string, hint: PropTypes.string })
  ).isRequired,
  crewUploads: PropTypes.object.isRequired,
  totalCrew: PropTypes.number,
  canUploadCrewList: PropTypes.bool,
  onUploadCrewList: PropTypes.func.isRequired,
  onPasteCrew: PropTypes.func,
  importDate: PropTypes.string.isRequired,
  onImportDateChange: PropTypes.func.isRequired,
  docSteps: PropTypes.shape({
    crewList: stepPropType,
    passport: stepPropType,
    iqama: stepPropType,
    visa: stepPropType,
  }).isRequired,
  docVisibleKeys: PropTypes.arrayOf(PropTypes.string).isRequired,
  onSelectPassportFiles: PropTypes.func.isRequired,
  onSelectIqamaFiles: PropTypes.func.isRequired,
  onSelectVisaFiles: PropTypes.func.isRequired,
  historyEntries: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      name: PropTypes.string,
      movementTypeLabel: PropTypes.string,
      crewCount: PropTypes.number,
      uploadedAt: PropTypes.string,
    })
  ).isRequired,
  onBack: PropTypes.func,
  cardColor: PropTypes.string,
};

CrewUploadHub.defaultProps = {
  totalCrew: 0,
  canUploadCrewList: false,
};

export default CrewUploadHub;
