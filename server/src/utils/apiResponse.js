// Consistent API response envelope, per docs/PROJECT_AUDIT.md / transformation brief §9.

export function ok(res, data = {}, message = 'Operation completed successfully', status = 200) {
  return res.status(status).json({ success: true, message, data });
}

export function fail(res, message = 'Something went wrong', status = 400, errors = []) {
  return res.status(status).json({ success: false, message, errors });
}
