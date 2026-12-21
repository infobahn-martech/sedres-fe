import daService from "@/services/daService";

export const SO_TYPE_OPTIONS = ["Marine", "Husbandry"];
export const VERIFIED_ITEM_STATUS = "Verified";

/* The card's own sales orders with their state (action_state: lines_verified, sent); [] when it cannot be read. */
const getCardSalesOrders = (callId, cardId) =>
  daService
    .getActionState(callId, cardId)
    .then(({ data }) => data?.data?.sales_orders ?? [])
    .catch(() => []);

/* A sales order can be sent once all its lines are verified and it has not been sent already. */
export const isSoSendable = (so) => so.lines_verified === true && !so.sent;

/* True when at least one sales order of the card can be sent. */
export const hasSendableSo = async (callId, cardId) =>
  Boolean(callId) && (await getCardSalesOrders(callId, cardId)).some(isSoSendable);

/* True when every sales order of the card has all its lines verified. */
export const areAllSosVerified = async (callId, cardId) => {
  const salesOrders = callId ? await getCardSalesOrders(callId, cardId) : [];
  return salesOrders.length > 0 && salesOrders.every((so) => so.lines_verified === true);
};
