import { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { Tooltip } from 'react-tooltip';
import {
    FiHome,
    FiClock,
    FiCheckCircle,
    FiLogIn,
    FiLogOut,
    FiCheck,
    FiX,
    FiUpload,
} from 'react-icons/fi';
import PortalDashboard from '../../../components/PortalDashboard';
import SeApprovalUploadModal from '../../KanbanBoard/components/board/SeApprovalUploadModal';
import CustomModal from '../../../components/CustomModal';
import PremiumSelect from '../../../components/form/PremiumSelect';
import useVendorReducer from '../../../store/VendorReducer';
import useHotelPortalReducer from '../../../store/HotelPortalReducer';
import useAlertReducer from '../../../store/AlertReducer';
import '../../../design/scss/prospect-modal.scss';
import '../../../design/scss/modal-designs.scss';
import '../../../design/scss/form-designs.scss';
import '../../../design/scss/general.scss';
import '../../../design/scss/hotel-portal.scss';
import DateTimePickerField from '../../KanbanBoard/CardFormTabs/shared/components/DateTimePickerField';

const ROOM_TYPES = ['Single', 'Twin', 'Double', 'Triple'];

const formatDate = (value) => {
    if (!value) return '—';
    const parsed = dayjs(value);
    return parsed.isValid() ? parsed.format('DD/MM/YYYY') : value;
};

// API datetimes ("YYYY-MM-DD HH:mm:ss") -> the { date, time } parts DateTimePickerField works with.
const toDateTimeParts = (value) => {
    const parsed = value ? dayjs(value) : null;
    return parsed?.isValid()
        ? { date: parsed.format('YYYY-MM-DD'), time: parsed.format('HH:mm') }
        : { date: '', time: '' };
};

// { date, time } parts -> "YYYY-MM-DD HH:mm:ss"; "" when incomplete.
const toApiDateTime = (parts) =>
    parts?.date && parts?.time ? `${parts.date} ${parts.time}:00` : '';

const statusOf = (row) => (row.status || '').toLowerCase();

const isUploadDisabled = (row) => ['closed', 'completed', 'paid'].includes(statusOf(row));

// Invoice upload opens once the request is completely checked out: status Checked Out, or every crew member
// has a saved check-out (the status can still read Reserved / Checked In until the hotel closes the stay).
const allCrewCheckedOut = (row) =>
    !['pending', 'rejected'].includes(statusOf(row)) &&
    (statusOf(row) === 'checked out' || (row.crew.length > 0 && row.crew.every((crew) => !!crew.checkout_datetime)));

// Attachments arrive as strings or objects; accept the common key names.
const toAttachments = (list) =>
    (Array.isArray(list) ? list : [])
        .map((item) => {
            if (typeof item === 'string') return { name: item.split('/').pop(), url: item };
            const url = item?.url || item?.file_url || item?.file_path || item?.path || '';
            const name = item?.file_name || item?.name || item?.document_name || String(url).split('/').pop();
            return url ? { name, url } : null;
        })
        .filter(Boolean);

const INVOICE_UPLOAD_FIELDS = [
    { name: 'files', label: 'Attach invoices', required: true, accept: '.pdf,.jpg,.jpeg,.jpe', formatsHint: 'PDF, JPG, JPEG', multiple: true },
];

// Invoice Status Overview is hidden for now; flip to true to show it again.
const SHOW_INVOICE_STATUS = false;

function HotelDashboard() {
    const {
        isHotelDashboardLoading,
        hotelDashboardData,
        isHotelOrdersLoading,
        hotelOrdersData,
        getHotelDashboard,
        getHotelOrders,
        uploadInvoice,
        isUploadingInvoice,
    } = useVendorReducer();
    const {
        isResponding,
        respondHotelRequest,
        updateConfirmationDetails,
    } = useHotelPortalReducer();

    // Room edits and stay edits are keyed by hotel_request_crew_id; untouched crew fall back to the API values.
    const [roomEdits, setRoomEdits] = useState({});
    const [stayEdits, setStayEdits] = useState({});
    // Crew whose room was autosaved this session; opens check-out without waiting for a reload.
    const [savedRooms, setSavedRooms] = useState({});
    // Request id whose last autosave succeeded; drives the inline "Auto saved" note instead of a popup.
    const [autoSavedRequestId, setAutoSavedRequestId] = useState(null);
    const saveTimersRef = useRef({});

    // Invoice upload modal: showUploadModal (open flag) + selectedUploadRow (the order being invoiced).
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [selectedUploadRow, setSelectedUploadRow] = useState(null);
    const [uploadInvoiceError, setUploadInvoiceError] = useState('');

    // Confirm modal: showConfirmModal (open flag) + selectedConfirmRow (the pending order being confirmed).
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [selectedConfirmRow, setSelectedConfirmRow] = useState(null);

    // Reject modal: showRejectModal (open flag) + selectedRejectRow (the order being rejected).
    const [showRejectModal, setShowRejectModal] = useState(false);
    const [selectedRejectRow, setSelectedRejectRow] = useState(null);
    const [rejectReason, setRejectReason] = useState('');

    useEffect(() => () => {
        Object.values(saveTimersRef.current).forEach((timer) => window.clearTimeout(timer));
    }, []);

    useEffect(() => {
        getHotelDashboard();
        getHotelOrders();
    }, [getHotelDashboard, getHotelOrders]);

    const closeUploadModal = () => {
        setShowUploadModal(false);
        setSelectedUploadRow(null);
        setUploadInvoiceError('');
    };

    const reload = () => {
        getHotelDashboard();
        getHotelOrders();
    };

    const getRoomValue = (crew, field) => roomEdits[crew.hotel_request_crew_id]?.[field] ?? crew[field] ?? '';

    // Reserved rows autosave a crew member's room once both room no and type are filled.
    const handleRoomChange = (row, crew, field, value) => {
        const id = crew.hotel_request_crew_id;
        setRoomEdits((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
        if (statusOf(row) !== 'reserved') return;

        const timerKey = `room-${id}`;
        window.clearTimeout(saveTimersRef.current[timerKey]);
        const room = { room_no: getRoomValue(crew, 'room_no'), room_type: getRoomValue(crew, 'room_type'), [field]: value };
        const roomNo = String(room.room_no).trim();
        const checkIn = toApiDateTime(getStayValue(row, crew, 'checkin_datetime'));
        const checkOut = toApiDateTime(getStayValue(row, crew, 'checkout_datetime'));
        if (!roomNo || !room.room_type) return;
        saveTimersRef.current[timerKey] = window.setTimeout(async () => {
            delete saveTimersRef.current[timerKey];
            const saved = await updateConfirmationDetails({
                hotel_request_id: Number(row.hotelRequestId) || row.hotelRequestId,
                rooms: [
                    {
                        hotel_request_crew_id: Number(id) || id,
                        room_no: roomNo,
                        room_type: room.room_type,
                        ...(checkIn ? { checkin_datetime: checkIn } : {}),
                        ...(checkOut ? { checkout_datetime: checkOut } : {}),
                    },
                ],
            });
            if (saved) {
                setSavedRooms((prev) => ({ ...prev, [id]: true }));
                setAutoSavedRequestId(row.hotelRequestId);
            }
        }, 800);
    };

    const getStayValue = (row, crew, field) =>
        stayEdits[crew.hotel_request_crew_id]?.[field] ?? toDateTimeParts(crew[field] ?? row[field]);

    const dropStayEdit = (crewId) =>
        setStayEdits((prev) => {
            const next = { ...prev };
            delete next[crewId];
            return next;
        });

    const handleStayChange = (row, crew, field, parts) => {
        const crewId = crew.hotel_request_crew_id;
        const stay = {
            checkin_datetime: getStayValue(row, crew, 'checkin_datetime'),
            checkout_datetime: getStayValue(row, crew, 'checkout_datetime'),
            [field]: parts,
        };
        setStayEdits((prev) => ({ ...prev, [crewId]: stay }));

        window.clearTimeout(saveTimersRef.current[crewId]);
        const checkIn = toApiDateTime(stay.checkin_datetime);
        const checkOut = toApiDateTime(stay.checkout_datetime);
        if (!(field === 'checkin_datetime' ? checkIn : checkOut)) return;
        if (checkIn && checkOut && !dayjs(checkOut).isAfter(dayjs(checkIn))) {
            useAlertReducer.getState().error('Check-out must be after check-in.');
            return;
        }
        // The picker emits on each segment; save once the user pauses.
        saveTimersRef.current[crewId] = window.setTimeout(async () => {
            delete saveTimersRef.current[crewId];
            const saved = await updateConfirmationDetails({
                hotel_request_id: Number(row.hotelRequestId) || row.hotelRequestId,
                rooms: [
                    {
                        hotel_request_crew_id: Number(crewId) || crewId,
                        ...(checkIn ? { checkin_datetime: checkIn } : {}),
                        ...(checkOut ? { checkout_datetime: checkOut } : {}),
                    },
                ],
            });
            if (saved) setAutoSavedRequestId(row.hotelRequestId);
            else dropStayEdit(crewId);
        }, 600);
    };

    // The back end needs a room for every crew member on each confirm, so both confirming a pending
    // request and updating a reserved one go through here.
    const handleSubmitRooms = async (row) => {
        if (isResponding) return;
        if (!row.crew.length) {
            useAlertReducer.getState().error('This request has no crew members.');
            return;
        }
        const isReserved = statusOf(row) === 'reserved';
        const rooms = [];
        for (const crew of row.crew) {
            const roomNo = String(getRoomValue(crew, 'room_no')).trim();
            const roomType = getRoomValue(crew, 'room_type');
            if (!roomNo || !roomType) {
                useAlertReducer
                    .getState()
                    .error(`Enter room no and room type for ${crew.crew_name || 'every crew member'}.`);
                return;
            }
            rooms.push({
                hotel_request_crew_id: Number(crew.hotel_request_crew_id) || crew.hotel_request_crew_id,
                room_no: roomNo,
                room_type: roomType,
            });
        }
        const payload = {
            hotel_request_id: Number(row.hotelRequestId) || row.hotelRequestId,
            rooms,
        };
        // respond_hotel_request only confirms a Pending request; a Reserved one is updated per crew.
        const ok = isReserved
            ? await updateConfirmationDetails(payload)
            : await respondHotelRequest({ ...payload, action: 'confirm' });
        if (ok) {
            if (isReserved) useAlertReducer.getState().success('Room details updated.');
            setShowConfirmModal(false);
            setSelectedConfirmRow(null);
            setRoomEdits({});
            reload();
        }
    };

    const closeConfirmModal = () => {
        if (isResponding) return;
        setShowConfirmModal(false);
        setSelectedConfirmRow(null);
        setRoomEdits({});
    };

    const closeRejectModal = () => {
        if (isResponding) return;
        setShowRejectModal(false);
        setSelectedRejectRow(null);
        setRejectReason('');
    };

    const handleReject = async () => {
        const reason = rejectReason.trim();
        if (!reason || !selectedRejectRow || isResponding) return;
        const ok = await respondHotelRequest({
            hotel_request_id: Number(selectedRejectRow.hotelRequestId) || selectedRejectRow.hotelRequestId,
            action: 'reject',
            rejection_reason: reason,
        });
        if (ok) {
            setShowRejectModal(false);
            setSelectedRejectRow(null);
            setRejectReason('');
            reload();
        }
    };

    const summaryCards = useMemo(() => {
        const requests = hotelDashboardData?.requests ?? {};
        return [
            {
                title: 'Total Bookings',
                value: String(requests.total ?? 0),
                icon: <FiHome />,
                color: '#00368c',
            },
            {
                title: 'Awaiting Confirmation',
                value: String(requests.awaiting_confirmation ?? 0),
                icon: <FiClock />,
                color: '#f59e0b',
            },
            {
                title: 'Confirmed Bookings',
                value: String(requests.confirmed ?? 0),
                icon: <FiCheckCircle />,
                color: '#3b82f6',
            },
            {
                title: 'Checked In',
                value: String(requests.checked_in ?? 0),
                icon: <FiLogIn />,
                color: '#10b981',
            },
            {
                title: 'Checked Out',
                value: String(requests.checked_out ?? 0),
                icon: <FiLogOut />,
                color: '#6b7280',
            },
        ];
    }, [hotelDashboardData]);

    const statusCards = useMemo(
        () => [
            { label: 'Pending', value: hotelDashboardData?.invoice_status?.pending ?? 0, statusClass: 'status-pending' },
            { label: 'Approved', value: hotelDashboardData?.invoice_status?.approved ?? 0, statusClass: 'status-approved' },
            { label: 'Rejected', value: hotelDashboardData?.invoice_status?.rejected ?? 0, statusClass: 'status-rejected' },
            { label: 'Paid', value: hotelDashboardData?.invoice_status?.paid ?? 0, statusClass: 'status-paid' },
        ],
        [hotelDashboardData]
    );

    const tableColumns = [
        { label: 'Order Date', key: 'orderDate' },
        { label: 'Company', key: 'company' },
        {
            label: 'Attachments',
            key: 'attachments',
            render: (row) =>
                row.attachments.length ? (
                    row.attachments.map((file, i) => (
                        <a
                            key={`${file.url}-${i}`}
                            className="hotel-attachment-link"
                            href={file.url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {file.name}
                        </a>
                    ))
                ) : (
                    '—'
                ),
        },
        { label: 'Status', key: 'status', isStatus: true },
        {
            label: 'Action',
            key: 'action',
            render: (row) =>
                statusOf(row) === 'pending' ? (
                    <div className="hotel-row-actions">
                        <button
                            type="button"
                            className="hotel-action-btn hotel-action-btn--primary"
                            disabled={isResponding}
                            onClick={(e) => {
                                e.stopPropagation();
                                setSelectedConfirmRow(row);
                                setShowConfirmModal(true);
                            }}
                        >
                            <FiCheck />
                            Confirm Reservation
                        </button>
                        <button
                            type="button"
                            className="hotel-action-btn hotel-action-btn--danger"
                            disabled={isResponding}
                            onClick={(e) => {
                                e.stopPropagation();
                                setSelectedRejectRow(row);
                                setShowRejectModal(true);
                            }}
                        >
                            <FiX />
                            Reject
                        </button>
                    </div>
                ) : allCrewCheckedOut(row) && !isUploadDisabled(row) ? (
                    <>
                        <Tooltip id="upload-invoice" place="top" content="Upload Invoice" />
                        <div className="actions">
                            <span
                                data-tooltip-id="upload-invoice"
                                className="edit hotel-upload-invoice"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedUploadRow(row);
                                    setShowUploadModal(true);
                                }}
                            >
                                <FiUpload />
                            </span>
                        </div>
                    </>
                ) : (
                    '—'
                ),
        },
    ];

    const tableRows = useMemo(
        () =>
            (hotelOrdersData || []).map((order) => ({
                hotelRequestId: order.hotel_request_id,
                checkin_datetime: order.checkin_datetime,
                checkout_datetime: order.checkout_datetime,
                poNo: order.po_number,
                company: order.company,
                amount: order.amount,
                purchaseOrderId: order.purchase_order_id,
                orderDate: formatDate(order.order_date),
                status: order.status,
                attachments: toAttachments(order.attachments),
                crew: order.crew || [],
            })),
        [hotelOrdersData]
    );

    const renderCrewTable = (row) => {
        const isReserved = statusOf(row) === 'reserved';
        const showRooms = isReserved || ['checked in', 'checked out'].includes(statusOf(row));
        const colCount = showRooms ? 8 : 5;
        return (
            <div className="vendor-table-scroll">
                <table className="vendor-table hotel-crew-table">
                    <thead>
                        <tr>
                            <th>Crew Name</th>
                            <th>Rank</th>
                            <th>Nationality</th>
                            <th>Passport No</th>
                            <th>Check In</th>
                            {showRooms && (
                                <>
                                    <th>Room No</th>
                                    <th>Room Type</th>
                                    <th>Check Out</th>
                                </>
                            )}
                        </tr>
                    </thead>
                    <tbody>
                        {row.crew.length ? (
                            row.crew.map((crew, i) => {
                                const checkIn = getStayValue(row, crew, 'checkin_datetime');
                                const checkOut = getStayValue(row, crew, 'checkout_datetime');
                                return (
                                    <tr key={crew.hotel_request_crew_id ?? `${row.hotelRequestId}-${i}`}>
                                        <td>{crew.crew_name || '—'}</td>
                                        <td>{crew.rank || '—'}</td>
                                        <td>{crew.nationality || '—'}</td>
                                        <td>{crew.passport_no || '—'}</td>
                                        {isReserved ? (
                                            <td className="vendor-crew-datetime-cell">
                                                <DateTimePickerField
                                                    dateValue={checkIn.date}
                                                    timeValue={checkIn.time}
                                                    onDateTimeChange={(next) =>
                                                        handleStayChange(row, crew, 'checkin_datetime', next)
                                                    }
                                                    placeholder="Select check-in"
                                                />
                                            </td>
                                        ) : (
                                            <td>
                                                {checkIn.date ? `${formatDate(checkIn.date)} ${checkIn.time}` : '—'}
                                            </td>
                                        )}
                                        {showRooms && (
                                            !isReserved ? (
                                                <>
                                                    <td>{crew.room_no || '—'}</td>
                                                    <td>{crew.room_type || '—'}</td>
                                                    <td>
                                                        {checkOut.date ? `${formatDate(checkOut.date)} ${checkOut.time}` : '—'}
                                                    </td>
                                                </>
                                            ) : (
                                            <>
                                                <td>
                                                    <input
                                                        type="text"
                                                        className="form-control hotel-crew-input"
                                                        value={getRoomValue(crew, 'room_no')}
                                                        onChange={(e) => handleRoomChange(row, crew, 'room_no', e.target.value)}
                                                        placeholder="Room no"
                                                    />
                                                </td>
                                                <td>
                                                    <PremiumSelect
                                                        className="hotel-crew-input"
                                                        value={getRoomValue(crew, 'room_type')}
                                                        onChange={(e) => handleRoomChange(row, crew, 'room_type', e.target.value)}
                                                        options={ROOM_TYPES.map((type) => ({ value: type, label: type }))}
                                                        placeholder="Select room type"
                                                        searchPlaceholder="Search room type..."
                                                    />
                                                </td>
                                                {/* Check-out opens only once the room no is saved on the server. */}
                                                <td className="vendor-crew-datetime-cell">
                                                    {isReserved && (crew.room_no || savedRooms[crew.hotel_request_crew_id]) ? (
                                                        <DateTimePickerField
                                                            dateValue={checkOut.date}
                                                            timeValue={checkOut.time}
                                                            minDate={checkIn.date || undefined}
                                                            onDateTimeChange={(next) =>
                                                                handleStayChange(row, crew, 'checkout_datetime', next)
                                                            }
                                                            placeholder="Select check-out"
                                                        />
                                                    ) : (
                                                        <span className="hotel-muted">{isReserved ? 'Enter the room first' : '—'}</span>
                                                    )}
                                                </td>
                                            </>
                                            )
                                        )}
                                    </tr>
                                );
                            })
                        ) : (
                            <tr>
                                <td colSpan={colCount} className="hotel-muted">
                                    No crew details available
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
                {isReserved && autoSavedRequestId === row.hotelRequestId && (
                    <div className="hotel-auto-saved">
                        <FiCheckCircle />
                        Auto saved
                    </div>
                )}
            </div>
        );
    };

    return (
        <>
            <PortalDashboard
                title="Hotel Dashboard"
                subtitle="Overview of bookings, check-ins, and guest requests."
                summaryCards={summaryCards}
                statusTitle="Invoice Status Overview"
                statusCards={SHOW_INVOICE_STATUS ? statusCards : []}
                tableTitle="Recent Orders"
                tableColumns={tableColumns}
                tableRows={tableRows}
                isTableLoading={isHotelDashboardLoading || isHotelOrdersLoading}
                emptyMessage="No orders found"
                expandable
                rowKey={(row) => row.hotelRequestId ?? row.poNo}
                renderExpandedRow={renderCrewTable}
            />

            {!!showUploadModal && (
                <SeApprovalUploadModal
                    show={showUploadModal}
                    onClose={closeUploadModal}
                    isSubmitting={isUploadingInvoice}
                    batchTitle={selectedUploadRow?.poNo ? String(selectedUploadRow.poNo) : ''}
                    contextCaption="Order:"
                    title="Upload Invoice"
                    subtitle="Attach the invoice for this order"
                    submitLabel="Upload"
                    fields={INVOICE_UPLOAD_FIELDS}
                    submitError={uploadInvoiceError}
                    onUpload={async ({ files }) => {
                        if (!selectedUploadRow) return;
                        setUploadInvoiceError('');
                        try {
                            await uploadInvoice({
                                purchaseOrderId: selectedUploadRow.purchaseOrderId,
                                invoiceNumber: selectedUploadRow.poNo,
                                invoiceAmount: selectedUploadRow.amount,
                                invoiceDate: dayjs().format('YYYY-MM-DD'),
                                files,
                            });
                        } catch (err) {
                            setUploadInvoiceError(err?.response?.data?.message || err?.message || 'Upload failed. Please try again.');
                            return;
                        }
                        closeUploadModal();
                        reload();
                    }}
                />
            )}

            <CustomModal
                className="invoice-modal-sm"
                dialgName="modal-dialog modal-dialog-centered modal-lg"
                show={showConfirmModal}
                closeModal={closeConfirmModal}
                header={<h1 className="modal-title">Confirm Reservation</h1>}
                body={
                    <div className="modal-body">
                        <div className="lead-form">
                            <p className="hotel-muted">
                                Enter the room details for every crew member, then confirm this reservation.
                            </p>
                            {(selectedConfirmRow?.crew || []).map((crew) => (
                                <div key={crew.hotel_request_crew_id} className="hotel-confirm-crew">
                                    <div className="hotel-confirm-crew__head">
                                        <span className="hotel-confirm-crew__name">{crew.crew_name || '—'}</span>
                                        {!!crew.rank && <span className="hotel-muted">{crew.rank}</span>}
                                    </div>
                                    <div className="row">
                                        <div className="col-md-6 mb-3">
                                            <label className="form-label">
                                                Room No <span className="text-danger">*</span>
                                            </label>
                                            <input
                                                type="text"
                                                className="form-control"
                                                value={getRoomValue(crew, 'room_no')}
                                                onChange={(e) => handleRoomChange(selectedConfirmRow, crew, 'room_no', e.target.value)}
                                                placeholder="Enter room no"
                                            />
                                        </div>
                                        <div className="col-md-6 mb-3">
                                            <label className="form-label">
                                                Room Type <span className="text-danger">*</span>
                                            </label>
                                            <PremiumSelect
                                                value={getRoomValue(crew, 'room_type')}
                                                onChange={(e) => handleRoomChange(selectedConfirmRow, crew, 'room_type', e.target.value)}
                                                options={ROOM_TYPES.map((type) => ({ value: type, label: type }))}
                                                placeholder="Select room type"
                                                searchPlaceholder="Search room type..."
                                            />
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                }
                footer={
                    <div className="modal-footer">
                        <button type="button" className="btn btn-outline" onClick={closeConfirmModal} disabled={isResponding}>
                            Cancel
                        </button>
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => handleSubmitRooms(selectedConfirmRow)}
                            disabled={isResponding}
                        >
                            Confirm
                        </button>
                    </div>
                }
            />

            <CustomModal
                className="invoice-modal-sm"
                dialgName="modal-dialog modal-dialog-centered modal-lg"
                show={showRejectModal}
                closeModal={closeRejectModal}
                header={<h1 className="modal-title">Reject Request</h1>}
                body={
                    <div className="modal-body">
                        <div className="lead-form">
                            <label className="form-label" htmlFor="hotel-reject-reason">
                                Reason <span className="text-danger">*</span>
                            </label>
                            <textarea
                                id="hotel-reject-reason"
                                className="form-control"
                                rows={3}
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="e.g. Fully booked for these dates"
                            />
                        </div>
                    </div>
                }
                footer={
                    <div className="modal-footer">
                        <button type="button" className="btn btn-outline" onClick={closeRejectModal} disabled={isResponding}>
                            Close
                        </button>
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleReject}
                            disabled={!rejectReason.trim() || isResponding}
                        >
                            Reject
                        </button>
                    </div>
                }
            />
        </>
    );
}

export default HotelDashboard;
