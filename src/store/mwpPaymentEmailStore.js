import { create } from "zustand";
import mwpPaymentEmailService from "../services/mwpPaymentEmailService";
import { buildMwpPaymentEmailBody } from "../shared/helpers/mwpPaymentEmailBody";

const FAILED = "Failed to load the MWP payment email";
const SEND_FAILED = "Failed to send the MWP payment email";

const getErrorMessage = (error) => error?.response?.data?.message || error?.message;

/** Attachments that are not Files (earlier sends, Document Library) are downloaded, as the endpoint only takes files. */
const toFile = async (attachment) => {
  if (attachment instanceof File) return attachment;
  try {
    const response = await fetch(attachment.url);
    if (!response.ok) throw new Error(response.statusText);
    const blob = await response.blob();
    return new File([blob], attachment.name, { type: blob.type });
  } catch {
    throw new Error(`Couldn't attach "${attachment.name}". Remove it and send again.`);
  }
};

/** MWP payment email, opened from the mail icon on a Sales Order line item. */
const useMwpPaymentEmailStore = create((set, get) => ({
  /** { callId, from, to, cc, subject, body, attachments } from sales_order/mwp_payment_email; null while it is closed. */
  mwpEmail: null,
  isMwpEmailLoading: false,
  isMwpEmailSending: false,

  /** @param {string|number} callId
   * @returns {Promise<{ ok: boolean, message?: string }>} */
  openMwpEmail: async (callId) => {
    if (!callId) return { ok: false, message: "No call identifier available for this card." };
    set({ isMwpEmailLoading: true });
    try {
      const { data } = await mwpPaymentEmailService.getMwpPaymentEmail(callId);
      const email = data?.data;
      if (data?.status !== "success" || !(email?.sent_body || email?.body_details)) {
        return { ok: false, message: data?.message || FAILED };
      }
      set({
        mwpEmail: {
          callId,
          from: email.from_email || "",
          to: email.to_email || "",
          cc: email.cc_emails || "",
          subject: email.subject || "",
          body: email.sent_body || buildMwpPaymentEmailBody(email.body_details, email.sent_by || email.from_name),
          attachments: (email.attachments ?? []).map((file) => ({
            name: file.display_name || file.file_name,
            url: file.file_url,
          })),
        },
      });
      return { ok: true };
    } catch (error) {
      return { ok: false, message: getErrorMessage(error) || FAILED };
    } finally {
      set({ isMwpEmailLoading: false });
    }
  },

  /** @param {{ to: string, cc: string, subject: string, message: string, attachments: object[] }} email
   * @returns {Promise<{ ok: boolean, message?: string }>} */
  sendMwpEmail: async ({ to, cc, subject, message, attachments }) => {
    const callId = get().mwpEmail?.callId;
    if (!callId) return { ok: false, message: SEND_FAILED };
    set({ isMwpEmailSending: true });
    try {
      const formData = new FormData();
      formData.append("call_id", callId);
      formData.append("to", to ?? "");
      formData.append("cc", cc ?? "");
      formData.append("subject", subject ?? "");
      formData.append("body", message ?? "");
      (await Promise.all((attachments ?? []).map(toFile))).forEach((file) => formData.append("attachments[]", file));
      const { data } = await mwpPaymentEmailService.sendMwpPaymentEmail(formData);
      if (data?.status !== "success") {
        return { ok: false, message: data?.message || SEND_FAILED };
      }
      set({ mwpEmail: null });
      return { ok: true, message: data.message };
    } catch (error) {
      return { ok: false, message: getErrorMessage(error) || SEND_FAILED };
    } finally {
      set({ isMwpEmailSending: false });
    }
  },

  closeMwpEmail: () => set({ mwpEmail: null }),
}));

export default useMwpPaymentEmailStore;
