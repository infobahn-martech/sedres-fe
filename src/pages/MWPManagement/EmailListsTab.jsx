import { useEffect, useState } from 'react';
import { FiEdit2 } from 'react-icons/fi';
import CommonHeader from '../../components/CommonHeader';
import CustomTable from '../../components/customTable';
import useMwpReminderReducer from '../../store/MwpReminderReducer';
import EntityEmailModal from './Modals/EntityEmailModal';
import { column } from './helpers';

const PAGE_SIZE = 20;

function EmailListsTab() {
  const { responses, loading, getEntityEmailList } = useMwpReminderReducer();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState(null);

  useEffect(() => {
    getEntityEmailList();
  }, [getEntityEmailList]);

  const term = search.trim().toLowerCase();
  const rows = (responses.entityList?.data ?? []).filter((e) =>
    `${e.billing_entity} ${e.customer_code}`.toLowerCase().includes(term)
  );

  const columns = [
    column('Billing Entity', 'billing_entity'),
    column('Customer Code', 'customer_code'),
    column('To', 'to_count'),
    column('CC', 'cc_count'),
    column('Total', 'total_count'),
    column('Actions', 'actions', (row) => (
      <div className="mwp-actions">
        <button
          type="button"
          aria-label={`Edit emails of ${row.billing_entity}`}
          onClick={() => {
            setSelectedEntity(row);
            setShowEmailModal(true);
          }}
        >
          <FiEdit2 />
        </button>
      </div>
    )),
  ];

  return (
    <div className="mwp-list mwp-emails">
      <div className="container-fluid">
        <CommonHeader
          tableTitle="MWP Email Lists"
          isAddEnabled={false}
          setSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      </div>
      <CustomTable
        Sl
        isLoading={Boolean(loading.entityList)}
        columns={columns}
        data={rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
        getRowKey={(row) => row.entity_id}
        count={rows.length}
        pagination={{ currentPage: page, limit: PAGE_SIZE }}
        onPageChange={setPage}
      />
      {showEmailModal && (
        <EntityEmailModal
          entity={selectedEntity}
          closeModal={() => setShowEmailModal(false)}
          onSuccess={getEntityEmailList}
        />
      )}
    </div>
  );
}

export default EmailListsTab;
