import Gateway from '../gateway/gateway';

// Takes the Logistics card's id or any card on the same call (read only).
const getDeliveryDetail = (cardId) => Gateway.get(`/chandling/delivery_detail/${cardId}`);

export default { getDeliveryDetail };
