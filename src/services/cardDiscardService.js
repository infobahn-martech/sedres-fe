import Gateway from '../gateway/gateway';

/** @param {{ card_id: number, reason: string }} payload */
const discardCard = (payload) => Gateway.post('/kanban_card/discard_card', payload);

export default { discardCard };
