import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { FiPlus, FiX } from 'react-icons/fi';
import useBusinessRuleReducer from '../../../store/BusinessRuleReducer';
import SearchableSelect from '../../../components/form/SearchableSelect';
import MoveTargetAction from './MoveTargetAction';
import { EMPTY_BOARD_POSITION, EMPTY_GENERIC_ACTION_VALUE } from './genericThenAction';

const DA_BOARD_ID = '29';
const OWN_BATCH = 'own';
const NOT_SET = 'Not Set';
const DISABLED_BOARD_IDS = [DA_BOARD_ID];
const MOVE_KEY = 'batch_move_position';
const OPERATIONS = [
  { value: 'add', label: 'Add card to batch' },
  { value: 'remove', label: 'Remove card from batch' },
];

// Fields shown only for "Add" + "Other batch"; a DA client batch moves through the DA steps.
const OWN_ONLY_KEYS = ['batch_name', 'batch_code', MOVE_KEY];
const ADD_KEYS = ['batch_type', 'batch_period', 'batch_name', 'batch_code', 'batch_split_by', 'batch_max_cards', MOVE_KEY];

const isDaBatch = (type) => String(type ?? '').startsWith('da');

const visibleKeys = (fields) => {
  if (fields.batch_operation === 'remove') return [];
  return ADD_KEYS.filter((key) => !OWN_ONLY_KEYS.includes(key) || fields.batch_type === OWN_BATCH);
};

// The back end wants the DA board in the Board filter for a DA client batch, and refuses
// "Other batch" when that is the only board.
const isBatchTypeAllowed = (type, boardIds) => {
  if (type === OWN_BATCH) return boardIds.length === 0 || boardIds.some((id) => id !== DA_BOARD_ID);
  return !isDaBatch(type) || boardIds.includes(DA_BOARD_ID);
};

// THEN "Batch the card" (create_batch): "+ Add new action" picks Add or Remove, which becomes one card.
// Hidden fields are dropped from the value, so they are never saved.
function BatchActionPanel({ action, value, onChange }) {
  const { thenActionFieldsByType, getThenActionFieldsByType, fieldDetailsByKey, getFieldDetails, ruleBoardIds } = useBusinessRuleReducer((s) => s);
  const entry = thenActionFieldsByType[String(action.action_type_id)];
  const [isPicking, setIsPicking] = useState(false);

  useEffect(() => {
    getThenActionFieldsByType(action.action_type_id);
  }, [action.action_type_id, ruleBoardIds]);

  const catalog = entry && !entry.isLoading ? entry.regularFields : [];

  useEffect(() => {
    catalog.forEach((f) => {
      if (f.field_type === 'dropdown' && f.regular_field_id != null && fieldDetailsByKey[`regular-${f.regular_field_id}`] === undefined) {
        getFieldDetails('regular', f.regular_field_id);
      }
    });
  }, [entry]);

  const fields = value.fields ?? {};
  const operation = fields.batch_operation || (Object.keys(fields).length > 0 ? 'add' : '');
  const boardIds = String(ruleBoardIds ?? '').split(',').filter(Boolean);

  const commit = (next, extra = {}) => {
    const merged = { ...next, batch_operation: operation };
    const keep = ['batch_operation', ...visibleKeys(merged)];
    const cleaned = Object.fromEntries(Object.entries(merged).filter(([k]) => keep.includes(k)));
    const moveState = keep.includes(MOVE_KEY) ? {} : { batchPosition: undefined, batchMoveLabel: '' };
    onChange({ ...value, ...extra, ...moveState, fields: cleaned });
  };
  const setField = (key, next) => commit({ ...fields, [key]: next });

  // Cleared only when the Board filter changes: on opening a saved rule the boards arrive after the action.
  const boardsRef = useRef(ruleBoardIds);
  useEffect(() => {
    if (boardsRef.current === ruleBoardIds) return;
    boardsRef.current = ruleBoardIds;
    if (fields.batch_type && !isBatchTypeAllowed(fields.batch_type, boardIds)) setField('batch_type', '');
  }, [ruleBoardIds]);

  if (!entry || entry.isLoading) return <div className="br-property-picker-empty">Loading...</div>;

  // The choices open in the page flow: a floating menu was cut off at the bottom of the form.
  if (!operation) {
    return (
      <div className="d-flex flex-column align-items-start gap-2">
        <button type="button" className="business-rule-form-add-link" onClick={() => setIsPicking((prev) => !prev)} aria-expanded={isPicking}>
          <FiPlus size={14} aria-hidden />
          Add new action
        </button>
        {isPicking && (
          <div className="br-create-action-card align-items-start">
            {OPERATIONS.map((option) => (
              <button
                type="button"
                key={option.value}
                className="br-create-action-link br-create-action-link--btn"
                onClick={() => {
                  setIsPicking(false);
                  onChange({ ...value, fields: { batch_operation: option.value } });
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  const getOptions = (field) => {
    const details = fieldDetailsByKey[`regular-${field.regular_field_id}`] ?? field;
    return (details.options ?? []).map((o) => ({
      value: String(o.option_value),
      label: o.option_label,
      disabled: field.field_key === 'batch_type' && !isBatchTypeAllowed(String(o.option_value), boardIds),
    })).sort((x, y) => Number(x.disabled) - Number(y.disabled)); // selectable choices first
  };

  const renderMovePosition = () => {
    const saved = fields[MOVE_KEY];
    return (
      <div className="d-flex flex-column align-items-start gap-1">
        <div className="d-flex align-items-center gap-2">
          <MoveTargetAction
            embedded
            position={value.batchPosition ?? EMPTY_BOARD_POSITION}
            emptyLabel={saved ? value.batchMoveLabel || 'Selected' : 'Choose where to move'}
            defaultBoardId={boardIds.find((id) => id !== DA_BOARD_ID)}
            disabledBoardIds={DISABLED_BOARD_IDS}
            allowLaneOnly={false}
            onChange={(position) => commit(
              { ...fields, [MOVE_KEY]: [position.columnId, position.swimlaneId].filter(Boolean).join(':') },
              { batchPosition: position, batchMoveLabel: '' },
            )}
          />
          {saved && (
            <button
              type="button"
              className="business-rule-form-filter-row-delete"
              onClick={() => commit({ ...fields, [MOVE_KEY]: '' }, { batchPosition: undefined, batchMoveLabel: '' })}
              aria-label="Clear move position"
            >
              <FiX size={14} />
            </button>
          )}
        </div>
        {!saved && <small className="text-muted">Empty: the batch is only closed (marked sent) at the end of the period.</small>}
      </div>
    );
  };

  const renderControl = (field) => {
    const key = field.field_key;
    const current = fields[key] ?? '';
    if (key === MOVE_KEY) return renderMovePosition();
    if (field.field_type === 'dropdown') {
      return (
        <SearchableSelect
          value={current}
          options={[{ value: '', label: NOT_SET }, ...getOptions(field)]}
          placeholder={NOT_SET}
          className="br-value-select"
          menuPortalTarget={document.body}
          onChange={(e) => setField(key, e.target.value)}
        />
      );
    }
    const isNumber = key === 'batch_max_cards';
    return (
      <input
        type={isNumber ? 'number' : 'text'}
        min={isNumber ? 1 : undefined}
        maxLength={key === 'batch_name' ? 30 : key === 'batch_code' ? 10 : undefined}
        className="business-rule-form-condition-input"
        aria-label={field.field_label}
        placeholder="Enter value"
        value={current}
        onChange={(e) => setField(key, key === 'batch_code' ? e.target.value.replace(/[^a-zA-Z0-9]/g, '') : e.target.value)}
      />
    );
  };

  const shownFields = visibleKeys({ ...fields, batch_operation: operation })
    .map((key) => catalog.find((f) => f.field_key === key))
    .filter(Boolean);
  const title = OPERATIONS.find((o) => o.value === operation)?.label;

  return (
    <div className="br-create-action-list">
      <div className="br-create-action-card">
        <button
          type="button"
          className="business-rule-form-action-detail-close"
          onClick={() => onChange({ ...EMPTY_GENERIC_ACTION_VALUE, thenActionId: value.thenActionId })}
          aria-label={`Remove ${title}`}
        >
          <FiX size={14} />
        </button>
        <div className="br-generic-action d-flex flex-column gap-2">
          <h5 className="br-create-action-title">{title}</h5>
          {operation === 'remove' && <span>Takes the card out of its open batch. A batch that is already sent is not changed.</span>}
          {shownFields.length > 0 && (
            <div className="row g-3">
              {shownFields.map((field) => (
                <div key={field.field_key} className={`d-flex flex-column gap-1 ${field.field_key === MOVE_KEY ? 'col-12' : 'col-sm-6'}`}>
                  <span className="business-rule-form-label">{field.field_label}</span>
                  {renderControl(field)}
                </div>
              ))}
            </div>
          )}
          {operation === 'add' && isDaBatch(fields.batch_type) && (
            <small className="text-muted">A DA client batch moves through the DA steps, so there is no name, code or move.</small>
          )}
        </div>
      </div>
    </div>
  );
}

BatchActionPanel.propTypes = {
  action: PropTypes.shape({ action_type_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), action_name: PropTypes.string }).isRequired,
  value: PropTypes.shape({ thenActionId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), fields: PropTypes.object, batchPosition: PropTypes.object, batchMoveLabel: PropTypes.string }).isRequired,
  onChange: PropTypes.func.isRequired,
};

export default BatchActionPanel;
