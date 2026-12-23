import "server-only";
import { currentPerson, type Person } from "./person";

/** For route handlers: the signed-in community member, or null instead of a redirect. */
export async function tryPerson(): Promise<Person | null> {
  try { return await currentPerson(); } catch { return null; }
}
