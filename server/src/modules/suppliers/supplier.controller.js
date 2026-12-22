import { Supplier } from './supplier.model.js';
import { SourceEvidence } from '../evidence/sourceEvidence.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';
import { escapeRegex } from '../../utils/escapeRegex.js';

// Every field a PATCH is allowed to touch in one ordinary update. Note
// what is NOT here: `isPublished`. Publishing has its own dedicated
// endpoint/schema (publishSupplier) so that promoting a record to public
// is always a deliberate, separately-audited action, never a side effect
// of an admin editing, say, a phone number — matching brief §13's "no
// automatic promotion between these states."
const ADMIN_FIELDS = [
  'canonicalName', 'alternativeNames', 'businessType', 'location', 'publicContactMethods',
  'officialWebsite', 'publicSocialProfiles', 'identityStatus', 'governmentRegistrationStatus',
  'licenceStatus', 'licenceIdentifiers', 'partnershipStatus', 'publicationEligibility',
  'moderationState', 'internalNotes',
];

function pickSupplierFields(body) {
  const picked = {};
  for (const key of ADMIN_FIELDS) if (body[key] !== undefined) picked[key] = body[key];
  return picked;
}

// What a public visitor is shown, Phase 12's first public supplier read
// path (none existed before — see the model's own isPublished comment).
// Deliberately excludes internalNotes (admin-eyes-only by design),
// moderationState/publicationEligibility (internal workflow states, not
// consumer-facing), and evidenceRefs/licenceIdentifiers.evidenceRef (raw
// SourceEvidence _ids, not public reading material). identityStatus,
// governmentRegistrationStatus, licenceStatus and partnershipStatus ARE
// shown — honestly reporting what is and isn't independently verified is
// the entire point of this project's data-integrity model, not something
// to hide from the person the honesty is for.
function toPublicSupplier(doc) {
  return {
    _id: doc._id,
    canonicalName: doc.canonicalName,
    alternativeNames: doc.alternativeNames,
    businessType: doc.businessType,
    location: doc.location,
    publicContactMethods: doc.publicContactMethods,
    officialWebsite: doc.officialWebsite,
    // Only ever surfaces a social profile an admin has actually opened and
    // confirmed belongs to this business — never one merely seen linked
    // somewhere (see socialProfileSchema's own comment on this exact point).
    publicSocialProfiles: (doc.publicSocialProfiles || []).filter((p) => p.independentlyVerified),
    identityStatus: doc.identityStatus,
    governmentRegistrationStatus: doc.governmentRegistrationStatus,
    licenceStatus: doc.licenceStatus,
    licenceIdentifiers: (doc.licenceIdentifiers || []).map((li) => ({ value: li.value, sourceLabel: li.sourceLabel })),
    partnershipStatus: doc.partnershipStatus,
  };
}

export const listPublicSuppliers = asyncHandler(async (req, res) => {
  const { businessType, destination, q, page, limit } = req.query;

  const filter = { isPublished: true };
  if (businessType) filter.businessType = businessType;
  if (destination) filter['location.destinationSlug'] = destination;
  if (q) {
    filter.$or = [
      { canonicalName: { $regex: escapeRegex(q), $options: 'i' } },
      { alternativeNames: { $regex: escapeRegex(q), $options: 'i' } },
    ];
  }

  const [docs, total] = await Promise.all([
    Supplier.find(filter).sort({ canonicalName: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Supplier.countDocuments(filter),
  ]);

  ok(res, {
    items: docs.map(toPublicSupplier),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

export const getPublicSupplier = asyncHandler(async (req, res) => {
  const doc = await Supplier.findOne({ _id: req.params.id, isPublished: true }).lean();
  // Same shape as getPackageBySlug: a draft/unpublished id and a
  // genuinely nonexistent one both produce a plain 404, never leaking
  // whether an unpublished record exists at all.
  if (!doc) throw new ApiError(404, 'Supplier not found.');
  ok(res, toPublicSupplier(doc));
});

export const listAdminSuppliers = asyncHandler(async (req, res) => {
  const {
    businessType, identityStatus, governmentRegistrationStatus, partnershipStatus, isPublished, q, page, limit,
  } = req.query;

  const filter = {};
  if (businessType) filter.businessType = businessType;
  if (identityStatus) filter.identityStatus = identityStatus;
  if (governmentRegistrationStatus) filter.governmentRegistrationStatus = governmentRegistrationStatus;
  if (partnershipStatus) filter.partnershipStatus = partnershipStatus;
  if (isPublished) filter.isPublished = isPublished === 'true';
  if (q) {
    filter.$or = [
      { canonicalName: { $regex: escapeRegex(q), $options: 'i' } },
      { alternativeNames: { $regex: escapeRegex(q), $options: 'i' } },
    ];
  }

  const [items, total] = await Promise.all([
    Supplier.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Supplier.countDocuments(filter),
  ]);

  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const getAdminSupplier = asyncHandler(async (req, res) => {
  const doc = await Supplier.findById(req.params.id).populate('evidenceRefs').lean();
  if (!doc) throw new ApiError(404, 'Supplier not found.');
  ok(res, doc);
});

export const createSupplier = asyncHandler(async (req, res) => {
  const fields = pickSupplierFields(req.body);
  const supplier = await Supplier.create(fields);
  await recordAuditLog(req, {
    action: 'supplier.create', resourceType: 'Supplier', resourceId: supplier._id,
    summary: `Created supplier "${supplier.canonicalName}".`,
  });
  ok(res, supplier.toObject(), 'Supplier created.', 201);
});

export const updateSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) throw new ApiError(404, 'Supplier not found.');

  const fields = pickSupplierFields(req.body);
  Object.assign(supplier, fields);
  await supplier.save();

  await recordAuditLog(req, {
    action: 'supplier.update', resourceType: 'Supplier', resourceId: supplier._id,
    summary: `Updated supplier "${supplier.canonicalName}".`,
    metadata: { changedFields: Object.keys(fields) },
  });
  ok(res, supplier.toObject(), 'Supplier updated.');
});

// The one action that can set isPublished=true. The model's own
// enforceModerationGate hook is the real backstop (it runs no matter what
// calls .save()), but this endpoint also checks it explicitly first so a
// caller gets a clear 409 instead of a generic validation error, and so
// publishing is always its own distinctly-audited action.
export const publishSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) throw new ApiError(404, 'Supplier not found.');

  if (req.body.isPublished && supplier.moderationState !== 'approved') {
    throw new ApiError(409, 'This supplier cannot be published until moderationState is "approved".');
  }

  supplier.isPublished = req.body.isPublished;
  await supplier.save();

  await recordAuditLog(req, {
    action: supplier.isPublished ? 'supplier.publish' : 'supplier.unpublish',
    resourceType: 'Supplier', resourceId: supplier._id,
    summary: `${supplier.isPublished ? 'Published' : 'Unpublished'} supplier "${supplier.canonicalName}".`,
  });
  ok(res, supplier.toObject(), supplier.isPublished ? 'Supplier published.' : 'Supplier unpublished.');
});

// Attaches either an existing SourceEvidence (by id) or a freshly-created
// one, in a single call — the smallest useful surface for the common case
// (brief §12.D). A SourceEvidence document is never deleted here, and
// never assumed to speak to every field of the supplier it's attached to
// (brief §11A.A) — this endpoint only records the link.
export const attachSupplierEvidence = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) throw new ApiError(404, 'Supplier not found.');

  let evidence;
  if (req.body.evidenceId) {
    evidence = await SourceEvidence.findById(req.body.evidenceId);
    if (!evidence) throw new ApiError(404, 'Source evidence not found.');
  } else {
    evidence = await SourceEvidence.create(req.body.newEvidence);
  }

  const alreadyLinked = supplier.evidenceRefs.some((ref) => ref.equals(evidence._id));
  if (!alreadyLinked) {
    supplier.evidenceRefs.push(evidence._id);
    await supplier.save();
  }

  await recordAuditLog(req, {
    action: 'supplier.evidence.attach', resourceType: 'Supplier', resourceId: supplier._id,
    summary: `Attached evidence "${evidence.sourceName}" to supplier "${supplier.canonicalName}".`,
    metadata: { evidenceId: evidence._id },
  });
  // Without this, the response's evidenceRefs are raw ObjectIds, not the
  // evidence documents the admin UI's evidence list renders fields from.
  const populated = await Supplier.findById(supplier._id).populate('evidenceRefs');
  ok(res, { supplier: populated.toObject(), evidence: evidence.toObject() }, 'Evidence attached.', alreadyLinked ? 200 : 201);
});

// Detaches the reference only — the SourceEvidence document itself is
// left untouched, since another supplier may also reference it (brief
// §11A.A: "One source may support several business records").
export const detachSupplierEvidence = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) throw new ApiError(404, 'Supplier not found.');

  const before = supplier.evidenceRefs.length;
  supplier.evidenceRefs = supplier.evidenceRefs.filter((ref) => !ref.equals(req.params.evidenceId));
  if (supplier.evidenceRefs.length === before) throw new ApiError(404, 'That evidence is not attached to this supplier.');
  await supplier.save();

  await recordAuditLog(req, {
    action: 'supplier.evidence.detach', resourceType: 'Supplier', resourceId: supplier._id,
    summary: `Detached evidence from supplier "${supplier.canonicalName}".`,
    metadata: { evidenceId: req.params.evidenceId },
  });
  // Same reason as attachSupplierEvidence above: the UI's evidence list
  // needs populated documents, not raw ObjectIds, for its remaining refs.
  const populated = await Supplier.findById(supplier._id).populate('evidenceRefs');
  ok(res, populated.toObject(), 'Evidence detached.');
});
