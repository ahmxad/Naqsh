/** Web Crypto helpers for sign-in, sessions and likes. No imports: scripts/admin-password.ts runs this file in Node. */
const bytes = (text: string) => new TextEncoder().encode(text);
const toHex = (buffer: ArrayBuffer | Uint8Array) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** 256 random bits as hex: session tokens and secrets. */
export const randomToken = () => toHex(crypto.getRandomValues(new Uint8Array(32)));

export const sha256 = async (text: string) => toHex(await crypto.subtle.digest('SHA-256', bytes(text)));

const hmacKey = (secret: string, usage: 'sign' | 'verify') => crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
/** `purpose` keeps hashes made for one use from matching those made for another. */
const message = (purpose: string, value: string) => bytes(`${purpose}\n${value}`);

export const keyedHash = async (secret: string, purpose: string, value: string) =>
  toHex(await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), message(purpose, value)));

/** Compare a value with a stored keyedHash in constant time. */
export async function matchesKeyedHash(secret: string, purpose: string, value: string, hash: string): Promise<boolean> {
  const expected = Uint8Array.from(hash.match(/../g) ?? [], (pair) => parseInt(pair, 16));
  return crypto.subtle.verify('HMAC', await hmacKey(secret, 'verify'), expected, message(purpose, value));
}

/**
 * The stored form of the admin password. A fast hash is safe only because the password is generated with
 * 256 random bits (scripts/admin-password.ts); slow hashes don't fit the free plan's 10 ms of CPU (ADR-002).
 */
export const PASSWORD_PURPOSE = 'admin-password';
