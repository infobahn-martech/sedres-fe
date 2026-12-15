import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { FiLayers, FiPlus, FiTrash2 } from "react-icons/fi";
import DatePickerField from "../../../shared/components/DatePickerField";
import PremiumSelect from "@/components/form/PremiumSelect";
import salesOrderService from "@/services/salesOrderService";
import billingEntityService from "@/services/billingEntityService";
import useAlertReducer from "@/store/AlertReducer";
import { SO_TYPE_OPTIONS } from "@/pages/KanbanBoard/utils/soItemsVerification";

// Inline body of a new (unsaved) sales order panel — same "Order Details" layout as an existing
// sales order. Fields come from sales_order/get_new_sales_order_fields/{call_id} (template-driven:
// type, options, required/disabled per field); Save calls sales_order/create_sales_order.
// Every field is editable, including the prefilled (disabled) system ones. Line items are optional —
// more can be added later with "+ Add Item" on the saved order.

const EMPTY_ITEM = { tariffId: "", quantity: "1", unitPrice: "", remarks: "" };
const SO_TYPE_SELECT_OPTIONS = SO_TYPE_OPTIONS.map((type) => ({ value: type, label: type }));
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isEmptyValue = (value) =>
  value == null || (Array.isArray(value) ? value.length === 0 : String(value).trim() === "");

const initialValueFor = (field) => {
  if (field.field_type === "checkbox") return Array.isArray(field.value) ? field.value : [];
  return field.value == null ? "" : field.value;
};

// System fields first, then template (custom) fields; each group in its row/column order.
const sortFields = (fields) =>
  [...fields].sort(
    (a, b) =>
      (a.field_source === "system" ? 0 : 1) - (b.field_source === "system" ? 0 : 1) ||
      (Number(a.row_no) || 0) - (Number(b.row_no) || 0) ||
      (Number(a.col_no) || 0) - (Number(b.col_no) || 0)
  );

const isCustomerNameField = (field) => field.field_key === "customer_name" || /^customer name$/i.test(field.field_label || "");
const isCustomerCodeField = (field) => field.field_key === "customer_code" || /^customer code$/i.test(field.field_label || "");

// billingentity/entity_detail/{entity_id}: the customer codes of the entity — its own customer_code plus the
// customer_code of every row in any list the response carries. shortcut: response shape unconfirmed, adjust once seen.
const extractCustomerCodes = (row) => {
  const codes = new Set();
  const add = (value) => {
    if (value != null && String(value).trim() !== "") codes.add(String(value).trim());
  };
  add(row?.customer_code);
  Object.values(row || {}).forEach((value) => {
    if (Array.isArray(value)) value.forEach((item) => add(item?.customer_code));
  });
  return [...codes];
};

const getErrorMessage = (err, fallback) =>
  err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;

function NewSalesOrderPanel({ callId, portId, canSelectSoType, defaultSoType, onCancel, onCreated }) {
  const [meta, setMeta] = useState(null); // get_new_sales_order_fields data
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [values, setValues] = useState({});
  const [soType, setSoType] = useState("");
  const [items, setItems] = useState([]);
  const [errors, setErrors] = useState({});
  const [itemCodeOptions, setItemCodeOptions] = useState([]);
  const [isLoadingItemCodes, setIsLoadingItemCodes] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const cancelLoadRef = useRef(null);
  // Customer Name picks a billing entity (billingentity/all_entity); Customer Code lists that entity's codes.
  const [entities, setEntities] = useState([]);
  const [selectedEntityId, setSelectedEntityId] = useState("");
  const [codeOptions, setCodeOptions] = useState([]);
  const [isLoadingCodes, setIsLoadingCodes] = useState(false);
  const codesRequestRef = useRef(0);

  // Resolves to the customer codes of the entity; a newer request makes an older one resolve to null.
  const loadCustomerCodes = useCallback((entityId) => {
    const requestId = ++codesRequestRef.current;
    setCodeOptions([]);
    if (!entityId) {
      setIsLoadingCodes(false);
      return Promise.resolve(null);
    }
    setIsLoadingCodes(true);
    return billingEntityService
      .getEntityDetailById(entityId)
      .then((response) => {
        if (requestId !== codesRequestRef.current) return null;
        const raw = response?.data?.data;
        const codes = extractCustomerCodes(Array.isArray(raw) ? raw[0] : raw);
        setCodeOptions(codes);
        return codes;
      })
      .catch(() => {
        if (requestId === codesRequestRef.current) {
          useAlertReducer.getState().error("Failed to load the customer codes.");
        }
        return null;
      })
      .finally(() => {
        if (requestId === codesRequestRef.current) setIsLoadingCodes(false);
      });
  }, []);

  const loadFields = useCallback(() => {
    cancelLoadRef.current?.();
    let cancelled = false;
    cancelLoadRef.current = () => {
      cancelled = true;
    };
    setIsLoading(true);
    setLoadError("");
    salesOrderService
      .getNewSalesOrderFields(callId)
      .then((response) => {
        if (cancelled) return;
        const body = response?.data;
        if (body?.status !== "success" || !body?.data) {
          throw new Error(body?.message || "Unable to load sales order fields.");
        }
        const data = body.data;
        const fields = Array.isArray(data.fields) ? data.fields : [];
        setMeta({ ...data, fields: sortFields(fields) });
        setValues(Object.fromEntries(fields.map((f) => [f.custom_field_id, initialValueFor(f)])));
        setSoType(data.so_type || (canSelectSoType ? defaultSoType || "" : ""));
        const entityId = data.entity_id != null ? String(data.entity_id) : "";
        setSelectedEntityId(entityId);
        loadCustomerCodes(entityId);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(getErrorMessage(err, "Unable to load sales order fields."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
  }, [callId, canSelectSoType, defaultSoType, loadCustomerCodes]);

  // Loaded once when the panel is added (the panel is removed on Cancel / after Save).
  useEffect(() => {
    loadFields();
    return () => cancelLoadRef.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    billingEntityService
      .getAllEntity()
      .then((response) => {
        const list = response?.data?.data ?? response?.data;
        if (!cancelled) setEntities(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) useAlertReducer.getState().error("Failed to load the customers.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const entitySelectOptions = useMemo(
    () =>
      entities
        .filter((entity) => entity?.entity_id != null)
        .map((entity) => ({ value: String(entity.entity_id), label: entity.billing_entity || String(entity.entity_id) })),
    [entities]
  );

  // Item codes for the call's port — loaded only once the user adds a line item.
  const needsItemCodes = items.length > 0 && Boolean(portId);
  useEffect(() => {
    if (!needsItemCodes || itemCodeOptions.length) return undefined;
    let cancelled = false;
    setIsLoadingItemCodes(true);
    salesOrderService
      .getItemCodes(portId)
      .then((response) => {
        const body = response?.data;
        if (!cancelled) setItemCodeOptions(body?.status === "success" && Array.isArray(body?.data) ? body.data : []);
      })
      .catch(() => {
        if (!cancelled) useAlertReducer.getState().error("Failed to load item codes for the call's port.");
      })
      .finally(() => {
        if (!cancelled) setIsLoadingItemCodes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [needsItemCodes, portId, itemCodeOptions.length]);

  const itemSelectOptions = useMemo(() => {
    const seen = new Set();
    return itemCodeOptions.reduce((acc, o) => {
      if (o?.tariff_id == null || !o?.item_code || seen.has(String(o.tariff_id))) return acc;
      seen.add(String(o.tariff_id));
      acc.push({ value: String(o.tariff_id), label: o.item_code });
      return acc;
    }, []);
  }, [itemCodeOptions]);

  const clearError = (key) =>
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const setFieldValue = (fieldId, value) => {
    setValues((prev) => ({ ...prev, [fieldId]: value }));
    clearError(`field-${fieldId}`);
  };

  // Picking a customer fills Customer Name, clears Customer Code and lists that customer's codes
  // (a single code is picked for the user).
  const handleEntityChange = async (entityId) => {
    const entity = entities.find((item) => String(item.entity_id) === String(entityId));
    setSelectedEntityId(String(entityId));
    (meta?.fields || []).forEach((field) => {
      if (isCustomerNameField(field)) setFieldValue(field.custom_field_id, entity?.billing_entity ?? "");
      if (isCustomerCodeField(field)) setFieldValue(field.custom_field_id, "");
    });
    const codes = await loadCustomerCodes(entityId);
    if (codes?.length === 1) {
      (meta?.fields || []).filter(isCustomerCodeField).forEach((field) => setFieldValue(field.custom_field_id, codes[0]));
    }
  };

  const toggleCheckboxOption = (fieldId, optionValue) => {
    const current = Array.isArray(values[fieldId]) ? values[fieldId] : [];
    setFieldValue(
      fieldId,
      current.includes(optionValue) ? current.filter((v) => v !== optionValue) : [...current, optionValue]
    );
  };

  const updateItem = (index, patch) => {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
    Object.keys(patch).forEach((key) => clearError(`item-${index}-${key}`));
  };

  const removeItem = (index) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => !key.startsWith("item-"))));
  };

  const validate = () => {
    const next = {};
    (meta?.fields || []).forEach((field) => {
      if (field.is_disabled) return;
      const value = values[field.custom_field_id];
      if (field.is_required && isEmptyValue(value)) {
        next[`field-${field.custom_field_id}`] = `${field.field_label} is required`;
      } else if (field.field_type === "email" && !isEmptyValue(value) && !EMAIL_PATTERN.test(String(value).trim())) {
        next[`field-${field.custom_field_id}`] = "Enter a valid email address";
      }
    });
    if (canSelectSoType && !meta?.so_type && !soType) next.soType = "Select a sales order type";
    items.forEach((item, index) => {
      if (!item.tariffId) next[`item-${index}-tariffId`] = "Select an item code";
      if (!(parseFloat(item.quantity) > 0)) next[`item-${index}-quantity`] = "Quantity must be greater than 0";
      if (item.unitPrice !== "" && !(parseFloat(item.unitPrice) >= 0)) {
        next[`item-${index}-unitPrice`] = "Enter a valid price";
      }
    });
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (submittingRef.current || !meta) return;
    if (!validate()) {
      useAlertReducer.getState().error("Please fix the highlighted fields.");
      return;
    }

    const payload = {
      call_id: Number(callId) || callId,
      entity_id: Number(selectedEntityId) || meta.entity_id,
      ...(soType ? { so_type: soType } : {}),
      custom_fields: meta.fields
        // Prefilled (is_disabled) fields are sent only when the user changed them. The customer name / code
        // follow entity_id, so they are not sent.
        .filter(
          (field) =>
            !isCustomerNameField(field) &&
            !isCustomerCodeField(field) &&
            !isEmptyValue(values[field.custom_field_id]) &&
            (!field.is_disabled || values[field.custom_field_id] !== initialValueFor(field))
        )
        .map((field) => {
          const value = values[field.custom_field_id];
          return { custom_field_id: field.custom_field_id, value: typeof value === "string" ? value.trim() : value };
        }),
    };
    if (items.length) {
      payload.sales_order_items = items.map((item) => ({
        tariff_id: Number(item.tariffId) || item.tariffId,
        quantity: parseFloat(item.quantity),
        ...(item.unitPrice !== "" ? { unit_price: parseFloat(item.unitPrice) } : {}),
        ...(item.remarks.trim() ? { remarks: item.remarks.trim() } : {}),
      }));
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const response = await salesOrderService.createSalesOrder(payload);
      const body = response?.data;
      if (body?.status !== "success") throw new Error(body?.message || "Failed to create the sales order.");
      useAlertReducer.getState().success(body?.message || "Sales order created successfully.");
      onCreated?.(body?.data);
    } catch (err) {
      useAlertReducer.getState().error(getErrorMessage(err, "Failed to create the sales order."));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const renderFieldControl = (field) => {
    const id = field.custom_field_id;
    const value = values[id];
    const disabled = isSubmitting;
    const hasError = Boolean(errors[`field-${id}`]);
    const inputClass = "so-header-input";
    const options = Array.isArray(field.options) ? field.options : [];

    if (isCustomerNameField(field)) {
      return (
        <PremiumSelect
          className="so-header-premium-select"
          value={selectedEntityId}
          onChange={(e) => handleEntityChange(e.target.value)}
          options={entitySelectOptions}
          placeholder={entities.length ? "Select customer..." : "Loading customers..."}
          searchPlaceholder="Search customer..."
          disabled={disabled}
          hasError={hasError}
        />
      );
    }
    if (isCustomerCodeField(field)) {
      // A code already on the field (the call's own) stays selectable even if the list does not carry it.
      const codeSelectOptions = [...new Set([...(value ? [String(value)] : []), ...codeOptions])].map((code) => ({
        value: code,
        label: code,
      }));
      return (
        <PremiumSelect
          className="so-header-premium-select"
          value={value ?? ""}
          onChange={(e) => setFieldValue(id, e.target.value)}
          options={codeSelectOptions}
          placeholder={isLoadingCodes ? "Loading customer codes..." : "Select customer code..."}
          searchPlaceholder="Search customer code..."
          disabled={disabled || isLoadingCodes}
          hasError={hasError}
        />
      );
    }

    switch (field.field_type) {
      case "select":
        return (
          <PremiumSelect
            className="so-header-premium-select"
            value={value ?? ""}
            onChange={(e) => setFieldValue(id, e.target.value)}
            options={options.map((o) => ({ value: o.option_value, label: o.option_label }))}
            placeholder={field.placeholder || "—"}
            disabled={disabled}
            hasError={hasError}
          />
        );
      case "checkbox":
        return (
          <div className="so-new-so-checks" role="group" aria-label={field.field_label}>
            {options.map((o) => (
              <label key={o.option_value} className="so-new-so-check">
                <input
                  type="checkbox"
                  checked={Array.isArray(value) && value.includes(o.option_value)}
                  onChange={() => toggleCheckboxOption(id, o.option_value)}
                  disabled={disabled}
                />
                {o.option_label}
              </label>
            ))}
          </div>
        );
      case "date":
        return (
          <DatePickerField
            dateValue={value || ""}
            onDateChange={(e) => setFieldValue(id, e.target.value)}
            dateFieldName={`new_so_${field.field_key || id}`}
            disabled={disabled}
            className={inputClass}
          />
        );
      default: {
        const type = ["email", "number"].includes(field.field_type) ? field.field_type : "text";
        return (
          <input
            type={type}
            className={inputClass}
            value={value ?? ""}
            placeholder={field.placeholder || `Enter ${field.field_label}...`}
            onChange={(e) => setFieldValue(id, e.target.value)}
            disabled={disabled}
          />
        );
      }
    }
  };

  const renderField = (field) => {
    const errorKey = `field-${field.custom_field_id}`;
    return (
      <div
        key={field.custom_field_id}
        className={`so-header-field${field.field_type === "checkbox" ? " so-new-so-field--wide" : ""}${
          errors[errorKey] ? " so-new-so-field--error" : ""
        }`}
      >
        <label className="so-header-label">
          {field.field_label}
          {Boolean(field.is_required) && !field.is_disabled && (
            <>
              {" "}
              <span className="so-required">*</span>
            </>
          )}
        </label>
        {renderFieldControl(field)}
        {errors[errorKey] && <span className="so-new-so-error">{errors[errorKey]}</span>}
      </div>
    );
  };

  if (isLoading) {
    return <div className="so-new-so-state">Loading sales order fields…</div>;
  }

  if (loadError) {
    return (
      <div className="so-new-so-state is-error">
        <p>{loadError}</p>
        <div className="so-new-so-actions so-new-so-actions--center">
          <button type="button" className="sales-order-add-form-cancel" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="sales-order-add-form-save" onClick={loadFields}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const showSoTypeSelect = canSelectSoType && !meta?.so_type;

  return (
    <div className="so-main-layout so-new-so">
      <div className="so-left-panel">
        <div className="so-left-panel-title">Order Details</div>
        <div className="so-left-field-list">
          {showSoTypeSelect && (
            <div className={`so-header-field${errors.soType ? " so-new-so-field--error" : ""}`}>
              <label className="so-header-label">
                Sales Order Type <span className="so-required">*</span>
              </label>
              <PremiumSelect
                className="so-header-premium-select"
                value={soType}
                onChange={(e) => {
                  setSoType(e.target.value);
                  clearError("soType");
                }}
                options={SO_TYPE_SELECT_OPTIONS}
                placeholder="Select type..."
                disabled={isSubmitting}
                hasError={Boolean(errors.soType)}
              />
              {errors.soType && <span className="so-new-so-error">{errors.soType}</span>}
            </div>
          )}
          {meta.fields.map(renderField)}
        </div>
      </div>

      <div className="so-left-panel so-new-so-items-panel">
        <div className="so-new-so-items-head">
          <div className="so-new-so-items-title">
            Line Items
            {items.length > 0 ? (
              <span className="so-new-so-items-count">{items.length}</span>
            ) : (
              <span className="so-new-so-optional">Optional</span>
            )}
          </div>
          <button
            type="button"
            className="so-new-so-add-item"
            onClick={() => setItems((prev) => [...prev, { ...EMPTY_ITEM }])}
            disabled={isSubmitting || !portId}
            title={portId ? undefined : "The call has no port, so item codes can't be loaded."}
          >
            <FiPlus aria-hidden="true" /> Add Line Item
          </button>
        </div>

        {items.length === 0 ? (
          <div className="so-new-so-empty">
            <span className="so-new-so-empty-icon" aria-hidden="true">
              <FiLayers />
            </span>
            <div className="so-new-so-empty-text">
              <p className="so-new-so-empty-title">No line items yet</p>
              <p className="so-new-so-empty-hint">
                {portId
                  ? "Add them now, or later with “+ Add Item” once the order is saved."
                  : "Line items can be added once the call has a port."}
              </p>
            </div>
          </div>
        ) : (
          <div className="so-new-so-items">
            <div className="so-new-so-item-row so-new-so-item-head" aria-hidden="true">
              <span>
                Item Code <span className="so-required">*</span>
              </span>
              <span>
                Quantity <span className="so-required">*</span>
              </span>
              <span>Unit Price</span>
              <span>Remarks</span>
              <span />
            </div>
            {items.map((item, index) => (
              <div key={index} className="so-new-so-item-row">
                <div>
                  <PremiumSelect
                    className="so-header-premium-select"
                    value={item.tariffId}
                    onChange={(e) => updateItem(index, { tariffId: e.target.value })}
                    options={itemSelectOptions}
                    placeholder={isLoadingItemCodes ? "Loading item codes..." : "Select item code..."}
                    searchPlaceholder="Search item code..."
                    disabled={isSubmitting || isLoadingItemCodes}
                    hasError={Boolean(errors[`item-${index}-tariffId`])}
                    aria-label="Item code"
                  />
                  {errors[`item-${index}-tariffId`] && (
                    <span className="so-new-so-error">{errors[`item-${index}-tariffId`]}</span>
                  )}
                </div>
                <div>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="so-header-input so-new-so-item-input"
                    value={item.quantity}
                    onChange={(e) => updateItem(index, { quantity: e.target.value })}
                    disabled={isSubmitting}
                    aria-label="Quantity"
                  />
                  {errors[`item-${index}-quantity`] && (
                    <span className="so-new-so-error">{errors[`item-${index}-quantity`]}</span>
                  )}
                </div>
                <div>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="so-header-input so-new-so-item-input"
                    value={item.unitPrice}
                    placeholder="Default price"
                    onChange={(e) => updateItem(index, { unitPrice: e.target.value })}
                    disabled={isSubmitting}
                    aria-label="Unit price"
                  />
                  {errors[`item-${index}-unitPrice`] && (
                    <span className="so-new-so-error">{errors[`item-${index}-unitPrice`]}</span>
                  )}
                </div>
                <input
                  type="text"
                  className="so-header-input so-new-so-item-input"
                  value={item.remarks}
                  placeholder="Add remarks..."
                  onChange={(e) => updateItem(index, { remarks: e.target.value })}
                  disabled={isSubmitting}
                  aria-label="Remarks"
                />
                <button
                  type="button"
                  className="so-new-so-remove-item"
                  onClick={() => removeItem(index)}
                  disabled={isSubmitting}
                  aria-label="Remove line item"
                >
                  <FiTrash2 />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="so-new-so-actions so-new-so-footer">
        <span className="so-new-so-footer-hint">
          Fields marked <span className="so-required">*</span> are required
        </span>
        <button type="button" className="sales-order-add-form-cancel" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </button>
        <button type="button" className="sales-order-add-form-save" onClick={handleSave} disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : "Save Sales Order"}
        </button>
      </div>
    </div>
  );
}

NewSalesOrderPanel.propTypes = {
  callId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  portId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  canSelectSoType: PropTypes.bool,
  defaultSoType: PropTypes.string,
  onCancel: PropTypes.func.isRequired,
  onCreated: PropTypes.func,
};

export default NewSalesOrderPanel;
