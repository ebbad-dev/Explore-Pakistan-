// Read-only admin CSV report of booking inquiries and supplier enquiries.
// Data minimisation: only the fields listed in each source's `select` are
// ever loaded, so names, emails, phones, free text, notes and internal ids
// cannot reach the file. Nothing here writes to the database.

import { BookingRequest } from '../booking-requests/bookingRequest.model.js';
import { SupplierEnquiry } from '../supplier-enquiries/supplierEnquiry.model.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { toCsv } from './csv.js';
import { PAKISTAN_UTC_OFFSET } from './report.validation.js';

export const REPORT_MAX_ROWS = 5000;

const HEADER = [
  'Record type', 'Reference', 'Status', 'Submitted at (Asia/Karachi, UTC+05:00)',
  'Requested start date', 'Requested end date', 'Flexible dates', 'Travellers', 'Subject',
];

const STATUS_LABELS = {
  pending: 'Pending', under_review: 'Under review', operator_contacted: 'Operator contacted',
  awaiting_customer: 'Awaiting customer', confirmed: 'Confirmed', declined: 'Declined',
  acknowledged: 'Acknowledged', supplier_contacted: 'Supplier contacted', closed: 'Closed', cancelled: 'Cancelled',
};

const COMMON_FIELDS = '-_id status createdAt startDate endDate flexibleDates travelerCount';

// "Subject" is deliberately never a person or business name: the package
// title for inquiries, the business category for supplier enquiries.
const SOURCES = [
  {
    type: 'booking', label: 'Booking inquiry', Model: BookingRequest, reference: 'requestNumber',
    select: `${COMMON_FIELDS} requestNumber packageSnapshot.title`,
    subject: (doc) => doc.packageSnapshot?.title,
  },
  {
    type: 'supplier', label: 'Supplier enquiry', Model: SupplierEnquiry, reference: 'enquiryNumber',
    select: `${COMMON_FIELDS} enquiryNumber supplierSnapshot.businessType`,
    subject: (doc) => doc.supplierSnapshot?.businessType,
  },
];

const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

function pakistanTimestamp(value) {
  if (!value) return '';
  const shifted = new Date(new Date(value).getTime() + PKT_OFFSET_MS);
  return `${shifted.toISOString().slice(0, 19)}${PAKISTAN_UTC_OFFSET}`;
}

// Refusing is deliberate: a silently truncated report would look complete.
function tooManyRows() {
  return new ApiError(422, `This report matches more than ${REPORT_MAX_ROWS} records. Narrow the date range or filters.`);
}

export const exportEnquiriesCsv = asyncHandler(async (req, res) => {
  const { type, status, from, to } = req.query;

  const filter = {
    createdAt: {
      $gte: new Date(`${from}T00:00:00.000${PAKISTAN_UTC_OFFSET}`),
      $lte: new Date(`${to}T23:59:59.999${PAKISTAN_UTC_OFFSET}`),
    },
  };
  if (status) filter.status = status;

  const sources = SOURCES.filter((source) => type === 'all' || source.type === type);

  const counts = await Promise.all(sources.map((source) => source.Model.countDocuments(filter)));
  if (counts.reduce((sum, n) => sum + n, 0) > REPORT_MAX_ROWS) throw tooManyRows();

  const results = await Promise.all(sources.map((source) => source.Model
    .find(filter)
    .select(source.select)
    .sort({ createdAt: 1 })
    // Still bounded if records arrive between the count and this read.
    .limit(REPORT_MAX_ROWS + 1)
    .lean()));

  const records = results
    .flatMap((docs, i) => docs.map((doc) => ({ source: sources[i], doc })))
    .sort((a, b) => new Date(a.doc.createdAt) - new Date(b.doc.createdAt));
  if (records.length > REPORT_MAX_ROWS) throw tooManyRows();

  const rows = records.map(({ source, doc }) => [
    source.label,
    doc[source.reference],
    STATUS_LABELS[doc.status] || doc.status,
    pakistanTimestamp(doc.createdAt),
    doc.startDate,
    doc.endDate,
    doc.flexibleDates ? 'Yes' : 'No',
    doc.travelerCount,
    source.subject(doc),
  ]);

  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="explore-pakistan-enquiries_${from}_to_${to}_PKT.csv"`,
    'X-Report-Row-Count': String(rows.length),
    'Access-Control-Expose-Headers': 'X-Report-Row-Count',
  });
  // Leading BOM so spreadsheet apps read non-Latin text as UTF-8.
  res.send(`\uFEFF${toCsv([HEADER, ...rows])}`);
});

// Applied before validation so error responses are uncached too.
export function noStore(req, res, next) {
  res.set('Cache-Control', 'no-store, private');
  next();
}
