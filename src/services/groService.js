import Gateway from "../gateway/gateway";
import taskCardService from "./taskCardService";

// Common task-card bind API. Opening a card mounts CardForm (appointment-type check) and
// GROCardView (header/arrival) together — share one in-flight request per call/card pair.
const pendingCallDetailByIdRequests = new Map();
export const getCallDetailById = (callId, cardId) => {
  const callSegment = encodeURIComponent(String(callId));
  const cardSegment = encodeURIComponent(String(cardId));
  const key = `${callSegment}/${cardSegment}`;
  if (pendingCallDetailByIdRequests.has(key)) return pendingCallDetailByIdRequests.get(key);
  const request = Gateway.get(`call_file/get_call_detail_by_id/${key}`).finally(() => {
    pendingCallDetailByIdRequests.delete(key);
  });
  pendingCallDetailByIdRequests.set(key, request);
  return request;
};

export const getDocumentsByTask = (taskId, callId) => {
  const taskSegment = encodeURIComponent(String(taskId));
  if (callId == null || String(callId).trim() === "") {
    return Gateway.get(`task_card/get_documents_by_task/${taskSegment}`);
  }
  const callSegment = encodeURIComponent(String(callId));
  return Gateway.get(`task_card/get_documents_by_task/${taskSegment}/${callSegment}`);
};

/** POST task_card/verify_docs — { call_id, task_id, card_id, documents: [{ document_id, status, remarks }] } */
export const verifyGroDocs = (payload) => Gateway.post("task_card/verify_docs", payload);

/** GET — pass templates for a port filtered by template_type ("CG Pass" | "Vessel Registration") */
export const getTemplatesByPort = (portId, templateType) =>
  Gateway.get(`pass_template/templates_by_port/${encodeURIComponent(String(portId))}`, {
    params: { template_type: templateType },
  });

/** POST arrival/save_arrival_document — GRO task popover save */
export const saveArrivalDocument = (formData) =>
  Gateway.post("arrival/save_arrival_document", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

/**
 * POST sadad/read_document | sadad/read_subscription | sadad/read_permit — reads an uploaded
 * MWP document ({ file, call_id }).
 */
export const readMwpDocument = (endpoint, formData) =>
  Gateway.post(endpoint, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

export const getPassRequests = (callId) =>
  Gateway.get(`crew_pass/get_pass_requests/${encodeURIComponent(String(callId))}`);

export const uploadZawilPass = (formData) => Gateway.post("crew_pass/upload_zawil_pass", formData);

/** POST multipart FormData — { zawil_document[], call_id, crew_pass_id? } (AI-assisted Zawil Pass upload). */
export const uploadZawilPassAi = (formData) => Gateway.post("zawil/upload_zawil_pass_ai", formData);

export const uploadCgPass = (formData) => Gateway.post("crew_pass/upload_cg_pass", formData);

/** POST multipart FormData — { cg_document[], call_id, crew_pass_id? } (AI-assisted CG Pass upload). */
export const uploadCgPassAi = (formData) => Gateway.post("cg_pass/upload_cg_pass_ai", formData);

/** POST multipart FormData — { call_id, card_id, task_id, stage_id, file, upload_type, call_task_document_id } */
export const reuploadVesselRegDocument = (formData) =>
  Gateway.post("task_card/reupload_vessel_reg_document", formData);

/** POST time_object/get_stage_time_objects — { stage_id, port_id, call_type_id, call_id } */
export const getStageTimeObjects = (payload) =>
  Gateway.post("time_object/get_stage_time_objects", payload);

/** POST task_card/generate_vessel_reg_pdf — { call_id, card_id, role_id, task_id, file_name, html } */
export const generateVesselRegistrationPdf = (payload) =>
  Gateway.post("task_card/generate_vessel_reg_pdf", payload);

/** GET task_card/get_vessel_reg_pdf/{call_task_document_id} — generated Vessel Registration PDF info */
export const getVesselRegPdf = (callTaskDocumentId) =>
  Gateway.get(`task_card/get_vessel_reg_pdf/${encodeURIComponent(String(callTaskDocumentId))}`);

/**
 * POST task_card/generate_crew_immigration_pdf — { call_id, card_id, role_id, task_id, batch_name, entry_html, return_html }
 * → { status, call_task_document_id, document_name, file_name, file_url }
 */
export const generateCrewImmigrationPdf = (payload) =>
  Gateway.post("task_card/generate_crew_immigration_pdf", payload);

/** POST arrival/get_task_details — { call_id, card_id, task_id }: previously saved arrival popover values for a task. */
export const getTaskDetails = (payload) => Gateway.post("arrival/get_task_details", payload);

const groService = {
  getCallDetailById,
  getDocumentsByTask,
  verifyGroDocs,
  getTemplatesByPort,
  saveArrivalDocument,
  readMwpDocument,
  getPassRequests,
  uploadZawilPass,
  uploadZawilPassAi,
  uploadCgPass,
  uploadCgPassAi,
  reuploadVesselRegDocument,
  getStageTimeObjects,
  generateVesselRegistrationPdf,
  getVesselRegPdf,
  generateCrewImmigrationPdf,
  getTaskDetails,
  assignTask: taskCardService.assignTask,
  startTask: taskCardService.startTask,
};

export default groService;
