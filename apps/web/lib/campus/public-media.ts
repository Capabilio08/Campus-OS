// The public address of a file stored for the college's public page. Safe in the browser and on the server.
export function mediaUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/college-public/${path.split("/").map(encodeURIComponent).join("/")}`;
}
