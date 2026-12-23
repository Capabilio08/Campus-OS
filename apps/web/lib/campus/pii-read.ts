import "server-only";
import { createDecipheriv } from "node:crypto";
import { keys } from "./pii";

/** Reads a value written by the ERP or by encryptPii; returns null when it is missing or unreadable. */
export function decryptPii(stored: string | null): string | null {
  if (!stored) return null;
  try {
    const [version, iv, tag, body] = stored.split(":");
    if (version !== "v1" || !iv || !tag || !body) return null;
    const d = createDecipheriv("aes-256-gcm", keys().enc, Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(body, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
