import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import CustomModal from "../../../components/CustomModal";
import PremiumSelect from "../../../components/form/PremiumSelect";
import useChandlingVehicleReducer from "../../../store/ChandlingVehicleReducer";
import QuickAddModal from "./QuickAddModal";
import "../../../design/scss/prospect-modal.scss";
import "../../../design/scss/modal-designs.scss";
import "../../../design/scss/form-designs.scss";
import "../../../design/scss/modals/chandling-vehicles/chandling-vehicle-modal.scss";

const EMPTY = { plate_no: "", vehicle_make_id: "", model_year: "", chandling_vehicle_type_id: "", color: "" };

export function ChandlingVehicleModal({ showModal, closeModal, onSuccess }) {
  const { makeOptions, typeOptions, isBeingUpdated, getMakeOptions, getTypeOptions, saveVehicle, addMake, addType } =
    useChandlingVehicleReducer((s) => s);

  // 'make' | 'type' | null — which quick-add modal is open
  const [quickAdd, setQuickAdd] = useState(null);

  const isEdit = typeof showModal === "object" && !!showModal;
  const editId = isEdit ? (showModal.chandling_vehicle_id) : null;

  const { register, handleSubmit, reset, control, formState: { errors } } = useForm({ defaultValues: EMPTY });

  useEffect(() => {
    getMakeOptions();
    getTypeOptions();
  }, [getMakeOptions, getTypeOptions]);

  useEffect(() => {
    if (!isEdit) return reset(EMPTY);
    reset({
      plate_no: showModal.plate_no ?? "",
      vehicle_make_id: String(showModal.vehicle_make_id ?? ""),
      model_year: String(showModal.model_year ?? ""),
      chandling_vehicle_type_id: String(showModal.chandling_vehicle_type_id ?? ""),
      color: showModal.color ?? "",
    });
  }, [showModal, isEdit, reset]);

  const onSubmit = (d) =>
    saveVehicle({
      formData: {
        ...(editId ? { chandling_vehicle_id: editId } : {}),
        plate_no: d.plate_no.trim(),
        vehicle_make_id: Number(d.vehicle_make_id),
        model_year: Number(d.model_year),
        chandling_vehicle_type_id: Number(d.chandling_vehicle_type_id),
        color: d.color.trim(),
      },
      cb: () => {
        closeModal();
        onSuccess?.();
      },
    });

  const textField = (name, label) => (
    <div className="mb-lg-3 mb-sm-0">
      <div className="form-field">
        <div className="form-floating desig-inp">
          <input
            id={`chandling-${name}`}
            className={`form-control ${errors[name] ? "is-invalid" : ""}`}
            placeholder={label}
            {...register(name, { required: `${label} is required`, validate: (v) => !!v.trim() || `${label} is required` })}
          />
          <label htmlFor={`chandling-${name}`}>{label} <span className="text-danger">*</span></label>
        </div>
        {errors[name] && <span className="field-error">{errors[name].message}</span>}
      </div>
    </div>
  );

  const selectField = (name, label, options, kind) => (
    <div className="mb-lg-3 mb-sm-0">
      <div className="form-field">
        <div className="chandling-select-row">
          <div className="phone-wrapper">
            <label className="phone-label">{label} <span className="text-danger">*</span></label>
            <Controller
              name={name}
              control={control}
              rules={{ required: `${label} is required` }}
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
          <button
            type="button"
            className="btn btn-outline chandling-add-btn"
            title={`Add ${label}`}
            onClick={() => setQuickAdd(kind)}
          >
            +
          </button>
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
        header={<h1 className="modal-title">{isEdit ? "Edit Chandling Vehicle" : "Add Chandling Vehicle"}</h1>}
        body={
          <div className="modal-body">
            <div className="lead-form">
              <form id="chandlingVehicleForm" onSubmit={handleSubmit(onSubmit)}>
                {textField("plate_no", "Truck No")}
                {selectField("vehicle_make_id", "Vehicle Make", makeOptions, "make")}
                {textField("model_year", "Model Year")}
                {selectField("chandling_vehicle_type_id", "Vehicle Type", typeOptions, "type")}
                {textField("color", "Vehicle Color")}
              </form>
            </div>
          </div>
        }
        footer={
          <div className="modal-footer">
            <button type="button" className="btn btn-outline" onClick={closeModal} disabled={isBeingUpdated}>
              Close
            </button>
            <button type="submit" form="chandlingVehicleForm" className="btn btn-primary" disabled={isBeingUpdated}>
              {isBeingUpdated ? "Saving…" : "Save"}
            </button>
          </div>
        }
      />
      {quickAdd && (
        <QuickAddModal
          title={quickAdd === "make" ? "Add Vehicle Make" : "Add Vehicle Type"}
          label={quickAdd === "make" ? "Vehicle Make" : "Vehicle Type"}
          isSaving={isBeingUpdated}
          onClose={() => setQuickAdd(null)}
          onSave={(name) =>
            (quickAdd === "make" ? addMake : addType)({ name, cb: () => setQuickAdd(null) })
          }
        />
      )}
    </>
  );
}
