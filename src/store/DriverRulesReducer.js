import { create } from 'zustand';
import useAlertReducer from './AlertReducer';
import driverRulesService from '../services/driverRulesService';

const useDriverRulesReducer = create((set, get) => ({
  isLoading: false,
  isSaving: false,
  errorMessage: '',
  driverRules: null,
  getDriverRules: async () => {
    try {
      set({ isLoading: true, errorMessage: '' });
      const { data } = await driverRulesService.getDriverRules();
      const raw = data?.data ?? data;
      set({ driverRules: (Array.isArray(raw) ? raw[0] : raw) ?? null, isLoading: false });
    } catch (err) {
      set({ errorMessage: err?.response?.data?.message ?? err.message, isLoading: false });
    }
  },
  saveDriverRules: async ({ formData, cb }) => {
    if (get().isSaving) return;
    try {
      set({ isSaving: true });
      const { data } = await driverRulesService.saveDriverRules(formData);
      set({ isSaving: false, driverRules: { ...(get().driverRules ?? {}), ...formData } });
      useAlertReducer.getState().success(data?.message ?? 'Rules saved successfully');
      cb?.();
    } catch (err) {
      set({ isSaving: false });
      useAlertReducer.getState().error(err?.response?.data?.message ?? err.message);
    }
  },
}));

export default useDriverRulesReducer;
