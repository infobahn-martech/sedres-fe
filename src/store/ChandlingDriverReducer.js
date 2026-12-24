import { create } from 'zustand';
import useAlertReducer from './AlertReducer';
import chandlingDriverService from '../services/chandlingDriverService';

const errMsg = (err) => err?.response?.data?.message ?? err.message;
const alerts = () => useAlertReducer.getState();

const toOptions = (data, idKey, nameKey) =>
  (Array.isArray(data?.data) ? data.data : [])
    .map((r) => ({ value: String(r[idKey] ?? ''), label: String(r[nameKey] ?? '') }))
    .filter((o) => o.value && o.label);

const useChandlingDriverReducer = create((set, get) => {
  // Shared shape for the save/delete actions: toggle busy flag, alert, run callback.
  const mutate = (request) => async ({ cb, ...args }) => {
    try {
      set({ isBeingUpdated: true });
      const { data } = await request(args);
      set({ isBeingUpdated: false });
      alerts().success(data?.message);
      return cb?.();
    } catch (err) {
      set({ isBeingUpdated: false });
      alerts().error(errMsg(err));
    }
  };

  const loadOptions = (key, request, idKey, nameKey) => async () => {
    try {
      const { data } = await request();
      set({ [key]: toOptions(data, idKey, nameKey) });
    } catch (err) {
      alerts().error(errMsg(err));
    }
  };

  return {
    isLoading: false,
    isBeingUpdated: false,
    drivers: [],
    totalCount: 0,
    professionOptions: [],
    vehicleOptions: [],
    nationalityOptions: [],

    getDrivers: async ({ params }) => {
      try {
        set({ isLoading: true });
        const { data } = await chandlingDriverService.getDrivers({ params });
        set({
          drivers: Array.isArray(data?.data) ? data.data : [],
          totalCount: data?.pagination?.total ?? data?.total ?? 0,
          isLoading: false,
        });
      } catch (err) {
        set({ drivers: [], totalCount: 0, isLoading: false });
        alerts().error(errMsg(err));
      }
    },

    saveDriver: mutate(({ formData }) => chandlingDriverService.saveUpdateDriver(formData)),
    deleteDriver: mutate(({ id }) => chandlingDriverService.deleteDriver(id)),

    getProfessionOptions: loadOptions('professionOptions', chandlingDriverService.getProfessions, 'profession_id', 'profession'),
    // Value is the country name: the chandling driver nationality field has always been a string.
    getNationalityOptions: loadOptions('nationalityOptions', chandlingDriverService.getCountries, 'country', 'country'),
    getVehicleOptions: loadOptions('vehicleOptions', chandlingDriverService.getVehicles, 'chandling_vehicle_id', 'plate_no'),

    // Saves a new profession, then refreshes the dropdown so it appears immediately.
    addProfession: async ({ name, cb }) =>
      mutate(({ formData }) => chandlingDriverService.saveUpdateProfession(formData))({
        formData: { profession: name },
        cb: async () => {
          await get().getProfessionOptions();
          cb?.();
        },
      }),
  };
});

export default useChandlingDriverReducer;
