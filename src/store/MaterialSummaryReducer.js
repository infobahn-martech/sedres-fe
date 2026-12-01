import { create } from 'zustand';
import materialManagementService from '../services/materialManagementService';

const useMaterialSummaryReducer = create((set) => ({
    inboundsTotal: null,

    getMaterialSummaryByCall: async ({ call_id }) => {
        try {
            const { data } = await materialManagementService.getMaterialSummaryByCall(call_id);
            const total = data?.pagination?.inbounds?.total;
            set({ inboundsTotal: total == null ? null : Number(total) });
        } catch {
            // Badge only: hide it rather than show a wrong number.
            set({ inboundsTotal: null });
        }
    },
}));

export default useMaterialSummaryReducer;
