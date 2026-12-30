import { useEffect, useState } from 'react';
import moment from 'moment';
import CommonHeader from '../../components/CommonHeader';
import CustomTable from '../../components/customTable';
import useMwpReminderReducer from '../../store/MwpReminderReducer';
import { FilterSelect, StatusBadge } from './shared';
import { column, formatDate, labelOf, toOptions } from './helpers';

const PAGE_SIZE = 20;

function NotificationsTab() {
  const { responses, loading, getNotifications } = useMwpReminderReducer();
  const [params, setParams] = useState(() => ({
    from: moment().subtract(30, 'days').format('YYYY-MM-DD'),
    to: moment().add(30, 'days').format('YYYY-MM-DD'),
    status: '',
    search: '',
  }));
  const [page, setPage] = useState(1);

  const updateParams = (changes) => {
    setParams((p) => ({ ...p, ...changes }));
    setPage(1);
  };

  useEffect(() => {
    getNotifications(params);
  }, [params, getNotifications]);

  const statuses = responses.options?.data?.notification_statuses;
  const rows = responses.notifications?.data ?? [];

  const columns = [
    column('Vessel', 'vessel_name'),
    column('Billing Entity', 'billing_entity'),
    column('MWP No.', 'mwp_number'),
    column('Expiry', 'expiry_date', (row) => formatDate(row.expiry_date)),
    column('Reminder', 'label'),
    column('Scheduled', 'scheduled_for', (row) => formatDate(row.scheduled_for)),
    column('Recipients', 'to_emails', (row) =>
      [...(row.to_emails ?? []), ...(row.cc_emails ?? [])].join(', ') || '-'
    ),
    column('Status', 'status', (row) => (
      <>
        <StatusBadge status={row.status} label={labelOf(statuses, row.status)} />
        {row.error && <div className="mwp-error">{row.error}</div>}
      </>
    )),
  ];

  return (
    <div className="mwp-list mwp-notifications">
      <div className="container-fluid">
        <CommonHeader
          tableTitle="Notifications"
          isAddEnabled={false}
          setSearch={(search) => updateParams({ search })}
        />
        <div className="mwp-filters">
          {['from', 'to'].map((key) => (
            <input
              key={key}
              type="date"
              className="form-control mwp-filters__item"
              aria-label={key === 'from' ? 'From date' : 'To date'}
              value={params[key]}
              onChange={(e) => e.target.value && updateParams({ [key]: e.target.value })}
            />
          ))}
          <FilterSelect
            allLabel="All statuses"
            value={params.status}
            onChange={(status) => updateParams({ status })}
            options={toOptions(statuses)}
          />
        </div>
      </div>
      {/* The endpoint returns the whole range, so paging is done here. */}
      <CustomTable
        Sl
        isLoading={Boolean(loading.notifications)}
        columns={columns}
        data={rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
        getRowKey={(row) => `${row.mwp_id}-${row.schedule_key}-${row.date}`}
        count={rows.length}
        pagination={{ currentPage: page, limit: PAGE_SIZE }}
        onPageChange={setPage}
      />
    </div>
  );
}

export default NotificationsTab;
