import { create } from 'zustand';
import formTemplateService from '../services/formTemplateService';
import customFieldService from '../services/customFieldService';
import useAlertReducer from './AlertReducer';

let customFieldRequestId = 0;

const useFormTemplateReducer = create((set) => ({
  isLoadingFieldTypes: false,
  fieldTypes: null,
  isLoadingMasterLookups: false,
  masterLookups: null,
  isLoadingSystemBindings: false,
  isLoadingCustomFieldLookup: false,
  customFieldLookup: null,
  isLoadingCallTypes: false,
  callTypes: null,
  isLoadingTemplates: false,
  templates: null,
  isLoadingAllTemplates: false,
  allTemplates: null,
  isLoadingTemplateDetail: false,
  isLoadingTemplateFirstTab: false,
  isSaving: false,
  isDeleting: false,
  isCopying: false,

  getFieldTypes: async () => {
    try {
      set({ isLoadingFieldTypes: true });
      const { data } = await formTemplateService.getFieldTypes();
      set({ fieldTypes: data?.data ?? [], isLoadingFieldTypes: false });
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      // Leave fieldTypes as null (rather than []) on failure so the next mount
      // retries instead of getting stuck with a permanently empty type list.
      set({ isLoadingFieldTypes: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch field types');
    }
  },

  getMasterLookups: async () => {
    try {
      set({ isLoadingMasterLookups: true });
      const { data } = await formTemplateService.getMasterLookups();
      set({ masterLookups: data?.data ?? [], isLoadingMasterLookups: false });
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      // Leave masterLookups as null on failure so the next mount retries.
      set({ isLoadingMasterLookups: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch master modules');
    }
  },

  // Fields the template builder's "Add field" picker offers (custom_field/by_boards).
  getCustomFieldsByBoards: async (boardIds) => {
    const requestId = ++customFieldRequestId;
    try {
      set({ isLoadingCustomFieldLookup: true, customFieldLookup: null });
      const { data } = await customFieldService.getCustomFieldsByBoards(boardIds);
      // The boards changed while this was in flight; the newer request wins.
      if (requestId !== customFieldRequestId) return;
      set({ customFieldLookup: data?.data ?? [], isLoadingCustomFieldLookup: false });
    } catch (error) {
      if (requestId !== customFieldRequestId) return;
      const { error: showError } = useAlertReducer.getState();
      // Leave customFieldLookup as null on failure so reopening the picker retries.
      set({ isLoadingCustomFieldLookup: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch fields');
    }
  },

  // System bindings depend on the billing entity, so they're returned to the caller
  // rather than cached globally.
  // Resolves to null on failure.
  getSystemBindings: async ({ entityId }) => {
    try {
      set({ isLoadingSystemBindings: true });
      const { data } = await formTemplateService.getSystemBindings(entityId);
      set({ isLoadingSystemBindings: false });
      return data?.data ?? [];
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      set({ isLoadingSystemBindings: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch default fields');
      return null;
    }
  },

  getCallTypes: async () => {
    try {
      set({ isLoadingCallTypes: true });
      const { data } = await formTemplateService.getCallTypes();
      set({ callTypes: data?.data ?? [], isLoadingCallTypes: false });
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      set({ callTypes: [], isLoadingCallTypes: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch call types');
    }
  },

  getTemplateList: async (params) => {
    try {
      set({ isLoadingTemplates: true });
      const { data } = await formTemplateService.getTemplateList(params);
      set({ templates: data?.data ?? [], isLoadingTemplates: false });
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      // Leave templates as null (rather than []) on failure so the next mount retries.
      set({ isLoadingTemplates: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch templates');
    }
  },

  getAllTemplates: async (boardId) => {
    try {
      set({ isLoadingAllTemplates: true });
      const { data } = await formTemplateService.getAllTemplates(undefined, boardId);
      set({ allTemplates: data?.data ?? [], isLoadingAllTemplates: false });
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      // Leave allTemplates as null on failure so the next open retries.
      set({ isLoadingAllTemplates: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch templates');
    }
  },

  // Port-scoped list for the card template picker. Returned to the caller (not cached in
  // allTemplates) so the sidebar's unfiltered list isn't replaced. Resolves to null on failure.
  getTemplatesByPort: async (portId, boardId) => {
    try {
      set({ isLoadingAllTemplates: true });
      const { data } = await formTemplateService.getAllTemplates(portId, boardId);
      set({ isLoadingAllTemplates: false });
      return data?.data ?? [];
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      set({ isLoadingAllTemplates: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch templates');
      return null;
    }
  },

  getTemplateById: async ({ templateId, cb }) => {
    try {
      set({ isLoadingTemplateDetail: true });
      const { data } = await formTemplateService.getTemplateById(templateId);
      set({ isLoadingTemplateDetail: false });
      cb?.(data?.data ?? null);
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      set({ isLoadingTemplateDetail: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch template');
    }
  },

  getTemplateFirstTab: async ({ templateId, boardId, payload, cb }) => {
    try {
      set({ isLoadingTemplateFirstTab: true });
      const { data } = await formTemplateService.getTemplateFirstTab(templateId, boardId, payload);
      set({ isLoadingTemplateFirstTab: false });
      cb?.(data?.data ?? null);
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      set({ isLoadingTemplateFirstTab: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch template fields');
    }
  },

  // Resolves to null on failure so the caller can retry.
  getMasterOptions: async (masterKey, filterValue) => {
    try {
      const { data } = await formTemplateService.getMasterOptions(masterKey, filterValue);
      return Array.isArray(data?.data) ? data.data : [];
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to fetch options');
      return null;
    }
  },

  saveCardTemplate: async ({ payload, cb }) => {
    try {
      set({ isSaving: true });
      const { data } = await formTemplateService.saveCardTemplate(payload);
      const { success } = useAlertReducer.getState();
      success(data?.message ?? (payload.template_id ? 'Custom template updated successfully' : 'Custom template saved successfully'));
      set({ isSaving: false });
      cb?.(data);
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      set({ isSaving: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to save custom template');
    }
  },

  copyTemplate: async ({ templateId, payload, cb }) => {
    try {
      set({ isCopying: true });
      const { data } = await formTemplateService.copyTemplate(templateId, payload);
      const { success } = useAlertReducer.getState();
      success(data?.message ?? 'Custom template copied successfully');
      set({ isCopying: false });
      cb?.(data);
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      set({ isCopying: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to copy custom template');
    }
  },

  deleteTemplate: async ({ templateId, cb }) => {
    try {
      set({ isDeleting: true });
      const { data } = await formTemplateService.deleteTemplate(templateId);
      const { success } = useAlertReducer.getState();
      success(data?.message ?? 'Custom template deleted successfully');
      set({ isDeleting: false });
      cb?.(data);
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      set({ isDeleting: false });
      showError(error?.response?.data?.message ?? error?.message ?? 'Failed to delete custom template');
    }
  },
}));

export default useFormTemplateReducer;
