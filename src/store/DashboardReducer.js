import { create } from 'zustand';
import dashboardService from '../services/dashboardService';
import billingEntityService from '../services/billingEntityService';
import useAlertReducer from './AlertReducer';

// Only the latest request per list may write its response.
const latestRequest = {};

// Shared loader for the paginated dashboard tables. `listKey` is the rows field in the response.
const loadList = async (set, { dataKey, loadingKey, listKey, request, params }) => {
  const requestId = (latestRequest[dataKey] ?? 0) + 1;
  latestRequest[dataKey] = requestId;
  set({ [loadingKey]: true });
  try {
    const { data } = await request(params);
    if (data?.status !== 'success') throw new Error(data?.message ?? 'Failed to load dashboard');
    if (requestId === latestRequest[dataKey]) set({ [dataKey]: data.data, [loadingKey]: false });
  } catch (error) {
    if (requestId !== latestRequest[dataKey]) return;
    // Keep tabs and filter options; drop the rows that no longer match the filters.
    set((state) => ({
      [dataKey]: state[dataKey] && { ...state[dataKey], [listKey]: [], pagination: null },
      [loadingKey]: false,
    }));
    useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
  }
};

const useDashboardReducer = create((set, get) => ({
  year: null,
  summary: null,
  revenue: null,
  vesselData: null,
  isVesselsLoading: false,
  clients: [],
  salesOrderData: null,
  isSalesOrdersLoading: false,

  getOpenSalesOrders: (params) =>
    loadList(set, {
      dataKey: 'salesOrderData',
      loadingKey: 'isSalesOrdersLoading',
      listKey: 'sales_orders',
      request: dashboardService.getOpenSalesOrders,
      params,
    }),
  offshoreRevenue: null,
  isOffshoreLoading: false,

  getMonthlyOffshoreRevenue: (params) =>
    loadList(set, {
      dataKey: 'offshoreRevenue',
      loadingKey: 'isOffshoreLoading',
      listKey: 'months',
      request: dashboardService.getMonthlyOffshoreRevenue,
      params,
    }),
  monthlyRevenue: null,
  isMonthlyRevenueLoading: false,

  getMonthlyRevenueByBranch: (params) =>
    loadList(set, {
      dataKey: 'monthlyRevenue',
      loadingKey: 'isMonthlyRevenueLoading',
      listKey: 'branches',
      request: dashboardService.getMonthlyRevenueByBranch,
      params,
    }),
  monthlyCrewRows: [],

  // The endpoint is paginated, so read every page before the chart groups by month.
  getCrewChangeMonthly: async () => {
    try {
      const rows = [];
      let page = 1;
      let totalPages = 1;
      do {
        const { data } = await dashboardService.getCrewChangeMonthly({ page, limit: 100 });
        if (data?.status !== 'success') throw new Error(data?.message ?? 'Failed to load monthly crew changes');
        rows.push(...(data.data?.crew_changes ?? []));
        totalPages = data.data?.pagination?.total_pages ?? 1;
        page += 1;
      } while (page <= totalPages);
      set({ monthlyCrewRows: rows });
    } catch (error) {
      useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
    }
  },

  crewData: null,
  isCrewLoading: false,

  getVessels: (params) =>
    loadList(set, {
      dataKey: 'vesselData',
      loadingKey: 'isVesselsLoading',
      listKey: 'vessels',
      request: dashboardService.getVesselsByPort,
      params,
    }),

  getCrewChanges: (params) =>
    loadList(set, {
      dataKey: 'crewData',
      loadingKey: 'isCrewLoading',
      listKey: 'crew_changes',
      request: dashboardService.getCrewChanges,
      params,
    }),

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
