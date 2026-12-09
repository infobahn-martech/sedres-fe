import Gateway from '../gateway/gateway';

const getDriverRules = () => Gateway.get('/driver_rules');

const saveDriverRules = (data) => Gateway.post('/driver_rules/save', data);

export default {
  getDriverRules,
  saveDriverRules,
};
