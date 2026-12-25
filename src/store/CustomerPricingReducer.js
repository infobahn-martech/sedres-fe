import { create } from 'zustand';
import billingEntityService from '../services/billingEntityService';
import useAlertReducer from './AlertReducer';

const useCustomerPricingReducer = create((set) => ({
  isLoading: false,
  customerPriceList: [],
  totalCount: 0,

  getCustomerPriceList: async ({ params }) => {
    try {
      set({ isLoading: true });
      const { data } = await billingEntityService.getCustomerPriceList({ params });
      const list = Array.isArray(data?.data) ? data.data : [];
      set({
        customerPriceList: list,
        totalCount: Number(data?.pagination?.total ?? list.length),
        isLoading: false,
      });
    } catch (error) {
      const { error: showError } = useAlertReducer.getState();
      set({ isLoading: false, customerPriceList: [], totalCount: 0 });
      showError(
        error?.response?.data?.message ??
          error?.message ??
          'Failed to fetch customer price list'
      );
    }
  },
}));

export default useCustomerPricingReducer;
