export function StatusBadge({ published }) {
  return (
    <span className={`admin-badge ${published ? 'admin-badge-published' : 'admin-badge-draft'}`}>
      {published ? 'Published' : 'Unpublished'}
    </span>
  );
}
