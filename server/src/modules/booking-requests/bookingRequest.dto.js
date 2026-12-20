export function toCustomerBookingRequest(source) {
  const snapshot = source.packageSnapshot ?? {};
  const confirmation = source.confirmation;

  return {
    _id: String(source._id?._id ?? source._id),
    requestNumber: source.requestNumber,
    packageSnapshot: {
      slug: snapshot.slug,
      title: snapshot.title,
      operatorName: snapshot.operatorName,
      operatorSourceUrl: snapshot.operatorSourceUrl,
      destinationSlugs: (snapshot.destinationSlugs ?? []).filter((slug) => typeof slug === 'string'),
      durationLabel: snapshot.durationLabel ?? '',
      priceAmount: snapshot.priceAmount,
      currency: snapshot.currency,
      priceBasis: snapshot.priceBasis,
      priceQualifier: snapshot.priceQualifier,
      priceVerifiedAt: snapshot.priceVerifiedAt,
    },
    startDate: source.startDate,
    endDate: source.endDate,
    travelerCount: source.travelerCount,
    flexibleDates: source.flexibleDates ?? false,
    customerName: source.customerName,
    customerEmail: source.customerEmail,
    preferredContactMethod: source.preferredContactMethod,
    additionalRequirements: source.additionalRequirements ?? '',
    status: source.status,
    statusHistory: (source.statusHistory ?? []).map((entry) => ({
      fromStatus: entry.fromStatus ?? null,
      toStatus: entry.toStatus,
      message: entry.message ?? '',
      actorRole: entry.actorRole,
      createdAt: entry.createdAt,
    })),
    confirmation: source.status === 'confirmed' && confirmation
      ? { method: confirmation.method, confirmedAt: confirmation.confirmedAt }
      : null,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
  };
}
