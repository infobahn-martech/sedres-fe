import { create } from 'zustand';
import useAlertReducer from './AlertReducer';
import workflowStageService from '../services/workflowStageService';

const useWorkflowStageReducer = create((set) => ({
    // { [workflowId]: [{ stage_name, color_code, is_done_stage, is_archive_stage }] }
    missingStages: {},

    getMissingStages: async ({ workflowId }) => {
        let stages = [];
        try {
            const { data } = await workflowStageService.getMissingStages(workflowId);
            stages = Array.isArray(data?.data) ? data.data : [];
        } catch {
            // The Add stage button stays hidden on failure
        }
        set((state) => ({ missingStages: { ...state.missingStages, [workflowId]: stages } }));
    },

    restoreWorkflowStage: async ({ workflowId, stageName, cb, onSettled }) => {
        try {
            const { data } = await workflowStageService.restoreWorkflowStage(workflowId, { stage_name: stageName });
            useAlertReducer.getState().success(data && data.message);
            cb && cb();
        } catch (err) {
            useAlertReducer.getState().error(err?.response?.data?.message ?? err.message);
        } finally {
            onSettled && onSettled();
        }
    },
}));

export default useWorkflowStageReducer;
