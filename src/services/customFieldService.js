import Gateway from '../gateway/gateway';

const getCustomFieldList = () => Gateway.get('/custom_field/list');

// Fields available to pick into a custom template (custom, system and time-object fields).
const getCustomFieldLookup = () => Gateway.get('/custom_field/lookup');

const getCustomFieldById =(customFieldId) => Gateway.get(`/custom_field/${customFieldId}`);

// Creates a field, or updates one when the payload carries custom_field_id.
const saveCustomField = (payload) => Gateway.post('/custom_field/save', payload);

const deleteCustomField = (customFieldId) => Gateway.delete(`/custom_field/delete/${customFieldId}`);

export default {
  getCustomFieldList,
  getCustomFieldLookup,
  getCustomFieldById,
  saveCustomField,
  deleteCustomField,
};
