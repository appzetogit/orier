/** Thrown anywhere; the app error handler turns it into { error: { code, message } }. */
export class AppError extends Error {
  statusCode: number;
  code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const badRequest = (message: string, code = 'bad_request') => new AppError(400, code, message);
export const unauthorized = (message = 'Sign in again') => new AppError(401, 'unauthorized', message);
export const forbidden = (message = 'Not allowed') => new AppError(403, 'forbidden', message);
export const notFound = (message = 'Not found') => new AppError(404, 'not_found', message);
export const conflict = (message: string) => new AppError(409, 'conflict', message);
export const tooMany = (message: string) => new AppError(429, 'rate_limited', message);

/**
 * One line a person can act on. Our own schema messages ("You must be at least 18") pass through;
 * zod's defaults ("Too small: expected string to have >=2 characters") become "Full name is too short".
 */
export function validationMessage(v?: { instancePath?: string; message?: string }) {
  const { instancePath = '', message = '' } = v ?? {};
  if (message && !/^(Too (small|big)|Invalid)/.test(message)) return message;
  const key = instancePath.split('/').filter(s => s && Number.isNaN(Number(s))).at(-1);
  if (!key) return 'Please check what you entered';
  const name = key.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, c => c.toUpperCase());
  return message.startsWith('Too small') ? `${name} is too short` : message.startsWith('Too big') ? `${name} is too long` : `${name} is not valid`;
}
