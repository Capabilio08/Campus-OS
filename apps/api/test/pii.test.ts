import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PiiCrypto, maskPhone, normalisePhone } from '../src/platform/pii';

const key = randomBytes(32).toString('base64');

describe('PiiCrypto', () => {
  const pii = new PiiCrypto(key);
  it('round-trips and never repeats the same ciphertext', () => {
    const a = pii.encrypt('9876543210'); const b = pii.encrypt('9876543210');
    expect(pii.decrypt(a)).toBe('9876543210');
    expect(a).not.toBe(b);
    expect(a).not.toContain('9876543210');
  });
  it('detects tampering', () => {
    const parts = pii.encrypt('9876543210').split(':');
    parts[3] = Buffer.from('forged-value').toString('base64');
    expect(() => pii.decrypt(parts.join(':'))).toThrow();
  });
  it('a different key cannot decrypt', () => {
    expect(() => new PiiCrypto(randomBytes(32).toString('base64')).decrypt(pii.encrypt('9876543210'))).toThrow();
  });
  it('blind index is stable, keyed and does not reveal the number', () => {
    expect(pii.blindIndex('9876543210')).toBe(pii.blindIndex('9876543210'));
    expect(pii.blindIndex('9876543210')).not.toBe(new PiiCrypto(randomBytes(32).toString('base64')).blindIndex('9876543210'));
    expect(pii.blindIndex('9876543210')).not.toContain('9876543210');
  });
  it('rejects a key of the wrong size', () => {
    expect(() => new PiiCrypto(Buffer.from('short').toString('base64'))).toThrow(/32 bytes/);
  });
});

describe('phone helpers', () => {
  it('normalises common Indian formats', () => {
    for (const raw of ['9876543210', '+91 98765 43210', '09876543210', '91-9876543210']) expect(normalisePhone(raw)).toBe('9876543210');
  });
  it('rejects invalid numbers', () => {
    for (const raw of ['12345', '5876543210', 'abcdefghij', '98765432100']) expect(() => normalisePhone(raw)).toThrow(/10-digit/);
  });
  it('masks all but the last four digits', () => { expect(maskPhone('9876543210')).toBe('******3210'); });
});
