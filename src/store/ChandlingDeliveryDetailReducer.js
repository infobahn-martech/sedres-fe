import { create } from 'zustand';
import chandlingDeliveryDetailService from '../services/chandlingDeliveryDetailService';

const pending = new Set();

const useChandlingDeliveryDetailReducer = create((set) => ({
  byCardId: {},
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
