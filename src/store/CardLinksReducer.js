import { create } from 'zustand';
import useAlertReducer from './AlertReducer';
import cardLinksService from '../services/cardLinksService';

const errMsg = (err) => err?.response?.data?.message ?? err.message;

// Links of a card are fetched when the badge popover or the Links tab opens, never per card on board load.
// An answer is kept while `source` (the board's card object) is the same; force = true refetches (Links tab).
const useCardLinksReducer = create((set, get) => ({
  linksByCardId: {},
  loadingByCardId: {},
  sourceByCardId: {},

  getCardLinks: async (cardId, { force = false, source } = {}) => {
    const key = String(cardId);
    if (!force && get().linksByCardId[key] && get().sourceByCardId[key] === source) return;
    try {
      set((s) => ({ loadingByCardId: { ...s.loadingByCardId, [key]: true }, sourceByCardId: { ...s.sourceByCardId, [key]: source } }));
      const { data } = await cardLinksService.getCardLinks(cardId);
      set((s) => ({
        linksByCardId: { ...s.linksByCardId, [key]: data?.data ?? null },
        loadingByCardId: { ...s.loadingByCardId, [key]: false },
      }));
    } catch (err) {
      set((s) => ({ loadingByCardId: { ...s.loadingByCardId, [key]: false } }));
      useAlertReducer.getState().error(errMsg(err));
    }
  },
}));

export default useCardLinksReducer;
