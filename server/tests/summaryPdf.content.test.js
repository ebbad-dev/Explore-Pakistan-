import { describe, it, expect } from 'vitest';
import { buildBookingSummary, buildSupplierEnquirySummary, MAX_HISTORY_ENTRIES } from '../src/services/pdf/summaryContent.js';
import { renderSummaryPdf, MAX_PDF_PAGES, MAX_PDF_BYTES } from '../src/services/pdf/renderSummaryPdf.js';
import { printableText } from '../src/services/pdf/textSupport.js';

const generatedAt = new Date('2026-12-31T20:30:00Z');

function bookingDto(overrides = {}) {
  return {
    requestNumber: 'EP-20261223-ABC123',
    packageSnapshot: {
      title: 'Hunza Valley Trek', operatorName: 'Real Operator', operatorSourceUrl: 'https://op.example.com',
      destinationSlugs: ['hunza'], durationLabel: '6 days', priceAmount: 75000, currency: 'PKR',
      priceBasis: 'per-person', priceQualifier: 'starting-from', priceVerifiedAt: new Date('2026-01-01T00:00:00Z'),
    },
    startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, flexibleDates: false,
    customerName: 'Traveler', customerEmail: 'traveler@example.com', preferredContactMethod: 'email',
    additionalRequirements: '', status: 'pending', confirmation: null,
    statusHistory: [{ toStatus: 'pending', message: 'Inquiry received.', actorRole: 'customer', createdAt: generatedAt }],
    createdAt: generatedAt,
    ...overrides,
  };
}

function enquiryDto(overrides = {}) {
  return {
    enquiryNumber: 'EQ-20261223-ABC123',
    supplierSnapshot: { canonicalName: 'Hunza Tours', businessType: 'tour_operator', location: { province: 'Gilgit-Baltistan' }, officialWebsite: '' },
    startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, flexibleDates: true,
    customerName: 'Traveler', customerEmail: 'traveler@example.com', preferredContactMethod: 'email',
    serviceRequirements: 'A driver.', status: 'pending', statusHistory: [], createdAt: generatedAt,
    ...overrides,
  };
}

const pageCount = (buffer) => buffer.toString('latin1').match(/\/Type \/Page(?!s)/g).length;

describe('summary content', () => {
  it('uses Pakistan time, including across a UTC date boundary', () => {
    expect(buildBookingSummary(bookingDto(), { generatedAt }).generatedAt).toBe('1 Jan 2027, 01:30 PKT');
  });

  it('does not timezone-shift calendar travel dates', () => {
    const json = JSON.stringify(buildBookingSummary(bookingDto()));
    expect(json).toContain('1 Jul 2026');
    expect(json).toContain('6 Jul 2026');
  });

  it.each(['pending', 'under_review', 'operator_contacted', 'awaiting_customer', 'declined', 'cancelled'])(
    'shows no confirmation for booking status %s, even if stale confirmation data is passed',
    (status) => {
      const model = buildBookingSummary(bookingDto({ status, confirmation: { method: 'operator-email', confirmedAt: generatedAt } }));
      expect(model.sections.map((s) => s.heading)).not.toContain('Recorded confirmation');
      expect(JSON.stringify(model)).not.toContain('Operator, by email');
    },
  );

  it('shows the recorded confirmation only for a confirmed booking', () => {
    const model = buildBookingSummary(bookingDto({ status: 'confirmed', confirmation: { method: 'operator-email', confirmedAt: generatedAt } }));
    expect(model.statusLabel).toBe('Confirmed');
    expect(JSON.stringify(model)).toContain('Operator, by email');
  });

  it.each(['pending', 'acknowledged', 'supplier_contacted', 'closed', 'cancelled'])('summarises supplier status %s', (status) => {
    const model = buildSupplierEnquirySummary(enquiryDto({ status }));
    expect(model.statusLabel).toBeTruthy();
    expect(model.notice).toContain('not a booking, confirmation, receipt, invoice or voucher');
  });

  it('fails closed on an unrecognised status', () => {
    expect(() => buildBookingSummary(bookingDto({ status: 'paid' }))).toThrow();
    expect(() => buildSupplierEnquirySummary(enquiryDto({ status: 'confirmed' }))).toThrow();
  });

  it('bounds history and says how many updates were left out', () => {
    const statusHistory = Array.from({ length: 50 }, () => ({ toStatus: 'pending', message: 'x', actorRole: 'admin', createdAt: generatedAt }));
    const history = buildBookingSummary(bookingDto({ statusHistory })).sections.at(-1);
    expect(history.blocks).toHaveLength(MAX_HISTORY_ENTRIES + 1);
    expect(history.blocks[0].value).toContain('30 earlier updates');
  });
});

describe('summary PDF rendering', () => {
  it('accepts WinAnsi text and rejects everything else without echoing it', () => {
    expect(printableText('Zoë Müller — “Skardu” €')).toBe('Zoë Müller — “Skardu” €');
    for (const value of ['علی', 'Ali علی', 'Trip 🏔', 'a\u200Fb', 'a\u0000b', 'Ḥasan', '漢']) {
      expect(() => printableText(value)).toThrow(/not available/);
      try { printableText(value); } catch (err) {
        expect(err.status).toBe(422);
        expect(err.message).not.toContain(value);
      }
    }
  });

  it('produces a tagged PDF within bounds', async () => {
    const buffer = await renderSummaryPdf(buildBookingSummary(bookingDto()));
    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(buffer.toString('latin1')).toContain('/StructTreeRoot');
    expect(buffer.length).toBeLessThanOrEqual(MAX_PDF_BYTES);
    expect(pageCount(buffer)).toBeLessThanOrEqual(2);
  });

  it('keeps the largest schema-permitted content within the page limit', async () => {
    const statusHistory = Array.from({ length: 50 }, () => ({ toStatus: 'pending', message: 'wide words '.repeat(45), actorRole: 'admin', createdAt: generatedAt }));
    const buffer = await renderSummaryPdf(buildBookingSummary(bookingDto({ statusHistory, additionalRequirements: 'a\n'.repeat(500) })));
    expect(pageCount(buffer)).toBeGreaterThan(1);
    expect(pageCount(buffer)).toBeLessThanOrEqual(MAX_PDF_PAGES);
    expect(buffer.length).toBeLessThanOrEqual(MAX_PDF_BYTES);
  });

  it('refuses an over-long document instead of silently cutting it off', async () => {
    const model = buildBookingSummary(bookingDto());
    model.sections.push({ heading: 'Extra', blocks: Array.from({ length: 400 }, () => ({ label: 'L', value: 'V' })) });
    await expect(renderSummaryPdf(model)).rejects.toMatchObject({ status: 422 });
  });

  it('rejects Urdu anywhere in the content', async () => {
    await expect(renderSummaryPdf(buildSupplierEnquirySummary(enquiryDto({ customerName: 'Ali علی' })))).rejects.toMatchObject({ status: 422 });
  });
});
