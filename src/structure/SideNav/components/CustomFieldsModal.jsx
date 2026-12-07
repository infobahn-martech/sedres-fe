import { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { FiX, FiPlus, FiMoreVertical, FiSearch } from 'react-icons/fi';
import { Modal } from 'react-bootstrap';
import PropTypes from 'prop-types';
import NewCustomFieldModal from './NewCustomFieldModal';
import DeleteConfirmationModal from '../../../components/DeleteConfirmationModal';
import useCustomFieldReducer from '../../../store/CustomFieldReducer';
import '../../../design/scss/blockers-modal.scss';
import '../../../design/scss/structure/side-nav/BlockersListModal.scss';

const ACTION_MENU_GAP = 4;
const ACTION_MENU_MIN_HEIGHT = 110;
const ACTION_MENU_PORTAL_Z = 10700;
const PER_PAGE = 10;

function computeActionMenuPlacement(rect) {
  const spaceBelow = window.innerHeight - rect.bottom - ACTION_MENU_GAP;
  const spaceAbove = rect.top - ACTION_MENU_GAP;
  const openUp = spaceBelow < ACTION_MENU_MIN_HEIGHT && spaceAbove > spaceBelow;
  return {
    right: window.innerWidth - rect.right,
    top: openUp ? undefined : rect.bottom + ACTION_MENU_GAP,
    bottom: openUp ? window.innerHeight - rect.top + ACTION_MENU_GAP : undefined,
  };
}

// Create is wired to custom_field/save. TODO: list/update/delete still live in
// local state until the backend exposes those endpoints.
const CustomFieldsModal = ({ show, onClose }) => {
  const saveCustomField = useCustomFieldReducer((s) => s.saveCustomField);
  const [fields, setFields] = useState([]);
  const [searchValue, setSearchValue] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingField, setEditingField] = useState(null);

  const [openActionMenuId, setOpenActionMenuId] = useState(null);
  const [actionMenuPlacement, setActionMenuPlacement] = useState({ top: 0, right: 0 });
  const actionMenuPortalRef = useRef(null);

  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    if (!show) {
      setSearchValue('');
      setCurrentPage(1);
      setOpenActionMenuId(null);
    }
  }, [show]);

  useEffect(() => {
    if (openActionMenuId === null) return undefined;
    const handleClickOutside = (event) => {
      if (actionMenuPortalRef.current?.contains(event.target)) return;
      if (event.target.closest?.('.blockers-kebab-btn')) return;
      setOpenActionMenuId(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [openActionMenuId]);

  const filteredFields = useMemo(() => {
    const q = searchValue.trim().toLowerCase();
    if (!q) return fields;
    return fields.filter(
      (f) => f.name.toLowerCase().includes(q) || f.type.toLowerCase().includes(q)
    );
  }, [fields, searchValue]);

  const pageFields = filteredFields.slice((currentPage - 1) * PER_PAGE, currentPage * PER_PAGE);
  const hasNextPage = currentPage * PER_PAGE < filteredFields.length;

  const handleActionMenuToggle = (fieldId, event) => {
    event.stopPropagation();
    const id = String(fieldId);
    if (openActionMenuId === id) {
      setOpenActionMenuId(null);
      return;
    }
    setActionMenuPlacement(computeActionMenuPlacement(event.currentTarget.getBoundingClientRect()));
    setOpenActionMenuId(id);
  };

  const handleAdd = () => {
    setEditingField(null);
    setShowFormModal(true);
  };

  const handleEdit = (field) => {
    setEditingField(field);
    setShowFormModal(true);
    setOpenActionMenuId(null);
  };

  const handleDelete = (field) => {
    setOpenActionMenuId(null);
    setDeleteTarget(field);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    setFields((prev) => prev.filter((f) => f.id !== deleteTarget.id));
    setDeleteTarget(null);
  };

  const closeFormModal = () => {
    setShowFormModal(false);
    setEditingField(null);
  };

  const handleFormSave = async ({ mode, id, payload, typeLabel, color_code }) => {
    const row = { ...payload, name: payload.field_label, type: typeLabel, color_code };
    if (mode === 'create') {
      const response = await saveCustomField(payload);
      // Throwing keeps the form open; the reducer has already shown the error.
      if (!response) throw new Error('Failed to save custom field');
      const savedId = response?.data?.custom_field_id ?? `cf-${Date.now()}`;
      setFields((prev) => [...prev, { ...row, id: savedId }]);
    } else {
      // TODO: no update endpoint yet — edits stay local until one is provided.
      setFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...row } : f)));
    }
  };

  const activeField =
    openActionMenuId !== null ? fields.find((f) => String(f.id) === openActionMenuId) : null;

  return (
    <>
      <Modal
        show={show}
        onHide={onClose}
        className="blockers-modal tags-list-modal"
        backdropClassName="blockers-modal-backdrop"
        centered
        scrollable
        size="xl"
      >
        <Modal.Header className="blockers-modal-header">
          <div className="blockers-modal-header-text">
            <Modal.Title className="blockers-modal-title">Custom Fields</Modal.Title>
            <p className="blockers-modal-subtitle">Custom fields available on cards</p>
          </div>
          <button type="button" className="blockers-modal-close" onClick={onClose} aria-label="Close">
            <FiX size={20} />
          </button>
        </Modal.Header>
        <Modal.Body className="blockers-modal-body tags-modal-body">
          <div className="blockers-toolbar-section">
            <div className="blockers-filter-bar">
              <div className="blockers-filter-left">
                <div className="blockers-filter-input-wrap">
                  <FiSearch size={16} className="blockers-filter-search-icon" />
                  <input
                    type="text"
                    className="blockers-filter-input"
                    placeholder="Filter fields by name or type..."
                    value={searchValue}
                    onChange={(e) => {
                      setSearchValue(e.target.value);
                      setCurrentPage(1);
                    }}
                  />
                </div>
              </div>
              <div className="blockers-filter-right">
                <button
                  type="button"
                  className="blockers-add-btn"
                  aria-label="Add custom field"
                  onClick={handleAdd}
                >
                  <FiPlus size={20} />
                </button>
              </div>
            </div>
          </div>

          <div className="blockers-table-section">
            <div className="blockers-table-wrapper blockers-table-wrapper--tags-min-body">
              <table className="blockers-table">
                <thead>
                  <tr>
                    <th style={{ width: '80px' }}>
                      <div className="blockers-th-content"><span>Color</span></div>
                    </th>
                    <th>
                      <div className="blockers-th-content"><span>Field name</span></div>
                    </th>
                    <th>
                      <div className="blockers-th-content"><span>Type</span></div>
                    </th>
                    <th style={{ width: '40px' }}>
                      <span>Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pageFields.length === 0 ? (
                    <tr>
                      <td colSpan="4" style={{ textAlign: 'center', padding: '40px', color: '#999' }}>
                        No custom fields found
                      </td>
                    </tr>
                  ) : (
                    pageFields.map((field) => (
                      <tr key={field.id}>
                        <td>
                          <div
                            className="tags-modal-tag-color-swatch"
                            style={{ backgroundColor: field.color_code }}
                            aria-hidden
                          />
                        </td>
                        <td>
                          <span className="blockers-label-text">{field.name}</span>
                        </td>
                        <td>
                          <span className="blockers-board-badge">{field.type}</span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="blockers-kebab-btn"
                            aria-label="Action"
                            onClick={(e) => handleActionMenuToggle(field.id, e)}
                          >
                            <FiMoreVertical size={18} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="tags-modal-pagination">
              <span className="tags-modal-pagination-count">
                {`${filteredFields.length} field${filteredFields.length === 1 ? '' : 's'}`}
              </span>
              <div className="tags-modal-pagination-controls">
                <button
                  type="button"
                  className="tags-modal-pagination-btn"
                  onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                  disabled={currentPage <= 1}
                >
                  Previous
                </button>
                <span className="tags-modal-pagination-page">Page {currentPage}</span>
                <button
                  type="button"
                  className="tags-modal-pagination-btn"
                  onClick={() => setCurrentPage((prev) => prev + 1)}
                  disabled={!hasNextPage}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </Modal.Body>

        {activeField &&
          createPortal(
            <div
              className="blockers-action-menu"
              ref={actionMenuPortalRef}
              style={{
                position: 'fixed',
                top: actionMenuPlacement.top,
                bottom: actionMenuPlacement.bottom,
                right: actionMenuPlacement.right,
                zIndex: ACTION_MENU_PORTAL_Z,
              }}
            >
              <button
                type="button"
                className="blockers-action-menu-item"
                onClick={() => handleEdit(activeField)}
              >
                Edit
              </button>
              <button
                type="button"
                className="blockers-action-menu-item blockers-action-menu-item-danger"
                onClick={() => handleDelete(activeField)}
              >
                Delete
              </button>
            </div>,
            document.body
          )}
      </Modal>

      <NewCustomFieldModal
        show={showFormModal}
        onClose={closeFormModal}
        editingField={editingField}
        onSave={handleFormSave}
      />

      {!!deleteTarget && (
        <DeleteConfirmationModal
          show={!!deleteTarget}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
          deleteText={`Delete custom field “${deleteTarget.name}”? This cannot be undone.`}
          className="blockers-confirm-modal"
          backdropClassName="blockers-confirm-modal-backdrop"
        />
      )}
    </>
  );
};

CustomFieldsModal.propTypes = {
  show: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default CustomFieldsModal;
