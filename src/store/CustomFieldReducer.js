import { create } from 'zustand';
import customFieldService from '../services/customFieldService';
import useAlertReducer from './AlertReducer';

const useCustomFieldReducer = create((set) => ({
  isSavingCustomField: false,

  // Resolves to the API response body on success, null on failure (error already toasted).
  saveCustomField: async (payload) => {
    try {
      set({ isSavingCustomField: true });
      const { data } = await customFieldService.saveCustomField(payload);
      const { success } = useAlertReducer.getState();
      success(data?.message ?? 'Custom field saved successfully');
      set({ isSavingCustomField: false });
      return data ?? {};
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      set({ isSavingCustomField: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to save custom field');
      return null;
    }
  },
}));

export default useCustomFieldReducer;
