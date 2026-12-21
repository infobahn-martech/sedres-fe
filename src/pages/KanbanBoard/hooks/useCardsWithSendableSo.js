import { useEffect, useMemo, useState } from "react";
import { hasSendableSo } from "../utils/soItemsVerification";

/* Reports, per card id, whether at least one of its sales orders can be sent. Re-checked every time the set of
   cards changes; a card is absent from the result until its check has finished. */
export default function useCardsWithSendableSo(cards, enabled) {
  const [readyByCardId, setReadyByCardId] = useState({});
  const key = useMemo(() => [...new Set(cards.map((c) => `${c.callId}:${c.cardId}`))].sort().join(","), [cards]);

  useEffect(() => {
    if (!enabled || !key) {
      setReadyByCardId((prev) => (Object.keys(prev).length ? {} : prev));
      return undefined;
    }
    let cancelled = false;
    const pairs = key.split(",").map((pair) => pair.split(":"));
    Promise.all(pairs.map(([callId, cardId]) => hasSendableSo(callId, cardId))).then((flags) => {
      if (!cancelled) setReadyByCardId(Object.fromEntries(pairs.map(([, cardId], i) => [cardId, flags[i]])));
    });
    return () => {
      cancelled = true;
    };
  }, [key, enabled]);

  return readyByCardId;
}
