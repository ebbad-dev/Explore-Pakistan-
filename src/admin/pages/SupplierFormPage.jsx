import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as adminApi from '../../services/api/admin.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { Field, TextInput, SelectInput } from '../components/FormFields.jsx';
import { BUSINESS_TYPE_LABEL, toOptions } from './supplierEnums.js';

const BUSINESS_TYPE_OPTIONS = toOptions(BUSINESS_TYPE_LABEL);

const BLANK = {
  canonicalName: '', businessType: 'tour_operator',
  location: { province: '', district: '', locality: '' },
  officialWebsite: '',
};

// Create only — a new Supplier always starts with the model's own
// defaults (not_independently_verified / not_checked / no_agreement /
// draft / unpublished, see server/src/modules/suppliers/supplier.model.js).
// Every status field and evidence record is managed afterward from
// SupplierDetailPage, never set here.
export function SupplierFormPage() {
  const navigate = useNavigate();
  const { notify } = useAdmin();

  const [form, setForm] = useState(BLANK);
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setLocation = (key, value) => setForm((f) => ({ ...f, location: { ...f.location, [key]: value } }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors([]);
    try {
      const created = await adminApi.createSupplier(form);
      notify('Supplier created as a research lead. Nothing about it is published or verified yet.');
      navigate(`/admin/suppliers/${created._id}`);
    } catch (err) {
      setErrors(err.errors?.length ? err.errors.map((e2) => e2.message || JSON.stringify(e2)) : [err.message || 'Could not create this supplier.']);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>New supplier</h1>
      <p className="admin-muted">
        This creates a research lead only — never invent a business, a licence, or a partnership that doesn&rsquo;t
        have real evidence. Add source evidence and set independent verification statuses from the detail page next.
      </p>

      {errors.length > 0 ? (
        <div className="admin-card" style={{ borderColor: 'var(--danger)', marginBottom: '1rem' }}>
          <ul style={{ margin: 0, color: 'var(--danger)' }}>
            {errors.map((msg, i) => <li key={i}>{msg}</li>)}
          </ul>
        </div>
      ) : null}

      <form className="admin-form" onSubmit={submit}>
        <div className="admin-form-grid">
          <Field label="Canonical name" required>
            <TextInput value={form.canonicalName} onChange={(v) => set('canonicalName', v)} required />
          </Field>
          <Field label="Business type" required>
            <SelectInput value={form.businessType} onChange={(v) => set('businessType', v)} options={BUSINESS_TYPE_OPTIONS} />
          </Field>
        </div>

        <div className="admin-form-section">Location</div>
        <div className="admin-form-grid">
          <Field label="Province">
            <TextInput value={form.location.province} onChange={(v) => setLocation('province', v)} />
          </Field>
          <Field label="District">
            <TextInput value={form.location.district} onChange={(v) => setLocation('district', v)} />
          </Field>
          <Field label="Locality">
            <TextInput value={form.location.locality} onChange={(v) => setLocation('locality', v)} />
          </Field>
        </div>

        <div className="admin-form-section">Contact</div>
        <Field label="Official website" hint="Must be empty or a well-formed http(s) URL — never fabricated.">
          <TextInput value={form.officialWebsite} onChange={(v) => set('officialWebsite', v)} />
        </Field>

        <div className="admin-form-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating…' : 'Create supplier'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin/suppliers')}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
