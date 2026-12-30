import { useEffect, useState } from 'react';
import CommonHeader from '../../../components/CommonHeader';
import CustomTable from '../../../components/customTable';
import useAuthReducer from '../../../store/AuthReducer';
import useChandlingDriverDashboardReducer from '../../../store/ChandlingDriverDashboardReducer';
import { getItem } from '../../../shared/helpers/localStorage';
import JobDetails from '../JobDetails';
import { toJobRow } from '../jobRows';

const toColumn = (name, selector, width) => ({ name, selector, width, thclass: 'tb-head', contentClass: 'table-content' });

const COLUMNS = [
    toColumn('Job', 'title', '280'),
    toColumn('Delivery Location', 'location', '200'),
    toColumn('Vehicle', 'vehicle', '200'),
    toColumn('Delivered At', 'deliveredAt', '180'),
    {
        ...toColumn('Status', 'status', '150'),
        cell: ({ row }) => (
            <span className={row.status === 'Completed' ? 'status-active' : 'status-pending'}>{row.status || '-'}</span>
        ),
    },
];

const DeliveryManagement = () => {
    const userProfile = useAuthReducer((state) => state.userProfile);
    const { deliveries, deliveriesTotal, deliveriesPage, isDeliveriesLoading, getDeliveries } =
        useChandlingDriverDashboardReducer();
    const [expandedId, setExpandedId] = useState(null);
    // Same driver id fallback as the dashboard.
    const driverId = userProfile?.chandling_driver_id ?? getItem('userid');

    useEffect(() => {
        if (driverId) getDeliveries(driverId);
    }, [driverId, getDeliveries]);

    return (
        <div className="page-body">
            <div className="prospect employee">
                <div className="container-fluid">
                    <CommonHeader tableTitle="Delivery Management" isAddEnabled={false} hideSearch />
                </div>

                <CustomTable
                    Sl
                    pagination={{ currentPage: deliveriesPage, limit: 10 }}
                    columns={COLUMNS}
                    data={deliveries.map(toJobRow)}
                    count={deliveriesTotal}
                    isLoading={isDeliveriesLoading}
                    onPageChange={(page) => getDeliveries(driverId, page)}
                    expandable
                    getRowKey={(row) => row.id}
                    isRowExpanded={(row) => row.id === expandedId}
                    onExpandToggle={(row) => setExpandedId((prev) => (prev === row.id ? null : row.id))}
                    renderExpandedRow={(row) => <JobDetails row={row} />}
                />
            </div>
        </div>
    );
};

export default DeliveryManagement;
