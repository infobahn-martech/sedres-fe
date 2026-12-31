import Gateway from "../gateway/gateway";

/**
 * @param {string|number} callId
 * @param {"Marine"|"Husbandry"} [soType] - sent as `so_type` when provided
 * @param {{ cardId?: string|number, salesOrderId?: string|number }} [opts] - card scoping for split cards
 */
const getSoItemsByCall = (callId, soType, opts = {}) => {
  const params = {};
  if (soType) params.so_type = soType;
  if (opts.cardId) params.card_id = opts.cardId;
  if (opts.salesOrderId) params.sales_order_id = opts.salesOrderId;
  return Gateway.get(
    `sales_order/get_so_items_by_call/${encodeURIComponent(String(callId))}`,
    Object.keys(params).length ? { params } : undefined
  );
};

/**
 * @param {Array<number>} soItemIds
 */
const generateWorkOrder = (soItemIds) =>
  Gateway.post("sales_order/generate_work_order", { so_item_ids: soItemIds });

/**
 * @param {string|number} woId
 */
const getWorkOrder = (woId) =>
  Gateway.get(`sales_order/get_work_order/${encodeURIComponent(String(woId))}`);

/**
 * @param {string|number} woId
 */
const getWorkOrderPdf = (woId) =>
  Gateway.get(`sales_order/get_work_order_pdf/${encodeURIComponent(String(woId))}`);

/**
 * @param {object} payload
 * @param {Array<number>} payload.so_item_ids
 * @param {string|number} [payload.vendor_id]
 * @param {string} [payload.vendor_ref_no]
 * @param {string} [payload.contact_person]
 * @param {string} [payload.branch]
 * @param {string} [payload.currency]
 * @param {string} [payload.delivery_date]
 * @param {string} [payload.document_date]
 * @param {number} [payload.discount_percentage]
 * @param {number} [payload.rounding]
 * @param {string} [payload.remarks]
 */
const generatePO = (payload) => Gateway.post("sales_order/generate_po", payload);

/**
 * @param {object} payload
 * @param {string|number} payload.purchase_order_id
 * @param {number} payload.amount
 * @param {string} [payload.document_date]
 * @param {string} [payload.due_date]
 * @param {number} [payload.discount_percentage]
 * @param {number} [payload.rounding] - 1 to enable rounding, 0 to disable
 * @param {string} [payload.remarks]
 */
const generateGRN = (payload) => Gateway.post("sales_order/generate_grn", payload);

/**
 * @param {FormData} formData - purchase_order_id, invoice_number, invoice_amount, invoice_date, file
 */
const uploadInvoice = (formData) => Gateway.post("sales_order/upload_invoice", formData);

/**
 * @param {string|number} portId
 */
const getItemCodes = (portId) =>
  Gateway.get(`sales_order/get_item_codes/${encodeURIComponent(String(portId))}`);

/**
 * Item codes with their description, e.g. { tariff_id: 14, item_code: "OFM0014 - Obtaining permission ..." }.
 */
const getItemWithItemCode = () => Gateway.get("sales_order/get_item_with_item_code");

/**
 * @param {string|number} tariffId
 * @param {string|number} entityId
 */
const getItemDetails = (tariffId, entityId) =>
  Gateway.get("sales_order/get_item_details", { params: { tariff_id: tariffId, entity_id: entityId } });

/**
 * @param {FormData} formData - multipart/form-data: call_id, tariff_id, quantity,
 *   documents[] (File, repeatable), vendor_id, discount_percentage
 */
const saveSalesOrderItem = (formData) => Gateway.post("sales_order/save_sales_order_item", formData);

/**
 * @param {object} payload
 * @param {string|number} payload.so_item_id
 * @param {number} payload.quantity
 * @param {number} payload.discount_percentage
 * @param {number} payload.tax_percentage
 * @param {string|number} [payload.vendor_id]
 * @param {number} [payload.unit_price] - only for lines that were priced 0
 */
const updateSalesOrderItemAmount = (payload) => Gateway.post("sales_order/update_sales_order_item_amount", payload);

/**
 * @param {FormData} formData - so_item_id, documents[] (one or more files)
 */
const addSoItemDocument = (formData) => Gateway.post("sales_order/add_so_item_document", formData);

/**
 * @param {object} payload
 * @param {number} payload.subtotal
 * @param {number} payload.discount_percentage
 * @param {number} payload.rounding - 1 to enable rounding, 0 to disable
 */
const calculateTotals = (payload) => Gateway.post("sales_order/calculate_totals", payload);

/**
 * @param {Array<number>} soItemIds
 */
const getPO = (soItemIds) => Gateway.post("sales_order/get_po", { so_item_ids: soItemIds });

/**
 * @param {string|number} purchaseOrderId
 */
const getPurchaseOrder = (purchaseOrderId) =>
  Gateway.get(`sales_order/get_purchase_order/${encodeURIComponent(String(purchaseOrderId))}`);

/**
 * @param {string|number} purchaseOrderId
 */
const getGrnByPO = (purchaseOrderId) =>
  Gateway.get(`sales_order/get_grn_by_po/${encodeURIComponent(String(purchaseOrderId))}`);

/**
 * @param {object} payload
 * @param {string|number} payload.sales_order_id
 * @param {string} [payload.delivery_date]
 * @param {string} [payload.document_date]
 * @param {number} [payload.discount_percentage]
 * @param {number} [payload.total_discount]
 * @param {object} [payload.fields] - other editable SO fields, e.g. { po_number, project_name }
 */
const updateSalesOrder = (payload) => Gateway.post("sales_order/update_sales_order", payload);

/**
 * Default line items suggested for a billing entity / port / call type (sent as query params).
 * @param {{ entity_id: string|number, port_id: string|number, call_type_id: string|number }} params
 * @returns {Promise<{ data: { status: string, data: { call_id: number, sales_order_id: number,
 *   sales_order_no: string, entity_id: number, port_id: number, call_type_id: number, currency: string,
 *   conversion_rate: number, items: Array<{ tariff_id: number, so_item_id: number|null, item_code: string,
 *   item_name: string, unit_price: number, tax_percentage: number, total_price: number }>,
 *   totals: { subtotal: number, total_tax: number, grand_total: number } } } }>}
 * so_item_id is null for an item that is not on the sales order yet.
 */
const getDefaultLineItems = ({ entity_id, port_id, call_type_id }) =>
  Gateway.get("sales_order/get_default_line_items", { params: { entity_id, port_id, call_type_id } });

/**
 * Adds a tariff item to the call's sales order.
 * @param {{ call_id: string|number, tariff_id: string|number }} payload
 */
const addCallLineItem = (payload) => Gateway.post("sales_order/add_call_line_item", payload);

/** Sales order numbers of a call, for the line-item sales order dropdown. */
const getSalesOrderNumbers = (callId) => Gateway.get(`sales_order/get_sales_order_numbers/${callId}`);

/**
 * Header fields for a new sales order on a call (template-driven).
 * @param {string|number} callId
 * @returns {Promise<{ data: { status: string, data: { call_id: number, entity_id: number,
 *   billing_entity: string, sub_entity_id: number|null, so_type: string|null,
 *   template: { template_id: number, template_name: string },
 *   fields: Array<{ custom_field_id: number, field_key: string, field_label: string, field_type: string,
 *     field_source: string, option_source: string|null, options: Array<{ option_value: string, option_label: string }>,
 *     placeholder: string|null, is_required: 0|1, is_disabled: 0|1, row_no: number, col_no: number, value: any }> } } }>}
 */
const getNewSalesOrderFields = (callId) =>
  Gateway.get(`sales_order/get_new_sales_order_fields/${encodeURIComponent(String(callId))}`);

/**
 * Creates a new sales order on a call.
 * @param {{ call_id: number, entity_id: number, so_type?: string,
 *   custom_fields: Array<{ custom_field_id: number, value: any }>,
 *   sales_order_items?: Array<{ tariff_id: number, quantity: number, unit_price?: number, remarks?: string }> }} payload
 */
const createSalesOrder = (payload) => Gateway.post("sales_order/create_sales_order", payload);

export default {
  getNewSalesOrderFields,
  createSalesOrder,
  getDefaultLineItems,
  addCallLineItem,
  getSalesOrderNumbers,
  getSoItemsByCall,
  generateWorkOrder,
  getWorkOrder,
  getWorkOrderPdf,
  generatePO,
  generateGRN,
  uploadInvoice,
  getItemCodes,
  getItemWithItemCode,
  getItemDetails,
  saveSalesOrderItem,
  addSoItemDocument,
  calculateTotals,
  getPO,
  getPurchaseOrder,
  getGrnByPO,
  updateSalesOrderItemAmount,
  updateSalesOrder,
};
