import { useEffect, useState } from 'react';
import { FiNavigation, FiCheckCircle, FiClock, FiMapPin, FiTruck, FiUser, FiPhone, FiHash, FiEdit2 } from 'react-icons/fi';
import PortalDashboard from '../../../components/PortalDashboard';
import useAuthReducer from '../../../store/AuthReducer';
import useChandlingDriverDashboardReducer from '../../../store/ChandlingDriverDashboardReducer';
import { getItem } from '../../../shared/helpers/localStorage';
import { formatDateTime } from '../../InhouseDriverPortal/tripRows';
import DateTimePickerField from '../../KanbanBoard/CardFormTabs/shared/components/DateTimePickerField';
import { notify } from '../../../components/Toaster';

const JOB_COLUMNS = [
    { label: 'Job', key: 'title' },
    { label: 'Delivery Location', key: 'location' },
    { label: 'Vehicle', key: 'vehicle' },
    { label: 'Delivered At', key: 'deliveredAt' },
    { label: 'Status', key: 'status', isStatus: true },
];

const toJobRow = (job) => ({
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

const Tile = ({ label, value, icon, tone, action }) => (
    <div className="trip-details__tile">
        <span className={`stat-icon stat-icon--${tone}`}>{icon}</span>
        <div className="trip-details__tile-text">
            <p className="trip-details__eyebrow">{label}</p>
            <p className="trip-details__tile-value">{value || '—'}</p>
        </div>
        {action}
    </div>
);

// Corrects a step time that was tapped wrong; only steps already reached can be edited.
const EditStepTime = ({ row, step, datetime, onClose }) => {
    const { isSavingStep, editStepTime } = useChandlingDriverDashboardReducer();
    const [savedDate = '', savedTime = ''] = String(datetime).split(' ');
    const [value, setValue] = useState({ date: savedDate, time: savedTime.slice(0, 5) });
    const [reason, setReason] = useState('');

    const handleSave = async () => {
        if (!value.date || !value.time || !reason.trim()) {
            notify('Enter the date, time and reason', 'error');
            return;
        }
        const saved = await editStepTime(
            { card_id: row.cardId, driver_status: step, datetime: `${value.date} ${value.time}`, reason: reason.trim() },
            row.driverId
        );
        if (saved) {
            notify('Time updated', 'success');
            onClose();
        }
    };

    return (
        <div className="trip-details__card">
            <p className="trip-details__card-title">Edit time: {step}</p>
            <div className="row g-2 align-items-center">
                <div className="col-md-4">
                    <DateTimePickerField dateValue={value.date} timeValue={value.time} onDateTimeChange={setValue} />
                </div>
                <div className="col-md-5">
                    <input className="form-control" aria-label="Reason" placeholder="Reason for the change" value={reason} onChange={(e) => setReason(e.target.value)} />
                </div>
                <div className="col-md-3 d-flex gap-2">
                    <button type="button" className="btn btn-primary" onClick={handleSave} disabled={isSavingStep}>
                        {isSavingStep ? 'Saving...' : 'Save'}
                    </button>
                    <button type="button" className="btn btn-outline-secondary" onClick={onClose} disabled={isSavingStep}>
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
};

// Removes a step tapped by mistake.
const UndoStep = ({ row, onClose }) => {
    const { isSavingStep, undoStep } = useChandlingDriverDashboardReducer();
    const [reason, setReason] = useState('');

    const handleUndo = async () => {
        if (!reason.trim()) {
            notify('Enter the reason', 'error');
            return;
        }
        if (await undoStep({ card_id: row.cardId, reason: reason.trim() }, row.driverId)) {
            notify('Step undone', 'success');
            onClose();
        }
    };

    return (
        <div className="trip-details__card">
            <p className="trip-details__card-title">Undo last step</p>
            <div className="row g-2 align-items-center">
                <div className="col-md-9">
                    <input className="form-control" aria-label="Reason" placeholder="Reason for the undo" value={reason} onChange={(e) => setReason(e.target.value)} />
                </div>
                <div className="col-md-3 d-flex gap-2">
                    <button type="button" className="btn btn-danger" onClick={handleUndo} disabled={isSavingStep}>
                        {isSavingStep ? 'Saving...' : 'Undo'}
                    </button>
                    <button type="button" className="btn btn-outline-secondary" onClick={onClose} disabled={isSavingStep}>
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
};

const JobDetails = ({ row }) => {
    const { isSavingStep, updateDeliveryStep } = useChandlingDriverDashboardReducer();
    const [isUndoing, setIsUndoing] = useState(false);
    const hasTappedStep = row.steps.some(({ datetime }) => datetime);

    const handleNextStep = async () => {
        if (await updateDeliveryStep({ card_id: row.cardId, driver_status: row.nextStep }, row.driverId)) {
            notify('Status updated', 'success');
        }
    };
    const [editing, setEditing] = useState(null); // step name
    const editingStep = row.steps.find(({ step }) => step === editing);

    return (
        <div className="trip-details">
            <div className="trip-details__tiles">
                {row.steps.map(({ step, datetime }) => (
                    <Tile
                        key={step}
                        label={step}
                        value={formatDateTime(datetime)}
                        icon={datetime ? <FiCheckCircle /> : <FiClock />}
                        tone={datetime ? 'green' : 'amber'}
                        action={datetime && (
                            <button type="button" className="btn btn-link btn-sm ms-auto p-0" onClick={() => setEditing(step)} aria-label={`Edit ${step} time`}>
                                <FiEdit2 />
                            </button>
                        )}
                    />
                ))}
            </div>
            {editingStep && <EditStepTime key={editing} row={row} {...editingStep} onClose={() => setEditing(null)} />}
        {(row.nextStep || hasTappedStep) && (
            <div className="d-flex gap-2 flex-wrap">
                {row.nextStep && (
                    <button type="button" className="btn btn-primary" onClick={handleNextStep} disabled={isSavingStep}>
                        {isSavingStep ? 'Saving...' : row.nextStep}
                    </button>
                )}
                {hasTappedStep && (
                    <button type="button" className="btn btn-outline-danger" onClick={() => setIsUndoing(true)} disabled={isSavingStep}>
                        Undo last step
                    </button>
                )}
            </div>
        )}
        {isUndoing && <UndoStep row={row} onClose={() => setIsUndoing(false)} />}
            <div className="trip-details__tiles">
                <Tile label="Driver" value={row.driverName} icon={<FiUser />} tone="blue" />
                <Tile label="Contact" value={row.driverContact} icon={<FiPhone />} tone="violet" />
                <Tile label="Employee No" value={row.employeeNo} icon={<FiHash />} tone="blue" />
                <Tile label="Refrigerated" value={row.isRefrigerated ? 'Yes' : 'No'} icon={<FiTruck />} tone="green" />
            </div>
        </div>
    );
};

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
                { label: 'Arrived at Loading Bay', value: count('arrived_at_loading_bay'), statusClass: 'status-pending' },
                { label: 'Ready for Loading', value: count('ready_for_loading'), statusClass: 'status-pending' },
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
            rowKey={(row) => row.id}
            renderExpandedRow={(row) => <JobDetails row={row} />}
        />
    );
}

export default ChandlingDriverDashboard;
