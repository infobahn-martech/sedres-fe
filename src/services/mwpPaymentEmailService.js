import Gateway from '../gateway/gateway';

/** @param {string|number} callId
 * @returns {Promise<{ data: { status: 'success', data: { call_id: number, is_sent: 0|1, po_created: 0|1,
 *   report_type_id: number, email_log_id: number|null, sent_at: string|null, sent_by: string|null,
 *   from_email: string, from_name: string, to_email: string, cc_emails: string, subject: string,
 *   body_details: { dear_name: string, call_type: string, rows: object[] },
 *   sent_body?: string, attachments?: { file_name: string, display_name: string, file_url: string }[] } }
 *   | { status: 'error', message: string } }>}
 * MWP payment email of a call; sent_body and attachments come with a sent email. */
const getMwpPaymentEmail = (callId) => Gateway.get(`/sales_order/mwp_payment_email/${callId}`);

/** @param {FormData} formData - call_id, to, cc, subject, body, attachments[]? (max 10 MB each, 25 MB in all),
 * multipart/form-data.
 * @returns {Promise<{ data: { status: 'success', message: string, data: { call_id: number, email_log_id: number,
 *   is_sent: 1, email_send: 1, sent_at: string, attachments: object[] } } | { status: 'error', message: string } }>} */
const sendMwpPaymentEmail = (formData) =>
  Gateway.post('/sales_order/send_mwp_payment_email', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

export default {
  getMwpPaymentEmail,
  sendMwpPaymentEmail,
};
