import { useEffect, useRef, useState } from 'react';
import { fetchSummaryPdf, saveBlob, summaryPdfFilename } from '../services/api/summaryPdf.js';

export function PdfDownloadButton({ kind, id, reference, admin = false, className = 'btn btn-ghost btn-sm' }) {
  const [state, setState] = useState({ busy: false, error: '' });
  const request = useRef(null);

  // Leaving the page, switching account or showing another record cancels the
  // download, so a late response is never saved.
  useEffect(() => {
    setState({ busy: false, error: '' });
    return () => request.current?.abort();
  }, [kind, id, admin]);

  const download = async () => {
    const controller = new AbortController();
    request.current = controller;
    setState({ busy: true, error: '' });
    try {
      const blob = await fetchSummaryPdf(kind, id, { admin, signal: controller.signal });
      if (controller.signal.aborted) return;
      saveBlob(blob, summaryPdfFilename(kind, reference));
      setState({ busy: false, error: '' });
    } catch (err) {
      if (!controller.signal.aborted) setState({ busy: false, error: err.message || 'Could not create the PDF.' });
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={download} disabled={state.busy} aria-label={(state.busy ? "Preparing PDF" : "Download PDF") + (reference ? " for " + reference : "")}>
        {state.busy ? 'Preparing PDF…' : 'Download PDF'}
        <span className="visually-hidden"> for {reference}</span>
      </button>
      {state.error ? <p className="small" role="alert">{state.error}</p> : null}
    </>
  );
}
