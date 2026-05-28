const { admin } = require('../services/db');

const ALLOWED_EMAILS = new Set([
  'rhea@rosebazaar.in',
]);

async function requireUser(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Sign in required' });
  try {
    const decoded = await admin.auth().verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    if (!email || !decoded.email_verified || !ALLOWED_EMAILS.has(email)) {
      return res.status(403).json({ error: 'Not authorized' });
    }
    req.user = { uid: decoded.uid, email };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { requireUser, ALLOWED_EMAILS };
