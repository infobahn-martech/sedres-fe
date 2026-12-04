import { useEffect } from "react";
import { useForm } from "react-hook-form";
import CustomModal from "../../../components/CustomModal";
import useThirdPartyVendorReducer from "../../../store/ThirdPartyVendorReducer";
import "../../../design/scss/prospect-modal.scss";
import "../../../design/scss/modal-designs.scss";
import "../../../design/scss/form-designs.scss";
import "../../../design/scss/master-modal-form.scss";

const EMPTY_FORM = { vendor_code: "", vendor_name: "", contact_person: "", contact_no: "", email: "" };

const toFormValues = (vendor) => ({
    vendor_code: vendor?.vendor_code ?? "",
    vendor_name: vendor?.vendor_name ?? "",
    contact_person: vendor?.contact_person ?? "",
    contact_no: vendor?.contact_no ?? "",
    email: vendor?.email ?? "",
});

const FIELDS = [
    { name: "vendor_code", label: "Vendor Code", required: "Vendor code is required" },
    { name: "vendor_name", label: "Vendor Name", required: "Vendor name is required" },
    { name: "contact_person", label: "Contact Person" },
    { name: "contact_no", label: "Contact No" },
    {
        name: "email",
        label: "Email",
        type: "email",
        pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: "Enter a valid email address" },
    },
];

export function AddEditThirdPartyVendorModal({ vendor, closeModal, onSuccess }) {
    const saveVendor = useThirdPartyVendorReducer((state) => state.saveVendor);
    const getVendor = useThirdPartyVendorReducer((state) => state.getVendor);
    const isBeingUpdated = useThirdPartyVendorReducer((state) => state.isBeingUpdated);
    const isLoadingDetail = useThirdPartyVendorReducer((state) => state.isLoadingDetail);

    const vendorId = vendor?.third_party_vendor_id ?? null;
    const isEdit = Boolean(vendorId);

    const {
        register,
        handleSubmit,
        formState: { errors },
        reset,
    } = useForm({ defaultValues: EMPTY_FORM });

    // Prefill from the row, then refresh from third_party_vendor/get_vendor/{id}.
    useEffect(() => {
        if (!isEdit) {
            reset(EMPTY_FORM);
            return undefined;
        }
        reset(toFormValues(vendor));
        let cancelled = false;
        getVendor(vendorId).then((detail) => {
            if (!cancelled && detail) reset(toFormValues(detail));
        });
        return () => {
            cancelled = true;
        };
    }, [isEdit, vendorId, vendor, getVendor, reset]);

    const onSubmit = async (data) => {
        if (isBeingUpdated) return;
        const formData = {
            vendor_code: data.vendor_code.trim(),
            vendor_name: data.vendor_name.trim(),
            contact_person: data.contact_person.trim(),
            contact_no: data.contact_no.trim(),
            email: data.email.trim(),
        };
        if (isEdit) formData.third_party_vendor_id = vendorId;
        await saveVendor({ formData, cb: onSuccess });
    };

    const isDisabled = isBeingUpdated || (isEdit && isLoadingDetail);

    const renderBody = () => (
        <div className="modal-body">
            <div className="lead-form">
                <form id="thirdPartyVendorForm" onSubmit={handleSubmit(onSubmit)}>
                    {FIELDS.map(({ name, label, required, pattern, type = "text" }) => (
                        <div className="form-field" key={name}>
                            <div className="form-floating desig-inp">
                                <input
                                    type={type}
                                    className={`form-control ${errors[name] ? "is-invalid" : ""}`}
                                    placeholder={label}
                                    disabled={isDisabled}
                                    {...register(name, {
                                        ...(required && {
                                            required,
                                            validate: (v) => v.trim() !== "" || required,
                                        }),
                                        ...(pattern && { pattern }),
                                    })}
                                />
                                <label>
                                    {label} {required && <span className="text-danger">*</span>}
                                </label>
                            </div>
                            {errors[name] && <span className="field-error">{errors[name].message}</span>}
                        </div>
                    ))}
                </form>
            </div>
        </div>
    );

    const renderFooter = () => (
        <div className="modal-footer">
            <button type="button" className="btn btn-outline" onClick={closeModal} disabled={isBeingUpdated}>
                Close
            </button>
            <button type="submit" form="thirdPartyVendorForm" className="btn btn-primary" disabled={isDisabled}>
                {isBeingUpdated ? "Saving..." : "Save"}
            </button>
        </div>
    );

    return (
        <CustomModal
            className="role-modal-sm master-modal-form"
            dialgName="modal-dialog modal-dialog-centered"
            show
            closeModal={closeModal}
            body={renderBody()}
            footer={renderFooter()}
            header={<h1 className="modal-title">{isEdit ? "Edit Vendor" : "Add Vendor"}</h1>}
        />
    );
}
