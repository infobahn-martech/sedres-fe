import { create } from "zustand";
import salesOrderService from "../services/salesOrderService";

/**
 * Why a card sits in "Rejected by DA". get_full_board does not carry it, so it is read per card from the
 * sales order's da_team: the DA team's return reason, else the first missing detail.
 */
const useDaReturnedStore = create((set) => ({
  reasonByCallId: {},

  loadDaReturnedReason: async (callId) => {
    try {
      const { data } = await salesOrderService.getSoItemsByCall(callId);
      const daTeam = data?.data?.da_team;
      const missing = daTeam?.waiting_reasons?.[0];
      const reason =
        daTeam?.returned?.reason ??
        (typeof missing === "string" ? missing : missing?.reason ?? missing?.message) ??
        "";
      set((state) => ({ reasonByCallId: { ...state.reasonByCallId, [String(callId)]: reason } }));
    } catch {
      /* The card shows no reason when the sales order cannot be read. */
    }
  },
}));

export default useDaReturnedStore;
