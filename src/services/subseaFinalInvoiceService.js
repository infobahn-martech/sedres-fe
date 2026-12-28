import Gateway from '../gateway/gateway';

/** @returns {Promise<{ data: { status: 'success', data: { cards: { call_id: number, card_id: number, invoices: {
 *   invoice_no: string, sales_order_no: string, amount: string, sent: boolean, sent_date: string|null }[] }[] } }
 *   | { status: 'error', message: string } }>} */
const getInvoices = (callId, cardId) =>
  Gateway.get('/da/final_invoice_email_invoices', { params: { call_ids: callId, card_ids: cardId } });

/** The final invoice email draft of the chosen invoices only.
 * @param {string[]} invoiceNos */
const getDraft = (callId, cardId, invoiceNos) =>
  Gateway.get('/da/final_invoice_email_draft', {
    params: { call_id: callId, card_id: cardId, invoice_nos: invoiceNos.join(',') },
  });

export default { getInvoices, getDraft };
