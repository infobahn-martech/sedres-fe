import { useContext, useEffect, useState, useCallback, useMemo, useRef } from "react";
import PropTypes from "prop-types";
import dayjs from "dayjs";
import { FiSearch, FiEdit2, FiCheck, FiX, FiTrash2, FiChevronLeft, FiChevronRight, FiNavigation, FiUsers, FiUpload } from "react-icons/fi";
import CardFormEmptyState from "../../../../shared/components/CardFormEmptyState";
import { CREW_MANAGEMENT_SUBTABS } from "./Husbandry.constants";
import { HusbIcon } from "./Husbandry.components";
import { getApiMessage } from "./apiMessage";
import CrewServiceSelectPage from "./CrewServiceSelectPage";
import CrewUploadHub from "./CrewUploadHub";
import CrewPasteModal from "./CrewPasteModal";
import LaunchHireInlineForm from "./LaunchHireInlineForm";
import useCrewReducer from "@/store/CrewReducer";
import useCommonReducer from "@/store/CommonReducer";
import useLaunchHireServiceReducer from "@/store/LaunchHireServiceReducer";
import callFileService from "@/services/callFileService";
import { CallDetailContext } from "@/pages/KanbanBoard/CardFormTabs/shared/callDetailContext";
import { buildApiDateTime } from "@/shared/helpers/dateTimeFieldUtils";
import { notify } from "@/components/Toaster";
import usePermissions from "@/shared/hooks/usePermissions";
import { PERMISSION_MODULES, PERMISSION_SUBMODULES, PERMISSION_ACTIONS } from "@/shared/constants/permissions";

const INITIAL_UPLOAD_STEPS = {
  crewList: { status: "pending", files: [], progress: 0 },
  passport: { status: "pending", files: [], progress: 0 },
  iqama: { status: "pending", files: [], progress: 0 },
  visa: { status: "pending", files: [], progress: 0 },
};

const SUMMARY_PAGE_SIZE_OPTIONS = [10, 25, 50];

// Top counter/service cards shown on the Crew Management dashboard. Crew
// Change and Port Pass are intentionally not listed here — they remain
// reachable from the left sidebar (see GATED_SIDEBAR_TABS in Husbandry.jsx),
// they're just no longer shown as a card in this grid.
const CREW_SERVICE_CARDS = [
  {
    id: CREW_MANAGEMENT_SUBTABS.TRANSPORT,
    tabName: "transport",
    label: "Transport",
    description: "Arrange crew pickup and drop-off transport for sign on/off movements.",
    crewField: "selectedCrew",
    hasServiceForm: true,
  },
  {
    id: CREW_MANAGEMENT_SUBTABS.MEDICAL_SERVICE,
    tabName: "medicalService",
    label: "Medical",
    description: "Coordinate medical checks, clinic visits and health clearance for crew.",
    crewField: "medicalServiceSelectedCrew",
    hasServiceForm: true,
  },
  {
    id: CREW_MANAGEMENT_SUBTABS.HOTEL,
    tabName: "hotel",
    label: "Hotel",
    description: "Book crew accommodation and manage hotel stay arrangements.",
    crewField: "hotelSelectedCrew",
    hasServiceForm: true,
  },
  {
    id: CREW_MANAGEMENT_SUBTABS.CG_PASS,
    tabName: "cgPass",
    label: "CG Pass",
    description: "Request Coast Guard pass clearance for crew.",
    crewField: "cgPassSelectedCrew",
    hasServiceForm: true,
  },
  {
    id: CREW_MANAGEMENT_SUBTABS.ZAWIL_PASS,
    tabName: "zawilPass",
    label: "Zawil Pass",
    description: "Request Zawil pass clearance for crew.",
    crewField: "zawilPassSelectedCrew",
    hasServiceForm: true,
  },
  {
    id: CREW_MANAGEMENT_SUBTABS.LAUNCH_HIRE,
    tabName: "launchHire",
    label: "Launch Hire",
    description: "Book a launch for crew transfer to the vessel.",
    crewField: "launchHireSelectedCrew",
    hasServiceForm: true,
  },
];

// Backend-friendly movement type values sent with the crew list import and
// used to label/describe imported crew across the dashboard.
const MOVEMENT_TYPE_OPTIONS = [
  { value: "Sign On", label: "Sign On", hint: "Joining the vessel" },
  { value: "Sign Off", label: "Sign Off", hint: "Leaving the vessel" },
];

const getCrewOptionId = (crew, index) =>
  String(crew?.crew_change_id ?? crew?.crew_id ?? crew?.id ?? index);

const getCrewIdsForMovementType = (list, movementType) =>
  list.reduce((ids, crew, index) => {
    if ((crew?.movement_type ?? crew?.movementType) === movementType) ids.push(getCrewOptionId(crew, index));
    return ids;
  }, []);

const hasDocumentUrl = (url) =>
  typeof url === "string" && url.trim() !== "" && url.trim().toLowerCase() !== "null";

// Fields editable inline from the Crew Summary table's Action column.
const EDITABLE_SUMMARY_FIELDS = ["crewName", "dateOfBirth", "nationality", "rank"];

// Read-only doc status icon for the Passport/Iqama, Visa, CG Pass and Zawil
// Pass columns — a "document ✓" icon in the same green pill as the
// Transport/Hotel/Medical service icons when the document is on file, blank
// cell when it's missing (no red "missing" indicator).
const DocStatusIcon = ({ available, label }) => {
  if (!available) {
    return <div className="crew-table-cell crew-service-cell crew-service-cell--empty" aria-hidden="true">—</div>;
  }
  return (
    <div className="crew-table-cell crew-service-cell" aria-label={`${label} on file`} title={`${label} on file`}>
      <div className="crew-status-icon crew-status-icon--done">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M14 2H6C5.46957 2 4.96086 2.21071 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8L14 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M14 2V8H20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M9 15L11 17L15 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
};

DocStatusIcon.propTypes = {
  available: PropTypes.bool,
  label: PropTypes.string.isRequired,
};

const CarIcon = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M5 17H4C3.46957 17 2.96086 16.7893 2.58579 16.4142C2.21071 16.0391 2 15.5304 2 15V11C2 10.4696 2.21071 9.96086 2.58579 9.58579C2.96086 9.21071 3.46957 9 4 9H5M5 17H19M5 17V19C5 19.5304 4.78929 20.0391 4.41421 20.4142C4.03914 20.7893 3.53043 21 3 21C2.46957 21 1.96086 20.7893 1.58579 20.4142C1.21071 20.0391 1 19.5304 1 19V17M19 17H20C20.5304 17 21.0391 16.7893 21.4142 16.4142C21.7893 16.0391 22 15.5304 22 15V11C22 10.4696 21.7893 9.96086 21.4142 9.58579C21.0391 9.21071 20.5304 9 20 9H19M19 17V19C19 19.5304 19.2107 20.0391 19.5858 20.4142C19.9609 20.7893 20.4696 21 21 21C21.5304 21 22.0391 20.7893 22.4142 20.4142C22.7893 20.0391 23 19.5304 23 19V17M5 9L7 5H17L19 9M5 9H19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

CarIcon.propTypes = { size: PropTypes.number };

const HotelIcon = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M3 21H21M5 21V7L12 3L19 7V21M5 21H9M19 21H15M9 21V13H15V21M9 21H15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

HotelIcon.propTypes = { size: PropTypes.number };

const MedicalIcon = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 8V16M8 12H16M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

MedicalIcon.propTypes = { size: PropTypes.number };

const SERVICE_ICONS = { transport: CarIcon, hotel: HotelIcon, medical: MedicalIcon };

// Transport / Hotel / Medical column cell — green service icon when crew has
// been assigned to that service, blank otherwise (no count badge).
const ServiceStatusIcon = ({ type, active, label }) => {
  if (!active) {
    return <div className="crew-table-cell crew-service-cell crew-service-cell--empty" aria-hidden="true">—</div>;
  }
  const Icon = SERVICE_ICONS[type];
  return (
    <div className="crew-table-cell crew-service-cell" aria-label={`${label} assigned`}>
      <div className="crew-status-icon crew-status-icon--done">
        <Icon size={14} />
      </div>
    </div>
  );
};

ServiceStatusIcon.propTypes = {
  type: PropTypes.oneOf(["transport", "hotel", "medical"]).isRequired,
  active: PropTypes.bool,
  label: PropTypes.string.isRequired,
};

// Crew Management landing view — hero (movement type selection + crew list
// upload in the middle, "Uploaded Crew Lists" preview panel on the right —
// the single source of truth for Sign On/Sign Off upload state),
// counters/service cards, and the real Crew Summary. Each service card
// opens a "Select Crew" popup fed by the crew list already uploaded here;
// on submit the selection is saved to the matching service field and the
// existing service form is opened via onNavigateToTab.
const CrewManagementDashboard = ({ card, formValues, handleChange, cardColor, onNavigateToTab, onBackToServiceSelection }) => {
  const { hasPermission, hasSubmodule } = usePermissions();
  // KANBAN_CARD > CREW_MANAGEMENT per-action gates — absence of the module/
  // submodule/action in the permissions response means false (deny by default).
  const canUploadCrewList = hasPermission({
    moduleKey: PERMISSION_MODULES.KANBAN_CARD,
    submoduleKey: PERMISSION_SUBMODULES.CREW_MANAGEMENT,
    actionKey: PERMISSION_ACTIONS.UPLOAD_CREW_LIST,
  });
  const canUploadPassport = hasPermission({
    moduleKey: PERMISSION_MODULES.KANBAN_CARD,
    submoduleKey: PERMISSION_SUBMODULES.CREW_MANAGEMENT,
    actionKey: PERMISSION_ACTIONS.UPLOAD_PASSPORT,
  });
  const canUploadIqama = hasPermission({
    moduleKey: PERMISSION_MODULES.KANBAN_CARD,
    submoduleKey: PERMISSION_SUBMODULES.CREW_MANAGEMENT,
    actionKey: PERMISSION_ACTIONS.UPLOAD_IQAMA,
  });
  const canUploadVisa = hasPermission({
    moduleKey: PERMISSION_MODULES.KANBAN_CARD,
    submoduleKey: PERMISSION_SUBMODULES.CREW_MANAGEMENT,
    actionKey: PERMISSION_ACTIONS.UPLOAD_VISA,
  });
  const canEditCrew = hasPermission({
    moduleKey: PERMISSION_MODULES.KANBAN_CARD,
    submoduleKey: PERMISSION_SUBMODULES.CREW_MANAGEMENT,
    actionKey: PERMISSION_ACTIONS.EDIT,
  });
  const canDeleteCrew = hasPermission({
    moduleKey: PERMISSION_MODULES.KANBAN_CARD,
    submoduleKey: PERMISSION_SUBMODULES.CREW_MANAGEMENT,
    actionKey: PERMISSION_ACTIONS.DELETE,
  });
  // CREW_MANAGEMENT carries no VIEW action in the permissions response —
  // submodule presence is the view gate.
  const canViewCrewSummary = hasSubmodule(
    PERMISSION_MODULES.KANBAN_CARD,
    PERMISSION_SUBMODULES.CREW_MANAGEMENT
  );
  const canUploadDocKind = {
    passport: canUploadPassport,
    iqama: canUploadIqama,
    visa: canUploadVisa,
  };
  const importCrewFile = useCrewReducer((state) => state.importCrewFile);
  const saveCrewData = useCrewReducer((state) => state.saveCrewData);
  const fetchCallCrewList = useCrewReducer((state) => state.fetchCallCrewList);
  const uploadPassportCopies = useCrewReducer((state) => state.uploadPassportCopies);
  const uploadIqamaCopies = useCrewReducer((state) => state.uploadIqamaCopies);
  const uploadVisaCopies = useCrewReducer((state) => state.uploadVisaCopies);
  const updateCrewInfo = useCrewReducer((state) => state.updateCrewInfo);
  const deleteCrew = useCrewReducer((state) => state.deleteCrew);
  const nationalities = useCommonReducer((state) => state.nationalities);
  const fetchAllNationalities = useCommonReducer((state) => state.fetchAllNationalities);
  const createCrewChangeBooking = useLaunchHireServiceReducer((state) => state.createCrewChangeBooking);

  const [uploadedCrewList, setUploadedCrewList] = useState(
    Array.isArray(formValues?.crewList) ? formValues.crewList : []
  );
  const [uploadSteps, setUploadSteps] = useState(INITIAL_UPLOAD_STEPS);
  // Default movement type for handleCrewListFiles — the hero now exposes a
  // dedicated Sign On and Sign Off upload card, each passing its own type.
  const movementType = MOVEMENT_TYPE_OPTIONS[0].value;
  // Per-movement-type upload state — { Sign On: {...} | null, Sign Off: {...} | null }.
  // Each entry: { name, size, movementType, status, crewCount, crewIds }.
  const [crewUploads, setCrewUploads] = useState({ "Sign On": null, "Sign Off": null });
  // Session-only feed of every crew list uploaded today — shown beside the
  // "Uploaded Crew Lists" panel (see CrewTodayHistoryPanel). Not persisted
  // server-side, so it resets on reload.
  const [uploadHistory, setUploadHistory] = useState([]);

  const [selectedServiceForCrew, setSelectedServiceForCrew] = useState(null);
  const [selectedCrewIds, setSelectedCrewIds] = useState([]);
  const [showCrewSelectView, setShowCrewSelectView] = useState(false);
  const [showPasteModal, setShowPasteModal] = useState(false);
  // Sent as import_date with both file uploads and pasted crew.
  const [importDate, setImportDate] = useState(() => dayjs().format("YYYY-MM-DD"));
  // Crew Summary import-date filter; "" = all dates.
  const [summaryDate, setSummaryDate] = useState("");
  const [datedCrewList, setDatedCrewList] = useState([]);

  // { [tabName]: [crewIds] } — seeded from formValues so a saved selection
  // survives this component remounting (e.g. after navigating away and back).
  const [selectedServiceCrewMap, setSelectedServiceCrewMap] = useState(() =>
    CREW_SERVICE_CARDS.reduce((acc, card) => {
      const ids = formValues?.[card.crewField];
      if (Array.isArray(ids) && ids.length > 0) acc[card.tabName] = ids;
      return acc;
    }, {})
  );
  const [summarySelectedIds, setSummarySelectedIds] = useState([]);
  const [summarySearch, setSummarySearch] = useState("");
  const [debouncedSummarySearch, setDebouncedSummarySearch] = useState("");
  const [summaryMovementTypeFilter, setSummaryMovementTypeFilter] = useState("");
  const [summaryPage, setSummaryPage] = useState(1);
  const [summaryPageSize, setSummaryPageSize] = useState(SUMMARY_PAGE_SIZE_OPTIONS[0]);
  // Crew Summary table's own server-fetched page — separate from
  // `uploadedCrewList` (the unfiltered full crew list used by the service
  // "select crew" popups and the per-movement-type preview modal), since the
  // table is now paginated/searched/filtered via crew/get_crew_list params
  // rather than sliced client-side.
  const [summaryCrewList, setSummaryCrewList] = useState([]);
  const [summaryTotal, setSummaryTotal] = useState(0);
  // Starts true so the "no crew match" empty state can't flash before the
  // first crew/get_crew_list fetch resolves.
  const [isSummaryLoading, setIsSummaryLoading] = useState(true);
  // Bumped after any mutation (upload, inline edit, bulk doc upload) that
  // should be reflected in the Crew Summary table on its next fetch.
  const [summaryRefreshTick, setSummaryRefreshTick] = useState(0);
  const [editingRowId, setEditingRowId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [deletingRowId, setDeletingRowId] = useState(null);
  const [isUploadingPassports, setIsUploadingPassports] = useState(false);
  const [isUploadingIqamas, setIsUploadingIqamas] = useState(false);
  const [isUploadingVisas, setIsUploadingVisas] = useState(false);
  const summaryPassportInputRef = useRef(null);
  const summaryIqamaInputRef = useRef(null);
  const summaryVisaInputRef = useRef(null);

  // "Request Launch Hire" inline panel — a single required datetime field,
  // submitted separately from the crew-list-driven Transport/Medical/Hotel
  // flows above (see handleSubmitLaunchHire below).
  const [showLaunchHireForm, setShowLaunchHireForm] = useState(false);
  const [launchDate, setLaunchDate] = useState("");
  const [launchTime, setLaunchTime] = useState("");
  const [launchLocation, setLaunchLocation] = useState("");
  const [launchDateTimeError, setLaunchDateTimeError] = useState("");
  const [isSubmittingLaunchHire, setIsSubmittingLaunchHire] = useState(false);
  const [launchHireRequested, setLaunchHireRequested] = useState(false);
  const [launchHireEnabled, setLaunchHireEnabled] = useState(false);
  const sharedCallDetail = useContext(CallDetailContext);

  const resolveCallAndVesselIds = useCallback(async () => {
    let resolvedCallId = Number(formValues?.call_id ?? formValues?.callId ?? card?.call_id ?? card?.callId);
    let resolvedVesselId = Number(formValues?.vessel_id ?? formValues?.vesselId ?? card?.vessel_id ?? card?.vesselId);

    if ((!resolvedCallId || !resolvedVesselId) && resolvedCallId) {
      try {
        const { data: callDetailResponse } = await callFileService.getCallDetail(resolvedCallId);
        const callDetailData =
          callDetailResponse?.data?.[0] ||
          callDetailResponse?.data ||
          callDetailResponse?.detail ||
          callDetailResponse;
        if (!resolvedCallId) resolvedCallId = Number(callDetailData?.call_id ?? callDetailData?.id);
        if (!resolvedVesselId) resolvedVesselId = Number(callDetailData?.vessel_id);
      } catch {
        // resolvedCallId/resolvedVesselId stay unset — handled by callers
      }
    }

    return { resolvedCallId, resolvedVesselId };
  }, [formValues?.call_id, formValues?.callId, formValues?.vessel_id, formValues?.vesselId, card?.call_id, card?.callId, card?.vessel_id, card?.vesselId]);

  useEffect(() => {
    fetchAllNationalities();
  }, [fetchAllNationalities]);

  // Fetches call detail to check the `launch_hire` flag — the "Request
  // Launch Hire" action only applies to calls the backend has flagged for it.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { resolvedCallId } = await resolveCallAndVesselIds();
      if (cancelled || !resolvedCallId) return;
      // The drawer already has this call's detail — no need to request it again.
      if (sharedCallDetail?.callId === String(resolvedCallId) && sharedCallDetail.detail) {
        setLaunchHireEnabled(Number(sharedCallDetail.detail.launch_hire) === 1);
        return;
      }
      try {
        const { data: callDetailResponse } = await callFileService.getCallDetail(resolvedCallId);
        const callDetailData =
          callDetailResponse?.data?.[0] || callDetailResponse?.data || callDetailResponse?.detail || callDetailResponse;
        if (!cancelled) setLaunchHireEnabled(Number(callDetailData?.launch_hire) === 1);
      } catch {
        // launchHireEnabled stays false — button remains hidden
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resolveCallAndVesselIds, sharedCallDetail]);

  const nationalityOptions = useMemo(
    () =>
      (Array.isArray(nationalities) ? nationalities : []).map((item) => ({
        value: String(item.country_id),
        label: item.nationality,
      })),
    [nationalities]
  );

  // Populate the crew list already uploaded for this call/vessel on load.
  // Also mirrors into formValues.crewList (not just local state) so the
  // gated service listings in Husbandry.jsx — which filter this same list
  // by each service's selected crew ids — see the real crew even when this
  // dashboard was never opened this session (sidebar deep-links straight
  // into a service's crew listing without mounting this component first).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { resolvedCallId } = await resolveCallAndVesselIds();
      if (cancelled || !resolvedCallId) return;
      const list = await fetchCallCrewList({
        payload: { call_id: resolvedCallId, page: 1, limit: 1000 },
      });
      if (cancelled || !Array.isArray(list)) return;
      setUploadedCrewList(list);
      handleChange("crewList")({ target: { value: list } });
      handleChange("crewCount")({ target: { value: list.length } });

      // Pull each movement type's tracked upload record (uploaded_crew_file)
      // so the "Uploaded Crew Lists" panel reflects the file actually saved
      // on the backend, not just files uploaded during this session.
      MOVEMENT_TYPE_OPTIONS.forEach((option) => {
        fetchCallCrewList({
          payload: {
            call_id: resolvedCallId,
            page: 1,
            limit: 1,
            movement_type: option.value,
          },
          cb: (_rows, _pagination, uploadedFile) => {
            if (cancelled || !uploadedFile) return;
            const idsForType = getCrewIdsForMovementType(list, option.value);
            setCrewUploads((prev) => ({
              ...prev,
              [option.value]: {
                name: uploadedFile.crew_file || `${option.label} crew list`,
                size: undefined,
                movementType: option.value,
                status: "completed",
                crewCount: idsForType.length,
                crewIds: idsForType,
                uploadedAt: uploadedFile.uploaded_at,
                fileUrl: uploadedFile.crew_file_url,
              },
            }));
          },
        });
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [resolveCallAndVesselIds, fetchCallCrewList, handleChange]);

  // Debounce the Crew Summary search box before it drives a server request.
  useEffect(() => {
    const handle = setTimeout(() => {
      setDebouncedSummarySearch(summarySearch.trim());
    }, 350);
    return () => clearTimeout(handle);
  }, [summarySearch]);

  // A new search term, movement-type filter or page size always starts back at page 1.
  useEffect(() => {
    setSummaryPage(1);
  }, [debouncedSummarySearch, summaryMovementTypeFilter, summaryPageSize, summaryDate]);

  // Full list for the chosen date, so the tab counts match the filtered table.
  useEffect(() => {
    let cancelled = false;
    setDatedCrewList([]);
    if (!summaryDate) return undefined;
    (async () => {
      const { resolvedCallId } = await resolveCallAndVesselIds();
      if (cancelled || !resolvedCallId) return;
      const list = await fetchCallCrewList({
        payload: { call_id: resolvedCallId, page: 1, limit: 1000, import_date: summaryDate },
      });
      if (!cancelled && Array.isArray(list)) setDatedCrewList(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [resolveCallAndVesselIds, fetchCallCrewList, summaryDate, summaryRefreshTick]);

  const totalSummaryPages = Math.max(1, Math.ceil(summaryTotal / summaryPageSize));
  const effectiveSummaryPage = Math.min(Math.max(summaryPage, 1), totalSummaryPages);

  // Crew Summary table — server-driven page/search/movement-type-filter via
  // crew/get_crew_list (call_id, page, limit, search, movement_type).
  // Separate from the mount effect above, which keeps fetching the full,
  // unfiltered crew list for the service "select crew" popups and the
  // per-movement-type preview modal.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { resolvedCallId } = await resolveCallAndVesselIds();
      if (cancelled || !resolvedCallId) return;
      setIsSummaryLoading(true);
      const list = await fetchCallCrewList({
        payload: {
          call_id: resolvedCallId,
          page: effectiveSummaryPage,
          limit: summaryPageSize,
          search: debouncedSummarySearch || undefined,
          movement_type: summaryMovementTypeFilter || undefined,
          import_date: summaryDate || undefined,
        },
        cb: (rows, pagination) => {
          if (cancelled) return;
          setSummaryTotal(Number(pagination?.total ?? (Array.isArray(rows) ? rows.length : 0)));
        },
      });
      if (cancelled) return;
      setSummaryCrewList(Array.isArray(list) ? list : []);
      setIsSummaryLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    resolveCallAndVesselIds,
    fetchCallCrewList,
    effectiveSummaryPage,
    summaryPageSize,
    debouncedSummarySearch,
    summaryMovementTypeFilter,
    summaryDate,
    summaryRefreshTick,
  ]);

  // Accepts one or more crew list files for the currently-selected movement
  // type — all files are sent together in one crew/import_crew_ai call via
  // repeated files[] fields, plus movement_type (targetType).
  const handleCrewListFiles = async (fileList, targetType = movementType) => {
    const files = Array.isArray(fileList) ? fileList : Array.from(fileList || []);
    if (files.length === 0) return;
    if (crewUploads[targetType]?.status === "uploading") return;

    setUploadSteps((prev) => ({ ...prev, crewList: { ...prev.crewList, status: "uploading" } }));
    setCrewUploads((prev) => ({
      ...prev,
      [targetType]: {
        ...(prev[targetType] || {}),
        name: files[0].name,
        size: files[0].size,
        movementType: targetType,
        status: "uploading",
        crewCount: prev[targetType]?.crewCount ?? 0,
        crewIds: prev[targetType]?.crewIds ?? [],
      },
    }));

    const { resolvedCallId, resolvedVesselId } = await resolveCallAndVesselIds();
    if (!resolvedCallId || !resolvedVesselId) {
      setUploadSteps((prev) => ({ ...prev, crewList: { ...prev.crewList, status: "failed" } }));
      setCrewUploads((prev) => ({ ...prev, [targetType]: { ...(prev[targetType] || {}), status: "failed" } }));
      notify("Unable to upload: missing call or vessel information.", "error");
      return;
    }

    const formData = new FormData();
    formData.append("call_id", String(resolvedCallId));
    formData.append("vessel_id", String(resolvedVesselId));
    formData.append("movement_type", targetType);
    formData.append("import_date", importDate);
    files.forEach((file) => formData.append("files[]", file));

    let successCount = 0;
    let importResponse;
    try {
      importResponse = await importCrewFile({ formData });
      successCount = files.length;
    } catch {
      // handled below via successCount === 0
    }

    const list = await fetchCallCrewList({
      payload: { call_id: resolvedCallId, page: 1, limit: 1000 },
    });
    const refreshedList = Array.isArray(list) ? list : [];
    setUploadedCrewList(refreshedList);
    handleChange("crewList")({ target: { value: refreshedList } });
    handleChange("crewCount")({ target: { value: refreshedList.length } });

    if (successCount === 0) {
      setUploadSteps((prev) => ({ ...prev, crewList: { ...prev.crewList, status: "failed" } }));
      setCrewUploads((prev) => ({ ...prev, [targetType]: { ...(prev[targetType] || {}), status: "failed" } }));
      notify("Failed to upload crew list. Please try again.", "error");
      return;
    }

    setUploadSteps((prev) => ({
      ...prev,
      crewList: { status: "completed", files: files.map((f) => ({ name: f.name })), progress: 100 },
    }));

    // Crew belonging to this batch = everything not already known to
    // belong to the other movement type (prefers a real movement_type
    // field from the backend when present).
    const otherType = targetType === "Sign On" ? "Sign Off" : "Sign On";
    const otherIds = new Set(crewUploads[otherType]?.crewIds || []);
    const idsForThisType = [];
    refreshedList.forEach((crew, index) => {
      const id = getCrewOptionId(crew, index);
      const backendTag = crew?.movement_type ?? crew?.movementType;
      const belongsHere = backendTag === targetType || (!backendTag && !otherIds.has(id));
      if (belongsHere) idsForThisType.push(id);
    });

    setCrewUploads((prev) => ({
      ...prev,
      [targetType]: {
        name: files[files.length - 1].name,
        size: files[files.length - 1].size,
        movementType: targetType,
        status: "completed",
        crewCount: idsForThisType.length,
        crewIds: idsForThisType,
        uploadedAt: new Date().toISOString(),
      },
    }));
    setSummarySelectedIds([]);
    setSummaryRefreshTick((tick) => tick + 1);

    setUploadHistory((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${files[files.length - 1].name}`,
        name: files[files.length - 1].name,
        movementTypeLabel: targetType,
        crewCount: idsForThisType.length,
        uploadedAt: new Date().toISOString(),
      },
    ]);
    notify(getApiMessage(importResponse, `Crew list uploaded — ${idsForThisType.length} crew member(s) loaded.`), "success");
  };

  // "Paste from Excel" rows are saved via crew/save_crew (the store resolves vessel_id), then the summary is refreshed.
  const handleSavePastedCrew = async (rows) => {
    const { resolvedCallId } = await resolveCallAndVesselIds();
    if (!resolvedCallId) {
      notify("Unable to save: missing call information.", "error");
      return false;
    }
    try {
      const response = await saveCrewData({ payload: { call_id: resolvedCallId, import_date: importDate, crew: rows.map((row) => ({ ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, String(v ?? "").trim()])), import_date: importDate })) } });
      const list = await fetchCallCrewList({ payload: { call_id: resolvedCallId, page: 1, limit: 1000 } });
      const refreshedList = Array.isArray(list) ? list : [];
      setUploadedCrewList(refreshedList);
      handleChange("crewList")({ target: { value: refreshedList } });
      handleChange("crewCount")({ target: { value: refreshedList.length } });
      setSummaryRefreshTick((tick) => tick + 1);
      notify(getApiMessage(response, `${rows.length} crew member(s) saved.`), "success");
      return true;
    } catch {
      return false; // error already surfaced by the store
    }
  };

  // Passport/Iqama dropzones — crew/upload_passport_copies + passports[] +
  // call_id, or crew/upload_iqama_copies + iqamas[] + call_id — same
  // real-endpoint pattern as the Crew Summary bulk actions. Refetches
  // crew/get_crew_list afterwards so the doc status icons reflect the real
  // result.
  const handleCrewDocCopyUpload = (kind) => async (fileList) => {
    if (!canUploadDocKind[kind]) return;
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const stepKey = kind === "passport" ? "passport" : "iqama";
    const uploadAction = kind === "passport" ? uploadPassportCopies : uploadIqamaCopies;
    const label = kind === "passport" ? "Passport" : "Iqama";

    setUploadSteps((prev) => ({ ...prev, [stepKey]: { ...prev[stepKey], status: "uploading" } }));

    const { resolvedCallId } = await resolveCallAndVesselIds();
    if (!resolvedCallId) {
      setUploadSteps((prev) => ({ ...prev, [stepKey]: { ...prev[stepKey], status: "failed" } }));
      notify("Unable to upload: missing call information.", "error");
      return;
    }

    const formData = new FormData();
    formData.append("call_id", String(resolvedCallId));
    if (kind === "passport") {
      files.forEach((file, index) => formData.append(`passports[${index}]`, file));
    } else {
      files.forEach((file) => formData.append("iqamas[]", file));
    }

    try {
      const uploadResponse = await uploadAction({ formData });
      if (resolvedCallId) {
        const list = await fetchCallCrewList({
          payload: { call_id: resolvedCallId, page: 1, limit: 1000 },
        });
        if (Array.isArray(list)) {
          setUploadedCrewList(list);
          handleChange("crewList")({ target: { value: list } });
          handleChange("crewCount")({ target: { value: list.length } });
        }
      }
      setSummaryRefreshTick((tick) => tick + 1);
      setUploadSteps((prev) => ({ ...prev, [stepKey]: { status: "completed", files, progress: 100 } }));
      notify(getApiMessage(uploadResponse, `${label} uploaded — ${files.length} file(s).`), "success");
    } catch {
      setUploadSteps((prev) => ({ ...prev, [stepKey]: { ...prev[stepKey], status: "failed" } }));
      notify(`Failed to upload ${label.toLowerCase()} copies. Please try again.`, "error");
    }
  };

  const handlePassportFiles = handleCrewDocCopyUpload("passport");
  const handleIqamaFiles = handleCrewDocCopyUpload("iqama");

  // Visa — crew/upload_visa_copies + visas[] + call_id. Unlike Passport/Iqama
  // (one call with every file batched into a single FormData), each file
  // here gets its own API call so one file failing doesn't block the rest;
  // refetches crew/get_crew_list once afterwards so the doc icons reflect
  // the real result. Shared by the dropzone and the Crew Summary bulk
  // action below.
  const uploadVisaFiles = async (files) => {
    const { resolvedCallId } = await resolveCallAndVesselIds();
    if (!resolvedCallId) {
      notify("Unable to upload: missing call information.", "error");
      return 0;
    }

    let successCount = 0;
    let visaResponse;
    for (const file of files) {
      const formData = new FormData();
      formData.append("call_id", String(resolvedCallId));
      formData.append("visas[]", file);
      try {
        visaResponse = await uploadVisaCopies({ formData });
        successCount += 1;
      } catch {
        // this file failed — continue with the rest
      }
    }

    if (resolvedCallId) {
      const list = await fetchCallCrewList({
        payload: { call_id: resolvedCallId, page: 1, limit: 1000 },
      });
      if (Array.isArray(list)) {
        setUploadedCrewList(list);
        handleChange("crewList")({ target: { value: list } });
        handleChange("crewCount")({ target: { value: list.length } });
      }
    }
    setSummaryRefreshTick((tick) => tick + 1);

    if (successCount === files.length) {
      notify(getApiMessage(visaResponse, `Visa uploaded — ${successCount} file(s).`), "success");
    } else if (successCount > 0) {
      notify(`Visa uploaded — ${successCount} of ${files.length} file(s). Some uploads failed.`, "error");
    } else {
      notify("Failed to upload visa copies. Please try again.", "error");
    }
    return successCount;
  };

  const handleVisaFiles = async (fileList) => {
    if (!canUploadVisa) return;
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setUploadSteps((prev) => ({ ...prev, visa: { ...prev.visa, status: "uploading" } }));
    const successCount = await uploadVisaFiles(files);
    setUploadSteps((prev) => ({
      ...prev,
      visa: successCount > 0 ? { status: "completed", files, progress: 100 } : { ...prev.visa, status: "failed" },
    }));
  };

  // Saves the crew selection against the service and goes straight to the
  // request step — the service's own form for services that have one
  // (Transport/Medical/Hotel/CG Pass/Zawil Pass), or a submission
  // confirmation for ones that don't yet.
  const assignCrewToService = (card, crewIds) => {
    handleChange(card.crewField)({ target: { value: crewIds } });
    setSelectedServiceCrewMap((prev) => ({ ...prev, [card.tabName]: crewIds }));

    if (card.hasServiceForm) {
      onNavigateToTab?.(card.tabName);
    } else {
      notify(`${card.label} request submitted.`, "success");
    }
  };

  // Crew already checked off in the Crew Summary table goes straight to the
  // service's form — no separate "Select Crew" page. Otherwise fall back to
  // that page so crew can be picked first.
  const handleServiceCardClick = (card) => {
    if (summarySelectedIds.length > 0) {
      assignCrewToService(card, summarySelectedIds);
      setSummarySelectedIds([]);
      return;
    }
    setSelectedServiceForCrew(card);
    // Default to "all crew selected" the first time a service is opened;
    // re-opening it later restores whatever was picked last.
    const existingSelection = selectedServiceCrewMap[card.tabName];
    setSelectedCrewIds(existingSelection || crewWithIds.map(({ id }) => id));
    setShowCrewSelectView(true);
  };

  const handleBackFromCrewSelect = () => {
    setShowCrewSelectView(false);
    setSelectedServiceForCrew(null);
    setSelectedCrewIds([]);
  };

  const handleSubmitCrewSelection = () => {
    if (!selectedServiceForCrew || selectedCrewIds.length === 0) return;
    assignCrewToService(selectedServiceForCrew, selectedCrewIds);
    setShowCrewSelectView(false);
    setSelectedServiceForCrew(null);
    setSelectedCrewIds([]);
  };

  const crewWithIds = uploadedCrewList.map((crew, index) => ({
    crew,
    index,
    id: getCrewOptionId(crew, index),
  }));

  // Shared row-shaping for both the full crew list (preview modal, "select
  // all" default) and the server-paginated Crew Summary table below.
  // Passport/Iqama/Visa are all backed by real upload endpoints and
  // crew/update_crew (see handleSaveEdit), so every field here comes
  // straight from the refetched crew list with no client-side override.
  const toCrewSummaryRow = useCallback(
    (crew, id) => {
      const movementTypeRaw = crew?.movement_type || "";
      const movementTypeValue = movementTypeRaw.toLowerCase().trim().replace(/\s+/g, "_");
      const assignedTo = (tabName) => Boolean(selectedServiceCrewMap[tabName]?.includes(id));

      return {
        id,
        crewId: crew?.crew_id ?? crew?.crew_change_id ?? id,
        crewName: crew?.crew_name ?? "",
        dateOfBirth: crew?.date_of_birth ?? "",
        nationality: crew?.nationality ?? "N/A",
        rank: crew?.rank ?? "",
        movementType: movementTypeRaw,
        movementTypeValue,
        passport: hasDocumentUrl(crew?.passport_copy_url),
        iqama: hasDocumentUrl(crew?.iqama_copy_url),
        visa: hasDocumentUrl(crew?.visa_copy_url),
        cgPass: false,
        zawilPass: false,
        transportCount: assignedTo("transport") ? 1 : 0,
        hotelCount: assignedTo("hotel") ? 1 : 0,
        medicalCount: assignedTo("medicalService") ? 1 : 0,
      };
    },
    [selectedServiceCrewMap]
  );

  // Full, unfiltered crew list — feeds the per-movement-type preview modal
  // and the "no crew uploaded yet" empty state, independent of whatever
  // search/filter/page is currently applied to the Crew Summary table.
  const crewSummaryRows = useMemo(
    () => crewWithIds.map(({ crew, id }) => toCrewSummaryRow(crew, id)),
    [crewWithIds, toCrewSummaryRow]
  );

  // Crew Summary table rows — already search/filter/paginated server-side
  // (see the crew/get_crew_list fetch effect above), so this is just row
  // shaping, no further client-side slicing.
  const summaryTableRows = useMemo(() => {
    const withIds = summaryCrewList.map((crew, index) => ({ crew, id: getCrewOptionId(crew, index) }));
    return withIds.map(({ crew, id }) => toCrewSummaryRow(crew, id));
  }, [summaryCrewList, toCrewSummaryRow]);

  // Newest first, restricted to entries uploaded on today's calendar date.
  const todaysUploadHistory = useMemo(() => {
    const todayKey = new Date().toDateString();
    return uploadHistory
      .filter((entry) => new Date(entry.uploadedAt).toDateString() === todayKey)
      .slice()
      .reverse();
  }, [uploadHistory]);

  // Per-filter tab counts, limited to the date filter when one is set.
  const countedCrew = summaryDate ? datedCrewList : uploadedCrewList;
  const summaryMovementCounts = useMemo(
    () =>
      countedCrew.reduce((counts, crew) => {
        counts[crew?.movement_type] = (counts[crew?.movement_type] || 0) + 1;
        return counts;
      }, {}),
    [countedCrew]
  );

  // [date, crew count] for every date a crew list was imported on, newest first.
  const importDateCounts = useMemo(() => {
    const counts = {};
    uploadedCrewList.forEach((crew) => {
      const date = String(crew?.import_date ?? "").slice(0, 10);
      if (date) counts[date] = (counts[date] || 0) + 1;
    });
    return Object.entries(counts).sort(([a], [b]) => b.localeCompare(a));
  }, [uploadedCrewList]);

  const totalSummaryItems = summaryTotal;
  const startSummaryItem = totalSummaryItems === 0 ? 0 : (effectiveSummaryPage - 1) * summaryPageSize + 1;
  const endSummaryItem = totalSummaryItems === 0 ? 0 : Math.min(effectiveSummaryPage * summaryPageSize, totalSummaryItems);

  const summaryPaginationPages = useMemo(() => {
    const pages = [];
    const windowSize = 5;
    const start = Math.max(1, effectiveSummaryPage - 2);
    const end = Math.min(totalSummaryPages, start + windowSize - 1);
    const adjustedStart = Math.max(1, end - windowSize + 1);
    for (let i = adjustedStart; i <= end; i += 1) pages.push(i);
    return pages;
  }, [effectiveSummaryPage, totalSummaryPages]);

  const handleSummarySearchChange = (e) => {
    setSummarySearch(e.target.value);
  };

  const handleSummaryRowToggle = (rowId) => {
    setSummarySelectedIds((prev) =>
      prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId]
    );
  };

  const handleSummarySelectAll = () => {
    setSummarySelectedIds((prev) =>
      prev.length === summaryTableRows.length ? [] : summaryTableRows.map((row) => row.id)
    );
  };

  // Visa bulk upload — crew/upload_visa_copies + visas[] + call_id, one API
  // call per selected file via the shared uploadVisaFiles helper (see
  // handleVisaFiles above), unlike Passport/Iqama which batch every file
  // into a single call.
  const handleBulkVisaUpload = async (event) => {
    if (!canUploadVisa) return;
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length === 0) return;

    setIsUploadingVisas(true);
    await uploadVisaFiles(files);
    setIsUploadingVisas(false);
  };

  // Passport/Iqama bulk upload — crew/upload_passport_copies + passports[]
  // + call_id, or crew/upload_iqama_copies + iqamas[] + call_id. Unlike the
  // local-only Visa override above, this hits a real endpoint, then
  // refetches crew/get_crew_list so the doc status icons reflect the real
  // result.
  const handleBulkCopyUpload = (kind) => async (event) => {
    if (!canUploadDocKind[kind]) return;
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length === 0) return;

    const setUploading = kind === "passport" ? setIsUploadingPassports : setIsUploadingIqamas;
    const uploadAction = kind === "passport" ? uploadPassportCopies : uploadIqamaCopies;
    const label = kind === "passport" ? "Passport" : "Iqama";

    const { resolvedCallId } = await resolveCallAndVesselIds();
    if (!resolvedCallId) {
      notify("Unable to upload: missing call information.", "error");
      return;
    }

    const formData = new FormData();
    formData.append("call_id", String(resolvedCallId));
    if (kind === "passport") {
      files.forEach((file, index) => formData.append(`passports[${index}]`, file));
    } else {
      files.forEach((file) => formData.append("iqamas[]", file));
    }

    setUploading(true);
    try {
      const uploadResponse = await uploadAction({ formData });
      if (resolvedCallId) {
        const list = await fetchCallCrewList({
          payload: { call_id: resolvedCallId, page: 1, limit: 1000 },
        });
        if (Array.isArray(list)) {
          setUploadedCrewList(list);
          handleChange("crewList")({ target: { value: list } });
          handleChange("crewCount")({ target: { value: list.length } });
        }
      }
      setSummaryRefreshTick((tick) => tick + 1);
      notify(getApiMessage(uploadResponse, `${label} uploaded — ${files.length} file(s).`), "success");
    } catch {
      notify(`Failed to upload ${label.toLowerCase()} copies. Please try again.`, "error");
    } finally {
      setUploading(false);
    }
  };

  const handleStartEdit = (row) => {
    setEditingRowId(row.id);
    const draft = Object.fromEntries(EDITABLE_SUMMARY_FIELDS.map((field) => [field, row[field]]));
    // The crew list only carries the nationality's display text, not its
    // country_id, so resolve the select's starting value by matching that
    // text against the fetched nationality options.
    const matchedNationality = nationalityOptions.find(
      (option) => option.label?.trim().toLowerCase() === String(row.nationality ?? "").trim().toLowerCase()
    );
    draft.nationality = matchedNationality?.value ?? "";
    setEditDraft(draft);
  };

  const handleCancelEdit = () => {
    setEditingRowId(null);
    setEditDraft(null);
  };

  const handleEditFieldChange = (field) => (e) => {
    const { value } = e.target;
    setEditDraft((prev) => ({ ...prev, [field]: value }));
  };

  // Persists inline Crew Summary edits via crew/update_crew, then refetches
  // crew/get_crew_list so the table reflects the saved values.
  const handleSaveEdit = async () => {
    if (!canEditCrew) return;
    if (!editingRowId || !editDraft) return;
    const row = crewSummaryRows.find((summaryRow) => summaryRow.id === editingRowId);
    const crewIdNum = Number(row?.crewId);
    if (!crewIdNum) {
      notify("Unable to save: missing crew id.", "error");
      return;
    }

    setIsSavingEdit(true);
    try {
      const updateResponse = await updateCrewInfo({
        payload: {
          crew_id: crewIdNum,
          crew_name: editDraft.crewName,
          date_of_birth: editDraft.dateOfBirth,
          country_id: editDraft.nationality,
          rank: editDraft.rank,
        },
      });

      const { resolvedCallId } = await resolveCallAndVesselIds();
      if (resolvedCallId) {
        const list = await fetchCallCrewList({
          payload: { call_id: resolvedCallId, page: 1, limit: 1000 },
        });
        if (Array.isArray(list)) {
          setUploadedCrewList(list);
          handleChange("crewList")({ target: { value: list } });
          handleChange("crewCount")({ target: { value: list.length } });
        }
      }
      setSummaryRefreshTick((tick) => tick + 1);

      notify(getApiMessage(updateResponse, "Crew details updated."), "success");
      setEditingRowId(null);
      setEditDraft(null);
    } catch {
      // error already surfaced via notify in the store; keep editing state so the user can retry
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Deletes a crew member via crew/delete_crew/{crew_id}, then refetches the
  // crew list so both the summary table and the rest of the dashboard
  // (service popups, crewCount, etc.) drop the removed crew member.
  const handleDeleteCrew = async (row) => {
    if (!canDeleteCrew) return;
    const crewIdNum = Number(row?.crewId);
    if (!crewIdNum) {
      notify("Unable to delete: missing crew id.", "error");
      return;
    }
    if (!window.confirm(`Remove ${row.crewName || "this crew member"} from the crew list?`)) return;

    setDeletingRowId(row.id);
    try {
      const deleteResponse = await deleteCrew({ crewId: crewIdNum });

      const { resolvedCallId } = await resolveCallAndVesselIds();
      if (resolvedCallId) {
        const list = await fetchCallCrewList({
          payload: { call_id: resolvedCallId, page: 1, limit: 1000 },
        });
        if (Array.isArray(list)) {
          setUploadedCrewList(list);
          handleChange("crewList")({ target: { value: list } });
          handleChange("crewCount")({ target: { value: list.length } });
        }
      }
      setSummarySelectedIds((prev) => prev.filter((id) => id !== row.id));
      setSummaryRefreshTick((tick) => tick + 1);

      notify(getApiMessage(deleteResponse, "Crew member removed."), "success");
    } catch {
      // error already surfaced via notify in the store
    } finally {
      setDeletingRowId(null);
    }
  };

  // Enabled once we at least know the call — vessel_id is resolved lazily
  // by resolveCallAndVesselIds() at submit time (same as every other upload
  // flow on this dashboard), so it isn't required just to open the panel.
  const hasCallInfo = Boolean(formValues?.call_id ?? formValues?.callId ?? card?.call_id ?? card?.callId);

  const handleCancelLaunchHire = () => {
    if (isSubmittingLaunchHire) return;
    setShowLaunchHireForm(false);
    setLaunchDate("");
    setLaunchTime("");
    setLaunchLocation("");
    setLaunchDateTimeError("");
  };

  const handleLaunchHireButtonClick = () => {
    if (isSubmittingLaunchHire) return;
    if (showLaunchHireForm) {
      handleCancelLaunchHire();
    } else {
      setShowLaunchHireForm(true);
    }
  };

  const handleLaunchDateTimeChange = ({ date, time }) => {
    setLaunchDate(date);
    setLaunchTime(time);
    if (!date) return;
    const selected = new Date(`${date}T${time || "00:00"}`);
    if (!Number.isNaN(selected.getTime()) && selected.getTime() >= Date.now()) {
      setLaunchDateTimeError("");
    }
  };

  const handleSubmitLaunchHire = async () => {
    if (isSubmittingLaunchHire) return;
    if (!launchLocation) {
      setLaunchDateTimeError("Select a location.");
      return;
    }
    if (!launchDate) {
      setLaunchDateTimeError("Select a launch date and time.");
      return;
    }
    const selected = new Date(`${launchDate}T${launchTime || "00:00"}`);
    if (Number.isNaN(selected.getTime()) || selected.getTime() < Date.now()) {
      setLaunchDateTimeError("Launch date and time cannot be in the past.");
      return;
    }

    setIsSubmittingLaunchHire(true);
    try {
      const { resolvedCallId } = await resolveCallAndVesselIds();
      if (!resolvedCallId) {
        notify("Unable to submit: missing call information.", "error");
        return;
      }

      const bookingResponse = await createCrewChangeBooking({
        call_id: resolvedCallId,
        booking_datetime: buildApiDateTime(launchDate, launchTime),
        location: launchLocation,
      });

      notify(getApiMessage(bookingResponse, "Launch hire request submitted successfully."), "success");
      setShowLaunchHireForm(false);
      setLaunchDate("");
      setLaunchTime("");
      setLaunchLocation("");
      setLaunchDateTimeError("");
      setLaunchHireRequested(true);
    } catch (err) {
      notify(
        err?.response?.data?.message ?? "Failed to submit launch hire request. Please try again.",
        "error"
      );
    } finally {
      setIsSubmittingLaunchHire(false);
    }
  };

  const pasteModal = showPasteModal && (
    <CrewPasteModal
      show
      importDate={importDate}
      onImportDateChange={setImportDate}
      onSave={handleSavePastedCrew}
      onClose={() => setShowPasteModal(false)}
    />
  );

  if (showCrewSelectView && selectedServiceForCrew) {
    return (
      <CrewServiceSelectPage
        service={selectedServiceForCrew}
        crewRows={crewSummaryRows}
        selectedCrewIds={selectedCrewIds}
        onChangeSelected={setSelectedCrewIds}
        cardColor={cardColor}
        onBack={handleBackFromCrewSelect}
        onSubmit={handleSubmitCrewSelection}
      />
    );
  }

  return (
    <div className="husbandry-service-selection crew-management-dashboard" style={{ "--card-color": cardColor }}>
      {pasteModal}
      <div className="husbandry-service-selection-content">
        <div className="husbandry-service-hero">
          <CrewUploadHub
            movementOptions={MOVEMENT_TYPE_OPTIONS}
            /* Card counts follow the live crew list, so paste and delete update them too. */
            crewUploads={Object.fromEntries(
              Object.entries(crewUploads).map(([type, upload]) => [
                type,
                upload && { ...upload, crewCount: getCrewIdsForMovementType(uploadedCrewList, type).length },
              ])
            )}
            totalCrew={uploadedCrewList.length}
            canUploadCrewList={canUploadCrewList}
            onUploadCrewList={handleCrewListFiles}
            onPasteCrew={() => setShowPasteModal(true)}
            importDate={importDate}
            onImportDateChange={setImportDate}
            docSteps={uploadSteps}
            docVisibleKeys={Object.keys(canUploadDocKind).filter((kind) => canUploadDocKind[kind])}
            onSelectPassportFiles={handlePassportFiles}
            onSelectIqamaFiles={handleIqamaFiles}
            onSelectVisaFiles={handleVisaFiles}
            historyEntries={todaysUploadHistory}
            onBack={onBackToServiceSelection}
            cardColor={cardColor}
          />

          {summarySelectedIds.length > 0 && (
            <div className="crew-mgmt-service-grid">
              <div className="crew-mgmt-service-grid__head">
                <span className="crew-mgmt-service-grid__title">Assign services</span>
                <span className="crew-mgmt-service-grid__meta">
                  <strong>{summarySelectedIds.length}</strong> crew selected
                </span>
              </div>
              {CREW_SERVICE_CARDS.filter(
                (card) => launchHireEnabled || card.id !== CREW_MANAGEMENT_SUBTABS.LAUNCH_HIRE
              ).map((card) => {
                const isDisabled = crewWithIds.length === 0;

                return (
                  <button
                    key={card.id}
                    type="button"
                    className={`crew-mgmt-service-box${isDisabled ? " crew-mgmt-service-box--disabled" : ""}`}
                    onClick={() => handleServiceCardClick(card)}
                    disabled={isDisabled}
                    title={isDisabled ? "Upload a crew list to enable this service." : undefined}
                    style={{ "--card-color": cardColor }}
                  >
                    <div className="crew-mgmt-service-box-icon">
                      <HusbIcon id={card.id} />
                    </div>
                    <div className="crew-mgmt-service-box-content">
                      <span className="crew-mgmt-service-box-label">{card.label}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="crew-mgmt-summary-section" style={cardColor ? { "--card-color": cardColor } : undefined}>
          <div className="crew-listing-header">
            <div className="crew-listing-header__left">
              <h2 className="crew-listing-title">Crew Summary</h2>
              <div className="crew-summary-movement-filter" role="tablist" aria-label="Filter by movement type">
                <button
                  type="button"
                  role="tab"
                  aria-selected={summaryMovementTypeFilter === ""}
                  className={`crew-summary-movement-filter__btn${summaryMovementTypeFilter === "" ? " crew-summary-movement-filter__btn--active" : ""}`}
                  style={summaryMovementTypeFilter === "" ? { background: cardColor || "#00368c", color: "#fff" } : undefined}
                  onClick={() => setSummaryMovementTypeFilter("")}
                >
                  All
                  <span className="crew-summary-movement-filter__count">{countedCrew.length}</span>
                </button>
                {MOVEMENT_TYPE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="tab"
                    aria-selected={summaryMovementTypeFilter === option.value}
                    className={`crew-summary-movement-filter__btn${summaryMovementTypeFilter === option.value ? " crew-summary-movement-filter__btn--active" : ""}`}
                    style={summaryMovementTypeFilter === option.value ? { background: cardColor || "#00368c", color: "#fff" } : undefined}
                    onClick={() => setSummaryMovementTypeFilter(option.value)}
                  >
                    {option.label}
                    <span className="crew-summary-movement-filter__count">{summaryMovementCounts[option.value] || 0}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="crew-summary-header-actions">
              {launchHireEnabled && (
                <div className="crew-launch-hire-trigger">
                  <button
                    type="button"
                    className="crew-header-btn crew-header-btn--launch-hire crew-header-btn--request-launch-hire"
                    disabled={!hasCallInfo}
                    aria-expanded={showLaunchHireForm}
                    title={!hasCallInfo ? "Call or vessel information is unavailable." : undefined}
                    onClick={handleLaunchHireButtonClick}
                  >
                    <FiNavigation size={14} aria-hidden="true" />
                    <span className="crew-header-btn__label">Request Launch Hire</span>
                  </button>
                  {launchHireRequested && (
                    <span className="crew-launch-hire-status-chip">
                      <FiCheck size={12} aria-hidden="true" />
                      Launch Hire Requested
                    </span>
                  )}
                </div>
              )}

              <div className="crew-summary-movement-filter crew-summary-date-filter" role="tablist" aria-label="Filter by import date">
                {[["", uploadedCrewList.length], ...importDateCounts].map(([date, count]) => (
                  <button
                    key={date || "all"}
                    type="button"
                    role="tab"
                    aria-selected={summaryDate === date}
                    className={`crew-summary-movement-filter__btn${summaryDate === date ? " crew-summary-movement-filter__btn--active" : ""}`}
                    onClick={() => setSummaryDate(date)}
                  >
                    {date ? dayjs(date).format("DD/MM/YYYY") : "All dates"}
                    <span className="crew-summary-movement-filter__count">{count}</span>
                  </button>
                ))}
              </div>

              <div className="crew-summary-search">
                <FiSearch size={14} className="crew-summary-search__icon" />
                <input
                  type="text"
                  className="crew-summary-search__input"
                  placeholder="Search crew name"
                  value={summarySearch}
                  onChange={handleSummarySearchChange}
                />
              </div>

              {summarySelectedIds.length > 0 && (
                <div className="crew-summary-bulk-actions">
                  {canUploadPassport && (
                    <>
                      <button
                        type="button"
                        className="crew-header-btn crew-summary-btn crew-summary-btn--bulk"
                        disabled={isUploadingPassports}
                        onClick={() => summaryPassportInputRef.current?.click()}
                      >
                        <FiUpload size={13} aria-hidden="true" />
                        <span className="crew-header-btn__label">
                          {isUploadingPassports ? "Uploading Passport…" : "Upload Passport"}
                        </span>
                      </button>
                      <input
                        ref={summaryPassportInputRef}
                        type="file"
                        multiple
                        className="crew-doc-input"
                        onChange={handleBulkCopyUpload("passport")}
                      />
                    </>
                  )}
                  {canUploadIqama && (
                    <>
                      <button
                        type="button"
                        className="crew-header-btn crew-summary-btn crew-summary-btn--bulk"
                        disabled={isUploadingIqamas}
                        onClick={() => summaryIqamaInputRef.current?.click()}
                      >
                        <FiUpload size={13} aria-hidden="true" />
                        <span className="crew-header-btn__label">
                          {isUploadingIqamas ? "Uploading Iqama…" : "Upload Iqama"}
                        </span>
                      </button>
                      <input
                        ref={summaryIqamaInputRef}
                        type="file"
                        multiple
                        className="crew-doc-input"
                        onChange={handleBulkCopyUpload("iqama")}
                      />
                    </>
                  )}
                  {canUploadVisa && (
                    <>
                      <button
                        type="button"
                        className="crew-header-btn crew-summary-btn crew-summary-btn--bulk"
                        disabled={isUploadingVisas}
                        onClick={() => summaryVisaInputRef.current?.click()}
                      >
                        <FiUpload size={13} aria-hidden="true" />
                        <span className="crew-header-btn__label">
                          {isUploadingVisas ? "Uploading Visa…" : "Upload Visa"}
                        </span>
                      </button>
                      <input
                        ref={summaryVisaInputRef}
                        type="file"
                        multiple
                        className="crew-doc-input"
                        onChange={handleBulkVisaUpload}
                      />
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <LaunchHireInlineForm
            open={showLaunchHireForm}
            cardColor={cardColor}
            dateValue={launchDate}
            timeValue={launchTime}
            error={launchDateTimeError}
            isSubmitting={isSubmittingLaunchHire}
            onDateTimeChange={handleLaunchDateTimeChange}
            onCancel={handleCancelLaunchHire}
            onSubmit={handleSubmitLaunchHire}
            locationValue={launchLocation}
            onLocationChange={setLaunchLocation}
          />

          {canViewCrewSummary && (crewSummaryRows.length === 0 ? (
            <CardFormEmptyState
              className="cf-empty-state--framed"
              icon={FiUsers}
              title="No crew uploaded yet"
              message="Use Upload Crew List above. Uploaded crew members will be listed here."
            />
          ) : !isSummaryLoading && summaryTotal === 0 ? (
            <CardFormEmptyState
              className="cf-empty-state--framed"
              icon={FiSearch}
              title="No matching crew"
              message={`Try a different ${summaryMovementTypeFilter || summaryDate ? "filter" : "name"} or clear the ${summaryMovementTypeFilter || summaryDate ? "filter" : "search"}.`}
            />
          ) : (
            <div className="crew-table-wrapper">
              <div className="table-wrapper table-responsive crew-table-container crew-table-scroll">
                <table
                  className="table table-striped crew-table crew-list-table crew-summary-table"
                  style={{ "--card-color": cardColor, tableLayout: "fixed", width: "100%" }}
                >
                  <thead>
                    <tr>
                      <th className="crew-checkbox-cell-header">
                        <input
                          className="crew-list-checkbox crew-list-checkbox--header"
                          type="checkbox"
                          checked={summarySelectedIds.length === summaryTableRows.length && summaryTableRows.length > 0}
                          onChange={handleSummarySelectAll}
                        />
                      </th>
                      <th><span className="crew-th">Crew Name</span></th>
                      <th><span className="crew-th">Movement Type</span></th>
                      <th><span className="crew-th">Passport / Iqama</span></th>
                      <th><span className="crew-th">Visa</span></th>
                      <th><span className="crew-th">CG Pass</span></th>
                      <th><span className="crew-th">Zawil Pass</span></th>
                      <th><span className="crew-th">Transport</span></th>
                      <th><span className="crew-th">Hotel</span></th>
                      <th><span className="crew-th">Medical</span></th>
                      <th><span className="crew-th">Action</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaryTableRows.map((row) => {
                      const isEditing = editingRowId === row.id;
                      return (
                        <tr key={row.id} className={summarySelectedIds.includes(row.id) ? "crew-row-selected" : ""}>
                          <td className="crew-checkbox-cell">
                            <input
                              className="crew-list-checkbox"
                              type="checkbox"
                              checked={summarySelectedIds.includes(row.id)}
                              onChange={() => handleSummaryRowToggle(row.id)}
                            />
                          </td>
                          <td>
                            {isEditing ? (
                              <input
                                type="text"
                                className="crew-edit-input"
                                value={editDraft?.crewName ?? ""}
                                onChange={handleEditFieldChange("crewName")}
                              />
                            ) : (
                              <div className="crew-table-cell crew-name-cell" title={row.crewName}>
                                <span className="crew-name-info">
                                  <span className="crew-name-text">{row.crewName}</span>
                                </span>
                              </div>
                            )}
                          </td>
                          <td>
                            <span
                              className={`crew-movement-pill${row.movementType === "Sign On" ? " crew-movement-pill--sign-on" : row.movementType === "Sign Off" ? " crew-movement-pill--sign-off" : ""}`}
                              title={row.movementType}
                            >
                              {row.movementType}
                            </span>
                          </td>
                          <td><DocStatusIcon available={row.passport || row.iqama} label="Passport / Iqama" /></td>
                          <td><DocStatusIcon available={row.visa} label="Visa" /></td>
                          <td><DocStatusIcon available={row.cgPass} label="CG Pass" /></td>
                          <td><DocStatusIcon available={row.zawilPass} label="Zawil Pass" /></td>
                          <td><ServiceStatusIcon type="transport" active={row.transportCount > 0} label="Transport" /></td>
                          <td><ServiceStatusIcon type="hotel" active={row.hotelCount > 0} label="Hotel" /></td>
                          <td><ServiceStatusIcon type="medical" active={row.medicalCount > 0} label="Medical" /></td>
                          <td>
                            <div className="crew-table-cell crew-action-cell">
                              {isEditing ? (
                                <>
                                  <button
                                    type="button"
                                    className="crew-action-btn crew-summary-btn crew-action-btn--save"
                                    aria-label="Save changes"
                                    title="Save"
                                    disabled={isSavingEdit}
                                    onClick={handleSaveEdit}
                                  >
                                    {isSavingEdit ? (
                                      <span className="crew-action-btn__spinner" aria-hidden="true" />
                                    ) : (
                                      <FiCheck size={14} />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    className="crew-action-btn crew-summary-btn crew-action-btn--cancel"
                                    aria-label="Cancel editing"
                                    title="Cancel"
                                    disabled={isSavingEdit}
                                    onClick={handleCancelEdit}
                                  >
                                    <FiX size={14} />
                                  </button>
                                </>
                              ) : (
                                <>
                                  {canEditCrew && (
                                    <button
                                      type="button"
                                      className="crew-action-btn crew-summary-btn crew-action-btn--edit"
                                      aria-label="Edit crew"
                                      title="Edit"
                                      disabled={deletingRowId === row.id}
                                      onClick={() => handleStartEdit(row)}
                                    >
                                      <FiEdit2 size={14} />
                                    </button>
                                  )}
                                  {canDeleteCrew && (
                                    <button
                                      type="button"
                                      className="crew-action-btn crew-summary-btn crew-action-btn--delete"
                                      aria-label="Delete crew"
                                      title="Delete"
                                      disabled={deletingRowId === row.id}
                                      onClick={() => handleDeleteCrew(row)}
                                    >
                                      {deletingRowId === row.id ? (
                                        <span className="crew-action-btn__spinner" aria-hidden="true" />
                                      ) : (
                                        <FiTrash2 size={14} />
                                      )}
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="crew-pagination">
                <div className="crew-pagination-info">
                  Showing <strong>{startSummaryItem}–{endSummaryItem}</strong> of {totalSummaryItems} crew members
                  {isSummaryLoading ? " (refreshing…)" : ""}
                </div>
                <div className="crew-pagination-actions">
                  <label className="crew-pagination-size">
                    <span>Rows per page</span>
                    <select
                      className="crew-pagination-size__select"
                      value={summaryPageSize}
                      onChange={(e) => setSummaryPageSize(Number(e.target.value))}
                    >
                      {SUMMARY_PAGE_SIZE_OPTIONS.map((size) => (
                        <option key={size} value={size}>{size}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="crew-pagination-btn crew-pagination-btn--icon"
                    aria-label="Previous page"
                    disabled={effectiveSummaryPage <= 1}
                    onClick={() => setSummaryPage((prev) => Math.max(1, prev - 1))}
                  >
                    <FiChevronLeft size={16} />
                  </button>
                  {summaryPaginationPages.map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      className={`crew-pagination-btn${pageNum === effectiveSummaryPage ? " active" : ""}`}
                      onClick={() => setSummaryPage(pageNum)}
                    >
                      {pageNum}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="crew-pagination-btn crew-pagination-btn--icon"
                    aria-label="Next page"
                    disabled={effectiveSummaryPage >= totalSummaryPages}
                    onClick={() => setSummaryPage((prev) => Math.min(totalSummaryPages, prev + 1))}
                  >
                    <FiChevronRight size={16} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

CrewManagementDashboard.propTypes = {
  card: PropTypes.object,
  formValues: PropTypes.object.isRequired,
  handleChange: PropTypes.func.isRequired,
  cardColor: PropTypes.string,
  onNavigateToTab: PropTypes.func,
  onBackToServiceSelection: PropTypes.func,
};

export default CrewManagementDashboard;
