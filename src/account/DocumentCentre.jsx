// Owner-only document centre: printable detail summaries and PDF downloads of
// the signed-in traveller's own inquiries and enquiries. Uses owner endpoints
// only; it creates no records, receipts or bookings.
// Session state arrives as props, which avoids an import cycle with main.jsx.

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listMyBookingRequests } from '../services/api/bookingRequests.js';
import { listMySupplierEnquiries } from '../services/api/supplierEnquiries.js';
import { PdfDownloadButton } from '../components/PdfDownloadButton.jsx';

const PAGE_SIZE = 20;

const SECTIONS = [
  {
    id: 'inquiries',
    kind: 'inquiry',
    heading: 'Travel inquiry summaries',
    noun: 'travel inquiries',
    load: (...args) => listMyBookingRequests(...args),
    reference: (item) => item.requestNumber,
    title: (item) => item.packageSnapshot?.title || 'Travel inquiry',
    statuses: {
      pending: 'Pending', under_review: 'Under review', operator_contacted: 'Operator contacted',
      awaiting_customer: 'Awaiting your response', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled',
    },
  },
  {
    id: 'enquiries',
    kind: 'enquiry',
    heading: 'Supplier enquiry summaries',
    noun: 'supplier enquiries',
    load: (...args) => listMySupplierEnquiries(...args),
    reference: (item) => item.enquiryNumber,
    title: (item) => item.supplierSnapshot?.canonicalName || 'Supplier enquiry',
    statuses: {
      pending: 'Pending', acknowledged: 'Acknowledged', supplier_contacted: 'Supplier contacted',
      closed: 'Closed', cancelled: 'Cancelled',
    },
  },
];

function submittedOn(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'long', year: 'numeric' });
}

function DocumentSection({ section }) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ phase: 'loading' });
  const { load } = section;

  useEffect(() => {
    const controller = new AbortController();
    setState({ phase: 'loading' });
    load({ page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ phase: 'ready', items: data.items, totalPages: data.pagination?.totalPages || 1 });
        }
      })
      .catch(() => { if (!controller.signal.aborted) setState({ phase: 'error' }); });
    return () => controller.abort();
  }, [load, page, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const headingId = `documents-${section.id}`;

  return (
    <section className="panel mt-4" aria-labelledby={headingId}>
      <h2 id={headingId} className="h-sub">{section.heading}</h2>

      {state.phase === 'loading' ? <p className="muted small" role="status">Loading your {section.noun}…</p> : null}

      {state.phase === 'error' ? (
        <div role="alert">
          <p className="small">We couldn’t load your {section.noun}.</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={retry}>Try again</button>
        </div>
      ) : null}

      {state.phase === 'ready' && !state.items.length ? (
        <p className="muted small">You have no {section.noun} to show.</p>
      ) : null}

      {state.phase === 'ready' && state.items.length ? (
        <ul className="plain-list">
          {state.items.map((item) => {
            const sent = submittedOn(item.createdAt);
            return (
              <li key={item._id} className="py-2" style={{ borderBottom: '1px solid var(--line)' }}>
                <strong>{section.title(item)}</strong>
                <div className="small muted">{section.reference(item)}{sent ? ` · Sent ${sent}` : ''}</div>
                <div className="small">Status: {section.statuses[item.status] || 'Status unavailable'}</div>
                <Link className="small" to={`/account/${section.id}/${encodeURIComponent(item._id)}`}>
                  Open printable summary<span className="visually-hidden"> for {section.reference(item)}</span>
                </Link>
                <div className="mt-1">
                  <PdfDownloadButton kind={section.kind} id={item._id} reference={section.reference(item)} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {state.phase === 'ready' && (state.totalPages > 1 || page > 1) ? (
        <nav className="d-flex align-items-center gap-2 mt-2" aria-label={`${section.heading} pages`}>
          <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="small">Page {page} of {state.totalPages}</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={page >= state.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </nav>
      ) : null}
    </section>
  );
}

export function DocumentCentre({ profile, authStatus }) {
  useEffect(() => { document.title = 'Your documents · Explore Pakistan'; }, []);

  return (
    <div className="page container-narrow phase14-account">
      <header className="page-head page-head--plain">
        <p className="eyebrow">Account</p>
        <h1>Document centre</h1>
        <p className="page-lead">Printable summaries of the inquiries and enquiries you have sent.</p>
      </header>

      {authStatus === 'loading' ? <p role="status">Loading your account…</p> : null}

      {authStatus !== 'loading' && !profile.signedIn ? (
        <div className="panel">
          <h2 className="h-sub">Sign in to view your documents</h2>
          <p>Documents are only shown to the account that sent the inquiry or enquiry.</p>
          <Link to={`/account?next=${encodeURIComponent('account/documents')}`} className="btn btn-primary">Sign in</Link>
        </div>
      ) : null}

      {authStatus !== 'loading' && profile.signedIn ? (
        <>
          <p className="small muted">
            A summary is not a receipt, ticket, voucher or confirmation of a booking or payment. You can download one
            as a PDF or print it with your browser.
          </p>
          {/* Keyed by owner so one account's records never survive a switch to another. */}
          {SECTIONS.map((section) => <DocumentSection key={`${profile.ownerKey}:${section.id}`} section={section} />)}
          <p className="mt-4"><Link to="/account">Back to your account</Link></p>
        </>
      ) : null}
    </div>
  );
}
