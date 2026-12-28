import { create } from "zustand";
import subseaFinalInvoiceService from "../services/subseaFinalInvoiceService";

const request = async (call, fallback) => {
  let data;
  try {
    ({ data } = await call());
  } catch (error) {
    data = error?.response?.data;
  }
  return data?.status === "success" && data?.data
    ? { data: data.data }
    : { errorMessage: data?.message || fallback };
};

/** Subsea 7 "Send Invoice": which invoices of a card with several go into the email. */
const useSubseaFinalInvoiceStore = create((set) => ({
  showInvoicePickerModal: false,
  selectedInvoicePicker: null,

  openInvoicePicker: (card, invoices) =>
    set({ showInvoicePickerModal: true, selectedInvoicePicker: { card, invoices } }),
  closeInvoicePicker: () => set({ showInvoicePickerModal: false, selectedInvoicePicker: null }),

  /** Resolves to { errorMessage } on failure, or { invoices } of the card. */
  fetchInvoices: async (callId, cardId) => {
    const { data, errorMessage } = await request(
      () => subseaFinalInvoiceService.getInvoices(callId, cardId),
      "Failed to load the card's invoices"
    );
    if (errorMessage) return { errorMessage };
    const card = data.cards?.find((item) => String(item.card_id) === String(cardId));
    return { invoices: card?.invoices ?? [] };
  },

  /** Resolves to { errorMessage } on failure, or { draft } covering invoiceNos only. */
  fetchDraft: async (callId, cardId, invoiceNos) => {
    const { data, errorMessage } = await request(
      () => subseaFinalInvoiceService.getDraft(callId, cardId, invoiceNos),
      "Failed to load invoice email draft"
    );
    return errorMessage ? { errorMessage } : { draft: data };
  },
}));

export default useSubseaFinalInvoiceStore;
