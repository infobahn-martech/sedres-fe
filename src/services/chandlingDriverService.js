import Gateway from '../gateway/gateway';

// Only profession endpoints were specified; driver_list, save_update_driver and
// delete_driver follow the same naming and must be confirmed with backend.
const getDrivers = ({ params: p = {} }) =>
  Gateway.get('/chandling/driver_list', {
    params: { search: p.searchTerm ?? '', page: p.page, limit: p.limit, ...(p.sortBy ? { sort_by: p.sortBy } : {}) },
  });
const saveUpdateDriver = (data) => Gateway.post('/chandling/save_update_driver', data);
const deleteDriver = (id) => Gateway.delete(`/chandling/delete_driver/${id}`);

const getProfessions = () => Gateway.get('/chandling/profession_list', { params: { page: 1, limit: 1000 } });
const saveUpdateProfession = (data) => Gateway.post('/chandling/save_update_profession', data);

const getCountries = () => Gateway.get('/transport/all_country');

const getVehicles = () => Gateway.get('/chandling/vehicle_list', { params: { page: 1, limit: 1000 } });

export default { getDrivers, saveUpdateDriver, deleteDriver, getProfessions, saveUpdateProfession, getVehicles, getCountries };
