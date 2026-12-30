import { useEffect, useRef, useState } from 'react';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import CustomModal from '../../../components/CustomModal';
import PremiumSelect from '../../../components/form/PremiumSelect';
import useAlertReducer from '../../../store/AlertReducer';
import useMwpReminderReducer from '../../../store/MwpReminderReducer';
import { toOptions } from '../helpers';
import '../../../design/scss/modal-designs.scss';
import '../../../design/scss/prospect-modal.scss';

const EMPTY = { name: '', reminder_type: 'before', subject: '', body: '', status: 1 };

function TemplateModal({ template, closeModal, onSuccess }) {
  const { responses, isSaving, getTemplateDetail, saveTemplate } = useMwpReminderReducer();
  // null while an existing template is still loading, so Save cannot overwrite it with blanks.
  const [form, setForm] = useState(template ? null : EMPTY);
  const quillRef = useRef(null);
  const templateId = template?.template_id;
  const options = responses.options?.data;
  const usedIn = responses.templateDetail?.data?.used_in;

  useEffect(() => {
    if (!templateId) return;
    getTemplateDetail(templateId).then((detail) => {
      if (!detail) return;
      const { name, reminder_type, subject, body, status } = detail;
      setForm({ name, reminder_type, subject, body, status: Number(status) });
    });
  }, [templateId, getTemplateDetail]);

  const set = (changes) => setForm((f) => ({ ...f, ...changes }));

  const insertTag = (tag) => {
    const editor = quillRef.current?.getEditor();
    if (!editor) return;
    const { index } = editor.getSelection(true);
    editor.insertText(index, tag, 'user');
    editor.setSelection(index + tag.length);
  };

  const handleSave = async () => {
    const hasBody = form.body.replace(/<[^>]*>/g, '').trim();
    if (!form.name.trim() || !form.subject.trim() || !hasBody) {
      useAlertReducer.getState().error('Name, subject and body are required.');
      return;
    }
    const saved = await saveTemplate({ ...(templateId && { template_id: templateId }), ...form });
    if (saved) {
      onSuccess();
      closeModal();
    }
  };

  const body = (
    <div className="modal-body">
      {!form ? (
        <p className="text-muted">Loading...</p>
      ) : (
        <>
          <label className="mwp-field">
            <span className="mwp-field__label">Name *</span>
            <input className="form-control" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <div className="mwp-row">
            <div className="mwp-field">
              <span className="mwp-field__label">Reminder type</span>
              <PremiumSelect
                value={form.reminder_type}
                onChange={(e) => set({ reminder_type: e.target.value })}
                options={toOptions(options?.reminder_types)}
                placeholder="Select type"
              />
            </div>
            <label className="form-check form-switch">
              <input
                type="checkbox"
                className="form-check-input"
                checked={form.status === 1}
                onChange={(e) => set({ status: e.target.checked ? 1 : 0 })}
              />
              <span className="form-check-label">Active</span>
            </label>
          </div>
          <label className="mwp-field">
            <span className="mwp-field__label">Subject *</span>
            <input className="form-control" value={form.subject} onChange={(e) => set({ subject: e.target.value })} />
          </label>
          <div className="mwp-field">
            <span className="mwp-field__label">Body *</span>
            <div className="mwp-tags">
              {(options?.fields ?? []).map((field) => (
                <button key={field.key} type="button" title={field.label} onClick={() => insertTag(field.tag)}>
                  {field.tag}
                </button>
              ))}
            </div>
            <ReactQuill ref={quillRef} theme="snow" value={form.body} onChange={(value) => set({ body: value })} />
          </div>
          {templateId && usedIn?.length > 0 && (
            <p className="text-muted">Used in: {usedIn.join(', ')}</p>
          )}
        </>
      )}
    </div>
  );

  return (
    <CustomModal
      show
      dialgName="modal-dialog modal-lg modal-dialog-scrollable"
      closeModal={closeModal}
      header={<h1 className="modal-title">{templateId ? 'Edit Template' : 'Add Template'}</h1>}
      body={body}
      footer={
        <div className="modal-footer">
          <button type="button" className="btn btn-outline" onClick={closeModal} disabled={isSaving}>
            Close
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={isSaving || !form}>
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
      }
    />
  );
}

export default TemplateModal;
