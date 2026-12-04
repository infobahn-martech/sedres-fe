import { create } from 'zustand';
import useAlertReducer from './AlertReducer';
import thirdPartyVendorService from '../services/thirdPartyVendorService';

const useThirdPartyVendorReducer = create((set) => ({
    isLoadingGet: false,
    isLoadingDetail: false,
    isBeingUpdated: false,
    isLoadingDelete: false,
    vendors: [],
    totalCount: 0,
    getAllVendors: async (params) => {
        try {
            set({ isLoadingGet: true });
            const { data } = await thirdPartyVendorService.getAllVendors({ params });
            const rows = data?.data ?? data;
            const list = Array.isArray(rows) ? rows : [];
            set({
                vendors: list,
                totalCount: data?.pagination?.total ?? list.length,
                isLoadingGet: false,
            });
        } catch (err) {
            set({ isLoadingGet: false, vendors: [], totalCount: 0 });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        }
    },
    getVendor: async (id) => {
        if (!id) return null;
        try {
            set({ isLoadingDetail: true });
            const { data } = await thirdPartyVendorService.getVendor(id);
            const detail = data?.data ?? data;
            set({ isLoadingDetail: false });
            return Array.isArray(detail) ? detail[0] ?? null : detail ?? null;
        } catch (err) {
            set({ isLoadingDetail: false });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
            return null;
        }
    },
    saveVendor: async ({ formData, cb }) => {
        try {
            set({ isBeingUpdated: true });
            const { data } = await thirdPartyVendorService.saveVendor(formData);
            set({ isBeingUpdated: false });
            const { success } = useAlertReducer.getState();
            success(data?.message ?? 'Vendor saved successfully');
            cb?.();
        } catch (err) {
            set({ isBeingUpdated: false });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        }
    },
    deleteVendor: async ({ third_party_vendor_id, cb }) => {
        if (!third_party_vendor_id) return;
        try {
            set({ isLoadingDelete: true });
            const { data } = await thirdPartyVendorService.deleteVendor(third_party_vendor_id);
            set({ isLoadingDelete: false });
            const { success } = useAlertReducer.getState();
            success(data?.message ?? 'Vendor deleted successfully');
            cb?.();
        } catch (err) {
            set({ isLoadingDelete: false });
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
        }
    },
}));

export default useThirdPartyVendorReducer;
