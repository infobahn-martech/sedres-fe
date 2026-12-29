import Gateway from '../gateway/gateway';

const getMissingStages = (workflowId) =>
    Gateway.get(`/kanban_workflow/get_missing_stages/${workflowId}`);

const restoreWorkflowStage = (workflowId, data) =>
    Gateway.post(`/kanban_workflow/restore_workflow_stage/${workflowId}`, data);

export default {
    getMissingStages,
    restoreWorkflowStage,
};
