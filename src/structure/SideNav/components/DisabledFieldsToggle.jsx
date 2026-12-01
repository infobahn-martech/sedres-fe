import PropTypes from 'prop-types';

// Label on top, switch below, so it lines up with the board and template filters.
function DisabledFieldsToggle({ checked, onChange }) {
  return (
    <label className="business-rule-form-toggle br-property-disabled-toggle flex-shrink-0">
      <span className="br-property-board-filter-label">Show disabled custom fields</span>
      <span className="br-property-board-filter-row br-property-board-filter-row--toggle">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="business-rule-form-toggle-track" aria-hidden />
      </span>
    </label>
  );
}

DisabledFieldsToggle.propTypes = {
  checked: PropTypes.bool.isRequired,
  onChange: PropTypes.func.isRequired,
};

export default DisabledFieldsToggle;
