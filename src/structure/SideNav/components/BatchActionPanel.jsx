import { useEffect } from 'react';
import PropTypes from 'prop-types';
import { FiX } from 'react-icons/fi';
import useBusinessRuleReducer from '../../../store/BusinessRuleReducer';
import InlineTextDropdown from './InlineTextDropdown';
import { EMPTY_GENERIC_ACTION_VALUE } from './genericThenAction';

const DA_BOARD_ID = '29';
const OWN_BATCH = 'own';
const TRIGGER_CLASS = 'business-rule-form-condition-label-btn br-condition-value-text d-inline-flex align-items-center';
const NOT_SET = 'Not Set';

// Fields shown only for "Add" + "Other batch"; a DA client batch moves through the DA steps.
const OWN_ONLY_KEYS = ['batch_name', 'batch_code', 'batch_move_position'];
const ADD_KEYS = ['batch_type', 'batch_name', 'batch_code', 'batch_period', 'batch_split_by', 'batch_max_cards', 'batch_move_position'];


const visibleKeys = (fields) => {
  if ((fields.batch_operation || 'add') === 'remove') return [];
  return ADD_KEYS.filter((key) => !OWN_ONLY_KEYS.includes(key) || fields.batch_type === OWN_BATCH);
};

// THEN "Batch" (create_batch): Add / Remove, then the fields that apply to the chosen batch type.
// Hidden fields are dropped from the value, so they are never saved.
function BatchActionPanel({ action, value, onChange }) {
  const { thenActionFieldsByType, getThenActionFieldsByType, fieldDetailsByKey, getFieldDetails, ruleBoardIds } = useBusinessRuleReducer((s) => s);
  const entry = thenActionFieldsByType[String(action.action_type_id)];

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

  if (!entry || entry.isLoading) return <div className="br-property-picker-empty">Loading...</div>;

  const fields = value.fields ?? {};
  const operation = fields.batch_operation || 'add';
  const hasDaBoard = String(ruleBoardIds ?? '').split(',').includes(DA_BOARD_ID);
  const byKey = (key) => catalog.find((f) => f.field_key === key);

  const commit = (next) => {
    const merged = { batch_operation: operation, ...next };
    const keep = ['batch_operation', ...visibleKeys(merged)];
    // A DA client batch has no name, code or move position.
    const cleaned = Object.fromEntries(Object.entries(merged).filter(([k]) => keep.includes(k)));
    onChange({ ...value, fields: cleaned });
  };
  const setField = (key, next) => commit({ ...fields, [key]: next });

  const getOptions = (field) => {
    const details = fieldDetailsByKey[`regular-${field.regular_field_id}`] ?? field;
    return (details.options ?? []).map((o) => ({
      value: String(o.option_value),
      label: o.option_label,
      disabled: field.field_key === 'batch_type' && String(o.option_value) === OWN_BATCH && hasDaBoard,
    }));
  };

  const renderControl = (field) => {
    const key = field.field_key;
    const current = fields[key] ?? (key === 'batch_operation' ? 'add' : '');
    if (field.field_type === 'dropdown') {
      const options = getOptions(field);
      return (
        <InlineTextDropdown
          value={current}
          options={key === 'batch_operation' ? options : [{ value: '', label: NOT_SET }, ...options]}
          placeholder={NOT_SET}
          triggerClassName={TRIGGER_CLASS}
          searchable={key === 'batch_move_position'}
          onChange={(next) => setField(key, next)}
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

  const shownFields = ['batch_operation', ...visibleKeys({ ...fields, batch_operation: operation })].map(byKey).filter(Boolean);

  return (
    <div className="br-link-card-list">
      <div className="br-link-card">
        <button
          type="button"
          className="business-rule-form-action-detail-close"
          onClick={() => onChange({ ...EMPTY_GENERIC_ACTION_VALUE, thenActionId: value.thenActionId })}
          aria-label={`Remove ${action.action_name}`}
        >
          <FiX size={14} />
        </button>
        <div className="d-flex flex-column gap-2">
          {shownFields.map((field) => (
            <div key={field.field_key} className="d-flex flex-column gap-1">
              <span className="business-rule-form-label">{field.field_label}</span>
              {renderControl(field)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

BatchActionPanel.propTypes = {
  action: PropTypes.shape({ action_type_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), action_name: PropTypes.string }).isRequired,
  value: PropTypes.shape({ thenActionId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), fields: PropTypes.object }).isRequired,
  onChange: PropTypes.func.isRequired,
};

export default BatchActionPanel;
