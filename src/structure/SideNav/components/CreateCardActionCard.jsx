import { useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { FiX } from 'react-icons/fi';
import MoveTargetAction from './MoveTargetAction';
import CopyCardDetailsModal from './CopyCardDetailsModal';
import CardDetailsModal from './CardDetailsModal';
import '../../../design/scss/business-rule-generic-action.scss';

const EMPTY_LIST = [];

// One Create card / child / parent action (guide 5.7): title, where it is created (board
// minimap), the card fields to set and the fields copied from this card. The lists of card
// fields and copy fields come from get_then_action_fields; nothing is typed in the code.
function CreateCardActionCard({ action, catalog, defaultBoardId, copyable = true, onChange, onRemove }) {
  const [showCopyDetails, setShowCopyDetails] = useState(false);
  const [showCardDetails, setShowCardDetails] = useState(false);

  const cardFields = catalog?.cardFields ?? EMPTY_LIST;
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

  return (
    <div className="br-link-card">
      <button type="button" className="business-rule-form-action-detail-close" onClick={onRemove} aria-label="Remove action">
        <FiX size={14} />
      </button>

      <h5 className="business-rule-form-action-detail-title">{action.label}</h5>

      {/* "Configure details" starts at the board minimap; once placed, the link shows the title and
          place and reopens the details (the place is changed inside Card details). */}
      <MoveTargetAction
        embedded
        cellOnly
        emptyLabel="Configure details"
        labelPrefix={action.title.trim()}
        position={action.position}
        defaultBoardId={defaultBoardId}
        onEdit={() => { beforeEdit.current = action; openDetails(); }}
        onChange={(position) => {
          beforeEdit.current = action;
          set({ position });
          openDetails();
        }}
      />

      <CardDetailsModal
        show={showCardDetails}
        action={action}
        cardFields={cardFields}
        titleCopied={isTitleCopied}
        showEmailPreview={!isChildAction}
        // A typed title replaces copying it from the originator, so both are never sent.
        onChange={(patch) => set(patch.title ? { ...patch, copyKeys: action.copyKeys.filter((k) => k !== titleCopyKey) } : patch)}
        onSave={() => setShowCardDetails(false)}
        onClose={cancelEdit}
      />

      {copyable && <CopyCardDetailsModal
        show={showCopyDetails}
        copyFields={copyFields}
        copyKeys={action.copyKeys}
        onClose={cancelEdit}
        onContinue={(copyKeys) => {
          set({ copyKeys });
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
  }).isRequired,
  catalog: PropTypes.object,
  defaultBoardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  copyable: PropTypes.bool,
  onChange: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
};

export default CreateCardActionCard;
