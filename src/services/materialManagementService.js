import Gateway from '../gateway/gateway';

const getMaterialSummaryByCall = (callId) =>
  Gateway.get(`/material_management/get_material_summary_by_call/${callId}`);

export default { getMaterialSummaryByCall };
