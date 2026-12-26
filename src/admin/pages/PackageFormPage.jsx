import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { PRICE_BASIS_LABEL } from '../../utils/domain.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { Field, TextInput, NumberInput, SelectInput, LinesTextarea, CheckboxInput, MultiCheckboxGroup } from '../components/FormFields.jsx';

// Mirrors server/src/modules/packages/package.model.js's PACKAGE_ENUMS
const PRICE_BASIS_OPTIONS = Object.keys(PRICE_BASIS_LABEL).map((id) => ({ id, label: PRICE_BASIS_LABEL[id] }));
const PRICE_QUALIFIER_OPTIONS = [
  { id: 'starting-from', label: 'Starting from' },
  { id: 'fixed-published-rate', label: 'Fixed published rate' },
];
const AVAILABILITY_OPTIONS = [
  { id: 'not-verified', label: 'Not verified' },
  { id: 'verified', label: 'Verified' },
  { id: 'unavailable', label: 'Unavailable' },
];
const MEMBERSHIP_OPTIONS = [
  { id: 'explorer', label: 'Explorer' },
  { id: 'plus', label: 'Plus' },
  { id: 'trailblazer', label: 'Trailblazer' },
];

function toDateInputValue(date) {
  if (!date) return '';
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

const BLANK = {
  slug: '', title: '', destinationSlugs: [],
  operator: { name: '', sourceUrl: '' },
  priceVerifiedAt: '', priceValidUntil: '',
  priceAmount: '', currency: 'PKR', priceBasis: 'not-stated', priceQualifier: 'starting-from',
  durationLabel: '', duration: { minDays: 1, maxDays: 1 },
  departureContext: '', inclusions: [], exclusions: [], caveats: [],
  membershipEligibility: [], availabilityStatus: 'not-verified', isPublished: true,
};

// Only the editable fields go back to the API: a loaded record also carries _id, __v and timestamps, which it rejects.
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj?.[k] !== undefined).map((k) => [k, obj[k]]));

export function PackageFormPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { notify } = useAdmin();

  const [state, setState] = useState(isNew ? 'ready' : 'loading');
  const [form, setForm] = useState(BLANK);
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isNew) return;
    const controller = new AbortController();
    adminApi.getAdminPackage(id, { signal: controller.signal })
      .then((p) => {
        setForm({
          ...BLANK,
          ...p,
          priceVerifiedAt: toDateInputValue(p.priceVerifiedAt),
          priceValidUntil: toDateInputValue(p.priceValidUntil),
        });
        setState('ready');
      })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, [id, isNew]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setNested = (key, subkey, value) => setForm((f) => ({ ...f, [key]: { ...f[key], [subkey]: value } }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors([]);
    const payload = {
      ...pick(form, Object.keys(BLANK)),
      operator: pick(form.operator, ['name', 'sourceUrl']),
      destinationSlugs: Array.isArray(form.destinationSlugs)
        ? form.destinationSlugs
        : String(form.destinationSlugs).split(',').map((s) => s.trim()).filter(Boolean),
      priceAmount: Number(form.priceAmount),
      duration: { minDays: Number(form.duration.minDays), maxDays: Number(form.duration.maxDays) },
      priceValidUntil: form.priceValidUntil || null,
    };
    try {
      if (isNew) {
        await adminApi.createPackage(payload);
        notify('Package created.');
      } else {
        await adminApi.updatePackage(id, payload);
        notify('Package updated.');
      }
      navigate('/admin/packages');
    } catch (err) {
      setErrors(err.errors?.length ? err.errors.map((e2) => e2.message || JSON.stringify(e2)) : [err.message || 'Could not save this package.']);
    } finally {
      setSaving(false);
    }
  };

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading package…" />;
  if (state === 'error') return <AdminState icon={AlertCircle} title="Couldn't load this package" />;

  return (
    <div className="admin-page">
      <h1>{isNew ? 'New tour package' : `Edit ${form.title || 'package'}`}</h1>

      {errors.length > 0 ? (
        <div className="admin-card" style={{ borderColor: 'var(--danger)', marginBottom: '1rem' }}>
          <ul style={{ margin: 0, color: 'var(--danger)' }}>
            {errors.map((msg, i) => <li key={i}>{msg}</li>)}
          </ul>
        </div>
      ) : null}

      <form className="admin-form" onSubmit={submit}>
        <div className="admin-form-grid">
          <Field label="Slug" required hint="Lowercase letters, numbers and hyphens only.">
            <TextInput value={form.slug} onChange={(v) => set('slug', v)} required pattern="[a-z0-9-]+" />
          </Field>
          <Field label="Title" required>
            <TextInput value={form.title} onChange={(v) => set('title', v)} required />
          </Field>
        </div>

        <Field label="Destination slugs" required hint="Comma-separated slugs this package covers.">
          <TextInput
            value={Array.isArray(form.destinationSlugs) ? form.destinationSlugs.join(', ') : form.destinationSlugs}
            onChange={(v) => set('destinationSlugs', v)}
            required
          />
        </Field>

        <div className="admin-form-section">Operator</div>
        <div className="admin-form-grid">
          <Field label="Operator name" required>
            <TextInput value={form.operator.name} onChange={(v) => setNested('operator', 'name', v)} required />
          </Field>
          <Field label="Operator source URL" required hint="Must be a real, verifiable https:// link. Never fabricated.">
            <TextInput value={form.operator.sourceUrl} onChange={(v) => setNested('operator', 'sourceUrl', v)} required pattern="https://.*" />
          </Field>
        </div>

        <div className="admin-form-section">Pricing</div>
        <div className="admin-form-grid">
          <Field label="Price verified on" required hint="When this price was last confirmed against the operator's own listing.">
            <input type="date" className="form-control" value={form.priceVerifiedAt} onChange={(e) => set('priceVerifiedAt', e.target.value)} required />
          </Field>
          <Field label="Price valid until" hint="Optional.">
            <input type="date" className="form-control" value={form.priceValidUntil} onChange={(e) => set('priceValidUntil', e.target.value)} />
          </Field>
          <Field label="Price amount (PKR)" required>
            <NumberInput value={form.priceAmount} onChange={(v) => set('priceAmount', v)} min={0} required />
          </Field>
          <Field label="Currency">
            <TextInput value={form.currency} onChange={(v) => set('currency', v)} maxLength={3} />
          </Field>
          <Field label="Price basis">
            <SelectInput value={form.priceBasis} onChange={(v) => set('priceBasis', v)} options={PRICE_BASIS_OPTIONS} />
          </Field>
          <Field label="Price qualifier">
            <SelectInput value={form.priceQualifier} onChange={(v) => set('priceQualifier', v)} options={PRICE_QUALIFIER_OPTIONS} />
          </Field>
        </div>

        <div className="admin-form-section">Duration</div>
        <div className="admin-form-grid">
          <Field label="Duration label" required hint={'e.g. "5 days / 4 nights"'}>
            <TextInput value={form.durationLabel} onChange={(v) => set('durationLabel', v)} required />
          </Field>
          <Field label="Minimum days" required>
            <NumberInput value={form.duration.minDays} onChange={(v) => setNested('duration', 'minDays', v)} min={1} required />
          </Field>
          <Field label="Maximum days" required>
            <NumberInput value={form.duration.maxDays} onChange={(v) => setNested('duration', 'maxDays', v)} min={1} required />
          </Field>
          <Field label="Availability status">
            <SelectInput value={form.availabilityStatus} onChange={(v) => set('availabilityStatus', v)} options={AVAILABILITY_OPTIONS} />
          </Field>
        </div>

        <Field label="Departure context">
          <textarea className="form-control" rows={2} value={form.departureContext} onChange={(e) => set('departureContext', e.target.value)} />
        </Field>

        <div className="admin-form-section">What's included</div>
        <Field label="Inclusions" hint="One per line.">
          <LinesTextarea value={form.inclusions} onChange={(v) => set('inclusions', v)} rows={4} />
        </Field>
        <Field label="Exclusions" hint="One per line.">
          <LinesTextarea value={form.exclusions} onChange={(v) => set('exclusions', v)} rows={4} />
        </Field>
        <Field label="Caveats" hint="One per line.">
          <LinesTextarea value={form.caveats} onChange={(v) => set('caveats', v)} rows={3} />
        </Field>

        <div className="admin-form-section">Membership & publication</div>
        <Field label="Membership eligibility">
          <MultiCheckboxGroup value={form.membershipEligibility} onChange={(v) => set('membershipEligibility', v)} options={MEMBERSHIP_OPTIONS} />
        </Field>
        <Field label="Booking mode" hint="Always inquiry-only — Explore Pakistan never processes real-time bookings or payments.">
          <TextInput value="Inquiry only" disabled />
        </Field>
        <CheckboxInput checked={form.isPublished} onChange={(v) => set('isPublished', v)} label="Published" />

        <div className="admin-form-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save package'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin/packages')}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
