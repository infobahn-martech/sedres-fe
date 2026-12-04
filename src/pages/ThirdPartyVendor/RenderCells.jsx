import { Tooltip } from 'react-tooltip';
import edit from '../../assets/images/edit.svg';
import trash from '../../assets/images/delete.svg';

export const RenderAction = ({ onEditClick, onDeleteClick, row }) => (
    <>
        <Tooltip id="edit" place="top" content="Edit" />
        <Tooltip id="delete" place="top" content="Delete" />
        <div className="actions">
            <span data-tooltip-id="edit" type="button" onClick={() => onEditClick(row)} className="edit">
                <img src={edit} alt="edit" />
            </span>
            <span data-tooltip-id="delete" type="button" onClick={() => onDeleteClick(row)} className="delete">
                <img src={trash} alt="delete" />
            </span>
        </div>
    </>
);

export const RenderText = ({ row, selector }) => <span>{row?.[selector] || '-'}</span>;

export const RenderStatus = ({ row }) => (
    <span>{String(row?.is_active) === '1' ? 'Active' : 'Inactive'}</span>
);
