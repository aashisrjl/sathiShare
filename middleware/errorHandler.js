// Wraps async route handlers. On an unexpected error, show the user a friendly
// error toast on the page they came from instead of a raw JSON dump.
exports.errorHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error(`Error in ${req.method} ${req.originalUrl}:`, err);
      if (res.headersSent) return next(err);
      exports.failRedirect(req, res, 'Something went wrong. Please try again.');
    });
  };
};

// Flash an error and send the user back to where they came from (or home).
exports.failRedirect = (req, res, message, fallback = '/') => {
  req.flash('error', message);
  const back = req.get('Referrer');
  // Only redirect back to our own site, and never loop back to the failing URL.
  let target = fallback;
  if (back) {
    try {
      const u = new URL(back);
      if (u.host === req.get('host') && u.pathname !== req.originalUrl) {
        target = u.pathname + u.search;
      }
    } catch (_) { /* ignore malformed referrer */ }
  }
  return res.redirect(target);
};
