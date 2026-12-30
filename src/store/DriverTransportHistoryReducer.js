import { create } from 'zustand';
import driverTransportHistoryService from '../services/driverTransportHistoryService';
import useAlertReducer from './AlertReducer';

const useDriverTransportHistoryReducer = create((set) => ({
  history: [],
  total: 0,
  isLoading: false,

  getDriverHistory: async (page, limit) => {
    set({ isLoading: true, history: [] });
    try {
      const { data } = await driverTransportHistoryService.getDriverHistory(page, limit);
      if (data?.status === 'error' || data?.status === false) throw new Error(data?.message ?? 'Failed to load history');
      set({ history: data?.data ?? [], total: data?.pagination?.total ?? data?.total ?? 0, isLoading: false });
    } catch (error) {
      set({ total: 0, isLoading: false });
      useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
    }
  },
}));

export default useDriverTransportHistoryReducer;
