import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import PropTypes from "prop-types";
import GroupSettingsIcon from "@/assets/images/cv.png";
import { notify } from "@/components/Toaster";
import { FormSection, FormField, FormInput, FormSelect, FormGroup, FieldRow, PremiumCardHeader, ReactQuillEditor } from "./Husbandry.components";
import { getApiMessage } from "./apiMessage";
import AttachmentsList from "../../appointment/AttachmentsList";
import DateTimePickerField from "@/pages/KanbanBoard/CardFormTabs/shared/components/DateTimePickerField";
import HusbandryServiceRequestsTable from "./HusbandryServiceRequestsTable";
import { useRequestEmailCrewValidation } from "./useRequestEmailCrewValidation";
import { useServiceLineItemsModal } from "./useServiceLineItemsModal";
import thirdPartyService from "@/services/thirdPartyService";
import useThirdPartyServiceRequestReducer from "@/store/ThirdPartyServiceRequestReducer";
import { buildPickupDateTime } from "@/store/TransportContent";
import { MAIN_TABS, SERVICE_ACCENT, LAUNCH_HIRE_LOCATION_OPTIONS } from "./Husbandry.constants";
import { splitApiDateTimeParts } from "@/shared/helpers/dateTimeFieldUtils";
import { FiEdit2 } from "react-icons/fi";

const THIRD_PARTY_ACCENT = SERVICE_ACCENT[MAIN_TABS.THIRD_PARTY_SERVICES];

const REQUEST_EMAIL_ACCEPT_ATTR = ".msg,.eml,.pdf,.doc,.docx";
const REQUEST_EMAIL_EXT_RE = /\.(msg|eml|pdf|doc|docx)$/i;
const DOCUMENTS_ACCEPT_ATTR = ".pdf,.doc,.docx,.jpg,.jpeg,.png";

const THIRD_PARTY_REQUEST_COLUMNS = [
  { key: "service_name", header: "Service Type", accessor: (r) => r?.service_name },
  { key: "remarks", header: "Remarks", accessor: (r) => r?.remarks },
  { key: "status", header: "Status", accessor: (r) => r?.status, type: "status" },
  { key: "requested_date", header: "Requested", accessor: (r) => r?.created_date, type: "date" },
  { key: "document", header: "Document", accessor: (r) => r?.document_url, type: "document" },
];

const getRequestId = (row) => row?.third_party_service_request_id ?? row?.id ?? null;

const unwrapApiList = (axiosData) => {
  const payload = axiosData?.data ?? axiosData;
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const ThirdPartyServicesContent = ({ formValues, handleChange, cardColor, showLaunchHire = true }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isDraggingEmail, setIsDraggingEmail] = useState(false);
  const fileInputRef = useRef(null);
  const requestEmailInputRef = useRef(null);

  const [thirdPartyServiceCatalog, setThirdPartyServiceCatalog] = useState([]);
  const [loadingThirdPartyServiceCatalog, setLoadingThirdPartyServiceCatalog] = useState(false);
  const [serviceVendors, setServiceVendors] = useState([]);
  const [loadingServiceVendors, setLoadingServiceVendors] = useState(false);

  const [editingRequest, setEditingRequest] = useState(null);
  const [loadingEditRequest, setLoadingEditRequest] = useState(false);
  const isEditMode = Boolean(editingRequest);
  // When editing, the request already has a request email on the server — a new one is optional.
  const hasExistingRequestEmail = Boolean(editingRequest?.request_email_url);

  const callId = formValues.call_id || formValues.callId || formValues.card_call_id;
  const { errors: fieldErrors, validate, resetValidation } = useRequestEmailCrewValidation(formValues, {
    requestEmailField: isEditMode && hasExistingRequestEmail ? undefined : "thirdPartyServicesRequestEmailDocuments",
  });
  const { showSavedLineItems, lineItemsModal } = useServiceLineItemsModal(callId);
  const isLaunchHire = showLaunchHire && formValues.thirdPartyServicesLaunchHire !== false;
  const {
    thirdPartyServiceRequests,
    isLoadingList,
    isSaving,
    getThirdPartyServiceRequests,
    createThirdPartyServiceRequest,
    updateThirdPartyServiceRequest,
  } = useThirdPartyServiceRequestReducer();

  useEffect(() => {
    void getThirdPartyServiceRequests(callId);
  }, [callId, getThirdPartyServiceRequests]);

  const thirdPartyServiceRequestRows = thirdPartyServiceRequests.map((row) => ({
    ...row,
    document_url: row?.request_email_url || row?.documents?.[0]?.file_url || "",
  }));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoadingThirdPartyServiceCatalog(true);
        const { data } = await thirdPartyService.getThirdPartyServices({
          params: {
            page: 1,
            limit: 1000,
            sortBy: "third_party_service",
            sortOrder: "ASC",
          },
        });
        const list = unwrapApiList(data);
        if (!cancelled) setThirdPartyServiceCatalog(list);
      } catch {
        if (!cancelled) setThirdPartyServiceCatalog([]);
      } finally {
        if (!cancelled) setLoadingThirdPartyServiceCatalog(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedServiceId = formValues.thirdPartyServiceType;

  useEffect(() => {
    if (!selectedServiceId) {
      setServiceVendors([]);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        setLoadingServiceVendors(true);
        const { data } = await thirdPartyService.getThirdPartyServiceVendors(selectedServiceId);
        if (!cancelled) setServiceVendors(unwrapApiList(data));
      } catch {
        if (!cancelled) setServiceVendors([]);
      } finally {
        if (!cancelled) setLoadingServiceVendors(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedServiceId]);

  const vendorOptions = useMemo(
    () =>
      serviceVendors
        .filter((v) => v?.third_party_vendor_id != null && String(v?.is_active ?? "1") === "1")
        .map((v) => ({
          value: String(v.third_party_vendor_id),
          label: v.vendor_code ? `${v.vendor_name ?? ""} (${v.vendor_code})` : v.vendor_name ?? "",
        })),
    [serviceVendors]
  );

  const handleServiceTypeChange = (e) => {
    handleChange("thirdPartyServiceType")(e);
    handleChange("thirdPartyServiceVendorId")({ target: { value: "" } });
  };

  const handleVendorChange = (e) => {
    const vendorId = e?.target?.value ?? "";
    handleChange("thirdPartyServiceVendorId")({ target: { value: vendorId } });
    const vendor = serviceVendors.find((v) => String(v.third_party_vendor_id) === String(vendorId));
    if (vendor?.vendor_code) {
      handleChange("thirdPartyServicesVendorCode")({ target: { value: vendor.vendor_code } });
    }
  };

  const fileToAttachment = (file) => ({
    name: file.name,
    file,
    size: file.size,
    type: file.type,
  });

  const normalizeAttachmentList = (items) =>
    (items || []).map((item) =>
      item && typeof item === "object" && "file" in item && item.file instanceof File
        ? item
        : item instanceof File
          ? fileToAttachment(item)
          : item
    );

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
    handleChange("thirdPartyServicesRequestEmailDocuments")({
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
      handleChange("thirdPartyServicesRequestEmailDocuments")({
        target: { value: [fileToAttachment(allowed[0])] },
      });
    }
    if (requestEmailInputRef.current) {
      requestEmailInputRef.current.value = "";
    }
  };

  const handleRequestEmailRemoveAttachment = () => {
    handleChange("thirdPartyServicesRequestEmailDocuments")({ target: { value: [] } });
  };

  const handleDocumentsDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDocumentsDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDocumentsDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDocumentsDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      const current = normalizeAttachmentList(formValues.thirdPartyServicesDocuments || []);
      const added = files.map(fileToAttachment);
      handleChange("thirdPartyServicesDocuments")({ target: { value: [...current, ...added] } });
    }
  };

  const handleDocumentsFileInputChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      const current = normalizeAttachmentList(formValues.thirdPartyServicesDocuments || []);
      const added = files.map(fileToAttachment);
      handleChange("thirdPartyServicesDocuments")({ target: { value: [...current, ...added] } });
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDocumentsRemoveAttachment = (index) => {
    const current = normalizeAttachmentList(formValues.thirdPartyServicesDocuments || []);
    handleChange("thirdPartyServicesDocuments")({
      target: { value: current.filter((_, i) => i !== index) },
    });
  };

  const serviceTypeOptions = useMemo(() => {
    const fromApi = thirdPartyServiceCatalog.map((row) => ({
      value: String(row.third_party_service_id ?? row._id ?? ""),
      label: row.third_party_service ?? "",
    }));
    return fromApi.filter((o) => o.value);
  }, [thirdPartyServiceCatalog]);

  const setField = useCallback(
    (field, value) => handleChange(field)({ target: { value } }),
    [handleChange]
  );

  const resetForm = useCallback(() => {
    setField("thirdPartyServiceType", "");
    setField("thirdPartyServiceVendorId", "");
    setField("thirdPartyServicesChargeCode", "");
    setField("thirdPartyServicesVendorCode", "");
    setField("thirdPartyServicesDescription", "");
    setField("thirdPartyServicesRequestEmailDocuments", []);
    setField("thirdPartyServicesDocuments", []);
    setField("thirdPartyServicesLaunchHire", true);
    setField("thirdPartyServicesLaunchHireLocation", "");
    setField("thirdPartyServicesLaunchHireBookingDate", "");
    setField("thirdPartyServicesLaunchHireBookingTime", "");
  }, [setField]);

  const handleEditRequest = useCallback(
    async (row) => {
      const requestId = getRequestId(row);
      if (!requestId) return;
      setLoadingEditRequest(true);
      let detail = row;
      try {
        const { data } = await thirdPartyService.getThirdPartyServiceRequestDetail(requestId);
        const payload = data?.data ?? data;
        if (payload && typeof payload === "object" && !Array.isArray(payload)) {
          detail = { ...row, ...payload };
        }
      } catch {
        // Fall back to the list row if the detail call fails.
      } finally {
        setLoadingEditRequest(false);
      }

      const { date, time } = splitApiDateTimeParts(detail?.booking_datetime || "", "");
      resetValidation();
      setEditingRequest(detail);
      setField("thirdPartyServiceType", detail?.third_party_service_id != null ? String(detail.third_party_service_id) : "");
      setField("thirdPartyServiceVendorId", detail?.third_party_vendor_id != null ? String(detail.third_party_vendor_id) : "");
      setField("thirdPartyServicesChargeCode", detail?.charge_code || "");
      setField("thirdPartyServicesVendorCode", detail?.vendor_code || "");
      setField("thirdPartyServicesDescription", detail?.remarks || "");
      setField("thirdPartyServicesRequestEmailDocuments", []);
      setField("thirdPartyServicesDocuments", []);
      setField("thirdPartyServicesLaunchHire", String(detail?.launch_hire ?? "1") === "1");
      setField("thirdPartyServicesLaunchHireLocation", detail?.location || "");
      setField("thirdPartyServicesLaunchHireBookingDate", date || "");
      setField("thirdPartyServicesLaunchHireBookingTime", time || "");
    },
    [setField, resetValidation]
  );

  const handleCancelEdit = useCallback(() => {
    setEditingRequest(null);
    resetValidation();
    resetForm();
  }, [resetForm, resetValidation]);

  const handleSave = useCallback(async () => {
    if (!callId) {
      notify("Call is required to save a third-party service request.", "error", "top-center");
      return;
    }
    if (!validate()) return;
    if (!formValues.thirdPartyServiceType) {
      notify("Service type is required.", "error", "top-center");
      return;
    }

    let launchHireBookingDatetime = "";
    if (isLaunchHire) {
      if (!formValues.thirdPartyServicesLaunchHireLocation) {
        notify("Launch hire location is required.", "error", "top-center");
        return;
      }
      launchHireBookingDatetime = buildPickupDateTime(
        formValues.thirdPartyServicesLaunchHireBookingDate,
        formValues.thirdPartyServicesLaunchHireBookingTime
      );
      if (!launchHireBookingDatetime) {
        notify("Launch hire booking date and time are required.", "error", "top-center");
        return;
      }
    }

    const editingRequestId = isEditMode ? getRequestId(editingRequest) : null;
    const payload = {
      ...(editingRequestId ? { third_party_service_request_id: Number(editingRequestId) } : {}),
      call_id: Number(callId),
      third_party_service_id: Number(formValues.thirdPartyServiceType),
      third_party_vendor_id: formValues.thirdPartyServiceVendorId
        ? Number(formValues.thirdPartyServiceVendorId)
        : null,
      charge_code: formValues.thirdPartyServicesChargeCode || "",
      vendor_code: (formValues.thirdPartyServicesVendorCode || "").trim(),
      remarks: formValues.thirdPartyServicesDescription || "",
      launch_hire: isLaunchHire ? 1 : 0,
      location: isLaunchHire ? formValues.thirdPartyServicesLaunchHireLocation || "" : "",
      booking_datetime: isLaunchHire ? launchHireBookingDatetime : "",
    };

    const formData = new FormData();
    formData.append("data", JSON.stringify(payload));

    const requestEmailFile = normalizeAttachmentList(
      formValues.thirdPartyServicesRequestEmailDocuments || []
    )[0]?.file;
    if (requestEmailFile instanceof File) {
      formData.append("request_email", requestEmailFile);
    }

    normalizeAttachmentList(formValues.thirdPartyServicesDocuments || []).forEach((attachment) => {
      const file = attachment?.file ?? attachment;
      if (file instanceof File) {
        formData.append("attachments[]", file);
      }
    });

    try {
      const response = editingRequestId
        ? await updateThirdPartyServiceRequest(formData)
        : await createThirdPartyServiceRequest(formData);
      notify(
        getApiMessage(
          response,
          editingRequestId
            ? "Third-party service request updated successfully"
            : "Third-party service request created successfully"
        ),
        "success",
        "top-center"
      );
      resetValidation();
      if (!editingRequestId) showSavedLineItems(response);
      setEditingRequest(null);
      resetForm();
      await getThirdPartyServiceRequests(callId);
    } catch (error) {
      notify(
        error?.response?.data?.message ||
          (editingRequestId
            ? "Failed to update third-party service request"
            : "Failed to create third-party service request"),
        "error",
        "top-center"
      );
    }
  }, [callId, formValues, isLaunchHire, isEditMode, editingRequest, createThirdPartyServiceRequest, updateThirdPartyServiceRequest, getThirdPartyServiceRequests, validate, resetValidation, resetForm, showSavedLineItems]);

  const editingRequestId = getRequestId(editingRequest);
  const requestColumns = useMemo(
    () => [
      ...THIRD_PARTY_REQUEST_COLUMNS,
      {
        key: "actions",
        header: "Action",
        render: (row) => {
          const rowId = getRequestId(row);
          const isActive = rowId != null && String(rowId) === String(editingRequestId);
          return (
            <button
              type="button"
              className="crew-pass-requests-table__doc-btn"
              onClick={() => handleEditRequest(row)}
              disabled={!rowId || loadingEditRequest || isSaving}
              aria-label="Edit request"
              title="Edit"
              style={isActive ? { background: "#e0e7ff", color: "#1d4ed8" } : undefined}
            >
              <FiEdit2 size={14} />
            </button>
          );
        },
      },
    ],
    [editingRequestId, handleEditRequest, loadingEditRequest, isSaving]
  );

  const requestEmailAttachments = normalizeAttachmentList(
    formValues.thirdPartyServicesRequestEmailDocuments || []
  );
  const documentsAttachments = normalizeAttachmentList(formValues.thirdPartyServicesDocuments || []);

  return (
    <div className="cardform-left-full" style={{ "--card-color": cardColor }}>
      {lineItemsModal}
      <FormSection icon={GroupSettingsIcon} title="">
        <div className="pre-arrival-form third-party-services-form">
          <div className="general-info-two-column operation-section-form-layout crew-pass-premium-grid">
            <div className="general-info-left crew-pass-premium-left">
              <div className={`crew-pass-request-details-card husb-accent-${THIRD_PARTY_ACCENT}`}>
                <PremiumCardHeader
                  icon="thirdPartyServices"
                  title={isEditMode ? "Edit Request" : "Request Details"}
                  subtitle={
                    isEditMode
                      ? `Update ${editingRequest?.service_name || "the selected"} third-party service request`
                      : "Submit a third-party service request for this call"
                  }
                  headerClassName="crew-pass-request-details-card__header"
                  titleClassName="crew-pass-request-details-card__title"
                />
                <div className="crew-pass-request-details-card__body crew-pass-form-fields crew-pass-thin-scrollbar">
                  <FormGroup icon="mail" label={isEditMode && hasExistingRequestEmail ? "Request Email" : "Request Email *"} accent={THIRD_PARTY_ACCENT} error={fieldErrors.requestEmail}>
                    <FormField>
                      <div className="transport-upload-box">
                        <AttachmentsList
                          attachments={requestEmailAttachments}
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
                        />
                      </div>
                    </FormField>
                  </FormGroup>
                  <FormGroup icon="list" label="Service Type" accent={THIRD_PARTY_ACCENT}>
                    <FormField>
                      <FormSelect
                        value={formValues.thirdPartyServiceType || ""}
                        onChange={handleServiceTypeChange}
                        options={serviceTypeOptions}
                        placeholder={
                          loadingThirdPartyServiceCatalog
                            ? "Loading service types..."
                            : "Select service type..."
                        }
                        disabled={loadingThirdPartyServiceCatalog}
                      />
                    </FormField>
                  </FormGroup>

                  <FormGroup icon="list" label="Vendor" accent={THIRD_PARTY_ACCENT}>
                    <FormField>
                      <FormSelect
                        value={formValues.thirdPartyServiceVendorId || ""}
                        onChange={handleVendorChange}
                        options={vendorOptions}
                        placeholder={
                          !selectedServiceId
                            ? "Select service type first..."
                            : loadingServiceVendors
                              ? "Loading vendors..."
                              : vendorOptions.length === 0
                                ? "No vendors available"
                                : "Select vendor..."
                        }
                        disabled={!selectedServiceId || loadingServiceVendors}
                      />
                    </FormField>
                  </FormGroup>

                  <FormGroup icon="notebook" label="Charge Code/Project Name" accent={THIRD_PARTY_ACCENT}>
                    <FormField>
                      <FormInput
                        type="text"
                        value={formValues.thirdPartyServicesChargeCode || ""}
                        onChange={handleChange("thirdPartyServicesChargeCode")}
                        placeholder="Enter charge code / project name..."
                      />
                    </FormField>
                  </FormGroup>

                  <FormGroup icon="notebook" label="Vendor Code" accent={THIRD_PARTY_ACCENT}>
                    <FormField>
                      <FormInput
                        type="text"
                        value={formValues.thirdPartyServicesVendorCode || ""}
                        onChange={handleChange("thirdPartyServicesVendorCode")}
                        placeholder="Enter vendor code..."
                      />
                    </FormField>
                  </FormGroup>

                  {showLaunchHire && (
                  <FormGroup icon="LAUNCH_HIRE" label="Launch Hire" accent={THIRD_PARTY_ACCENT}>
                    <FormField>
                      <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", fontWeight: 500, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={isLaunchHire}
                          onChange={(e) => handleChange("thirdPartyServicesLaunchHire")({ target: { value: e.target.checked } })}
                          style={{ width: 16, height: 16, accentColor: "var(--card-color)" }}
                        />
                        Launch hire required
                      </label>
                    </FormField>
                    {isLaunchHire && (
                      <FieldRow>
                        <FormField label="Location">
                          <FormSelect
                            value={formValues.thirdPartyServicesLaunchHireLocation || ""}
                            onChange={handleChange("thirdPartyServicesLaunchHireLocation")}
                            options={LAUNCH_HIRE_LOCATION_OPTIONS}
                            placeholder="Select location..."
                          />
                        </FormField>
                        <FormField label="Booking Date Time">
                          <DateTimePickerField
                            dateValue={formValues.thirdPartyServicesLaunchHireBookingDate || ""}
                            timeValue={formValues.thirdPartyServicesLaunchHireBookingTime || ""}
                            onDateChange={handleChange("thirdPartyServicesLaunchHireBookingDate")}
                            onTimeChange={handleChange("thirdPartyServicesLaunchHireBookingTime")}
                            dateFieldName="thirdPartyServicesLaunchHireBookingDate"
                            timeFieldName="thirdPartyServicesLaunchHireBookingTime"
                            placeholder="Select date and time"
                          />
                        </FormField>
                      </FieldRow>
                    )}
                  </FormGroup>
                  )}

                  <FormGroup icon="folder" label="Documents" accent={THIRD_PARTY_ACCENT}>
                    <FormField className="cf-field-full">
                      <div className="transport-upload-box">
                        <AttachmentsList
                          attachments={documentsAttachments}
                          onAdd={() => {}}
                          onRemove={handleDocumentsRemoveAttachment}
                          cardColor={cardColor}
                          isDragging={isDragging}
                          onDragEnter={handleDocumentsDragEnter}
                          onDragLeave={handleDocumentsDragLeave}
                          onDragOver={handleDocumentsDragOver}
                          onDrop={handleDocumentsDrop}
                          fileInputRef={fileInputRef}
                          onFileInputChange={handleDocumentsFileInputChange}
                          accept={DOCUMENTS_ACCEPT_ATTR}
                          multiple
                        />
                      </div>
                    </FormField>
                  </FormGroup>

                  <FormGroup icon="notebook" label="Remarks" accent={THIRD_PARTY_ACCENT}>
                    <div className="cgpass-remarks">
                      <FormField>
                        <ReactQuillEditor
                          value={formValues?.thirdPartyServicesDescription || ""}
                          onChange={handleChange("thirdPartyServicesDescription")}
                          placeholder="Enter remarks..."
                          name="thirdPartyServicesDescription"
                        />
                      </FormField>
                    </div>
                  </FormGroup>
                </div>
                <div className="form-save-button-wrapper cgpass-save-footer" style={{ gap: 10 }}>
                  {isEditMode && (
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      disabled={isSaving}
                      style={{
                        background: "var(--surface-primary)",
                        border: "1px solid var(--border-primary)",
                        color: "var(--text-primary)",
                        padding: "9px 20px",
                        borderRadius: 999,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    className="form-save-button"
                    onClick={handleSave}
                    disabled={isSaving || loadingEditRequest}
                  >
                    {isSaving ? "Saving..." : isEditMode ? "Update" : "Save"}
                  </button>
                </div>
              </div>
            </div>

            <div className="general-info-right crew-pass-requests-sidebar">
              <HusbandryServiceRequestsTable
                title="Third-Party Service Requests"
                requests={thirdPartyServiceRequestRows}
                loading={isLoadingList}
                columns={requestColumns}
                serviceType="THIRD_PARTY"
                emptyMessage="No service requests found"
              />
            </div>
          </div>
        </div>
      </FormSection>
    </div>
  );
};

ThirdPartyServicesContent.propTypes = {
  formValues: PropTypes.object.isRequired,
  handleChange: PropTypes.func.isRequired,
  cardColor: PropTypes.string,
  showLaunchHire: PropTypes.bool,
};

export default ThirdPartyServicesContent;
