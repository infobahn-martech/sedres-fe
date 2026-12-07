import { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { FiX, FiPlus, FiMoreVertical, FiSearch, FiLock } from 'react-icons/fi';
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
const DEFAULT_ROW_COLOR = '#ffffff';

const isFlagTrue = (v) => v === true || v === 1 || v === '1';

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

const scopeLabel = (field) =>
  [field.call_type, field.port, field.billing_entity].filter(Boolean).join(' Â· ') || 'All';

const CustomFieldsModal = ({ show, onClose }) => {
  const customFields = useCustomFieldReducer((s) => s.customFields);
  const isLoadingCustomFields = useCustomFieldReducer((s) => s.isLoadingCustomFields);
  const isDeletingCustomField = useCustomFieldReducer((s) => s.isDeletingCustomField);
  const getCustomFields = useCustomFieldReducer((s) => s.getCustomFields);
  const getCustomFieldById = useCustomFieldReducer((s) => s.getCustomFieldById);
  const saveCustomField = useCustomFieldReducer((s) => s.saveCustomField);
  const deleteCustomField = useCustomFieldReducer((s) => s.deleteCustomField);

  const [searchValue, setSearchValue] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingField, setEditingField] = useState(null);
  const [loadingEditId, setLoadingEditId] = useState(null);

  const [openActionMenuId, setOpenActionMenuId] = useState(null);
  const [actionMenuPlacement, setActionMenuPlacement] = useState({ top: 0, right: 0 });
  const actionMenuPortalRef = useRef(null);

  const [deleteTarget, setDeleteTarget] = useState(null);

  const fields = useMemo(() => customFields ?? [], [customFields]);

  // Refresh on every open so the list reflects changes made elsewhere.
  useEffect(() => {
    if (show) getCustomFields();
  }, [show, getCustomFields]);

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
      (f) =>
        String(f.field_label ?? '').toLowerCase().includes(q) ||
        String(f.type_label ?? f.type_key ?? '').toLowerCase().includes(q)
    );
  }, [fields, searchValue]);

  // Keep the page in range when the list shrinks (search, delete, refresh).
  const totalPages = Math.max(1, Math.ceil(filteredFields.length / PER_PAGE));
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const pageFields = filteredFields.slice((currentPage - 1) * PER_PAGE, currentPage * PER_PAGE);
  const hasNextPage = currentPage < totalPages;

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

  // Edit opens with the full detail from custom_field/{id}, not the list row.
  const handleEdit = async (field) => {
    if (loadingEditId != null) return;
    setOpenActionMenuId(null);
    setLoadingEditId(field.custom_field_id);
    const detail = await getCustomFieldById(field.custom_field_id);
    setLoadingEditId(null);
    if (!detail) return;
    setEditingField(detail);
    setShowFormModal(true);
  };

  const handleDelete = (field) => {
    setOpenActionMenuId(null);
    setDeleteTarget(field);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeletingCustomField) return;
    const ok = await deleteCustomField(deleteTarget.custom_field_id);
    if (!ok) return;
    setDeleteTarget(null);
    getCustomFields();
  };

  const closeFormModal = () => {
    setShowFormModal(false);
    setEditingField(null);
  };

  const handleFormSave = async (payload) => {
    const response = await saveCustomField(payload);
    // Throwing keeps the form open; the reducer has already shown the error.
    if (!response) throw new Error('Failed to save custom field');
    getCustomFields();
  };

  const activeField =
    openActionMenuId !== null ? fields.find((f) => String(f.custom_field_id) === openActionMenuId) : null;

  const deleteText = (() => {
    if (!deleteTarget) return '';
    const count = Number(deleteTarget.template_count ?? 0);
    const usage = count > 0 ? ` It is used in ${count} template${count === 1 ? '' : 's'}.` : '';
    return `Delete custom field â€œ${deleteTarget.field_label}â€?${usage} This cannot be undone.`;
  })();

  const isInitialLoad = isLoadingCustomFields && customFields == null;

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
                    <th>
                      <div className="blockers-th-content"><span>Scope</span></div>
                    </th>
                    <th style={{ width: '120px' }}>
                      <div className="blockers-th-content"><span>Templates</span></div>
                    </th>
                    <th style={{ width: '40px' }}>
                      <span>Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isInitialLoad ? (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', padding: '40px', color: '#999' }}>
                        Loading custom fields...
                      </td>
                    </tr>
                  ) : pageFields.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', padding: '40px', color: '#999' }}>
                        No custom fields found
                      </td>
                    </tr>
                  ) : (
                    pageFields.map((field) => {
                      const isLocked = isFlagTrue(field.is_locked);
                      return (
                        <tr key={field.custom_field_id}>
                          <td>
                            <div
                              className="tags-modal-tag-color-swatch"
                              style={{ backgroundColor: field.color_code || DEFAULT_ROW_COLOR }}
                              aria-hidden
                            />
                          </td>
                          <td>
                            <span className="blockers-label-text">{field.field_label}</span>
                            {field.description && (
                              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                                {field.description}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className="blockers-board-badge">{field.type_label ?? field.type_key}</span>
                          </td>
                          <td>
                            <span className="blockers-label-text">{scopeLabel(field)}</span>
                          </td>
                          <td>
                            <span className="blockers-label-text">{Number(field.template_count ?? 0)}</span>
                          </td>
                          <td>
                            {isLocked ? (
                              <span
                                className="blockers-kebab-btn"
                                title="System field â€” can't be edited or deleted"
                                aria-label="Locked"
                                style={{ cursor: 'default', opacity: 0.6 }}
                              >
                                <FiLock size={16} />
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="blockers-kebab-btn"
                                aria-label="Action"
                                disabled={loadingEditId === field.custom_field_id}
                                onClick={(e) => handleActionMenuToggle(field.custom_field_id, e)}
                              >
                                <FiMoreVertical size={18} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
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
                disabled={loadingEditId != null}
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
          onCancel={() => {
            if (!isDeletingCustomField) setDeleteTarget(null);
          }}
          onConfirm={handleConfirmDelete}
          isLoading={isDeletingCustomField}
          deleteText={deleteText}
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
