import { useEffect } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import PremiumSelect from "../../../components/form/PremiumSelect";
import { FiMail, FiPlus, FiTrash2 } from "react-icons/fi";
import CustomModal from "../../../components/CustomModal";
import useGroupEmailBEReducer from "../../../store/GroupEmailBEReducer";
import useBillingEntityReducer from "../../../store/BillingEntityReducer";
import "../../../design/scss/prospect-modal.scss";
import "../../../design/scss/modal-designs.scss";
import "../../../design/scss/form-designs.scss";
import "../../../design/scss/group-email-modal.scss";

export function GroupEmailBEModal({ showModal, closeModal, onSuccess }) {
    const {
        addGroupEmailBE,
        updateGroupEmailBE,
        isBeingUpdated,
        getGroupEmailBEByEntity,
        groupEmailBEDetail,
        isLoadingDetail,
        clearGroupEmailBEDetail,
    } = useGroupEmailBEReducer((state) => state);

    const { getBillingEntities, billingEntities, isLoading: billingLoading } =
        useBillingEntityReducer((state) => state);

    const isEdit = !!showModal?.entity_id;

    useEffect(() => {
        getBillingEntities({ params: { page: 1, limit: 1000 } });
    }, []);

    const {
        control,
        register,
        handleSubmit,
        reset,
        formState: { errors },
    } = useForm({
        defaultValues: {
            entity_id: "",
            emails: [{ value: "", email_id: "" }],
        },
    });

    useEffect(() => {
        return () => clearGroupEmailBEDetail();
    }, [clearGroupEmailBEDetail]);

    useEffect(() => {
        if (!showModal?.entity_id) {
            clearGroupEmailBEDetail();
            reset({
                entity_id: "",
                emails: [{ value: "", email_id: "" }],
            });
            return;
        }
        getGroupEmailBEByEntity(showModal.entity_id);
    }, [showModal?.entity_id, getGroupEmailBEByEntity, reset, clearGroupEmailBEDetail]);

    useEffect(() => {
        if (!isEdit || !groupEmailBEDetail) return;
        const rawEmails = groupEmailBEDetail.emails;
        const emailList = Array.isArray(rawEmails)
            ? rawEmails.map((e) => {
                if (typeof e === "string") {
                    return { value: e, email_id: "" };
                }
                const id = e?.email_id ?? e?.id;
                return {
                    value: e?.email ?? "",
                    email_id: id != null && id !== "" ? id : "",
                };
            })
            : [];
        reset({
            entity_id: String(groupEmailBEDetail.entity_id ?? ""),
            emails: emailList.length > 0 ? emailList : [{ value: "", email_id: "" }],
        });
    }, [groupEmailBEDetail, isEdit, reset]);

    const { fields, append, remove } = useFieldArray({
        control,
        name: "emails",
    });

    const normalizeEmailIdForPayload = (rawId) => {
        if (rawId === "" || rawId == null || rawId === undefined) return "";
        const n = Number(rawId);
        return Number.isFinite(n) ? n : rawId;
    };

    const onSubmit = (data) => {
        if (isEdit) {
            const payload = {
                entity_id: Number(data.entity_id) || data.entity_id,
                emails: data.emails
                    .filter((e) => e.value?.trim())
                    .map((e) => ({
                        email_id: normalizeEmailIdForPayload(e.email_id),
                        email: e.value.trim(),
                    })),
            };
            updateGroupEmailBE({
                formData: payload,
                cb: () => {
                    closeModal(null);
                    onSuccess?.();
                },
            });
        } else {
            const payload = {
                entity_id: Number(data.entity_id) || data.entity_id,
                emails: data.emails.map((e) => e.value?.trim()).filter(Boolean),
            };
            addGroupEmailBE({
                formData: payload,
                cb: () => {
                    closeModal(null);
                    onSuccess?.();
                },
            });
        }
    };

    const renderHeader = () => (
        <h1 className="modal-title">
            {isEdit ? "Edit Group Email" : "Add Group Email"}
        </h1>
    );

    const renderBody = () => (
        <div className="modal-body group-email-modal">
            <div className="lead-form">
                {isEdit && isLoadingDetail && (
                    <div className="text-center py-4 text-muted">Loading...</div>
                )}
                <form
                    id="groupEmailForm"
                    onSubmit={handleSubmit(onSubmit)}
                    className={isEdit && isLoadingDetail ? "group-email-form-loading" : undefined}
                >
                    {/* BILLING ENTITY SELECT */}
                    <div className="mb-lg-3 mb-sm-0 mt-2">
                        <div className="form-field">
                            <div className="phone-wrapper">
                                <label className="phone-label">
                                    Billing Entity <span className="text-danger">*</span>
                                </label>
                                {isEdit ? (
                                    <input
                                        type="text"
                                        className="form-control"
                                        value={showModal?.billing_entity ?? ""}
                                        readOnly
                                    />
                                ) : (
                                    <Controller
                                        name="entity_id"
                                        control={control}
                                        rules={{ required: "Billing entity is required" }}
                                        render={({ field }) => (
                                            <PremiumSelect
                                                value={field.value != null ? String(field.value) : ""}
                                                onChange={(e) => field.onChange(e.target.value)}
                                                options={(billingEntities ?? []).map((be) => ({
                                                    value: String(be.entity_id ?? ""),
                                                    label: String(be.billing_entity ?? ""),
                                                }))}
                                                placeholder={
                                                    billingLoading ? "Loading..." : "Select Billing Entity"
                                                }
                                                searchPlaceholder="Search billing entity..."
                                                hasError={Boolean(errors.entity_id)}
                                            />
                                        )}
                                    />
                                )}
                            </div>
                            {errors.entity_id && (
                                <span className="field-error">
                                    {errors.entity_id.message}
                                </span>
                            )}
                        </div>
                    </div>

                    {/* EMAIL LIST */}
                    <div className="group-email-section">
                        <div className="group-email-section__header">
                            <span className="group-email-section__label">
                                Email Addresses <span className="text-danger">*</span>
                            </span>
                            <span className="group-email-section__count">
                                {fields.length} {fields.length === 1 ? "email" : "emails"}
                            </span>
                        </div>

                        <div className="group-email-list">
                            {fields.map((field, index) => {
                                const fieldError = errors.emails?.[index]?.value;
                                return (
                                    <div className="group-email-row" key={field.id}>
                                        <input
                                            type="hidden"
                                            {...register(`emails.${index}.email_id`)}
                                        />
                                        <div className="group-email-row__field">
                                            <div
                                                className={`group-email-input${fieldError ? " group-email-input--error" : ""}`}
                                            >
                                                <FiMail
                                                    size={15}
                                                    className="group-email-input__icon"
                                                    aria-hidden="true"
                                                />
                                                <input
                                                    type="email"
                                                    className="form-control email-input-no-validation"
                                                    placeholder="name@company.com"
                                                    aria-label={`Email ${index + 1}`}
                                                    aria-invalid={Boolean(fieldError)}
                                                    {...register(`emails.${index}.value`, {
                                                        required: "Email is required",
                                                        pattern: {
                                                            value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                                                            message: "Enter a valid email address",
                                                        },
                                                    })}
                                                />
                                            </div>
                                            {fieldError && (
                                                <span className="field-error group-email-row__error">
                                                    {fieldError.message}
                                                </span>
                                            )}
                                        </div>
                                        {fields.length > 1 && (
                                            <button
                                                type="button"
                                                className="group-email-row__remove"
                                                onClick={() => remove(index)}
                                                title="Remove email"
                                                aria-label={`Remove email ${index + 1}`}
                                            >
                                                <FiTrash2 size={15} />
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        <button
                            type="button"
                            className="group-email-add-btn"
                            onClick={() => append({ value: "", email_id: "" })}
                        >
                            <FiPlus size={15} aria-hidden="true" />
                            Add another email
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );

    const renderFooter = () => (
        <div className="modal-footer">
            <button
                type="button"
                className="btn btn-outline"
                onClick={() => closeModal(null)}
                disabled={isBeingUpdated || (isEdit && isLoadingDetail)}
            >
                Close
            </button>
            <button
                type="submit"
                form="groupEmailForm"
                className="btn btn-primary"
                disabled={isBeingUpdated || (isEdit && isLoadingDetail)}
            >
                {isBeingUpdated ? "Saving..." : "Save"}
            </button>
        </div>
    );

    return (
        <CustomModal
            className="role-modal-sm group-email-modal-dialog"
            dialgName="modal-dialog modal-dialog-centered"
            show={!!showModal}
            closeModal={() => closeModal(null)}
            body={renderBody()}
            footer={renderFooter()}
            header={renderHeader()}
        />
    );
}
