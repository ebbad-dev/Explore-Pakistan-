// Minimal reusable admin list table: columns describe how to render each
// cell, rows is already the loaded page's data. Kept deliberately generic
// (no fetching/sorting of its own) so DestinationsPage/PackagesPage/etc.
// each own their own query state and just hand this the current page.
export function DataTable({ columns, rows, keyField = '_id', emptyMessage = 'No results.', label = 'Results table' }) {
  if (!rows.length) {
    return <div className="admin-empty">{emptyMessage}</div>;
  }
  return (
    <div className="table-responsive admin-table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="table table-hover align-middle admin-table">
        <thead>
          <tr>
            {columns.map((c) => <th key={c.key} scope="col" aria-label={c.header ? undefined : 'Actions'} style={c.width ? { width: c.width } : undefined}>{c.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[keyField]}>
              {columns.map((c) => <td key={c.key}>{c.render ? c.render(row) : row[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
