import { Fragment } from "react";
import PropTypes from "prop-types";
import { FiClock, FiSave } from "react-icons/fi";
import DateTimePickerField from "@/pages/KanbanBoard/CardFormTabs/shared/components/DateTimePickerField";
import { PopoverFileUploadField } from "./GroPopoverStageExtraFields";
import { GRO_FIELD_SOURCE, isGroDateTimeFieldType, isGroFileFieldType } from "./groDynamicTaskFields";
import { groDynamicEntryKey, resolveGroNowDateTimeParts, resolveGroTimeObjectValueKey } from "./groCardUtils";
import CustomSelect from "@/components/CommonSelect";

/** react-select styles for popover dropdowns — matches the 44px popover controls. */
const groDynSelectStyles = (hasError) => ({
  container: (base) => ({ ...base, padding: 0 }),
  control: (base, state) => ({
    ...base,
    minHeight: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "var(--surface-primary)",
    borderColor: hasError ? "#fca5a5" : state.isFocused ? "#2563eb" : "var(--border-primary)",
    boxShadow: state.isFocused ? "0 0 0 2px rgba(37, 99, 235, 0.12)" : "none",
    cursor: "pointer",
    "&:hover": { borderColor: state.isFocused ? "#2563eb" : "#9ca3af" },
  }),
  valueContainer: (base) => ({ ...base, padding: "0 12px" }),
  singleValue: (base) => ({ ...base, color: "var(--text-primary)", fontSize: 13 }),
  placeholder: (base) => ({ ...base, color: "var(--input-placeholder)", fontSize: 13 }),
  input: (base) => ({ ...base, color: "var(--text-primary)", margin: 0 }),
  indicatorSeparator: () => ({ display: "none" }),
  dropdownIndicator: (base, state) => ({
    ...base,
    padding: "0 10px",
    color: "var(--text-secondary)",
    transition: "transform 0.15s ease",
    transform: state.selectProps.menuIsOpen ? "rotate(180deg)" : "none",
  }),
  clearIndicator: (base) => ({ ...base, padding: "0 4px", color: "var(--text-secondary)" }),
  menuPortal: (base) => ({ ...base, zIndex: 16000 }),
  menu: (base) => ({
    ...base,
    marginTop: 6,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "var(--surface-primary)",
    border: "1px solid var(--border-primary)",
    boxShadow: "0 12px 32px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.06)",
  }),
  menuList: (base) => ({ ...base, padding: 6, backgroundColor: "var(--surface-primary)" }),
  option: (base, state) => ({
    ...base,
    padding: "9px 12px",
    marginBottom: 2,
    borderRadius: 8,
    fontSize: 13,
    fontWeight: state.isSelected ? 600 : 500,
    cursor: "pointer",
    color: state.isSelected ? "#1d4ed8" : "var(--text-primary)",
    backgroundColor: state.isSelected
      ? "rgba(37, 99, 235, 0.1)"
      : state.isFocused
        ? "var(--hover-bg)"
        : "transparent",
    "&:active": { backgroundColor: "rgba(37, 99, 235, 0.16)" },
  }),
});

const FieldShell = ({ label, required, error, className = "", children }) => (
  <div className={`gro-inward-popover-field${className ? ` ${className}` : ""}${error ? " gro-inward-popover-field--error" : ""}`}>
    <span className="gro-inward-popover-label" title={label}>
      {label}
      {required ? <span className="text-danger"> *</span> : null}
    </span>
    {children}
    {error ? <span className="gro-inward-popover-field-error">{error}</span> : null}
  </div>
);

FieldShell.propTypes = {
  label: PropTypes.string,
  required: PropTypes.bool,
  error: PropTypes.string,
  className: PropTypes.string,
  children: PropTypes.node,
};

/** One time-object field (built by GROCardView's buildInwardTimeObjectField). */
export function GroPopoverTimeObjectField({ field, disabled = false }) {
  return (
    <FieldShell
      label={field.label}
      required={field.isRequired}
      error={field.error}
      className="gro-inward-popover-datetime-full"
    >
      <div className="gro-inward-popover-datetime-row">
        <DateTimePickerField
          dateValue={field.pickerParts?.date ?? ""}
          timeValue={field.pickerParts?.time ?? ""}
          onDateTimeChange={field.onDateTimeChange}
          placeholder="DD/MM/YYYY HH:mm"
          popperClassName="gro-inward-datetime-popper"
          disabled={disabled}
          hasError={Boolean(field.error)}
        />
        {field.onCaptureNow ? (
          <button
            type="button"
            className="gro-inward-time-capture-btn"
            title={`Set ${field.label} to now`}
            aria-label={`Set ${field.label} to now`}
            disabled={disabled || field.capturing}
            aria-busy={field.capturing || undefined}
            onClick={field.onCaptureNow}
          >
            {field.capturing ? (
              <span className="spinner-border spinner-border-sm gro-inward-time-capture-spinner" aria-hidden="true" />
            ) : (
              <FiClock size={16} />
            )}
          </button>
        ) : null}
      </div>
    </FieldShell>
  );
}

GroPopoverTimeObjectField.propTypes = {
  field: PropTypes.object.isRequired,
  disabled: PropTypes.bool,
};

/** Blue square button beside a field (clock or save) — saves just that field. */
function FieldSaveButton({ icon, title, disabled, saving, onClick }) {
  return (
    <button
      type="button"
      className="gro-inward-time-capture-btn"
      title={title}
      aria-label={title}
      disabled={disabled || saving}
      aria-busy={saving || undefined}
      onClick={onClick}
    >
      {saving ? (
        <span className="spinner-border spinner-border-sm gro-inward-time-capture-spinner" aria-hidden="true" />
      ) : (
        icon
      )}
    </button>
  );
}

FieldSaveButton.propTypes = {
  icon: PropTypes.node.isRequired,
  title: PropTypes.string.isRequired,
  disabled: PropTypes.bool,
  saving: PropTypes.bool,
  onClick: PropTypes.func.isRequired,
};

/** Control + its save button on one row (`top`: align the button to the control's top, for textareas). */
const ControlRow = ({ top = false, children }) => (
  <div className={`gro-inward-popover-datetime-row${top ? " gro-inward-popover-datetime-row--top" : ""}`}>
    {children}
  </div>
);

ControlRow.propTypes = { top: PropTypes.bool, children: PropTypes.node };

const hasText = (value) => String(value ?? "").trim() !== "";

function GroTaskFieldInput({
  field,
  value,
  error,
  existingFile,
  disabled,
  fileInputRefs,
  onChange,
  onSaveField,
  saving = false,
}) {
  const key = field.field_key;
  const type = field.field_type;
  const placeholder = field.placeholder || `Enter ${field.label.toLowerCase()}`;

  // Save icon beside every non-datetime field: saves the field's current value on its own.
  // Without a save handler (none passed) no button is shown.
  const saveButton = (canSave) =>
    onSaveField ? (
      <FieldSaveButton
        icon={<FiSave size={16} />}
        title={`Save ${field.label}`}
        disabled={disabled || !canSave}
        saving={saving}
        onClick={() => onSaveField(field, value)}
      />
    ) : null;

  if (isGroFileFieldType(type)) {
    return (
      <PopoverFileUploadField
        label={field.label}
        fieldKey={key}
        file={value}
        existingFile={existingFile}
        error={error}
        disabled={disabled}
        fileInputRefs={fileInputRefs}
        onFileChange={onChange}
        required={field.is_required}
        action={saveButton(Boolean(value))}
      />
    );
  }

  if (isGroDateTimeFieldType(type)) {
    return (
      <FieldShell label={field.label} required={field.is_required} error={error} className="gro-inward-popover-datetime-full">
        <ControlRow>
          <DateTimePickerField
            dateValue={value?.date ?? ""}
            timeValue={value?.time ?? ""}
            onDateTimeChange={({ date, time }) =>
              onChange(key, { date: date || "", time: time ? String(time).slice(0, 5) : "" })
            }
            placeholder="DD/MM/YYYY HH:mm"
            popperClassName="gro-inward-datetime-popper"
            disabled={disabled}
            hasError={Boolean(error)}
          />
          {/* Clock: stamps "now" and saves just this field (as time objects do); without a
              save handler it only fills the form. */}
          <FieldSaveButton
            icon={<FiClock size={16} />}
            title={`Set ${field.label} to now`}
            disabled={disabled}
            saving={saving}
            onClick={() => {
              const now = resolveGroNowDateTimeParts();
              if (onSaveField) onSaveField(field, now);
              else onChange(key, now);
            }}
          />
        </ControlRow>
      </FieldShell>
    );
  }

  if (type === "checkbox" || type === "boolean") {
    return (
      <FieldShell label={field.label} required={field.is_required} error={error}>
        <ControlRow>
          <input
            type="checkbox"
            checked={value === true}
            disabled={disabled}
            onChange={(e) => onChange(key, e.target.checked)}
          />
          {saveButton(true)}
        </ControlRow>
      </FieldShell>
    );
  }

  if (type === "select" || type === "dropdown" || type === "radio" || field.options.length > 0) {
    return (
      <FieldShell label={field.label} required={field.is_required} error={error}>
        <ControlRow>
          <CustomSelect
            showIndicator
            className="gro-dyn-select"
            classNamePrefix="gro-dyn-select"
            options={field.options}
            value={value ?? ""}
            placeholder={`Select ${field.label.toLowerCase()}`}
            isDisabled={disabled}
            isSearchable={false}
            styles={groDynSelectStyles(Boolean(error))}
            onChange={(opt) => onChange(key, opt?.value ?? "")}
          />
          {saveButton(hasText(value))}
        </ControlRow>
      </FieldShell>
    );
  }

  if (type === "textarea" || type === "remarks" || type === "longtext") {
    return (
      <FieldShell label={field.label} required={field.is_required} error={error}>
        <ControlRow top>
          <textarea
            className="gro-inward-popover-textarea"
            rows={3}
            placeholder={placeholder}
            value={value ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(key, e.target.value)}
          />
          {saveButton(hasText(value))}
        </ControlRow>
      </FieldShell>
    );
  }

  const inputType = ["number", "date", "time", "email"].includes(type) ? type : "text";
  return (
    <FieldShell label={field.label} required={field.is_required} error={error}>
      <ControlRow>
        <input
          type={inputType}
          className="gro-inward-popover-input"
          placeholder={placeholder}
          value={value ?? ""}
          disabled={disabled}
          onChange={(e) => onChange(key, e.target.value)}
        />
        {saveButton(hasText(value))}
      </ControlRow>
    </FieldShell>
  );
}

GroTaskFieldInput.propTypes = {
  field: PropTypes.object.isRequired,
  value: PropTypes.any,
  error: PropTypes.string,
  existingFile: PropTypes.object,
  disabled: PropTypes.bool,
  fileInputRefs: PropTypes.shape({ current: PropTypes.object }),
  onChange: PropTypes.func.isRequired,
  onSaveField: PropTypes.func,
  saving: PropTypes.bool,
};

/** One `task.fields` entry: a time object (via its built field) or a task field input. */
export function GroDynamicField({
  entry,
  timeObjectFieldsByKey,
  values,
  errors,
  existingFiles,
  onChange,
  fileInputRefs,
  onSaveTaskField,
  savingKey = null,
  disabled = false,
}) {
  const { source, item } = entry;
  if (source === GRO_FIELD_SOURCE.TIME_OBJECT) {
    const field = timeObjectFieldsByKey?.[resolveGroTimeObjectValueKey(item)];
    return field ? <GroPopoverTimeObjectField field={field} disabled={disabled} /> : null;
  }
  const key = item.field_key;
  return (
    <GroTaskFieldInput
      field={item}
      value={values?.[key]}
      error={errors?.[key]}
      existingFile={existingFiles?.[key]}
      disabled={disabled}
      fileInputRefs={fileInputRefs}
      onChange={onChange}
      onSaveField={onSaveTaskField}
      saving={savingKey != null && savingKey === key}
    />
  );
}

GroDynamicField.propTypes = {
  entry: PropTypes.shape({ source: PropTypes.string, item: PropTypes.object }).isRequired,
  timeObjectFieldsByKey: PropTypes.object,
  values: PropTypes.object,
  errors: PropTypes.object,
  existingFiles: PropTypes.object,
  onChange: PropTypes.func.isRequired,
  fileInputRefs: PropTypes.shape({ current: PropTypes.object }),
  onSaveTaskField: PropTypes.func,
  savingKey: PropTypes.string,
  disabled: PropTypes.bool,
};

/**
 * Renders every popover field from get_call_detail_by_id `task.fields`, in API order:
 * time objects via the time-object state, task fields by their `field_type`.
 */
function GroDynamicPopoverFields({
  order,
  timeObjectFieldsByKey,
  timeObjectsLoading = false,
  values,
  errors,
  existingFiles,
  onChange,
  fileInputRefs,
  onSaveTaskField,
  savingKey = null,
  disabled = false,
}) {
  if (timeObjectsLoading) {
    return (
      <div className="gro-inward-popover-field">
        <span className="gro-inward-popover-label gro-inward-popover-loading">Loading fields…</span>
      </div>
    );
  }

  // Multi-column grid; the parent popover widens via `:has(.gro-dynamic-popover-grid)`.
  // With two fields or fewer, stack them one under another in a narrower popover.
  // When every field carries `row_no` / `col_no`, each is placed at that grid cell.
  const fieldOrder = Array.isArray(order) ? order : [];
  const isStacked = fieldOrder.length <= 2;
  const isPositioned = !isStacked && fieldOrder.every((entry) => entry.row && entry.col);
  // At least 3 grid columns, so a 2-column layout (e.g. Applying MWP) keeps the same field
  // width as a 3-column one (e.g. Inward Clearance) and leaves the extra column blank.
  const MIN_POSITIONED_COLUMNS = 3;
  const columnCount = isPositioned
    ? Math.max(MIN_POSITIONED_COLUMNS, ...fieldOrder.map((entry) => entry.col))
    : 0;
  const gridClassName = [
    "gro-dynamic-popover-grid",
    isStacked ? "gro-dynamic-popover-grid--stacked" : "",
    isPositioned ? "gro-dynamic-popover-grid--positioned" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const fieldProps = {
    timeObjectFieldsByKey,
    values,
    errors,
    existingFiles,
    onChange,
    fileInputRefs,
    onSaveTaskField,
    savingKey,
    disabled,
  };
  const renderField = (entry) => <GroDynamicField entry={entry} {...fieldProps} />;

  if (isPositioned) {
    // One container per `col_no` (fields sorted by `row_no`), so each column scrolls on its own.
    const columns = new Map();
    fieldOrder.forEach((entry) => {
      if (!columns.has(entry.col)) columns.set(entry.col, []);
      columns.get(entry.col).push(entry);
    });
    const sortedColumns = [...columns.entries()].sort(([a], [b]) => a - b);

    return (
      <div className={gridClassName} style={{ "--gro-dyn-cols": columnCount }}>
        {sortedColumns.map(([col, entries]) => (
          <div key={col} className="gro-dynamic-popover-column" style={{ "--gro-dyn-col": col }}>
            {[...entries]
              .sort((a, b) => a.row - b.row)
              .map((entry) => (
                <div key={groDynamicEntryKey(entry)} className="gro-dynamic-popover-cell">
                  {renderField(entry)}
                </div>
              ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={gridClassName}>
      {fieldOrder.map((entry) => (
        <Fragment key={groDynamicEntryKey(entry)}>{renderField(entry)}</Fragment>
      ))}
    </div>
  );
}

GroDynamicPopoverFields.propTypes = {
  order: PropTypes.arrayOf(
    PropTypes.shape({ source: PropTypes.string, item: PropTypes.object, row: PropTypes.number, col: PropTypes.number })
  ),
  timeObjectFieldsByKey: PropTypes.object,
  timeObjectsLoading: PropTypes.bool,
  values: PropTypes.object,
  errors: PropTypes.object,
  existingFiles: PropTypes.object,
  onChange: PropTypes.func.isRequired,
  fileInputRefs: PropTypes.shape({ current: PropTypes.object }),
  onSaveTaskField: PropTypes.func,
  savingKey: PropTypes.string,
  disabled: PropTypes.bool,
};

export default GroDynamicPopoverFields;
