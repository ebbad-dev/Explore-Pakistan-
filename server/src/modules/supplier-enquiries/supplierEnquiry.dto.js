function customerTripId(trip) {
  const id = trip?._id ?? trip;
  if (typeof id === 'string') return id;
  return typeof id?.toHexString === 'function' ? id.toHexString() : null;
}

export function toCustomerSupplierEnquiry(source) {
  const snapshot = source.supplierSnapshot ?? {};
  const location = snapshot.location ?? {};

  return {
    _id: String(source._id?._id ?? source._id),
    enquiryNumber: source.enquiryNumber,
    supplierSnapshot: {
      canonicalName: snapshot.canonicalName,
      businessType: snapshot.businessType,
      location: {
        province: location.province ?? '',
        district: location.district ?? '',
        locality: location.locality ?? '',
        destinationSlug: location.destinationSlug ?? '',
      },
      officialWebsite: snapshot.officialWebsite ?? '',
    },
    sourceContext: {
      tripId: customerTripId(source.sourceContext?.tripId),
      destinationSlug: source.sourceContext?.destinationSlug ?? '',
    },
    startDate: source.startDate,
    endDate: source.endDate,
    travelerCount: source.travelerCount,
    flexibleDates: source.flexibleDates ?? false,
    customerName: source.customerName,
    customerEmail: source.customerEmail,
    preferredContactMethod: source.preferredContactMethod,
    serviceRequirements: source.serviceRequirements,
    status: source.status,
    statusHistory: (source.statusHistory ?? []).map((entry) => ({
      fromStatus: entry.fromStatus ?? null,
      toStatus: entry.toStatus,
      message: entry.message ?? '',
      actorRole: entry.actorRole,
      createdAt: entry.createdAt,
    })),
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
  };
}
