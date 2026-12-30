import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FiFileText } from 'react-icons/fi';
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
    column('Vessel', 'vessel_name', (row) => (
      <div className="mwp-vessel">
        <span className="mwp-vessel__name">{row.vessel_name}</span>
        {row.imo_number && <span className="mwp-vessel__imo">IMO {row.imo_number}</span>}
      </div>
    )),
    column('Billing Entity', 'billing_entity', (row) => row.billing_entity || '-'),
    column('Port', 'port', (row) => row.port || '-'),
    column('MWP No.', 'mwp_number', (row) => row.mwp_number || '-'),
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
        <a className="mwp-doc" href={row.mwp_document_url} target="_blank" rel="noopener noreferrer">
          <FiFileText aria-hidden="true" /> View
        </a>
      ) : (
        '-'
      )
    ),
  ];

  return (
    <div className="mwp-list">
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
              className={`mwp-chip mwp-chip--${key || 'all'} ${params.status === key ? 'active' : ''}`}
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
    </div>
  );
}

export default VesselsTab;
