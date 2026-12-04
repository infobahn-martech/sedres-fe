import Gateway from '../gateway/gateway';

// Omit third_party_vendor_id to add a vendor; pass it to update.
const saveVendor = (data) => Gateway.post('/third_party_vendor/save_vendor', data);
const getAllVendors = ({ params }) => Gateway.get('/third_party_vendor/get_all_vendors', { params });
const getVendor = (id) => Gateway.get(`/third_party_vendor/get_vendor/${encodeURIComponent(String(id))}`);
const deleteVendor = (id) => Gateway.delete(`/third_party_vendor/delete_vendor/${encodeURIComponent(String(id))}`);

export default {
  saveVendor,
  getAllVendors,
  getVendor,
  deleteVendor,
};
