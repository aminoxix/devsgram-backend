const DEV_FALLBACK_SECRET = 'dev-only-change-me';

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'JWT_SECRET must be set in production — refusing to start with a public fallback secret.',
    );
  }
  return DEV_FALLBACK_SECRET;
}

export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '7d';
