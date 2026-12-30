import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import CommonHeader from '../../components/CommonHeader';
import useMwpReminderReducer from '../../store/MwpReminderReducer';
import VesselsTab from './VesselsTab';
import NotificationsTab from './NotificationsTab';
import CalendarTab from './CalendarTab';
import SettingsTab from './SettingsTab';
import TemplatesTab from './TemplatesTab';
import EmailListsTab from './EmailListsTab';
import '../../design/scss/pages/mwp-management/mwp-management.scss';

// `title` is set for the sections that have no header of their own.
const TABS = [
  { key: 'vessels', Component: VesselsTab },
  { key: 'notifications', Component: NotificationsTab },
  { key: 'calendar', title: 'Calendar', Component: CalendarTab },
  { key: 'settings', title: 'Reminder Settings', Component: SettingsTab },
  { key: 'templates', Component: TemplatesTab },
  { key: 'emails', Component: EmailListsTab },
];

function MWPManagement() {
  const getOptions = useMwpReminderReducer((state) => state.getOptions);
  // The section lives in the URL; the sidebar sub menus and the dashboard link to it.
  const [searchParams] = useSearchParams();
  const { key, title, Component } = TABS.find((tab) => tab.key === searchParams.get('tab')) ?? TABS[0];

  useEffect(() => {
    getOptions();
  }, [getOptions]);

  return (
    <div className="page-body mwp-page">
      {title && (
        <div className="container-fluid">
          <CommonHeader tableTitle={title} hideSearch isAddEnabled={false} />
        </div>
      )}
      <Component key={key} />
    </div>
  );
}

export default MWPManagement;
