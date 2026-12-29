import { useState } from 'react';
import dayjs from 'dayjs';
import { notify } from '../Toaster';
import { FiCheckCircle, FiClock, FiMapPin, FiCheck, FiActivity, FiEdit2 } from 'react-icons/fi';
import DateTimePickerField from '../../pages/KanbanBoard/CardFormTabs/shared/components/DateTimePickerField';
import '../../design/scss/pages/dashboard/dashboard-content.scss';
import '../../design/scss/vendor-portal.scss';

const TRIP_STATUS_OPTIONS = [
    { value: 'Pending', tone: 'amber', icon: <FiClock /> },
    { value: 'In Progress', tone: 'blue', icon: <FiActivity /> },
    { value: 'Completed', tone: 'green', icon: <FiCheckCircle /> },
];

const hasValue = (value) => value != null && value !== '' && value !== '—';

const EMPTY_PARTS = { date: '', time: '' };

/** API datetime → DateTimePickerField parts (empty when unset / SQL zero date). */
const toPickerParts = (value) => {
    if (!value) return EMPTY_PARTS;
    const parsed = dayjs(value);
    if (!parsed.isValid() || parsed.year() < 1900) return EMPTY_PARTS;
    return { date: parsed.format('YYYY-MM-DD'), time: parsed.format('HH:mm') };
};

/** DateTimePickerField parts → API datetime ('' when not fully set). */
const toApiValue = ({ date, time }) => (date && time ? `${date} ${time}:00` : '');

const formatParts = (parts) => toDayjs(parts)?.format('DD/MM/YYYY HH:mm') ?? '—';

const toDayjs = (parts) => (parts.date && parts.time ? dayjs(`${parts.date} ${parts.time}`) : null);

/**
 * Matches the API status case-insensitively to one of the selectable options, either by its value
 * or by `restores` (the trip status that the option stands for after a reload).
 */
const normalizeStatus = (status, options) => {
    const wanted = String(status || '').toLowerCase();
    const match =
        options.find(({ value }) => value.toLowerCase() === wanted) ??
        options.find(({ restores }) => restores?.toLowerCase() === wanted);
    return match?.value ?? status;
};

/** Correction form for one tapped time; `onSave` must throw on failure. */
function EditStepTime({ step, time, isSaving, onSave, onClose }) {
    const [parts, setParts] = useState(() => toPickerParts(time));
    const [reason, setReason] = useState('');

    const handleSave = async () => {
        if (!parts.date || !parts.time || !reason.trim()) {
            notify('Enter the date, time and reason', 'error');
            return;
        }
        try {
            await onSave({ step, datetime: `${parts.date} ${parts.time}`, reason: reason.trim() });
            notify('Time updated', 'success');
            onClose();
        } catch (error) {
            const message = error?.response?.data?.message;
            notify(typeof message === 'string' ? message : 'Failed to update time', 'error');
        }
    };

    return (
        <div className="d-flex flex-column gap-2 mt-2">
            <DateTimePickerField dateValue={parts.date} timeValue={parts.time} onDateTimeChange={setParts} />
            <input className="form-control" aria-label="Reason" placeholder="Reason for the change" value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="d-flex gap-2">
                <button type="button" className="btn btn-primary btn-sm" onClick={handleSave} disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save'}
                </button>
                <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onClose} disabled={isSaving}>
                    Cancel
                </button>
            </div>
        </div>
    );
}

/**
 * Route with editable pickup / drop-off times plus the trip status selector.
 * Shared by the Inhouse Driver trip view and the Transport Company order view.
 * `onSave({ status, pickupDatetime, dropOffDatetime })` must throw on failure.
 * With `tapToSave`, times are read-only, a tap saves at once, steps only go forward, and an option's
 * `stamps` key names the datetime that is set to now and its `time` is shown once reached.
 * With `onEditTime`, tapped times are listed beside the route, the latest one can be corrected, and
 * the previous step can be tapped to go back.
 */
function TripUpdatePanel({ from, to, fromDet, toDet, status, rawPickup, rawDropOff, isSaving, onSave, options = TRIP_STATUS_OPTIONS, tapToSave = false, onEditTime }) {
    const initialStatus = normalizeStatus(status, options);
    const initialPickup = toApiValue(toPickerParts(rawPickup));
    const initialDropOff = toApiValue(toPickerParts(rawDropOff));

    const [selectedStatus, setSelectedStatus] = useState(initialStatus);
    const [pickupParts, setPickupParts] = useState(() => toPickerParts(rawPickup));
    const [dropOffParts, setDropOffParts] = useState(() => toPickerParts(rawDropOff));

    const [editingStep, setEditingStep] = useState(null);

    // Tap-to-save times are read-only here, so always send the saved ones (they change when corrected).
    const pickupValue = tapToSave ? initialPickup : toApiValue(pickupParts);
    const dropOffValue = tapToSave ? initialDropOff : toApiValue(dropOffParts);
    const pickupDayjs = toDayjs(pickupParts);
    const dropOffDayjs = toDayjs(dropOffParts);
    // -1 (nothing matched, e.g. Pending) leaves every step available.
    const currentStep = tapToSave ? options.findIndex(({ value }) => value === selectedStatus) : -1;

    const isUnchanged =
        selectedStatus === initialStatus && pickupValue === initialPickup && dropOffValue === initialDropOff;
    const isDropOffBeforePickup = !!pickupDayjs && !!dropOffDayjs && dropOffDayjs.isBefore(pickupDayjs);

    const save = async (changes) => {
        try {
            await onSave(changes);
            notify('Trip updated successfully', 'success');
            return true;
        } catch (error) {
            const message = error?.response?.data?.message;
            notify(typeof message === 'string' ? message : 'Failed to update trip', 'error');
            return false;
        }
    };

    const handleSave = () => {
        if (isUnchanged) return;
        if (isDropOffBeforePickup) {
            notify('Drop-off time cannot be before pickup time', 'error');
            return;
        }
        save({ status: selectedStatus, pickupDatetime: pickupValue, dropOffDatetime: dropOffValue });
    };

    const handleTap = async ({ value, stamps }) => {
        if (!tapToSave) {
            setSelectedStatus(value);
            return;
        }
        const isGoingBack = options.findIndex((option) => option.value === value) < currentStep;
        if (isGoingBack && !window.confirm(`Change the trip status back to "${value}"?`)) return;
        const previous = selectedStatus;
        setSelectedStatus(value);
        const saved = await save({
            status: value,
            pickupDatetime: pickupValue,
            dropOffDatetime: dropOffValue,
            ...(stamps && !isGoingBack && { [stamps]: dayjs().format('YYYY-MM-DD HH:mm:ss') }),
        });
        if (!saved) setSelectedStatus(previous);
    };

    return (
        <div className="trip-details__top">
            <div className="trip-details__card trip-details__route">
                <div className="trip-details__stop">
                    <span className="trip-details__stop-dot trip-details__stop-dot--from" />
                    <div className="trip-details__stop-body">
                        <div className="trip-details__stop-info">
                            <p className="trip-details__eyebrow">Pickup</p>
                            <p className="trip-details__place">{from || '—'}</p>
                            {hasValue(fromDet) && <p className="trip-details__note">{fromDet}</p>}
                        </div>
                        <div className="trip-details__stop-time">
                            <span className="trip-details__eyebrow">
                                <FiClock /> Pickup time
                            </span>
                            {tapToSave ? (
                                <p className="trip-details__tile-value">{formatParts(toPickerParts(rawPickup))}</p>
                            ) : (
                                <DateTimePickerField
                                    dateValue={pickupParts.date}
                                    timeValue={pickupParts.time}
                                    onDateTimeChange={setPickupParts}
                                    placeholder="Select pickup time"
                                />
                            )}
                        </div>
                    </div>
                </div>
                <div className="trip-details__stop">
                    <span className="trip-details__stop-dot trip-details__stop-dot--to">
                        <FiMapPin />
                    </span>
                    <div className="trip-details__stop-body">
                        <div className="trip-details__stop-info">
                            <p className="trip-details__eyebrow">Drop-off</p>
                            <p className="trip-details__place">{to || '—'}</p>
                            {hasValue(toDet) && <p className="trip-details__note">{toDet}</p>}
                        </div>
                        <div className="trip-details__stop-time">
                            <span className="trip-details__eyebrow">
                                <FiClock /> Drop-off time
                            </span>
                            {tapToSave ? (
                                <p className="trip-details__tile-value">{formatParts(toPickerParts(rawDropOff))}</p>
                            ) : (
                                <DateTimePickerField
                                    dateValue={dropOffParts.date}
                                    timeValue={dropOffParts.time}
                                    onDateTimeChange={setDropOffParts}
                                    minDate={pickupParts.date || undefined}
                                    hasError={isDropOffBeforePickup}
                                    placeholder="Select drop-off time"
                                />
                            )}
                            {isDropOffBeforePickup && (
                                <p className="trip-details__error">Drop-off cannot be before pickup</p>
                            )}
                        </div>
                    </div>
                </div>

                {onEditTime && options.slice(0, currentStep + 1).map(({ value, time }, step) => (
                    <div key={value} className="border-top pt-2 mt-2">
                        <div className="d-flex align-items-center gap-2">
                            <span className="trip-details__eyebrow mb-0">{value}</span>
                            <span className="trip-details__tile-value ms-auto">{formatParts(toPickerParts(time))}</span>
                            {/* Only the latest step can be corrected. */}
                            {step === currentStep && (
                                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setEditingStep(value)} aria-label={`Edit ${value} time`}>
                                    <FiEdit2 />
                                </button>
                            )}
                        </div>
                        {step === currentStep && editingStep === value && (
                            <EditStepTime step={value} time={time} isSaving={isSaving} onSave={onEditTime} onClose={() => setEditingStep(null)} />
                        )}
                    </div>
                ))}
            </div>

            <div className="trip-details__card trip-details__status">
                <p className="trip-details__card-title">Update Trip Status</p>
                <div className={`trip-details__status-options ${tapToSave ? 'flex-column mb-0' : ''}`} role="radiogroup" aria-label="Trip status">
                    {options.map(({ value, tone, icon, stamps, time }, step) => (
                        <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={selectedStatus === value}
                            className={`trip-details__status-pill tone-${tone} ${selectedStatus === value ? 'is-active' : ''} ${step < currentStep ? 'opacity-50' : ''} ${tapToSave ? 'justify-content-center py-2' : ''}`}
                            disabled={tapToSave && (isSaving || (step <= currentStep && !(onEditTime && step === currentStep - 1)))}
                            onClick={() => handleTap({ value, stamps })}
                        >
                            {icon} {value}
                            {toApiValue(toPickerParts(time)) && (
                                <small className="ms-2">{formatParts(toPickerParts(time))}</small>
                            )}
                        </button>
                    ))}
                </div>
                {!tapToSave && (
                    <button
                        type="button"
                        className="trip-details__save"
                        disabled={isSaving || isUnchanged || isDropOffBeforePickup}
                        onClick={handleSave}
                    >
                        <FiCheck /> {isSaving ? 'Saving...' : 'Save Changes'}
                    </button>
                )}
            </div>
        </div>
    );
}

export default TripUpdatePanel;
