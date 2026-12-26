import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Modal } from 'react-bootstrap';
import { FiChevronDown, FiChevronUp, FiX } from 'react-icons/fi';
import { getGenericFieldKey, isCustomGenericField } from './genericThenAction';

const EMPTY_LIST = [];

// The common "Add new action" picker of the THEN column: the fields the backend offers for
// the action (regular + custom) as pills, several can be ticked and added at once.
// With changingKey it swaps that one field: it opens selected and only one pill can be picked.
// isCopy: the smaller "Select a field" form, properties A to Z and no custom fields.
// isAction: the "Add new action" form, the fields are actions and only one can be picked.
function ThenFieldPickerModal({ show, fields, addedKeys = EMPTY_LIST, changingKey = null, isCopy = false, isAction = false, onClose, onAdd }) {
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [filterText, setFilterText] = useState('');
  const [expandedRegular, setExpandedRegular] = useState(true);
  const [expandedCustom, setExpandedCustom] = useState(true);

  useEffect(() => {
    if (!show) return;
    setSelectedKeys(changingKey ? [changingKey] : []);
    setFilterText('');
    setExpandedRegular(true);
    setExpandedCustom(true);
  }, [show]);

  const query = filterText.trim().toLowerCase();
  // Fields already added stay in the list, drawn disabled, like the Card property match modal does.
  const available = fields.filter((f) => !(isCopy && isCustomGenericField(f))
    && (!query || String(f.field_label ?? '').toLowerCase().includes(query)));
  const regularFields = available.filter((f) => !isCustomGenericField(f));
  if (isCopy) regularFields.sort((a, b) => String(a.field_label).localeCompare(String(b.field_label)));
  const customFields = available.filter((f) => isCustomGenericField(f));

  const toggle = (key) => setSelectedKeys((prev) => {
    if (changingKey || isAction) return [key];
    return prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
  });

  const handleAdd = () => {
    onAdd(fields.filter((f) => selectedKeys.includes(getGenericFieldKey(f))));
    onClose();
  };

  const renderPills = (list, withDots = false) => (
    <div className="br-property-pill-grid">
      {list.map((field) => {
        const key = getGenericFieldKey(field);
        const isAdded = key !== changingKey && addedKeys.includes(key);
        return (
          <button
            key={key}
            type="button"
            className={`br-property-pill${selectedKeys.includes(key) ? ' br-property-pill--selected' : ''}${isAdded ? ' br-property-pill--disabled' : ''}`}
            disabled={isAdded}
            onClick={() => toggle(key)}
          >
            {withDots && (
              <span
                className={`br-property-pill-dot${field.color_code ? '' : ' br-property-pill-dot--empty'}`}
                style={field.color_code ? { backgroundColor: field.color_code } : undefined}
                aria-hidden
              />
            )}
            {field.field_label}
          </button>
        );
      })}
    </div>
  );

  // Collapsible section, drawn like the Card property match modal's own Regular / Custom fields.
  const renderSection = (title, list, expanded, setExpanded, withDots = false) => (
    <div className="br-property-section">
      <button type="button" className="br-property-section-toggle" onClick={() => setExpanded((v) => !v)}>
        <span className="br-property-section-toggle-icon">
          {expanded ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
        </span>
        {title}
      </button>
      {expanded && renderPills(list, withDots)}
    </div>
  );

  // Fields that name a group (batch actions) are listed under it instead of one section.
  const groups = [...new Set(regularFields.map((f) => f.group).filter(Boolean))];

  let title = isCopy ? 'Select a field' : 'Card property match';
  let regularTitle = isCopy ? 'Properties' : 'Regular fields';
  if (isAction) [title, regularTitle] = ['Add new action', 'Possible actions'];

  return (
    <Modal
      show={show}
      onHide={onClose}
      size={isCopy || isAction ? 'lg' : undefined}
      className="card-property-match-modal"
      dialogClassName={`card-property-match-modal-dialog${isCopy || isAction ? '' : ' card-property-match-modal-dialog--full'}`}
      backdropClassName="card-property-match-modal-backdrop"
      centered
      scrollable
    >
      <div className="card-property-match-modal-shell">
        <header className="card-property-match-modal-header">
          <h2 className="card-property-match-modal-title">{title}</h2>
          <button type="button" className="business-rule-form-modal-close" onClick={onClose} aria-label="Close">
            <FiX size={20} />
          </button>
        </header>

        <div className="card-property-match-modal-body">
          <input
            type="text"
            className="br-property-filter-input"
            placeholder="Filter"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            autoFocus
          />

          {available.length === 0 && <div className="br-property-picker-empty">No fields found</div>}

          {groups.map((group) => (
            <div key={group}>
              {renderSection(group, regularFields.filter((f) => f.group === group), expandedRegular, setExpandedRegular)}
            </div>
          ))}
          {groups.length === 0 && regularFields.length > 0 && renderSection(regularTitle, regularFields, expandedRegular, setExpandedRegular)}

          {customFields.length > 0 && renderSection('Custom fields', customFields, expandedCustom, setExpandedCustom, true)}
        </div>

        <footer className="card-property-match-modal-footer">
          <button type="button" className="br-property-add-btn" disabled={selectedKeys.length === 0} onClick={handleAdd}>
            {changingKey ? 'Change' : 'Add'}
          </button>
        </footer>
      </div>
    </Modal>
  );
}

ThenFieldPickerModal.propTypes = {
  show: PropTypes.bool.isRequired,
  fields: PropTypes.array.isRequired,
  addedKeys: PropTypes.array,
  changingKey: PropTypes.string,
  isCopy: PropTypes.bool,
  isAction: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onAdd: PropTypes.func.isRequired,
};

export default ThenFieldPickerModal;
