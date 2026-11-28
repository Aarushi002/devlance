import { pino } from 'pino';
import { env, isProduction } from '../config/env.js';

/**
 * Structured JSON logger. Redaction is configured centrally so that credentials, session tokens,
 * auth headers and private message content can never be written to logs, even by accident
 * (Octacer checks 7 and 14).
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.token',
  '*.secret',
  '*.accessToken',
  '*.refreshToken',
  '*.idToken',
  '*.backupCodes',
  '*.body',
  '*.coverLetter',
  'headers.authorization',
  'headers.cookie',
];

export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: process.env['DEVLANCE_PROCESS'] ?? 'api' },
  redact: { paths: REDACT_PATHS, censor: '[redacted]' },
  timestamp: pino.stdTimeFunctions.isoTime,
  ...(isProduction ? {} : { formatters: { level: (label: string) => ({ level: label }) } }),
});

export type Logger = typeof logger;
