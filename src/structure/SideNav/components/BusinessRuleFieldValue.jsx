import { useEffect, useState } from 'react';
import DatePickerField from "@/pages/KanbanBoard/CardFormTabs/shared/components/DatePickerField";
import DateTimePickerField from "@/pages/KanbanBoard/CardFormTabs/shared/components/DateTimePickerField";
import PropTypes from 'prop-types';
import useBusinessRuleReducer from '../../../store/BusinessRuleReducer';
import SearchableSelect from '../../../components/form/SearchableSelect';
import BoardStructureValue from './BoardStructureValue';
import InlineTextDropdown from './InlineTextDropdown';
import OptionColorBadge from './OptionColorBadge';
import ColorValueDropdown from './ColorValueDropdown';
import TagsValueDropdown from './TagsValueDropdown';
import '../../../design/scss/business-rule-generic-action.scss';
import { isSubqueryField,
  BETWEEN_SEPARATOR,
  NOT_SET_LABEL,
  fieldTakesValue,
  fieldNeedsTimeUnit,
  getDateFieldEmptyLabel,
  getDatePeriods,
  getOperatorKey,
  isChecklistField,
  isYesNoOptions,
  joinMultiValue,
  operatorIsBetween,
  operatorTakesValue,
  splitMultiValue,
} from './businessRuleFieldUtils';
import SubqueryValue from './SubqueryValue';
import ChecklistItemsValue from './ChecklistItemsValue';

const EMPTY_OPTIONS = [];
const SELECT_DATE_LABEL = 'Select date';
const SELECT_DATE_VALUE = 'select_date';
const noop = () => {};

const toSelectOptions = (options) =>
  options.map((opt) => ({ value: String(opt.option_value), label: opt.option_label }));

// Same list for the text-style dropdown: keeps each option's colour and icon, and adds the
// leading "Not Set" entry that clears the value.
const toChoiceOptions = (options, fallbackIconName) => [
  { value: '', label: NOT_SET_LABEL },
  ...options.map((opt) => ({
    value: String(opt.option_value),
    label: opt.option_label,
    colorCode: opt.color_code ?? undefined,
    iconName: opt.icon_name ?? fallbackIconName,
  })),
];

// A Yes/No field (e.g. Blocked) reads as its own state instead of "Yes": "Blocked" / "Not blocked".
const toYesNoStateOptions = (options, fieldLabel) =>
  options.map((opt) => ({
    value: String(opt.option_value),
    label: String(opt.option_label).trim().toLowerCase() === 'yes' ? fieldLabel : `Not ${fieldLabel.toLowerCase()}`,
  }));

const toDateTimeLocal = (value) => (value ? String(value).replace(' ', 'T').slice(0, 16) : '');
const fromDateTimeLocal = (value) => (value ? `${value.replace('T', ' ')}:00` : '');

const getOptions = (details, masterOptionsByKey) => {
  if (details?.option_source === 'depends_on') return masterOptionsByKey[details.master_key] ?? EMPTY_OPTIONS;
  return details?.options ?? EMPTY_OPTIONS;
};

// One control for one value, picked by field_type only (guide 1.2).
function ValueControl({ details, operator, options, value, savedLabel, onChange, ariaLabel, defaultBoardId, allowLaneOnlyPosition }) {
  const fieldType = details?.field_type;
  const [isPickingDate, setIsPickingDate] = useState(false);

  // A Yes/No dropdown (e.g. Blocked) opens on its first option, so the row shows that state's
  // text right away. Any other dropdown (e.g. Blocker) starts as "not set" until one is picked.
  const isChoiceDropdown = fieldType === 'dropdown' || fieldType === 'radio';
  const isYesNoDropdown = isChoiceDropdown && isYesNoOptions(options);
  const defaultOptionValue = isYesNoDropdown && String(value ?? '') === ''
    ? String(options[0].option_value)
    : null;
  useEffect(() => {
    if (defaultOptionValue !== null) onChange(defaultOptionValue);
  }, [defaultOptionValue]);

  if (fieldType === 'board_structure' && details?.structure_level) {
    return <BoardStructureValue level={details.structure_level} value={value} savedLabel={savedLabel} defaultBoardId={defaultBoardId} allowLaneOnlyPosition={allowLaneOnlyPosition} onChange={onChange} />;
  }

  if (fieldType === 'tags') {
    return <TagsValueDropdown value={value ?? ''} onChange={onChange} />;
  }

  if (fieldType === 'color') {
    return <ColorValueDropdown value={value ?? ''} ariaLabel={ariaLabel} onChange={onChange} />;
  }

  // A person list (operators, DA coordinators) comes as a dropdown flagged is_multiple.
  const isMultiDropdown = isChoiceDropdown && Number(details?.is_multiple) === 1;
  if (fieldType === 'multiselect' || fieldType === 'checkbox' || isMultiDropdown) {
    return (
      <SearchableSelect
        isMulti
        showSelectAll
        value={splitMultiValue(value)}
        onChange={(e) => onChange(joinMultiValue(e.target.value))}
        options={toSelectOptions(options)}
        placeholder="Select"
        className="br-value-select"
        menuPortalTarget={document.body}
        menuPlacement="auto"
      />
    );
  }

  if (fieldType === 'dropdown' || fieldType === 'radio') {
    const choiceOptions = isYesNoDropdown && ariaLabel ? toYesNoStateOptions(options, ariaLabel) : toChoiceOptions(options, ariaLabel?.toLowerCase() === 'tags' ? 'FiTag' : undefined);
    const selectedChoice = choiceOptions.find((o) => o.value === String(value ?? ''));
    return (
      <InlineTextDropdown
        value={value ?? ''}
        options={choiceOptions}
        triggerIcon={selectedChoice && (selectedChoice.colorCode || selectedChoice.iconName) ? (
          <OptionColorBadge colorCode={selectedChoice.colorCode} iconName={selectedChoice.iconName} />
        ) : null}
        placeholder={NOT_SET_LABEL}
        triggerClassName="business-rule-form-condition-label-btn br-condition-value-text d-inline-flex align-items-center"
        showChevron={!isYesNoDropdown}
        searchable={!isYesNoDropdown}
        onChange={onChange}
      />
    );
  }

  // Deadline / Last moved conditions: read "Not Set v" / "Not Moved v" until a date is chosen
  // from the same list.
  // Under is / is not a date field also offers its periods (Today, This week ...): the period key is
  // the value, or a specific date picked with "Select date".
  const dateEmptyLabel = getDateFieldEmptyLabel(details);
  const periods = fieldType === 'date' || fieldType === 'datetime' ? getDatePeriods(details, operator) : [];
  if (dateEmptyLabel || periods.length > 0) {
    const periodKeys = periods.map((p) => String(p.option_value));
    const currentValue = String(value ?? '');
    const isPeriodValue = periodKeys.includes(currentValue);
    const hasDate = (currentValue !== '' && !isPeriodValue) || isPickingDate;
    // "Not Moved" / "Not Set" only means something under is / is not.
    const showEmptyChoice = !!dateEmptyLabel && ['is', 'is_not'].includes(getOperatorKey(operator));
    const emptyLabel = showEmptyChoice ? dateEmptyLabel : SELECT_DATE_LABEL;
    const dropdownOptions = [
      ...(showEmptyChoice ? [{ value: '', label: dateEmptyLabel }] : []),
      ...periods.map((p) => ({ value: String(p.option_value), label: p.option_label })),
      { value: SELECT_DATE_VALUE, label: SELECT_DATE_LABEL },
    ];
    let dropdownValue = '';
    if (isPeriodValue) dropdownValue = currentValue;
    else if (hasDate) dropdownValue = SELECT_DATE_VALUE;
    return (
      <div className="d-flex flex-column gap-2">
        <InlineTextDropdown
          value={dropdownValue}
          options={dropdownOptions}
          placeholder={emptyLabel}
          triggerClassName="business-rule-form-condition-label-btn br-condition-value-text"
          onChange={(next) => {
            setIsPickingDate(next === SELECT_DATE_VALUE);
            if (next === SELECT_DATE_VALUE) {
              if (isPeriodValue) onChange('');
              return;
            }
            onChange(next);
          }}
        />
        {hasDate && (
          fieldType === 'datetime' ? (
            <DateTimePickerField
              dateValue={toDateTimeLocal(value)}
              onDateTimeChange={({ date, time }) => onChange(date ? fromDateTimeLocal(`${date}T${time || '00:00'}`) : '')}
              placeholder="DD/MM/YYYY HH:mm"
            />
          ) : (
            <DatePickerField
              dateValue={value ?? ''}
              onDateChange={(e) => onChange(e.target.value)}
              placeholder="DD/MM/YYYY"
            />
          )
        )}
      </div>
    );
  }

  if (fieldType === 'date') {
    return (
      <DatePickerField
        dateValue={value ?? ''}
        onDateChange={(e) => onChange(e.target.value)}
        placeholder="DD/MM/YYYY"
      />
    );
  }

  if (fieldType === 'datetime') {
    return (
      <DateTimePickerField
        dateValue={toDateTimeLocal(value)}
        onDateTimeChange={({ date, time }) => onChange(date ? fromDateTimeLocal(`${date}T${time || '00:00'}`) : '')}
        placeholder="DD/MM/YYYY HH:mm"
      />
    );
  }

  if (fieldType === 'textarea') {
    return (
      <textarea
        className="business-rule-form-condition-input"
        aria-label={ariaLabel}
        rows={2}
        placeholder="Enter value"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  return (
    <input
      type={fieldType === 'number' ? 'number' : fieldType === 'email' ? 'email' : 'text'}
      className="business-rule-form-condition-input"
      aria-label={ariaLabel}
      placeholder="Enter value"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

ValueControl.propTypes = {
  details: PropTypes.object,
  operator: PropTypes.object,
  options: PropTypes.array.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onChange: PropTypes.func.isRequired,
  ariaLabel: PropTypes.string,
  defaultBoardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
};

/**
 * Value box for one Business Rule field row (guide section 1). The control comes from the
 * field's own field_type, the choices from option_source, and the box adapts to the picked
 * operator: hidden for is empty / are present, two values for is between, number + time
 * unit for in next / in last / was more than.
 */
function BusinessRuleFieldValue({
  details, operator, value, savedLabel, timeUnitId, timeUnits = EMPTY_OPTIONS, onChange, onTimeUnitChange = noop, label = 'Value', defaultBoardId, allowLaneOnlyPosition = false, renderPropertyPicker,
}) {
  const { masterOptionsByKey, getMasterOptions } = useBusinessRuleReducer();

  const masterKey = details?.option_source === 'depends_on' ? details.master_key : null;
  useEffect(() => {
    if (masterKey) getMasterOptions(masterKey);
  }, [masterKey, getMasterOptions]);

  // A number + unit row opens on the first unit (days), so a typed number is never saved without one.
  const needsUnit = fieldNeedsTimeUnit(details, operator) && fieldTakesValue(details) && operatorTakesValue(operator);
  const firstUnitId = timeUnits[0]?.time_unit_id;
  useEffect(() => {
    if (needsUnit && String(timeUnitId ?? '') === '' && firstUnitId != null) onTimeUnitChange(String(firstUnitId));
  }, [needsUnit, timeUnitId, firstUnitId]);

  // Checklist field: are present / are not present still need the checklist, so any operator takes a value.
  if (isChecklistField(details)) {
    return <ChecklistItemsValue options={details.options} value={value} label={label} onChange={onChange} />;
  }

  if (!fieldTakesValue(details) || !operatorTakesValue(operator)) return null;

  if (isSubqueryField(details)) {
    // No picker is handed in where a subquery cannot be edited, so no text box is drawn there either.
    return renderPropertyPicker ? (
      <SubqueryValue value={value} savedLabel={savedLabel} defaultBoardId={defaultBoardId} renderPropertyPicker={renderPropertyPicker} onChange={onChange} />
    ) : null;
  }

  const options = getOptions(details, masterOptionsByKey);

  if (fieldNeedsTimeUnit(details, operator)) {
    // is between takes two amounts sharing one unit.
    const isBetween = operatorIsBetween(operator);
    const amounts = isBetween ? String(value ?? '').split(BETWEEN_SEPARATOR) : [value ?? ''];
    const [from = '', to = ''] = amounts;
    const renderAmount = (amount, ariaSuffix, toValue) => (
      <input
        type="number"
        min="0"
        className="business-rule-form-condition-input"
        aria-label={`${label} ${ariaSuffix}`}
        placeholder="Enter value"
        value={amount}
        onChange={(e) => onChange(toValue(e.target.value))}
      />
    );
    return (
      <div className={`d-flex align-items-center gap-2${isBetween ? ' br-between-value' : ''}`}>
        {isBetween ? (
          <>
            {renderAmount(from, 'from', (next) => `${next}${BETWEEN_SEPARATOR}${to}`)}
            <span>and</span>
            {renderAmount(to, 'to', (next) => `${from}${BETWEEN_SEPARATOR}${next}`)}
          </>
        ) : renderAmount(from, 'amount', (next) => next)}
        <SearchableSelect
          value={timeUnitId ?? ''}
          onChange={(e) => onTimeUnitChange(e.target.value)}
          options={timeUnits.map((unit) => ({ value: String(unit.time_unit_id), label: unit.unit_label }))}
          placeholder="Unit"
          className="br-value-select br-time-unit-select"
          menuPortalTarget={document.body}
          menuPlacement="auto"
        />
      </div>
    );
  }

  if (operatorIsBetween(operator)) {
    const [from = '', to = ''] = String(value ?? '').split(BETWEEN_SEPARATOR);
    return (
      <div className="d-flex flex-column gap-2 br-between-value">
        <ValueControl
          details={details}
          options={options}
          value={from}
          ariaLabel={`${label} from`}
          onChange={(next) => onChange(`${next}${BETWEEN_SEPARATOR}${to}`)}
        />
        <span>and</span>
        <ValueControl
          details={details}
          options={options}
          value={to}
          ariaLabel={`${label} to`}
          onChange={(next) => onChange(`${from}${BETWEEN_SEPARATOR}${next}`)}
        />
      </div>
    );
  }

  return (
    <ValueControl details={details} operator={operator} options={options} value={value} savedLabel={savedLabel} ariaLabel={label} defaultBoardId={defaultBoardId} allowLaneOnlyPosition={allowLaneOnlyPosition} onChange={onChange} />
  );
}

BusinessRuleFieldValue.propTypes = {
  details: PropTypes.object,
  operator: PropTypes.object,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  savedLabel: PropTypes.string,
  timeUnitId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  timeUnits: PropTypes.array,
  onChange: PropTypes.func.isRequired,
  onTimeUnitChange: PropTypes.func,
  label: PropTypes.string,
  defaultBoardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  allowLaneOnlyPosition: PropTypes.bool,
  renderPropertyPicker: PropTypes.func,
};

export default BusinessRuleFieldValue;
