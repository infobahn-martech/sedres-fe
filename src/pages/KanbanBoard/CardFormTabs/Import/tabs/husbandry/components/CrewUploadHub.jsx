import { useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  FiAlertCircle,
  FiArrowDownLeft,
  FiArrowUpRight,
  FiCheckCircle,
  FiChevronLeft,
  FiClock,
  FiEye,
  FiFileText,
  FiLock,
  FiUploadCloud,
} from "react-icons/fi";
import CrewUploadDropzones from "./CrewUploadDropzones";

const MOVEMENT_TONES = {
  "Sign On": { tone: "on", Icon: FiArrowDownLeft },
  "Sign Off": { tone: "off", Icon: FiArrowUpRight },
};

const formatTime = (value) => {
  if (!value) return "";
  const date = new Date(String(value).replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return String(value);
  const isToday = date.toDateString() === new Date().toDateString();
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return isToday ? `Today, ${time}` : `${date.toLocaleDateString(undefined, { day: "2-digit", month: "short" })}, ${time}`;
};

const pluralCrew = (count) => `${count} crew`;

// One movement type's upload card — a dedicated drop target (Excel/CSV,
// multiple files) plus the latest list uploaded for that movement type.
const MovementUploadCard = ({ option, upload, canUpload, locked, onUpload, onPreview }) => {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);
  const { tone, Icon } = MOVEMENT_TONES[option.value] || MOVEMENT_TONES["Sign On"];

  const status = upload?.status || "pending";
  const isUploading = status === "uploading";
  const isFailed = status === "failed";
  const hasList = Boolean(upload) && status === "completed";
  const crewCount = upload?.crewCount ?? 0;
  const disabled = !canUpload || locked || isUploading;

  const openPicker = () => {
    if (!disabled) inputRef.current?.click();
  };

  const stop = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e) => {
    stop(e);
    setDragging(false);
    if (disabled) return;
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) onUpload(files, option.value);
  };

  let dropTitle = "Drop Excel / CSV here or browse";
  let dropHint = "Multiple files supported";
  let DropIcon = FiUploadCloud;
  if (!canUpload) {
    dropTitle = "Upload not permitted";
    dropHint = "You can view uploaded lists only";
    DropIcon = FiLock;
  } else if (isUploading) {
    dropTitle = "Uploading & extracting crew…";
    dropHint = "This may take a few seconds";
  } else if (isFailed) {
    dropTitle = "Upload failed — click to retry";
    dropHint = "Check the file format and try again";
    DropIcon = FiAlertCircle;
  } else if (locked) {
    dropTitle = "Another upload is in progress";
    dropHint = "Please wait";
    DropIcon = FiClock;
  } else if (dragging) {
    dropTitle = "Release to upload";
    dropHint = `Files will be added to ${option.label}`;
  }

  return (
    <div
      className={`crew-upload-hub-card crew-upload-hub-card--${tone}${dragging ? " is-dragging" : ""}`}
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
      <div className="crew-upload-hub-card__head">
        <span className="crew-upload-hub-card__badge" aria-hidden="true">
          <Icon size={16} />
        </span>
        <div className="crew-upload-hub-card__heading">
          <span className="crew-upload-hub-card__title">Upload {option.label} Crew</span>
          <span className="crew-upload-hub-card__hint">{option.hint}</span>
        </div>
        {hasList && <span className="crew-upload-hub-card__count">{pluralCrew(crewCount)}</span>}
      </div>

      <div
        className={`crew-upload-hub-card__drop crew-upload-hub-card__drop--${status}${disabled ? " is-disabled" : ""}`}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label={`Upload ${option.label} crew list`}
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openPicker();
          }
        }}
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
        <span className="crew-upload-hub-card__drop-icon" aria-hidden="true">
          {isUploading ? <span className="crew-dropzone__spinner" /> : <DropIcon size={18} />}
        </span>
        <span className="crew-upload-hub-card__drop-text">
          <span className="crew-upload-hub-card__drop-title">{dropTitle}</span>
          <span className="crew-upload-hub-card__drop-hint">{dropHint}</span>
        </span>
        {isUploading && <span className="crew-upload-hub-card__progress" aria-hidden="true" />}
      </div>

      <div className="crew-upload-hub-card__file">
        {upload?.name && !isUploading ? (
          <>
            <span className={`crew-upload-hub-card__file-icon${isFailed ? " is-failed" : ""}`} aria-hidden="true">
              {isFailed ? <FiAlertCircle size={14} /> : <FiFileText size={14} />}
            </span>
            <span className="crew-upload-hub-card__file-body">
              <span className="crew-upload-hub-card__file-name" title={upload.name}>{upload.name}</span>
              <span className="crew-upload-hub-card__file-meta">
                {isFailed ? (
                  <span className="is-failed">Last upload failed</span>
                ) : (
                  <>
                    <FiCheckCircle size={11} className="is-success" aria-hidden="true" />
                    <span>{upload.uploadedAt ? formatTime(upload.uploadedAt) : "Uploaded"}</span>
                  </>
                )}
              </span>
            </span>
            {hasList && crewCount > 0 && (
              <button
                type="button"
                className="crew-upload-hub-card__view"
                onClick={() => onPreview(option.value)}
              >
                <FiEye size={13} aria-hidden="true" />
                View
              </button>
            )}
          </>
        ) : (
          <span className="crew-upload-hub-card__file-empty">
            {isUploading ? `Processing ${upload?.name || "file"}…` : `No ${option.label.toLowerCase()} list uploaded yet`}
          </span>
        )}
      </div>
    </div>
  );
};

MovementUploadCard.propTypes = {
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
  onPreview: PropTypes.func.isRequired,
};

// Crew Management hero — separate Sign On / Sign Off crew list uploads
// (both use the same import handler), supporting documents, and a
// session-only feed of today's uploads.
const CrewUploadHub = ({
  movementOptions,
  crewUploads,
  totalCrew,
  canUploadCrewList,
  onUploadCrewList,
  onPreview,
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
  const docsLocked = docSteps.crewList?.status !== "completed";

  return (
    <section className="crew-upload-hub" style={{ "--card-color": cardColor }}>
      <header className="crew-upload-hub__header">
        <div className="crew-upload-hub__titles">
          {onBack && (
            <button type="button" className="husbandry-back-link-small crew-upload-hub__back" onClick={onBack}>
              <FiChevronLeft size={12} aria-hidden="true" />
              <span>What services do you need?</span>
            </button>
          )}
          <h2 className="husbandry-service-selection-title crew-upload-hub__title">Crew Management</h2>
        </div>
        <div className="crew-upload-hub__stats" aria-label="Crew totals">
          {movementOptions.map((option) => {
            const { tone } = MOVEMENT_TONES[option.value] || MOVEMENT_TONES["Sign On"];
            return (
              <span key={option.value} className={`crew-upload-hub__stat crew-upload-hub__stat--${tone}`}>
                <span className="crew-upload-hub__stat-dot" aria-hidden="true" />
                {option.label}
                <strong>{crewUploads[option.value]?.crewCount ?? 0}</strong>
              </span>
            );
          })}
          <span className="crew-upload-hub__stat crew-upload-hub__stat--total">
            Total
            <strong>{totalCrew}</strong>
          </span>
        </div>
      </header>

      <div className="crew-upload-hub__grid">
        {movementOptions.map((option) => (
          <MovementUploadCard
            key={option.value}
            option={option}
            upload={crewUploads[option.value]}
            canUpload={canUploadCrewList}
            locked={anyUploading && crewUploads[option.value]?.status !== "uploading"}
            onUpload={onUploadCrewList}
            onPreview={onPreview}
          />
        ))}

        <aside className="crew-upload-hub__side">
          {docVisibleKeys.length > 0 && (
            <div className="crew-upload-hub__panel">
              <div className="crew-upload-hub__panel-head">
                <span className="crew-upload-hub__panel-title">Crew Documents</span>
                <span className={`crew-upload-hub__panel-hint${docsLocked ? " is-locked" : ""}`}>
                  {docsLocked ? (
                    <>
                      <FiLock size={10} aria-hidden="true" /> Upload a crew list first
                    </>
                  ) : (
                    "PDF, JPG or PNG"
                  )}
                </span>
              </div>
              <CrewUploadDropzones
                steps={docSteps}
                onSelectPassportFiles={onSelectPassportFiles}
                onSelectIqamaFiles={onSelectIqamaFiles}
                onSelectVisaFiles={onSelectVisaFiles}
                visibleKeys={docVisibleKeys}
              />
            </div>
          )}

          <div className="crew-upload-hub__panel crew-upload-hub__panel--activity">
            <div className="crew-upload-hub__panel-head">
              <span className="crew-upload-hub__panel-title">Today&apos;s Activity</span>
              {historyEntries.length > 0 && (
                <span className="crew-upload-hub__panel-hint">{historyEntries.length} upload{historyEntries.length === 1 ? "" : "s"}</span>
              )}
            </div>
            {historyEntries.length === 0 ? (
              <div className="crew-upload-hub__activity-empty">
                <FiClock size={13} aria-hidden="true" />
                <span>No uploads yet today</span>
              </div>
            ) : (
              <ul className="crew-upload-hub__activity">
                {historyEntries.map((entry) => {
                  const { tone } = MOVEMENT_TONES[entry.movementTypeLabel] || MOVEMENT_TONES["Sign On"];
                  return (
                    <li key={entry.id} className="crew-upload-hub__activity-item">
                      <span className={`crew-upload-hub__activity-tag crew-upload-hub__activity-tag--${tone}`}>
                        {entry.movementTypeLabel}
                      </span>
                      <span className="crew-upload-hub__activity-name" title={entry.name}>{entry.name}</span>
                      <span className="crew-upload-hub__activity-meta">
                        {pluralCrew(entry.crewCount)} · {formatTime(entry.uploadedAt).replace("Today, ", "")}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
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
  onPreview: PropTypes.func.isRequired,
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
