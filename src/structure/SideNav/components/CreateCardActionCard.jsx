import { useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { FiX } from 'react-icons/fi';
import InlineTextDropdown from './InlineTextDropdown';
import { getGenericFieldKey, isCopiedCardField } from './genericThenAction';
import MoveTargetAction from './MoveTargetAction';
import CopyCardDetailsModal from './CopyCardDetailsModal';
import CardDetailsModal from './CardDetailsModal';
import '../../../design/scss/business-rule-generic-action.scss';

const EMPTY_LIST = [];

// One Create card / child / parent action (guide 5.7): title, where it is created (board
// minimap), the card fields to set and the fields copied from this card. The lists of card
// fields and copy fields come from get_then_action_fields; nothing is typed in the code.
function CreateCardActionCard({ action, catalog, defaultBoardId, copyable = true, templateSelectable = false, onChange, onRemove }) {
  const [showCopyDetails, setShowCopyDetails] = useState(false);
  const [showCardDetails, setShowCardDetails] = useState(false);

  // Custom fields come in their own lists (custom_fields, copy_custom_fields); skip any card_fields already carries.
  // Memoized: CardDetailsModal re-runs its option loading whenever this array changes identity.
  const cardFields = useMemo(() => {
    const base = catalog?.cardFields ?? EMPTY_LIST;
    const extra = [...(catalog?.customFields ?? EMPTY_LIST), ...(catalog?.copyCustomFields ?? EMPTY_LIST)];
    const seen = new Set(base.map(getGenericFieldKey));
    return [...base, ...extra.filter((c) => !seen.has(getGenericFieldKey(c)) && seen.add(getGenericFieldKey(c)))];
  }, [catalog?.cardFields, catalog?.customFields, catalog?.copyCustomFields]);
  const copyFields = catalog?.copyFields ?? EMPTY_LIST;

  const titleCopyKey = copyFields.find((f) => String(f.field_label).trim().toLowerCase() === 'title')?.field_key;
  const isTitleCopied = action.copyKeys.includes(titleCopyKey);

  // Same detection as the subtask action (key or label): a child card has no email to preview.
  const isChildAction = action.relationType === 'child' || (action.label ?? '').toLowerCase().includes('child');

  const set = (patch) => onChange({ ...action, ...patch });

  // The action as it was before the modals opened: closing without "Save details" puts it back.
  const beforeEdit = useRef(action);
  const cancelEdit = () => {
    setShowCopyDetails(false);
    setShowCardDetails(false);
    onChange(beforeEdit.current);
  };

  const openDetails = () => (copyable ? setShowCopyDetails(true) : setShowCardDetails(true));

  const templates = (catalog?.formTemplates ?? EMPTY_LIST)
    .map((t) => ({ value: String(t.template_id), label: t.template_name }));
  // A saved template that is no longer listed still reads by its saved name.
  if (action.templateId && !templates.some((t) => t.value === action.templateId)) {
    templates.push({ value: action.templateId, label: action.templateName || action.templateId });
  }
  const templateOptions = [
    { value: '', label: 'with custom properties' },
    ...templates.map((t) => ({ ...t, triggerLabel: `from template ${t.label}`, group: 'Templates' })),
  ];

  return (
    <div className="br-link-card">
      <button type="button" className="business-rule-form-action-detail-close" onClick={onRemove} aria-label="Remove action">
        <FiX size={14} />
      </button>

      {templateSelectable ? (
        <h5 className="business-rule-form-action-detail-title d-flex flex-wrap align-items-center gap-1">
          <span>{action.label}</span>
          <InlineTextDropdown
            value={action.templateId}
            options={templateOptions}
            triggerClassName="br-create-action-link br-create-action-link--btn"
            searchable
            onChange={(templateId) => set({ templateId })}
          />
        </h5>
      ) : (
        <h5 className="business-rule-form-action-detail-title">{action.label}</h5>
      )}

      {/* "Configure details" starts at the board minimap; once placed, the link shows the title and
          place and reopens the details (the place is changed inside Card details).
          A template has only the position, so its link reopens the minimap. */}
      <MoveTargetAction
        embedded
        cellOnly
        emptyLabel={action.templateId ? 'Choose position' : 'Configure details'}
        labelPrefix={action.templateId ? '' : action.title.trim()}
        position={action.position}
        defaultBoardId={defaultBoardId}
        onEdit={action.templateId ? null : () => { beforeEdit.current = action; openDetails(); }}
        onChange={(position) => {
          beforeEdit.current = action;
          set({ position });
          if (!action.templateId) openDetails();
        }}
      />

      <CardDetailsModal
        show={showCardDetails}
        action={action}
        cardFields={cardFields}
        titleCopied={isTitleCopied}
        copyFields={copyFields}
        showEmailPreview={!isChildAction}
        isChild={isChildAction}
        // A typed title replaces copying it from the originator, so both are never sent.
        onChange={(patch) => set(patch.title ? { ...patch, copyKeys: action.copyKeys.filter((k) => k !== titleCopyKey) } : patch)}
        onSave={() => setShowCardDetails(false)}
        onClose={cancelEdit}
      />

      {copyable && <CopyCardDetailsModal
        show={showCopyDetails}
        copyFields={copyFields}
        copyKeys={action.copyKeys}
        copyCustomFields={catalog?.copyCustomFields ?? EMPTY_LIST}
        copyCustomKeys={action.copyCustomKeys ?? EMPTY_LIST}
        onClose={cancelEdit}
        onContinue={(copyKeys, copyCustomKeys) => {
          // A copied field is greyed out in Card details, so a value typed for it earlier is dropped.
          const copied = cardFields.filter((f) => isCopiedCardField(f, copyFields, copyKeys)).map(getGenericFieldKey);
          set({ copyKeys, copyCustomKeys, fields: Object.fromEntries(Object.entries(action.fields).filter(([key]) => !copied.includes(key))) });
          setShowCopyDetails(false);
          setShowCardDetails(true);
        }}
      />}
    </div>
  );
}

CreateCardActionCard.propTypes = {
  action: PropTypes.shape({
    label: PropTypes.string,
    title: PropTypes.string,
    position: PropTypes.object,
    fields: PropTypes.object,
    copyKeys: PropTypes.array,
    copyCustomKeys: PropTypes.array,
    templateId: PropTypes.string,
    templateName: PropTypes.string,
  }).isRequired,
  catalog: PropTypes.object,
  defaultBoardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  copyable: PropTypes.bool,
  templateSelectable: PropTypes.bool,
  onChange: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
};

export default CreateCardActionCard;
