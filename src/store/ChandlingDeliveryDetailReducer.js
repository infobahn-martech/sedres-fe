import { create } from 'zustand';
import chandlingDeliveryDetailService from '../services/chandlingDeliveryDetailService';
import chandlingDriverDashboardService from '../services/chandlingDriverDashboardService';
import useAlertReducer from './AlertReducer';

const pending = new Set();

const useChandlingDeliveryDetailReducer = create((set) => ({
  byCardId: {},
  isSavingStep: false,

  // payload.card_id must be the Logistics card's id. Resolves to true on success.
  editStepTime: async (payload) => {
    set({ isSavingStep: true });
    try {
      const { data } = await chandlingDriverDashboardService.editStepTime(payload);
      if (data?.status === 'error' || data?.status === false) throw new Error(data?.message ?? 'Failed to update the time');
    } catch (error) {
      set({ isSavingStep: false });
      useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
      return false;
    }
    set({ isSavingStep: false });
    return true;
  },

  // Silent on failure: a card without a delivery simply shows no times.
  getDeliveryDetail: async (cardId) => {
    if (pending.has(cardId)) return;
    pending.add(cardId);
    let detail = null;
    try {
      const { data } = await chandlingDeliveryDetailService.getDeliveryDetail(cardId);
      if (data?.status === 'success') detail = data.data;
    } catch {
      detail = null;
    }
    pending.delete(cardId);
    set((state) => ({ byCardId: { ...state.byCardId, [cardId]: detail } }));
  },
}));

export default useChandlingDeliveryDetailReducer;
