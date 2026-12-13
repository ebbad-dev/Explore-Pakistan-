// Mirrors server/src/modules/suppliers/supplier.model.js and
// server/src/modules/evidence/sourceEvidence.model.js's exported enum id
// arrays exactly — kept local to the Supplier admin pages rather than in
// src/utils/domain.js, since nothing else in the frontend needs them (same
// convention PackageFormPage.jsx uses for PACKAGE_ENUMS). The server is
// the only real enforcement; a label or tone wrong here is a display bug,
// never a way to bypass what the server accepts.

export const BUSINESS_TYPE_LABEL = {
  tour_operator: 'Tour operator',
  accommodation: 'Accommodation',
  restaurant: 'Restaurant',
  travel_agency: 'Travel agency',
  transport: 'Transport',
  local_guide: 'Local guide',
  other: 'Other',
};

// tone: how alarming/reassuring this value should look. 'neutral' is the
// honest default for "not yet checked" — it must never look reassuring.
export const IDENTITY_STATUS = {
  not_independently_verified: { label: 'Not independently verified', tone: 'neutral' },
  single_source_only: { label: 'Single source only', tone: 'warning' },
  ambiguous_identity: { label: 'Ambiguous identity', tone: 'warning' },
  partially_corroborated: { label: 'Partially corroborated', tone: 'warning' },
  strongly_corroborated: { label: 'Strongly corroborated', tone: 'success' },
};

export const GOVERNMENT_REGISTRATION_STATUS = {
  not_checked: { label: 'Not checked', tone: 'neutral' },
  not_independently_verified: { label: 'Not independently verified', tone: 'neutral' },
  government_record_confirmed_current: { label: 'Government record confirmed current', tone: 'success' },
  government_record_expired: { label: 'Government record expired', tone: 'danger' },
  government_record_found_current_status_unknown: { label: 'Government record found, current status unknown', tone: 'warning' },
  government_source_inaccessible: { label: 'Government source inaccessible', tone: 'warning' },
  government_record_not_found_in_accessible_register: { label: 'Not found in accessible register', tone: 'warning' },
  licence_identifier_discrepancy: { label: 'Licence identifier discrepancy', tone: 'warning' },
};

export const LICENCE_STATUS = {
  not_checked: { label: 'Not checked', tone: 'neutral' },
  not_independently_verified: { label: 'Not independently verified', tone: 'neutral' },
  current: { label: 'Current', tone: 'success' },
  expired: { label: 'Expired', tone: 'danger' },
};

export const PARTNERSHIP_STATUS = {
  no_agreement: { label: 'No agreement', tone: 'neutral' },
  in_discussion: { label: 'In discussion', tone: 'warning' },
  partnered: { label: 'Partnered', tone: 'success' },
};

export const PUBLICATION_ELIGIBILITY = {
  not_eligible: { label: 'Not eligible', tone: 'neutral' },
  internal_review: { label: 'Internal review', tone: 'warning' },
  eligible_for_publication: { label: 'Eligible for publication', tone: 'success' },
};

export const MODERATION_STATE = {
  draft: { label: 'Draft', tone: 'neutral' },
  under_review: { label: 'Under review', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
};

export const SOURCE_TYPE_LABEL = {
  official_business_website: 'Official business website',
  recognized_association: 'Recognized association (e.g. a trade association — not a government body)',
  government_register: 'Government register',
  third_party_directory: 'Third-party directory',
  social_media_profile: 'Social media profile',
  booking_platform: 'Booking platform',
  other: 'Other',
};

export const ACCESSIBILITY_STATUS_LABEL = {
  accessible: 'Accessible',
  inaccessible: 'Inaccessible',
  blocked: 'Blocked',
  dns_not_resolving: 'DNS not resolving',
  empty_result: 'Empty result',
  not_checked: 'Not checked',
};

export const VERIFICATION_METHOD_LABEL = {
  direct_page_inspection: 'Direct page inspection',
  third_party_claim: "Third-party claim",
  self_reported: "Self-reported by the business",
  other: 'Other',
};

export const CURRENT_STATUS_LABEL = {
  current: 'Current',
  expired: 'Expired',
  unknown: 'Unknown',
  not_applicable: 'Not applicable',
};

export function toOptions(map) {
  return Object.entries(map).map(([id, v]) => ({ id, label: typeof v === 'string' ? v : v.label }));
}
