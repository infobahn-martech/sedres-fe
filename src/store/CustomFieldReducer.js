import { create } from 'zustand';
import customFieldService from '../services/customFieldService';
import useAlertReducer from './AlertReducer';

const errorMessage = (error, fallback) => error?.response?.data?.message ?? error?.message ?? fallback;

const useCustomFieldReducer = create((set) => ({
  customFields: null,
  isLoadingCustomFields: false,
  isLoadingCustomFieldDetail: false,
  isSavingCustomField: false,
  isDeletingCustomField: false,

  getCustomFields: async () => {
    try {
      set({ isLoadingCustomFields: true });
      const { data } = await customFieldService.getCustomFieldList();
      set({ customFields: data?.data ?? [], isLoadingCustomFields: false });
    } catch (error) {
      // Leave the previous list in place so a failed refresh doesn't blank the table.
      set({ isLoadingCustomFields: false });
      useAlertReducer.getState().error(errorMessage(error, 'Failed to fetch custom fields'));
    }
  },

  // Resolves to the field detail, or null on failure (error already toasted).
  getCustomFieldById: async (customFieldId) => {
    try {
      set({ isLoadingCustomFieldDetail: true });
      const { data } = await customFieldService.getCustomFieldById(customFieldId);
      set({ isLoadingCustomFieldDetail: false });
      return data?.data ?? null;
    } catch (error) {
      set({ isLoadingCustomFieldDetail: false });
      useAlertReducer.getState().error(errorMessage(error, 'Failed to fetch custom field'));
      return null;
    }
  },

  // Resolves to the API response body on success, null on failure (error already toasted).
  saveCustomField: async (payload) => {
    try {
      set({ isSavingCustomField: true });
      const { data } = await customFieldService.saveCustomField(payload);
      set({ isSavingCustomField: false });
      useAlertReducer
        .getState()
        .success(data?.message ?? (payload?.custom_field_id ? 'Custom field updated successfully' : 'Custom field saved successfully'));
      return data ?? {};
    } catch (error) {
      set({ isSavingCustomField: false });
      useAlertReducer.getState().error(errorMessage(error, 'Failed to save custom field'));
      return null;
    }
  },

  // Resolves to true on success, false on failure (error already toasted).
  deleteCustomField: async (customFieldId) => {
    try {
      set({ isDeletingCustomField: true });
      const { data } = await customFieldService.deleteCustomField(customFieldId);
      set({ isDeletingCustomField: false });
      useAlertReducer.getState().success(data?.message ?? 'Custom field deleted successfully');
      return true;
    } catch (error) {
      set({ isDeletingCustomField: false });
      useAlertReducer.getState().error(errorMessage(error, 'Failed to delete custom field'));
      return false;
    }
  },
}));

export default useCustomFieldReducer;
