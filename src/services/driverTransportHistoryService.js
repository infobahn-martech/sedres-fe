import Gateway from '../gateway/gateway';

const getDriverHistory = (page, limit) => Gateway.get('/transport/inhouse_driver_history', { params: { page, limit } });

export default { getDriverHistory };
