import Gateway from '../gateway/gateway';

const getDeliveryHistory = (page, limit) => Gateway.get('/chandling/delivery_history', { params: { page, limit } });

export default { getDeliveryHistory };
