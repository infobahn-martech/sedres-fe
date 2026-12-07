import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { FiX, FiPlus, FiTrash2 } from 'react-icons/fi';
import { Modal } from 'react-bootstrap';
import PropTypes from 'prop-types';
import SedresColorPicker from '../../../components/SedresColorPicker/SedresColorPicker';
import { normalizeHexColor } from '../../../components/SedresColorPicker/sedresColorPickerConstants';
import useFormTemplateReducer from '../../../store/FormTemplateReducer';
import '../../../design/scss/new-blocker-modal.scss';
import '../../../design/scss/structure/side-nav/BlockersListModal.scss';

const COLOR_PICKER_PORTAL_Z = 10800;
const DEFAULT_COLOR = '#ffffff';
const OPTION_SOURCE_STATIC = 'static';
const OPTION_SOURCE_MASTER = 'master';

const isFlagTrue = (v) => v === true || v === 1 || v === '1';
const typeKeyOf = (ft) => String(ft?.type_key ?? '').toLowerCase();
const toOptionValue = (label) => label.trim().toLowerCase().replace(/\s+/g, '_');

// Same identification the template builder uses: the API has no flag for
// "supports a master table source", so Dropdown is matched by key/label.
const isDropdownType = (ft) => {
  const key = typeKeyOf(ft);
  const label = String(ft?.type_label ?? '').toLowerCase();
  return key === 'select' || key === 'dropdown' || label.includes('dropdown');
};

const NewCustomFieldModal = ({ show, onClose, onSave, editingField }) => {
  const fieldTypes = useFormTemplateReducer((s) => s.fieldTypes);
  const isLoadingFieldTypes = useFormTemplateReducer((s) => s.isLoadingFieldTypes);
  const getFieldTypes = useFormTemplateReducer((s) => s.getFieldTypes);
  const masterLookups = useFormTemplateReducer((s) => s.masterLookups);
  const isLoadingMasterLookups = useFormTemplateReducer((s) => s.isLoadingMasterLookups);
  const getMasterLookups = useFormTemplateReducer((s) => s.getMasterLookups);

  const [selectedColor, setSelectedColor] = useState(DEFAULT_COLOR);
  const [name, setName] = useState('');
  const [typeId, setTypeId] = useState('');
  const [description, setDescription] = useState('');
  const [placeholder, setPlaceholder] = useState('');
  const [optionSource, setOptionSource] = useState(OPTION_SOURCE_STATIC);
  const [options, setOptions] = useState(['']);
  const [defaultValue, setDefaultValue] = useState('');
  const [masterKey, setMasterKey] = useState('');
  const [errors, setErrors] = useState({});
  const [isColorPickerOpen, setIsColorPickerOpen] = useState(false);
  const [colorPickerPlacement, setColorPickerPlacement] = useState({ top: 0, left: 0 });
  const [saveSubmitting, setSaveSubmitting] = useState(false);

  const colorTriggerRef = useRef(null);
  const colorPickerPopoverRef = useRef(null);

  const isEditMode = Boolean(editingField?.id != null && String(editingField.id) !== '');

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
  const hasOptions = isFlagTrue(selectedType?.has_options);
  const allowsMaster = hasOptions && isDropdownType(selectedType);
  const isMaster = allowsMaster && optionSource === OPTION_SOURCE_MASTER;
  const isStaticOptions = hasOptions && !isMaster;

  useEffect(() => {
    if (show && fieldTypes == null && !isLoadingFieldTypes) getFieldTypes();
  }, [show, fieldTypes, isLoadingFieldTypes, getFieldTypes]);

  useEffect(() => {
    if (show && isMaster && masterLookups == null && !isLoadingMasterLookups) getMasterLookups();
  }, [show, isMaster, masterLookups, isLoadingMasterLookups, getMasterLookups]);

  const resetDefaults = useCallback(() => {
    setSelectedColor(DEFAULT_COLOR);
    setName('');
    setTypeId('');
    setDescription('');
    setPlaceholder('');
    setOptionSource(OPTION_SOURCE_STATIC);
    setOptions(['']);
    setDefaultValue('');
    setMasterKey('');
    setErrors({});
    setIsColorPickerOpen(false);
    setSaveSubmitting(false);
  }, []);

  useEffect(() => {
    if (!show) {
      resetDefaults();
      return;
    }
    resetDefaults();
    if (isEditMode) {
      setSelectedColor(normalizeHexColor(editingField.color_code ?? DEFAULT_COLOR));
      setName(editingField.name ?? '');
      setTypeId(editingField.field_type_id != null ? String(editingField.field_type_id) : '');
      setDescription(editingField.description ?? '');
      setPlaceholder(editingField.placeholder ?? '');
      setOptionSource(editingField.option_source ?? OPTION_SOURCE_STATIC);
      setOptions(editingField.options?.length ? editingField.options.map((o) => o.option_label ?? '') : ['']);
      setDefaultValue(editingField.default_value ?? '');
      setMasterKey(editingField.master_key ?? '');
    }
  }, [show, isEditMode, editingField, resetDefaults]);

  // Default the type select to the first API type once types are available.
  useEffect(() => {
    if (show && !typeId && typeOptions.length > 0) setTypeId(String(typeOptions[0].field_type_id));
  }, [show, typeId, typeOptions]);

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

  const clearError = (key) => {
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: false }));
  };

  // Keep the selected default pointing at the same option when it's renamed/removed.
  const updateOption = (idx, value) => {
    if (defaultValue && defaultValue === toOptionValue(options[idx] ?? '')) {
      setDefaultValue(value.trim() ? toOptionValue(value) : '');
    }
    setOptions(options.map((o, i) => (i === idx ? value : o)));
    clearError('options');
  };

  const removeOption = (idx) => {
    if (defaultValue && defaultValue === toOptionValue(options[idx] ?? '')) setDefaultValue('');
    const next = options.filter((_, i) => i !== idx);
    setOptions(next.length ? next : ['']);
  };

  const filledOptions = options.map((o) => o.trim()).filter(Boolean);

  const buildPayload = () => {
    const payload = {
      field_label: name.trim(),
      field_type_id: Number(typeId),
    };
    if (description.trim()) payload.description = description.trim();
    if (placeholder.trim()) payload.placeholder = placeholder.trim();
    if (isMaster) {
      payload.option_source = OPTION_SOURCE_MASTER;
      payload.master_key = masterKey;
    } else if (isStaticOptions) {
      payload.option_source = OPTION_SOURCE_STATIC;
      payload.options = filledOptions.map((label, i) => ({
        option_label: label,
        option_value: toOptionValue(label),
        display_order: i + 1,
      }));
      if (defaultValue) payload.default_value = defaultValue;
    }
    return payload;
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
      await onSave?.({
        mode: isEditMode ? 'edit' : 'create',
        id: isEditMode ? editingField.id : undefined,
        payload: buildPayload(),
        typeLabel: selectedType?.type_label ?? selectedType?.type_key ?? '',
        color_code: normalizeHexColor(selectedColor),
      });
      resetDefaults();
      onClose();
    } catch {
      /* Keep form open on failure */
    } finally {
      setSaveSubmitting(false);
    }
  };

  const previewHex = normalizeHexColor(selectedColor);

  return (
    <Modal
      show={show}
      onHide={onClose}
      className="new-blocker-modal new-custom-field-modal"
      backdropClassName="new-blocker-modal-backdrop new-custom-field-modal-backdrop"
      centered
      scrollable
      size="md"
      dialogClassName="new-blocker-modal-dialog"
    >
      <Modal.Header className="new-blocker-modal-header">
        <Modal.Title className="new-blocker-modal-title">
          {isEditMode ? 'Edit Custom Field' : 'New Custom Field'}
        </Modal.Title>
        <button type="button" className="new-blocker-modal-close" onClick={onClose} aria-label="Close">
          <FiX size={20} />
        </button>
      </Modal.Header>
      <Modal.Body className="new-blocker-modal-body">
        <div className="new-blocker-form">
          <div className="new-blocker-field">
            <label className="new-blocker-label" htmlFor="new-custom-field-name-input">
              Field name
            </label>
            <input
              id="new-custom-field-name-input"
              type="text"
              className="new-blocker-input"
              placeholder="Enter field name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                clearError('name');
              }}
            />
            {errors.name && <span className="new-blocker-error-text">Field name is required</span>}
          </div>

          <div className="new-blocker-field">
            <label className="new-blocker-label" htmlFor="new-custom-field-type-select">
              Type
            </label>
            <select
              id="new-custom-field-type-select"
              className="new-blocker-input"
              value={typeId}
              disabled={isLoadingFieldTypes}
              onChange={(e) => {
                setTypeId(e.target.value);
                setOptionSource(OPTION_SOURCE_STATIC);
                clearError('type');
              }}
            >
              {typeOptions.length === 0 && (
                <option value="">{isLoadingFieldTypes ? 'Loading types...' : 'No field types available'}</option>
              )}
              {typeOptions.map((ft) => (
                <option key={ft.field_type_id} value={String(ft.field_type_id)}>
                  {ft.type_label ?? ft.type_key}
                </option>
              ))}
            </select>
            {errors.type && <span className="new-blocker-error-text">Type is required</span>}
          </div>

          <div className="new-blocker-field">
            <label className="new-blocker-label" htmlFor="new-custom-field-description-input">
              Description
            </label>
            <input
              id="new-custom-field-description-input"
              type="text"
              className="new-blocker-input"
              placeholder="Enter description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="new-blocker-field">
            <label className="new-blocker-label" htmlFor="new-custom-field-placeholder-input">
              Placeholder
            </label>
            <input
              id="new-custom-field-placeholder-input"
              type="text"
              className="new-blocker-input"
              placeholder="Enter placeholder"
              value={placeholder}
              onChange={(e) => setPlaceholder(e.target.value)}
            />
          </div>

          {allowsMaster && (
            <div className="new-blocker-field">
              <label className="new-blocker-label" htmlFor="new-custom-field-source-select">
                Options source
              </label>
              <select
                id="new-custom-field-source-select"
                className="new-blocker-input"
                value={optionSource}
                onChange={(e) => {
                  setOptionSource(e.target.value);
                  setErrors((prev) => ({ ...prev, options: false, masterKey: false }));
                }}
              >
                <option value={OPTION_SOURCE_STATIC}>Static options</option>
                <option value={OPTION_SOURCE_MASTER}>Master table</option>
              </select>
            </div>
          )}

          {isMaster && (
            <div className="new-blocker-field">
              <label className="new-blocker-label" htmlFor="new-custom-field-master-select">
                Master table
              </label>
              <select
                id="new-custom-field-master-select"
                className="new-blocker-input"
                value={masterKey}
                disabled={isLoadingMasterLookups}
                onChange={(e) => {
                  setMasterKey(e.target.value);
                  clearError('masterKey');
                }}
              >
                <option value="">{isLoadingMasterLookups ? 'Loading...' : 'Select master table'}</option>
                {(masterLookups ?? []).map((m) => (
                  <option key={m.master_key} value={String(m.master_key ?? '')}>
                    {m.label ?? m.master_key}
                  </option>
                ))}
              </select>
              {errors.masterKey && <span className="new-blocker-error-text">Master table is required</span>}
            </div>
          )}

          {isStaticOptions && (
            <>
              <div className="new-blocker-field">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span className="new-blocker-label">Options</span>
                  <button
                    type="button"
                    className="blockers-add-btn"
                    style={{ width: 28, height: 28 }}
                    aria-label="Add option"
                    onClick={() => setOptions((prev) => [...prev, ''])}
                  >
                    <FiPlus size={14} />
                  </button>
                </div>
                {options.map((opt, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="text"
                      className="new-blocker-input"
                      placeholder={`Option ${idx + 1}`}
                      value={opt}
                      onChange={(e) => updateOption(idx, e.target.value)}
                    />
                    <button
                      type="button"
                      className="new-blocker-modal-close"
                      style={{ color: 'var(--color-danger)', background: 'transparent' }}
                      aria-label={`Remove option ${idx + 1}`}
                      onClick={() => removeOption(idx)}
                    >
                      <FiTrash2 size={16} />
                    </button>
                  </div>
                ))}
                {errors.options && <span className="new-blocker-error-text">Add at least one option</span>}
              </div>

              <div className="new-blocker-field">
                <label className="new-blocker-label" htmlFor="new-custom-field-default-select">
                  Default value
                </label>
                <select
                  id="new-custom-field-default-select"
                  className="new-blocker-input"
                  value={defaultValue}
                  onChange={(e) => setDefaultValue(e.target.value)}
                >
                  <option value="">None</option>
                  {filledOptions.map((label) => (
                    <option key={label} value={toOptionValue(label)}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="new-blocker-field">
            <label className="new-blocker-label">Color</label>
            <div className="new-blocker-color-wrapper">
              <button
                ref={colorTriggerRef}
                type="button"
                className="new-blocker-color-swatch"
                style={{ backgroundColor: previewHex }}
                onClick={() => (isColorPickerOpen ? closeColorPicker() : openColorPicker())}
                aria-haspopup="dialog"
                aria-expanded={isColorPickerOpen}
                aria-label="Open color picker"
              />
            </div>
          </div>
        </div>
      </Modal.Body>
      <Modal.Footer className="new-blocker-modal-footer">
        <button
          type="button"
          className="new-blocker-save-btn"
          onClick={handleSave}
          disabled={saveSubmitting || isLoadingFieldTypes}
        >
          {saveSubmitting ? 'Saving...' : 'Save'}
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
  editingField: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    name: PropTypes.string,
    field_type_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    description: PropTypes.string,
    placeholder: PropTypes.string,
    option_source: PropTypes.string,
    options: PropTypes.arrayOf(PropTypes.shape({ option_label: PropTypes.string })),
    default_value: PropTypes.string,
    master_key: PropTypes.string,
    color_code: PropTypes.string,
  }),
};

NewCustomFieldModal.defaultProps = {
  onSave: undefined,
  editingField: null,
};

export default NewCustomFieldModal;
