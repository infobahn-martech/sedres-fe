import { create } from 'zustand';
import transportContentService from '../services/transportContentService';
import transportCompanyService from '../services/transportCompanyService';
import vehicleService from '../services/vehicleService';

const extractListEnvelope = (response) => {
  const payload = response?.data?.data ?? response?.data ?? response;
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const extractObjectEnvelope = (response) => {
  const payload = response?.data?.data ?? null;
  return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : null;
};

// One in-flight request per transport request id, so overlapping callers share it.
const pendingTransportRequestDetail = new Map();

// The store is shared by every card; only the most recently requested card may write its detail.
let latestCardDetailKey = null;

const useCoordinatorTransportReducer = create((set) => ({
  cardDetail: null,
  // Card id the current `cardDetail` was fetched for (set once that fetch settles).
  cardDetailCardId: null,
  loadingCardDetail: false,
  transportRequestDetail: null,
  loadingTransportRequestDetail: false,
  transportCompanies: [],
  loadingCompanies: false,
  vehicleTypes: [],
  loadingVehicleTypes: false,
  // Drivers per vehicle type id: undefined = not fetched, null = loading or failed.
  driversByVehicleType: {},
  invoiceBranches: [],
  loadingInvoiceBranches: false,
  isSavingTransport: false,

  fetchCardDetail: async (cardId) => {
    if (!cardId) {
      latestCardDetailKey = null;
      set({ cardDetail: null, cardDetailCardId: null, loadingCardDetail: false });
      return;
    }
    const key = String(cardId);
    latestCardDetailKey = key;
    set({ cardDetail: null, cardDetailCardId: null, loadingCardDetail: true });
    try {
      const response = await transportContentService.getTransportRequestCardDetail(cardId);
      if (latestCardDetailKey !== key) return;
      set({ cardDetail: extractObjectEnvelope(response), cardDetailCardId: key, loadingCardDetail: false });
    } catch {
      if (latestCardDetailKey !== key) return;
      set({ cardDetail: null, cardDetailCardId: key, loadingCardDetail: false });
    }
  },

  fetchTransportRequestDetail: async (transportRequestId) => {
    if (!transportRequestId) {
      set({ transportRequestDetail: null, loadingTransportRequestDetail: false });
      return;
    }
    const key = String(transportRequestId);
    if (pendingTransportRequestDetail.has(key)) return pendingTransportRequestDetail.get(key);

    set({ loadingTransportRequestDetail: true });
    const request = (async () => {
      try {
        const response = await transportContentService.getTransportRequestDetail(transportRequestId);
        set({
          transportRequestDetail: extractObjectEnvelope(response),
          loadingTransportRequestDetail: false,
        });
      } catch {
        set({ transportRequestDetail: null, loadingTransportRequestDetail: false });
      } finally {
        pendingTransportRequestDetail.delete(key);
      }
    })();
    pendingTransportRequestDetail.set(key, request);
    return request;
  },

  fetchTransportCompanies: async () => {
    set({ loadingCompanies: true });
    try {
      const response = await transportCompanyService.getTransportCompanyData();
      set({ transportCompanies: extractListEnvelope(response), loadingCompanies: false });
    } catch {
      set({ transportCompanies: [], loadingCompanies: false });
    }
  },

  fetchVehicleTypes: async () => {
    set({ loadingVehicleTypes: true });
    try {
      const response = await vehicleService.getAllTransportVehicles();
      set({ vehicleTypes: extractListEnvelope(response), loadingVehicleTypes: false });
    } catch {
      set({ vehicleTypes: [], loadingVehicleTypes: false });
    }
  },

  fetchInhouseDrivers: async (vehicleTypeId, transportRequestId) => {
    if (!vehicleTypeId) return;
    const put = (list) =>
      set((state) => ({ driversByVehicleType: { ...state.driversByVehicleType, [vehicleTypeId]: list } }));
    put(null);
    try {
      put(extractListEnvelope(await vehicleService.getDriversByVehicleType(vehicleTypeId, transportRequestId)));
    } catch {
      put(null);
    }
  },

  fetchInvoiceBranches: async () => {
    set({ loadingInvoiceBranches: true });
    try {
      const response = await transportContentService.getAllInvoiceBranches();
      set({ invoiceBranches: extractListEnvelope(response), loadingInvoiceBranches: false });
    } catch {
      set({ invoiceBranches: [], loadingInvoiceBranches: false });
    }
  },

  createTransportRequest: async (formData) => {
    set({ isSavingTransport: true });
    try {
      const response = await transportContentService.createTransportRequest(formData);
      set({ isSavingTransport: false });
      return response;
    } catch (err) {
      set({ isSavingTransport: false });
      throw err;
    }
  },

  updateTransportRequestDetail: async (formData) => {
    set({ isSavingTransport: true });
    try {
      const response = await transportContentService.updateTransportRequestDetail(formData);
      set({ isSavingTransport: false });
      return response;
    } catch (err) {
      set({ isSavingTransport: false });
      throw err;
    }
  },
}));

export default useCoordinatorTransportReducer;
