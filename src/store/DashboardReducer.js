import { create } from 'zustand';
import dashboardService from '../services/dashboardService';
import billingEntityService from '../services/billingEntityService';
import useAlertReducer from './AlertReducer';

// Only the latest vessel request may write its response.
let vesselRequestId = 0;

const useDashboardReducer = create((set, get) => ({
  year: null,
  summary: null,
  revenue: null,
  vesselData: null,
  isVesselsLoading: false,
  clients: [],

  getVessels: async (params) => {
    const requestId = ++vesselRequestId;
    set({ isVesselsLoading: true });
    try {
      const { data } = await dashboardService.getVesselsByPort(params);
      if (data?.status !== 'success') throw new Error(data?.message ?? 'Failed to load vessels');
      if (requestId === vesselRequestId) set({ vesselData: data.data, isVesselsLoading: false });
    } catch (error) {
      if (requestId !== vesselRequestId) return;
      // Keep the tabs so the user can switch away; drop the rows that no longer match the filters.
      set((state) => ({
        vesselData: state.vesselData && { ...state.vesselData, vessels: [], pagination: null },
        isVesselsLoading: false,
      }));
      useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
    }
  },

  getClients: async () => {
    try {
      const { data } = await billingEntityService.getAllEntity();
      const list = data?.data ?? data;
      set({ clients: Array.isArray(list) ? list : [] });
    } catch (error) {
      useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
    }
  },

  getYearData: async (year) => {
    set({ year, summary: null, revenue: null });
    const load = async (key, request) => {
      try {
        const { data } = await request(year);
        if (data?.status !== 'success') throw new Error(data?.message ?? 'Failed to load dashboard');
        // A slower response for a previously selected year must not overwrite the current one.
        if (get().year === year) set({ [key]: data.data });
      } catch (error) {
        useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
      }
    };
    await Promise.all([
      load('summary', dashboardService.getSummary),
      load('revenue', dashboardService.getRevenueByBranch),
    ]);
  },
}));

export default useDashboardReducer;
