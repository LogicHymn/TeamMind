// Blocks unverified email accounts from accessing protected collaboration routes.
// Future invite acceptance and auto-join endpoints must also use this middleware.
function requireVerifiedEmail(req, res, next) {
  if (!req.user || !req.user.emailVerified) {
    return res.status(403).json({
      error: "Please verify your email address to continue.",
    });
  }

  next();
}

module.exports = { requireVerifiedEmail };
