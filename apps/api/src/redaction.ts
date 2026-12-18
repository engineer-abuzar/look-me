export const PINO_REDACTION_PATHS = [
  'password',
  'token',
  'refreshToken',
  'signedUrl',
  'cardNumber',
  'req.headers.authorization',
  'req.headers.cookie',
  '*.password',
  '*.token',
  '*.refreshToken',
  '*.signedUrl',
  '*.cardNumber',
] as const;
