import Gateway from '../gateway/gateway';

/**
 * Confirm or reject a hotel request.
 * confirm: { hotel_request_id, action: 'confirm', rooms?: [{ hotel_request_crew_id, room_no, room_type }] }
 * reject:  { hotel_request_id, action: 'reject', rejection_reason }
 */
const respondHotelRequest = (payload) => Gateway.post('hotel/respond_hotel_request', payload);

/**
 * Per-crew room / check-in / check-out. Every rooms[] field except hotel_request_crew_id is optional.
 * { hotel_request_id, hotel_remarks?, rooms: [{ hotel_request_crew_id, room_no?, room_type?, checkin_datetime?, checkout_datetime? }] }
 */
const updateConfirmationDetails = (payload) => Gateway.post('hotel/update_confirmation_details', payload);

export default { respondHotelRequest, updateConfirmationDetails };
