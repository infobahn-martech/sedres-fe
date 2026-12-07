import Gateway from '../gateway/gateway';

const saveCustomField = (payload) => Gateway.post('/custom_field/save', payload);

export default {
  saveCustomField,
};
