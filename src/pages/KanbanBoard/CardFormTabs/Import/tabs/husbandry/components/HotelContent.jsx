import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { FiAlertCircle, FiRefreshCw } from "react-icons/fi";
import "@/design/scss/pages/kanban-board/hotelReassign.scss";
import PropTypes from "prop-types";
import GroupSettingsIcon from "@/assets/images/cv.png";
import { notify } from "@/components/Toaster";
import { FormSection, FormField, FormSelect, ReactQuillEditor, FormGroup, FieldRow, PremiumCardHeader } from "./Husbandry.components";
import { getApiMessage } from "./apiMessage";
import AttachmentsList from "../../appointment/AttachmentsList";
import DateTimePickerField from "@/pages/KanbanBoard/CardFormTabs/shared/components/DateTimePickerField";
import hotelService, {
  extractHotelRequestsFromEnvelope,
} from "@/services/hotelService";
import { useCallDetail } from "@/pages/KanbanBoard/CardFormTabs/shared/callDetailContext";
import { buildPickupDateTime } from "@/store/TransportContent";
import { splitApiDateTimeValue } from "../../appointment/generalHelpers";
import CrewPassRequestsTable from "./CrewPassRequestsTable";
import { buildRequestCardGroups, formatCardDate, crewRankMeta } from "./requestCardGroups";
import CrewSelectionField from "./CrewSelectionField";
import { manualCrewIdsField, manualCrewIdsFromChange, buildCrewPayloadList } from "./crewPayloadIds";
import { useRequestEmailCrewValidation } from "./useRequestEmailCrewValidation";
import { useServiceLineItemsModal } from "./useServiceLineItemsModal";
import { CREW_MANAGEMENT_SUBTABS, SERVICE_ACCENT, LAUNCH_HIRE_LOCATION_OPTIONS } from "./Husbandry.constants";

// One card per hotel request (same card list as CG / Zawil pass / Transport), crew listed inside.
const buildHotelRequestGroups = (requests) =>
  buildRequestCardGroups(requests, {
    getId: (r) => r?.hotel_request_id ?? r?.id,
    getCrewStatus: (crew, r) => crew?.stay_status ?? crew?.status ?? r?.status,
    getDetails: (r) => ({
      hotelId: r?.hotel_id ?? "",
      hotelName: r?.hotel_name ?? r?.hotelName ?? "",
      checkIn: r?.checkin_datetime ?? r?.check_in ?? r?.check_in_date ?? "",
      checkOut: r?.checkout_datetime ?? r?.check_out ?? r?.check_out_date ?? "",
    }),
  });

const renderHotelTitle = (group) => (
  <span className="cpr-route" title={group.hotelName}>
    <span>{group.hotelName || "Hotel not set"}</span>
  </span>
);

const getHotelFacts = (group) => [
  group.checkIn ? `Check-in ${formatCardDate(group.checkIn, { withTime: true })}` : "Check-in not set",
  group.checkOut ? `Check-out ${formatCardDate(group.checkOut, { withTime: true })}` : "Check-out not set",
];

const isStatus = (status, value) => String(status ?? "").trim().toLowerCase() === value;

const getHotelCrewDetails = (row) =>
  isStatus(row?.status, "reserved")
    ? [
        { label: "Room No", value: row?.room_no },
        { label: "Room Type", value: row?.room_type },
      ]
    : [];

const REQUEST_EMAIL_ACCEPT_ATTR = ".msg,.eml,.pdf,.doc,.docx";
const REQUEST_EMAIL_EXT_RE = /\.(msg|eml|pdf|doc|docx)$/i;

const HOTEL_ACCENT = SERVICE_ACCENT[CREW_MANAGEMENT_SUBTABS.HOTEL];

const unwrapApiList = (axiosData) => {
  const payload = axiosData?.data ?? axiosData;
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const HotelContent = ({ formValues, handleChange, cardColor, onRequestCountChange, onGoToCrew, crewUploadMode = false }) => {
  const requestEmailInputRef = useRef(null);
  const documentsInputRef = useRef(null);
  const [isDraggingEmail, setIsDraggingEmail] = useState(false);
  const [isDraggingDocuments, setIsDraggingDocuments] = useState(false);
  const [hotels, setHotels] = useState([]);
  const [loadingHotels, setLoadingHotels] = useState(false);
  const [isSavingHotel, setIsSavingHotel] = useState(false);
  const [hotelRequests, setHotelRequests] = useState([]);
  const hotelRequestGroups = useMemo(() => buildHotelRequestGroups(hotelRequests), [hotelRequests]);
  const [loadingHotelRequests, setLoadingHotelRequests] = useState(false);

  // Kept in formValues (not local state) so it survives the form re-render when the fields are prefilled.
  const selectedReassignRequest = formValues.hotelReassignRequest || null;
  const setSelectedReassignRequest = (value) => handleChange("hotelReassignRequest")({ target: { value } });
  const isReassignMode = Boolean(selectedReassignRequest);

  const callId = formValues.call_id || formValues.callId || formValues.card_call_id;
  const { errors: fieldErrors, validate, resetValidation } = useRequestEmailCrewValidation(formValues, {
    requestEmailField: "hotelRequestEmail",
    crewField: "hotelSelectedCrew",
  });
  const { showSavedLineItems, lineItemsModal } = useServiceLineItemsModal(callId);

  // Shared with the rest of the drawer (CardForm fetches it once per card).
  const { detail: callDetails } = useCallDetail(callId);
  const launchHireEnabled = Number(callDetails?.launch_hire) === 1;
  const isLaunchHire = launchHireEnabled && formValues.hotelLaunchHire !== false;

  const fetchHotelRequests = useCallback(async () => {
    if (!callId) {
      setHotelRequests([]);
      setLoadingHotelRequests(false);
      return;
    }

    setLoadingHotelRequests(true);
    try {
      const response = await hotelService.getHotelRequests(callId);
      const list = extractHotelRequestsFromEnvelope(response);
      setHotelRequests(list);
      onRequestCountChange?.(list.length);
    } catch {
      setHotelRequests([]);
      onRequestCountChange?.(0);
    } finally {
      setLoadingHotelRequests(false);
    }
  }, [callId, onRequestCountChange]);

  useEffect(() => {
    void fetchHotelRequests();
  }, [fetchHotelRequests]);


  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoadingHotels(true);
        const { data } = await hotelService.getHotels();
        const list = unwrapApiList(data);
        if (!cancelled) setHotels(list);
      } catch {
        if (!cancelled) setHotels([]);
      } finally {
        if (!cancelled) setLoadingHotels(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const hotelOptions = hotels.map((h) => ({
    value: String(h.hotel_id ?? h._id ?? ""),
    label: h.hotel_name ?? "",
  }));

  const resetStayFields = () => {
    ["hotelId", "hotelName", "hotelCheckInDate", "hotelCheckInTime", "hotelCheckOutDate", "hotelCheckOutTime", "hotelDescription"].forEach(
      (field) => handleChange(field)({ target: { value: "" } })
    );
    handleChange("hotelDocuments")({ target: { value: [] } });
  };

  const cancelReassign = () => {
    setSelectedReassignRequest(null);
    resetStayFields();
  };

  // Reassign reuses the left form (like edit): hotel is cleared, dates come from the rejected request.
  const startReassign = (group) => {
    resetStayFields();
    const checkIn = splitApiDateTimeValue(group.checkIn);
    const checkOut = splitApiDateTimeValue(group.checkOut);
    handleChange("hotelCheckInDate")({ target: { value: checkIn.date } });
    handleChange("hotelCheckInTime")({ target: { value: checkIn.time } });
    handleChange("hotelCheckOutDate")({ target: { value: checkOut.date } });
    handleChange("hotelCheckOutTime")({ target: { value: checkOut.time } });
    setSelectedReassignRequest(group);
  };

  const handleReassign = async () => {
    if (!formValues.hotelId) {
      notify("Select a hotel to reassign to.", "error", "top-center");
      return;
    }
    const formData = new FormData();
    formData.append("hotel_request_id", String(selectedReassignRequest.woId));
    formData.append("hotel_id", formValues.hotelId);
    formData.append("checkin_datetime", buildPickupDateTime(formValues.hotelCheckInDate, formValues.hotelCheckInTime));
    formData.append("checkout_datetime", buildPickupDateTime(formValues.hotelCheckOutDate, formValues.hotelCheckOutTime));
    formData.append("remarks", formValues.hotelDescription || "");
    (formValues.hotelDocuments || []).forEach((attachment) => {
      const file = attachment?.file ?? attachment;
      if (file instanceof File) formData.append("attachments[]", file);
    });
    setIsSavingHotel(true);
    try {
      const response = await hotelService.reassignHotelRequest(formData);
      notify(getApiMessage(response, "Hotel request reassigned"), "success", "top-center");
      cancelReassign();
      await fetchHotelRequests();
    } catch (error) {
      notify(error?.response?.data?.message || "Failed to reassign hotel request", "error", "top-center");
    } finally {
      setIsSavingHotel(false);
    }
  };

  const renderHotelActions = (group) =>
    isStatus(group.woStatus, "rejected") ? (
      <div className="hotel-reassign">
        <span className="hotel-reassign__note">
          <FiAlertCircle size={14} aria-hidden />
          This hotel rejected the request
        </span>
        <button type="button" className="hotel-reassign__btn" onClick={() => startReassign(group)}>
          <FiRefreshCw size={13} aria-hidden />
          Reassign hotel
        </button>
      </div>
    ) : null;

  const handleHotelChange = (e) => {
    handleChange("hotelId")(e);
    const id = e.target.value;
    const row = hotels.find((h) => String(h.hotel_id ?? h._id) === id);
    handleChange("hotelName")({ target: { value: row?.hotel_name ?? "" } });
  };

  const fileToAttachment = (file) => ({
    name: file.name,
    file,
    size: file.size,
    type: file.type,
  });

  const filterRequestEmailFiles = (files) =>
    Array.from(files || []).filter((f) => REQUEST_EMAIL_EXT_RE.test(f.name));

  const handleRequestEmailDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingEmail(true);
  };

  const handleRequestEmailDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingEmail(false);
  };

  const handleRequestEmailDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleRequestEmailDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingEmail(false);
    const raw = Array.from(e.dataTransfer.files || []);
    const allowed = filterRequestEmailFiles(raw);
    if (allowed.length === 0) {
      if (raw.length > 0) {
        notify(
          "Only .msg, .eml, .pdf, .doc, .docx files are allowed for request email.",
          "warning",
          "top-center"
        );
      }
      return;
    }
    handleChange("hotelRequestEmail")({
      target: { value: [fileToAttachment(allowed[0])] },
    });
  };

  const handleRequestEmailFileInputChange = (e) => {
    const raw = Array.from(e.target.files || []);
    const allowed = filterRequestEmailFiles(raw);
    if (allowed.length === 0) {
      if (raw.length > 0) {
        notify(
          "Only .msg, .eml, .pdf, .doc, .docx files are allowed for request email.",
          "warning",
          "top-center"
        );
      }
    } else {
      handleChange("hotelRequestEmail")({
        target: { value: [fileToAttachment(allowed[0])] },
      });
    }
    if (requestEmailInputRef.current) {
      requestEmailInputRef.current.value = "";
    }
  };

  const handleRequestEmailRemoveAttachment = () => {
    handleChange("hotelRequestEmail")({ target: { value: [] } });
  };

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
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      const current = formValues.hotelDocuments || [];
      const added = files.map(fileToAttachment);
      handleChange("hotelDocuments")({ target: { value: [...current, ...added] } });
    }
  };

  const handleDocumentsFileInputChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      const current = formValues.hotelDocuments || [];
      const added = files.map(fileToAttachment);
      handleChange("hotelDocuments")({ target: { value: [...current, ...added] } });
    }
    if (documentsInputRef.current) {
      documentsInputRef.current.value = "";
    }
  };

  const handleDocumentsRemoveAttachment = (index) => {
    const current = formValues.hotelDocuments || [];
    handleChange("hotelDocuments")({ target: { value: current.filter((_, i) => i !== index) } });
  };

  const handleSave = useCallback(async () => {
    if (!callId) {
      notify("Call is required to save a hotel request.", "error", "top-center");
      return;
    }

    if (!validate()) return;

    if (!formValues.hotelId) {
      notify("Hotel is required.", "error", "top-center");
      return;
    }

    const checkinDatetime = buildPickupDateTime(
      formValues.hotelCheckInDate,
      formValues.hotelCheckInTime
    );
    const checkoutDatetime = buildPickupDateTime(
      formValues.hotelCheckOutDate,
      formValues.hotelCheckOutTime
    );

    let launchHireBookingDatetime = "";
    if (isLaunchHire) {
      if (!formValues.hotelLaunchHireLocation) {
        notify("Launch hire location is required.", "error", "top-center");
        return;
      }
      launchHireBookingDatetime = buildPickupDateTime(
        formValues.hotelLaunchHireBookingDate,
        formValues.hotelLaunchHireBookingTime
      );
      if (!launchHireBookingDatetime) {
        notify("Launch hire booking date and time are required.", "error", "top-center");
        return;
      }
    }

    const payload = {
      call_id: Number(callId),
      hotel_id: Number(formValues.hotelId),
      checkin_datetime: checkinDatetime,
      checkout_datetime: checkoutDatetime,
      remarks: formValues.hotelDescription || "",
      crew: buildCrewPayloadList(formValues.hotelSelectedCrew, formValues[manualCrewIdsField("hotelSelectedCrew")]),
      launch_hire: isLaunchHire ? 1 : 0,
      location: isLaunchHire ? formValues.hotelLaunchHireLocation || "" : "",
      booking_datetime: isLaunchHire ? launchHireBookingDatetime : "",
    };

    const formData = new FormData();
    formData.append("data", JSON.stringify(payload));

    const requestEmailFile = formValues.hotelRequestEmail?.[0]?.file;
    if (requestEmailFile) {
      formData.append("request_email", requestEmailFile);
    }

    const documents = formValues.hotelDocuments || [];
    let docIndex = 0;
    documents.forEach((attachment) => {
      const file = attachment?.file ?? attachment;
      if (file instanceof File) {
        formData.append(`documents[${docIndex}]`, file);
        docIndex += 1;
      }
    });

    setIsSavingHotel(true);
    try {
      const response = await hotelService.createHotelRequest(formData);
      notify(
        getApiMessage(response, "Hotel request created successfully"),
        "success",
        "top-center"
      );
      resetValidation();
      showSavedLineItems(response);
      handleChange("hotelId")({ target: { value: "" } });
      handleChange("hotelName")({ target: { value: "" } });
      handleChange("hotelCheckInDate")({ target: { value: "" } });
      handleChange("hotelCheckInTime")({ target: { value: "" } });
      handleChange("hotelCheckOutDate")({ target: { value: "" } });
      handleChange("hotelCheckOutTime")({ target: { value: "" } });
      handleChange("hotelDescription")({ target: { value: "" } });
      handleChange("hotelRequestEmail")({ target: { value: [] } });
      handleChange("hotelDocuments")({ target: { value: [] } });
      handleChange("hotelSelectedCrew")({ target: { value: [] } });
      handleChange(manualCrewIdsField("hotelSelectedCrew"))({ target: { value: null } });
      handleChange("hotelLaunchHire")({ target: { value: true } });
      handleChange("hotelLaunchHireLocation")({ target: { value: "" } });
      handleChange("hotelLaunchHireBookingDate")({ target: { value: "" } });
      handleChange("hotelLaunchHireBookingTime")({ target: { value: "" } });
      await fetchHotelRequests();
    } catch (error) {
      notify(
        error?.response?.data?.message || "Failed to create hotel request",
        "error",
        "top-center"
      );
    } finally {
      setIsSavingHotel(false);
    }
  }, [callId, formValues, fetchHotelRequests, isLaunchHire, handleChange, validate, resetValidation, showSavedLineItems]);

  return (
    <div className="cardform-left-full" style={{ "--card-color": cardColor }}>
      {lineItemsModal}
      <FormSection icon={GroupSettingsIcon} title="">
        <div className="pre-arrival-form hotel-form">
          <div className="general-info-two-column operation-section-form-layout crew-pass-premium-grid">
            <div className="general-info-left crew-pass-premium-left">
              <div className={`crew-pass-request-details-card husb-accent-${HOTEL_ACCENT}`}>
                <PremiumCardHeader
                  icon="hotel"
                  title={isReassignMode ? "Reassign hotel request" : "New hotel request"}
                  subtitle={isReassignMode ? `Rejected by ${selectedReassignRequest.hotelName || "the hotel"}. Choose a hotel` : "Book a stay for crew accommodation"}
                  headerClassName="crew-pass-request-details-card__header"
                  titleClassName="crew-pass-request-details-card__title"
                />
                <div className="crew-pass-request-details-card__body crew-pass-form-fields crew-pass-thin-scrollbar">
                {!isReassignMode && (
                <FormGroup icon="mail" label="Request Email *" accent={HOTEL_ACCENT} error={fieldErrors.requestEmail}>
                  <FormField>
                    <div className="transport-upload-box">
                      <AttachmentsList
                        attachments={formValues.hotelRequestEmail || []}
                        onAdd={() => {}}
                        onRemove={handleRequestEmailRemoveAttachment}
                        cardColor={cardColor}
                        isDragging={isDraggingEmail}
                        onDragEnter={handleRequestEmailDragEnter}
                        onDragLeave={handleRequestEmailDragLeave}
                        onDragOver={handleRequestEmailDragOver}
                        onDrop={handleRequestEmailDrop}
                        fileInputRef={requestEmailInputRef}
                        onFileInputChange={handleRequestEmailFileInputChange}
                        accept={REQUEST_EMAIL_ACCEPT_ATTR}
                        multiple={false}
                        helperText=".msg, .eml, .pdf, .doc or .docx"
                      />
                    </div>
                  </FormField>
                </FormGroup>
                )}

                {!isReassignMode && (
                <CrewSelectionField
                  callId={callId}
                  selected={formValues.hotelSelectedCrew || []}
                  onChange={(ids, meta) => {
                    handleChange("hotelSelectedCrew")({ target: { value: ids } });
                    handleChange(manualCrewIdsField("hotelSelectedCrew"))({ target: { value: manualCrewIdsFromChange(meta) } });
                  }}
                  accent={HOTEL_ACCENT}
                  onGoToCrew={onGoToCrew}
                  uploadMode={crewUploadMode}
                  error={fieldErrors.crew}
                />
                )}

                <FormGroup icon="calendar" label="Stay Details" accent={HOTEL_ACCENT}>
                  <FormField label="Hotel Name">
                    <FormSelect
                      value={formValues.hotelId || ""}
                      onChange={handleHotelChange}
                      options={hotelOptions}
                      placeholder={loadingHotels ? "Loading hotels..." : "Select hotel name..."}
                      disabled={loadingHotels}
                    />
                  </FormField>

                  <FieldRow>
                    <FormField label="Check-in Date">
                      <div className="transport-date-time-field">
                        <DateTimePickerField
                          dateValue={formValues.hotelCheckInDate || ""}
                          timeValue={formValues.hotelCheckInTime || ""}
                          onDateChange={handleChange("hotelCheckInDate")}
                          onTimeChange={handleChange("hotelCheckInTime")}
                          dateFieldName="hotelCheckInDate"
                          timeFieldName="hotelCheckInTime"
                          placeholder="Select date and time"
                        />
                      </div>
                    </FormField>

                    <FormField label="Check-out Date">
                      <div className="transport-date-time-field">
                        <DateTimePickerField
                          dateValue={formValues.hotelCheckOutDate || ""}
                          timeValue={formValues.hotelCheckOutTime || ""}
                          onDateChange={handleChange("hotelCheckOutDate")}
                          onTimeChange={handleChange("hotelCheckOutTime")}
                          dateFieldName="hotelCheckOutDate"
                          timeFieldName="hotelCheckOutTime"
                          placeholder="Select date and time"
                        />
                      </div>
                    </FormField>
                  </FieldRow>
                </FormGroup>

                {launchHireEnabled && !isReassignMode && (
                  <FormGroup icon="LAUNCH_HIRE" label="Launch Hire" accent={HOTEL_ACCENT}>
                    <FormField>
                      <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", fontWeight: 500, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={isLaunchHire}
                          onChange={(e) => handleChange("hotelLaunchHire")({ target: { value: e.target.checked } })}
                          style={{ width: 16, height: 16, accentColor: "var(--card-color)" }}
                        />
                        Launch hire required
                      </label>
                    </FormField>
                    {isLaunchHire && (
                      <FieldRow>
                        <FormField label="Location">
                          <FormSelect
                            value={formValues.hotelLaunchHireLocation || ""}
                            onChange={handleChange("hotelLaunchHireLocation")}
                            options={LAUNCH_HIRE_LOCATION_OPTIONS}
                            placeholder="Select location..."
                          />
                        </FormField>
                        <FormField label="Booking Date Time">
                          <div className="transport-date-time-field">
                            <DateTimePickerField
                              dateValue={formValues.hotelLaunchHireBookingDate || ""}
                              timeValue={formValues.hotelLaunchHireBookingTime || ""}
                              onDateChange={handleChange("hotelLaunchHireBookingDate")}
                              onTimeChange={handleChange("hotelLaunchHireBookingTime")}
                              dateFieldName="hotelLaunchHireBookingDate"
                              timeFieldName="hotelLaunchHireBookingTime"
                              placeholder="Select date and time"
                            />
                          </div>
                        </FormField>
                      </FieldRow>
                    )}
                  </FormGroup>
                )}

                <FormGroup icon="folder" label="Documents" accent={HOTEL_ACCENT}>
                  <FormField className="cf-field-full">
                    <div className="transport-upload-box">
                      <AttachmentsList
                        attachments={formValues.hotelDocuments || []}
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
                      />
                    </div>
                  </FormField>
                </FormGroup>

                <FormGroup icon="notebook" label="Remarks" accent={HOTEL_ACCENT}>
                  <div className="cgpass-remarks">
                    <FormField>
                      <ReactQuillEditor
                        value={formValues?.hotelDescription || ""}
                        onChange={handleChange("hotelDescription")}
                        placeholder="Enter remarks..."
                        name="hotelDescription"
                      />
                    </FormField>
                  </div>
                </FormGroup>

                </div>
                <div className="form-save-button-wrapper cgpass-save-footer">
                  {isReassignMode && (
                    <button type="button" className="btn btn-outline-secondary rounded-pill me-2" onClick={cancelReassign} disabled={isSavingHotel}>
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    className="form-save-button"
                    onClick={isReassignMode ? handleReassign : handleSave}
                    disabled={isSavingHotel}
                  >
                    {isSavingHotel ? "Saving..." : isReassignMode ? "Reassign" : "Save"}
                  </button>
                </div>
              </div>
            </div>

            <div className="general-info-right crew-pass-requests-sidebar">
              <CrewPassRequestsTable
                title="Hotel requests"
                subtitle="All hotel bookings for this job"
                icon="list"
                groups={hotelRequestGroups}
                loading={loadingHotelRequests}
                emptyMessage="No hotel requests found"
                passType="hotel"
                accent={HOTEL_ACCENT}
                renderGroupTitle={renderHotelTitle}
                getGroupFacts={getHotelFacts}
                getGroupDocumentUrl={(group) => group.requestDocumentUrl}
                getGroupSearchText={(group) => group.hotelName}
                getCrewMeta={crewRankMeta}
                getCrewDetails={getHotelCrewDetails}
                renderGroupActions={renderHotelActions}
                searchPlaceholder="Search crew or hotel"
              />
            </div>
          </div>
        </div>
      </FormSection>
    </div>
  );
};

HotelContent.propTypes = {
  formValues: PropTypes.object.isRequired,
  handleChange: PropTypes.func.isRequired,
  cardColor: PropTypes.string,
  onRequestCountChange: PropTypes.func,
  onGoToCrew: PropTypes.func,
  crewUploadMode: PropTypes.bool,
};

export default HotelContent;