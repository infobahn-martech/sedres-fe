import { create } from 'zustand';
import driverPortalService from '../services/driverPortalService';

const useInhouseDriverReducer = create((set, get) => ({
  isTripStatsLoading: false,
  tripStatsError: '',
  tripStatsData: null,

  isRequestsLoading: false,
  requestsError: '',
  requestsData: [],

  // GET_DRIVER_TRIP_STATS_REQUEST / SUCCESS / FAILURE
  getDriverTripStats: async () => {
    try {
      set({ isTripStatsLoading: true, tripStatsError: '' });
      const { data } = await driverPortalService.getDriverTripStats();
      set({
        tripStatsData: data?.data ?? null,
        isTripStatsLoading: false,
      });
    } catch (error) {
      set({
        tripStatsError: error?.response?.data?.message ?? error.message,
        isTripStatsLoading: false,
        tripStatsData: null,
      });
    }
  },

  // GET_REQUESTS_BY_DRIVER_REQUEST / SUCCESS / FAILURE
  getRequestsByDriver: async () => {
    try {
      set({ isRequestsLoading: true, requestsError: '' });
      const { data } = await driverPortalService.getRequestsByDriver();
      set({
        requestsData: data?.data ?? [],
        isRequestsLoading: false,
      });
    } catch (error) {
      set({
        requestsError: error?.response?.data?.message ?? error.message,
        isRequestsLoading: false,
        requestsData: [],
      });
    }
  },

  // Throws on failure so the edit form stays open.
  editStepTime: async (payload) => {
    set({ isUpdatingTripStatus: true });
    try {
      const { data } = await driverPortalService.editStepTime(payload);
      if (data?.status === 'error' || data?.status === false) {
        throw Object.assign(new Error(data?.message), { response: { data } });
      }
      // Reloaded without the table loader, so the expanded trip stays open.
      await driverPortalService
        .getRequestsByDriver()
        .then(({ data: list }) => list?.data && set({ requestsData: list.data }))
        .catch(() => {});
    } finally {
      set({ isUpdatingTripStatus: false });
    }
  },

  isUpdatingTripStatus: false,
  updateTripStatusError: '',

  // UPDATE_TRIP_STATUS_REQUEST / SUCCESS / FAILURE
  updateTripStatus: async ({ transportRequestId, status, tripStatus = status, pickupDatetime, dropOffDatetime }) => {
    try {
      set({ isUpdatingTripStatus: true, updateTripStatusError: '' });
      const { data } = await driverPortalService.updateTripStatus({
        transport_request_id: transportRequestId,
        status,
        pickup_datetime: pickupDatetime,
        drop_offdatetime: dropOffDatetime,
      });
      set({
        isUpdatingTripStatus: false,
        requestsData: get().requestsData.map((req) =>
          req.transport_request_id === transportRequestId
            ? {
                ...req,
                status: data?.trip_status ?? tripStatus,
                driver_status: status,
                pickup_datetime: data?.pickup_datetime ?? (pickupDatetime || req.pickup_datetime),
                drop_offdatetime: data?.drop_offdatetime ?? (dropOffDatetime || req.drop_offdatetime),
              }
            : req
        ),
      });
      // Step times are stamped by the server; reload them without the table loader.
      driverPortalService
        .getRequestsByDriver()
        .then(({ data: list }) => list?.data && set({ requestsData: list.data }))
        .catch(() => {});
    } catch (error) {
      set({
        updateTripStatusError: error?.response?.data?.message ?? error.message,
        isUpdatingTripStatus: false,
      });
      throw error;
    }
  },
}));

export default useInhouseDriverReducer;
