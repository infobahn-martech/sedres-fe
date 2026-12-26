import { useState } from "react";
import PropTypes from "prop-types";
import CustomModal from "@/components/CustomModal";
import CrewEntryGrid from "./CrewEntryGrid";
import DatePickerField from "@/pages/KanbanBoard/CardFormTabs/shared/components/DatePickerField";
import { CREW_PASTE_COLUMNS, createEmptyCrewRows } from "./Husbandry.constants";

// Paste crew straight from Excel into a grid; onSave(rows) persists them (crew/save_crew) and resolves truthy on success.
const CrewPasteModal = ({ show, importDate, onImportDateChange, onSave, onClose }) => {
  const [rows, setRows] = useState(() => createEmptyCrewRows(15, CREW_PASTE_COLUMNS));
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (submitted) => {
    setSaving(true);
    try {
      const ok = await onSave(submitted);
      if (ok) onClose();
      return ok;
    } finally {
      setSaving(false);
    }
  };

  return (
    <CustomModal
      show={show}
      closeModal={onClose}
      createModal
      className="modal fade crew-paste-modal"
      dialgName="modal-dialog modal-dialog-centered"
      header={
        <div className="d-flex justify-content-between align-items-center w-100">
          <h5 className="m-0">Paste crew from Excel</h5>
          <button type="button" className="crew-paste-modal__close" onClick={onClose} aria-label="Close">×</button>
        </div>
      }
      body={
        <>
          <div className="crew-import-date mb-3">
            <span>Import date</span>
            <DatePickerField dateValue={importDate} onDateChange={(e) => e.target.value && onImportDateChange(e.target.value)} disabled={saving} />
          </div>
          <CrewEntryGrid rows={rows} onRowsChange={setRows} onSubmit={handleSubmit} submitting={saving} columns={CREW_PASTE_COLUMNS} onCancel={onClose} />
        </>
      }
    />
  );
};

CrewPasteModal.propTypes = {
  show: PropTypes.bool.isRequired,
  importDate: PropTypes.string.isRequired,
  onImportDateChange: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default CrewPasteModal;
