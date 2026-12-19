import { config } from '../config.ts';
import { AppError } from './errors.ts';

/** Tests read sent codes from here. */
export const smsOutbox: { phone: string; otp: string; text: string }[] = [];

/**
 * `appHash`: the Android app build asking. With its hash in the text, Google hands the SMS straight to the app, so the
 * code fills itself in with no prompt. Only our own builds (SMS_APP_HASHES): any other app could read our codes that way.
 */
export async function sendOtp(phone: string, otp: string, appHash?: string) {
  if (appHash && !config.SMS_APP_HASHES.includes(appHash)) {
    console.warn('[sms] app hash not in SMS_APP_HASHES, sent without it:', appHash);
    appHash = undefined;
  }
  // Both go in the DLT template's one variable (30 characters at most); the spaces keep the hash a word of its own
  const text = appHash ? `${otp} ${appHash} ` : otp;
  if (config.isTest) return void smsOutbox.push({ phone, otp, text });
  if (!config.SMS_URL) return console.log(`[otp] ${phone}: ${otp}`);
  const url = config.SMS_URL.replace('{phone}', encodeURIComponent(phone.slice(1))).replace('{otp}', encodeURIComponent(text));
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  const body = (await res?.text().catch(() => '')) ?? '';
  // SMS Hub India answers 200 even on failure: success is ErrorCode "000"
  if (!res?.ok || /"ErrorCode"\s*:\s*"(?!000")/.test(body)) {
    console.error('[sms] send failed', res?.status, body);
    throw new AppError(502, 'sms_failed', 'Could not send the code, try again');
  }
}
