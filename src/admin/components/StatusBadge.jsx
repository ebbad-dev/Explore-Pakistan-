export function StatusBadge({ published }) {
  return (
    <span className={`admin-badge ${published ? 'admin-badge-published' : 'admin-badge-draft'}`}>
      {published ? 'Published' : 'Unpublished'}
    </span>
  );
}

// A more general badge for the Supplier module's several independent status fields
export function Badge({ tone = 'neutral', children }) {
  return <span className={`admin-badge admin-badge-${tone}`}>{children}</span>;
}
