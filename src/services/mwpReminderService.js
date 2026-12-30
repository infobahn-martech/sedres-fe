import Gateway from '../gateway/gateway';

const BASE = 'mwp_reminder';

const getOptions = () => Gateway.get(`${BASE}/options`);
const getDashboard = (params) => Gateway.get(`${BASE}/dashboard`, { params });
const getMwpList = (params) => Gateway.get(`${BASE}/mwp_list`, { params });
const getCalendar = (params) => Gateway.get(`${BASE}/calendar`, { params });
const getNotifications = (params) => Gateway.get(`${BASE}/notifications`, { params });

const getSettingsList = () => Gateway.get(`${BASE}/settings_list`);
const getSettingsDetail = (portId) => Gateway.get(`${BASE}/settings_detail/${portId}`);
const saveSettings = (payload) => Gateway.post(`${BASE}/save_settings`, payload);
const deletePortSettings = (portId) => Gateway.post(`${BASE}/delete_port_settings/${portId}`);

const getTemplates = (params) => Gateway.get(`${BASE}/template_list`, { params });
const getTemplateDetail = (templateId) => Gateway.get(`${BASE}/template_detail/${templateId}`);
const saveTemplate = (payload) => Gateway.post(`${BASE}/save_update_template`, payload);
const deleteTemplate = (templateId) => Gateway.post(`${BASE}/delete_template/${templateId}`);

const getEntityEmailList = () => Gateway.get(`${BASE}/entity_email_list`);
const getEntityEmails = (entityId) => Gateway.get(`${BASE}/entity_emails/${entityId}`);
const saveEntityEmails = (payload) => Gateway.post(`${BASE}/save_entity_emails`, payload);

export default {
  getOptions,
  getDashboard,
  getMwpList,
  getCalendar,
  getNotifications,
  getSettingsList,
  getSettingsDetail,
  saveSettings,
  deletePortSettings,
  getTemplates,
  getTemplateDetail,
  saveTemplate,
  deleteTemplate,
  getEntityEmailList,
  getEntityEmails,
  saveEntityEmails,
};
