import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
import { PdfDownloadButton } from './components/PdfDownloadButton.jsx';
import { fetchSummaryPdf, summaryPdfFilename } from './services/api/summaryPdf.js';

const pdfResponse = () => ({
  ok: true, status: 200,
  headers: new Headers({ 'Content-Type': 'application/pdf' }),
  blob: () => Promise.resolve(new Blob(['%PDF-'])),
});
const errorResponse = (status, message) => ({
  ok: false, status, headers: new Headers(), json: () => Promise.resolve({ success: false, message }),
});

let saved;
beforeEach(() => {
  saved = [];
  URL.createObjectURL = vi.fn(() => 'blob:summary');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { saved.push(this.download); });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('summary PDF client', () => {
  it('builds only safe filenames', () => {
    expect(summaryPdfFilename('inquiry', 'EP-20260601-ABCDEF')).toBe('explore-pakistan-booking-inquiry-EP-20260601-ABCDEF.pdf');
    for (const bad of ['../../etc', 'a"b', 'x\r\ny', '', undefined, 'A'.repeat(41)]) {
      expect(summaryPdfFilename('enquiry', bad)).toBe('explore-pakistan-supplier-enquiry-summary.pdf');
    }
  });

  it('calls the owner or admin route with credentials, no caching and an encoded id', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(pdfResponse()));
    vi.stubGlobal('fetch', fetchMock);
    await fetchSummaryPdf('inquiry', 'a/../b');
    await fetchSummaryPdf('enquiry', 'e1', { admin: true });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/v1\/booking-requests\/a%2F\.\.%2Fb\/summary\.pdf$/);
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/api\/v1\/admin\/supplier-enquiries\/e1\/summary\.pdf$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include', cache: 'no-store' });
  });

  it('rejects a successful response that is not a PDF', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, status: 200, headers: new Headers({ 'Content-Type': 'text/html' }) })));
    await expect(fetchSummaryPdf('inquiry', 'a')).rejects.toThrow(/unexpected response/);
  });
});

describe('PdfDownloadButton', () => {
  const button = () => screen.getByRole('button', { name: /Download PDF for EP-1/ });

  it('saves the file under the reference-based name', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(pdfResponse())));
    render(<PdfDownloadButton kind="inquiry" id="req-1" reference="EP-1" />);
    fireEvent.click(button());
    await waitFor(() => expect(saved).toEqual(['explore-pakistan-booking-inquiry-EP-1.pdf']));
  });

  it.each([
    [401, 'Authentication required.'],
    [404, 'Booking request not found.'],
    [422, 'A PDF summary is not available for this enquiry yet.'],
  ])('shows the server message and saves nothing on %i', async (status, message) => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(errorResponse(status, message))));
    render(<PdfDownloadButton kind="inquiry" id="req-1" reference="EP-1" />);
    fireEvent.click(button());
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(saved).toEqual([]);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(button().disabled).toBe(false);
  });

  it('does not save a response that arrives after the button is gone', async () => {
    let resolve;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((r) => { resolve = r; })));
    const ui = render(<PdfDownloadButton kind="inquiry" id="req-1" reference="EP-1" />);
    fireEvent.click(button());
    ui.unmount();
    await act(async () => { resolve(pdfResponse()); });
    expect(saved).toEqual([]);
  });
});
