import { useState } from 'react';
import PropTypes from 'prop-types';
import SearchableSelect from '../../../components/form/SearchableSelect';
import { joinMultiValue, pickChecklistItems, splitMultiValue } from './businessRuleFieldUtils';

// "Checklist (all or some items)": pick a checklist, then "All items" or some of its items.
// The saved value is the picked option_values comma-joined ("all:6" or "159,160").
function ChecklistItemsValue({ options, value, onChange, label }) {
  const [pickedChecklistId, setPickedChecklistId] = useState('');
  const picked = splitMultiValue(value);
  const savedChecklistId = options.find((o) => String(o.option_value) === picked[0])?.checklist_id;
  const checklistId = String(savedChecklistId ?? pickedChecklistId);

  const checklists = [...new Map(options.map((o) => [String(o.checklist_id), o.checklist_name]))]
    .map(([id, name]) => ({ value: id, label: name }));
  const items = options
    .filter((o) => String(o.checklist_id) === checklistId)
    .sort((a, b) => Number(b.is_all_items) - Number(a.is_all_items));
  const allValue = String(items.find((o) => Number(o.is_all_items) === 1)?.option_value ?? '');

  return (
    <div className="d-flex flex-wrap gap-2">
      <SearchableSelect
        value={checklistId}
        onChange={(e) => {
          setPickedChecklistId(e.target.value);
          if (String(e.target.value) !== checklistId) onChange('');
        }}
        options={checklists}
        placeholder="Select checklist"
        className="br-value-select"
        menuPortalTarget={document.body}
        menuPlacement="auto"
      />
      {checklistId && (
        <SearchableSelect
          isMulti
          value={picked}
          onChange={(e) => onChange(joinMultiValue(pickChecklistItems(picked, e.target.value.map(String), allValue)))}
          options={items.map((o) => ({ value: String(o.option_value), label: o.item_label ?? o.option_label }))}
          placeholder={`Select ${label.toLowerCase()} items`}
          className="br-value-select"
          menuPortalTarget={document.body}
          menuPlacement="auto"
        />
      )}
    </div>
  );
}

ChecklistItemsValue.propTypes = {
  options: PropTypes.array.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onChange: PropTypes.func.isRequired,
  label: PropTypes.string.isRequired,
};

export default ChecklistItemsValue;
