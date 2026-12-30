import PremiumSelect from '../../components/form/PremiumSelect';
import '../../design/scss/pages/mwp-management/mwp-management.scss';

export function StatusBadge({ status, label }) {
  return <span className={`mwp-badge mwp-badge--${status}`}>{label}</span>;
}

// Select with a clearing "All ..." entry, for filter bars.
export function FilterSelect({ value, onChange, options, allLabel }) {
  return (
    <div className="mwp-filters__item">
      <PremiumSelect
        value={value}
        onChange={(e) => onChange(e.target.value)}
        options={[{ value: '', label: allLabel }, ...options]}
        placeholder={allLabel}
      />
    </div>
  );
}
