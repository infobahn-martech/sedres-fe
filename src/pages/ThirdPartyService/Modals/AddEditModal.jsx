import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import CommonSelect from "../../../components/CommonSelect";
import CustomModal from "../../../components/CustomModal";
import useThirdPartyServiceReducer from "../../../store/ThirdPartyReducer";
import thirdPartyVendorService from "../../../services/thirdPartyVendorService";
import "../../../design/scss/prospect-modal.scss";
import "../../../design/scss/modal-designs.scss";
import "../../../design/scss/form-designs.scss";
import "../../../design/scss/master-modal-form.scss";

// Vendor ids already linked to a service row — the list response shape isn't
// fixed, so accept either a vendor_ids array or a vendors array of objects.
const getLinkedVendorIds = (row) => {
    if (Array.isArray(row?.vendor_ids)) return row.vendor_ids.map(Number).filter(Boolean);
    if (Array.isArray(row?.vendors)) {
        return row.vendors.map((v) => Number(v?.third_party_vendor_id ?? v)).filter(Boolean);
    }
    return [];
};

export function AddEditThirdPartyServiceModal({ showModal, closeModal, onSuccess }) {
    const { addThirdPartyService, updateThirdPartyService, isBeingUpdated } = useThirdPartyServiceReducer(
        (state) => state
    );

    const isEdit =
        showModal &&
        typeof showModal === "object" &&
        !!(showModal?.third_party_service_id ?? showModal?._id);
    const thirdPartyServiceId = isEdit
        ? showModal?.third_party_service_id ?? showModal?._id
        : null;

    const [vendorOptions, setVendorOptions] = useState([]);
    const [loadingVendors, setLoadingVendors] = useState(false);

    const {
        register,
        handleSubmit,
        control,
        formState: { errors },
        reset,
    } = useForm({
        defaultValues: { third_party_service: "", description: "", vendor_ids: [] },
    });

    useEffect(() => {
        if (isEdit) {
            reset({
                third_party_service: showModal?.third_party_service ?? showModal?.name ?? "",
                description: showModal?.description ?? "",
                vendor_ids: getLinkedVendorIds(showModal),
            });
        } else {
            reset({ third_party_service: "", description: "", vendor_ids: [] });
        }
    }, [showModal, isEdit, reset]);

    // Vendor options for the multi-select — one unpaginated fetch per modal open.
    useEffect(() => {
        let cancelled = false;
        setLoadingVendors(true);
        (async () => {
            try {
                const { data } = await thirdPartyVendorService.getAllVendors({ params: { page: 1, limit: 1000 } });
                if (cancelled) return;
                const rows = Array.isArray(data?.data) ? data.data : [];
                setVendorOptions(
                    rows.map((v) => ({
                        value: Number(v.third_party_vendor_id),
                        label: v.vendor_code ? `${v.vendor_name} (${v.vendor_code})` : v.vendor_name,
                    }))
                );
            } catch {
                if (!cancelled) setVendorOptions([]);
            } finally {
                if (!cancelled) setLoadingVendors(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const onSubmit = async (data) => {
        const cb = () => {
            closeModal();
            onSuccess?.();
        };

        const payloadBase = {
            third_party_service: data.third_party_service.trim(),
            description: (data.description ?? "").trim(),
            vendor_ids: Array.isArray(data.vendor_ids) ? data.vendor_ids : [],
        };

        if (isEdit) {
            await updateThirdPartyService({
                formData: {
                    third_party_service_id: thirdPartyServiceId,
                    ...payloadBase,
                },
                cb,
            });
        } else {
            await addThirdPartyService({
                formData: payloadBase,
                cb,
            });
        }
    };

    const renderHeader = () => (
        <>
            <h1 className="modal-title">
                {isEdit ? "Edit Third Party Service" : "Add Third Party Service"}
            </h1>
        </>
    );

    const renderBody = () => (
        <div className="modal-body">
            <div className="lead-form">
                <form id="thirdPartyServiceForm" onSubmit={handleSubmit(onSubmit)}>
                    <div className="form-field">
                        <div className="form-floating desig-inp">
                            <input
                                className={`form-control ${errors.third_party_service ? "is-invalid" : ""}`}
                                placeholder="Third Party Service"
                                {...register("third_party_service", {
                                    required: "Third party service is required",
                                })}
                            />
                            <label>
                                Third Party Service <span className="text-danger">*</span>
                            </label>
                        </div>
                        {errors.third_party_service && (
                            <span className="field-error">
                                {errors.third_party_service.message}
                            </span>
                        )}
                    </div>

                    <div className="form-field">
                        <div className="phone-wrapper">
                            <label className="phone-label" htmlFor="third-party-service-vendors">
                                Vendors
                            </label>
                            <Controller
                                name="vendor_ids"
                                control={control}
                                render={({ field }) => (
                                    <CommonSelect
                                        inputId="third-party-service-vendors"
                                        isMulti
                                        options={vendorOptions}
                                        value={vendorOptions.filter((o) => (field.value || []).includes(o.value))}
                                        onChange={(opts) =>
                                            field.onChange(Array.isArray(opts) ? opts.map((o) => o.value) : [])
                                        }
                                        placeholder={loadingVendors ? "Loading…" : "Select Vendor(s)"}
                                        className="hospital-service-multi-select"
                                        classNamePrefix="react-select"
                                        isDisabled={loadingVendors || isBeingUpdated}
                                        menuPosition="fixed"
                                        closeMenuOnSelect={false}
                                        hideSelectedOptions={false}
                                        maxheight={220}
                                    />
                                )}
                            />
                        </div>
                    </div>

                    <div className="form-field">
                        <div className="form-floating desig-inp">
                            <textarea
                                className={`form-control ${errors.description ? "is-invalid" : ""}`}
                                placeholder="Description"
                                {...register("description")}
                            />
                            <label>Description</label>
                        </div>
                        {errors.description && (
                            <span className="field-error">{errors.description.message}</span>
                        )}
                    </div>
                </form>
            </div>
        </div>
    );

    const renderFooter = () => (
        <div className="modal-footer">
            <button type="button" className="btn btn-outline" onClick={closeModal} disabled={isBeingUpdated}>
                Close
            </button>
            <button type="submit" form="thirdPartyServiceForm" className="btn btn-primary" disabled={isBeingUpdated}>
                {isBeingUpdated ? "Saving..." : "Save"}
            </button>
        </div>
    );

    return (
        <CustomModal
            className="role-modal-sm master-modal-form"
            dialgName="modal-dialog modal-dialog-centered"
            show={!!showModal}
            closeModal={() => closeModal(null)}
            body={renderBody()}
            footer={renderFooter()}
            header={renderHeader()}
        />
    );
}
