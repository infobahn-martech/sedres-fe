import { create } from 'zustand';
import cardDiscardService from '../services/cardDiscardService';

const useCardDiscardReducer = create(() => ({
  /** Resolves on success; throws with the backend's message otherwise. */
  discardCard: async (payload) => {
    const { data } = await cardDiscardService.discardCard(payload);
    if (data?.status === 'error' || data?.status === false) throw new Error(data.message);
    return data;
  },
}));

export default useCardDiscardReducer;
