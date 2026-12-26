import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2, Plus, Trash2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { STORY_CATEGORIES } from '../../data/stories.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { Field, TextInput, SelectInput, CheckboxInput } from '../components/FormFields.jsx';

const BLANK = {
  slug: '', title: '', category: STORY_CATEGORIES[0].id, destinationSlugs: [],
  dek: '', sections: [{ heading: '', body: '' }], pullQuote: '',
  coverImage: { url: '', alt: '' }, authorName: 'Explore Pakistan Editorial',
  featured: false, isPublished: true,
};

export function StoryFormPage() {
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
    adminApi.getAdminStory(id, { signal: controller.signal })
      .then((s) => {
        setForm({
          ...BLANK,
          ...s,
          sections: s.sections?.length ? s.sections : [{ heading: '', body: '' }],
          coverImage: s.coverImage || { url: '', alt: '' },
        });
        setState('ready');
      })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, [id, isNew]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setCover = (key, value) => setForm((f) => ({ ...f, coverImage: { ...f.coverImage, [key]: value } }));

  const updateSection = (index, patch) => setForm((f) => ({ ...f, sections: f.sections.map((s, i) => (i === index ? { ...s, ...patch } : s)) }));
  const addSection = () => setForm((f) => ({ ...f, sections: [...f.sections, { heading: '', body: '' }] }));
  const removeSection = (index) => setForm((f) => ({ ...f, sections: f.sections.filter((_, i) => i !== index) }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors([]);
    const payload = {
      title: form.title, slug: form.slug, category: form.category,
      dek: form.dek, pullQuote: form.pullQuote, authorName: form.authorName,
      featured: form.featured, isPublished: form.isPublished,
      coverImage: { url: form.coverImage.url?.trim() || null, alt: form.coverImage.alt || '' },
      destinationSlugs: Array.isArray(form.destinationSlugs)
        ? form.destinationSlugs
        : String(form.destinationSlugs).split(',').map((s) => s.trim()).filter(Boolean),
      sections: form.sections.filter((s) => s.heading.trim() || s.body.trim()).map(({ heading, body }) => ({ heading, body })),
    };
    try {
      if (isNew) {
        await adminApi.createStory(payload);
        notify('Story created.');
      } else {
        await adminApi.updateStory(id, payload);
        notify('Story updated.');
      }
      navigate('/admin/stories');
    } catch (err) {
      setErrors(err.errors?.length ? err.errors.map((e2) => e2.message || JSON.stringify(e2)) : [err.message || 'Could not save this story.']);
    } finally {
      setSaving(false);
    }
  };

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading story…" />;
  if (state === 'error') return <AdminState icon={AlertCircle} title="Couldn't load this story" />;

  return (
    <div className="admin-page">
      <h1>{isNew ? 'New story' : `Edit ${form.title || 'story'}`}</h1>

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
          <Field label="Category" required>
            <SelectInput value={form.category} onChange={(v) => set('category', v)} options={STORY_CATEGORIES} />
          </Field>
          <Field label="Author name">
            <TextInput value={form.authorName} onChange={(v) => set('authorName', v)} />
          </Field>
        </div>

        <Field label="Related destination slugs" hint="Comma-separated slugs.">
          <TextInput
            value={Array.isArray(form.destinationSlugs) ? form.destinationSlugs.join(', ') : form.destinationSlugs}
            onChange={(v) => set('destinationSlugs', v)}
          />
        </Field>

        <Field label="Dek / standfirst" hint="Short summary shown under the title.">
          <textarea className="form-control" rows={2} value={form.dek} onChange={(e) => set('dek', e.target.value)} />
        </Field>
        <Field label="Pull quote">
          <textarea className="form-control" rows={2} value={form.pullQuote} onChange={(e) => set('pullQuote', e.target.value)} />
        </Field>

        <div className="admin-form-section">Cover image</div>
        <div className="admin-image-row">
          <input className="form-control" placeholder="Image URL" value={form.coverImage.url || ''} onChange={(e) => setCover('url', e.target.value)} />
          <input className="form-control" placeholder="Alt text" value={form.coverImage.alt || ''} onChange={(e) => setCover('alt', e.target.value)} />
        </div>

        <div className="admin-form-section">Sections</div>
        {form.sections.map((section, i) => (
          <div className="admin-card" key={i} style={{ marginBottom: '1rem' }}>
            <Field label={`Section ${i + 1} heading`} required>
              <TextInput value={section.heading} onChange={(v) => updateSection(i, { heading: v })} />
            </Field>
            <Field label="Body" required>
              <textarea className="form-control" rows={4} value={section.body} onChange={(e) => updateSection(i, { body: e.target.value })} />
            </Field>
            {form.sections.length > 1 ? (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => removeSection(i)}>
                <Trash2 size={14} aria-hidden="true" /> Remove section
              </button>
            ) : null}
          </div>
        ))}
        <button type="button" className="btn btn-sm btn-ghost" onClick={addSection}>
          <Plus size={14} aria-hidden="true" /> Add section
        </button>

        <div className="admin-form-section">Publication</div>
        <CheckboxInput checked={form.featured} onChange={(v) => set('featured', v)} label="Featured" />
        <CheckboxInput checked={form.isPublished} onChange={(v) => set('isPublished', v)} label="Published" />

        <div className="admin-form-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save story'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin/stories')}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
