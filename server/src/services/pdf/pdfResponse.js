// Mounted ahead of authentication so that 401/403/404 and errors are
// uncacheable too, not only the successful download.
export function noStore(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  next();
}

export function sendPdf(res, buffer, kind, reference) {
  // The reference is server-generated, but never put unchecked data in a header.
  const safeReference = /^[A-Z0-9-]{1,40}$/.test(reference) ? reference : 'summary';
  res.status(200).set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="explore-pakistan-${kind}-${safeReference}.pdf"`,
    'Content-Length': String(buffer.length),
  });
  // end(), not send(): no ETag, so no conditional-request revalidation.
  res.end(buffer);
}
