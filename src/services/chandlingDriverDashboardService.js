import Gateway from '../gateway/gateway';

const getDeliveryStats = (chandlingDriverId) =>
  Gateway.get('/chandling/delivery_stats', { params: { chandling_driver_id: chandlingDriverId } });

const getDeliveries = (chandlingDriverId, page = 1) =>
  Gateway.get('/chandling/deliveries', { params: { chandling_driver_id: chandlingDriverId, page, limit: 10 } });

const editStepTime = (payload) => Gateway.post('/chandling/edit_step_time', payload);

const updateDeliveryStep = (payload) => Gateway.post('/chandling/delivery_step', payload);

const undoStep = (payload) => Gateway.post('/chandling/undo_step', payload);

export default { getDeliveryStats, getDeliveries, editStepTime, updateDeliveryStep, undoStep };
