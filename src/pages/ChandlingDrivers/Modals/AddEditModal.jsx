import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import CustomModal from "../../../components/CustomModal";
import PremiumSelect from "../../../components/form/PremiumSelect";
import useChandlingDriverReducer from "../../../store/ChandlingDriverReducer";
import QuickAddModal from "../../ChandlingVehicles/Modals/QuickAddModal";
import "../../../design/scss/prospect-modal.scss";
import "../../../design/scss/modal-designs.scss";
import "../../../design/scss/form-designs.scss";
import "../../../design/scss/modals/chandling-vehicles/chandling-vehicle-modal.scss";

const EMPTY = {
  employee_no: "", driver_name: "", iqama_no: "", contact_no: "", email: "",
  nationality: "", joining_date: "", profession_id: "", chandling_vehicle_id: "",
};

export function ChandlingDriverModal({ showModal, closeModal, onSuccess }) {
  const { professionOptions, vehicleOptions, nationalityOptions, isBeingUpdated, getProfessionOptions, getVehicleOptions, getNationalityOptions, saveDriver, addProfession } =
    useChandlingDriverReducer((s) => s);

  const [showAddProfession, setShowAddProfession] = useState(false);
  const isEdit = typeof showModal === "object" && !!showModal;
  const editId = isEdit ? showModal.chandling_driver_id : null;

  const { register, handleSubmit, reset, control, formState: { errors } } = useForm({ defaultValues: EMPTY });

  useEffect(() => {
    getProfessionOptions();
    getVehicleOptions();
    getNationalityOptions();
  }, [getProfessionOptions, getVehicleOptions, getNationalityOptions]);

  useEffect(() => {
    if (!isEdit) return reset(EMPTY);
    reset({
      employee_no: showModal.employee_no ?? "",
      driver_name: showModal.driver_name ?? "",
      iqama_no: showModal.iqama_no ?? "",
      contact_no: showModal.contact_no ?? "",
      email: showModal.email ?? "",
      nationality: showModal.nationality ?? "",
      joining_date: (showModal.joining_date ?? "").slice(0, 10),
      profession_id: String(showModal.profession_id ?? ""),
      chandling_vehicle_id: String(showModal.chandling_vehicle_id ?? ""),
    });
  }, [showModal, isEdit, reset]);

  const onSubmit = (d) =>
    saveDriver({
      formData: {
        ...(editId ? { chandling_driver_id: editId } : {}),
        employee_no: d.employee_no.trim(),
        driver_name: d.driver_name.trim(),
        iqama_no: d.iqama_no.trim(),
        contact_no: d.contact_no.trim(),
        email: d.email.trim(),
        nationality: d.nationality.trim(),
        joining_date: d.joining_date,
        profession_id: Number(d.profession_id),
        chandling_vehicle_id: Number(d.chandling_vehicle_id),
      },
      cb: () => {
        closeModal();
        onSuccess?.();
      },
    });

  const textField = (name, label, { required = true, type = "text" } = {}) => (
    <div className="mb-lg-3 mb-sm-0">
      <div className="form-field">
        <div className="form-floating desig-inp">
          <input
            id={`chandling-driver-${name}`}
            type={type}
            className={`form-control ${errors[name] ? "is-invalid" : ""}`}
            placeholder={label}
            {...register(name, required ? { validate: (v) => !!v.trim() || `${label} is required` } : {})}
          />
          <label htmlFor={`chandling-driver-${name}`}>
            {label} {required && <span className="text-danger">*</span>}
          </label>
        </div>
        {errors[name] && <span className="field-error">{errors[name].message}</span>}
      </div>
    </div>
  );

  const selectField = (name, label, options, onAdd, required = true) => (
    <div className="mb-lg-3 mb-sm-0">
      <div className="form-field">
        <div className="chandling-select-row">
          <div className="phone-wrapper">
            <label className="phone-label">{label} {required && <span className="text-danger">*</span>}</label>
            <Controller
              name={name}
              control={control}
              rules={required ? { required: `${label} is required` } : {}}
              render={({ field }) => (
                <PremiumSelect
                  value={field.value ?? ""}
                  onChange={(e) => field.onChange(e.target.value)}
                  options={options}
                  placeholder={`Select ${label}`}
                  disabled={isBeingUpdated}
                  hasError={Boolean(errors[name])}
                />
              )}
            />
          </div>
          {onAdd && (
            <button type="button" className="btn btn-outline chandling-add-btn" title={`Add ${label}`} onClick={onAdd}>
              +
            </button>
          )}
        </div>
        {errors[name] && <span className="field-error">{errors[name].message}</span>}
      </div>
    </div>
  );

  return (
    <>
      <CustomModal
        className="role-modal-sm master-modal-form"
        dialgName="modal-dialog modal-dialog-centered"
        show={!!showModal}
        closeModal={closeModal}
        header={<h1 className="modal-title">{isEdit ? "Edit Chandling Driver" : "Add Chandling Driver"}</h1>}
        body={
          <div className="modal-body">
            <div className="lead-form">
              <form id="chandlingDriverForm" onSubmit={handleSubmit(onSubmit)}>
                {textField("employee_no", "Employee ID")}
                {textField("driver_name", "Driver Name")}
                {textField("iqama_no", "Iqama No")}
                {textField("contact_no", "Mobile No")}
                {textField("email", "Email", { required: false, type: "email" })}
                {selectField("nationality", "Nationality", nationalityOptions, null, false)}
                {textField("joining_date", "Joining Date", { required: false, type: "date" })}
                {selectField("profession_id", "Profession", professionOptions, () => setShowAddProfession(true))}
                {selectField("chandling_vehicle_id", "Vehicle", vehicleOptions)}
              </form>
            </div>
          </div>
        }
        footer={
          <div className="modal-footer">
            <button type="button" className="btn btn-outline" onClick={closeModal} disabled={isBeingUpdated}>
              Close
            </button>
            <button type="submit" form="chandlingDriverForm" className="btn btn-primary" disabled={isBeingUpdated}>
              {isBeingUpdated ? "Saving…" : "Save"}
            </button>
          </div>
        }
      />
      {showAddProfession && (
        <QuickAddModal
          title="Add Profession"
          label="Profession"
          isSaving={isBeingUpdated}
          onClose={() => setShowAddProfession(false)}
          onSave={(name) => addProfession({ name, cb: () => setShowAddProfession(false) })}
        />
      )}
    </>
  );
}
