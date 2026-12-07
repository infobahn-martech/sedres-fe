import { useState } from 'react';

import CommonHeader from '../../components/CommonHeader';
import CustomTable from '../../components/customTable';
import { RulesAuditModal } from './Modals/AddEditModal';
import { RenderAction } from '../TransportCompany/RenderCells';
import { DateFormat } from '../ActivityLog/RenderCells';

const RulesAudit = () => {
  // TODO: replace with reducer/service data once the Rules & audit API endpoints are provided.
  const rulesData = [];
  const isLoading = false;
  const isSaving = false;

  const [params, setParams] = useState({ page: 1, limit: 10 });
  const [showModal, setShowModal] = useState(false);

  const cols = [
    { name: 'Max driving hrs / day', selector: 'max_driving_hours_per_day', width: '180', thclass: 'tb-head', contentClass: 'table-content' },
    { name: 'Max duty hrs / day', selector: 'max_duty_hours_per_day', width: '180', thclass: 'tb-head', contentClass: 'table-content' },
    { name: 'Min rest hrs', selector: 'min_rest_hours', width: '150', thclass: 'tb-head', contentClass: 'table-content' },
    { name: 'Max continuous driving (hrs)', selector: 'max_continuous_driving_hours', width: '200', thclass: 'tb-head', contentClass: 'table-content' },
    {
      name: 'Updated At',
      selector: 'updated_date',
      width: '200',
      thclass: 'tb-head',
      contentClass: 'table-content',
      cell: ({ row }) => DateFormat({ row, selector: 'updated_date' }),
    },
    {
      name: 'Actions',
      selector: 'linksInfo',
      width: '150',
      thclass: 'tb-head',
      contentClass: 'table-content',
      cell: (props) =>
        RenderAction({
          ...props,
          onEditClick: (row) => setShowModal(row),
          // TODO: wire delete once the API endpoint is provided.
          onDeleteClick: () => {},
        }),
    },
  ];

  const handleSubmit = () => {
    // TODO: call add/update API once endpoints are provided; close + refresh in its success callback.
  };

  return (
    <div className="page-body">
      <div className="prospect employee">
        <div className="container-fluid">
          <CommonHeader
            tableTitle="Rules & audit"
            isAddEnabled
            addModalLabel="Add Rules"
            setSearch={() => {}}
            onAddModalClick={() => setShowModal(true)}
            exportTitle="Export"
            exportLoader={false}
          />
        </div>

        <CustomTable
          Sl
          isLoading={isLoading}
          pagination={{ currentPage: params.page, limit: params.limit }}
          tableClasses="px-start"
          columns={cols}
          data={rulesData}
          count={rulesData.length}
          onPageChange={(currentPage) => setParams((prev) => ({ ...prev, page: currentPage }))}
          setLimit={(newLimit) => setParams((prev) => ({ ...prev, limit: newLimit, page: 1 }))}
        />

        {!!showModal && (
          <RulesAuditModal
            showModal={showModal}
            closeModal={() => setShowModal(false)}
            onSubmit={handleSubmit}
            isSaving={isSaving}
          />
        )}
      </div>
    </div>
  );
};

export default RulesAudit;
