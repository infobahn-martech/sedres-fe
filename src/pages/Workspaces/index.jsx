import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Tooltip } from 'react-tooltip';
import 'react-tooltip/dist/react-tooltip.css';
import { FiLayers, FiImage, FiChevronRight } from 'react-icons/fi';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import '../../design/scss/Workspaces.scss';
import GroupIcon from '../../assets/images/Group.svg';
import ClockIcon from '../../assets/images/ClockIcon.svg';
import filterIcon from '../../assets/images/filter.svg';
import NewWorkspaceModal from './NewWorkspaceModal';
import useWorkSpaceReducer from '../../store/WorkSpaceReducer';
import AddBoardModal from './AddBoardModal';
import DashboardAddItemsModal from './DashboardAddItemsModal';
import ArchivedWorkspacesModal from './ArchivedWorkspacesModal';
import RenameBoardModal from './RenameBoardModal';
import RenameWorkspaceModal from './RenameWorkspaceModal';
import AddDashboardModal from '../../structure/SideNav/components/AddDashboardModal';
import DeleteConfirmationModal from '../../components/DeleteConfirmationModal';
import { normalizeDashboardBackground, REMOVED_BOARD_BACKGROUND_COLOR } from '../../shared/utils/dashboardBackground';
import { notify } from '../../components/Toaster';
import usePermissions from '../../shared/hooks/usePermissions';
import { PERMISSION_MODULES, PERMISSION_ACTIONS } from '../../shared/constants/permissions';
import SedresColorPicker from '../../components/SedresColorPicker/SedresColorPicker';
import { DEFAULT_PICKER_COLOR, normalizeHexColor } from '../../components/SedresColorPicker/sedresColorPickerConstants';

// Placeholder preset wallpapers shown in the workspace Background menu until a
// real catalog endpoint exists. Picking one fetches the image client-side and
// uploads it through the same change_background file flow as a manual upload.
const DUMMY_WALLPAPERS = [
  { id: 'w1', url: 'https://picsum.photos/seed/sedres-1/300/200' },
  { id: 'w2', url: 'https://picsum.photos/seed/sedres-2/300/200' },
  { id: 'w3', url: 'https://picsum.photos/seed/sedres-3/300/200' },
  { id: 'w4', url: 'https://picsum.photos/seed/sedres-4/300/200' },
  { id: 'w5', url: 'https://picsum.photos/seed/sedres-5/300/200' },
  { id: 'w6', url: 'https://picsum.photos/seed/sedres-6/300/200' },
];

// Workspace Icon Component - Bar Chart Icon (like in first image)
const WorkspaceBarChartIcon = ({ className }) => (
  <svg
    className={className}
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <rect x="3" y="17" width="4" height="4" rx="1" fill="currentColor" />
    <rect x="8" y="12" width="4" height="9" rx="1" fill="currentColor" />
    <rect x="13" y="8" width="4" height="13" rx="1" fill="currentColor" />
    <rect x="18" y="4" width="4" height="17" rx="1" fill="currentColor" />
  </svg>
);

// Transform API response to UI format
const transformWorkspaces = (data) => {
  if (!Array.isArray(data)) return [];
  return data.map((ws) => ({
    id: ws.workspace_id,
    name: ws.workspace_name,
    status: ws.workspace_status,
    background: ws.background,
    boards: Array.isArray(ws.boards)
      ? ws.boards.map((b) => ({
        id: b.board_id,
        name: b.board_name,
        status: b.board_status,
        count: b.total_cards ?? 0,
        background: b.background,
      }))
      : [],
  }));
};

function Workspaces() {
  const navigate = useNavigate();
  const { dashboardId } = useParams();
  const isDashboardView = Boolean(dashboardId);
  const {
    workspaces: apiWorkspaces,
    isLoading: workspacesLoading,
    errorMessage: workspacesErrorMessage,
    dashboards: apiDashboards,
    dashboardsLoading,
    dashboardWorkspaces,
    dashboardWorkspacesId,
    dashboardWorkspacesLoading,
    listAllWorkspaces,
    listAllDashboards,
    getWorkspacesByDashboard,
    addWorkspaceToDashboard,
    removeWorkspaceFromDashboard,
    assignBoardsToDashboard,
    unassignBoardsFromDashboard,
    addWidgetToDashboard,
    removeWidgetFromDashboard,
    createWorkspace,
    createBoard,
    createDashboard,
    renameWorkspace,
    renameBoard,
    archiveWorkspace,
    archiveBoard,
    changeBoardBackground,
    reorderWorkspace,
    addEditLoader,
  } = useWorkSpaceReducer();

  const { hasPermission } = usePermissions();
  // Kanban Workspaces is fully migrated to the new permission system: the
  // backend permission response is authoritative for every action below, no
  // legacy role-based OR.
  const canCreateWorkspace = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKSPACE, actionKey: PERMISSION_ACTIONS.CREATE_WORKSPACE });
  const canDeleteWorkspace = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKSPACE, actionKey: PERMISSION_ACTIONS.DELETE_WORKSPACE });
  const canRenameWorkspace = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKSPACE, actionKey: PERMISSION_ACTIONS.RENAME_WORKSPACE });
  const canArchiveWorkspace = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKSPACE, actionKey: PERMISSION_ACTIONS.ARCHIVE_WORKSPACE });
  const canAddBoard = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKSPACE, actionKey: PERMISSION_ACTIONS.ADD_BOARD });
  const canRenameBoard = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKSPACE, actionKey: PERMISSION_ACTIONS.RENAME_BOARD });
  const canArchiveBoard = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKSPACE, actionKey: PERMISSION_ACTIONS.ARCHIVE_BOARD });
  const canUpdateBoardBackground = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKSPACE, actionKey: PERMISSION_ACTIONS.UPDATE_BOARD_BACKGROUND });
  const canEditWorkflows = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.VIEW_WORKFLOW });
  const canManageWorkspaceMenu = canRenameWorkspace || canArchiveWorkspace;
  const canManageBoardMenu = canRenameBoard || canUpdateBoardBackground || canEditWorkflows || canArchiveBoard;

  const currentDashboard = useMemo(() => {
    if (!isDashboardView || !Array.isArray(apiDashboards)) return null;
    return apiDashboards.find((d) => String(d.dashboard_id) === String(dashboardId)) ?? null;
  }, [isDashboardView, apiDashboards, dashboardId]);

  // Workspaces assigned to this dashboard, from get_workspaces_by_dashboard
  // (only valid once the store holds rows for the dashboard in the URL).
  const assignedDashboardWorkspaces = useMemo(() => {
    if (!isDashboardView || String(dashboardWorkspacesId) !== String(dashboardId)) return [];
    return Array.isArray(dashboardWorkspaces) ? dashboardWorkspaces : [];
  }, [isDashboardView, dashboardWorkspaces, dashboardWorkspacesId, dashboardId]);

  const workspacesData = useMemo(() => {
    if (isDashboardView) {
      // The endpoint returns only id + name, so boards/background come from the
      // dashboard's own workspace entry if present, else the full workspace list.
      const dashboardEntries = new Map(
        (currentDashboard?.workspaces ?? []).map((w) => [String(w.workspace_id ?? w.id), w])
      );
      const allEntries = new Map(
        (Array.isArray(apiWorkspaces) ? apiWorkspaces : []).map((w) => [String(w.workspace_id), w])
      );
      return transformWorkspaces(
        assignedDashboardWorkspaces.map((w) => {
          const key = String(w.workspace_id);
          const detail = dashboardEntries.get(key) ?? allEntries.get(key) ?? {};
          return { ...detail, workspace_id: w.workspace_id, workspace_name: w.workspace_name ?? detail.workspace_name };
        })
      );
    }
    return transformWorkspaces(apiWorkspaces);
  }, [isDashboardView, currentDashboard, apiWorkspaces, assignedDashboardWorkspaces]);

  const dashboardWorkspaceModalRows = useMemo(() => {
    if (!Array.isArray(apiWorkspaces)) return [];
    const onDashboard = new Set(
      assignedDashboardWorkspaces.map((w) => String(w.workspace_id))
    );
    return apiWorkspaces.map((w) => ({
      id: w.workspace_id,
      name: w.workspace_name ?? 'Workspace',
      addedToDashboard: onDashboard.has(String(w.workspace_id)),
    }));
  }, [apiWorkspaces, assignedDashboardWorkspaces]);

  const dashboardWidgetIdSet = useMemo(() => {
    const raw = currentDashboard?.widgets ?? currentDashboard?.dashboard_widgets ?? [];
    if (!Array.isArray(raw)) return new Set();
    return new Set(raw.map((w) => String(w.widget_id ?? w.id ?? w.widgetId)));
  }, [currentDashboard]);

  const workspaceIdsOnCurrentDashboard = useMemo(
    () => new Set(assignedDashboardWorkspaces.map((w) => String(w.workspace_id))),
    [assignedDashboardWorkspaces]
  );

  // Find the first workspace with boards to set as initially expanded
  const firstWorkspaceWithBoards = workspacesData.find((workspace) => workspace.boards?.length > 0);
  const [filterValue, setFilterValue] = useState('');
  // Multiple workspaces can be expanded at the same time.
  const [expandedWorkspaceIds, setExpandedWorkspaceIds] = useState(() => new Set());
  const hasInitializedExpansionRef = useRef(false);

  // Local drag-and-drop order for workspace cards, persisted to the backend
  // via reorderWorkspace on drop. workspaceOrderIds only holds ids the user
  // has actually reordered; workspaces not yet touched fall back to API order
  // (merged in below), so a fresh list renders correctly with no flicker
  // before any drag has happened.
  const [workspaceOrderIds, setWorkspaceOrderIds] = useState([]);

  const orderedWorkspacesData = useMemo(() => {
    const byId = new Map(workspacesData.map((w) => [w.id, w]));
    const currentIdSet = new Set(byId.keys());
    const known = workspaceOrderIds.filter((id) => currentIdSet.has(id));
    const knownSet = new Set(known);
    const appended = workspacesData.map((w) => w.id).filter((id) => !knownSet.has(id));
    return [...known, ...appended].map((id) => byId.get(id)).filter(Boolean);
  }, [workspacesData, workspaceOrderIds]);

  const listLoading = isDashboardView
    ? dashboardsLoading
      || String(dashboardWorkspacesId) !== String(dashboardId)
      || (dashboardWorkspacesLoading && assignedDashboardWorkspaces.length === 0)
    : workspacesLoading;

  useEffect(() => {
    if (isDashboardView) {
      listAllDashboards();
    } else {
      listAllWorkspaces();
    }
  }, [isDashboardView]);

  useEffect(() => {
    if (isDashboardView && dashboardId) {
      getWorkspacesByDashboard(dashboardId);
    }
  }, [isDashboardView, dashboardId]);

  useEffect(() => {
    if (!hasInitializedExpansionRef.current && firstWorkspaceWithBoards) {
      hasInitializedExpansionRef.current = true;
      setExpandedWorkspaceIds(new Set([firstWorkspaceWithBoards.id]));
    }
  }, [firstWorkspaceWithBoards]);

  const [showNewWorkspaceModal, setShowNewWorkspaceModal] = useState(false);
  const [showAddBoardModal, setShowAddBoardModal] = useState(false);
  const [selectedWorkspaceForBoard, setSelectedWorkspaceForBoard] = useState(null);
  const [showArchivedWorkspacesModal, setShowArchivedWorkspacesModal] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [openWorkspaceMenuId, setOpenWorkspaceMenuId] = useState(null);
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [showRenameWorkspaceModal, setShowRenameWorkspaceModal] = useState(false);
  const [selectedBoardForRename, setSelectedBoardForRename] = useState(null);
  const [selectedWorkspaceForRename, setSelectedWorkspaceForRename] = useState(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [showDashboardItemsModal, setShowDashboardItemsModal] = useState(false);
  const [dashboardItemsModalType, setDashboardItemsModalType] = useState('workspace');
  const [dashboardModalSearch, setDashboardModalSearch] = useState('');
  const [dashboardModalFilterChip, setDashboardModalFilterChip] = useState(true);
  const [pendingDashboardToggleId, setPendingDashboardToggleId] = useState(null);
  const [widgetCatalog] = useState([]);
  const [widgetCatalogLoading] = useState(false);
  const [widgetCatalogError] = useState(null);
  const [, setWidgetCatalogRetryKey] = useState(0);
  const [backgroundSubOpen, setBackgroundSubOpen] = useState(false);
  const [isBoardColorPickerOpen, setIsBoardColorPickerOpen] = useState(false);
  const [isWallpaperGalleryOpen, setIsWallpaperGalleryOpen] = useState(false);
  const [uploadingWallpaperPresetId, setUploadingWallpaperPresetId] = useState(null);
  const [showAddToDashboardModal, setShowAddToDashboardModal] = useState(false);
  const [workspaceForDashboardPicker, setWorkspaceForDashboardPicker] = useState(null);
  const [dashboardPickerSearch, setDashboardPickerSearch] = useState('');
  const [dashboardPickerFilterChip, setDashboardPickerFilterChip] = useState(false);
  const [pendingDashboardPickerToggleId, setPendingDashboardPickerToggleId] = useState(null);
  const [showCreateDashboardModal, setShowCreateDashboardModal] = useState(false);
  const [showArchiveWorkspaceModal, setShowArchiveWorkspaceModal] = useState(false);
  const [selectedWorkspaceForArchive, setSelectedWorkspaceForArchive] = useState(null);
  const [showArchiveBoardModal, setShowArchiveBoardModal] = useState(false);
  const [selectedBoardForArchive, setSelectedBoardForArchive] = useState(null);
  // Dashboard view: per-workspace board picker (assign_boards / unassign_boards).
  const [workspaceForBoardPicker, setWorkspaceForBoardPicker] = useState(null);
  const [boardPickerSearch, setBoardPickerSearch] = useState('');
  const [boardPickerFilterChip, setBoardPickerFilterChip] = useState(false);
  const [pendingBoardPickerToggleId, setPendingBoardPickerToggleId] = useState(null);
  const menuRef = useRef(null);
  const workspaceMenuRef = useRef(null);
  const boardWallpaperInputRef = useRef(null);
  const boardColorPickerRef = useRef(null);

  const dashboardWidgetModalRows = useMemo(
    () =>
      widgetCatalog.map((w) => ({
        id: w.id,
        name: w.name,
        addedToDashboard: dashboardWidgetIdSet.has(String(w.id)),
      })),
    [widgetCatalog, dashboardWidgetIdSet]
  );

  const dashboardPickerRows = useMemo(() => {
    if (!Array.isArray(apiDashboards)) return [];
    return apiDashboards.map((d) => ({
      id: d.dashboard_id,
      name: d.dashboard_name ?? 'Dashboard',
      addedToDashboard:
        workspaceForDashboardPicker != null &&
        (d.workspaces ?? []).some(
          (w) => String(w.workspace_id ?? w.id) === String(workspaceForDashboardPicker)
        ),
    }));
  }, [apiDashboards, workspaceForDashboardPicker]);

  const filteredWorkspaces = orderedWorkspacesData.filter((workspace) =>
    workspace.name.toLowerCase().includes(filterValue.toLowerCase())
  );

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setOpenMenuId(null);
        setBackgroundSubOpen(false);
        setIsBoardColorPickerOpen(false);
        setIsWallpaperGalleryOpen(false);
      }
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(event.target)) {
        setOpenWorkspaceMenuId(null);
      }
    };

    if (openMenuId || openWorkspaceMenuId) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
  }, [openMenuId, openWorkspaceMenuId]);

  const handleWorkspaceClick = (workspace) => {
    if (workspace.boards?.length > 0) {
      setExpandedWorkspaceIds((prev) => {
        const next = new Set(prev);
        if (next.has(workspace.id)) next.delete(workspace.id);
        else next.add(workspace.id);
        return next;
      });
    }
  };

  // Reorders workspaceOrderIds by permuting only the ids currently visible in
  // filteredWorkspaces (in their new order), leaving any filtered-out ids in
  // their existing slots — so dragging still works correctly while a filter
  // is active.
  const handleWorkspaceDragEnd = (result) => {
    const { source, destination } = result;
    if (!destination || source.index === destination.index) return;
    const newFilteredOrder = filteredWorkspaces.map((w) => w.id);
    const [moved] = newFilteredOrder.splice(source.index, 1);
    newFilteredOrder.splice(destination.index, 0, moved);
    const filteredIdSet = new Set(newFilteredOrder);
    let cursor = 0;
    // Base the merge on the full effective order (orderedWorkspacesData), not
    // the raw workspaceOrderIds state, since that state starts empty before
    // the first drag and would otherwise drop every id that hasn't been
    // explicitly reordered yet.
    const effectiveOrder = orderedWorkspacesData.map((w) => w.id);
    const nextOrder = effectiveOrder.map((id) => (filteredIdSet.has(id) ? newFilteredOrder[cursor++] : id));
    setWorkspaceOrderIds(nextOrder);
    reorderWorkspace({ workspace_ids: nextOrder });
  };

  const handleAddWorkspace = () => {
    setShowNewWorkspaceModal(true);
  };

  const handleSaveWorkspace = (workspaceData) => {
    createWorkspace({
      workspace_name: workspaceData.workspaceName,
      board_name: workspaceData.boardName,
      cb: () => setShowNewWorkspaceModal(false),
    });
  };

  const handleDeleteWorkspace = () => {
    setShowArchivedWorkspacesModal(true);
  };

  const handleAddBoard = (workspaceId) => {
    setSelectedWorkspaceForBoard(workspaceId);
    setShowAddBoardModal(true);
  };

  const handleSaveBoard = (boardData) => {
    createBoard({
      workspace_id: boardData.workspaceId,
      board_name: boardData.boardName,
      port_id: boardData.portId,
      cb: () => {
        setShowAddBoardModal(false);
        setSelectedWorkspaceForBoard(null);
      },
    });
  };

  const handleWorkspaceMenu = (workspaceId, e) => {
    e.stopPropagation();
    setOpenWorkspaceMenuId((prev) => (prev === workspaceId ? null : workspaceId));
  };

  const closeBoardMenus = () => {
    setOpenMenuId(null);
    setBackgroundSubOpen(false);
    setIsBoardColorPickerOpen(false);
    setIsWallpaperGalleryOpen(false);
  };

  const handleBoardColorPick = (boardId, hex) => {
    if (!hex) return;
    const value = hex.startsWith('#') ? hex : `#${hex}`;
    changeBoardBackground({
      board_id: boardId,
      background_type: 'color',
      color: value,
      cb: closeBoardMenus,
    });
  };

  const handleBoardWallpaperFile = (e) => {
    const file = e.target.files?.[0];
    const boardId = openMenuId;
    e.target.value = '';
    if (!file || boardId == null) return;
    changeBoardBackground({
      board_id: boardId,
      background_type: 'wallpaper',
      background_image: file,
      cb: closeBoardMenus,
    });
  };

  // Preset wallpapers are dummy placeholder URLs (no catalog endpoint exists
  // yet) — fetch the image client-side and upload it through the same file
  // flow as a manual upload so the backend always receives a real file.
  const handleWallpaperPresetSelect = async (boardId, preset) => {
    setUploadingWallpaperPresetId(preset.id);
    try {
      const response = await fetch(preset.url);
      const blob = await response.blob();
      const file = new File([blob], `${preset.id}.jpg`, { type: blob.type || 'image/jpeg' });
      changeBoardBackground({
        board_id: boardId,
        background_type: 'wallpaper',
        background_image: file,
        cb: closeBoardMenus,
      });
    } catch {
      notify('Failed to load preset wallpaper. Please try again.', 'error');
    } finally {
      setUploadingWallpaperPresetId(null);
    }
  };

  // "Remove background" resets to the app's default board background color
  // rather than calling a dedicated remove endpoint — the backend only
  // exposes change_background, so removal is just setting it back to this
  // fixed color per API contract. The board page renders this color as the
  // default wallpaper.
  const handleRemoveBoardBackground = (boardId) => {
    changeBoardBackground({
      board_id: boardId,
      background_type: 'color',
      color: REMOVED_BOARD_BACKGROUND_COLOR,
      cb: closeBoardMenus,
    });
  };

  const handleRenameWorkspace = (workspaceId) => {
    const workspace = workspacesData.find((w) => w.id === workspaceId);
    if (workspace) {
      setSelectedWorkspaceForRename(workspace);
      setShowRenameWorkspaceModal(true);
      setOpenWorkspaceMenuId(null);
    }
  };

  const handleSaveRenameWorkspace = (workspaceId, newName) => {
    renameWorkspace({
      workspace_id: workspaceId,
      workspace_name: newName,
      cb: () => {
        setShowRenameWorkspaceModal(false);
        setSelectedWorkspaceForRename(null);
      },
    });
  };

  const handleAddToDashboard = (workspaceId) => {
    setOpenWorkspaceMenuId(null);
    if (isDashboardView && currentDashboard) {
      addWorkspaceToDashboard({
        dashboard_id: currentDashboard.dashboard_id,
        workspace_id: workspaceId,
      });
      return;
    }
    // Outside a specific dashboard's view there is no implicit target
    // dashboard, so let the user pick which dashboard(s) to add this
    // workspace to.
    setWorkspaceForDashboardPicker(workspaceId);
    setDashboardPickerSearch('');
    setDashboardPickerFilterChip(false);
    setShowAddToDashboardModal(true);
    listAllDashboards();
  };

  const handleRemoveFromDashboard = (workspaceId) => {
    setOpenWorkspaceMenuId(null);
    if (!isDashboardView || !currentDashboard) return;
    removeWorkspaceFromDashboard({
      dashboard_id: currentDashboard.dashboard_id,
      workspace_id: workspaceId,
    });
  };

  const handleDashboardPickerToggle = async (dashboardId, nextOn) => {
    if (workspaceForDashboardPicker == null) return;
    const idKey = String(dashboardId);
    setPendingDashboardPickerToggleId(idKey);
    try {
      if (nextOn) {
        await addWorkspaceToDashboard({ dashboard_id: dashboardId, workspace_id: workspaceForDashboardPicker });
      } else {
        await removeWorkspaceFromDashboard({ dashboard_id: dashboardId, workspace_id: workspaceForDashboardPicker });
      }
    } finally {
      setPendingDashboardPickerToggleId(null);
    }
  };

  // All boards of the picked workspace, flagged by whether this dashboard shows them.
  const boardPickerRows = useMemo(() => {
    if (workspaceForBoardPicker == null) return [];
    const full = (Array.isArray(apiWorkspaces) ? apiWorkspaces : []).find(
      (w) => String(w.workspace_id) === String(workspaceForBoardPicker)
    );
    const shown = workspacesData.find((w) => String(w.id) === String(workspaceForBoardPicker));
    const shownIds = new Set((shown?.boards ?? []).map((b) => String(b.id)));
    return (full?.boards ?? []).map((b) => ({
      id: b.board_id,
      name: b.board_name ?? 'Board',
      addedToDashboard: shownIds.has(String(b.board_id)),
    }));
  }, [workspaceForBoardPicker, apiWorkspaces, workspacesData]);

  const handleOpenBoardPicker = (workspaceId) => {
    setOpenWorkspaceMenuId(null);
    setWorkspaceForBoardPicker(workspaceId);
    setBoardPickerSearch('');
    setBoardPickerFilterChip(false);
  };

  const handleBoardPickerToggle = async (boardId, nextOn) => {
    if (!currentDashboard || workspaceForBoardPicker == null) return;
    setPendingBoardPickerToggleId(String(boardId));
    const payload = {
      dashboard_id: currentDashboard.dashboard_id,
      workspace_id: workspaceForBoardPicker,
      board_ids: [boardId],
    };
    try {
      if (nextOn) {
        await assignBoardsToDashboard(payload);
      } else {
        await unassignBoardsFromDashboard(payload);
      }
    } finally {
      setPendingBoardPickerToggleId(null);
    }
  };

  const handleRemoveBoardFromDashboard = (workspaceId, boardId) => {
    closeBoardMenus();
    if (!currentDashboard) return;
    unassignBoardsFromDashboard({
      dashboard_id: currentDashboard.dashboard_id,
      workspace_id: workspaceId,
      board_ids: [boardId],
    });
  };

  const handleDashboardPickerAddClick = () => {
    setShowAddToDashboardModal(false);
    setShowCreateDashboardModal(true);
  };

  const handleCreateDashboardForWorkspace = (data) => {
    createDashboard({
      dashboard_name: data.name,
      cb: (newId) => {
        setShowCreateDashboardModal(false);
        if (newId != null && workspaceForDashboardPicker != null) {
          addWorkspaceToDashboard({ dashboard_id: newId, workspace_id: workspaceForDashboardPicker });
        }
        setShowAddToDashboardModal(true);
      },
    });
  };

  const handleArchiveWorkspace = (workspaceId) => {
    setOpenWorkspaceMenuId(null);
    const workspace = workspacesData.find((w) => w.id === workspaceId);
    setSelectedWorkspaceForArchive(workspace ?? { id: workspaceId });
    setShowArchiveWorkspaceModal(true);
  };

  const handleConfirmArchiveWorkspace = () => {
    if (!selectedWorkspaceForArchive) return;
    archiveWorkspace({
      workspace_id: selectedWorkspaceForArchive.id,
      cb: () => {
        setExpandedWorkspaceIds((prev) => {
          const next = new Set(prev);
          next.delete(selectedWorkspaceForArchive.id);
          return next;
        });
        setShowArchiveWorkspaceModal(false);
        setSelectedWorkspaceForArchive(null);
      },
    });
  };

  const handleBoardMenu = (boardId, e) => {
    e.stopPropagation();
    setOpenMenuId((prev) => {
      const next = prev === boardId ? null : boardId;
      if (next !== prev) {
        setBackgroundSubOpen(false);
        setIsBoardColorPickerOpen(false);
        setIsWallpaperGalleryOpen(false);
      }
      return next;
    });
  };

  const handleRenameBoard = (boardId) => {
    // Find the board to rename
    let foundBoard = null;
    for (const workspace of workspacesData) {
      const board = workspace.boards.find((b) => b.id === boardId);
      if (board) {
        foundBoard = { ...board, workspaceId: workspace.id };
        break;
      }
    }

    if (foundBoard) {
      setSelectedBoardForRename(foundBoard);
      setShowRenameModal(true);
      setOpenMenuId(null);
    }
  };

  const handleSaveRename = (boardId, newName) => {
    renameBoard({
      board_id: boardId,
      board_name: newName,
      cb: () => {
        setShowRenameModal(false);
        setSelectedBoardForRename(null);
      },
    });
  };

  const handleEditWorkflows = (boardId) => {
    setOpenMenuId(null);
    navigate(`/edit-workflow?boardId=${boardId}`);
  };

  const handleArchiveBoard = (board) => {
    setOpenMenuId(null);
    setSelectedBoardForArchive(board);
    setShowArchiveBoardModal(true);
  };

  const handleConfirmArchiveBoard = () => {
    if (!selectedBoardForArchive) return;
    archiveBoard({
      board_id: selectedBoardForArchive.id,
      cb: () => {
        setShowArchiveBoardModal(false);
        setSelectedBoardForArchive(null);
      },
    });
  };

  const openDashboardWorkspaceModal = () => {
    setDashboardItemsModalType('workspace');
    setDashboardModalSearch('');
    setDashboardModalFilterChip(true);
    setShowDashboardItemsModal(true);
  };

  const handleDashboardModalToggle = async (itemId, nextOn) => {
    if (!currentDashboard) return;
    const dashboard_id = currentDashboard.dashboard_id;
    const idKey = String(itemId);
    setPendingDashboardToggleId(idKey);
    try {
      if (dashboardItemsModalType === 'workspace') {
        if (nextOn) {
          await addWorkspaceToDashboard({ dashboard_id, workspace_id: itemId });
        } else {
          await removeWorkspaceFromDashboard({ dashboard_id, workspace_id: itemId });
        }
      } else if (nextOn) {
        await addWidgetToDashboard({ dashboard_id, widget_id: itemId });
      } else {
        await removeWidgetFromDashboard({ dashboard_id, widget_id: itemId });
      }
    } finally {
      setPendingDashboardToggleId(null);
    }
  };

  const handleDashboardModalAddClick = () => {
    if (dashboardItemsModalType === 'workspace') {
      setShowDashboardItemsModal(false);
      setShowNewWorkspaceModal(true);
      return;
    }
    // TODO: open create widget flow when available
  };

  const dashboardNotFound = isDashboardView && !dashboardsLoading && !currentDashboard;

  const headerActions = (canCreateWorkspace || canDeleteWorkspace) ? (
    <div className="workspaces-header-actions">
      {canCreateWorkspace && (
        <button
          type="button"
          className="workspaces-btn workspaces-btn-add"
          onClick={handleAddWorkspace}
          aria-label="Add workspace"
          title="Add new workspace"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      )}
      {canDeleteWorkspace && (
        <>
          <button
            type="button"
            className="workspaces-btn workspaces-btn-delete"
            onClick={handleDeleteWorkspace}
            aria-label="Deleted workspaces"
            data-tooltip-id="workspaces-delete-btn-tooltip"
            data-tooltip-content="Deleted workspaces"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path
                d="M2 4H14M6 4V3C6 2.44772 6.44772 2 7 2H9C9.55228 2 10 2.44772 10 3V4M13 4V13C13 13.5523 12.5523 14 12 14H4C3.44772 14 3 13.5523 3 13V4H13Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <Tooltip id="workspaces-delete-btn-tooltip" place="top" className="workspaces-delete-tooltip" />
        </>
      )}
    </div>
  ) : null;

  const workspacesListSection = (
    <div
      className={isDashboardView ? 'workspaces-list workspaces-list--in-dashboard' : 'workspaces-list'}
    >
      {dashboardNotFound ? (
        <div className="workspaces-empty-state">
          <h3 className="workspaces-empty-title">Dashboard not found</h3>
          <p className="workspaces-empty-message">This dashboard may have been removed or you may not have access.</p>
        </div>
      ) : listLoading ? (
        <div className="workspaces-empty-state">
          <div className="spinner-border text-primary" role="status" style={{ width: '3rem', height: '3rem' }}>
            <span className="visually-hidden">Loading workspaces...</span>
          </div>
          <p className="mt-3">Loading workspaces...</p>
        </div>
      ) : filteredWorkspaces.length === 0 ? (
        <div className="workspaces-empty-state">
          <div className="workspaces-empty-icon">
            <img src={GroupIcon} alt="No workspaces" />
          </div>
          <h3 className="workspaces-empty-title">No workspaces found</h3>
          <p className="workspaces-empty-message">
            {filterValue
              ? 'Try adjusting your filter to see more results.'
              : isDashboardView
                ? 'No workspaces have been added to this dashboard yet.'
                : 'Get started by creating your first workspace.'}
          </p>
          {!filterValue && canCreateWorkspace && (
            <button type="button" className="workspaces-empty-btn" onClick={handleAddWorkspace}>
              Create Workspace
            </button>
          )}
        </div>
      ) : (
        <DragDropContext onDragEnd={handleWorkspaceDragEnd}>
          <Droppable droppableId="workspaces-list" type="workspace">
            {(workspacesDroppableProvided) => (
              <div
                className="workspaces-list-droppable"
                ref={workspacesDroppableProvided.innerRef}
                {...workspacesDroppableProvided.droppableProps}
              >
                {filteredWorkspaces.map((workspace, workspaceIndex) => {
          const hasOpenBoardMenu = workspace.boards?.some((b) => b.id === openMenuId);
          return (
          <Draggable key={workspace.id} draggableId={String(workspace.id)} index={workspaceIndex}>
            {(workspaceDraggableProvided, workspaceDraggableSnapshot) => (
          <div
            ref={workspaceDraggableProvided.innerRef}
            {...workspaceDraggableProvided.draggableProps}
            id={`workspace-row-${workspace.id}`}
            className={`workspace-card ${expandedWorkspaceIds.has(workspace.id) ? 'expanded' : ''} ${workspace.boards?.length === 0 ? 'no-boards' : ''} ${openWorkspaceMenuId === workspace.id || hasOpenBoardMenu ? 'menu-open' : ''} ${workspaceDraggableSnapshot.isDragging ? 'dragging' : ''}`}
            onClick={() => handleWorkspaceClick(workspace)}
          >
            <div className="workspace-card-header">
              <div className="workspace-card-title">
                <button
                  type="button"
                  className="workspace-move-btn"
                  aria-label="Drag to reorder workspace"
                  onClick={(e) => e.stopPropagation()}
                  {...workspaceDraggableProvided.dragHandleProps}
                >
                  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M7 5L10 2L13 5M13 15L10 18L7 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <div className="workspace-icon-wrapper">
                  <WorkspaceBarChartIcon className="workspace-icon" />
                </div>
                <h2 className="workspace-name">{workspace.name}</h2>
                {workspace.boards?.length > 0 && (
                  <span className="workspace-board-count-badge">
                    {workspace.boards.length} {workspace.boards.length === 1 ? 'board' : 'boards'}
                  </span>
                )}
              </div>
              {/* On a dashboard the menu stays available with zero boards shown, so boards can be re-added. */}
              {(isDashboardView || workspace.boards?.length > 0) && (canAddBoard || canManageWorkspaceMenu || isDashboardView) && (
                <div className="workspace-card-actions">
                  {canAddBoard && (
                  <button
                    type="button"
                    className="workspace-action-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAddBoard(workspace.id);
                    }}
                    aria-label="Add board"
                    title="Add board"
                  >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="M8 3V13M3 8H13"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                  )}
                  {(canManageWorkspaceMenu || isDashboardView) && (
                  <div className="workspace-menu-wrapper" ref={openWorkspaceMenuId === workspace.id ? workspaceMenuRef : null}>
                    <button
                      type="button"
                      className="workspace-action-btn"
                      onClick={(e) => handleWorkspaceMenu(workspace.id, e)}
                      aria-label="More options"
                      title="More options"
                    >
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <circle cx="8" cy="4" r="1.5" fill="currentColor" />
                        <circle cx="8" cy="8" r="1.5" fill="currentColor" />
                        <circle cx="8" cy="12" r="1.5" fill="currentColor" />
                      </svg>
                    </button>
                    {openWorkspaceMenuId === workspace.id && (
                      <div className="workspace-context-menu">
                        {canRenameWorkspace && (
                        <button
                          type="button"
                          className="workspace-context-menu-item"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRenameWorkspace(workspace.id);
                          }}
                        >
                          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path
                              d="M11.3333 2.00001C11.5084 1.82497 11.7163 1.68606 11.9455 1.59127C12.1748 1.49648 12.4209 1.44775 12.6667 1.44775C12.9124 1.44775 13.1585 1.49648 13.3878 1.59127C13.617 1.68606 13.8249 1.82497 14 2.00001C14.175 2.17505 14.3139 2.38297 14.4087 2.61224C14.5035 2.8415 14.5522 3.08755 14.5522 3.33334C14.5522 3.57913 14.5035 3.82518 14.4087 4.05445C14.3139 4.28371 14.175 4.49164 14 4.66667L5.00001 13.6667L1.33334 14.6667L2.33334 11L11.3333 2.00001Z"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>Rename</span>
                        </button>
                        )}
                        {isDashboardView && currentDashboard && (
                          <>
                            {workspaceIdsOnCurrentDashboard.has(String(workspace.id)) && (
                              <button
                                type="button"
                                className="workspace-context-menu-item"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenBoardPicker(workspace.id);
                                }}
                              >
                                <FiLayers size={16} aria-hidden />
                                <span>Manage boards</span>
                              </button>
                            )}
                            {!workspaceIdsOnCurrentDashboard.has(String(workspace.id)) ? (
                              <button
                                type="button"
                                className="workspace-context-menu-item"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAddToDashboard(workspace.id);
                                }}
                              >
                                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <path
                                    d="M2 2H6V6H2V2Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                  <path
                                    d="M10 2H14V6H10V2Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                  <path
                                    d="M2 10H6V14H2V10Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                  <path
                                    d="M10 10H14V14H10V10Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                                <span>Add to Dashboard</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="workspace-context-menu-item"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveFromDashboard(workspace.id);
                                }}
                              >
                                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <path
                                    d="M2 4H14M6 4V3C6 2.44772 6.44772 2 7 2H9C9.55228 2 10 2.44772 10 3V4M12.6667 4L12 13.3333C12 13.687 11.8595 14.0261 11.6095 14.2762C11.3594 14.5262 11.0203 14.6667 10.6667 14.6667H5.33334C4.97971 14.6667 4.64057 14.5262 4.39052 14.2762C4.14048 14.0261 4 13.687 4 13.3333L3.33334 4"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                  <path
                                    d="M6.66667 7.33334V11.3333M9.33333 7.33334V11.3333"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                                <span>Remove</span>
                              </button>
                            )}
                          </>
                        )}
                        {!isDashboardView && (
                          <button
                            type="button"
                            className="workspace-context-menu-item"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAddToDashboard(workspace.id);
                            }}
                          >
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <path
                                d="M2 2H6V6H2V2Z"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                              <path
                                d="M10 2H14V6H10V2Z"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                              <path
                                d="M2 10H6V14H2V10Z"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                              <path
                                d="M10 10H14V14H10V10Z"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span>Add to Dashboard</span>
                          </button>
                        )}
                        {canArchiveWorkspace && (
                        <button
                          type="button"
                          className="workspace-context-menu-item"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleArchiveWorkspace(workspace.id);
                          }}
                        >
                          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path
                              d="M2 4H14M6 4V3C6 2.44772 6.44772 2 7 2H9C9.55228 2 10 2.44772 10 3V4M13 4V13C13 13.5523 12.5523 14 12 14H4C3.44772 14 3 13.5523 3 13V4H13Z"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M8 8V12M8 8L6 10M8 8L10 10"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>Archive</span>
                        </button>
                        )}
                      </div>
                    )}
                  </div>
                  )}
                </div>
              )}
            </div>

            {expandedWorkspaceIds.has(workspace.id) && workspace.boards?.length > 0 && (
                <div className="workspace-boards">
                {workspace.boards.map((board) => {
                  const boardMenuBackground = normalizeDashboardBackground(board.background);
                  return (
                  <div
                    key={board.id}
                    className={`board-card ${(canManageBoardMenu || isDashboardView) && openMenuId === board.id ? 'menu-open' : ''}`}
                    onClick={() => {
                      setIsNavigating(true);
                      navigate(`/kanban-board/${board.id}`);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <div className="board-card-header">
                      {canManageBoardMenu || isDashboardView ? (
                        <div className="board-menu-wrapper" ref={openMenuId === board.id ? menuRef : null}>
                          <button
                            type="button"
                            className="board-menu-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleBoardMenu(board.id, e);
                            }}
                            aria-label="Board options"
                            title="Board options"
                          >
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <circle cx="8" cy="4" r="1.5" fill="currentColor" />
                              <circle cx="8" cy="8" r="1.5" fill="currentColor" />
                              <circle cx="8" cy="12" r="1.5" fill="currentColor" />
                            </svg>
                          </button>
                          {openMenuId === board.id && (
                            <div className="board-context-menu">
                              {canRenameBoard && (
                              <button
                                type="button"
                                className="board-context-menu-item"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRenameBoard(board.id);
                                }}
                              >
                                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <path
                                    d="M11.3333 2.00001C11.5084 1.82497 11.7163 1.68606 11.9455 1.59127C12.1748 1.49648 12.4209 1.44775 12.6667 1.44775C12.9124 1.44775 13.1585 1.49648 13.3878 1.59127C13.617 1.68606 13.8249 1.82497 14 2.00001C14.175 2.17505 14.3139 2.38297 14.4087 2.61224C14.5035 2.8415 14.5522 3.08755 14.5522 3.33334C14.5522 3.57913 14.5035 3.82518 14.4087 4.05445C14.3139 4.28371 14.175 4.49164 14 4.66667L5.00001 13.6667L1.33334 14.6667L2.33334 11L11.3333 2.00001Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                                <span>Rename</span>
                              </button>
                              )}
                              {canUpdateBoardBackground && (
                              <div className="board-context-menu-item--sub">
                                <button
                                  type="button"
                                  className="board-context-menu-item"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setBackgroundSubOpen((s) => !s);
                                  }}
                                >
                                  <FiImage size={16} aria-hidden />
                                  <span>Background</span>
                                  <FiChevronRight size={14} className="kanban-dashboard-actions-chevron" aria-hidden />
                                </button>
                                {backgroundSubOpen && (
                                  <ul
                                    className="kanban-dashboard-actions-submenu"
                                    role="menu"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <li role="none">
                                      <div className="kanban-dashboard-actions-menu-item kanban-dashboard-actions-menu-item--color">
                                        <button
                                          type="button"
                                          role="menuitem"
                                          className="kanban-dashboard-actions-menu-item kanban-dashboard-actions-menu-item--color-trigger"
                                          aria-haspopup="dialog"
                                          aria-expanded={isBoardColorPickerOpen}
                                          aria-controls="board-bg-color-picker"
                                          onClick={() => setIsBoardColorPickerOpen(true)}
                                        >
                                          <span>Color</span>
                                          <span
                                            className={`kanban-dashboard-actions-color-swatch ${boardMenuBackground?.type === 'wallpaper' ? 'kanban-dashboard-actions-color-swatch--wallpaper' : ''}`}
                                            style={
                                              boardMenuBackground?.type === 'wallpaper'
                                                ? { backgroundImage: `url(${boardMenuBackground.url})` }
                                                : {
                                                  backgroundColor:
                                                    boardMenuBackground?.type === 'color'
                                                      ? normalizeHexColor(boardMenuBackground.color)
                                                      : DEFAULT_PICKER_COLOR,
                                                }
                                            }
                                            aria-hidden
                                          />
                                        </button>
                                        {isBoardColorPickerOpen && (
                                          <SedresColorPicker
                                            popoverRef={boardColorPickerRef}
                                            popoverId="board-bg-color-picker"
                                            initialHex={
                                              boardMenuBackground?.type === 'color' && boardMenuBackground.color
                                                ? normalizeHexColor(boardMenuBackground.color)
                                                : DEFAULT_PICKER_COLOR
                                            }
                                            onApply={(hex) => handleBoardColorPick(board.id, hex)}
                                            onCancel={() => setIsBoardColorPickerOpen(false)}
                                            ariaLabel="Pick board background color"
                                            hexInputId="boardBgColorHex"
                                          />
                                        )}
                                      </div>
                                    </li>
                                    <li role="none">
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="kanban-dashboard-actions-menu-item kanban-dashboard-actions-menu-item--wallpaper-row"
                                        onClick={() => boardWallpaperInputRef.current?.click()}
                                      >
                                        <span>Upload wallpaper</span>
                                        {boardMenuBackground?.type === 'wallpaper' && (
                                          <span
                                            className="kanban-dashboard-actions-wallpaper-thumb"
                                            style={{ backgroundImage: `url(${boardMenuBackground.url})` }}
                                            title={boardMenuBackground.fileName ?? undefined}
                                            aria-hidden
                                          />
                                        )}
                                      </button>
                                    </li>
                                    <li role="none" className="workspace-wallpaper-gallery-item">
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="kanban-dashboard-actions-menu-item kanban-dashboard-actions-menu-item--with-chevron"
                                        aria-expanded={isWallpaperGalleryOpen}
                                        onClick={() => setIsWallpaperGalleryOpen((s) => !s)}
                                      >
                                        <span>Preset wallpapers</span>
                                        <FiChevronRight size={14} className="kanban-dashboard-actions-chevron" aria-hidden />
                                      </button>
                                      {isWallpaperGalleryOpen && (
                                        <div className="workspace-wallpaper-gallery" role="menu">
                                          {DUMMY_WALLPAPERS.map((preset) => (
                                            <button
                                              key={preset.id}
                                              type="button"
                                              className="workspace-wallpaper-gallery-thumb"
                                              style={{ backgroundImage: `url(${preset.url})` }}
                                              disabled={uploadingWallpaperPresetId != null}
                                              aria-label={`Use preset wallpaper ${preset.id}`}
                                              onClick={() => handleWallpaperPresetSelect(board.id, preset)}
                                            >
                                              {uploadingWallpaperPresetId === preset.id && (
                                                <span className="workspace-wallpaper-gallery-thumb__spinner" aria-hidden />
                                              )}
                                            </button>
                                          ))}
                                        </div>
                                      )}
                                    </li>
                                    <li role="none">
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="kanban-dashboard-actions-menu-item kanban-dashboard-actions-menu-item--danger"
                                        onClick={() => handleRemoveBoardBackground(board.id)}
                                      >
                                        <span>Remove background</span>
                                      </button>
                                    </li>
                                  </ul>
                                )}
                              </div>
                              )}
                              {canEditWorkflows && (
                              <button
                                type="button"
                                className="board-context-menu-item"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditWorkflows(board.id);
                                }}
                              >
                                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <path
                                    d="M2 2H6V6H2V2Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                  <path
                                    d="M10 2H14V6H10V2Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                  <path
                                    d="M2 10H6V14H2V10Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                  <path
                                    d="M10 10H14V14H10V10Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                                <span>Edit Workflows</span>
                              </button>
                              )}
                              {isDashboardView && currentDashboard && (
                              <button
                                type="button"
                                className="board-context-menu-item"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveBoardFromDashboard(workspace.id, board.id);
                                }}
                              >
                                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <path
                                    d="M12 4L4 12M4 4L12 12"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                                <span>Remove from dashboard</span>
                              </button>
                              )}
                              {canArchiveBoard && (
                              <button
                                type="button"
                                className="board-context-menu-item"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleArchiveBoard(board);
                                }}
                              >
                                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <path
                                    d="M2.66667 4H13.3333M6.66667 7.33334V11.3333M9.33333 7.33334V11.3333M3.33334 4L4 13.3333C4 13.687 4.14048 14.0261 4.39052 14.2762C4.64057 14.5262 4.97971 14.6667 5.33334 14.6667H10.6667C11.0203 14.6667 11.3594 14.5262 11.6095 14.2762C11.8595 14.0261 12 13.687 12 13.3333L12.6667 4M6.66667 4V2.66667C6.66667 2.48986 6.73691 2.32029 6.86193 2.19526C6.98696 2.07024 7.15653 2 7.33334 2H8.66667C8.84348 2 9.01305 2.07024 9.13807 2.19526C9.2631 2.32029 9.33334 2.48986 9.33334 2.66667V4"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                                <span>Archive</span>
                              </button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                    <div className="board-card-content">
                      <h3
                        className="board-name"
                        data-tooltip-id={`board-name-${board.id}`}
                        data-tooltip-content={board.name}
                      >
                        {board.name}
                      </h3>
                      <Tooltip id={`board-name-${board.id}`} place="top" />

                      <div className="board-counts-row">
                        {/* <div
                          className="board-count"
                          data-tooltip-id={`board-count-${board.id}`}
                          data-tooltip-content={`Card Count: ${board.count.toLocaleString()} cards`}
                        >
                          <img src={ClockIcon} alt="Clock" className="board-clock-icon" />
                          <span className="board-count-number">{(board.count ?? 0).toLocaleString()}</span>
                        </div>
                        <Tooltip id={`board-count-${board.id}`} place="top" /> */}

                        <div
                          className="board-id-count"
                          data-tooltip-id={`board-id-${board.id}`}
                          data-tooltip-content={`Board ID: ${board.id}`}
                        >
                          <FiLayers className="board-id-icon" />
                          <span className="board-id-number">{board.id}</span>
                        </div>
                        <Tooltip id={`board-id-${board.id}`} place="top" />
                      </div>
                    </div>
                  </div>
                  );
                })}
                </div>
            )}
          </div>
                )}
              </Draggable>
          );
                })}
                {workspacesDroppableProvided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      )}
      <input
        ref={boardWallpaperInputRef}
        type="file"
        accept="image/*"
        className="kanban-dashboard-wallpaper-input"
        aria-hidden
        tabIndex={-1}
        onChange={handleBoardWallpaperFile}
      />
    </div>
  );

  return (
    <div className={`workspaces-container ${isDashboardView ? 'workspaces-container--dashboard' : ''}`}>
      {/* Loading Overlay */}
      {isNavigating && (
        <div className="page-loader-overlay">
          <div className="page-loader-content">
            <div className="spinner-border text-primary" role="status" style={{ width: '3rem', height: '3rem' }}>
              <span className="visually-hidden">Loading...</span>
            </div>
            <p className="mt-3">Loading board...</p>
          </div>
        </div>
      )}
      {!isDashboardView ? (
        <>
          {/* Header Section */}
          <div className="workspaces-header">
            <div className="workspaces-header-left">
              <h1 className="workspaces-title">My workspaces</h1>
              {headerActions}
            </div>
            <div className="workspaces-header-right">
              <div className="workspaces-filter">
                <img src={filterIcon} alt="Filter" className="workspaces-filter-icon" />
                <input
                  type="text"
                  placeholder="Filter workspaces..."
                  value={filterValue}
                  onChange={(e) => setFilterValue(e.target.value)}
                  className="workspaces-filter-input"
                />
                {filterValue && (
                  <button
                    type="button"
                    className="workspaces-filter-clear-btn"
                    onClick={() => setFilterValue('')}
                    aria-label="Clear filter"
                    title="Clear filter"
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="M10.5 3.5L3.5 10.5M3.5 3.5L10.5 10.5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                )}
                <button type="button" className="workspaces-filter-list-btn" aria-label="List view" title="List view">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path
                      d="M2 4H14M2 8H14M2 12H14"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>
            </div>
          </div>
          {workspacesListSection}
        </>
      ) : (
        <>
          <div className="workspaces-dashboard-toolbar">
            <button type="button" className="workspaces-dashboard-toolbar-link" onClick={openDashboardWorkspaceModal}>
              Add Workspace
            </button>
            {/* <span className="workspaces-dashboard-toolbar-sep">/</span>
            <button type="button" className="workspaces-dashboard-toolbar-link" onClick={openDashboardWidgetModal}>
              Add Widget
            </button> */}
          </div>
          <div className="workspaces-dashboard-canvas">
            <div className="workspaces-dashboard-inner">
              {workspacesListSection}
            </div>
          </div>
        </>
      )}

      {/* New Workspace Modal */}
      <NewWorkspaceModal
        show={showNewWorkspaceModal}
        onClose={() => setShowNewWorkspaceModal(false)}
        onSave={handleSaveWorkspace}
        isSaving={addEditLoader}
      />

      {/* Add Board Modal */}
      <AddBoardModal
        show={showAddBoardModal}
        onClose={() => {
          setShowAddBoardModal(false);
          setSelectedWorkspaceForBoard(null);
        }}
        onSave={handleSaveBoard}
        workspaceId={selectedWorkspaceForBoard}
        isSaving={addEditLoader}
      />

      {/* Archived Workspaces Modal */}
      <ArchivedWorkspacesModal
        show={showArchivedWorkspacesModal}
        onClose={() => setShowArchivedWorkspacesModal(false)}
      />

      {/* Rename Board Modal */}
      {selectedBoardForRename && (
        <RenameBoardModal
          show={showRenameModal}
          onClose={() => {
            setShowRenameModal(false);
            setSelectedBoardForRename(null);
          }}
          onSave={(newName) => handleSaveRename(selectedBoardForRename.id, newName)}
          currentName={selectedBoardForRename.name}
          isSaving={addEditLoader}
        />
      )}

      {/* Rename Workspace Modal */}
      {selectedWorkspaceForRename && (
        <RenameWorkspaceModal
          show={showRenameWorkspaceModal}
          onClose={() => {
            setShowRenameWorkspaceModal(false);
            setSelectedWorkspaceForRename(null);
          }}
          onSave={(newName) => handleSaveRenameWorkspace(selectedWorkspaceForRename.id, newName)}
          currentName={selectedWorkspaceForRename.name}
          isSaving={addEditLoader}
        />
      )}

      {isDashboardView && (
        <DashboardAddItemsModal
          show={showDashboardItemsModal}
          onClose={() => setShowDashboardItemsModal(false)}
          title={
            dashboardItemsModalType === 'workspace'
              ? `Dashboard workspaces (${currentDashboard?.dashboard_name ?? 'Dashboard'})`
              : `Dashboard widgets (${currentDashboard?.dashboard_name ?? 'Dashboard'})`
          }
          columnLabel={dashboardItemsModalType === 'workspace' ? 'Workspace' : 'Widget'}
          rows={dashboardItemsModalType === 'workspace' ? dashboardWorkspaceModalRows : dashboardWidgetModalRows}
          loading={dashboardItemsModalType === 'workspace' ? workspacesLoading : widgetCatalogLoading}
          fetchError={
            dashboardItemsModalType === 'workspace'
              ? !workspacesLoading && workspacesErrorMessage
                ? workspacesErrorMessage
                : null
              : widgetCatalogError
          }
          onRetry={
            dashboardItemsModalType === 'workspace'
              ? () => listAllWorkspaces()
              : () => setWidgetCatalogRetryKey((k) => k + 1)
          }
          searchText={dashboardModalSearch}
          onSearchChange={setDashboardModalSearch}
          filterChipActive={dashboardModalFilterChip}
          onFilterChipRemove={() => setDashboardModalFilterChip(false)}
          onFilterToolbarClick={() => {
            if (!dashboardModalFilterChip) setDashboardModalFilterChip(true);
          }}
          pendingToggleId={pendingDashboardToggleId}
          onToggle={handleDashboardModalToggle}
          onAddClick={handleDashboardModalAddClick}
          addButtonLabel={dashboardItemsModalType === 'workspace' ? 'Create workspace' : 'Add widget'}
        />
      )}

      {isDashboardView && (
        <DashboardAddItemsModal
          show={workspaceForBoardPicker != null}
          onClose={() => setWorkspaceForBoardPicker(null)}
          title={`Dashboard boards (${
            workspacesData.find((w) => String(w.id) === String(workspaceForBoardPicker))?.name ?? 'Workspace'
          })`}
          columnLabel="Board"
          rows={boardPickerRows}
          loading={workspacesLoading}
          searchText={boardPickerSearch}
          onSearchChange={setBoardPickerSearch}
          filterChipActive={boardPickerFilterChip}
          onFilterChipRemove={() => setBoardPickerFilterChip(false)}
          onFilterToolbarClick={() => {
            if (!boardPickerFilterChip) setBoardPickerFilterChip(true);
          }}
          pendingToggleId={pendingBoardPickerToggleId}
          onToggle={handleBoardPickerToggle}
        />
      )}

      {!isDashboardView && (
        <DashboardAddItemsModal
          show={showAddToDashboardModal}
          onClose={() => {
            setShowAddToDashboardModal(false);
            setWorkspaceForDashboardPicker(null);
          }}
          title="Add to Dashboard"
          columnLabel="Dashboard"
          rows={dashboardPickerRows}
          loading={dashboardsLoading}
          searchText={dashboardPickerSearch}
          onSearchChange={setDashboardPickerSearch}
          filterChipActive={dashboardPickerFilterChip}
          onFilterChipRemove={() => setDashboardPickerFilterChip(false)}
          onFilterToolbarClick={() => {
            if (!dashboardPickerFilterChip) setDashboardPickerFilterChip(true);
          }}
          pendingToggleId={pendingDashboardPickerToggleId}
          onToggle={handleDashboardPickerToggle}
          onAddClick={handleDashboardPickerAddClick}
          addButtonLabel="Create dashboard"
        />
      )}

      <AddDashboardModal
        show={showCreateDashboardModal}
        onClose={() => {
          setShowCreateDashboardModal(false);
          setShowAddToDashboardModal(true);
        }}
        onSave={handleCreateDashboardForWorkspace}
      />

      {showArchiveWorkspaceModal && (
        <DeleteConfirmationModal
          show={showArchiveWorkspaceModal}
          onCancel={() => {
            setShowArchiveWorkspaceModal(false);
            setSelectedWorkspaceForArchive(null);
          }}
          onConfirm={handleConfirmArchiveWorkspace}
          deleteText={`Are you sure you want to archive "${selectedWorkspaceForArchive?.name ?? 'this workspace'}"?`}
          isLoading={addEditLoader}
        />
      )}

      {showArchiveBoardModal && (
        <DeleteConfirmationModal
          show={showArchiveBoardModal}
          onCancel={() => {
            setShowArchiveBoardModal(false);
            setSelectedBoardForArchive(null);
          }}
          onConfirm={handleConfirmArchiveBoard}
          deleteText={`Are you sure you want to archive "${selectedBoardForArchive?.name ?? 'this board'}"?`}
          isLoading={addEditLoader}
        />
      )}
    </div>
  );
}

export default Workspaces;

