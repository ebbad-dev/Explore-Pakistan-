import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { REGIONS, CATEGORIES, SEASONS, BUDGETS, STYLES, COMPANIONS, DIFFICULTIES } from '../../data/taxonomy.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { Field, TextInput, NumberInput, SelectInput, LinesTextarea, CheckboxInput, MultiCheckboxGroup } from '../components/FormFields.jsx';

const BLANK = {
  slug: '', name: '', region: REGIONS[0].id, area: '',
  coordinates: { lat: '', lng: '' },
  categories: [], bestSeasons: [], bestMonthsNote: '',
  estimatedDuration: { minDays: 1, maxDays: 2 },
  budgetTier: 'mid', styles: [], companions: [], difficulty: 'easy', hiddenGem: false,
  tagline: '', description: [], highlights: [], culture: '', food: '',
  practicalInformation: [], relatedDestinationSlugs: [],
  images: [], featured: false, isPublished: true,
};

// Only the editable fields go back to the API: a loaded record also carries _id, __v and timestamps, which it rejects.
const IMAGE_KEYS = ['url', 'alt', 'order', 'provider', 'providerPublicId', 'licenseUrl', 'credit'];
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj?.[k] !== undefined).map((k) => [k, obj[k]]));

export function DestinationFormPage() {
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
    adminApi.getAdminDestination(id, { signal: controller.signal })
      .then((d) => {
        setForm({
          ...BLANK,
          ...d,
          relatedDestinationSlugs: d.relatedDestinationSlugs || [],
          images: d.images || [],
        });
        setState('ready');
      })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, [id, isNew]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setNested = (key, subkey, value) => setForm((f) => ({ ...f, [key]: { ...f[key], [subkey]: value } }));

  const addImage = () => setForm((f) => ({ ...f, images: [...f.images, { url: '', alt: '', order: f.images.length }] }));
  const updateImage = (index, patch) => setForm((f) => ({ ...f, images: f.images.map((img, i) => (i === index ? { ...img, ...patch } : img)) }));
  const removeImage = (index) => setForm((f) => ({ ...f, images: f.images.filter((_, i) => i !== index) }));

  const [uploadingIndex, setUploadingIndex] = useState(null);
  const uploadImageAt = async (index, file) => {
    if (!file) return;
    setUploadingIndex(index);
    try {
      const result = await adminApi.uploadImage(file);
      updateImage(index, { url: result.url, provider: result.provider, providerPublicId: result.providerPublicId });
      notify('Image uploaded.');
    } catch (err) {
      notify(err.message || 'Could not upload this image.', { tone: 'error' });
    } finally {
      setUploadingIndex(null);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors([]);
    const payload = {
      ...pick(form, Object.keys(BLANK)),
      images: (form.images || []).map((img) => pick(img, IMAGE_KEYS)),
      coordinates: { lat: Number(form.coordinates.lat), lng: Number(form.coordinates.lng) },
      estimatedDuration: { minDays: Number(form.estimatedDuration.minDays), maxDays: Number(form.estimatedDuration.maxDays) },
      relatedDestinationSlugs: Array.isArray(form.relatedDestinationSlugs)
        ? form.relatedDestinationSlugs
        : String(form.relatedDestinationSlugs).split(',').map((s) => s.trim()).filter(Boolean),
    };
    try {
      if (isNew) {
        await adminApi.createDestination(payload);
        notify('Destination created.');
      } else {
        await adminApi.updateDestination(id, payload);
        notify('Destination updated.');
      }
      navigate('/admin/destinations');
    } catch (err) {
      setErrors(err.errors?.length ? err.errors.map((e2) => e2.message || JSON.stringify(e2)) : [err.message || 'Could not save this destination.']);
    } finally {
      setSaving(false);
    }
  };

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading destination…" />;
  if (state === 'error') return <AdminState icon={AlertCircle} title="Couldn't load this destination" />;

  return (
    <div className="admin-page">
      <h1>{isNew ? 'New destination' : `Edit ${form.name || 'destination'}`}</h1>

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
          <Field label="Name" required>
            <TextInput value={form.name} onChange={(v) => set('name', v)} required />
          </Field>
          <Field label="Region" required>
            <SelectInput value={form.region} onChange={(v) => set('region', v)} options={REGIONS} />
          </Field>
          <Field label="Area / sub-region">
            <TextInput value={form.area} onChange={(v) => set('area', v)} />
          </Field>
          <Field label="Latitude" required>
            <NumberInput value={form.coordinates.lat} onChange={(v) => setNested('coordinates', 'lat', v)} step="0.0001" required />
          </Field>
          <Field label="Longitude" required>
            <NumberInput value={form.coordinates.lng} onChange={(v) => setNested('coordinates', 'lng', v)} step="0.0001" required />
          </Field>
          <Field label="Minimum duration (days)" required>
            <NumberInput value={form.estimatedDuration.minDays} onChange={(v) => setNested('estimatedDuration', 'minDays', v)} min={1} required />
          </Field>
          <Field label="Maximum duration (days)" required>
            <NumberInput value={form.estimatedDuration.maxDays} onChange={(v) => setNested('estimatedDuration', 'maxDays', v)} min={1} required />
          </Field>
          <Field label="Budget tier">
            <SelectInput value={form.budgetTier} onChange={(v) => set('budgetTier', v)} options={BUDGETS} />
          </Field>
          <Field label="Difficulty">
            <SelectInput value={form.difficulty} onChange={(v) => set('difficulty', v)} options={DIFFICULTIES} />
          </Field>
        </div>

        <Field label="Tagline">
          <TextInput value={form.tagline} onChange={(v) => set('tagline', v)} maxLength={200} />
        </Field>

        <Field label="Categories" required>
          <MultiCheckboxGroup value={form.categories} onChange={(v) => set('categories', v)} options={CATEGORIES} />
        </Field>
        <Field label="Best seasons">
          <MultiCheckboxGroup value={form.bestSeasons} onChange={(v) => set('bestSeasons', v)} options={SEASONS} />
        </Field>
        <Field label="Styles">
          <MultiCheckboxGroup value={form.styles} onChange={(v) => set('styles', v)} options={STYLES} />
        </Field>
        <Field label="Companions">
          <MultiCheckboxGroup value={form.companions} onChange={(v) => set('companions', v)} options={COMPANIONS} />
        </Field>

        <div className="admin-form-section">Content</div>
        <Field label="Description" hint="One paragraph per line.">
          <LinesTextarea value={form.description} onChange={(v) => set('description', v)} rows={5} />
        </Field>
        <Field label="Highlights" hint="One per line.">
          <LinesTextarea value={form.highlights} onChange={(v) => set('highlights', v)} rows={4} />
        </Field>
        <Field label="Culture">
          <textarea className="form-control" rows={3} value={form.culture} onChange={(e) => set('culture', e.target.value)} />
        </Field>
        <Field label="Food">
          <textarea className="form-control" rows={3} value={form.food} onChange={(e) => set('food', e.target.value)} />
        </Field>
        <Field label="Practical information" hint="One tip per line.">
          <LinesTextarea value={form.practicalInformation} onChange={(v) => set('practicalInformation', v)} rows={4} />
        </Field>
        <Field label="Related destination slugs" hint="Comma-separated slugs.">
          <TextInput
            value={Array.isArray(form.relatedDestinationSlugs) ? form.relatedDestinationSlugs.join(', ') : form.relatedDestinationSlugs}
            onChange={(v) => set('relatedDestinationSlugs', v)}
          />
        </Field>

        <div className="admin-form-section">Images</div>
        <p className="admin-field-hint" style={{ marginTop: '-0.5rem', marginBottom: '0.75rem' }}>
          Upload a new image, or paste a URL directly (this is how the existing local photos stay as-is).
          Uploading requires Cloudinary to be configured on the server.
        </p>
        {form.images.map((img, i) => (
          <div className="admin-image-row" key={i}>
            <input className="form-control" placeholder="Image URL" value={img.url} onChange={(e) => updateImage(i, { url: e.target.value })} />
            <input className="form-control" placeholder="Alt text (required)" value={img.alt} onChange={(e) => updateImage(i, { alt: e.target.value })} />
            <label className="btn btn-sm btn-ghost" style={{ cursor: 'pointer' }}>
              {uploadingIndex === i ? 'Uploading…' : <Upload size={14} aria-hidden="true" />}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                disabled={uploadingIndex !== null}
                onChange={(e) => { uploadImageAt(i, e.target.files?.[0]); e.target.value = ''; }}
              />
            </label>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => removeImage(i)} aria-label="Remove image">
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-sm btn-ghost" onClick={addImage}>
          <Plus size={14} aria-hidden="true" /> Add image
        </button>

        <div className="admin-form-section">Publication</div>
        <CheckboxInput checked={form.hiddenGem} onChange={(v) => set('hiddenGem', v)} label="Hidden gem" />
        <CheckboxInput checked={form.featured} onChange={(v) => set('featured', v)} label="Featured" />
        <CheckboxInput checked={form.isPublished} onChange={(v) => set('isPublished', v)} label="Published" />

        <div className="admin-form-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save destination'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin/destinations')}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
