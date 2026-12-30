import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiBell, FiCalendar, FiChevronRight, FiFileText, FiList, FiMail, FiSettings } from 'react-icons/fi';
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import useMwpReminderReducer from '../../store/MwpReminderReducer';
import CalendarTab from '../MWPManagement/CalendarTab';
import { FilterSelect } from '../MWPManagement/shared';
import { ROUTE_PATHS } from '../../router/paths';
import '../../design/scss/pages/dashboard/dashboard-content.scss';

const STATUSES = [
  { key: 'up_to_date', title: 'Up to date', tone: 'green', color: '#1baf7a' },
  { key: 'near_expiry', title: 'Near Expiry', tone: 'amber', color: '#d98f00' },
  { key: 'expired', title: 'Expired', tone: 'red', color: '#d03b3b' },
  { key: 'no_expiration', title: 'No Expiration', tone: 'blue', color: '#2a78d6' },
  { key: 'missing', title: 'Missing', tone: 'grey', color: '#94a3b8' },
  { key: 'on_hold', title: 'On Hold', tone: 'violet', color: '#6d5dd3' },
  { key: 'not_applicable', title: 'Not Applicable', tone: 'slate', color: '#475569' },
];

const ACTIONS = [
  { tab: 'vessels', label: 'Vessel MWP list', icon: <FiList /> },
  { tab: 'calendar', label: 'Expiry calendar', icon: <FiCalendar /> },
  { tab: 'notifications', label: 'Notification log', icon: <FiBell /> },
  { tab: 'settings', label: 'Reminder settings', icon: <FiSettings /> },
  { tab: 'templates', label: 'Email templates', icon: <FiFileText /> },
  { tab: 'emails', label: 'Billing entity emails', icon: <FiMail /> },
];

function MWPDashboard() {
  const navigate = useNavigate();
  const { responses, loading, getOptions, getDashboard, getSettingsList, getEntityEmailList } =
    useMwpReminderReducer();
  const [filters, setFilters] = useState({ port_id: '', entity_id: '', year: '' });

  useEffect(() => {
    getOptions();
    getSettingsList();
    getEntityEmailList();
  }, [getOptions, getSettingsList, getEntityEmailList]);

  useEffect(() => {
    getDashboard(Object.fromEntries(Object.entries(filters).filter(([, value]) => value)));
  }, [filters, getDashboard]);

  const dashboard = responses.dashboard?.data;
  const forecast = dashboard?.forecast;
  const upcoming = dashboard?.upcoming_notifications;
  const ports = (responses.settingsList?.data ?? []).filter((port) => Number(port.port_id) !== 0);
  const entities = responses.entityList?.data ?? [];
  const healthRow = [{ name: 'health', ...dashboard?.health }];

  const openTab = (tab, status) =>
    navigate(`${ROUTE_PATHS.MWP_MANAGEMENT}?tab=${tab}${status ? `&status=${status}` : ''}`);
  const setFilter = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));

  return (
    <div className="dashboard-container mwp-dashboard">
      <div className="dashboard-header">
        <div>
          <h2 className="dashboard-title">MWP Dashboard</h2>
          <p className="dashboard-subtitle">Monitor Marine Work Permits and upcoming notifications</p>
        </div>
        <div className="mwp-filters">
          <FilterSelect
            allLabel="All ports"
            value={filters.port_id}
            onChange={setFilter('port_id')}
            options={ports.map((port) => ({ value: String(port.port_id), label: port.port }))}
          />
          <FilterSelect
            allLabel="All billing entities"
            value={filters.entity_id}
            onChange={setFilter('entity_id')}
            options={entities.map((e) => ({ value: String(e.entity_id), label: e.billing_entity }))}
          />
        </div>
      </div>

      <div className="stats-grid mwp-stats">
        {STATUSES.map(({ key, title, tone }) => (
          <button
            key={key}
            type="button"
            className={`stat-card stat-card--${tone} mwp-stat`}
            onClick={() => openTab('vessels', key)}
          >
            <span className="stat-title">{title}</span>
            <span className="stat-value">
              {loading.dashboard ? '-' : Number(dashboard?.summary?.[key] ?? 0).toLocaleString()}
            </span>
          </button>
        ))}
      </div>

      <div className="chart-card mwp-section">
        <div className="chart-header chart-header--row">
          <h3 className="chart-title">Compliance Health</h3>
          <div className="mwp-legend">
            {STATUSES.map(({ key, title, tone }) => (
              <span key={key} className={`mwp-legend__item mwp-legend__item--${tone}`}>
                {title} {dashboard?.health?.[key] ?? 0}%
              </span>
            ))}
          </div>
        </div>
        <ResponsiveContainer width="100%" height={16}>
          <BarChart data={healthRow} layout="vertical" margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
            <XAxis type="number" hide domain={[0, 'dataMax']} />
            <YAxis type="category" dataKey="name" hide />
            {STATUSES.map(({ key, color }) => (
              <Bar key={key} dataKey={key} stackId="health" fill={color} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mwp-grid mwp-grid--calendar">
        <div className="chart-card">
          <CalendarTab
            className=""
            port={ports.find((p) => String(p.port_id) === filters.port_id)?.port}
            entity={entities.find((e) => String(e.entity_id) === filters.entity_id)?.billing_entity}
          />
        </div>
        <div className="chart-card">
          <div className="chart-header">
            <h3 className="chart-title">Quick Actions</h3>
          </div>
          {ACTIONS.map(({ tab, label, icon }) => (
            <button key={tab} type="button" className="mwp-quick" onClick={() => openTab(tab)}>
              <span className="stat-icon stat-icon--blue">{icon}</span>
              <span>{label}</span>
              <FiChevronRight className="mwp-quick__arrow" />
            </button>
          ))}
        </div>
      </div>

      <div className="mwp-grid">
        <div className="chart-card">
          <div className="chart-header chart-header--row">
            <h3 className="chart-title">Expiration Forecast</h3>
            <select
              className="form-select mwp-year"
              aria-label="Forecast year"
              value={filters.year || forecast?.year || ''}
              onChange={(e) => setFilter('year')(e.target.value)}
            >
              {(forecast?.years ?? []).map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={forecast?.months ?? []} margin={{ top: 20 }}>
              <XAxis dataKey="label" axisLine={false} tickLine={false} />
              <Tooltip />
              <Bar dataKey="count" name="Expiring" fill="#2a78d6" radius={[4, 4, 0, 0]}>
                <LabelList dataKey="count" position="top" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-card">
          <div className="chart-header chart-header--row">
            <h3 className="chart-title">Upcoming Notifications</h3>
            {upcoming?.urgent_count > 0 && (
              <span className="mwp-badge mwp-badge--expired">{upcoming.urgent_count} urgent</span>
            )}
          </div>
          <ul className="mwp-upcoming">
            {(upcoming?.items ?? []).map((item) => (
              <li key={`${item.mwp_id}-${item.schedule_key}`}>
                <span className="mwp-badge">Notification</span>
                <p>
                  {item.label} for {item.vessel_name} ({item.billing_entity})
                </p>
                <small>{item.scheduled_for}</small>
              </li>
            ))}
            {!upcoming?.items?.length && (
              <li>{loading.dashboard ? 'Loading...' : 'No upcoming notifications'}</li>
            )}
          </ul>
          <button type="button" className="btn btn-outline w-100" onClick={() => openTab('notifications')}>
            View all notifications
          </button>
        </div>
      </div>
    </div>
  );
}

export default MWPDashboard;
