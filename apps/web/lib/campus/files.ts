import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import { FormError } from "./auth";

const MAX = 5 * 1024 * 1024;
const BUCKET = "campus-docs";

/** PDF, JPEG or PNG only, decided by the file's own first bytes and not by its name. */
function sniff(b: Buffer): "application/pdf" | "image/jpeg" | "image/png" | null {
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}

export interface StoredFile { name: string; mime: string; size: number; sha256: string; key: string }

export async function storeUpload(file: unknown, collegeId: string, folder: string): Promise<StoredFile> {
  if (!(file instanceof File) || file.size === 0) throw new FormError("Choose a file to upload");
  if (file.size > MAX) throw new FormError("The file is larger than 5 MB");
  const data = Buffer.from(await file.arrayBuffer());
  const mime = sniff(data);
  if (!mime) throw new FormError("Only PDF, JPEG and PNG files are accepted");
  const key = `${collegeId}/${folder}/${randomUUID()}`;
  const { error } = await createServiceClient().storage.from(BUCKET).upload(key, data, { contentType: mime, upsert: false });
  if (error) throw new FormError("The file could not be stored. Try again.");
  return { name: file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 200) || "document", mime, size: data.length, sha256: createHash("sha256").update(data).digest("hex"), key };
}

export async function signedUrl(key: string): Promise<string | null> {
  const { data } = await createServiceClient().storage.from(BUCKET).createSignedUrl(key, 120);
  return data?.signedUrl ?? null;
}
