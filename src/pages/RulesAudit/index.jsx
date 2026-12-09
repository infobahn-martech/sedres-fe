import { useEffect } from 'react';
import { useForm } from 'react-hook-form';

import CommonHeader from '../../components/CommonHeader';
import useDriverRulesReducer from '../../store/DriverRulesReducer';
import '../../design/scss/pages/rules-audit/RulesAudit.scss';

const SECTIONS = [
  {
    title: 'Daily limits',
    description: 'Maximum hours a driver can work within a single day.',
    fields: [
      { name: 'max_driving_hours_day', label: 'Max driving', unit: 'hrs', max: 24, placeholder: '9', hint: 'Total driving time allowed per day.' },
      { name: 'max_duty_hours_day', label: 'Max duty', unit: 'hrs', max: 24, placeholder: '12', hint: 'Driving plus all other on-duty work.' },
    ],
  },
  {
    title: 'Rest & breaks',
    description: 'Mandatory rest and break requirements between driving periods.',
    fields: [
      { name: 'min_rest_hours', label: 'Minimum rest', unit: 'hrs', max: 24, placeholder: '11', hint: 'Off-duty rest required between shifts.' },
      { name: 'max_continuous_driving', label: 'Max continuous driving', unit: 'hrs', max: 24, placeholder: '4.5', hint: 'Driving allowed before a break is required.' },
      { name: 'min_break_minutes', label: 'Minimum break', unit: 'min', placeholder: '45', hint: 'Break that resets the continuous driving clock.' },
    ],
  },
];

const RULE_FIELDS = SECTIONS.flatMap((s) => s.fields);

const toFormValues = (rules) =>
  RULE_FIELDS.reduce(
    (acc, f) => ({ ...acc, [f.name]: rules?.[f.name] != null ? String(rules[f.name]) : '' }),
    {}
  );

const RulesIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

const RulesAudit = () => {
  const { driverRules, getDriverRules, saveDriverRules, isLoading, isSaving, errorMessage } =
    useDriverRulesReducer((state) => state);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm({ defaultValues: toFormValues(null) });

  useEffect(() => {
    getDriverRules();
  }, [getDriverRules]);

  useEffect(() => {
    reset(toFormValues(driverRules));
  }, [driverRules, reset]);

  const onSubmit = (data) => {
    const formData = RULE_FIELDS.reduce((acc, f) => ({ ...acc, [f.name]: Number(data[f.name]) }), {});
    saveDriverRules({ formData });
  };

  const disabled = isLoading || isSaving;

  const renderField = (f) => {
    const error = errors[f.name]?.message;
    const id = `rule-${f.name}`;
    return (
      <div key={f.name}>
        <label htmlFor={id} className="rules-audit__label">
          {f.label}
          <span className="req">*</span>
        </label>
        {isLoading ? (
          <div className="rules-audit__skeleton" />
        ) : (
          <div className={`rules-audit__input-wrap ${error ? 'is-invalid' : ''} ${disabled ? 'is-disabled' : ''}`}>
            <input
              id={id}
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              className="rules-audit__input"
              placeholder={f.placeholder}
              disabled={disabled}
              aria-invalid={!!error}
              aria-describedby={`${id}-msg`}
              {...register(f.name, {
                required: `${f.label} is required`,
                validate: (value) => {
                  const n = Number(value);
                  if (Number.isNaN(n)) return 'Enter a valid number';
                  if (n < 0) return 'Value cannot be negative';
                  if (f.max != null && n > f.max) return `Cannot exceed ${f.max} ${f.unit}`;
                  return true;
                },
              })}
            />
            <span className="rules-audit__unit">{f.unit}</span>
          </div>
        )}
        <div id={`${id}-msg`} className={error ? 'rules-audit__error' : 'rules-audit__hint'}>
          {error || f.hint}
        </div>
      </div>
    );
  };

  return (
    <div className="page-body">
      <div className="prospect employee rules-audit">
        <div className="container-fluid">
          <CommonHeader tableTitle="Rules & audit" isAddEnabled={false} hideSearch />
        </div>

        <div className="container-fluid">
          {errorMessage && !isLoading && (
            <div className="rules-audit__alert" role="alert">
              <span>Couldn&apos;t load driver rules. {errorMessage}</span>
              <button type="button" className="btn btn-link p-0" onClick={getDriverRules}>
                Retry
              </button>
            </div>
          )}

          <form className="rules-audit__card" onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className="rules-audit__card-head">
              <div className="rules-audit__icon">
                <RulesIcon />
              </div>
              <div>
                <h2 className="rules-audit__title">Driver hours of service</h2>
                <p className="rules-audit__subtitle">
                  These limits are applied when scheduling and assigning drivers.
                </p>
              </div>
            </div>

            <div className="rules-audit__body">
              {SECTIONS.map((section) => (
                <section className="rules-audit__section" key={section.title}>
                  <div className="rules-audit__section-head">
                    <h3 className="rules-audit__section-title">{section.title}</h3>
                    <p className="rules-audit__section-desc">{section.description}</p>
                  </div>
                  <div className="rules-audit__grid">{section.fields.map(renderField)}</div>
                </section>
              ))}
            </div>

            <div className="rules-audit__footer">
              <span className={`rules-audit__status ${isDirty ? 'is-dirty' : ''}`}>
                {isDirty
                  ? 'You have unsaved changes'
                  : driverRules
                    ? 'All changes saved'
                    : 'No rules configured yet'}
              </span>
              <div className="rules-audit__actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => reset(toFormValues(driverRules))}
                  disabled={disabled || !isDirty}
                >
                  Discard
                </button>
                <button type="submit" className="btn btn-primary" disabled={disabled || !isDirty}>
                  {isSaving ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default RulesAudit;
