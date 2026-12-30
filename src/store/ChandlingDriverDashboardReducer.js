import { create } from 'zustand';
import chandlingDriverDashboardService from '../services/chandlingDriverDashboardService';
import useAlertReducer from './AlertReducer';

const useChandlingDriverDashboardReducer = create((set, get) => {
  // Resolves to true on success. Reloads without the table loader, so the expanded job stays open.
  const saveStep = async (request, payload, chandlingDriverId) => {
    set({ isSavingStep: true });
    try {
      const { data } = await request(payload);
      if (data?.status === 'error' || data?.status === false) throw new Error(data?.message ?? 'Failed to update the job');
    } catch (error) {
      set({ isSavingStep: false });
      useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
      return false;
    }
    try {
      const [list, stats] = await Promise.all([
        chandlingDriverDashboardService.getDeliveries(chandlingDriverId, get().deliveriesPage),
        chandlingDriverDashboardService.getDeliveryStats(chandlingDriverId),
      ]);
      set({ deliveries: list.data?.data ?? [], deliveriesTotal: list.data?.pagination?.total ?? list.data?.total ?? 0, deliveryStats: stats.data?.data ?? null });
    } catch {
      useAlertReducer.getState().error('Saved, but the list could not be refreshed. Reload the page.');
    }
    set({ isSavingStep: false });
    return true;
  };

  return {
    isSavingStep: false,
    updateDeliveryStep: (payload, chandlingDriverId) =>
      saveStep(chandlingDriverDashboardService.updateDeliveryStep, payload, chandlingDriverId),
    editStepTime: (payload, chandlingDriverId) =>
      saveStep(chandlingDriverDashboardService.editStepTime, payload, chandlingDriverId),
    undoStep: (payload, chandlingDriverId) => saveStep(chandlingDriverDashboardService.undoStep, payload, chandlingDriverId),
    deliveryStats: null,
    isDeliveriesLoading: false,
    deliveries: [],
    deliveriesTotal: 0,
    deliveriesPage: 1,

    getDeliveries: async (chandlingDriverId, page = 1) => {
      set({ isDeliveriesLoading: true, deliveries: [], deliveriesPage: page });
      try {
        const { data } = await chandlingDriverDashboardService.getDeliveries(chandlingDriverId, page);
        set({
          deliveries: data?.data ?? [],
          deliveriesTotal: data?.pagination?.total ?? data?.total ?? 0,
          isDeliveriesLoading: false,
        });
      } catch (error) {
        set({ isDeliveriesLoading: false });
        useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
      }
    },

    getDeliveryStats: async (chandlingDriverId) => {
      set({ deliveryStats: null });
      try {
        const { data } = await chandlingDriverDashboardService.getDeliveryStats(chandlingDriverId);
        set({ deliveryStats: data?.data ?? null });
      } catch (error) {
        useAlertReducer.getState().error(error?.response?.data?.message ?? error.message);
      }
    },
  };
});

export default useChandlingDriverDashboardReducer;
