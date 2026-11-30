import Gateway from '../gateway/gateway';

/** @param {FormData} formData - call_ids, card_ids (ticked cards, comma separated),
 * invoices[] (SAP invoice PDFs, max 20 per request), multipart/form-data.
 * @returns {Promise<{ data: { status: 'success', data: { received_files: string[], max_files_per_request: number,
 *   not_placed_files: string[], cards: { call_id: number, card_id: number, ready: boolean,
 *   sales_orders: { sales_order_id: number, sales_order_no: string, invoice: object|null }[] }[] } }
 *   | { status: 'error', message: string } }>}
 * Bulk AR invoice upload of the BGP DA "Received from Ops" cards: the backend matches each PDF to a card's sales order. */
const uploadArInvoices = (formData) =>
  Gateway.post('/da/upload_ar_invoices', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
  });

/** @param {{ cards: { call_id: number, card_id: number, sales_orders: { sales_order_no: string, invoice_id: number }[] }[] }} payload
 * @returns {Promise<{ data: { status: 'success', data: { card_positions: { card_id: number, column_id: number,
 *   column_name: string, da_step: string }[] } } | { status: 'error', message: string } }>}
 * Confirms the reviewed AR invoices (ticked cards only); the backend moves the confirmed cards to the next column. */
const confirmArInvoices = (payload) => Gateway.post('/da/confirm_ar_invoices', payload);

export default {
  uploadArInvoices,
  confirmArInvoices,
};
