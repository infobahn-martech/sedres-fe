import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import useMwpReminderReducer from '../../store/MwpReminderReducer';
import VesselsTab from './VesselsTab';
import NotificationsTab from './NotificationsTab';
import CalendarTab from './CalendarTab';
import SettingsTab from './SettingsTab';
import TemplatesTab from './TemplatesTab';
import EmailListsTab from './EmailListsTab';
import '../../design/scss/pages/mwp-management/mwp-management.scss';

const TABS = [
  { key: 'vessels', label: 'Vessels', Component: VesselsTab },
  { key: 'notifications', label: 'Notifications', Component: NotificationsTab },
  { key: 'calendar', label: 'Calendar', Component: CalendarTab },
  { key: 'settings', label: 'Reminder Settings', Component: SettingsTab },
  { key: 'templates', label: 'Email Templates', Component: TemplatesTab },
  { key: 'emails', label: 'Email Lists', Component: EmailListsTab },
];

function MWPManagement() {
  const getOptions = useMwpReminderReducer((state) => state.getOptions);
  // The tab lives in the URL so the dashboard can link to it.
  const [searchParams, setSearchParams] = useSearchParams();
  const { key: activeKey, Component } = TABS.find((tab) => tab.key === searchParams.get('tab')) ?? TABS[0];

  useEffect(() => {
    getOptions();
  }, [getOptions]);

  return (
    <div className="page-body">
      <div className="container-fluid">
        <ul className="nav nav-tabs mwp-tabs" role="tablist">
          {TABS.map((tab) => (
            <li key={tab.key} className="nav-item" role="presentation">
              <button
                type="button"
                role="tab"
                aria-selected={tab.key === activeKey}
                className={`nav-link ${tab.key === activeKey ? 'active' : ''}`}
                onClick={() => setSearchParams({ tab: tab.key })}
              >
                {tab.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <Component />
    </div>
  );
}

export default MWPManagement;
