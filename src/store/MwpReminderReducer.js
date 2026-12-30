import { create } from 'zustand';
import useAlertReducer from './AlertReducer';
import mwpReminderService from '../services/mwpReminderService';

const messageOf = (error) => error?.response?.data?.message ?? error.message;

// The backend can answer 200 with status "error".
const unwrap = async (request) => {
  const { data } = await request;
  if (data?.status === 'error' || data?.status === false) throw new Error(data?.message);
  return data;
};

// Only the newest request per key may write, so a slow earlier filter cannot overwrite it.
const latestRequest = {};

const useMwpReminderReducer = create((set, get) => {
  // Stores the whole response body under responses[key], so pagination stays with its rows.
  const load = async (key, serviceCall) => {
    const requestId = (latestRequest[key] ?? 0) + 1;
    latestRequest[key] = requestId;
    set((state) => ({ loading: { ...state.loading, [key]: true } }));
    let body = null;
    try {
      body = await unwrap(serviceCall());
    } catch (error) {
      useAlertReducer.getState().error(messageOf(error));
    }
    if (latestRequest[key] !== requestId) return null;
    set((state) => ({
      responses: { ...state.responses, [key]: body },
      loading: { ...state.loading, [key]: false },
    }));
    return body?.data ?? null;
  };

  // Returns true on success so callers know when to close and reload.
  const save = async (serviceCall) => {
    set({ isSaving: true });
    try {
      const body = await unwrap(serviceCall());
      useAlertReducer.getState().success(body?.message);
      return true;
    } catch (error) {
      useAlertReducer.getState().error(messageOf(error));
      return false;
    } finally {
      set({ isSaving: false });
    }
  };

  return {
    responses: {},
    loading: {},
    isSaving: false,

    getOptions: () => (get().responses.options ? null : load('options', mwpReminderService.getOptions)),
    getDashboard: (params) => load('dashboard', () => mwpReminderService.getDashboard(params)),
    getMwpList: (params) => load('mwpList', () => mwpReminderService.getMwpList(params)),
    getCalendar: (params) => load('calendar', () => mwpReminderService.getCalendar(params)),
    getNotifications: (params) => load('notifications', () => mwpReminderService.getNotifications(params)),
    getSettingsList: () => load('settingsList', mwpReminderService.getSettingsList),
    getSettingsDetail: (portId) => load('settingsDetail', () => mwpReminderService.getSettingsDetail(portId)),
    getTemplates: (params) => load('templates', () => mwpReminderService.getTemplates(params)),
    getTemplateDetail: (id) => load('templateDetail', () => mwpReminderService.getTemplateDetail(id)),
    getEntityEmailList: () => load('entityList', mwpReminderService.getEntityEmailList),
    getEntityEmails: (id) => load('entityEmails', () => mwpReminderService.getEntityEmails(id)),

    saveSettings: (payload) => save(() => mwpReminderService.saveSettings(payload)),
    deletePortSettings: (portId) => save(() => mwpReminderService.deletePortSettings(portId)),
    saveTemplate: (payload) => save(() => mwpReminderService.saveTemplate(payload)),
    deleteTemplate: (id) => save(() => mwpReminderService.deleteTemplate(id)),
    saveEntityEmails: (payload) => save(() => mwpReminderService.saveEntityEmails(payload)),
  };
});

export default useMwpReminderReducer;
