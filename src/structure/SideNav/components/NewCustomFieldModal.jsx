import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { FiX, FiPlus, FiTrash2 } from 'react-icons/fi';
import { Modal } from 'react-bootstrap';
import PropTypes from 'prop-types';
import SearchableSelect from '../../../components/form/SearchableSelect';
import SedresColorPicker from '../../../components/SedresColorPicker/SedresColorPicker';
import { normalizeHexColor } from '../../../components/SedresColorPicker/sedresColorPickerConstants';
import useFormTemplateReducer from '../../../store/FormTemplateReducer';
import usePortReducer from '../../../store/PortReducer';
import useBillingEntityReducer from '../../../store/BillingEntityReducer';
import {
  mapBillingEntitiesToOptions,
  mapCallTypesToOptions,
  mapPortsToOptions,
} from '../../../shared/helpers/callFileFormOptions';
import '../../../design/scss/new-blocker-modal.scss';
import '../../../design/scss/structure/side-nav/BlockersListModal.scss';
import '../../../design/scss/structure/side-nav/NewCustomFieldModal.scss';

const OPTION_SOURCE_STATIC = 'static';
const OPTION_SOURCE_MASTER = 'master';
const EMPTY_OPTION = { label: '', value: null };
const COLOR_PICKER_PORTAL_Z = 10800;
const DEFAULT_COLOR = '#ffffff';

// Menus are portaled to body so they aren't clipped by the scrollable modal body.
const SELECT_PROPS = {
  className: 'cf-searchable',
  menuPortalTarget: typeof document !== 'undefined' ? document.body : null,
  menuPlacement: 'auto',
  menuZIndex: 10900,
  menuClassName: 'cf-custom-field-menu',
};

const isFlagTrue = (v) => v === true || v === 1 || v === '1';
const typeKeyOf = (ft) => String(ft?.type_key ?? '').toLowerCase();
const toOptionValue = (label) => label.trim().toLowerCase().replace(/\s+/g, '_');
const toIdString = (v) => (v != null && v !== '' ? String(v) : '');

// An existing option keeps the option_value it was saved with (stored card values
// reference it); a new option derives one from its label.
const optionValueOf = (opt) => opt.value ?? toOptionValue(opt.label);

// Same identification the template builder uses: the API has no flag for
// "supports a master module source", so Select/Dropdown and Multi Select are
// matched by key/label.
const isDropdownType = (ft) => {
  const key = typeKeyOf(ft);
  const label = String(ft?.type_label ?? '').toLowerCase();
  return key === 'select' || key === 'dropdown' || label.includes('dropdown');
};

const isMultiSelectType = (ft) => {
  const key = typeKeyOf(ft).replace(/[\s_-]+/g, '');
  const label = String(ft?.type_label ?? '').toLowerCase().replace(/[\s_-]+/g, '');
  return key === 'multiselect' || label.includes('multiselect');
};

const supportsOptionSource = (ft) => Boolean(ft) && (isDropdownType(ft) || isMultiSelectType(ft));

// default_value comes back as a plain value, or a JSON array string for multi-select
// (e.g. "[\"fresh_water\",\"bunkering\"]").
const parseDefaultValues = (raw) => {
  if (raw == null || raw === '') return [];
  const str = String(raw);
  if (str.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      /* fall through to single value */
    }
  }
  return [str];
};

const NewCustomFieldModal = ({ show, onClose, onSave, editingField }) => {
  const fieldTypes = useFormTemplateReducer((s) => s.fieldTypes);
  const isLoadingFieldTypes = useFormTemplateReducer((s) => s.isLoadingFieldTypes);
  const getFieldTypes = useFormTemplateReducer((s) => s.getFieldTypes);
  const masterLookups = useFormTemplateReducer((s) => s.masterLookups);
  const isLoadingMasterLookups = useFormTemplateReducer((s) => s.isLoadingMasterLookups);
  const getMasterLookups = useFormTemplateReducer((s) => s.getMasterLookups);
  const callTypes = useFormTemplateReducer((s) => s.callTypes);
  const isLoadingCallTypes = useFormTemplateReducer((s) => s.isLoadingCallTypes);
  const getCallTypes = useFormTemplateReducer((s) => s.getCallTypes);
  const ports = usePortReducer((s) => s.ports);
  const isLoadingPorts = usePortReducer((s) => s.isLoading);
  const getPorts = usePortReducer((s) => s.getPorts);
  const billingEntities = useBillingEntityReducer((s) => s.billingEntities);
  const isLoadingBillingEntities = useBillingEntityReducer((s) => s.isLoading);
  const getBillingEntities = useBillingEntityReducer((s) => s.getBillingEntities);

  const [name, setName] = useState('');
  const [typeId, setTypeId] = useState('');
  const [description, setDescription] = useState('');
  const [placeholder, setPlaceholder] = useState('');
  const [optionSource, setOptionSource] = useState(OPTION_SOURCE_STATIC);
  const [options, setOptions] = useState([EMPTY_OPTION]);
  const [defaultValues, setDefaultValues] = useState([]);
  const [masterKey, setMasterKey] = useState('');
  const [callTypeId, setCallTypeId] = useState('');
  const [portId, setPortId] = useState('');
  const [billingEntityId, setBillingEntityId] = useState('');
  const [selectedColor, setSelectedColor] = useState(DEFAULT_COLOR);
  const [isColorPickerOpen, setIsColorPickerOpen] = useState(false);
  const [colorPickerPlacement, setColorPickerPlacement] = useState({ top: 0, left: 0 });
  const [errors, setErrors] = useState({});
  const [saveSubmitting, setSaveSubmitting] = useState(false);

  const colorTriggerRef = useRef(null);
  const colorPickerPopoverRef = useRef(null);

  const editingId = editingField?.custom_field_id;
  const isEditMode = editingId != null && String(editingId) !== '';

  const typeOptions = useMemo(
    () =>
      [...(fieldTypes ?? [])]
        .filter((ft) => ft.is_active === undefined || isFlagTrue(ft.is_active))
        .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)),
    [fieldTypes]
  );

  const selectedType = useMemo(
    () => typeOptions.find((ft) => String(ft.field_type_id) === String(typeId)) ?? null,
    [typeOptions, typeId]
  );
  // Select / Multi Select always carry options (manual or master), even if the
  // API doesn't flag has_options on them.
  const allowsMaster = supportsOptionSource(selectedType);
  const hasOptions = allowsMaster || isFlagTrue(selectedType?.has_options);
  const isMaster = allowsMaster && optionSource === OPTION_SOURCE_MASTER;
  const isStaticOptions = hasOptions && !isMaster;
  const isMultiDefault = isMultiSelectType(selectedType);

  useEffect(() => {
    if (show && fieldTypes == null && !isLoadingFieldTypes) getFieldTypes();
  }, [show, fieldTypes, isLoadingFieldTypes, getFieldTypes]);

  const callTypeOptions = useMemo(() => mapCallTypesToOptions(callTypes), [callTypes]);
  const portOptions = useMemo(() => mapPortsToOptions(Array.isArray(ports) ? ports : []), [ports]);
  const billingEntityOptions = useMemo(() => mapBillingEntitiesToOptions(billingEntities), [billingEntities]);

  // Optional scope lists — fetched once per session, same params as the template builder.
  useEffect(() => {
    if (!show) return;
    if (callTypes == null && !isLoadingCallTypes) getCallTypes();
    if (ports == null) getPorts({ params: { limit: 1000 } });
    if (billingEntities == null) getBillingEntities({ params: { page: 1, limit: 1000 } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  useEffect(() => {
    if (show && isMaster && masterLookups == null && !isLoadingMasterLookups) getMasterLookups();
  }, [show, isMaster, masterLookups, isLoadingMasterLookups, getMasterLookups]);

  const resetDefaults = useCallback(() => {
    setName('');
    setTypeId('');
    setDescription('');
    setPlaceholder('');
    setOptionSource(OPTION_SOURCE_STATIC);
    setOptions([EMPTY_OPTION]);
    setDefaultValues([]);
    setMasterKey('');
    setCallTypeId('');
    setPortId('');
    setBillingEntityId('');
    setSelectedColor(DEFAULT_COLOR);
    setIsColorPickerOpen(false);
    setErrors({});
    setSaveSubmitting(false);
  }, []);

  useEffect(() => {
    resetDefaults();
    if (!show || !isEditMode) return;
    setName(editingField.field_label ?? '');
    setTypeId(toIdString(editingField.field_type_id));
    setDescription(editingField.description ?? '');
    setPlaceholder(editingField.placeholder ?? '');
    setOptionSource(editingField.option_source === OPTION_SOURCE_MASTER ? OPTION_SOURCE_MASTER : OPTION_SOURCE_STATIC);
    const savedOptions = [...(editingField.options ?? [])]
      .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
      .map((o) => ({ label: o.option_label ?? '', value: o.option_value ?? null }));
    setOptions(savedOptions.length ? savedOptions : [EMPTY_OPTION]);
    setDefaultValues(parseDefaultValues(editingField.default_value));
    setMasterKey(editingField.master_key ?? '');
    setCallTypeId(toIdString(editingField.call_type_id));
    setPortId(toIdString(editingField.port_id));
    setBillingEntityId(toIdString(editingField.billing_entity_id));
    setSelectedColor(normalizeHexColor(editingField.color_code || DEFAULT_COLOR));
  }, [show, isEditMode, editingField, resetDefaults]);

  const closeColorPicker = useCallback(() => setIsColorPickerOpen(false), []);

  const openColorPicker = () => {
    if (colorTriggerRef.current) {
      const r = colorTriggerRef.current.getBoundingClientRect();
      setColorPickerPlacement({ top: r.bottom + 8, left: r.left });
    }
    setIsColorPickerOpen(true);
  };

  useEffect(() => {
    if (!isColorPickerOpen) return undefined;
    const onDocMouseDown = (event) => {
      const t = event.target;
      if (colorTriggerRef.current?.contains(t)) return;
      if (colorPickerPopoverRef.current?.contains(t)) return;
      closeColorPicker();
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [isColorPickerOpen, closeColorPicker]);

  // Default the type select to the first API type once types are available. Functional
  // update so it never overrides a type the edit prefill set in the same commit.
  useEffect(() => {
    if (show && !typeId && typeOptions.length > 0) {
      setTypeId((prev) => prev || String(typeOptions[0].field_type_id));
    }
  }, [show, typeId, typeOptions]);

  const clearError = (key) => {
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: false }));
  };

  // A new option's value follows its label, so keep a selected default pointing at it.
  const updateOption = (idx, label) => {
    const current = options[idx];
    if (current.value == null) {
      const prevValue = toOptionValue(current.label);
      const nextValue = toOptionValue(label);
      if (prevValue !== nextValue && defaultValues.includes(prevValue)) {
        setDefaultValues(defaultValues.flatMap((v) => (v === prevValue ? (nextValue ? [nextValue] : []) : [v])));
      }
    }
    setOptions(options.map((o, i) => (i === idx ? { ...o, label } : o)));
    clearError('options');
  };

  const removeOption = (idx) => {
    const removedValue = optionValueOf(options[idx]);
    if (defaultValues.includes(removedValue)) setDefaultValues(defaultValues.filter((v) => v !== removedValue));
    const next = options.filter((_, i) => i !== idx);
    setOptions(next.length ? next : [EMPTY_OPTION]);
  };

  const filledOptions = options.filter((o) => o.label.trim());

  const buildPayload = () => {
    // On update, cleared optional fields are sent as null so the saved value is removed;
    // on create they're simply omitted.
    const optional = (value) => (value ? value : isEditMode ? null : undefined);
    const payload = {
      field_label: name.trim(),
      field_type_id: Number(typeId),
      color_code: normalizeHexColor(selectedColor),
      description: optional(description.trim()),
      placeholder: optional(placeholder.trim()),
      call_type_id: optional(callTypeId ? Number(callTypeId) : null),
      port_id: optional(portId ? Number(portId) : null),
      billing_entity_id: optional(billingEntityId ? Number(billingEntityId) : null),
    };
    if (isEditMode) payload.custom_field_id = Number(editingId);
    if (isMaster) {
      payload.option_source = OPTION_SOURCE_MASTER;
      payload.master_key = masterKey;
    } else if (isStaticOptions) {
      payload.option_source = OPTION_SOURCE_STATIC;
      payload.options = filledOptions.map((o, i) => ({
        option_label: o.label.trim(),
        option_value: optionValueOf(o),
        display_order: i + 1,
      }));
      const validValues = new Set(payload.options.map((o) => o.option_value));
      const defaults = defaultValues.filter((v) => validValues.has(v));
      const defaultValue = isMultiDefault ? (defaults.length ? JSON.stringify(defaults) : '') : defaults[0] ?? '';
      payload.default_value = optional(defaultValue);
    }
    return Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined));
  };

  const validate = () => {
    const next = {
      name: !name.trim(),
      type: !typeId,
      options: isStaticOptions && filledOptions.length === 0,
      masterKey: isMaster && !masterKey,
    };
    setErrors(next);
    return !Object.values(next).some(Boolean);
  };

  const handleSave = async () => {
    if (saveSubmitting) return;
    if (!validate()) return;
    setSaveSubmitting(true);
    try {
      await onSave?.(buildPayload());
      resetDefaults();
      onClose();
    } catch {
      /* Keep form open on failure */
    } finally {
      setSaveSubmitting(false);
    }
  };

  const previewHex = normalizeHexColor(selectedColor);

  const typeSelectOptions = typeOptions.map((ft) => ({
    value: String(ft.field_type_id),
    label: ft.type_label ?? ft.type_key,
  }));
  const masterModuleOptions = (masterLookups ?? []).map((m) => ({
    value: String(m.master_key ?? ''),
    label: m.label ?? m.master_key,
  }));
  const optionChoices = filledOptions.map((o) => ({ value: optionValueOf(o), label: o.label.trim() }));
  const defaultValueOptions = isMultiDefault ? optionChoices : [{ value: '', label: 'None' }, ...optionChoices];

  const scopeSelects = [
    { id: 'cf-call-type', label: 'Call type', value: callTypeId, onChange: setCallTypeId, options: callTypeOptions, loading: isLoadingCallTypes },
    { id: 'cf-port', label: 'Port', value: portId, onChange: setPortId, options: portOptions, loading: isLoadingPorts },
    { id: 'cf-billing-entity', label: 'Billing entity', value: billingEntityId, onChange: setBillingEntityId, options: billingEntityOptions, loading: isLoadingBillingEntities },
  ];

  return (
    <Modal
      show={show}
      onHide={onClose}
      className="new-blocker-modal new-custom-field-modal"
      backdropClassName="new-blocker-modal-backdrop new-custom-field-modal-backdrop"
      centered
      scrollable
      size="lg"
      dialogClassName="new-blocker-modal-dialog"
    >
      <Modal.Header className="new-blocker-modal-header">
        <div className="cf-header-text">
          <Modal.Title className="new-blocker-modal-title">
            {isEditMode ? 'Edit Custom Field' : 'New Custom Field'}
          </Modal.Title>
          <p className="cf-header-subtitle">Define a field that can be captured on cards</p>
        </div>
        <button type="button" className="new-blocker-modal-close" onClick={onClose} aria-label="Close">
          <FiX size={20} />
        </button>
      </Modal.Header>
      <Modal.Body className="new-blocker-modal-body cf-body">
        <div className="cf-grid cf-grid--name">
          <div className="cf-field">
            <label className="cf-label" htmlFor="cf-name">
              Field name <span className="cf-required">*</span>
            </label>
            <input
              id="cf-name"
              type="text"
              className={`cf-input${errors.name ? ' cf-input--error' : ''}`}
              placeholder="e.g. Agent Reference No"
              value={name}
              onChange={(e) => {
                // Placeholder follows the field name until it is edited to something else.
                if (placeholder === name) setPlaceholder(e.target.value);
                setName(e.target.value);
                clearError('name');
              }}
            />
            {errors.name && <span className="cf-error">Field name is required</span>}
          </div>
          <div className="cf-field cf-field--color">
            <span className="cf-label">Color</span>
            <button
              ref={colorTriggerRef}
              type="button"
              className="cf-color-swatch"
              style={{ backgroundColor: previewHex }}
              onClick={() => (isColorPickerOpen ? closeColorPicker() : openColorPicker())}
              aria-haspopup="dialog"
              aria-expanded={isColorPickerOpen}
              aria-label="Open color picker"
            />
          </div>
        </div>

        <div className="cf-grid cf-grid--2">
          <div className="cf-field">
            <span className="cf-label">
              Type <span className="cf-required">*</span>
            </span>
            <SearchableSelect
              {...SELECT_PROPS}
              value={typeId}
              options={typeSelectOptions}
              placeholder={isLoadingFieldTypes ? 'Loading...' : 'Select type'}
              disabled={isLoadingFieldTypes}
              hasError={Boolean(errors.type)}
              onChange={(e) => {
                const next = String(e.target.value ?? '');
                if (next !== typeId) {
                  setTypeId(next);
                  setOptionSource(OPTION_SOURCE_STATIC);
                  setDefaultValues([]);
                }
                clearError('type');
              }}
            />
            {errors.type && <span className="cf-error">Type is required</span>}
          </div>
          <div className="cf-field">
            <label className="cf-label" htmlFor="cf-placeholder">Placeholder</label>
            <input
              id="cf-placeholder"
              type="text"
              className="cf-input"
              placeholder="e.g. Agent Reference No"
              value={placeholder}
              onChange={(e) => setPlaceholder(e.target.value)}
            />
          </div>
          <div className="cf-field">
            <label className="cf-label" htmlFor="cf-description">Description</label>
            <input
              id="cf-description"
              type="text"
              className="cf-input"
              placeholder="Short help text shown with the field"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {scopeSelects.map((scope) => {
            const isLoading = scope.loading && scope.options.length === 0;
            return (
              <div key={scope.id} className="cf-field">
                <span className="cf-label">{scope.label}</span>
                <SearchableSelect
                  {...SELECT_PROPS}
                  value={scope.value}
                  options={scope.options}
                  placeholder={isLoading ? 'Loading...' : `Select ${scope.label.toLowerCase()}`}
                  disabled={isLoading}
                  onChange={(e) => scope.onChange(String(e.target.value ?? ''))}
                />
              </div>
            );
          })}
        </div>

        {hasOptions && (
          <div className="cf-options-block">
            <div className="cf-options-head">
              <span className="cf-label">Options</span>
              {allowsMaster && (
                <div className="cf-segmented" role="tablist" aria-label="Options source">
                  {[
                    { value: OPTION_SOURCE_STATIC, label: 'Manual' },
                    { value: OPTION_SOURCE_MASTER, label: 'Master module' },
                  ].map((src) => (
                    <button
                      key={src.value}
                      type="button"
                      role="tab"
                      aria-selected={optionSource === src.value}
                      className={`cf-segmented-btn${optionSource === src.value ? ' is-active' : ''}`}
                      onClick={() => {
                        setOptionSource(src.value);
                        setErrors((prev) => ({ ...prev, options: false, masterKey: false }));
                      }}
                    >
                      {src.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {isMaster && (
              <div className="cf-field cf-field--half">
                <span className="cf-label">
                  Master module <span className="cf-required">*</span>
                </span>
                <SearchableSelect
                  {...SELECT_PROPS}
                  value={masterKey}
                  options={masterModuleOptions}
                  placeholder={isLoadingMasterLookups ? 'Loading...' : 'Select master module'}
                  disabled={isLoadingMasterLookups}
                  hasError={Boolean(errors.masterKey)}
                  onChange={(e) => {
                    setMasterKey(String(e.target.value ?? ''));
                    clearError('masterKey');
                  }}
                />
                {errors.masterKey && <span className="cf-error">Master module is required</span>}
                <span className="cf-hint">Options are loaded from the selected master data.</span>
              </div>
            )}

            {isStaticOptions && (
              <div className="cf-grid cf-grid--2 cf-grid--options">
                <div className="cf-options">
                  {options.map((opt, idx) => (
                    <div key={idx} className="cf-option-row">
                      <span className="cf-option-index">{idx + 1}</span>
                      <input
                        type="text"
                        className="cf-input"
                        placeholder={`Option ${idx + 1}`}
                        value={opt.label}
                        onChange={(e) => updateOption(idx, e.target.value)}
                      />
                      <button
                        type="button"
                        className="cf-icon-btn"
                        aria-label={`Remove option ${idx + 1}`}
                        onClick={() => removeOption(idx)}
                        disabled={options.length === 1 && !opt.label}
                      >
                        <FiTrash2 size={15} />
                      </button>
                    </div>
                  ))}
                  <button type="button" className="cf-add-option" onClick={() => setOptions((prev) => [...prev, EMPTY_OPTION])}>
                    <FiPlus size={14} /> Add option
                  </button>
                  {errors.options && <span className="cf-error">Add at least one option</span>}
                </div>

                <div className="cf-field">
                  <span className="cf-label">Default value</span>
                  {isMultiDefault ? (
                    <SearchableSelect
                      {...SELECT_PROPS}
                      isMulti
                      value={defaultValues}
                      options={defaultValueOptions}
                      placeholder="None"
                      onChange={(e) => setDefaultValues((e.target.value ?? []).map(String))}
                    />
                  ) : (
                    <SearchableSelect
                      {...SELECT_PROPS}
                      value={defaultValues[0] ?? ''}
                      options={defaultValueOptions}
                      placeholder="None"
                      onChange={(e) => {
                        const v = String(e.target.value ?? '');
                        setDefaultValues(v ? [v] : []);
                      }}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal.Body>
      <Modal.Footer className="new-blocker-modal-footer cf-footer">
        <button type="button" className="cf-cancel-btn" onClick={onClose} disabled={saveSubmitting}>
          Cancel
        </button>
        <button
          type="button"
          className="new-blocker-save-btn"
          onClick={handleSave}
          disabled={saveSubmitting || isLoadingFieldTypes}
        >
          {saveSubmitting ? 'Saving...' : isEditMode ? 'Update field' : 'Save field'}
        </button>
      </Modal.Footer>

      {isColorPickerOpen &&
        createPortal(
          <div
            className="new-blocker-color-picker-portal"
            style={{
              position: 'fixed',
              top: colorPickerPlacement.top,
              left: colorPickerPlacement.left,
              zIndex: COLOR_PICKER_PORTAL_Z,
            }}
          >
            <SedresColorPicker
              popoverRef={colorPickerPopoverRef}
              popoverId={isEditMode ? 'edit-custom-field-color-picker' : 'new-custom-field-color-picker'}
              initialHex={previewHex}
              onApply={(hex) => {
                setSelectedColor(normalizeHexColor(hex));
                setIsColorPickerOpen(false);
              }}
              onCancel={closeColorPicker}
              ariaLabel="Pick custom field color"
              hexInputId={isEditMode ? 'editCustomFieldColorHex' : 'newCustomFieldColorHex'}
            />
          </div>,
          document.body
        )}
    </Modal>
  );
};

NewCustomFieldModal.propTypes = {
  show: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSave: PropTypes.func,
  // Custom field detail as returned by GET custom_field/{custom_field_id}.
  editingField: PropTypes.shape({
    custom_field_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    field_label: PropTypes.string,
    field_type_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    description: PropTypes.string,
    placeholder: PropTypes.string,
    option_source: PropTypes.string,
    options: PropTypes.arrayOf(
      PropTypes.shape({
        option_label: PropTypes.string,
        option_value: PropTypes.string,
        display_order: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      })
    ),
    default_value: PropTypes.string,
    master_key: PropTypes.string,
    call_type_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    port_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    billing_entity_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    color_code: PropTypes.string,
  }),
};

NewCustomFieldModal.defaultProps = {
  onSave: undefined,
  editingField: null,
};

export default NewCustomFieldModal;
