import { useEffect } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import CommonHeader from '../../components/CommonHeader';
import usePermissions from '../../shared/hooks/usePermissions';
import { MWP_TAB_PERMISSIONS, PERMISSION_MODULES } from '../../shared/constants/permissions';
import { ROUTE_PATHS } from '../../router/paths';
import { isMenuGrantedByRole } from '../../shared/helpers/roleMasterMenuAccess';
import useAuthReducer from '../../store/AuthReducer';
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
  const { hasPermission, hasModule } = usePermissions();
  // Gated here, not in RouteGuard: it lets MWP Supervisor through before any permission check.
  const userProfile = useAuthReducer((state) => state.userProfile);
  // No MWP module from the backend means permissions are not set up for it yet, so show everything.
  const grantedByRole = isMenuGrantedByRole(userProfile, 'MWP Management') || !hasModule(PERMISSION_MODULES.MWP_MANAGEMENT);
  const allowedTabs = TABS.filter((tab) => grantedByRole || hasPermission(MWP_TAB_PERMISSIONS[tab.key]));
  const activeTab = allowedTabs.find((tab) => tab.key === searchParams.get('tab'));

  useEffect(() => {
    getOptions();
  }, [getOptions]);

  if (!activeTab) {
    const fallback = allowedTabs.length
      ? `${ROUTE_PATHS.MWP_MANAGEMENT}?tab=${allowedTabs[0].key}`
      : ROUTE_PATHS.DASHBOARD;
    return <Navigate to={fallback} replace />;
  }
  const { key, title, Component } = activeTab;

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
