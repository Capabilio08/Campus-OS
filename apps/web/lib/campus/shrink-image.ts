// Runs in the browser: shrinks a photo before it is uploaded, so a 6 MB phone picture becomes a few hundred KB.
// (Vercel accepts a request body of 4.5 MB at most.)

/** Scales an image so its longest side is at most `maxEdge`. Pictures that may be see-through (PNG, WebP) stay PNG. */
export async function shrinkImage(file: File, { maxEdge, quality = 0.82 }: { maxEdge: number; quality?: number }): Promise<File> {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return file;
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { return file; }
  const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  const keepAlpha = file.type !== "image/jpeg";
  if (!keepAlpha) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const type = keepAlpha ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));
  if (!blob || (scale === 1 && blob.size >= file.size)) return file;
  return new File([blob], file.name.replace(/\.\w+$/, "") + (keepAlpha ? ".png" : ".jpg"), { type });
}

/** Puts the given files into a file input (browsers do not let you assign them directly). */
export function setInputFiles(input: HTMLInputElement, list: File[]): void {
  const dt = new DataTransfer();
  list.forEach((f) => dt.items.add(f));
  input.files = dt.files;
}
