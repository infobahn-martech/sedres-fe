import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useFieldArray, useWatch, Controller, get } from "react-hook-form";
import searchIcon from "../../../assets/images/search-normal.svg";
import deleteIcon from "../../../assets/images/delete.svg";
import PremiumSelect from "../../../components/form/PremiumSelect";
import CustomModal from "../../../components/CustomModal";
import useCustomerPricingInfobhanReducer from "../../../store/CustomerPricingInfobhanReducer";
import useBillingEntityReducer from "../../../store/BillingEntityReducer";
import usePortReducer from "../../../store/PortReducer";
import "../../../design/scss/prospect-modal.scss";
import "../../../design/scss/modal-designs.scss";
import "../../../design/scss/form-designs.scss";
import "../../../design/scss/customer-pricing-infobhan-modal.scss";

export function AddEditCustomerPricingInfobhan({ showModal, closeModal, onSuccess }) {
    const {
        serviceCodes,
        isLoadingServiceCodes,
        getAllServiceCodes,
        isSaving,
        savePricing,
        isUpdating,
        updatePricing,
    } = useCustomerPricingInfobhanReducer((state) => state);

    const {
        billingEntities,
        isLoading: billingLoading,
        getBillingEntities,
    } = useBillingEntityReducer((state) => state);

    const { ports, getPorts, isLoading: isLoadingPorts } = usePortReducer((s) => s);

    const isEdit = !!(showModal && typeof showModal === "object" && showModal.tariff_id != null);
    const isSubmitting = isEdit ? isUpdating : isSaving;

    useEffect(() => {
        getAllServiceCodes();
        getBillingEntities({ params: { page: 1, limit: 1000 } });
        getPorts({ params: { limit: 1000 } });
    }, []);

    const {
        register,
        control,
        handleSubmit,
        setValue,
        getValues,
        trigger,
        formState: { errors },
    } = useForm({
        defaultValues: isEdit
            ? {
                service_code_id: showModal.service_code_id != null ? String(showModal.service_code_id) : "",
                port_id: showModal.port_id != null ? String(showModal.port_id) : "",
                item_code: showModal.item_code ?? "",
                item_name: showModal.item_name ?? "",
                default_price: showModal.default_price != null ? String(showModal.default_price) : "",
                entities: [],
            }
            : {
                item_code: "",
                item_name: "",
                ports: [],
                same_for_all: false,
                entities: [],
            },
    });

    const { fields, replace } = useFieldArray({
        control,
        name: "entities",
    });

    const {
        fields: portFields,
        append: appendPort,
        remove: removePort,
        replace: replacePorts,
    } = useFieldArray({ control, name: "ports" });

    const watchedPorts = useWatch({ control, name: "ports" });
    const sameForAll = useWatch({ control, name: "same_for_all" });

    const [clientSearch, setClientSearch] = useState("");
    const [activePortIndex, setActivePortIndex] = useState(0);

    // Client price grid is bound to the top-level entities (edit, or "same for all"),
    // otherwise to the entities of the active port tab.
    const entitiesPrefix =
        isEdit || sameForAll ? "entities" : `ports.${activePortIndex}.entities`;

    const visibleEntityRows = (billingEntities ?? [])
        .map((be, index) => ({ be, index }))
        .filter(({ be }) => {
            const term = clientSearch.trim().toLowerCase();
            if (!term) return true;
            return (
                (be.billing_entity ?? "").toLowerCase().includes(term) ||
                (be.customer_code ?? "").toLowerCase().includes(term)
            );
        });

    const emptyPort = () => ({
        port_id: "",
        service_code_id: "",
        default_price: "",
        entities: (billingEntities ?? []).map(() => ({
            custom_price: "",
            default_line_item: false,
        })),
    });

    const clientTariffMap = useMemo(() => {
        const map = new Map();
        const rawEntities = showModal?.entities ?? showModal?.client_tariffs ?? [];
        rawEntities.forEach((ct) => {
            const key = ct.entity_id ?? ct.billing_entity_id;
            if (key != null) map.set(String(key), ct);
        });
        return map;
    }, [showModal]);

    const hasInitializedEntities = useRef(false);
    useEffect(() => {
        if (hasInitializedEntities.current) return;
        if (!billingEntities || billingEntities.length === 0) return;
        replace(
            billingEntities.map((be) => {
                const matchedTariff = clientTariffMap.get(String(be.entity_id));
                const matchedPrice = matchedTariff?.custom_price ?? matchedTariff?.price;
                const matchedDefaultLineItem =
                    matchedTariff?.default_line_item === 1 ||
                    matchedTariff?.default_line_item === "1" ||
                    matchedTariff?.default_line_item === true;
                return {
                    entity_id: be.entity_id,
                    billing_entity: be.billing_entity,
                    customer_code: be.customer_code,
                    custom_price: matchedPrice != null ? String(matchedPrice) : "",
                    default_line_item: matchedDefaultLineItem,
                    client_tariff_id: matchedTariff?.client_tariff_id ?? null,
                };
            })
        );
        if (!isEdit) {
            replacePorts([
                {
                    port_id: "",
                    service_code_id: "",
                    default_price: "",
                    entities: billingEntities.map(() => ({ custom_price: "", default_line_item: false })),
                },
            ]);
        }
        hasInitializedEntities.current = true;
    }, [billingEntities, replace, replacePorts, clientTariffMap, isEdit]);

    const toServiceCodeOption = (s) => {
        const id = s.id ?? s.service_code_id;
        return {
            value: id != null ? String(id) : "",
            label: `${s.service_code ?? ""} - ${s.service_name ?? ""}`,
        };
    };

    const serviceCodeOptions = (serviceCodes ?? []).map(toServiceCodeOption);

    // A port only offers its own service codes. Codes with no port info are listed for every port.
    const serviceCodeOptionsForPort = (portId) =>
        !portId
            ? []
            : (serviceCodes ?? [])
                .filter((s) => {
                    const linked = [s.port_id, ...(Array.isArray(s.port_ids) ? s.port_ids : [])]
                        .filter((v) => v != null)
                        .map(String);
                    return linked.length === 0 || linked.includes(String(portId));
                })
                .map(toServiceCodeOption);

    const portLabel = (portId) =>
        portOptions.find((o) => o.value === String(portId))?.label ?? "";
    const serviceCodeLabel = (id) =>
        serviceCodeOptions.find((o) => o.value === String(id))?.label ?? "";

    // Re-check rows already showing a duplicate error, so fixing one row clears the other.
    const revalidateDuplicateRows = () =>
        trigger(
            portFields
                .map((_, j) => `ports.${j}.service_code_id`)
                .filter((_, j) => errors.ports?.[j]?.service_code_id)
        );

    const handleAddPort = () => {
        appendPort(emptyPort());
        setActivePortIndex(portFields.length);
    };

    const handleRemovePort = (index) => {
        removePort(index);
        setActivePortIndex((cur) => {
            if (index < cur) return cur - 1;
            return Math.min(cur, portFields.length - 2);
        });
    };

    const portOptions = (ports ?? []).map((p) => ({
        value: String(p.port_id ?? ""),
        label: String(p.port_name ?? p.port ?? p.port_id ?? ""),
    }));

    const onSubmit = (data) => {
        if (isEdit) {
            const payload = {
                tariff_id: Number(showModal.tariff_id),
                port_id: Number(data.port_id),
                default_price: Number(data.default_price),
                item_name: data.item_name.trim(),
                entities: (data.entities ?? []).map((e, i) => ({
                    entity_id: Number(billingEntities[i].entity_id),
                    custom_price:
                        e.custom_price === "" || e.custom_price == null
                            ? null
                            : Number(e.custom_price),
                })),
            };
            updatePricing({
                payload,
                cb: () => {
                    closeModal(null);
                    onSuccess?.();
                },
            });
            return;
        }

        const today = new Date().toISOString().slice(0, 10);
        const hasValue = (e) =>
            (e.custom_price !== "" && e.custom_price != null) || e.default_line_item;
        // Only rows the user filled in; blank rows carry no pricing.
        const pickEntities = (rows) =>
            (rows ?? [])
                .map((e, i) => ({ e, i }))
                .filter(({ e }) => hasValue(e))
                .map(({ e, i }) => ({
                    entity_id: Number(billingEntities[i].entity_id),
                    custom_price:
                        e.custom_price === "" || e.custom_price == null
                            ? null
                            : Number(e.custom_price),
                    default_line_item: e.default_line_item ? 1 : 0,
                    client_tariff_id: null,
                    custom_description: null,
                    effective_from: today,
                    effective_to: null,
                    is_active: 1,
                }));
        const payload = {
            item_code: data.item_code.trim(),
            item_name: data.item_name.trim(),
            default_line_item: 0,
            is_mandatory: 0,
            ...(data.same_for_all ? { entities: pickEntities(data.entities) } : {}),
            ports: (data.ports ?? []).map((p) => ({
                service_code_id: Number(p.service_code_id),
                port_id: Number(p.port_id),
                default_price: Number(p.default_price),
                tariff_id: null,
                ...(data.same_for_all ? {} : { entities: pickEntities(p.entities) }),
            })),
        };
        savePricing({
            payload,
            cb: () => {
                closeModal(null);
                onSuccess?.();
            },
        });
    };

    const renderHeader = () => (
        <>
            <h1 className="modal-title">{isEdit ? "Edit Customer Pricing" : "Add Customer Pricing"}</h1>
            <p className="cpi-modal-subtitle">Configure service pricing and client-specific rates</p>
        </>
    );

    const renderBody = () => (
        <div className="modal-body">
            <div className="lead-form">
                <form id="customerPricingInfobhanForm" onSubmit={handleSubmit(onSubmit)}>

                    {/* Service Details */}
                    <div className="cpi-section cpi-section--service-details">
                        <div className="cpi-section-header">
                            <h6 className="cpi-section-title">Service Details</h6>
                        </div>
                        <div className="cf-field-grid-2">

                            <div className="cpi-field">
                                <div className="form-field">
                                    <div className="form-floating desig-inp">
                                        <input
                                            className="form-control"
                                            placeholder="Item Code"
                                            disabled={isEdit}
                                            {...register("item_code", { required: "Item Code is required" })}
                                        />
                                        <label>Item Code <span className="text-danger">*</span></label>
                                    </div>
                                    {errors.item_code && (
                                        <span className="field-error">{errors.item_code.message}</span>
                                    )}
                                </div>
                            </div>

                            <div className="cpi-field">
                                <div className="form-field">
                                    <div className="form-floating desig-inp">
                                        <input
                                            className="form-control"
                                            placeholder="Item Name"
                                            {...register("item_name", { required: "Item Name is required" })}
                                        />
                                        <label>Item Name <span className="text-danger">*</span></label>
                                    </div>
                                    {errors.item_name && (
                                        <span className="field-error">{errors.item_name.message}</span>
                                    )}
                                </div>
                            </div>

                            {isEdit && (
                                <>
                            <div className="cpi-field">
                                <div className="form-field">
                                    <div className="phone-wrapper">
                                        <label className="phone-label">
                                            Service Code <span className="text-danger">*</span>
                                        </label>
                                        <Controller
                                            name="service_code_id"
                                            control={control}
                                            rules={{ required: "Service Code is required" }}
                                            render={({ field }) => (
                                                <PremiumSelect
                                                    value={field.value != null ? String(field.value) : ""}
                                                    onChange={(e) => field.onChange(e.target.value)}
                                                    options={serviceCodeOptions}
                                                    placeholder={
                                                        isLoadingServiceCodes ? "Loading..." : "Select Service Code"
                                                    }
                                                    searchPlaceholder="Search service code..."
                                                    hasError={Boolean(errors.service_code_id)}
                                                    disabled={isEdit}
                                                />
                                            )}
                                        />
                                    </div>
                                    {errors.service_code_id && (
                                        <span className="field-error">
                                            {errors.service_code_id.message}
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="cpi-field">
                                <div className="form-field">
                                    <div className="phone-wrapper">
                                        <label className="phone-label">
                                            Port <span className="text-danger">*</span>
                                        </label>
                                        <Controller
                                            name="port_id"
                                            control={control}
                                            rules={{ required: "Port is required" }}
                                            render={({ field }) => (
                                                <PremiumSelect
                                                    value={field.value != null ? String(field.value) : ""}
                                                    onChange={(e) => field.onChange(e.target.value)}
                                                    options={portOptions}
                                                    placeholder={isLoadingPorts ? "Loading..." : "Select Port"}
                                                    searchPlaceholder="Search port..."
                                                    hasError={Boolean(errors.port_id)}
                                                />
                                            )}
                                        />
                                    </div>
                                    {errors.port_id && (
                                        <span className="field-error">{errors.port_id.message}</span>
                                    )}
                                </div>
                            </div>

                            <div className="cpi-field">
                                <div className="form-field">
                                    <div className="form-floating desig-inp">
                                        <input
                                            type="number"
                                            step="0.01"
                                            className="form-control"
                                            placeholder="Default Price"
                                            {...register("default_price", {
                                                required: "Default Price is required",
                                                validate: (v) =>
                                                    (v !== "" && !isNaN(Number(v))) || "Default Price must be numeric",
                                            })}
                                        />
                                        <label>Default Price <span className="text-danger">*</span></label>
                                    </div>
                                    {errors.default_price && (
                                        <span className="field-error">{errors.default_price.message}</span>
                                    )}
                                </div>
                            </div>

                                </>
                            )}

                        </div>
                    </div>

                    {/* Port Pricing */}
                    {!isEdit && (
                        <div className="cpi-section cpi-section--ports">
                            <div className="cpi-section-header cpi-section-header--with-search">
                                <h6 className="cpi-section-title">Port Pricing</h6>
                                <button type="button" className="btn btn-outline cpi-btn-outline cpi-add-port-btn" onClick={handleAddPort}>
                                    + Add Port
                                </button>
                            </div>
                            <table className="cpi-port-table">
                                <thead>
                                    <tr>
                                        <th>Port <span className="text-danger">*</span></th>
                                        <th>Service Code <span className="text-danger">*</span></th>
                                        <th>Default Price <span className="text-danger">*</span></th>
                                        <th className="cpi-th-action" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {portFields.map((pf, i) => (
                                        <tr key={pf.id}>
                                            <td>
                                                <Controller
                                                    name={`ports.${i}.port_id`}
                                                    control={control}
                                                    rules={{ required: "Port is required" }}
                                                    render={({ field }) => (
                                                        <PremiumSelect
                                                            value={field.value != null ? String(field.value) : ""}
                                                            onChange={(e) => {
                                                                field.onChange(e.target.value);
                                                                setValue(`ports.${i}.service_code_id`, "");
                                                                revalidateDuplicateRows();
                                                            }}
                                                            options={portOptions}
                                                            placeholder={isLoadingPorts ? "Loading..." : "Select Port"}
                                                            searchPlaceholder="Search port..."
                                                            hasError={Boolean(errors.ports?.[i]?.port_id)}
                                                        />
                                                    )}
                                                />
                                                {errors.ports?.[i]?.port_id && (
                                                    <span className="field-error">{errors.ports[i].port_id.message}</span>
                                                )}
                                            </td>
                                            <td>
                                                <Controller
                                                    name={`ports.${i}.service_code_id`}
                                                    control={control}
                                                    rules={{
                                                        required: "Service Code is required",
                                                        validate: (v) => {
                                                            const rows = getValues("ports") ?? [];
                                                            const portId = rows[i]?.port_id;
                                                            const duplicate = rows.some(
                                                                (r, j) =>
                                                                    j !== i &&
                                                                    String(r.port_id) === String(portId) &&
                                                                    String(r.service_code_id) === String(v)
                                                            );
                                                            return !duplicate || "This port and service code is already added";
                                                        },
                                                    }}
                                                    render={({ field }) => (
                                                        <PremiumSelect
                                                            value={field.value != null ? String(field.value) : ""}
                                                            onChange={(e) => {
                                                                field.onChange(e.target.value);
                                                                revalidateDuplicateRows();
                                                            }}
                                                            options={serviceCodeOptionsForPort(watchedPorts?.[i]?.port_id)}
                                                            placeholder={
                                                                isLoadingServiceCodes
                                                                    ? "Loading..."
                                                                    : watchedPorts?.[i]?.port_id
                                                                        ? "Select Service Code"
                                                                        : "Select Port first"
                                                            }
                                                            searchPlaceholder="Search service code..."
                                                            hasError={Boolean(errors.ports?.[i]?.service_code_id)}
                                                            disabled={!watchedPorts?.[i]?.port_id}
                                                        />
                                                    )}
                                                />
                                                {errors.ports?.[i]?.service_code_id && (
                                                    <span className="field-error">{errors.ports[i].service_code_id.message}</span>
                                                )}
                                            </td>
                                            <td>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    className="form-control cpi-port-price"
                                                    {...register(`ports.${i}.default_price`, {
                                                        required: "Default Price is required",
                                                        validate: (v) =>
                                                            (v !== "" && !isNaN(Number(v))) || "Default Price must be numeric",
                                                    })}
                                                />
                                                {errors.ports?.[i]?.default_price && (
                                                    <span className="field-error">{errors.ports[i].default_price.message}</span>
                                                )}
                                            </td>
                                            <td className="cpi-td-action">
                                                <button
                                                    type="button"
                                                    className="btn cpi-icon-btn"
                                                    onClick={() => handleRemovePort(i)}
                                                    disabled={portFields.length === 1}
                                                    aria-label="Remove port"
                                                >
                                                    <img src={deleteIcon} alt="delete" />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Client Price */}
                    <div className="cpi-section cpi-section--table">
                        <div className="cpi-section-header cpi-section-header--with-search">
                            <div>
                                <h6 className="cpi-section-title">Client Price</h6>
                                <p className="cpi-section-helper">Set custom pricing per billing entity</p>
                            </div>
                            <div className="cpi-client-search search-group">
                                <div className="input-group">
                                    <span className="input-group-text">
                                        <img src={searchIcon} alt="search" />
                                    </span>
                                    <input
                                        type="text"
                                        className="form-control"
                                        placeholder="Search..."
                                        autoComplete="off"
                                        value={clientSearch}
                                        onChange={(e) => setClientSearch(e.target.value)}
                                    />
                                </div>
                            </div>
                        </div>
                        {!isEdit && (
                            <div className="cpi-client-controls">
                                <label className="cpi-same-all">
                                    <input type="checkbox" className="form-check-input" {...register("same_for_all")} />
                                    <span>Same client prices for all ports</span>
                                </label>
                                {!sameForAll && (
                                    <div className="cpi-port-tabs">
                                        {portFields.map((pf, i) => (
                                            <button
                                                key={pf.id}
                                                type="button"
                                                className={`cpi-port-tab ${i === activePortIndex ? "active" : ""}`}
                                                onClick={() => setActivePortIndex(i)}
                                            >
                                                {portLabel(watchedPorts?.[i]?.port_id) || `Port ${i + 1}`}
                                                {watchedPorts?.[i]?.service_code_id
                                                    ? ` - ${serviceCodeLabel(watchedPorts[i].service_code_id).split(" - ")[0]}`
                                                    : ""}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                        {billingLoading ? (
                            <div className="cpi-loading-state">Loading billing entities...</div>
                        ) : fields.length === 0 ? (
                            <div className="cpi-empty-state">No billing entities found</div>
                        ) : (
                            <div className="cpi-table-wrapper">
                                <table className="cpi-client-table">
                                    <thead>
                                        <tr>
                                            <th className="cpi-th-entity">Billing Entity</th>
                                            <th className="cpi-th-price">Custom Price</th>
                                            <th className="cpi-th-checkbox">Default Line Item</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {visibleEntityRows.length === 0 ? (
                                            <tr>
                                                <td colSpan={3} className="cpi-empty-state cpi-empty-state--row">
                                                    No matching billing entities
                                                </td>
                                            </tr>
                                        ) : (
                                            visibleEntityRows.map(({ be, index }) => (
                                                <tr key={`${entitiesPrefix}-${be.entity_id}`}>
                                                    <td className="cpi-td-entity">
                                                        <div className="cpi-entity-name">{be.billing_entity}</div>
                                                        <span className="cpi-badge">{be.customer_code}</span>
                                                    </td>
                                                    <td className="cpi-td-price">
                                                        <input
                                                            type="text"
                                                            inputMode="decimal"
                                                            className="form-control form-control-sm cpi-price-input"
                                                            {...register(`${entitiesPrefix}.${index}.custom_price`, {
                                                                validate: (v) =>
                                                                    v === "" ||
                                                                    v == null ||
                                                                    !isNaN(Number(v)) ||
                                                                    "Must be numeric",
                                                            })}
                                                        />
                                                        {get(errors, `${entitiesPrefix}.${index}.custom_price`) && (
                                                            <span className="error text-danger d-block">
                                                                {get(errors, `${entitiesPrefix}.${index}.custom_price`).message}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="cpi-td-checkbox">
                                                        <input
                                                            type="checkbox"
                                                            className="form-check-input"
                                                            {...register(`${entitiesPrefix}.${index}.default_line_item`)}
                                                        />
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                </form>

            </div>
        </div>
    );

    const renderFooter = () => (
        <div className="modal-footer">
            <button
                type="button"
                className="btn btn-outline cpi-btn-outline"
                onClick={closeModal}
                disabled={isSubmitting}
            >
                Close
            </button>
            <button
                type="submit"
                form="customerPricingInfobhanForm"
                className="btn btn-primary cpi-btn-primary"
                disabled={isSubmitting}
            >
                {isEdit
                    ? (isSubmitting ? "Updating..." : "Update")
                    : (isSubmitting ? "Saving..." : "Save")}
            </button>
        </div>
    );

    return (
        <CustomModal
            className="customer-pricing-infobhan-modal"
            dialgName="modal-dialog modal-dialog-centered modal-lg"
            show={!!showModal}
            closeModal={() => closeModal(null)}
            body={renderBody()}
            footer={renderFooter()}
            header={renderHeader()}
        />
    );
}
