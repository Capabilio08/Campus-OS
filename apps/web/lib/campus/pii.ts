import "server-only";
import { createCipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

// Same scheme as the ERP (AES-256-GCM + keyed blind index), so phone numbers written here read back in the ERP data.
export function keys() {
  const raw = process.env.CAMPUS_PII_KEY;
  if (!raw) throw new Error("CAMPUS_PII_KEY is not set");
  const master = Buffer.from(raw, "base64");
  if (master.length !== 32) throw new Error("CAMPUS_PII_KEY must be 32 bytes, base64 encoded");
  return {
    enc: Buffer.from(hkdfSync("sha256", master, Buffer.alloc(0), "capabilio-pii-enc", 32)),
    idx: Buffer.from(hkdfSync("sha256", master, Buffer.alloc(0), "capabilio-pii-idx", 32)),
  };
}

export function encryptPii(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keys().enc, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(":");
}

export const blindIndex = (plain: string): string => createHmac("sha256", keys().idx).update(plain).digest("hex");

/** Indian mobile numbers: strips +91 / 0 and spaces, requires 10 digits starting 6-9. */
export function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const ten = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
  if (!/^[6-9][0-9]{9}$/.test(ten)) throw new Error("Enter a 10-digit Indian mobile number");
  return ten;
}
