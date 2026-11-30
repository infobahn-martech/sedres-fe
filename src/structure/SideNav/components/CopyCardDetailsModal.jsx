import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Modal } from 'react-bootstrap';
import { FiChevronDown, FiChevronUp, FiTrash2, FiX } from 'react-icons/fi';
import useWorkSpaceReducer from '../../../store/WorkSpaceReducer';
import BoardFilterPicker from './BoardFilterPicker';
import FormTemplateFilter from './FormTemplateFilter';
import useCustomFieldsByTrigger from './useCustomFieldsByTrigger';
import { PRIMARY_PRESET_COLORS, SECONDARY_PRESET_COLORS } from '../../../components/SedresColorPicker/sedresColorPickerConstants';

// Custom field dots, cycled like in the other field pickers.
const DOT_COLORS = [...PRIMARY_PRESET_COLORS, ...SECONDARY_PRESET_COLORS];

// One collapsible group of copy pills.
function CopySection({ title, options, selected, emptyText = '', filters = null, onChange }) {
  const [expanded, setExpanded] = useState(true);
  const toggle = (key) => onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);

  return (
    <div className="br-property-section">
      <button type="button" className="br-property-section-toggle" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
        <span className="br-property-section-toggle-icon">
          {expanded ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
        </span>
        {title}
      </button>
      {expanded && (
        <>
          <div className="br-property-select-all-row">
            {/* Adds to the picks, so fields chosen under another filter are kept. */}
            <button type="button" className="business-rule-form-add-link" onClick={() => onChange([...new Set([...selected, ...options.map((o) => o.key)])])}>
              Select all
            </button>
            /
            <button type="button" className="business-rule-form-add-link" onClick={() => onChange([])}>
              Deselect all
            </button>
          </div>
          {filters}
          <div className="br-property-pill-grid">
            {options.length === 0 && <div className="br-property-picker-empty">{emptyText}</div>}
            {options.map((option) => (
              <button
                key={option.key}
                type="button"
                className={`br-property-pill${selected.includes(option.key) ? ' br-property-pill--selected' : ''}`}
                aria-pressed={selected.includes(option.key)}
                onClick={() => toggle(option.key)}
              >
                {option.color && (
                  <svg className="br-property-pill-dot" viewBox="0 0 24 24" aria-hidden>
                    <circle cx="12" cy="12" r="12" fill={option.color} />
                  </svg>
                )}
                {option.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

CopySection.propTypes = {
  title: PropTypes.string.isRequired,
  options: PropTypes.array.isRequired,
  selected: PropTypes.array.isRequired,
  emptyText: PropTypes.string,
  filters: PropTypes.node,
  onChange: PropTypes.func.isRequired,
};

// Step after "where to create": which fields of the originator card are copied to the new one.
function CopyCardDetailsModal({ show, copyFields, triggerTypeId, boardId = '', copyKeys, copyCustomKeys, onClose, onContinue }) {
  const [regular, setRegular] = useState([]);
  const [custom, setCustom] = useState([]);
  // null until the user picks: the list then follows the board the card is created on.
  const [pickedBoardId, setPickedBoardId] = useState(null);
  const [templateId, setTemplateId] = useState('');
  const [showDisabled, setShowDisabled] = useState(false);
  const filterBoardId = pickedBoardId ?? String(boardId ?? '');
  const { workspaces, listAllWorkspaces } = useWorkSpaceReducer((s) => s);
  const { customFields, isLoadingCustomFields } = useCustomFieldsByTrigger({
    show, triggerTypeId, boardId: filterBoardId, templateId, showDisabled,
  });

  useEffect(() => {
    if (!show) return;
    setRegular(copyKeys);
    setCustom(copyCustomKeys);
    if (workspaces.length === 0) listAllWorkspaces();
  }, [show]);

  const regularOptions = copyFields.map((f) => ({ key: f.field_key, label: f.field_label }));
  const customOptions = customFields.map((f, index) => ({ key: String(f.custom_field_id), label: f.field_label ?? f.field_name ?? f.custom_field_name, color: DOT_COLORS[index % DOT_COLORS.length] }));

  // With every regular field ticked the custom fields section is not offered, nor are its picks sent.
  const allRegular = regularOptions.length > 0 && regularOptions.every((o) => regular.includes(o.key));

  return (
    <Modal
      show={show}
      onHide={onClose}
      className="card-property-match-modal"
      dialogClassName="card-property-match-modal-dialog card-property-match-modal-dialog--full"
      backdropClassName="card-property-match-modal-backdrop"
      centered
      scrollable
    >
      <div className="card-property-match-modal-shell">
        <header className="card-property-match-modal-header">
          <h2 className="card-property-match-modal-title">Copy Card Details</h2>
          <button type="button" className="business-rule-form-modal-close" onClick={onClose} aria-label="Close">
            <FiX size={20} />
          </button>
        </header>

        <div className="card-property-match-modal-body">
          {regularOptions.length > 0 && (
            <CopySection title="Regular fields" options={regularOptions} selected={regular} onChange={setRegular} />
          )}
          {!allRegular && (
            <CopySection
              title="Custom fields"
              options={customOptions}
              selected={custom}
              emptyText={isLoadingCustomFields ? 'Loading...' : 'No custom fields found'}
              onChange={setCustom}
              filters={(
                <div className="d-flex align-items-end gap-3">
                  <div className="br-property-board-filter flex-fill">
                    <span className="br-property-board-filter-label">Show fields from board:</span>
                    <div className="br-property-board-filter-row">
                      <BoardFilterPicker workspaces={workspaces ?? []} value={filterBoardId} onChange={setPickedBoardId} />
                      <button
                        type="button"
                        className="br-property-board-clear-btn"
                        onClick={() => setPickedBoardId('')}
                        aria-label="Reset board filter"
                      >
                        <FiTrash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <FormTemplateFilter show={show} value={templateId} onChange={setTemplateId} />
                  <label className="business-rule-form-toggle br-property-disabled-toggle align-self-start flex-shrink-0">
                    <input type="checkbox" checked={showDisabled} onChange={(e) => setShowDisabled(e.target.checked)} />
                    <span className="business-rule-form-toggle-track" aria-hidden />
                    <span className="business-rule-form-toggle-label">Show disabled custom fields</span>
                  </label>
                </div>
              )}
            />
          )}
        </div>

        <footer className="card-property-match-modal-footer">
          <button type="button" className="br-property-add-btn" onClick={() => onContinue(regular, allRegular ? [] : custom)}>
            Continue
          </button>
        </footer>
      </div>
    </Modal>
  );
}

CopyCardDetailsModal.propTypes = {
  show: PropTypes.bool.isRequired,
  copyFields: PropTypes.array.isRequired,
  triggerTypeId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  boardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  copyKeys: PropTypes.array.isRequired,
  copyCustomKeys: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
  onContinue: PropTypes.func.isRequired,
};

export default CopyCardDetailsModal;
