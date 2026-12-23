import { api } from './api';

export interface Access { permissions: Set<string>; scoped: boolean }

/** What the signed-in person may do in their college, and whether they see only their own classes and students (teachers, heads of department). */
export async function getScope(collegeId: string): Promise<Access> {
  const r = await api<{ permissions: string[]; scoped?: boolean }>('/v1/access', { collegeId });
  return { permissions: new Set(r.data?.permissions ?? []), scoped: r.data?.scoped ?? false };
}

/** Empty if the college service is unreachable. */
export async function getAccess(collegeId: string): Promise<Set<string>> {
  return (await getScope(collegeId)).permissions;
}
