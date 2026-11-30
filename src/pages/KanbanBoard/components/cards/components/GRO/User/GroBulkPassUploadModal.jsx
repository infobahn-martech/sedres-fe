import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import { FiUploadCloud } from "react-icons/fi";

const fileKey = (file) => `${file.name}_${file.size}_${file.lastModified}`;

/**
 * Multi-file pass upload dialog (drag & drop or browse). Owns its file list; the parent
 * performs the upload in `onSubmit(files)` and closes the dialog on success.
 */
export default function GroBulkPassUploadModal({ title, submitting = false, onSubmit, onClose }) {
  const [files, setFiles] = useState([]);
  const inputRef = useRef(null);

  const addFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;
    setFiles((prev) => {
      const existingKeys = new Set(prev.map(fileKey));
      const merged = [...prev];
      incoming.forEach((file) => {
        const key = fileKey(file);
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          merged.push(file);
        }
      });
      return merged;
    });
  };

  const removeFile = (index) => setFiles((prev) => prev.filter((_, i) => i !== index));

  const close = () => {
    if (submitting) return;
    onClose();
  };

  if (typeof document === "undefined" || !document.body) return null;

  return createPortal(
    <div className="gro-stage-upload-modal-overlay" role="presentation" onClick={close}>
      <div
        className="gro-stage-upload-modal gro-stage-upload-modal--multi"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="gro-inward-popover-header">{title}</div>
        <div className="gro-inward-popover-body">
          <button
            type="button"
            className={`gro-stage-upload-dropzone${files.length > 0 ? " gro-stage-upload-dropzone--has-file" : ""}`}
            disabled={submitting}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (submitting) return;
              addFiles(e.dataTransfer?.files);
            }}
          >
            <FiUploadCloud className="gro-stage-upload-dropzone-icon" />
            <span className="gro-stage-upload-dropzone-text">Drag & drop files here, or click to browse</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="gro-premium-upload-input-hidden"
            disabled={submitting}
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          {files.length > 0 ? (
            <ul className="gro-stage-upload-file-list">
              {files.map((file, index) => (
                <li key={fileKey(file)} className="gro-stage-upload-file-item">
                  <span className="gro-stage-upload-file-item-name" title={file.name}>
                    {file.name}
                  </span>
                  <button
                    type="button"
                    className="gro-stage-upload-file-item-remove"
                    aria-label={`Remove ${file.name}`}
                    disabled={submitting}
                    onClick={() => removeFile(index)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="gro-stage-upload-actions gro-inward-popover-footer">
          <button type="button" className="gro-inward-popover-btn-cancel" disabled={submitting} onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="gro-inward-popover-btn-submit"
            disabled={submitting || files.length === 0}
            onClick={() => onSubmit(files)}
          >
            {submitting ? "Uploading…" : `Upload${files.length > 0 ? ` (${files.length})` : ""}`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

GroBulkPassUploadModal.propTypes = {
  title: PropTypes.string.isRequired,
  submitting: PropTypes.bool,
  onSubmit: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};
