import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { fetchEnquiryReport } from '../../services/api/reports.js';
import { BOOKING_STATUS_IDS, BOOKING_STATUS_LABELS } from './BookingRequestsPage.jsx';
import { SUPPLIER_ENQUIRY_STATUS_IDS, SUPPLIER_ENQUIRY_STATUS_LABELS } from './SupplierEnquiriesPage.jsx';

const LABELS = { ...BOOKING_STATUS_LABELS, ...SUPPLIER_ENQUIRY_STATUS_LABELS };
const STATUS_OPTIONS = {
  all: [...new Set([...BOOKING_STATUS_IDS, ...SUPPLIER_ENQUIRY_STATUS_IDS])],
  booking: BOOKING_STATUS_IDS,
  supplier: SUPPLIER_ENQUIRY_STATUS_IDS,
};

// Today's (or an earlier) calendar date in Pakistan, whatever zone the browser is in.
function pakistanDate(daysAgo = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(Date.now() - daysAgo * 86400000));
}

function saveFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReportsExportPage() {
  const [form, setForm] = useState(() => ({ type: 'all', status: '', from: pakistanDate(29), to: pakistanDate() }));
  const [result, setResult] = useState({ tone: 'idle', message: '' });
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  const set = (name) => (event) => {
    const { value } = event.target;
    // A status from another record type would be rejected, so reset it.
    setForm((current) => ({ ...current, [name]: value, ...(name === 'type' ? { status: '' } : null) }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.from || !form.to || form.from > form.to) {
      setResult({ tone: 'error', message: 'Choose a start date that is not after the end date.' });
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setResult({ tone: 'busy', message: 'Preparing the report…' });
    try {
      const report = await fetchEnquiryReport(form, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (report.rowCount === 0) {
        setResult({ tone: 'done', message: 'No records match these filters. Nothing was downloaded.' });
        return;
      }
      saveFile(report.blob, report.filename);
      setResult({ tone: 'done', message: report.rowCount === null ? 'Report downloaded.' : `Report downloaded. Records: ${report.rowCount}.` });
    } catch (err) {
      if (controller.signal.aborted) return;
      setResult({ tone: 'error', message: err.message || 'Could not create the report.' });
    }
  };

  return (
    <div className="admin-page">
      <h1>Enquiry report (CSV)</h1>
      <p className="admin-muted">
        Exports booking inquiries and supplier enquiries submitted in the chosen date range, using Pakistan time
        (Asia/Karachi, UTC+05:00). Names, contact details, messages and internal notes are not included.
      </p>

      <form className="admin-toolbar" onSubmit={submit} noValidate>
        <div>
          <label htmlFor="report-type">Records</label>
          <select id="report-type" className="form-select" value={form.type} onChange={set('type')}>
            <option value="all">All records</option>
            <option value="booking">Booking inquiries</option>
            <option value="supplier">Supplier enquiries</option>
          </select>
        </div>
        <div>
          <label htmlFor="report-status">Status</label>
          <select id="report-status" className="form-select" value={form.status} onChange={set('status')}>
            <option value="">All statuses</option>
            {STATUS_OPTIONS[form.type].map((id) => <option key={id} value={id}>{LABELS[id]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="report-from">Submitted from</label>
          <input id="report-from" type="date" className="form-control" value={form.from} onChange={set('from')} required />
        </div>
        <div>
          <label htmlFor="report-to">Submitted to</label>
          <input id="report-to" type="date" className="form-control" value={form.to} onChange={set('to')} required />
        </div>
        <button type="submit" className="btn btn-primary" disabled={result.tone === 'busy'}>
          <Download size={16} aria-hidden="true" /> Download CSV
        </button>
      </form>

      {result.message ? <p role={result.tone === 'error' ? 'alert' : 'status'}>{result.message}</p> : null}
    </div>
  );
}
