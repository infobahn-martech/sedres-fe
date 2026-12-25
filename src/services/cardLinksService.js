import Gateway from '../gateway/gateway';

/**
 * Cards linked to one card: { card_id, call_id, link_count, parent[], children[], relatives[], same_call[] }.
 * Read only; adding / removing links is not built yet.
 */
const getCardLinks = (cardId) =>
  Gateway.get(`/kanban_card/get_card_links/${encodeURIComponent(String(cardId))}`);

const cardLinksService = { getCardLinks };

export default cardLinksService;
