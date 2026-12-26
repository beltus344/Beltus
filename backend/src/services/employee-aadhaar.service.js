import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http-error.js';

// Bind each value to the immutable account ID, even when the employee ID changes.
function keyFor(userId, source) {
  const secret = source === 'identity' ? env.EMPLOYEE_IDENTITY_SECRET : env.JWT_REFRESH_SECRET;
  if (!secret) throw new Error('Missing employee identity key');
  return hkdfSync('sha256', secret, String(userId), 'beltus:employee:aadhaar:v1', 32);
}

export function encryptAadhaar(userId, number) {
  if (!number) return undefined;
  const source = env.EMPLOYEE_IDENTITY_SECRET ? 'identity' : 'refresh';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFor(userId, source), iv);
  const encrypted = Buffer.concat([cipher.update(number, 'utf8'), cipher.final()]);
  return [source, iv.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join('.');
}

export function decryptAadhaar(userId, value) {
  try {
    const [source, iv, tag, ciphertext] = value.split('.');
    const decipher = createDecipheriv('aes-256-gcm', keyFor(userId, source), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    throw new HttpError(503, 'EMPLOYEE_IDENTITY_UNAVAILABLE', 'Could not read the saved Aadhaar number. Check the employee identity key.');
  }
}
