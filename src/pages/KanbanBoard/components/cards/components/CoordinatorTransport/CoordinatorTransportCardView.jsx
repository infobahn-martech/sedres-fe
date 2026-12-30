import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { format, isValid, parseISO } from "date-fns";
import Skeleton from "react-loading-skeleton";
import { Tooltip } from "react-tooltip";
import "react-loading-skeleton/dist/skeleton.css";
import {
  FiAnchor,
  FiBriefcase,
  FiCalendar,
  FiCheck,
  FiClock,
  FiEye,
  FiHash,
  FiHome,
  FiLayers,
  FiMail,
  FiNavigation,
  FiPhone,
  FiSun,
  FiTruck,
  FiUser,
} from "react-icons/fi";
import { notify } from "@/components/Toaster";
import useCoordinatorTransportReducer from "@/store/CoordinatorTransportReducer";
import { buildPickupDateTime } from "@/store/TransportContent";
import { splitApiDateTimeParts } from "@/shared/helpers/dateTimeFieldUtils";
import {
  FormGroup,
  FormField,
  FormSelect,
  FormInput,
  FieldRow,
  ReactQuillEditor,
  CrewAvatar,
} from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/husbandry/components/Husbandry.components";
import {
  CREW_MANAGEMENT_SUBTABS,
  SERVICE_ACCENT,
  TRANSPORT_ROUTE_LOCATION_OPTIONS,
} from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/husbandry/components/Husbandry.constants";
import CrewSelectionField from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/husbandry/components/CrewSelectionField";
import {
  manualCrewIdsFromChange,
  buildCrewPayloadList,
} from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/husbandry/components/crewPayloadIds";
import LocationAutocomplete from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/husbandry/components/LocationAutocomplete";
import DateTimePickerField from "@/pages/KanbanBoard/CardFormTabs/shared/components/DateTimePickerField";
import AttachmentsList from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/appointment/AttachmentsList";
import HusbandryServiceRequestsTable from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/husbandry/components/HusbandryServiceRequestsTable";
import "./CoordinatorTransportCardView.scss";

const TRANSPORT_ACCENT = SERVICE_ACCENT[CREW_MANAGEMENT_SUBTABS.TRANSPORT];
const EMPTY_DISPLAY = "—";
const TABLE_PAGE_SIZE = 10;

const EMPTY_TRANSPORT_FORM = {
  requestEmail: [],
  selectedCrew: [],
  // crew_ids reported by CrewSelectionField for manually entered crew (see crewPayloadIds.js).
  selectedCrewManualCrewIds: null,
  savedCrew: [],
  providerType: "inhouse",
  vehicleTypeId: "",
  inhouseDriverId: "",
  // { [selected crew id]: { vehicleTypeId, driverId } } picked per crew on an in-house update.
  crewAssignments: {},
  transportCompanyId: "",
  pickupDate: "",
  pickupTime: "",
  fromType: "",
  fromLocation: "",
  toType: "",
  toLocation: "",
  invoiceBranch: "",
  documents: [],
  remarks: "",
};

const STATUS_TONE_MAP = {
  pending: "pending",
  approved: "approved",
  rejected: "rejected",
  completed: "completed",
  assigned: "assigned",
  cancelled: "cancelled",
  canceled: "cancelled",
};

const resolveCardId = (cardData) => cardData?.id ?? cardData?.card_id ?? null;

const resolveCallId = (cardData) =>
  cardData?.call_id ?? cardData?.callId ?? cardData?.card_call_id ?? cardData?.id ?? null;

const resolveTransportRequestId = (cardData) =>
  cardData?.transport_request_id ??
  cardData?.transportRequestId ??
  cardData?.raw?.transport_request_id ??
  null;

const firstNonEmpty = (...values) => {
  for (const value of values) {
    if (value === null || value === undefined) continue;
    const text = typeof value === "string" ? value.trim() : String(value);
    if (text !== "") return text;
  }
  return EMPTY_DISPLAY;
};

const findOptionLabel = (options, value) =>
  (Array.isArray(options) ? options : []).find((option) => String(option.value) === String(value))?.label || "";

const getFileExtension = (name) => {
  const match = /\.([a-z0-9]{1,5})$/i.exec(String(name || ""));
  return match ? match[1].toUpperCase() : "FILE";
};

/** Numbered step header for a form section — the number turns into a check once the step is filled in. */
const FormStepHeader = ({ step, title, hint, status, complete = false, required = false }) => (
  <div className={`coordinator-transport-step${complete ? " is-complete" : ""}`}>
    <span className="coordinator-transport-step__badge" aria-hidden="true">
      {complete ? <FiCheck size={13} strokeWidth={3} /> : step}
    </span>
    <div className="coordinator-transport-step__text">
      <span className="coordinator-transport-step__title">
        {title}
        {required && <span className="coordinator-transport-step__required">*</span>}
      </span>
      {hint && <span className="coordinator-transport-step__hint">{hint}</span>}
    </div>
    {status && (
      <span
        className={`coordinator-transport-step__status${complete ? " is-complete" : ""}${
          required ? "" : " is-optional"
        }`}
        title={status}
      >
        {status}
      </span>
    )}
  </div>
);

FormStepHeader.propTypes = {
  step: PropTypes.number.isRequired,
  title: PropTypes.string.isRequired,
  hint: PropTypes.string,
  status: PropTypes.string,
  complete: PropTypes.bool,
  required: PropTypes.bool,
};

const fileToAttachment = (file) => ({
  name: file.name,
  file,
  size: file.size,
  type: file.type,
});

const flattenTransportRequestRows = (requests) => {
  if (!Array.isArray(requests)) return [];

  return requests.flatMap((request, requestIndex) => {
    const crew = Array.isArray(request?.crew) ? request.crew : [];
    const base = {
      transport_request_id: request?.transport_request_id ?? request?.id,
      wo_id: request?.wo_id ?? request?.wo_number,
      from_location: request?.from_location,
      from_location_det: request?.from_location_det,
      to_location: request?.to_location,
      to_location_det: request?.to_location_det,
      pickup_datetime: request?.pickup_datetime,
      request_email: request?.request_email,
      request_email_url: request?.request_email_url,
      request_type: request?.request_type,
      transport_company: request?.transport_company,
      inhouse_driver_name: request?.inhouse_driver_name,
      third_party_driver_name: request?.third_party_driver_name,
      third_party_driver_contact: request?.third_party_driver_contact,
      remarks: request?.remarks,
      status: request?.status,
    };

    if (crew.length === 0) {
      return [
        {
          ...base,
          id: base.transport_request_id ?? `request-${requestIndex}`,
          crew_name: base.inhouse_driver_name || base.third_party_driver_name || EMPTY_DISPLAY,
          crew_change_id: null,
        },
      ];
    }

    return crew.map((member, crewIndex) => ({
      ...base,
      id: member?.crew_change_id ?? `${base.transport_request_id ?? requestIndex}-${crewIndex}`,
      crew_name: member?.crew_name ?? member?.crewName,
      crew_change_id: member?.crew_change_id,
      status: member?.pickup_status ?? member?.status ?? base.status,
      // In house assigns per crew; third party has one driver for the whole request.
      driver_name: member?.driver_name || base.third_party_driver_name,
      driver_contact: member?.driver_contact || base.third_party_driver_contact,
      vehicle_type: member?.vehicle_type,
      plate_no: member?.plate_no,
    }));
  });
};

const parsePickupDateTime = (value) => {
  if (!value) return null;
  const parsed = parseISO(String(value).replace(" ", "T"));
  return isValid(parsed) ? parsed : null;
};

const renderPickupDateTime = (value) => {
  const parsed = parsePickupDateTime(value);
  if (!parsed) return <span className="coordinator-transport-table__empty-cell">{EMPTY_DISPLAY}</span>;
  return (
    <span className="coordinator-transport-datetime">
      <span className="coordinator-transport-datetime__date">{format(parsed, "dd/MM/yyyy")}</span>
      <span className="coordinator-transport-datetime__time">{format(parsed, "HH:mm")}</span>
    </span>
  );
};

// Stable palette per name, so the same crew member keeps the same avatar color across pages.
const getAvatarIndex = (name) =>
  [...String(name)].reduce((sum, char) => sum + char.charCodeAt(0), 0);

const renderCrewCell = (name) => {
  if (!name || !String(name).trim()) {
    return <span className="coordinator-transport-table__empty-cell">{EMPTY_DISPLAY}</span>;
  }
  return (
    <span className="husb-crew-cell">
      <CrewAvatar name={name} index={getAvatarIndex(name)} />
      <span className="husb-crew-cell__name" title={name}>{name}</span>
    </span>
  );
};

const renderStatusBadge = (status) => {
  const raw = String(status ?? "").trim();
  if (!raw) return <span className="coordinator-transport-table__empty-cell">{EMPTY_DISPLAY}</span>;
  const tone = STATUS_TONE_MAP[raw.toLowerCase()] || "default";
  return (
    <span className={`coordinator-transport-status-badge coordinator-transport-status-badge--${tone}`}>
      {raw}
    </span>
  );
};

// Ticket-style route: origin and destination on one line, joined by a dashed
// connector with a vehicle badge pointing toward the destination.
const renderRouteCell = (from, to) => {
  const fromText = String(from ?? "").trim();
  const toText = String(to ?? "").trim();
  if (!fromText && !toText) {
    return <span className="coordinator-transport-table__empty-cell">{EMPTY_DISPLAY}</span>;
  }
  return (
    <span className="coordinator-transport-route">
      <span className="coordinator-transport-route__stop coordinator-transport-route__stop--from" title={fromText}>
        {fromText || EMPTY_DISPLAY}
      </span>
      <span className="coordinator-transport-route__connector" aria-hidden="true">
        <span className="coordinator-transport-route__vehicle">
          <FiTruck size={11} />
        </span>
      </span>
      <span className="coordinator-transport-route__stop coordinator-transport-route__stop--to" title={toText}>
        {toText || EMPTY_DISPLAY}
      </span>
    </span>
  );
};

const renderStackedCell = (primary, secondary) => {
  if (!primary && !secondary) return <span className="coordinator-transport-table__empty-cell">{EMPTY_DISPLAY}</span>;
  return (
    <span className="coordinator-transport-datetime">
      <span className="coordinator-transport-datetime__date">{primary || EMPTY_DISPLAY}</span>
      <span className="coordinator-transport-datetime__time">{secondary || EMPTY_DISPLAY}</span>
    </span>
  );
};

const COORDINATOR_TRANSPORT_REQUEST_COLUMNS = [
  { key: "crew_name", header: "Crew Name", render: (r) => renderCrewCell(r?.crew_name) },
  { key: "driver", header: "Driver", render: (r) => renderStackedCell(r?.driver_name, r?.driver_contact) },
  { key: "vehicle", header: "Vehicle", render: (r) => renderStackedCell(r?.vehicle_type, r?.plate_no) },
  {
    key: "route",
    header: "Route",
    render: (r) =>
      renderRouteCell(r?.from_location_det || r?.from_location, r?.to_location_det || r?.to_location),
  },
  {
    key: "requested",
    header: "Requested",
    render: (r) => renderPickupDateTime(r?.pickup_datetime),
  },
  {
    key: "status",
    header: "Status",
    render: (r) => renderStatusBadge(r?.status),
  },
  {
    key: "document",
    header: "Document",
    render: (r) =>
      r?.request_email_url ? (
        <button
          type="button"
          className="crew-pass-requests-table__doc-btn"
          onClick={() => window.open(r.request_email_url, "_blank", "noopener,noreferrer")}
          aria-label="View document"
        >
          <FiEye size={15} />
        </button>
      ) : (
        <span className="coordinator-transport-table__empty-cell">{EMPTY_DISPLAY}</span>
      ),
  },
];

const CoordinatorTransportSummaryCard = ({ icon, label, value, loading = false }) => (
  <div className="coordinator-transport-summary-card" aria-busy={loading || undefined}>
    <span className="coordinator-transport-summary-icon">
      {icon}
    </span>
    <div className="coordinator-transport-summary-text">
      <div className="coordinator-transport-summary-label">{label}</div>
      {loading ? (
        <Skeleton width={140} height={16} borderRadius={4} />
      ) : (
        <div className="coordinator-transport-summary-value" title={value}>
          {value}
        </div>
      )}
    </div>
  </div>
);

CoordinatorTransportSummaryCard.propTypes = {
  icon: PropTypes.node.isRequired,
  label: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  loading: PropTypes.bool,
};

// Placeholder for the form while an existing request's detail is loading, shaped like
// its step sections so the layout doesn't jump once the data arrives.
const FORM_SKELETON_SECTIONS = [1, 2, 2, 2, 1];

const CoordinatorTransportFormSkeleton = () => (
  <div className="coordinator-transport-form-skeleton" aria-busy="true" aria-label="Loading transport request">
    {FORM_SKELETON_SECTIONS.map((fieldCount, index) => (
      <div key={index} className="coordinator-transport-form-section">
        <div className="coordinator-transport-form-skeleton__header">
          <Skeleton circle width={28} height={28} />
          <div className="coordinator-transport-form-skeleton__title">
            <Skeleton width="45%" height={13} borderRadius={4} />
            <Skeleton width="65%" height={10} borderRadius={4} />
          </div>
          <Skeleton width={64} height={18} borderRadius={999} />
        </div>
        <div className="coordinator-transport-form-skeleton__fields">
          {Array.from({ length: fieldCount }, (_, fieldIndex) => (
            <Skeleton key={fieldIndex} height={42} borderRadius={8} />
          ))}
        </div>
      </div>
    ))}
  </div>
);

const normalizeLabel = (value) => String(value ?? "").trim().toLowerCase();

// First option whose label equals one of the candidates; falls back to a label containing one
// (e.g. a "SUV - 8219 SBS" option for plate_no "8219 SBS").
const findOptionByLabel = (options, candidates) => {
  const names = candidates.map(normalizeLabel).filter(Boolean);
  if (!names.length) return null;
  return (
    options.find((o) => names.includes(normalizeLabel(o.label))) ||
    options.find((o) => names.some((name) => normalizeLabel(o.label).includes(name))) ||
    null
  );
};

// Appends { value, label } when the selected value isn't in the list, so the select shows it.
const withSavedOption = (options, value, label) =>
  !value || !label || options.some((o) => o.value === value) ? options : [...options, { value, label }];

const NO_DRIVERS = [];

const toDriverOptions = (drivers) =>
  (drivers ?? NO_DRIVERS).map((d) => ({
    value: String(d?.driver_id ?? ""),
    label: d?.driver_name ?? "",
    phone: d?.contact_no ?? "",
    vehicleNumber: d?.plate_no ?? "",
    driver: d,
  }));

const DriverContact = ({ driver }) => {
  const tooltipId = useId();
  const chips = [
    ["Phone number", <FiPhone aria-hidden="true" />, driver.contact_no],
    ["Vehicle number", <FiHash aria-hidden="true" />, driver.plate_no],
  ];

  return (
    <div className="cf-field-full">
      <ul className="coordinator-transport-availability__chips coordinator-transport-contact">
        {chips.map(([label, icon, value]) => (
          <li
            key={label}
            className="coordinator-transport-availability__chip"
            tabIndex={0}
            data-tooltip-id={tooltipId}
            data-tooltip-content={label}
          >
            {icon}
            <span className="visually-hidden">{label}: </span>
            <strong>{value || "Not available"}</strong>
          </li>
        ))}
      </ul>
      <Tooltip id={tooltipId} place="top" positionStrategy="fixed" className="coordinator-transport-availability__tooltip" />
    </div>
  );
};

DriverContact.propTypes = {
  driver: PropTypes.object.isRequired,
};

const DriverAvailability = ({ driver }) => {
  const tooltipId = useId();
  if (!driver?.availability_label) return null;
  const trip = driver.current_trip;
  const shift = [driver.default_shift_start, driver.default_shift_end];
  const violationCount = driver.violations?.length ?? 0;
  const stats = [
    ["Driving hours left", <FiTruck aria-hidden="true" />, driver.remaining_driving_hours != null && `${driver.remaining_driving_hours} h`],
    ["Duty hours left", <FiClock aria-hidden="true" />, driver.remaining_duty_hours != null && `${driver.remaining_duty_hours} h`],
    ["Shift timing", <FiSun aria-hidden="true" />, shift.every(Boolean) && shift.map((t) => t.slice(0, 5)).join(" - ")],
    ["Weekly off day", <FiCalendar aria-hidden="true" />, driver.weekly_off_days],
  ].filter(([, , value]) => value);

  return (
    <div
      className={`cf-field-full coordinator-transport-availability ${driver.available ? "is-available" : "is-busy"}`}
      aria-live="polite"
    >
      <div className="coordinator-transport-availability__head">
        <span className="coordinator-transport-availability__status">{driver.availability_label}</span>
        {driver.availability_reason ? <span>{driver.availability_reason}</span> : null}
      </div>
      {trip ? <div>Current trip: {trip.from_location} → {trip.to_location}</div> : null}
      {stats.length ? (
        <ul className="coordinator-transport-availability__chips">
          {stats.map(([label, icon, value]) => (
            <li
              key={label}
              className="coordinator-transport-availability__chip"
              tabIndex={0}
              data-tooltip-id={tooltipId}
              data-tooltip-content={label}
            >
              {icon}
              <span className="visually-hidden">{label}: </span>
              <strong>{value}</strong>
            </li>
          ))}
        </ul>
      ) : null}
      <Tooltip id={tooltipId} place="top" positionStrategy="fixed" className="coordinator-transport-availability__tooltip" />
      {violationCount ? <div className="text-danger">Scheduling rule violations: {violationCount}</div> : null}
    </div>
  );
};

DriverAvailability.propTypes = {
  driver: PropTypes.object,
};

const CoordinatorTransportCardView = ({ cardData, cardColor }) => {
  const documentsInputRef = useRef(null);

  const cardId = useMemo(() => resolveCardId(cardData), [cardData]);

  const {
    cardDetail: storeCardDetail,
    cardDetailCardId,
    transportRequestDetail,
    loadingTransportRequestDetail,
    transportCompanies,
    loadingCompanies,
    vehicleTypes,
    loadingVehicleTypes,
    driversByVehicleType,
    invoiceBranches,
    loadingInvoiceBranches,
    isSavingTransport,
    fetchCardDetail,
    fetchTransportRequestDetail,
    fetchTransportCompanies,
    fetchVehicleTypes,
    fetchInhouseDrivers,
    fetchInvoiceBranches,
    createTransportRequest,
    updateTransportRequestDetail,
  } = useCoordinatorTransportReducer();

  // The store is shared across cards: until this card's own detail has settled, the store may
  // still hold the previously opened card's detail, so don't read ids or summary values from it.
  const isCardDetailReady = !cardId || cardDetailCardId === String(cardId);
  const cardDetail = isCardDetailReady ? storeCardDetail : null;

  // Resolved only once the card detail is in, so the crew list isn't fetched for a fallback id first.
  const callId = isCardDetailReady ? cardDetail?.call_id ?? resolveCallId(cardData) : null;
  // String key so a 11 → "11" type change on a re-synced card doesn't refetch the detail.
  const rawTransportRequestId = resolveTransportRequestId(cardData) ?? cardDetail?.transport_request_id ?? null;
  const transportRequestId =
    rawTransportRequestId === null || rawTransportRequestId === "" ? null : String(rawTransportRequestId);

  // The store is shared across cards; ignore a detail left over from a previously opened card.
  const detail =
    transportRequestDetail &&
    String(transportRequestDetail.transport_request_id ?? "") === String(transportRequestId ?? "")
      ? transportRequestDetail
      : null;

  const [transportForm, setTransportForm] = useState(EMPTY_TRANSPORT_FORM);
  const [crewOptions, setCrewOptions] = useState([]);
  const [isDraggingDocuments, setIsDraggingDocuments] = useState(false);
  // Set once a save is blocked by a missing pickup date/time, so the field is
  // only highlighted after the user has tried to submit.
  const [pickupSubmitAttempted, setPickupSubmitAttempted] = useState(false);

  const updateTransportField = useCallback((field, value) => {
    setTransportForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }, []);

  useEffect(() => {
    fetchCardDetail(cardId);
  }, [cardId, fetchCardDetail]);

  const refreshTransportRequestDetail = useCallback(
    () => fetchTransportRequestDetail(transportRequestId),
    [transportRequestId, fetchTransportRequestDetail]
  );

  // Which request id's detail fetch has finished (success or failure).
  const [detailSettledFor, setDetailSettledFor] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve(refreshTransportRequestDetail()).finally(() => {
      if (!cancelled) setDetailSettledFor(transportRequestId);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshTransportRequestDetail, transportRequestId]);

  useEffect(() => {
    if (!detail) return;

    const hasPickupDateTime =
      detail.pickup_datetime && !String(detail.pickup_datetime).startsWith("0000-00-00");
    const { date: pickupDate, time: pickupTime } = splitApiDateTimeParts(
      hasPickupDateTime ? detail.pickup_datetime : ""
    );
    // Manually entered crew have no crew_change_id; the options and the save payload use crew_id for them.
    const crew = Array.isArray(detail.crew) ? detail.crew : [];
    const crewIds = crew.map((c) => String(c?.crew_change_id ?? c?.crew_id ?? c?.id ?? "")).filter(Boolean);
    const isManualCrew = crew.every((c) => c?.crew_change_id == null && c?.crew_id != null);
    const attachmentRows = Array.isArray(detail.attachments) ? detail.attachments : [];

    setTransportForm((previous) => ({
      ...previous,
      providerType: detail.request_type === "Third Party" ? "thirdparty" : "inhouse",
      pickupDate: pickupDate || previous.pickupDate,
      pickupTime: pickupTime || previous.pickupTime,
      fromType: detail.from_location || previous.fromType,
      fromLocation: detail.from_location_det || previous.fromLocation,
      toType: detail.to_location || previous.toType,
      toLocation: detail.to_location_det || previous.toLocation,
      remarks: detail.remarks || previous.remarks,
      savedCrew: crew,
      crewAssignments: {},
      selectedCrew: crewIds.length > 0 ? crewIds : previous.selectedCrew,
      selectedCrewManualCrewIds:
        crewIds.length > 0 ? (isManualCrew ? crewIds : null) : previous.selectedCrewManualCrewIds,
      vehicleTypeId: detail.vehicle_id != null ? String(detail.vehicle_id) : previous.vehicleTypeId,
      inhouseDriverId: detail.driver_id != null ? String(detail.driver_id) : previous.inhouseDriverId,
      invoiceBranch: detail.invoice_branch || previous.invoiceBranch,
      transportCompanyId:
        detail.transport_company_id != null
          ? String(detail.transport_company_id)
          : previous.transportCompanyId,
      requestEmail: detail.request_email_url
        ? [{ name: detail.request_email || "Request email", url: detail.request_email_url }]
        : previous.requestEmail,
      documents: attachmentRows.map((a) => ({
        name: a?.file_name ?? a?.name ?? "Attachment",
        url: a?.file_url ?? a?.url ?? "",
      })),
    }));
  }, [detail]);

  // Dropdown lists load only for the provider in use, once per open card:
  // in house needs vehicle types + invoice branches, third party needs companies.
  // While an existing request's detail is still loading, wait so a Third Party
  // request doesn't first pull the in-house lists.
  const loadedListsRef = useRef({ inhouse: false, thirdparty: false });
  const isWaitingForDetail =
    Boolean(transportRequestId) && !detail && detailSettledFor !== transportRequestId;
  // The form fills from the request detail, whose id may only be known from the card detail.
  const isFormLoading = !isCardDetailReady || isWaitingForDetail;

  useEffect(() => {
    if (isFormLoading) return;
    const provider = transportForm.providerType;
    if (loadedListsRef.current[provider]) return;
    loadedListsRef.current[provider] = true;
    if (provider === "thirdparty") {
      fetchTransportCompanies();
    } else {
      fetchVehicleTypes();
      fetchInvoiceBranches();
    }
  }, [transportForm.providerType, isFormLoading, fetchTransportCompanies, fetchVehicleTypes, fetchInvoiceBranches]);

  const vehicleTypeOptions = useMemo(
    () =>
      vehicleTypes.map((v) => ({
        value: String(v?.vehicle_type_id ?? ""),
        label: v?.vehicle_name ?? "",
      })),
    [vehicleTypes]
  );

  // Updating an in-house request takes a vehicle and driver for each crew member.
  const isPerCrew = Boolean(transportRequestId) && transportForm.providerType === "inhouse";
  const inhouseDrivers = driversByVehicleType[transportForm.vehicleTypeId] ?? NO_DRIVERS;
  const loadingInhouseDrivers =
    Boolean(transportForm.vehicleTypeId) && driversByVehicleType[transportForm.vehicleTypeId] === null;

  // One row per selected crew: the user's pick, else what was saved. Newly added crew start empty.
  const crewRows = (isPerCrew ? transportForm.selectedCrew : []).map((value) => {
    const id = String(value);
    const option = crewOptions.find((o) => String(o.value) === id);
    const saved = transportForm.savedCrew.find((c) =>
      option?.crew_id != null
        ? String(c?.crew_id) === String(option.crew_id)
        : String(c?.crew_change_id ?? c?.crew_id) === id
    );
    const picked = transportForm.crewAssignments[id];
    // The saved crew has no vehicle type id, so match its assignment's type name and seater count.
    const assignment = detail?.assignments?.find((a) => String(a?.assignment_id) === String(saved?.assignment_id));
    const savedType = assignment?.vehicle_type
      ? findOptionByLabel(vehicleTypeOptions, [
          `${assignment.vehicle_type} (${assignment.seater} Seater)`,
          assignment.vehicle_type,
        ])?.value
      : undefined;
    const vehicleTypeId =
      picked?.vehicleTypeId ?? (saved ? String(savedType ?? transportForm.vehicleTypeId) : "");
    const driverId = picked?.driverId ?? (saved ? String(saved.driver_id ?? transportForm.inhouseDriverId) : "");
    const drivers = driversByVehicleType[vehicleTypeId];
    const driver = drivers?.find((d) => String(d?.driver_id ?? "") === driverId);
    // Keep the saved vehicle while the saved driver is unchanged and not in the list.
    const savedVehicleId =
      saved && !picked ? saved.vehicle_id ?? (String(detail?.driver_id) === driverId ? detail?.vehicle_id : null) : null;
    return {
      id,
      name: option?.label ?? saved?.crew_name ?? `Crew ${id}`,
      vehicleTypeId,
      driverId,
      drivers,
      driver,
      driverName: saved?.inhouse_driver_name ?? saved?.driver_name ?? detail?.inhouse_driver_name,
      vehicleId: Number(driver?.driver_vehicle_id ?? savedVehicleId),
    };
  });

  const driverTypeIds = [...new Set([transportForm.vehicleTypeId, ...crewRows.map((r) => r.vehicleTypeId)])]
    .filter(Boolean)
    .join(",");

  useEffect(() => {
    if (isFormLoading || transportForm.providerType !== "inhouse") return;
    driverTypeIds.split(",").forEach((id) => fetchInhouseDrivers(id, transportRequestId));
  }, [isFormLoading, transportForm.providerType, driverTypeIds, transportRequestId, fetchInhouseDrivers]);

  const assignCrew = (crewId, vehicleTypeId, driverId) =>
    setTransportForm((previous) => ({
      ...previous,
      crewAssignments: { ...previous.crewAssignments, [crewId]: { vehicleTypeId, driverId } },
    }));

  const callTypeSummary = firstNonEmpty(detail?.call_type, cardDetail?.call_type, cardData?.typeOfCall);
  const billingEntitySummary = firstNonEmpty(cardDetail?.billing_entity);
  const portSummary = firstNonEmpty(cardDetail?.port, detail?.port);
  const vesselNameSummary = firstNonEmpty(cardDetail?.vessel_name, detail?.vessel_name, cardData?.vesselName);
  const requestedOperatorSummary = firstNonEmpty(cardDetail?.assigned_operator);

  const handleProviderChange = useCallback((next) => {
    setTransportForm((previous) => ({
      ...previous,
      providerType: next,
      vehicleTypeId: next === "inhouse" ? previous.vehicleTypeId : "",
      inhouseDriverId: next === "inhouse" ? previous.inhouseDriverId : "",
      invoiceBranch: next === "inhouse" ? previous.invoiceBranch : "",
      transportCompanyId: next === "thirdparty" ? previous.transportCompanyId : "",
    }));
  }, []);

  const handleVehicleTypeChange = useCallback((vehicleTypeId) => {
    setTransportForm((previous) => ({
      ...previous,
      vehicleTypeId,
      inhouseDriverId: "",
    }));
  }, []);

  const handleDocumentsDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingDocuments(true);
  };
  const handleDocumentsDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingDocuments(false);
  };
  const handleDocumentsDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const handleDocumentsDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingDocuments(false);
    const raw = Array.from(e.dataTransfer.files || []);
    if (raw.length === 0) return;
    updateTransportField("documents", [...transportForm.documents, ...raw.map(fileToAttachment)]);
  };
  const handleDocumentsFileInputChange = (e) => {
    const raw = Array.from(e.target.files || []);
    if (raw.length > 0) {
      updateTransportField("documents", [...transportForm.documents, ...raw.map(fileToAttachment)]);
    }
    if (documentsInputRef.current) documentsInputRef.current.value = "";
  };
  const handleDocumentsRemoveAttachment = (index) =>
    updateTransportField("documents", transportForm.documents.filter((_, i) => i !== index));

  const resetForm = useCallback(() => {
    setTransportForm(EMPTY_TRANSPORT_FORM);
  }, []);

  // Covers the whole save, including the detail refresh that follows, so the button
  // stays busy until the table reflects the change and a double click can't resubmit.
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const submitTransportRequest = async () => {
    // The API's vehicle_id is the driver's assigned vehicle, not the vehicle type.
    const driverVehicleId = Number(
      inhouseDrivers.find((d) => String(d?.driver_id ?? "") === transportForm.inhouseDriverId)?.driver_vehicle_id
    );
    if (!callId) {
      notify("Call is required to save a transport request.", "error", "top-center");
      return;
    }
    if (!transportForm.pickupDate || !transportForm.pickupTime) {
      setPickupSubmitAttempted(true);
      notify("Pickup date and time are required.", "error", "top-center");
      return;
    }
    setPickupSubmitAttempted(false);
    if (isPerCrew) {
      const incomplete = crewRows.find((r) => !r.driverId || !r.vehicleId);
      if (incomplete) {
        notify(`Select vehicle type and driver for ${incomplete.name}.`, "error", "top-center");
        return;
      }
      if (!transportForm.invoiceBranch) {
        notify("Invoice branch is required.", "error", "top-center");
        return;
      }
    } else if (transportForm.providerType === "inhouse") {
      if (!transportForm.vehicleTypeId) {
        notify("Vehicle type is required.", "error", "top-center");
        return;
      }
      if (!transportForm.inhouseDriverId) {
        notify("Inhouse driver is required.", "error", "top-center");
        return;
      }
      if (!driverVehicleId) {
        notify("No vehicle found for this driver. Please select the driver again.", "error", "top-center");
        return;
      }
      if (!transportForm.invoiceBranch) {
        notify("Invoice branch is required.", "error", "top-center");
        return;
      }
    } else {
      if (!transportForm.transportCompanyId) {
        notify("Transport company is required.", "error", "top-center");
        return;
      }
    }

    if (transportForm.selectedCrew.length === 0) {
      notify("Please select at least one crew member.", "error", "top-center");
      return;
    }
    if (!transportForm.fromType) {
      notify("From type is required.", "error", "top-center");
      return;
    }
    if (!transportForm.fromLocation) {
      notify("From location is required.", "error", "top-center");
      return;
    }
    if (!transportForm.toType) {
      notify("To type is required.", "error", "top-center");
      return;
    }
    if (!transportForm.toLocation) {
      notify("To location is required.", "error", "top-center");
      return;
    }

    // Manually entered crew go out as { crew_id }, roster crew as { crew_change_id }.
    const crewPayload = buildCrewPayloadList(
      transportForm.selectedCrew,
      transportForm.selectedCrewManualCrewIds
    );
    const routePayload = {
      from_location: transportForm.fromType || "",
      from_location_det: transportForm.fromLocation || "",
      to_location: transportForm.toType || "",
      to_location_det: transportForm.toLocation || "",
    };

    // Existing card already has a linked transport request: update its provider,
    // pickup time, route, crew, invoice branch, remarks & attachments.
    if (transportRequestId) {
      const updatePayload = {
        transport_request_id: Number(transportRequestId),
        request_type: transportForm.providerType === "thirdparty" ? "Third Party" : "Inhouse",
        pickup_datetime: buildPickupDateTime(transportForm.pickupDate, transportForm.pickupTime),
        ...routePayload,
        remarks: transportForm.remarks || "",
        crew: crewPayload,
      };

      if (transportForm.providerType === "inhouse") {
        // The update API takes the driver and vehicle on each crew row.
        // crewPayload and crewRows are both in selectedCrew order.
        updatePayload.crew = crewPayload.map((row, index) => ({
          ...row,
          driver_id: Number(crewRows[index].driverId),
          vehicle_id: crewRows[index].vehicleId,
        }));
        updatePayload.invoice_branch = transportForm.invoiceBranch || "";
      } else {
        updatePayload.transport_company_id = Number(transportForm.transportCompanyId || "");
      }

      const updateFormData = new FormData();
      updateFormData.append("data", JSON.stringify(updatePayload));

      transportForm.documents.forEach((attachment) => {
        const file = attachment?.file ?? attachment;
        if (file instanceof File) {
          updateFormData.append("attachments[]", file);
        }
      });

      try {
        const response = await updateTransportRequestDetail(updateFormData);
        notify(response?.data?.message || "Transport request updated successfully", "success", "top-center");
        await refreshTransportRequestDetail();
      } catch (error) {
        notify(error?.response?.data?.message || "Failed to update transport request", "error", "top-center");
      }
      return;
    }

    const payload = {
      call_id: Number(callId),
      request_type: transportForm.providerType === "thirdparty" ? "Third Party" : "Inhouse",
      pickup_datetime: buildPickupDateTime(transportForm.pickupDate, transportForm.pickupTime),
      ...routePayload,
      remarks: transportForm.remarks || "",
      crew: crewPayload,
    };

    if (transportForm.providerType === "inhouse") {
      payload.vehicle_id = driverVehicleId;
      payload.driver_id = Number(transportForm.inhouseDriverId || "");
      payload.invoice_branch = transportForm.invoiceBranch || "";
    } else {
      payload.transport_company_id = Number(transportForm.transportCompanyId || "");
    }

    const formData = new FormData();
    formData.append("data", JSON.stringify(payload));

    transportForm.documents.forEach((attachment, index) => {
      const file = attachment?.file ?? attachment;
      if (file instanceof File) {
        formData.append(`documents[${index}]`, file);
      }
    });

    try {
      const response = await createTransportRequest(formData);
      notify(response?.data?.message || "Transport request created successfully", "success", "top-center");
      resetForm();
      await refreshTransportRequestDetail();
    } catch (error) {
      notify(error?.response?.data?.message || "Failed to create transport request", "error", "top-center");
    }
  };

  const handleSave = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      await submitTransportRequest();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const companyOptions = useMemo(
    () =>
      transportCompanies.map((c) => ({
        value: String(c?.transport_company_id ?? ""),
        label: c?.transport_company ?? "",
      })),
    [transportCompanies]
  );

  const invoiceBranchOptions = useMemo(
    () =>
      invoiceBranches.map((b) => ({
        value: b?.branch_name ?? "",
        label: b?.branch_name ?? "",
      })),
    [invoiceBranches]
  );

  const inhouseDriverOptions = useMemo(() => toDriverOptions(inhouseDrivers), [inhouseDrivers]);

  // The saved request's vehicle_id / driver_id may not line up with the ids in the vehicle / driver
  // lists. When the saved id isn't listed, re-select the option matching the request's names
  // (inhouse_vehicle_name / inhouse_vehicle_type / plate_no, inhouse_driver_name).
  useEffect(() => {
    if (!detail || !vehicleTypeOptions.length) return;
    setTransportForm((previous) => {
      const current = previous.vehicleTypeId;
      if (!current || vehicleTypeOptions.some((o) => o.value === current)) return previous;
      const match = findOptionByLabel(vehicleTypeOptions, [
        detail.inhouse_vehicle_name,
        detail.inhouse_vehicle_type,
        detail.plate_no,
      ]);
      return match ? { ...previous, vehicleTypeId: match.value } : previous;
    });
  }, [detail, vehicleTypeOptions]);

  useEffect(() => {
    if (!detail || !inhouseDriverOptions.length) return;
    setTransportForm((previous) => {
      const current = previous.inhouseDriverId;
      if (!current || inhouseDriverOptions.some((o) => o.value === current)) return previous;
      const match = findOptionByLabel(inhouseDriverOptions, [detail.inhouse_driver_name]);
      return match ? { ...previous, inhouseDriverId: match.value } : previous;
    });
  }, [detail, inhouseDriverOptions]);

  // Until (or unless) the lists contain the saved values, show the request's own labels.
  const vehicleSelectOptions = withSavedOption(
    vehicleTypeOptions,
    transportForm.vehicleTypeId,
    String(detail?.vehicle_id ?? "") === transportForm.vehicleTypeId
      ? firstNonEmpty(detail?.inhouse_vehicle_name, detail?.inhouse_vehicle_type)
      : ""
  );
  const driverSelectOptions = withSavedOption(
    inhouseDriverOptions,
    transportForm.inhouseDriverId,
    String(detail?.driver_id ?? "") === transportForm.inhouseDriverId ? detail?.inhouse_driver_name : ""
  );
  const selectedDriver = inhouseDriverOptions.find((o) => o.value === transportForm.inhouseDriverId);
  const invoiceBranchSelectOptions = withSavedOption(
    invoiceBranchOptions,
    transportForm.invoiceBranch,
    transportForm.invoiceBranch
  );

  const transportRequestRows = useMemo(
    () => flattenTransportRequestRows(detail ? [detail] : []),
    [detail]
  );

  // Step completion drives the numbered badges and the header progress bar.
  const isInhouse = transportForm.providerType === "inhouse";
  const crewCount = Array.isArray(transportForm.selectedCrew) ? transportForm.selectedCrew.length : 0;
  const documentCount = Array.isArray(transportForm.documents) ? transportForm.documents.length : 0;
  const hasRemarks = String(transportForm.remarks || "").replace(/<[^>]*>/g, "").trim() !== "";
  const stepComplete = {
    email: Boolean(transportForm.requestEmail?.[0]),
    crew: crewCount > 0,
    provider: isPerCrew
      ? crewRows.length > 0 && crewRows.every((r) => r.driverId && r.vehicleId)
      : isInhouse
      ? Boolean(transportForm.vehicleTypeId && transportForm.inhouseDriverId)
      : Boolean(transportForm.transportCompanyId),
    route: Boolean(
      transportForm.pickupDate && transportForm.pickupTime && transportForm.fromLocation && transportForm.toLocation
    ),
  };
  const requiredStepCount = Object.keys(stepComplete).length;
  const completedStepCount = Object.values(stepComplete).filter(Boolean).length;
  const providerStatus = isPerCrew
    ? `${crewRows.filter((r) => r.driverId && r.vehicleId).length}/${crewRows.length} assigned`
    : isInhouse
    ? findOptionLabel(driverSelectOptions, transportForm.inhouseDriverId) ||
      findOptionLabel(vehicleSelectOptions, transportForm.vehicleTypeId) ||
      "In house"
    : findOptionLabel(companyOptions, transportForm.transportCompanyId) || "Third party";

  // Card detail feeds the summary strip; the request detail also feeds the call type.
  const isSummaryLoading = !isCardDetailReady;
  const isCallTypeLoading = isFormLoading;
  // Keep existing rows visible during a background refresh (e.g. after save).
  const isTableLoading =
    isFormLoading || (loadingTransportRequestDetail && transportRequestRows.length === 0);
  const isSaveBusy = isSubmitting || isSavingTransport;

  return (
    <div className="coordinator-transport-card-view" style={{ "--card-color": cardColor }}>
      <div className="coordinator-transport-content">
        <div className="coordinator-transport-summary">
          <CoordinatorTransportSummaryCard icon={<FiLayers size={16} />} label="Call Type" value={callTypeSummary} loading={isCallTypeLoading} />
          <CoordinatorTransportSummaryCard icon={<FiBriefcase size={16} />} label="Billing Entity" value={billingEntitySummary} loading={isSummaryLoading} />
          <CoordinatorTransportSummaryCard icon={<FiAnchor size={16} />} label="Port" value={portSummary} loading={isSummaryLoading} />
          <CoordinatorTransportSummaryCard icon={<FiNavigation size={16} />} label="Vessel Name" value={vesselNameSummary} loading={isSummaryLoading} />
          <CoordinatorTransportSummaryCard icon={<FiUser size={16} />} label="Requested Operator" value={requestedOperatorSummary} loading={isSummaryLoading} />
        </div>

        <div className={`coordinator-transport-workspace husb-accent-${TRANSPORT_ACCENT}`}>
          <section className={`coordinator-transport-form-card husb-accent-${TRANSPORT_ACCENT}`}>
            <div className="coordinator-transport-form-header">
              <span className="coordinator-transport-form-header-icon">
                <FiTruck size={18} />
              </span>
              <div className="coordinator-transport-form-header-text">
                <h3 className="coordinator-transport-form-title">New transport request</h3>
                <p className="coordinator-transport-form-subtitle">Book a vehicle for crew movement</p>
              </div>
              {isFormLoading ? (
                <div className="coordinator-transport-form-progress" aria-hidden="true">
                  <Skeleton width={56} height={12} borderRadius={4} />
                  <Skeleton width={92} height={4} borderRadius={999} />
                </div>
              ) : (
              <div
                className={`coordinator-transport-form-progress${
                  completedStepCount === requiredStepCount ? " is-complete" : ""
                }`}
                aria-label={`${completedStepCount} of ${requiredStepCount} required steps complete`}
              >
                <span className="coordinator-transport-form-progress__count">
                  {completedStepCount}/{requiredStepCount}
                  <span className="coordinator-transport-form-progress__label">
                    {completedStepCount === requiredStepCount ? "Ready" : "Steps"}
                  </span>
                </span>
                <span className="coordinator-transport-form-progress__track">
                  <span
                    className="coordinator-transport-form-progress__fill"
                    style={{ width: `${(completedStepCount / requiredStepCount) * 100}%` }}
                  />
                </span>
              </div>
              )}
            </div>

            <div className="coordinator-transport-form-body crew-pass-thin-scrollbar">
              {isFormLoading ? (
                <CoordinatorTransportFormSkeleton />
              ) : (
              <>
              <div className={`coordinator-transport-form-section${stepComplete.email ? " is-complete" : ""}`}>
                <FormStepHeader
                  step={1}
                  title="Request email"
                  hint="Original request from the operator"
                  status={stepComplete.email ? "Attached" : "Missing"}
                  complete={stepComplete.email}
                  required
                />
                <FormGroup icon="mail" label="" accent={TRANSPORT_ACCENT}>
                  <FormField>
                    <div className="coordinator-transport-request-email-view">
                      {transportForm.requestEmail?.[0] ? (
                        <div className="coordinator-transport-request-email-view__file">
                          <span className="coordinator-transport-request-email-view__icon">
                            {getFileExtension(transportForm.requestEmail[0].name)}
                          </span>
                          <span className="coordinator-transport-request-email-view__name">
                            {transportForm.requestEmail[0].name}
                          </span>
                          {transportForm.requestEmail[0].url ? (
                            <button
                              type="button"
                              className="crew-pass-requests-table__doc-btn"
                              onClick={() =>
                                window.open(transportForm.requestEmail[0].url, "_blank", "noopener,noreferrer")
                              }
                              aria-label="View request email"
                            >
                              <FiEye size={15} />
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <div className="coordinator-transport-request-email-view__empty">
                          <FiMail size={16} />
                          <span>No request email attached</span>
                        </div>
                      )}
                    </div>
                  </FormField>
                </FormGroup>
              </div>

              <div className={`coordinator-transport-form-section${stepComplete.crew ? " is-complete" : ""}`}>
                <FormStepHeader
                  step={2}
                  title="Crew"
                  hint="Who is travelling"
                  status={crewCount > 0 ? `${crewCount} selected` : "None selected"}
                  complete={stepComplete.crew}
                  required
                />
                <CrewSelectionField
                  callId={callId}
                  selected={transportForm.selectedCrew}
                  savedCrew={transportForm.savedCrew}
                  onOptionsChange={setCrewOptions}
                  onChange={(ids, meta) =>
                    setTransportForm((previous) => ({
                      ...previous,
                      selectedCrew: ids,
                      selectedCrewManualCrewIds: manualCrewIdsFromChange(meta),
                    }))
                  }
                  accent={TRANSPORT_ACCENT}
                />
              </div>

              <div className={`coordinator-transport-form-section${stepComplete.provider ? " is-complete" : ""}`}>
                <FormStepHeader
                  step={3}
                  title="Provider"
                  hint="Vehicle and driver for this trip"
                  status={providerStatus}
                  complete={stepComplete.provider}
                  required
                />
                <FormGroup icon="transport" label="" accent={TRANSPORT_ACCENT}>
                  <FormField>
                    <div className="coordinator-transport-provider-toggle" role="radiogroup" aria-label="Provider">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={isInhouse}
                        className={`coordinator-transport-provider-option${isInhouse ? " is-active" : ""}`}
                        onClick={() => handleProviderChange("inhouse")}
                      >
                        <span className="coordinator-transport-provider-option__icon">
                          <FiHome size={15} />
                        </span>
                        <span className="coordinator-transport-provider-option__text">
                          <span className="coordinator-transport-provider-option__title">In house</span>
                          <span className="coordinator-transport-provider-option__sub">Own fleet &amp; drivers</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!isInhouse}
                        className={`coordinator-transport-provider-option${!isInhouse ? " is-active" : ""}`}
                        onClick={() => handleProviderChange("thirdparty")}
                      >
                        <span className="coordinator-transport-provider-option__icon">
                          <FiTruck size={15} />
                        </span>
                        <span className="coordinator-transport-provider-option__text">
                          <span className="coordinator-transport-provider-option__title">Third party</span>
                          <span className="coordinator-transport-provider-option__sub">External company</span>
                        </span>
                      </button>
                    </div>
                  </FormField>
                </FormGroup>

                {isInhouse ? (
                  <FieldRow>
                    {isPerCrew ? (
                      <>
                        {crewRows.length === 0 ? (
                          <div className="cf-field-full small text-muted">Select crew to assign vehicles and drivers.</div>
                        ) : null}
                        {crewRows.map((row) => (
                          <div key={row.id} className="cf-field-full">
                            <div className="fw-semibold small mb-1">{row.name}</div>
                            <FieldRow>
                              <FormField label="Vehicle Type">
                                <FormSelect
                                  value={row.vehicleTypeId}
                                  onChange={(e) => assignCrew(row.id, e.target.value, "")}
                                  options={withSavedOption(
                                    vehicleTypeOptions,
                                    row.vehicleTypeId,
                                    firstNonEmpty(detail?.inhouse_vehicle_name, detail?.inhouse_vehicle_type)
                                  )}
                                  placeholder={loadingVehicleTypes ? "Loading..." : "Select vehicle type..."}
                                  disabled={loadingVehicleTypes}
                                />
                              </FormField>
                              <FormField label="Inhouse Driver">
                                <FormSelect
                                  value={row.driverId}
                                  onChange={(e) => assignCrew(row.id, row.vehicleTypeId, e.target.value)}
                                  options={withSavedOption(toDriverOptions(row.drivers), row.driverId, row.driverName)}
                                  placeholder={row.vehicleTypeId ? "Select driver..." : "Select vehicle type first"}
                                  disabled={!row.vehicleTypeId || !row.drivers}
                                />
                              </FormField>
                              {row.driver ? (
                                <DriverContact driver={row.driver} />
                              ) : null}
                              <DriverAvailability driver={row.driver} />
                            </FieldRow>
                          </div>
                        ))}
                      </>
                    ) : (
                    <>
                    <FormField label="Vehicle Type">
                      <FormSelect
                        value={transportForm.vehicleTypeId}
                        onChange={(e) => handleVehicleTypeChange(e.target.value)}
                        options={vehicleSelectOptions}
                        placeholder={loadingVehicleTypes ? "Loading..." : "Select vehicle type..."}
                        disabled={loadingVehicleTypes}
                      />
                    </FormField>
                    <FormField label="Inhouse Driver">
                      <FormSelect
                        value={transportForm.inhouseDriverId}
                        onChange={(e) => updateTransportField("inhouseDriverId", e.target.value)}
                        options={driverSelectOptions}
                        placeholder={
                          !transportForm.vehicleTypeId
                            ? "Select vehicle type first"
                            : loadingInhouseDrivers
                              ? "Loading drivers..."
                              : "Select driver..."
                        }
                        disabled={!transportForm.vehicleTypeId || loadingInhouseDrivers}
                      />
                    </FormField>
                    {selectedDriver ? (
                      <>
                        <FormField label="Phone Number">
                          <FormInput value={selectedDriver.phone} placeholder="Not available" className="coordinator-transport-driver-info" readOnly />
                        </FormField>
                        <FormField label="Vehicle Number">
                          <FormInput value={selectedDriver.vehicleNumber} placeholder="Not available" className="coordinator-transport-driver-info" readOnly />
                        </FormField>
                        <DriverAvailability driver={selectedDriver.driver} />
                      </>
                    ) : null}
                    </>
                    )}
                    <FormField label="Invoice Branch" className="cf-field-full">
                      <FormSelect
                        value={transportForm.invoiceBranch}
                        onChange={(e) => updateTransportField("invoiceBranch", e.target.value)}
                        options={invoiceBranchSelectOptions}
                        placeholder={loadingInvoiceBranches ? "Loading..." : "Select branch..."}
                        disabled={loadingInvoiceBranches}
                      />
                    </FormField>
                  </FieldRow>
                ) : (
                  <FieldRow>
                    <FormField label="Transport Company" className="cf-field-full">
                      <FormSelect
                        value={transportForm.transportCompanyId}
                        onChange={(e) => updateTransportField("transportCompanyId", e.target.value)}
                        options={companyOptions}
                        placeholder={loadingCompanies ? "Loading..." : "Select company..."}
                        disabled={loadingCompanies}
                      />
                    </FormField>
                  </FieldRow>
                )}
              </div>

              <div
                className={`coordinator-transport-form-section coordinator-transport-form-section--route${
                  stepComplete.route ? " is-complete" : ""
                }`}
              >
                <FormStepHeader
                  step={4}
                  title="Schedule & route"
                  hint="Pickup time, origin and destination"
                  status={stepComplete.route ? "Set" : "Incomplete"}
                  complete={stepComplete.route}
                  required
                />
                <FormGroup icon="calendar" label="" accent={TRANSPORT_ACCENT}>
                  <FormField label="Pickup date & time">
                    <DateTimePickerField
                      dateValue={transportForm.pickupDate}
                      timeValue={transportForm.pickupTime}
                      hasError={
                        pickupSubmitAttempted && (!transportForm.pickupDate || !transportForm.pickupTime)
                      }
                      onDateChange={(e) => updateTransportField("pickupDate", e.target.value)}
                      onTimeChange={(e) => updateTransportField("pickupTime", e.target.value)}
                    />
                  </FormField>
                </FormGroup>

                {/* Journey: pickup and drop-off stops joined by a dashed connector */}
                <div className="coordinator-transport-journey">
                  <div className="coordinator-transport-journey__stop coordinator-transport-journey__stop--from">
                    <span className="coordinator-transport-journey__marker" aria-hidden="true" />
                    <FormField label="Pickup from">
                      <div className="coordinator-transport-journey__inputs">
                        <FormSelect
                          value={transportForm.fromType}
                          onChange={(e) => updateTransportField("fromType", e.target.value)}
                          options={TRANSPORT_ROUTE_LOCATION_OPTIONS}
                          placeholder="Type"
                        />
                        <LocationAutocomplete
                          value={transportForm.fromLocation}
                          onChange={(e) => updateTransportField("fromLocation", e.target.value)}
                          placeholder="Enter pickup location"
                        />
                      </div>
                    </FormField>
                  </div>
                  <div className="coordinator-transport-journey__stop coordinator-transport-journey__stop--to">
                    <span className="coordinator-transport-journey__marker" aria-hidden="true" />
                    <FormField label="Drop-off at">
                      <div className="coordinator-transport-journey__inputs">
                        <FormSelect
                          value={transportForm.toType}
                          onChange={(e) => updateTransportField("toType", e.target.value)}
                          options={TRANSPORT_ROUTE_LOCATION_OPTIONS}
                          placeholder="Type"
                        />
                        <LocationAutocomplete
                          value={transportForm.toLocation}
                          onChange={(e) => updateTransportField("toLocation", e.target.value)}
                          placeholder="Enter drop-off location"
                        />
                      </div>
                    </FormField>
                  </div>
                </div>
              </div>

              <div className={`coordinator-transport-form-section${documentCount > 0 ? " is-complete" : ""}`}>
                <FormStepHeader
                  step={5}
                  title="Documents"
                  hint="Supporting files for the driver"
                  status={documentCount > 0 ? `${documentCount} file${documentCount === 1 ? "" : "s"}` : "Optional"}
                  complete={documentCount > 0}
                />
                <FormGroup icon="folder" label="" accent={TRANSPORT_ACCENT}>
                  <FormField className="cf-field-full">
                    <div className="coordinator-transport-documents-upload">
                      <AttachmentsList
                        attachments={transportForm.documents}
                        onAdd={() => {}}
                        onRemove={handleDocumentsRemoveAttachment}
                        cardColor={cardColor}
                        isDragging={isDraggingDocuments}
                        onDragEnter={handleDocumentsDragEnter}
                        onDragLeave={handleDocumentsDragLeave}
                        onDragOver={handleDocumentsDragOver}
                        onDrop={handleDocumentsDrop}
                        fileInputRef={documentsInputRef}
                        onFileInputChange={handleDocumentsFileInputChange}
                        helperText="Drag files or click to browse"
                        multiple
                      />
                    </div>
                  </FormField>
                </FormGroup>
              </div>

              <div className={`coordinator-transport-form-section${hasRemarks ? " is-complete" : ""}`}>
                <FormStepHeader
                  step={6}
                  title="Remarks"
                  hint="Notes for the coordinator or driver"
                  status={hasRemarks ? "Added" : "Optional"}
                  complete={hasRemarks}
                />
                <FormGroup icon="notebook" label="" accent={TRANSPORT_ACCENT}>
                  <FormField>
                    <ReactQuillEditor
                      value={transportForm.remarks}
                      onChange={(e) => updateTransportField("remarks", e.target.value)}
                      placeholder="Enter remarks..."
                      name="remarks"
                    />
                  </FormField>
                </FormGroup>
              </div>
              </>
              )}
            </div>

            <div className="coordinator-transport-form-footer">
              <button
                type="button"
                className="form-save-button coordinator-transport-save-button"
                onClick={handleSave}
                disabled={isSaveBusy || isFormLoading}
                aria-busy={isSaveBusy || undefined}
              >
                {isSaveBusy ? (
                  <span className="coordinator-transport-save-button__spinner" aria-hidden="true" />
                ) : (
                  <FiCheck size={13} />
                )}
                {isSaveBusy ? "Saving..." : "Save request"}
              </button>
            </div>
          </section>

          <section className="coordinator-transport-table-card">
            <HusbandryServiceRequestsTable
              title="Transport requests"
              subtitle="All bookings for this job"
              icon="list"
              requests={transportRequestRows}
              loading={isTableLoading}
              columns={COORDINATOR_TRANSPORT_REQUEST_COLUMNS}
              emptyMessage="No transport requests found"
              serviceType="transport"
              pageSize={TABLE_PAGE_SIZE}
              accent={TRANSPORT_ACCENT}
            />
          </section>
        </div>
      </div>
    </div>
  );
};

CoordinatorTransportCardView.propTypes = {
  cardData: PropTypes.object,
  cardColor: PropTypes.string,
};

export default CoordinatorTransportCardView;
