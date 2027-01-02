import { useState } from 'react';
import { FiCheckCircle, FiClock, FiTruck, FiUser, FiPhone, FiHash, FiEdit2, FiRotateCcw, FiChevronRight } from 'react-icons/fi';
import useChandlingDriverDashboardReducer from '../../store/ChandlingDriverDashboardReducer';
import { formatDateTime } from '../InhouseDriverPortal/tripRows';
import DateTimePickerField from '../KanbanBoard/CardFormTabs/shared/components/DateTimePickerField';
import { notify } from '../../components/Toaster';
import '../../design/scss/vendor-portal.scss';

const Tile = ({ label, value, icon, tone, action }) => (
    <div className="trip-details__tile position-relative">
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

// Client order: Ready for Loading is shown before Arrived at Loading Bay.
const stepRank = ({ step }) => (/ready.*loading/i.test(step) ? 0 : /arrived.*loading/i.test(step) ? 1 : 2);

const JobDetails = ({ row }) => {
    const { isSavingStep, updateDeliveryStep } = useChandlingDriverDashboardReducer();
    const [isUndoing, setIsUndoing] = useState(false);
    const steps = row.steps.toSorted((a, b) => stepRank(a) - stepRank(b));
    // Falls back to the backend's next_step if it rejects our order, so the driver is never stuck.
    const [isOrderRejected, setIsOrderRejected] = useState(false);
    const nextStep = isOrderRejected ? row.nextStep : row.nextStep && steps.find(({ datetime }) => !datetime)?.step;
    // Only the latest tapped step can be undone, so the undo icon sits on that card.
    const lastTappedStep = steps.findLast(({ datetime }) => datetime)?.step;

    const handleNextStep = async () => {
        if (await updateDeliveryStep({ card_id: row.cardId, driver_status: nextStep }, row.driverId)) {
            notify('Status updated', 'success');
        } else if (nextStep !== row.nextStep) {
            setIsOrderRejected(true);
        }
    };
    const [editing, setEditing] = useState(null); // step name
    const editingStep = row.steps.find(({ step }) => step === editing);

    return (
        <div className="trip-details">
            <div className="trip-details__tiles">
                {steps.map(({ step, datetime }) => (
                    <Tile
                        key={step}
                        label={step}
                        value={formatDateTime(datetime)}
                        icon={datetime ? <FiCheckCircle /> : <FiClock />}
                        tone={datetime ? 'green' : 'amber'}
                        action={datetime ? (
                            <div className="d-flex flex-column gap-2 ms-auto">
                                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setEditing(step)} aria-label={`Edit ${step} time`}>
                                    <FiEdit2 />
                                </button>
                                {step === lastTappedStep && (
                                    <button type="button" className="btn btn-link btn-sm p-0 text-danger" onClick={() => setIsUndoing(true)} disabled={isSavingStep} aria-label={`Undo ${step}`} title="Undo last step">
                                        <FiRotateCcw />
                                    </button>
                                )}
                            </div>
                        ) : step === nextStep && (
                            // stretched-link makes the whole card clickable.
                            <button type="button" className="btn btn-link btn-sm p-0 ms-auto stretched-link" onClick={handleNextStep} disabled={isSavingStep} aria-label={`Mark ${step}`}>
                                <FiChevronRight />
                            </button>
                        )}
                    />
                ))}
            </div>
            {editingStep && <EditStepTime key={editing} row={row} {...editingStep} onClose={() => setEditing(null)} />}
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

export default JobDetails;
