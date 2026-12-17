import { config } from '../config.ts';
import { AppError } from './errors.ts';

/** Tests read sent codes from here. */
export const smsOutbox: { phone: string; otp: string }[] = [];

export async function sendOtp(phone: string, otp: string) {
  if (config.isTest) return void smsOutbox.push({ phone, otp });
  if (!config.SMS_URL) return console.log(`[otp] ${phone}: ${otp}`);
  const url = config.SMS_URL.replace('{phone}', encodeURIComponent(phone.slice(1))).replace('{otp}', otp);
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  const body = (await res?.text().catch(() => '')) ?? '';
  // SMS Hub India answers 200 even on failure: success is ErrorCode "000"
  if (!res?.ok || /"ErrorCode"\s*:\s*"(?!000")/.test(body)) {
    console.error('[sms] send failed', res?.status, body);
    throw new AppError(502, 'sms_failed', 'Could not send the code, try again');
  }
}
