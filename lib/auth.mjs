import crypto from 'node:crypto';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, salt, expectedHash) {
  try {
    const actual = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(String(expectedHash), 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch { return false; }
}

export function newSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function sessionHash(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function publicUser(user) {
  const mask = (s) => {
    const v = s?.byok || {};
    const info = (x) => ({
      baseUrl: x?.baseUrl || '',
      model: x?.model || '',
      hasKey: !!x?.keyEnc,
      keyHint: x?.keyHint || '',
    });
    return { llm: info(v.llm), asr: info(v.asr) };
  };
  return {
    id: user.id,
    username: user.username,
    name: user.displayName || user.username,
    initials: (user.displayName || user.username || 'U').slice(0, 1).toUpperCase(),
    email: user.email || '',
    plan: '个人工作区',
    byok: mask(user),
    createdAt: user.createdAt,
  };
}
