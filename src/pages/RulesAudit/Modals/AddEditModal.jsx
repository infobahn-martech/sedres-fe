import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import CustomModal from '../../../components/CustomModal';
import '../../../design/scss/prospect-modal.scss';
import '../../../design/scss/modal-designs.scss';
import '../../../design/scss/form-designs.scss';
import '../../../design/scss/transport-company-modal.scss';

// Field keys are provisional — align with the backend payload once the API is available.
const RULE_FIELDS = [
  { name: 'max_driving_hours_per_day', label: 'Max driving hours / day', max: 24, placeholder: 'e.g. 9' },
  { name: 'max_duty_hours_per_day', label: 'Max duty hours / day', max: 24, placeholder: 'e.g. 12' },
  { name: 'min_rest_hours', label: 'Minimum rest hours', max: 24, placeholder: 'e.g. 11' },
  { name: 'max_continuous_driving_hours', label: 'Max continuous driving (hours)', max: 24, placeholder: 'e.g. 4.5' },
  { name: 'continuous_driving_break_min', label: 'Break that resets continuous clock (min)', placeholder: 'e.g. 45' },
  { name: 'port_gate_buffer_min', label: 'Port gate / security buffer (min)', placeholder: 'e.g. 30' },
  { name: 'airport_buffer_min', label: 'Airport buffer (min)', placeholder: 'e.g. 15' },
  { name: 'vehicle_deadhead_cost_weight', label: 'Vehicle deadhead cost weight', placeholder: 'e.g. 0.5' },
  { name: 'accumulated_driving_cost_weight', label: 'Accumulated driving cost weight', placeholder: 'e.g. 0.25' },
  { name: 'lateness_penalty_per_min', label: 'Lateness penalty per minute', placeholder: 'e.g. 5' },
];

const emptyValues = () =>
  RULE_FIELDS.reduce((acc, f) => ({ ...acc, [f.name]: '' }), {});

const toFormValues = (row) =>
  RULE_FIELDS.reduce(
    (acc, f) => ({ ...acc, [f.name]: row?.[f.name] != null ? String(row[f.name]) : '' }),
    {}
  );

export function RulesAuditModal({ showModal, closeModal, onSubmit, isSaving = false }) {
  const isEdit = !!showModal && typeof showModal === 'object';

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm({ defaultValues: emptyValues() });

  useEffect(() => {
    if (!showModal) return;
    reset(isEdit ? toFormValues(showModal) : emptyValues());
  }, [showModal, isEdit, reset]);

  const submit = (data) => {
    const payload = RULE_FIELDS.reduce(
      (acc, f) => ({ ...acc, [f.name]: Number(data[f.name]) }),
      {}
    );
    onSubmit?.(payload, isEdit ? showModal : null);
  };

  const renderHeader = () => (
    <h1 className="modal-title">{isEdit ? 'Edit Scheduling Rules' : 'Add Scheduling Rules'}</h1>
  );

  const renderBody = () => (
    <div className="modal-body transport-company-modal-body">
      <div className="lead-form">
        <form id="rulesAuditForm" onSubmit={handleSubmit(submit)} noValidate>
          <div className="row transport-company-form-row">
            {RULE_FIELDS.map((f) => (
              <div className="col-md-6 mb-3" key={f.name}>
                <div className="transport-field">
                  <div className="form-floating desig-inp">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className={`form-control ${errors[f.name] ? 'is-invalid' : ''}`}
                      placeholder={f.placeholder}
                      disabled={isSaving}
                      {...register(f.name, {
                        required: `${f.label} is required`,
                        validate: (value) => {
                          const n = Number(value);
                          if (Number.isNaN(n)) return 'Enter a valid number';
                          if (n < 0) return 'Value cannot be negative';
                          if (f.max != null && n > f.max) return `Value cannot exceed ${f.max}`;
                          return true;
                        },
                      })}
                    />
                    <label>
                      {f.label} <span className="text-danger">*</span>
                    </label>
                  </div>
                  <div className="transport-field__error">{errors[f.name]?.message}</div>
                </div>
              </div>
            ))}
          </div>
        </form>
      </div>
    </div>
  );

  const renderFooter = () => (
    <div className="modal-footer transport-company-modal-footer">
      <button type="button" className="btn btn-outline" onClick={closeModal} disabled={isSaving}>
        Close
      </button>
      <button type="submit" form="rulesAuditForm" className="btn btn-primary" disabled={isSaving}>
        {isSaving ? 'Saving...' : 'Save rules'}
      </button>
    </div>
  );

  return (
    <CustomModal
      className="fade role-modal-sm modal show transport-company-modal"
      dialgName="modal-dialog modal-dialog-centered modal-xl transport-company-modal-dialog"
      show={!!showModal}
      closeModal={() => closeModal(null)}
      body={renderBody()}
      footer={renderFooter()}
      header={renderHeader()}
    />
  );
}
