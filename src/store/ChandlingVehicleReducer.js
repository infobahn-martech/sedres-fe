import { create } from 'zustand';
import useAlertReducer from './AlertReducer';
import chandlingVehicleService from '../services/chandlingVehicleService';

const errMsg = (err) => err?.response?.data?.message ?? err.message;

const toOptions = (data, idKeys, nameKeys) => {
  const raw = data?.data ?? data?.list ?? [];
  return (Array.isArray(raw) ? raw : [])
    .map((r) => ({
      value: String(idKeys.map((k) => r[k]).find((v) => v != null) ?? ''),
      label: String(nameKeys.map((k) => r[k]).find((v) => v != null) ?? ''),
    }))
    .filter((o) => o.value && o.label);
};

const useChandlingVehicleReducer = create((set) => ({
  isLoading: false,
  isBeingUpdated: false,
  vehicles: [],
  totalCount: 0,
  makeOptions: [],
  typeOptions: [],

  getVehicles: async ({ params }) => {
    try {
      set({ isLoading: true });
      const { data } = await chandlingVehicleService.getVehicles({ params });
      const list = data?.data ?? [];
      set({
        vehicles: Array.isArray(list) ? list : [],
        totalCount: data?.pagination?.total ?? data?.total ?? 0,
        isLoading: false,
      });
    } catch (err) {
      set({ vehicles: [], totalCount: 0, isLoading: false });
      useAlertReducer.getState().error(errMsg(err));
    }
  },

  saveVehicle: async ({ formData, cb }) => {
    try {
      set({ isBeingUpdated: true });
      const { data } = await chandlingVehicleService.saveUpdateVehicle(formData);
      set({ isBeingUpdated: false });
      useAlertReducer.getState().success(data?.message);
      cb?.();
    } catch (err) {
      set({ isBeingUpdated: false });
      useAlertReducer.getState().error(errMsg(err));
    }
  },

  deleteVehicle: async ({ id, cb }) => {
    try {
      set({ isBeingUpdated: true });
      const { data } = await chandlingVehicleService.deleteVehicle(id);
      set({ isBeingUpdated: false });
      useAlertReducer.getState().success(data?.message);
      cb?.();
    } catch (err) {
      set({ isBeingUpdated: false });
      useAlertReducer.getState().error(errMsg(err));
    }
  },

  getMakeOptions: async () => {
    try {
      const { data } = await chandlingVehicleService.getVehicleMakes();
      set({
        makeOptions: toOptions(data, ['vehicle_make_id'], ['make_name']),
      });
    } catch (err) {
      useAlertReducer.getState().error(errMsg(err));
    }
  },

  getTypeOptions: async () => {
    try {
      const { data } = await chandlingVehicleService.getVehicleTypes();
      set({
        typeOptions: toOptions(data, ['chandling_vehicle_type_id'], ['vehicle_type']),
      });
    } catch (err) {
      useAlertReducer.getState().error(errMsg(err));
    }
  },

  // Saves a new make, then refreshes the dropdown so it appears immediately.
  addMake: async ({ name, cb }) => {
    try {
      set({ isBeingUpdated: true });
      const { data } = await chandlingVehicleService.saveUpdateVehicleMake({ make_name: name });
      set({ isBeingUpdated: false });
      useAlertReducer.getState().success(data?.message);
      await useChandlingVehicleReducer.getState().getMakeOptions();
      cb?.();
    } catch (err) {
      set({ isBeingUpdated: false });
      useAlertReducer.getState().error(errMsg(err));
    }
  },

  addType: async ({ name, cb }) => {
    try {
      set({ isBeingUpdated: true });
      const { data } = await chandlingVehicleService.saveUpdateVehicleType({ vehicle_type: name });
      set({ isBeingUpdated: false });
      useAlertReducer.getState().success(data?.message);
      await useChandlingVehicleReducer.getState().getTypeOptions();
      cb?.();
    } catch (err) {
      set({ isBeingUpdated: false });
      useAlertReducer.getState().error(errMsg(err));
    }
  },
}));

export default useChandlingVehicleReducer;
