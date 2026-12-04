import { Tooltip } from 'react-tooltip';
import edit from '../../assets/images/edit.svg';

export const RenderAction = ({ onEditClick, row }) => (
    <>
        <Tooltip id="edit" place="top" content="Edit" />
        <div className="actions">
            <span data-tooltip-id="edit" type="button" onClick={() => onEditClick(row)} className="edit">
                <img src={edit} alt="edit" />
            </span>
        </div>
    </>
);

export const RenderText = ({ row, selector }) => <span>{row?.[selector] || '-'}</span>;

export const RenderStatus = ({ row }) => (
    <span>{String(row?.is_active) === '1' ? 'Active' : 'Inactive'}</span>
);
