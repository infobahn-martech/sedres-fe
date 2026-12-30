import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiTrash2 } from 'react-icons/fi';
import PremiumSelect from '../../components/form/PremiumSelect';
import DeleteConfirmationModal from '../../components/DeleteConfirmationModal';
import useAlertReducer from '../../store/AlertReducer';
import useMwpReminderReducer from '../../store/MwpReminderReducer';
import { toOptions } from './helpers';
import '../../design/scss/pages/dashboard/dashboard-content.scss';

const toForm = (setting, timePresets) => ({
  is_enabled: Number(setting?.is_enabled ?? 1),
  // Saved as a preset key but returned as a time of day.
  send_time: timePresets?.find((p) => p.time === setting?.send_time)?.key ?? setting?.send_time ?? '',
  expired_status_timing: setting?.expired_status_timing ?? 'after_expiry',
  rules: (setting?.rules ?? []).map((r) => ({ days_before: r.days_before, template_id: String(r.template_id) })),
  on_expiry_enabled: Number(setting?.on_expiry_enabled ?? 0),
  on_expiry_template_id: String(setting?.on_expiry_template_id ?? ''),
  after_expiry_enabled: Number(setting?.after_expiry_enabled ?? 0),
  after_every: setting?.after_every ?? 1,
  after_unit: setting?.after_unit ?? 'day',
  after_repeat: setting?.after_repeat ?? 1,
  after_template_id: String(setting?.after_template_id ?? ''),
});

const isPositive = (value) => Number.isInteger(Number(value)) && Number(value) > 0;

const validate = (form) => {
  if (!form.send_time) return 'Select a send time.';
  if (form.rules.some((r) => !isPositive(r.days_before) || !r.template_id))
    return 'Each reminder before expiry needs a number of days and a template.';
  if (new Set(form.rules.map((r) => Number(r.days_before))).size !== form.rules.length)
    return 'Two reminders use the same number of days.';
  if (form.on_expiry_enabled && !form.on_expiry_template_id) return 'Select the on-expiry template.';
  if (form.after_expiry_enabled) {
    if (!isPositive(form.after_every) || !isPositive(form.after_repeat) || !form.after_template_id)
      return 'Complete the after-expiry reminder.';
  }
  return '';
};

function Field({ label, children }) {
  return (
    <div className="mwp-field">
      <span className="mwp-field__label">{label}</span>
      {children}
    </div>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="form-check form-switch">
      <input
        type="checkbox"
        className="form-check-input"
        checked={Boolean(checked)}
        onChange={(e) => onChange(e.target.checked ? 1 : 0)}
      />
      <span className="form-check-label">{label}</span>
    </label>
  );
}

function SettingsTab() {
  const {
    responses,
    loading,
    isSaving,
    getSettingsList,
    getSettingsDetail,
    getTemplates,
    saveSettings,
    deletePortSettings,
  } = useMwpReminderReducer();
  const [portId, setPortId] = useState('0');
  const [form, setForm] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const options = responses.options?.data;
  const timePresets = options?.time_presets;
  const detail = responses.settingsDetail?.data;

  useEffect(() => {
    getSettingsList();
    getTemplates();
  }, [getSettingsList, getTemplates]);

  const loadDetail = useCallback(() => {
    setForm(null);
    getSettingsDetail(portId);
  }, [portId, getSettingsDetail]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (detail && timePresets && String(detail.port_id) === portId) setForm(toForm(detail.setting, timePresets));
  }, [detail, timePresets, portId]);

  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const setRule = (index, changes) =>
    set({ rules: form.rules.map((r, i) => (i === index ? { ...r, ...changes } : r)) });

  const templateOptions = (type) =>
    (responses.templates?.data ?? [])
      .filter((t) => t.reminder_type === type && Number(t.status) === 1)
      .map((t) => ({ value: String(t.template_id), label: t.name }));

  const templateSelect = (type, value, onChange) => (
    <PremiumSelect
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={templateOptions(type)}
      placeholder="Select template"
    />
  );

  const reload = () => {
    getSettingsList();
    loadDetail();
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const problem = validate(form);
    if (problem) {
      useAlertReducer.getState().error(problem);
      return;
    }
    const saved = await saveSettings({
      ...form,
      port_id: Number(portId),
      rules: form.rules.map((r) => ({ days_before: Number(r.days_before), template_id: Number(r.template_id) })),
      on_expiry_template_id: Number(form.on_expiry_template_id) || null,
      after_every: Number(form.after_every),
      after_repeat: Number(form.after_repeat),
      after_template_id: Number(form.after_template_id) || null,
    });
    if (saved) reload();
  };

  const handleDelete = async () => {
    const deleted = await deletePortSettings(portId);
    setShowDeleteModal(false);
    if (deleted) reload();
  };

  return (
    <div className="container-fluid">
      <div className="mwp-filters">
        <div className="mwp-filters__item">
          <PremiumSelect
            value={portId}
            onChange={(e) => setPortId(e.target.value)}
            options={(responses.settingsList?.data ?? []).map((p) => ({
              value: String(p.port_id),
              label: p.has_own ? p.port : `${p.port} (uses default)`,
            }))}
            placeholder="Select port"
          />
        </div>
        {detail?.inherited && <span className="text-muted">Using the default settings. Saving creates its own.</span>}
      </div>

      {!form ? (
        <p className="text-muted">{loading.settingsDetail ? 'Loading...' : 'No settings to show.'}</p>
      ) : (
        <form className="mwp-settings" onSubmit={handleSave}>
          <div className="chart-card mwp-section">
            <div className="chart-header chart-header--row">
              <div>
                <h3 className="chart-title">Reminders</h3>
                <p className="chart-subtitle">Add reminders prior to expiration date</p>
              </div>
              <Toggle label="Reminders enabled" checked={form.is_enabled} onChange={(v) => set({ is_enabled: v })} />
            </div>
            {form.rules.map((rule, index) => (
              <div className="mwp-row mwp-row--center" key={index}>
                <input
                  type="number"
                  min="1"
                  className="form-control mwp-number"
                  aria-label="Days before expiration"
                  placeholder="days"
                  value={rule.days_before}
                  onChange={(e) => setRule(index, { days_before: e.target.value })}
                />
                <span>days prior to expiration</span>
                <div className="mwp-field">
                  {templateSelect('before', rule.template_id, (template_id) => setRule(index, { template_id }))}
                </div>
                <button
                  type="button"
                  className="btn btn-link text-danger"
                  aria-label="Remove reminder"
                  onClick={() => set({ rules: form.rules.filter((_, i) => i !== index) })}
                >
                  <FiTrash2 />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-link p-0"
              onClick={() => set({ rules: [...form.rules, { days_before: '', template_id: '' }] })}
            >
              <FiPlus /> Add Reminder
            </button>
          </div>

          <div className="chart-card mwp-section">
            <div className="mwp-row">
              <Field label="Time of day to send reminders">
                <PremiumSelect
                  value={form.send_time}
                  onChange={(e) => set({ send_time: e.target.value })}
                  options={(timePresets ?? []).map((p) => ({ value: p.key, label: `${p.label} (${p.time})` }))}
                  placeholder="Select time"
                />
              </Field>
              <Field label="Expired status timing">
                <PremiumSelect
                  value={form.expired_status_timing}
                  onChange={(e) => set({ expired_status_timing: e.target.value })}
                  options={toOptions(options?.expired_status_timings)}
                  placeholder="Select"
                />
              </Field>
            </div>

            <Toggle label="Send on the expiration date?" checked={form.on_expiry_enabled} onChange={(v) => set({ on_expiry_enabled: v })} />
            {Boolean(form.on_expiry_enabled) && (
              <div className="mwp-row">
                <Field label="Template">
                  {templateSelect('on', form.on_expiry_template_id, (v) => set({ on_expiry_template_id: v }))}
                </Field>
              </div>
            )}

            <Toggle label="Send alerts after expiration?" checked={form.after_expiry_enabled} onChange={(v) => set({ after_expiry_enabled: v })} />
            {Boolean(form.after_expiry_enabled) && (
              <div className="mwp-row">
                <Field label="Every">
                  <input type="number" min="1" className="form-control" value={form.after_every} onChange={(e) => set({ after_every: e.target.value })} />
                </Field>
                <Field label="Unit">
                  <PremiumSelect
                    value={form.after_unit}
                    onChange={(e) => set({ after_unit: e.target.value })}
                    options={toOptions(options?.after_units)}
                    placeholder="Unit"
                  />
                </Field>
                <Field label="Repeat for (times)">
                  <input type="number" min="1" className="form-control" value={form.after_repeat} onChange={(e) => set({ after_repeat: e.target.value })} />
                </Field>
                <Field label="Template">
                  {templateSelect('after', form.after_template_id, (v) => set({ after_template_id: v }))}
                </Field>
              </div>
            )}
          </div>

          <div className="mwp-filters">
            <button type="submit" className="btn btn-primary" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save settings'}
            </button>
            {portId !== '0' && detail?.has_own && (
              <button type="button" className="btn btn-outline" onClick={() => setShowDeleteModal(true)}>
                Use default settings
              </button>
            )}
          </div>
        </form>
      )}

      {showDeleteModal && (
        <DeleteConfirmationModal
          show={showDeleteModal}
          isLoading={isSaving}
          onCancel={() => setShowDeleteModal(false)}
          onConfirm={handleDelete}
          deleteText="Delete this port's reminder settings and use the default?"
        />
      )}
    </div>
  );
}

export default SettingsTab;
