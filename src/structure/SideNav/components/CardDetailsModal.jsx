import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Modal } from 'react-bootstrap';
import { FiChevronDown, FiChevronUp, FiCheck, FiMaximize, FiPlus, FiGrid, FiX } from 'react-icons/fi';
import { Tag, Layers3, AlertTriangle, Sticker, LayoutTemplate } from 'lucide-react';
import useBusinessRuleReducer from '../../../store/BusinessRuleReducer';
import BusinessRuleFieldValue from './BusinessRuleFieldValue';
import BoardMinimapModal from './BoardMinimapModal';
import SedresColorPicker from '../../../components/SedresColorPicker/SedresColorPicker';
import { normalizeHexColor } from '../../../components/SedresColorPicker/sedresColorPickerConstants';
import { PRIMARY_PRESET_COLORS, SECONDARY_PRESET_COLORS } from '../../../components/SedresColorPicker/sedresColorPickerConstants';
import { buildBoardMinimapWorkflows } from './boardMinimap.utils';
import { getGenericFieldKey, isCustomGenericField } from './genericThenAction';
import { formatPreviewDate } from '../../../pages/KanbanBoard/CardFormTabs/Import/tabs/appointment/emailPreviewHelpers';
import { FormField, FormInput, FormSelect, OwnerField, DocumentUpload } from '../../../pages/KanbanBoard/CardFormTabs/Import/tabs/appointment/GeneralFormFields';
import DateTimePickerField from '../../../pages/KanbanBoard/CardFormTabs/shared/components/DateTimePickerField';
import ColorPickerIcon from '../../../assets/images/ColorPicker.png';
// Header and stepper use the card form's common classes.
import '../../../design/css/common/CardForm.css';
import '../../../design/scss/general.scss';
import '../../../design/scss/business-rule-card-details.scss';

const OPTION_FIELD_TYPES = ['dropdown', 'radio', 'multiselect', 'checkbox'];
const EMPTY_LIST = [];
// Custom fields carry a coloured dot, cycled like in the other field pickers.
const DOT_COLORS = [...PRIMARY_PRESET_COLORS, ...SECONDARY_PRESET_COLORS];
// The rows the client's card shows without pressing "+", matched on the catalog's labels.
// The Add Card form's rows the backend does not offer yet (not in get_then_action_fields) are drawn disabled.
const CLIENT_FIELDS = [
  'Owner', 'Assigned Operator', 'Appointment Email', 'Appointment Received', 'Port', 'Call Type', 'Billing Entity', 'Project Code',
  'PO No', 'Project Name', 'Appointment Type', 'Last Port', 'Expected Time of Arrival', 'Expected Time of Departure',
  'Checklist', 'Vessel Type', 'Vessel Name', 'Vessel Owner', 'Vessel Charterer',
  'Service Requestor Name', 'Service Requestor Email', 'Captain Email', 'Daily Report Emails',
  'Co-owners', 'Deadline', 'Size', 'Tags', 'Custom card ID',
];
const FULL_WIDTH_FIELDS = ['Tags', 'Custom card ID'];
const USER_FIELDS = ['Owner', 'Co-owners'];
// Marked required in the Add Card form.
const REQUIRED_PLACEHOLDER_FIELDS = ['Assigned Operator', 'Appointment Email', 'Appointment Received', 'Port', 'Call Type', 'Checklist', 'Service Requestor Name', 'Service Requestor Email'];
// Disabled stand-ins, drawn with the Add Card form's own controls: label -> placeholder text.
const SELECT_PLACEHOLDERS = {
  Size: 'Not Set',
  Port: 'Not Set',
  'Call Type': 'Not Set',
  'Billing Entity': 'Not Set',
  'Appointment Type': 'Select option...',
  Checklist: 'Select checklist...',
  'Vessel Type': 'Select vessel type...',
  'Vessel Name': 'Select vessel name...',
  'Daily Report Emails': 'Select emails...',
};
const DATETIME_PLACEHOLDER_FIELDS = ['Appointment Received', 'Expected Time of Arrival', 'Expected Time of Departure'];
const NOOP = () => {};
// Tells browser autofill and password-manager extensions to leave a field alone (they draw an icon inside inputs).
const AUTOFILL_OFF_ATTRIBUTES = { autocomplete: 'off', 'data-lpignore': 'true', 'data-1p-ignore': 'true', 'data-bwignore': 'true', 'data-form-type': 'other' };
const TOPBAR_ICON_SIZE = 20;
const EMAIL_PREVIEW_ROWS = ['From', 'To', 'Cc', 'Subject', 'Attachments'];
const COPIED_CUSTOM_NOTE = "Custom fields in this tab that match those selected to be copied from the trigger card will be ignored during new card creation. If the 'All custom fields' option is selected, all custom fields in this tab will be ignored when creating the new card.";
const NOT_OFFERED_HINT = 'Not available yet: the backend does not offer this field';

// "Co-owners" / "Co owner" / "co_owners" all match.
const labelKey = (label) => String(label ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');
const labelOf = (field) => labelKey(field.field_label);

// "Card details" of a create-card action: the values set on the new card and where it goes.
// Only fields the backend offers (cardFields) are drawn, so nothing typed here is lost on save.
function CardDetailsModal({ show, action, cardFields, titleCopied, showCopyNote, triggerTypeId, onChange, onSave, onClose }) {
  const {
    fieldDetailsByKey, getFieldDetails, customFields, getCustomFields, boardPickerWorkspaces, getBoardPickerWorkspaces, boardWorkflowsByBoard, getBoardWorkflows,
  } = useBusinessRuleReducer((s) => s);
  const [showFieldPicker, setShowFieldPicker] = useState(false);
  const [fieldFilter, setFieldFilter] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  useEffect(() => { if (!show) setEditingTitle(false); }, [show]);
  const rootRef = useRef(null);
  // The rule fields draw their own inputs, so the attributes are set on every input here, also on ones added later.
  useEffect(() => {
    const root = rootRef.current;
    if (!show || !root) return undefined;
    const apply = () => root.querySelectorAll('input, textarea').forEach((el) => {
      Object.entries(AUTOFILL_OFF_ATTRIBUTES).forEach(([name, value]) => el.setAttribute(name, value));
    });
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [show]);
  const [showMinimap, setShowMinimap] = useState(false);
  const [showCustom, setShowCustom] = useState(true);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showPriority, setShowPriority] = useState(false);
  const [minimapBoardId, setMinimapBoardId] = useState('');
  const { position, fields } = action;

  useEffect(() => {
    if (!show) return;
    getBoardPickerWorkspaces();
    if (position.boardId) getBoardWorkflows(position.boardId);
  }, [show, position.boardId]);

  useEffect(() => {
    if (show) getCustomFields({ params: { trigger_type_id: triggerTypeId, board_ids: position.boardId || undefined } });
  }, [show, position.boardId]);

  // The catalog's own fields plus the board's custom fields it does not already list.
  const allFields = [
    ...cardFields,
    ...customFields
      .filter((c) => !cardFields.some((f) => String(f.custom_field_id) === String(c.custom_field_id)))
      .map((c) => ({ ...c, regular_field_id: null, field_label: c.field_label ?? c.field_name ?? c.custom_field_name })),
  ];
  const detailsKey = (field) => (isCustomGenericField(field) ? `custom-${field.custom_field_id}` : `regular-${field.regular_field_id}`);

  useEffect(() => {
    if (!show) return;
    allFields.forEach((field) => {
      const isCustom = isCustomGenericField(field);
      const id = isCustom ? field.custom_field_id : field.regular_field_id;
      if (!OPTION_FIELD_TYPES.includes(field.field_type) || id == null) return;
      if (fieldDetailsByKey[detailsKey(field)] === undefined) getFieldDetails(isCustom ? 'custom' : 'regular', id);
    });
  }, [show, cardFields, customFields]);

  // The title is typed in the header (saved as card_title), so it is not a row here.
  const findField = (label) => allFields.find((f) => labelOf(f) === labelKey(label));
  const description = findField('Description');
  const others = allFields.filter((f) => f !== description && labelOf(f) !== labelKey('Title'));
  const defaults = CLIENT_FIELDS.map(findField).filter(Boolean);
  const addableFields = others.filter((f) => !defaults.includes(f));
  const added = addableFields.filter((f) => getGenericFieldKey(f) in fields);
  const addedRegular = added.filter((f) => !isCustomGenericField(f));
  const customRows = added.filter(isCustomGenericField);

  const priorityField = findField('Priority');
  const colorField = findField('Color');
  const isHeaderField = (field) => field === priorityField || field === colorField;
  const pickerFields = addableFields.filter((f) => !isHeaderField(f));
  const colorKey = colorField ? getGenericFieldKey(colorField) : '';
  const cardColor = fields[colorKey] ? normalizeHexColor(fields[colorKey]) : '';

  const setValue = (key, value) => onChange({ fields: { ...fields, [key]: value } });
  const removeField = (key) => onChange({ fields: Object.fromEntries(Object.entries(fields).filter(([k]) => k !== key)) });

  const board = (boardPickerWorkspaces ?? EMPTY_LIST).flatMap((w) => w.boards ?? EMPTY_LIST)
    .find((b) => String(b.board_id) === String(position.boardId));
  const workflow = buildBoardMinimapWorkflows(boardWorkflowsByBoard[String(position.boardId)])
    .find((wf) => wf.id === String(position.workflowId));
  const lane = workflow?.swimlanes.find((l) => l.id === String(position.swimlaneId));

  const openMinimap = () => { setMinimapBoardId(position.boardId); setShowMinimap(true); };

  // A field the client's card shows but the backend does not offer yet: same look, disabled.
  const renderPlaceholder = (label) => {
    if (USER_FIELDS.includes(label)) {
      return (
        <button type="button" className="br-card-details-user" disabled title={NOT_OFFERED_HINT} aria-label={label}>
          <span className="br-card-details-avatar">N</span>
          None
          <FiChevronDown size={14} aria-hidden />
        </button>
      );
    }
    if (label === 'Assigned Operator') {
      return <OwnerField label="Assigned Operator *" options={[]} placeholder="Select assigned operator..." disabled />;
    }
    if (label === 'Appointment Email') {
      return <DocumentUpload attachments={[]} onAdd={NOOP} onRemove={NOOP} allowMultiple={false} disabled />;
    }
    if (DATETIME_PLACEHOLDER_FIELDS.includes(label)) {
      return <DateTimePickerField dateValue="" timeValue="" onDateTimeChange={NOOP} placeholder="DD/MM/YYYY hh:mm" disabled />;
    }
    if (label in SELECT_PLACEHOLDERS) {
      return <FormSelect value="" onChange={NOOP} options={[]} placeholder={SELECT_PLACEHOLDERS[label]} disabled />;
    }
    return <FormInput type="text" placeholder={label} disabled />;
  };

  const toggleFieldPicker = () => { setFieldFilter(''); setShowFieldPicker((v) => !v); };
  const pickableFields = pickerFields.filter((f) => !(getGenericFieldKey(f) in fields)
    && String(f.field_label ?? '').toLowerCase().includes(fieldFilter.trim().toLowerCase()));

  const renderField = (field, full = true) => {
    const key = getGenericFieldKey(field);
    return (
      <div key={key} className={`cf-field br-card-details-field${full ? ' br-card-details-field--full' : ''}${field.field_label in SELECT_PLACEHOLDERS ? ' br-card-details-field--select' : ''}`}>
        <div className="br-card-details-field-head">
          <label>{REQUIRED_PLACEHOLDER_FIELDS.includes(field.field_label) ? <>{field.field_label} <span className="cf-required">*</span></> : field.field_label}</label>
          {!defaults.includes(field) && (
            <button type="button" className="br-card-details-section-action" onClick={() => removeField(key)} aria-label={`Remove ${field.field_label}`}>
              <FiX size={12} />
            </button>
          )}
        </div>
        <div className="br-generic-action">
          <BusinessRuleFieldValue
            details={fieldDetailsByKey[detailsKey(field)] ?? field}
            value={fields[key] ?? ''}
            label={field.field_label}
            onChange={(value) => setValue(key, value)}
          />
        </div>
      </div>
    );
  };

  return (
    <>
      <Modal
        show={show}
        onHide={onClose}
        className="card-property-match-modal"
        dialogClassName="card-property-match-modal-dialog br-card-details-dialog"
        backdropClassName="card-property-match-modal-backdrop"
        centered
      >
        <div className="br-card-details" ref={rootRef}>
          <header className="cardform-topbar br-card-details-header">
            {cardColor && (
              <svg className="br-card-details-header-fill" width="100%" height="100%" preserveAspectRatio="none" aria-hidden>
                <rect width="100%" height="100%" fill={cardColor} />
              </svg>
            )}
            <div>
              {titleCopied && !editingTitle ? (
                <button type="button" className="cardform-title br-card-details-heading" onClick={() => setEditingTitle(true)} title="Type a card title">
                  Card details
                </button>
              ) : (
                <input
                  type="text"
                  className="cardform-title-input"
                  placeholder="Enter card title"
                  aria-label="Card title"
                  autoFocus={editingTitle}
                  value={action.title}
                  onChange={(e) => onChange({ title: e.target.value })}
                />
              )}
            </div>
            <div className="cardform-topbar-right">
              <button type="button" className="topbar-icon-btn" disabled title={NOT_OFFERED_HINT} aria-label="Tag">
                <Tag size={TOPBAR_ICON_SIZE} aria-hidden />
              </button>
              <button type="button" className="topbar-icon-btn" disabled title={NOT_OFFERED_HINT} aria-label="Type">
                <Layers3 size={TOPBAR_ICON_SIZE} aria-hidden />
              </button>
              <button
                type="button"
                className="topbar-icon-btn"
                disabled={!priorityField}
                title={priorityField ? 'Priority' : NOT_OFFERED_HINT}
                aria-label="Priority"
                aria-expanded={showPriority}
                onClick={() => { setShowColorPicker(false); setShowPriority((v) => !v); }}
              >
                <AlertTriangle size={TOPBAR_ICON_SIZE} aria-hidden />
              </button>
              <button type="button" className="topbar-icon-btn" disabled title={NOT_OFFERED_HINT} aria-label="Sticker">
                <Sticker size={TOPBAR_ICON_SIZE} aria-hidden />
              </button>
              <div className="topbar-color-picker-wrapper">
                <button
                  type="button"
                  className="topbar-color-picker-label"
                  disabled={!colorField}
                  title={colorField ? 'Change header color' : NOT_OFFERED_HINT}
                  aria-label="Card color"
                  aria-expanded={showColorPicker}
                  onClick={() => { setShowPriority(false); setShowColorPicker((v) => !v); }}
                >
                  <img src={ColorPickerIcon} alt="" className="topbar-color-picker-icon" />
                </button>
              </div>
              <button type="button" className="topbar-icon-btn" disabled title={NOT_OFFERED_HINT} aria-label="Select template">
                <LayoutTemplate size={TOPBAR_ICON_SIZE} aria-hidden />
              </button>
              <button type="button" className="cardform-close-btn" onClick={onClose} aria-label="Close">
                ✕
              </button>
            </div>
          </header>

          {showPriority && priorityField && (
            <div className="br-card-details-priority-panel">{renderField(priorityField)}</div>
          )}

          {showColorPicker && (
            <div className="br-card-details-color-panel">
              <SedresColorPicker
                initialHex={cardColor || undefined}
                onApply={(next) => { setValue(colorKey, normalizeHexColor(next)); setShowColorPicker(false); }}
                onCancel={() => setShowColorPicker(false)}
                ariaLabel="Card color"
              />
            </div>
          )}

          <div className="br-card-details-body cardform-body card-form-panel general-tab-body">
            <div className="general-sections-wrapper">
            <div className="cf-section general-info-section general-info-section--add-mode">
            <div className="cf-section-body">
            <div className="general-add-mode-wrapper">
            <div className="general-info-two-column general-add-3col-layout general-add-card-layout general-tab-form-layout">
            <div className="general-info-left general-add-form-panel">
            <div className="general-add-form-scroll">
            <aside className="br-card-details-sidebar">
              <div className="br-card-details-add">
                <button
                  type="button"
                  className="br-card-details-add-btn"
                  onClick={toggleFieldPicker}
                  aria-label="Add card field"
                  aria-expanded={showFieldPicker}
                  title="Add card field"
                >
                  <FiPlus size={16} />
                </button>
                {showFieldPicker && (
                  <>
                    <button type="button" className="br-card-details-add-backdrop" onClick={toggleFieldPicker} aria-label="Close field list" />
                    <div className="br-card-details-add-panel">
                      <input
                        type="text"
                        placeholder="Filter"
                        aria-label="Filter fields"
                        value={fieldFilter}
                        onChange={(e) => setFieldFilter(e.target.value)}
                        autoFocus
                      />
                      {pickableFields.length === 0 && <div className="br-property-picker-empty">No fields found</div>}
                      {pickableFields.map((field) => (
                        <button
                          key={getGenericFieldKey(field)}
                          type="button"
                          onClick={() => { setValue(getGenericFieldKey(field), ''); toggleFieldPicker(); }}
                        >
                          {isCustomGenericField(field) && (
                            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
                              <circle cx="10" cy="10" r="10" fill={DOT_COLORS[others.filter(isCustomGenericField).indexOf(field) % DOT_COLORS.length]} />
                            </svg>
                          )}
                          {field.field_label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
              <>
                  <div className="br-card-details-grid">
                    {CLIENT_FIELDS.map((label) => {
                      const full = FULL_WIDTH_FIELDS.includes(label);
                      const field = findField(label);
                      // A file upload: the rule has no file control for it, so it is drawn like the Add Card dropzone.
                      if (field && label !== 'Appointment Email') return renderField(field, full);
                      return (
                        <div key={label} className={`cf-field br-card-details-field${full ? ' br-card-details-field--full' : ''}`} title={NOT_OFFERED_HINT}>
                          {label === 'Assigned Operator' ? renderPlaceholder(label) : (
                            <FormField label={REQUIRED_PLACEHOLDER_FIELDS.includes(label) ? `${label} *` : label}>
                              {renderPlaceholder(label)}
                            </FormField>
                          )}
                        </div>
                      );
                    })}
                    {addedRegular.filter((f) => !isHeaderField(f)).map((field) => renderField(field))}
                  </div>

                  {(customRows.length > 0 || showCopyNote) && (
                  <div className="br-card-details-custom">
                    <button type="button" className="br-card-details-custom-toggle" onClick={() => setShowCustom((v) => !v)} aria-expanded={showCustom}>
                      {`Custom fields (${customRows.length})`}
                      {showCustom ? <FiChevronUp size={13} /> : <FiChevronDown size={13} />}
                    </button>
                    <button type="button" className="br-card-details-round" disabled title={NOT_OFFERED_HINT} aria-label="Expand custom fields">
                      <FiMaximize size={14} />
                    </button>
                    <button type="button" className="br-card-details-round" disabled title={NOT_OFFERED_HINT} aria-label="Custom field layout">
                      <FiGrid size={14} />
                    </button>
                  </div>
                  )}
                  {showCustom && showCopyNote && <p className="br-card-details-note">{COPIED_CUSTOM_NOTE}</p>}
                  {showCustom && customRows.length > 0 && (
                    <div className="br-card-details-grid">{customRows.map((field) => renderField(field))}</div>
                  )}
              </>
            </aside>
            </div>
            </div>

            <div className="general-info-right">
            {/* Read-only: a create-card rule stores no email, so nothing here is saved. */}
            <div className="general-add-preview-panel general-add-preview-panel--split-scroll">
              <div className="email-preview-topbar">
                <div className="email-preview-topbar-title">Email Preview</div>
                <div className="email-preview-topbar-status">
                  <span className="email-preview-status-dot" />
                  <span>{formatPreviewDate()}</span>
                </div>
              </div>
              <div className="general-add-preview-scroll-inner">
                <div className="email-preview-card">
                  <div className="email-preview-content">
                    <div className="email-preview-meta">
                      {EMAIL_PREVIEW_ROWS.map((label) => (
                        <div key={label} className="email-preview-row">
                          <div className="email-preview-row-label">{label}</div>
                          <div className="email-preview-row-value">
                            <input type="text" className="email-preview-inline-input" disabled title={NOT_OFFERED_HINT} aria-label={label} />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="email-preview-message-section">
                      <div className="email-preview-message-title">Message</div>
                      <textarea className="br-card-details-email-message" placeholder="Type email content here..." disabled title={NOT_OFFERED_HINT} aria-label="Message" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
            </div>
            </div>
            </div>
            </div>
            </div>
            </div>
          </div>

          <footer className="br-card-details-footer">
            <div className="br-card-details-breadcrumb">
              Board{' '}
              <button type="button" className="br-card-details-link" onClick={openMinimap}>{board?.board_name ?? 'Choose'}</button>
              {workflow && <> / Workflow <button type="button" className="br-card-details-link" onClick={openMinimap}>{workflow.name}</button></>}
              {lane && <> / Swimlane <button type="button" className="br-card-details-link" onClick={openMinimap}>{lane.name}</button></>}
            </div>

            <div className="br-card-details-footer-row">
              <div className="br-card-details-stepper">
                <div className="cardform-steps-wrapper">
                  {workflow?.stageSegments.flatMap((segment) => segment.columns).map((column, index) => {
                    const isActive = String(position.columnId) === column.id;
                    return (
                      <button
                        key={column.id}
                        type="button"
                        className={`step-item clickable${isActive ? ' completed is-current' : ''}`}
                        aria-pressed={isActive}
                        onClick={() => onChange({ position: { ...position, columnId: column.id } })}
                      >
                        <span className="step-content">
                          <span className="step-circle">{isActive ? <FiCheck aria-hidden /> : index + 1}</span>
                          <span className="step-line" />
                        </span>
                        <span className="step-label">
                          {column.name}
                          {isActive && <span className="step-current-tag">Selected</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <button type="button" className="br-property-add-btn" onClick={onSave}>
                Save details
              </button>
            </div>
          </footer>
        </div>
      </Modal>

      <BoardMinimapModal
        show={showMinimap}
        value={position}
        boardId={minimapBoardId}
        onBoardChange={setMinimapBoardId}
        cellOnly
        onPick={(next) => { onChange({ position: next }); setShowMinimap(false); }}
        onClose={() => setShowMinimap(false)}
      />
    </>
  );
}

CardDetailsModal.propTypes = {
  show: PropTypes.bool.isRequired,
  action: PropTypes.shape({
    title: PropTypes.string,
    position: PropTypes.object.isRequired,
    fields: PropTypes.object.isRequired,
  }).isRequired,
  cardFields: PropTypes.array.isRequired,
  titleCopied: PropTypes.bool.isRequired,
  showCopyNote: PropTypes.bool.isRequired,
  triggerTypeId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onChange: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default CardDetailsModal;
