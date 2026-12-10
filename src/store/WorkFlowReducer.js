import { create } from 'zustand';
import useAlertReducer from './AlertReducer';
import workflowService from '../services/workflowService';
import { normalizeWorkflowData } from '../pages/EditWorkflows/workflow.utils';

const useWorkFlowReducer = create((set, get) => ({
    isLoading: false,
    errorMessage: '',
    workflows: null,

    boardsWorkflows: [],
    isLoadingBoardsWorkflows: false,
    boardsWorkflowsRequestId: 0,

    // Flat list of workflows (tagged with board_id) across several boards — used by
    // multi-board pickers. Stale responses from an older selection are ignored.
    getWorkflowsByBoards: async ({ boardIds }) => {
        const requestId = get().boardsWorkflowsRequestId + 1;
        set({ boardsWorkflowsRequestId: requestId });

        if (!boardIds?.length) {
            set({ boardsWorkflows: [], isLoadingBoardsWorkflows: false });
            return;
        }

        set({ isLoadingBoardsWorkflows: true });
        let boardsWorkflows = [];
        try {
            const { data } = await workflowService.getWorkflowsByBoards(boardIds.map(Number));
            boardsWorkflows = (data?.data || []).flatMap((board) =>
                (board.workflows || []).map((wf) => ({
                    ...wf,
                    board_id: String(board.board_id),
                    board_name: board.board_name,
                }))
            );
        } catch {
            // Picker falls back to an empty workflow list on failure
        }

        if (get().boardsWorkflowsRequestId !== requestId) return;
        set({ boardsWorkflows, isLoadingBoardsWorkflows: false });
    },

    workflowsSwimlanes: [],
    isLoadingWorkflowsSwimlanes: false,
    workflowsSwimlanesRequestId: 0,

    // Flat list of swimlanes (tagged with workflow_id) across several workflows — used by
    // multi-workflow pickers. Stale responses from an older selection are ignored.
    getSwimlanesByWorkflows: async ({ workflowIds }) => {
        const requestId = get().workflowsSwimlanesRequestId + 1;
        set({ workflowsSwimlanesRequestId: requestId });

        if (!workflowIds?.length) {
            set({ workflowsSwimlanes: [], isLoadingWorkflowsSwimlanes: false });
            return;
        }

        set({ isLoadingWorkflowsSwimlanes: true });
        let workflowsSwimlanes = [];
        try {
            const { data } = await workflowService.getSwimlanesByWorkflows(workflowIds.map(Number));
            // Supports a grouped response ([{ workflow_id, swimlanes: [...] }]) or a flat swimlane list
            workflowsSwimlanes = (data?.data || []).flatMap((item) =>
                Array.isArray(item?.swimlanes)
                    ? item.swimlanes.map((sl) => ({
                        ...sl,
                        workflow_id: String(item.workflow_id ?? sl.workflow_id),
                        workflow_name: item.workflow_name ?? sl.workflow_name,
                    }))
                    : [{ ...item, workflow_id: String(item.workflow_id) }]
            );
        } catch {
            // Picker falls back to an empty swimlane list on failure
        }

        if (get().workflowsSwimlanesRequestId !== requestId) return;
        set({ workflowsSwimlanes, isLoadingWorkflowsSwimlanes: false });
    },

    getWorkflowByBoard: async ({ boardId, silent = false }) => {
        try {
            if (!silent) {
                set({ isLoading: true });
            }
            const { data } = await workflowService.getWorkflowByBoard(boardId);
            const transformed = normalizeWorkflowData(data);
            set({
                workflows: transformed,
                isLoading: false,
            });
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
                isLoading: false,
                workflows: silent ? get().workflows : [],
            });
            if (!silent) {
                // List load failures are surfaced on Edit Workflows (empty state), not as a toast.
            }
        }
    },

    renameWorkflow: async ({ workflow_id, workflow_name, cb, onSettled }) => {
        try {
            const payload = {
                workflow_id,
                workflow_name,
            };
            const { data } = await workflowService.renameWorkflow(workflow_id, payload);
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    deleteWorkflow: async ({ workflow_id, cb, onSettled }) => {
        try {
            const { data } = await workflowService.deleteWorkflow(workflow_id);
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    disableWorkflow: async ({ workflow_id, cb, onSettled }) => {
        try {
            const { data } = await workflowService.disableWorkflow(workflow_id);
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb(data);
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    duplicateWorkflow: async ({ workflow_id, board_ids, workflow_name, cb, onSettled }) => {
        try {
            const { data } = await workflowService.duplicateWorkflow(workflow_id, { board_ids, workflow_name });
            const { success } = useAlertReducer.getState();
            success(data?.message || 'Workflow copied successfully.');
            cb && cb(data);
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    createWorkflow: async ({ board_id, workflow_name, role_id, port_id, cb, onSettled }) => {
        // board_id + workflow_name are required; role_id / port_id are optional and omitted when empty
        const toId = (v) => {
            if (v === undefined || v === null || String(v).trim() === '') return undefined;
            const n = Number(v);
            return Number.isNaN(n) ? v : n;
        };
        const payload = { board_id: toId(board_id), workflow_name };
        const roleId = toId(role_id);
        const portId = toId(port_id);
        if (roleId !== undefined) payload.role_id = roleId;
        if (portId !== undefined) payload.port_id = portId;
        try {
            const { data } = await workflowService.createWorkflow(payload);
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    createSwimlane: async ({ workflow_id, swimlane_name, entity_id, sub_entity_id, position, cb, onSettled }) => {
        try {
            const { data } = await workflowService.createSwimlane({
                workflow_id,
                swimlane_name,
                entity_id: entity_id ?? null,
                sub_entity_id: sub_entity_id ?? null,
                position,
            });
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    getSwimlaneByWorkflow: async ({ workflow_id }) => {
        try {
            const { data } = await workflowService.getSwimlaneByWorkflow(workflow_id);
            return data;
        } catch (err) {
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
            throw err;
        }
    },

    renameSwimlane: async ({ swimlane_id, swimlane_name, cb, onSettled }) => {
        try {
            const { data } = await workflowService.renameSwimlane({ swimlane_id, swimlane_name });
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    deleteSwimlane: async ({ swimlane_id, cb, onSettled }) => {
        try {
            const { data } = await workflowService.deleteSwimlane({ swimlane_id });
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    updateSwimlaneColor: async ({ swimlane_id, color_code, cb, onSettled }) => {
        try {
            const { data } = await workflowService.updateSwimlaneColor(swimlane_id, { color_code });
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    createWorkflowColumn: async ({ body, cb, onSettled }) => {
        try {
            const { data } = await workflowService.createWorkflowColumn(body);
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    renameWorkflowColumn: async ({ column_id, column_name, cb, onSettled }) => {
        try {
            const payload = { column_id, column_name };
            const { data } = await workflowService.renameWorkflowColumn(column_id, payload);
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    updateWorkflowColumn: async ({ column_id, cards_per_row, background_color, cb, onSettled }) => {
        try {
            const payload = {};
            if (cards_per_row !== undefined && cards_per_row !== null) {
                payload.cards_per_row = cards_per_row;
            }
            if (background_color !== undefined && background_color !== null) {
                payload.background_color = background_color;
            }
            const { data } = await workflowService.updateWorkflowColumn(column_id, payload);
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    updateColumnDescription: async ({ column_id, column_description, cb, onSettled }) => {
        try {
            const { data } = await workflowService.updateColumnDescription(column_id, { column_description });
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    removeWorkflowColumn: async ({ column_id, cb, onSettled }) => {
        try {
            const { data } = await workflowService.removeWorkflowColumn(column_id);
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    updateSwimlaneDescription: async ({ swimlane_id, swimlane_description, cb, onSettled }) => {
        try {
            const { data } = await workflowService.updateSwimlaneDescription(swimlane_id, { swimlane_desc: swimlane_description });
            const { success } = useAlertReducer.getState();
            success(data && data.message);
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    // No success toast: reorder is a passive drag outcome, not an explicit user action.
    reorderSwimlanes: async ({ swimlane_ids, cb, onSettled }) => {
        try {
            await workflowService.reorderSwimlanes({
                swimlane_ids: (swimlane_ids ?? []).map((id) => (Number.isNaN(Number(id)) ? id : Number(id))),
            });
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },

    // No success toast: reorder is a passive drag outcome, not an explicit user action.
    reorderWorkflows: async ({ workflow_ids, cb, onSettled }) => {
        try {
            await workflowService.reorderWorkflows({ workflow_ids });
            cb && cb();
        } catch (err) {
            set({
                errorMessage: err?.response?.data?.message ?? err.message,
            });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },
}));

export default useWorkFlowReducer;
