import { useEffect } from 'react';
import { FiNavigation, FiCheckCircle, FiClock, FiMapPin } from 'react-icons/fi';
import PortalDashboard from '../../../components/PortalDashboard';
import useAuthReducer from '../../../store/AuthReducer';
import useChandlingDriverDashboardReducer from '../../../store/ChandlingDriverDashboardReducer';
import { getItem } from '../../../shared/helpers/localStorage';
import JobDetails from '../JobDetails';
import { toJobRow } from '../jobRows';

const JOB_COLUMNS = [
    { label: 'Job', key: 'title' },
    { label: 'Delivery Location', key: 'location' },
    { label: 'Vehicle', key: 'vehicle' },
    { label: 'Delivered At', key: 'deliveredAt' },
    { label: 'Status', key: 'status', isStatus: true },
];

function ChandlingDriverDashboard() {
    const userProfile = useAuthReducer((state) => state.userProfile);
    const { deliveryStats, getDeliveryStats, deliveries, isDeliveriesLoading, getDeliveries } =
        useChandlingDriverDashboardReducer();
    // Falls back to the user id, as the inhouse driver APIs identify the driver that way.
    const driverId = userProfile?.chandling_driver_id ?? getItem('userid');

    useEffect(() => {
        if (!driverId) return;
        getDeliveryStats(driverId);
        getDeliveries(driverId);
    }, [driverId, getDeliveryStats, getDeliveries]);

    const count = (key) => String(deliveryStats?.[key] ?? 0);

    return (
        <PortalDashboard
            title="Chandling Driver Dashboard"
            subtitle="Overview of your assigned, completed, and pending deliveries."
            summaryCards={[
                { title: 'Total Deliveries', value: count('total'), icon: <FiNavigation />, color: '#00368c' },
                { title: 'Completed Deliveries', value: count('completed'), icon: <FiCheckCircle />, color: '#10b981' },
                { title: 'Pending Deliveries', value: count('pending'), icon: <FiClock />, color: '#f59e0b' },
                { title: 'In Progress Deliveries', value: count('in_progress'), icon: <FiMapPin />, color: '#3b82f6' },
            ]}
            statusTitle="Delivery Status"
            statusCards={[
                { label: 'Active', value: count('active'), statusClass: 'status-pending' },
                { label: 'Assigned', value: count('assigned'), statusClass: 'status-approved' },
                { label: 'Ready for Loading', value: count('ready_for_loading'), statusClass: 'status-pending' },
                { label: 'Arrived at Loading Bay', value: count('arrived_at_loading_bay'), statusClass: 'status-pending' },
                { label: 'Truck Departed', value: count('truck_departed'), statusClass: 'status-pending' },
                { label: 'Truck at Port', value: count('truck_at_port'), statusClass: 'status-pending' },
                { label: 'Delivered', value: count('delivered'), statusClass: 'status-completed' },
                { label: 'Delivered Today', value: count('delivered_today'), statusClass: 'status-completed' },
            ]}
            tableTitle="Recent Jobs"
            tableColumns={JOB_COLUMNS}
            tableRows={deliveries.map(toJobRow)}
            isTableLoading={isDeliveriesLoading}
            emptyMessage="No jobs found"
            expandable
            tableFirstOnMobile
            rowKey={(row) => row.id}
            renderExpandedRow={(row) => <JobDetails row={row} />}
        />
    );
}

export default ChandlingDriverDashboard;
