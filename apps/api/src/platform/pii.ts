import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

export const PII = 'PII';

/** Field-level encryption (AES-256-GCM) plus a keyed blind index so encrypted values can still be looked up. */
export class PiiCrypto {
  private readonly encKey: Buffer;
  private readonly indexKey: Buffer;

  constructor(masterKeyBase64: string) {
    const master = Buffer.from(masterKeyBase64, 'base64');
    if (master.length !== 32) throw new Error('PII_KEY must be 32 bytes, base64 encoded');
    this.encKey = Buffer.from(hkdfSync('sha256', master, Buffer.alloc(0), 'capabilio-pii-enc', 32));
    this.indexKey = Buffer.from(hkdfSync('sha256', master, Buffer.alloc(0), 'capabilio-pii-idx', 32));
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encKey, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join(':');
  }

  decrypt(stored: string): string {
    const [version, iv, tag, body] = stored.split(':');
    if (version !== 'v1' || !iv || !tag || !body) throw new Error('Unrecognised encrypted value');
    const decipher = createDecipheriv('aes-256-gcm', this.encKey, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8');
  }

  blindIndex(plain: string): string {
    return createHmac('sha256', this.indexKey).update(plain).digest('hex');
  }
}

/** Indian mobile numbers: strips +91 / 0 and spaces, requires 10 digits starting 6-9. */
export function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2)
    : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  if (!/^[6-9][0-9]{9}$/.test(ten)) throw new Error('Enter a 10-digit Indian mobile number');
  return ten;
}

export function maskPhone(plain: string): string {
  return `******${plain.slice(-4)}`;
}
