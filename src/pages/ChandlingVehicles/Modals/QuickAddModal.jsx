import { useState } from "react";
import CustomModal from "../../../components/CustomModal";
import "../../../design/scss/prospect-modal.scss";
import "../../../design/scss/modal-designs.scss";
import "../../../design/scss/form-designs.scss";

// Single-field modal used to add a vehicle make / vehicle type on the fly.
export default function QuickAddModal({ title, label, isSaving, onSave, onClose }) {
  const [name, setName] = useState("");
  const trimmed = name.trim();

  return (
    <CustomModal
      className="role-modal-sm master-modal-form"
      dialgName="modal-dialog modal-dialog-centered"
      show
      closeModal={onClose}
      header={<h1 className="modal-title">{title}</h1>}
      body={
        <div className="modal-body">
          <div className="lead-form">
            <div className="form-field">
              <div className="form-floating desig-inp">
                <input
                  id="chandling-quick-add"
                  className="form-control"
                  placeholder={label}
                  value={name}
                  autoFocus
                  onChange={(e) => setName(e.target.value)}
                />
                <label htmlFor="chandling-quick-add">{label} <span className="text-danger">*</span></label>
              </div>
            </div>
          </div>
        </div>
      }
      footer={
        <div className="modal-footer">
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={isSaving}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!trimmed || isSaving}
            onClick={() => onSave(trimmed)}
          >
            {isSaving ? "Saving…" : "Save"}
          </button>
        </div>
      }
    />
  );
}
