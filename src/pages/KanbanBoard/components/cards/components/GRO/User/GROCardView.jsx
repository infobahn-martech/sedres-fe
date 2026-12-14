import { useState, useCallback, useEffect, useRef, useMemo, forwardRef, useImperativeHandle } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import { FiClock, FiFolder, FiUsers, FiAnchor, FiRepeat, FiFileText, FiMessageSquare } from "react-icons/fi";
import { notify } from "@/components/Toaster";
import SearchableSelect, { deriveSearchPlaceholder } from "@/components/form/SearchableSelect";
import userService from "@/services/userService";
import {
  isGROSupervisorRole,
  isMWPSupervisorRole,
  isCustomClearanceSupervisorRole,
  isPortSupervisorRole,
} from "@/shared/helpers/groUserRoles";
import {
  PRE_ARRIVAL_GRO_ROLE_ID,
  PRE_ARRIVAL_CUSTOM_CLEARANCE_ROLE_ID,
  PRE_ARRIVAL_MWP_USER_ROLE_ID,
} from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/operation/operationConstants";
import groService from "@/services/groService";
import {
  getImmigrationCrewList,
  normalizeImmigrationCrewRows,
  normalizeImmigrationCrewPagination,
  extractImmigrationBatchOptions,
  extractImmigrationBatchCounts,
} from "@/services/cgAndZwailpassService";
import useGROReducer from "@/store/GROReducer";
import GroSummaryCard, { GroSummaryFieldCard } from "./GroSummaryCard";
import GroCardContextBar from "./GroCardContextBar";
import InwardClearanceView, { DocumentActionConfirmModal, InwardClearanceToolbar } from "./InwardClearanceView";
import PassRequestsView from "./PassRequestsView";
import GroPassUploadPopoverForm from "./GroPassUploadPopoverForm";
import GroPopoverStageExtraFields from "./GroPopoverStageExtraFields";
import GroDynamicPopoverFields from "./GroDynamicPopoverFields";
import GroTaskFieldsPage from "./GroTaskFieldsPage";
import {
  buildGroTaskFieldValues,
  buildGroTaskFieldExistingFiles,
  validateGroTaskFields,
  appendGroTaskFieldsToFormData,
  isGroDateTimeFieldType,
  resolveGroReadDocumentEndpoint,
} from "./groDynamicTaskFields";
import CrewImmigrationPanel from "./CrewImmigrationPanel";
import GroTaskDocumentsPanel from "./GroTaskDocumentsPanel";
import GroTaskCommentsPanel from "./GroTaskCommentsPanel";
import CrewChangePassPanel from "./CrewChangePassPanel";
import PassCrewPanel from "./PassCrewPanel";
import CgPassFormView from "./CgPassFormView";
import useCgPassPdfReducer from "@/store/CgPassPdfReducer";
import VesselInwardRegistrationView from "./VesselInwardRegistrationView";
import CrewImmigrationFormView from "./CrewImmigrationFormView";
import { findGeneratedBatch } from "./crewImmigrationTemplate";
import DateTimePickerField from "@/pages/KanbanBoard/CardFormTabs/shared/components/DateTimePickerField";
import { isExportCallType, resolveCallTypeId } from "@/pages/KanbanBoard/CardFormTabs/shared/utils/callTypes";
import {
  createEmptyExtraStageFields,
  validateGroExtraStageFields,
  buildGroArrivalSaveFormData,
  appendGroArrivalStageFieldsToFormData,
  groStageHasExtraFields,
  extractGroSavedExtraStageFields,
  resolveGroDocumentByName,
  GRO_CREW_IMMIGRATION_STATUS,
  GRO_CUSTOM_INSPECTION_STATUS,
} from "./groStageExtraFields";
import {
  GRO_ACTIVE_TABS,
  GRO_MAIN_VIEWS,
  enrichGroDocWithRowKey,
  normalizeGroApiDocuments,
  parseGroCallDetailByIdPayload,
  buildSelectedTaskFromCard,
  resolveTaskDocumentsTitle,
  groApiErrorMessage,
  resolveGroCallId,
  resolveGroCardId,
  resolveGroTaskId,
  resolveGroPortId,
  resolveGroStageIdFromTaskName,
  resolveGroTimeObjectValueKey,
  filterGroTimeObjectsForBatch,
  resolveGroTimeObjectBatch,
  resolveGroNowDateTimeParts,
  validateGroRequiredTimeObjects,
  buildGroArrivalTimeObjectsPayload,
  applyGroSavedTimeObjectValues,
  parseGroPassRequestsResponse,
  firstNonEmptyGroDisplay,
  parseGroUsersByRoleResponse,
  resolveGroRequestedOperatorDisplay,
  buildGroCallTimeFacts,
  formatGroDateTimeDisplay,
  resolveGroAssignedUserIdFromDetail,
  resolveGroAssignedUserDisplayName,
  getGroDocumentVerifyStatus,
  isGroDocumentAwaitingVerification,
  flattenGroPassRows,
  buildGroPassIssueDateString,
  computeGroPassUploadPopoverPosition,
  getGroCrewPassId,
  getGroWorkOrderId,
  groPassCrewRowId,
} from "./groCardUtils";

const EMPTY_WORK_ORDERS = [];
// Batches are small, so show a whole batch on one scrollable page; paginate only beyond that.
const CREW_IMMIGRATION_PAGE_SIZE = 50;

const GROCardView = forwardRef(function GROCardView(
  {
    card,
    mode = "gro",
    userRoleId = null,
    selectedTask: selectedTaskProp = null,
    // get_call_detail_by_id response CardForm already fetched: { callId, cardId, response }.
    prefetchedDetail = null,
    // Receives { title, color } from call.card_title / call.card_color on every bind,
    // so the drawer's header shows the task card's own title and color.
    onHeaderMetaChange = null,
  },
  ref
) {
  const onHeaderMetaChangeRef = useRef(onHeaderMetaChange);
  onHeaderMetaChangeRef.current = onHeaderMetaChange;
  const isCustomClearance = mode === "custom";
  const hidePassTabs = mode === "gro" || isCustomClearance;
  const isGroSupervisorViewer =
    isGROSupervisorRole(userRoleId) ||
    isGROSupervisorRole(Number(userRoleId)) ||
    isPortSupervisorRole(userRoleId) ||
    isPortSupervisorRole(Number(userRoleId));
  const isMwpSupervisorViewer =
    isMWPSupervisorRole(userRoleId) || isMWPSupervisorRole(Number(userRoleId));
  const isCustomClearanceSupervisorViewer =
    isCustomClearanceSupervisorRole(userRoleId) ||
    isCustomClearanceSupervisorRole(Number(userRoleId));
  const showAssignedUserSelect =
    (mode === "gro" && (isGroSupervisorViewer || isMwpSupervisorViewer)) ||
    (isCustomClearance && isCustomClearanceSupervisorViewer);
  const assigneeRoleId = isCustomClearance
    ? PRE_ARRIVAL_CUSTOM_CLEARANCE_ROLE_ID
    : isMwpSupervisorViewer
      ? PRE_ARRIVAL_MWP_USER_ROLE_ID
      : PRE_ARRIVAL_GRO_ROLE_ID;

  const { saveArrivalDocument, isSavingArrivalDocument } = useGROReducer();

  const inwardAnchorRef = useRef(null);
  const vesselRegistrationRef = useRef(null);
  const extraStageFileInputRefs = useRef({});
  const [showInwardClearance, setShowInwardClearance] = useState(false);
  const [timeObjects, setTimeObjects] = useState([]);
  const [timeObjectsLoading, setTimeObjectsLoading] = useState(false);
  const [timeObjectValues, setTimeObjectValues] = useState({});
  const [timeObjectErrors, setTimeObjectErrors] = useState({});
  const [stage11TimeObjects, setStage11TimeObjects] = useState([]);
  const [stage11TimeObjectValues, setStage11TimeObjectValues] = useState({});
  const [stage11TimeObjectErrors, setStage11TimeObjectErrors] = useState({});
  const [capturingTimeObjectKey, setCapturingTimeObjectKey] = useState(null);
  // save_arrival_document backs both the popover Save and the per-field clock capture, and the
  // reducer's flag can't tell them apart — Save shows "Saving…" only for its own request.
  const isSavingInwardForm = isSavingArrivalDocument && capturingTimeObjectKey == null;
  const [extraStageFields, setExtraStageFields] = useState(() => createEmptyExtraStageFields());
  const [extraStageFieldErrors, setExtraStageFieldErrors] = useState({});
  const [taskDetails, setTaskDetails] = useState(null);
  // get_call_detail_by_id `task.fields`: when present, every popover renders from it.
  const [hasDynamicFields, setHasDynamicFields] = useState(false);
  const [taskFields, setTaskFields] = useState([]);
  const [taskFieldOrder, setTaskFieldOrder] = useState([]);
  const [taskFieldValues, setTaskFieldValues] = useState({});
  const [taskFieldErrors, setTaskFieldErrors] = useState({});
  const [taskFieldExistingFiles, setTaskFieldExistingFiles] = useState({});
  const [existingStageFiles, setExistingStageFiles] = useState({});
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [confirmRemarks, setConfirmRemarks] = useState("");
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [isGeneratingVesselPdf, setIsGeneratingVesselPdf] = useState(false);
  const [isGeneratingCrewImmigrationPdf, setIsGeneratingCrewImmigrationPdf] = useState(false);
  const [callDetail, setCallDetail] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [passCrew, setPassCrew] = useState([]);
  const [taskDocumentsData, setTaskDocumentsData] = useState(null);
  const [isFirstColumn, setIsFirstColumn] = useState(false);
  const [isGroLoading, setIsGroLoading] = useState(false);
  const [activeTab, setActiveTab] = useState(GRO_ACTIVE_TABS.documents);
  const [groMainView, setGroMainView] = useState(GRO_MAIN_VIEWS.inward);
  const [passRequestsState, setPassRequestsState] = useState({
    callId: null,
    cg: undefined,
    zawil: undefined,
  });
  const [passRequestsLoading, setPassRequestsLoading] = useState(false);
  const [passRequestsError, setPassRequestsError] = useState(null);
  const [passSelectedRowIds, setPassSelectedRowIds] = useState(() => new Set());
  const [showPassBulkPopover, setShowPassBulkPopover] = useState(false);
  const [bulkPassForm, setBulkPassForm] = useState(() => ({
    passNo: "",
    issuePickerParts: { date: "", time: "" },
    file: null,
  }));
  const [bulkPassSubmitting, setBulkPassSubmitting] = useState(false);
  const [bulkPassFormError, setBulkPassFormError] = useState("");
  const [bulkPassPopoverRect, setBulkPassPopoverRect] = useState(null);
  const [assignedUserId, setAssignedUserId] = useState("");
  const [assignedUserError, setAssignedUserError] = useState("");
  const [groUserOptions, setGroUserOptions] = useState([]);
  const [groUsersLoading, setGroUsersLoading] = useState(false);
  // task.assignable_users from get_call_detail_by_id; null until the response arrives.
  const [assignableUsersFromApi, setAssignableUsersFromApi] = useState(null);
  const [isAssigningUser, setIsAssigningUser] = useState(false);
  const [crewImmigrationRows, setCrewImmigrationRows] = useState([]);
  const [crewImmigrationLoading, setCrewImmigrationLoading] = useState(false);
  const [crewImmigrationPage, setCrewImmigrationPage] = useState(1);
  const [crewImmigrationPagination, setCrewImmigrationPagination] = useState(null);
  const [crewImmigrationBatchOptions, setCrewImmigrationBatchOptions] = useState([]);
  const [crewImmigrationBatchCounts, setCrewImmigrationBatchCounts] = useState({});
  const [crewImmigrationBatchFilter, setCrewImmigrationBatchFilter] = useState("");
  const [crewImmigrationBatchesLoaded, setCrewImmigrationBatchesLoaded] = useState(false);
  // Within a batch: "list" (crew table) or "form" (Entry / Return letters).
  const [crewImmigrationView, setCrewImmigrationView] = useState("list");
  const [showDynamicUploadModal, setShowDynamicUploadModal] = useState(false);
  const [dynamicUploadFile, setDynamicUploadFile] = useState(null);
  const [, setDynamicUploadType] = useState(null);
  const [isDynamicUploadSubmitting, setIsDynamicUploadSubmitting] = useState(false);
  const dynamicUploadFileInputRef = useRef(null);
  const bulkPassUploadBtnRef = useRef(null);
  const bulkPassPopoverPortalRef = useRef(null);
  const bulkPassFileInputRef = useRef(null);

  const callId = resolveGroCallId(card);
  const cardId = resolveGroCardId(card);
  const cardRef = useRef(card);
  cardRef.current = card;
  const prefetchedDetailRef = useRef(prefetchedDetail);
  prefetchedDetailRef.current = prefetchedDetail;
  const prefetchConsumedKeyRef = useRef(null);
  const taskId = useMemo(() => resolveGroTaskId(card), [card]);
  const groPortId = useMemo(() => resolveGroPortId(callDetail, card), [callDetail, card]);

  const applyTaskDocuments = useCallback((rawList) => {
    const normalized = normalizeGroApiDocuments(rawList);
    setDocuments(normalized.map((d, i) => enrichGroDocWithRowKey(d, i)));
  }, []);

  /**
   * Binds the whole card from get_call_detail_by_id: header, documents, saved stage values,
   * stage time-object fields and assignable users. Returns the parsed payload.
   */
  const applyCallDetailResponse = useCallback(
    (res) => {
      const parsed = parseGroCallDetailByIdPayload(res);
      setCallDetail(parsed.detail);
      setIsFirstColumn(parsed.isFirstColumn);
      setTaskDocumentsData(parsed.taskName ? { task_name: parsed.taskName } : null);
      applyTaskDocuments(parsed.documents);
      setTaskDetails(parsed.hasTask ? parsed.taskDetails : null);
      setTimeObjects(parsed.stageTimeObjects);
      setStage11TimeObjects(parsed.stage11TimeObjects);
      setHasDynamicFields(parsed.hasDynamicFields);
      setTaskFields(parsed.taskFields);
      setTaskFieldOrder(parsed.taskFieldOrder);
      setAssignableUsersFromApi(parsed.assignableUsers);
      setPassCrew(parsed.passCrew);
      const apiCall = res?.data?.data?.call;
      const headerTitle = String(apiCall?.card_title ?? "").trim();
      const headerColor = String(apiCall?.card_color ?? "").trim();
      onHeaderMetaChangeRef.current?.({ title: headerTitle || null, color: headerColor || null });
      return parsed;
    },
    [applyTaskDocuments]
  );

  const clearCallDetailBindings = useCallback(() => {
    setCallDetail(null);
    setIsFirstColumn(false);
    setTaskDocumentsData(null);
    setDocuments([]);
    setPassCrew([]);
    setTaskDetails(null);
    setTimeObjects([]);
    setStage11TimeObjects([]);
    setHasDynamicFields(false);
    setTaskFields([]);
    setTaskFieldOrder([]);
  }, []);

  const selectedTask = useMemo(
    () => selectedTaskProp ?? buildSelectedTaskFromCard(card),
    [selectedTaskProp, card]
  );

  const taskPanelTitle = useMemo(
    () =>
      resolveTaskDocumentsTitle(
        taskDocumentsData,
        selectedTask,
        isCustomClearance ? "Bayan" : "Task Documents"
      ),
    [taskDocumentsData, selectedTask, isCustomClearance]
  );

  const inwardPanelLabel = isCustomClearance ? "Bayan" : taskPanelTitle;

  const groStageId = useMemo(
    () => resolveGroStageIdFromTaskName(taskPanelTitle),
    [taskPanelTitle]
  );

  const isCrewImmigrationStage = useMemo(
    () => String(taskPanelTitle ?? "").trim().toLowerCase() === "crew immigration",
    [taskPanelTitle]
  );

  const isVesselInwardRegistrationStage = useMemo(
    () => String(taskPanelTitle ?? "").trim().toLowerCase() === "vessel inward registration",
    [taskPanelTitle]
  );

  const isCrewChangeStage = useMemo(
    () => String(taskPanelTitle ?? "").trim().toLowerCase() === "crew change",
    [taskPanelTitle]
  );

  const isZawilPassStage = useMemo(
    () => String(taskPanelTitle ?? "").trim().toLowerCase() === "zawil pass",
    [taskPanelTitle]
  );

  const isCgPassStage = useMemo(
    () => String(taskPanelTitle ?? "").trim().toLowerCase() === "cg pass",
    [taskPanelTitle]
  );

  const isAllGroDocumentsVerified = useMemo(() => {
    if (import.meta.env.VITE_GRO_ENABLE_DOC_VERIFY_GATE === "false") return true;
    return documents.length > 0 && documents.every((doc) => getGroDocumentVerifyStatus(doc) === 2);
  }, [documents]);

  const callTypeSummary = firstNonEmptyGroDisplay(
    callDetail?.call_type,
    callDetail?.call_type_name,
    card?.typeOfCall,
    callDetail?.call_type_id != null && callDetail.call_type_id !== "" ? String(callDetail.call_type_id) : ""
  );
  const billingEntitySummary = firstNonEmptyGroDisplay(callDetail?.billing_entity);
  let portFromDetail = "";
  if (typeof callDetail?.port === "string") {
    portFromDetail = callDetail.port;
  } else if (callDetail?.port && typeof callDetail.port === "object") {
    portFromDetail =
      [callDetail.port.label, callDetail.port.name]
        .map((x) => (x != null ? String(x).trim() : ""))
        .find(Boolean) || "";
  }
  const portSummary = firstNonEmptyGroDisplay(
    callDetail?.port_name,
    portFromDetail,
    callDetail?.port_id != null && callDetail.port_id !== "" ? String(callDetail.port_id) : ""
  );
  const vesselNameSummary = firstNonEmptyGroDisplay(callDetail?.vessel_name, card?.vesselName);
  const requestedOperatorSummary = resolveGroRequestedOperatorDisplay(callDetail);
  // ETA / ATA / ETD… from the call's own time objects, shown in the header.
  // ETA is only relevant to Vessel Inward Registration and Crew Immigration; other task cards hide it.
  const showEtaFact = isVesselInwardRegistrationStage || isCrewImmigrationStage;
  // Inward Clearance shows the call's ECCI (Expected Commencement of Custom Inspection) instead of ATA.
  const isInwardClearanceStage = String(taskPanelTitle ?? "").trim().toLowerCase() === "inward clearance";
  const callTimeFacts = useMemo(() => {
    const facts = buildGroCallTimeFacts(callDetail?.time_objects);
    const visible = showEtaFact ? facts : facts.filter((fact) => String(fact.label).trim().toUpperCase() !== "ETA");
    if (!isInwardClearanceStage) return visible;
    const ecciFact = {
      label: "Expected Commencement of Custom Inspection",
      title: "Expected Commencement of Custom Inspection",
      value: formatGroDateTimeDisplay(callDetail?.ecci),
      icon: "time",
    };
    const ataIndex = visible.findIndex((fact) => String(fact.label).trim().toUpperCase() === "ATA");
    if (ataIndex === -1) return [...visible, ecciFact];
    return visible.map((fact, index) => (index === ataIndex ? ecciFact : fact));
  }, [callDetail, showEtaFact, isInwardClearanceStage]);
  const assignedUserReadOnlySummary = resolveGroAssignedUserDisplayName(
    callDetail,
    assignedUserId || resolveGroAssignedUserIdFromDetail(callDetail),
    groUserOptions
  );
  const assignedUserSelectOptions = groUserOptions;

  const resetExtraStageFileInputs = useCallback(() => {
    Object.values(extraStageFileInputRefs.current).forEach((el) => {
      if (el) el.value = "";
    });
  }, []);

  // Rebuilds the popover's field values from the last-fetched get_task_details response, rather than
  // blanking them — closing/reopening the popover (e.g. via Cancel or switching tabs) must not lose
  // previously saved values, since taskDetails only refetches when call/card/task id changes.
  const getSavedInwardFieldsSnapshot = useCallback(
    (overrideTaskDetails) => {
      const details = overrideTaskDetails !== undefined ? overrideTaskDetails : taskDetails;
      const savedTimeObjectValues =
        details && timeObjects.length > 0
          ? applyGroSavedTimeObjectValues(timeObjects, details.time_objects)
          : {};
      const savedStage11TimeObjectValues =
        details && groStageId === 10 && stage11TimeObjects.length > 0
          ? applyGroSavedTimeObjectValues(stage11TimeObjects, details.time_objects)
          : {};
      const { scalarValues, fileInfo } =
        details && groStageId != null
          ? extractGroSavedExtraStageFields(groStageId, details)
          : { scalarValues: {}, fileInfo: {} };
      const savedTaskFields = Array.isArray(details?.task_fields) ? details.task_fields : [];
      return {
        taskFieldValues: buildGroTaskFieldValues(savedTaskFields),
        taskFieldExistingFiles: buildGroTaskFieldExistingFiles(savedTaskFields),
        timeObjectValues: savedTimeObjectValues,
        stage11TimeObjectValues: savedStage11TimeObjectValues,
        extraStageFields: { ...createEmptyExtraStageFields(), ...scalarValues },
        fileInfo: fileInfo ?? {},
      };
    },
    [taskDetails, timeObjects, stage11TimeObjects, groStageId]
  );

  const resetInwardClearanceFields = (overrideTaskDetails) => {
    const saved = getSavedInwardFieldsSnapshot(overrideTaskDetails);
    setTimeObjectValues(saved.timeObjectValues);
    setTimeObjectErrors({});
    setStage11TimeObjectValues(saved.stage11TimeObjectValues);
    setStage11TimeObjectErrors({});
    setExtraStageFields(saved.extraStageFields);
    setExtraStageFieldErrors({});
    setExistingStageFiles(saved.fileInfo);
    setTaskFieldValues(saved.taskFieldValues);
    setTaskFieldErrors({});
    setTaskFieldExistingFiles(saved.taskFieldExistingFiles);
    resetExtraStageFileInputs();
  };

  /**
   * Re-fetches get_call_detail_by_id and re-binds the whole card (documents, saved values, time
   * fields, header) — call after every save/verify. Returns the fresh taskDetails (or null).
   */
  const refreshTaskDetails = useCallback(async () => {
    if (callId == null || callId === "" || cardId == null || cardId === "") return null;
    try {
      const res = await groService.getCallDetailById(callId, cardId);
      return applyCallDetailResponse(res).taskDetails;
    } catch {
      return null;
    }
  }, [callId, cardId, applyCallDetailResponse]);

  const handleTimeObjectChange = useCallback(
    (fieldKey) =>
      ({ date, time }) => {
        const normalizedDate = date || "";
        const normalizedTime = time != null && time !== "" ? String(time).slice(0, 5) : "";
        setTimeObjectValues((prev) => ({
          ...prev,
          [fieldKey]: { date: normalizedDate, time: normalizedTime },
        }));
        setTimeObjectErrors((prev) => {
          if (!prev?.[fieldKey]) return prev;
          if (!normalizedDate || !normalizedTime) return prev;
          const next = { ...prev };
          delete next[fieldKey];
          return next;
        });
      },
    []
  );

  const handleStage11TimeObjectChange = useCallback(
    (fieldKey) =>
      ({ date, time }) => {
        const normalizedDate = date || "";
        const normalizedTime = time != null && time !== "" ? String(time).slice(0, 5) : "";
        setStage11TimeObjectValues((prev) => ({
          ...prev,
          [fieldKey]: { date: normalizedDate, time: normalizedTime },
        }));
        setStage11TimeObjectErrors((prev) => {
          if (!prev?.[fieldKey]) return prev;
          if (!normalizedDate || !normalizedTime) return prev;
          const next = { ...prev };
          delete next[fieldKey];
          return next;
        });
      },
    []
  );

  /** Clock icon next to a time-object field: stamps "now" and saves just that one field via arrival/save_arrival_document. */
  const captureTimeObjectNow = useCallback(
    async (item, fieldKey, applyLocalChange) => {
      // Popover Save in flight — don't race it with a single-field save.
      if (isSavingArrivalDocument) return;
      if (callId == null || callId === "" || !taskId) {
        notify("Call id or task id is missing.", "error");
        return;
      }
      const nowParts = resolveGroNowDateTimeParts();

      setCapturingTimeObjectKey(fieldKey);
      try {
        const formData = new FormData();
        formData.append("call_id", String(callId));
        formData.append("task_id", String(taskId));
        formData.append(
          "time_objects",
          JSON.stringify(buildGroArrivalTimeObjectsPayload([item], { [fieldKey]: nowParts }))
        );
        await saveArrivalDocument({ formData });
        applyLocalChange(nowParts);
        await refreshTaskDetails();
        const label = String(item?.time_object ?? "Time").trim() || "Time";
        notify(`${label} captured.`, "success");
      } catch (err) {
        notify(groApiErrorMessage(err, "Failed to capture time."), "error");
      } finally {
        setCapturingTimeObjectKey(null);
      }
    },
    [callId, taskId, saveArrivalDocument, refreshTaskDetails, isSavingArrivalDocument]
  );

  const buildInwardTimeObjectField = useCallback(
    (item) => {
      const valueKey = resolveGroTimeObjectValueKey(item);
      if (!valueKey) return null;
      const label = String(item?.time_object ?? "").trim() || "Date & Time";
      const isRequired = String(item?.is_required ?? "0") === "1";
      const fieldValue = timeObjectValues?.[valueKey] ?? { date: "", time: "" };
      return {
        fieldKey: valueKey,
        label,
        isRequired,
        pickerParts: fieldValue,
        onDateTimeChange: handleTimeObjectChange(valueKey),
        error: timeObjectErrors?.[valueKey] ?? "",
        // Capture-now (clock) icon: stamps "now" and saves just this time object, on every stage.
        onCaptureNow: () => captureTimeObjectNow(item, valueKey, handleTimeObjectChange(valueKey)),
        capturing: capturingTimeObjectKey === valueKey,
      };
    },
    [
      timeObjectValues,
      timeObjectErrors,
      handleTimeObjectChange,
      captureTimeObjectNow,
      capturingTimeObjectKey,
    ]
  );

  const inwardTimeObjectFields = useMemo(
    () =>
      (Array.isArray(timeObjects) ? timeObjects : [])
        .map(buildInwardTimeObjectField)
        .filter(Boolean),
    [timeObjects, buildInwardTimeObjectField]
  );

  // task.generated_documents.batches (Crew Immigration): each "generated" batch shows its saved letters.
  const crewImmigrationGeneratedBatches = useMemo(() => {
    const batches = taskDetails?.generated_document?.batches;
    return Array.isArray(batches) ? batches : null;
  }, [taskDetails]);

  // Per-batch status for the batch tabs: generated (letters PDF generated), else
  // done (every time field set), progress (some), pending.
  const crewImmigrationBatchStatus = useMemo(() => {
    const status = {};
    crewImmigrationBatchOptions.forEach((batch) => {
      if (findGeneratedBatch(crewImmigrationGeneratedBatches, batch)) {
        status[batch] = "generated";
        return;
      }
      const keys = filterGroTimeObjectsForBatch(timeObjects, batch, crewImmigrationBatchOptions)
        .map(resolveGroTimeObjectValueKey)
        .filter(Boolean);
      const filled = keys.filter((key) => String(timeObjectValues?.[key]?.date ?? "").trim()).length;
      status[batch] =
        keys.length === 0 || filled === 0 ? "pending" : filled === keys.length ? "done" : "progress";
    });
    return status;
  }, [timeObjects, timeObjectValues, crewImmigrationBatchOptions, crewImmigrationGeneratedBatches]);


  const stage11InwardTimeObjectFields = useMemo(
    () =>
      (Array.isArray(stage11TimeObjects) ? stage11TimeObjects : [])
        .map((item) => {
          const valueKey = resolveGroTimeObjectValueKey(item);
          if (!valueKey) return null;
          const label = String(item?.time_object ?? "").trim() || "Date & Time";
          const isRequired = String(item?.is_required ?? "0") === "1";
          const fieldValue = stage11TimeObjectValues?.[valueKey] ?? { date: "", time: "" };
          return {
            fieldKey: valueKey,
            label,
            isRequired,
            pickerParts: fieldValue,
            onDateTimeChange: handleStage11TimeObjectChange(valueKey),
            error: stage11TimeObjectErrors?.[valueKey] ?? "",
          };
        })
        .filter(Boolean),
    [stage11TimeObjects, stage11TimeObjectValues, stage11TimeObjectErrors, handleStage11TimeObjectChange]
  );

  const handleExtraStageFieldChange = useCallback((field, value) => {
    setExtraStageFields((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "crew_immigration_status" && value !== GRO_CREW_IMMIGRATION_STATUS.ON_HOLD) {
        next.on_hold_reason = "";
      }
      if (field === "custom_inspection_status" && value !== GRO_CUSTOM_INSPECTION_STATUS.FAILED) {
        next.failed_reason = "";
      }
      return next;
    });
    setExtraStageFieldErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      if (field === "crew_immigration_status") delete next.on_hold_reason;
      if (field === "custom_inspection_status") delete next.failed_reason;
      return next;
    });
  }, []);

  const handleExtraStageFileChange = useCallback((field, file) => {
    setExtraStageFields((prev) => ({ ...prev, [field]: file }));
    setExtraStageFieldErrors((prev) => {
      if (!prev?.[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);


  const extraStageFieldsContent = useMemo(() => {
    if (!groStageHasExtraFields(groStageId)) return null;

    // Only the Submit button shows the saving state; the fields stay as they are.
    const isDisabled = false;

    const commonProps = {
      values: extraStageFields,
      errors: extraStageFieldErrors,
      onFieldChange: handleExtraStageFieldChange,
      onFileChange: handleExtraStageFileChange,
      fileInputRefs: extraStageFileInputRefs,
      existingFiles: existingStageFiles,
      disabled: isDisabled,
    };

    const renderTimeObjectField = (field) => (
      <div
        key={field.fieldKey}
        className={`gro-inward-popover-field gro-inward-popover-datetime-full${field.error ? " gro-inward-popover-field--error" : ""}`}
      >
        <span className="gro-inward-popover-label">
          {field.label}{field.isRequired ? <span className="text-danger"> *</span> : null}
        </span>
        <div className="gro-inward-popover-datetime-row">
          <DateTimePickerField
            dateValue={field.pickerParts?.date ?? ""}
            timeValue={field.pickerParts?.time ?? ""}
            onDateTimeChange={field.onDateTimeChange}
            placeholder="DD/MM/YYYY HH:mm"
            popperClassName="gro-inward-datetime-popper"
            disabled={isDisabled}
            hasError={Boolean(field.error)}
          />
          {field.onCaptureNow ? (
            <button
              type="button"
              className="gro-inward-time-capture-btn"
              title={`Set ${field.label} to now`}
              aria-label={`Set ${field.label} to now`}
              disabled={isDisabled || field.capturing}
              aria-busy={field.capturing || undefined}
              onClick={field.onCaptureNow}
            >
              {field.capturing ? (
                <span className="spinner-border spinner-border-sm gro-inward-time-capture-spinner" aria-hidden="true" />
              ) : (
                <FiClock size={16} />
              )}
            </button>
          ) : null}
        </div>
        {field.error ? <span className="gro-inward-popover-field-error">{field.error}</span> : null}
      </div>
    );

    if (groStageId === 10) {
      return (
        <>
          <div className={`gro-inward-popover-field${extraStageFieldErrors?.mwp_application_no ? " gro-inward-popover-field--error" : ""}`}>
            <span className="gro-inward-popover-label">MWP Application No</span>
            <input
              type="text"
              className="gro-inward-popover-input"
              placeholder="Enter MWP application no"
              value={extraStageFields?.mwp_application_no ?? ""}
              disabled={isDisabled}
              onChange={(e) => handleExtraStageFieldChange("mwp_application_no", e.target.value)}
            />
            {extraStageFieldErrors?.mwp_application_no ? (
              <span className="gro-inward-popover-field-error">{extraStageFieldErrors.mwp_application_no}</span>
            ) : null}
          </div>
          {timeObjectsLoading ? (
            <div className="gro-inward-popover-field">
              <span className="gro-inward-popover-label gro-inward-popover-loading">Loading time fields…</span>
            </div>
          ) : inwardTimeObjectFields.map(renderTimeObjectField)}
          <GroPopoverStageExtraFields stageId={10} {...commonProps} />
          {stage11InwardTimeObjectFields.map(renderTimeObjectField)}
          <GroPopoverStageExtraFields stageId={11} {...commonProps} />
        </>
      );
    }

    return <GroPopoverStageExtraFields stageId={groStageId} {...commonProps} />;
  }, [
    groStageId,
    extraStageFields,
    extraStageFieldErrors,
    handleExtraStageFieldChange,
    handleExtraStageFileChange,
    inwardTimeObjectFields,
    stage11InwardTimeObjectFields,
    timeObjectsLoading,
    existingStageFiles,
  ]);

  const handleTaskFieldChange = useCallback((fieldKey, value) => {
    setTaskFieldValues((prev) => ({ ...prev, [fieldKey]: value }));
    setTaskFieldErrors((prev) => {
      if (!prev?.[fieldKey]) return prev;
      const next = { ...prev };
      delete next[fieldKey];
      return next;
    });
  }, []);

  /**
   * SADAD / MWP Subscription SADAD / Marine Work Permit: on file choose, the backend reads the
   * document (sadad/read_*) and stores what it extracts; then get_call_detail_by_id is re-fetched
   * and the extracted values are bound into the form (non-blank saved values overwrite the inputs,
   * other in-progress edits are kept).
   */
  const readTaskDocument = useCallback(
    async (field, file) => {
      const key = field?.field_key;
      const readEndpoint = resolveGroReadDocumentEndpoint(field);
      if (!key || !readEndpoint || !(file instanceof File)) return;
      if (callId == null || callId === "" || !taskId) {
        notify("Call id or task id is missing.", "error");
        return;
      }
      const label = String(field.label ?? "").trim() || "Document";
      const readFormData = new FormData();
      readFormData.append("file", file);
      readFormData.append("call_id", String(callId));
      setCapturingTimeObjectKey(key);
      try {
        await groService.readMwpDocument(readEndpoint, readFormData);
        const freshDetails = await refreshTaskDetails();
        if (freshDetails) {
          const saved = getSavedInwardFieldsSnapshot(freshDetails);
          const isFilled = (value) =>
            value != null &&
            value !== "" &&
            !(typeof value === "object" && !(value instanceof File) && !value.date);
          setTaskFieldValues((prev) => {
            const next = { ...prev };
            Object.entries(saved.taskFieldValues).forEach(([fieldKey, value]) => {
              if (isFilled(value)) next[fieldKey] = value;
            });
            return next;
          });
          setTaskFieldExistingFiles(saved.taskFieldExistingFiles);
          setTimeObjectValues((prev) => {
            const next = { ...prev };
            Object.entries(saved.timeObjectValues).forEach(([fieldKey, value]) => {
              if (isFilled(value)) next[fieldKey] = value;
            });
            return next;
          });
        }
        notify(`${label} read successfully.`, "success");
      } catch (err) {
        notify(groApiErrorMessage(err, `Failed to read ${label}.`), "error");
      } finally {
        setCapturingTimeObjectKey(null);
      }
    },
    [callId, taskId, refreshTaskDetails, getSavedInwardFieldsSnapshot]
  );

  /** Task-field change; a chosen SADAD / MWP document is also read straight away. */
  const handleDynamicTaskFieldChange = useCallback(
    (fieldKey, value) => {
      handleTaskFieldChange(fieldKey, value);
      if (!(value instanceof File)) return;
      const field = taskFields.find((item) => item?.field_key === fieldKey);
      if (field && resolveGroReadDocumentEndpoint(field)) readTaskDocument(field, value);
    },
    [handleTaskFieldChange, taskFields, readTaskDocument]
  );

  /**
   * Clock icon next to a date-time task field: saves just that field ("now") via
   * arrival/save_arrival_document, like the time-object clock does.
   */
  const saveTaskField = useCallback(
    async (field, value) => {
      const key = field?.field_key;
      if (!key || isSavingArrivalDocument || capturingTimeObjectKey != null) return;
      if (callId == null || callId === "" || !taskId) {
        notify("Call id or task id is missing.", "error");
        return;
      }

      const formData = new FormData();
      formData.append("call_id", String(callId));
      formData.append("task_id", String(taskId));
      appendGroTaskFieldsToFormData(formData, [field], { [key]: value });
      if (!formData.has(key)) {
        notify(`Enter ${field.label || "a value"} before saving.`, "warn");
        return;
      }
      setCapturingTimeObjectKey(key);
      try {
        await saveArrivalDocument({ formData });
        handleTaskFieldChange(key, value);
        await refreshTaskDetails();
        const label = String(field.label ?? "").trim() || "Field";
        notify(`${label} ${isGroDateTimeFieldType(field.field_type) ? "captured" : "saved"}.`, "success");
      } catch (err) {
        notify(groApiErrorMessage(err, "Failed to save."), "error");
      } finally {
        setCapturingTimeObjectKey(null);
      }
    },
    [
      callId,
      taskId,
      saveArrivalDocument,
      refreshTaskDetails,
      isSavingArrivalDocument,
      capturingTimeObjectKey,
      handleTaskFieldChange,
    ]
  );

  const inwardTimeObjectFieldsByKey = useMemo(
    () => Object.fromEntries(inwardTimeObjectFields.map((field) => [field.fieldKey, field])),
    [inwardTimeObjectFields]
  );

  // Task cards with many fields (more than the compact two) open as a tabbed page, not a popover.
  const usesTaskFieldsPage = hasDynamicFields && taskFieldOrder.length > 2;

  // Every task-card popover, built from `task.fields` (task fields + time objects, in API order).
  const dynamicFieldsContent = hasDynamicFields ? (
    <GroDynamicPopoverFields
      order={taskFieldOrder}
      timeObjectFieldsByKey={inwardTimeObjectFieldsByKey}
      timeObjectsLoading={timeObjectsLoading}
      values={taskFieldValues}
      errors={taskFieldErrors}
      existingFiles={taskFieldExistingFiles}
      onChange={handleDynamicTaskFieldChange}
      fileInputRefs={extraStageFileInputRefs}
      onSaveTaskField={saveTaskField}
      savingKey={capturingTimeObjectKey}
    />
  ) : null;

  /**
   * Validates and builds the save_arrival_document FormData for the dynamic `task.fields` popover:
   * time objects go in the `time_objects` JSON, every task field under its own field_key.
   * Returns null (after showing errors) when a required field is missing.
   */
  const buildDynamicFieldsFormData = useCallback(() => {
    const timeErrors = validateGroRequiredTimeObjects(timeObjects, timeObjectValues);
    const fieldErrors = validateGroTaskFields(taskFields, taskFieldValues, taskFieldExistingFiles);
    setTimeObjectErrors(timeErrors);
    setTaskFieldErrors(fieldErrors);
    if (Object.keys(timeErrors).length > 0 || Object.keys(fieldErrors).length > 0) {
      notify("Please fill in all required fields.", "warn");
      return null;
    }
    const formData = new FormData();
    formData.append("call_id", String(callId));
    formData.append("task_id", String(taskId));
    formData.append(
      "time_objects",
      JSON.stringify(buildGroArrivalTimeObjectsPayload(timeObjects, timeObjectValues))
    );
    appendGroTaskFieldsToFormData(formData, taskFields, taskFieldValues);
    return formData;
  }, [callId, taskId, timeObjects, timeObjectValues, taskFields, taskFieldValues, taskFieldExistingFiles]);

  // Switching to another card clears the popover's editable values. The time-object fields
  // (task.stage_time_objects) and saved values (taskDetails) both come from get_call_detail_by_id,
  // bound in applyCallDetailResponse; the effect below copies saved values into the editable state.
  useEffect(() => {
    setTimeObjectValues({});
    setTimeObjectErrors({});
    setStage11TimeObjectValues({});
    setStage11TimeObjectErrors({});
    setExtraStageFields(createEmptyExtraStageFields());
    setExtraStageFieldErrors({});
    setExistingStageFiles({});
    setTaskFieldValues({});
    setTaskFieldErrors({});
    setTaskFieldExistingFiles({});
    resetExtraStageFileInputs();
  }, [callId, cardId, taskId, resetExtraStageFileInputs]);

  // Copies the saved task-field values into the editable state (without overwriting edits in progress).
  useEffect(() => {
    const savedFields = Array.isArray(taskDetails?.task_fields) ? taskDetails.task_fields : [];
    if (savedFields.length === 0) return;
    const saved = buildGroTaskFieldValues(savedFields);
    setTaskFieldValues((prev) => {
      const next = { ...prev };
      Object.entries(saved).forEach(([key, value]) => {
        const current = next[key];
        const isBlank =
          current == null ||
          current === "" ||
          (typeof current === "object" && !(current instanceof File) && !current.date);
        if (isBlank) next[key] = value;
      });
      return next;
    });
    setTaskFieldExistingFiles(buildGroTaskFieldExistingFiles(savedFields));
  }, [taskDetails]);

  useEffect(() => {
    if (!taskDetails || groStageId == null) return;

    if (timeObjects.length > 0) {
      const saved = applyGroSavedTimeObjectValues(timeObjects, taskDetails.time_objects);
      if (Object.keys(saved).length > 0) {
        setTimeObjectValues((prev) => {
          const next = { ...prev };
          Object.entries(saved).forEach(([key, value]) => {
            if (!next[key]?.date) next[key] = value;
          });
          return next;
        });
      }
    }

    if (groStageId === 10 && stage11TimeObjects.length > 0) {
      const savedStage11 = applyGroSavedTimeObjectValues(stage11TimeObjects, taskDetails.time_objects);
      if (Object.keys(savedStage11).length > 0) {
        setStage11TimeObjectValues((prev) => {
          const next = { ...prev };
          Object.entries(savedStage11).forEach(([key, value]) => {
            if (!next[key]?.date) next[key] = value;
          });
          return next;
        });
      }
    }

    const { scalarValues, fileInfo } = extractGroSavedExtraStageFields(groStageId, taskDetails);
    if (Object.keys(scalarValues).length > 0) {
      setExtraStageFields((prev) => {
        const next = { ...prev };
        Object.entries(scalarValues).forEach(([key, value]) => {
          if (!next[key]) next[key] = value;
        });
        return next;
      });
    }
    setExistingStageFiles(fileInfo);
  }, [taskDetails, timeObjects, stage11TimeObjects, groStageId]);

  useEffect(() => {
    setPassRequestsState({ callId: null, cg: undefined, zawil: undefined });
    setPassRequestsError(null);
    setPassRequestsLoading(false);
  }, [callId]);

  useEffect(() => {
    if (!callDetail) return;
    setAssignedUserId(resolveGroAssignedUserIdFromDetail(callDetail));
    setAssignedUserError("");
  }, [callDetail]);

  useEffect(() => {
    if (!showAssignedUserSelect) {
      setGroUserOptions([]);
      setGroUsersLoading(false);
      return undefined;
    }
    // Not loaded yet — wait for get_call_detail_by_id.
    if (assignableUsersFromApi == null) return undefined;
    // Normal path: task.assignable_users from get_call_detail_by_id — no extra request.
    if (assignableUsersFromApi.length > 0) {
      setGroUserOptions(assignableUsersFromApi);
      setGroUsersLoading(false);
      return undefined;
    }
    // Fallback only when the bind API returned no users for a supervisor viewer.
    const portId = Number(groPortId);
    if (!Number.isFinite(portId) || portId <= 0) {
      setGroUserOptions([]);
      setGroUsersLoading(false);
      return undefined;
    }
    let cancelled = false;
    setGroUsersLoading(true);
    userService
      .getUsersByRole({ role_id: assigneeRoleId, port_id: portId })
      .then((res) => {
        if (!cancelled) setGroUserOptions(parseGroUsersByRoleResponse(res));
      })
      .catch(() => {
        if (!cancelled) setGroUserOptions([]);
      })
      .finally(() => {
        if (!cancelled) setGroUsersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showAssignedUserSelect, groPortId, assigneeRoleId, assignableUsersFromApi]);

  useImperativeHandle(
    ref,
    () => ({
      validate: () => {
        if (!showAssignedUserSelect) {
          setAssignedUserError("");
          return null;
        }
        if (!String(assignedUserId ?? "").trim()) {
          const message = "Assigned User is required.";
          setAssignedUserError(message);
          return message;
        }
        setAssignedUserError("");
        return null;
      },
    }),
    [showAssignedUserSelect, assignedUserId]
  );

  useEffect(() => {
    if (hidePassTabs) return;
    if (groMainView === GRO_MAIN_VIEWS.inward) return;
    if (callId == null || callId === "") {
      setPassRequestsError("Unable to load pass requests: missing call id.");
      return;
    }
    if (passRequestsState.callId === callId && passRequestsState.cg !== undefined) return;

    let cancelled = false;
    setPassRequestsLoading(true);
    setPassRequestsError(null);

    const run = async () => {
      try {
        const res = await groService.getPassRequests(callId);
        if (cancelled) return;
        const parsed = parseGroPassRequestsResponse(res);
        setPassRequestsState({
          callId,
          cg: parsed.cg,
          zawil: parsed.zawil,
        });
      } catch (err) {
        if (!cancelled) {
          setPassRequestsError(groApiErrorMessage(err, "Failed to load pass requests."));
          setPassRequestsState({
            callId,
            cg: [],
            zawil: [],
          });
        }
      } finally {
        if (!cancelled) setPassRequestsLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [hidePassTabs, groMainView, callId, passRequestsState.callId, passRequestsState.cg]);

  const switchGroMainView = useCallback((next) => {
    setGroMainView(next);
    setShowPassBulkPopover(false);
    setBulkPassPopoverRect(null);
    if (next !== GRO_MAIN_VIEWS.inward) {
      setShowInwardClearance(false);
    }
  }, []);

  useEffect(() => {
    if (!hidePassTabs) return;
    if (groMainView === GRO_MAIN_VIEWS.cg || groMainView === GRO_MAIN_VIEWS.zawil) {
      switchGroMainView(GRO_MAIN_VIEWS.inward);
    }
  }, [hidePassTabs, groMainView, switchGroMainView]);

  const selectDocumentsTab = useCallback(() => {
    setGroMainView(GRO_MAIN_VIEWS.inward);
    setShowInwardClearance(false);
    setActiveTab(GRO_ACTIVE_TABS.documents);
  }, []);

  const selectCrewImmigrationTab = useCallback(() => {
    setShowInwardClearance(false);
    setActiveTab(GRO_ACTIVE_TABS.crewImmigration);
  }, []);

  const selectVesselInwardRegistrationTab = useCallback(() => {
    setShowInwardClearance(false);
    setActiveTab(GRO_ACTIVE_TABS.vesselInwardRegistration);
  }, []);

  const selectCrewChangeTab = useCallback(() => {
    setShowInwardClearance(false);
    setActiveTab(GRO_ACTIVE_TABS.crewChange);
  }, []);

  const selectZawilPassTab = useCallback(() => {
    setShowInwardClearance(false);
    setActiveTab(GRO_ACTIVE_TABS.zawilPass);
  }, []);

  const selectCgPassTab = useCallback(() => {
    setShowInwardClearance(false);
    setActiveTab(GRO_ACTIVE_TABS.cgPass);
  }, []);

  const selectCgPassFormTab = useCallback(() => {
    setShowInwardClearance(false);
    setActiveTab(GRO_ACTIVE_TABS.cgPassForm);
  }, []);

  const selectCommentsTab = useCallback(() => {
    setShowInwardClearance(false);
    setActiveTab(GRO_ACTIVE_TABS.comments);
  }, []);

  const retryPassRequests = useCallback(() => {
    setPassRequestsState({ callId: null, cg: undefined, zawil: undefined });
    setPassRequestsError(null);
  }, []);

  const refreshPassRequests = useCallback(async () => {
    if (callId == null || callId === "") return;
    setPassRequestsLoading(true);
    setPassRequestsError(null);
    try {
      const res = await groService.getPassRequests(callId);
      const parsed = parseGroPassRequestsResponse(res);
      setPassRequestsState({ callId, cg: parsed.cg, zawil: parsed.zawil });
    } catch (err) {
      setPassRequestsError(groApiErrorMessage(err, "Failed to load pass requests."));
      setPassRequestsState({ callId, cg: [], zawil: [] });
    } finally {
      setPassRequestsLoading(false);
    }
  }, [callId]);

  const handlePassUploadSubmit = useCallback(
    async (payload) => {
      const list = Array.isArray(payload) ? payload : [payload];
      if (list.length === 0) return;
      try {
        const upload =
          groMainView === GRO_MAIN_VIEWS.cg
            ? groService.uploadCgPass
            : groMainView === GRO_MAIN_VIEWS.zawil
              ? groService.uploadZawilPass
              : null;
        if (!upload) {
          notify("Invalid pass tab.", "error");
          throw new Error("Invalid pass tab.");
        }
        await Promise.all(list.map((fd) => upload(fd)));
        notify(list.length > 1 ? "Passes uploaded successfully." : "Pass uploaded successfully.", "success");
        await refreshPassRequests();
      } catch (err) {
        notify(groApiErrorMessage(err, "Upload failed."), "error");
        throw err;
      }
    },
    [groMainView, refreshPassRequests]
  );

  const passTableForFlat =
    groMainView === GRO_MAIN_VIEWS.cg
      ? passRequestsState.cg
      : groMainView === GRO_MAIN_VIEWS.zawil
        ? passRequestsState.zawil
        : EMPTY_WORK_ORDERS;

  const flatPassRows = useMemo(
    () => flattenGroPassRows(Array.isArray(passTableForFlat) ? passTableForFlat : EMPTY_WORK_ORDERS),
    [passTableForFlat]
  );

  const passWorkOrdersForTable = Array.isArray(passTableForFlat) ? passTableForFlat : EMPTY_WORK_ORDERS;

  const resetBulkPassUploadForm = useCallback(() => {
    setBulkPassForm({ passNo: "", issuePickerParts: { date: "", time: "" }, file: null });
    setBulkPassFormError("");
    if (bulkPassFileInputRef.current) bulkPassFileInputRef.current.value = "";
  }, []);

  const clearPassRowSelection = useCallback(() => {
    setPassSelectedRowIds(new Set());
    setShowPassBulkPopover(false);
    setBulkPassPopoverRect(null);
    resetBulkPassUploadForm();
  }, [resetBulkPassUploadForm]);

  useEffect(() => {
    clearPassRowSelection();
  }, [groMainView, passTableForFlat, clearPassRowSelection]);

  useEffect(() => {
    if (
      (activeTab === GRO_ACTIVE_TABS.crewImmigration && !isCrewImmigrationStage) ||
      (activeTab === GRO_ACTIVE_TABS.vesselInwardRegistration && !isVesselInwardRegistrationStage) ||
      (activeTab === GRO_ACTIVE_TABS.crewChange && !isCrewChangeStage) ||
      (activeTab === GRO_ACTIVE_TABS.zawilPass && !isZawilPassStage) ||
      ((activeTab === GRO_ACTIVE_TABS.cgPass || activeTab === GRO_ACTIVE_TABS.cgPassForm) && !isCgPassStage)
    ) {
      setActiveTab(GRO_ACTIVE_TABS.documents);
    }
  }, [
    activeTab,
    isCrewImmigrationStage,
    isVesselInwardRegistrationStage,
    isCrewChangeStage,
    isZawilPassStage,
    isCgPassStage,
  ]);

  useEffect(() => {
    setCrewImmigrationBatchFilter("");
    setCrewImmigrationBatchOptions([]);
    setCrewImmigrationBatchCounts({});
    setCrewImmigrationBatchesLoaded(false);
    setCrewImmigrationRows([]);
    setCrewImmigrationPagination(null);
    setCrewImmigrationView("list");
  }, [activeTab, callId]);


  useEffect(() => {
    setCrewImmigrationPage(1);
  }, [activeTab, callId, crewImmigrationBatchFilter]);

  // Batch tab list — a dedicated, unpaginated fetch, since the paginated
  // table fetch's `batches` are scoped to whatever crew are on that page
  // (or a single batch once immigration_batch filters it), not the call's
  // full batch set. Mirrors CrewImmigrationDashboard's availableBatches.
  useEffect(() => {
    if (activeTab !== GRO_ACTIVE_TABS.crewImmigration) return undefined;
    if (callId == null || callId === "") return undefined;
    let cancelled = false;
    getImmigrationCrewList(callId, { page: 1, limit: 1000 })
      .then((res) => {
        if (cancelled) return;
        const envelope = res?.data?.data ?? res?.data ?? {};
        setCrewImmigrationBatchOptions(extractImmigrationBatchOptions(envelope));
        setCrewImmigrationBatchCounts(extractImmigrationBatchCounts(envelope));
      })
      .catch(() => {
        if (!cancelled) {
          setCrewImmigrationBatchOptions([]);
          setCrewImmigrationBatchCounts({});
        }
      })
      .finally(() => {
        if (!cancelled) setCrewImmigrationBatchesLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, callId]);

  // Pre-select the first batch tab once options load, matching the previous
  // default of showing the first batch's crew.
  useEffect(() => {
    if (crewImmigrationBatchFilter || crewImmigrationBatchOptions.length === 0) return;
    setCrewImmigrationBatchFilter(crewImmigrationBatchOptions[0]);
  }, [crewImmigrationBatchOptions, crewImmigrationBatchFilter]);

  useEffect(() => {
    if (activeTab !== GRO_ACTIVE_TABS.crewImmigration) return undefined;
    if (callId == null || callId === "") return undefined;
    // Wait for the batch list and its pre-selected batch, so the table loads once —
    // not first unfiltered (all crew) and then again for the batch.
    if (!crewImmigrationBatchesLoaded) return undefined;
    if (crewImmigrationBatchOptions.length > 0 && !crewImmigrationBatchFilter) return undefined;
    let cancelled = false;
    setCrewImmigrationLoading(true);
    getImmigrationCrewList(callId, {
      page: crewImmigrationPage,
      limit: CREW_IMMIGRATION_PAGE_SIZE,
      immigrationBatch: crewImmigrationBatchFilter || undefined,
    })
      .then((res) => {
        if (cancelled) return;
        const envelope = res?.data?.data ?? res?.data ?? {};
        setCrewImmigrationRows(normalizeImmigrationCrewRows(envelope));
        setCrewImmigrationPagination(normalizeImmigrationCrewPagination(envelope));
      })
      .catch(() => {
        if (!cancelled) {
          setCrewImmigrationRows([]);
          setCrewImmigrationPagination(null);
        }
      })
      .finally(() => {
        if (!cancelled) setCrewImmigrationLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeTab,
    callId,
    crewImmigrationPage,
    crewImmigrationBatchFilter,
    crewImmigrationBatchesLoaded,
    crewImmigrationBatchOptions.length,
  ]);

  const handleBulkPassSubmit = useCallback(
    async (e) => {
      e.preventDefault();
      const passNo = String(bulkPassForm.passNo ?? "").trim();
      const issueDate = buildGroPassIssueDateString(bulkPassForm.issuePickerParts);
      const file = bulkPassForm.file;
      const parts = [];
      if (!passNo) parts.push("Pass no is required.");
      if (!issueDate) parts.push("Issue date and time is required.");
      if (!file) parts.push("Document copy is required.");
      if (parts.length > 0) {
        setBulkPassFormError(parts.join(" "));
        return;
      }
      setBulkPassFormError("");

      const targets = Array.from(passSelectedRowIds)
        .map((id) => flatPassRows.find((r) => r.kind === "crew" && groPassCrewRowId(r) === id))
        .filter(Boolean);

      if (targets.length === 0) {
        setBulkPassFormError("No rows selected.");
        return;
      }

      const passVariant = groMainView === GRO_MAIN_VIEWS.cg ? "cg" : "zawil";

      for (const row of targets) {
        const cp = row.crewPassId ?? getGroCrewPassId(row.crew);
        if (passVariant === "cg") {
          if (cp == null || cp === "") {
            setBulkPassFormError("Some selected rows are missing a crew pass id.");
            return;
          }
        } else {
          const woId = row.woId ?? getGroWorkOrderId(row.wo);
          if ((cp == null || cp === "") && (woId == null || woId === "")) {
            setBulkPassFormError("Some selected rows are missing crew pass or work order id.");
            return;
          }
        }
      }

      const forms = targets.map((row) => {
        const fd = new FormData();
        fd.append("pass_no", passNo);
        fd.append("issue_date", issueDate);
        fd.append("document_copy", file);
        const cp = row.crewPassId ?? getGroCrewPassId(row.crew);
        if (passVariant === "cg") {
          fd.append("crew_pass_id", String(cp));
        } else {
          const woId = row.woId ?? getGroWorkOrderId(row.wo);
          if (cp != null && cp !== "") fd.append("crew_pass_id", String(cp));
          else fd.append("wo_id", String(woId));
        }
        return fd;
      });

      setBulkPassSubmitting(true);
      try {
        await handlePassUploadSubmit(forms);
        setShowPassBulkPopover(false);
        setBulkPassPopoverRect(null);
        resetBulkPassUploadForm();
      } catch {
        /* toast in handlePassUploadSubmit */
      } finally {
        setBulkPassSubmitting(false);
      }
    },
    [
      bulkPassForm,
      flatPassRows,
      groMainView,
      handlePassUploadSubmit,
      passSelectedRowIds,
      resetBulkPassUploadForm,
    ]
  );

  const syncBulkPassPopoverRect = useCallback(() => {
    if (bulkPassUploadBtnRef.current) {
      setBulkPassPopoverRect(bulkPassUploadBtnRef.current.getBoundingClientRect());
    }
  }, []);

  useEffect(() => {
    if (!showPassBulkPopover) return undefined;
    syncBulkPassPopoverRect();
    const bump = () => syncBulkPassPopoverRect();
    window.addEventListener("scroll", bump, true);
    window.addEventListener("resize", bump);
    return () => {
      window.removeEventListener("scroll", bump, true);
      window.removeEventListener("resize", bump);
    };
  }, [showPassBulkPopover, syncBulkPassPopoverRect]);

  /** Documents now come from get_call_detail_by_id — same single re-fetch as refreshTaskDetails. */
  const refreshGroDocuments = refreshTaskDetails;

  useEffect(() => {
    setTaskDocumentsData(null);
  }, [taskId, callId]);

  useEffect(() => {
    if (callId == null || callId === "") {
      notify("Unable to load GRO data: missing call id.", "error");
      clearCallDetailBindings();
      return undefined;
    }

    if (cardId == null || cardId === "") {
      notify("Unable to load GRO data: missing card id.", "error");
      clearCallDetailBindings();
      return undefined;
    }

    let cancelled = false;
    const load = async () => {
      setIsGroLoading(true);
      setTimeObjectsLoading(true);
      try {
        // Single task-card bind API: header, documents, saved values, time fields, users.
        // Reuse CardForm's response for this exact card (once) instead of requesting it again.
        const loadKey = `${callId}/${cardId}`;
        const prefetch = prefetchedDetailRef.current;
        const canUsePrefetch =
          prefetch?.response &&
          `${prefetch.callId}/${prefetch.cardId}` === loadKey &&
          prefetchConsumedKeyRef.current !== loadKey;
        let detailRes;
        if (canUsePrefetch) {
          prefetchConsumedKeyRef.current = loadKey;
          detailRes = prefetch.response;
        } else {
          detailRes = await groService.getCallDetailById(callId, cardId);
        }
        if (cancelled) return;
        const parsed = applyCallDetailResponse(detailRes);

        if (!taskId && !parsed.hasTask) {
          // Export calls don't go through the GRO task workflow, so a missing
          // task_id there is expected, not an error — only alarm otherwise.
          if (!isExportCallType(resolveCallTypeId(cardRef.current, null, parsed.detail))) {
            notify("Unable to load documents: missing task id.", "error");
          }
        }
      } catch (err) {
        if (cancelled) return;
        notify(groApiErrorMessage(err, "Failed to load GRO card data."), "error");
        clearCallDetailBindings();
      } finally {
        if (!cancelled) {
          setIsGroLoading(false);
          setTimeObjectsLoading(false);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
    };
    // `card` / `prefetchedDetail` are read through refs: a new card object for the same
    // call/card (parent re-render) must not re-request get_call_detail_by_id.
  }, [callId, cardId, taskId, applyCallDetailResponse, clearCallDetailBindings]);

  const handleInwardCancel = () => {
    setShowInwardClearance(false);
    resetInwardClearanceFields();
  };

  // Saves the common Crew Immigration form. The save API takes one batch per request
  // (`immigration_batch`), so each batch the user filled in is saved in turn; batches left
  // entirely empty are skipped, and a partly filled batch must have all its required fields.
  const submitCrewImmigrationStatus = async () => {
    const groups = new Map();
    (Array.isArray(timeObjects) ? timeObjects : []).forEach((item) => {
      const batch = resolveGroTimeObjectBatch(item);
      if (!groups.has(batch)) groups.set(batch, []);
      groups.get(batch).push(item);
    });

    const hasValue = (item) =>
      String(timeObjectValues?.[resolveGroTimeObjectValueKey(item)]?.date ?? "").trim() !== "";
    const filledGroups = [...groups.entries()].filter(([, items]) => items.some(hasValue));

    if (filledGroups.length === 0) {
      notify("Enter at least one time to update.", "warn");
      return;
    }

    const errors = filledGroups.reduce(
      (acc, [, items]) => ({ ...acc, ...validateGroRequiredTimeObjects(items, timeObjectValues) }),
      {}
    );
    if (Object.keys(errors).length > 0) {
      setTimeObjectErrors(errors);
      notify("Please fill in all required time fields for each batch you update.", "warn");
      return;
    }
    setTimeObjectErrors({});

    try {
      let lastRes = null;
      for (const [batch, items] of filledGroups) {
        const formData = buildGroArrivalSaveFormData({
          callId,
          taskId,
          timeObjects: items,
          timeObjectValues,
          stageId: groStageId,
          extraStageFields: {},
        });
        if (batch) formData.append("immigration_batch", batch);
        // Sequential on purpose: one batch per request, in order.
        lastRes = await saveArrivalDocument({ formData });
      }
      notify(lastRes?.message || "Crew Immigration status updated successfully.", "success");
      const freshTaskDetails = await refreshTaskDetails();
      setShowInwardClearance(false);
      resetInwardClearanceFields(freshTaskDetails);
    } catch (err) {
      notify(groApiErrorMessage(err, "Failed to update Crew Immigration status."), "error");
    }
  };

  const handleInwardSubmit = async () => {
    // A clock capture is still saving — let it finish so Save doesn't overwrite it.
    if (capturingTimeObjectKey != null) return;
    if (callId == null || callId === "") {
      notify("Call id is missing.", "error");
      return;
    }
    if (!taskId) {
      notify("Task id is missing.", "error");
      return;
    }

    // On the Crew Immigration card (any tab), Update Status is one form covering every batch.
    if (hidePassTabs && isCrewImmigrationStage) {
      await submitCrewImmigrationStatus();
      return;
    }
    if (hasDynamicFields) {
      const dynamicFormData = buildDynamicFieldsFormData();
      if (!dynamicFormData) return;
      try {
        const saveRes = await saveArrivalDocument({ formData: dynamicFormData });
        notify(saveRes?.message || "Saved successfully.", "success");
        const freshTaskDetails = await refreshTaskDetails();
        setShowInwardClearance(false);
        resetInwardClearanceFields(freshTaskDetails);
      } catch (err) {
        notify(groApiErrorMessage(err, "Failed to save."), "error");
      }
      return;
    }

    const stageTimeObjects = timeObjects;

    const timeValidationErrors = validateGroRequiredTimeObjects(stageTimeObjects, timeObjectValues);
    if (Object.keys(timeValidationErrors).length > 0) {
      setTimeObjectErrors(timeValidationErrors);
      notify("Please fill in all required time fields.", "warn");
      return;
    }
    setTimeObjectErrors({});

    if (groStageId === 10 && stage11TimeObjects.length > 0) {
      const stage11TimeErrors = validateGroRequiredTimeObjects(stage11TimeObjects, stage11TimeObjectValues);
      if (Object.keys(stage11TimeErrors).length > 0) {
        setStage11TimeObjectErrors(stage11TimeErrors);
        notify("Please fill in all required time fields.", "warn");
        return;
      }
      setStage11TimeObjectErrors({});
    }

    if (groStageHasExtraFields(groStageId)) {
      const extraErrors = validateGroExtraStageFields(groStageId, extraStageFields, existingStageFiles);
      if (Object.keys(extraErrors).length > 0) {
        setExtraStageFieldErrors(extraErrors);
        return;
      }
      setExtraStageFieldErrors({});
    }

    const allTimeObjects = groStageId === 10
      ? [...timeObjects, ...stage11TimeObjects]
      : stageTimeObjects;
    const allTimeObjectValues = groStageId === 10
      ? { ...timeObjectValues, ...stage11TimeObjectValues }
      : timeObjectValues;

    const formData = buildGroArrivalSaveFormData({
      callId,
      taskId,
      timeObjects: allTimeObjects,
      timeObjectValues: allTimeObjectValues,
      stageId: groStageId,
      extraStageFields,
    });

    if (groStageId === 10) {
      appendGroArrivalStageFieldsToFormData(formData, 11, extraStageFields);
    }

    try {
      const saveRes = await saveArrivalDocument({ formData });
      notify(saveRes?.message || "Arrival document saved successfully.", "success");
      // One re-fetch of get_call_detail_by_id refreshes saved values, documents and header.
      const freshTaskDetails = await refreshTaskDetails();
      setShowInwardClearance(false);
      resetInwardClearanceFields(freshTaskDetails);
    } catch (err) {
      notify(groApiErrorMessage(err, "Failed to save arrival document."), "error");
    }
  };

  const canVerifyDocument = useCallback(
    (doc) =>
      doc.document_id != null &&
      callId != null &&
      callId !== "" &&
      taskId != null &&
      taskId !== "" &&
      cardId != null &&
      cardId !== "",
    [callId, taskId, cardId]
  );

  const closeConfirmModal = useCallback(() => {
    if (isSubmittingAction) return;
    setIsConfirmModalOpen(false);
    setSelectedDocument(null);
    setConfirmAction(null);
    setConfirmRemarks("");
  }, [isSubmittingAction]);

  const openConfirmModal = useCallback((doc, action) => {
    if (isSubmittingAction) return;
    if (isFirstColumn) return;
    if (!isGroDocumentAwaitingVerification(doc)) return;
    setSelectedDocument(doc);
    setConfirmAction(action);
    setConfirmRemarks(action === "reject" ? (doc?.remarks ?? "") : "");
    setIsConfirmModalOpen(true);
  }, [isSubmittingAction, isFirstColumn]);

  const handleApproveClick = useCallback(
    (doc) => openConfirmModal(doc, "approve"),
    [openConfirmModal]
  );

  const handleRejectClick = useCallback(
    (doc) => openConfirmModal(doc, "reject"),
    [openConfirmModal]
  );

  const handleConfirmAction = async () => {
    if (!selectedDocument || !confirmAction || isSubmittingAction) return;
    const doc = selectedDocument;
    if (!canVerifyDocument(doc)) {
      notify("This document cannot be updated (missing reference).", "error");
      return;
    }
    if (!isGroDocumentAwaitingVerification(doc)) {
      notify(
        confirmAction === "approve"
          ? "Only uploaded documents can be approved."
          : "Remarks can only be submitted while the document is pending verification.",
        "warn"
      );
      return;
    }
    if (confirmAction === "reject" && !String(confirmRemarks ?? "").trim()) {
      notify("Remarks are required to reject a document.", "warn");
      return;
    }
    const status = confirmAction === "approve" ? 2 : 4;
    const remarks = confirmAction === "approve" ? "" : String(confirmRemarks).trim();
    setIsSubmittingAction(true);
    try {
      await groService.verifyGroDocs({
        call_id: Number(callId),
        task_id: Number(taskId),
        card_id: Number(cardId),
        documents: [
          {
            document_id: Number(doc.document_id),
            status,
            remarks,
          },
        ],
      });
      await refreshGroDocuments();
      notify(confirmAction === "approve" ? "Document verified." : "Document rejected.", "success");
      setIsConfirmModalOpen(false);
      setSelectedDocument(null);
      setConfirmAction(null);
      setConfirmRemarks("");
    } catch (err) {
      notify(
        groApiErrorMessage(err, confirmAction === "approve" ? "Failed to verify document." : "Failed to update document."),
        "error"
      );
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleDocumentDownload = (doc) => {
    const url = doc?.file_url;
    if (!url || String(url).trim() === "") {
      notify("File not available.", "error");
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleGenerateVesselRegistrationPdf = useCallback(async () => {
    if (isGeneratingVesselPdf) return;
    if (callId == null || callId === "") {
      notify("Call id is missing.", "error");
      return;
    }
    if (cardId == null || cardId === "") {
      notify("Card id is missing.", "error");
      return;
    }
    if (!taskId) {
      notify("Task id is missing.", "error");
      return;
    }

    setIsGeneratingVesselPdf(true);
    try {
      await groService.generateVesselRegistrationPdf({
        call_id: Number(callId),
        card_id: Number(cardId),
        role_id: Number(userRoleId),
        task_id: Number(taskId),
        file_name: "Vessel_Registration",
        html: vesselRegistrationRef.current?.getPreviewHtml(),
        values: vesselRegistrationRef.current?.getFormValues?.() ?? null,
      });

      const detailRes = await groService.getCallDetailById(callId, cardId);
      const freshDocuments = applyCallDetailResponse(detailRes).documents;
      const vesselRegDoc = freshDocuments.find(
        (d) => String(d?.document_name ?? "").trim().toLowerCase() === "vessel registration"
      );
      const callTaskDocumentId = vesselRegDoc?.call_task_document_id;

      if (callTaskDocumentId == null || String(callTaskDocumentId).trim() === "") {
        notify("Vessel Registration PDF generated successfully.", "success");
        return;
      }

      const pdfRes = await groService.getVesselRegPdf(callTaskDocumentId);
      const url = (pdfRes?.data?.data ?? pdfRes?.data ?? {})?.file_url;
      if (url) window.open(url, "_blank", "noopener,noreferrer");
      // get_vessel_reg_pdf succeeded — re-bind the card (documents, status, header) from
      // get_call_detail_by_id so it reflects the generated PDF.
      await refreshTaskDetails();
      if (!url) {
        notify("Vessel Registration PDF generated, but the file is not available to download.", "warn");
        return;
      }
      notify("Vessel Registration PDF downloaded.", "success");
    } catch (err) {
      notify(groApiErrorMessage(err, "Failed to generate Vessel Registration PDF."), "error");
    } finally {
      setIsGeneratingVesselPdf(false);
    }
  }, [isGeneratingVesselPdf, callId, cardId, taskId, userRoleId, applyCallDetailResponse, refreshTaskDetails]);

  const { generateCgPassPdf, isGenerating: isGeneratingCgPassPdf } = useCgPassPdfReducer((s) => s);

  const handlePrintCgPass = useCallback(
    (html) => {
      if (callId == null || callId === "" || cardId == null || cardId === "" || !taskId) {
        notify("Call, card or task id is missing.", "error");
        return;
      }
      generateCgPassPdf({
        payload: {
          call_id: Number(callId),
          card_id: Number(cardId),
          role_id: Number(userRoleId),
          task_id: Number(taskId),
          html,
        },
        cb: () => refreshGroDocuments?.(),
      });
    },
    [callId, cardId, taskId, userRoleId, generateCgPassPdf, refreshGroDocuments]
  );

  const handlePrintCrewImmigrationBatch = useCallback(
    async ({ batchName, entryHtml, returnHtml }) => {
      if (isGeneratingCrewImmigrationPdf) return;
      if (callId == null || callId === "" || cardId == null || cardId === "" || !taskId) {
        notify("Call, card or task id is missing.", "error");
        return;
      }
      if (!entryHtml && !returnHtml) {
        notify("No letters to print for this batch.", "error");
        return;
      }

      setIsGeneratingCrewImmigrationPdf(true);
      try {
        const res = await groService.generateCrewImmigrationPdf({
          call_id: Number(callId),
          card_id: Number(cardId),
          role_id: Number(userRoleId),
          task_id: Number(taskId),
          batch_name: batchName,
          entry_html: entryHtml,
          return_html: returnHtml,
        });
        const body = res?.data ?? {};
        const result = body?.data && typeof body.data === "object" ? body.data : body;
        if (String(body?.status ?? result?.status ?? "success").toLowerCase() !== "success") {
          notify(body?.message || `Failed to generate the ${batchName} PDF.`, "error");
          return;
        }

        refreshGroDocuments?.();

        if (result?.file_url) {
          window.open(result.file_url, "_blank", "noopener,noreferrer");
          notify(`${result.document_name || `${batchName} letters`} generated.`, "success");
        } else {
          notify(`${batchName} PDF generated, but the file is not available to open.`, "warn");
        }
      } catch (err) {
        notify(groApiErrorMessage(err, `Failed to generate the ${batchName} PDF.`), "error");
      } finally {
        setIsGeneratingCrewImmigrationPdf(false);
      }
    },
    [isGeneratingCrewImmigrationPdf, callId, cardId, taskId, userRoleId, refreshGroDocuments]
  );

  // The upload button is always offered on the Vessel Inward Registration card,
  // whether or not the registration PDF has been generated yet.
  const showDynamicUploadIcon = isVesselInwardRegistrationStage;

  // task.generated_document (Vessel Inward Registration): its saved `html` / `values` drive the preview.
  const vesselRegGeneratedDocument = useMemo(() => {
    const doc = taskDetails?.generated_document;
    return doc && typeof doc === "object" && !Array.isArray(doc) ? doc : null;
  }, [taskDetails]);

  const dynamicUploadButtonLabel = "Upload Signed Document";
  const dynamicUploadTitle = "Upload Signed Document";
  const dynamicUploadShowsTimeFields = true;
  const dynamicUploadTimeFields = inwardTimeObjectFields;

  const vesselRegSignedDocInfo = useMemo(
    () => resolveGroDocumentByName(taskDetails, "Vessel Registration"),
    [taskDetails]
  );

  const openDynamicUploadModal = useCallback(() => {
    setDynamicUploadType("vessel_inward_registration");
    setDynamicUploadFile(null);
    if (dynamicUploadFileInputRef.current) dynamicUploadFileInputRef.current.value = "";
    setShowDynamicUploadModal(true);
  }, []);

  const closeDynamicUploadModal = useCallback(() => {
    if (isDynamicUploadSubmitting) return;
    setShowDynamicUploadModal(false);
    setDynamicUploadFile(null);
    setDynamicUploadType(null);
    if (dynamicUploadFileInputRef.current) dynamicUploadFileInputRef.current.value = "";
    resetInwardClearanceFields();
  }, [isDynamicUploadSubmitting, resetInwardClearanceFields]);

  const handleDynamicUploadFileSelect = useCallback((file) => {
    if (!file) return;
    setDynamicUploadFile(file);
  }, []);

  const handleDynamicUploadSubmit = useCallback(
    async (e) => {
      e?.preventDefault?.();
      if (isDynamicUploadSubmitting) return;
      if (callId == null || callId === "") {
        notify("Call id is missing.", "error");
        return;
      }
      if (!taskId) {
        notify("Task id is missing.", "error");
        return;
      }

      let formData;
      if (hasDynamicFields) {
        formData = buildDynamicFieldsFormData();
        if (!formData) return;
      } else {
        setTimeObjectErrors({});
        formData = new FormData();
        formData.append("call_id", String(callId));
        formData.append("task_id", String(taskId));
        if (dynamicUploadFile) {
          formData.append("vessel_registration_doc", dynamicUploadFile);
        }
        if (dynamicUploadShowsTimeFields) {
          formData.append(
            "time_objects",
            JSON.stringify(buildGroArrivalTimeObjectsPayload(timeObjects, timeObjectValues))
          );
        }
      }

      setIsDynamicUploadSubmitting(true);
      try {
        const saveRes = await saveArrivalDocument({ formData });
        notify(saveRes?.message || "Document uploaded successfully.", "success");
        const freshTaskDetails = await refreshTaskDetails();
        setShowDynamicUploadModal(false);
        setDynamicUploadFile(null);
        setDynamicUploadType(null);
        if (dynamicUploadFileInputRef.current) dynamicUploadFileInputRef.current.value = "";
        resetInwardClearanceFields(freshTaskDetails);
      } catch (err) {
        notify(groApiErrorMessage(err, "Failed to upload document."), "error");
      } finally {
        setIsDynamicUploadSubmitting(false);
      }
    },
    [
      isDynamicUploadSubmitting,
      dynamicUploadFile,
      callId,
      taskId,
      timeObjects,
      timeObjectValues,
      saveArrivalDocument,
      refreshTaskDetails,
      resetInwardClearanceFields,
      dynamicUploadShowsTimeFields,
      hasDynamicFields,
      buildDynamicFieldsFormData,
    ]
  );

  const crewImmigrationTotalCrew = useMemo(
    () => Object.values(crewImmigrationBatchCounts ?? {}).reduce((sum, n) => sum + (Number(n) || 0), 0),
    [crewImmigrationBatchCounts]
  );
  const crewImmigrationSummary =
    crewImmigrationBatchOptions.length > 0
      ? `${crewImmigrationTotalCrew} crew across ${crewImmigrationBatchOptions.length} batch${crewImmigrationBatchOptions.length === 1 ? "" : "es"}`
      : "";

  // Task cards drop the section header row; the Documents / <task> switch and the task's
  // actions live in the panel's brand band instead, so every task card reads the same.
  const isDocumentsTabActive = activeTab === GRO_ACTIVE_TABS.documents;
  const isCommentsTabActive = activeTab === GRO_ACTIVE_TABS.comments;
  const taskTab = isCrewImmigrationStage
    ? { key: GRO_ACTIVE_TABS.crewImmigration, icon: FiUsers, onSelect: selectCrewImmigrationTab, hint: crewImmigrationSummary }
    : isVesselInwardRegistrationStage
      ? { key: GRO_ACTIVE_TABS.vesselInwardRegistration, icon: FiAnchor, onSelect: selectVesselInwardRegistrationTab }
      : isCrewChangeStage
        ? { key: GRO_ACTIVE_TABS.crewChange, icon: FiRepeat, onSelect: selectCrewChangeTab }
        : isZawilPassStage
          ? {
              key: GRO_ACTIVE_TABS.zawilPass,
              icon: FiUsers,
              onSelect: selectZawilPassTab,
              label: "Crew",
              // Crew is the Zawil Pass task's main work: listed first and opened by default.
              leading: true,
              hint: passCrew.length > 0 ? `${passCrew.length} crew` : "",
            }
          : isCgPassStage
            ? {
                key: GRO_ACTIVE_TABS.cgPass,
                icon: FiUsers,
                onSelect: selectCgPassTab,
                label: "Crew",
                leading: true,
                hint: passCrew.length > 0 ? `${passCrew.length} crew` : "",
                // Shown right after the task tab, under the same verification rule.
                extraTabs: [
                  { key: GRO_ACTIVE_TABS.cgPassForm, icon: FiFileText, onSelect: selectCgPassFormTab, label: "Form" },
                ],
              }
            : null;
  // The task tab only appears once every document is verified (hidden, not disabled, before).
  // Zawil / CG Pass (leading tabs) may have no documents at all: the crew list must still show.
  const isTaskTabUnlocked = isAllGroDocumentsVerified || (Boolean(taskTab?.leading) && documents.length === 0);
  const showTaskTab = taskTab != null && isTaskTabUnlocked;
  const taskTabs = taskTab ? [taskTab, ...(taskTab.extraTabs ?? [])] : [];
  // If the task tabs disappear while open (e.g. a document was rejected), fall back to Documents.
  const taskTabKeys = taskTabs.map((tab) => tab.key).join("|");
  useEffect(() => {
    if (isGroLoading || !taskTabKeys || isTaskTabUnlocked) return;
    if (taskTabKeys.split("|").includes(activeTab)) selectDocumentsTab();
  }, [isGroLoading, taskTabKeys, isTaskTabUnlocked, activeTab, selectDocumentsTab]);

  // A leading task tab opens by default once per card (after load); later manual switches stick.
  const isTaskTabLeading = Boolean(taskTab?.leading);
  const selectLeadingTaskTab = taskTab?.onSelect;
  const autoOpenedTaskTabCardRef = useRef(null);
  useEffect(() => {
    if (isGroLoading || !showTaskTab || !isTaskTabLeading) return;
    if (autoOpenedTaskTabCardRef.current === cardId) return;
    autoOpenedTaskTabCardRef.current = cardId;
    selectLeadingTaskTab?.();
  }, [isGroLoading, showTaskTab, isTaskTabLeading, selectLeadingTaskTab, cardId]);

  const taskTabButton = showTaskTab
    ? taskTabs.map(({ key, icon, onSelect, label, hint }) => {
        const TabIcon = icon;
        const isSelected = activeTab === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={isSelected}
            className={`gro-crew-imm-nav-btn${isSelected ? " gro-crew-imm-nav-btn--active" : ""}`}
            onClick={onSelect}
            title={hint || undefined}
          >
            <TabIcon aria-hidden />
            {label || taskPanelTitle}
          </button>
        );
      })
    : null;

  const taskNav = (
    <div className="gro-crew-imm-nav" role="tablist" aria-label={`Documents and ${taskPanelTitle}`}>
      {isTaskTabLeading ? taskTabButton : null}
      <button
        type="button"
        role="tab"
        aria-selected={isDocumentsTabActive}
        className={`gro-crew-imm-nav-btn${isDocumentsTabActive ? " gro-crew-imm-nav-btn--active" : ""}`}
        onClick={selectDocumentsTab}
      >
        <FiFolder aria-hidden />
        Documents
        {!isGroLoading ? <span className="gro-crew-imm-nav-count">{documents.length}</span> : null}
      </button>
      {isTaskTabLeading ? null : taskTabButton}
      {/* Comments are open to every task card, independent of document verification. */}
      <button
        type="button"
        role="tab"
        aria-selected={isCommentsTabActive}
        className={`gro-crew-imm-nav-btn${isCommentsTabActive ? " gro-crew-imm-nav-btn--active" : ""}`}
        onClick={selectCommentsTab}
      >
        <FiMessageSquare aria-hidden />
        Comments
      </button>
    </div>
  );

  const handleAssignedUserChange = useCallback(
    async (e) => {
      const nextUserId = e?.target?.value ?? "";
      const previousUserId = assignedUserId;

      if (!nextUserId) {
        setAssignedUserId("");
        setAssignedUserError("Assigned User is required.");
        return;
      }

      setAssignedUserId(nextUserId);
      setAssignedUserError("");
      setIsAssigningUser(true);

      try {
        await groService.assignTask({
          card_id: cardId,
          user_id: nextUserId,
        });

        notify("Assigned user updated successfully.", "success");
      } catch (err) {
        setAssignedUserId(previousUserId);
        notify(groApiErrorMessage(err, "Failed to assign user."), "error");
      } finally {
        setIsAssigningUser(false);
      }
    },
    [assignedUserId, cardId]
  );

  const bulkPassPopoverStyle =
    showPassBulkPopover && bulkPassPopoverRect != null
      ? computeGroPassUploadPopoverPosition(bulkPassPopoverRect)
      : null;

  const bulkPassPortal =
    showPassBulkPopover &&
      bulkPassPopoverStyle &&
      typeof document !== "undefined" &&
      document.body
      ? createPortal(
        <div
          ref={bulkPassPopoverPortalRef}
          className="gro-pass-upload-popover gro-pass-upload-popover--bulk"
          style={bulkPassPopoverStyle}
          role="presentation"
        >
          <GroPassUploadPopoverForm
            title={groMainView === GRO_MAIN_VIEWS.cg ? "Bulk Upload CG Pass" : "Bulk Upload Zawil Pass"}
            passNo={bulkPassForm.passNo}
            onPassNoChange={(e) => setBulkPassForm((prev) => ({ ...prev, passNo: e.target.value }))}
            issuePickerParts={bulkPassForm.issuePickerParts}
            onIssueDateTimeChange={({ date, time }) =>
              setBulkPassForm((prev) => ({
                ...prev,
                issuePickerParts: {
                  date: date || "",
                  time: time != null && time !== "" ? String(time).slice(0, 5) : "",
                },
              }))
            }
            fileInputRef={bulkPassFileInputRef}
            fileName={bulkPassForm.file?.name}
            onFileInputChange={(e) => setBulkPassForm((prev) => ({ ...prev, file: e.target.files?.[0] ?? null }))}
            onCancel={() => {
              setShowPassBulkPopover(false);
              setBulkPassPopoverRect(null);
              resetBulkPassUploadForm();
            }}
            onSubmit={handleBulkPassSubmit}
            submitting={bulkPassSubmitting}
            formLevelError={bulkPassFormError}
            hasIssueDateError={bulkPassFormError.includes("Issue date")}
            datetimePopperClassName="gro-pass-upload-datetime-popper"
          />
        </div>,
        document.body
      )
      : null;

  // Task actions; on task cards they sit in the panel band, on pass views in the section header.
  const dynamicUploadControl = (
    <div className="gro-inward-anchor">
      <button
        type="button"
        className={`gro-stage-upload-icon-btn${showDynamicUploadModal ? " gro-pass-segment--popover-open" : ""}`}
        title={dynamicUploadTitle}
        aria-label={dynamicUploadTitle}
        aria-expanded={showDynamicUploadModal}
        onClick={showDynamicUploadModal ? closeDynamicUploadModal : openDynamicUploadModal}
      >
        {dynamicUploadButtonLabel}
      </button>
      {showDynamicUploadModal ? (
        <div
          className="gro-inward-popover"
          role="dialog"
          aria-label={dynamicUploadTitle}
        >
          <div className="gro-inward-popover-header">{dynamicUploadTitle}</div>
          <form onSubmit={handleDynamicUploadSubmit}>
            <div className="gro-inward-popover-body">
              {hasDynamicFields ? (
                dynamicFieldsContent
              ) : (
              <>
              {!dynamicUploadShowsTimeFields ? null : timeObjectsLoading ? (
                <div className="gro-inward-popover-field">
                  <span className="gro-inward-popover-label gro-inward-popover-loading">
                    Loading time fields…
                  </span>
                </div>
              ) : (
                <div style={{ display: "contents" }}>
                {dynamicUploadTimeFields.map((field) => (
                  <div
                    key={field.fieldKey}
                    className={`gro-inward-popover-field gro-inward-popover-datetime-full${field.error ? " gro-inward-popover-field--error" : ""}`}
                  >
                    <span className="gro-inward-popover-label">
                      {field.label}
                    </span>
                    <div className="gro-inward-popover-datetime-row">
                      <DateTimePickerField
                        dateValue={field.pickerParts?.date ?? ""}
                        timeValue={field.pickerParts?.time ?? ""}
                        onDateTimeChange={field.onDateTimeChange}
                        placeholder="DD/MM/YYYY HH:mm"
                        popperClassName="gro-inward-datetime-popper"
                        hasError={Boolean(field.error)}
                      />
                    </div>
                    {field.error ? (
                      <span className="gro-inward-popover-field-error">{field.error}</span>
                    ) : null}
                  </div>
                ))}
                </div>
              )}
              <div className="gro-inward-popover-field">
                <span className="gro-inward-popover-label">
                  Signed Document
                </span>
                <div className="gro-premium-upload">
                  <input
                    ref={dynamicUploadFileInputRef}
                    type="file"
                    className="gro-premium-upload-input-hidden"
                    disabled={isDynamicUploadSubmitting}
                    onChange={(e) => handleDynamicUploadFileSelect(e.target.files?.[0] ?? null)}
                  />
                  <button
                    type="button"
                    className="gro-premium-upload-btn"
                    disabled={isDynamicUploadSubmitting}
                    onClick={() => dynamicUploadFileInputRef.current?.click()}
                  >
                    Choose file
                  </button>
                  {dynamicUploadFile ? (
                    <span className="gro-premium-upload-filename" title={dynamicUploadFile.name}>
                      {dynamicUploadFile.name}
                    </span>
                  ) : vesselRegSignedDocInfo ? (
                    <a
                      className="gro-premium-upload-filename gro-premium-upload-filename--uploaded"
                      href={vesselRegSignedDocInfo.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={vesselRegSignedDocInfo.file_name}
                    >
                      {vesselRegSignedDocInfo.file_name}
                    </a>
                  ) : (
                    <span className="gro-premium-upload-filename">No file chosen</span>
                  )}
                </div>
              </div>
              </>
              )}
            </div>
            <div className="gro-inward-popover-footer">
              <button
                type="button"
                className="gro-inward-popover-btn-cancel"
                disabled={isDynamicUploadSubmitting}
                onClick={closeDynamicUploadModal}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="gro-inward-popover-btn-submit"
                disabled={isDynamicUploadSubmitting}
              >
                {isDynamicUploadSubmitting ? "Saving..." : "Submit"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );

  // The task action (Inward Clearance, Bayan…) is hidden — not just disabled — until it can be used:
  // card data loaded, call/task ids known and every document verified. While a save is in flight
  // it stays mounted (disabled) so the open popover doesn't vanish mid-submit.
  const isInwardClearanceAvailable =
    !isGroLoading && callId != null && callId !== "" && Boolean(taskId) && isAllGroDocumentsVerified;

  const inwardClearanceControl = !isInwardClearanceAvailable ? null : (
    <InwardClearanceToolbar
      inwardAnchorRef={inwardAnchorRef}
      showMainFileUpload={false}
      showInwardClearance={showInwardClearance}
      onToggleInwardPopover={() => setShowInwardClearance(!showInwardClearance)}
      inwardActionLabel={inwardPanelLabel}
      inwardPopoverTitle={taskPanelTitle}
      timeObjectFields={hasDynamicFields || groStageId === 10 ? [] : inwardTimeObjectFields}
      timeObjectsLoading={hasDynamicFields || groStageId === 10 ? false : timeObjectsLoading}
      extraStageFieldsContent={hasDynamicFields ? dynamicFieldsContent : extraStageFieldsContent}
      onInwardCancel={handleInwardCancel}
      onInwardSubmit={handleInwardSubmit}
      isSavingInward={isSavingInwardForm}
      // Only the popover's Save button shows the busy state; the toolbar button stays enabled.
      isGroLoadingDisabled={false}
      opensPage={usesTaskFieldsPage}
    />
  );

  // Open task fields page — shown in place of the documents list.
  const taskFieldsPage =
    usesTaskFieldsPage && showInwardClearance ? (
      <GroTaskFieldsPage
        title={taskPanelTitle}
        order={taskFieldOrder}
        timeObjectFieldsByKey={inwardTimeObjectFieldsByKey}
        timeObjectsLoading={timeObjectsLoading}
        values={taskFieldValues}
        errors={taskFieldErrors}
        existingFiles={taskFieldExistingFiles}
        onChange={handleDynamicTaskFieldChange}
        fileInputRefs={extraStageFileInputRefs}
        onSaveTaskField={saveTaskField}
        savingKey={capturingTimeObjectKey}
        onCancel={handleInwardCancel}
        onSubmit={handleInwardSubmit}
        isSaving={isSavingInwardForm}
      />
    ) : null;

  return (
    <div className="gro-card-view">
      <GroCardContextBar
        vesselName={vesselNameSummary}
        vesselMeta={[
          { label: "Owner", value: callDetail?.vessel_owner ?? "" },
        ]}
        facts={[
          { label: "Call Type", value: callTypeSummary },
          { label: "Port", value: portSummary },
          ...callTimeFacts,
          { label: "Billing Entity", value: billingEntitySummary },
          { label: "Requested Operator", value: requestedOperatorSummary },
        ]}
        assignee={
          showAssignedUserSelect ? (
            <GroSummaryFieldCard label="Assigned User" error={assignedUserError}>
              <SearchableSelect
                value={assignedUserId}
                onChange={handleAssignedUserChange}
                options={assignedUserSelectOptions}
                placeholder={groUsersLoading ? "Loading…" : "Select user"}
                searchPlaceholder={deriveSearchPlaceholder("Select user")}
                disabled={groUsersLoading || isGroLoading || isAssigningUser}
                hasError={Boolean(assignedUserError)}
                className="gro-summary-searchable-select"
                menuPortalTarget={typeof document !== "undefined" ? document.body : null}
                menuPosition="fixed"
              />
            </GroSummaryFieldCard>
          ) : mode === "gro" ? (
            <GroSummaryCard label="Assigned User" value={assignedUserReadOnlySummary} />
          ) : null
        }
      />

      <div className="gro-document-section">
        {!hidePassTabs ? (
        <div className="gro-document-header">
          <h3 className="gro-documents-heading">
            Documents
            {groMainView === GRO_MAIN_VIEWS.inward && !isGroLoading ? (
              <span className="gro-documents-count" aria-label={`${documents.length} documents`}>
                {documents.length}
              </span>
            ) : null}
          </h3>
          <div className="gro-document-header-actions gro-document-header-actions--with-segments">
            <div className="gro-pass-segments-row">
              <div
                className="gro-pass-segments"
                role="tablist"
                aria-label={
                  isCustomClearance
                    ? "Documents and Bayan"
                    : `Documents and ${taskPanelTitle}`
                }
              >
                  <>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={groMainView === GRO_MAIN_VIEWS.cg}
                      className={`gro-pass-segment${groMainView === GRO_MAIN_VIEWS.cg ? " gro-pass-segment--active" : ""}`}
                      onClick={() => switchGroMainView(GRO_MAIN_VIEWS.cg)}
                    >
                      CG Pass
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={groMainView === GRO_MAIN_VIEWS.zawil}
                      className={`gro-pass-segment${groMainView === GRO_MAIN_VIEWS.zawil ? " gro-pass-segment--active" : ""}`}
                      onClick={() => switchGroMainView(GRO_MAIN_VIEWS.zawil)}
                    >
                      Zawil Pass
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={groMainView === GRO_MAIN_VIEWS.inward}
                      className={`gro-pass-segment${groMainView === GRO_MAIN_VIEWS.inward ? " gro-pass-segment--active" : ""}`}
                      onClick={selectDocumentsTab}
                    >
                      Documents
                    </button>
                  </>
              </div>
              {!hidePassTabs && showDynamicUploadIcon ? dynamicUploadControl : null}
              {!hidePassTabs && groMainView === GRO_MAIN_VIEWS.inward ? (
                inwardClearanceControl
              ) : !hidePassTabs &&
                (groMainView === GRO_MAIN_VIEWS.cg || groMainView === GRO_MAIN_VIEWS.zawil) &&
                passSelectedRowIds.size > 0 ? (
                <div className="gro-inward-anchor gro-pass-bulk-upload-anchor">
                  <button
                    ref={bulkPassUploadBtnRef}
                    type="button"
                    className={`gro-pass-segment${showPassBulkPopover ? " gro-pass-segment--popover-open" : ""}`}
                    onClick={(e) => {
                      if (showPassBulkPopover) {
                        setShowPassBulkPopover(false);
                        setBulkPassPopoverRect(null);
                        resetBulkPassUploadForm();
                        return;
                      }
                      resetBulkPassUploadForm();
                      setBulkPassPopoverRect(e.currentTarget.getBoundingClientRect());
                      setShowPassBulkPopover(true);
                    }}
                  >
                    Bulk upload
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        ) : null}

        {hidePassTabs && activeTab === GRO_ACTIVE_TABS.comments ? (
          <GroTaskCommentsPanel navigation={taskNav} cardId={cardId} />
        ) : hidePassTabs && activeTab === GRO_ACTIVE_TABS.crewImmigration ? (
          <CrewImmigrationPanel
            rows={crewImmigrationRows}
            batchOptions={crewImmigrationBatchOptions}
            batchCounts={crewImmigrationBatchCounts}
            activeBatch={crewImmigrationBatchFilter}
            onSelectBatch={setCrewImmigrationBatchFilter}
            loading={crewImmigrationLoading || !crewImmigrationBatchesLoaded}
            batchesLoading={!crewImmigrationBatchesLoaded}
            pagination={crewImmigrationPagination}
            onPageChange={setCrewImmigrationPage}
            view={crewImmigrationView}
            onViewChange={setCrewImmigrationView}
            batchStatus={crewImmigrationBatchStatus}
            navigation={taskNav}
            formContent={
              <CrewImmigrationFormView
                portId={groPortId}
                callId={callId}
                activeBatch={crewImmigrationBatchFilter}
                onPrint={handlePrintCrewImmigrationBatch}
                isPrinting={isGeneratingCrewImmigrationPdf}
                generatedBatches={crewImmigrationGeneratedBatches}
              />
            }
          />
        ) : hidePassTabs && activeTab === GRO_ACTIVE_TABS.vesselInwardRegistration ? (
          <VesselInwardRegistrationView
            ref={vesselRegistrationRef}
            onSave={handleGenerateVesselRegistrationPdf}
            isSaving={isGeneratingVesselPdf}
            portId={groPortId}
            callId={callId}
            navigation={taskNav}
            actions={showDynamicUploadIcon ? dynamicUploadControl : null}
            savedHtml={vesselRegGeneratedDocument?.html || null}
            savedValues={vesselRegGeneratedDocument?.values ?? null}
          />
        ) : hidePassTabs && activeTab === GRO_ACTIVE_TABS.crewChange ? (
          <CrewChangePassPanel callId={callId} portId={groPortId} navigation={taskNav} />
        ) : hidePassTabs && activeTab === GRO_ACTIVE_TABS.zawilPass ? (
          <PassCrewPanel
            variant="zawil"
            callId={callId}
            passCrew={passCrew}
            loading={isGroLoading}
            navigation={taskNav}
            onUploaded={refreshTaskDetails}
          />
        ) : hidePassTabs && activeTab === GRO_ACTIVE_TABS.cgPassForm ? (
          <CgPassFormView
            navigation={taskNav}
            portId={groPortId}
            passCrew={passCrew}
            loading={isGroLoading}
            onPrint={handlePrintCgPass}
            isPrinting={isGeneratingCgPassPdf}
          />
        ) : hidePassTabs && activeTab === GRO_ACTIVE_TABS.cgPass ? (
          <PassCrewPanel
            variant="cg"
            callId={callId}
            passCrew={passCrew}
            loading={isGroLoading}
            navigation={taskNav}
            onUploaded={refreshTaskDetails}
          />
        ) : hidePassTabs ? (
          <GroTaskDocumentsPanel
            navigation={taskNav}
            taskTitle={taskPanelTitle}
            actions={
              <>
                {showDynamicUploadIcon ? dynamicUploadControl : null}
                {/* The task's own action (Inward Clearance, Bayan…) only makes sense once there are documents. */}
                {taskTab || documents.length === 0 ? null : inwardClearanceControl}
              </>
            }
            documents={documents}
            isGroLoading={isGroLoading}
            isSubmittingAction={isSubmittingAction}
            showDocumentVerifyActions={!isFirstColumn}
            onApproveClick={handleApproveClick}
            onRejectClick={handleRejectClick}
            content={taskFieldsPage}
          />
        ) : groMainView === GRO_MAIN_VIEWS.inward && taskFieldsPage ? (
          taskFieldsPage
        ) : groMainView === GRO_MAIN_VIEWS.inward ? (
          <InwardClearanceView
            documents={documents}
            isGroLoading={isGroLoading}
            isSubmittingAction={isSubmittingAction}
            showDocumentVerifyActions={!isFirstColumn}
            onApproveClick={handleApproveClick}
            onRejectClick={handleRejectClick}
            onDocumentDownload={handleDocumentDownload}
          />
        ) : (
          <PassRequestsView
            workOrders={passWorkOrdersForTable}
            loading={passRequestsLoading}
            errorMessage={
              groMainView !== GRO_MAIN_VIEWS.inward && passRequestsError
                ? passRequestsError
                : groMainView !== GRO_MAIN_VIEWS.inward && (callId == null || callId === "") && !passRequestsLoading
                  ? "Unable to load pass requests: missing call id."
                  : null
            }
            onRetry={retryPassRequests}
            passVariant={groMainView === GRO_MAIN_VIEWS.cg ? "cg" : "zawil"}
            onPassUploadSubmit={handlePassUploadSubmit}
            selectedRowIds={passSelectedRowIds}
            onRowSelectionToggle={(id) => {
              setPassSelectedRowIds((prev) => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              });
            }}
            onVisiblePageSelectionChange={(ids, checked) => {
              setPassSelectedRowIds((prev) => {
                const next = new Set(prev);
                if (checked) ids.forEach((rowId) => next.add(rowId));
                else ids.forEach((rowId) => next.delete(rowId));
                return next;
              });
            }}
          />
        )}
      </div>
      {bulkPassPortal}
      <DocumentActionConfirmModal
        isOpen={isConfirmModalOpen}
        confirmAction={confirmAction}
        documentName={selectedDocument?.document_name}
        confirmRemarks={confirmRemarks}
        isSubmitting={isSubmittingAction}
        onRemarksChange={(e) => setConfirmRemarks(e.target.value)}
        onCancel={closeConfirmModal}
        onConfirm={handleConfirmAction}
      />
    </div>
  );
});

GROCardView.propTypes = {
  card: PropTypes.object,
  prefetchedDetail: PropTypes.shape({
    callId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    cardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    response: PropTypes.object,
  }),
  mode: PropTypes.oneOf(["gro", "custom"]),
  onHeaderMetaChange: PropTypes.func,
  userRoleId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  selectedTask: PropTypes.shape({
    task_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    taskId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    task_name: PropTypes.string,
    taskName: PropTypes.string,
  }),
};

GROCardView.displayName = "GROCardView";

export default GROCardView;
