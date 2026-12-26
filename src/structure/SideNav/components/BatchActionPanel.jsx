import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { FiPlus, FiX } from 'react-icons/fi';
import useBusinessRuleReducer from '../../../store/BusinessRuleReducer';
import SearchableSelect from '../../../components/form/SearchableSelect';
import MoveTargetAction from './MoveTargetAction';
import ThenFieldPickerModal from './ThenFieldPickerModal';
import GenericThenActionEditor from './GenericThenActionEditor';
import { EMPTY_BOARD_POSITION, EMPTY_GENERIC_ACTION_VALUE } from './genericThenAction';
import { NOTIFICATION_BATCH_FIELDS } from './businessRulesData';

const DA_BOARD_ID = '29';
const OWN_BATCH = 'own';
const NOT_SET = 'Not Set';
const DISABLED_BOARD_IDS = [DA_BOARD_ID];
const MOVE_KEY = 'batch_move_position';
const TO_KEY = 'batch_to_position';
const STOP_COLUMN_KEY = 'batch_notify_stop_column';
// An item holds at most one of these, so they share value.batchPosition / value.batchMoveLabel.
const POSITION_KEYS = [MOVE_KEY, TO_KEY, STOP_COLUMN_KEY];
// Choices for the card itself (one per rule); the rest act on the whole batch.
const CARD_OPERATIONS = ['add', 'remove'];
const OPERATION_LABELS = {
  add: 'Add card to batch',
  remove: 'Remove card from batch',
  move: 'Move the batch',
  update: 'Update the batch',
  notify: 'Notify about the batch',
  close: 'Close the batch',
};
const HELP_TEXTS = {
  remove: 'Takes the card out of its open batch. A batch that is already sent is not changed.',
  move: 'Moves every card of the batch. Only Other batches (DA batches move through the DA steps).',
  notify: 'One message per batch, not one per card. With a repeat, it is sent again every N days until the stop condition.',
  close: 'Marks the batch as closed now. New cards go into a new batch. Reminders about it stop.',
};

// Fields shown only for "Add" + "Other batch"; a DA client batch moves through the DA steps.
const OWN_ONLY_KEYS = ['batch_name', 'batch_code', MOVE_KEY];
const ADD_KEYS = ['batch_type', 'batch_period', 'batch_name', 'batch_code', 'batch_split_by', 'batch_max_cards', MOVE_KEY];

const isDaBatch = (type) => String(type ?? '').startsWith('da');

const visibleKeys = (fields) => {
  const operation = fields.batch_operation;
  if (operation === 'remove') return [];
  if (operation === 'add') return ADD_KEYS.filter((key) => !OWN_ONLY_KEYS.includes(key) || fields.batch_type === OWN_BATCH);
  const keys = ['batch_target'];
  if (fields.batch_target === 'named') keys.push('batch_target_name');
  if (operation === 'move') keys.push(TO_KEY);
  if (operation === 'notify') {
    keys.push('batch_notify_repeat_days');
    if (Number(fields.batch_notify_repeat_days) > 0) {
      keys.push('batch_notify_stop');
      if (fields.batch_notify_stop === 'left_column') keys.push(STOP_COLUMN_KEY);
    }
  }
  return keys;
};

// Update the batch also carries the picked card / custom fields; no other choice may.
const isKeptKey = (fields, key) => key === 'batch_operation' || visibleKeys(fields).includes(key)
  || (fields.batch_operation === 'update' && !key.startsWith('batch_'));

const getOperation = (item) => item.fields?.batch_operation || (Object.keys(item.fields ?? {}).length > 0 ? 'add' : '');

// The back end wants the DA board in the Board filter for a DA client batch, and refuses
// "Other batch" when that is the only board.
const isBatchTypeAllowed = (type, boardIds) => {
  if (type === OWN_BATCH) return boardIds.length === 0 || boardIds.some((id) => id !== DA_BOARD_ID);
  return !isDaBatch(type) || boardIds.includes(DA_BOARD_ID);
};

// One batch action of the list: its settings. Hidden fields are dropped from the value, so they are never saved.
function BatchItem({ value, onChange, onRemove, catalog, getOptions, boardIds, updateAction, triggerTypeId, onEditMessage }) {
  const fields = value.fields ?? {};
  const operation = getOperation(value);
  const title = getOptions('batch_operation').find((o) => o.value === operation)?.label ?? OPERATION_LABELS[operation];

  const commit = (next, extra = {}) => {
    const merged = { ...next, batch_operation: operation };
    const cleaned = Object.fromEntries(Object.entries(merged).filter(([k]) => isKeptKey(merged, k)));
    const moveState = POSITION_KEYS.some((k) => visibleKeys(merged).includes(k)) ? {} : { batchPosition: undefined, batchMoveLabel: '' };
    onChange({ ...value, ...extra, ...moveState, fields: cleaned });
  };
  const setField = (key, next) => commit({ ...fields, [key]: next });

  const renderPosition = (key, label) => {
    const saved = fields[key];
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
              { ...fields, [key]: [position.columnId, position.swimlaneId].filter(Boolean).join(':') },
              { batchPosition: position, batchMoveLabel: '' },
            )}
          />
          {saved && (
            <button
              type="button"
              className="business-rule-form-filter-row-delete"
              onClick={() => commit({ ...fields, [key]: '' }, { batchPosition: undefined, batchMoveLabel: '' })}
              aria-label={`Clear ${label}`}
            >
              <FiX size={14} />
            </button>
          )}
        </div>
        {!saved && key === MOVE_KEY && <small className="text-muted">Empty: the batch is only closed (marked sent) at the end of the period.</small>}
      </div>
    );
  };

  const renderControl = (field) => {
    const key = field.field_key;
    const current = fields[key] ?? '';
    if (POSITION_KEYS.includes(key)) return renderPosition(key, field.field_label);
    if (field.field_type === 'dropdown') {
      return (
        <SearchableSelect
          value={current}
          options={[{ value: '', label: NOT_SET }, ...getOptions(key)]}
          placeholder={NOT_SET}
          className="br-value-select"
          menuPortalTarget={document.body}
          onChange={(e) => setField(key, e.target.value)}
        />
      );
    }
    const isRepeat = key === 'batch_notify_repeat_days';
    const isNumber = key === 'batch_max_cards' || isRepeat;
    let min;
    if (isNumber) min = isRepeat ? 0 : 1;
    return (
      <input
        type={isNumber ? 'number' : 'text'}
        min={min}
        max={isRepeat ? 365 : undefined}
        maxLength={key === 'batch_name' || key === 'batch_target_name' ? 30 : key === 'batch_code' ? 10 : undefined}
        className="business-rule-form-condition-input"
        aria-label={field.field_label}
        placeholder="Enter value"
        value={current}
        onChange={(e) => setField(key, key === 'batch_code' ? e.target.value.replace(/[^a-zA-Z0-9]/g, '') : e.target.value)}
      />
    );
  };

  const renderFields = (keys) => {
    const shown = keys.map((key) => catalog.find((f) => f.field_key === key)).filter(Boolean);
    return shown.length > 0 && (
      <div className="row g-3">
        {shown.map((field) => (
          <div key={field.field_key} className={`d-flex flex-column gap-1 ${POSITION_KEYS.includes(field.field_key) ? 'col-12' : 'col-sm-6'}`}>
            <span className="business-rule-form-label">{field.field_label}</span>
            {renderControl(field)}
          </div>
        ))}
      </div>
    );
  };

  const renderUpdateFields = () => {
    if (!updateAction) return <small className="text-muted">Card fields are not available for this trigger.</small>;
    const isBatchKey = ([key]) => key.startsWith('batch_');
    const entries = Object.entries(fields);
    return (
      <GenericThenActionEditor
        action={updateAction}
        value={{ ...value, fields: Object.fromEntries(entries.filter((e) => !isBatchKey(e))), more: [] }}
        addLabel="Add field"
        triggerTypeId={triggerTypeId}
        allowRepeat={false}
        defaultBoardId={boardIds[0]}
        onChange={(next) => onChange({ ...next, more: undefined, fields: { ...Object.fromEntries(entries.filter(isBatchKey)), ...next.fields } })}
      />
    );
  };

  const keys = visibleKeys({ ...fields, batch_operation: operation });
  // Notify: the message sits between "Which batch" and the repeat settings.
  const isAfterMessage = (key) => operation === 'notify' && key.startsWith('batch_notify_');

  return (
    <div className="br-create-action-card">
      <button type="button" className="business-rule-form-action-detail-close" onClick={onRemove} aria-label={`Remove ${title}`}>
        <FiX size={14} />
      </button>
      <div className="br-generic-action d-flex flex-column gap-2">
        <h5 className="br-create-action-title">{title}</h5>
        {HELP_TEXTS[operation] && <small className="text-muted">{HELP_TEXTS[operation]}</small>}
        {renderFields(keys.filter((key) => !isAfterMessage(key)))}
        {operation === 'update' && renderUpdateFields()}
        {operation === 'notify' && (
          <div className="d-flex flex-column align-items-start gap-1">
            <button type="button" className="business-rule-form-add-link" onClick={onEditMessage}>
              {value.notificationId ? 'Edit message' : 'Set up message'}
            </button>
            <div className="d-flex flex-wrap gap-1">
              {NOTIFICATION_BATCH_FIELDS.map((name) => (
                <span key={name} className="business-rule-form-action-chip-label">{`{${name}}`}</span>
              ))}
            </div>
          </div>
        )}
        {renderFields(keys.filter(isAfterMessage))}
        {operation === 'add' && isDaBatch(fields.batch_type) && (
          <small className="text-muted">A DA client batch moves through the DA steps, so there is no name, code or move.</small>
        )}
      </div>
    </div>
  );
}

BatchItem.propTypes = {
  value: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  catalog: PropTypes.array.isRequired,
  getOptions: PropTypes.func.isRequired,
  boardIds: PropTypes.arrayOf(PropTypes.string).isRequired,
  updateAction: PropTypes.object,
  triggerTypeId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onEditMessage: PropTypes.func.isRequired,
};

// THEN "Batch the card" (create_batch): a list of batch actions, each saved as its own then action.
// The first item is the value itself, the others are in value.more.
function BatchActionPanel({ action, value, onChange, updateAction, triggerTypeId, onEditMessage }) {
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

  const boardIds = String(ruleBoardIds ?? '').split(',').filter(Boolean);
  const items = getOperation(value) ? [value, ...(value.more ?? [])] : [];
  const setItems = (next) => onChange(next.length > 0
    ? { ...next[0], more: next.slice(1) }
    : { ...EMPTY_GENERIC_ACTION_VALUE });

  // Cleared only when the Board filter changes: on opening a saved rule the boards arrive after the action.
  const boardsRef = useRef(ruleBoardIds);
  useEffect(() => {
    if (boardsRef.current === ruleBoardIds) return;
    boardsRef.current = ruleBoardIds;
    const isStale = (item) => item.fields?.batch_type && !isBatchTypeAllowed(item.fields.batch_type, boardIds);
    if (items.some(isStale)) setItems(items.map((item) => (isStale(item) ? { ...item, fields: { ...item.fields, batch_type: '' } } : item)));
  }, [ruleBoardIds]);

  if (!entry || entry.isLoading) return <div className="br-property-picker-empty">Loading...</div>;

  const getOptions = (fieldKey) => {
    const field = catalog.find((f) => f.field_key === fieldKey);
    if (!field) return [];
    const details = fieldDetailsByKey[`regular-${field.regular_field_id}`] ?? field;
    return (details.options ?? []).map((o) => ({
      value: String(o.option_value),
      label: o.option_label,
      disabled: fieldKey === 'batch_type' && !isBatchTypeAllowed(String(o.option_value), boardIds),
    })).sort((x, y) => Number(x.disabled) - Number(y.disabled)); // selectable choices first
  };

  const apiOperations = getOptions('batch_operation');
  const operations = (apiOperations.length > 0
    ? apiOperations
    : Object.entries(OPERATION_LABELS).map(([key, label]) => ({ value: key, label }))
  ).map((o) => ({
    field_key: o.value,
    field_label: o.label,
    group: CARD_OPERATIONS.includes(o.value) ? 'For the card' : 'For the whole batch',
  }));
  const hasCardOperation = items.some((item) => CARD_OPERATIONS.includes(getOperation(item)));

  const handleAdd = ([picked]) => {
    const operation = picked.field_key;
    const fields = { batch_operation: operation };
    if (!CARD_OPERATIONS.includes(operation)) fields.batch_target = 'card';
    setItems([...items, { ...EMPTY_GENERIC_ACTION_VALUE, fields }]);
  };

  return (
    <div className="br-create-action-list">
      {items.map((item, index) => (
        <BatchItem
          // shortcut: keyed by position, so a removed item's open dropdown state passes to the next one.
          key={item.thenActionId ?? `new-${index}`}
          value={item}
          onChange={(next) => setItems(items.map((current, i) => (i === index ? next : current)))}
          onRemove={() => setItems(items.filter((current, i) => i !== index))}
          catalog={catalog}
          getOptions={getOptions}
          boardIds={boardIds}
          updateAction={updateAction}
          triggerTypeId={triggerTypeId}
          onEditMessage={() => onEditMessage(index, item.notificationId ?? null)}
        />
      ))}
      <button type="button" className="business-rule-form-add-link align-self-start" onClick={() => setIsPicking(true)}>
        <FiPlus size={14} aria-hidden />
        Add new action
      </button>
      <ThenFieldPickerModal
        isAction
        show={isPicking}
        fields={operations}
        addedKeys={hasCardOperation ? CARD_OPERATIONS : undefined}
        onClose={() => setIsPicking(false)}
        onAdd={handleAdd}
      />
    </div>
  );
}

BatchActionPanel.propTypes = {
  action: PropTypes.shape({ action_type_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), action_name: PropTypes.string }).isRequired,
  value: PropTypes.shape({ thenActionId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), fields: PropTypes.object, more: PropTypes.array }).isRequired,
  onChange: PropTypes.func.isRequired,
  updateAction: PropTypes.object,
  triggerTypeId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onEditMessage: PropTypes.func.isRequired,
};

export default BatchActionPanel;
