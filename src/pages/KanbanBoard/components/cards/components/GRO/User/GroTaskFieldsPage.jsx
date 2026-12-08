import PropTypes from "prop-types";
import GroDynamicPopoverFields from "./GroDynamicPopoverFields";

/**
 * Task cards with many `task.fields` (e.g. Inward Clearance): the popover's form (header, field
 * grid by row_no / col_no, Cancel / Submit) shown as a page in place of the documents list.
 * Values, validation and saving stay in GROCardView — this only lays the form out.
 */
function GroTaskFieldsPage({
  title,
  order,
  timeObjectFieldsByKey,
  timeObjectsLoading = false,
  values,
  errors,
  existingFiles,
  onChange,
  fileInputRefs,
  onSaveTaskField,
  savingKey = null,
  onCancel,
  onSubmit,
  isSaving = false,
}) {
  return (
    <div className="gro-inward-popover gro-inward-popover--page" role="region" aria-label={title}>
      <div className="gro-inward-popover-body">
        <GroDynamicPopoverFields
          order={order}
          timeObjectFieldsByKey={timeObjectFieldsByKey}
          timeObjectsLoading={timeObjectsLoading}
          values={values}
          errors={errors}
          existingFiles={existingFiles}
          onChange={onChange}
          fileInputRefs={fileInputRefs}
          onSaveTaskField={onSaveTaskField}
          savingKey={savingKey}
          disabled={isSaving}
        />
      </div>
      <div className="gro-inward-popover-footer">
        <button type="button" className="gro-inward-popover-btn-cancel" disabled={isSaving} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="gro-inward-popover-btn-submit"
          disabled={isSaving || timeObjectsLoading}
          onClick={onSubmit}
        >
          {isSaving ? "Saving..." : "Submit"}
        </button>
      </div>
    </div>
  );
}

GroTaskFieldsPage.propTypes = {
  title: PropTypes.string,
  order: PropTypes.arrayOf(PropTypes.shape({ source: PropTypes.string, item: PropTypes.object })),
  timeObjectFieldsByKey: PropTypes.object,
  timeObjectsLoading: PropTypes.bool,
  values: PropTypes.object,
  errors: PropTypes.object,
  existingFiles: PropTypes.object,
  onChange: PropTypes.func.isRequired,
  fileInputRefs: PropTypes.shape({ current: PropTypes.object }),
  onSaveTaskField: PropTypes.func,
  savingKey: PropTypes.string,
  onCancel: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  isSaving: PropTypes.bool,
};

export default GroTaskFieldsPage;
