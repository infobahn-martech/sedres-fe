import { create } from 'zustand';
import useAlertReducer from './AlertReducer';
import hotelPortalService from '../services/hotelPortalService';

const errorMessage = (err, fallback) => err?.response?.data?.message || err?.message || fallback;

// Both actions resolve true on success so the page can reload its orders.
const useHotelPortalReducer = create((set) => ({
  isResponding: false,
  isUpdatingDetails: false,

  respondHotelRequest: async (payload) => {
    try {
      set({ isResponding: true });
      const { data } = await hotelPortalService.respondHotelRequest(payload);
      if (data?.status === 'error') throw new Error(data.message);
      useAlertReducer.getState().success(data?.message || 'Hotel request updated.');
      return true;
    } catch (err) {
      useAlertReducer.getState().error(errorMessage(err, 'Could not update the hotel request.'));
      return false;
    } finally {
      set({ isResponding: false });
    }
  },

  updateConfirmationDetails: async (payload) => {
    try {
      set({ isUpdatingDetails: true });
      const { data } = await hotelPortalService.updateConfirmationDetails(payload);
      if (data?.status === 'error') throw new Error(data.message);
      return true;
    } catch (err) {
      useAlertReducer.getState().error(errorMessage(err, 'Could not update the stay details.'));
      return false;
    } finally {
      set({ isUpdatingDetails: false });
    }
  },
}));

export default useHotelPortalReducer;
