import { formatDateTime } from '../InhouseDriverPortal/tripRows';

// Shared by the Chandling Driver Dashboard and Delivery Management.
export const toJobRow = (job) => ({
    id: job.chandling_delivery_id,
    cardId: job.card_id,
    driverId: job.chandling_driver_id,
    title: job.title || '—',
    location: job.delivery_location || '—',
    vehicle: [job.plate_no, job.vehicle_type].filter(Boolean).join(' · ') || '—',
    deliveredAt: formatDateTime(job.delivered_datetime),
    status: job.status,
    driverName: job.driver_name,
    driverContact: job.driver_contact,
    employeeNo: job.employee_no,
    isRefrigerated: Number(job.is_refrigerated) === 1,
    nextStep: job.next_step,
    steps: job.steps || [],
});
