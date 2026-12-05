import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { FiX } from 'react-icons/fi';
import { Modal } from 'react-bootstrap';
import PropTypes from 'prop-types';
import SedresColorPicker from '../../../components/SedresColorPicker/SedresColorPicker';
import { normalizeHexColor } from '../../../components/SedresColorPicker/sedresColorPickerConstants';
import '../../../design/scss/new-blocker-modal.scss';
import '../../../design/scss/structure/side-nav/BlockersListModal.scss';

const CUSTOM_FIELD_TYPE_OPTIONS = ['Text', 'Number', 'Date', 'Dropdown', 'Checkbox'];

const COLOR_PICKER_PORTAL_Z = 10800;
const DEFAULT_COLOR = '#ffffff';

const NewCustomFieldModal = ({ show, onClose, onSave, editingField }) => {
  const [selectedColor, setSelectedColor] = useState(DEFAULT_COLOR);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState(false);
  const [type, setType] = useState(CUSTOM_FIELD_TYPE_OPTIONS[0]);
  const [isColorPickerOpen, setIsColorPickerOpen] = useState(false);
  const [colorPickerPlacement, setColorPickerPlacement] = useState({ top: 0, left: 0 });
  const [saveSubmitting, setSaveSubmitting] = useState(false);

  const colorTriggerRef = useRef(null);
  const colorPickerPopoverRef = useRef(null);

  const isEditMode = Boolean(editingField?.id != null && String(editingField.id) !== '');

  const resetDefaults = useCallback(() => {
    setSelectedColor(DEFAULT_COLOR);
    setName('');
    setNameError(false);
    setType(CUSTOM_FIELD_TYPE_OPTIONS[0]);
    setIsColorPickerOpen(false);
    setSaveSubmitting(false);
  }, []);

  useEffect(() => {
    if (!show) {
      resetDefaults();
      return;
    }
    if (isEditMode) {
      setSelectedColor(normalizeHexColor(editingField.color_code ?? DEFAULT_COLOR));
      setName(editingField.name ?? '');
      setType(
        CUSTOM_FIELD_TYPE_OPTIONS.includes(editingField.type)
          ? editingField.type
          : CUSTOM_FIELD_TYPE_OPTIONS[0]
      );
      setNameError(false);
      setIsColorPickerOpen(false);
      setSaveSubmitting(false);
    } else {
      resetDefaults();
    }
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

  const handleSave = async () => {
    if (saveSubmitting) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(true);
      return;
    }
    setNameError(false);
    setSaveSubmitting(true);
    try {
      await onSave?.({
        mode: isEditMode ? 'edit' : 'create',
        id: isEditMode ? editingField.id : undefined,
        name: trimmed,
        type,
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
                if (nameError) setNameError(false);
              }}
            />
            {nameError && <span className="new-blocker-error-text">Field name is required</span>}
          </div>

          <div className="new-blocker-field">
            <label className="new-blocker-label" htmlFor="new-custom-field-type-select">
              Type
            </label>
            <select
              id="new-custom-field-type-select"
              className="new-blocker-input"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              {CUSTOM_FIELD_TYPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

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
          disabled={saveSubmitting}
        >
          Save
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
    type: PropTypes.string,
    color_code: PropTypes.string,
  }),
};

NewCustomFieldModal.defaultProps = {
  onSave: undefined,
  editingField: null,
};

export default NewCustomFieldModal;
