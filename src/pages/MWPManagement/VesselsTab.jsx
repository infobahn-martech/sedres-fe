import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import CommonHeader from '../../components/CommonHeader';
import CustomTable from '../../components/customTable';
import useMwpReminderReducer from '../../store/MwpReminderReducer';
import { StatusBadge } from './shared';
import { column, formatDate, labelOf } from './helpers';

function VesselsTab() {
  const { responses, loading, getMwpList } = useMwpReminderReducer();
  const [searchParams] = useSearchParams();
  const [params, setParams] = useState(() => ({
    page: 1,
    limit: 20,
    search: '',
    status: searchParams.get('status') ?? '',
  }));

  useEffect(() => {
    getMwpList(params);
  }, [params, getMwpList]);

  const statuses = responses.options?.data?.statuses;

  const columns = [
    column('Vessel', 'vessel_name'),
    column('IMO', 'imo_number'),
    column('Billing Entity', 'billing_entity'),
    column('Port', 'port'),
    column('MWP No.', 'mwp_number'),
    column('Issued', 'issued_date', (row) => formatDate(row.issued_date)),
    column('Expiry', 'expiry_date', (row) => formatDate(row.expiry_date)),
    column('Status', 'status', (row) => (
      <StatusBadge status={row.status} label={labelOf(statuses, row.status)} />
    )),
    column('Next Reminder', 'next_reminder', (row) =>
      row.next_reminder ? formatDate(row.next_reminder.date) : '-'
    ),
    column('Document', 'mwp_document_url', (row) =>
      row.mwp_document_url ? (
        <a href={row.mwp_document_url} target="_blank" rel="noopener noreferrer">
          View
        </a>
      ) : (
        '-'
      )
    ),
  ];

  return (
    <>
      <div className="container-fluid">
        <CommonHeader
          tableTitle="Vessel MWP"
          isAddEnabled={false}
          setSearch={(search) => setParams((p) => ({ ...p, search, page: 1 }))}
        />
        <div className="mwp-filters">
          {[{ key: '', label: 'All' }, ...(statuses ?? [])].map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={`btn ${params.status === key ? 'btn-primary' : 'btn-outline'}`}
              aria-pressed={params.status === key}
              onClick={() => setParams((p) => ({ ...p, status: key, page: 1 }))}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <CustomTable
        Sl
        isLoading={Boolean(loading.mwpList)}
        columns={columns}
        data={responses.mwpList?.data ?? []}
        getRowKey={(row) => row.vessel_id}
        count={responses.mwpList?.pagination?.total ?? 0}
        pagination={{ currentPage: params.page, limit: params.limit }}
        onPageChange={(page) => setParams((p) => ({ ...p, page }))}
        setLimit={(limit) => setParams((p) => ({ ...p, limit, page: 1 }))}
      />
    </>
  );
}

export default VesselsTab;
