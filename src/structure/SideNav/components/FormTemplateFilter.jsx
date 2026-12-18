import { useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import useFormTemplateReducer from '../../../store/FormTemplateReducer';
import SearchableSelect from '../../../components/form/SearchableSelect';

// "Show fields from template" dropdown shown above every custom-field list. Custom fields are
// copied per form template, so the same field name repeats until one template is picked; the
// chosen template_id is sent with the custom-field request and is not saved with the rule.
// The choices come from form_template/all_templates and are labelled by template_desc.
function FormTemplateFilter({ show, boardId, value, onChange }) {
  const allTemplates = useFormTemplateReducer((s) => s.allTemplates);
  const getAllTemplates = useFormTemplateReducer((s) => s.getAllTemplates);

  // all_templates requires a board_id, so nothing is listed until a board is picked.
  useEffect(() => {
    if (show && boardId) getAllTemplates(boardId);
  }, [show, boardId]);

  const options = useMemo(
    () => (allTemplates ?? []).map((tpl) => ({
      value: String(tpl.template_id),
      label: tpl.template_desc || tpl.template_name,
    })),
    [allTemplates]
  );

  // There is no "all templates" choice, so the first template is picked by default.
  useEffect(() => {
    if (show && options.length > 0 && value === '') onChange(options[0].value);
  }, [show, options, value]);

  return (
    <div className="br-property-board-filter flex-fill">
      <span className="br-property-board-filter-label">Show fields from template:</span>
      <div className="br-property-board-filter-row">
        <div className="flex-fill">
          <SearchableSelect
            value={value}
            onChange={(e) => onChange(e.target.value)}
            options={options}
            menuPortalTarget={document.body}
            menuPlacement="auto"
          />
        </div>
      </div>
    </div>
  );
}

FormTemplateFilter.propTypes = {
  show: PropTypes.bool,
  boardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
};

export default FormTemplateFilter;
