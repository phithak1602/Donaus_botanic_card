// SMS provider abstraction, chosen by SMS_PROVIDER in .env.
//
// mock: writes the message to the log (dev + tests); nothing is sent.
// http: one JSON POST per message to SMS_API_URL
//   headers: Content-Type: application/json · Authorization: Bearer <SMS_API_KEY>
//   body:    { "sender": "<SMS_SENDER>", "to": "+66812345678", "message": "<text>" }
//   any 2xx = sent; anything else throws (the route answers 502 SMS_FAILED).
// A gateway with another format needs only a new branch in httpSms().
import { config } from '../config';
import { AppError } from './errors';
import { log } from './log';
import { toE164 } from './phone';

export interface SmsProvider {
  send(phone: string, message: string): Promise<void>;
}

const mockSms: SmsProvider = {
  async send(phone, message) {
    // 'code' is redacted by the logger, so the text goes under another key
    log.info({ phone, sms: message }, '[sms:mock] message not sent (SMS_PROVIDER=mock)');
  },
};

const httpSms: SmsProvider = {
  async send(phone, message) {
    const c = config();
    if (!c.SMS_API_URL) throw new AppError('SMS_FAILED', 502, 'SMS_API_URL is not set');
    let ok = false;
    try {
      const r = await fetch(c.SMS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.SMS_API_KEY}` },
        body: JSON.stringify({ sender: c.SMS_SENDER, to: toE164(phone), message }),
        signal: AbortSignal.timeout(10_000),
      });
      ok = r.ok;
      if (!ok) log.warn({ status: r.status }, 'sms gateway refused the message');
    } catch (err) {
      log.warn({ err }, 'sms gateway unreachable');
    }
    if (!ok) throw new AppError('SMS_FAILED', 502, 'Could not send the SMS');
  },
};

export function smsProvider(): SmsProvider {
  return config().SMS_PROVIDER === 'http' ? httpSms : mockSms;
}
