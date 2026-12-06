// Shared loading / error / empty placeholder for admin pages and panels.
export function AdminState({ icon: Icon, title, children, actions }) {
  return (
    <div className="admin-state">
      {Icon ? <Icon size={28} aria-hidden="true" /> : null}
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
      {actions ? <div className="admin-state-actions">{actions}</div> : null}
    </div>
  );
}
