import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { FiArrowLeft, FiChevronDown, FiSlash, FiCheckCircle } from 'react-icons/fi';
import { Tooltip } from 'react-tooltip';
import { Dropdown } from 'react-bootstrap';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import '../../design/scss/EditWorkflows.scss';
import DeleteConfirmationModal from '../../components/DeleteConfirmationModal';
import CreateWorkflowModal from './CreateWorkflowModal';
import CopyWorkflowModal from './CopyWorkflowModal';
import CreateSwimlaneModal from './CreateSwimlaneModal';
import WorkflowBoard from './WorkflowBoard';
import useWorkflowStageReducer from '../../store/WorkflowStageReducer';
import {
  getColumnKey,
  buildCreateWorkflowColumnPayload,
  removeStage,
  normalizeWorkflowData,
  isWorkflowStageChildColumn,
  rgbToHex,
  sanitizeSwimlaneColorCode,
  getZoomCorrectedDragStyle,
} from './workflow.utils';

function isNodeInColumnZone(node, colStackKey) {
  if (!node || node.nodeType !== 1 || colStackKey == null) return false;
  let el = node;
  while (el) {
    if (el.getAttribute?.('data-col-stack-key') === colStackKey) return true;
    el = el.parentElement;
  }
  return false;
}

import useWorkFlowReducer from '../../store/WorkFlowReducer';
import useWorkSpaceReducer from '../../store/WorkSpaceReducer';
import useAlertReducer from '../../store/AlertReducer';
import usePermissions from '../../shared/hooks/usePermissions';
import { PERMISSION_MODULES, PERMISSION_ACTIONS } from '../../shared/constants/permissions';

const DEFAULT_WORKFLOWS = [
  {
    id: 1,
    name: 'Default Workflow',
    areaOrder: ['REQUESTED AREA', 'IN PROGRESS AREA', 'DONE AREA', 'READY TO ARCHIVE AREA'],
    areaMeta: {
      'REQUESTED AREA': { label: 'Requested', color: '#1976d2' },
      'IN PROGRESS AREA': { label: 'In Progress', color: '#fb8c00' },
      'DONE AREA': { label: 'Done', color: '#43a047' },
      'READY TO ARCHIVE AREA': { label: 'Ready to Archive', color: '#7b1fa2' },
    },
    swimlanes: [
      {
        id: 1,
        name: 'Default Swimlane',
        stages: [
          { id: 1, name: 'Requested', area: 'REQUESTED AREA', limit: 0, cardsPerRow: 1, row: 0, col: 0, colSpan: 1 },
          { id: 2, name: 'In Progress', area: 'IN PROGRESS AREA', limit: 0, cardsPerRow: 1, row: 0, col: 0, colSpan: 1 },
          { id: 3, name: 'Done', area: 'DONE AREA', limit: 0, cardsPerRow: 1, row: 0, col: 0, colSpan: 1 },
          { id: 4, name: 'Ready to Archive', area: 'READY TO ARCHIVE AREA', limit: 0, cardsPerRow: 1, row: 0, col: 0, colSpan: 1 },
        ],
      },
    ],
  },
];

function EditWorkflows() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    getWorkflowByBoard,
    renameWorkflow,
    deleteWorkflow,
    disableWorkflow,
    duplicateWorkflow,
    createWorkflow,
    createSwimlane,
    renameSwimlane,
    deleteSwimlane,
    updateSwimlaneColor,
    updateSwimlaneDescription,
    reorderSwimlanes,
    createWorkflowColumn,
    renameWorkflowColumn,
    updateWorkflowColumn,
    updateColumnDescription,
    removeWorkflowColumn,
    reorderWorkflows,
    workflows: apiWorkflows,
    isLoading,
  } = useWorkFlowReducer();

  const { error: showError } = useAlertReducer();

  const { missingStages, getMissingStages, restoreWorkflowStage } = useWorkflowStageReducer();

  const { workspaces, listAllWorkspaces } = useWorkSpaceReducer();

  const { hasPermission } = usePermissions();
  const canCreateWorkflow = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.CREATE_WORKFLOW });
  const canRenameWorkflow = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.RENAME_WORKFLOW });
  const canDeleteWorkflow = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.DELETE_WORKFLOW });
  const canDisableWorkflow = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.DISABLE_WORKFLOW });
  const canCreateSwimlane = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.CREATE_SWIMLANE });
  const canRenameSwimlane = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.RENAME_SWIMLANE });
  const canDeleteSwimlane = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.DELETE_SWIMLANE });
  const canUpdateSwimlaneColor = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.UPDATE_SWIMLANE_COLOR });
  const canAddColumns = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.ADD_COLUMNS });
  const canUpdateColumnColor = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.UPDATE_COLUMN_COLOR });
  const canDeleteColumn = hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_WORKFLOW, actionKey: PERMISSION_ACTIONS.DELETE_COLUMN });

  const [showCreateWorkflowModal, setShowCreateWorkflowModal] = useState(false);
  const [hoveredColumn, setHoveredColumn] = useState(null);
  const [editingWorkflowId, setEditingWorkflowId] = useState(null);
  const [editingWorkflowName, setEditingWorkflowName] = useState('');
  const [editingStageId, setEditingStageId] = useState(null);
  const [editingStageName, setEditingStageName] = useState('');
  const [workflows, setWorkflows] = useState(DEFAULT_WORKFLOWS);
  const [mutationTargets, setMutationTargets] = useState({});
  const [collapsedWorkflowIds, setCollapsedWorkflowIds] = useState({});
  const [createWorkflowSaving, setCreateWorkflowSaving] = useState(false);
  const [deleteModal, setDeleteModal] = useState(null);
  const [deleteModalLoading, setDeleteModalLoading] = useState(false);
  const [copyWorkflowTarget, setCopyWorkflowTarget] = useState(null);
  const [copyWorkflowSaving, setCopyWorkflowSaving] = useState(false);
  const [addSwimlaneTarget, setAddSwimlaneTarget] = useState(null);
  const [addSwimlaneSaving, setAddSwimlaneSaving] = useState(false);
  const mutationInflightRef = useRef(new Set());
  const boardId = searchParams.get('boardId');

  const clearMutationKey = useCallback((key) => {
    mutationInflightRef.current.delete(key);
    setMutationTargets((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const startMutation = useCallback((key, label = true) => {
    if (mutationInflightRef.current.has(key)) return false;
    mutationInflightRef.current.add(key);
    setMutationTargets((prev) => ({ ...prev, [key]: label }));
    return true;
  }, []);

  useEffect(() => {
    if (boardId) {
      getWorkflowByBoard({ boardId });
    }
  }, [searchParams, getWorkflowByBoard, boardId]);

  useEffect(() => {
    if (boardId && workspaces.length === 0) {
      listAllWorkspaces();
    }
  }, [boardId, workspaces.length, listAllWorkspaces]);

  const boardName = useMemo(() => {
    if (!boardId) return '';
    for (const ws of workspaces) {
      const match = ws.boards?.find((b) => String(b.board_id) === String(boardId));
      if (match) return match.board_name ?? '';
    }
    return '';
  }, [workspaces, boardId]);

  useEffect(() => {
    if (apiWorkflows === null) {
      return;
    }

    const normalizedWorkflows = normalizeWorkflowData(apiWorkflows);
    setWorkflows(normalizedWorkflows);
    setHoveredColumn(null);
  }, [apiWorkflows]);

  // Runs on load and after every refetch, so deleting or restoring a stage updates the list
  useEffect(() => {
    apiWorkflows?.forEach((workflow) => getMissingStages({ workflowId: workflow.id }));
  }, [apiWorkflows, getMissingStages]);

  useEffect(() => {
    const clearHover = () => {
      setHoveredColumn(null);
    };
    window.addEventListener('scroll', clearHover, true);
    return () => window.removeEventListener('scroll', clearHover, true);
  }, []);

  const handleStageBoxMouseEnter = (e, stageColumnKey) => {
    setHoveredColumn(stageColumnKey);
  };

  const handleStageBoxMouseLeave = (e, stageColumnKey, colStackKey) => {
    const rt = e.relatedTarget;
    if (isNodeInColumnZone(rt, colStackKey)) return;
    setHoveredColumn((prev) => (prev === stageColumnKey ? null : prev));
  };

  const runCreateWorkflowColumn = (workflowId, swimlaneId, stageId, action) => {
    const stageKey = getColumnKey(workflowId, swimlaneId, stageId);
    if (!startMutation(stageKey, 'adding-column')) return;
    setHoveredColumn(null);
    if (!boardId) {
      clearMutationKey(stageKey);
      showError('Open a board (boardId in URL) to add columns.');
      return;
    }
    const workflow = workflows.find((w) => w.id === workflowId || String(w.id) === String(workflowId));
    if (!workflow) {
      clearMutationKey(stageKey);
      return;
    }
    const swimlane = workflow.swimlanes.find(
      (sl) => sl.id === swimlaneId || String(sl.id) === String(swimlaneId)
    );
    if (!swimlane) {
      clearMutationKey(stageKey);
      return;
    }
    const built = buildCreateWorkflowColumnPayload(swimlane.stages, stageId, action);
    if (!built.ok) {
      clearMutationKey(stageKey);
      showError(built.message);
      return;
    }
    createWorkflowColumn({
      body: built.payload,
      cb: () => boardId && getWorkflowByBoard({ boardId, silent: true }),
      onSettled: () => clearMutationKey(stageKey),
    });
  };

  const handleAddColumnLeft = (workflowId, swimlaneId, stageId) =>
    runCreateWorkflowColumn(workflowId, swimlaneId, stageId, 'left');

  const handleAddColumnRight = (workflowId, swimlaneId, stageId) =>
    runCreateWorkflowColumn(workflowId, swimlaneId, stageId, 'right');

  const handleAddSubcolumn = (workflowId, swimlaneId, stageId) => {
    const workflow = workflows.find((w) => w.id === workflowId || String(w.id) === String(workflowId));
    const swimlane = workflow?.swimlanes.find(
      (sl) => sl.id === swimlaneId || String(sl.id) === String(swimlaneId)
    );
    const stage = swimlane?.stages.find((s) => s.id === stageId || String(s.id) === String(stageId));
    if (isWorkflowStageChildColumn(stage)) return;
    runCreateWorkflowColumn(workflowId, swimlaneId, stageId, 'subcolumn');
  };

  const handleStartEditWorkflow = (workflowId, currentName) => {
    setEditingWorkflowId(workflowId);
    setEditingWorkflowName(currentName);
  };

  const handleSaveWorkflowName = (workflowId) => {
    const trimmedName = editingWorkflowName.trim();
    if (trimmedName) {
      const wfKey = `wf:${workflowId}`;
      if (!startMutation(wfKey, 'rename')) {
        setEditingWorkflowId(null);
        setEditingWorkflowName('');
        return;
      }
      setWorkflows((prevWorkflows) =>
        prevWorkflows.map((workflow) =>
          workflow.id === workflowId ? { ...workflow, name: trimmedName } : workflow
        )
      );
      renameWorkflow({
        workflow_id: workflowId,
        workflow_name: trimmedName,
        cb: () => boardId && getWorkflowByBoard({ boardId, silent: true }),
        onSettled: () => clearMutationKey(wfKey),
      });
    }
    setEditingWorkflowId(null);
    setEditingWorkflowName('');
  };

  const handleCancelEditWorkflow = () => {
    setEditingWorkflowId(null);
    setEditingWorkflowName('');
  };

  const handleWorkflowNameKeyPress = (e, workflowId) => {
    if (e.key === 'Enter') {
      handleSaveWorkflowName(workflowId);
    } else if (e.key === 'Escape') {
      handleCancelEditWorkflow();
    }
  };

  const handleStartEditStage = (stageId, currentName) => {
    setEditingStageId(stageId);
    setEditingStageName(currentName);
  };

  const handleSaveStageNameChange = (workflowId, swimlaneId, stageId) => {
    const trimmed = editingStageName.trim();
    if (!trimmed) {
      setEditingStageId(null);
      setEditingStageName('');
      return;
    }

    const workflow = workflows.find((w) => w.id === workflowId || String(w.id) === String(workflowId));
    const swimlane = workflow?.swimlanes.find(
      (sl) => sl.id === swimlaneId || String(sl.id) === String(swimlaneId)
    );
    const stage = swimlane?.stages.find((s) => s.id === stageId || String(s.id) === String(stageId));
    const columnId = stage?.columnId;

    if (boardId && columnId != null && String(columnId) !== '') {
      const colKey = getColumnKey(workflowId, swimlaneId, stageId);
      if (startMutation(colKey, 'rename')) {
        renameWorkflowColumn({
          column_id: columnId,
          column_name: trimmed,
          cb: () => getWorkflowByBoard({ boardId, silent: true }),
          onSettled: () => clearMutationKey(colKey),
        });
      }
    } else {
      setWorkflows((prevWorkflows) =>
        prevWorkflows.map((w) => {
          if (w.id !== workflowId) return w;
          return {
            ...w,
            swimlanes: w.swimlanes.map((sl) => {
              if (sl.id !== swimlaneId) return sl;
              return {
                ...sl,
                stages: sl.stages.map((st) =>
                  st.id === stageId ? { ...st, name: trimmed } : st
                ),
              };
            }),
          };
        })
      );
    }

    setEditingStageId(null);
    setEditingStageName('');
  };

  const handleCancelEditStage = () => {
    setEditingStageId(null);
    setEditingStageName('');
  };

  const handleStageNameKeyPress = (e, workflowId, swimlaneId, stageId) => {
    if (e.key === 'Enter') {
      handleSaveStageNameChange(workflowId, swimlaneId, stageId);
    } else if (e.key === 'Escape') {
      handleCancelEditStage();
    }
  };

  const handleDeleteStage = (workflowId, swimlaneId, stageId) => {
    setDeleteModal({ type: 'stage', workflowId, swimlaneId, stageId });
  };

  const confirmDeleteStage = (workflowId, swimlaneId, stageId, onDone) => {
    const workflow = workflows.find((w) => w.id === workflowId || String(w.id) === String(workflowId));
    const swimlane = workflow?.swimlanes.find(
      (sl) => sl.id === swimlaneId || String(sl.id) === String(swimlaneId)
    );
    const stage = swimlane?.stages.find((s) => s.id === stageId || String(s.id) === String(stageId));
    const columnId = stage?.columnId;

    if (boardId && columnId != null && String(columnId) !== '') {
      const colKey = getColumnKey(workflowId, swimlaneId, stageId);
      if (!startMutation(colKey, 'deleting')) return onDone?.();
      removeWorkflowColumn({
        column_id: columnId,
        cb: () => getWorkflowByBoard({ boardId, silent: true }),
        onSettled: () => {
          clearMutationKey(colKey);
          onDone?.();
        },
      });
      return;
    }

    setWorkflows((prevWorkflows) =>
      prevWorkflows.map((w) => {
        if (w.id !== workflowId) return w;
        return {
          ...w,
          swimlanes: w.swimlanes.map((sl) => {
            if (sl.id !== swimlaneId) return sl;
            return {
              ...sl,
              stages: removeStage(sl.stages, stageId),
            };
          }),
        };
      })
    );
    onDone?.();
  };

  const handleStageLimitChange = (workflowId, swimlaneId, stageId, value) => {
    const num = Math.max(0, parseInt(value, 10) || 0);
    setWorkflows((prevWorkflows) =>
      prevWorkflows.map((workflow) => {
        if (workflow.id !== workflowId) return workflow;
        return {
          ...workflow,
          swimlanes: workflow.swimlanes.map((swimlane) => {
            if (swimlane.id !== swimlaneId) return swimlane;
            return {
              ...swimlane,
              stages: swimlane.stages.map((stage) =>
                stage.id === stageId ? { ...stage, limit: num } : stage
              ),
            };
          }),
        };
      })
    );
  };

  const handleStageCardsPerRowChange = (workflowId, swimlaneId, stageId, value) => {
    const num = Math.max(1, parseInt(value, 10) || 1);
    const workflow = workflows.find((w) => w.id === workflowId || String(w.id) === String(workflowId));
    const swimlane = workflow?.swimlanes.find(
      (sl) => sl.id === swimlaneId || String(sl.id) === String(swimlaneId)
    );
    const stage = swimlane?.stages.find((s) => s.id === stageId || String(s.id) === String(stageId));
    const columnId = stage?.columnId;

    const applyLocal = () =>
      setWorkflows((prevWorkflows) =>
        prevWorkflows.map((wf) => {
          if (wf.id !== workflowId) return wf;
          return {
            ...wf,
            swimlanes: wf.swimlanes.map((sl) => {
              if (sl.id !== swimlaneId) return sl;
              return {
                ...sl,
                stages: sl.stages.map((st) =>
                  st.id === stageId ? { ...st, cardsPerRow: num } : st
                ),
              };
            }),
          };
        })
      );

    if (boardId && columnId != null && String(columnId) !== '') {
      const colKey = getColumnKey(workflowId, swimlaneId, stageId);
      if (!startMutation(colKey, 'cards-per-row')) return;
      applyLocal();
      updateWorkflowColumn({
        column_id: columnId,
        cards_per_row: num,
        cb: () => getWorkflowByBoard({ boardId, silent: true }),
        onSettled: () => clearMutationKey(colKey),
      });
      return;
    }

    applyLocal();
  };

  const handleStageDescriptionChange = (workflowId, swimlaneId, stageId, description, onSuccess) => {
    const workflow = workflows.find((w) => w.id === workflowId || String(w.id) === String(workflowId));
    const swimlane = workflow?.swimlanes.find(
      (sl) => sl.id === swimlaneId || String(sl.id) === String(swimlaneId)
    );
    const stage = swimlane?.stages.find((s) => s.id === stageId || String(s.id) === String(stageId));
    const columnId = stage?.columnId;
    if (!boardId || columnId == null || String(columnId) === '') return;

    const colKey = getColumnKey(workflowId, swimlaneId, stageId);
    if (!startMutation(colKey, 'description')) return;
    updateColumnDescription({
      column_id: columnId,
      column_description: description,
      cb: () => {
        onSuccess?.();
        getWorkflowByBoard({ boardId, silent: true });
      },
      onSettled: () => clearMutationKey(colKey),
    });
  };

  const handleStageColorChange = (workflowId, swimlaneId, stageId, rgbColor) => {
    const workflow = workflows.find((w) => w.id === workflowId || String(w.id) === String(workflowId));
    const swimlane = workflow?.swimlanes.find(
      (sl) => sl.id === swimlaneId || String(sl.id) === String(swimlaneId)
    );
    const stage = swimlane?.stages.find((s) => s.id === stageId || String(s.id) === String(stageId));
    const columnId = stage?.columnId;

    const applyLocal = () =>
      setWorkflows((prevWorkflows) =>
        prevWorkflows.map((w) => {
          if (w.id !== workflowId) return w;
          return {
            ...w,
            swimlanes: w.swimlanes.map((sl) => {
              if (sl.id !== swimlaneId) return sl;
              return {
                ...sl,
                stages: sl.stages.map((st) =>
                  st.id === stageId ? { ...st, color: rgbColor, bgColor: rgbColor } : st
                ),
              };
            }),
          };
        })
      );

    if (boardId && columnId != null && String(columnId) !== '') {
      const colKey = getColumnKey(workflowId, swimlaneId, stageId);
      if (!startMutation(colKey, 'color')) return;
      applyLocal();
      const background_color = rgbColor ? rgbToHex(rgbColor) : '';
      updateWorkflowColumn({
        column_id: columnId,
        background_color,
        cb: () => getWorkflowByBoard({ boardId, silent: true }),
        onSettled: () => clearMutationKey(colKey),
      });
      return;
    }

    applyLocal();
  };

  const refetchBoardWorkflows = () => {
    if (boardId) {
      getWorkflowByBoard({ boardId, silent: true });
    }
  };

  const handleRestoreStage = (workflowId, stageName) => {
    const wfKey = `wf:${workflowId}`;
    if (!startMutation(wfKey, 'restore-stage')) return;
    restoreWorkflowStage({
      workflowId,
      stageName,
      cb: refetchBoardWorkflows,
      onSettled: () => clearMutationKey(wfKey),
    });
  };

  const handleCreateWorkflow = ({ workflow_name, role_id, port_id }) => {
    if (!boardId || !workflow_name?.trim()) return;
    setCreateWorkflowSaving(true);
    createWorkflow({
      board_id: boardId,
      workflow_name: workflow_name.trim(),
      role_id,
      port_id,
      cb: () => {
        getWorkflowByBoard({ boardId, silent: true });
        setShowCreateWorkflowModal(false);
      },
      onSettled: () => setCreateWorkflowSaving(false),
    });
  };

  const handleDeleteWorkflow = (workflowId) => {
    setDeleteModal({ type: 'workflow', workflowId });
  };

  const confirmDeleteWorkflow = (workflowId, onDone) => {
    const wfKey = `wf:${workflowId}`;
    if (!startMutation(wfKey, 'delete')) return onDone?.();
    deleteWorkflow({
      workflow_id: workflowId,
      cb: () => refetchBoardWorkflows(),
      onSettled: () => {
        clearMutationKey(wfKey);
        onDone?.();
      },
    });
  };

  const handleDisableWorkflow = (workflow) => {
    setDeleteModal({ type: 'toggle', workflowId: workflow.id, isDisabled: workflow.is_active == 0 });
  };

  const confirmDisableWorkflow = (workflowId, onDone) => {
    const wfKey = `wf:${workflowId}`;
    if (!startMutation(wfKey, 'disable')) return onDone?.();
    disableWorkflow({
      workflow_id: workflowId,
      cb: (data) => {
        if (data && typeof data.is_active !== 'undefined') {
          const nextActive = data.is_active == 0 ? 0 : 1;
          setWorkflows((prev) =>
            prev.map((w) =>
              String(w.id) === String(workflowId) ? { ...w, is_active: nextActive } : w
            )
          );
        }
        refetchBoardWorkflows();
      },
      onSettled: () => {
        clearMutationKey(wfKey);
        onDone?.();
      },
    });
  };

  const handleCopyWorkflow = (workflow) => {
    setCopyWorkflowTarget(workflow);
  };

  const confirmCopyWorkflow = ({ board_ids, workflow_name }) => {
    if (!copyWorkflowTarget) return;
    const workflowId = copyWorkflowTarget.id;
    const wfKey = `wf:${workflowId}`;
    if (!startMutation(wfKey, 'copy')) return;
    setCopyWorkflowSaving(true);
    duplicateWorkflow({
      workflow_id: workflowId,
      board_ids,
      workflow_name,
      cb: () => {
        if (board_ids.includes(Number(boardId))) refetchBoardWorkflows();
        setCopyWorkflowTarget(null);
      },
      onSettled: () => {
        clearMutationKey(wfKey);
        setCopyWorkflowSaving(false);
      },
    });
  };

  const handleAddSwimlane = (workflowId, insertAtIndex) => {
    setAddSwimlaneTarget({ workflowId, insertAtIndex });
  };

  const confirmAddSwimlane = ({ swimlane_name, entity_id, sub_entity_id }) => {
    if (!addSwimlaneTarget) return;
    const { workflowId, insertAtIndex } = addSwimlaneTarget;
    const k = `swimlane-add:${workflowId}:${insertAtIndex}`;
    if (!startMutation(k, true)) return;
    setAddSwimlaneSaving(true);
    createSwimlane({
      workflow_id: workflowId,
      swimlane_name,
      entity_id,
      sub_entity_id,
      // API expects a 1-based row position
      position: insertAtIndex + 1,
      cb: () => {
        refetchBoardWorkflows();
        setAddSwimlaneTarget(null);
      },
      onSettled: () => {
        clearMutationKey(k);
        setAddSwimlaneSaving(false);
      },
    });
  };

  const handleRenameSwimlane = (workflowId, swimlaneId, newName) => {
    const trimmed = newName?.trim();
    if (!trimmed) return;
    const slKey = `sl:${swimlaneId}`;
    if (!startMutation(slKey, 'rename')) return;
    setWorkflows((prevWorkflows) =>
      prevWorkflows.map((w) => {
        if (w.id !== workflowId) return w;
        return {
          ...w,
          swimlanes: w.swimlanes.map((sl) =>
            sl.id === swimlaneId ? { ...sl, name: trimmed } : sl
          ),
        };
      })
    );
    renameSwimlane({
      swimlane_id: swimlaneId,
      swimlane_name: trimmed,
      cb: refetchBoardWorkflows,
      onSettled: () => clearMutationKey(slKey),
    });
  };

  const handleDeleteSwimlane = (workflowId, swimlaneId) => {
    setDeleteModal({ type: 'swimlane', workflowId, swimlaneId });
  };

  const confirmDeleteSwimlane = (swimlaneId, onDone) => {
    const slKey = `sl:${swimlaneId}`;
    if (!startMutation(slKey, 'deleting')) return onDone?.();
    deleteSwimlane({
      swimlane_id: swimlaneId,
      cb: refetchBoardWorkflows,
      onSettled: () => {
        clearMutationKey(slKey);
        onDone?.();
      },
    });
  };

  const handleConfirmDeleteModal = () => {
    if (!deleteModal || deleteModalLoading) return;
    // Keep the modal open with a spinner until the request settles
    setDeleteModalLoading(true);
    const onDone = () => {
      setDeleteModalLoading(false);
      setDeleteModal(null);
    };
    if (deleteModal.type === 'workflow') {
      confirmDeleteWorkflow(deleteModal.workflowId, onDone);
    } else if (deleteModal.type === 'swimlane') {
      confirmDeleteSwimlane(deleteModal.swimlaneId, onDone);
    } else if (deleteModal.type === 'stage') {
      confirmDeleteStage(deleteModal.workflowId, deleteModal.swimlaneId, deleteModal.stageId, onDone);
    } else if (deleteModal.type === 'toggle') {
      confirmDisableWorkflow(deleteModal.workflowId, onDone);
    } else {
      onDone();
    }
  };

  const handleSwimlaneColorChange = (workflowId, swimlaneId, colorHex) => {
    const isRemove = colorHex === null;
    const color_code = isRemove ? '' : sanitizeSwimlaneColorCode(colorHex);
    if (!isRemove && !color_code) return;
    if (!boardId) {
      showError('Open a board (boardId in URL) to update swimlane color.');
      return;
    }
    const key = `sl-color:${swimlaneId}`;
    if (!startMutation(key, 'color')) return;
    setWorkflows((prevWorkflows) =>
      prevWorkflows.map((w) => {
        if (w.id !== workflowId) return w;
        return {
          ...w,
          swimlanes: w.swimlanes.map((sl) =>
            sl.id === swimlaneId ? { ...sl, colorCode: color_code || null } : sl
          ),
        };
      })
    );
    updateSwimlaneColor({
      swimlane_id: swimlaneId,
      color_code,
      cb: () => getWorkflowByBoard({ boardId, silent: true }),
      onSettled: () => clearMutationKey(key),
    });
  };

  const handleSwimlaneDescriptionChange = (workflowId, swimlaneId, description, onSuccess) => {
    const key = `sl-desc:${swimlaneId}`;
    if (!startMutation(key, 'description')) return;
    updateSwimlaneDescription({
      swimlane_id: swimlaneId,
      swimlane_description: description,
      cb: () => {
        setWorkflows((prevWorkflows) =>
          prevWorkflows.map((w) => {
            if (w.id !== workflowId) return w;
            return {
              ...w,
              swimlanes: w.swimlanes.map((sl) =>
                sl.id === swimlaneId ? { ...sl, description } : sl
              ),
            };
          })
        );
        onSuccess?.();
        refetchBoardWorkflows();
      },
      onSettled: () => clearMutationKey(key),
    });
  };

  const handleToggleCollapseWorkflow = (workflowId) => {
    setCollapsedWorkflowIds((prev) => ({ ...prev, [workflowId]: !prev[workflowId] }));
    setHoveredColumn(null);
  };

  const handleSwimlaneDragEnd = ({ source, destination }) => {
    if (source.droppableId !== destination.droppableId) return;
    const workflowId = source.droppableId.replace('swimlanes-', '');
    const workflow = workflows.find((w) => String(w.id) === workflowId);
    if (!workflow) return;
    const nextSwimlanes = Array.from(workflow.swimlanes);
    const [moved] = nextSwimlanes.splice(source.index, 1);
    nextSwimlanes.splice(destination.index, 0, moved);
    setWorkflows((prev) =>
      prev.map((w) => (w.id === workflow.id ? { ...w, swimlanes: nextSwimlanes } : w))
    );
    if (boardId) {
      reorderSwimlanes({
        swimlane_ids: nextSwimlanes.map((sl) => sl.id),
        // Re-sync from the server if the reorder was rejected
        onSettled: refetchBoardWorkflows,
      });
    }
  };

  const handleWorkflowDragEnd = (result) => {
    const { source, destination, type } = result;
    if (!destination || source.index === destination.index) return;
    if (type === 'SWIMLANE') {
      handleSwimlaneDragEnd(result);
      return;
    }
    const next = Array.from(workflows);
    const [moved] = next.splice(source.index, 1);
    next.splice(destination.index, 0, moved);
    setWorkflows(next);
    if (boardId) {
      reorderWorkflows({ workflow_ids: next.map((w) => w.id) });
    }
  };

  // Keep the last modal content while it fades out, so it doesn't flash default text/icon on close
  const lastDeleteModalRef = useRef(null);
  if (deleteModal) lastDeleteModalRef.current = deleteModal;
  const confirmModal = deleteModal ?? lastDeleteModalRef.current;

  const showNoWorkflowEmptyState =Boolean(boardId) && !isLoading && workflows.length === 0;

  return (
    <div className="edit-workflows-container">
      <div
        className={`workflows-content${showNoWorkflowEmptyState ? ' workflows-content--empty-workflow' : ''}`}
      >
        <div className="workflows-page-toolbar">
          {/* <div className="workflows-board-config-card">
            <h3 className="workflows-config-title">Board Configurations</h3>
            <div className="workflows-board-config-fields">
              <div className="workflows-config-field">
                <label className="workflows-config-label">Board name</label>
                <input
                  type="text"
                  className="workflows-config-input"
                  value={boardName}
                  onChange={(e) => setBoardName(e.target.value)}
                />
              </div>
              <div className="workflows-config-field">
                <label className="workflows-config-label">
                  Description
                  <button className="workflows-edit-icon" type="button">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="M11.3333 2.00004C11.5084 1.82488 11.7163 1.68601 11.9444 1.59128C12.1726 1.49655 12.4163 1.44775 12.6622 1.44775C12.9081 1.44775 13.1518 1.49655 13.38 1.59128C13.6081 1.68601 13.816 1.82488 13.9911 2.00004C14.1663 2.17519 14.3052 2.38313 14.3999 2.61126C14.4946 2.83939 14.5434 3.08309 14.5434 3.32904C14.5434 3.57499 14.4946 3.81869 14.3999 4.04682C14.3052 4.27495 14.1663 4.48289 13.9911 4.65804L5.32444 13.3247L1.33331 14.6667L2.67531 10.6756L11.3333 2.00004Z"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </label>
                <input
                  type="text"
                  className="workflows-config-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>
          </div> */}
          {boardId ? (
            <div className="workflows-board-name-group">
              <button
                type="button"
                className="workflows-back-icon-btn"
                onClick={() => navigate(`/kanban-board/${boardId}`)}
                aria-label="Back to board"
              >
                <FiArrowLeft aria-hidden="true" />
              </button>
              {boardName ? <h2 className="workflows-board-name">{boardName}</h2> : null}
            </div>
          ) : null}
          {boardId ? (
            <div className="workflows-toolbar-actions">
              {!showNoWorkflowEmptyState && canCreateWorkflow ? (
                <button
                  type="button"
                  className="workflows-btn workflows-btn-create workflows-btn-create--toolbar"
                  onClick={() => setShowCreateWorkflowModal(true)}
                >
                  Create new workflow
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {isLoading ? (
          <div className="workflows-loading">Loading workflow…</div>
        ) : showNoWorkflowEmptyState ? (
          <div className="workflows-not-found">
            <div className="workflows-not-found-card">
              <div className="workflows-not-found-icon" aria-hidden>
                <svg width="48" height="48" viewBox="0 0 56 56" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <rect x="8" y="10" width="12" height="36" rx="2" stroke="currentColor" strokeWidth="1.75" />
                  <rect x="22" y="10" width="12" height="36" rx="2" stroke="currentColor" strokeWidth="1.75" />
                  <rect x="36" y="10" width="12" height="36" rx="2" stroke="currentColor" strokeWidth="1.75" />
                  <path d="M11 18h6M29 18h6M43 18h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </div>
              <div className="workflows-not-found-copy">
                <h2 className="workflows-not-found-title">Create your first workflow</h2>
                <p className="workflows-not-found-text">
                  Add a workflow to define stages and swimlanes—then you can fine-tune columns and limits here.
                </p>
              </div>
              {canCreateWorkflow ? (
                <div className="workflows-not-found-actions">
                  <button
                    type="button"
                    className="workflows-btn workflows-btn-create workflows-not-found-cta"
                    onClick={() => setShowCreateWorkflowModal(true)}
                  >
                    Create workflow
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : workflows.length === 0 ? (
          <div className="workflows-empty">No workflow found. Add boardId to the URL to load a workflow.</div>
        ) : (
          <DragDropContext onDragEnd={handleWorkflowDragEnd}>
            <Droppable droppableId="workflows-list" type="WORKFLOW">
              {(droppableProvided) => (
                <div ref={droppableProvided.innerRef} {...droppableProvided.droppableProps}>
                  {workflows.map((workflow, workflowIndex) => {
            const workflowIsDisabled = workflow.is_active == 0;
            const wfMutationPending = Boolean(mutationTargets[`wf:${workflow.id}`]);
            const isCollapsed = Boolean(collapsedWorkflowIds[workflow.id]);
            return (
              <Draggable
                key={workflow.id}
                draggableId={String(workflow.id)}
                index={workflowIndex}
                isDragDisabled={workflowIsDisabled || wfMutationPending}
              >
                {(draggableProvided, draggableSnapshot) => (
              <div
                ref={draggableProvided.innerRef}
                {...draggableProvided.draggableProps}
                style={getZoomCorrectedDragStyle(draggableProvided.draggableProps.style)}
                className={`workflow-card${workflowIsDisabled ? ' workflow-card--disabled' : ''}${draggableSnapshot.isDragging ? ' workflow-card--dragging' : ''}`}
              >
                <div className="workflow-header workflow-header--mutation-host">
                  <div className="workflow-header-left">
                    {workflowIsDisabled ? (
                      <h3 className="workflow-title">{workflow.name}</h3>
                    ) : (
                      <>
                        <button
                          className="workflow-move-btn"
                          type="button"
                          disabled={wfMutationPending}
                          aria-label="Drag to reorder workflow"
                          {...(draggableProvided.dragHandleProps || {})}
                        >
                          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M7 5L10 2L13 5M13 15L10 18L7 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className={`workflow-collapse-btn${isCollapsed ? ' workflow-collapse-btn--collapsed' : ''}`}
                          disabled={wfMutationPending}
                          onClick={() => handleToggleCollapseWorkflow(workflow.id)}
                          aria-label={isCollapsed ? 'Expand workflow' : 'Collapse workflow'}
                          aria-expanded={!isCollapsed}
                        >
                          <FiChevronDown aria-hidden="true" />
                        </button>
                        {editingWorkflowId === workflow.id ? (
                          <input
                            type="text"
                            className="workflow-title-input"
                            value={editingWorkflowName}
                            onChange={(e) => setEditingWorkflowName(e.target.value)}
                            onBlur={() => handleSaveWorkflowName(workflow.id)}
                            onKeyDown={(e) => handleWorkflowNameKeyPress(e, workflow.id)}
                            autoFocus
                          />
                        ) : (
                          <h3 className="workflow-title">{workflow.name}</h3>
                        )}
                        {canRenameWorkflow ? (
                          <button
                            className="workflow-edit-btn"
                            type="button"
                            disabled={wfMutationPending}
                            onClick={() => handleStartEditWorkflow(workflow.id, workflow.name)}
                          >
                            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <path
                                d="M12.75 2.25C12.9468 2.05322 13.1794 1.89585 13.4349 1.78609C13.6904 1.67633 13.9642 1.61621 14.2417 1.60879C14.5192 1.60137 14.7958 1.64677 15.0571 1.74253C15.3184 1.83829 15.5596 1.98259 15.7685 2.16831C15.9774 2.35403 16.1501 2.57764 16.2784 2.82806C16.4067 3.07848 16.4882 3.35112 16.5188 3.63191C16.5494 3.9127 16.5285 4.19687 16.4573 4.46985C16.3861 4.74283 16.2659 5.00005 16.1025 5.22831L15.0825 6.75L11.25 2.9175L12.7717 1.8975C13 1.73412 13.2572 1.61393 13.5302 1.54272C13.8032 1.47152 14.0874 1.45062 14.3682 1.48122C14.649 1.51182 14.9216 1.59334 15.172 1.72162C15.4225 1.8499 15.6461 2.02264 15.8318 2.23153C16.0175 2.44042 16.1618 2.68164 16.2576 2.94294C16.3534 3.20424 16.3988 3.48079 16.3913 3.75831C16.3839 4.03583 16.3238 4.30964 16.214 4.56512C16.1043 4.8206 15.9469 5.05322 15.75 5.25L6.375 14.625L2.25 15.75L3.375 11.625L12.75 2.25Z"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </button>
                        ) : null}
                        <Tooltip
                          id={`workflow-info-${workflow.id}`}
                          place="bottom"
                          className="workflow-info-tooltip"
                          positionStrategy="fixed"
                        >
                          <div>
                            <div>Workflow: {workflow.name}</div>
                            <div>This workflow contains {workflow.swimlanes.length} swimlane(s) with multiple stages for organizing your work.</div>
                          </div>
                        </Tooltip>
                        {/* <button
                          className="workflow-info-btn"
                          type="button"
                          disabled={wfMutationPending}
                          data-tooltip-id={`workflow-info-${workflow.id}`}
                        >
                          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <circle cx="9" cy="9" r="8" stroke="currentColor" strokeWidth="1.5" fill="none" />
                            <path d="M9 6V9M9 12H9.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                          </svg>
                        </button> */}
                      </>
                    )}
                  </div>
                  <div className="workflow-header-right">
                    {canAddColumns && missingStages[workflow.id]?.length ? (
                      <Dropdown align="end">
                        <Dropdown.Toggle as="button" type="button" className="workflow-action-link" disabled={wfMutationPending}>
                          Add stage
                        </Dropdown.Toggle>
                        {/* Responsive align turns Popper off: its math is wrong under .workflows-content zoom */}
                        <Dropdown.Menu align={{ sm: 'end' }}>
                          {missingStages[workflow.id].map((stage) => (
                            <Dropdown.Item
                              as="button"
                              type="button"
                              key={stage.stage_name}
                              onClick={() => handleRestoreStage(workflow.id, stage.stage_name)}
                            >
                              {stage.stage_name}
                            </Dropdown.Item>
                          ))}
                        </Dropdown.Menu>
                      </Dropdown>
                    ) : null}
                    {canCreateWorkflow ? (
                      <button
                        type="button"
                        className="workflow-action-link"
                        disabled={wfMutationPending}
                        onClick={() => handleCopyWorkflow(workflow)}
                      >
                        Copy
                      </button>
                    ) : null}
                    {canDeleteWorkflow ? (
                      <button
                        type="button"
                        className="workflow-action-link workflow-action-link-delete"
                        disabled={wfMutationPending}
                        onClick={() => handleDeleteWorkflow(workflow.id)}
                      >
                        Delete
                      </button>
                    ) : null}
                    {canDisableWorkflow ? (
                      <button
                        type="button"
                        className="workflow-action-link workflow-action-link-toggle"
                        disabled={wfMutationPending}
                        onClick={() => handleDisableWorkflow(workflow)}
                      >
                        {workflowIsDisabled ? 'Enable' : 'Disable'}
                      </button>
                    ) : null}
                  </div>
                  {wfMutationPending ? (
                    <div className="workflow-header-mutation-overlay" aria-busy="true">
                      <span className="workflow-item-mutation-skeleton workflow-item-mutation-skeleton--pill" />
                    </div>
                  ) : null}
                </div>

                {!workflowIsDisabled && !isCollapsed ? (
                  <div className="workflow-board">
                    <WorkflowBoard
                      workflow={workflow}
                      mutationTargets={mutationTargets}
                      hoveredColumn={hoveredColumn}
                      editingStageId={editingStageId}
                      editingStageName={editingStageName}
                      onStageMouseEnter={handleStageBoxMouseEnter}
                      onStageMouseLeave={handleStageBoxMouseLeave}
                      onAddColumnLeft={handleAddColumnLeft}
                      onAddColumnRight={handleAddColumnRight}
                      onAddSubcolumn={handleAddSubcolumn}
                      onStartEditStage={handleStartEditStage}
                      onEditingStageNameChange={setEditingStageName}
                      onSaveStageName={handleSaveStageNameChange}
                      onStageNameKeyPress={handleStageNameKeyPress}
                      onColorSelect={handleStageColorChange}
                      onDeleteStage={handleDeleteStage}
                      onStageLimitChange={handleStageLimitChange}
                      onStageCardsPerRowChange={handleStageCardsPerRowChange}
                      onStageDescriptionChange={handleStageDescriptionChange}
                      onAddSwimlane={canCreateSwimlane ? handleAddSwimlane : undefined}
                      onRenameSwimlane={canRenameSwimlane ? handleRenameSwimlane : undefined}
                      onDeleteSwimlane={canDeleteSwimlane ? handleDeleteSwimlane : undefined}
                      onSwimlaneColorSelect={canUpdateSwimlaneColor ? handleSwimlaneColorChange : undefined}
                      onSwimlaneDescriptionChange={canRenameSwimlane ? handleSwimlaneDescriptionChange : undefined}
                      canReorderSwimlanes={canRenameSwimlane}
                      canAddColumns={canAddColumns}
                      canUpdateColumnColor={canUpdateColumnColor}
                      canDeleteColumn={canDeleteColumn}
                    />
                  </div>
                ) : null}
              </div>
                )}
              </Draggable>
            );
                  })}
                  {droppableProvided.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>
        )}
      </div>

      <Tooltip
        id="workflow-stage-name-tooltip"
        place="top"
        className="workflow-stage-name-tooltip"
        positionStrategy="fixed"
      />

      <CreateWorkflowModal
        show={showCreateWorkflowModal}
        onClose={() => setShowCreateWorkflowModal(false)}
        onSave={handleCreateWorkflow}
        isSaving={createWorkflowSaving}
      />

      <CopyWorkflowModal
        show={!!copyWorkflowTarget}
        workflow={copyWorkflowTarget}
        currentBoardId={boardId}
        onClose={() => setCopyWorkflowTarget(null)}
        onSave={confirmCopyWorkflow}
        isSaving={copyWorkflowSaving}
      />

      <CreateSwimlaneModal
        show={!!addSwimlaneTarget}
        onClose={() => setAddSwimlaneTarget(null)}
        onSave={confirmAddSwimlane}
        isSaving={addSwimlaneSaving}
      />

      <DeleteConfirmationModal
        show={!!deleteModal}
        onCancel={() => !deleteModalLoading && setDeleteModal(null)}
        onConfirm={handleConfirmDeleteModal}
        isLoading={deleteModalLoading}
        icon={
          confirmModal?.type === 'toggle'
            ? confirmModal.isDisabled
              ? <FiCheckCircle size="100%" color="#ff3e3e" strokeWidth={1.25} />
              : <FiSlash size="100%" color="#ff3e3e" strokeWidth={1.25} />
            : undefined
        }
        deleteText={
          confirmModal?.type === 'toggle'
            ? confirmModal.isDisabled
              ? 'Enable this workflow?'
              : 'Disable this workflow?'
            : confirmModal?.type === 'workflow'
              ? 'Delete this workflow? This cannot be undone.'
              : confirmModal?.type === 'swimlane'
                ? 'Delete this swimlane? This cannot be undone.'
                : 'Delete this stage? This cannot be undone.'
        }
      />
    </div>
  );
}

export default EditWorkflows;
