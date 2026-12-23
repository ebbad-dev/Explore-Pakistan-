import { z } from 'zod';
import { BOOKING_STATUS_IDS } from '../booking-requests/bookingRequest.model.js';
import { SUPPLIER_ENQUIRY_STATUS_IDS } from '../supplier-enquiries/supplierEnquiry.model.js';

export const REPORT_MAX_RANGE_DAYS = 366;

// Pakistan Standard Time is a fixed UTC+05:00 with no daylight saving.
export const PAKISTAN_UTC_OFFSET = '+05:00';

const DAY_MS = 24 * 60 * 60 * 1000;

// Rejects impossible dates such as 2026-02-30, which Date would roll over.
function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const dateParam = (name) => z.string().refine(isCalendarDate, { message: `${name} must be a real date as YYYY-MM-DD.` });

const STATUS_IDS_BY_TYPE = {
  booking: BOOKING_STATUS_IDS,
  supplier: SUPPLIER_ENQUIRY_STATUS_IDS,
  all: [...new Set([...BOOKING_STATUS_IDS, ...SUPPLIER_ENQUIRY_STATUS_IDS])],
};

export const enquiryReportQuerySchema = z
  .object({
    type: z.enum(['all', 'booking', 'supplier']).optional().default('all'),
    status: z.string().optional(),
    // Both ends are required so an export is always bounded. They select on
    // the submission date as a calendar day in Pakistan, inclusive.
    from: dateParam('from'),
    to: dateParam('to'),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.status !== undefined && !STATUS_IDS_BY_TYPE[value.type]?.includes(value.status)) {
      ctx.addIssue({ code: 'custom', path: ['status'], message: 'status is not valid for this report type.' });
    }
    const days = (Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / DAY_MS + 1;
    if (days < 1) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: 'from cannot be after to.' });
    } else if (days > REPORT_MAX_RANGE_DAYS) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: `The date range cannot exceed ${REPORT_MAX_RANGE_DAYS} days.` });
    }
  });
