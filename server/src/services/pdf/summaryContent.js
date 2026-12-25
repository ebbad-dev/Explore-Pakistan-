// Turns a *customer DTO* into the text of a summary. These builders must only
// ever be given the output of toCustomerBookingRequest /
// toCustomerSupplierEnquiry, never a raw database document: the DTO is the
// privacy boundary.
import { normalizeText } from './textSupport.js';

export const MAX_HISTORY_ENTRIES = 20;
const MAX_REQUIREMENT_LINES = 40;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const BOOKING_STATUSES = {
  pending: ['Pending', 'This inquiry has been received and is waiting for review. Nothing is confirmed.'],
  under_review: ['Under review', 'Explore Pakistan is reviewing this inquiry. Nothing is confirmed.'],
  operator_contacted: ['Operator contacted', 'The tour operator has been contacted about this inquiry. Nothing is confirmed.'],
  awaiting_customer: ['Awaiting your response', 'This inquiry is waiting for a response from you. Nothing is confirmed.'],
  confirmed: ['Confirmed', 'An administrator has recorded operator confirmation for this inquiry.'],
  declined: ['Declined', 'This inquiry was declined.'],
  cancelled: ['Cancelled', 'This inquiry was cancelled.'],
};

// There is deliberately no 'confirmed' state for supplier enquiries.
const ENQUIRY_STATUSES = {
  pending: ['Pending', 'This enquiry has been received. Nothing is booked or reserved.'],
  acknowledged: ['Acknowledged', 'Explore Pakistan has acknowledged this enquiry. Nothing is booked or reserved.'],
  supplier_contacted: ['Supplier contacted', 'Contact with the supplier has been recorded. This does not mean the supplier has replied or agreed to anything.'],
  closed: ['Closed', 'This enquiry is closed. Closing an enquiry does not mean anything was booked.'],
  cancelled: ['Cancelled', 'This enquiry was cancelled.'],
};

const CONFIRMATION_METHODS = {
  'operator-phone': 'Operator, by phone',
  'operator-email': 'Operator, by email',
  'operator-portal': 'Operator portal',
  'other-verifiable': 'Other verifiable method',
};
const PRICE_BASES = {
  'per-person': 'per person', 'per-couple': 'per couple', 'per-vehicle': 'per vehicle',
  'per-group': 'per group', 'not-stated': 'basis not stated',
};
const PRICE_QUALIFIERS = { 'starting-from': 'Starting from', 'fixed-published-rate': 'Published rate' };
const CONTACT_METHODS = { email: 'Email', phone: 'Phone', whatsapp: 'WhatsApp' };
const ACTORS = { customer: 'you', admin: 'Explore Pakistan', system: 'the system' };

const karachi = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function karachiParts(value) {
  const date = value == null ? null : new Date(value);
  if (!date || Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(karachi.formatToParts(date).map((p) => [p.type, p.value]));
  return { date: `${Number(parts.day)} ${MONTHS[Number(parts.month) - 1]} ${parts.year}`, time: `${parts.hour}:${parts.minute}` };
}

export function formatPakistanDateTime(value) {
  const parts = karachiParts(value);
  return parts ? `${parts.date}, ${parts.time} PKT` : 'Not recorded';
}

function formatPakistanDate(value) {
  return karachiParts(value)?.date ?? 'Not recorded';
}

// Travel dates are calendar dates ('YYYY-MM-DD') and are never timezone-shifted.
function formatCalendarDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  const month = match && MONTHS[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month} ${match[1]}` : String(value ?? 'Not recorded');
}

function clip(value, max) {
  const characters = Array.from(normalizeText(value).trim());
  if (characters.length <= max) return characters.join('');
  return `${characters.slice(0, max).join('')} [shortened]`;
}

const oneLine = (value, max = 300) => clip(String(value ?? '').replace(/\s+/g, ' '), max);

// Keeps paragraph breaks but stops a run of newlines from inflating the page count.
function paragraph(value, max = 1000) {
  const lines = clip(value, max).replace(/\n{3,}/g, '\n\n').split('\n');
  if (lines.length <= MAX_REQUIREMENT_LINES) return lines.join('\n');
  return [...lines.slice(0, MAX_REQUIREMENT_LINES - 1), lines.slice(MAX_REQUIREMENT_LINES - 1).join(' ')].join('\n');
}

const field = (label, value) => ({ label, value: value || 'Not provided' });

function statusInfo(statuses, status) {
  // An unrecognised status is a server fault: never guess what it means.
  if (!Object.hasOwn(statuses, status)) throw new Error('Cannot summarise an unrecognised enquiry status.');
  return { label: statuses[status][0], note: statuses[status][1] };
}

function historySection(statuses, history = []) {
  const shown = history.slice(-MAX_HISTORY_ENTRIES);
  const omitted = history.length - shown.length;
  const blocks = shown.map((entry) => ({
    label: `${formatPakistanDateTime(entry.createdAt)} — ${statusInfo(statuses, entry.toStatus).label} (by ${ACTORS[entry.actorRole] ?? 'unknown'})`,
    value: oneLine(entry.message, 500) || 'No message.',
  }));
  if (omitted > 0) blocks.unshift({ label: 'Earlier updates', value: `${omitted} earlier updates are not shown. See your account for the full history.` });
  if (!blocks.length) blocks.push({ label: 'Updates', value: 'No updates recorded.' });
  return { heading: 'Status history', blocks };
}

function travelSection(dto) {
  return {
    heading: 'Travel details',
    blocks: [
      field('Start date', formatCalendarDate(dto.startDate)),
      field('End date', formatCalendarDate(dto.endDate)),
      field('Travellers', String(dto.travelerCount)),
      field('Flexible dates', dto.flexibleDates ? 'Yes' : 'No'),
    ],
  };
}

function contactSection(dto) {
  return {
    heading: 'Your details',
    blocks: [
      field('Name', oneLine(dto.customerName)),
      field('Email', oneLine(dto.customerEmail)),
      field('Preferred contact method', CONTACT_METHODS[dto.preferredContactMethod]),
    ],
  };
}

const staffNotice = (staffCopy, notice) => (staffCopy
  ? `Staff copy of the customer summary; "you" and "your" refer to the customer. ${notice}`
  : notice);

export function buildBookingSummary(dto, { generatedAt = new Date(), staffCopy = false } = {}) {
  const status = statusInfo(BOOKING_STATUSES, dto.status);
  const snapshot = dto.packageSnapshot;
  const price = Number.isFinite(snapshot.priceAmount)
    ? `${PRICE_QUALIFIERS[snapshot.priceQualifier] ?? 'Listed'} ${oneLine(snapshot.currency, 10)} ${new Intl.NumberFormat('en-US').format(snapshot.priceAmount)} (${PRICE_BASES[snapshot.priceBasis] ?? 'basis not stated'})`
    : 'Not recorded';

  const sections = [
    {
      heading: 'Package as listed when you inquired',
      blocks: [
        field('Package', oneLine(snapshot.title)),
        field('Tour operator', oneLine(snapshot.operatorName)),
        field('Operator source', oneLine(snapshot.operatorSourceUrl, 500)),
        field('Destinations', oneLine(snapshot.destinationSlugs.join(', '), 500)),
        field('Duration', oneLine(snapshot.durationLabel)),
        field('Listed price', price),
        field('Price last verified', formatPakistanDate(snapshot.priceVerifiedAt)),
        { label: 'About this price', value: 'The listed package price is indicative and subject to confirmation by the tour operator.' },
      ],
    },
    travelSection(dto),
    contactSection(dto),
    { heading: 'Additional requirements', blocks: [{ label: 'Your message', value: paragraph(dto.additionalRequirements) || 'None provided' }] },
  ];

  if (dto.status === 'confirmed') {
    sections.unshift({
      heading: 'Recorded confirmation',
      blocks: dto.confirmation
        ? [
          field('Method', CONFIRMATION_METHODS[dto.confirmation.method]),
          field('Confirmed at', formatPakistanDateTime(dto.confirmation.confirmedAt)),
        ]
        : [{ label: 'Details', value: 'No confirmation details are on file.' }],
    });
  }
  sections.push(historySection(BOOKING_STATUSES, dto.statusHistory));

  return {
    title: 'Booking inquiry summary',
    reference: oneLine(dto.requestNumber, 40),
    statusLabel: status.label,
    statusNote: status.note,
    generatedAt: formatPakistanDateTime(generatedAt),
    submittedAt: formatPakistanDateTime(dto.createdAt),
    notice: staffNotice(staffCopy, 'This is a summary of your inquiry as recorded when the file was generated. It is not a receipt, invoice or voucher, and is not an operator-issued confirmation. Check your account for the current status.'),
    sections,
  };
}

export function buildSupplierEnquirySummary(dto, { generatedAt = new Date(), staffCopy = false } = {}) {
  const status = statusInfo(ENQUIRY_STATUSES, dto.status);
  const snapshot = dto.supplierSnapshot;
  const { locality, district, province } = snapshot.location;

  return {
    title: 'Supplier enquiry summary',
    reference: oneLine(dto.enquiryNumber, 40),
    statusLabel: status.label,
    statusNote: status.note,
    generatedAt: formatPakistanDateTime(generatedAt),
    submittedAt: formatPakistanDateTime(dto.createdAt),
    notice: staffNotice(staffCopy, 'This is a summary of your enquiry as recorded when the file was generated. It is not a booking, confirmation, receipt, invoice or voucher. Check your account for the current status.'),
    sections: [
      {
        heading: 'Supplier as listed when you enquired',
        blocks: [
          field('Supplier', oneLine(snapshot.canonicalName)),
          field('Business type', oneLine(String(snapshot.businessType ?? '').replace(/_/g, ' '))),
          field('Location', oneLine([locality, district, province].filter(Boolean).join(', '), 500)),
          field('Website', oneLine(snapshot.officialWebsite, 500)),
        ],
      },
      travelSection(dto),
      contactSection(dto),
      { heading: 'Service requirements', blocks: [{ label: 'Your message', value: paragraph(dto.serviceRequirements) || 'None provided' }] },
      historySection(ENQUIRY_STATUSES, dto.statusHistory),
    ],
  };
}
