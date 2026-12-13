// Small controlled-input helpers shared by DestinationFormPage and
// PackageFormPage, so both forms look and behave consistently without
// each reimplementing label/hint/error markup.
import { Children, cloneElement, useId } from 'react';

export function Field({ label, hint, error, required, children, id }) {
  // Links the <label> to its input via htmlFor/id (mirrors main.jsx's own
  // Field) so getByLabel/getByLabelText queries resolve the real input,
  // not just adjacent text — found missing when writing real Playwright
  // E2E tests against these admin forms.
  const autoId = useId();
  const fieldId = id || autoId;
  const child = Children.only(children);
  return (
    <div className="admin-field">
      <label className="admin-field-label" htmlFor={fieldId}>
        {label}{required ? <span className="admin-field-required" aria-hidden="true"> *</span> : null}
      </label>
      {cloneElement(child, { id: fieldId })}
      {hint ? <div className="admin-field-hint">{hint}</div> : null}
      {error ? <div className="admin-field-error">{error}</div> : null}
    </div>
  );
}

export function TextInput({ value, onChange, ...props }) {
  return <input type="text" className="form-control" value={value} onChange={(e) => onChange(e.target.value)} {...props} />;
}

export function NumberInput({ value, onChange, ...props }) {
  return (
    <input
      type="number"
      className="form-control"
      value={value}
      onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
      {...props}
    />
  );
}

export function SelectInput({ value, onChange, options, ...props }) {
  return (
    <select className="form-select" value={value} onChange={(e) => onChange(e.target.value)} {...props}>
      {options.map((opt) => (
        <option key={opt.id} value={opt.id}>{opt.label || opt.name || opt.id}</option>
      ))}
    </select>
  );
}

// Renders an array field (highlights, inclusions, ...) as one line of text
// per entry — simplest honest editing surface for a free-form string list
// without building a full repeater widget for every such field.
export function LinesTextarea({ value, onChange, rows = 4, ...props }) {
  return (
    <textarea
      className="form-control"
      rows={rows}
      value={(value || []).join('\n')}
      onChange={(e) => onChange(e.target.value.split('\n').map((l) => l.trim()).filter(Boolean))}
      {...props}
    />
  );
}

export function CheckboxInput({ checked, onChange, label }) {
  return (
    <div className="form-check">
      <input type="checkbox" className="form-check-input" checked={checked} onChange={(e) => onChange(e.target.checked)} id={label} />
      <label className="form-check-label" htmlFor={label}>{label}</label>
    </div>
  );
}

export function MultiCheckboxGroup({ value, onChange, options }) {
  const toggle = (id) => {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  };
  return (
    <div className="admin-checkbox-grid">
      {options.map((opt) => (
        <div className="form-check" key={opt.id}>
          <input
            type="checkbox"
            className="form-check-input"
            id={`mc-${opt.id}`}
            checked={value.includes(opt.id)}
            onChange={() => toggle(opt.id)}
          />
          <label className="form-check-label" htmlFor={`mc-${opt.id}`}>{opt.label || opt.name || opt.id}</label>
        </div>
      ))}
    </div>
  );
}
