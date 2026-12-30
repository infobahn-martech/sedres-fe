import { create } from 'zustand';
import chandlingHistoryService from '../services/chandlingHistoryService';
import useAlertReducer from './AlertReducer';

const useChandlingHistoryReducer = create((set) => ({
  history: [],
  total: 0,
  isLoading: false,

  getDeliveryHistory: async (page, limit) => {
    set({ isLoading: true, history: [] });
    try {
      const { data } = await chandlingHistoryService.getDeliveryHistory(page, limit);
      if (data?.status === 'error' || data?.status === false) throw new Error(data?.message ?? 'Failed to load history');
      set({ history: data?.data ?? [], total: data?.pagination?.total ?? data?.total ?? 0, isLoading: false });
    } catch (error) {
      set({ total: 0, isLoading: false });
      useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
    }
  },
}));

export default useChandlingHistoryReducer;
