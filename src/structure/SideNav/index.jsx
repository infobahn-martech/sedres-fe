import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import DefaultMenu from './components/DefaultMenu';
import BoardFilterPanel from './components/BoardFilterPanel';
import ManagersModal from './components/ManagersModal';
import DashboardsModal from './components/DashboardsModal';
import AddDashboardModal from './components/AddDashboardModal';
import SelectWorkflowModal from './components/SelectWorkflowModal';
import WorkspacesSideNavPanel from './components/WorkspacesSideNavPanel';
import OutlookModal from './components/OutlookModal';
import MyAccountsModal from '../Header/MyAccountsModal';
import LogoutConfirmationModal from '../../components/LogoutConfirmationModal';
import OnStationModal from '../Header/OnStationModal';
import ToolsMenu, { ToolModals } from '../Header/ToolsMenu';
import '../../design/scss/common.scss';
import '../../design/scss/sidebar.scss';

// Sidebar menu icons (one unique icon per menu)
import dashboardIcon from '../../assets/images/icon-dashboard.svg';
import usersIcon from '../../assets/images/icon-users.svg';
import entityIcon from '../../assets/images/icon-entity.svg';
import vesselIcon from '../../assets/images/icon-vessel.svg';
import operationsIcon from '../../assets/images/icon-operations.svg';
import timeIcon from '../../assets/images/icon-time.svg';
import checklistIcon from '../../assets/images/icon-checklist.svg';
import launchIcon from '../../assets/images/icon-launch.svg';
import hotelIcon from '../../assets/images/icon-hotel.svg';
import hospitalIcon from '../../assets/images/icon-hospital.svg';
import transportIcon from '../../assets/images/icon-transport.svg';
import tripIcon from '../../assets/images/icon-trip.svg';
import orderIcon from '../../assets/images/icon-order.svg';
import invoiceIcon from '../../assets/images/icon-invoice.svg';
import thirdPartyIcon from '../../assets/images/icon-third-party.svg';
import packageIcon from '../../assets/images/icon-package.svg';
import kpiIcon from '../../assets/images/icon-kpi.svg';
import settingsIcon from '../../assets/images/icon-settings.svg';

import { useBreakpoint } from '../../shared/hooks/useWindowSize';
import {
  buildKanbanAddCardEventDetail,
  getEligibleWorkflowsForAdd,
  getSwimlaneOptionsFromWorkflow,
} from '../../shared/helpers/kanbanAddWorkflowSelection';

// 🆕 Kanban sidebar icons + tooltip
import { Tooltip } from 'react-tooltip';
import 'react-tooltip/dist/react-tooltip.css';
import { FiPlus, FiInbox, FiPlusCircle, FiEdit3, FiMapPin, FiLayers, FiList, FiChevronUp, FiChevronDown } from 'react-icons/fi';
import TaskCardModal from '../../pages/TaskCard';
import { useLayoutView } from '../../shared/context/LayoutViewContext';
import useWorkSpaceReducer from '../../store/WorkSpaceReducer';
import useAuthReducer from '../../store/AuthReducer';
import { useKanbanSidebarBridge } from '../../store/kanbanSidebarBridge';
import useKanbanCardViewStore, { CARD_VIEW_LEVELS } from '../../store/kanbanCardViewStore';
import { ROUTE_PATHS } from '../../router/paths';
import { hasKanbanFullSidebar } from '../../shared/helpers/restrictedBoardUser';
import { isMasterMenuAllowed, filterMasterSubMenus, isMenuGrantedByRole } from '../../shared/helpers/roleMasterMenuAccess';
import usePermissions from '../../shared/hooks/usePermissions';
import { PERMISSION_MODULES, PERMISSION_SUBMODULES, PERMISSION_ACTIONS, MWP_TAB_PERMISSIONS } from '../../shared/constants/permissions';
import { ROLES, hasRole } from '../../shared/constants/roles';

function SideNav({ isMobileMenuOpen, onCloseMobileMenu, activePortal = null }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { width, isMobile } = useBreakpoint();
  const createDashboard = useWorkSpaceReducer((s) => s.createDashboard);

  const isKanbanBoard =
    pathname === '/kanban-board/operator' ||
    pathname.startsWith('/kanban-board/') ||
    pathname === '/workspaces' ||
    pathname.startsWith('/workspaces/dashboard') ||
    pathname === '/compact';

  const isWorkspacesShell = pathname === '/workspaces' || pathname.startsWith('/workspaces/dashboard');

  // Vendor Portal menu - simple direct links, no accordions
  const vendorMenus = [
    { menu: 'Dashboard', isDefaultMenu: true, to: '/vendor-portal/dashboard', icon: dashboardIcon, hasPermission: true },
    { menu: 'Invoice Management', isDefaultMenu: true, to: '/vendor-portal/orders', icon: invoiceIcon, hasPermission: true },
  ];

  const medicalMenus = [
    { menu: 'Dashboard', isDefaultMenu: true, to: '/medical-portal/dashboard', icon: dashboardIcon, hasPermission: true },
    { menu: 'Invoice Management', isDefaultMenu: true, to: '/medical-portal/invoices', icon: invoiceIcon, hasPermission: true },
  ];

  const transportMenus = [
    { menu: 'Dashboard', isDefaultMenu: true, to: '/transport-portal/dashboard', icon: dashboardIcon, hasPermission: true },
    { menu: 'Invoice Management', isDefaultMenu: true, to: '/transport-portal/invoices', icon: invoiceIcon, hasPermission: true },
  ];

  const inhouseDriverMenus = [
    { menu: 'Dashboard', isDefaultMenu: true, to: '/inhouse-driver/dashboard', icon: dashboardIcon, hasPermission: true },
  ];

  const hotelPortalMenus = [
    { menu: 'Dashboard', isDefaultMenu: true, to: '/hotel-portal/dashboard', icon: dashboardIcon, hasPermission: true },
    { menu: 'Invoice Management', isDefaultMenu: true, to: '/hotel-portal/invoices', icon: invoiceIcon, hasPermission: true },
  ];

  const portalMenuMap = {
    vendor: vendorMenus,
    medical: medicalMenus,
    transport: transportMenus,
    'inhouse-driver': inhouseDriverMenus,
    hotel: hotelPortalMenus,
  };
  const { layoutView } = useLayoutView();
  const isDarkMode = layoutView === 'dark';
  const userProfile = useAuthReducer((state) => state.userProfile);
  const userRoleId =
    userProfile?.role_id ||
    userProfile?.roleId ||
    userProfile?.role?.role_id ||
    userProfile?.user?.role_id ||
    userProfile?.data?.role_id;
  const isCeoRole = hasRole(userRoleId, ROLES.CEO);
  const { hasPermission, hasAnyPermission, hasModule } = usePermissions();
  // User Management → Users is fully migrated to the new permission system:
  // the backend permission response is authoritative here, no legacy OR.
  const canViewUsersMenu = hasPermission({
    moduleKey: PERMISSION_MODULES.USER_MANAGEMENT,
    submoduleKey: PERMISSION_SUBMODULES.USERS,
    actionKey: PERMISSION_ACTIONS.VIEW,
  });
  const kanbanFullSidebar = hasKanbanFullSidebar(userProfile);
  // Edit Workflow sidebar icon is gated by KANBAN_WORKFLOW/VIEW_WORKFLOW (the
  // backend has no separate EDIT_WORKFLOW action — VIEW_WORKFLOW is access to
  // the workflow builder page), matching the board card's "Edit Workflows" item.
  const canEditWorkflow = hasPermission({
    moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW,
    actionKey: PERMISSION_ACTIONS.VIEW_WORKFLOW,
  });
  // ADD_CARD no longer has a VIEW action — it's gated by its granular
  // Basic fields / Email actions instead, so the icon stays visible if the
  // user can access either sub-section.
  const canAddCard = hasAnyPermission(
    [PERMISSION_ACTIONS.BASIC_FIELDS, PERMISSION_ACTIONS.EMAIL].map((actionKey) => ({
      moduleKey: PERMISSION_MODULES.KANBAN_CARD,
      submoduleKey: PERMISSION_SUBMODULES.ADD_CARD,
      actionKey,
    }))
  );

  const boardRouteMatchForEditWorkflow = pathname.match(/^\/kanban-board\/([^/]+)$/);
  const kanbanBoardIdForEditWorkflow = boardRouteMatchForEditWorkflow?.[1] ?? null;
  const showEditWorkflowSidebarIcon =
    canEditWorkflow &&
    Boolean(kanbanBoardIdForEditWorkflow) &&
    String(kanbanBoardIdForEditWorkflow).toLowerCase() !== 'operator';

  // On Station: legacy full-sidebar roles OR the ON_STATION module permission,
  // so custom roles (new role_ids) get it when granted in Permissions.
  const canViewOnStation = kanbanFullSidebar || isCeoRole || hasModule(PERMISSION_MODULES.ON_STATION);

  const kanbanBoardIcons = useMemo(() => {
    // Add is driven purely by KANBAN_CARD/ADD_CARD permissions (it already was
    // for full-sidebar roles); previously other roles never saw it at all.
    const icons = canAddCard ? [{ id: 1, icon: FiPlus, label: 'Add' }] : [];
    if (showEditWorkflowSidebarIcon) {
      icons.push({ id: 9, icon: FiEdit3, label: 'Edit Workflow' });
    }
    // Select Workflow is navigation only, so every user gets it.
    icons.push({ id: 12, icon: FiList, label: 'Select Workflow' });
    if (canViewOnStation) {
      icons.push({ id: 10, icon: FiMapPin, label: 'On Station' });
    }
    icons.push({ id: 11, icon: FiLayers, label: 'Task' });
    // Outlook menu is hidden for all roles.
    return icons;
  }, [showEditWorkflowSidebarIcon, canAddCard, canViewOnStation]);

  const workspacesIcons = [
    { id: 4, icon: FiInbox, label: 'Workspaces' },
    { id: 5, icon: FiPlusCircle, label: 'Add new dashboard' },
  ];

  // Board teams submenu items
  const boardTeamsSubmenu = [
    { label: 'Managers', modal: 'managers' },
    { label: 'Dashboards', modal: 'dashboards' },
  ];

  // Select icons based on route
  const kanbanIcons =
    pathname === '/kanban-board/operator' || pathname.startsWith('/kanban-board/') || pathname === '/compact'
      ? kanbanBoardIcons
      : workspacesIcons;

  // 🆕 Active state only for Kanban sidebar
  const [activeKanbanIcon, setActiveKanbanIcon] = useState(2);
  const [showFilterPanel, setShowFilterPanel] = useState(false);
  const [showBoardTeamsSubmenu, setShowBoardTeamsSubmenu] = useState(false);
  const [showManagersModal, setShowManagersModal] = useState(false);
  const [showDashboardsModal, setShowDashboardsModal] = useState(false);
  const [showAddDashboardModal, setShowAddDashboardModal] = useState(false);
  const [showMyAccountsModal, setShowMyAccountsModal] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const doLogout = useAuthReducer((state) => state.doLogout);
  const [showOnStationModal, setShowOnStationModal] = useState(false);
  const [showOutlookModal, setShowOutlookModal] = useState(false);
  const [showSelectWorkflowModal, setShowSelectWorkflowModal] = useState(false);
  const [showSelectWorkflowSubmenu, setShowSelectWorkflowSubmenu] = useState(false);
  const [showSubTaskModal, setShowSubTaskModal] = useState(false);
  const [activeTool, setActiveTool] = useState(null);
  const [addModalStep, setAddModalStep] = useState('workflow');
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(null);
  const [selectedSwimlaneId, setSelectedSwimlaneId] = useState(null);
  const [addModalWorkflows, setAddModalWorkflows] = useState([]);
  const [swimlanePhaseWorkflow, setSwimlanePhaseWorkflow] = useState(null);

  // Card view level selector at the bottom of the icon rail (1 Detailed … 4 Minimal).
  // Presentation only: cards read the level from the store, nothing is refetched.
  const cardViewLevel = useKanbanCardViewStore((s) => s.level);
  const setCardViewLevel = useKanbanCardViewStore((s) => s.setLevel);
  const selectCardViewLevel = useCallback(
    (level) => setCardViewLevel(Math.min(CARD_VIEW_LEVELS.length, Math.max(1, level))),
    [setCardViewLevel]
  );
  const handleCardViewKeyDown = useCallback(
    (e) => {
      const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
      const jump = { Home: 1, End: CARD_VIEW_LEVELS.length }[e.key];
      if (!step && !jump) return;
      e.preventDefault();
      const next = jump ?? Math.min(CARD_VIEW_LEVELS.length, Math.max(1, cardViewLevel + step));
      selectCardViewLevel(next);
      e.currentTarget.querySelector(`[data-card-view-level="${next}"]`)?.focus();
    },
    [cardViewLevel, selectCardViewLevel]
  );

  const sidebarWorkflows = useKanbanSidebarBridge((s) => s.boardWorkflows);
  const pendingAddCardFromWorkflowRef = useRef(null);

  const swimlaneOptionsForModal = useMemo(
    () => getSwimlaneOptionsFromWorkflow(swimlanePhaseWorkflow),
    [swimlanePhaseWorkflow]
  );
  const workflowOptionsForModal = useMemo(() => {
    return (sidebarWorkflows || [])
      .filter((workflow) => workflow?.role_id === null)
      .filter((workflow) => {
        const name = workflow?.workflow_name ?? workflow?.name ?? workflow?.title ?? '';
        return name !== 'Task Workflow' && name !== 'DA Workflow';
      })
      .map((workflow) => ({
        id: workflow?.workflow_id ?? workflow?.id,
        name: workflow?.workflow_name ?? workflow?.name ?? workflow?.title ?? 'Workflow',
        description: workflow?.description,
      }));
  }, [sidebarWorkflows]);

  const swimlaneContextDisplayName =
    swimlanePhaseWorkflow?.name ?? swimlanePhaseWorkflow?.title ?? '';

  /* Unlike workflowOptionsForModal (add-card eligibility), jumping to a workflow has no
     role/name restrictions — every workflow on the board is a valid navigation target. */
  const jumpWorkflowOptions = useMemo(() => {
    const workflowEntries = (sidebarWorkflows || [])
      .filter((workflow) => workflow?.id != null || workflow?.workflow_id != null)
      .map((workflow) => ({
        id: workflow?.id ?? workflow?.workflow_id,
        name: workflow?.workflow_name ?? workflow?.name ?? workflow?.title ?? 'Workflow',
        description: workflow?.description,
      }));
    return [{ id: 'all', name: 'All' }, ...workflowEntries];
  }, [sidebarWorkflows]);

  const resetAddModalState = useCallback(() => {
    setAddModalStep('workflow');
    setAddModalWorkflows([]);
    setSwimlanePhaseWorkflow(null);
    setSelectedWorkflowId(null);
    setSelectedSwimlaneId(null);
  }, []);

  const closeSelectWorkflowModal = useCallback(() => {
    pendingAddCardFromWorkflowRef.current = null;
    setShowSelectWorkflowModal(false);
    resetAddModalState();
  }, [resetAddModalState]);

  // Clicking Add skips workflow/swimlane selection entirely and opens the card
  // form directly, defaulting to the first eligible workflow and its first swimlane.
  const beginSidebarAddCard = useCallback(() => {
    const eligible = getEligibleWorkflowsForAdd(sidebarWorkflows);
    const workflow = eligible[0] ?? null;
    const lanes = workflow ? getSwimlaneOptionsFromWorkflow(workflow) : [];
    const detail = workflow ? buildKanbanAddCardEventDetail(workflow, lanes[0] ?? null) : {};
    window.dispatchEvent(new CustomEvent('kanban:add-card', { detail }));
  }, [sidebarWorkflows]);

  useEffect(() => {
    const handleOpenAddCardModal = () => beginSidebarAddCard();
    window.addEventListener('kanban:open-add-card-modal', handleOpenAddCardModal);
    return () => window.removeEventListener('kanban:open-add-card-modal', handleOpenAddCardModal);
  }, [beginSidebarAddCard]);

  useEffect(() => {
    const handleOpenTaskCardModal = () => {
      closeSelectWorkflowModal();
      setShowSubTaskModal(true);
    };
    window.addEventListener('kanban:open-task-card-modal', handleOpenTaskCardModal);
    return () => window.removeEventListener('kanban:open-task-card-modal', handleOpenTaskCardModal);
  }, [closeSelectWorkflowModal]);

  const handleAddModalContinue = useCallback(() => {
    if (addModalStep === 'workflow') {
      const w = addModalWorkflows.find(
        (x) => x.id === selectedWorkflowId || String(x.id) === String(selectedWorkflowId)
      );
      if (!w) return;
      const lanes = getSwimlaneOptionsFromWorkflow(w);
      if (lanes.length > 1) {
        setSwimlanePhaseWorkflow(w);
        setAddModalStep('swimlane');
        setSelectedSwimlaneId(null);
        return;
      }
      if (lanes.length === 1) {
        pendingAddCardFromWorkflowRef.current = buildKanbanAddCardEventDetail(w, lanes[0]);
      } else {
        pendingAddCardFromWorkflowRef.current = buildKanbanAddCardEventDetail(w, null);
      }
      setShowSelectWorkflowModal(false);
      setSelectedWorkflowId(null);
      return;
    }
    if (addModalStep === 'swimlane') {
      const wf = swimlanePhaseWorkflow;
      if (!wf) return;
      const lanes = getSwimlaneOptionsFromWorkflow(wf);
      const lane = lanes.find(
        (l) => l.id === selectedSwimlaneId || String(l.id) === String(selectedSwimlaneId)
      );
      if (!lane) return;
      pendingAddCardFromWorkflowRef.current = buildKanbanAddCardEventDetail(wf, lane);
      setShowSelectWorkflowModal(false);
      setSelectedSwimlaneId(null);
    }
  }, [
    addModalStep,
    addModalWorkflows,
    selectedWorkflowId,
    swimlanePhaseWorkflow,
    selectedSwimlaneId,
  ]);

  const handleSelectWorkflowSubmenuItemClick = useCallback((workflowId) => {
    window.dispatchEvent(
      new CustomEvent('kanban:jump-to-workflow', { detail: { workflowId } })
    );
    setShowSelectWorkflowSubmenu(false);
  }, []);

  const handleSelectWorkflowModalExited = useCallback(() => {
    const d = pendingAddCardFromWorkflowRef.current;
    if (!d) {
      resetAddModalState();
      return;
    }
    pendingAddCardFromWorkflowRef.current = null;
    requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent('kanban:add-card', { detail: d }));
    });
    resetAddModalState();
  }, [resetAddModalState, navigate]);

  const [expand, setExpand] = useState(false);

  // ✅ NEW: arranged sidebar order (as per your screenshot + recommended grouping)
  const menus = [
    {
      menu: 'Dashboard',
      isDefaultMenu: true,
      to: ROUTE_PATHS.DASHBOARD,
      icon: dashboardIcon,
      hasPermission: true,
    },
    {
      menu: 'Delivery Management',
      isDefaultMenu: true,
      to: '/delivery-management',
      icon: orderIcon,
      hasPermission: true,
    },
    // ✅ Admin + Configuration
    {
      menu: 'User Management',
      isDefaultMenu: true,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        // { menu: 'Roles', to: '/roles', hasPermission: true },
        { menu: 'Users', to: '/users', hasPermission: canViewUsersMenu },
        { menu: 'Permissions', to: '/permissions', hasPermission: true },
      ],
      icon: usersIcon,
    },
    {
      menu: 'Entity Management',
      isDefaultMenu: true,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'Billing Entity', to: '/billing-entity', hasPermission: true },
        { menu: 'Group Email', to: '/group-email', hasPermission: true },
        { menu: 'Billing Instruction', to: '/billing-instruction', hasPermission: true },
        { menu: 'Customer Tariff', to: '/customer-pricing', hasPermission: true },
        // { menu: 'Customer Pricing Infobhan', to: '/customer-pricing-infobhan', hasPermission: true },
        { menu: 'Crew Management', to: '/crew-management', hasPermission: true },
        // { menu: 'MWP History', to: "/mwp-history", hasPermission: true },
        // { menu: 'Job Status', to: '/job-status', hasPermission: true },
      ],
      icon: entityIcon,
    },
    {
      menu: 'MWP Management',
      isDefaultMenu: true,
      icon: checklistIcon,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'Vessels', tab: 'vessels', to: `${ROUTE_PATHS.MWP_MANAGEMENT}?tab=vessels`, isDefaultTab: true, hasPermission: true },
        { menu: 'Notifications', tab: 'notifications', to: `${ROUTE_PATHS.MWP_MANAGEMENT}?tab=notifications`, hasPermission: true },
        { menu: 'Calendar', tab: 'calendar', to: `${ROUTE_PATHS.MWP_MANAGEMENT}?tab=calendar`, hasPermission: true },
        { menu: 'Reminder Settings', tab: 'settings', to: `${ROUTE_PATHS.MWP_MANAGEMENT}?tab=settings`, hasPermission: true },
        { menu: 'Email Templates', tab: 'templates', to: `${ROUTE_PATHS.MWP_MANAGEMENT}?tab=templates`, hasPermission: true },
        { menu: 'Email Lists', tab: 'emails', to: `${ROUTE_PATHS.MWP_MANAGEMENT}?tab=emails`, hasPermission: true },
      ],
    },
    {
      menu: 'Vessel Management',
      isDefaultMenu: true,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'Vessel', to: '/vessel-onboarding', hasPermission: true },
        { menu: 'Vessel Types', to: '/vessel-types', hasPermission: true },
        { menu: 'Barge Types', to: '/barge-types', hasPermission: true },
        { menu: 'Tug Type', to: '/tug-type', hasPermission: true },
      ],
      icon: vesselIcon,
    },
    {
      menu: 'Operations Configuration',
      isDefaultMenu: true,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'Report Templates', to: '/appointment-acceptance', hasPermission: true },
        // { menu: 'Pre-Arrival Information', to: '/pre-arrival-information', hasPermission: true },
        // { menu: 'Crew Template', to: '/crew-template', hasPermission: true },
        { menu: 'Coordinates', to: '/coordinates', hasPermission: true },
        // { menu: 'CG Pass Template', to: '/cg-pass-template', hasPermission: true },
        // { menu: 'Vessel Reg. Template', to: '/vessel-registration-template', hasPermission: true },
        // { menu: 'Crew Immigration Template', to: '/crew-immigration-template', hasPermission: true },
        { menu: 'Attachment Management', to: '/attachment-management', hasPermission: true },
        // { menu: 'Custom Fields', to: '/custom-fields', hasPermission: true },
      ],
      icon: operationsIcon,
    },
    {
      menu: 'Time Object Management',
      isDefaultMenu: true,
      icon: timeIcon,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'Time Objects', to: '/time-objects', hasPermission: true },
        { menu: 'Stage Time Mappings', to: '/stage-time-mappings', hasPermission: true },
      ],
    },
    {
      menu: 'Checklist Management',
      isDefaultMenu: true,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        // { menu: 'Task Management', to: '/task-management', hasPermission: true },
        { menu: 'Task Roles', to: '/task-roles', hasPermission: true },
        { menu: 'Checklist', to: '/check-list', hasPermission: true },
      ],
      icon: checklistIcon,
    },
    {
      menu: 'Launch Hire Management',
      isDefaultMenu: true,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'Operators', to: ROUTE_PATHS.OPERATORS, hasPermission: true },
        { menu: 'Fleet', to: '/fleet', hasPermission: true },
        { menu: 'Captains', to: '/captains', hasPermission: true },
        { menu: 'Services', to: '/lh-services', hasPermission: true },
        // { menu: 'Location', to: '/location', hasPermission: true },
      ],
      icon: launchIcon,
    },
    {
      menu: 'Hotel Management',
      isDefaultMenu: true,
      to: '/hotel-management',
      icon: hotelIcon,
      hasPermission: true,
    },
    {
      menu: 'Hospital Management',
      isDefaultMenu: true,
      icon: hospitalIcon,
      hasPermission: true,
      subMenus: [
        { menu: 'Hospitals', to: '/hospital-management', hasPermission: true },
        { menu: 'Medical Services', to: '/medical-services', hasPermission: true },
        { menu: 'Hospital Services', to: '/hospital-services', hasPermission: true },
      ],
    },
    {
      menu: 'Transport Management',
      isDefaultMenu: true,
      icon: transportIcon,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'Driver Management', to: '/driver-management', hasPermission: true },
        { menu: 'Vehicle Management', to: '/vehicle-management', hasPermission: true },
        { menu: 'Driver Vehicle Mapping', to: '/driver-vehicle-mapping', hasPermission: true },
        { menu: 'Transport Company', to: '/transport-company', hasPermission: true },
        { menu: 'Rules & audit', to: '/rules-audit', hasPermission: true },
        { menu: 'Driver Transport History', to: '/driver-transport-history', hasPermission: true },

      ],
    },
    {
      menu: 'Chandling Management',
      isDefaultMenu: true,
      icon: transportIcon,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'Chandling Drivers', to: '/chandling-drivers', hasPermission: true },
        { menu: 'Chandling Vehicles', to: '/chandling-vehicles', hasPermission: true },
        { menu: 'Chandling History', to: '/chandling-history', hasPermission: true },
      ],
    },
    {
      menu: 'Trip Management',
      isDefaultMenu: true,
      to: '/trip-management',
      icon: tripIcon,
      hasPermission: true,
    },
    {
      menu: 'Order Management',
      isDefaultMenu: true,
      to: '/order-management',
      icon: orderIcon,
      hasPermission: true,
    },
    {
      menu: 'Invoice Management',
      isDefaultMenu: true,
      to: '/invoice-management',
      icon: invoiceIcon,
      hasPermission: true,
    },
    {
      menu: 'Third Party Management',
      isDefaultMenu: true,
      icon: thirdPartyIcon,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'Third Party Service', to: '/third-party-service', hasPermission: true },
        { menu: 'Third Party Vendor', to: '/third-party-vendor', hasPermission: true },
      ],
    },
    {
      menu: 'Material Management',
      isDefaultMenu: true,
      icon: packageIcon,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        // { menu: 'Material Types', to: '/material-type', hasPermission: true },
        { menu: 'Driver Management', to: '/material-driver-management', hasPermission: true },
        { menu: 'Vehicle Management', to: '/material-vehicle-management', hasPermission: true },
        { menu: 'Driver Vehicle Mapping', to: '/material-driver-vehicle-mapping', hasPermission: true },
        { menu: 'Waste Types', to: '/waste-types', hasPermission: true },
        { menu: 'Packaging Types', to: '/packing-type', hasPermission: true },
        { menu: 'Logistics Warehouses', to: '/logistics-warehouse', hasPermission: true },
        { menu: 'Order History', to: '/order-history', hasPermission: true },
      ],
    },
    {
      menu: 'KPI Dashboard',
      isDefaultMenu: true,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'Tasks', to: '/kpi-tasks', hasPermission: true },
        { menu: 'Dashboard', to: '/kpi-dashboard', hasPermission: true },
      ],
      icon: kpiIcon,
    },
    // ✅ Settings (last)
    {
      menu: 'Settings',
      isDefaultMenu: true,
      icon: settingsIcon,
      hasPermission: true,
      isOpen: false,
      subMenus: [
        { menu: 'My Accounts', to: '/my-accounts', hasPermission: true },
        { menu: 'Activity Log', to: '/activity-log', hasPermission: true },
        { menu: 'Logout', to: '/logout', hasPermission: true },
        // { menu: 'Notification', to: '/notification', hasPermission: true },
        // { menu: 'Report Management', to: '/report-management', hasPermission: true },
        // { menu: 'Status Management', to: '/status-management', hasPermission: true },
      ],
    },
  ];

  const [menuState, setMenuState] = useState(menus);

  // Sync with Header's mobile menu state
  useEffect(() => {
    if (isMobileMenuOpen !== undefined) {
      setExpand(isMobileMenuOpen);
    }
  }, [isMobileMenuOpen]);

  // Close mobile menu on route change
  useEffect(() => {
    if (isMobile && expand && onCloseMobileMenu) {
      setExpand(false);
      onCloseMobileMenu();
    }
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close mobile menu when clicking outside
  useEffect(() => {
    if (isMobile && expand && onCloseMobileMenu) {
      const handleClickOutside = (e) => {
        const sidebar = document.querySelector('.sidebar');
        const headerToggle = document.querySelector('.mobile-menu-toggle');
        if (sidebar && !sidebar.contains(e.target) && !headerToggle?.contains(e.target)) {
          setExpand(false);
          onCloseMobileMenu();
        }
      };

      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isMobile, expand, onCloseMobileMenu]);

  useEffect(() => {
    // 🔒 Don’t touch normal menu behaviour when on Kanban sidebar
    if (isKanbanBoard || activePortal) return;

    if (width > 991)
      setMenuState((prev) =>
        prev.map((e) => ({
          ...e,
          // Only open the menu whose submenu matches the current route, close all others
          isOpen: e?.subMenus && e.subMenus.some((eS) => eS?.to?.split('?')[0] === pathname) ? true : false,
        }))
      );
    else {
      setMenuState((prev) => prev.map((e) => ({ ...e, isOpen: false })));
      setExpand(false);
    }
  }, [pathname, width, isKanbanBoard, activePortal]);

  const toggleCollapse = (menu) => {
    setMenuState((prev) => {
      const clickedMenu = prev.find((e) => e.menu === menu);
      const willBeOpen = clickedMenu
        ? width < 991 && !expand
          ? true
          : !clickedMenu.isOpen
        : false;

      // Close all other menus when opening a menu
      return prev.map((e) => ({
        ...e,
        isOpen: e.menu === menu ? willBeOpen : false,
      }));
    });
    if (width < 991) {
      setExpand(!expand);
      if (onCloseMobileMenu && expand) {
        onCloseMobileMenu();
      }
    }
  };

  const handleSubmenuClickDefault = (subMenu) => {
    if (subMenu === 'My Accounts') {
      setShowMyAccountsModal(true);
      if (isMobile && expand && onCloseMobileMenu) {
        setExpand(false);
        onCloseMobileMenu();
      }
      return true;
    }
    if (subMenu === 'Logout') {
      setShowLogoutModal(true);
      if (isMobile && expand && onCloseMobileMenu) {
        setExpand(false);
        onCloseMobileMenu();
      }
      return true;
    }
    return false;
  };

  const handleLogoutConfirm = () => {
    setShowLogoutModal(false);
    doLogout();
    navigate('/');
  };

  const handleToggle = () => {
    const newExpand = !expand;
    setExpand(newExpand);
    if (onCloseMobileMenu) {
      if (!newExpand) onCloseMobileMenu();
    }
  };

  // Set active icon based on current route
  useEffect(() => {
    if (!isKanbanBoard) return;
    if (pathname === '/workspaces') {
      setActiveKanbanIcon(4);
    } else if (pathname.includes('/analytics')) {
      setActiveKanbanIcon(3);
    } else if (
      pathname === '/kanban-board/operator' ||
      pathname.startsWith('/kanban-board/') ||
      pathname === '/compact'
    ) {
      setActiveKanbanIcon(1);
    }
  }, [pathname, isKanbanBoard]);

  // Add/remove class to body when submenu is open
  useEffect(() => {
    if (showBoardTeamsSubmenu) {
      document.body.classList.add('board-teams-submenu-open');
    } else {
      document.body.classList.remove('board-teams-submenu-open');
    }
    return () => {
      document.body.classList.remove('board-teams-submenu-open');
    };
  }, [showBoardTeamsSubmenu]);

  // Close submenu when clicking outside (board teams)
  useEffect(() => {
    if (showBoardTeamsSubmenu) {
      const handleClickOutside = (event) => {
        const sidebar = document.querySelector('.kanban-sidebar');
        const submenu = document.querySelector('.kanban-sidebar-submenu');
        if (sidebar && !sidebar.contains(event.target) && submenu && !submenu.contains(event.target)) {
          setShowBoardTeamsSubmenu(false);
        }
      };
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showBoardTeamsSubmenu]);

  // 🆕 Special layout for /kanban-board and /workspaces (skip when in Vendor Portal)
  if (isKanbanBoard && !activePortal && isWorkspacesShell) {
    return (
      <>
        <WorkspacesSideNavPanel
          isDarkMode={isDarkMode}
          onNewDashboard={() => setShowAddDashboardModal(true)}
        />
        <BoardFilterPanel show={showFilterPanel} onClose={() => setShowFilterPanel(false)} />
        <ManagersModal show={showManagersModal} onClose={() => setShowManagersModal(false)} />
        <DashboardsModal show={showDashboardsModal} onClose={() => setShowDashboardsModal(false)} />
        <AddDashboardModal
          show={showAddDashboardModal}
          onClose={() => setShowAddDashboardModal(false)}
          onSave={(data) => {
            createDashboard({
              dashboard_name: data.name,
              cb: (newId) => {
                setShowAddDashboardModal(false);
                if (newId) navigate(`/workspaces/dashboard/${newId}`);
              },
            });
          }}
        />
      </>
    );
  }

  if (isKanbanBoard && !activePortal) {
    const handleIconClick = (item) => {
      if (item.label === 'Filter') {
        const newShowState = !showFilterPanel;
        closeSelectWorkflowModal();
        setShowFilterPanel(newShowState);
        setShowBoardTeamsSubmenu(false);
        setShowOnStationModal(false);
        if (newShowState) setActiveKanbanIcon(item.id);
        return;
      }

      if (item.label === 'Analytics') {
        closeSelectWorkflowModal();
        // Extract board ID from pathname if available
        const boardIdMatch = pathname.match(/\/kanban-board\/operator\/(\d+)/);
        const boardId = boardIdMatch ? boardIdMatch[1] : '';
        navigate(`/kanban-board/${boardId ? `${boardId}/` : ''}analytics`);
        setActiveKanbanIcon(item.id);
        setShowFilterPanel(false);
        setShowBoardTeamsSubmenu(false);
        setShowOnStationModal(false);
        return;
      }

      if (item.label === 'Board teams') {
        const newShowState = !showBoardTeamsSubmenu;
        closeSelectWorkflowModal();
        setShowBoardTeamsSubmenu(newShowState);
        setShowFilterPanel(false);
        setShowOnStationModal(false);
        if (newShowState) setActiveKanbanIcon(item.id);
        return;
      }

      if (item.label === 'Edit Workflow') {
        closeSelectWorkflowModal();
        setShowFilterPanel(false);
        setShowBoardTeamsSubmenu(false);
        setShowOnStationModal(false);
        setShowSelectWorkflowSubmenu(false);
        navigate(`/edit-workflow?boardId=${kanbanBoardIdForEditWorkflow}`);
        setActiveKanbanIcon(item.id);
        return;
      }

      if (item.label === 'Select Workflow') {
        const newShowState = !showSelectWorkflowSubmenu;
        closeSelectWorkflowModal();
        setShowFilterPanel(false);
        setShowBoardTeamsSubmenu(false);
        setShowOnStationModal(false);
        setShowSelectWorkflowSubmenu(newShowState);
        if (newShowState) setActiveKanbanIcon(item.id);
        return;
      }

      if (item.label === 'On Station') {
        closeSelectWorkflowModal();
        setShowFilterPanel(false);
        setShowBoardTeamsSubmenu(false);
        setShowOutlookModal(false);
        setShowSelectWorkflowSubmenu(false);
        setShowOnStationModal((prev) => !prev);
        setActiveKanbanIcon(item.id);
        return;
      }

      if (item.label === 'Outlook') {
        closeSelectWorkflowModal();
        setShowFilterPanel(false);
        setShowBoardTeamsSubmenu(false);
        setShowOnStationModal(false);
        setShowSelectWorkflowSubmenu(false);
        setShowOutlookModal((prev) => !prev);
        setActiveKanbanIcon(item.id);
        return;
      }

      if (showFilterPanel) setShowFilterPanel(false);
      if (showBoardTeamsSubmenu) setShowBoardTeamsSubmenu(false);
      if (showSelectWorkflowSubmenu) setShowSelectWorkflowSubmenu(false);
      if (showOnStationModal) setShowOnStationModal(false);
      if (showOutlookModal) setShowOutlookModal(false);
      if (showAddDashboardModal) setShowAddDashboardModal(false);
      if (showSubTaskModal && item.label !== 'Task') setShowSubTaskModal(false);
      if (item.label !== 'Add') {
        closeSelectWorkflowModal();
      }

      setActiveKanbanIcon(item.id);

      if (item.label === 'Add') {
        beginSidebarAddCard();
      }

      if (item.label === 'Task') {
        closeSelectWorkflowModal();
        setShowFilterPanel(false);
        setShowBoardTeamsSubmenu(false);
        setShowOnStationModal(false);
        setShowSubTaskModal(true);
        setActiveKanbanIcon(item.id);
        return;
      }

      if (item.label === 'Add new dashboard') {
        setShowAddDashboardModal(true);
        setShowFilterPanel(false);
        setShowBoardTeamsSubmenu(false);
        setShowOnStationModal(false);
        setActiveKanbanIcon(item.id);
        return;
      }

      if (item.label === 'Workspaces') {
        navigate('/workspaces');
      } else if (pathname === '/workspaces' && item.label !== 'Workspaces') {
        navigate('/kanban-board/operator');
        window.dispatchEvent(new CustomEvent('kanban:hide-workspaces', { detail: { activeIcon: item.id } }));
      } else {
        window.dispatchEvent(new CustomEvent('kanban:hide-workspaces', { detail: { activeIcon: item.id } }));
      }
    };

    const handleSubmenuClickKanban = (item) => {
      setShowBoardTeamsSubmenu(false);
      setShowOnStationModal(false);
      if (item.modal === 'managers') setShowManagersModal(true);
      else if (item.modal === 'dashboards') setShowDashboardsModal(true);
    };

    return (
      <>
        <aside className={`kanban-sidebar ${isDarkMode ? 'kanban-sidebar-dark' : ''}`}>
          {kanbanIcons.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeKanbanIcon === item.id ||
              (item.label === 'Filter' && showFilterPanel) ||
              (item.label === 'Analytics' && pathname.includes('/analytics')) ||
              (item.label === 'Board teams' && showBoardTeamsSubmenu) ||
              (item.label === 'Edit Workflow' && pathname.startsWith('/edit-workflow')) ||
              (item.label === 'Select Workflow' && showSelectWorkflowSubmenu) ||
              (item.label === 'On Station' && showOnStationModal) ||
              (item.label === 'Outlook' && showOutlookModal) ||
              (item.label === 'Add new dashboard' && showAddDashboardModal) ||
              (item.label === 'Add' && showSelectWorkflowModal) ||
              (item.label === 'Task' && showSubTaskModal);

            return (
              <div key={item.id} style={{ position: 'relative' }}>
                <div
                  className={`kanban-sidebar-icon ${isActive ? 'active' : ''}`}
                  onClick={() => handleIconClick(item)}
                  data-tooltip-id="sidebar-tooltip"
                  data-tooltip-content={item.label}
                >
                  <Icon size={22} />
                </div>

                {item.label === 'Board teams' && showBoardTeamsSubmenu && (
                  <div className="kanban-sidebar-submenu">
                    {boardTeamsSubmenu.map((subItem, index) => (
                      <div
                        key={index}
                        className="kanban-sidebar-submenu-item"
                        onClick={() => handleSubmenuClickKanban(subItem)}
                      >
                        {subItem.label}
                      </div>
                    ))}
                  </div>
                )}

                {item.label === 'Select Workflow' && showSelectWorkflowSubmenu && (
                  <div className="kanban-sidebar-submenu">
                    {jumpWorkflowOptions.length === 0 ? (
                      <div className="kanban-sidebar-submenu-item">No workflows found</div>
                    ) : (
                      jumpWorkflowOptions.map((wf) => (
                        <div
                          key={String(wf.id)}
                          className="kanban-sidebar-submenu-item kanban-sidebar-submenu-item--truncate"
                          onClick={() => handleSelectWorkflowSubmenuItemClick(wf.id)}
                          data-tooltip-id="select-workflow-submenu-tooltip"
                          data-tooltip-content={wf.name}
                        >
                          {wf.name}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}

          <ToolsMenu variant="sidebar" onSelect={setActiveTool} />

          <div
            className="kanban-sidebar-pager"
            role="group"
            aria-label="Card view level"
            onKeyDown={handleCardViewKeyDown}
          >
            <button
              type="button"
              className="kanban-sidebar-pager-arrow"
              onClick={() => selectCardViewLevel(cardViewLevel - 1)}
              disabled={cardViewLevel === 1}
              aria-label="Show more card details"
              data-tooltip-id="sidebar-tooltip"
              data-tooltip-content="More detail"
            >
              <FiChevronUp size={16} />
            </button>
            <div
              className="kanban-sidebar-pager-track"
              style={{
                '--pager-index': cardViewLevel - 1,
                '--pager-steps': CARD_VIEW_LEVELS.length - 1,
              }}
            >
              {/* Rail behind the dots; its fill grows down to the active level */}
              <span className="kanban-sidebar-pager-rail" aria-hidden>
                <span className="kanban-sidebar-pager-rail-fill" />
              </span>
              <span className="kanban-sidebar-pager-indicator" aria-hidden />
              {CARD_VIEW_LEVELS.map(({ level, label, ariaLabel }) => (
                <button
                  key={level}
                  type="button"
                  className={`kanban-sidebar-pager-page ${cardViewLevel === level ? 'active' : ''} ${level < cardViewLevel ? 'passed' : ''}`}
                  onClick={() => selectCardViewLevel(level)}
                  aria-pressed={cardViewLevel === level}
                  aria-label={ariaLabel}
                  tabIndex={cardViewLevel === level ? 0 : -1}
                  data-card-view-level={level}
                  data-tooltip-id="sidebar-tooltip"
                  data-tooltip-content={label}
                >
                  {level}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="kanban-sidebar-pager-arrow"
              onClick={() => selectCardViewLevel(cardViewLevel + 1)}
              disabled={cardViewLevel === CARD_VIEW_LEVELS.length}
              aria-label="Show less card details"
              data-tooltip-id="sidebar-tooltip"
              data-tooltip-content="Less detail"
            >
              <FiChevronDown size={16} />
            </button>
          </div>

          <Tooltip
            id="sidebar-tooltip"
            place="right"
            style={{
              backgroundColor: '#333',
              color: '#fff',
              fontSize: '0.85rem',
              borderRadius: '6px',
              padding: '6px 10px',
              fontWeight: '500',
            }}
          />
          <Tooltip
            id="select-workflow-submenu-tooltip"
            place="right"
            style={{
              backgroundColor: '#333',
              color: '#fff',
              fontSize: '0.85rem',
              borderRadius: '6px',
              padding: '6px 10px',
              fontWeight: '500',
            }}
          />
        </aside>

        <BoardFilterPanel show={showFilterPanel} onClose={() => setShowFilterPanel(false)} />
        <OnStationModal
          show={showOnStationModal}
          onClose={() => {
            setShowOnStationModal(false);
          }}
        />
        <ManagersModal show={showManagersModal} onClose={() => setShowManagersModal(false)} />
        <DashboardsModal show={showDashboardsModal} onClose={() => setShowDashboardsModal(false)} />
        <OutlookModal show={showOutlookModal} onClose={() => setShowOutlookModal(false)} />
        <AddDashboardModal
          show={showAddDashboardModal}
          onClose={() => setShowAddDashboardModal(false)}
          onSave={(data) => {
            createDashboard({
              dashboard_name: data.name,
              cb: (newId) => {
                setShowAddDashboardModal(false);
                if (newId) navigate(`/workspaces/dashboard/${newId}`);
              },
            });
          }}
        />
        <SelectWorkflowModal
          show={showSelectWorkflowModal}
          selectionMode={addModalStep === 'swimlane' ? 'swimlane' : 'workflow'}
          workflows={workflowOptionsForModal}
          swimlanes={addModalStep === 'swimlane' ? swimlaneOptionsForModal : []}
          workflowContextName={addModalStep === 'swimlane' ? swimlaneContextDisplayName : undefined}
          selectedWorkflowId={addModalStep === 'workflow' ? selectedWorkflowId : null}
          selectedSwimlaneId={addModalStep === 'swimlane' ? selectedSwimlaneId : null}
          onSelectWorkflowId={setSelectedWorkflowId}
          onSelectSwimlaneId={setSelectedSwimlaneId}
          onClose={closeSelectWorkflowModal}
          onContinue={handleAddModalContinue}
          onExited={handleSelectWorkflowModalExited}
        />
        <TaskCardModal
          show={showSubTaskModal}
          onClose={() => setShowSubTaskModal(false)}
        />
        <ToolModals activeTool={activeTool} onClose={() => setActiveTool(null)} dockVessel />
      </>
    );
  }

  // 🔵 Default sidebar (all other routes)
  return (
    <>
      {/* Mobile Overlay */}
      {isMobile && expand && (
        <div
          className="sidebar-overlay"
          onClick={() => {
            setExpand(false);
            if (onCloseMobileMenu) onCloseMobileMenu();
          }}
        />
      )}

      <div className={`sidebar ${expand ? 'show' : ''} ${isMobile ? 'mobile' : ''}`}>
        <div className="st-wrp">
          <button
            type="button"
            onClick={handleToggle}
            className="sidebar-toggle"
            aria-label="Toggle sidebar"
          >
            <span />
            <span />
            <span />
          </button>
        </div>

        <div className="menuWrp">
          <ul className="menu">
            {(activePortal ? (portalMenuMap[activePortal] || []) : menuState)
              // Filtered at render time: menuState is a mount-time snapshot.
              .map((e) => {
                if (e.menu !== 'MWP Management') return e;
                // No MWP module from the backend means permissions are not set up for it yet, so show everything.
                const subMenus = isMenuGrantedByRole(userProfile, e.menu) || !hasModule(PERMISSION_MODULES.MWP_MANAGEMENT)
                  ? e.subMenus
                  : e.subMenus.filter((s) => hasPermission(MWP_TAB_PERMISSIONS[s.tab]));
                return { ...e, subMenus, hasPermission: subMenus.length > 0 };
              })
              .filter((e) => e.hasPermission === true)
              .filter((e) => activePortal || isMasterMenuAllowed(userProfile, e.menu))
              .map(({ menu, subMenus, to, isDefaultMenu, icon, isOpen }) => {
                if (!isDefaultMenu) return null;
                return (
                  <DefaultMenu
                    menu={menu}
                    subMenus={activePortal ? subMenus : filterMasterSubMenus(userProfile, menu, subMenus)}
                    to={to}
                    key={menu}
                    icon={icon}
                    isOpen={isOpen}
                    toggleCollapse={toggleCollapse}
                    onSubmenuClick={handleSubmenuClickDefault}
                  />
                );
              })}
          </ul>
        </div>

        <div className="toggleDark" />
      </div>

      {/* My Accounts Modal */}
      {!!showMyAccountsModal && (
        <MyAccountsModal show={showMyAccountsModal} onClose={() => setShowMyAccountsModal(false)} />
      )}

      {/* Logout Confirmation Modal */}
      {!!showLogoutModal && (
        <LogoutConfirmationModal
          show={showLogoutModal}
          onCancel={() => setShowLogoutModal(false)}
          onConfirm={handleLogoutConfirm}
          logoutText="Are you sure you want to logout?"
        />
      )}
    </>
  );
}

export default SideNav;
