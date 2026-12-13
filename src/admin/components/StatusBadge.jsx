export function StatusBadge({ published }) {
  return (
    <span className={`admin-badge ${published ? 'admin-badge-published' : 'admin-badge-draft'}`}>
      {published ? 'Published' : 'Unpublished'}
    </span>
  );
}

// A more general badge for the Supplier module's several independent
// status fields (identity, government registration, licence,
// partnership, moderation), each of which needs its own tone rather than
// a single published/unpublished boolean. 'neutral' is the honest default
// for every "not yet checked" value — it must never read as reassuring.
export function Badge({ tone = 'neutral', children }) {
  return <span className={`admin-badge admin-badge-${tone}`}>{children}</span>;
}
