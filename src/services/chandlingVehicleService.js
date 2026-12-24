import Gateway from '../gateway/gateway';

// Only make/type endpoints were specified; vehicle_list, save_update_vehicle and
// delete_vehicle follow the same naming and must be confirmed with backend.
const listParams = (p = {}) => ({
  search: p.searchTerm ?? '',
  page: p.page,
  limit: p.limit,
  ...(p.sortBy ? { sort_by: p.sortBy } : {}),
});

const getVehicles = ({ params }) =>
  Gateway.get('/chandling/vehicle_list', { params: listParams(params) });
const saveUpdateVehicle = (data) => Gateway.post('/chandling/save_update_vehicle', data);
const deleteVehicle = (id) => Gateway.delete(`/chandling/delete_vehicle/${id}`); // unconfirmed

const getVehicleMakes = () =>
  Gateway.get('/chandling/vehicle_make_list', { params: { page: 1, limit: 1000 } });
const saveUpdateVehicleMake = (data) => Gateway.post('/chandling/save_update_vehicle_make', data);

const getVehicleTypes = () =>
  Gateway.get('/chandling/vehicle_type_list', { params: { page: 1, limit: 1000 } });
const saveUpdateVehicleType = (data) => Gateway.post('/chandling/save_update_vehicle_type', data);

export default {
  getVehicles,
  saveUpdateVehicle,
  deleteVehicle,
  getVehicleMakes,
  saveUpdateVehicleMake,
  getVehicleTypes,
  saveUpdateVehicleType,
};
