// Minimal CSV writer for admin reports: RFC 4180 quoting plus spreadsheet formula-injection mitigation.

// A cell that a spreadsheet may evaluate: it starts with a tab/CR/LF
const FORMULA_LEAD = /^(?:[\t\r\n]|[\s\u0000-\u001f]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/;

export function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value).replace(/\u0000/g, '');
  // Numbers come from our own schema and are never treated as user text.
  if (typeof value !== 'number' && FORMULA_LEAD.test(text)) text = `'${text}`;
  // Every field is quoted, so separators and line breaks inside a value can never create new cells or rows.
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(rows) {
  return rows.map((row) => `${row.map(csvCell).join(',')}\r\n`).join('');
}
