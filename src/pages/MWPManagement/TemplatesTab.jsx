import { useCallback, useEffect, useState } from 'react';
import { FiEdit2, FiTrash2 } from 'react-icons/fi';
import CommonHeader from '../../components/CommonHeader';
import CustomTable from '../../components/customTable';
import DeleteConfirmationModal from '../../components/DeleteConfirmationModal';
import useMwpReminderReducer from '../../store/MwpReminderReducer';
import TemplateModal from './Modals/TemplateModal';
import { FilterSelect } from './shared';
import { column, labelOf, toOptions } from './helpers';

function TemplatesTab() {
  const { responses, loading, isSaving, getTemplates, deleteTemplate } = useMwpReminderReducer();
  const [params, setParams] = useState({ search: '', reminder_type: '', status: '' });
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);

  const reload = useCallback(() => getTemplates(params), [params, getTemplates]);

  useEffect(() => {
    reload();
  }, [reload]);

  const types = responses.options?.data?.reminder_types;
  const rows = responses.templates?.data ?? [];

  const openModal = (template) => {
    setSelectedTemplate(template);
    setShowTemplateModal(true);
  };

  const handleDelete = async () => {
    const deleted = await deleteTemplate(selectedTemplate.template_id);
    setShowDeleteModal(false);
    if (deleted) reload();
  };

  const columns = [
    column('Name', 'name'),
    column('Type', 'reminder_type', (row) => labelOf(types, row.reminder_type)),
    column('Subject', 'subject'),
    column('Used In', 'used_in'),
    column('Status', 'status', (row) => (Number(row.status) === 1 ? 'Active' : 'Inactive')),
    column('Actions', 'actions', (row) => (
      <div className="mwp-actions">
        <button type="button" aria-label={`Edit ${row.name}`} onClick={() => openModal(row)}>
          <FiEdit2 />
        </button>
        <button
          type="button"
          aria-label={`Delete ${row.name}`}
          onClick={() => {
            setSelectedTemplate(row);
            setShowDeleteModal(true);
          }}
        >
          <FiTrash2 />
        </button>
      </div>
    )),
  ];

  return (
    <div className="mwp-list mwp-templates">
      <div className="container-fluid">
        <CommonHeader
          tableTitle="Email Templates"
          addModalLabel="Add Template"
          onAddModalClick={() => openModal(null)}
          setSearch={(search) => setParams((p) => ({ ...p, search }))}
        />
        <div className="mwp-filters">
          <FilterSelect
            allLabel="All types"
            value={params.reminder_type}
            onChange={(reminder_type) => setParams((p) => ({ ...p, reminder_type }))}
            options={toOptions(types)}
          />
          <FilterSelect
            allLabel="All statuses"
            value={params.status}
            onChange={(status) => setParams((p) => ({ ...p, status }))}
            options={[
              { value: '1', label: 'Active' },
              { value: '0', label: 'Inactive' },
            ]}
          />
        </div>
      </div>
      <CustomTable
        Sl
        isLoading={Boolean(loading.templates)}
        columns={columns}
        data={rows}
        getRowKey={(row) => row.template_id}
        pagination={{ currentPage: 1, limit: rows.length || 1 }}
      />

      {showTemplateModal && (
        <TemplateModal
          template={selectedTemplate}
          closeModal={() => setShowTemplateModal(false)}
          onSuccess={reload}
        />
      )}
      {showDeleteModal && (
        <DeleteConfirmationModal
          show={showDeleteModal}
          isLoading={isSaving}
          onCancel={() => setShowDeleteModal(false)}
          onConfirm={handleDelete}
          deleteText={`Delete the template "${selectedTemplate?.name}"?`}
        />
      )}
    </div>
  );
}

export default TemplatesTab;
