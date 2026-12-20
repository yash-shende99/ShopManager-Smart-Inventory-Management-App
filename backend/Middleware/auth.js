import jwt from 'jsonwebtoken';

export default function ensureAuthenticate(req, res, next) {
  const token = req.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ message: 'Authentication required' });
  if (!process.env.JWT_SECRET) return res.status(503).json({ message: 'Authentication unavailable' });
  try {
    const user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof user.email !== 'string' || !user.email.trim()) {
      return res.status(401).json({ message: 'Invalid token' });
    }
    req.user = user;
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
  next();
}
