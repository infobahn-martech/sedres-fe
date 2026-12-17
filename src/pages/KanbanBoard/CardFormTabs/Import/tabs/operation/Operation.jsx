import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import PropTypes from "prop-types";
import { notify } from "@/components/Toaster";
import DeleteConfirmationModal from "@/components/DeleteConfirmationModal";
import Gateway from "@/gateway/gateway";
import { useCallDetail } from "@/pages/KanbanBoard/CardFormTabs/shared/callDetailContext";
import { TemplateTabPanel } from "@/pages/KanbanBoard/CardFormTabs/shared/components/TemplateFieldsView";
import {
  getTemplateOperationSubtabs,
  isUnmappedTemplateTabId,
  resolveTemplateCallTypeId,
  resolveTemplateTabFieldOptionValue,
} from "@/pages/KanbanBoard/CardFormTabs/shared/utils/callDetailTemplate";
import StageFormSkeleton from "./components/StageFormSkeleton";
import stageTimeMappingService from "@/services/stageTimeMappingService";
import preArrivalInfoService from "@/services/preArrivalInfoService";
import "@/design/scss/operations.scss";
import OperationTabs from "./components/OperationTabs";
import CrewImmigrationDashboard from "./CrewImmigrationDashboard";
import PreArrival from "./PreArrival";
import Arrival from "./Arrival";
import Departure from "./Departure";
import CheckListTab from "./CheckListTab";
import TemplateStageForm from "./TemplateStageForm";
import { buildSendReportRequestBody } from "./components/OperationCommon";
import usePermissions from "@/shared/hooks/usePermissions";
import {
  PERMISSION_MODULES,
  PERMISSION_SUBMODULES,
  PERMISSION_ACTIONS,
} from "@/shared/constants/permissions";
import {
  OPERATION_TABS,
  OPERATION_STAGE_IDS,
  SABER_APPLIED_BY_SEDRES,
  mapEventFields,
  getEventFieldKeyPrefix,
} from "./operationConstants";

// Dummy values for view-only mode
const getDummyValues = () => ({
  expectedArrivalDate: "2024-01-15",
  expectedArrivalTime: "10:30",
  customsInspectionDate: "2024-01-15",
  customsInspectionTime: "11:00",
  immigrationClearanceDate: "2024-01-15",
  immigrationClearanceTime: "12:00",
  inwardClearanceDate: "2024-01-15",
  inwardClearanceTime: "14:00",
  saberUtStatus: SABER_APPLIED_BY_SEDRES,
  saberUtDocumentsAttachments: [
    { name: "SABER_Certificate_001.pdf", size: 245678, type: "application/pdf" },
    { name: "SABER_UT_Document_002.pdf", size: 189234, type: "application/pdf" },
    { name: "Pre_Arrival_Documentation.pdf", size: 312456, type: "application/pdf" },
  ],
  preArrivalDocumentHandling: {
    selectedProcesses: { gro: true, customClearance: true },
    documents: {
      gro: [
        {
          id: "pre-gro-1",
          name: "GRO appointment confirmation",
          is_required: true,
          files: [{ name: "GRO_Appointment.pdf", size: 120400, type: "application/pdf" }],
        },
        { id: "pre-gro-2", name: "Berthing allocation (GRO)", is_required: false, files: [] },
      ],
      customClearance: [
        {
          id: "pre-cc-1",
          name: "Customs import declaration",
          is_required: true,
          files: [{ name: "Customs_Declaration.pdf", size: 98000, type: "application/pdf" }],
        },
        {
          id: "pre-cc-2",
          name: "Bill of lading / cargo manifest",
          is_required: true,
          files: [{ name: "BOL_Manifest.pdf", size: 210000, type: "application/pdf" }],
        },
        { id: "pre-cc-3", name: "Delivery order", is_required: false, files: [] },
      ],
    },
  },
  preArrivalDescription: "<p><strong>Pre-Arrival Summary:</strong></p><p>Vessel is expected to arrive on schedule. All pre-arrival documentation has been submitted and verified. The vessel SS Central Bay is proceeding according to the planned timeline.</p><p><strong>Documentation Status:</strong></p><ul><li>SABER certificate has been approved and uploaded</li><li>Customs inspection documents are ready</li><li>Immigration clearance paperwork is complete</li><li>All required permits have been obtained</li></ul><p><strong>Additional Notes:</strong></p><p>The vessel is currently en route and maintaining good communication. Weather conditions are favorable for arrival. All port services have been notified and are on standby. The crew is prepared for the arrival procedures.</p>",
  weatherForecast: "Normal weather",
  coordinates: "24.7136° N, 46.6753° E",
  actualArrivalDate: "2024-01-15",
  actualArrivalTime: "10:35",
  customInspectionCommencedDate: "2024-01-15",
  customInspectionCommencedTime: "11:05",
  customInspectionCompletedDate: "2024-01-15",
  customInspectionCompletedTime: "13:30",
  customInspectionStatus: "Passed",
  crewImmigrationCommencedDate: "2024-01-15",
  crewImmigrationCommencedTime: "12:05",
  crewImmigrationStatus: "Completed",
  crewImmigrationCompletedDate: "2024-01-15",
  crewImmigrationCompletedTime: "13:00",
  vesselInwardFormalitiesCompletedDate: "2024-01-15",
  vesselInwardFormalitiesCompletedTime: "14:15",
  marineWorkPermitAppliedDate: "2024-01-15",
  marineWorkPermitAppliedTime: "14:30",
  marineWorkPermitIssuedDate: "2024-01-15",
  marineWorkPermitIssuedTime: "15:00",
  marineWorkPermitExpiresDate: "2024-02-15",
  marineWorkPermitExpiresTime: "15:00",
  arrivalDocumentsAttachments: [
    { name: "Vessel_Inward_Clearance_001.pdf", size: 456789, type: "application/pdf" },
    { name: "Marine_Work_Permit_002.pdf", size: 321456, type: "application/pdf" },
    { name: "Custom_Inspection_Report.pdf", size: 234567, type: "application/pdf" },
    { name: "Immigration_Clearance_Document.pdf", size: 198765, type: "application/pdf" },
  ],
  arrivalDescription: "<p><strong>Arrival Summary:</strong></p><p>Vessel arrived on time. All clearance procedures completed successfully. The vessel SS Central Bay docked at the designated berth without any issues.</p><p><strong>Clearance Status:</strong></p><ul><li>Custom inspection: Passed without any discrepancies</li><li>Crew immigration: Completed for all crew members</li><li>Vessel inward formalities: Successfully completed</li><li>Marine work permit: Issued and valid until expiration date</li></ul><p><strong>Operational Notes:</strong></p><p>All required documentation has been submitted and verified. The vessel is now cleared for operations. Port services have been notified and are ready to commence. Weather conditions were favorable during arrival. All safety protocols were followed during the docking procedure.</p>",
  outwardClearanceRequestReceivedDate: "2024-01-20",
  outwardClearanceRequestReceivedTime: "09:00",
  outwardClearanceIssuedDate: "2024-01-20",
  outwardClearanceIssuedTime: "10:00",
  outwardClearanceDeliveredDate: "2024-01-20",
  outwardClearanceDeliveredTime: "10:30",
  vesselSailedDate: "2024-01-20",
  vesselSailedTime: "11:00",
  nextPort: "Jeddah Port",
  departureAttachments: [
    { name: "Outward_Clearance_Request_001.pdf", size: 345678, type: "application/pdf" },
  ],
  departureReportAttachments: [
    { name: "Outward_Clearance_Issued_002.pdf", size: 298765, type: "application/pdf" },
    { name: "Outward_Clearance_Delivered_003.pdf", size: 267890, type: "application/pdf" },
    { name: "Vessel_Sailing_Certificate.pdf", size: 189234, type: "application/pdf" },
  ],
  departureDescription: "<p><strong>Departure Summary:</strong></p><p>Vessel departed successfully. All outward clearance documents have been delivered and verified. The vessel SS Central Bay has completed all port formalities and is now en route to the next destination.</p><p><strong>Clearance Status:</strong></p><ul><li>Outward clearance request: Received and processed</li><li>Outward clearance issued: Completed on schedule</li><li>Outward clearance delivered: All documents delivered to vessel</li><li>Vessel sailing: Departed on time without any issues</li></ul><p><strong>Next Port Information:</strong></p><p>The vessel is proceeding to Jeddah Port as scheduled. All required documentation for the next port has been prepared and is ready. The crew has been briefed on the next port procedures. Weather conditions are favorable for the journey.</p>",
});

// Built-in sub-tab order/labels, used when the call detail has no custom template.
const DEFAULT_OPERATION_TAB_DEFINITIONS = [
  { id: OPERATION_TABS.PRE_ARRIVAL, label: "Pre Arrival" },
  { id: OPERATION_TABS.CREW_IMMIGRATION, label: "Crew Immigration" },
  { id: OPERATION_TABS.ARRIVAL, label: "Arrival" },
  { id: OPERATION_TABS.DEPARTURE, label: "Departure" },
  { id: OPERATION_TABS.CHECK_LIST, label: "Check List" },
];

// Sub-tabs that save tab-level edits; Crew Immigration persists each action immediately.
const UNSAVED_CHANGES_TRACKED_TABS = [
  OPERATION_TABS.PRE_ARRIVAL,
  OPERATION_TABS.ARRIVAL,
  OPERATION_TABS.DEPARTURE,
  OPERATION_TABS.CHECK_LIST,
];

async function sendOperationReportRequest(payload) {
  const reportTypeMap = {
    "Pre Arrival": 2,
    Arrival: 4,
    "Daily Report": 4,
    Departure: 5,
  };
  const reportTypeId = payload?.report_type_id ?? reportTypeMap[payload?.tabName];
  const requestBody = buildSendReportRequestBody(
    {
      call_id: payload?.call_id,
      report_type_id: reportTypeId,
      from_email: payload?.from ?? "",
      to_email: payload?.to ?? "",
      cc_emails: payload?.cc ?? "",
      subject: payload?.subject ?? "",
      body: payload?.body ?? "",
      message: payload?.body ?? "",
    },
    payload?.attachments
  );
  return Gateway.post("arrival/send_report", requestBody);
}

function Operation({ card, formValues, handleChange, ownerInitial, isDAModule = false, isAddMode = false }) {
  const { hasPermission, hasSubmodule } = usePermissions();
  const hasCardPermission = useCallback(
    (submoduleKey, actionKey) =>
      hasPermission({ moduleKey: PERMISSION_MODULES.KANBAN_CARD, submoduleKey, actionKey }),
    [hasPermission]
  );
  const hasCardSubmodule = useCallback(
    (submoduleKey) => hasSubmodule(PERMISSION_MODULES.KANBAN_CARD, submoduleKey),
    [hasSubmodule]
  );
  // PRE_ARRIVAL/ARRIVAL/DEPARTURE/CHECKLIST/CREW_IMMIGRATION carry no VIEW
  // action in the permissions response — submodule presence is the view gate.
  const canViewPreArrivalTab = hasCardSubmodule(PERMISSION_SUBMODULES.PRE_ARRIVAL);
  const canViewCrewImmigrationTab = hasCardSubmodule(PERMISSION_SUBMODULES.CREW_IMMIGRATION);
  const canViewArrivalTab = hasCardSubmodule(PERMISSION_SUBMODULES.ARRIVAL);
  const canViewDepartureTab = hasCardSubmodule(PERMISSION_SUBMODULES.DEPARTURE);
  const canViewChecklistTab = hasCardSubmodule(PERMISSION_SUBMODULES.CHECKLIST);
  // Editability uses BASIC_FIELDS — these submodules have no EDIT action.
  const canEditPreArrival = hasCardPermission(PERMISSION_SUBMODULES.PRE_ARRIVAL, PERMISSION_ACTIONS.BASIC_FIELDS);
  const canEditArrival = hasCardPermission(PERMISSION_SUBMODULES.ARRIVAL, PERMISSION_ACTIONS.BASIC_FIELDS);
  const canEditDeparture = hasCardPermission(PERMISSION_SUBMODULES.DEPARTURE, PERMISSION_ACTIONS.BASIC_FIELDS);
  const canDeletePreArrivalTimeObject = hasCardPermission(PERMISSION_SUBMODULES.PRE_ARRIVAL, PERMISSION_ACTIONS.DELETE_NEW_TIME_OBJECT);
  const canDeleteArrivalTimeObject = hasCardPermission(PERMISSION_SUBMODULES.ARRIVAL, PERMISSION_ACTIONS.DELETE_NEW_TIME_OBJECT);
  const canDeleteDepartureTimeObject = hasCardPermission(PERMISSION_SUBMODULES.DEPARTURE, PERMISSION_ACTIONS.DELETE_NEW_TIME_OBJECT);
  const canAddPreArrivalTimeObject = hasCardPermission(PERMISSION_SUBMODULES.PRE_ARRIVAL, PERMISSION_ACTIONS.ADD_NEW_TIME_OBJECT);
  const canAddArrivalTimeObject = hasCardPermission(PERMISSION_SUBMODULES.ARRIVAL, PERMISSION_ACTIONS.ADD_NEW_TIME_OBJECT);
  const canAddDepartureTimeObject = hasCardPermission(PERMISSION_SUBMODULES.DEPARTURE, PERMISSION_ACTIONS.ADD_NEW_TIME_OBJECT);
  const canPreviewPreArrivalEmail = hasCardPermission(PERMISSION_SUBMODULES.PRE_ARRIVAL, PERMISSION_ACTIONS.PREVIEW_EMAIL);
  const canPreviewArrivalEmail = hasCardPermission(PERMISSION_SUBMODULES.ARRIVAL, PERMISSION_ACTIONS.PREVIEW_EMAIL);
  const canPreviewDepartureEmail = hasCardPermission(PERMISSION_SUBMODULES.DEPARTURE, PERMISSION_ACTIONS.PREVIEW_EMAIL);
  const canSendPreArrivalReport = hasCardPermission(PERMISSION_SUBMODULES.PRE_ARRIVAL, PERMISSION_ACTIONS.SEND_REPORT);
  const canSendArrivalReport = hasCardPermission(PERMISSION_SUBMODULES.ARRIVAL, PERMISSION_ACTIONS.SEND_REPORT);
  const canSendDepartureReport = hasCardPermission(PERMISSION_SUBMODULES.DEPARTURE, PERMISSION_ACTIONS.SEND_REPORT);

  const currentCallId = useMemo(
    () => card?.call_id ?? formValues?.call_id ?? card?.callId ?? "",
    [card?.call_id, card?.callId, formValues?.call_id]
  );
  // Shared with the rest of the drawer (CardForm fetches it once per card).
  const {
    detail: callDetailData,
    loading: isCallDetailFetching,
    refetch: refetchCallDetail,
  } = useCallDetail(currentCallId, {
    enabled: !isAddMode,
  });
  // Only the first load gates the sub-tabs; a background refresh keeps the current detail.
  const callDetailLoading = isCallDetailFetching && !callDetailData;

  // Subtabs come from the template's Operation tab (ordered by display_order, titled by
  // tab_label); calls without a template keep the built-in order and labels.
  const templateOperationSubtabs = useMemo(
    () => getTemplateOperationSubtabs(callDetailData),
    [callDetailData]
  );
  const operationTabDefinitions = useMemo(
    () =>
      templateOperationSubtabs
        ? templateOperationSubtabs.map((tab) => ({ id: tab.id, label: tab.label, template: tab }))
        : DEFAULT_OPERATION_TAB_DEFINITIONS,
    [templateOperationSubtabs]
  );

  const allowedOperationTabIds = useMemo(() => {
    const canView = {
      [OPERATION_TABS.PRE_ARRIVAL]: canViewPreArrivalTab,
      [OPERATION_TABS.CREW_IMMIGRATION]: canViewCrewImmigrationTab,
      [OPERATION_TABS.ARRIVAL]: canViewArrivalTab,
      [OPERATION_TABS.DEPARTURE]: canViewDepartureTab,
      [OPERATION_TABS.CHECK_LIST]: canViewChecklistTab,
    };
    // Template subtabs without an existing component have no permission of their own.
    return operationTabDefinitions
      .filter((tab) => (tab.id in canView ? canView[tab.id] : isUnmappedTemplateTabId(tab.id)))
      .map((tab) => tab.id);
  }, [
    operationTabDefinitions,
    canViewPreArrivalTab,
    canViewCrewImmigrationTab,
    canViewArrivalTab,
    canViewDepartureTab,
    canViewChecklistTab,
  ]);

  const [activeOperationTab, setActiveOperationTab] = useState(OPERATION_TABS.PRE_ARRIVAL);
  // Until the user picks a sub-tab, follow the first permitted one (template order can differ).
  const userPickedOperationTabRef = useRef(false);
  useEffect(() => {
    userPickedOperationTabRef.current = false;
  }, [currentCallId]);

  // KANBAN_CARD sub-tab permissions (or a template change) removed the active sub-tab —
  // fall back to the first sub-tab the user still has permission for.
  useEffect(() => {
    if (allowedOperationTabIds.length === 0) return;
    if (!allowedOperationTabIds.includes(activeOperationTab)) {
      setActiveOperationTab(allowedOperationTabIds[0]);
      return;
    }
    if (!userPickedOperationTabRef.current && activeOperationTab !== allowedOperationTabIds[0]) {
      setActiveOperationTab(allowedOperationTabIds[0]);
    }
  }, [allowedOperationTabIds, activeOperationTab]);
  // Opening a sub-tab re-reads GET call_file/get_call_detail/{callId} (like Check List does),
  // so it renders from fresh server data rather than the copy loaded when the card opened.
  // Crew Immigration binds from its own APIs; Check List already re-reads on open itself.
  // Skipped while the shared detail is already loading (that response is fresh) and for the
  // automatic switch to the template's first sub-tab right after the initial load.
  const [tabOpenFetching, setTabOpenFetching] = useState(false);
  const refetchCallDetailRef = useRef(refetchCallDetail);
  refetchCallDetailRef.current = refetchCallDetail;
  const isCallDetailFetchingRef = useRef(isCallDetailFetching);
  isCallDetailFetchingRef.current = isCallDetailFetching;
  const subtabOpenedRef = useRef(false);
  useEffect(() => {
    subtabOpenedRef.current = false;
  }, [currentCallId]);
  useEffect(() => {
    if (
      activeOperationTab === OPERATION_TABS.CREW_IMMIGRATION ||
      activeOperationTab === OPERATION_TABS.CHECK_LIST
    ) {
      return undefined;
    }
    const isFirstOpen = !subtabOpenedRef.current;
    subtabOpenedRef.current = true;
    const refetch = refetchCallDetailRef.current;
    if (!currentCallId || typeof refetch !== "function") return undefined;
    if (isCallDetailFetchingRef.current) return undefined;
    if (!isFirstOpen && !userPickedOperationTabRef.current) return undefined;

    let cancelled = false;
    setTabOpenFetching(true);
    Promise.resolve(refetch())
      .catch(() => {
        /* the existing call detail stays on screen */
      })
      .finally(() => {
        if (!cancelled) setTabOpenFetching(false);
      });
    return () => {
      cancelled = true;
      setTabOpenFetching(false);
    };
  }, [activeOperationTab, currentCallId]);

  const activeTemplateSubtab = useMemo(
    () => operationTabDefinitions.find((tab) => tab.id === activeOperationTab)?.template ?? null,
    [operationTabDefinitions, activeOperationTab]
  );
  // With a template, Pre Arrival / Arrival / Departure render from its subtab fields and save
  // through call_file/save_stage (TemplateStageForm). The legacy stage components — and the
  // stage-time-object / detail / save requests they need — are only used for calls without one.
  const usesTemplateStages = Boolean(templateOperationSubtabs);
  const legacyStagesEnabled = !callDetailLoading && !usesTemplateStages;
  const isStageTab = (tabId) => [OPERATION_TABS.PRE_ARRIVAL, OPERATION_TABS.ARRIVAL, OPERATION_TABS.DEPARTURE].includes(tabId);
  const isTemplateStageTab = (tabId) => usesTemplateStages && isStageTab(tabId);
  const [eventTypeFieldsByStage, setEventTypeFieldsByStage] = useState({
    2: [],
    3: [],
    4: [],
    5: [],
  });
  const lastEtaDependentRequestRef = useRef("");
  const cardColor = card?.color || "#2A00FF";

  const preArrivalPortId = useMemo(
    () =>
      callDetailData?.port_id ??
      callDetailData?.portId ??
      callDetailData?.port?.port_id ??
      formValues?.port_id ??
      formValues?.portId ??
      card?.port_id ??
      card?.portId ??
      "",
    [callDetailData, formValues?.port_id, formValues?.portId, card?.port_id, card?.portId]
  );
  const preArrivalCallTypeId = useMemo(
    () =>
      callDetailData?.call_type_id ??
      callDetailData?.callTypeId ??
      callDetailData?.call_type?.call_type_id ??
      formValues?.call_type_id ??
      formValues?.typeOfCall ??
      card?.call_type_id ??
      card?.typeOfCall ??
      "",
    [
      callDetailData,
      formValues?.call_type_id,
      formValues?.typeOfCall,
      card?.call_type_id,
      card?.typeOfCall,
    ]
  );
  const preArrivalVesselTypeId = useMemo(
    () =>
      callDetailData?.vessel_type_id ??
      callDetailData?.vesselTypeId ??
      callDetailData?.vessel?.vessel_type_id ??
      formValues?.vesselType ??
      formValues?.vessel_type_id ??
      card?.vessel_type_id ??
      "",
    [
      callDetailData,
      formValues?.vesselType,
      formValues?.vessel_type_id,
      card?.vessel_type_id,
    ]
  );

  const billingEntityId = useMemo(
    () =>
      callDetailData?.entity_id ??
      callDetailData?.template?.billing_entity_id ??
      callDetailData?.main_billing_entity_id ??
      callDetailData?.mainBillingEntity ??
      formValues?.mainBillingEntity ??
      formValues?.main_billing_entity_id ??
      card?.main_billing_entity_id ??
      card?.mainBillingEntity ??
      "",
    [
      callDetailData,
      formValues?.mainBillingEntity,
      formValues?.main_billing_entity_id,
      card?.main_billing_entity_id,
      card?.mainBillingEntity,
    ]
  );

  // Key the stage fields were last loaded for — PreArrival waits for this to match the
  // current key before fetching get_prearrival_detail, so it doesn't fetch once with empty
  // fields and again when get_stage_time_objects resolves.
  const eventFieldsKey = `${preArrivalPortId ?? ""}|${preArrivalCallTypeId ?? ""}|${currentCallId ?? ""}`;
  const [eventFieldsLoadedKey, setEventFieldsLoadedKey] = useState(null);
  const eventFieldsReady = !callDetailLoading && eventFieldsLoadedKey === eventFieldsKey;

  useEffect(() => {
    let cancelled = false;

    if (!legacyStagesEnabled || !preArrivalPortId || !preArrivalCallTypeId) {
      setEventTypeFieldsByStage({ 2: [], 3: [], 4: [], 5: [] });
      setEventFieldsLoadedKey(eventFieldsKey);
      return () => {
        cancelled = true;
      };
    }

    const loadEventTypeFields = async () => {
      try {
        const [stage2, stage3, stage4, stage5] = await Promise.all([
          stageTimeMappingService.getStageTimeObjects({
            stage_id: 2,
            port_id: preArrivalPortId,
            call_type_id: preArrivalCallTypeId,
            call_id: currentCallId,
          }),
          stageTimeMappingService.getStageTimeObjects({
            stage_id: 3,
            port_id: preArrivalPortId,
            call_type_id: preArrivalCallTypeId,
            call_id: currentCallId,
          }),
          stageTimeMappingService.getStageTimeObjects({
            stage_id: 4,
            port_id: preArrivalPortId,
            call_type_id: preArrivalCallTypeId,
            call_id: currentCallId,
          }),
          stageTimeMappingService.getStageTimeObjects({
            stage_id: 5,
            port_id: preArrivalPortId,
            call_type_id: preArrivalCallTypeId,
            call_id: currentCallId,
          }),
        ]);

        if (cancelled) return;

        setEventTypeFieldsByStage({
          2: mapEventFields(stage2?.data),
          3: mapEventFields(stage3?.data),
          4: mapEventFields(stage4?.data),
          5: mapEventFields(stage5?.data),
        });
        setEventFieldsLoadedKey(eventFieldsKey);
      } catch {
        if (!cancelled) {
          setEventTypeFieldsByStage({ 2: [], 3: [], 4: [], 5: [] });
          setEventFieldsLoadedKey(eventFieldsKey);
        }
      }
    };

    loadEventTypeFields();

    return () => {
      cancelled = true;
    };
    // eventFieldsKey is derived from exactly these three deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preArrivalPortId, preArrivalCallTypeId, currentCallId, legacyStagesEnabled]);

  const preArrivalEventFields = eventTypeFieldsByStage[2] || [];
  const firstPreArrivalField = preArrivalEventFields[0];
  const etaDateKey = firstPreArrivalField ? `${firstPreArrivalField.keyPrefix}Date` : "";
  const etaTimeKey = firstPreArrivalField ? `${firstPreArrivalField.keyPrefix}Time` : "";
  const etaDateValue = etaDateKey ? formValues?.[etaDateKey] || "" : "";
  const etaTimeValue = etaTimeKey ? formValues?.[etaTimeKey] || "" : "";
  const { arrivalStageFields, postArrivalStageFields } = useMemo(() => {
    const arrivalStageFields = [...(eventTypeFieldsByStage[3] || [])].sort(
      (a, b) => (a.sort_order || 0) - (b.sort_order || 0)
    );

    const postArrivalStageFields = [...(eventTypeFieldsByStage[4] || [])].sort(
      (a, b) => (a.sort_order || 0) - (b.sort_order || 0)
    );

    return { arrivalStageFields, postArrivalStageFields };
  }, [eventTypeFieldsByStage]);
  const departureEventFields = eventTypeFieldsByStage[5] || [];
  const viewOnlyFormValues = isDAModule ? { ...formValues, ...getDummyValues() } : formValues;
  const isViewOnly = isDAModule;

  useEffect(() => {
    if (!legacyStagesEnabled || isViewOnly || !etaDateValue || !etaTimeValue) return;

    if (formValues.preArrivalEtaAutofillDisabled) return;

    if (!preArrivalPortId || !preArrivalCallTypeId) return;

    const eta_date_time = `${etaDateValue} ${etaTimeValue}:00`;
    const requestKey = `${eta_date_time}|2|${preArrivalPortId}|${preArrivalCallTypeId}`;
    if (lastEtaDependentRequestRef.current === requestKey) return;
    lastEtaDependentRequestRef.current = requestKey;

    let cancelled = false;
    const loadEtaDependentTimes = async () => {
      try {
        const response = await preArrivalInfoService.getEtaDependentTimes({
          eta_date_time,
          stage_id: 2,
          port_id: preArrivalPortId,
          call_type_id: preArrivalCallTypeId,
        });
        if (cancelled) return;

        const dependentEvents = response?.data?.data || [];
        dependentEvents.forEach((eventItem) => {
          const rawDateTime = String(
            eventItem?.value || eventItem?.event_datetime || eventItem?.event_date_time || ""
          ).trim();
          if (!rawDateTime) return;

          const normalizedDateTime = rawDateTime.replace("T", " ");
          const [datePart = "", timePart = ""] = normalizedDateTime.split(" ");
          const normalizedTime = timePart.slice(0, 5);
          if (!datePart || !normalizedTime) return;

          const matchedField = preArrivalEventFields.find((field) => {
            if (eventItem?.time_object_id != null && field?.event_type_id != null) {
              return Number(field.event_type_id) === Number(eventItem.time_object_id);
            }
            if (eventItem?.event_type_id != null && field?.event_type_id != null) {
              return Number(field.event_type_id) === Number(eventItem.event_type_id);
            }
            return (
              String(field?.event_name || "").trim().toLowerCase() ===
              String(eventItem?.event_name || "").trim().toLowerCase()
            );
          });

          const keyPrefix = matchedField?.keyPrefix || getEventFieldKeyPrefix(eventItem?.event_name || "");
          if (!keyPrefix) return;

          handleChange(`${keyPrefix}Date`)({ target: { value: datePart } });
          handleChange(`${keyPrefix}Time`)({ target: { value: normalizedTime } });
        });
      } catch {
        if (cancelled) return;
      }
    };

    loadEtaDependentTimes();

    return () => {
      cancelled = true;
    };
  }, [
    legacyStagesEnabled,
    isViewOnly,
    etaDateValue,
    etaTimeValue,
    formValues.preArrivalEtaAutofillDisabled,
    preArrivalEventFields,
    preArrivalPortId,
    preArrivalCallTypeId,
    handleChange,
  ]);

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingTab, setPendingTab] = useState(null);
  // Counts user edits; the legacy stage forms auto save when it moves.
  const [editCount, setEditCount] = useState(0);
  const isUserGestureRef = useRef(false);
  const isTrackedTab = !isViewOnly && UNSAVED_CHANGES_TRACKED_TABS.includes(activeOperationTab);

  // Tabs also call handleChange when applying fetched details, so only changes made
  // during a user gesture (same task as a click/key press) count as unsaved edits.
  const markUserGesture = useCallback(() => {
    isUserGestureRef.current = true;
    setTimeout(() => {
      isUserGestureRef.current = false;
    }, 0);
  }, []);

  // Check List reports its own dirty state (compared against its saved snapshot) via onDirtyChange.
  // Template stages also report their own dirty state (edits vs. the saved call detail).
  const activeReportsOwnDirtyState =
    activeOperationTab === OPERATION_TABS.CHECK_LIST || isTemplateStageTab(activeOperationTab);
  const markDirtyFromInput = useCallback(() => {
    if (isTrackedTab && !activeReportsOwnDirtyState) {
      setHasUnsavedChanges(true);
      setEditCount((count) => count + 1);
    }
  }, [isTrackedTab, activeReportsOwnDirtyState]);

  const handleChecklistDirtyChange = useCallback(
    (isDirty) => {
      if (!isViewOnly) setHasUnsavedChanges(isDirty);
    },
    [isViewOnly]
  );

  const trackedHandleChange = useCallback(
    (name) => (event) => {
      if (isUserGestureRef.current) {
        setHasUnsavedChanges(true);
        setEditCount((count) => count + 1);
      }
      handleChange(name)(event);
    },
    [handleChange]
  );

  const handleSaveSuccess = useCallback(() => {
    setHasUnsavedChanges(false);
  }, []);

  const handleStageDirtyChange = useCallback(
    (isDirty) => {
      if (!isViewOnly) setHasUnsavedChanges(isDirty);
    },
    [isViewOnly]
  );

  // Port / call type for the stage report-template prefill: root ids, else the call's own
  // Appointment Details template values (the template response has no root port_id).
  const templateReportPortId =
    preArrivalPortId || resolveTemplateTabFieldOptionValue(callDetailData, "appointment_details", "port");
  const templateReportCallTypeId = resolveTemplateCallTypeId(callDetailData) || preArrivalCallTypeId;

  const renderTemplateStage = (tabId, { canEdit, canPreviewEmail, canSendReport, canAddTimeObject, canDeleteTimeObject }) => {
    const stage = operationTabDefinitions.find((tab) => tab.id === tabId)?.template;
    if (!stage) return null;
    return (
      <TemplateStageForm
        key={`${currentCallId}:${stage.tabId}`}
        stageKey={stage.key}
        stage={stage}
        detail={callDetailData}
        callId={currentCallId}
        portId={templateReportPortId}
        callTypeId={templateReportCallTypeId}
        refetchCallDetail={refetchCallDetail}
        cardColor={cardColor}
        isViewOnly={isViewOnly || !canEdit}
        canPreviewEmail={canPreviewEmail}
        canSendReport={canSendReport}
        canAddTimeObject={canAddTimeObject}
        canDeleteTimeObject={canDeleteTimeObject}
        onDirtyChange={handleStageDirtyChange}
      />
    );
  };

  const handleTabChange = useCallback(
    (tab) => {
      if (tab === activeOperationTab) return;
      userPickedOperationTabRef.current = true;
      if (hasUnsavedChanges) {
        setPendingTab(tab);
        return;
      }
      setActiveOperationTab(tab);
    },
    [activeOperationTab, hasUnsavedChanges]
  );

  const handleConfirmLeaveTab = useCallback(() => {
    setHasUnsavedChanges(false);
    setActiveOperationTab(pendingTab);
    setPendingTab(null);
  }, [pendingTab]);

  const handleCancelLeaveTab = useCallback(() => {
    setPendingTab(null);
  }, []);

  const handleSendReportRequest = useCallback(async (payload) => {
    try {
      await sendOperationReportRequest(payload);
      notify("Report sent successfully.", "success");
    } catch (err) {
      notify(err?.message || "Failed to send report.", "error");
    }
  }, []);

  const handleAddLink = useCallback(() => {
    // TODO: Implement link add logic
  }, []);

  const handleRemoveLink = useCallback(() => {
    // TODO: Implement link remove logic
  }, []);

  return (
    <div className="operation-wrapper" style={{ "--card-color": cardColor }}>
      <div className="operation-content-container">
        <OperationTabs
          activeTab={activeOperationTab}
          onTabChange={handleTabChange}
          allowedTabIds={allowedOperationTabIds}
          tabs={operationTabDefinitions}
        />
        <div
          className="operation-right"
          onClickCapture={markUserGesture}
          onKeyDownCapture={markUserGesture}
          onDropCapture={markUserGesture}
          onChangeCapture={markDirtyFromInput}
          onInputCapture={markDirtyFromInput}
        >
          {isUnmappedTemplateTabId(activeOperationTab) && tabOpenFetching && <StageFormSkeleton />}
          {isUnmappedTemplateTabId(activeOperationTab) && !tabOpenFetching && (
            <TemplateTabPanel tab={activeTemplateSubtab} detail={callDetailData} />
          )}
          {activeOperationTab === OPERATION_TABS.CREW_IMMIGRATION && (
            <CrewImmigrationDashboard
              card={card}
              formValues={viewOnlyFormValues}
              cardColor="#00368c"
            />
          )}
          {isStageTab(activeOperationTab) &&
            (tabOpenFetching || callDetailLoading || (legacyStagesEnabled && !eventFieldsReady)) && (
            <StageFormSkeleton />
          )}
          {!tabOpenFetching && isTemplateStageTab(activeOperationTab) && activeOperationTab === OPERATION_TABS.PRE_ARRIVAL &&
            renderTemplateStage(OPERATION_TABS.PRE_ARRIVAL, {
              canEdit: canEditPreArrival,
              canPreviewEmail: canPreviewPreArrivalEmail,
              canSendReport: canSendPreArrivalReport,
              canAddTimeObject: canAddPreArrivalTimeObject,
              canDeleteTimeObject: canDeletePreArrivalTimeObject,
            })}
          {!tabOpenFetching && isTemplateStageTab(activeOperationTab) && activeOperationTab === OPERATION_TABS.ARRIVAL &&
            renderTemplateStage(OPERATION_TABS.ARRIVAL, {
              canEdit: canEditArrival,
              canPreviewEmail: canPreviewArrivalEmail,
              canSendReport: canSendArrivalReport,
              canAddTimeObject: canAddArrivalTimeObject,
              canDeleteTimeObject: canDeleteArrivalTimeObject,
            })}
          {!tabOpenFetching && isTemplateStageTab(activeOperationTab) && activeOperationTab === OPERATION_TABS.DEPARTURE &&
            renderTemplateStage(OPERATION_TABS.DEPARTURE, {
              canEdit: canEditDeparture,
              canPreviewEmail: canPreviewDepartureEmail,
              canSendReport: canSendDepartureReport,
              canAddTimeObject: canAddDepartureTimeObject,
              canDeleteTimeObject: canDeleteDepartureTimeObject,
            })}
          {activeOperationTab === OPERATION_TABS.PRE_ARRIVAL && legacyStagesEnabled && eventFieldsReady && !tabOpenFetching && (
            <PreArrival
              card={card}
              formValues={viewOnlyFormValues}
              handleChange={trackedHandleChange}
              ownerInitial={ownerInitial}
              cardUser={card?.user}
              cardColor={cardColor}
              onAddLink={handleAddLink}
              onRemoveLink={handleRemoveLink}
              eventFields={preArrivalEventFields}
              eventFieldsReady={eventFieldsReady}
              portId={preArrivalPortId}
              callTypeId={preArrivalCallTypeId}
              vesselTypeId={preArrivalVesselTypeId}
              billingEntityId={billingEntityId}
              stageId={OPERATION_STAGE_IDS.PRE_ARRIVAL}
              isViewOnly={isViewOnly || !canEditPreArrival}
              canViewBasicFields={canEditPreArrival}
              canAddTimeObject={canAddPreArrivalTimeObject}
              canDeleteTimeObject={canDeletePreArrivalTimeObject}
              canPreviewEmail={canPreviewPreArrivalEmail}
              canSendReport={canSendPreArrivalReport}
              onSaveSuccess={handleSaveSuccess}
              changeKey={editCount}
            />
          )}
          {activeOperationTab === OPERATION_TABS.ARRIVAL && legacyStagesEnabled && eventFieldsReady && !tabOpenFetching && (
            <Arrival
              formValues={viewOnlyFormValues}
              handleChange={trackedHandleChange}
              cardColor={cardColor}
              onAddLink={handleAddLink}
              onRemoveLink={handleRemoveLink}
              onSendReport={handleSendReportRequest}
              isViewOnly={isViewOnly || !canEditArrival}
              canViewBasicFields={canEditArrival}
              arrivalStageFields={arrivalStageFields}
              postArrivalStageFields={postArrivalStageFields}
              callId={currentCallId}
              portId={preArrivalPortId}
              callTypeId={preArrivalCallTypeId}
              billingEntityId={billingEntityId}
              stageId={OPERATION_STAGE_IDS.ARRIVAL}
              exportApprovalStatus={callDetailData?.export_approval_status}
              canAddTimeObject={canAddArrivalTimeObject}
              canDeleteTimeObject={canDeleteArrivalTimeObject}
              canPreviewEmail={canPreviewArrivalEmail}
              canSendReport={canSendArrivalReport}
              onSaveSuccess={handleSaveSuccess}
              changeKey={editCount}
            />
          )}
          {activeOperationTab === OPERATION_TABS.DEPARTURE && legacyStagesEnabled && eventFieldsReady && !tabOpenFetching && (
            <Departure
              formValues={viewOnlyFormValues}
              handleChange={trackedHandleChange}
              cardColor={cardColor}
              onAddLink={handleAddLink}
              onRemoveLink={handleRemoveLink}
              onSendReport={handleSendReportRequest}
              isViewOnly={isViewOnly || !canEditDeparture}
              canViewBasicFields={canEditDeparture}
              eventFields={departureEventFields}
              callId={currentCallId}
              portId={preArrivalPortId}
              callTypeId={preArrivalCallTypeId}
              billingEntityId={billingEntityId}
              stageId={OPERATION_STAGE_IDS.DEPARTURE}
              canAddTimeObject={canAddDepartureTimeObject}
              canDeleteTimeObject={canDeleteDepartureTimeObject}
              canPreviewEmail={canPreviewDepartureEmail}
              canSendReport={canSendDepartureReport}
              onSaveSuccess={handleSaveSuccess}
              changeKey={editCount}
            />
          )}
          {activeOperationTab === OPERATION_TABS.CHECK_LIST && (
            <CheckListTab
              card={card}
              formValues={viewOnlyFormValues}
              handleChange={handleChange}
              cardColor={cardColor}
              isViewOnly={isViewOnly}
              isDAModule={isDAModule}
              cardDetail={callDetailData}
              callDetailLoading={callDetailLoading}
              onDirtyChange={handleChecklistDirtyChange}
            />
          )}
        </div>
      </div>
      <DeleteConfirmationModal
        show={pendingTab != null}
        showIcon={false}
        deleteText="You have unsaved changes. Leave this tab without saving?"
        onCancel={handleCancelLeaveTab}
        onConfirm={handleConfirmLeaveTab}
      />
    </div>
  );
}

Operation.propTypes = {
  card: PropTypes.object,
  formValues: PropTypes.object.isRequired,
  handleChange: PropTypes.func.isRequired,
  ownerInitial: PropTypes.string.isRequired,
  isDAModule: PropTypes.bool,
  isAddMode: PropTypes.bool,
};

export default Operation;
