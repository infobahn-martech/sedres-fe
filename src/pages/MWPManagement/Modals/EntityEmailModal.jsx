import { useEffect, useState } from 'react';
import { FiPlus, FiTrash2 } from 'react-icons/fi';
import CustomModal from '../../../components/CustomModal';
import useAlertReducer from '../../../store/AlertReducer';
import useMwpReminderReducer from '../../../store/MwpReminderReducer';
import '../../../design/scss/modal-designs.scss';
import '../../../design/scss/prospect-modal.scss';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const newRow = () => ({ email: '', recipient_type: 'to', is_active: 1, isNew: true });

function EntityEmailModal({ entity, closeModal, onSuccess }) {
  const { isSaving, getEntityEmails, saveEntityEmails } = useMwpReminderReducer();
  // null while loading, so Save cannot replace the list with an empty one.
  const [rows, setRows] = useState(null);

  useEffect(() => {
    getEntityEmails(entity.entity_id).then((emails) => {
      if (!emails) return;
      setRows(
        emails.length
          ? emails.map((e) => ({ email: e.email, recipient_type: e.recipient_type, is_active: Number(e.is_active) }))
          : [newRow()]
      );
    });
  }, [entity.entity_id, getEntityEmails]);

  const setRow = (index, changes) =>
    setRows((list) => list.map((r, i) => (i === index ? { ...r, ...changes } : r)));

  const handleSave = async () => {
    const emails = rows
      .filter((r) => r.email.trim())
      .map(({ email, recipient_type, is_active }) => ({ email: email.trim(), recipient_type, is_active }));
    const lowered = emails.map((r) => r.email.toLowerCase());
    if (lowered.some((email) => !EMAIL_PATTERN.test(email))) {
      useAlertReducer.getState().error('Enter valid email addresses.');
      return;
    }
    if (new Set(lowered).size !== lowered.length) {
      useAlertReducer.getState().error('An email address is listed twice.');
      return;
    }
    if (await saveEntityEmails({ entity_id: entity.entity_id, emails })) {
      onSuccess();
      closeModal();
    }
  };

  const body = (
    <div className="modal-body">
      {!rows ? (
        <p className="text-muted">Loading...</p>
      ) : (
        <>
          {rows.map((row, index) => (
            <div className="mwp-row" key={index}>
              <input
                type="email"
                className="form-control mwp-field"
                aria-label={`Email ${index + 1}`}
                placeholder="name@company.com"
                value={row.email}
                onChange={(e) => setRow(index, { email: e.target.value })}
              />
              <select
                className="form-select mwp-type"
                aria-label={`Recipient type ${index + 1}`}
                value={row.recipient_type}
                onChange={(e) => setRow(index, { recipient_type: e.target.value })}
              >
                <option value="to">To</option>
                <option value="cc">CC</option>
              </select>
              <label className="form-check form-switch">
                <input
                  type="checkbox"
                  className="form-check-input"
                  checked={row.is_active === 1}
                  onChange={(e) => setRow(index, { is_active: e.target.checked ? 1 : 0 })}
                />
                <span className="form-check-label">Active</span>
              </label>
              {row.isNew && (
                <button
                  type="button"
                  className="btn btn-outline"
                  aria-label={`Remove email ${index + 1}`}
                  onClick={() => setRows((list) => list.filter((_, i) => i !== index))}
                >
                  <FiTrash2 />
                </button>
              )}
            </div>
          ))}
          <button type="button" className="btn btn-outline" onClick={() => setRows((list) => [...list, newRow()])}>
            <FiPlus /> Add email
          </button>
        </>
      )}
    </div>
  );

  return (
    <CustomModal
      show
      dialgName="modal-dialog modal-lg modal-dialog-scrollable"
      closeModal={closeModal}
      header={<h1 className="modal-title">{entity.billing_entity}</h1>}
      body={body}
      footer={
        <div className="modal-footer">
          <button type="button" className="btn btn-outline" onClick={closeModal} disabled={isSaving}>
            Close
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={isSaving || !rows}>
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
      }
    />
  );
}

export default EntityEmailModal;
